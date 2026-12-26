import * as THREE from 'three'

// Elevations are drawn toward local +Z. The approach to the Atrium goes all
// the way through the block, aligned with world.js's two flanking colliders.
const stone = 0xf0dfc2, ivory = 0xffefd3, lintel = 0xddb28e
const brick = 'brick', lace = 'lace', glass = 'glass', glow = 'glow', paving = 'paving'
const metal = 0x2e3039, bronze = 0x674335, dark = 0x36212c, oxide = 0x994029
const clay = 0xcd6243, rust = 0x944331, rain = 0x4d5560
const layers = [null, brick, lace, glass, glow, paving]
const materials = new Map()

function random(seed) {
  return () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 }
}

function texture(w, h, draw, repeat = true) {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  draw(canvas.getContext('2d',{willReadFrequently:draw===masonry}))
  const map = new THREE.CanvasTexture(canvas)
  map.colorSpace = THREE.SRGBColorSpace
  if (repeat) map.wrapS = map.wrapT = THREE.RepeatWrapping
  map.anisotropy = 4
  return map
}

// Thin raked mortar and little fired inclusions, made in a single batch.
function masonry(ctx) {
  const rng = random(999)
  const colors = ['#a44834','#b24e33','#ba5436','#cc6a47','#a24936','#c45b43','#bf5943','#98442d','#c05035','#ad5039','#b75033','#bb5234','#953d32','#b74932','#c65133','#9a4533']
  ctx.fillStyle = '#9a5742'
  ctx.fillRect(0,0,768,768)
  for (let j = 0; j < 64; j++) {
    for (let i = 0; i < 24; i++) {
      const color = colors[Math.floor(rng() * colors.length)]
      for (const x of i === 23 && j%2 ? [752, -16] : [32*i + 16*(j%2)]) {
        const y = 12*j
        ctx.fillStyle = color
        ctx.fillRect(x, y, 31, 11)
        ctx.fillStyle = 'rgba(55,18,18,.32)'
        ctx.fillRect(x, y + 10, 31, 1)
        ctx.fillRect(x + 30, y, 1, 11)
        ctx.fillStyle = 'rgba(255,207,139,.25)'
        ctx.fillRect(x, y, 30, .85)
        for (let k=0; k<3; k++) {
          ctx.fillStyle = rng()>.5 ? 'rgba(242,148,84,.16)' : 'rgba(78,32,30,.16)'
          ctx.fillRect(x+27*rng(), y+9*rng(), rng()*5, rng()*2)
        }
      }
    }
  }
  const sheet=ctx.getImageData(0,0,768,768)
  const data=sheet.data
  for (let i=0;i<data.length;i+=4) {
    const n=(rng()+rng()-1)*19
    data[i]+=n; data[i+1]+=n*.78; data[i+2]+=n*.64
  }
  ctx.putImageData(sheet,0,0)
}

// Cutouts in a cast sandstone screen. The shader offsets a second copy
// along the viewer's line of sight to give the lattice its thickness.
function jaali(ctx) {
  ctx.fillStyle='#fff'
  ctx.fillRect(0,0,512,512)
  function cut(points) {
    ctx.beginPath()
    for (const [x,y] of points) ctx.lineTo(x,y)
    ctx.closePath()
    ctx.fillStyle='#000'
    ctx.fill()
    ctx.lineWidth=1.4
    ctx.strokeStyle='#ccc'
    ctx.stroke()
  }
  for (let y=0; y<=512; y+=256) {
    for (let x=0; x<=512; x+=256) {
      ctx.save()
      ctx.translate(x,y)
      for (let k=0;k<8;k++) {
        cut([[0,-12],[24,-55],[0,-102],[-24,-55]])
        cut([[29,-49],[35,-89],[53,-77]])
        cut([[33,-31],[54,-69],[72,-53]])
        if (!(k%2)) {
          for (const s of [-1,1]) {
            cut([[s*6,-117],[s*39,-118],[s*26,-76]])
            cut([[s*33,-77],[s*49,-116],[s*66,-91]])
            cut([[s*59,-118],[s*113,-118],[s*81,-89]])
            cut([[s*96,-79],[s*119,-109],[s*118,-62]])
            cut([[s*80,-65],[s*108,-50],[s*98,-44]])
          }
        }
        ctx.rotate(Math.PI/4)
      }
      ctx.restore()
    }
  }
}

// A miniature, original reflected landscape for the curtain walls. A sky,
// distant buildings and a nearer row of trees move across the panes.
function skyline(ctx) {
  const rng=random(718)
  const sky=ctx.createLinearGradient(0,0,0,256)
  for(const [t,c] of [[0,'#306b92'],[.34,'#8bbdc9'],[.49,'#ffddaa'],[.71,'#424d65'],[1,'#26313d']]) sky.addColorStop(t,c)
  ctx.fillStyle=sky;ctx.fillRect(0,0,1024,256)
  for(let i=0;i<84;i++) {
    ctx.fillStyle='rgba(255,221,197,.15)'
    ctx.beginPath()
    ctx.ellipse(rng()*1024,55+rng()*52,4+rng()*32,1+rng()*4,-.04,0,Math.PI*2)
    ctx.fill()
  }
  for(let x=0;x<1024;) {
    const w = 24+Math.floor(rng()*62)
    const y = 94+Math.floor(rng()*74)
    ctx.fillStyle=rng()>.62?'#88554b':'#415867'
    ctx.fillRect(x,y,w,190-y)
    for(let i=3;i<w-3;i+=7) {
      for(let j=y+3;j<178;j+=10) {
        ctx.fillStyle=rng()>.90?'#ffbb6e':'#233e50'
        ctx.fillRect(x+i,j,4,6)
      }
    }
    ctx.fillStyle='#b58b73';ctx.fillRect(x,y-1,w,2)
    x+=w+Math.floor(rng()*27)
  }
  for(let i=0;i<72;i++){
    const x=rng()*1024, y=116+rng()*50
    ctx.fillStyle='#26283b';ctx.fillRect(x-1,y,2,195-y)
    for(let j=0;j<44;j++){
      ctx.fillStyle=['#193a49','#293740','#2c5350','#435d4b'][Math.floor(rng()*4)]
      ctx.beginPath()
      ctx.arc(x+rng()*32-16,y+rng()*22-11,rng()*9,0,Math.PI*2);ctx.fill()
    }
  }
  for(let i=0;i<18;i++){
    ctx.fillStyle='rgba(213,189,139,.09)';ctx.fillRect(0,170+rng()*42,1024,rng()*4)
  }
}

