// Keep the player panel and the downloadable notice in sync. The original
// browser notices remain intact, with a separate heading for authoring tools.
import {readFileSync} from 'node:fs'

export function gameNotices(){
  const original=readFileSync(new URL('../../public/licenses.txt',import.meta.url),'utf8')
  const terms=readFileSync(new URL('../Web/terms.txt',import.meta.url),'utf8')
  const fonts=original.indexOf('Newsreader (Fontsource)')
  const legacy=original.indexOf('AMD FidelityFX Super Resolution')
  const player=terms.indexOf('Unity 6000.')
  if(fonts<=0||legacy<=fonts||player<0||!original.includes('Atkinson Hyperlegible Next'))
    throw Error('Check the player, type and authoring credits before publishing')
  return [
    'Hummer on Campus · Game by ash1794',
    'An independent fan game. Neither Ashoka University nor Unity endorses this game.',
    'The current edition runs on Unity 6 with the Universal Render Pipeline. On the web the Unity player uses WebAssembly and WebGL 2.',
    'Cubbon Park inspired the idea of exploring a familiar place through an animal’s eyes. Hummer, his animations, the campus and the game code were made for this project.',
    'Player and rendering notices',
    terms.slice(player).trim(),
    'Typefaces',
    original.slice(fonts,legacy).trim(),
    'Authoring tools and the earlier browser edition',
    'Three.js and its loader are used to prepare scene data. These historical notices also cover the earlier browser edition. Its renderer is separate from the Unity player.',
    original.slice(0,fonts).trim(),
    original.slice(legacy).trim()
  ].join('\n\n')+'\n'
}
