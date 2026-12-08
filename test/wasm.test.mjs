// The wasm artifact must be interchangeable with the native binding: same
// fields, same values, same undefined-for-missing convention. This compares
// them directly rather than asserting hand-written expectations, so a change to
// either build shows up here.
//
// Requires `yarn build:wasm` first (CI does this before running tests).
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { parseUserAgent } from '../index.js'
import { createParser, emptyUserAgent } from '../wasm.js'

const wasmBytes = readFileSync(new URL('../ua-parser.wasm', import.meta.url))
const parser = await createParser(wasmBytes)

const CORPUS = [
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Safari/537.36',
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15',
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:130.0) Gecko/20100101 Firefox/130.0',
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Safari/537.36 Edg/138.0.0.0',
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1',
  'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Mobile Safari/537.36',
  'Mozilla/5.0 (X11; Linux x86_64; rv:129.0) Gecko/20100101 Firefox/129.0',
  'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)',
  'Mozilla/5.0 (compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm)',
  'curl/8.7.1',
  'python-requests/2.32.3',
  'not-a-user-agent',
  '',
]

const FIELDS = ['browser', 'browserVersion', 'os', 'osVersion', 'device', 'brand', 'model']

test('wasm matches the native binding field for field', () => {
  const mine = parser.parseUserAgents(CORPUS)
  assert.equal(mine.length, CORPUS.length)
  CORPUS.forEach((ua, i) => {
    const native = parseUserAgent(ua)
    for (const field of FIELDS) {
      assert.equal(
        mine[i][field],
        native[field],
        `${field} differs for ${JSON.stringify(ua.slice(0, 60))}: wasm=${mine[i][field]} native=${native[field]}`,
      )
    }
  })
})

test('both artifacts expose the same fields', () => {
  const native = parseUserAgent(CORPUS[0])
  assert.deepEqual(Object.keys(parser.parseUserAgent(CORPUS[0])).sort(), FIELDS.slice().sort())
  assert.deepEqual(Object.keys(emptyUserAgent).sort(), FIELDS.slice().sort())
  // the native binding also carries the *Full convenience fields; the wasm
  // artifact deliberately does not, and that is the documented difference.
  assert.equal(typeof native.browserVersionFull, 'string')
})

test('null and empty input yield the empty row, positionally', () => {
  const rows = parser.parseUserAgents([null, '', CORPUS[0], null])
  assert.equal(rows.length, 4)
  assert.deepEqual(rows[0], { ...emptyUserAgent })
  assert.deepEqual(rows[1], { ...emptyUserAgent })
  assert.equal(rows[2].browser, 'Chrome')
  assert.deepEqual(rows[3], { ...emptyUserAgent })
})

test('an empty batch is not a wasm call', () => {
  assert.deepEqual(parser.parseUserAgents([]), [])
})

test('a large batch keeps positional order', () => {
  const batch = Array.from({ length: 500 }, (_, i) => CORPUS[i % CORPUS.length])
  const rows = parser.parseUserAgents(batch)
  assert.equal(rows.length, batch.length)
  rows.forEach((row, i) => {
    const native = parseUserAgent(batch[i])
    assert.equal(row.browser, native.browser)
    assert.equal(row.os, native.os)
  })
})

test('a compiled module and raw bytes are interchangeable', async () => {
  const fromModule = await createParser(await WebAssembly.compile(wasmBytes))
  const a = parser.parseUserAgent(CORPUS[0])
  const b = fromModule.parseUserAgent(CORPUS[0])
  assert.deepEqual(a, b)
})

test('rejects a source that is not wasm bytes', async () => {
  await assert.rejects(() => createParser('not-a-buffer'), TypeError)
})