function material() {
  if (materials.has('elevation')) return materials.get('elevation')
  const mat = new THREE.MeshLambertMaterial({vertexColors:true})
  if (typeof document !== 'undefined') {
    const textures={
      bond:{value:texture(768,768,masonry)},
      fretwork:{value:texture(512,512,jaali)},
      scenery:{value:texture(1024,256,skyline)}
    }
    mat.onBeforeCompile=shader=>{
      Object.assign(shader.uniforms,textures)
      shader.vertexShader=shader.vertexShader
        .replace('#include <common>',`#include <common>
          attribute vec3 detail;
          varying vec3 vDetail;
          varying vec3 vSight;
          varying vec3 vSite;`)
        .replace('#include <project_vertex>',`#include <project_vertex>
          vDetail=detail;
          vec3 localEye=transpose(mat3(modelViewMatrix))*(-mvPosition.xyz);
          vSight=vec3(dot(localEye,vec3(normal.z,0.,-normal.x)),localEye.y,dot(localEye,normal));
          vSite=(modelMatrix*vec4(position,1.)).xyz;`)
      shader.fragmentShader=shader.fragmentShader
        .replace('#include <common>',`#include <common>
          varying vec3 vDetail;
          varying vec3 vSight;
          varying vec3 vSite;
          uniform sampler2D bond;
          uniform sampler2D fretwork;
          uniform sampler2D scenery;`)
        .replace('#include <color_fragment>',`#include <color_fragment>
          vec2 st=vDetail.xy;
          vec2 ray=vSight.xy/max(.4,vSight.z);
          float layer=vDetail.z;
          if(layer<.5){
            diffuseColor.rgb*=.98+.025*sin(vSite.x*1.1+vSite.z*.84+vSite.y*.23);
          } else if(layer<1.5){
            vec3 fired=texture2D(bond,st/6.4).rgb;
            float tint=sin(vSite.y*1.05+vSite.x*.58+vSite.z*.37)*sin(vSite.y*.69+vSite.z*.48+vSite.x*.27);
            diffuseColor.rgb*=fired*(1.+.16*tint);
          } else if(layer<2.5){
            vec2 uv=st*1.42;
            float mask=texture2D(fretwork,uv).r;
            float side=texture2D(fretwork,uv+clamp(ray,-3.,3.)*.058).r;
            vec2 aperture=abs(fract(st*vec2(.158,.274)+vec2(.21,.08))-.5);
            float warmth=(1.-smoothstep(.3,.42,aperture.x))*(1.-smoothstep(.15,.28,aperture.y));
            warmth*=.62+.38*sin(st.y*1.17+st.x*.77);
            vec3 inner=mix(vec3(.12,.087,.074),vec3(.42,.26,.11),warmth);
            diffuseColor.rgb*=mix(mix(inner,vec3(.41,.30,.23),side),vec3(1.,.984,.94),mask);
            totalEmissiveRadiance+=vec3(.31,.18,.064)*(1.-mask)*warmth;
          } else if (layer<3.5){
            vec3 look=normalize(vSight);
            vec2 samplePt=vec2(.45-.19*atan(look.x,look.z)+dot(vSite.xz,vec2(.006,.004)),
                               clamp(.473-look.y*.61+vSite.y*.003,.025,.975));
            vec3 reflection=texture2D(scenery,samplePt).rgb;
            float edge=pow(1.-clamp(look.z,0.,1.),3.);
            vec2 inside=(st-.5)*.77+.5-ray*.18;
            float sh=clamp((1.-st.y)*3.8,.22,1.);
            sh*=.64+.36*smoothstep(.0,.16,min(st.x,1.-st.x));
            float blind=.81+.19*sin(inside.x*31.);
            float shade=1.-.36*smoothstep(.33,.49,abs(fract(inside.x*8.)-.5));
            float curtain=smoothstep(.16,.27,abs(inside.x-.5)+.018*sin(inside.y*9.));
            blind=mix(.84,blind*shade,curtain);
            vec3 glowLine=vec3(1.8,.85,.28)*(1.-smoothstep(.005,.024,abs(inside.y-.84)))
              *(1.-smoothstep(.08,.35,abs(inside.x-.5)))*step(.18,diffuseColor.r);
            float lamp=step(.18,diffuseColor.r);
            vec3 room=diffuseColor.rgb*blind*sh+glowLine;
            room*=mix(.48,1.12,smoothstep(.04,.72,inside.y));
            room+=vec3(.19,.092,.021)*lamp*(1.-smoothstep(.05,.34,abs(inside.y-.86)));
            float stripe=1.-smoothstep(.014,.074,abs(samplePt.y+samplePt.x*.82-.96));
            totalEmissiveRadiance+=mix(room,reflection,.30+.52*edge)*(.48+.36*sh);
            totalEmissiveRadiance+=vec3(.083,.069,.044)*stripe;
            diffuseColor.rgb*=.14;
          } else if(layer<4.5){
            totalEmissiveRadiance+=vec3(2.2,1.15,.39)*diffuseColor.rgb;
          } else {
            vec2 tile=st*vec2(1.15,.75);
            vec2 au=abs(fract(tile)-.5);
            float joint=smoothstep(.486,.499,max(au.x,au.y));
            float grain=texture2D(bond,st*.157).g;
            float side=1.-smoothstep(2.38,3.5,abs(st.x));
            float band=mix(1.,.6,step(.39,abs(fract(tile.y*.25)-.5)));
            float stone=.87+.1*sin(dot(floor(tile),vec2(23.89,1.78)));
            diffuseColor.rgb*=stone*band*(1.-.25*joint)*(.39+side*.61)+grain*.24;
            vec2 dist=vec2(st.x,abs(st.y)-5.93);
            totalEmissiveRadiance+=vec3(.24,.13,.046)/(1.+dot(dist,dist)*.43);
          }
          if(layer<4.5) diffuseColor.rgb*=.61+.39*smoothstep(0.,1.15,vSite.y);`)
    }
    mat.customProgramCacheKey=()=> 'campus-elevations-v2'
  }
  materials.set('elevation',mat)
  return mat
}


function signMaterial(label) {
  if (materials.has(label)) return materials.get(label)
  let map=null
  if (typeof document !== 'undefined') {
    map=texture(1024,128,ctx=>{
      ctx.fillStyle='#fff5d8'
      ctx.font='800 87px Nunito, sans-serif'
      ctx.textBaseline='middle'
      const spacing=11
      const widths=Array.from(label, c=>ctx.measureText(c).width)
      const width=widths.reduce((a,b)=>a+b)+spacing*(label.length-1)
      ctx.translate(15,69);ctx.scale(994/width,1)
      for (let i=0;i<label.length;i++) {
        ctx.fillText(label[i],0,0)
        ctx.translate(widths[i]+spacing,0)
      }
    },false)
  }
  const mat=new THREE.MeshLambertMaterial({map,alphaTest:.33,emissive:0x806040})
  materials.set(label,mat)
  return mat
}

function studio(name) {
  const root = new THREE.Group()
  root.name=name
  // All surfaces share one mesh and one draw, including the shaded window
  // reflections. The only other draw calls are the actual letterforms.
  const pos=[], rgb=[], detail=[], indices=[]
  const color=new THREE.Color()
  let cos=1, sin=0, plane=0
  function face(side, distance=0) {
    cos=[1,0,-1,0][side]
    sin=[0,1,0,-1][side]
    plane=distance
  }
  function quad(p,a,b,c,d,value=1,tint=0xffffff) {
    const layer=typeof p==='number'?0:layers.indexOf(p)
    color.setHex(layer===0?p:tint)
    const base=pos.length/3
    const vertical=a[1]!==d[1], side=a[0]===b[0]
    const scalar=typeof value==='number'
    let i=0
    for(const [x,y,z] of [a,b,c,d]){
      const u=scalar?value:value[i]
      pos.push(x*cos+(plane+z)*sin,y,(plane+z)*cos-x*sin)
      rgb.push(color.r*u,color.g*u,color.b*u)
      if (p===glass) detail.push(+(i===1||i===2),+(i>1),layer)
      else detail.push(side?z:x,vertical?y:z,layer)
      i++
    }
    indices.push(base,base+1,base+2,base,base+2,base+3)
  }
  function panel(p,x,y,z,w,h,value=1,tint) {
    const l=x-w/2,r=x+w/2,b=y-h/2,t=y+h/2
    quad(p,[l,b,z],[r,b,z],[r,t,z],[l,t,z],value,tint)
  }
  function box(p,x,y,z,w,h,depth,value=1) {
    const l=x-w/2,r=x+w/2,b=y-h/2,t=y+h/2,f=z+depth/2,k=z-depth/2
    quad(p,[l,b,f],[r,b,f],[r,t,f],[l,t,f],value)
    quad(p,[r,b,k],[l,b,k],[l,t,k],[r,t,k],value)
    quad(p,[l,b,k],[l,b,f],[l,t,f],[l,t,k],value*.88)
    quad(p,[r,b,f],[r,b,k],[r,t,k],[r,t,f],value*.88)
    quad(p,[l,t,f],[r,t,f],[r,t,k],[l,t,k],value*1.05)
    if(b>.015)quad(p,[l,b,k],[r,b,k],[r,b,f],[l,b,f],value*.62)
  }
  function text(label,x,y,z,w,h) {
    const sign=new THREE.Mesh(new THREE.PlaneGeometry(w,h),signMaterial(label))
    sign.position.set(x*cos+(plane+z)*sin,y,(plane+z)*cos-x*sin)
    sign.rotation.y=Math.atan2(sin,cos)
    sign.name=label
    root.add(sign)
  }
  function finish() {
    const geometry=new THREE.BufferGeometry()
    geometry.setAttribute('position',new THREE.Float32BufferAttribute(pos,3))
    geometry.setAttribute('color',new THREE.Float32BufferAttribute(rgb,3))
    geometry.setAttribute('detail',new THREE.Float32BufferAttribute(detail,3))
    geometry.setIndex(indices)
    geometry.computeVertexNormals()
    geometry.computeBoundingSphere()
    const mesh=new THREE.Mesh(geometry,material())
    mesh.name=name+' · elevations'
    mesh.castShadow=mesh.receiveShadow=true
    root.add(mesh)
    return root
  }
  return {face,box,panel,quad,text,finish}
}

