export interface WasmUaResult {
  browser: string | null;
  browserVersion: string | null;
  os: string | null;
  osVersion: string | null;
  device: string | null;
  brand: string | null;
  model: string | null;
}

export interface UaParser {
  /** Positional: results[i] describes list[i]. Null/empty input yields the empty row. */
  parseUserAgents(list: (string | null)[]): WasmUaResult[];
  parseUserAgent(ua: string | null): WasmUaResult;
  empty: Readonly<WasmUaResult>;
}

/**
 * Instantiate the wasm parser. Pass a compiled `WebAssembly.Module` when the
 * runtime compiles `.wasm` imports ahead of time (Cloudflare Workers), or the
 * bytes themselves.
 */
export function createParser(
  source: WebAssembly.Module | ArrayBuffer | ArrayBufferView | Response,
): Promise<UaParser>;

export declare const emptyUserAgent: Readonly<WasmUaResult>;
