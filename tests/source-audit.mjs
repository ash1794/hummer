// Requires Git, Node and this project's committed solo inputs. Everything
// written by the test lives under a fresh, disposable checks/ directory.
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {appendFileSync,existsSync,lstatSync,mkdirSync,mkdtempSync,readFileSync,readdirSync,rmSync,writeFileSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'

const tool=fileURLToPath(new URL('../ops/source-audit.mjs',import.meta.url))
const project=resolve(process.argv[2]??'.')
const checks=resolve('checks')
mkdirSync(checks,{recursive:true})
const base=mkdtempSync(join(checks,'source-audit-'))
const first=join(base,'candidate'),second=join(base,'repeat'),safe=join(base,'safe')
const user='Example'+'Canary290',mail=user+'@'+'example.invalid',token=['gh','p_','x'.repeat(31)].join('')
const env={...process.env,GIT_CONFIG_GLOBAL:process.platform==='win32'?'NUL':'/dev/null',GIT_CONFIG_NOSYSTEM:'1',
  GIT_TERMINAL_PROMPT:'0',GIT_AUTHOR_NAME:user,GIT_COMMITTER_NAME:user,GIT_AUTHOR_EMAIL:mail,GIT_COMMITTER_EMAIL:mail}
for(const key of Object.keys(env))if(/^GIT_(DIR|WORK_TREE|COMMON_DIR|INDEX_FILE|OBJECT_DIRECTORY|ALTERNATE_OBJECT_DIRECTORIES|CONFIG_)/.test(key)&&!['GIT_CONFIG_GLOBAL','GIT_CONFIG_NOSYSTEM'].includes(key))delete env[key]
function git(...args){
  const r=spawnSync('git',['-C',first,...args],{env,encoding:'utf8'})
  assert.equal(r.status,0,'Synthetic Git setup')
  return r.stdout.trim()
}
function audit(repo,args=[],code=0){
  const result=spawnSync(process.execPath,[tool,'--repo',repo,...args],{encoding:'utf8',env})
  assert.equal(result.status,code,'Audit exit code')
  assert(result.stderr===''&&![user,mail,base,token].some(value=>result.stdout.includes(value)),'Audit disclosed a value')
  return JSON.parse(result.stdout)
}
function inventory(root){
  return readdirSync(root,{recursive:true}).filter(path=>{
    const stat=lstatSync(join(root,path))
    assert(!stat.isSymbolicLink())
    return stat.isFile()
  }).sort()
}
function same(a,b){
  const paths=inventory(a)
  assert.deepEqual(paths,inventory(b))
  for(const path of paths)assert(readFileSync(join(a,path)).equals(readFileSync(join(b,path))),'Export bytes changed')
}
const contains=(result,type)=>result.findings.some(item=>item.type===type&&item.count>0)
try{
  const {candidate}=audit(project,['--export',first])
  assert.deepEqual(candidate.findings,[])
  const paths=inventory(first).map(path=>path.replaceAll('\\','/'))
  assert.equal(paths.length,candidate.files)
  assert(paths.includes('public/licenses.txt')&&paths.includes('src/actors.js'))
  const home=readFileSync(join(first,'index.html'),'utf8')
  assert(home.includes('id="coffee" hidden')&&!home.includes('data-upi='))
  assert(!paths.some(p=>/\.(?:html|js)$/.test(p)&&readFileSync(join(first,p),'utf8').includes('ash1794@icici')))
  assert(!paths.some(p=>/^(?:server|tests|checks|studio|production|tools|ops|node_modules|dist|design|\.git)\//.test(p)))
  assert(!paths.some(p=>/^src\/(?:visitors|walk|sharing)\./.test(p)))
  assert.equal(paths.filter(p=>p.startsWith('model/')).length,2)
  const lock=JSON.parse(readFileSync(join(first,'package-lock.json')))
  assert(!Object.keys(lock.packages).some(p=>/\/(?:ws|sharp|playwright|@ffmpeg-installer|gltf-validator)(?:\/|$)/.test(p)))
  audit(project,['--export',second])
  same(first,second)
  assert(contains(audit(project,['--export',first],2).candidate,'destination-exists'))
  same(first,second)

  // Add an isolated repo only to the disposable copy. A second ref has
  // sensitive commits absent from its default branch and an annotated tag.
  git('init','--quiet','--template=','--initial-branch=main')
  git('add','-f','.')
  git('commit','-qm','Initial fixture')
  git('switch','-qc','other')
  mkdirSync(join(first,'studio','private'),{recursive:true})
  writeFileSync(join(first,'studio','private',user+'.mov'),Buffer.from('0000ftypEX'+'IF\0'))
  writeFileSync(join(first,'private.txt'),[mail,token,'/Us'+'ers/'+user+'/capture','C:'+'\\Users\\'+user,'access_'+'token='+token].join('\n'))
  git('add','-f','studio','private.txt')
  git('commit','-qm','Seed '+token)
  git('tag','-a','test-tag','-m','Synthetic tag')
  git('update-ref','refs/notes/'+user,git('rev-parse','HEAD:private.txt'))
  git('switch','-q','main')
  for(const dir of ['production','studio','tools']){
    mkdirSync(join(first,dir),{recursive:true})
    writeFileSync(join(first,dir,user+'.txt'),token)
  }
  // Untracked and modified working files cannot enter the snapshot.
  const game=join(first,'src','game.js')
  appendFileSync(game,'\n// '+mail+' '+token)
  const report=audit(first,['--export',safe])
  same(second,safe)
  for(const type of ['author-name','author-email','committer-email'])assert(contains(report.head,type),type)
  for(const type of ['tagger-name','tagger-email','unapproved-media','exif-or-location','private-path',
    'email','credential','auth-value','personal-path','message-credential'])assert(contains(report.history,type),type)
  const strict=join(base,'strict')
  audit(first,['--strict','--export',strict],1)
  assert(!existsSync(strict))
  const sibling=join(first,'public',user+'.jpeg')
  writeFileSync(sibling,Buffer.from([255,216,255,0]))
  git('add','-f','public')
  git('commit','-qm','Unknown runtime asset')
  assert(contains(audit(first,['--verify'],2).candidate,'public-asset-needs-review'))
  git('rm','-q','public/'+user+'.jpeg')
  git('add','src/game.js')
  git('commit','-qm','Seed runtime file')
  const denied=join(base,'denied')
  const rejection=audit(first,['--export',denied],2)
  assert(contains(rejection.candidate,'credential')&&!existsSync(denied))
  const model='model/hummer-coat.glb'
  writeFileSync(game,readFileSync(join(second,'src','game.js')))
  appendFileSync(join(first,model),'changed')
  git('add','src/game.js',model)
  git('commit','-qm','Replace runtime model')
  assert(contains(audit(first,['--verify'],2).candidate,'asset-digest-changed'))
  // A synthetic link in the Git index works even on Windows.
  const blob=git('rev-parse','HEAD:src/game.js')
  git('update-index','--cacheinfo','120000,'+blob+',src/game.js')
  git('commit','-qm','Link instead of source')
  const linked=audit(first,['--export',denied],2)
  assert(contains(linked.head,'symbolic-link')&&contains(linked.candidate,'missing-or-irregular')&&!existsSync(denied))
  console.log('Source audit, redaction, history-only refs, deterministic export and rejection checks passed.')
}finally{rmSync(base,{recursive:true,force:true})}
