import {createServer,preview} from 'vite'
import {once} from 'node:events'
import {createServer as createHttpServer} from 'node:http'
import {mkdirSync,mkdtempSync,rmSync} from 'node:fs'
import {join} from 'node:path'

// Bind a fresh loopback port for each pass. Nothing can silently fall through
// to an artist's old preview or an already-warmed service worker.
export async function serve(root,dir,run){
  const common={root,envDir:false,mode:dir?'production':'development',logLevel:'error',clearScreen:false}
  const bind={host:'127.0.0.1',port:0,strictPort:true,open:false}
  let server,http,cacheDir
  try{
    if(dir)server=await preview({...common,build:{outDir:dir},preview:bind})
    else{
      // Concurrent studio and export runs must never replace one another's
      // optimized dependencies, even when they share a process.
      mkdirSync(join(root,'checks'),{recursive:true})
      cacheDir=mkdtempSync(join(root,'checks','review-vite-'))
      // Vite's standalone server exits the process on SIGTERM. Own the HTTP
      // listener so the caller can reap its exporters and release its lock.
      server=await createServer({...common,cacheDir,server:{...bind,middlewareMode:true,hmr:false,ws:false,watch:null}})
      http=createHttpServer(server.middlewares)
      http.listen(bind.port,bind.host)
      await once(http,'listening')
    }
    const address=(http||server.httpServer).address()
    if(address.address!==bind.host)throw Error('Review is local only')
    await run('http://127.0.0.1:'+address.port+'/')
  }finally{
    try{
      if(http?.listening){
        const closed=once(http,'close')
        http.close()
        http.closeAllConnections()
        await closed
      }
    }finally{
      try{await server?.close()}
      finally{if(cacheDir)rmSync(cacheDir,{recursive:true,force:true})}
    }
  }
}
