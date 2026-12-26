import {build,createServer,preview} from 'vite'
import {join} from 'node:path'

// Bind a fresh loopback port for each pass. Nothing can silently fall through
// to an artist's old preview or an already-warmed service worker.
export async function serve(root,dir,run){
  const common={root,envDir:false,mode:dir?'production':'development',logLevel:'error',clearScreen:false}
  const bind={host:'127.0.0.1',port:0,strictPort:true,open:false}
  const server=dir?await preview({...common,build:{outDir:dir},preview:bind}):
    await createServer({...common,cacheDir:join(root,'checks','review-vite'),server:{...bind,hmr:false,watch:null}})
  try{
    if(!dir)await server.listen()
    const address=server.httpServer.address()
    if(address.address!==bind.host)throw Error('Review is local only')
    await run('http://127.0.0.1:'+address.port+'/')
  }finally{await server.close()}
}

export async function compile(root,outDir){
  await build({root,mode:'production',envDir:false,logLevel:'error',build:{outDir,emptyOutDir:false}})
}
