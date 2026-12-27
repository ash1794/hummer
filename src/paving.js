import * as T from 'three'
import {randomSeed,planStreets,planSurfaces} from './layout.js'
import {PLAN} from './scale.js'

// Concentric rings follow the physics slope. A regular grid dense enough
// to keep a paw on that curve would waste most of its vertices on flat land.
export function pavedGround(terrain){
  const geometry=new T.BufferGeometry()
  const {x,z,w,d}=planSurfaces.cricket
  const pos=[],uv=[],indices=[]
  function vertex(a,b,y){
    pos.push(a*PLAN,y,b*PLAN)
    uv.push((a+80)/160,(115-b)/240)
  }
  vertex(x,z,terrain.base(x*PLAN,z*PLAN))
  // Include all four corners exactly. Each outer ray ends at the map edge.
  const corners=[[-80,-125],[80,-125],[80,115],[-80,115]]
    .map(([a,b])=>Math.atan2((b-z)/d,(a-x)/w))
  const steps=15,stride=steps+2
  for(let i=0;i<4;i++){
    const start=corners[i],span=(corners[i+1]??(corners[0]+2*Math.PI))-start
    const count=Math.ceil(span*20)
    for(let j=0;j<count;j++){
      const angle=start+span*j/count,dx=.5*w*Math.cos(angle),dz=.5*d*Math.sin(angle)
      for(let k=0;k<=steps;k++){
        const t=.8+.2*k/steps,a=x+t*dx,b=z+t*dz
        vertex(a,b,k===steps?0:terrain.base(a*PLAN,b*PLAN))
      }
      const r=Math.min(((dx>0?80:-80)-x)/dx,((dz>0?115:-125)-z)/dz)
      vertex(x+dx*r,z+dz*r,0)
    }
  }
  for(let i=1;i<pos.length/3;i+=stride){
    const next=i+stride<pos.length/3?i+stride:1
    indices.push(0,next,i)
    for(let j=0;j<stride-1;j++)indices.push(i+j,next+j,i+j+1,next+j,next+j+1,i+j+1)
  }
  geometry.name='Pavement'
  geometry.setAttribute('position',new T.Float32BufferAttribute(pos,3))
  geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}

