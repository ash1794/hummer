import {existsSync,readFileSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {save} from './process.mjs'
import {promises} from './intent.mjs'
const esc=value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')

// This page stays beside the private test evidence, outside the web build.
export function receipt(dir,r,final=false){
  save(join(dir,'receipt.json'),r)
  if(!final)return
  const title=r.passed?'Checks passed':'Review stopped'
  const link=(path,title)=>existsSync(join(dir,path))?'<a href="'+path+'">'+esc(title)+'</a>':''
  const identity=join(dir,'unit-identity.log')
  const flags=existsSync(identity)?readFileSync(identity,'utf8').split('\n').filter(line=>/^REVIEW|^FAIL/.test(line)):[]
  const body='<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Hummer · '+title+'</title>'+
    '<style>body{margin:0 auto;padding:4vw;max-width:940px;background:#fbf7ef;color:#163a35;font:16px/1.5 system-ui}h1,h2{font:normal 2em Georgia}h1{font-size:clamp(36px,6vw,68px);letter-spacing:-.035em;margin:.2em 0}p{max-width:68ch}table{border-collapse:collapse;width:100%}td{border-bottom:1px solid #d4d9cc;padding:.4em 0}td:last-child{text-align:right}a{color:#13584a;text-underline-offset:.25em}b,pre{color:#933f1c;white-space:pre-wrap}li{margin:.8rem 0}nav{display:flex;gap:1em;flex-wrap:wrap}code{overflow-wrap:anywhere}summary{cursor:pointer}</style>'+
    '<main><small>HUMMER ON CAMPUS &nbsp; / &nbsp; '+esc(r.command)+' &nbsp; / &nbsp; '+esc(r.commit.slice(0,10))+'</small><h1>'+title+'</h1>'+
    '<p>'+esc(r.scope)+' · '+r.checks.filter(c=>c.ok).length+' of '+r.checks.length+' completed checks passed. '+esc(r.finished)+'</p>'+
    (r.failure?'<b>'+esc(r.failure)+'</b>':'')+
    '<nav>'+link('proof/index.html','Inspect Hummer')+link('evidence/rest-phone/review.jpg','Phone poses')+link('evidence/rest-desk/review.jpg','Desktop poses')+link('receipt.json','Full record')+'</nav>'+
    (r.build?'<p>Tested output · '+(r.build.total/1e6).toFixed(2)+' MB · '+Object.keys(r.build.files).length+' files<br><code>'+esc(r.build.id)+'</code></p>':'')+
    '<h2>For visual and device review</h2><p>Browser emulation leaves real phone reach and performance open. Only a person can judge whether this is Hummer in motion.</p>'+
    (flags.length?'<pre>'+esc(flags.join('\n'))+'</pre>':'')+
    '<ul>'+r.focus.map(k=>'<li>'+esc(promises[k].review)+'</li>').join('')+'</ul>'+
    '<details open><summary>Evidence by check</summary><table>'+r.checks.map(c=>'<tr><td>'+link(c.log,c.name)+'</td><td>'+(c.ok?'Pass':'<b>Failed '+esc(c.reason)+'</b>')+'</td><td>'+(c.ms/1000).toFixed(2)+' s</td></tr>').join('')+
    '</table></details></main></html>'
  writeFileSync(join(dir,'index.html'),body)
}