function plaque(a,label,x,y,z,w,h){
  a.box(bronze,x,y,z,w,h,.105)
  a.panel(0x41292a,x,y,z+.063,w-.06,h-.06)
  a.box(lintel,x,y+h*.50,z+.04,w+.035,.044,.14)
  a.text(label,x,y,z+.086,w*.90,h*.86)
}

function glazing(a,x,y,z,w,h,i=1,lit=false) {
  const cool=[0x1e3343,0x223043,0x193244,0x344f58,0x42626c,0x1c2938,0x233e51]
  const warm=[0xa76d40,0xe2934b,0xedb674,0xb57248,0xea9c58]
  const k=Math.abs(i*17+Math.round(x*43+y*11))
  const tones=lit||k%17===5?warm:cool
  a.panel(glass,x,y,z,w,h,1,tones[k%tones.length])
}

function curtainWall(a,x,base,z,w,h,cols,rows,lit=false){
  const cw=w/cols,rh=h/rows
  a.panel(metal,x,base+h/2,z,w,h)
  for(let i=0;i<cols;i++){
    const cx=x-w/2+(i+.5)*cw
    for(let j=0;j<rows;j++){
      glazing(a,cx,base+(j+.5)*rh,z+.024,cw-.065,rh-.075,i+j*7,lit && j===rows-1 && i%4!==0)
    }
  }
}

function pane(a,x,y,z,w,h,index,trim=false) {
  const {panel,quad}=a
  const l=x-w/2,r=x+w/2,b=y-h/2,t=y+h/2
  const v=z+.067,u=z+.26
  panel(trim?lintel:bronze,x,y,z+.014,w+.20,h+.19)
  panel(metal,x,y,z+.032,w+.075,h+.095)
  glazing(a,x,y,v,w-.04,h-.06,index)
  panel(metal,x,y+h*.23,v+.017,w,.052)
  // Splayed side reveals and a narrow deep stone drip-sill.
  quad(trim?stone:rust,[l-.081,b,u],[l,b,v],[l,t,v],[l-.081,t,u],[.83,.28,.18,.75])
  quad(trim?stone:rust,[r,b,v],[r+.081,b,u],[r+.081,t,u],[r,t,v],[.28,.83,.75,.18])
  const shade=trim?lintel:bronze
  quad(shade,[l-.081,b,z],[l-.081,b,u],[l-.081,t,u],[l-.081,t,z],.77)
  quad(shade,[r+.081,b,u],[r+.081,b,z],[r+.081,t,z],[r+.081,t,u],.77)
  quad(trim?ivory:clay,[l-.093,b,u],[r+.093,b,u],[r+.093,b,v],[l-.093,b,v],[1,1,.48,.48])
  quad(shade,[l-.093,b-.084,z],[r+.093,b-.084,z],[r+.093,b-.084,u],[l-.093,b-.084,u],.42)
  panel(brick,x,b-.153,z+.018,w+.171,.136,[1,1,.35,.35])
  quad(trim?lintel:oxide,[l,t,v],[r,t,v],[r+.081,t,u],[l-.081,t,u],.35)
  panel(trim?stone:rust,x,b-.042,u,w+.186,.084)
  if(trim) panel(stone,x,t+.04,u,w+.16,.08)
}

function doors(a,x,base,z,width,height) {
  a.box(bronze,x,base+height/2,z,width+.17,height,.16)
  curtainWall(a,x,base+.05,z+.095,width,height-.1,2,1)
  for(const s of [-1,1]) {
    a.box(lintel,x+s*.117,base+1.18,z+.182,.045,.71,.042)
    a.box(0xedba6b,x+s*.117,base+1.18,z+.207,.022,.68,.016)
    a.panel(0x85786b,x+s*width*.25,base+.33,z+.17,width*.46,.13)
  }
}

function railing(a,x,y,z,w) {
  for (let i=0;i<4;i++) a.panel(i===3?stone:metal,x,y+.19+i*.24,z,w,i===3?.063:.043)
  const n=Math.ceil(w/1.48)
  for(let i=0;i<=n;i++) a.panel(metal,x-w/2+w*i/n,y+.46,z-.012,.048,.92)
}

function steps(a,w,count=3,depth=1.2,end=.32) {
  for(let i=0;i<count;i++){
    const h=(i+1)*.14, d=depth*(1-i/count)
    a.box(i%2===0?stone:lintel,0,h-.07,end-depth+d/2,w,.14,d)
  }
}

function planters(a,opening,y,z) {
  if(opening<4) return
  for(const s of [-1,1]){
    const x=s*(opening/2-.47)
    a.box(0xb39072,x,y+.27,z,.50,.54,.50)
    a.box(stone,x,y+.57,z,.58,.09,.58)
    a.box(dark,x,y+.621,z,.48,.013,.48)
    for(let i=0;i<20;i++){
      const angle=i*2.4,dx=Math.sin(angle),dz=Math.cos(angle)
      const h=.48+(i%7)*.15, spread=.71-h*.34
      const l=[x+dx*.05,y+.61,z+dz*.05]
      const m=[x+dx*spread*.6,y+.61+h*.67,z+dz*spread*.6]
      const tip=[x+dx*spread,y+.61+h,z+dz*spread]
      const leaf=[l,[m[0]+dz*.086,m[1],m[2]-dx*.086],tip,[m[0]-dz*.086,m[1],m[2]+dx*.086]]
      const tone=[0x36774c,0x6b9846,0x90b844,0x397355][i%4]
      a.quad(tone,...leaf,[.24,.69,1.24,.66])
      a.quad(tone,...leaf.reverse(),[.72,1.08,.59,.19])
    }
  }
}

// Each lantern has a lit frosted face, an oversailing bronze top and a foot.
function lantern(a,x,y,z){
  a.box(bronze,x,y,z,.17,.58,.18)
  a.box(glow,x,y,z+.101,.137,.44,.083,.7)
  for(const s of [-1,1])a.box(metal,x,y+s*.25,z+.071,.201,.059,.22)
}

function tower(a,x,z,w,h,slots=3) {
  const {box,panel}=a
  box(brick,x,h/2,z-1.18,w+.081,h,2.36,.77)
  const bw=w/(slots+.7)
  for(let i=0;i<slots;i++){
    const cx=x+(i-(slots-1)/2)*bw
    const n=Math.round(h/3.3)
    curtainWall(a,cx,.11,z+.019,bw*.6,h-.67,1,n*2)
    for (let j=1;j<n;j++) panel(stone,cx,h*j/n,z+.062,bw*.7,.26,.7)
  }
  for(let i=0;i<=slots;i++){
    const cx=x+(i-slots/2)*bw
    box(brick,cx,h/2,z+.13,bw*.45,h,.46)
    box(clay,cx,h-.07,z+.14,bw*.45+.06,.1,.51)
  }
  box(oxide,x,h+.013,z-.97,w+.12,.11,2.83)
  box(0x632c29,x,h-.14,z-.95,w+.154,.09,2.74)
}


function chandelier(a,top,z,radius) {
  // Strands of brass with suspended concentric light rings.
  for(let i=0;i<3;i++){
    const r=radius*(1-i*.26),y=top-.84-i*.18
    for(let k=0;k<24;k++){
      const u=k*Math.PI/12,v=u+Math.PI/12
      const p=(t,h,d=r)=>[Math.sin(t)*d,h,z+Math.cos(t)*d]
      a.quad(bronze,p(u,y),p(v,y),p(v,y+.145),p(u,y+.145))
      a.quad(glow,p(u,y),p(u,y,r-.14),p(v,y,r-.14),p(v,y))
      a.quad(glow,p(v,y,r-.14),p(u,y,r-.14),p(u,y+.089,r-.14),p(v,y+.089,r-.14),.68)
      if(k%6===0) a.box(bronze,...p(u,(top+y)/2),.024,top-y,.024)
    }
  }
}

