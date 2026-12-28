#!/usr/bin/env node
// node Unity/cli.mjs check|mac|web|win
// UNITY_EDITOR may point to Unity.app or its executable. UNITY_TIMEOUT_MS defaults to 40 minutes.
import {ProjectLocked,editorPaths,runJob,withProjectLock} from './Export/job.mjs'
import {accessSync, closeSync, constants, createReadStream, openSync, readFileSync, statSync} from 'node:fs'
import {join, relative, resolve} from 'node:path'
import {createInterface} from 'node:readline'
import {fileURLToPath} from 'node:url'

const project = fileURLToPath(new URL('.', import.meta.url))
const root = resolve(project, '..')
const logs = join(root, 'checks', 'engine')
const targets = {check: 'osxuniversal', mac: 'osxuniversal', web: 'webgl', win: 'win64'}
const command = process.argv[2]
const deadline = Number(process.env.UNITY_TIMEOUT_MS ?? 40 * 60 * 1000)

function findEditor() {
  let candidates = [process.env.UNITY_EDITOR]
  if (!candidates[0]) {
    const settings = readFileSync(join(project, 'ProjectSettings', 'ProjectVersion.txt'), 'utf8')
    const version = /^m_EditorVersion:\s*([0-9]+\.\d+\.\d+[a-z]\d+)\s*$/m.exec(settings)?.[1]
    if (!version) return
    candidates = editorPaths(version)
  }
  for (const path of candidates) {
    const file = /\.app\/?$/.test(path) ? join(path, 'Contents/MacOS/Unity') : resolve(path)
    try {
      accessSync(file, constants.X_OK)
      if (statSync(file).isFile()) return file
    } catch { /* Try the next installation. */ }
  }
}

// Never echo arbitrary editor messages, credentials or absolute paths.
const reasons = [
  [/no valid (?:unity )?licen[cs]e|licen[cs](?:e|ing).*(?:fail|invalid|denied|expired|unavailable)|failed to (?:activate|obtain).*licen/i, 'Unity license unavailable'],
  [/another Unity instance|project is already open/i, 'project already open in Unity'],
  [/not installed.*support|build target.*(?:unsupported|not supported|not installed|unavailable)|module.*not loaded/i, 'target support unavailable'],
  [/failed to resolve packages|error.*resolving packages/i, 'package resolution failed'],
  [/executeMethod.*(?:not found|could not|exception|failed)/i, 'build method failed'],
  [/no space left on device|disk full/i, 'out of disk space'],
]
async function inspect(file) {
  let marker = false, fatal, error
  const lines = createInterface({input: createReadStream(file), crlfDelay: Infinity})
  for await (const line of lines) {
    if (line.trim() === 'HUMMER_OK ' + command) marker = true
    // Unity can log failures after the build method returns and exit with code zero.
    const code = /\berror\s+(CS\d{4,5})\b/i.exec(line)
    if (code) fatal = 'compiler error ' + code[1]
    else if (/\bShader error in\b/i.test(line)) fatal = 'shader compilation failed'
    else if (!fatal && /^InvalidOperationException: Adventure parity:/.test(line)) fatal = 'adventure regression'
    else if (!fatal && /scripts have compiler errors|script compilation failed/i.test(line)) fatal = 'script compilation failed'
    else if (!fatal && /BuildFailedException|Build completed with a result of .?(failed|cancell?ed)/i.test(line)) fatal = 'unsuccessful build'
    // Unity Hub may refresh entitlements after a transient IPC warning.
    if (error==='Unity license unavailable' && /Successfully (updated license|resolved entitlement details)/i.test(line)) error=undefined
    if (!error) error = reasons.find(([pattern]) => pattern.test(line.slice(0, 2048)))?.[1]
  }
  return {marker, fatal, error}
}

async function build(editor, file, signal) {
  const method = command[0].toUpperCase() + command.slice(1)
  const args = ['-batchmode', '-quit', '-nographics', '-buildTarget', targets[command],
    '-projectPath', project, '-executeMethod', 'Hummer.Game.Editor.HummerBuild.' + method, '-logFile', file]
  const {code, stopped} = await runJob(editor, args, {cwd: root, stdio: 'ignore', signal, timeout: deadline})
  if (stopped) return stopped === 'launch failed' ? 'editor launch failed' : stopped
  const {marker, fatal, error} = await inspect(file)
  if (signal.aborted) return 'interrupted'
  if (fatal) return fatal
  if (code !== 0 || !marker) return error || (code !== 0 ? 'editor failed' : 'missing success marker')
}

function fail(message) {
  process.exitCode = 1
  console.error(message)
}

async function main() {
  if (process.argv.length !== 3 || !Object.hasOwn(targets, command))
    return fail('Usage: node Unity/cli.mjs check|mac|web|win')
  if (!Number.isInteger(deadline) || deadline < 1 || deadline > 2147483647)
    return fail('UNITY_TIMEOUT_MS must be a positive integer up to 2147483647.')
  const editor = findEditor()
  if (!editor) return fail('Matching Unity editor unavailable. Set UNITY_EDITOR to Unity.app or its executable.')
  await withProjectLock(logs, async signal => {
    const file = join(logs, 'unity-' + command + '-' + Date.now() + '-' + process.pid + '.log')
    closeSync(openSync(file, 'wx', 0o600))
    const error = await build(editor, file, signal)
    const path = relative(root, file)
    if (error) return fail('Unity ' + command + ' failed (' + error + '). See ' + path)
    console.log('HUMMER_OK ' + command + ' · ' + path)
  })
}

main().catch(e => fail(e instanceof ProjectLocked ? e.message : 'Unity command failed. Check project settings and local log permissions.'))
