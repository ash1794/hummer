import {fileURLToPath} from 'node:url'

export default async function config({mode}){
  if(mode!=='shared'){
    const solo=fileURLToPath(new URL('./src/solo.js',import.meta.url))
    return {resolve:{alias:{'./visitors.js':solo,'./sharing.js':solo}}}
  }
  const {attachRooms,walkRequest}=await import('./server/rooms.mjs')
  function walk({httpServer,middlewares},exclusive=false){
    if(!httpServer)return
    attachRooms(httpServer,{exclusive})
    middlewares.use(walkRequest)
  }
  return {
    build:{outDir:'checks/shared-dist'},
    plugins:[{
      name:'hummer-walk',
      apply:'serve',
      configureServer:walk,
      configurePreviewServer:server=>walk(server,true)
    }]
  }
}
