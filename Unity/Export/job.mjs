// The importer and the editor both write the Unity project. Hold one PID
// file until subprocesses and their temporary resources have been closed.
import {spawn,spawnSync} from 'node:child_process'
import {closeSync,mkdirSync,openSync,unlinkSync,writeFileSync} from 'node:fs'
import {join,win32} from 'node:path'
import {homedir} from 'node:os'

export function editorPaths(version,platform=process.platform,home=homedir()){
  if(platform==='win32')return [win32.join(process.env.ProgramFiles||'C:\\Program Files','Unity/Hub/Editor',version,'Editor/Unity.exe')]
  if(platform==='linux')return [join(home,'Unity/Hub/Editor',version,'Editor/Unity')]
  return [home,'/'].map(base=>join(base,'Applications/Unity/Hub/Editor',version,'Unity.app'))
}

export class ProjectLocked extends Error {}
export async function withProjectLock(logs,run){
  mkdirSync(logs,{recursive:true,mode:0o700})
  const lock=join(logs,'unity.lock')
  let fd
  try{fd=openSync(lock,'wx',0o600)}
  catch(e){
    if(e.code==='EEXIST')throw new ProjectLocked('Project locked. Check checks/engine/unity.lock before retrying.')
    throw e
  }
  const controller=new AbortController()
  const interrupt=()=>controller.abort(Error('interrupted'))
  process.on('SIGINT',interrupt)
  process.on('SIGTERM',interrupt)
  try{
    writeFileSync(fd,String(process.pid))
    return await run(controller.signal)
  }finally{
    process.off('SIGINT',interrupt)
    process.off('SIGTERM',interrupt)
    try{closeSync(fd)}finally{unlinkSync(lock)}
  }
}

// Exporters can own a browser or a Python child. Signal their entire group,
// including descendants that outlive a parent that exits cleanly on SIGTERM.
export async function runJob(command,args,{cwd,stdio,signal,timeout}){
  signal.throwIfAborted()
  const group=process.platform!=='win32'
  const child=spawn(command,args,{cwd,stdio,detached:group})
  let stopped,force
  function kill(sig){
    if(!child.pid)return
    try{
      if(group)process.kill(-child.pid,sig)
      else if(child.exitCode===null&&child.signalCode===null){
        const result=spawnSync('taskkill',['/pid',String(child.pid),'/t','/f'],{stdio:'ignore',windowsHide:true})
        if(result.status!==0)child.kill(sig)
      }
    }catch{ /* Already gone. */ }
  }
  function stop(reason){
    if(stopped)return
    stopped=reason
    kill('SIGTERM')
    force=setTimeout(()=>kill('SIGKILL'),5000)
  }
  const interrupt=()=>stop('interrupted')
  signal.addEventListener('abort',interrupt)
  const timer=setTimeout(()=>stop('timed out'),timeout)
  child.once('error',()=>{stopped??='launch failed'})
  try{
    const code=await new Promise(done=>child.once('close',done))
    if(group&&(stopped||code!==0))kill('SIGKILL')
    return {code,stopped}
  }finally{
    clearTimeout(timer)
    clearTimeout(force)
    signal.removeEventListener('abort',interrupt)
  }
}
