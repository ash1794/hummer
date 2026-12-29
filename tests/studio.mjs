import assert from 'node:assert/strict'
import {mkdtempSync,mkdirSync,rmSync,writeFileSync,symlinkSync,readdirSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import sharp from 'sharp'
import {verifyExchange,verifyPhotoSounds} from './studio/unity-sound.mjs'
import {verifyPhoto} from './studio/unity-visuals.mjs'
import {auditCoverage,suite} from '../production/suites.mjs'
import {coveredBy,promises} from '../production/intent.mjs'
import {find,locate} from '../production/find.mjs'
import {execute} from '../production/process.mjs'
import {freeze,measure,unchanged} from '../production/artifact.mjs'
import {checkPackaging} from './studio/packaging.mjs'
import {checkReview} from './studio/review.mjs'

// A complete JPEG, even one much larger than 9 KB, can be a blank frame.
const blank=await sharp({create:{width:1920,height:1080,channels:3,background:'#000'}})
  .jpeg({quality:96,chromaSubsampling:'4:4:4'}).toBuffer()
assert(blank.length>9000)
await assert.rejects(verifyPhoto(blank,[1920,1080]),/Blank or flat/)
await assert.rejects(verifyPhoto(blank,[390,844]),/wrong size/)
const validAudio=[235,245,235,290,245].map(ms=>({ms}))
verifyPhotoSounds(validAudio,2)
verifyPhotoSounds(validAudio.slice(0,3),'waiting')
for(const broken of [validAudio.slice(0,-1),[...validAudio,{ms:245}],validAudio.slice(1)])
  assert.throws(()=>verifyPhotoSounds(broken,2),/Unexpected phone/)
assert.throws(()=>verifyPhotoSounds(validAudio,'waiting'),/Unexpected phone/)
const voice={ms:862,at:2},heart={ms:640,at:2.55},answer={ms:1488,at:2.83}
verifyExchange([voice,heart,answer],true)
verifyExchange([voice,answer],false)
for(const broken of [[voice,heart],[voice,heart,answer,answer],[voice,heart,voice],[voice,heart,{...answer,at:2.1}],[voice,answer]])
  assert.throws(()=>verifyExchange(broken,true))
assert.throws(()=>verifyExchange([voice,heart,answer],false),/wrong mode/)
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
  ['tests/unity-play.mjs','class'],
  ['tests/unity-leaves.mjs','evening'],
  ['Unity/Assets/Hummer/Runtime/LeafTrails.cs','evening'],
  ['tests/unity-stats.mjs','evening'],
  ['tests/unity-campus-shader.mjs','campus'],
  ['Unity/Export/portable.py','delivery']
])assert(coveredBy([file]).includes(area),file)
assert.match(locate('Unity/Assets/Hummer/Runtime/AdventureReview.cs#ReviewLawn'),/:\d+  ReviewLawn$/)
const moved=coveredBy(['src/cat.js'])
assert(moved.includes('likeness')&&moved.includes('motion'))
for(const k of Object.keys(promises))assert(suite('unit',{focus:[k]}).length)
const steps=suite('unit')
assert.equal(new Set(steps.map(t=>t.name)).size,steps.length)
for(const path of ['tests/unity-cli.mjs','tests/unity-published-fixture.mjs','tests/unity-stats.mjs',
  'tests/unity-campus-shader.mjs','Unity/Web/package.test.mjs','Unity/Export/portable.test.py'])
  assert(suite('unit',{focus:['delivery']}).some(t=>t.args[0]===path),path)
const auditArgs=options=>suite('unit',options).find(t=>t.name==='unit-source-audit').args
assert.deepEqual(auditArgs({}),['tests/source-audit.mjs','--snapshot'])
assert.deepEqual(auditArgs({full:true,repo:'release'}),['tests/source-audit.mjs','release'])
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
