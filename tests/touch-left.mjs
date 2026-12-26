// Exercise the shipped pad rules in an empty, offline viewport. The 15 px
// thumb offset is also used by the full multi-touch run in touch-pace.mjs.
import assert from 'node:assert/strict'
import {existsSync,readFileSync} from 'node:fs'
import {chromium} from 'playwright'
import {stickPace} from '../src/controls.js'

const css=['style','play'].map(name=>readFileSync(new URL('../src/'+name+'.css',import.meta.url),'utf8')).join('\n')
const browser=await chromium.launch({channel:existsSync('/Applications/Google Chrome.app')?'chrome':undefined,
  args:['--disable-background-networking']})
try{
  const page=await browser.newPage({isMobile:true,hasTouch:true,offline:true,serviceWorkers:'block'})
  await page.setContent('<meta name="viewport" content="width=device-width,initial-scale=1"><style>'+css+
    '</style><body data-mode="game" data-touch="true"><div id="app"><div id="hud"><div id="pad"></div></div></div>')
  const cdp=await page.context().newCDPSession(page)
  for(const [width,height,left=0,right=0] of [[320,568],[390,844],[420,912],[568,320],[844,390],[844,390,44],[852,393,59],[852,393,0,59]]){
    await page.setViewportSize({width,height})
    await cdp.send('Emulation.setSafeAreaInsetsOverride',{insets:{left,right}})
    const box=await page.locator('#pad').boundingBox()
    assert(box&&box.width>0&&box.x>=0&&box.x+box.width<=width,'Pad missing or outside viewport')
    const center=box.x+box.width/2
    for(const [side,space] of [['left',center-left],['right',width-right-center]]){
      const available=space-15-1
      assert.equal(stickPace(available,box.width).run,1,'Sprint unreachable on the '+side+' at '+width+'px with inset '+left)
    }
  }
}finally{await browser.close()}
