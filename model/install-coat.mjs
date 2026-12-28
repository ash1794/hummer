// Shared by the validated shell recipe and the isolated Blender cache.
import {createHash} from 'node:crypto'
import {linkSync,lstatSync,mkdtempSync,readFileSync,renameSync,rmSync,writeFileSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'

const files=['hummer-coat.glb','coat-atlas.webp']
const sha=data=>createHash('sha256').update(data).digest('hex')

export function pair(dir){
  const digests={}
  for(const file of files){
    const path=join(dir,file),s=lstatSync(path,{throwIfNoEntry:false})
    if(!s?.isFile()||!s.size)return null
    digests[file]=sha(readFileSync(path))
  }
  return digests
}

export function matches(dir,expected){
  const actual=pair(dir)
  return actual&&files.every(f=>actual[f]===expected?.[f])
}

export function publish(from,to,expected=pair(from)){
  if(!expected)throw Error('Missing coat mesh or atlas')
  // Prepare both files and rollback links on the destination volume before
  // replacing either asset. Keep the old bytes even on a full disk.
  const temp=mkdtempSync(join(to,'.coat-')),written=[]
  let committed=false
  try{
    for(const file of files){
      const bytes=readFileSync(join(from,file)),path=join(to,file)
      if(sha(bytes)!==expected[file])throw Error('Output changed during copy. Run again.')
      const stat=lstatSync(path,{throwIfNoEntry:false})
      if(stat&&!stat.isFile())throw Error('Expected a regular file at '+path)
      if(stat)linkSync(path,join(temp,'old-'+file))
      writeFileSync(join(temp,file),bytes)
    }
    for(const file of files){
      renameSync(join(temp,file),join(to,file))
      written.push(file)
    }
    committed=true
  }finally{
    // If restoring a prior file also fails, leave the recovery links intact.
    if(!committed)for(const file of written){
      const backup=join(temp,'old-'+file)
      if(lstatSync(backup,{throwIfNoEntry:false}))renameSync(backup,join(to,file))
      else rmSync(join(to,file))
    }
    rmSync(temp,{recursive:true,force:true})
  }
}

if(resolve(process.argv[1]||'.')===fileURLToPath(import.meta.url)){
  // A signal received during the synchronous swap is handled after commit.
  process.on('SIGINT',()=>{process.exitCode=130})
  process.on('SIGTERM',()=>{process.exitCode=143})
  publish('model/build','model')
}
