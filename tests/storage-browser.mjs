// Run against a production preview (a dev server's HMR socket fails the offline check).
// URL=http://127.0.0.1:5274/ node tests/storage-browser.mjs
import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { chromium } from 'playwright'

const url = new URL(process.env.URL || 'http://127.0.0.1:5274/')
assert.ok(['localhost', '127.0.0.1', '[::1]'].includes(url.hostname), 'Use a loopback preview')
const key = 'hummer.campus.v1'
const consentKey = 'hummer.sharing.v1'
const preferencesKey = 'hummer.controls.v1'
const out = 'checks/storage-review'
await mkdir(out, { recursive: true })
const browser = await chromium.launch({
  channel: process.env.CHROME_CHANNEL || 'chrome',
  args: process.platform === 'darwin' ? ['--use-angle=metal'] : [],
})
const report = { preview: url.href, browser: browser.version(), results: [] }
const started = Date.now()

// Capture the native getter before injecting a failure. The test can check the
// browser's actual record independently of what the title screen remembers.
function inject({ fault, key, origin }) {
  if (location.origin !== origin) return
  const disk = window.localStorage
  const original = Storage.prototype.getItem
  const active = fault && !sessionStorage.getItem('recover')
  const audit = window.storageAudit = {
    record: () => original.call(disk, key),
    calls: {}, failures: {}, claims: [], temporary: false,
  }
  const count = (obj, method) => { obj[method] = (obj[method] || 0) + 1 }
  function fail(method) {
    count(audit.failures, method)
    throw new DOMException('Simulated browser storage failure', fault === 'quota' ? 'QuotaExceededError' : 'SecurityError')
  }
  if (active && fault === 'property') {
    Object.defineProperty(window, 'localStorage', { configurable: true, get: () => fail('property') })
  }
  for (const method of ['getItem', 'setItem', 'removeItem']) {
    const native = Storage.prototype[method]
    Storage.prototype[method] = function (...args) {
      if (this === disk && args[0] === key) {
        count(audit.calls, method)
        if (active && (method === fault || (method === 'setItem' && fault === 'quota') ||
          (fault === 'readOnly' && method !== 'getItem'))) fail(method)
      }
      return native.apply(this, args)
    }
  }
  // Inspect the rendered copy, including transient notices between clicks.
  function inspect() {
    const text = document.body?.innerText || ''
    audit.temporary ||= /progress is temporary|reloading will lose|won.t be saved|cannot save/i.test(text)
    for (const line of text.split('\n')) {
      if (/\b(?:saved|autosaved|saving|autosaving)\b/i.test(line) &&
        !/\b(?:not|couldn.t|won.t|wasn.t|isn.t|fail\w*|unable|unavailable|disabled|off)\b/i.test(line) &&
        !audit.claims.includes(line)) audit.claims.push(line)
    }
    requestAnimationFrame(inspect)
  }
  requestAnimationFrame(inspect)
}

