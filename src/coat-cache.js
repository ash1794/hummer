const asset=new URL('../model/hummer-coat.glb',import.meta.url)
export const coatURL=asset.href
const baked=typeof __COAT_META__==='undefined'?null:__COAT_META__
const store='hummer.coat.v1'
let refresh=false

// Verify even same-length damage before allowing a cached glTF to be parsed.
// The release build supplies metadata from the artist's actual source file.
async function intact(buffer){
  if(buffer.byteLength!==baked.size)return false
  const hash=await crypto.subtle.digest('SHA-256',buffer)
  return Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('')===baked.sha
}

async function lookup(){
  if(!globalThis.crypto?.subtle)return
  const cache=await caches.open(store)
  const saved=await cache.match(asset.href)
  if(saved){
    const buffer=await saved.arrayBuffer()
    if(await intact(buffer))return {buffer}
    await cache.delete(asset.href)
  }
  return {cache}
}

async function save(cache,buffer){
  // This cache belongs exclusively to the coat. Retire any earlier build.
  for(const key of await cache.keys())if(key.url!==asset.href)await cache.delete(key)
  await cache.put(asset.href,new Response(buffer))
}

async function download(progress,signal){
  // A retry must not replay a damaged response from the browser's HTTP cache.
  const response=await fetch(asset.href,{mode:'same-origin',redirect:'error',
    cache:refresh?'reload':'force-cache',priority:'high',signal})
  if(response.status!==200)throw Error('Could not load Hummer’s coat')
  if(!response.body?.getReader)return response.arrayBuffer()
  // Fetch exposes decoded bytes. Compressed Content-Length is not the size
  // of the GLB, so fill one buffer of the precise uncompressed length.
  const data=new Uint8Array(baked.size)
  const reader=response.body.getReader()
  // A cancelled loader can be waiting for the next chunk indefinitely.
  // Preserve the original failure even if the stream has already errored.
  const cancel=reason=>reader.cancel(signal?.reason??reason).catch(()=>{})
  signal?.addEventListener('abort',cancel,{once:true})
  let loaded=0
  try{
    if(signal?.aborted)cancel()
    for(;;){
      const {done,value}=await reader.read()
      if(signal?.aborted)throw signal.reason
      if(done)break
      if(value.byteLength>data.length-loaded)throw Error('Unexpected coat size')
      data.set(value,loaded)
      loaded+=value.byteLength
      progress?.(loaded/data.length)
    }
    if(loaded!==data.length)throw Error('Incomplete coat')
    return data.buffer
  }catch(error){
    if(!signal?.aborted)cancel(error)
    throw error
  }finally{
    signal?.removeEventListener('abort',cancel)
    reader.releaseLock()
  }
}

// The immutable bytes can arrive in parallel with Three and the scene modules.
// Mutable development URLs keep using Three's regular loading path.
export async function coatBytes(progress,signal){
  if(!baked||asset.origin!==location.origin||asset.search||asset.hash||
     !/^\/assets\/hummer-coat-[\w-]{8,}\.glb$/.test(asset.pathname))return null
  // Do not hold the network request behind a stalled storage service.
  let local,timer
  try{
    local=await Promise.race([lookup(),new Promise(done=>{timer=setTimeout(done,200)})])
  }catch{}finally{clearTimeout(timer)}
  if(signal?.aborted)throw signal.reason
  if(local?.buffer)return local.buffer
  progress?.(0)
  try{
    const buffer=await download(progress,signal)
    if(signal?.aborted)throw signal.reason
    const verified=await intact(buffer).catch(()=>null)
    if(signal?.aborted)throw signal.reason
    if(verified===false)throw Error('Incomplete or damaged coat')
    refresh=false
    if(verified&&local?.cache)save(local.cache,buffer).catch(()=>{})
    return buffer
  }catch(error){
    if(!signal?.aborted)refresh=true
    throw error
  }
}