function passage(a,d,clear) {
  const {face,box,panel,quad}=a
  face(0)
  const edge=d/2+.48
  quad(paving,[-3.81,.018,edge],[3.81,.018,edge],[3.81,.018,-edge],[-3.81,.018,-edge],1,stone)
  box(0xc38750,0,clear+.08,0,7.57,.17,d)
  for(let i=-14;i<=14;i++){
    box(0x6d3c2b,i*.254,clear-.025,0,.035,.04,d)
  }
  for(let i=-4;i<=4;i++){
    box(bronze,0,clear-.017,i*d/9,7.5,.1,.14)
    if(i%2===0)box(glow,0,clear-.068,i*d/9,6.27,.021,.043,.58)
  }
  for(const s of [-1,1]){
    box(oxide,s*2.87,.021,0,.099,.006,2*edge)
    box(lintel,s*2.61,.021,0,.25,.006,2*edge)
    chandelier(a,clear,s*(d/2-2.07),1.19)
    face(s>0?1:3,-3.72)
    // Tunnel-facing jambs are flush to the collision plane.
    panel(brick,0,clear/2,.015,d,clear,.54)
    for(const side of [-1,1]){
      const x=side*(d/2-1.32)
      panel(lace,x,clear/2,.032,2.62,clear,[.66,.66,.27,.27])
      box(stone,side*(d/2-.095),clear/2,.087,.18,clear,.14,.78)
      box(bronze,side*5.31,clear/2,.048,.11,clear,.095)
      box(lintel,side*1.45,clear/2,.078,.13,clear,.132)
      box(0x9e6739,side*1.28,clear/2,.063,.074,clear,.057)
      curtainWall(a,side*3.43,.25,.045,3.74,clear-1.22,3,3,true)
      lantern(a,side*5.41,2.83,.088)
      lantern(a,side*1.52,2.83,.088)
    }
    panel(0x773f2f,0,clear/2,.044,2.96,clear)
    doors(a,0,.031,.079,2.5,2.85)
    curtainWall(a,0,3.24,.092,2.43,clear-4.15,3,2)
    box(lintel,0,3.07,.113,d-.24,.21,.16,.68)
    box(oxide,0,.15,.107,d,.27,.17)
    face(0)
  }
  for(const s of [-1,1]){
    for(const x of [-3.49,3.49]){
      box(lintel,x,.26,5.94*s,.42,.52,.71)
      box(stone,x,.561,5.94*s,.47,.10,.78)
      box(bronze,x,.617,5.94*s,.41,.017,.66)
      for(let i=0;i<17;i++){
        const t=2.4*i, y=1.61-.062*i, k=.081+.29*(i/17)
        const a=[x,.595,5.94*s],b=[x+Math.sin(t)*k,y,5.94*s+Math.cos(t)*k]
        const c=[(a[0]+b[0])/2,(a[1]+b[1])/2,(a[2]+b[2])/2]
        const dx=.085*Math.cos(t),dz=-.085*Math.sin(t)
        const leaf=[a,[c[0]+dx,c[1],c[2]+dz],b,[c[0]-dx,c[1],c[2]-dz]]
        quad(i%2?0x42683b:0x709448,...leaf,[.4,.76,1.36,.83])
        quad(0x578440,...leaf.reverse(),[.67,1,.88,.28])
      }
    }
  }
}

function atrium(a,w,h,inset,d) {
  const {face,box,panel}=a
  const span=19.6,opening=7.44,clear=8.07,top=14.57
  const wing=(w-span)/2,mid=(w+span)/4
  const fh=3.69
  // Break the mass into two volumes to leave a genuine lit walk-through.
  for(const s of [-1,1]){
    const wide=(w-opening)/2,cx=s*(w+opening)/4
    box(brick,cx,h/2,-inset/2,wide,h,d-inset,.78)
    box(oxide,cx,.12,-inset/2,wide+.032,.26,d-inset+.08)
  }
  box(brick,0,(h+clear)/2,-inset/2,opening+.01,h-clear,d-inset,.71)
  passage(a,d,clear)

  face(0,d/2)
  // The northwest wing, with a tall vertical stair light and recessed slots.
  const bw=(wing-3.62)/2
  for(let i=0;i<2;i++){
    const cx=-w/2+(i+.5)*bw
    panel(brick,cx,h/2,-inset+.022,bw,h,.43)
    for(let j=0;j<4;j++) {
      curtainWall(a,cx,j*fh+.3,-inset+.052,bw-.31,fh-.6,2,2,j===0)
      box(ivory,cx,j*fh+.11,-.79,bw,.25,1.84,.84)
      if(j>0) railing(a,cx,j*fh+.27,-.24,bw-.47)
    }
    box(brick,cx-bw*.41,h/2,-.82,bw*.23,h,1.74)
  }
  tower(a,-span*.5-1.82,-.27,3.64,h+2.42)
  box(brick,-mid,h-.54,-.89,wing,1.15,1.78,.92)
  box(oxide,-mid,h+.01,-.89,wing+.22,.125,1.88)

  // Open galleries and a broad tiled canopy above the opposite wing.
  const bay=wing/3
  panel(brick,mid,top/2,-inset+.017,wing,top,.26)
  for(let j=0;j<4;j++){
    const level=j*fh
    curtainWall(a,mid,level+.22,-inset+.043,wing-.33,fh-.47,9,2,j===0||j===3)
    box(brick,mid,level+fh-.26,-.72,wing,.54,1.82,.94)
    box(0x773a33,mid,level+fh-.56,-.72,wing,.078,1.75)
    box(stone,mid,level+fh+.02,-.72,wing,.09,1.85)
    for(let i=0;i<3;i++){
      const cx=span*.5+(i+.5)*bay
      box(glow,cx,level+fh-.62,-1.05,bay*.57,.064,.14,.69)
      if(j>0) {
        box(brick,cx,level+.48,-.22,bay-.39,.83,.24,.89)
        box(lintel,cx,level+.94,-.22,bay-.38,.105,.29)
      }
    }
  }
  for(let i=0;i<=3;i++){
    box(i===3?brick:stone,span*.5+.03+i*(wing-.26)/3,fh/2,-.31,.44,fh,.64)
    box(brick,span*.5+.03+i*(wing-.26)/3,fh*2.5,-.71,.46,3*fh,1.78)
  }
  box(brick,mid,h-.62,-.87,wing,1.25,1.78)
  box(rust,mid,h+.01,-.87,wing+.26,.15,1.89)
  const canopyX=mid-1.58
  for(const x of [canopyX-4.3,canopyX+4.3]){
    box(bronze,x,h+1.04,-2.09,.21,2.2,.23)
    box(bronze,x,h+1.04,-4.09,.21,2.2,.23)
  }
  box(0x853627,canopyX,h+2.09,-2.71,12.7,.27,7.2)
  box(clay,canopyX,h+2.244,-2.71,12.84,.082,7.34)
  for(let i=0;i<23;i++)box(0x75332a,canopyX+(i-11)*.52,h+1.92,-2.71,.093,.18,7.15)

  // Original star-perforated cast stone wrapped around a slender frame.
  const flank=(span-opening)/2
  for(const s of [-1,1]){
    const cx=s*(span+opening)/4
    box(stone,cx,clear/2,-.89,flank,clear,2.19)
    panel(lace,cx,clear/2+.053,.226,flank-.16,clear-.106,[.91,.94,1,1])
    box(ivory,s*(opening/2+.016),clear/2,.226,.14,clear,.169)
    box(stone,s*(span/2-.026),top/2,.118,.21,top,.32)
    box(0xb89471,cx,.108,.19,flank,.19,.21)
    // The screen continues around the corner.
    face(s>0?1:3,span/2)
    panel(lace,s*(-d/2+.89),top/2,.021,2.1,top,.84)
    face(0,d/2)
  }
  box(stone,0,(top+clear)/2,-.89,span,top-clear,2.19)
  panel(lace,0,(top+clear)/2-.054,.226,span-.18,top-clear-.108,[1,1,.89,.89])
  box(ivory,0,top,-.77,span+.09,.18,2.34)
  box(ivory,0,clear,.226,opening+.18,.148,.169)
  box(glow,0,clear-.09,-.32,opening-.18,.042,.054,.66)
  plaque(a,'ASHOKA UNIVERSITY',0,clear+1.08,.36,9.87,1.07)

  face(2,d/2)
  const count=4, mod=(w-opening)/2/count
  for (const s of [-1,1]) {
    for(let i=0;i<count;i++){
      const x=s*(opening/2+(i+.5)*mod)
      curtainWall(a,x,.19,.058,mod-.25,3.28,3,2,true)
      for(let j=1;j<4;j++){
        pane(a,x,(j+.5)*fh,.014,mod*.64,fh*.63,i+j*7)
        box(stone,x,(j+.84)*fh,.21,mod*.8,.13,.62)
      }
      box(brick,x-s*mod*.449,h/2,.08,.36,h,.32)
    }
    box(stone,s*(w+opening)/4,fh,.16,(w-opening)/2,.27,.56)
    box(stone,s*(opening/2+.049),clear/2,.055,.174,clear,.18)
  }
  curtainWall(a,0,clear+.37,.039,opening-.18,5.89,5,4)
  box(stone,0,clear+.07,.12,opening+.32,.34,.36)
  box(brick,0,14.77,.1,opening+.23,.87,.52)
}