// Index possible walks per plan cell, then resolve the actual edges at
// fragment precision. At the central crossroads three different grids meet.
function streetFrames(){
  const width=160,height=240
  const ids=new Uint8Array(width*height*4)
  const axes=[new T.Vector4(1,0,0,0)],sizes=[new T.Vector3(0,.6,0)]
  planStreets.forEach(([x,z,X,Z,w],i)=>{
    const length=Math.hypot(X-x,Z-z),c=(X-x)/length,s=(Z-z)/length
    axes.push(new T.Vector4(c,s,x*PLAN,z*PLAN))
    sizes.push(new T.Vector3(w*PLAN,w*PLAN/Math.round(w*PLAN/.61),length*PLAN))
    const half=w/2+.35/PLAN+.5*(Math.abs(c)+Math.abs(s))
    const pad=Math.SQRT2*half
    const left=Math.max(0,Math.floor(80+Math.min(x,X)-pad))
    const right=Math.min(width,Math.ceil(80+Math.max(x,X)+pad))
    const top=Math.max(0,Math.floor(115-Math.max(z,Z)-pad))
    const bottom=Math.min(height,Math.ceil(115-Math.min(z,Z)+pad))
    for(let j=top;j<bottom;j++)for(let k=left;k<right;k++){
      const u=k+.5-80-x,v=115-(j+.5)-z
      const along=c*u+s*v
      if(along< -half||along>length+half||Math.abs(c*v-s*u)>half)continue
      const index=(j*width+k)*4
      for(let a=3;a>0;a--)ids[index+a]=ids[index+a-1]
      ids[index]=i+1
    }
  })
  const texture=new T.DataTexture(ids,width,height)
  texture.needsUpdate=true
  return {axes,sizes,texture}
}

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
    data[i+3]=128
  }
  // Pores, mineral inclusions and short scratches, stored as a signed
  // height in the fourth channel. Wrap brush strokes around every edge.
  function grit(x,y,r,value){
    for(let z=Math.floor(y-r);z<=y+r;z++)for(let u=Math.floor(x-r);u<=x+r;u++){
      const falloff=1-((u-x)**2+(z-y)**2)/(r*r)
      if(falloff<=0)continue
      const i=((u&(size-1))+(z&(size-1))*size)*4+3
      data[i]=T.MathUtils.clamp(data[i]+value*falloff,0,255)
    }
  }
  for(let i=0;i<4300;i++){
    const x=rnd()*size,y=rnd()*size,r=.5+2.46*rnd()**3
    const shade=(rnd()>.69?1:-1)*(44+84*rnd())
    grit(x,y,r,shade)
    if(i%4===0)grit(x+r*.62,y-.76*r,r*.79,shade*.84)
    if(i%5===0)grit(x+r*1.37,y+r*2.45,r*.51,shade*.66)
  }
  for(let i=0;i<66;i++){
    let x=rnd()*size,y=rnd()*size,a=6.28*rnd()
    const n=7+Math.floor(55*rnd()),shade=i%4?-27:38
    for(let j=0;j<n;j++){
      a+=.29*(rnd()-.5)
      x+=Math.cos(a);y+=Math.sin(a)
      grit(x,y,.65+.79*Math.sin(Math.PI*j/n),shade*(.41+.7*rnd()))
    }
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
  const detail=grains(),frames=streetFrames()
  material.onBeforeCompile=shader=>{
    shader.uniforms.grainMap={value:detail}
    shader.uniforms.streetIndex={value:frames.texture}
    shader.uniforms.streetAxes={value:frames.axes}
    shader.uniforms.streetSize={value:frames.sizes}
    shader.vertexShader='varying vec2 vGround;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      vGround=position.xz;
    `)
    shader.fragmentShader=`
      uniform sampler2D grainMap;
      uniform sampler2D streetIndex;
      uniform vec4 streetAxes[${frames.axes.length}];
      uniform vec3 streetSize[${frames.sizes.length}];
      varying vec2 vGround;
      vec3 hashStone(vec2 p){
        vec3 v=fract(vec3(p.xyx)*vec3(.1031,.103,.0973));
        v+=dot(v,v.yzx+33.33);
        return fract((v.xxy+v.yzz)*v.zyx);
      }
    `+shader.fragmentShader
    .replace('#include <map_fragment>',`
      #include <map_fragment>
      vec2 p=vGround;
      float hard=smoothstep(.002,.072,diffuseColor.r-diffuseColor.g);
      ivec4 candidates=ivec4(texture2D(streetIndex,vMapUv)*255.+.5);
      int id=0;
      for(int k=0;k<4;k++){
        int next=candidates[k];
        if(next==0) break;
        vec4 frame=streetAxes[next];
        vec3 dims=streetSize[next];
        vec2 delta=p-frame.zw;
        float end=abs(dot(delta,frame.xy)-dims.z*.5)-dims.z*.5;
        float side=abs(dot(delta,vec2(-frame.y,frame.x)))-dims.x*.5;
        if(side<=0. && end<.05){id=next;break;}
        if(id==0 && side<=.35 && end<dims.x*.5+.35)id=next;
      }
      vec4 axis=streetAxes[id];
      vec3 size=streetSize[id];
      vec2 across=vec2(-axis.y,axis.x);
      vec2 local=vec2(dot(p-axis.zw,across)+size.x*.5,dot(p-axis.zw,axis.xy));
      float border=min(local.x,size.x-local.x);
      float road=step(10.,size.x);
      float stone=hard*(1.-road)*step(.1,size.x);
      vec2 footprint=fwidth(p);
      vec4 grain=texture2D(grainMap,p*vec2(.29,.35))-.5;
      vec4 dust=texture2D(grainMap,mat2(.52,-.73,.73,.52)*p)-.5;
      vec3 mottling=texture2D(grainMap,mat2(.037,-.108,.108,.037)*p).rgb-.5;
      float aggregate=grain.a*.72+dust.a;
      float grit=grain.r*.173+dust.r*.17+grain.b*.111+dust.b*.094+aggregate*.67;
      // Narrow courses of fired brick cap the broader sandstone slabs.
      vec2 irregular=grain.gr*.006+dust.rg*.007;
      vec2 stepSize=vec2(size.y,size.y*1.86);
      vec2 bricks=(local+irregular)/stepSize;
      bricks.y+=(1.-1./1.86)*mod(floor(bricks.x),2.);
      if(border<0.){
        stepSize=vec2(.23,.36);
        bricks=vec2(border+irregular.x,local.y+irregular.y)/stepSize;
        if(local.x>0.)across=-across;
      }
      // Each street has its own mix of stone, polish and settling.
      // Fade their differences as the courses shrink below a few pixels.
      vec3 variation=hashStone(floor(bricks)+float(id)*vec2(7.,13.))-.5;
      float slab=variation.x;
      float resolution=max(footprint.x,footprint.y);
      float resolved=1.-smoothstep(.062,.23,resolution);
      float tone=slab*resolved;
      vec2 tile=fract(bricks);
      vec2 edges=(.5-abs(tile-.5))*stepSize;
      float edge=min(edges.x,edges.y);
      vec2 bevelN=edges.x<edges.y?across*sign(tile.x-.5):axis.xy*sign(tile.y-.5);
      float pixel=dot(abs(bevelN),footprint);
      float chip=smoothstep(.12,.49,dust.r-.38*dust.a)*smoothstep(.04,.39,grain.g+.23*grain.r);
      float corner=1.-smoothstep(.007,.042,max(edges.x,edges.y));
      float groove=.0046+.0035*grain.r+.0028*dust.g+.012*chip+.002*variation.z+.003*corner;
      float joint=1.-smoothstep(max(0.,groove-pixel*.42),groove+pixel*.59+.001,edge);
      float bevel=1.-smoothstep(.003,.018+pixel,edge);
      float close=1.-smoothstep(.02,.086,pixel);
      float lightRim=dot(bevelN,vec2(-.6,.78));
      float lip=(1.-smoothstep(.0,.037+chip*.024,edge))*close;
      // Sandstone laminations turn with each slab. Ferric stains and pale
      // seams wear away first on the smoother, frequently travelled strip.
      float band=sin(dot(local,vec2(17.+slab*14.,6.-slab*9.))+7.*grain.g+1.4*dust.r+slab*7.);
      float worn=1.-smoothstep(.8,2.1,abs(local.x-size.x*.5+.31*mottling.g));
      float striation=band*.036+.126*smoothstep(.82,.995,band)*smoothstep(-.05,.28,grain.g);
      striation*=(1.-.54*worn)*(1.-smoothstep(.006,.045,resolution));
      float oxides=smoothstep(.18,.43,dust.g+.29*grain.r+.21*mottling.r);
      vec3 stoneRGB=diffuseColor.rgb*(vec3(1.+grit*(1.-.16*worn)-.24*chip+.183*grain.g+striation)+
        vec3(.215,.236,.262)*tone+vec3(.09,.088,.071)*mottling.g);
      stoneRGB*=1.-vec3(.07,.146,.195)*oxides;
      // The long walk by the courts has a warmer fired finish than the
      // pale stone on the approach to the Atrium. Keep the border intact.
      float central=1.-step(.05,abs(axis.z+10.*${PLAN})+abs(axis.w-60.*${PLAN}));
      stoneRGB*=1.+vec3(.050,-.14,-.24)*central*smoothstep(.12,.56,border);
      stoneRGB*=1.+vec3(.101,-.032,-.146)*variation.y*resolved;
      stoneRGB*=1.-(.18-.17*variation.z)*lip;
      stoneRGB*=1.+bevel*(.225*lightRim-.049)*close;
      stoneRGB=mix(stoneRGB,stoneRGB*.26+vec3(.021,.014,.012),joint*.86*close);
      vec3 turf=diffuseColor.rgb*vec3(.87,.95,.94)*(1.+.55*grain.r+.34*mottling.g+.24*dust.g+.17*dust.b+.5*aggregate);
      turf=mix(turf,vec3(.26,.151,.075),.26*smoothstep(.15,.5,mottling.r-.43*grain.g));
      // Rolled clay, chalk markings and mown turf on the Sunken Field.
      vec2 field=p/${PLAN}-vec2(-46.,0.);
      if(length(field/vec2(18.,17.))<1.){
        float stripe=sin(field.x*1.64+.08*mottling.g);
        turf*=1.+.046*smoothstep(-.22,.22,stripe);
        float scuff=(1.-smoothstep(.25,1.22,abs(field.x+.27*mottling.g)))*
          (1.-smoothstep(.28,1.8,abs(abs(field.y)-4.72)));
        float track=sin(p.x*3.14+.39*grain.g);
        vec3 clay=diffuseColor.rgb*vec3(.91,.91,.96)*(1.+1.3*grit+.22*grain.g+.18*mottling.g-.19*scuff+.035*track);
        turf=mix(turf,clay,hard);
      }
      vec3 macadam=diffuseColor.rgb*vec3(.72,.82,.94)*(1.+grit+.175*grain.b+.12*mottling.g);
      diffuseColor.rgb=mix(mix(turf,macadam,road*smoothstep(-.23,.0,border)),stoneRGB,stone);
    `)
    .replace('#include <roughnessmap_fragment>',`
      #include <roughnessmap_fragment>
      // Feet polish the faces while the chipped lips stay dry and matte.
      float finish=resolved*(.145*variation.y+.042*variation.z+.078*mottling.g+.014)+lip*.118;
      roughnessFactor=clamp(.93-stone*(.14+.106*worn-finish)+.18*grain.r-.37*aggregate,.54+.06*stone,1.);
    `)
    .replace('#include <normal_fragment_maps>',`
      #include <normal_fragment_maps>
      float relief=.00122*aggregate+.0017*dust.r+.0023*grain.r+.0026*striation*stone;
      vec3 dx=dFdx(-vViewPosition),dy=dFdy(-vViewPosition);
      vec3 sx=cross(dy,normal),sy=cross(normal,dx);
      float det=dot(dx,sx);
      vec3 grainSlope=(sx*dFdx(relief)+sy*dFdy(relief))*sign(det)/max(.0000001,abs(det));
      vec2 tilt=(across*variation.y+axis.xy*variation.z)*(.022*resolved);
      vec2 nudge=(grain.rb+dust.gr)*.055+stone*(tilt+bevelN*bevel*close*(.29+.12*variation.z));
      normal=normalize(normal+mat3(viewMatrix)*vec3(nudge.x,0.,nudge.y)-grainSlope);
    `)
  }
  return material
}