async function scenario(name, { record, consent, fault, preferences } = {}, check) {
  const started = Date.now()
  const result = { name, fault, consent, phases: [], external: [], sockets: [], errors: [] }
  report.results.push(result)
  const localStorage = [{ name: 'unrelated', value: 'keep' }]
  if (record !== undefined) localStorage.push({ name: key, value: record })
  if (consent) localStorage.push({ name: consentKey, value: consent })
  if (preferences) localStorage.push({ name: preferencesKey, value: preferences })
  const context = await browser.newContext({
    viewport: { width: 1100, height: 710 }, serviceWorkers: 'block',
    storageState: { cookies: [], origins: [{ origin: url.origin, localStorage }] },
  })
  context.on('weberror', e => result.errors.push(e.error().message))
  const allowed = request => {
    const req = new URL(request.url())
    return req.origin === url.origin || ['data:', 'blob:'].includes(req.protocol)
  }
  context.on('request', request => {
    if (!allowed(request)) result.external.push(request.url())
  })
  await context.route('**/*', route => allowed(route.request()) ? route.continue() : route.abort())
  await context.routeWebSocket('**/*', socket => {
    result.sockets.push(socket.url())
    return socket.close()
  })
  await context.addInitScript(inject, { fault, key, origin: url.origin })
  const page = await context.newPage()
  page.setDefaultTimeout(8000)
  page.on('websocket', ws => result.sockets.push(ws.url()))
  const el = s => page.locator(s)
  const read = () => page.evaluate(() => storageAudit.record())
  const mark = async phase => {
    const snapshot = await page.evaluate(() => {
      const text = s => document.querySelector(s)?.innerText.trim()
      const { calls, failures, claims, temporary, record } = storageAudit
      return {
        title: text('#play small'), task: text('#task'), score: text('#score'),
        butterflies: text('#butterflies'), coins: text('#scoreHud')?.split('\n')[0],
        warning: document.body.innerText.split('\n').find(t => /temporary|reloading will lose/i.test(t)),
        temporary, claims, calls, failures, raw: record(),
      }
    })
    result.phases.push({ phase, ...snapshot })
    return snapshot
  }
  async function play(heading, friends, found = 0, coins = 0) {
    await el('#play').waitFor()
    assert.equal(await el('#play b').innerText(), 'Adventure')
    assert.equal(await el('#play small').innerText(), heading)
    await el('#play').click()
    await el('#hud').waitFor()
    assert.equal(await el('#roam').getAttribute('aria-pressed'), 'false')
    const hud = await mark(heading)
    assert.equal(hud.score, friends + '/5')
    assert.equal(hud.butterflies, found + '/30')
    assert.equal(Number(hud.coins), coins)
    return hud
  }
  async function pause() {
    await page.keyboard.press('Escape')
    await el('#panel.pause').waitFor()
    return mark('pause')
  }
  async function home() {
    await el('#panel [data-command=home]').click()
    await el('#play').waitFor()
    return mark('home')
  }
  async function recover() {
    await page.evaluate(() => sessionStorage.setItem('recover', '1'))
    await page.reload()
    await el('#play').waitFor()
    return mark('after reload')
  }
  async function approach() {
    await page.keyboard.down('w')
    try { await el('#near').filter({ hasText: 'Chai' }).waitFor() }
    finally { await page.keyboard.up('w') }
  }
  async function invite() {
    await el('#near').filter({ hasText: 'Chai' }).waitFor()
    await page.keyboard.press('e')
    await el('#score').filter({ hasText: '1/5' }).waitFor()
    await el('#scoreHud').filter({ hasText: '10' }).waitFor()
  }
  async function reset(beforeConfirm) {
    await el('#settings').click()
    await el('[data-command=restart]').click()
    await page.getByRole('button', { name: 'Keep my game' }).click()
    assert.equal(await read(), record, 'Cancel must preserve the entire previous record')
    await el('[data-command=restart]').click()
    if (beforeConfirm) await beforeConfirm()
    await el('[data-command=new]').click()
    await el('#hud').waitFor()
    const hud = await mark('start over')
    assert.deepEqual([hud.score, hud.butterflies, hud.coins], ['0/5', '0/30', '0'])
  }
  try {
    await page.goto(url.href)
    await el('#play').waitFor()
    await mark('initial')
    await check({ page, el, play, pause, home, recover, read, approach, invite, reset, mark })
    await mark('final')
    assert.equal(await page.evaluate(() => localStorage.getItem('unrelated')), 'keep')
    assert.deepEqual(result.errors, [], 'Uncaught error in the page')
    assert.deepEqual(result.external, [], 'Unexpected outbound requests')
    assert.deepEqual(result.sockets, [], 'Unexpected WebSocket')
    const failing = result.phases.filter(p => Object.keys(p.failures).length || p.temporary || p.warning)
    if (fault) assert.ok(failing.some(p => Object.keys(p.failures).length), 'Storage fault never reached')
    assert.deepEqual(failing.flatMap(p => p.claims), [], 'Claimed that unsaved progress was saved')
  } catch (err) {
    result.failure = err.message
    await mark('failure').catch(() => {})
    await page.screenshot({ path: out + '/' + name + '.png', timeout: 3000 }).catch(() => {})
    process.exitCode = 1
  } finally {
    await context.close()
    result.ms = Date.now() - started
    console.log((result.failure ? 'FAIL ' : 'PASS ') + name + ' ' + result.ms + 'ms', result.failure || '')
  }
}

let before, earned
async function fresh({ page, play, approach, pause, read, invite, recover }) {
  await play('Story', 0)
  await approach()
  await pause()
  before = await read()
  assert.deepEqual(JSON.parse(before).friends, [])
  await page.getByRole('button', { name: 'Resume' }).click()
  await invite()
  await pause()
  earned = await read()
  assert.deepEqual(JSON.parse(earned).friends, [0])
  await recover()
  const hud = await play('Continue', 1, 0, 10)
  assert.match(hud.task, /Toofan/)
}