function library(a,w,h,inset,floors) {
  const {box,panel}=a
  const top=h*.79,span=16.4,opening=8.61,clear=9.21
  const wing=(w-span)/2, fh=(h-.65)/floors
  const count=5,module=wing/count
  for(const s of [-1,1]){
    const wingX=s*(span+wing)/2
    for(let i=0;i<count;i++) {
      const cx=s*(span/2+module*(i+.5))
      const k=i===count-1
      for(let j=0;j<floors;j++){
        const y=fh*(j+.47)
        pane(a,cx,y,-inset,module*.52,fh*.59,i+j*11,true)
        if(!k)box(stone,cx,y+fh*.34,-inset+.32,module*.82,.127,.73)
      }
      box(brick,cx+s*module*.46,h/2,-inset+.19,.234,h,.57)
    }
    box(brick,wingX,h-.42,-inset+.19,wing,.84,1.02)
    box(stone,wingX,h-.89,-inset+.31,wing,.11,1.27)
    const x=s*(span+opening)/4, bw=(span-opening)/2
    box(brick,x,top/2,-inset*.5,bw,top,inset,.72)
    panel(lace,x,top/2,.021,bw-.48,top-.61)
    box(stone,s*(opening/2+.09),clear/2,.092,.19,clear,.19)
    box(brick,s*(span/2-.1),top/2,-1.04,.52,top+.68,2.62)
    box(oxide,s*(span/2-.1),top+.35,-1.04,.61,.14,2.74)
    lantern(a,s*(opening/2+.47),3.65,.089)
  }
  for(let j=0;j<7;j++)pane(a,(j-3)*span/7,h-2.21,-inset,1.19,2.23,j,true)
  tower(a,w/2-1.58,-.67,3.16,h+1.34)
  box(stone,0,(top+clear)/2,-inset*.5,opening,top-clear,inset)
  panel(lace,0,(top+clear)/2-.045,.021,opening-.12,top-clear-.29)
  box(ivory,0,clear+.041,-inset*.5,opening+.23,.194,inset+.49)
  box(ivory,0,top+.06,-inset*.5,span+.44,.22,inset+.55)
  box(glow,0,clear-.145,-.35,opening-.25,.064,.112,.64)
  curtainWall(a,0,.93,-inset+.045,opening,clear-1.12,6,4,true)
  doors(a,0,.98,-inset+.126,2.75,2.48)
  steps(a,opening+.25,7,inset+.36,.36)
  planters(a,opening,.98,-inset+.49)
  plaque(a,'HDFC LIBRARY',0,clear+.94,.12,7.64,1.06)
}

function academicTwo(a,w,h,inset,floors,label) {
  const {box,panel}=a
  const opening=Math.max(4.4,w*.146)
  const wing=(w-opening)/2
  const shaft=Math.min(2.81,wing*.21)
  const width=wing-shaft*2
  const count=Math.max(1,Math.round(width/4.17))
  const bay=width/count
  const fh=(h-.69)/floors
  for(const s of [-1,1]){
    const edge=opening/2
    tower(a,s*(edge+shaft/2),-.22,shaft,h+.79)
    tower(a,s*(w/2-shaft/2),-.32,shaft,h+.46)
    const mid=s*(w+opening)/4
    panel(brick,mid,h/2,-inset+.021,width,h,.41)
    curtainWall(a,mid,.08,-inset+.069,width,fh-.38,count*3,2,true)
    for(let i=0;i<count;i++){
      const x=s*(edge+shaft+bay*(i+.5))
      const slit=Math.min(1.18,bay*.35),gap=x-s*bay*.11
      const high=h-.81
      for(let j=1;j<floors;j++){
        const y=j*fh
        curtainWall(a,x,y+.2,-inset+.079,bay-.15,fh-.42,3,2)
        box(stone,x,y,-.96,bay-.06,.31,1.57,.79)
        railing(a,x,y+.17,-.49,bay-.15)
        box(glow,x,y-.20,-1.27,bay*.57,.054,.11,.56)
      }
      // A tall open slot reveals landings and rails behind the cast screen.
      for(const sign of [-1,1]){
        const inside=gap+sign*slit/2, outside=x+sign*(bay/2-.18)
        const cx=(inside+outside)/2, width=Math.abs(inside-outside)
        panel(lace,cx,(high+fh)/2,-.245,width,high-fh)
        box(ivory,inside,(high+fh)/2,-.38,.101,high-fh,.34)
      }
      panel(lace,gap,fh+.33,-.245,slit,.66)
      panel(lace,gap,high-.48,-.245,slit,.96)
      box(stone,gap,fh+.65,-.38,slit,.12,.44)
      box(stone,gap,high-.96,-.38,slit,.12,.44)
      box(brick,x+s*(bay/2-.083),h/2,-.71,.39,h,1.62)
    }
    box(stone,mid,fh-.03,-.74,width,.19,1.45)
    box(ivory,mid,h-.61,-.54,width+.12,.35,2.39)
    box(oxide,mid,h-.28,-.74,width+.12,.29,1.61)
  }
  curtainWall(a,0,.05,-inset+.042,opening,h-.45,5,floors*2,true)
  doors(a,0,.14,-inset+.17,2.43,2.48)
  const base=fh+.69,top=h*.76
  for(let i=-1;i<=1;i++){
    panel(lace,i*opening/3,(top+base)/2,-.51,opening/3-.094,top-base,.81)
    box(lintel,i*opening/3,base,-.54,opening/3-.06,.15,.21)
  }
  box(stone,0,top,-.51,opening,.22,inset+.67)
  railing(a,0,top+.13,-.12,opening)
  box(ivory,0,h-.43,-.51,opening,.31,inset+.69)
  box(bronze,0,base-.18,-.74,opening,.23,inset+.49)
  box(glow,0,base-.34,-.52,opening-.67,.09,.12,.66)
  steps(a,opening,1,inset+.33)
  plaque(a,label||'AC 02',0,base-.22,.37,2.63,.76)
}

function dining(a,w,h,inset) {
  const {box}=a
  const floor=3.9,shaft=4.35
  const wing=w-shaft,mid=shaft/2
  const count=Math.round(wing/1.36)
  tower(a,-wing/2,-.27,shaft,h+1.45,4)
  curtainWall(a,mid,.1,-inset+.036,wing,floor-.19,count,2,true)
  doors(a,0,.14,-inset+.14,2.65,2.51)
  const cols=Math.round(wing/4.3)
  for(let i=0;i<=cols;i++){
    let x=mid-wing/2+.25+i*(wing-.5)/cols
    if(Math.abs(x)<1.55)x=Math.sign(x||1)*1.79
    box(stone,x,floor/2,-.46,.36,floor,.46)
    box(glow,x,floor-.22,-.173,.24,.096,.11,.65)
  }
  box(brick,mid,floor+.29,-.65,wing,.66,inset+.52)
  box(ivory,mid,floor,-.65,wing,.108,inset+.55)
  curtainWall(a,mid,floor+.62,-.94,wing-.44,h-floor-1.58,count,3,true)
  box(brick,w/2-.29,(h+floor)/2,-.71,.58,h-floor,1.57)
  for(let i=1;i<cols;i++)box(bronze,mid-wing*.5+wing*i/cols,(floor+h)/2,-.66,.104,h-floor-.31,.69)
  box(brick,mid,h-.47,-.63,wing,.95,inset+.61)
  box(clay,mid,h-.04,-.59,wing+.18,.13,inset+.74)
  railing(a,mid,floor+.63,.061,wing-.82)
  steps(a,4.5,1,inset+.41)
  plaque(a,'DINING HALL',0,floor+.28,.493,5.37,.78)
}

