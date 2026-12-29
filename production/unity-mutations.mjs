// Verify that our Editor checks actually reject the bug they name.
// All changes, imports and PlayerSettings stay inside a disposable project.
import assert from 'node:assert/strict'
import {cpSync,mkdtempSync,mkdirSync,readdirSync,readFileSync,writeFileSync,rmSync,lstatSync} from 'node:fs'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {runJob,withProjectLock} from '../Unity/Export/job.mjs'

const cases=[
  ['stool','Adventure/CampusAdventure','(cat.ledge || motor==null || trail.Visible(p,cat.at,.12f))',
    'true','Adventure parity: a stool should block'],
  ['slope','Adventure/AdventureTrail',' || DownToField(p,target)','',
    'Adventure parity: walk down to the field'],
  ['pounce','Adventure/CampusAdventure','(motor==null || trail.Visible(p,field,.12f))',
    'true','Adventure parity: pounce landing ignored sight'],
  ['no-practice-pay','Adventure/CampusAdventure.Leaves','if(Practising)return;','',
    'Leaf rounds: practice caused progress'],
  ['wake-debit','Adventure/AdventureSave','coins-=amount;','coins-=amount+1;',
    'Leaf rounds: travel locked earned bandana'],
  ['lost-marks','Adventure/LeafRound','Array.Clear(pins,0,Count);','',
    'Leaf rounds: atomic nap'],
  ['call-limit','Adventure/CampusAdventure.Leaves','Rounds.turned|=1<<id;','',
    'Leaf rounds: redirect must be per patch'],
  ['sticky-leaf','Adventure/CampusAdventure.Leaves',
    'float brake=Ease(Mathf.InverseLerp(7.15f,5.5f,r))*Ease(Mathf.InverseLerp(4.4f,5.17f,r));',
    'float brake=1f;', 'Leaf rounds: leaf interrupted the walk to Chai'],
  ['last-meow','Class/ClassRules','elapsed > 40.8','elapsed > 41.8','Class: expected meow'],
  ['flight','Class/ClassRules','lead.InFrame=ExposeApex=true','lead.InFrame=ExposeApex=false',
    'Class: wrong flying exposures clean'],
  ['three-guests','Class/ClassPhoto','i < order.Length; i++','i < order.Length - (Count==3?1:0); i++',
    'Class: wrong guest in photo mask']
]
const root=fileURLToPath(new URL('../',import.meta.url))
const logs=join(root,'checks','engine')
await withProjectLock(logs,async signal=>{
  const evidence=mkdtempSync(join(logs,'mutations-'))
  const copy=join(evidence,'project')
  const engine=join(copy,'Unity')
  const runs=join(copy,'checks','engine')
  mkdirSync(runs,{recursive:true})
  console.log('Unity regression reports · checks/engine/'+evidence.split(/[\\/]/).at(-1))
  async function run(label,expected){
    const before=new Set(readdirSync(runs))
    const result=await runJob(process.execPath,['Unity/cli.mjs','check'],
      {cwd:copy,stdio:'inherit',timeout:900000,signal})
    assert(!result.stopped,label+' '+result.stopped)
    const names=readdirSync(runs).filter(n=>!before.has(n)&&/^unity-check-.*\.log$/.test(n))
    assert.equal(names.length,1,label+' needs the actual Editor log')
    const log=readFileSync(join(runs,names[0]),'utf8')
    writeFileSync(join(evidence,label+'.log'),log,{mode:0o600})
    if(!expected){
      assert.equal(result.code,0,label+' must pass')
      assert(log.includes('HUMMER_OK check'))
      return
    }
    assert.equal(result.code,1,label+' survived')
    assert(!/error CS\d+|^HUMMER_OK check/m.test(log),label+' failed to compile or returned success')
    assert(log.includes('InvalidOperationException: '+expected),label+' failed for the wrong reason · '+expected)
    console.log('Caught '+label+' · '+expected)
  }
  try{
    for(const item of ['Assets','Packages','ProjectSettings','Notices','GAME_VERSION','cli.mjs','Export/job.mjs']){
      cpSync(join(root,'Unity',item),join(engine,item),{recursive:true,filter:path=>{
        assert(!lstatSync(path).isSymbolicLink(),'Mutation tests require local project inputs')
        return true
      }})
    }
    await run('baseline')
    for(const [name,file,from,to,expected] of cases){
      const path=join(engine,'Assets','Hummer',file+'.cs')
      const original=readFileSync(path,'utf8')
      assert.equal(original.split(from).length,2,name+' has a stale or ambiguous mutation')
      writeFileSync(path,original.replace(from,to))
      try{await run(name,expected)}
      finally{writeFileSync(path,original)}
    }
    await run('restored')
    console.log(cases.length+' Unity regressions detected. Clean controls passed before and after.')
  }finally{
    rmSync(copy,{recursive:true,force:true,maxRetries:3})
  }
})
