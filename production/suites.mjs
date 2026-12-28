import {readdirSync} from 'node:fs'
import {casesFor,phases,promises,unityPlayerChecks} from './intent.mjs'
import {parseIndex,locate} from './find.mjs'

export function auditCoverage(files=readdirSync('tests')){
  const names=new Set(phases.flatMap(p=>casesFor(p)))
  const expected=[...names].map(n=>n+'.mjs')
  for(const [file,area] of Object.entries(unityPlayerChecks)){
    if(!Object.hasOwn(promises,area))throw Error('Unknown Unity promise for '+file)
    expected.push(file.slice('tests/'.length))
  }
  const missing=expected.filter(n=>!files.includes(n))
  const orphan=files.filter(n=>n.endsWith('.mjs')&&!expected.includes(n))
  if(missing.length||orphan.length)throw Error('Update production/intent.mjs. Missing '+missing.join(',')+' Unassigned '+orphan.join(','))
  for(const p of Object.values(promises))if(!p.unit.length||!p.review||!p.stop)throw Error('Incomplete promise '+p.title)
  const resources=parseIndex()
  if(!resources.length)throw Error('Empty resource index')
  for(const {refs} of resources)refs.forEach(locate)
  return {suites:names.size,resources:resources.length}
}

// Every test process receives its own bounded lifetime. No shell parsing.
export const job=(name,file,args=[],env={},timeout=120)=>({name,cmd:process.execPath,args:[file,...args],env,timeout})
export function suite(phase,{focus,url,dir,full=false,repo}={}){
  if(phase!=='unit'&&!/^http:\/\/127\.0\.0\.1:\d+\/$/.test(url))throw Error('Expected temporary loopback server')
  const list=[]
  const cases=casesFor(phase,focus)
  const add=(name,args=[],tag='',env={})=>list.push(job(phase+'-'+name+tag,'tests/'+name+'.mjs',args,{...url&&{URL:url},...env},phase==='unit'?60:360))
  for(const n of cases){
    if(phase==='unit'){
      if(n==='source-audit'){
        // Audit Git history only on an exact committed candidate.
        add(n,full?[repo]:['--snapshot'])
      }else add(n)
    }else if(phase==='play'){
      switch(n){
        case 'camera-rest-scenes':add(n);add(n,['--phone'],'-phone');break
        case 'tracker-clearance':add(n,[url]);add(n,[url,'--all'],'-all');break
        case 'rooms-relay':case 'visitors-browser':add(n);break
        case 'campus-routes':add(n,full?['--grid','--full']:['--grid']);break
        case 'replay':add(n,['--reference']);break
        default:add(n,[url])
      }
    }else switch(n){
      case 'release':add(n,[dir,'--url',url]);break
      case 'published-fixture':add(n,[dir]);break
      case 'published':add(n,[url,dir]);break
      case 'player':
        for(const [engine,mode] of [['chromium','desktop'],['chromium','touch'],...full?[['webkit','touch'],['firefox','desktop']]:[]]){
          add(n,[url,mode],'-'+engine+'-'+mode,{PLAYER_ENGINE:engine})
        }
        break
      default:add(n,[url])
    }
  }
  // Distribution tests use the real entry points with throwaway fixtures.
  // They must also run in a staged snapshot with no Editor or imported assets.
  if(phase==='unit'&&cases.includes('unity-cli')){
    list.push(job('unit-unity-package','Unity/Web/package.test.mjs'),
      {name:'unit-unity-portable',cmd:process.platform==='win32'?'python':'python3',args:['Unity/Export/portable.test.py'],env:{},timeout:60})
  }
  return list
}
