// Search only the curated routing table. Open the selected files for line numbers.
import {readFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {resolve} from 'node:path'
const root=fileURLToPath(new URL('../',import.meta.url))
const read=file=>readFileSync(resolve(root,file),'utf8')
export function parseIndex(text=read('RESOURCE_INDEX.md')){
  return text.split('\n').filter(s=>s.startsWith('| ')&&s.includes('\x60')).map(line=>{
    const [,task,...rest]=line.split('|')
    const refs=Array.from(rest.join(' ').matchAll(/\x60([^\x60]+)\x60/g),m=>m[1])
    if(!refs.length||refs.length>3||!task.trim())throw Error('Expected one to three references for '+task)
    return {task:task.trim(),refs}
  })
}
export function locate(ref){
  const [file,section]=ref.split('#')
  if(!/^[\w.~/-]+$/.test(file)||file.includes('..')||file.startsWith('/'))throw Error('Bad resource path')
  const lines=read(file).split('\n')
  if(!section)return file
  const index=lines.findIndex(l=>file.endsWith('.md')?l.replace(/^#+ /,'')===section||
    (/^#+ /.test(l)&&l.replace(/^#+ /,'').toLowerCase().replace(/ +/g,'-')===section):
    file.endsWith('.cs')?new RegExp('(?:void|IEnumerator|bool|float)\\s+'+section+'\\s*\\(').test(l):
    file.endsWith('.html')?l.includes('id="'+section+'"'):
    file.endsWith('.json')?l.trim().startsWith('"'+section+'":'):
    new RegExp('(?:function|class|const|let|def)\\s+'+section+'\\b').test(l))
  if(index<0)throw Error('Update missing section in RESOURCE_INDEX.md for '+ref)
  return file+':'+(index+1)+'  '+section
}
const terms=s=>s.toLowerCase().replace(/['’]s\b/g,'').split(/[^a-z0-9]+/).filter(t=>t.length>1&&
  !/^(a|at|is|has|this|that|to|the|for|too|our|his|her|he|of|it|on|and|when|with|what|how|does|will|can|not|fix|game|hummer|cat|make|js|mjs|tests|src)$/.test(t)).map(t=>t.replace(/(ing|es|s)$/,''))
const synonyms=[
  ['fast','slow','pace','speed','acceleration'], ['face','portrait','cheek','profile'],
  ['tail','plume','ring'], ['hair','fur','coat','fibre','strand'], ['jerk','jerky','jumpiness','shake'],
  ['joystick','stick','thumb','swipe','touch','mobile'], ['stride','gait','limp','paw','walk'],
  ['footstep','foley','sound','audio'], ['ledg','ledge','hang','catch','grip'],
  ['precision','clip','clipping','collision'], ['lag','performance','fps','delay'],
  ['score','coin','reward'], ['catnap','ending','sunset'], ['room','inside','interior'],
  ['shader','exposure','lighting'],['licence','license','provenance','rights']
].map(group=>new Set(terms(group.join(' '))))
export function find(query,index=parseIndex()){
  const keys=[...new Set(terms(query))]
  return index.map(row=>{
    const name=terms(row.task),file=terms(row.refs.join(' '))
    const score=keys.reduce((n,k)=>n+(name.includes(k)?6:file.includes(k)?3:
      synonyms.some(group=>group.has(k)&&name.some(w=>group.has(w)))?2:0),0)
    return {...row,score}
  }).filter(r=>r.score).sort((a,b)=>b.score-a.score)
}

if(resolve(process.argv[1]||'.')===fileURLToPath(import.meta.url)){
  const index=parseIndex()
  if(process.argv[2]==='--check'){
    for(const {refs} of index)refs.forEach(locate)
    console.log(index.length,'resource rows checked')
  }else{
    const query=process.argv.slice(2).join(' ')
    if(!query)for(const row of index)console.log(row.task)
    else{
      const [best,...others]=find(query,index)
      if(!best)console.log('No local match. Check the external leads and explain any new dependency.')
      else{
        console.log(best.task+'\n'+best.refs.map(locate).join('\n'))
        if(others[0]?.score>=best.score*.6)console.log('Also indexed · '+others[0].task)
      }
    }
  }
}
