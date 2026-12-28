// --snapshot tests the reviewed working inputs without relying on Git history.
// With a repository argument, also exercise that repository's committed tree.
// All writes are confined to disposable checks/ directories.
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {appendFileSync,existsSync,lstatSync,mkdirSync,mkdtempSync,readFileSync,readdirSync,rmSync,writeFileSync} from 'node:fs'
import {dirname,join,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'

const tool=fileURLToPath(new URL('../ops/source-audit.mjs',import.meta.url))
const root=fileURLToPath(new URL('../',import.meta.url))
const snapshot=process.argv[2]==='--snapshot'
const checks=join(root,'checks')
mkdirSync(checks,{recursive:true})
const base=mkdtempSync(join(checks,'source-audit-'))
const first=join(base,'candidate'),second=join(base,'repeat'),safe=join(base,'safe')
const user='Example'+'Canary290',mail=user+'@'+'example.invalid',token=['gh','p_','x'.repeat(31)].join('')
const payer='Pay'+'Fixture534',exampleValue='Synthetic'+'Service458',privateName='Fixture'+'Path613'
const redacted=[user,mail,base,token,payer,exampleValue,privateName]
const destination=readFileSync(join(root,'index.html'),'utf8').match(/id="coffee" data-upi="([^"]+)"/)?.[1]
if(destination)redacted.push(destination)
const env=Object.fromEntries(Object.entries(process.env).filter(([key])=>!/^GIT_/i.test(key)))
Object.assign(env,{GIT_CONFIG_GLOBAL:process.platform==='win32'?'NUL':'/dev/null',GIT_CONFIG_NOSYSTEM:'1',
  GIT_TERMINAL_PROMPT:'0',GIT_ALLOW_PROTOCOL:'',GIT_AUTHOR_NAME:user,GIT_COMMITTER_NAME:user,
  GIT_AUTHOR_EMAIL:mail,GIT_COMMITTER_EMAIL:mail})