async function unavailable({ page, el, play, approach, pause, home, recover }) {
  await play('Story', 0)
  await approach()
  const paused = await pause()
  assert.ok(paused.warning, 'Pause must explain temporary progress')
  await page.getByRole('button', { name: 'Resume' }).click()
  await el('#near').filter({ hasText: 'Chai' }).waitFor()
  await pause()
  await home()
  await play('Continue', 0)
  await el('#near').filter({ hasText: 'Chai' }).waitFor()
  const reloaded = await recover()
  assert.equal(reloaded.raw, earned, 'Do not overwrite an unreadable save')
  await play('Continue', 1, 0, 10)
}

async function unwritable({ play, invite, pause, home, recover }) {
  await play('Continue', 0)
  await invite()
  const paused = await pause()
  assert.ok(paused.warning, 'Pause must explain temporary progress')
  await home()
  await play('Continue', 1, 0, 10)
  const reloaded = await recover()
  assert.equal(reloaded.raw, before, 'A failed write must leave the prior record intact')
  await play('Continue', 0)
}

async function corrupt({ play, pause, home, recover, reset, read }) {
  await play('Story', 0)
  const paused = await pause()
  await home()
  await play('Continue', 0)
  if (paused.warning) {
    // Protect unreadable contents until the player explicitly chooses a clean save.
    await pause()
    await home()
    await reset()
    await pause()
  }
  const reloaded = await recover()
  assert.equal(reloaded.title, 'Continue', 'Confirmed Start over on writable storage must restore saving')
  assert.equal(JSON.parse(await read()).version, 1)
  await play('Continue', 0)
}

async function blockedClear({ reset, pause, home, recover, play }) {
  await reset()
  assert.ok((await pause()).warning)
  await home()
  await play('Continue', 0)
  assert.equal((await recover()).raw, earned)
  await play('Continue', 1, 0, 10)
}

async function changedWhileOpen({ page, play, pause, home, reset, recover }) {
  await play('Story', 0)
  await pause()
  await home()
  await reset(async () => {
    // A second tab repairs the same origin while the confirmation is open.
    const other = await page.context().newPage()
    await other.goto(url.href)
    await other.evaluate(({ key, earned }) => localStorage.setItem(key, earned), { key, earned })
    await other.close()
  })
  assert.ok((await pause()).warning)
  assert.equal((await recover()).raw, earned, 'Keep a newer save written by a second tab')
  await play('Continue', 1, 0, 10)
}

async function finishWithoutSaving({ page, el, play, home, mark, recover }) {
  assert.match(await el('#play em').innerText(), /amphitheatre/)
  await play('Continue', 5, 3, 44)
  await el('#near').filter({ hasText: 'Nap with your friends' }).waitFor()
  await page.keyboard.press('z')
  await el('#reunion').waitFor({ timeout: 15000 })
  assert.ok(await el('#reunion-warning').isVisible())
  await el('#your-run').click()
  await el('#panel.finish').waitFor({ timeout: 4000 })
  assert.ok((await mark('finish')).warning, 'The ending must explain temporary progress')
  await home()
  assert.match(await el('#play em').innerText(), /Sunset nap complete/)
  assert.match((await play('Continue', 5, 3, 44)).task, /Explore campus/)
  assert.equal(JSON.parse((await recover()).raw).finished, false)
  assert.match((await play('Continue', 5, 3, 44)).task, /Amphitheatre/)
}

const legacy = JSON.stringify({
  version: 1, player: { x: -10, z: 58, angle: .38 }, friends: [0, 1],
  found: [5, 6, 21], climbs: [2], visits: [0, 3], purse: { coins: 44, best: 32, longest: 3 },
})
async function migrate({ play, pause, recover, read }) {
  const hud = await play('Continue', 2, 3, 44)
  assert.match(hud.task, /Nimbu/)
  await pause()
  const saved = JSON.parse(await read())
  assert.equal(saved.physical, true)
  assert.ok(Math.abs(saved.player.z - 161.8037383) < .01)
  assert.deepEqual(saved.climbs, [2])
  assert.deepEqual(saved.visits, [0, 3])
  assert.deepEqual([saved.purse.best, saved.purse.longest], [32, 3])
  await recover()
  await play('Continue', 2, 3, 44)
  await pause()
  assert.deepEqual(JSON.parse(await read()).player, saved.player, 'Migration must run just once')
}

