// The solo source candidate gets fresh project metadata. No deployment
// settings, Git data, shared relay or tooling scripts cross this boundary.
import {mkdirSync,writeFileSync,utimesSync,realpathSync} from 'node:fs'
import {dirname,join,resolve} from 'node:path'
import {privatePath} from './source-patterns.mjs'

// Apply this projection to the trusted reference only. The candidate must
// already have the hidden control and must match the reference byte for byte.
export function soloIndex(html){
  const index=html.replace(/id="coffee" data-upi="[a-z0-9._-]+@[a-z0-9.-]+"/i,'id="coffee" hidden')
  if(/\bdata-upi\b/i.test(index)||index.match(/id="coffee" hidden/g)?.length!==1)
    throw Error('Unexpected support control in solo source')
  return index
}

const json=data=>JSON.stringify(data,null,2)+'\n'
function packages(manifest,lock){
  // Only the flat, pinned lock graph used by this project is supported.
  // A changed graph is a new review, never a reason to run npm here.
  const runtime=['three','@fontsource-variable/atkinson-hyperlegible-next','@fontsource-variable/newsreader']
  const dependencies=Object.fromEntries(runtime.map(k=>[k,manifest.dependencies[k]]))
  const devDependencies={vite:manifest.devDependencies.vite}
  const {name,version}=manifest
  const root={name,version,dependencies,devDependencies}
  const allowed=new Set()
  function visit(dep){
    const path='node_modules/'+dep
    if(allowed.has(path)||!lock.packages[path])return
    allowed.add(path)
    const q=lock.packages[path]
    for(const item of Object.keys({...q.dependencies,...q.optionalDependencies,...q.peerDependencies}))visit(item)
  }
  for(const dep of [...runtime,'vite'])visit(dep)
  const packages={'':root}
  for(const key of [...allowed].sort())packages[key]=lock.packages[key]
  return {
    'package.json':json({name,version,private:true,type:'module',
      scripts:{dev:'vite',build:'vite build',preview:'vite preview'},dependencies,devDependencies}),
    'package-lock.json':json({name,version,lockfileVersion:3,requires:true,packages})
  }
}

const config=`import {createHash} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'

export default function config({command}){
  const define={}
  if(command==='build'){
    const coat=readFileSync(new URL('./model/hummer-coat.glb',import.meta.url))
    define.__COAT_META__=JSON.stringify({size:coat.length,sha:createHash('sha256').update(coat).digest('hex')})
  }
  const solo=fileURLToPath(new URL('./src/solo.js',import.meta.url))
  return {define,resolve:{alias:{'./visitors.js':solo,'./sharing.js':solo}}}
}
`
function readme(byline){
  return [
    '# Hummer on Campus','',byline,'',
    'Explore a stylised Ashoka University campus at cat height. Help Hummer find five friends before sunset.','',
    '## Run locally','',
    'Use Node.js 22.12 or newer with npm. Run these commands in the project directory.','',
    '```sh','npm ci --ignore-scripts','npm run dev -- --host 127.0.0.1','```','',
    'Open the loopback address printed by Vite. To try the built game locally, run the following.','',
    '```sh','npm run build','npm run preview -- --host 127.0.0.1','```','',
    'The build writes the site to `dist/`. Serve that directory over HTTP.','',
    '## Credits','',
    'Cubbon Park by Pracosm inspired the idea of exploring a familiar place at animal height.',
    'This independent fan game has no affiliation with Ashoka University.','',
    'The original work remains with its owners. See [third-party notices](public/licenses.txt) for the libraries and fonts.',''
  ].join('\n')
}

function writeFresh(output,entries){
  const dest=resolve(output),stamp=new Date('2000-01-01T00:00:00Z')
  for(const parent of [dest,realpathSync(dirname(dest))]){
    if(parent.split(/[\\/]/).some(s=>s.toLowerCase()==='.git'))throw new Error()
  }
  // Exclusive creation also rejects an existing directory or leaf symlink.
  mkdirSync(dest,{mode:0o700})
  const folders=new Set([dest])
  for(const name of [...entries.keys()].sort()){
    const path=join(dest,name)
    if(!folders.has(dirname(path))){
      mkdirSync(dirname(path),{recursive:true,mode:0o755})
      for(let p=dirname(path);p!==dest;p=dirname(p))folders.add(p)
    }
    writeFileSync(path,entries.get(name),{mode:0o644,flag:'wx'})
    utimesSync(path,stamp,stamp)
  }
  for(const path of folders)utimesSync(path,stamp,stamp)
}