function leafyBox(a,x,y,z,seed) {
  const {box,quad}=a
  box(lintel,x,y+.13,z,1.21,.26,.34)
  box(oxide,x,y+.24,z,1.26,.12,.37)
  for(let i=0;i<14;i++){
    const l=x-.52+i*.083,h=.22+.19*Math.sin(i*13+seed)
    quad(i%3?0x467841:0x6c9a43,[l-.11,y+.28,z],[l+.135,y+.22,z],[l+.17,y+.34+h,z+.06],[l-.03,y+.46+h,z+.078],[.34,.35,1.05,.91])
  }
}

function residence(a,w,h,inset,floors,label='RH') {
  const {box,panel}=a
  const faculty=label.startsWith('FH'), admin=label==='Admin'
  const labelText=admin?'ADMINISTRATION':label.replace('FH','FACULTY HOUSING').replace('RH','RESIDENCE HALL')
  const shaft=Math.min(w*.22,5.51), wing=w-shaft
  const count=Math.max(3,Math.round(wing/(faculty?4.6:3.61)))
  const bay=wing/count,fh=(h-.56)/floors
  const mid=-shaft/2
  panel(brick,mid,h/2,-inset+.022,wing,h,.61)
  curtainWall(a,mid,.14,-inset+.056,wing-.16,fh-.35,count*3,2,true)
  for(let i=0;i<=count;i++){
    const x=-w/2+bay*i
    if(Math.abs(x)>.99)box(stone,x+.03,fh/2,-.38,.27,fh,.51)
    if(i===count) continue
    const cx=x+bay/2
    if(admin||faculty||i===1){
      for(let j=1;j<floors;j++){
        const y=j*fh
        curtainWall(a,cx,y+.15,-inset+.063,bay-.05,fh-.41,3,2)
        box(stone,cx,y+.05,-.78,bay,.23,1.72)
        if(!admin){
          railing(a,cx,y+.16,-.23,bay-.17)
          if((i+j)%3===1)leafyBox(a,cx-.13,y+.23,-.13,i*j)
        }else{
          box(glow,cx,y-.12,-.89,bay*.61,.056,.16,.57)
          box(0x974734,cx,y+.37,-.54,bay,.55,.4)
        }
      }
      box(brick,x+.11,(h+fh)/2,-.831,.32,h-fh,1.71)
      if(i===count-1||!faculty&&!admin)box(brick,x+bay-.05,(h+fh)/2,-.85,.24,h-fh,1.71)
    }else{
      box(brick,cx,(h+fh)/2,-.96,bay-.024,h-fh,1.37)
      for(let j=1;j<floors;j++){
        for(const s of [-1,1])pane(a,cx+s*bay*.185,(j+.49)*fh,-.275,bay*.24,fh*.59,i+s+3*j)
        box(stone,cx,(j+.80)*fh,-.126,bay*.75,.121,.49)
        if((i+2*j)%5===2)leafyBox(a,cx,(j+.16)*fh,-.089,i+j)
      }
    }
  }
  box(brick,mid,h-.41,-.71,wing+.033,.85,1.81)
  box(stone,mid,h-.86,-.64,wing+.158,.17,1.96)
  box(oxide,mid,fh-.013,-.58,wing+.092,.5,1.48)
  box(ivory,mid,fh-.30,-.58,wing+.149,.106,1.61)
  doors(a,0,.15,-inset+.18,2.51,Math.min(2.48,fh-.59))
  plaque(a,labelText,0,fh+.024,.27,admin?6.36:7.22,.79)
  if(admin) {
    tower(a,wing/2,-.31,shaft,h+1.94,5)
  } else {
    box(brick,wing/2,(h+1.11)/2,-1.34,shaft,h+1.11,2.34)
    panel(lace,wing/2,h/2,.055,shaft-.63,h-.81,[.78,.85,.94,.87])
    for(let j=1;j<floors;j++)box(brick,wing/2,j*fh,-.07,shaft-.35,.24,.32)
    for(const s of [-1,1])box(brick,wing/2+s*(shaft-.31)*.5,h/2,-.14,.32,h,.61)
    box(oxide,wing/2,h+1.11,-1.34,shaft+.1,.13,2.43)
  }
}


function sports(a,w,h,inset) {
  const {box,panel}=a
  const span=10,wing=(w-span)/2
  box(ivory,0,h*.5,-.76,span,h,1.19)
  curtainWall(a,0,.22,-.089,span*.43,h-.6,4,5,true)
  doors(a,0,.28,-.04,2.45,2.43)
  for(const s of [-1,1]){
    const x=s*(w+span)/4
    box(brick,x,h*.5,-.96,wing,h,1.26)
    curtainWall(a,x,.91,-.305,wing-1.1,2.4,Math.round(wing/1.36),2)
    box(stone,x,3.33,-.18,wing-.85,.16,.53)
    const n=Math.ceil(wing/.43)
    for(let i=0;i<n;i++){
      const cx=x-wing/2+(i+.5)*wing/n
      box(i%5?oxide:clay,cx,(h+4)/2,-.18,.132,h-4,.41)
    }
    for(let i=0;i<=9;i++){
      box(0xd8d0b7,s*span*(.22+i*.03),h/2,-.055,.071,h,.19)
    }
    panel(glow,x,3.21,.11,wing-.98,.04,.57)
  }
  box(rain,0,3.72,-.1,span*.84,.86,.92)
  a.text('SPORTS COMPLEX',0,3.76,.376,span*.76,.73)
  box(0x607675,0,h,-.4,w+.7,.17,inset+1.17)
  steps(a,span*.49,2,.7,.4)
}

function endWalls(a,w,d,h,inset,floors,kind) {
  const {face,box,panel}=a
  const fh=(h-.53)/floors
  for(const side of [1,3]){
    face(side,w/2)
    const sign=side===1?1:-1
    const x=sign*inset/2
    const slot=Math.min(2.34,d*.14)
    curtainWall(a,x,.57,.089,slot,h-1.56,2,floors*2)
    for(let j=1;j<floors;j++){
      panel(stone,x,j*fh,.14,slot,.23)
      for (const s of [-1,1]){
        const wx=x+s*(d-inset)*.319
        pane(a,wx,(j+.49)*fh,0,d>14?1.51:.95,fh*.56,3*j+side+s,true)
        if(d>14)box(stone,wx,(j+.82)*fh,.21,1.92,.132,.47)
      }
    }
    for(const s of [-1,1])box(brick,x+s*(slot*.5+.08),h*.51,.14,.22,h-.67,.41)
    box(oxide,x,h*.5,.069,d-inset-.049,.095,.15)
    box(stone,x,h-.48,.09,d-inset-.11,.11,.26)
  }
  if(kind==='academic')return
  face(2,d/2)
  const n=Math.max(4,Math.round(w/3.35))
  const bw=w/n
  for(let i=0;i<n;i++){
    const x=-w/2+bw*(i+.5)
    if(kind==='sports'){
      box(0xb65539,x,h*.62,.11,.21,h*.68,.29)
      pane(a,x,h*.72,.015,bw*.7,1.44,i,true)
      continue
    }
    curtainWall(a,x,.34,.082,bw-.24,fh*.73,2,2)
    for(let j=1;j<floors;j++){
      const y=fh*(j+.51)
      pane(a,x,y,0,bw*(j%3?.54:.46),fh*.58,3*i+j*5)
      box(j%3===0?stone:oxide,x,y+fh*.32,.11,bw*.67,.13,.41)
    }
    if(i<n-1&&i%2===0)box(brick,x+bw/2,h/2,.093,.31,h,.22)
  }
  box(brick,0,fh,.09,w,.31,.45)
  box(stone,0,fh-.17,.09,w,.082,.52)
}

