// Resample Hummer's authored motor clips through the 1.2 registration.
// Write the same 116 3x4 transforms used in FittedPlayback.Update.
import {closeSync,openSync,writeSync,writeFileSync,mkdirSync} from 'node:fs'
import {Vector3,Matrix4,Quaternion} from 'three'
import {decode} from '../tools/hero-source.mjs'
import {bakeTail} from '../tools/hero-tail.mjs'
const dir='checks/spark/bake'
mkdirSync(dir,{recursive:true})
const data=decode('Unity/Assets/Hummer/Generated/Resources/HummerHero.bytes')
const {scale,bones,lids,clips}=data
bakeTail(data)
const around=d=>new Quaternion().setFromAxisAngle(new Vector3(0,0,1),d*Math.PI/180)
const pivot=new Matrix4().makeScale(scale,scale,scale)
const local=new Matrix4(),pos=new Vector3(),s=new Vector3(),q=new Quaternion()
const matrices=Array.from({length:117},()=>new Matrix4())
const f=openSync(dir+'/actors.bin','w'),frame=new Float32Array(116*12)
const info=[]
const fields=[0,4,8,12,1,5,9,13,2,6,10,14]
const timing=[]
for(const {name,rows,n,duration,loop} of clips){
  // Use the original sample clock for short ballistic actions and head turns.
  const hz=duration>8?22:duration>1.6?30:50
  const frames=Math.min(n-1,Math.max(1,Math.round(duration*hz)))
  const sampleTimes=[]
  for(let ii=0;ii<=frames;ii++){
    const key=Math.round(ii*(n-1)/frames)
    const r=rows[key]
    sampleTimes.push(duration*key/(n-1))
    for(let i=0;i<=bones.length;i++){
      const j=i-1,k=i*10, lid=lids.get(j)
      pos.fromArray(r,k);s.fromArray(r,k+7);q.fromArray(r,k+3).normalize()
      if(i===6 || i===9 || lid) q.copy(lid?.rotation??q).premultiply(around(j<7?-11.6:11.6))
      if(lid){
        local.compose(pos,q,lid.stretch).multiply(new Matrix4().makeRotationZ(-Math.PI/4)).scale(s)
      } else local.compose(pos,q,s)
      matrices[i].multiplyMatrices(i?matrices[1+bones[j].parent]:pivot,local)
      if(i)for(let c=0;c<12;c++)frame[j*12+c]=matrices[i].elements[fields[c]]
    }
    writeSync(f,frame)
  }
  info.push({name,duration,loop,times:sampleTimes})
  timing.push(name+' '+sampleTimes.join(' '))
}
closeSync(f)
writeFileSync(dir+'/actors.json',JSON.stringify(info))
writeFileSync(dir+'/clock.txt',timing.join('\n'))
console.log('Baking',info.length,'takes •',info.reduce((n,c)=>n+c.times.length,0),'poses')
