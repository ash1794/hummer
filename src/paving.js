import * as T from 'three'
import {randomSeed} from './layout.js'

// The campus-scale colour map sets broad bands, paths and contact shading.
// Near the ground the joints, aggregate and grass fibres use world units.
function grains(){
  const size=512,rnd=randomSeed(59383)
  const data=new Uint8Array(size*size*4)
  const layers=Array.from({length:8},(_,i)=>{
    const n=4<<i
    return {n,v:Float32Array.from({length:n*n},rnd)}
  })
  const lerp=(a,b,s)=>a+(b-a)*s
  function noise(o,u,v){
    const n=o.n,w=n-1
    u*=n;v*=n
    const x=u|0,y=v|0,X=(x+1)&w,Y=(y+1)&w
    u-=x;v-=y;u*=u*(3-2*u);v*=v*(3-2*v)
    return lerp(lerp(o.v[x+y*n],o.v[X+y*n],u),lerp(o.v[x+Y*n],o.v[X+Y*n],u),v)
  }
  for(let j=0,i=0;j<size;j++)for(let k=0;k<size;k++,i+=4){
    let field=0,coarse=0
    for(let a=0;a<8;a++){
      const v=noise(layers[a],k/size,j/size)
      field+=v
      if(a<4)coarse+=v
    }
    data[i]=T.MathUtils.clamp((field-4)*73+128,0,255)
    data[i+1]=T.MathUtils.clamp((coarse-2)*92+128,0,255)
    data[i+2]=rnd()*255
    data[i+3]=255
  }
  const texture=new T.DataTexture(data,size,size,T.RGBAFormat)
  texture.generateMipmaps=true;texture.magFilter=T.LinearFilter;texture.minFilter=T.LinearMipmapLinearFilter
  texture.wrapS=texture.wrapT=T.RepeatWrapping
  texture.anisotropy=4
  texture.needsUpdate=true
  return texture
}
export function paving(map){
  const material=new T.MeshStandardMaterial({map,roughness:.87,metalness:0})
  const detail=grains()
  material.onBeforeCompile=shader=>{
    shader.uniforms.grainMap={value:detail}
    shader.vertexShader='varying vec2 vGround;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      vGround=position.xz;
    `)
    shader.fragmentShader=`
      uniform sampler2D grainMap;
      varying vec2 vGround;
      float hashStone(vec2 p){
        vec3 v=fract(vec3(p.xyx)*vec3(.1031,.103,.0973));
        v+=dot(v,v.yzx+33.33);
        return fract((v.x+v.y)*v.z);
      }
    `+shader.fragmentShader
    .replace('#include <map_fragment>',`
      #include <map_fragment>
      vec2 p=vGround;
      float stone=smoothstep(.002,.072,diffuseColor.r-diffuseColor.g);
      float width=max(fwidth(p.x),fwidth(p.y));
      vec3 grain=texture2D(grainMap,p*vec2(.29,.35)).rgb-.5;
      vec3 dust=texture2D(grainMap,mat2(.52,-.73,.73,.52)*p).rgb-.5;
      vec3 mottling=texture2D(grainMap,mat2(.037,-.108,.108,.037)*p).rgb-.5;
      float flesh=grain.r*.118+dust.r*.104+grain.b*.047+dust.b*.064;
      vec2 stepSize=vec2(.485,.949);
      vec2 offsetP=p+vec2(.054,.352)+grain.gr*.0046+dust.rg*.006;
      vec2 bricks=offsetP/stepSize;
      bricks.y+=.5*mod(floor(bricks.x),2.);
      float tone=hashStone(floor(bricks))-.5;
      vec2 tile=fract(bricks);
      vec2 edges=(.5-abs(tile-.5))*stepSize;
      float edge=min(edges.x,edges.y);
      float groove=.0038+.0031*grain.r+.0023*dust.g;
      float joint=1.-smoothstep(max(0.,groove-width*.4),groove+width*.82+.001,edge);
      float bevel=1.-smoothstep(.003,.022+width,edge);
      float lightRim=edges.x<edges.y?sign(tile.x-.5):sign(.5-tile.y);
      float close=1.-smoothstep(.028,.103,width);
      float wear=smoothstep(.229,.45,dust.r)*smoothstep(.122,.415,grain.g);
      vec3 stoneRGB=diffuseColor.rgb*(vec3(1.+flesh-.092*wear+.125*grain.g)+
        vec3(.152,.201,.231)*tone*close+vec3(.075,.058,.044)*mottling.g);
      stoneRGB*=1.+bevel*(.274*lightRim-.048)*close;
      stoneRGB=mix(stoneRGB,stoneRGB*.31+vec3(.028,.017,.014),joint*.93*close);
      vec3 turf=diffuseColor.rgb*vec3(.88,.988,.86)*(1.+.66*grain.r+.42*mottling.g+.30*dust.g+.11*dust.b);
      turf=mix(turf,vec3(.23,.13,.064),.26*smoothstep(.15,.5,mottling.r-.43*grain.g));
      diffuseColor.rgb=mix(turf,stoneRGB,stone);
    `)
    .replace('#include <roughnessmap_fragment>',`
      #include <roughnessmap_fragment>
      roughnessFactor=clamp(.92-.197*stone+.186*grain.r,.42,1.);
    `)
    .replace('#include <normal_fragment_maps>',`
      #include <normal_fragment_maps>
      vec2 chip=(grain.rb+dust.gr)*.068;
      vec2 bevelN=edges.x<edges.y?vec2(sign(tile.x-.5),0.):vec2(0.,sign(tile.y-.5));
      vec2 nudge=chip+bevelN*bevel*close*stone*.23;
      normal=normalize(normal+mat3(viewMatrix)*vec3(nudge.x,0.,nudge.y));
    `)
  }
  return material
}
