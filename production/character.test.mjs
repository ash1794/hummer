// node --test production/character.test.mjs
import assert from 'node:assert/strict'
import {mkdtemp,readFile,rm,writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import test from 'node:test'
import {options,compatible,produce} from './character.mjs'
import {route} from './character-scene.mjs'
import {gallery} from './character-page.mjs'

test('the command only accepts loopback development roots',()=>{
  for(const host of ['localhost','127.0.0.1','[::1]']){
    const args=['http://'+host+':5173/','out']
    assert.equal(options(args).film,false)
    assert(options([...args,'--film','--compare','previous']).film)
  }
  const authority=(login,host)=>new URL('http://'+host).protocol+'//'+login+'@'+host
  for(const url of ['https://example.org','http://127.0.0.1.example.org',authority('127.0.0.1','outside.test'),
    authority('user:pass','localhost'),'file:'+'///tmp','ftp://localhost','http://localhost/other','http://localhost/?redirect=1'])
    assert.throws(()=>options([url,'out']),/loopback/)
})

test('reject a mismatched shot or viewport before pairing',()=>{
  const shots=[{view:'phone',name:'turn',frame:78,width:561,height:1215}]
  compatible({shots},shots)
  for(const ob of [{name:'walk'},{frame:79},{width:390},{view:'desktop'}])
    assert.throws(()=>compatible({shots},[{...shots[0],...ob}]),/same views/)
  for(const time of Object.keys(route.stills))assert(+time>0&&+time<=route.frames)
  const html=gallery({shots,folder:'take-123456',film:false,route},null)
  assert.match(html,/Character proof/)
  assert.doesNotMatch(html,/https?:\/\/|file:\/\//)
})

test('leave an unrelated index untouched without launching a browser',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'hummer-proof-'))
  t.after(()=>rm(dir,{recursive:true,force:true}))
  const name=join(dir,'index.html')
  await writeFile(name,'Original')
  await assert.rejects(produce(['http://localhost:5173',dir]),/unrelated/)
  assert.equal(await readFile(name,'utf8'),'Original')
})