function roof(a,w,d,h,inset,kind,label) {
  const {face,box,panel}=a
  face(0)
  const side=kind==='library'||label.endsWith('2')?.31:-.31
  const cx=w*side, core=w*.21
  const head=kind==='residence'?1.82:1.16
  box(0xb98168,0,h,-inset/2,w+.12,.16,d-inset+.12)
  box(brick,cx,h+head/2,-d*.21,core,head,d*.31)
  box(oxide,cx,h+head,-d*.21,core+.21,.16,d*.31+.18)
  for(let i=-1;i<=1;i++){
    box(0xb6a692,cx+i*core*.27,h+.47,-d*.036,core*.228,.78,.76)
    panel(rain,cx+i*core*.27,h+.47,-d*.036+.411,core*.19,.58)
  }
  if(kind==='academic'||kind==='dining'||kind==='sports') return
  const size=w*.36
  const x=-w*side*.79
  // Set-back photovoltaic shades visible in silhouette and from above.
  for(let i=0;i<4;i++){
    const xx=x+(i-1.5)*size/4,z=-d*.15
    const l=xx-size/8+.05,r=xx+size/8-.05
    const front=z+1.49,back=z-1.49
    a.quad(0x3c536d,[l,h+.42,front],[r,h+.42,front],[r,h+1.12,back],[l,h+1.12,back])
    a.quad(rain,[l,h+1.12,back],[r,h+1.12,back],[r,h+.42,front],[l,h+.42,front])
    box(metal,xx,h+.19,front-.04,.096,.43,.096)
    box(metal,xx,h+.54,back+.04,.096,1.13,.096)
    box(rain,xx,h+1.11,back,r-l+.06,.082,.083)
  }
}

export function building(kind,width,depth,height,label='') {
  const a=studio(label||kind)
  const inset=kind==='library'?2.36:1.78
  const floors=Math.max(3,Math.round((height-.4)/(kind==='residence'?3:3.62)))
  const w=width,d=depth,h=height
  if(kind==='academic'){
    atrium(a,w,h,inset,d)
  }else{
    a.box(brick,0,h/2,-inset/2,w,h,d-inset)
    a.box(oxide,0,.15,-inset/2,w+.093,.30,d-inset+.11)
    a.face(0,d/2)
    const fronts={library,ac02:academicTwo,residence,dining,sports}
    ;(fronts[kind]||residence)(a,w,h,inset,floors,label)
  }
  roof(a,w,d,h,inset,kind,label)
  endWalls(a,w,d,h,inset,floors,kind)
  return a.finish()
}

export function gate(width = 18, number = 1) {
  const a = studio('Main gate'), { box, text, face } = a
  const road = width * .46, wing = (width - road) / 2
  const center = (width + road) / 4
  // The entry is open to the sky, with a low booth opposite the brick sign.
  for (const s of [-1, 1]) {
    box(brick, s * center, 1.51, 0, wing, 3.02, 2.74)
    box(oxide, s * center, .16, 0, wing + .08, .32, 2.81)
    box(dark, s * center, 3.03, 0, wing + .06, .15, 2.82)
    for (const z of [-1.25, 1.25]) {
      const slats = Math.ceil(wing / .17)
      for (let i = 0; i <= slats; i++) {
        box(metal, s * center - wing / 2 + i * wing / slats, 3.51, z, .045, .95, .045)
      }
      for (const y of [3.15, 3.84]) box(metal, s * center, y, z, wing, .053, .06)
    }
    const x = s * (road / 2 - .04)
    for (let i = 0; i <= 11; i++) {
      box(i % 2 ? metal : 0x733627, x, 1.7, -1.25 + i * .23, .11, 3.07, i % 2 ? .08 : .17)
    }
    for (const y of [.25, 2.94, 3.26]) box(metal, x, y, 0, .15, .1, 2.76)
  }
  // The campus ends here. A closed boom marks the edge of the walkable road.
  box(metal,0,1.02,-1.24,road-.16,.148,.14)
  for(let i=0;i<15;i++){
    box(i%2?0xc73e2a:stone,road*(i-7)/15,1.04,-1.24,road/15-.006,.13,.18)
  }
  for (const s of [-1,1]){
    box(0xb94b29,s*(road/2-.21),.635,-1.24,.41,1.27,.56)
    box(metal,s*(road/2-.21),1.26,-1.24,.45,.09,.62)
    box(glow,s*(road/2-.21),1.397,-1.24,.16,.19,.15,.52)
  }
  for (const side of [0, 2]) {
    face(side, 1.37)
    const x = side ? -center : center
    const signW = Math.min(wing * .88, 5.4)
    text('ASHOKA', x, 1.87, .035, signW, 1.13)
    text('UNIVERSITY', x, 1.25, .035, signW * .93, .61)
    curtainWall(a, -x, 1.1, .022, wing * .67, 1.27, 3, 1)
    box(stone, -x, 2.45, .14, wing * .74, .115, .48)
    box(stone, -x, 1.09, .09, wing * .71, .09, .32)
    box(0x264c79, -x, .73, .05, Math.min(2.34, wing * .76), .42, .07)
    text('GATE 0'+number, -x, .733, .11, Math.min(2.15, wing * .7), .36)
  }
  return a.finish()
}


// The campus sits in flat, agricultural terrain. Low colleges on the north
// edge, shelterbelts and planted fields fill the horizon outside the walls.
// This is intentionally a compressed, non-playable horizon.
function distantGrove(scene, trees, rng) {
  if (typeof document === 'undefined') return
  const map=texture(1024,256,ctx=>{
    const paint=random(781)
    for(let variant=0;variant<4;variant++){
      ctx.save()
      ctx.translate(variant*256+128,256)
      const narrow=variant===3
      const colors=[
        ['#1c3536','#2d5051','#506941','#829447'],
        ['#293e2c','#456644','#7c8a3b','#a7a349'],
        ['#253d37','#475f38','#657f45','#94a549'],
        ['#203e33','#30584a','#577a40','#89a447']
      ][variant]
      ctx.fillStyle='#4c4035'
      ctx.beginPath()
      ctx.moveTo(-6,0);ctx.lineTo(-2,-195);ctx.lineTo(3,-188);ctx.lineTo(6,0);ctx.fill()
      const tufts=[]
      for(let i=0;i<22;i++){
        const a=i*2.4
        const radius=Math.sqrt(i/22)
        const x=Math.cos(a)*radius*(narrow?53:78)
        const y=-(narrow?136:169)+Math.sin(a)*radius*(narrow?85:43)
        ctx.strokeStyle='#4a3630'
        ctx.lineWidth=3+paint()*2
        ctx.beginPath()
        ctx.moveTo(0,y*.38)
        ctx.quadraticCurveTo(x*.73,y*.6,x,y)
        ctx.stroke()
        tufts.push({x,y})
      }
      tufts.sort((a,b)=>b.y-a.y)
      for(const {x,y} of tufts){
        for(let j=0;j<67;j++){
          const u=x+(paint()-.5)*59, v=y+(paint()-.5)*40
          ctx.fillStyle=colors[Math.min(3,Math.max(0,Math.floor((y-v)*.084+(x-u)*.033+paint()+1.16)))]
          ctx.beginPath()
          ctx.ellipse(u,v,3+paint()*9,2+paint()*5,paint()*3,0,Math.PI*2);ctx.fill()
          ctx.fillStyle=colors[Math.max(0,Math.min(3,Math.round(1.3+(x-u)*.04+(y-v)*.068+paint())))]
          ctx.beginPath()
          ctx.ellipse(u+paint()*14-7,v+paint()*11-5,2+paint()*6,1+paint()*2,paint()*3,0,Math.PI*2)
          ctx.fill()
        }
      }
      ctx.restore()
    }
  },false)
  const pos=[],uv=[],colors=[],indices=[]
  for(const [x,z,h,variant] of trees){
    const n=pos.length/3
    const w=h*(variant===3?.37:1.02)*(.84+rng()*.35)
    const t=Math.atan2(-x,-z)+rng()*.54-.27
    const dx=Math.cos(t)*w/2,dz=-Math.sin(t)*w/2
    pos.push(x-dx,-.14,z-dz,x+dx,-.14,z+dz,x+dx,h,z+dz,x-dx,h,z-dz)
    const l=(variant+.01)/4,r=(variant+.99)/4
    uv.push(l,0,r,0,r,1,l,1)
    indices.push(n,n+1,n+2,n,n+2,n+3)
    const c=.7+rng()*.4
    for(const value of [.53,.52,c+.18,c])colors.push(value,value,value)
  }
  const geo=new THREE.BufferGeometry()
  geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3))
  geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2))
  geo.setAttribute('color',new THREE.Float32BufferAttribute(colors,3))
  geo.setIndex(indices)
  const mat=new THREE.MeshBasicMaterial({map,side:THREE.DoubleSide,vertexColors:true,alphaTest:.31})
  const mesh=new THREE.Mesh(geo,mat)
  mesh.name='Field-edge shelterbelts'
  scene.add(mesh)
}

