// node Unity/Export/hero.mjs http://127.0.0.1:5283/ Unity/Assets/Hummer
import {existsSync} from 'node:fs'
import {mkdir,rename,rm,writeFile} from 'node:fs/promises'
import {resolve,join} from 'node:path'
import {createHash} from 'node:crypto'
import {gzipSync} from 'node:zlib'
import {chromium} from 'playwright'
import {captureHero} from './hero-source.mjs'

const [, ,url,destination]=process.argv
if(!url||!destination)throw Error('Pass a loopback Vite URL and the Unity/Assets/Hummer directory')
const {origin,hostname,protocol}=new URL(url)
if(!['localhost','127.0.0.1','[::1]'].includes(hostname)||protocol!=='http:')throw Error('Use a loopback Vite dev server')
const browser=await chromium.launch({channel:existsSync('/Applications/Google Chrome.app')?'chrome':undefined,
  args:['--disable-background-networking']})
const output=resolve(destination,'Generated/Resources')
const file=join(output,'HummerHero.bytes'),coatFile=join(output,'HummerCoat.bytes')
const hairFile=join(output,'HummerHairs.bytes')
try{
  const page=await browser.newPage()
  const errors=[],blocks=[],coatBlocks=[],hairBlocks=[]
  page.on('pageerror',error=>errors.push(error.message))
  // Load only modules requested by the exporter. No gameplay, user save or HMR.
  await page.routeWebSocket('**/*',()=>{})
  await page.route('**/*',route=>{
    const u=new URL(route.request().url())
    if(u.origin!==origin)return route.abort()
    if(u.pathname==='/__hero__.html')return route.fulfill({contentType:'text/html',body:'<!doctype html>'})
    return route.continue()
  })
  await page.goto(origin+'/__hero__.html')
  await page.exposeFunction('receiveHeroBytes',encoded=>{blocks.push(Buffer.from(encoded,'base64'))})
  await page.exposeFunction('receiveCoatBytes',encoded=>{coatBlocks.push(Buffer.from(encoded,'base64'))})
  await page.exposeFunction('receiveHairBytes',encoded=>{hairBlocks.push(Buffer.from(encoded,'base64'))})
  const report=await page.evaluate(captureHero)
  if(errors.length)throw Error(errors.join('\n'))
  const raw=Buffer.concat(blocks),coat=Buffer.concat(coatBlocks)
  if(raw.length!==report.bytes||coat.length!==report.coatBytes)throw Error('Incomplete hero export')
  const hair=Buffer.concat(hairBlocks)
  if(hair.length!==report.hairBytes)throw Error('Incomplete guard hair export')
  const bytes=gzipSync(raw,{level:9})
  await mkdir(output,{recursive:true})
  await writeFile(hairFile+'.part',hair)
  await writeFile(file+'.part',bytes)
  await writeFile(coatFile+'.part',coat)
  await rename(hairFile+'.part',hairFile)
  await rename(coatFile+'.part',coatFile)
  await rename(file+'.part',file)
  console.log(JSON.stringify({...report,decodedBytes:raw.length,bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')},null,2))
}finally{
  await browser.close()
  await rm(file+'.part',{force:true})
  await rm(coatFile+'.part',{force:true})
  await rm(hairFile+'.part',{force:true})
}
