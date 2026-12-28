// Only the reviewed public assets are eligible for the standalone editions.
import {mkdirSync,copyFileSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {execFileSync} from 'node:child_process'
import sharp from 'sharp'
import {sharedNotices,playerNotices} from './notices.mjs'
import {exportLoops} from './ambience.mjs'
import {actions} from '../../src/actions.js'
import {fontPython,project} from './tools.mjs'

if(!process.argv[3])throw Error('Usage: node Unity/Export/art.mjs <Vite URL> <Unity/Assets/Hummer>')
const root=join(process.argv[3],'Generated','Resources')
mkdirSync(root,{recursive:true})
// JPEG bytes keep the two illustrated plates compressed in the player.
for(const [asset,name] of [['hummer.webp','Cover'],['tea.webp','Portrait']])
  await sharp(join(project,'public',asset)).rotate().jpeg({quality:94,chromaSubsampling:'4:4:4'}).toFile(join(root,name+'.bytes'))
await exportLoops(root)
for(const name of Array.from({length:10},(_,i)=>'mew'+i)){
  copyFileSync(join(project,'public',name+'.mp3'),join(root,name+'.mp3'))
}
for(const target of ['web','mac','win'])playerNotices(target)
writeFileSync(join(root,'ThirdPartyNotices.txt'),sharedNotices())
const moves=Object.entries(actions).map(([id,m])=>({id,label:m.label,key:m.key,
  duration:Number.isFinite(m.duration)?m.duration:-1}))
writeFileSync(join(root,'CatActions.json'),JSON.stringify({moves})+'\n')
execFileSync(process.env.HUMMER_PYTHON||fontPython(),
  [join(project,'Unity/Export/font.py'),root],{stdio:'inherit'})
