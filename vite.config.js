import {createHash} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'

export default async function config({mode,command}){
  const define={}
  if(command==='build'){
    const coat=readFileSync(new URL('./model/hummer-coat.glb',import.meta.url))
    define.__COAT_META__=JSON.stringify({size:coat.length,sha:createHash('sha256').update(coat).digest('hex')})
  }
  if(mode!=='shared'){
    const solo=fileURLToPath(new URL('./src/solo.js',import.meta.url))
    return {define,resolve:{alias:{'./visitors.js':solo,'./sharing.js':solo}}}
  }
  const {attachRooms,walkRequest}=await import('./server/rooms.mjs')
  function walk({httpServer,middlewares},exclusive=false){
    if(!httpServer)return
    attachRooms(httpServer,{exclusive})
    middlewares.use(walkRequest)
  }
  return {
    define,
    build:{outDir:'checks/shared-dist'},
    plugins:[{
      name:'hummer-walk',
      apply:'serve',
      configureServer:walk,
      configurePreviewServer:server=>walk(server,true)
    }]
  }
}
