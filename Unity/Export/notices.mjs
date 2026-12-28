// Freeze each Unity player report at its reviewed editor revision. Never use
// the Editor or Build Support report in a player. No network access at build.
import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'

const read=name=>readFileSync(new URL(name,import.meta.url),'utf8').replaceAll('\r\n','\n')
const version='6000.7.1f1',revision='d6f3d73be958'
export {version as reviewedUnityVersion}
const player={
  web:['WebGL IL2CPP','35de124c0364039d4c0416ec465914475186c0f10ac6b773d115448b100f88f6'],
  mac:['macOS Mono','58e3acc9db689f3d860f3dd92c59579144b6353ba487b7466ead8592609dfbd3'],
  win:['Windows Mono','a38eb54ebf5e41105a297a38f5bdc216da3ed9f96b07c68da9994db5dec50ef3']
}
const modules=new Set(['amd','nvidia','animation','audio','imageconversion','imgui','jsonserialize',
  'physics','screencapture','ui','unitywebrequest','unitywebrequesttexture'].map(m=>'com.unity.modules.'+m))
function inventory(){
  const data=read('../ProjectSettings/ProjectVersion.txt')
  if(!data.includes('m_EditorVersion: '+version+'\n')||
     !data.includes('m_EditorVersionWithRevision: '+version+' ('+revision+')'))
    throw Error('Review the target notices for the new Unity revision')
  const {dependencies}=JSON.parse(read('../Packages/manifest.json'))
  const reviewed=new Map([['com.unity.render-pipelines.universal','17.7.0'],...[...modules].map(id=>[id,'1.0.0'])])
  if(Object.keys(dependencies).length!==reviewed.size||[...reviewed].some(([k,v])=>dependencies[k]!==v))
    throw Error('Review package notices after any Unity manifest change')
  return [...reviewed].map(([id,v])=>id+' '+v).join('\n')
}

export function playerNotices(target){
  if(!Object.hasOwn(player,target))throw Error('Unknown Unity player target')
  const [label,pin]=player[target]
  const text=read('../Notices/'+target+'.txt')
  if(!text.startsWith('Unity '+version+' '+label+' player notices\n')||
     !text.includes(revision)||createHash('sha256').update(text).digest('hex')!==pin)
    throw Error('Review the '+label+' player report against the pinned Unity release')
  return text
}

// Only the common part is baked here. HummerBuild selects the matching player
// report before importing Resources, so a phone never downloads desktop reports.
export function sharedNotices(terms=read('../Web/terms.txt')){
  const original=read('../../public/licenses.txt')
  const fonts=original.indexOf('Newsreader (Fontsource)')
  const legacy=original.indexOf('AMD FidelityFX Super Resolution')
  const rendering=terms.indexOf('Unity rendering package notices follow.')
  if(fonts<=0||legacy<=fonts||rendering<0||!original.includes('Atkinson Hyperlegible Next'))
    throw Error('Check the player, type and authoring credits before publishing')
  const amd=original.slice(legacy).trim()
  const copyright=amd.indexOf('Copyright (c) 2021 Advanced Micro Devices')
  if(copyright<0||!amd.includes('Permission is hereby granted'))throw Error('Missing FSR license')
  return [
    'Hummer on Campus · Game by ash1794',
    'An independent fan game. Neither Ashoka University nor Unity endorses this game.',
    'The current edition runs on Unity 6 with the Universal Render Pipeline. On the web the Unity player uses WebAssembly and WebGL 2.',
    'Cubbon Park inspired the idea of exploring a familiar place through an animal’s eyes. Hummer, his animations, the campus and the game code were made for this project.',
    'Player and rendering notices',
    'Unity packages and built-in modules in this project\n'+inventory(),
    'Unity’s AMD and NVIDIA modules provide device-specific interfaces. The available upscaler depends on the platform and graphics hardware. AMD, FidelityFX, NVIDIA and DLSS belong to their respective owners.',
    'AMD FidelityFX Super Resolution 1 (MIT)\nUnity Render Pipelines Core includes ffx_fsr1.hlsl and ffx_a.hlsl. The same license covers the earlier WebGL 2 adaptation.\n'+
      amd.slice(amd.indexOf('GPUOpen'),amd.indexOf('WebGL 2 adaptation')).trim()+'\n\n'+amd.slice(copyright),
    terms.slice(rendering).trim(),
    'Typefaces',
    original.slice(fonts,legacy).trim(),
    'Authoring tools and the earlier browser edition',
    'Three.js and its loader are used to prepare scene data. These historical notices also cover the earlier browser edition. Its renderer is separate from the Unity player.',
    original.slice(0,fonts).trim()
  ].join('\n\n')+'\n'
}

export function gameNotices(target,terms){
  return sharedNotices(terms)+'\n'+playerNotices(target)
}
