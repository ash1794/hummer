import {ShaderChunk} from 'three'

// Keep the renderer's filtered visibility for the sun. The fur and eye
// highlights need the same occlusion as diffuse shading, including dappled
// leaf shadows. Reuse that lookup instead of sampling the depth map twice.
// The campus and the portrait stage each have one shadow-casting key.
const source=ShaderChunk.lights_fragment_begin
const directional=/directLight\.color\s*\*=\s*([^;]*\bdirectionalShadowMap\b[^;]*);/
const filtered=source.replace(directional,(_,visibility)=>
  'coatSun = '+visibility+';\n directLight.color *= coatSun;')

export function exposeSun(shader){
  if(import.meta.env?.DEV&&source===filtered)throw new Error('Missing directional shadow hook in coat lighting')
  shader.fragmentShader=shader.fragmentShader.replace('#include <lights_fragment_begin>',
    'float coatSun = 1.0;\n'+filtered)
}
