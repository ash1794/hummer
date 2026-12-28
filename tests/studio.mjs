import assert from 'node:assert/strict'
import {mkdtempSync,mkdirSync,rmSync,writeFileSync,symlinkSync,readdirSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {auditCoverage,suite} from '../production/suites.mjs'
import {coveredBy,promises} from '../production/intent.mjs'
import {find,locate} from '../production/find.mjs'
import {execute} from '../production/process.mjs'
import {freeze,measure,unchanged} from '../production/artifact.mjs'
import {checkPackaging} from './studio/packaging.mjs'
import {checkReview} from './studio/review.mjs'

const coverage=auditCoverage()
assert(coverage.resources>=10)
assert.throws(()=>auditCoverage([...readdirSync('tests'),'lost-suite.mjs']),/Unassigned lost-suite/)
assert.throws(()=>auditCoverage([]),/Missing/)
assert.throws(()=>locate('src/physics.js#gone'),/missing section/)
assert.throws(()=>locate('../outside'),/path/)
for(const [q,id] of [
  ['his profile and eyes','model/intended-character.json'],['left thumb starts too fast','src/controls.js'],
  ['tail feels stiff','src/plume.js'],['old save','src/progress.js'],['campus nostalgia','design/CAMPUS-AUDIT.md'],
  ['credit on Git','ops/SOURCE-RELEASE.md']
])assert(find(q)[0].refs[0].startsWith(id),q)
assert.deepEqual(find('zzz'),[])
for(const [file,area] of [
  ['Unity/Assets/Hummer/Character/HummerShape.cs','likeness'],
  ['Unity/Assets/Hummer/Runtime/ClassSnapshot.cs','class'],
  ['Unity/Export/courtyards.mjs','campus'],
  ['Unity/Assets/Hummer/Adventure/CampusFriends.Run.cs','evening'],
  ['tests/unity-play.mjs','class']
])assert(coveredBy([file]).includes(area),file)
assert.match(locate('Unity/Assets/Hummer/Runtime/AdventureReview.cs#ReviewLawn'),/:\d+  ReviewLawn$/)
const moved=coveredBy(['src/cat.js'])
assert(moved.includes('likeness')&&moved.includes('motion'))
for(const k of Object.keys(promises))assert(suite('unit',{focus:[k]}).length)
assert.throws(()=>suite('ship',{url:'https://example.invalid/'}))
assert.throws(()=>suite('play',{url:'http://127.0.0.1:8000/something'}))
const variants=suite('ship',{url:'http://127.0.0.1:5678/',dir:'example',full:true})
assert.equal(new Set(variants.map(v=>v.name)).size,variants.length)
assert.deepEqual(new Set(variants.map(v=>v.env.PLAYER_ENGINE).filter(Boolean)),new Set(['chromium','webkit','firefox']))

const dir=mkdtempSync(join(tmpdir(),'studio-'))
try{
  const site=join(dir,'site')
  mkdirSync(site)
  const opt={cwd:dir,logDir:dir,signal:new AbortController().signal}
  const fake=(name,js,timeout=5)=>execute({name,cmd:process.execPath,args:['-e',js],timeout},opt)
  assert((await fake('clean','console.log("ok")')).ok)
  assert(!(await fake('failure','process.exit(1)')).ok)
  assert.equal((await fake('hung','setInterval(()=>{},500)',.25)).reason,'timeout')
  for(const file of ['index.html','postcard.jpg','licenses.txt'])writeFileSync(join(site,file),'candidate')
  const build=measure(site)
  assert.throws(()=>freeze(site,{command:'candidate',passed:false},dir),/completed/)
  writeFileSync(join(site,'index.html'),'different')
  assert.throws(()=>unchanged(site,build),/changed/)
  writeFileSync(join(site,'index.html'),'candidate')
  checkPackaging(dir,site,build)
  await checkReview(dir)
  writeFileSync(join(site,'secret.txt'),'unapproved')
  assert.throws(()=>unchanged(site,build),/changed/)
  symlinkSync(join(dir,'clean.log'),join(site,'link.txt'))
  assert.throws(()=>measure(site),/Unexpected/)
}finally{rmSync(dir,{recursive:true,force:true})}
console.log('Routing, origin isolation, child failure, timeout, stale bytes and package boundary verified')