function runGit(repo,...args){
  const r=spawnSync('git',['-C',repo,'-c','commit.gpgSign=false','-c','tag.gpgSign=false',...args],{env,encoding:'utf8'})
  assert.equal(r.status,0,'Synthetic Git setup')
  return r.stdout.trim()
}
const git=(...args)=>runGit(first,...args)
function seed(){
  // The staged studio workspace has no .git directory. Project only the
  // reviewed inputs into a new, local repo in the supported nested layout.
  const repo=join(base,'inputs')
  const {modules,assets}=JSON.parse(readFileSync(join(root,'ops/source-scope.json')))
  for(const name of ['index.html','package.json','package-lock.json',...modules,...Object.keys(assets)]){
    assert(/^(?:[\w-]+\/)*[\w-]+\.[a-z0-9]+$/.test(name))
    let file=root
    for(const part of name.split('/')){
      file=join(file,part)
      assert(!lstatSync(file).isSymbolicLink(),'Linked fixture input')
    }
    const copy=join(repo,'production',name)
    mkdirSync(dirname(copy),{recursive:true})
    writeFileSync(copy,readFileSync(file))
  }
  runGit(repo,'init','--quiet','--template=','--initial-branch=main')
  runGit(repo,'add','-f','production')
  runGit(repo,'commit','-qm','Reviewed inputs')
  return repo
}
function audit(repo,args=[],code=0){
  const result=spawnSync(process.execPath,[tool,'--repo',repo,...args],{encoding:'utf8',env})
  assert.equal(result.status,code,'Audit exit code')
  assert(result.stderr===''&&!redacted.some(value=>result.stdout.includes(value)),'Audit disclosed a value')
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
const contains=(result,type,path)=>result.findings.some(item=>item.type===type&&item.count>0&&(!path||item.path===path))

async function cleanBuild(){
  const {checkNotices}=await import('./release.mjs')
  const notices=readFileSync(join(first,'public/licenses.txt'),'utf8')
  checkNotices(notices)
  for(const required of ['Advanced Micro Devices','Michal Drobot','FLOAT APPROXIMATIONS']){
    assert.throws(()=>checkNotices(notices.replace(required,'')),/FSR 1/)
  }
  // Use the candidate's generated config and the already installed, pinned
  // Vite. Keep output and dependencies out of the exported source tree.
  const dir=join(base,'dist'),index=join(dir,'index.html')
  const build=spawnSync(process.execPath,[join(root,'node_modules/vite/bin/vite.js'),'build',
    '--configLoader','native','--outDir',dir,'--logLevel','silent'],{cwd:first,env})
  assert.equal(build.status,0,'Export build failed')
  function verify(flags,failure){
    const {status,stdout,stderr}=spawnSync(process.execPath,[join(root,'tests/release.mjs'),dir,...flags],{env,encoding:'utf8'})
    assert(!redacted.some(value=>(stdout+stderr).includes(value)),'Build verification disclosed a value')
    if(failure)assert(status===1&&stderr.includes(failure),'Wrong release rejection')
    else assert(status===0&&stdout.includes('Candidate matches'),'Clean export must match the independent build')
  }
  const original=readFileSync(index,'utf8')
  const mismatch='Candidate differs: index.html'
  verify(['--exported'])
  verify([],mismatch)
  const extra=join(dir,privateName+'.txt')
  writeFileSync(extra,'unreviewed')
  verify(['--exported'],'Candidate has extra, missing or stale files')
  rmSync(extra)
  appendFileSync(index,' ')
  verify(['--exported'],mismatch)
  writeFileSync(index,original.replace('id="coffee" hidden','id="coffee" data-upi="'+payer+'@upi"'))
  verify(['--exported'],mismatch)
}

function deniedSources(paths,denied){
  const modules=paths.filter(path=>/^src\/.*\.js$/.test(path)&&!['src/class-photo.js','src/scorecard.js','src/game.js'].includes(path))
  function reject(cases){
    const names=modules.slice(0,cases.length)
    assert.equal(names.length,cases.length)
    for(const [i,[,body]] of cases.entries())writeFileSync(join(first,names[i]),body)
    git('add','--',...names)
    git('commit','-qm','Synthetic source findings')
    const {head,candidate}=audit(first,['--export',denied],2)
    assert(!existsSync(denied))
    for(const [i,[type]] of cases.entries()){
      for(const result of [head,candidate])assert(contains(result,type,names[i]),type+' in fixture '+i)
    }
    git('restore','--source=HEAD~','--staged','--worktree','--',...names)
    git('commit','-qm','Restore reviewed inputs')
  }
  // These are ordinary text modules with no other reason to block export.
  reject(['icici','upi','okaxis','ybl','futurebank'].map(bank=>['payment-handle',payer+'@'+bank]).concat([
    ['payment-handle','// '+payer+'%40UPI.'],
    ['payment-handle','/*'+payer+'@future-bank*/'],
    ['payment-handle','<meta name="hummer-india" content="">'],
    ['payment-handle','<a data-upi="encoded">']
  ]))
  const binary=(value,encoding='ascii',offset=1)=>Buffer.concat([Buffer.alloc(offset),Buffer.from(value,encoding),Buffer.alloc(1)])
  const keys=['ghp_','github_pat_','glpat-','sk-','sk_live_','AKIA','ASIA','AIza','xoxb-','xoxp-','npm_','hf_']
    .map(prefix=>prefix+exampleValue.repeat(2))
  keys.push('eyJ'+exampleValue+'.'+exampleValue+'.'+exampleValue)
  reject([
    ...keys.flatMap(key=>[['credential',binary(key)],['credential',binary(key,'utf16le',2)]]),
    ['personal-path',binary(['C:','Users',privateName].join('\\'),'utf16le')],
    ['personal-path',binary('/Us'+'ers/'+privateName,'utf16le',2)],
    ['payment-handle',binary('xy@upi')],
    ['payment-handle',binary(payer+'@ybl','utf16le')]
  ])
  const restored=audit(first,['--verify'])
  for(const type of ['credential','personal-path','payment-handle'])assert(contains(restored.history,type),type)
  const index=join(first,'index.html'),home=readFileSync(index,'utf8')
  for(const [type,html] of [
    ['credit-needs-review',home.replace('Game by <b>','Game by <b>New ')],
    ['unexpected-support-address',home+'<button data-upi="'+payer+'@upi"></button>'],
    ['payment-handle',home+'<!-- '+payer+'@icici -->']
  ]){
    writeFileSync(index,html)
    git('commit','-qm','Unexpected index content','--','index.html')
    const {candidate}=audit(first,['--export',denied],2)
    assert(contains(candidate,type,'index.html')&&!existsSync(denied),type)
  }
  writeFileSync(index,home)
  git('commit','-qm','Restore reviewed index','--','index.html')
}
try{
  const project=snapshot?seed():resolve(process.argv[2]??'.')
  const {candidate,head}=audit(project,['--export',first])
  assert.deepEqual(candidate.findings,[])
  if(snapshot)assert(destination&&contains(head,'payment-handle','production/index.html'))
  const paths=inventory(first).map(path=>path.replaceAll('\\','/'))
  assert.equal(paths.length,candidate.files)
  assert(paths.includes('public/licenses.txt')&&paths.includes('src/actors.js'))
  const home=readFileSync(join(first,'index.html'),'utf8')
  assert(home.includes('id="coffee" hidden')&&!home.includes('data-upi='))
  assert(!paths.some(p=>/\.(?:html|js)$/.test(p)&&readFileSync(join(first,p),'utf8').includes('data-upi')))
  if(destination)assert(!paths.some(p=>readFileSync(join(first,p)).includes(destination)),'Support destination escaped')
  assert(home.includes('class="maker"')&&home.includes('Game by <b>'))
  assert(!paths.some(p=>/^(?:server|tests|checks|studio|production|tools|ops|node_modules|dist|design|\.git)\//.test(p)))
  assert(!paths.some(p=>/^src\/(?:visitors|walk|sharing)\./.test(p)))
  assert.equal(paths.filter(p=>p.startsWith('model/')).length,2)
  const lock=JSON.parse(readFileSync(join(first,'package-lock.json')))
  assert(!Object.keys(lock.packages).some(p=>/\/(?:ws|sharp|playwright|@ffmpeg-installer|gltf-validator)(?:\/|$)/.test(p)))
  audit(project,['--export',second])
  same(first,second)
  assert(contains(audit(project,['--export',first],2).candidate,'destination-exists'))
  same(first,second)
  if(snapshot||!process.argv[2])await cleanBuild()

  // Add an isolated repo only to the disposable copy. A second ref has
  // sensitive commits absent from its default branch and an annotated tag.
  git('init','--quiet','--template=','--initial-branch=main')
  git('add','-f','.')
  git('commit','-qm','Initial fixture')
  const denied=join(base,'denied')
  deniedSources(paths,denied)
  git('switch','-qc','other')
  mkdirSync(join(first,'studio','private'),{recursive:true})
  writeFileSync(join(first,'studio','private',user+'.mov'),Buffer.from('0000ftypEX'+'IF\0'))
  writeFileSync(join(first,'private.txt'),[mail,token,'/Us'+'ers/'+user+'/capture','C:'+'\\Users\\'+user,'access_'+'token='+token].join('\n'))
  const privatePaths=['id_ed25519','.aws/config','secret','secrets.txt','ops/astra-auth.mjs',
    'ops/README-astra.md','production/ops/astra-auth.js','personal/file','captures/frame','store.jks']
  for(const path of privatePaths){
    mkdirSync(dirname(join(first,path)),{recursive:true})
    writeFileSync(join(first,path),'synthetic')
  }
  git('add','-f','studio','private.txt',...privatePaths)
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
  const privateCount=report.history.findings.filter(row=>row.type==='private-path').reduce((n,row)=>n+row.count,0)
  assert.equal(privateCount,privatePaths.length+2,'Missed a private file in history')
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
