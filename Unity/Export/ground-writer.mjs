import {mkdir,rename,rm,writeFile} from 'node:fs/promises'
import {dirname} from 'node:path'

// Explicit little-endian doubles preserve threshold decisions at deck and
// ledge seams. Only Unity-facing input and replay values are single precision.
export function writer(magic){
  const chunks=[Buffer.from(magic,'ascii')]
  const field=(size,write)=>value=>{
    if(!Number.isFinite(value))throw Error('Invalid campus data')
    const b=Buffer.allocUnsafe(size);b[write](value,0);chunks.push(b)
  }
  const int=field(4,'writeInt32LE'),byte=field(1,'writeUInt8')
  function string(s){
    const b=Buffer.from(s)
    // BinaryReader.ReadString uses a seven-bit variable-length byte count.
    if(b.length>=128)throw Error('Campus string exceeds 127 UTF-8 bytes')
    byte(b.length);chunks.push(b)
  }
  function array(n,d=8){
    const b=Buffer.allocUnsafe(n.length*d)
    n.forEach((v,i)=>{
      if(!Number.isFinite(v))throw Error('Non-finite campus coordinate')
      if(d===8)b.writeDoubleLE(v,i*d)
      else b.writeFloatLE(v,i*d)
    })
    chunks.push(b)
  }
  async function save(path){
    await mkdir(dirname(path),{recursive:true})
    const tmp=path+'.tmp'
    try{await writeFile(tmp,Buffer.concat(chunks));await rename(tmp,path)}
    finally{await rm(tmp,{force:true})}
  }
  return {int,byte,string,array,save}
}
