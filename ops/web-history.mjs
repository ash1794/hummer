// Match version labels to archived Unity pages without publishing or making
// any network requests. Source changes and releases need separate evidence.
import {readFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import assert from 'node:assert/strict'

const version=readFileSync(new URL('../Unity/GAME_VERSION',import.meta.url),'utf8').trim()
const notes=readFileSync(new URL('../CHANGELOG.md',import.meta.url),'utf8')

export function releases(markdown=notes) {
  const entries=new Map()
  let label,first,local
  for (const line of markdown.split(/\r?\n/)) {
    const heading=/^## (\d+\.\d+\.\d+) · (.+)$/.exec(line)
    if(heading){
      label=heading[1]
      first??=label
      local=heading[2]==='In development'
    }
    if(!line.startsWith('Website build '))continue
    const id=/^Website build `([0-9a-f]{24})` · /.exec(line)?.[1]
    assert(label&&id&&/\/commit\/[a-f0-9]{7,40}\)/.test(line),'Missing website ID or source link')
    assert(!local,'Unreleased work cannot claim a website build')
    assert(!entries.has(id),'Repeated website build '+id)
    entries.set(id,label)
  }
  assert.equal(first,version,'Add the current Unity version to the changelog')
  assert(entries.size,'Missing website history')
  return entries
}

export function checkPage(page,entries=releases(),latest=false){
  const labels=[...page.matchAll(/productVersion:\s*'([^']+)'/g)]
  const ids=[...page.matchAll(/const build = '\/unity\/build\/([a-f0-9]{24})'/g)]
  assert(labels.length===1&&ids.length===1,'Expected one Unity version and build ID')
  const id=ids[0][1]
  assert(entries.has(id),'Website build missing from changelog')
  assert.equal(labels[0][1],entries.get(id),'Website label differs from changelog')
  if(latest)assert.equal(id,entries.keys().next().value,'Website page differs from latest recorded release')
  return id
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const entries=releases()
  const files=process.argv.slice(2)
  const latest=files[0]==='--published'
  if(latest){files.shift();assert.equal(files.length,1,'Supply the saved website response')}
  for(const file of files){
    const id=checkPage(readFileSync(file,'utf8'),entries,latest)
    console.log(entries.get(id),id)
  }
  console.log(entries.size+' website builds recorded · current project '+version)
}
