import {createHash} from 'node:crypto'
import {execFileSync} from 'node:child_process'
import {join,resolve,relative,dirname} from 'node:path'
import {existsSync,lstatSync,mkdirSync,readFileSync,readdirSync,writeFileSync,copyFileSync} from 'node:fs'
import assert from 'node:assert/strict'

export const sha=data=>createHash('sha256').update(data).digest('hex')
export const git=(...args)=>execFileSync('git',args,{encoding:'utf8',maxBuffer:20_000_000}).trimEnd()
export const current=()=>git('rev-parse','HEAD')
export const staged=()=>git('write-tree')
export function changes(){
  const list=(...args)=>git(...args).split('\0').filter(Boolean)
  return [...new Set([...list('diff','--name-only','-z','HEAD'),
    ...list('ls-files','-z','--others','--exclude-standard')])].filter(n=>n!=='.vercelignore')
}
export function cleanAt(head){
  assert.equal(current(),head,'HEAD moved. Retest the new commit.')
  assert(!changes().length,'Commit or separate pending work before freezing a candidate')
}

// Check out the indexed tree, never the current contents of a partially staged file.
// --prefix is absolute. A disposable index prevents a concurrent edit being mixed in.
export function snapshot(tree,directory){
  assert.match(tree,/^[a-f0-9]{40,64}$/)
  assert(!existsSync(directory),'Snapshot directory exists')
  mkdirSync(directory,{recursive:true})
  const file=resolve(directory,'..','snapshot.index')
  assert(!existsSync(file),'Use a new review directory')
  const env={...process.env,GIT_INDEX_FILE:file}
  const gitRun=args=>execFileSync('git',args,{env})
  gitRun(['read-tree',tree])
  assert(!gitRun(['ls-files','--stage','-z']).toString().split('\0').some(row=>/^(?:120000|160000) /.test(row)),
    'Snapshot contains links or submodules')
  gitRun(['checkout-index','--all','--prefix='+resolve(directory)+'/'])
}
export function measure(dir){
  assert(lstatSync(dir).isDirectory(),'Build root must be a directory')
  const files={}
  function scan(folder){
    for(const item of readdirSync(folder,{withFileTypes:true}).sort((a,b)=>a.name<b.name?-1:1)){
      const path=join(folder,item.name)
      const name=relative(dir,path).replaceAll('\\','/')
      if(item.isDirectory()&&name==='assets'){scan(path);continue}
      assert(item.isFile()&&/^(?:assets\/)?[\w-]+\.[a-z0-9]+$/.test(name),'Unexpected output path')
      const bytes=readFileSync(path)
      files[name]={bytes:bytes.length,sha:sha(bytes)}
    }
  }
  scan(dir)
  for(const name of ['index.html','licenses.txt','postcard.jpg'])assert(files[name]?.bytes,'Missing '+name)
  const sizes=Object.entries(files)
  const total=sizes.reduce((s,[,f])=>s+f.bytes,0)
  const sum=ext=>sizes.reduce((s,[n,f])=>s+(n.endsWith(ext)?f.bytes:0),0)
  return {files,total,js:sum('.js'),model:sum('.glb'),id:sha(JSON.stringify(files))}
}
export function unchanged(dir,before){
  const after=measure(dir)
  assert.equal(after.id,before.id,'Build changed during testing')
  return after
}
export function freeze(dir,record,base){
  assert(record.passed&&record.command==='candidate'&&record.checks.length&&record.checks.every(c=>c.ok),
    'Only a completed candidate can be packaged')
  const {files}=unchanged(dir,record.build)
  const out=join(base,'freeze-'+record.commit.slice(0,7))
  if(existsSync(out))unchanged(out,record.build)
  else {
    mkdirSync(join(out,'assets'),{recursive:true})
    for(const name of Object.keys(files)){
      copyFileSync(join(dir,name),join(out,name))
    }
    unchanged(out,record.build)
  }
  const manifest=Object.entries(files).map(([name,f])=>f.sha+'  ./'+name+'\n').join('')
  if(existsSync(out+'.sha256'))assert.equal(readFileSync(out+'.sha256','utf8'),manifest)
  else writeFileSync(out+'.sha256',manifest,{flag:'wx'})
  return out
}
