// node tests/published.mjs <site-origin> [frozen-build-directory]
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { extname, join } from 'node:path'

const types = {
  '.html': ['text/html'], '.css': ['text/css'], '.txt': ['text/plain'],
  '.js': ['text/javascript', 'application/javascript'], '.woff2': ['font/woff2'],
  '.jpg': ['image/jpeg'], '.png': ['image/png'], '.webp': ['image/webp'],
  '.svg': ['image/svg+xml'], '.mp3': ['audio/mpeg', 'audio/mp3'],
  '.glb': ['model/gltf-binary', 'application/octet-stream']
}

// Snapshot the release before connecting, rejecting symlinks inside it.
function snapshot(directory, prefix = '', files = new Map()) {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const name = prefix + '/' + encodeURIComponent(entry.name)
    const path = join(directory, entry.name)
    if (entry.isDirectory()) snapshot(path, name, files)
    else {
      assert(entry.isFile(), `Expected a regular file at ${name}`)
      assert(types[extname(name)], `No expected Content-Type for ${name}`)
      files.set(name, readFileSync(path))
    }
  }
  return files
}

// Read the size from the first baseline or progressive JPEG frame, skipping metadata.
function isPostcard(bytes) {
  if (bytes.length < 4 || bytes.readUInt16BE(0) !== 0xffd8 || bytes.readUInt16BE(bytes.length - 2) !== 0xffd9) return false
  for (let i = 2; i + 9 < bytes.length && bytes[i] === 0xff; i += 2 + bytes.readUInt16BE(i + 2)) {
    const marker = bytes[i + 1]
    if (marker === 0xc0 || marker === 0xc2) return bytes.readUInt16BE(i + 5) === 630 && bytes.readUInt16BE(i + 7) === 1200
    if (marker === 0xda || marker === 0xd9) break
  }
  return false
}

function validateBuild(files) {
  for (const name of ['/index.html', '/postcard.jpg', '/licenses.txt'])
    assert(files.get(name)?.length, `Missing or empty ${name} in expected build`)
  const html = files.get('/index.html').toString()
  const og = Object.fromEntries(Array.from(html.matchAll(/<meta property="og:([^"]+)" content="([^"]+)"/g), ([, k, v]) => [k, v]))
  assert(html.includes('<title>Hummer on Campus · Late to class</title>'), 'Unexpected document title')
  for (const id of ['late', 'play', 'roamStart']) {
    assert(html.includes('<button id="' + id + '"'), 'Missing a title mode button for ' + id)
  }
  assert(og.title === 'Hummer on Campus', 'Unexpected og:title')
  assert(/eight students/i.test(og.description)&&/45 seconds/.test(og.description), 'Missing class photo challenge in the link preview')
  assert(URL.canParse(og.url) && og.url.startsWith('https://') && og.url === new URL(og.url).origin + '/', 'Expected an HTTPS origin for og:url')
  assert(og.image === og.url + 'postcard.jpg', 'Expected og:image at the public postcard.jpg URL')
  assert(og['image:width'] === '1200' && og['image:height'] === '630', 'Expected a 1200×630 social card')
  assert(isPostcard(files.get('/postcard.jpg')), 'Expected a 1200×630 JPEG in postcard.jpg')
  const licenses = files.get('/licenses.txt').toString()
  const credits = ['Three.js and GLTFLoader', 'Vite preload helpers', 'Rolldown module runtime', 'Newsreader', 'Atkinson Hyperlegible Next']
  for (const name of [...credits, 'MIT License', 'SIL Open Font License'])
    assert(licenses.includes(name), `Missing ${name} in expected licenses.txt`)
  for (const [, path] of html.matchAll(/\s(?:href|src)="(\/[^"]+)"/g))
    assert(files.has(path), `Missing ${path} referenced by index.html`)
}

async function check(origin, path, bytes) {
  const allowed = types[extname(path === '/' ? '/index.html' : path)]
  try {
    const response = await fetch(origin + path, {
      method: 'GET', redirect: 'manual', signal: AbortSignal.timeout(30_000)
    })
    const type = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase()
    if (response.status !== 200 || !allowed.includes(type)) {
      await response.body?.cancel()
      const redirect = response.status >= 300 && response.status < 400 ? ' (redirect refused)' : ''
      throw new Error(`HTTP ${response.status}${redirect}, ${type || 'missing Content-Type'}. Expected HTTP 200, ${allowed.join(' or ')}`)
    }

    // Compare decoded chunks directly. A stale file can have exactly the right size.
    let offset = 0
    for await (const chunk of response.body) {
      if (!bytes.subarray(offset, offset + chunk.length).equals(chunk)) {
        const first = chunk.findIndex((value, i) => value !== bytes[offset + i])
        throw new Error(`HTTP 200 body differs from the expected build at byte ${offset + first}`)
      }
      offset += chunk.length
    }
    assert(offset === bytes.length, `body ended at ${offset} bytes, expected ${bytes.length}`)
  } catch (error) {
    throw new Error(`GET ${path} failed. ${error.message}${error.cause?.code ? ' (' + error.cause.code + ')' : ''}`)
  }
}

async function main([site, directory = 'dist', ...extra]) {
  const usage = 'Usage: node tests/published.mjs <http(s)://site-origin> [frozen-build-directory]'
  assert(!extra.length && /^https?:\/\//i.test(site) && URL.canParse(site), usage)
  const url = new URL(site)
  assert(url.href === url.origin + '/', usage)
  const files = snapshot(directory)
  validateBuild(files)
  await check(url.origin, '/', files.get('/index.html'))
  for (const [path, bytes] of files) await check(url.origin, path, bytes)
  console.log(`Verified ${url.origin}/ and all ${files.size} build files, including postcard.jpg and licenses.txt.`)
}

main(process.argv.slice(2)).catch(error => {
  console.error(error.message)
  process.exitCode = 1
})
