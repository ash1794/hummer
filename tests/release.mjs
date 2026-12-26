// node tests/release.mjs [directory]
// Build without local .env files. If given a directory (e.g. dist), also check
// that it contains exactly this release. Never write into the candidate.
import assert from 'node:assert/strict'
import {mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync} from 'node:fs'
import {join, relative, resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {gzipSync} from 'node:zlib'
import {build, normalizePath} from 'vite'
import sharp from 'sharp'
import validator from 'gltf-validator'

const root=fileURLToPath(new URL('../',import.meta.url))
const read=path=>readFileSync(join(root,path),'utf8')
const candidate=process.argv[2] && resolve(process.argv[2])
// Keep Vite's generated module IDs stable even when called from a parent folder.
process.chdir(root)
const browserPackages=['@fontsource/lilita-one','@fontsource/nunito','three']
const packages=[...browserPackages,'ws']
const publicNames=files(join(root,'public'),false)
const publicFiles=[
  'garden.mp3','golden-hour.mp3','mew0.mp3','mew1.mp3','purr.mp3',
  ...publicNames.filter(name=>/^mew[2-9]\.mp3$/.test(name)),
  'hummer.svg','hummer.webp','paper.png','postcard.jpg','licenses.txt'
]
const coat='model/hummer-coat.glb', atlas='model/coat-atlas.webp'
const origins=new Set([
  'index.html',coat,atlas,
  'node_modules/@fontsource/lilita-one/files/lilita-one-latin-400-normal.woff2',
  ...[600,800].map(weight=>'node_modules/@fontsource/nunito/files/nunito-latin-'+weight+'-normal.woff2')
])

function checkDependencies(){
  const manifest=JSON.parse(read('package.json'))
  const lock=JSON.parse(read('package-lock.json'))
  const installed=Object.entries(lock.packages)
    .filter(([path,entry])=>path && !entry.dev).map(([path])=>path).sort()
  assert.deepEqual(Object.keys(manifest.dependencies).sort(),packages,'Review runtime dependencies')
  assert.deepEqual(installed,packages.map(pkg=>'node_modules/'+pkg),'Review transitive runtime dependencies')
  const ws=lock.packages['node_modules/ws'].version
  assert.equal(manifest.dependencies.ws,ws,'Pin the room relay dependency to its exact lockfile version')
  assert.equal(JSON.parse(read('node_modules/ws/package.json')).version,ws,'Run npm ci before testing')
  assert.equal(read('server/licenses.txt').trim(),read('node_modules/ws/LICENSE').trim(),'Update the server-only ws notice')
}

// List only the two directories Vite uses. Reject links and unexpected
// directories without traversing them, even if they would normally be hidden.
function files(dir,allowAssets=true){
  const result=[]
  for(const item of readdirSync(dir,{withFileTypes:true})){
    if(allowAssets && item.isDirectory() && item.name==='assets'){
      for(const file of files(join(dir,'assets'),false))result.push('assets/'+file)
    }else{
      assert(item.isFile(),'Unexpected directory or symlink: '+item.name)
      result.push(item.name)
    }
  }
  return result.sort()
}

function checkNotices(text){
  for(const pkg of [...browserPackages,'rolldown']){
    const license=read('node_modules/'+pkg+'/LICENSE').trim()
    assert(text.includes(license),'Missing or outdated license for '+pkg)
  }
  const vite=read('node_modules/vite/LICENSE.md').split('# Licenses of bundled dependencies')[0]
  assert(text.includes(vite.slice(vite.indexOf('MIT License')).trim()),'Missing or outdated Vite notice')
}

function checkCode(name,text,names){
  // These are the only nonlocal identifiers in the game. The social card
  // points back to a file in this release. SVG and XHTML use XML namespaces.
  const safe=text.replaceAll('http://www.w3.org/2000/svg','').replaceAll('http://www.w3.org/1999/xhtml','')
    .replace(/<meta property="og:image" content="https:\/\/hummer\.ash1794\.me\/postcard\.jpg"\s*\/?>/,'')
  assert(!/(?:https?|wss?):\/\/|["'`]\/\/[\w.-]/i.test(safe),'External URL in '+name)
  assert(!/sourceMappingURL|__hummer|@vite\/client|\/@fs\/|\/Users\/|\/home\/|design\/reference|ops\/private|markings\.png|;base64,/i.test(text),
    'Development artifact or embedded data in '+name)
  for(const [,path] of text.matchAll(/(?:\b(?:src|href)=|url\()["']?\/([^"')\s]+)/g)){
    assert(names.has(path),'Broken reference in '+name+' to '+path)
    if(name==='index.html')assert(!/\.glb$|\.mp3$|\/coat-atlas-/.test(path),'Heavy preload on title screen: '+path)
  }
}

function checkGraph(output){
  const products=new Map(output.map(item=>[item.fileName,item]))
  const sources=new Map()
  for(const item of output){
    const {fileName}=item
    assert(/^(index\.html|assets\/[\w-]+\.(?:css|js|woff2|glb|webp))$/.test(fileName),'Unexpected output: '+fileName)
    if(item.type==='asset'){
      assert(item.originalFileNames.length,'Unknown asset source: '+fileName)
      for(const path of item.originalFileNames){
        const src=normalizePath(relative(root,resolve(root,path)))
        assert(origins.has(src),'Unapproved asset: '+src)
        sources.set(src,fileName)
      }
      continue
    }
    for(const id of item.moduleIds){
      if(/^\0vite\/(?:modulepreload-polyfill|preload-helper)\.js$/.test(id)||id==='\0rolldown/runtime.js')continue
      const src=normalizePath(relative(root,id))
      assert(/^(?:index\.html|src\/[\w/-]+\.(js|css)|node_modules\/three\/(build|examples\/jsm)\/[\w./-]+\.js)$/.test(src),
        'Unapproved browser module: '+src)
    }
    for(const dep of [...item.imports,...item.dynamicImports]){
      assert(products.has(dep),'Missing or external import from '+fileName)
    }
  }
  for(const src of origins)assert(sources.has(src),'Missing production asset: '+src)

  // The title screen should not pay for WebGL or the model before Play.
  const initial=new Set(output.filter(x=>x.isEntry))
  assert(initial.size,'Missing entry point')
  for(const item of initial){
    assert(!item.moduleIds.some(id=>id.includes('/node_modules/three/')),'Three.js loaded at startup')
    for(const dep of item.imports)initial.add(products.get(dep))
  }
  return sources
}

async function checkModel(bytes){
  const {issues}=await validator.validateBytes(bytes,{maxIssues:5})
  assert.equal(issues.numErrors+issues.numWarnings,0,JSON.stringify(issues.messages))
  const json=bytes.toString('utf8',20,20+bytes.readUInt32LE(12))
  checkCode('coat metadata',json,new Set())
  const doc=JSON.parse(json)
  assert(!doc.images?.length && doc.buffers.every(b=>!b.uri),'Coat must not embed images or fetch external data')
  const part=doc.meshes[0].primitives[0]
  assert(doc.skins.length && part.targets[0].POSITION!=null,'Missing motion rig or fur morph')
  // A valid GLB can still attach the wrong limbs if the rig was reordered.
  const {createCat}=await import('../src/cat.js')
  const bones=createCat(0).root.children[0].skeleton.bones
  assert.deepEqual(doc.skins[0].joints.map(id=>doc.nodes[id].name),bones.map((b,i)=>b.name+'_'+i),
    'Coat and runtime joint order differ. Rebuild the coat.')
  for(const key of ['POSITION','NORMAL','COLOR_0','JOINTS_0','WEIGHTS_0','_SURFACE','_PIGMENT']){
    assert(key in part.attributes,'Coat missing '+key)
  }
}

async function checkImage(name,bytes,isAtlas){
  const image=sharp(bytes)
  const info=await image.metadata()
  assert.equal(info.format,name.endsWith('.jpg')?'jpeg':name.split('.').pop(),'Unexpected format in '+name)
  assert(!info.exif && !info.xmp && !info.iptc && !info.comments?.length,'Image metadata in '+name)
  if(!isAtlas)return
  assert.deepEqual([info.width,info.height],[1536,1024])
  // Even a renamed or partially blanked turnaround is a leak. Only the two
  // reviewed islands and their mip padding can contain non-neutral pixels.
  const pixels=await image.toColourspace('srgb').removeAlpha().raw().toBuffer()
  let flank=false,face=false
  for(let i=0;i<pixels.length;i+=3){
    if(pixels[i]===pixels[0] && pixels[i+1]===pixels[1] && pixels[i+2]===pixels[2])continue
    const x=(i/3)%info.width,y=Math.floor(i/3/info.width)
    if(x>=178 && x<=557 && y>=168 && y<=347)flank=true
    else if(x>=693 && x<=1092 && y>=548 && y<=970)face=true
    else assert.fail('Unmasked artwork in coat atlas')
  }
  assert(face && flank,'Missing pigment in coat atlas')
}

function checkAudio(name,bytes){
  // The encoder adds a single ID3v2 TSSE frame. Reject embedded artwork,
  // comments and other tags until they have been deliberately reviewed.
  let offset=0
  if(bytes.toString('ascii',0,3)==='ID3'){
    const size=bytes.subarray(6,10).reduce((n,v)=>n*128+v,0)
    offset=10+size
    assert(/^(?:TSSE.{6}[\x00\x03]Lavf[\d.]+)?\x00*$/s.test(bytes.toString('latin1',10,offset)),
      'Unexpected ID3 metadata in '+name)
  }
  assert(bytes[offset]===255 && (bytes[offset+1]&224)===224,'Missing MPEG frame in '+name)
  assert(bytes.subarray(-128,-125).toString('latin1')!=='TAG','Unexpected ID3v1 metadata in '+name)
}

async function audit(dir){
  const {output}=await build({root,envDir:false,logLevel:'error',build:{outDir:dir,emptyOutDir:false}})
  const sources=checkGraph(output)
  const expected=[...publicFiles,...output.map(x=>x.fileName)].sort()
  assert.deepEqual(files(dir),expected,'Unexpected or missing build files')
  if(candidate)assert.deepEqual(files(candidate),expected,'Candidate has extra, missing or stale files')
  const names=new Set(expected)
  let total=0,js=0,jsGzip=0
  for(const name of expected){
    const bytes=readFileSync(join(dir,name))
    assert(bytes.length,'Empty file: '+name)
    if(candidate)assert(bytes.equals(readFileSync(join(candidate,name))),'Candidate differs: '+name)
    total+=bytes.length
    if(name.endsWith('.js')){js+=bytes.length;jsGzip+=gzipSync(bytes).length}
    if(/\.(?:css|js|html|svg)$/.test(name))checkCode(name,bytes.toString(),names)
    if(name==='licenses.txt')checkNotices(bytes.toString())
    if(name===sources.get(coat))await checkModel(bytes)
    if(name.endsWith('.mp3'))checkAudio(name,bytes)
    if(/\.(?:webp|png|jpg)$/.test(name))await checkImage(name,bytes,name===sources.get(atlas))
  }
  const kb=n=>Math.round(n/1000)+' kB'
  console.log('Release verified.',expected.length,'files,',kb(total),'total,',kb(js),'JS ('+kb(jsGzip)+' gzip).')
  if(candidate)console.log('Candidate matches the isolated build:',candidate)
}

checkDependencies()
assert.deepEqual(publicNames,publicFiles.sort(),'Review the public directory before copying')
const workspace=join(root,'checks/distribution')
mkdirSync(workspace,{recursive:true})
const dir=mkdtempSync(join(workspace,'release-'))
try{await audit(dir)}finally{rmSync(dir,{recursive:true,force:true})}
