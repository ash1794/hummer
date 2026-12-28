// Exercise the game's projection and surface code on WebGL 2 without
// needing a Unity player build. No network, assets or copied shader math.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {chromium} from 'playwright'

const source=name=>readFileSync(new URL('../Unity/Assets/Hummer/Campus/Resources/'+name,import.meta.url),'utf8')
const light=source('CampusLight.hlsl'),stone=source('CampusStone.hlsl'),campus=source('HummerCampus.shader')
const elevation=stone.slice(0,stone.indexOf('float3 hashStone'))
const functions=light.slice(light.indexOf('float Bearing'),light.indexOf('float3 ReadingBays'))
  .replace('#include "CampusStone.hlsl"',elevation)
const coverage=campus.slice(campus.indexOf('float Coverage('),campus.indexOf('ENDHLSL')).replace(' : SV_Target','')
assert.doesNotMatch(elevation,/\bSAMPLE_TEXTURE2D\(/,'Finish-dependent branches require explicit texture gradients')

// Keep undefined inputs observable even when a particular driver returns
// a finite default for normalize(0) or atan(0,0).
const fragment=`#version 300 es
precision highp float;
uniform sampler2D atlas;
out vec4 pixel;
bool invalid=false;
vec3 SafeNormalize(vec3 v) {return v*inversesqrt(max(1.17549435e-38,dot(v,v)));}
vec2 checkedNormal(vec2 v) {if(dot(v,v)==0.)invalid=true;return normalize(v);}
vec3 checkedNormal(vec3 v) {if(dot(v,v)==0.)invalid=true;return normalize(v);}
float atan2(float y,float x) {if(x==0. && y==0.)invalid=true;return atan(y,x);}
bool bad(vec2 v) {return any(isnan(v)) || any(isinf(v));}
vec4 sampleAtlas(vec2 uv,vec2 dx,vec2 dy) {
    if(bad(uv) || bad(dx) || bad(dy))invalid=true;
    return textureGrad(atlas,uv,dx,dy);
}
#define normalize checkedNormal
#define float2 vec2
#define float3 vec3
#define float4 vec4
#define PI 3.14159265359
#define ddx dFdx
#define ddy dFdy
#define lerp mix
#define frac fract
#define SAMPLE_TEXTURE2D_GRAD(tex,samp,uv,dx,dy) sampleAtlas(uv,dx,dy)
${functions}
struct Surface {vec4 clipPos;vec4 tint;vec2 uv;};
#define SAMPLE_TEXTURE2D(tex,samp,uv) texture(atlas,uv)
#define _Clip .1
#define clip(cutout) if((cutout)<0.)discard
${coverage}
void main() {
    vec3 rays[8]=vec3[8](vec3(0,1,0),vec3(0,-1,0),vec3(0),vec3(.000001,1,0),
        vec3(1,0,0),vec3(-1,0,0),vec3(0,0,1),vec3(0,0,-1));
    int column=int(gl_FragCoord.x)/8, row=int(gl_FragCoord.y);
    vec3 sight=rays[row%8];
    vec3 site=vec3(0,2.92,gl_FragCoord.x-32.);
    vec2 uv=LibraryUV(site,sight,column<4 ? 19. : 45.);
    vec2 st=gl_FragCoord.xy*(row<8 ? .002 : 1.);
    float layer=column==6 ? 0. : column==7 ? 3. : float(column);
    vec2 room=vec2(st.x,column==6 ? 1. : column==7 ? 3. : 0.);
    vec3 paint=vec3(1),glow=vec3(0);
    Elevation(site,vec3(st,layer),room,sight,paint,glow);
    bool ok=!invalid && !bad(uv) && !any(isnan(paint+glow)) && !any(isinf(paint+glow));
    float depth=Coverage(Surface(gl_FragCoord,vec4(gl_FragCoord.x<63.?1.:0.),uv));
    pixel=vec4(ok ? 1. : 0.,uv.y,paint.r,depth);
}`

async function draw(page) {
  return page.evaluate(fragment=>{
    const canvas=document.createElement('canvas')
    canvas.width=64
    canvas.height=16
    const gl=canvas.getContext('webgl2',{antialias:false})
    if(!gl)return null
    const program=gl.createProgram()
    function attach(type,source) {
      const shader=gl.createShader(type)
      gl.shaderSource(shader,source)
      gl.compileShader(shader)
      if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(shader))
      gl.attachShader(program,shader)
    }
    // A sloping full-screen triangle gives each column a known device depth.
    attach(gl.VERTEX_SHADER,`#version 300 es
      void main(){float x=gl_VertexID==1?3.:-1.;gl_Position=vec4(x,gl_VertexID==2?3.:-1.,x,1.);}`)
    attach(gl.FRAGMENT_SHADER,fragment)
    gl.linkProgram(program)
    if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program))
    gl.useProgram(program)
    gl.bindTexture(gl.TEXTURE_2D,gl.createTexture())
    // Dark mip zero and bright coarse levels expose a missing gradient.
    for(let i=0,size=64;size;i++,size>>=1)
      gl.texImage2D(gl.TEXTURE_2D,i,gl.RGBA,size,size,0,gl.RGBA,gl.UNSIGNED_BYTE,
        new Uint8Array(size*size*4).fill(i?220:40))
    gl.drawArrays(gl.TRIANGLES,0,3)
    const pixels=new Uint8Array(64*16*4)
    gl.readPixels(0,0,64,16,gl.RGBA,gl.UNSIGNED_BYTE,pixels)
    if(gl.getError()!==gl.NO_ERROR)throw Error('WebGL campus projection failed')
    return [...pixels]
  },fragment)
}

const optional=process.argv.includes('--if-available')
const channel=process.env.CHROME_CHANNEL??'chrome'
let browser
try {
  browser=await chromium.launch({channel:channel||undefined})
} catch(error) {
  if(!optional || !/distribution .*not found|executable doesn't exist/i.test(error.message))throw error
}
try {
  const pixels=browser && await draw(await browser.newPage())
  if(!pixels && optional)console.log('Skipped campus shader probe. Chrome or WebGL 2 unavailable.')
  else {
    assert(pixels,'WebGL 2 unavailable')
    for(let y=0;y<16;y++)for(let x=0;x<64;x++) {
      const i=4*(64*y+x)
      if(x===63) {
        assert.equal(pixels[i+3],0,'Transparent texel wrote depth')
        continue
      }
      assert(Math.abs(pixels[i+3]-255*(x+.5)/64)<1.1,'Campus pass lost device depth')
      assert.equal(pixels[i],255,`Undefined campus projection at ${x}, ${y}`)
      if(y%8===0)assert(pixels[i+1]>250,'Vertical view up lost the sky')
      if(y%8===1)assert(pixels[i+1]<5,'Vertical view down lost the ground')
    }
    const brick=y=>pixels[4*(64*y+12)+2]
    assert(brick(0)<70 && brick(8)>160,'Distance no longer selects the coarser brick mip')
    console.log('Campus WebGL 2 projections, mip selection and cutout depth passed')
  }
} finally {
  await browser?.close()
}
