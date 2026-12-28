import {existsSync} from 'node:fs'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'

export const project=fileURLToPath(new URL('../..',import.meta.url))

export function loopback(server,https=false){
  const url=new URL(server)
  if(!['127.0.0.1','localhost','[::1]'].includes(url.hostname)||url.username||url.password||
     !(url.protocol==='http:'||https&&url.protocol==='https:'))throw Error('Use a loopback Vite server')
  return url
}

// Empty CHROME_CHANNEL selects Playwright's bundled Chromium explicitly.
// Metal accelerates the desktop scene capture on Mac only.
export function browserOptions({desktop=false,platform=process.platform,channel=process.env.CHROME_CHANNEL,
  chrome=platform==='darwin'&&existsSync('/Applications/Google Chrome.app')}={}){
  channel??=chrome?'chrome':''
  const args=['--disable-background-networking']
  if(desktop&&platform==='darwin')args.push('--use-angle=metal')
  return {headless:true,args,...channel&&{channel}}
}

export function fontPython(platform=process.platform){
  return join(project,'checks/engine/font-tools',platform==='win32'?'Scripts/python.exe':'bin/python')
}
