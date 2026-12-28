import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import fs from 'node:fs'
import {syncBuiltinESMExports} from 'node:module'
import {join} from 'node:path'
import {freeze,git,sha,snapshot} from '../../production/artifact.mjs'

export function checkPackaging(dir,site,build){
  const record={command:'candidate',passed:true,checks:[{ok:true}],commit:'c0ffee1',build}
  const out=join(dir,'freeze-c0ffee1')
  const files=fs.readdirSync(dir)
  // Fail during the first copy, after bytes have actually reached disk.
  const copy=fs.copyFileSync
  try{
    fs.copyFileSync=(from,to)=>{copy(from,to);throw Error('copy interrupted')}
    syncBuiltinESMExports()
    assert.throws(()=>freeze(site,record,dir),/copy interrupted/)
  }finally{fs.copyFileSync=copy;syncBuiltinESMExports()}
  assert.deepEqual(fs.readdirSync(dir),files)
  assert.equal(freeze(site,record,dir),out)
  const sums=out+'.sha256',good=fs.readFileSync(sums,'utf8')
  const zipDir=join(dir,'distribution'),name='hummer-on-campus-c0ffee1.zip'
  const archive=(...args)=>spawnSync('python3',['production/package.py',...args],{encoding:'utf8'})
  assert.match(archive().stderr,/Usage:/)
  assert.match(archive(out,out).stderr,/Usage:/)
  fs.writeFileSync(sums,good.replace(/[a-f0-9]{64}(?=  \.\/postcard)/,'0'.repeat(64)))
  assert.match(archive(out).stderr,/Checksum mismatch for postcard/)
  assert.deepEqual(fs.readdirSync(zipDir),[])
  fs.rmSync(sums)
  assert.equal(freeze(site,record,dir),out)
  assert.equal(fs.readFileSync(sums,'utf8'),good)
  // Trigger a real termination after writing one archive entry.
  const interrupt=spawnSync('python3',['-c',[
    'import os, runpy, signal, sys, zipfile',
    'write = zipfile.ZipFile.writestr',
    'def stop(*args, **kwargs):',
    '    write(*args, **kwargs)',
    '    os.kill(os.getpid(), signal.SIGTERM)',
    'zipfile.ZipFile.writestr = stop',
    'sys.argv[0] = "production/package.py"',
    'runpy.run_path(sys.argv[0], run_name="__main__")'
  ].join('\n'),out],{encoding:'utf8'})
  assert.equal(interrupt.status,143,interrupt.stderr)
  assert.deepEqual(fs.readdirSync(zipDir),[])
  for(let i=0;i<2;i++){
    const result=archive(out)
    assert.equal(result.status,0,result.stderr)
    assert.deepEqual(fs.readdirSync(zipDir).sort(),[name,name+'.sha256'])
  }
  const zip=join(zipDir,name),saved=fs.readFileSync(zip)
  assert.equal(fs.readFileSync(zip+'.sha256','utf8'),sha(saved)+'  '+name+'\n')
  // A coincident commit prefix cannot replace a previously approved archive.
  fs.writeFileSync(join(out,'index.html'),'unexpected')
  assert.throws(()=>freeze(site,record,dir),/changed/)
  fs.writeFileSync(sums,good.replace(sha('candidate'),sha('unexpected')))
  assert.notEqual(archive(out).status,0)
  assert.deepEqual(fs.readFileSync(zip),saved)
  assert.deepEqual(fs.readdirSync(zipDir).sort(),[name,name+'.sha256'])

  const repo=join(dir,'repo'),cwd=process.cwd()
  const gitEnv=Object.fromEntries(Object.entries(process.env).filter(([name])=>name.startsWith('GIT_')))
  fs.mkdirSync(repo)
  try{
    for(const key of Object.keys(gitEnv))delete process.env[key]
    process.chdir(repo)
    git('init','-q','--template=')
    fs.writeFileSync('source.txt','indexed')
    git('add','source.txt')
    fs.writeFileSync('source.txt','working copy')
    snapshot(git('write-tree'),'workspace')
    assert.equal(fs.readFileSync('workspace/source.txt','utf8'),'indexed')
    fs.symlinkSync('source.txt','unreviewed')
    git('add','unreviewed')
    assert.throws(()=>snapshot(git('write-tree'),'unsafe'),/links or submodules/)
    assert.deepEqual(fs.readdirSync('.').sort(),['.git','source.txt','unreviewed','workspace'])
  }finally{process.chdir(cwd);Object.assign(process.env,gitEnv)}
}
