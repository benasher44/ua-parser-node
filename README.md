# ua-parser-node

Node bindings for [ua-parser (uap-rust)](https://github.com/ua-parser/uap-rust),
the official Rust implementation of the
[uap-core](https://github.com/ua-parser/uap-core) user-agent regex spec.

```js
import { parseUserAgent } from 'ua-parser-node'

parseUserAgent(
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Safari/537.36',
)
// => {
//   browser: 'Chrome',
//   browserVersion: '138',          // major, for analytics grouping
//   browserVersionFull: '138.0.0.0',
//   os: 'Mac OS X',
//   osVersion: '10',                // major
//   osVersionFull: '10.15.7',
//   device: 'Mac',
//   brand: 'Apple',
//   model: 'Mac',
// }
```

Fully typed: `index.d.ts` ships with the package, generated from the Rust API.

An ESM package (`"type": "module"`): static `import` works everywhere, and
`require()` works on Node versions that support `require(esm)`.

## Why

The maintained JavaScript user-agent parsers are a mixed bag: `ua-parser-js`
v1 is frozen, v2 is AGPL-licensed, `node-device-detector` is 2.4MB, and
`detect-browser` is unmaintained. The actively maintained part of this
problem is the uap-core regex database, a data spec any Rust implementation
can consume. This package binds uap-rust to it: uap-rust is actively
maintained, so the parsing rules stay current without this package
maintaining its own.

## API

`parseUserAgent(ua: string): UaResult`

All uap-core domains are extracted in one call — browser family + version,
OS + version, and device family/brand/model. Version fields come in two
forms: `*Version` (major only, for analytics grouping) and `*VersionFull`
(the complete dotted string). Unmatched input returns a result with every
field `undefined` and never throws.

## wasm (Cloudflare Workers, Deno, browsers)

The same parser core also ships as a plain `wasm32-unknown-unknown` module for
runtimes that cannot load a native addon. It imports nothing — no WASI, no Node
APIs — so workerd can instantiate it directly.

```js
import wasmModule from 'ua-parser-node/ua-parser.wasm'   // wrangler: rules: [{type:"CompiledWasm"}]
import { createParser } from 'ua-parser-node/wasm'

const parser = await createParser(wasmModule)            // module scope
const [row] = parser.parseUserAgents(['Mozilla/5.0 ...'])
```

In Node, read the bytes yourself so this entry point stays dependency-free:

```js
import { readFileSync } from 'node:fs'
import { createParser } from 'ua-parser-node/wasm'
const parser = await createParser(readFileSync(new URL('ua-parser-node/ua-parser.wasm', import.meta.url)))
```

Output is field-for-field identical to `parseUserAgent` — same values, same
`undefined`-for-missing convention — minus the `*VersionFull` convenience
fields. `test/wasm.test.mjs` asserts the equivalence against the native binding
rather than hand-written expectations. Call `createParser` once at module scope:
it compiles ~800 uap-core regexes, which costs ~90 ms and belongs in startup,
not in a request.

## Supported platforms

| package | triple |
| --- | --- |
| `ua-parser-node-darwin-arm64` | `aarch64-apple-darwin` |
| `ua-parser-node-linux-x64-gnu` | `x86_64-unknown-linux-gnu` |
| `ua-parser-node-linux-arm64-gnu` | `aarch64-unknown-linux-gnu` |
| `ua-parser-node-linux-arm64-musl` | `aarch64-unknown-linux-musl` |
| `ua-parser-node-win32-x64-msvc` | `x86_64-pc-windows-msvc` |

## License

Dual-licensed [MIT](LICENSE-MIT) OR [Apache-2.0](LICENSE-APACHE), matching
uap-rust.
