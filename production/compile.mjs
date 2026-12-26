// A dev server sets NODE_ENV and caches module IDs relative to the parent
// checkout. Build in the selected snapshot in its own process instead.
// Relocating the snapshot must leave the package byte-for-byte identical.
import {resolve} from 'node:path'
import {existsSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import assert from 'node:assert/strict'

const root=fileURLToPath(new URL('../',import.meta.url))
assert(process.argv.length===3,'Supply one fresh build directory')
const outDir=resolve(process.argv[2])
assert(!existsSync(outDir),'Production build would overwrite an existing candidate')
process.chdir(root)
process.env.NODE_ENV='production'
const {build}=await import('vite')
await build({root,mode:'production',envDir:false,logLevel:'error',build:{outDir,emptyOutDir:false}})
