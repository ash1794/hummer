// Prepare the existing recordings offline. Gameplay never reads full PCM
// arrays, builds duplicate clips or has to retain the original recordings.
import {chromium} from 'playwright'
import {existsSync,readFileSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'

const beds=[
  {key:'golden-hour',overlap:.012},
  {key:'garden',overlap:1.35,gain:6.3},
  {key:'purr',overlap:.18,duration:4.26329}
]

// Executed in an isolated blank page by the asset exporter.
async function prepare({key,overlap,gain=1,duration,encoded}){
  const hz=48000,channels=2
  const ctx=new OfflineAudioContext(channels,1,hz)
  const clip=await ctx.decodeAudioData(Uint8Array.from(atob(encoded),c=>c.charCodeAt(0)).buffer)
  const width=Math.round(hz*overlap),length=duration?Math.round(hz*duration):clip.length-width
  if(clip.numberOfChannels!==channels||clip.sampleRate!==hz||width<2||length<width||length+width>clip.length)
    throw Error('Unexpected recording dimensions for '+key)
  const pcm=new Int16Array(length*channels)
  for(let channel=0;channel<channels;channel++){
    const data=clip.getChannelData(channel)
    // Blend the outgoing tail into the first part of the loop. The two
    // breaths in the purr need a linear amplitude mix to avoid a bump.
    for(let n=0;n<width;n++){
      const x=n/(width-1),u=x*x*(3-2*x),v=1-u
      data[n]=(v*data[length+n]+u*data[n])/(duration?1:Math.sqrt(u*u+v*v))
    }
    // A lossy encoder sees the two ends separately. Ease the very low
    // purr to a common zero across the last and first 1.5 ms.
    if(duration){
      const ramp=Math.round(hz*.0015)
      for(let i=0;i<ramp;i++){
        const x=i/ramp,u=x*x*(3-2*x)
        data[i]*=u
        data[length-1-i]*=u
      }
    }
    let energy=0
    for(let n=0;n<length;n++){
      const sample=Math.max(-1,Math.min(1,data[n]*gain))
      energy+=sample*sample
      pcm[n*channels+channel]=Math.round(sample*32767)
    }
    if(!(energy>.01)||Math.abs(data[length-1]-data[0])*gain>.1)
      throw Error('Silent or discontinuous loop for '+key)
  }
  const bytes=new Uint8Array(pcm.buffer)
  for(let i=0;i<bytes.length;i+=262144){
    let text=''
    for(let p=i;p<Math.min(i+262144,bytes.length);p+=16384)
      text+=String.fromCharCode(...bytes.subarray(p,p+16384))
    await window.pcmChunk(btoa(text))
  }
  return {hz,channels,length}
}

export async function exportLoops(root){
  const browser=await chromium.launch({
    ...(existsSync('/Applications/Google Chrome.app')?{channel:'chrome'}:{}),
    args:['--disable-background-networking']
  })
  try{
    const page=await browser.newPage()
    await page.route('**/*',r=>r.abort())
    const chunks=[]
    await page.exposeFunction('pcmChunk',data=>{chunks.push(Buffer.from(data,'base64'))})
    for(const bed of beds){
      chunks.length=0
      const encoded=readFileSync('public/'+bed.key+'.mp3','base64')
      const {hz,channels,length}=await page.evaluate(prepare,{...bed,encoded})
      const pcm=Buffer.concat(chunks)
      const frame=channels*2
      if(pcm.length!==length*frame)throw Error('Truncated PCM for '+bed.key)
      const header=Buffer.alloc(44)
      header.write('RIFF',0);header.writeUInt32LE(36+pcm.length,4);header.write('WAVEfmt ',8)
      header.writeUInt32LE(16,16);header.writeUInt16LE(1,20);header.writeUInt16LE(channels,22)
      header.writeUInt32LE(hz,24);header.writeUInt32LE(hz*frame,28)
      header.writeUInt16LE(frame,32);header.writeUInt16LE(16,34)
      header.write('data',36);header.writeUInt32LE(pcm.length,40)
      writeFileSync(join(root,bed.key+'.wav'),Buffer.concat([header,pcm]))
    }
  }finally{await browser.close()}
}
