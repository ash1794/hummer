// Exercise the real CLI against a local copy of a release. No public requests.
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { readdirSync, readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { extname, join, relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { gzipSync } from 'node:zlib'

const cli = fileURLToPath(new URL('./published.mjs', import.meta.url))
const dir = process.argv[2] || 'dist'
const mime = {
  '.html': 'text/html; charset=utf-8', '.js': 'application/javascript', '.css': 'text/css',
  '.txt': 'text/plain', '.glb': 'application/octet-stream', '.woff2': 'font/woff2',
  '.webp': 'image/webp', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.png': 'image/png', '.mp3': 'audio/mpeg'
}
const originals = new Map()
for (const entry of readdirSync(dir, { recursive: true, withFileTypes: true })) {
  if (!entry.isFile()) continue
  const file = join(entry.parentPath, entry.name)
  originals.set('/' + relative(dir, file).split(sep).map(encodeURIComponent).join('/'), readFileSync(file))
}
originals.set('/', originals.get('/index.html'))

let fault = {}
const requests = []
const server = createServer(({ method, url }, res) => {
  requests.push(method + ' ' + url)
  const file = originals.get(url)
  if (!file) return res.writeHead(404).end()
  const type = mime[extname(url === '/' ? 'index.html' : url)]
  const bad = fault.path === url ? fault : {}
  const headers = { 'Content-Type': type, ...bad.headers }
  let body = bad.body ?? file
  if (url === '/') {
    headers['Content-Encoding'] = 'gzip'
    body = gzipSync(body)
  }
  res.writeHead(bad.status || 200, headers).end(body)
})

try {
  await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve))
  const origin = 'http://127.0.0.1:' + server.address().port
  const run = (...args) => promisify(execFile)(process.execPath, [cli, ...args])
  const { stdout } = await run(origin, dir)
  assert.deepEqual(requests.sort(), [...originals.keys()].map(path => 'GET ' + path).sort())
  console.log(stdout.trim())
  const script = [...originals.keys()].find(path => path.endsWith('.js'))
  const model = [...originals.keys()].find(path => path.endsWith('.glb'))
  const stale = Buffer.from(originals.get(model))
  stale[stale.length - 1] ^= 1
  for (const [path, changes, reason] of [
    ['/', { status: 302, headers: { Location: '/sign-in' } }, 'redirect refused'],
    ['/', { body: '<title>Sign in</title>' }, 'body differs'],
    ['/index.html', { status: 403 }, 'HTTP 403'],
    ['/postcard.jpg', { headers: { 'Content-Type': 'text/html' } }, 'image/jpeg'],
    ['/postcard.jpg', { body: originals.get('/paper.png') }, 'body differs'],
    ['/licenses.txt', { body: originals.get('/licenses.txt').subarray(0, 30) }, 'ended at 30 bytes'],
    [script, { body: originals.get('/') }, 'body differs'],
    [script, { status: 206 }, 'HTTP 206'],
    [script, { status: 307, headers: { Location: '/sign-in' } }, 'redirect refused'],
    [model, { body: stale }, `at byte ${stale.length - 1}`]
  ]) {
    requests.length = 0
    fault = { path, ...changes }
    await assert.rejects(run(origin, dir), e => e.code === 1 && e.stderr.includes('GET ' + path + ' failed') && e.stderr.includes(reason))
    assert(!requests.includes('GET /sign-in'))
    console.log('Rejected', path, reason)
  }
  requests.length = 0
  for (const args of [[], [origin + '/subdir/', dir], [origin + '?test', dir]])
    await assert.rejects(run(...args), e => e.code === 1 && e.stderr.includes('Usage:'))
  assert.equal(requests.length, 0)
  console.log('Invalid targets rejected before any GET')
} finally {
  await new Promise(resolve => server.close(resolve))
  assert(!server.listening)
}
