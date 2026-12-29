// Single paste in Spark. The proof script uses the same properties as the game.
import {readFileSync as read, writeFileSync as write} from 'node:fs'
import {resolve} from 'node:path'
import {execFileSync} from 'node:child_process'
import {pack,root,out} from '../tools/assemble.mjs'
const native=k=>read(resolve(root,'Spark/native/'+k+'.luau'),'utf8')
const content=f=>JSON.parse(read(resolve(out,'bake/'+f+'.json'),'utf8'))
const lut=obj=>'{'+Object.entries(obj).map(([k,v])=>'["'+k+'"]={'+v.map(e=>Number(e.toFixed(5))).join(',')+'}').join(',')+'}'
const clips=Object.fromEntries(content('actors').map(c=>[c.name,[c.duration,c.loop]]))
const names=content('batch').files.filter(x=>x.name.endsWith('.glb')).map(x=>JSON.stringify(x.name.slice(0,-4)))
const lines=[native('properties'),'local Models = {'+names.join(',')+'}',
  'local Sounds = '+lut(content('moments')), 'local Clips = '+lut(clips)]
const trial=process.argv.includes('--trial')
if(trial) lines.push(native('proof'))
else{
  const notices=read(resolve(out,'assets/SourceNotices.txt'),'utf8')
  const start=notices.indexOf('Newsreader (Fontsource)')
  const end=notices.indexOf('Authoring tools and the earlier browser edition')
  if(start<0||end<=start)throw Error('Required font notices missing')
  const chunks=notices.slice(start,end).trim().split(/\n/).flatMap(line=>{
    const parts=[]
    while(line.length>51){
      const n=Math.max(line.lastIndexOf(' ',51),0)||51
      parts.push(line.slice(0,n))
      line=line.slice(n).trim()
    }
    return [...parts,line]
  })
  const pages=[]
  while(chunks.length)pages.push(JSON.stringify(chunks.splice(0,13).join('\n')))
  lines.push('local Notices={'+pages.join(',')+'}',await pack(true))
  for(const k of ['Save','Sound','World','HUD','Input','Main'])lines.push(native(k))
}
const file=resolve(out,'bake/'+(trial?'proof':'HummerGame')+'.luau')
write(file,lines.join('\n')+'\n')
execFileSync(resolve(out,'bin/luau-compile'),['--null',file])
console.log(file.split('/').at(-1),read(file).length,'bytes')
