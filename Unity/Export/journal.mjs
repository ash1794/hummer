// Reuse the same campus artwork and coordinate system in the Unity journal.
import {existsSync,mkdirSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {chromium} from 'playwright'
import sharp from 'sharp'
const url=new URL(process.argv[2])
if(url.protocol!=='http:'||url.hostname!=='127.0.0.1')throw Error('Loopback preview required')
const root=join(process.argv[3],'Generated','Resources')
mkdirSync(root,{recursive:true})
const browser=await chromium.launch({channel:existsSync('/Applications/Google Chrome.app')?'chrome':undefined})
try{
  const page=await browser.newPage({serviceWorkers:'block'})
  await page.route('**/*',async route=>{
    const r=new URL(route.request().url())
    if(r.origin!==url.origin)return route.abort()
    if(r.pathname==='/')return route.fulfill({contentType:'text/html',body:'<body></body>'})
    if(r.pathname!=='/src/journal.js')return route.continue()
    const result=await route.fetch()
    return route.fulfill({contentType:'application/javascript',body:await result.text()+'\nexport {campusMap};\n'})
  })
  await page.goto(url.href)
  const source=await page.evaluate(async()=> (await import('/src/journal.js')).campusMap())
  if(!source.startsWith('<svg ')||!source.includes('viewBox="-87 -130 174 250"'))throw Error('Journal plane changed')
  const data=Buffer.from(source.replace('<svg ','<svg width="1218" height="1750" '))
  writeFileSync(join(root,'Journal.png'),await sharp(data).png().toBuffer())
}finally{await browser.close()}
