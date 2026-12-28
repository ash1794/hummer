// Produce a deterministic Luau module for an editor paste and a local interpreter.
// Neither target needs the filesystem at runtime. The preview and editor use
// exactly the same game implementation and recorded geometry.
import {readFile,writeFile,mkdir,copyFile,stat} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import {resolve,join} from 'node:path'
import {createHash} from 'node:crypto'
import {pathToFileURL} from 'node:url'
export const root=fileURLToPath(new URL('../../',import.meta.url))
export const out=join(root,'checks/spark')
export const resources=join(root,'Unity/Assets/Hummer/Generated/Resources')
export const art=['Hummer','Campus',...Array.from({length:8},(_,i)=>'Students-'+i),
  ...['library','dining','lecture','commons','auditorium','student'].map(x=>'Room-'+x)]
export const read=async p=>readFile(p,'utf8')
export async function pack(standalone=false){
  const seen=new Set(), parts=[]
  for(const name of ['AdventureData','Ground','Motor','Camera','Class','Adventure','Game',...(standalone?['SparkAdapter']:[])]){
    const file=join(['AdventureData','Ground'].includes(name)?out:join(root,'Spark/src'),name+'.luau')
    const src=(await read(file)).replace(/^local\s+(\w+)\s*=\s*require\(['"]([^'"]+)['"]\)\s*$/gm,(_,alias,p)=>{
      const mod=p.split('/').at(-1)
      if(!seen.has(mod)) throw Error('Unknown dependency '+mod+' in '+name)
      return alias===mod?'':'local '+alias+' = '+mod+'\n'
    })
    if(/\brequire\s*\(/.test(src))throw Error('Unresolved imports in '+name)
    parts.push('local '+name+' = (function()\n'+src+'\nend)()\n')
    seen.add(name)
  }
  return parts.join('\n')
}
export async function assets(){
  await mkdir(join(out,'assets'),{recursive:true})
  const entries={'Cover.bytes':'Cover.jpg','Portrait.bytes':'Portrait.jpg','Journal.bytes':'Journal.png',
    'HummerWing.png':'HummerWing.png','ThirdPartyNotices.txt':'SourceNotices.txt'}
  for(const file of ['Reading.ttf','Display.ttf','Slant.ttf','Heading.ttf','garden.wav','purr.wav','golden-hour.wav',
            ...Array.from({length:10},(_,i)=>'mew'+i+'.mp3')])entries[file]=file
  for(const [src,dst] of Object.entries(entries)) await copyFile(join(resources,src),join(out,'assets',dst))
  const {friends,wings,perches,rooms,moves,stage,landmarks,limit}=JSON.parse(await read(join(resources,'CampusAdventure.json')))
  const map={friends:friends.map(({name,area,at,action,scale})=>({name,area,at,action,scale})),wings,perches,rooms,moves,stage,landmarks,limit}
  await writeFile(join(out,'map.json'),JSON.stringify(map))
  return {map,media:Object.values(entries)}
}
export async function build(previewOnly=false){
  const {map,media}=await assets()
  const core=await pack()
  const bundle=await pack(true)
  await writeFile(join(out,'Preview.luau'),bundle+'\n'+await read(join(root,'Spark/preview/Frame.luau')))
  await writeFile(join(out,'Game.luau'),core+'\nreturn Game\n')
  if(previewOnly)return
  await writeFile(join(out,'Hummer.luau'),bundle+'\nreturn {Game=Game, SparkAdapter=SparkAdapter}\n')
  const files=['Hummer.luau','map.json',...[...art,...map.friends.map(f=>'Friend-'+f.name)].map(s=>'assets/'+s+'.glb'),
    ...media.map(s=>'assets/'+s)]
  const list=[]
  for(const file of files){
    const path=join(out,file),bytes=(await stat(path)).size
    const sha256=createHash('sha256').update(await readFile(path)).digest('hex')
    list.push({file,bytes,sha256})
  }
  const total=list.reduce((sum,f)=>sum+f.bytes,0)
  await writeFile(join(out,'manifest.json'),JSON.stringify({name:'Hummer on Campus',author:'ash1794',status:'local',files:list,total},null,2)+'\n')
  console.log(list.length+' files, '+(total/1e6).toFixed(1)+' MB including script and notices')
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url)await build(process.argv.includes('--preview'))