function shuttle(a,x,z) {
  const {box,panel,face,quad}=a
  // A little cream and teal electric shuttle, parked by the outer verge.
  face(0)
  const teal=0x196254
  quad(0x30282e,[x-1.7,-.032,z+4.81],[x+1.74,-.032,z+4.81],[x+1.74,-.032,z-4.87],[x-1.7,-.032,z-4.87])
  box(teal,x,.94,z,2.68,1.04,8.95)
  box(stone,x,1.49,z,2.72,.29,9.14)
  box(0x173443,x,2.28,z,2.67,1.3,9.02)
  box(stone,x,3.05,z,2.74,.36,9.15)
  box(0xafa896,x,3.31,z-.57,2.24,.22,3.21)
  box(0x334147,x,.57,z,2.74,.22,9.16)
  for(const s of [-1,1]){
    box(glow,x+s*.83,1.03,z+4.51,.42,.19,.091,.57)
    box(0x9b2925,x+s*.83,1.03,z-4.51,.42,.19,.091)
  }
  for(const s of [-1,1]){
    face(s>0?1:3,s*x+1.36)
    const cx=-s*z
    for (let i=-3;i<=3;i++) {
      const wx=cx+i*1.23
      panel(i%3?0x506b77:0x405969,wx,2.26,.013,1.12,1.19,[.38,.48,1.33,1.11])
    }
    panel(0xe99a35,cx,1.21,.03,8.95,.088)
    panel(stone,cx,.73,.032,8.89,.052)
    panel(0x4b6e75,cx,2.59,.056,8.96,.075)
    for(let i=-2;i<=2;i++){
      const edge=cx+i*.081
      panel(0x1e4844,edge-1.76*s,1.03,.062,.036,.24)
    }
    for (const end of [-1,1])box(0xb65a31,cx+4.44*end,1.01,.03,.09,.17,.079)
    panel(0x2d393e,cx+s*3.7,1.50,.086,.99,2.47)
    panel(0x496777,cx+s*3.7,1.73,.107,.83,1.95)
    for(const sign of [-1,1]){
      const wx=cx+sign*2.66
      for(const [r,depth,tone] of [[.593,.087,0x202830],[.32,.106,0x686865],[.23,.127,0xada693],[.12,.142,0x4a535b]]){
        const p=k=>[wx+Math.cos(k*Math.PI/8)*r,.55+Math.sin(k*Math.PI/8)*r,depth]
        for(let i=0;i<8;i++)quad(tone,[wx,.55,depth],p(i*2),p(i*2+1),p(i*2+2))
      }
    }
  }
  face(0)
}

export function backdrop(scene) {
  const a=studio('Beyond the campus walls'),{box,panel,face,quad}=a
  const rng=random(7840),trees=[]
  function plot(tone,x,z,w,d,y=-.086) {
    const l=x-w/2,r=x+w/2,f=z+d/2,b=z-d/2
    quad(tone,[l,y,f],[r,y,f],[r,y,b],[l,y,b])
  }
  // Keep the depressed playing field entirely free of horizon geometry.
  for (const sign of [-1,1]) {
    plot(0x99a05a,sign*164.5,0,171,500,-.15)
    plot(0x99a05a,0,sign*181.5,158,137,-.15)
  }
  for(let i=-5;i<=5;i++)for(let j=-5;j<=5;j++){
    if(Math.abs(i)<3&&Math.abs(j)<3)continue
    plot([0xa99c53,0x949447,0x91a552,0xb5a258,0xbd9735,0x69814a][Math.floor(rng()*6)],i*41,j*51,40,50)
  }
  // A tree-lined street parallels the east boundary, linking both gates.
  plot(0x646061,91,0,14.4,413,-.049)
  for (let z=-185;z<=185;z+=5.2){
    plot(stone,91,z,.116,2.15,-.022)
    if(Math.min(Math.abs(102-z),Math.abs(-112-z))>6){
      box(0xc6b394,83.76,.052,z,.27,.19,5.2)
      box(0xc6b394,98.23,.052,z,.27,.19,5.2)
    }
  }
  for (const z of [102,-112]){
    plot(0x786e66,79.05,z,9.76,6.4,.016)
    box(0xb6a18e,74.23,.025,z,.26,.074,6.69)
    for(const s of [-1,1]) {
      box(0xbdaa8e,79.05,.049,z+3.31*s,9.76,.16,.22)
      for(let i=0;i<6;i++)plot(0xe4d5ae,85.61+i*2,z,.85,4.9,.017)
    }
    for(let i=0;i<3;i++)plot(0xe1cfac,75.2+i*3,z,1.41,.12,.032)
    box(0x455658,100.3,2.03,z-6.8,.17,4.12,.17)
    box(0x455658,100.3,2.03,z-1.1,.17,4.12,.17)
    box(0x4d5f62,99.9,4.03,z-3.94,3.26,.19,6.27)
    box(stone,99.9,4.16,z-3.94,3.29,.09,6.3)
    box(0x966146,100.3,.68,z-4,1.11,.19,5.13)
    for(const s of [-1,1])box(metal,100.3,.31,z-4+1.98*s,.68,.61,.23)
  }
  shuttle(a,96.18,96.57)
  for(let z=-155;z<165;z+=21){
    const x=97.86
    box(rain,x,4.32,z,.123,8.64,.123)
    box(rain,x-1.24,8.56,z,2.61,.113,.145)
    box(metal,x-2.61,8.5,z,.97,.161,.44)
    box(glow,x-2.61,8.41,z,.87,.069,.36,.44)
  }

  // Broken rows of low brick and painted concrete buildings, water tanks,
  // flat parapets and rooftop shade structures, seen between the trees.
  function row(side,offset,start,count,minHeight) {
    face(side,offset)
    let x=start
    for(let i=0;i<count;i++){
      const w=9+rng()*17,d=9+rng()*8
      const h=minHeight+Math.floor(rng()*4)*3.65
      const z=-rng()*22
      const tone=[brick,0xe3b789,0xd8bd93,0xf3ddae,0xd59366][Math.floor(rng()*5)]
      box(tone,x,h/2,z-d/2,w,h,d)
      box(stone,x,h+.18,z-d/2,w+.28,.36,d+.28)
      box(rust,x-w*.27,h+1.59,z-d/2,w*.32,2.98,d*.56)
      box(stone,x-w*.27,h+3.11,z-d/2,w*.33,.21,d*.58)
      if(i%3===1){
        box(rain,x+w*.29,h+1.31,z-d*.37,w*.18,2.74,d*.23)
        box(0x27373c,x+w*.29,h+2.72,z-d*.37,w*.19,.19,d*.24)
      }
      for(let floor=h-1.77;floor>1.14;floor-=3.65){
        panel(0x433a39,x,floor,z+.14,w-.72,1.88,.64)
        const cols=Math.floor(w/2.67)
        for(let k=1;k<cols;k++)panel(tone,x-w/2+w*k/cols,floor,z+.26,.65,2.04)
        box(0xd7bc9a,x,floor-1.05,z+.035,w+.32,.22,1.17)
      }
      x+=w*.58+9+rng()*18
    }
  }
  row(3,-142,-171,11,6.7)
  row(0,-172,-118,9,8.2)
  row(2,-171,-142,8,5.3)
  row(1,-172,-136,7,5.4)
  face(0)
  for(const [x,z] of [[128,110],[137,-99],[-91,-154]]){
    for(const i of [-1,1])for(const j of [-1,1])box(0xc6a17f,x+i*2.29,7.21,z+j*2.29,.56,14.4,.56)
    for(let j=1;j<4;j++)box(lintel,x,4.1*j,z,5.31,.27,5.31)
    box(0xc89d6e,x,15.61,z,6.28,3.81,6.28)
    box(lintel,x,17.67,z,6.57,.31,6.57)
    box(lintel,x,13.83,z,6.57,.31,6.57)
  }

  for(let i=0;i<45;i++){
    const x=-176+i*8.3
    for(const s of [-1,1])trees.push([x,s*(133+28*rng()),8+rng()*13,Math.floor(rng()*4)])
    const z=-185+i*8.5
    for(const s of [-1,1]){
      trees.push([s*(103+24*rng()),z,8+rng()*9,Math.floor(rng()*4)])
      if(i%2===0)trees.push([s*(128+23*rng()),z+7,11+rng()*13,3])
    }
  }
  const group=a.finish()
  group.children[0].castShadow=group.children[0].receiveShadow=false
  scene.add(group)
  distantGrove(scene,trees,rng)
  return group
}

