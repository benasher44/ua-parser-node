// wasm32 build of the ua-parser core, for runtimes that cannot load the native
// napi addon — Cloudflare Workers/workerd, Deno, browsers, anywhere with
// WebAssembly and no dlopen.
//
// No Node APIs, no WASI: the module imports nothing. You supply the bytes.
//
//   import wasmModule from 'ua-parser-node/ua-parser.wasm';   // wrangler rule
//   import { createParser } from 'ua-parser-node/wasm';
//   const parser = await createParser(wasmModule);            // module scope
//   parser.parseUserAgents(['Mozilla/5.0 ...']);
//
// In Node, read the file yourself so this module stays dependency-free:
//   const parser = await createParser(readFileSync(new URL('ua-parser-node/ua-parser.wasm', import.meta.url)));
//
// Output shape is identical to the native binding: browser, browserVersion,
// os, osVersion, device, brand, model — versions major-only, matching
// `parseUserAgent`. Bot classification is not here; that is a policy layer.

const EMPTY = Object.freeze({
  browser: undefined,
  browserVersion: undefined,
  os: undefined,
  osVersion: undefined,
  device: undefined,
  brand: undefined,
  model: undefined,
});

// The wasm side serializes Option::None as JSON null; the napi binding hands
// back undefined for the same thing. Normalise so the two APIs are
// interchangeable — a caller should not have to know which artifact it got.
function toNativeShape(row) {
  return {
    browser: row.browser ?? undefined,
    browserVersion: row.browserVersion ?? undefined,
    os: row.os ?? undefined,
    osVersion: row.osVersion ?? undefined,
    device: row.device ?? undefined,
    brand: row.brand ?? undefined,
    model: row.model ?? undefined,
  };
}

function toBytes(source) {
  if (source instanceof ArrayBuffer) return new Uint8Array(source);
  if (ArrayBuffer.isView(source)) {
    return new Uint8Array(source.buffer, source.byteOffset, source.byteLength);
  }
  throw new TypeError(
    'createParser expects a WebAssembly.Module, ArrayBuffer, TypedArray, or Response',
  );
}

/**
 * Instantiate the parser.
 *
 * Pass a compiled `WebAssembly.Module` when the runtime can compile ahead of
 * time (workerd does this for `.wasm` imports); otherwise bytes, which this
 * compiles. `init()` runs here so the ~90 ms regex compile is paid at startup
 * rather than on the first parse.
 *
 * @param {WebAssembly.Module | ArrayBuffer | ArrayBufferView | Response} source
 * @returns {Promise<{ parseUserAgents(list: (string|null)[]): object[], parseUserAgent(ua: string|null): object, empty: object }>}
 */
export async function createParser(source) {
  const module =
    source instanceof WebAssembly.Module
      ? source
      : typeof Response !== 'undefined' && source instanceof Response
        ? await WebAssembly.compileStreaming(source)
        : await WebAssembly.compile(toBytes(source));

  const { exports } = await WebAssembly.instantiate(module, {});
  exports.init();

  const encoder = new TextEncoder();
  const decoder = new TextDecoder();

  function parseUserAgents(list) {
    if (!Array.isArray(list)) throw new TypeError('parseUserAgents expects an array');
    if (list.length === 0) return [];
    // Null and empty both mean "no user agent" — send '' and let the empty
    // string parse to nothing, then normalise to the shared empty row.
    const inputs = list.map((ua) => (typeof ua === 'string' ? ua : ''));
    const payload = encoder.encode(JSON.stringify(inputs));

    const inPtr = exports.alloc(payload.length);
    if (!inPtr) throw new Error('ua-parser wasm: allocation failed');
    // Re-read the buffer after alloc: it can grow and detach earlier views.
    new Uint8Array(exports.memory.buffer, inPtr, payload.length).set(payload);

    const len = exports.parse_wire(inPtr, payload.length);
    const outPtr = exports.out_ptr();
    const text = decoder.decode(new Uint8Array(exports.memory.buffer, outPtr, len));
    exports.dealloc(inPtr, payload.length);

    const rows = JSON.parse(text);
    return rows.map((row, i) => (inputs[i] === '' ? { ...EMPTY } : toNativeShape(row)));
  }

  return {
    parseUserAgents,
    parseUserAgent: (ua) => parseUserAgents([ua])[0] ?? { ...EMPTY },
    empty: EMPTY,
  };
}

export { EMPTY as emptyUserAgent };
