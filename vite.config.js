import {attachRooms,walkRequest} from './server/rooms.mjs'

function walk({httpServer,middlewares},exclusive=false){
  if(!httpServer)return
  attachRooms(httpServer,{exclusive})
  middlewares.use(walkRequest)
}

export default {
  plugins:[{
    name:'hummer-walk',
    apply:'serve',
    configureServer:walk,
    configurePreviewServer:server=>walk(server,true)
  }]
}