try {
  for (const [name, preferences, kept] of [
    ['array-settings', '[]', {}],
    ['mixed-settings', '{"touch":"false","sound":false,"hints":0,"motion":"false","names":1,"starter":true,"tried":["sit",{},["roll"],"other","sit"]}',
      { sound: false, starter: true, tried: ['sit'] }],
  ]) {
    await scenario(name, { preferences }, async ({ page, el, recover }) => {
      await el('#settings').click()
      const touch = el('[data-setting=touch]')
      assert.equal(await touch.isChecked(), false)
      assert.equal(await el('[data-setting=hints]').isChecked(), true)
      await touch.check()
      await recover()
      await el('#settings').click()
      assert.equal(await touch.isChecked(), true)
      const disk = await page.evaluate(key => JSON.parse(localStorage.getItem(key)), preferencesKey)
      assert.deepEqual(disk, { ...kept, touch: true })
    })
  }
  // Generate the two current-version fixtures through the public controls.
  await scenario('fresh', {}, fresh)
  assert.ok(before && earned, 'Missing browser-generated test saves')
  const completed = {
    ...JSON.parse(earned), friends: [0, 1, 2, 3, 4], found: [5, 6, 21], visits: [0, 3],
    climbs: [2], finished: true, target: null, purse: { ...JSON.parse(earned).purse, coins: 44, worn: 0, best: 32, longest: 3 },
  }
  const stage = JSON.stringify({
    ...completed, finished: false, target: { type: 'stage', index: 0 },
    player: { x: -27.897196, z: 1, angle: 0 },
  })
  const cases = [
    ['quota-ending', { record: stage, fault: 'quota', consent: 'allow' }, finishWithoutSaving],
    ['denied-property', { record: earned, fault: 'property' }, unavailable],
    ['thrown-read', { record: earned, fault: 'getItem' }, unavailable],
    ['thrown-write', { record: before, fault: 'setItem' }, unwritable],
    ['quota', { record: before, fault: 'quota' }, unwritable],
    ['invalid-json', { record: '{"version":1,' }, corrupt],
    ['empty-record', { record: '{"version":1}' }, corrupt],
    ['other-tab', { record: '{"version":1,' }, changedWhileOpen],
    ['choose-mode', { record: earned }, async ({ el, pause, play, read, recover }) => {
      await el('#roamStart').click()
      await el('#roam[aria-pressed=true]').waitFor()
      assert(await el('#quest').isHidden())
      await pause()
      await recover()
      const hud = await play('Continue', 1, 0, 10)
      assert.match(hud.task, /Toofan/)
      await pause()
      const resumed = JSON.parse(await read())
      for (const key of ['friends', 'found', 'climbs', 'visits', 'purse', 'player']) {
        assert.deepEqual(resumed[key], JSON.parse(earned)[key], 'Switching mode lost ' + key)
      }
    }],
    ['legacy-allow', { record: legacy, consent: 'allow' }, migrate],
    ['legacy-solo', { record: legacy, consent: 'solo' }, migrate],
    ['previous-allow', { record: earned, consent: 'allow' }, async ({ play, pause, home, recover }) => {
      await play('Continue', 1, 0, 10)
      await pause()
      await home()
      await recover()
      await play('Continue', 1, 0, 10)
    }],
    ['clear', { record: JSON.stringify(completed) }, async ({ reset, recover, play, read }) => {
      await reset()
      await recover()
      const hud = await play('Continue', 0)
      assert.match(hud.task, /Chai/)
      const clean = JSON.parse(await read())
      for (const field of ['friends', 'found', 'visits', 'climbs']) assert.deepEqual(clean[field], [])
      assert.equal(clean.finished, false)
      assert.deepEqual([clean.purse.coins, clean.purse.worn, clean.purse.best, clean.purse.longest], [0, -1, 0, 0])
    }],
    ['blocked-clear', { record: earned, fault: 'readOnly' }, blockedClear],
    ['quota-clear', { record: earned, fault: 'quota' }, blockedClear],
  ]
  async function worker() {
    while (cases.length) await scenario(...cases.shift())
  }
  await Promise.all([worker(), worker()])
} finally {
  await browser.close()
  report.ms = Date.now() - started
  await writeFile(out + '/report.json', JSON.stringify(report, null, 2) + '\n')
  console.log('Storage checks ' + report.ms + 'ms · ' + out + '/report.json')
}