export function exportSolo({files,policy,digest,review,add,output}){
  const prefix=!files.has('index.html')&&files.has('production/index.html')?'production/':''
  const entries=new Map()
  let blocked=false
  function reject(name,type){blocked=true;add(prefix+name,type)}
  const text=name=>entries.get(name).toString()
  for(const path of files.keys()){
    if(!path.startsWith(prefix))continue
    const name=path.slice(prefix.length)
    if(name.startsWith('public/')&&!Object.hasOwn(policy.assets,name))reject(name,'public-asset-needs-review')
    if(/^src\/.*\.(?:m?js|css)$/.test(name)&&!policy.modules.includes(name)&&
       !/^src\/(?:sharing\.(?:js|css)|walk\.js|visitors\.js)$/.test(name))reject(name,'module-needs-review')
  }
  const required=['index.html','package.json','package-lock.json',...policy.modules,...Object.keys(policy.assets)]
  for(const name of required){
    if(!/^(?:[a-zA-Z0-9_-]+\/)*[a-zA-Z0-9_-]+\.[a-z0-9]+$/.test(name)){reject(name,'unsafe-scope');continue}
    if(privatePath.test(name)){reject(name,'private-path');continue}
    const file=files.get(prefix+name)
    if(!file?.body||file.mode!=='100644'){reject(name,'missing-or-irregular');continue}
    entries.set(name,file.body)
    if(policy.assets[name]&&digest(file.body)!==policy.assets[name])reject(name,'asset-digest-changed')
  }
  if(blocked)return 0
  // A fork must not send support to the deployment owner's account.
  // Remove only the payment destination. Continue checking the complete menu.
  let index
  try{index=soloIndex(text('index.html'))}
  catch{reject('index.html','unexpected-support-address');return 0}
  entries.set('index.html',Buffer.from(index))
  const score=text('src/scorecard.js')
  // These are the existing visible credits and canonical links. Do not
  // exempt the remainder of any file from private data checks.
  const anchor=index.match(/<a class="maker"[\s\S]*?<\/a>/)?.[0]??''
  const links=index.match(/https:\/\/[^\s"]+/g)??[]
  const caption=score.match(/text\('Game by [^\n]*\n\s*text\('[^\n]*/)?.[0]??''
  const photo=text('src/class-photo.js')
  const footer=photo.match(/type\('hummer\.[^\n]*\n\s*type\('Game by [^\n]*\n\s*type\('[^\n]*/)?.[0]??''
  if(!footer||digest(JSON.stringify([anchor,...links,caption,footer]))!==policy.credits){
    reject('index.html','credit-needs-review');return 0
  }
  const name=anchor.match(/Game by <b>([^<]+)<\/b>/)?.[1],link=anchor.match(/href="([^"]+)"/)?.[1]
  if(!name||!link){reject('index.html','credit-missing');return 0}
  const byline='Game by ['+name+']('+link+').'
  try{
    const manifests=packages(JSON.parse(text('package.json')),JSON.parse(text('package-lock.json')))
    if(digest(manifests['package-lock.json'])!==policy.lock)reject('package-lock.json','dependency-review-required')
    for(const [name,body] of Object.entries(manifests))entries.set(name,Buffer.from(body))
  }catch{reject('package-lock.json','invalid-manifest')}
  entries.set('README.md',Buffer.from(readme(byline)))
  entries.set('vite.config.js',Buffer.from(config))
  entries.set('.gitignore',Buffer.from('node_modules/\ndist/\n.env\n.env.*\n*.log\n.DS_Store\n'))
  for(const [name,body] of entries){
    let checked=body
    if(name==='index.html'){
      const safe=links.reduce((s,link)=>s.replace(link,''),index.replace(anchor,''))
      checked=Buffer.from(safe)
    }
    if(name==='src/scorecard.js')checked=Buffer.from(score.replace(caption,''))
    if(name==='src/class-photo.js')checked=Buffer.from(photo.replace(footer,''))
    if(name==='README.md')checked=Buffer.from(text(name).replace(byline,''))
    review(name,checked,type=>reject(name,type))
  }
  if(blocked)return 0
  if(output!==undefined){
    try{writeFresh(output,entries)}
    catch(e){reject('',e.code==='EEXIST'?'destination-exists':'output-failed');return 0}
  }
  return entries.size
}
