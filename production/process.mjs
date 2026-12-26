import {spawn} from 'node:child_process'
import {openSync,closeSync,writeFileSync,readFileSync,renameSync} from 'node:fs'
import {join} from 'node:path'
import {performance} from 'node:perf_hooks'

export function save(path,data){
  writeFileSync(path+'.tmp',JSON.stringify(data,null,2)+'\n')
  renameSync(path+'.tmp',path)
}

export function execute(task,{cwd,logDir,signal}){
  if(signal?.aborted)throw Error('Review interrupted')
  if(!/^[\w-]+$/.test(task.name)||!(task.timeout>0&&Number.isFinite(task.timeout)))throw Error('Invalid job')
  const log=task.name+'.log',path=join(logDir,log),fd=openSync(path,'wx')
  const begin=performance.now()
  const env={...process.env,...task.env}
  // A developer's server settings or Vite variables must never select a preview.
  delete env.NODE_ENV
  if(!task.env?.URL)delete env.URL
  if(!task.env?.PLAYER_ENGINE)delete env.PLAYER_ENGINE
  for(const key of Object.keys(env))if(/^(VITE_|GIT_(DIR|INDEX_FILE|WORK_TREE|COMMON_DIR|OBJECT_DIRECTORY))/.test(key))delete env[key]
  const group=process.platform!=='win32'
  let child
  try{
    child=spawn(task.cmd,task.args,{env,cwd,shell:false,detached:group,stdio:['ignore',fd,fd]})
  }finally{closeSync(fd)}
  return new Promise(resolve=>{
    let reason='',force
    const kill=sig=>{
      if(!child.pid)return
      try{if(group)process.kill(-child.pid,sig);else child.kill(sig)}catch(e){if(e.code!=='ESRCH')throw e}
    }
    const stop=why=>{
      if(reason)return
      reason=why
      kill('SIGTERM')
      force=setTimeout(()=>kill('SIGKILL'),1500)
    }
    const interrupted=()=>stop('interrupted')
    signal?.addEventListener('abort',interrupted,{once:true})
    const timer=setTimeout(()=>stop('timeout'),task.timeout*1000)
    child.once('error',e=>{reason='spawn '+e.code})
    child.once('close',(code,sig)=>{
      clearTimeout(timer); clearTimeout(force)
      signal?.removeEventListener('abort',interrupted)
      if(reason&&child.pid)kill('SIGKILL')
      const ms=Math.round(performance.now()-begin)
      resolve({name:task.name,ok:!reason&&code===0,ms,log,code,reason:reason||sig||''})
    })
  })
}

export async function checkGroup(tasks,options,parallel=1){
  if(!Number.isInteger(parallel)||parallel<1||parallel>8)throw Error('Invalid concurrency')
  let i=0
  const failed=[]
  async function next(){
    while(i<tasks.length&&!options.signal.aborted){
      const task=tasks[i++]
      const entry=await execute(task,options)
      options.record(entry)
      if(!entry.ok){
        failed.push(task.name)
        const text=readFileSync(join(options.logDir,entry.log),'utf8')
        console.error(text.slice(-1200))
      }
    }
  }
  await Promise.all(Array.from({length:Math.min(parallel,tasks.length)},next))
  if(options.signal.aborted)throw Error('Interrupted')
  if(failed.length)throw Error('Check failed · '+failed.join(', '))
}
