import {readFile,writeFile,mkdir} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import {resolve} from 'node:path'
const root=fileURLToPath(new URL('../../',import.meta.url))
const bytes=await readFile(resolve(root,'Unity/Assets/Hummer/Generated/Resources/CampusGround.bytes'))
if(!bytes.length) throw new Error('Missing collision data')
const dest=resolve(root, 'checks/spark')
await mkdir(dest,{recursive:true})
// Use ASCII escapes so Luau preserves nulls, invalid UTF-8 and newlines.
await writeFile(resolve(dest,'Ground.luau'),'-- Unity campus collision geometry\nreturn "'+Array.from(bytes,b=>'\\x'+b.toString(16).padStart(2,'0')).join('')+'"\n')
console.log('Ground.luau',bytes.length,'bytes')
