// Use the complete generated campus. Only canvas paint commands are inert.
// Three still builds the geometry, solid grid, listeners and navigation data.
import {createWorld} from '../../src/world.js'

export function campus(){
  const gradient=()=>({addColorStop(){}})
  const image=(w,h)=>({data:new Uint8ClampedArray(w*h*4)})
  const context={
    createLinearGradient:gradient,createRadialGradient:gradient,
    createImageData:image,getImageData:(x,y,w,h)=>image(w,h),measureText:s=>({width:s.length*16})
  }
  for(const op of 'scale save restore translate rotate beginPath closePath moveTo lineTo stroke fill strokeRect transform rect fillRect ellipse arc quadraticCurveTo bezierCurveTo clip fillText strokeText setLineDash clearRect putImageData'.split(' '))context[op]=()=>{}
  globalThis.Path2D=class {}
  globalThis.document={createElement(type){
    if(type!=='canvas')throw Error('Unexpected DOM element '+type)
    return {getContext:()=>context}
  }}
  try{return {...createWorld(true),low:true}}
  finally{delete globalThis.document;delete globalThis.Path2D}
}
