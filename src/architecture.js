import * as THREE from 'three'
import {PLAN} from './scale.js'

import {offsetFor} from './doors.js'
export {offsetFor}

// Elevations are drawn toward local +Z. The approach to the Atrium goes all
// the way through the block, aligned with world.js's two flanking colliders.
const stone = 0xf0dfc2, ivory = 0xffefd3, lintel = 0xddb28e
const brick = 'brick', lace = 'lace', glass = 'glass', glow = 'glow', paving = 'paving'
const metal = 0x2e3039, bronze = 0x674335, dark = 0x36212c, oxide = 0x994029
const clay = 0xcd6243, rust = 0x944331, rain = 0x4d5560
const layers = [null, brick, lace, glass, glow, paving]
const timber = 'timber'
const finishId = { timber:1, lobby:2, stacks:3, cafe:4, atrium:5, bookroom:6, copper:7, tinted:8 }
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
  const colors = ['#a34735','#b55539','#b34d35','#ba6047','#90453b','#c36149','#bc5441','#773b34','#b7543b','#a44839','#b44c35','#b44e37','#6c3d3b','#af4d36','#c25b3a','#7c4b43']
  ctx.fillStyle = '#aa8370'
  ctx.fillRect(0,0,768,768)
  for (let j = 0; j < 64; j++) {
    for (let i = 0; i < 24; i++) {
      const color = colors[Math.floor(rng() * colors.length)]
      for (const x of i === 23 && j%2 ? [752, -16] : [32*i + 16*(j%2)]) {
        const y = 12*j
        ctx.fillStyle = color
        ctx.fillRect(x, y, 31, 11)
        ctx.fillStyle = 'rgba(55,18,18,.45)'
        ctx.fillRect(x, y + 10, 31, 1)
        ctx.fillRect(x + 30, y, 1, 11)
        ctx.fillStyle = 'rgba(255,207,139,.32)'
        ctx.fillRect(x, y, 30, .91)
        ctx.fillRect(x, y, 1, 9)
        for (let k=0; k<3; k++) {
          ctx.fillStyle = rng()>.5 ? 'rgba(242,148,84,.16)' : 'rgba(78,32,30,.16)'
          ctx.fillRect(x+27*rng(), y+9*rng(), rng()*5, rng()*2)
        }
        if(rng()<.36){
          ctx.fillStyle='#e6c5a682'
          const end=x+rng()*27
          ctx.beginPath()
          ctx.moveTo(end,y+11)
          ctx.lineTo(end+1+rng()*2,y+10-rng()*2.1)
          ctx.lineTo(end+4.6,y+11)
          ctx.fill()
        }
      }
    }
  }
  const sheet=ctx.getImageData(0,0,768,768)
  const data=sheet.data
  for (let i=0;i<data.length;i+=4) {
    const n=(rng()+rng()-1)*34
    data[i]+=n; data[i+1]+=n*.78; data[i+2]+=n*.64
    // Pack lime residue and rain streaks into the unused alpha channel.
    const x=(i/4)%768,y=Math.floor(i/3072),t=Math.PI/384
    const run=Math.sin(x*23*t+Math.sin(y*2*t))*.22+Math.cos((x*57+y)*t)*.139
    const stain=.32*Math.sin(x*6*t)+.21*Math.sin((y*3+x)*t)+Math.cos((x*3+y*2)*t)*.26
    data[i+3]=Math.min(255,Math.max(1,Math.floor(118+99*(run+stain)+n*1.2)))
  }
  ctx.putImageData(sheet,0,0)
}

// Each half-metre stone panel is divided into four pairs of triangular
// fans. The slender ribs, rebated edge and joints survive mipmapping.
function jaali(ctx) {
  ctx.fillStyle='#000'
  ctx.fillRect(0,0,512,512)
  ctx.lineJoin='round'
  function rib(points) {
    ctx.beginPath()
    for (const [x,y] of points) ctx.lineTo(x,y)
    ctx.strokeStyle='#958878'
    ctx.lineWidth=14
    ctx.stroke()
    ctx.strokeStyle='#fff'
    ctx.lineWidth=10.8
    ctx.stroke()
  }
  for(let x=128;x<512;x+=256)for(let y=128;y<512;y+=256) {
    ctx.save()
    ctx.translate(x,y)
    for(let i=0;i<4;i++){
      rib([[-128,-128],[128,-128]])
      rib([[-128,-53],[-53,-128],[53,-128],[128,-53]])
      for(const pt of [[-53,-128],[0,-128],[53,-128],[90.5,-90.5]]){
        rib([[0,0],pt])
      }
      rib([[53,-128],[53,-53],[128,-53]])
      ctx.rotate(Math.PI/2)
    }
    ctx.restore()
  }
  ctx.strokeStyle='#a88f79';ctx.lineWidth=2
  ctx.strokeRect(0,0,512,512)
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

// One reusable atlas for the oiled timber soffits and the scenes behind
// street-level glass. The rooms occupy separate strips, continuous across
// all panes of each shopfront. No transparent shells or duplicate cameras.
function interiors(ctx) {
  const rng=random(413)
  function rect(color,x,y,w,h) {
    ctx.fillStyle=color
    ctx.fillRect(x,y,w,h)
  }
  function wash(x,y,w,h,color) {
    ctx.save()
    ctx.translate(x,y);ctx.scale(w,h)
    const gradient=ctx.createRadialGradient(0,0,0,0,0,1)
    gradient.addColorStop(0,color);gradient.addColorStop(1,'#ffbc6700')
    rect(gradient,-1,-1,2,2)
    ctx.restore()
  }
  const woods=['#a35331','#bd6c3e','#a85d36','#bd7749','#a85b35','#9a4c2a']
  for(let i=0;i<16;i++){
    rect(woods[Math.floor(rng()*woods.length)],0,i*16,1024,16)
    for(let j=0;j<34;j++){
      rect(j%2?'#542b251c':'#ffc4821f',rng()*1024,i*16+rng()*16,36+rng()*230,rng()*.93+.2)
    }
    rect('#67372c',0,i*16,1024,1)
    rect('#ffc291a6',0,i*16+1,1024,.63)
  }
  const spines=['#7a4842','#cb9c5a','#443749','#99342e','#225377','#369482','#d08848','#8bb4c3','#f6e4bb','#905044']
  for(let row=1;row<=3;row++){
    ctx.save()
    ctx.translate(0,row*256)
    rect('#a17358',0,0,1024,256)
    rect('#51332a',0,0,1024,20)
    rect('#5c382e',0,190,1024,66)
    for(let i=0;i<8;i++){
      const x=i*128
      rect('#5d392e',x,18,6,189)
      rect('#bb815b',x+5,18,3,189)
      if(row===2) {
        rect('#37252a',x+10,30,114,164)
        for(let j=0;j<6;j++){
          const y=55+j*26
          for(let u=13;u<119;u+=5){
            if(j===1&&i%3===0&&u>57)break
            const h=11+Math.floor(11*rng())
            rect(spines[Math.floor(rng()*spines.length)],x+u,y-h,4.3,h)
            rect('#ffe6a583',x+u,y-h+4,4,1.3)
          }
          rect('#d98a49',x+9,y,116,2)
          rect('#764638',x+9,y+2,116,3)
        }
      }else if(row===3) {
        rect('#533529',x+11,28,112,54)
        rect('#2f403a',x+15,32,104,46)
        for(let j=0;j<6;j++)rect('#f9dda891',x+22,39+6*j,22+rng()*63,2.2)
        rect('#755041',x+14,85,106,47)
        rect('#ffc776',x+14,85,106,3)
        for(let j=0;j<4;j++)rect('#eab181',x+17+j*25,122,22,6)
        rect('#5f3430',x+7,134,121,48)
        rect('#b87950',x+6,132,122,5)
        rect('#ffbf70',x+6,137,122,2)
      }else if(i===3) {
        rect('#64382b',x+14,38,104,86)
        rect('#ebbf7f',x+17,41,98,80)
        for(let j=0;j<6;j++){
          const u=x+20+(j%3)*32,v=45+Math.floor(j/3)*34
          rect(['#b95939','#38515c','#f3dfbe','#e49a35','#fff3d1','#cb7862'][j],u,v,27,29)
          for(let k=0;k<4;k++)rect('#54372c99',u+5,v+9+3*k,12+rng()*9,1)
        }
      }else if(i%3===0){
        rect('#492d2a',x+22,31,91,160)
        rect('#6c4437',x+26,36,83,155)
        rect('#392832',x+34,47,67,74)
        rect('#efb576',x+41,51,53,66)
        rect('#ad663c',x+98,127,6,24)
      }else{
        rect('#63362f',x+15,50,104,72)
        rect('#d9b080',x+18,52,98,67)
        rect(i%2?'#c85b36':'#406b79',x+23,57,38,57)
        rect(i%2?'#2b5a5e':'#883732',x+65,57,46,57)
        for(let j=0;j<8;j++)rect('#fcd6a3',x+69,82+j*3,12+rng()*23,1.45)
        ctx.fillStyle='#ffca65'
        ctx.beginPath();ctx.arc(x+41,76,10,0,Math.PI*2);ctx.fill()
      }
      if(i%2===1){
        rect('#483334',x,0,2,33)
        wash(x,50,122,127,'#ffc165b0')
        rect('#724136',x-15,28,30,10)
        rect('#fff3b0',x-17,38,34,4)
        wash(x,41,39,35,'#fff2a5db')
      }
    }
    for(let i=0;i<5;i++){
      const x=32+205*i
      if(i===1||i===3){
        for(let j=0;j<28;j++){
          ctx.fillStyle=j%2?'#56522e':'#344439'
          ctx.beginPath()
          ctx.ellipse(x+28+(rng()-.5)*32,154+(rng()-.5)*47,4,21,rng()*2-1,0,Math.PI*2)
          ctx.fill()
        }
        rect('#ac6241',x+8,168,40,34)
        rect('#d79463',x+5,166,46,6)
      }
      for(const a of [60,162]){
        rect('#39252c',x+a-11,153,4,58)
        rect('#39252c',x+a+12,153,4,58)
        rect(row===2?'#304e59':'#754332',x+a-16,137,34,36)
        rect('#a26240',x+a-17,136,36,3)
        rect('#472b26',x+a-17,173,36,4)
      }
      rect('#4b2925',x+63,151,99,9)
      rect('#dd854f',x+60,149,105,4)
      rect('#493230',x+109,157,7,62)
      if(row===2) {
        rect('#4f372a',x+108,116,3,33)
        rect('#568752',x+94,109,31,10)
        rect('#ffe89a',x+93,118,33,4)
        wash(x+109,129,42,41,'#ffdb84ac')
      }
    }
    ctx.restore()
  }
}

function material() {
  if (materials.has('elevation')) return materials.get('elevation')
  const mat = new THREE.MeshLambertMaterial({vertexColors:true})
  if (typeof document !== 'undefined') {
    const textures={
      bond:{value:texture(768,768,masonry)},
      fretwork:{value:texture(512,512,jaali)},
      scenery:{value:texture(1024,256,skyline)},
      rooms:{value:texture(1024,1024,interiors)}
    }
    mat.onBeforeCompile=shader=>{
      Object.assign(shader.uniforms,textures)
      shader.vertexShader=shader.vertexShader
        .replace('#include <common>',`#include <common>
          attribute vec3 detail;
          attribute float finishId;
          varying vec2 vRoom;
          varying vec3 vDetail;
          varying vec3 vSight;
          varying vec3 vSite;`)
        .replace('#include <project_vertex>',`#include <project_vertex>
          vDetail=detail;
          vRoom=vec2(dot(position,vec3(normal.z,0.,-normal.x)),finishId);
          vec3 localEye=transpose(mat3(modelViewMatrix))*(-mvPosition.xyz);
          vSight=vec3(dot(localEye,vec3(normal.z,0.,-normal.x)),localEye.y,dot(localEye,normal));
          vSite=(modelMatrix*vec4(position,1.)).xyz;`)
      shader.fragmentShader=shader.fragmentShader
        .replace('#include <common>',`#include <common>
          varying vec3 vDetail;
          varying vec3 vSight;
          varying vec3 vSite;
          varying vec2 vRoom;
          uniform sampler2D bond;
          uniform sampler2D rooms;
          uniform sampler2D fretwork;
          uniform sampler2D scenery;`)
        .replace('#include <color_fragment>',`#include <color_fragment>
          vec2 st=vDetail.xy;
          vec2 ray=vSight.xy/max(.4,vSight.z);
          float layer=vDetail.z;
          if(layer<.5){
            if(vRoom.y>.5) {
              diffuseColor.rgb*=texture2D(rooms,vec2(st.x*.105,.755+.24*fract(st.y*.47))).rgb;
            } else {
              // Smooth pale cast stone has fine pitting and mineral runs,
              // especially at ground level and on the sheltered returns.
              float grit=texture2D(bond,st*.37).a;
              float run=texture2D(bond,st/10.91).a;
              diffuseColor.rgb*=.898+.107*grit+.119*run;
            }
          } else if(layer<1.5){
            vec4 fired=texture2D(bond,st/9.37);
            float streak=texture2D(bond,st*vec2(.054,.069)+.42).a;
            float dry=smoothstep(.16,1.14,vSite.y+.57*streak);
            float patina=smoothstep(.47,.96,streak)*(.34+.66*fired.a);
            vec3 brick=fired.rgb*(.93+.163*fired.a)*(.79+.21*dry);
            diffuseColor.rgb*=mix(brick,brick*.82+vec3(.117,.098,.071),patina);
          } else if(layer<2.5){
            vec2 uv=st*(vRoom.y>6.5 ? .98 : .592);
            vec2 shift=clamp(ray,-3.,3.)*.039;
            float mask=texture2D(fretwork,uv).r;
            float side=max(texture2D(fretwork,uv-shift*.5).r,texture2D(fretwork,uv-shift).r);
            vec2 back=st-ray*.77;
            vec2 cell=fract(back*vec2(.57,.175));
            vec2 border=smoothstep(vec2(.011,.057),vec2(.053,.105),.5-abs(cell-.5));
            float frame=border.x*border.y;
            float slab=1.-smoothstep(.23,.31,abs(cell.y-.62));
            float light=.17+.34*smoothstep(.2,.9,cell.y);
            if(vRoom.y>4.5&&vRoom.y<5.5){
              // Offset rooms on the two sides of the Atrium, seen through
              // the stone ribs and the recessed metal window frames.
              float wing=step(0.,back.x);
              float storey=floor(back.y*.175);
              float occupied=step(.5,mod(storey+wing,2.));
              float span=1.-smoothstep(4.22,5.28,abs(abs(back.x)-16.82));
              light+=span*occupied*.87;
              light+=.62*smoothstep(17.4,18.3,back.y)*(1.-smoothstep(6.4,9.73,abs(back.x)));
            }
            vec3 inner=mix(vec3(.045,.037,.051),vec3(.16,.12,.091),frame);
            float patina=.902+.046*sin(dot(floor(uv),vec2(8.71,25.9)))+.17*texture2D(bond,st*.049).a;
            diffuseColor.rgb*=mix(mix(inner,vec3(.39,.31,.24),side),vec3(1.09,1.04,.91)*patina,mask);
            totalEmissiveRadiance+=vec3(.56,.311,.13)*(1.-mask)*(1.-side)*frame*light*(.12+slab);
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
            if(vRoom.y>7.5){
              room*=vec3(.26,.39,.41);
              room+=vec3(.008,.035,.049);
              reflection*=.64;
            }else if(vRoom.y>1.5){
              float base=vRoom.y>2.5&&vRoom.y<3.5 ? .98 : 0.;
              float row=vRoom.y>5.5?3.:vRoom.y;
              vec2 back=vec2(vRoom.x,vSite.y-base)-ray*2.32;
              float t=back.y/3.92;
              float run=back.x/15.64+.45;
              float bay=floor(run);
              float id=fract(sin(bay*8.314+3.54)*537.344);
              float u=mix(fract(run),1.-fract(run),step(.49,id));
              vec2 uv=vec2(u,(4.-row+clamp(t,.025,.975))*.25);
              vec3 scene=texture2D(rooms,uv).rgb;
              scene*=mix(vec3(.535,.612,.676),vec3(1.07,1.,.896),id);
              vec3 floorTint=mix(vec3(.29,.14,.071),vec3(.088,.05,.04),clamp(-t*2.,0.,1.));
              room=mix(floorTint,scene,smoothstep(.01,.09,t));
              room*=1.24-.68*smoothstep(1.,1.64,t);
              sh=.94;
              reflection*=.56;
            }
            float stripe=1.-smoothstep(.014,.074,abs(samplePt.y+samplePt.x*.82-.96));
            totalEmissiveRadiance+=mix(room,reflection,.28+.52*edge)*(.48+.36*sh);
            totalEmissiveRadiance+=vec3(.052,.046,.032)*stripe;
            diffuseColor.rgb*=.14;
          } else if(layer<4.5){
            totalEmissiveRadiance+=vec3(2.2,1.15,.39)*diffuseColor.rgb;
          } else {
            vec2 tile=st*vec2(1.36,1.04);
            vec2 au=abs(fract(tile)-.5);
            float joint=smoothstep(.486,.499,max(au.x,au.y));
            float grain=texture2D(bond,st*.157).g;
            float side=1.-smoothstep(7.36,9.94,abs(st.x));
            float band=mix(1.,.89,step(.41,abs(fract(tile.y*.25)-.5)));
            float stone=.87+.084*sin(dot(floor(tile),vec2(23.89,1.78)));
            float line=abs(abs(st.x)-7.31);
            float edge=1.-smoothstep(.018,.028,min(line,abs(line-.073)));
            float ring=length(st)*.473;
            float seam=abs(ring-1.88);
            vec2 petal=vec2(abs(st.x)+abs(st.y),max(abs(st.x),abs(st.y))*1.414);
            float star=abs(min(petal.x,petal.y)*.473-1.78);
            float rim=min(star,min(seam,abs(seam-.081)));
            float inlay=1.-smoothstep(.011,.022,rim);
            diffuseColor.rgb*=stone*band*(1.-.25*joint)*(.39+side*.61)+grain*.21;
            diffuseColor.rgb*=mix(vec3(1.),vec3(.54,.29,.15),max(inlay,edge));
            vec2 dist=vec2(st.x,abs(st.y)-16.);
            totalEmissiveRadiance+=vec3(.23,.128,.055)/(1.+dot(dist,dist)*.128);
            // Warm light filtered through the side panels falls onto
            // the honed floor near each end of the covered walk.
            float rimLight=smoothstep(4.51,9.98,abs(st.x))*smoothstep(12.3,18.16,abs(st.y));
            float dappling=1.-texture2D(fretwork,vec2(st.y,st.x*.63+st.y*.25)*.61).r;
            totalEmissiveRadiance+=vec3(.162,.092,.046)*rimLight*(.43+dappling);
          }
          if(layer<4.5) diffuseColor.rgb*=.61+.39*smoothstep(0.,1.15,vSite.y);`)
    }
    mat.customProgramCacheKey=()=> 'campus-elevations-v4'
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
      ctx.font='800 87px Atkinson, sans-serif'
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
  const pos=[], rgb=[], detail=[], finishes=[]
  const shell=[], windows=[], trim=[], fittings=[]
  const color=new THREE.Color()
  let cos=1, sin=0, plane=0
  // Record only physical parts below an arcade, in block-local units.
  // The caller applies the same quarter-turn to these as to the mesh.
  function solid(x,z,w,d,h){
    const list=root.userData.solids??=[]
    list.push([x*cos+(plane+z)*sin,(plane+z)*cos-x*sin,sin?d:w,sin?w:d,h])
  }
  function face(side, distance=0) {
    cos=[1,0,-1,0][side]
    sin=[0,1,0,-1][side]
    plane=distance
  }
  function quad(p,a,b,c,d,value=1,tint=0xffffff,room=0) {
    const layer=typeof p==='number'||p===timber?0:layers.indexOf(p)
    color.setHex(typeof p==='number'?p:tint)
    const base=pos.length/3
    const vertical=a[1]!==d[1], side=a[0]===b[0]
    const scalar=typeof value==='number'
    let i=0
    for(const [x,y,z] of [a,b,c,d]){
      const u=scalar?value:value[i]
      pos.push(x*cos+(plane+z)*sin,y,(plane+z)*cos-x*sin)
      rgb.push(color.r*u,color.g*u,color.b*u)
      finishes.push(p===timber?finishId.timber:room)
      if (p===glass) detail.push(+(i===1||i===2),+(i>1),layer)
      else detail.push(side?z:x,vertical?y:z,layer)
      i++
    }
    // Sort indices once, including the shadow silhouette. Small bevels,
    // balusters and fasteners can then drop out without a second mesh.
    const w=Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2])
    const h=Math.hypot(a[0]-d[0],a[1]-d[1],a[2]-d[2])
    const thickness=Math.min(w,h)
    const indices=thickness<.081||w*h<.026?fittings:
      thickness<.21||w*h<.185?trim:p===glass||p===glow?windows:shell
    indices.push(base,base+1,base+2,base,base+2,base+3)
  }
  function panel(p,x,y,z,w,h,value=1,tint,room) {
    const l=x-w/2,r=x+w/2,b=y-h/2,t=y+h/2
    quad(p,[l,b,z],[r,b,z],[r,t,z],[l,t,z],value,tint,room)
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
    geometry.setAttribute('finishId',new THREE.Uint8BufferAttribute(finishes,1))
    geometry.setIndex(shell.concat(windows,trim,fittings))
    geometry.computeVertexNormals()
    geometry.computeBoundingSphere()
    const mesh=new THREE.Mesh(geometry,material())
    mesh.name=name+' · elevations'
    mesh.castShadow=mesh.receiveShadow=true
    const shadows=shell.length,far=shadows+windows.length,mid=far+trim.length
    if(geometry.index.count>3600){
      const eye=new THREE.Vector3()
      geometry.computeBoundingBox()
      mesh.onBeforeShadow=()=>geometry.setDrawRange(0,shadows)
      mesh.onBeforeRender=(_renderer,_scene,camera)=>{
        mesh.worldToLocal(eye.setFromMatrixPosition(camera.matrixWorld))
        const distance=geometry.boundingBox.distanceToPoint(eye)
        geometry.setDrawRange(0,distance>151?far:distance>73?mid:Infinity)
      }
      mesh.onAfterRender=mesh.onAfterShadow=()=>geometry.setDrawRange(0,Infinity)
    }
    root.add(mesh)
    return root
  }
  return {face,box,panel,quad,text,solid,finish}
}

function plaque(a,label,x,y,z,w,h){
  a.box(bronze,x,y,z,w,h,.105)
  a.panel(0x41292a,x,y,z+.063,w-.06,h-.06)
  a.box(lintel,x,y+h*.50,z+.04,w+.035,.044,.14)
  a.text(label,x,y,z+.086,w*.90,h*.86)
}

function glazing(a,x,y,z,w,h,i=1,lit=false,room=0) {
  const cool=[0x1e3343,0x223043,0x193244,0x344f58,0x42626c,0x1c2938,0x233e51]
  const warm=[0xa76d40,0xe2934b,0xedb674,0xb57248,0xea9c58]
  const k=Math.abs(i*17+Math.round(x*43+y*11))
  const tones=lit||k%17===5?warm:cool
  a.panel(glass,x,y,z,w,h,1,tones[k%tones.length],room)
}

function curtainWall(a,x,base,z,w,h,cols,rows,lit=false,room=0){
  const cw=w/cols,rh=h/rows
  a.panel(metal,x,base+h/2,z,w,h)
  for(let i=0;i<cols;i++){
    const cx=x-w/2+(i+.5)*cw
    for(let j=0;j<rows;j++){
      const lobby=room&&j*rh<3.24
      glazing(a,cx,base+(j+.5)*rh,z+.024,cw-.065,rh-.075,i+j*7,lit && j===rows-1 && i%4!==0,lobby?room:0)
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

// Recessed slit windows on the secondary elevations. A graded reveal and
// a short sill describe depth even when viewed at street level.
function casement(a,x,y,z,w,h,index,trim=false) {
  const {panel,quad}=a
  panel(trim?lintel:oxide,x,y,z+.017,w+.24,h+.19)
  panel(0x382b2c,x,y,z+.035,w+.117,h+.128)
  glazing(a,x,y,z+.051,w,h,index)
  const b=y-h/2,t=y+h/2
  panel(metal,x,t-.26*h,z+.069,w,.062)
  panel(trim?stone:clay,x,b-.077,z+.175,w+.263,.127)
  for(const sign of [-1,1]){
    const l=x+sign*(w/2+.064),q=l+sign*.078
    const color=sign<0?[.48,.86,.92,.53]:[.86,.48,.53,.92]
    const p=[[l,b,z+.023],[q,b,z+.174],[q,t,z+.174],[l,t,z+.023]]
    quad(trim?lintel:oxide,...(sign>0?p:p.reverse()),color)
  }
}

function doors(a,x,base,z,width,height,room=finishId.lobby) {
  a.box(bronze,x,base+height/2,z,width+.17,height,.16)
  curtainWall(a,x,base+.05,z+.095,width,height-.1,2,1,false,room)
  for(const s of [-1,1]) {
    a.box(lintel,x+s*.117,base+1.18,z+.182,.045,.71,.042)
    a.box(0xedba6b,x+s*.117,base+1.18,z+.207,.022,.68,.016)
    a.panel(0x85786b,x+s*width*.25,base+.19,z+.135,width*.46,.15)
    a.box(metal,x+s*width*.49,base+height*.50,z+.117,.062,height,.12)
    a.box(lintel,x+s*width*.49,base+height*.50,z+.182,.021,height,.029)
    for(const y of [.88,1.49])a.box(bronze,x+s*.117,base+y,z+.148,.068,.061,.088)
  }
}

function railing(a,x,y,z,w) {
  for (let i=0;i<4;i++) a.panel(i===3?stone:metal,x,y+.19+i*.24,z,w,i===3?.063:.043)
  const n=Math.ceil(w/2.33)
  for(let i=0;i<=n;i++) a.panel(metal,x-w/2+w*i/n,y+.46,z-.012,.048,.92)
}

function steps(a,w,count=3,depth=1.2,end=.32,tread=depth/count) {
  for(let i=0;i<count;i++){
    const h=(i+1)*.14, d=depth-i*tread
    if(count===1)a.solid(0,end-depth+d/2,w,d,h)
    a.box(i%2===0?stone:lintel,0,h-.07,end-depth+d/2,w,.14,d)
    a.panel(0x745047,0,h-.096,end-i*tread+.008,w-.047,.044)
    a.box(ivory,0,h-.015,end-i*tread+.012,w+.032,.033,.049)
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

// The ground storey sits behind a shaded walk. Each structural pier has
// a stone shoe, a shadow groove and a capital that bears on the lintel.
function arcade(a,w,h,inset,count,room) {
  const {box}=a
  curtainWall(a,0,.1,-inset+.036,w-.15,h-.19,count*3,2,true,room)
  doors(a,0,.11,-inset+.15,2.61,2.54,room)
  steps(a,3.77,1,inset+.29,.29)
  box(stone,0,.06,-inset*.51,w-.11,.12,inset-.11,.7)
  a.solid(0,-inset*.51,w-.11,inset-.11,.12)
  box(timber,0,h-.072,-inset*.49,w-.18,.12,inset-.06,1.32)
  box(lintel,0,h-.154,-.21,w-.11,.28,.31)
  const bay=(w-.69)/count
  for(let i=0;i<=count;i++){
    const x=(i-count/2)*bay
    if(Math.abs(x)>2.24) {
      a.solid(x,-.39,.519,.694,h)
      box(ivory,x,h/2-.014,-.39,.41,h-.028,.57)
      box(0x9f6248,x,.23,-.39,.51,.46,.68)
      box(lintel,x,.489,-.39,.53,.073,.71)
      box(stone,x,h-.3,-.39,.54,.19,.76)
    }
    if(i<count)box(glow,x+bay/2,h-.143,-1.01,bay*.69,.044,.097,.59)
  }
}

// A fin abuts the wall along its back and is captured between a sill and
// a head. Only the two shaded returns and the sunlit edge are exposed.
function wallFin(a,p,x,b,t,back,front,w) {
  const l=x-w/2,r=x+w/2
  a.panel(p,x,(b+t)/2,front,w,t-b)
  a.quad(p,[l,b,back],[l,b,front],[l,t,front],[l,t,back],[.48,.87,.81,.39])
  a.quad(p,[r,b,front],[r,b,back],[r,t,back],[r,t,front],[.87,.48,.39,.81])
}

// Glazed doors need a readable jamb against the busy room behind them.
// The handrail-height enamel bands sit on the glass, clear of the pulls.
function casing(a,x,base,z,w,h,trim,landing) {
  const {panel,box,quad}=a
  const head=base+h
  for(const sign of [-1,1]){
    const post=x+sign*(w/2+.13),leaf=x+sign*w*.25
    wallFin(a,trim,post,base,head+.03,z+.025,z+.142,.19)
    panel(lintel,post-sign*.071,base+h/2,z+.151,.028,h,.86)
    panel(bronze,post,base+.151,z+.156,.192,.302)
    panel(stone,leaf,base+1.172,z+.139,w*.343,.048,.86)
    panel(lintel,leaf,base+1.116,z+.139,w*.343,.021,.71)
  }
  box(trim,x,head+.052,z+.159,w+.54,.137,.295)
  panel(lintel,x,head-.012,z+.316,w+.49,.032)
  if(landing===undefined)return
  const y=landing+.007,near=z+.273,far=near+.73
  const l=x-w*.49,r=x+w*.49
  quad(0x513933,[l,y,far],[r,y,far],[r,y,near],[l,y,near],[.98,.98,.57,.57])
  for(const edge of [near+.066,far-.064])
    quad(0xb88b58,[l,y+.004,edge],[r,y+.004,edge],[r,y+.004,edge-.025],[l,y+.004,edge-.025])
}

// Two student prints in shallow timber cases. The same round sun sets
// behind a proscenium at the auditorium and a skyline at the Commons.
function playbill(a,x,y,z,film=false) {
  const {panel,box,quad}=a
  const gold=0xf2bc68,ink=0x27393b
  box(timber,x,y,z,1.13,1.67,.086)
  panel(0xe4d5ac,x,y,z+.049,1.039,1.574)
  const face=z+.056
  panel(film?0x315858:0xa9422b,x,y+.072,face,.926,1.279,[.71,.72,1.21,1.12])
  const disc=(t)=>[x+.256*Math.sin(t),y+.229+.256*Math.cos(t),face+.005]
  for(let i=0;i<6;i++){
    const u=Math.PI*(i+.5)/7,v=Math.PI*(i+1.5)/7
    quad(gold,disc(-v),disc(v),disc(u),disc(-u))
  }
  if(film){
    for(let i=-3;i<=3;i++){
      const h=.267+.27*(((i+3)*13+1)%5)/4
      panel(ink,x+.13*i,y-.55+h/2,face+.011,.131,h)
      panel(gold,x+.13*i,y-.61+h,face+.018,.043,.06)
    }
    for(const s of [-1,1])for(let i=-4;i<=4;i++)panel(0xf6dea6,x+s*.417,y+.09+i*.127,face+.021,.043,.064)
  }else{
    for(const s of [-1,1]){
      const edge=x+s*.459
      const curtain=[[edge,y-.31,face+.011],[x+s*.404,y-.31,face+.011],
        [x+s*.081,y+.705,face+.011],[edge,y+.705,face+.011]]
      quad(0x6f1f2a,...(s<0?curtain:curtain.reverse()))
      panel(gold,x+s*.399,y-.326,face+.015,.099,.035)
    }
    panel(ink,x,y-.458,face+.019,.78,.151)
    panel(gold,x,y-.358,face+.019,.67,.04)
  }
  panel(ink,x-.101,y-.653,face,.721,.041)
  panel(ink,x-.19,y-.708,face,.55,.017)
}

// Narrow vertical windows punctuate a nearly continuous suspended stone
// veil. A few openings run through multiple storeys, exposing the landings.
function academicFour(a,w,h,inset,floors,label) {
  const {box,panel,quad}=a
  const bottom=4.97,top=h-4.18,rows=Math.max(2,floors-2)
  const cols=Math.max(8,Math.round((w-.85)/3.57)),bay=(w-.85)/cols
  const floor=(top-bottom)/rows
  const piers=Math.round(w/4.28),pitch=(w-.69)/piers
  arcade(a,w,bottom,inset,piers,finishId.lobby)
  casing(a,0,.11,-inset+.15,2.61,2.54,bronze,.14)
  // A reading café at the library end of the sheltered walk.
  const cafeX=w/2-.345-pitch*1.5
  curtainWall(a,cafeX,.14,-inset+.108,3*pitch-.32,bottom-.32,9,2,true,finishId.cafe)
  box(timber,cafeX,.433,-inset+.164,3*pitch-.32,.65,.11)
  box(lintel,cafeX,.798,-inset+.224,3*pitch-.32,.092,.245)
  box(timber,cafeX,3.196,-inset+.308,3*pitch-.32,.197,.576)
  for(let i=-1;i<=1;i++){
    const x=cafeX+pitch*i
    box(glow,x,3.076,-inset+.481,pitch*.715,.049,.072,.54)
  }
  box(stone,0,bottom,-.81,w-.011,.28,2.06)
  box(brick,0,(h+top)/2-.14,-inset+.23,w-.19,h-top-.28,.58,.78)
  box(brick,0,h-.32,-1.01,w+.05,.64,1.78)
  box(oxide,0,h-.63,-.92,w+.12,.091,1.93)
  box(ivory,0,top,-.84,w+.073,.175,2.02)
  for(const sign of [-1,1]){
    box(stone,sign*(w/2-.16),(bottom+top)/2,-.83,.34,top-bottom,1.88)
    box(ivory,sign*(w/2-.32),(bottom+top)/2,.038,.227,top-bottom-.028,.14)
  }
  const front=.035,back=-.54
  for(let i=0;i<cols;i++){
    const x=(i+.5-cols/2)*bay,centre=Math.abs(x)<bay
    const wide=centre||i===2||i===cols-3
    const slot=bay*(centre?.64:wide?.44:i%4===1?.28:.342)
    pane(a,x,h-2.37,-inset+.526,bay*.5,2.43,i)
    for(const s of [-1,1]){
      const dx=x+s*(slot+bay)*.25
      panel(lace,dx,(bottom+top)/2,front,(bay-slot)/2,top-bottom,[.81,.81,1.02,1.02])
    }
    const n=wide?1:rows,rh=(top-bottom)/n
    for(let j=0;j<n;j++){
      const y=bottom+rh*(j+.5),hh=Math.max(rh-1.84,1.24)
      const b=y-hh/2,t=y+hh/2,l=x-slot/2,r=x+slot/2
      const edge=rh-hh
      for(const s of [-1,1]) {
        panel(lace,x,y+s*(rh+hh)*.25,front,slot,edge/2)
        panel(ivory,x+s*slot/2,y,.061,.082,hh+.18)
        box(ivory,x,y+s*(hh/2+.035),-.23,slot+.093,.097,.61)
      }
      quad(lintel,[l,b,front],[l,b,back],[l,t,back],[l,t,front],[.94,.25,.21,.74])
      quad(lintel,[r,b,back],[r,b,front],[r,t,front],[r,t,back],[.25,.94,.74,.21])
      curtainWall(a,x,b,back-.029,slot,hh,1,wide?rows*2:2,j%3===0)
      if(wide)for(let k=1;k<rows;k++){
        const y=bottom+k*floor
        box(stone,x,y,-.39,slot+.023,.19,.43)
        if(centre)railing(a,x,y+.103,-.139,slot-.07)
      }
    }
  }
  box(timber,0,bottom-.267,-.358,bay*2.09,.191,2.78)
  box(lintel,0,bottom-.191,1.021,bay*2.11,.074,.079)
  for(const x of [-bay*.71,0,bay*.71])box(glow,x,bottom-.379,.28,bay*.58,.031,.128,.57)
  plaque(a,label||'AC 04',0,bottom+.044,1.057,3.14,.78)
}

// A steel-and-glass double-height common room floats over the colonnade.
// Deep brick cheeks, a terrace and exposed pergola rafters frame its ends.
function commons(a,w,h,inset) {
  const {box}=a
  const base=4.91,top=h-4.41,tall=top-base,span=w-.96
  const bays=Math.round(span/1.88)
  arcade(a,w,base,inset,Math.round(w/5.71),finishId.lobby)
  casing(a,0,.11,-inset+.15,2.61,2.54,timber,.14)
  playbill(a,4.58,1.861,-inset+.117,true)
  for(const sign of [-1,1]){
    const width=w/2-1.59,x=sign*(1.561+width/2)
    box(timber,x,.336,-inset+.109,width,.435,.076)
    a.panel(lintel,x,.568,-inset+.156,width,.043)
  }
  box(timber,0,3.11,-inset+.421,4.77,.187,.82)
  box(glow,0,2.989,-inset+.575,3.72,.061,.075,.39)
  curtainWall(a,0,base+.17,-.64,span,tall-.36,bays,3,true)
  for(const end of [-1,1]){
    box(brick,end*(w/2-.28),(top+base)/2,-.75,.56,tall+.092,2.09)
    box(oxide,end*(w/2-.33),(top+base)/2,.309,.38,tall+.041,.066)
  }
  box(brick,0,base+.23,-.78,w-.034,.53,2.28)
  box(ivory,0,base-.088,-.78,w+.01,.11,2.35)
  box(brick,0,top-.17,-.78,w+.015,.72,2.28)
  box(rust,0,top+.19,-.76,w+.077,.144,2.36)
  // Projecting timber brise-soleil shade the outer tables. Leave the
  // double-height glass unobstructed at the middle of the common room.
  for(let i=1;i<bays;i++){
    const x=(i/bays-.5)*span,shade=i<7||i>bays-7
    wallFin(a,shade?timber:0x443732,x,base+.47,top-.47,-.625,shade?.168:-.491,shade?.123:.043)
  }
  for(const end of [-1,1]){
    const width=span*6/bays,x=end*(span-width)/2
    box(timber,x,(top+base)/2,-.208,width,.21,1.066)
    a.panel(lintel,x,(top+base)/2+.064,.339,width,.046)
    a.panel(lace,x,base+1.11,.084,width,1.21,.88,0xe2a06b,finishId.copper)
  }
  railing(a,0,base+.497,.117,span-.13)
  curtainWall(a,0,top+.17,-inset+.058,w-.62,h-top-.63,Math.ceil(w/1.46),2)
  for(let i=0;i<=4;i++)box(stone,(i/4-.5)*(w-.71),(top+h)/2,-.58,.24,h-top,.29)
  railing(a,0,top+.249,-.43,w-.54)
  box(timber,0,h-.231,-.71,w-.027,.21,inset+.5,1.3)
  box(brick,0,h-.013,-.77,w+.16,.34,inset+.65)
  for(let i=0;i<19;i++)box(bronze,(i-9)*(w-.73)/18,h-.38,-.72,.095,.119,2.26)
  plaque(a,'STUDENT COMMONS',0,base+.173,.427,7.35,.84)
}

function tower(a,x,z,w,h,slots=3) {
  const {box,panel}=a
  box(brick,x,h/2,z-1.18,w+.081,h,2.36,.77)
  const bw=w/(slots+.7)
  for(let i=0;i<slots;i++){
    const cx=x+(i-(slots-1)/2)*bw
    const n=Math.round(h/5.42)
    curtainWall(a,cx,.11,z+.019,bw*.6,h-.67,1,n*2)
    for (let j=1;j<n;j++) panel(stone,cx,h*j/n,z+.062,bw*.7,.26,.7)
  }
  for(let i=0;i<=slots;i++){
    const cx=x+(i-slots/2)*bw
    wallFin(a,brick,cx,0,h-.074,z-.01,z+.36,bw*.45)
    panel(oxide,cx,.144,z+.368,bw*.45,.288,.71)
    box(clay,cx,h-.07,z+.14,bw*.45+.06,.1,.51)
  }
  box(oxide,x,h+.013,z-.97,w+.12,.11,2.83)
  box(lintel,x,h+.103,z-.98,w+.14,.074,2.88,.77)
  box(0x632c29,x,h-.14,z-.95,w+.154,.09,2.74)
}


// Flush lights in the covered walk have only downward-facing surfaces.
function downlight(a,x,y,z) {
  function face(p,y,w,d,value){
    a.quad(p,[x-w,y,z-d],[x+w,y,z-d],[x+w,y,z+d],[x-w,y,z+d],value)
  }
  face(bronze,y,.164,.168,.71)
  face(glow,y-.007,.122,.123,.52)
}

function chandelier(a,top,z,radius) {
  // Strands of brass with suspended concentric light rings.
  for(let i=0;i<4;i++){
    const r=radius*(1-i*.218),y=top-.71-i*.24
    const segments=i<2?40:32
    for(let k=0;k<segments;k++){
      const u=k*2*Math.PI/segments,v=u+2*Math.PI/segments
      const p=(t,h,d=r)=>[Math.sin(t)*d,h,z+Math.cos(t)*d]
      a.quad(0xb47739,p(u,y),p(v,y),p(v,y+.135),p(u,y+.135),[.84,1.23,.81,.61])
      a.quad(glow,p(u,y),p(u,y,r-.14),p(v,y,r-.14),p(v,y),i%2?.82:.97)
      a.quad(0xeab359,p(u,y+.137),p(v,y+.137),p(v,y+.17),p(u,y+.17))
      a.quad(glow,p(v,y,r-.14),p(u,y,r-.14),p(u,y+.089,r-.14),p(v,y+.089,r-.14),.68)
      if(k%(segments/4)===0){
        a.box(0xd09760,...p(u,(top+y)/2,r-.047),.042,top-y,.042)
        a.box(0xd19154,...p(u,y+.083,r-.069),.131,.103,.131)
      }
    }
  }
}

// The upper crossing joins the two wings above the public passage. Its
// handrail is split into six pierced bronze panels on each side.
function gallery(a,clear,width) {
  const {face,box,panel}=a
  const underside=7.76,deck=underside+.49,head=clear-.78
  const height=head-deck,mid=(head+deck)/2,span=width-.107,bay=span/6
  face(0)
  box(stone,0,underside+.264,0,span,.452,4.63)
  box(timber,0,underside+.023,0,span-.13,.049,4.41,1.43)
  for(let j=-3;j<=3;j++)for(const z of [-1.41,1.41])downlight(a,2.74*j,underside-.012,z)
  for(const side of [0,2]){
    face(side,2.223)
    box(bronze,0,mid,-.135,span,height,.132,.57)
    box(0xb87746,0,deck-.027,.014,span-.027,.101,.207)
    box(lintel,0,head,.021,span,.084,.172)
    box(timber,0,head+.144,-.036,span,.201,.24)
    box(glow,0,head+.081,.091,span-.32,.038,.034,.41)
    for(let i=0;i<6;i++){
      const x=(i-2.5)*bay
      panel(lace,x,mid,.044,bay-.052,height-.061,1.13,0xe7ae70,finishId.copper)
      panel(bronze,x,deck+1.079,.068,bay-.071,.077)
      panel(lintel,x,deck+1.133,.076,bay-.092,.044,.85)
      for(const k of [-1,1]){
        box(0x93502e,x+k*(bay/2-.043),mid,.032,.055,height,.129)
        box(0xcb8350,x+k*(bay/2-.049),mid,.101,.024,height-.078,.011)
      }
    }
  }
  face(0)
}

function passage(a,d,clear,opening) {
  const {face,box,panel,quad}=a
  face(0)
  const edge=d/2+.48, half=opening*.5, coffer=opening-3.01
  quad(paving,[-half,.018,edge],[half,.018,edge],[half,.018,-edge],[-half,.018,-edge],1,stone)
  box(timber,0,clear+.08,0,opening-.022,.17,d-.023,1.51)
  for(let i=-24;i<=24;i++)box(0x6d3c2b,i*coffer/49,clear-.025,0,.048,.04,d-.041)
  for(let i=-7;i<=7;i++){
    box(bronze,0,clear-.017,i*d/15,opening-.031,.1,.14)
    if(i%2===0)box(glow,0,clear-.068,i*d/15,coffer-.241,.021,.043,.58)
  }
  const screen=d*.159,wall=d/2-screen,door=2.49
  const bays=3, pitch=(wall-door)/bays
  for(const s of [-1,1]){
    box(oxide,s*(half-1.51),.021,0,.099,.006,2*edge)
    box(lintel,s*(half-1.78),.021,0,.25,.006,2*edge)
    box(timber,s*(half-.763),clear-.125,0,1.52,.22,d-.019,1.39)
    box(lintel,s*(half-1.52),clear-.192,0,.071,.127,d-.041)
    for(let i=-8;i<=8;i++)downlight(a,s*(half-.72),clear-.241,i*d/17)
    chandelier(a,clear,s*(d/2-6.31),4.35)
    face(s>0?1:3,-half)
    // Floor-level glass and hardware are flush with the collision plane.
    panel(brick,0,clear/2,.015,d,clear,.54)
    for(const side of [-1,1]){
      const x=side*(d/2-screen*.5)
      panel(lace,x,clear/2,.032,screen-.022,clear,[.91,.91,.69,.71])
      box(stone,side*(d/2-.095),clear/2,.099,.18,clear,.14,.78)
      box(timber,side*wall,clear/2,.048,.11,clear,.095)
      box(lintel,side*door,clear/2,.078,.13,clear,.132)
      box(timber,side*(door-.164),clear/2,.063,.074,clear,.057)
      for(let i=0;i<bays;i++){
        const centre=side*(door+pitch*(i+.5))
        const room=(i+(side===1?1:0))%3===1?finishId.bookroom:finishId.lobby
        curtainWall(a,centre,.25,.045,pitch-.158,clear-1.22,3,5,true,room)
        for(let k=0;k<2;k++){
          const mullion=centre+(k-.5)*(pitch-.158)/3
          box(0x392e2c,mullion,(clear-.72)/2,.087,.069,clear-1.22,.078)
          panel(0xb79168,mullion-.017,(clear-.72)/2,.135,.014,clear-1.22)
        }
        box(timber,centre,clear-.604,.089,pitch-.031,.67,.157)
        box(0xcb914a,centre,clear-.94,.128,pitch-.04,.067,.103)
        box(glow,centre,clear-.98,.124,pitch-.45,.043,.091,.49)
        if(i>0)box(timber,side*(door+pitch*i),clear/2,.098,.196,clear,.176)
        lantern(a,side*(door+pitch*(i+1)),2.83,.118)
      }
      lantern(a,side*(door+.037),2.83,.088)
    }
    panel(timber,0,clear/2,.044,door*2-.123,clear,.79)
    doors(a,0,.031,.079,2.5,2.85)
    casing(a,0,.031,.079,2.5,2.85,bronze)
    for(const sign of [-1,1])curtainWall(a,sign*1.83,.27,.068,.88,2.613,1,1,false,finishId.lobby)
    curtainWall(a,0,3.24,.092,door*2-.28,clear-4.15,3,4)
    box(timber,0,3.07,.113,2*wall,.26,.16)
    box(lintel,0,2.931,.129,2*wall+.017,.042,.18,.84)
    box(oxide,0,.15,.107,d-.038,.27,.17)
    box(lintel,0,.29,.112,d-.044,.059,.19)
    for(const side of [-1,1]){
      const x=side*(door+wall)/2,width=wall-door-.15
      panel(bronze,x,7.788,.155,width,.153)
      panel(lintel,x,7.701,.164,width,.038)
      panel(stone,x,1.283,.151,width,.036,.67)
    }
    face(0)
  }
  gallery(a,clear,opening)
  for(const s of [-1,1]){
    for(const x of [-(half-.23),half-.23]){
      const z=s*(d/2-5.41)
      box(lintel,x,.26,z,.42,.52,.71)
      box(stone,x,.561,z,.47,.10,.78)
      box(bronze,x,.617,z,.41,.017,.66)
      for(let i=0;i<17;i++){
        const t=2.4*i, y=1.61-.062*i, k=.081+.29*(i/17)
        const a=[x,.595,z],b=[x+Math.sin(t)*k,y,z+Math.cos(t)*k]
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
  const span=16.85*PLAN,opening=7*PLAN+.62,clear=h*.529,top=h-1.72
  const wing=(w-span)/2,mid=(w+span)/4
  const fh=(h-1.24)/4
  // Break the mass into two volumes to leave a genuine lit walk-through.
  for(const s of [-1,1]){
    const wide=(w-opening)/2,cx=s*(w+opening)/4
    box(brick,cx,h/2,-inset/2,wide,h,d-inset,.78)
    box(oxide,cx,.12,-inset/2,wide+.032,.26,d-inset+.08)
    a.solid(s*(w+7*PLAN)/4,-.804,(w-7*PLAN)/2,d-1.608,h)
  }
  box(brick,0,(h+clear)/2+.011,-inset/2,opening,h-clear-.022,d-inset,.71)
  passage(a,d,clear,opening)

  face(0,d/2)
  // The northwest wing, with a tall vertical stair light and recessed slots.
  const bays=5,bw=(wing-5.41)/bays
  for(let i=0;i<bays;i++){
    const cx=-w/2+(i+.5)*bw
    panel(brick,cx,h/2,-inset+.022,bw,h,.43)
    for(let j=0;j<4;j++) {
      curtainWall(a,cx,j*fh+.3,-inset+.052,bw-.31,fh-.6,3,3,j===0,j===0?finishId.lobby:0)
      box(ivory,cx,j*fh+.11,-.79,bw,.25,1.84,.84)
      if(j>0) railing(a,cx,j*fh+.27,-.24,bw-.47)
    }
    box(brick,cx-bw*.41,h/2,-.82,bw*.184,h,1.74)
    a.solid(cx-bw*.41,-.82,bw*.184,1.74,h)
    a.solid(cx,-.79,bw,1.84,.235)
  }
  tower(a,-span*.5-2.71,-.27,5.42,h+2.42)
  a.solid(-span*.5-2.71,-.79,5.42,1.76,h+2.42)
  box(brick,-mid,h-.54,-.89,wing,1.15,1.78,.92)
  box(oxide,-mid,h+.01,-.89,wing+.22,.125,1.921)

  // Open galleries and a broad tiled canopy above the opposite wing.
  const bay=wing/bays
  panel(brick,mid,top/2,-inset+.017,wing,top,.26)
  for(let j=0;j<4;j++){
    const level=j*fh
    curtainWall(a,mid,level+.22,-inset+.043,wing-.33,fh-.47,4*bays,3,j===0||j===3,j===0?finishId.stacks:0)
    box(brick,mid,level+fh-.26,-.72,wing-.039,.54,1.82,.94)
    box(timber,mid,level+fh-.56,-.72,wing-.041,.078,1.75,.79)
    box(stone,mid,level+fh+.02,-.72,wing+.078,.09,1.85)
    for(let i=0;i<bays;i++){
      const cx=span*.5+(i+.5)*bay
      box(glow,cx,level+fh-.62,-1.05,bay*.57,.064,.14,.69)
      if(j>0) {
        box(0x472e2b,cx,level+.79,-.22,bay-.39,1.45,.24,.89)
        panel(lace,cx,level+.79,-.084,bay-.39,1.38,.73,0xba7954,finishId.copper)
        box(0xd6a971,cx,level+1.52,-.22,bay-.38,.088,.29)
      }
    }
  }
  for(let i=0;i<=bays;i++){
    box(i===bays?brick:stone,span*.5+.03+i*(wing-.26)/bays,fh/2,-.31,.58,fh,.64)
    a.solid(span*.5+.03+i*(wing-.26)/bays,-.31,.58,.64,fh)
    box(brick,span*.5+.03+i*(wing-.26)/bays,fh*2.5,-.71,.69,3*fh,1.78)
  }
  box(brick,mid,h-.62,-.87,wing,1.25,1.78)
  box(rust,mid,h+.01,-.87,wing+.26,.15,1.89)
  const canopyX=mid-3.98
  for(const x of [canopyX-10,canopyX,canopyX+10]){
    box(bronze,x,h+1.04,-2.09,.21,2.2,.23)
    box(bronze,x,h+1.04,-4.09,.21,2.2,.23)
  }
  box(0x853627,canopyX,h+2.09,-2.71,27.13,.27,7.2)
  box(clay,canopyX,h+2.244,-2.71,27.26,.082,7.34)
  for(let i=-21;i<=21;i++)box(0x75332a,canopyX+i*.62,h+1.92,-2.71,.093,.18,7.15)

  // Original star-perforated cast stone wrapped around a slender frame.
  const flank=(span-opening)/2
  for(const s of [-1,1]){
    const cx=s*(span+opening)/4
    box(stone,cx,clear/2,-.89,flank-.023,clear,2.19)
    a.solid(cx,-.89,flank+.186,2.19,clear)
    panel(lace,cx,clear/2+.053,.226,flank-.16,clear-.106,[.78,.82,1,1],0xffffff,finishId.atrium)
    // Cast jambs step out toward the lawn. The brass arris is continuous
    // around both reveals and the lintel, leaving the full opening clear.
    box(ivory,s*(opening/2+.091),(clear-.069)/2,.236,.28,clear-.069,.306)
    wallFin(a,lintel,s*(opening/2+.293),.41,clear+.17,.207,.305,.131)
    box(stone,s*(span/2-.026),top/2,.118,.21,top,.32)
    box(0xae7951,cx,.202,.195,flank,.404,.225)
    box(lintel,cx,.415,.226,flank+.019,.092,.224)
    box(bronze,s*(opening/2+.161),.324,.268,.458,.648,.327)
    box(lintel,s*(opening/2+.161),.681,.265,.472,.066,.346)
    // The screen continues around the corner.
    face(s>0?1:3,span/2)
    panel(lace,s*(-d/2+.89),top/2,.021,2.1,top,.84)
    face(0,d/2)
  }
  box(stone,0,(top+clear)/2+.006,-.89,span,top-clear-.012,2.19)
  panel(lace,0,(top+clear)/2-.054,.226,span-.18,top-clear-.108,[1,1,.89,.89],0xffffff,finishId.atrium)
  box(ivory,0,top,-.77,span+.09,.18,2.34)
  box(ivory,0,clear+.035,.236,opening+.459,.208,.306)
  box(lintel,0,clear+.186,.257,opening+.706,.116,.094)
  box(timber,0,clear-.142,-.61,opening-.15,.173,1.59)
  box(0xddab76,0,clear-.237,-.51,opening-.19,.053,1.49)
  for(const sign of [-1,1]){
    box(timber,sign*(opening*.5-.134),clear*.5-.079,-.39,.091,clear-.158,.98)
    box(0xdbab6c,sign*(opening*.5-.197),clear*.5,-.078,.046,clear,.24)
  }
  box(glow,0,clear-.272,-.32,opening-.44,.043,.057,.73)
  plaque(a,'ASHOKA UNIVERSITY',0,clear+1.37,.36,16.2,1.55)

  face(2,d/2)
  const count=8, mod=(w-opening)/2/count
  for (const s of [-1,1]) {
    for(let i=0;i<count;i++){
      const x=s*(opening/2+(i+.5)*mod)
      curtainWall(a,x,.19,.058,mod-.25,fh-.43,3,3,true,finishId.lobby)
      for(let j=1;j<4;j++){
        pane(a,x,(j+.5)*fh,.014,mod*.64,fh*.63,i+j*7)
        box(stone,x,(j+.84)*fh,.21,mod*.8,.13,.62)
      }
      box(brick,x-s*mod*.449,h/2-.018,.08,.36,h-.036,.32)
    }
    box(stone,s*(w+opening)/4,fh,.16,(w-opening)/2-.048,.27,.56)
    box(stone,s*(opening/2+.049),clear/2,.055,.174,clear,.18)
  }
  curtainWall(a,0,clear+.37,.039,opening-.18,top-clear-.54,11,4)
  box(stone,0,clear+.07,.12,opening+.32,.34,.36)
  box(timber,0,clear-.177,.094,opening-.16,.142,.625)
  box(glow,0,clear-.267,.179,opening-.48,.038,.102,.67)
  for(let i=-4;i<=4;i+=2)wallFin(a,bronze,i*opening/11,clear+.227,top,.036,.289,.091)
  box(brick,0,top,.1,opening+.23,.87,.52)
}


function library(a,w,h,inset,floors) {
  const {box,panel}=a
  const top=h*.83,span=20.99,opening=8.61,clear=10.86
  const wing=(w-span)/2, fh=(h-.65)/floors
  const count=Math.round(wing/4.85),module=wing/count
  for(const s of [-1,1]){
    const wingX=s*(span+wing)/2
    for(let i=0;i<count;i++) {
      const cx=s*(span/2+module*(i+.5))
      const narrow=i%3===0
      for(let j=0;j<floors;j++){
        const y=fh*(j+.47)
        const wide=!j||i%3===1
        const width=module*(wide?.594:narrow?.243:.367)
        if(!j&&i<3){
          const front=-inset+.068
          curtainWall(a,cx,.985,front,width,3.5,2,1,false,finishId.stacks)
          for(const side of [-1,1])wallFin(a,oxide,cx+side*(width/2+.066),.966,4.522,front-.075,front+.21,.148)
          box(stone,cx,.925,front+.117,width+.399,.148,.421)
          box(stone,cx,4.547,front+.188,width+.477,.142,.514)
          panel(bronze,cx,3.724,front+.041,width,.084)
          continue
        }
        pane(a,cx,y,-inset,width,fh*(wide?.54:.59),i+j*11)
        if(wide)panel(metal,cx,y,-inset+.094,.081,fh*.54)
        if(!narrow)box(stone,cx,y+fh*.329,-inset+.32,width+.43,.106,.73)
      }
      if(i%3===2)box(brick,cx+s*module*.46,h/2,-inset+.19,.291,h,.57)
    }
    box(brick,wingX,h-.42,-inset+.19,wing,.84,1.02)
    box(stone,wingX,h-.89,-inset+.31,wing+.058,.11,1.27)
    const x=s*(span+opening)/4, bw=(span-opening)/2
    a.solid(x,-inset/2,bw,inset,top)
    a.solid(s*(span/2-.1),-1.04,.52,2.62,top+.34)
    box(brick,x,top/2,-inset*.5,bw,top,inset,.72)
    panel(lace,x,top/2,.021,bw-.48,top-.61,[.82,.82,1,1])
    wallFin(a,ivory,s*(opening/2+.17),clear,top,-.021,.144,.132)
    box(oxide,x,.193,.069,bw-.23,.356,.173)
    panel(lintel,x,.394,.156,bw-.22,.058,.86)
    box(stone,s*(opening/2+.16),clear/2,.092,.336,clear,.28)
    box(brick,s*(span/2-.1),top/2,-1.04,.52,top+.68,2.62)
    box(oxide,s*(span/2-.1),top+.35,-1.04,.61,.14,2.74)
    lantern(a,s*(opening/2+.47),3.65,.089)
  }
  for(let j=0;j<7;j++)pane(a,(j-3)*span/7,h-2.21,-inset,1.19,2.23,j,true)
  tower(a,w/2-1.58,-.67,3.16,h+1.34)
  a.solid(w/2-1.58,-1.346,3.16,2.041,h+1.34)
  box(stone,0,(top+clear)/2,-inset*.5,opening,top-clear,inset)
  panel(lace,0,(top+clear)/2-.045,.021,opening-.12,top-clear-.29)
  box(ivory,0,clear+.041,-inset*.5,opening+.23,.194,inset+.49)
  box(ivory,0,top+.06,-inset*.5,span+.44,.22,inset+.55)
  box(timber,0,clear-.143,-.784,opening-.14,.167,2.841)
  box(lintel,0,clear-.076,.639,opening,.138,.084)
  box(glow,0,clear-.248,-.35,opening-.25,.064,.112,.64)
  curtainWall(a,0,.93,-inset+.045,opening,clear-1.12,6,5,true,finishId.stacks)
  for(let j=1;j<6;j++)box(0x302727,(j-3)*opening/6,7.06,-inset+.115,.059,6.95,.085)
  for(const y of [3.559,7.101])box(metal,0,y,-inset+.135,opening,.129,.156)
  const door=offsetFor('library')
  doors(a,0,.98,door,2.75,2.48,finishId.stacks)
  casing(a,0,.98,door,2.75,2.48,bronze,.98)
  // A small returns hatch and a few unshelved volumes in the right light.
  const hatch=2.48
  box(timber,hatch,1.771,door+.066,1.31,1.58,.121)
  panel(bronze,hatch,2.318,door+.139,1.148,.31)
  panel(dark,hatch,2.309,door+.147,1.036,.194)
  panel(lintel,hatch,2.18,door+.155,1.122,.038)
  box(0xb57e49,hatch,2.057,door+.157,1.36,.074,.213)
  for(const s of [-1,1]){
    const x=hatch+s*.022,y=1.57,front=door+.136
    const leaf=[[x,y-.143,front],[x+s*.221,y-.088,front],[x+s*.221,y+.178,front],[x,y+.123,front]]
    a.quad(lintel,...(s>0?leaf:leaf.reverse()))
  }
  for(let j=0;j<3;j++){
    const x=hatch+.186-j*.043,y=2.6065+j*.091
    box([0x3e6262,0x9a4339,0x334659][j],x,y,door+.057,.61-j*.046,.091,.213)
    panel(stone,x+.031,y,door+.17,.47-j*.046,.049,.79)
  }
  steps(a,8.6,7,inset+1.2,1.2,.37)
  planters(a,opening,.98,-inset+.49)
  plaque(a,'HDFC LIBRARY',0,clear+.94,.12,7.64,1.06)
}

// A covered link aligns the amphitheatre path and the eastern residence
// lane. The crossing is a gameplay addition, not a surveyed campus route.
function crossWing(a,w,d,h,inset,cross) {
  const {PI,sin,cos}=Math
  const {face,box,panel,solid}=a
  const {x,width,clear}=cross,half=width/2
  const recess=-offsetFor('ac02')
  for(const s of [-1,1]){
    const span=w/2-s*x-half,mid=x+s*(half+span/2)
    box(brick,mid,h/2,-inset/2,span,h,d-inset)
    box(oxide,mid,.149,-inset/2,span+.015,.298,d-inset+.11)
    solid(mid,-recess/2,span,d-recess,h)
  }
  box(brick,x,(h+clear)/2,-inset/2,width,h-clear,d-inset)
  box(timber,x,clear-.087,0,width-.016,.178,d-.026,1.28)
  for(let i=-4;i<=4;i++){
    const z=i*d/9
    box(bronze,x,clear-.209,z,width-.032,.119,.268)
    box(glow,x,clear-.281,z,width-.878,.037,.09,.53)
  }
  const edge=d/2+.326
  a.quad(paving,[x-half,.008,edge],[x+half,.008,edge],[x+half,.008,-edge],[x-half,.008,-edge],.96,stone)
  for(const s of [-1,1]){
    box(0x914f37,x+s*(half-.576),.009,0,.191,.004,2*edge)
    box(lintel,x+s*(half-.411),.009,0,.079,.004,2*edge)
    face(s<0?1:3,-s*x-half)
    panel(brick,0,.5*clear,.021,d,clear,.678)
    box(stone,0,.177,.04,d-.1,.348,.162)
    box(lintel,0,.374,.048,d-.11,.089,.176)
    box(timber,0,clear-.364,.057,d-.123,.342,.199,1.13)
    for(let i=-3;i<=3;i++){
      const u=i*d/7
      box(lintel,u,2.312,.064,4.297,2.853,.126,.82)
      if((i+s)%3===0){
        panel(lace,u,2.312,.138,4.126,2.678,.87)
      }else{
        curtainWall(a,u,1.006,.143,4.146,2.61,3,2,false,i%3?finishId.lobby:finishId.tinted)
      }
      if(!i&&s>0){
        // The little row of mail slots sits behind the sill of one bay.
        box(timber,u,1.88,.175,3.98,1.61,.056)
        for(let j=0;j<3;j++)for(let k=-3;k<=3;k++){
          const x=u+k*.548,y=1.883+j*.486-.486
          panel(0x4a322d,x,y,.21,.487,.427,[.85,.84,.49,.51])
          panel(lintel,x,y-.113,.219,.178,.046)
          if((k+7*j+5)%5===0)panel(stone,x,y+.072,.223,.33,.046)
        }
      }
      box(0xc89058,u,.919,.142,4.316,.143,.237,.82)
      if(i<3)lantern(a,u+d/14,2.861,.117)
    }
  }
  for(const side of [0,2]){
    const u=side?-x:x
    face(side,d/2)
    // Rebated stone jambs and beaded, coved haunches frame the two mouths.
    const depth=side?.41:inset+.187,mid=side?.099:-inset*.5+.061
    box(stone,u,clear-.059,mid,width+1.04,.379,depth)
    for(const s of [-1,1]){
      const post=u+s*(half+.237)
      box(stone,post,clear/2,mid,.487,clear,depth)
      box(oxide,post,.216,mid,.542,.432,depth+.068)
      box(lintel,post,clear-.312,mid,.653,.267,depth+.117)
      const radius=.742,rise=.423,y=clear-.257-rise
      for(let j=0;j<8;j++){
        const t0=j*PI/16,t1=(j+1)*PI/16
        const curve=(t,z)=>[u+s*(half-radius+radius*cos(t)),y+rise*sin(t),z]
        const A=curve(t0,.186),B=curve(t1,.186)
        const fan=[A,B,[B[0],clear-.219,B[2]],[A[0],clear-.219,A[2]]]
        const lip=[A,curve(t0,-.311),curve(t1,-.311),B]
        a.quad(stone,...(s>0?fan.reverse():fan))
        a.quad(lintel,...(s>0?lip:lip.reverse()),.74)
      }
      lantern(a,post,2.683,side?.319:.188)
    }
    plaque(a,side?'CENTRAL PATH':'RESIDENCE HALLS',u,clear-.109,side?.384:.269,5.618,.639)
  }
}

// AC 01 faces Mess Lawns with two open gallery levels. The long west
// walk of AC 02 sits behind tall slots. AC 03 has individual study bays
// set in a deeper screen, with a pair of shaded lecture rooms below.
function teachingBay(a,x,bay,fh,high,inset,floors,s,foyer,lecture) {
  const {box,panel}=a
  const slit=bay*(foyer?.52:lecture?.45:.264),gap=x-s*bay*(lecture?.035:.11)
  for(let j=1;j<floors;j++){
    const y=j*fh
    const open=foyer&&j<Math.min(3,floors-1)
    curtainWall(a,x,y+.2,-inset+.079,bay-.15,fh-.42,3,2,open&&j===2)
    box(open?brick:stone,x,y,-.96,bay-.06,.31,1.57,.79)
    if(open){
      panel(lace,x,y+.77,-.234,bay-.51,1.144,.86,0xd38f55,finishId.copper)
      box(bronze,x,y+1.36,-.297,bay-.45,.082,.237)
      panel(lintel,x,y+1.386,-.163,bay-.48,.031)
    }else if(!lecture)railing(a,x,y+.17,-.49,bay-.15)
    if(!lecture)box(glow,x,y-.20,-1.27,bay*.57,.054,.11,.56)
  }
  const start=foyer?Math.min(3,floors-1)*fh:fh
  for(const sign of [-1,1]){
    const inside=gap+sign*slit/2,outside=x+sign*(bay/2-.18)
    const cx=(inside+outside)/2,width=Math.abs(inside-outside)
    panel(lace,cx,(high+start)/2,-.245,width,high-start,[.83,.83,1,1])
    wallFin(a,ivory,inside,start,high,-.61,-.201,.101)
  }
  if(lecture){
    // Carry the screen across the floor slabs so a window reads as one
    // punched opening per storey, instead of a run of identical slots.
    for(let j=1;j<floors;j++){
      const low=j*fh,top=j===floors-1?high:low+fh
      panel(lace,gap,low+.62,-.245,slit,1.24)
      panel(lace,gap,top-.323,-.245,slit,.646)
      box(stone,gap,low+1.242,-.376,slit+.15,.111,.635)
      panel(metal,gap,top-.742,-.31,slit,.187)
    }
  }else{
    panel(lace,gap,start+.33,-.245,slit,.66)
    panel(lace,gap,high-.48,-.245,slit,.96)
    box(stone,gap,start+.65,-.38,slit,.12,.44)
    box(stone,gap,high-.96,-.38,slit,.12,.44)
  }
}

function academicTwo(a,w,h,inset,floors,label,cross) {
  const {box,panel}=a
  const opening=Math.max(4.4,Math.min(w*.146,11.21))
  const wing=(w-opening)/2
  const shaft=Math.min(4.54,wing*.16)
  const width=wing-shaft*2
  const foyer=label==='AC 01',lecture=label==='AC 03'
  const count=foyer?3:Math.max(1,Math.round(width/5.96))
  const bay=width/count
  const fh=(h-.69)/floors
  for(const s of [-1,1]){
    const edge=opening/2
    tower(a,s*(edge+shaft/2),-.22,shaft,h+.79,lecture?2:3)
    tower(a,s*(w/2-shaft/2),-.32,shaft,h+.46,foyer?2:3)
    a.solid(s*(edge+shaft/2),-.774,shaft+.079,1.834,h+.79)
    a.solid(s*(w/2-shaft/2),-.824,shaft+.079,1.733,h+.46)
    const mid=s*(w+opening)/4
    const shanghvi=foyer&&s>0
    const passage=cross&&s>0
    const bottom=passage?cross.clear:0
    panel(brick,mid,(h+bottom)/2,-inset+.021,width,h-bottom,.41)
    if(shanghvi){
      const x=6*PLAN,z=offsetFor('ac02','Shanghvi Library')
      doors(a,x,.023,z,2.48,2.54,finishId.bookroom)
      casing(a,x,.023,z,2.48,2.54,timber)
      box(timber,x,fh-.219,-.84,3.99,.21,1.97)
      box(glow,x,fh-.34,-.41,3.42,.032,.093,.71)
      plaque(a,'SHANGHVI LIBRARY',x,fh-.119,.206,4.19,.56)
    }
    for(let i=0;i<count;i++){
      const x=s*(edge+shaft+bay*(i+.5))
      const low=x-bay/2,high=x+bay/2
      // A continuous brick dado under the glazing ends at each jamb.
      // The open link takes a full bay plus part of its two neighbours.
      const left=passage?cross.x-cross.width/2:x
      const right=passage?cross.x+cross.width/2:x
      const ranges=passage?[[low,Math.min(left,high)],[Math.max(right,low),high]]:[[low,high]]
      for(const [l,r] of ranges){
        if(r-l<.27)continue
        const cx=(l+r)/2,bw=r-l
        const hall=lecture&&i<2
        const room=shanghvi?finishId.bookroom:hall?finishId.tinted:finishId.lobby
        curtainWall(a,cx,.08,-inset+.069,bw,fh-.38,Math.max(1,Math.round(bw/1.89)),2,!hall,room)
        if(!shanghvi||Math.abs(cx-6*PLAN)>bay/2){
          box(hall?bronze:oxide,cx,.178,-inset+.124,bw,.356,.15,.71)
          panel(lintel,cx,.362,-inset+.207,bw,.054)
        }
        if(hall){
          panel(0x647977,cx,1.27,-inset+.13,bw,.091,.81)
          panel(0x647977,cx,1.177,-inset+.13,bw,.029,.73)
          panel(bronze,cx,3.128,-inset+.122,bw,.297)
          panel(glow,cx,3.041,-inset+.139,bw*.73,.048,.46)
        }
      }
      teachingBay(a,x,bay,fh,h-.81,inset,floors,s,foyer,lecture)
      const px=x+s*(bay/2-.083)
      const start=passage&&Math.abs(px-cross.x)<cross.width/2+.58?cross.clear:0
      box(brick,px,(h+start)/2,-.71,.587,h-start,1.62)
      if(!start){
        a.solid(px,-.71,.587,1.62,h)
        panel(oxide,px,.214,.109,.587,.428,.67)
        panel(lintel,px,.431,.112,.587,.046,.78)
      }
    }
    box(stone,mid,fh-.03,-.74,width,.19,1.45)
    box(foyer?brick:lecture?bronze:ivory,mid,fh-.19,-.316,width,.13,.94)
    box(ivory,mid,h-.61,-.54,width+.12,.35,2.39)
    box(oxide,mid,h-.28,-.74,width+.12,.29,1.61)
  }
  const z=offsetFor('ac02')
  curtainWall(a,0,.05,-inset+.042,opening,h-.45,Math.floor(opening/1.43),floors*2,true,finishId.lobby)
  doors(a,0,.14,z,2.43,2.48)
  casing(a,0,.14,z,2.43,2.48,foyer?timber:lecture?rain:bronze,.14)
  if(foyer){
    plaque(a,'AUDITORIUM',0,2.896,z+.345,2.73,.382)
    playbill(a,-opening*.3,1.76,z+.051)
  }
  if(label==='AC 02')plaque(a,'LECTURE ROOM 1',0,2.896,z+.345,2.91,.382)
  const base=fh+.69,top=h*.76
  for(const sign of [-1,1]){
    const side=opening/2-1.508,cx=sign*(opening/2-side/2)
    box(foyer?timber:bronze,cx,.197,z-.031,side,.394,.147)
    panel(lintel,cx,.412,z+.059,side,.047,.73)
    wallFin(a,foyer?timber:lecture?rain:bronze,sign*1.345,2.73,base,z-.092,z+.166,.12)
  }
  if(lecture){
    for(const sign of [-1,1]){
      const x=sign*opening*.35
      panel(lace,x,(base+top)/2,-.153,opening*.3,top-base,.94)
      wallFin(a,stone,sign*opening*.203,base,top,-1.37,.116,.193)
    }
    box(brick,0,(base+top)/2,-.83,opening*.40,.642,1.22)
    for(let j=-1;j<=1;j++)wallFin(a,bronze,j*opening*.117,base,top,-1.49,-.47,.139)
  }else if(foyer){
    for(const y of [base,base+fh]){
      panel(lace,0,y+.676,-.181,opening-.15,1.323,.89,0xe3a868,finishId.copper)
      box(lintel,0,y+1.36,-.203,opening,.091,.224)
      box(timber,0,y-.073,-.69,opening-.14,.189,1.47)
      panel(glow,0,y-.143,.062,opening*.86,.027,.48)
    }
  }else{
    for(let i=-1;i<=1;i++){
      panel(lace,i*opening/3,(top+base)/2,-.51,opening/3-.094,top-base,.81)
      box(lintel,i*opening/3,base,-.54,opening/3-.06,.15,.21)
    }
  }
  box(stone,0,top,-.51,opening,.22,inset+.67)
  railing(a,0,top+.13,-.12,opening)
  box(ivory,0,h-.43,-.51,opening,.31,inset+.69)
  box(foyer?timber:bronze,0,base-.18,-.74,opening,.23,inset+.49)
  box(glow,0,base-.34,-.52,opening-.67,.09,.12,.66)
  steps(a,3.77,1,inset+.29,.29)
  plaque(a,label||'AC 02',0,base-.22,.464,3.14,.86)
}

function dining(a,w,h,inset) {
  const {box}=a
  const floor=4.876,shaft=6.89
  const wing=w-shaft,mid=shaft/2
  const count=Math.round(wing/1.89)
  tower(a,-wing/2,-.27,shaft,h+1.45,4)
  a.solid(-wing/2,-.8,shaft+.08,1.79,h+1.45)
  const tables=wing*.31
  for(const sign of [-1,1]){
    const x=mid+sign*(wing-tables)/2
    curtainWall(a,x,.1,-inset+.036,tables,floor-.19,Math.round(count*.31),2,true,finishId.lobby)
    const width=wing/2-1.631+mid*sign
    box(timber,sign*(1.603+width/2),.336,-inset+.107,width,.647,.075,.88)
    a.panel(lintel,sign*(1.603+width/2),.663,-inset+.151,width,.041,.86)
  }
  curtainWall(a,mid,.1,-inset+.036,wing-2*tables,floor-.19,Math.round(count*.38),2,true,finishId.cafe)
  const door=offsetFor('dining')
  doors(a,0,.14,door,2.65,2.51,finishId.cafe)
  casing(a,0,.14,door,2.65,2.51,timber,.14)
  // A framed chalkboard with two sittings beside the serving windows.
  box(timber,-3.39,1.884,door+.025,1.536,1.896,.107)
  a.panel(0x26423b,-3.39,1.884,door+.086,1.398,1.758)
  for(let i=0;i<2;i++){
    const y=2.592-i*.81
    a.panel(0xffca7f,-3.579,y,door+.097,.733,.059)
    for(let j=0;j<4;j++){
      const width=.515+.121*((j*5+i)%4),line=y-.139-j*.133
      a.panel(stone,-3.9+width/2,line,door+.098,width,.025,.76)
      a.panel(stone,-2.882,line,door+.098,.127,.025,.76)
    }
  }
  box(lintel,-3.39,.969,door+.101,1.556,.071,.166)
  for(const sign of [-1,1])wallFin(a,bronze,-3.39+sign*.536,.643,3.219,door-.118,door-.012,.089)
  const cols=Math.round(wing/5.8)
  for(let i=0;i<=cols;i++){
    let x=mid-wing/2+.25+i*(wing-.5)/cols
    if(Math.abs(x)<2.25)x=Math.sign(x||1)*2.25
    box(stone,x,floor/2,-.46,.45,floor,.46)
    a.solid(x,-.46,.49,.51,floor)
    box(0x885039,x,.23,-.46,.49,.46,.51)
    box(glow,x,floor-.22,-.173,.24,.096,.11,.65)
  }
  box(brick,mid,floor+.29,-.65,wing,.66,inset+.52)
  box(ivory,mid,floor,-.65,wing+.056,.108,inset+.55)
  curtainWall(a,mid,floor+.62,-.94,wing-.44,h-floor-1.58,count,6,true)
  box(brick,w/2-.29,(h+floor)/2,-.71,.58,h-floor,1.57)
  for(let i=1;i<cols;i++){
    const x=mid-wing*.5+wing*i/cols
    wallFin(a,bronze,x,floor+.57,h-.83,-.93,-.315,.104)
    if([3,4,9,13,18,19].includes(i)){
      const bay=wing/cols,base=floor+.62
      a.panel(lace,x-bay/2,(h+base)/2-.43,-.372,bay-.155,h-base-.94,.91,0xd69968,finishId.copper)
    }
  }
  for(let j=1;j<3;j++){
    const y=floor+.62+(h-floor-1.58)*j/3
    box(0x4e3732,mid,y,-.731,wing-.63,.42,.57)
    box(0xa77752,mid,y-.207,-.662,wing-.64,.079,.59)
    for(let i=0;i<cols;i++){
      const x=mid+wing*((i+.5)/cols-.5)
      if(i%4!==3)a.panel(glow,x,y-.271,-.724,wing*.537/cols,.041,.29)
    }
  }
  box(brick,mid,h-.47,-.63,wing,.95,inset+.61)
  box(clay,mid,h-.04,-.59,wing+.18,.13,inset+.74)
  railing(a,mid,floor+.63,.061,wing-.82)
  steps(a,3.77,1,inset+.29,.29)
  box(timber,0,floor-.177,-.11,8.263,.204,3.19)
  box(0xb17b4a,0,floor-.097,1.481,8.382,.137,.132)
  for(const x of [-2.69,0,2.69])box(glow,x,floor-.297,.93,1.49,.038,.123,.61)
  plaque(a,'DINING HALL',0,floor+.28,1.497,6.71,.87)
}

// Terracotta troughs sit on the slab or the sill. Split leaf fans and a
// trailing stem break up the straight rail without a second material.
function leafyBox(a,x,y,z,seed) {
  const {box,quad,panel}=a, rng=random(137+seed*113)
  box(0xa95134,x,y+.16,z,1.25,.32,.41)
  panel(0xed9c65,x,y+.29,z+.219,1.31,.091)
  for(let i=0;i<11;i++){
    const u=x+(rng()-.5)*.94,v=y+.28,r=.23+rng()*.47
    const dx=(rng()-.5)*.77,dy=i<9?r:-r*.96
    const tip=[u+dx,v+dy,z+.32+rng()*.19]
    const mid=[u+dx*.57,v+dy*.69+.065,z+.37]
    const leaf=[[u,v,z+.22],[mid[0]+.095,mid[1],mid[2]],tip,[mid[0]-.11,mid[1],mid[2]]]
    quad([0x5c933e,0x8eae4a,0x437749][i%3],...(dy<0?leaf.reverse():leaf),[.49,.84,1.24,.68])
  }
}

// A folding rack just behind the balcony rail. Unequal folds and hems
// let the cloth catch the low sun, even on the shaded side of a court.
function dryingRack({panel,quad},x,y,seed){
  for(const s of [-1,1])panel(rain,x+s*1.07,y+.89,-.48,.05,1.78)
  panel(stone,x,y+1.78,-.48,2.32,.048)
  for(let i=0;i<2;i++){
    const color=[0x548c98,0xeacfa7,0xe09950,0xa74f46,0x536d94][(i+seed)%5]
    const u=x-.94+i*1.02,t=y+1.81,b=t-.82-((seed+i)%3)*.19
    for(let k=0;k<3;k++){
      const l=u+k*.265,r=l+.265
      quad(color,[l,b+.061*(k%2),-.38-(k%2)*.063],[r,b+.061*((k+1)%2),-.38-((k+1)%2)*.063],
        [r,t,-.427],[l,t,-.427],k===1?[.44,.7,.93,.68]:[.84,.69,1.04,1.31])
    }
    panel(ivory,u+.401,b+.15,-.339,.79,.044,.78)
  }
}

// Joint lintel, two narrow lights and a projecting grey drip. RH 5's
// pool elevation has a wider strip of brick between individual openings.
function hallWindows(a,x,y,z,bay,fh,seed,pool=false){
  const {panel,quad}=a
  const ph=fh*.54,pw=bay*(pool?.184:.203)
  for(const side of [-1,1]){
    const u=x+side*bay*(pool?.221:.159)
    panel(dark,u,y,z+.024,pw+.133,ph+.143)
    glazing(a,u,y,z+.042,pw,ph,seed+side)
    panel(metal,u,y+.225*ph,z+.062,pw,.064)
    for(const s of [-1,1]){
      const l=u+s*(pw/2+.048),r=l+s*.071,b=y-ph/2,t=y+ph/2
      const reveal=[[l,b,z+.03],[r,b,z+.19],[r,t,z+.19],[l,t,z+.03]]
      quad(oxide,...(s>0?reveal:reveal.reverse()),[.31,.93,.77,.26])
    }
    if(pool)panel(0xa49182,u,y-ph/2-.062,z+.23,pw+.28,.102)
  }
  if(pool)return
  const l=x-bay*.307,r=x+bay*.307,t=y+ph/2+.055,b=y-ph/2-.03
  panel(0xb69a83,x,b-.05,z+.22,r-l,.101)
  panel(rust,x,t+.045,z+.29,r-l,.124)
  for(const [v,u] of [[b-.1,.22],[t-.015,.29]]){
    quad(bronze,[l,v,z],[r,v,z],[r,v,z+u],[l,v,z+u],.58)
  }
}

function hallBalconies(a,x,bay,fh,floors,h,inset,seed){
  const {box,panel}=a
  for(const s of [-1,1])box(brick,x+s*(bay/2-.13),(h+fh)/2,-.81,.283,h-fh,1.67)
  for(let j=1;j<floors;j++){
    const y=j*fh
    curtainWall(a,x,y+.18,-inset+.06,bay-.29,fh-.38,3,2)
    box(stone,x,y+.02,-.78,bay-.23,.241,1.94)
    railing(a,x,y+.14,.046,bay-.24)
    const side=(seed+j)%2?1:-1
    if((seed+j)%3!==1)dryingRack(a,x+side*bay*.166,y+.14,seed+j)
    if((seed+j)%4===1)leafyBox(a,x-side*bay*.238,y+.14,-.24,seed*j)
    panel(0x514044,x,y-.113,.184,bay-.25,.061)
  }
}

// Keep the steel balcony trim continuous across adjacent apartments.
// The lower block has long pale beams, the high rise deeper brick bays.
function facultyGallery(a,x,bay,fh,floors,h,inset,i,count,tall){
  const {box,panel}=a
  box(brick,x-bay/2+.04,(h+fh)/2,-.81,tall?.76:.91,h-fh,1.79)
  const span=bay-(tall?.71:.86)
  if(tall?i%4===3:i===0||i===count-1){
    box(brick,x,(h+fh)/2,-.93,bay-.07,h-fh,1.51)
    for(let j=1;j<floors;j++)hallWindows(a,x,(j+.52)*fh,-.175,bay,fh,i*31+j)
    return
  }
  for(let j=1;j<floors;j++){
    const y=j*fh,lit=(i*3+7*j)%11===2
    curtainWall(a,x,y+.26,-inset+.068,span+.51,fh-.39,3,2,lit)
    // Partial side walls shelter a table or a planted corner.
    const side=(i+Number(tall))%2?1:-1
    panel(tall?brick:lintel,x+side*span*.366,y+fh/2,-1.53,span*.32,fh,.72)
    box(stone,x,y,-.78,span,.438,1.84)
    panel(0x816455,x,y-.24,.133,span,.054,.76)
    panel(tall?0x5e7a85:0x88a09a,x,y+.78,.039,span,1.13,[.59,.78,1,1.37])
    for(const s of [-1,1])panel(metal,x+s*span/6,y+.78,.061,.047,1.13)
    panel(lintel,x,y+1.36,.084,span,.058)
    if(lit||(j===1&&i===4))leafyBox(a,x+side*span*.245,y+1.36,-.071,i*17+j)
  }
}

// On the approach from the Atrium the long upper gallery runs between
// two pale screens. The smaller slots frame shaded landings at the ends.
function adminGallery(a,mid,width,count,fh,h,floors,inset) {
  const {panel,box}=a, bay=width/count
  for(let j=1;j<floors;j++){
    const y=j*fh
    curtainWall(a,mid,y+.14,-inset+.061,width-.24,fh-.32,count*3,2,j===floors-1)
    box(stone,mid,y,-.83,width+.069,.236,1.82)
    box(brick,mid,y+.48,-.58,width,.86,.51,.84)
    panel(0xd6c0a2,mid,y+.945,-.301,width,.107)
  }
  const high=h-.78
  for(let i=0;i<count;i++){
    const x=mid+(i+.5-count*.5)*bay
    const full=i<3||i>=count-3
    box(brick,x-bay*.5,(h+fh)/2,-.78,full?.67:.482,h-fh,1.84)
    if(full){
      panel(lace,x,(high+fh)/2,-.17,bay-.492,high-fh)
      box(lintel,x,fh+.129,-.133,bay-.42,.23,.38)
    }else{
      const y=(floors-1)*fh
      panel(lace,x,y+.73,-.264,bay-.46,1.14,.81)
      panel(stone,x,y+1.31,-.241,bay-.46,.08)
      panel(0x704035,x,y-.175,-.035,bay-.48,.092)
      box(glow,x,y-.18,-1.02,bay*.47,.05,.12,.48)
      for(let j=1;j<floors-1;j++)railing(a,x,j*fh+.55,-.282,bay-.43)
    }
  }
  box(ivory,mid,h-.71,-.8,width+.29,.235,2.14)
}
// A narrow view beside each entrance. Keep the whole scene in the
// glazing rebate, behind the existing collision plane at the doors.
function lobbyBay(a,x,w,inset,label){
  const z=-inset+.099,unit=w/3
  const point=(u,v,k)=>[x+u*unit,v,z+.007*k]
  const panel=(p,u,v,k,width,height,value=1,tint)=>
    a.panel(p,...point(u,v,k),width*unit,height,value,tint)
  const strip=(p,k,l,r,b1,b2,t1,t2,value=1)=>
    a.quad(p,point(l,b1,k),point(r,b2,k),point(r,t2,k),point(l,t1,k),value)
  const wash=[.41,.56,1,.78]
  const open=label==='Admin'||label==='RH 2'||label==='FH 1'
  if(!open){
    panel(metal,0,1.77,0,3.1,3.47)
    panel(timber,0,1.79,1,3,3.32,wash)
    panel(0x533630,0,.31,1.5,3,.49,[.71,.41,1,1.41])
  }
  if(label==='RH 1'){
    panel(0x284746,0,1.97,2,2.62,2.09)
    const papers=[ivory,0xe7a13d,0x5895af,0xb94f32,0xffe4b1,0xd4ab83]
    for(let i=0;i<papers.length;i++){
      const u=(i%3-1)*.79+.059*Math.sin(i*3),v=i<3?2.42:1.49
      const dy=.047*Math.cos(i)
      strip(papers[i],3,u-.311,u+.311,v-.39-dy,v-.39+dy,v+.39-dy,v+.39+dy,[.72,.94,1.03,.82])
      panel(bronze,u,v+.31,4,.07,.061)
      panel(i%2?ivory:metal,u,v+.077,4,.44,.19,.78)
      for(let j=0;j<2;j++)panel(dark,u-.03,v-.141-j*.091,4,j?.24:.36,.027)
    }
  }else if(label==='RH 3'||label==='RH 2'){
    // Turquoise common-room sofas seen from the rear. In RH 3 a
    // sunset on the wall screen picks up the evening light outside.
    if(label==='RH 3'){
      panel(0x191b29,0,2.24,2,2.63,1.57)
      panel(glow,0,2.24,3,2.46,1.3,[.97,1.2,.42,.32],0xffb581)
      const ridge=[1.98,2.24,2.03,2.18,1.84,2.14,2.26]
      for(let i=0;i<6;i++){
        const u=-1.23+.41*i
        strip(0x564256,4,u,u+.41,1.59,1.59,ridge[i],ridge[i+1],wash)
      }
      panel(0x233a48,0,1.68,5,2.46,.18)
      const sun=t=>point(.43+Math.cos(t)*.134,2.38+Math.sin(t)*.134,4)
      for(let i=0;i<8;i++){
        const t=i*Math.PI/4
        a.quad(glow,point(.43,2.38,4),sun(t),sun(t+Math.PI/8),sun(t+Math.PI/4),1,0xfff6b9)
      }
      for(let i=0;i<4;i++)panel(glow,.46+Math.sin(i*7)*.046,1.633+i*.033,6,.064+i*.04,.013,.57,0xffb469)
    }
    for(const s of [-1,1]){
      panel(bronze,s*1.05,.39,4,.062,.55)
      panel(0x397787,s*.712,.89,5,1.39,.73,[.31,.47,1.1,1.4])
      strip(0x538c94,6,s*.712-.691,s*.712+.691,1.253,1.253,1.32,1.32,[.59,.86,1.27,1.05])
      panel(0x223f48,s*.712,.688,6,1.345,.045)
      panel(0xb8a487,s*1.221,.386,6,.091,.413)
      panel(0x74c6ca,s*.712,1.334,7,1.36,.042)
    }
    panel(dark,0,.567,7,2.77,.082)
    if(label==='RH 2'){
      // A shawl left over one seat back, its two striped ends askew.
      strip(0xa14734,8,.29,.93,.77,.71,1.424,1.378,[.84,.62,1.09,1.26])
      strip(0xce6f42,9,.29,.54,.59,.631,1.424,1.41,wash)
      for(const y of [.68,.731])strip(stone,10,.29,.54,y,y+.041,y+.031,y+.072)
      for(const y of [.83,.883])strip(stone,10,.54,.93,y,y-.04,y+.028,y-.012)
    }
  }else if(label==='RH 4'){
    panel(0xc4ab8b,0,1.75,2,3,3.29,wash)
    for(const side of [-1,1]){
      const u=side*.766
      panel(0x513d39,u,1.59,3,1.35,2.92)
      for(const s of [-1,1]){
        const v=u+s*.291
        panel(0x9b978e,v,1.54,4,.56,2.75,[.5,.94,1.24,.72])
        strip(0x737b7a,5,v-.28,v+.28,1.2+s*.132,1.5+s*.132,1.56+s*.132,1.86+s*.132,.84)
        strip(side===1?glow:lintel,6,u+Math.min(0,s*.094),u+Math.max(0,s*.094),
          3.12-side*s*.042,3.12+side*s*.042,3.168-side*s*.042,3.168+side*s*.042,.63)
      }
      panel(lintel,u,.16,6,1.22,.059)
    }
    panel(metal,0,1.58,5,.144,.4)
    panel(glow,0,1.65,6,.06,.06,.71)
  }else if(label==='RH 5'){
    // Two loose canvas bags cinch at the neck above a pile of linen.
    for(let i=0;i<2;i++){
      const u=i?.49:-.51,b=.95,t=i?2.47:2.15
      const cloth=i?0x59848c:0xd2a674
      for(let j=0;j<5;j++){
        const edge=k=>{
          const s=(k-2.5)/2.5
          return [point(u+.432*s,b+.16*s*s,3),point(u+.476*s,t-.55-.053*s,3),
            point(u+.108*s,t-.061,3),point(u+.195*s,t+.163+.068*Math.sin(k*7),3)]
        }
        const l=edge(j),r=edge(j+1),v=[.46,1.09,.74,1.25,.76,.47]
        for(let k=0;k<3;k++)a.quad(cloth,l[k],r[k],r[k+1],l[k+1],[v[j]*.69,v[j+1]*.78,v[j+1],v[j]])
      }
      panel(ivory,u,t-.048,4,.282,.046)
      strip(stone,5,u+.063,u+.108,t-.387,t-.42,t-.068,t-.067)
      strip(ivory,6,u-.036,u+.163,t-.633,t-.591,t-.368,t-.326)
      panel(oxide,u+.03,t-.436,7,.078,.034)
    }
    panel(0x6d3927,0,.87,6,3,.21)
    panel(0xc69263,0,.942,7,3,.066)
    for(let j=0;j<3;j++){
      const v=.57-j*.14,u=.46-.08*(j%2)
      panel([ivory,0x92372c,0xd69163][j],u,v,3,1.16,.14,wash)
      panel(stone,u-.246,v,4,.038,.14,.76)
    }
  }else if(label==='FH 1'){
    panel(stone,0,.604,3,1.22,.87,[.53,.82,1.21,.81])
    panel(clay,0,.15,4,1.37,.119)
    for(let i=0;i<11;i++){
      const u=.96*Math.sin(i*2.4),t=1.7+1.08*Math.abs(Math.cos(i*2.4)),k=3+i*.54
      a.quad(i%3?0x579047:0x91ad5d,point(u*.325,1.04,k),point(u*.8+.11,t-.33,k),
        point(u,t,k),point(u*.8-.11,t-.33,k),[.23,.61,1.17,.81])
    }
  }else if(label==='FH 2'){
    for(let i=0;i<4;i++)for(let j=0;j<4;j++){
      const u=(i-1.5)*.606,v=1.14+j*.453
      panel(0x76534b,u,v,2,.578,.427,wash)
      panel(metal,u,v+.071,3,.374,.049)
      if((i+3*j)%5===3)strip(stone,4,u-.144,u+.142,v+.081,v+.081,v+.211,v+.176)
    }
  }else{
    panel(0x834735,0,.84,4,3,1.4,wash)
    for(let i=-7;i<=7;i++)panel(0x512d28,i*.19,.86,5,.047,1.31)
    panel(ivory,0,1.582,6,3,.126)
    panel(metal,.39,1.913,4,.104,.687)
    panel(0x2c3741,.39,2.24,5,1.18,.67,wash)
    for(let i=0;i<3;i++)panel(i%2?stone:clay,-.819+i*.057,1.718+i*.098,5,.69,.092)
  }
  if(open)return
  // A return on each jamb catches the window light. The narrow metal
  // frame sits in front of the backing and below the glazed transom.
  for(const s of [-1,1]){
    const u=s*1.503
    strip(0x684b45,8,Math.min(u,u*.928),Math.max(u,u*.928),.183,.183,3.22,3.22,s<0?[.71,.26,.22,.57]:[.28,1.17,.89,.33])
    a.box(0x43424a,...point(u,1.78,8),.066,3.396,.046)
  }
  panel(bronze,0,3.291,8,2.99,.185)
  if(label!=='RH 4')panel(glow,0,3.206,9,1.96,.047,.55)
  panel(0xb6ad9b,0,.115,8,3.02,.089)
}

function entryMat({quad},faculty,admin){
  function band(color,x,y,z,w,d,value){
    const l=x-w/2,r=x+w/2
    quad(color,[l,y,z+d],[r,y,z+d],[r,y,z],[l,y,z],value)
  }
  band(0xb79e8c,0,.014,-1.56,4.26,1.93,[.58,.85,1.13,.89])
  band(0x68504a,0,.019,-1.47,3.53,1.59)
  band(admin?0x975739:faculty?0x89725d:0x49605a,0,.025,-1.36,3.36,1.37,[.65,1.26,.79,.51])
  for(let i=-8;i<=8;i++)band(0xd1b383,i*.187,.029,-1.31,.026,1.27,i%3?.41:.54)
  band(0xd7b894,0,.032,-1.524,3.12,.067)
}

function residence(a,w,h,inset,floors,label='RH') {
  const {box,panel}=a
  const faculty=label.startsWith('FH'),admin=label==='Admin',pool=label==='RH 5'
  const labelText=admin?'ADMINISTRATION':label.replace('FH','FACULTY HOUSING').replace('RH','RESIDENCE HALL')
  const shaft=Math.min(w*.22,10.11),wing=w-shaft
  const count=Math.max(3,Math.round(wing/(faculty?6.85:5.49)))
  const bay=wing/count,fh=(h-.56)/floors,mid=-shaft/2
  const hall=Number(label.slice(-1))||0
  // Number bays from the north end as seen from the court. Open the
  // shared rooms in short runs rather than lighting the entire arcade.
  const terraces={'RH 1':[2],'RH 3':[3,8],'RH 4':[7],'RH 5':[0]}
  const common={'RH 1':[3,4],'RH 2':[9],'RH 3':[7,8],'RH 4':[4],'RH 5':[6],'FH 1':[4]}
  panel(brick,mid,h/2,-inset+.022,wing,h,.61)
  panel(bronze,mid,.218,-inset+.094,wing-.06,.314)
  panel(lintel,mid,.347,-inset+.107,wing-.08,.062)
  for(let i=0;i<=count;i++){
    const x=-w/2+bay*i
    if(Math.abs(x)>2.11){
      const pw=faculty?1.19:.41
      box(faculty?brick:stone,x+.03,fh/2,-.71,pw,fh,1.43)
      a.solid(x+.03,-.71,pw,1.43,fh)
      panel(faculty?oxide:0x9c705b,x+.03,.214,.018,pw,.428,[.56,.71,.94,1])
      panel(lintel,x+.03,.461,.023,pw,.061)
    }
    if(i===count)continue
    const cx=x+bay/2
    const open=admin?i>1&&i<count-2:common[label]?.includes(i)
    curtainWall(a,cx,.14,-inset+.056,bay-.012,fh-.35,3,2,open,open?finishId.lobby:finishId.tinted)
    if(admin)continue
    if(faculty){
      facultyGallery(a,cx,bay,fh,floors,h,inset,i,count,hall===2)
      continue
    }
    // Face the open court. The solid paired windows of RH 2 remain
    // uninterrupted in the view from the path beside Miso.
    if(terraces[label]?.includes(i)){
      hallBalconies(a,cx,bay,fh,floors,h,inset,hall+i)
    }else if(hall===4&&i===4){
      curtainWall(a,cx,fh,-inset+.067,bay,h-fh-.42,3,(floors-1)*2,true)
      for(const s of [-1,1]){
        box(brick,cx+s*bay*.411,(h+fh)/2,-.831,bay*.195,h-fh,1.76)
        box(0xb49479,cx+s*.712,(h+fh)/2,-.314,.165,h-fh-.64,.407)
      }
      for(let j=1;j<floors;j++){
        box(stone,cx,j*fh+.03,-.84,bay-.53,.32,1.65)
        panel(glow,cx,j*fh+.214,-.045,bay*.54,.074,.47)
        panel(0x302f39,cx,j*fh+.61,-.34,bay-.92,.61)
        panel(0xba9780,cx,j*fh+.89,-.318,bay-.92,.061)
      }
    }else{
      // The pool-side hall has single lights above double-height glazing.
      if(pool){
        curtainWall(a,cx,fh,-inset+.061,bay-.014,fh,3,2)
        box(brick,x+.11,fh*1.5,-.787,.41,fh,1.51)
        panel(stone,cx,2*fh-.12,-.21,bay,.243)
      }
      const start=pool?2:1,bottom=start*fh
      box(brick,cx,(h+bottom)/2,-.96,bay,h-bottom,1.37)
      for(let j=start;j<floors;j++){
        hallWindows(a,cx,(j+.512)*fh,-.275,bay,fh,i+3*j+hall*5,pool)
        if(j>start&&(!pool||j===4))panel(pool?stone:rust,cx,j*fh,-.249,bay,.109)
      }
    }
  }
  if(admin)adminGallery(a,mid,wing,count,fh,h,floors,inset)
  box(brick,mid,h-.41,-.71,wing+.033,.85,1.81)
  box(faculty?stone:oxide,mid,h-.86,-.64,wing+.158,.17,1.96)
  box(faculty?stone:oxide,mid,fh-.013,-.58,wing+.092,.5,1.48)
  box(faculty?lintel:ivory,mid,fh-.30,-.58,wing+.149,.106,1.61)

  const left=label==='RH 1'||label==='RH 4'||label==='FH 1'
  const station=admin?5.87:faculty?3.14:pool?4.08:3.49
  lobbyBay(a,left?-station:station,faculty?2.33:pool?4.22:3.07,inset,label)
  const room=label==='FH 2'?finishId.bookroom:label==='RH 2'||pool?finishId.tinted:finishId.lobby
  const door=offsetFor('residence')
  doors(a,0,.069,door,2.95,Math.min(3.43,fh-.86),room)
  box(bronze,0,.049,door,3.11,.094,.18)
  for(const s of [-1,1]){
    panel(0xb6ac97,s*.742,.246,door+.153,1.319,.107,[.49,.79,1.31,1])
    panel(0xd8c493,s*.742,.318,door+.155,1.319,.027)
    if(admin||faculty)panel(0xe0d7c6,s*.733,2.019,door+.137,1.335,.037,.81)
  }
  entryMat(a,faculty,admin)
  box(timber,0,fh-.46,-.765,admin?6.51:5.57,.168,2.281,1.23)
  for(const s of [-1,1]){
    box(glow,s*1.36,fh-.555,.225,1.76,.041,.08,.67)
    lantern(a,s*1.743,2.63,-inset+.17)
  }
  if(admin)plaque(a,labelText,0,fh+.024,.27,6.36,.79)
  else if(faculty)plaque(a,labelText,0,fh-.015,.276,5.93,.652)
  else a.text(labelText,0,fh-.019,.213,8.66,.668)
  a.solid(wing/2,-.82,shaft,1.95,h)
  if(admin) {
    tower(a,wing/2,-.31,shaft,h+1.94,5)
  }else{
    box(brick,wing/2,(h+1.11)/2,-1.34,shaft,h+1.11,2.34)
    panel(lace,wing/2,h/2,.055,shaft-.63,h-.81,[.78,.85,.94,.87])
    for(let j=1;j<floors;j++)panel(lintel,wing/2,j*fh,.073,shaft-.35,.078)
    for(const s of [-1,1])box(faculty?brick:stone,wing/2+s*(shaft-.31)*.5,h/2,-.14,.32,h,.61)
    box(oxide,wing/2,h+1.11,-1.34,shaft+.1,.13,2.43)
  }
}


// The east return of AC 02 meets the main building on its west edge.
// Carry its ivory screens around the two exposed corners. Narrow slots
// give a view all the way back to the framed gallery glazing.
function academicReturn(a,w,d,h,floors) {
  const {box,face,panel}=a,fh=(h-.69)/floors
  box(brick,-.522,(h+fh)/2-.37,0,w-1.156,h-fh-.49,d-2.2,.62)
  box(brick,0,fh/2,0,w,fh,d)
  box(oxide,0,.122,0,w+.037,.244,d+.037)
  box(brick,0,h-.211,0,w+.083,.515,d+.082)
  box(ivory,0,h-.57,0,w+.46,.189,d+.46)
  for(const side of [0,1,2]){
    const span=side===1?d:w,n=Math.round(span/5.87)
    const bay=(span-2.16)/n
    face(side,(side===1?w:d)/2)
    const high=h-.61
    for(let i=0;i<n;i++){
      const x=(i+.5-n/2)*bay,slot=x+(i%2?-.34:.34),gap=1.42
      curtainWall(a,x,.27,.025,bay-.45,fh-.55,3,2,true,i===0||i===n-1?finishId.tinted:finishId.lobby)
      curtainWall(a,slot,fh,-1.034,gap+.51,high-fh,1,(floors-1)*2)
      for(let j=1;j<floors;j++){
        const y=j*fh
        panel(0x4b4646,slot,y+.16,-.50,gap+.14,.27)
        railing(a,slot,y+.18,-.43,gap+.12)
      }
      for(const s of [-1,1]){
        const edge=slot+s*gap/2,end=x+s*(bay/2-.17)
        panel(lace,(edge+end)/2,(fh+high)/2,-.091,Math.abs(end-edge),high-fh)
        box(stone,edge,(fh+high)/2,-.24,.106,high-fh,.421)
      }
      panel(lace,slot,fh+.31,-.091,gap,.62)
      panel(lace,slot,high-.45,-.091,gap,.9)
      if(i<n-1)box(brick,x+bay/2,h/2,-.543,.52,h,1.23)
    }
    for(const s of [-1,1]){
      const u=s*(span/2-.54)
      if(side===1)box(brick,u,h/2,-.51,1.16,h,1.113)
      else box(brick,u,h/2,-.613,1.09,h,1.28)
    }
    box(stone,0,fh-.033,-.19,span+.123,.243,.994)
    panel(oxide,0,.315,.061,span-.23,.18)
  }
}

// At the short ends, the west path sees a screened stair between two
// window stacks. Keep both ends flush where the handed wings abut a hall.
function returnStair(a,d,h,fh,levels){
  const {box,panel}=a,span=d*.287
  curtainWall(a,0,.264,.024,d-.91,fh-.467,8,2,false,finishId.tinted)
  panel(lace,0,(h+fh)/2-.19,.074,span,h-fh-.39,[.71,.87,1,.84])
  for(const s of [-1,1]){
    const u=s*d*.294
    box(brick,s*(span/2+.111),(h+fh)/2,.077,.28,h-fh,.43)
    panel(stone,s*(span/2+.111),fh/2,.071,.291,fh)
    for(let j=1;j<levels;j++){
      const v=(j+.49)*fh
      panel(bronze,u,v,.018,1.61,fh*.56)
      glazing(a,u,v,.034,1.45,fh*.529,j*3+s)
      panel(metal,u,v+fh*.106,.052,1.46,.059)
      panel(rust,u,v-fh*.282,.102,1.78,.136)
    }
  }
  box(oxide,0,fh,.04,d+.042,.217,.332)
  box(stone,0,fh-.154,.054,d+.041,.087,.356)
  box(oxide,0,h-.21,.086,span+.93,.147,.513)
}

function courtyardWing(a,w,d,h,floors,label='') {
  const {face,box,panel}=a
  face(0)
  if(label==='AC 02')return academicReturn(a,w,d,h,floors)
  const bays=Math.max(3,Math.round(w/5.31)),bw=w/bays
  // Residential storeys have a lower pitch than the academic return.
  const levels=Math.max(3,Math.round((h-.56)/4.78)),fh=(h-.56)/levels
  const inset=1.34
  box(brick,0,h/2,-inset/2,w,h,d-inset)
  box(oxide,0,.133,0,w-.024,.266,d+.052)
  box(brick,0,h+.004,0,w+.016,.545,d+.062)
  box(oxide,0,h+.31,0,w+.081,.081,d+.154)
  for(const side of [0,2]){
    face(side,d/2)
    if(!side)box(brick,0,fh/2,-inset/2,w,fh,inset)
    for(let i=0;i<bays;i++){
      const cx=(i+.5-bays/2)*bw
      curtainWall(a,cx,.23,.036,bw-.21,fh-.55,3,2,false,finishId.tinted)
      if(i<bays-1)panel(stone,cx+bw/2,fh/2,.072,.183,fh,.81)
      if(!side&&i===1){
        hallBalconies(a,cx,bw,fh,levels,h,inset,levels+1)
        continue
      }
      if(!side)box(brick,cx,(h+fh)/2,-inset/2,bw,h-fh,inset)
      for(let j=1;j<levels;j++)hallWindows(a,cx,(j+.512)*fh,0,bw,fh,j*13+i+side)
    }
    box(oxide,0,fh,.058,w-.032,.18,.28)
    box(lintel,0,fh-.134,.072,w-.055,.081,.307)
  }
  for(const side of [1,3]){
    face(side,w/2)
    returnStair(a,d,h,fh,levels)
  }
}

// Three cups on a shelf fixed between the flutes at the sports entrance.
function trophies(a,x) {
  const {box,panel,quad}=a
  box(0x324846,x,1.922,.108,2.286,1.733,.173)
  panel(0x425355,x,1.922,.205,2.16,1.588,[.41,.47,.93,1.19])
  box(bronze,x,1.206,.239,2.217,.111,.273)
  box(0x6b4530,x,2.771,.194,2.355,.088,.321)
  box(glow,x,2.685,.249,2.028,.042,.087,.36)
  for(const s of [-1,1])wallFin(a,bronze,x+s*1.092,1.216,2.738,.136,.347,.069)
  for(let i=-1;i<=1;i++){
    const cx=x+.693*i,scale=i?.76:1
    const p=(u,v,z=.259)=>[cx+scale*u,1.251+scale*v,z]
    const gold=i<0?0xc5c5aa:0xe5ae5c
    box(0x7b4834,cx,1.33,.269,.42,.149,.172)
    panel(lintel,cx,1.34,.362,.236,.054)
    wallFin(a,gold,cx,1.396,1.282+.624*scale,.231,.289,.067)
    const edge=[-1,-.51,.12,.57,1],shade=[.53,.99,1.58,.73,.39]
    const bowl=(i,v)=>p(edge[i]*(v-0.19)*.225,v,.26+.072*(1-edge[i]**2))
    for(let k=0;k<4;k++)quad(gold,bowl(k,.618),bowl(k+1,.618),bowl(k+1,1.116),bowl(k,1.116),
      [shade[k]*.63,shade[k+1]*.63,shade[k+1],shade[k]])
    box(0xffdfa1,cx,1.25+1.114*scale,.273,.47*scale,.047,.158)
    for(const s of [-1,1]){
      const handle=[p(s*.137,.721),p(s*.216,.794),p(s*.309,1.043),p(s*.185,1.035)]
      quad(gold,...(s>0?handle:handle.reverse()))
      const opening=[p(s*.167,.813,.265),p(s*.195,.852,.265),p(s*.262,.994,.265),p(s*.184,.989,.265)]
      quad(0x354342,...(s>0?opening:opening.reverse()))
    }
  }
}

function sports(a,w,h,inset) {
  const {box,panel}=a
  const span=18.66,wing=(w-span)/2
  box(ivory,0,h*.5,-.76,span,h,1.19)
  curtainWall(a,0,.22,-.089,span*.43,h-.6,6,8,true,finishId.lobby)
  doors(a,0,.28,offsetFor('sports'),2.45,2.43)
  casing(a,0,.28,offsetFor('sports'),2.45,2.43,rain)
  trophies(a,-6.38)
  for(const s of [-1,1]){
    const x=s*(w+span)/4
    box(brick,x,h*.5,-.96,wing,h,1.26)
    curtainWall(a,x,.91,-.305,wing-1.1,2.4,Math.round(wing/1.36),2)
    box(stone,x,3.33,-.18,wing-.85,.16,.53)
    const n=Math.ceil(wing/.678)
    // High clerestories sit behind the fins. Group the projecting
    // terracotta blades in pairs to turn the light across the wall.
    curtainWall(a,x,h-4.332,-.282,wing-.21,3.945,Math.round(wing/2.13),1)
    box(oxide,x,h-4.322,-.119,wing,.172,.442)
    box(rain,x,3.856,-.136,wing-.116,.248,.546)
    for(let i=0;i<n;i++){
      const cx=x-wing/2+(i+.5)*wing/n,deep=i%8<2
      wallFin(a,deep?clay:oxide,cx,3.967,h-.096,-.297,deep?.173:.044,deep?.16:.119)
    }
    for(let i=0;i<=9;i++)wallFin(a,0xd8d0b7,s*span*(.22+i*.03),0,h,-.162,.04,.071)
    panel(glow,x,3.21,.11,wing-.98,.04,.57)
    box(0xae8562,s*span*.36,.178,-.06,span*.274,.356,.287)
    box(lintel,s*span*.36,.362,-.032,span*.274+.037,.044,.291)
  }
  for(let i=2;i<4;i++){
    const y=.22+(h-.6)*i/4
    box(rain,0,y,-.038,span*.43,.139,.233)
  }
  box(rain,0,3.72,.31,span*.84,.86,1.42)
  box(lintel,0,4.18,.379,span*.849,.083,1.426)
  box(timber,0,3.275,.42,span*.56,.079,1.156)
  for(const x of [-3,0,3])downlight(a,x,3.226,.683)
  a.text('SPORTS COMPLEX',0,3.76,1.038,8.64,.73)
  box(0x607675,0,h,-.4,w+.7,.17,inset+1.17)
  steps(a,span*.49,2,.7,.4)
}

// Secondary elevations stay within the existing plinth. Vary the ground
// bays by use so that the path around a block is as legible as its front.
function serviceBay(a,x,w,clear,room,vent){
  const {panel,box}=a
  if(vent){
    const width=Math.min(2.17,w*.64)
    panel(bronze,x,.969,.031,width+.16,.75)
    panel(metal,x,.98,.048,width,.61,.48)
    for(let i=0;i<5;i++)panel(rain,x,.757+i*.115,.073,width-.037,.074,[.39,.39,1,1])
    panel(lintel,x,1.366,.09,width+.2,.066)
  }else{
    const width=Math.min(3.25,w*.68)
    curtainWall(a,x,1.22,.072,width,Math.min(2.39,clear-1.46),2,2,false,room)
    box(stone,x,1.17,.072,width+.26,.11,.18)
    panel(oxide,x,.99,.018,width+.18,.21,[1,1,.31,.31])
  }
}

// The campus facilities guide locates an ATM behind RH 2. Keep the
// face flush with the real collision boundary, with no false open door.
function cashMachine(a,x,w){
  const {box,panel,text}=a
  const width=Math.min(3.25,w-.1)
  panel(bronze,x,1.97,.052,width+.2,3.36)
  panel(0x324e54,x,1.94,.067,width,3.27)
  panel(0x203140,x,1.65,.085,1.86,2.61)
  panel(0xb0aa9b,x,1.58,.10,1.51,2.43,[.5,.5,.95,.95])
  panel(metal,x,2.05,.116,1.23,.92)
  panel(0x8ac7c9,x-.1,2.11,.123,.79,.54,[.61,.61,.97,.97])
  for(let i=-1;i<=1;i++)panel(ivory,x+.438,2.11+i*.15,.128,.18,.055)
  panel(dark,x,1.16,.127,.84,.18)
  panel(0x74ceb8,x,1.2,.136,.65,.035)
  box(rain,x,1.51,.137,1.57,.096,.16)
  for(let i=0;i<5;i++)panel(rain,x,.54+i*.064,.112,.93,.024)
  box(0x17344a,x,3.28,.119,width+.1,.59,.16)
  text('ATM',x,3.28,.21,1.3,.53)
  box(stone,x,3.69,.21,width+.34,.138,.57)
  panel(glow,x,2.973,.142,1.83,.03,.74)
}

function endWalls(a,w,d,h,inset,floors,kind,cross,label) {
  const {face,box,panel}=a
  const fh=(h-.53)/floors
  for(const side of [1,3]){
    face(side,w/2)
    const sign=side===1?1:-1
    const x=sign*inset/2
    const slot=Math.min(3.81,d*.14)
    const groundRoom=kind==='library'?finishId.stacks:kind==='dining'?finishId.cafe:
      kind==='residence'?finishId.tinted:finishId.lobby
    curtainWall(a,x,.57,.089,slot,h-1.56,2,floors*2,false,groundRoom)
    const band=(d-inset-slot)/2
    const bays=Math.max(1,Math.floor(band/7))
    for(const s of [-1,1]){
      for(let i=0;i<bays;i++){
        const wx=x+s*(slot/2+(i+.5)*band/bays)
        const vent=kind==='sports'||(i+side+(s<0?1:0)+label.length)%3===0
        if(band/bays>3)serviceBay(a,wx,band/bays,fh,groundRoom,vent)
      }
      const pipe=x+s*(slot/2+.48)
      box(bronze,pipe,fh*.5,.077,.082,fh,.11)
      for(let i=0;i<2;i++)panel(rain,pipe,.63+2.6*i,.141,.163,.083)
    }
    panel(oxide,x,fh-.283,.064,d-inset-.148,.29,[1,1,.48,.48])
    for(let j=1;j<floors;j++){
      panel(stone,x,j*fh,.14,slot,.23)
      for(const s of [-1,1]){
        const columns=Math.round((d-inset)/15)
        const bay=(d-inset-slot)/(2*columns)
        for(let i=0;i<columns;i++){
          const wx=x+s*((i+.5)*bay+slot/2)
          casement(a,wx,(j+.49)*fh,0,Math.min(2.14,bay*.39),fh*.56,3*j+side+s+i,true)
        }
      }
    }
    for(const s of [-1,1])box(brick,x+s*(slot*.5+.08),h*.51,.14,.22,h-.67,.41)
    box(oxide,x,h*.5,.069,d-inset-.049,.095,.15)
    box(stone,x,h-.48,.09,d-inset-.11,.11,.26)
  }
  if(kind==='academic')return
  face(2,d/2)
  const n=Math.max(4,Math.round(w/5.66))
  const bw=w/n
  for(let i=0;i<n;i++){
    const x=-w/2+bw*(i+.5)
    if(kind==='sports'){
      box(0xb65539,x,h*.62,.11,.21,h*.68,.29)
      pane(a,x,h*.72,.015,bw*.7,1.44,i,true)
      continue
    }
    let left=x-bw/2+.12,right=x+bw/2-.12
    if(cross){
      if(x<-cross.x)right=Math.min(right,-cross.x-cross.width/2-.24)
      else left=Math.max(left,-cross.x+cross.width/2+.24)
    }
    if(label==='RH 2'&&i===Math.floor(n/2))cashMachine(a,x,bw)
    else if(right-left>.55){
      const mid=(left+right)/2,span=right-left
      const room=kind==='library'?finishId.stacks:kind==='dining'?finishId.cafe:
        kind==='residence'&&i%3?finishId.tinted:finishId.lobby
      curtainWall(a,mid,.34,.082,span,fh*.73,2,2,i%7===2,room)
      panel(0x9da696,mid,1.37,.116,span,.075,.75)
      panel(bronze,mid,.352,.119,span,.094)
      if(span>2.8)box(lintel,mid,fh*.73+.42,.133,span+.10,.121,.328)
    }
    for(let j=1;j<floors;j++){
      const y=fh*(j+.51)
      casement(a,x,y,0,bw*(j%3?.44:.38),fh*.553,3*i+j*5)
      panel(j%3===0?stone:oxide,x,y+fh*.29,.121,bw*.54,.143)
    }
    if(i<n-1&&i%2===0){
      const start=cross&&Math.abs(x+bw/2+cross.x)<cross.width/2+.51?cross.clear:0
      box(brick,x+bw/2,(h+start)/2,.093,.31,h-start,.22)
    }
  }
  box(brick,0,fh,.09,w,.31,.45)
  box(stone,0,fh-.17,.09,w-.054,.082,.52)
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
  const floors=Math.max(3,Math.round((height-.4)/(kind==='residence'?4.78:5.59)))
  const w=width,d=depth,h=height
  const cross=label==='AC 02'&&width>80?{x:12.5*PLAN,width:6.89,clear:4.852}:null
  if(kind==='wing'){
    courtyardWing(a,w,d,h,floors,label)
    return a.finish()
  }
  if(kind==='academic'){
    atrium(a,w,h,inset,d)
  }else{
    if(cross)crossWing(a,w,d,h,inset,cross)
    else {
      if(['library','ac04','ac02','commons','dining','residence'].includes(kind)){
        const recess=-offsetFor(kind,label)
        a.solid(0,-recess/2,w,d-recess,h)
      }
      a.box(brick,0,h/2,-inset/2,w,h,d-inset)
      a.box(oxide,0,.15,-inset/2,w+.093,.30,d-inset+.11)
    }
    a.face(0,d/2)
    const fronts={library,ac02:academicTwo,ac04:academicFour,commons,residence,dining,sports}
    ;(fronts[kind]||residence)(a,w,h,inset,floors,label,cross)
  }
  roof(a,w,d,h,inset,kind,label)
  endWalls(a,w,d,h,inset,floors,kind,cross,label)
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
    const span=wing+(s<0?(number===2?1.5:.78):.21)
    const depth=s<0?(number===2?4.8:3.69):2.98
    box(stone,s*center,3.165,0,span,.127,depth)
    if(s<0){
      box(0x3a4343,-center,3.27,0,span+.055,.074,depth+.04)
      for(let k=-4;k<=4;k++)box(bronze,-center+span*.104*k,3.069,0,.074,.079,depth-.096)
      for(const v of [-1,1])box(glow,-center,3.012,v*(depth/2-.21),1.67,.041,.109,.72)
    }
    const x = s * (road / 2 - .04)
    for (const y of [.25, 2.94]) box(bronze, x, y, 0, .15, .1, 2.76)
    for (const z of [-1.28,1.28])box(oxide,x,1.55,z,.125,2.94,.163)
    if(s<0){
      face(1,road/2)
      curtainWall(a,0,1.13,.073,2.16,1.37,2,2,true,finishId.lobby)
      box(stone,0,1.08,.087,2.36,.092,.22)
      face(0)
    }
  }
  // The campus ends here. A closed boom marks the edge of the walkable road.
  box(metal,0,1.02,-1.24,road-.16,.148,.14)
  for(let i=0;i<15;i++){
    box(i%2?0xc73e2a:stone,road*(i-7)/15,1.04,-1.24,road/15-.006,.13,.18)
  }
  for (const s of [-1,1]){
    box(0xb94b29,s*(road/2-.21),.635,-1.24,.41,1.27,.56)
    box(metal,s*(road/2-.21),1.26,-1.24,.428,.09,.62)
    box(glow,s*(road/2-.21),1.397,-1.24,.16,.19,.15,.52)
  }
  for (const side of [0, 2]) {
    face(side, 1.37)
    const x = side ? -center : center
    const signW = Math.min(wing * .88, 5.4)
    text('ASHOKA', x, 1.87, .035, signW, 1.13)
    text('UNIVERSITY', x, 1.25, .035, signW * .93, .61)
    curtainWall(a, -x, 1.1, .022, wing * .67, 1.27, 3, 1,true,finishId.lobby)
    for(const s of [-1,1])box(bronze,-x+s*(wing*.335+.031),1.74,.08,.085,1.34,.132)
    box(bronze,x,2.69,.104,signW+.12,.082,.24)
    for(const s of [-1,1])box(glow,x+s*signW*.25,2.635,.168,.67,.041,.11,.83)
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
  for(const [u,v,size,variant] of trees){
    const x=u*PLAN,z=v*PLAN,h=size*1.55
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
  // Fields and shelterbelts follow the campus plan. The roads, vehicle,
  // kerbs and shaded bus stops retain their own physical measurements.
  const field=(tone,x,z,w,d,y)=>plot(tone,x*PLAN,z*PLAN,w*PLAN,d*PLAN,y)
  for (const sign of [-1,1]) {
    field(0x99a05a,sign*164.5,0,171,500,-.15)
    field(0x99a05a,0,sign*181.5,158,137,-.15)
  }
  for(let i=-5;i<=5;i++)for(let j=-5;j<=5;j++){
    if(Math.abs(i)<3&&Math.abs(j)<3)continue
    field([0xa99c53,0x949447,0x91a552,0xb5a258,0xbd9735,0x69814a][Math.floor(rng()*6)],i*41,j*51,40,50)
  }
  const road=91*PLAN,near=road-10.4,far=road+10.4,wall=73.2*PLAN+1.37
  const gates=[102*PLAN,-112*PLAN]
  plot(0x646061,road,0,20.8,413*PLAN,-.049)
  for (let z=-185*PLAN;z<=185*PLAN;z+=7.6){
    plot(stone,road,z,.157,3.2,-.022)
    for(const s of [-1,1])plot(0xbf9b52,road+8.52*s,z,.136,7.6,-.031)
    if(Math.min(...gates.map(t=>Math.abs(t-z)))>8){
      box(0xc6b394,near-.12,.052,z,.27,.19,7.603)
      box(0xc6b394,far+.12,.052,z,.27,.19,7.603)
    }
  }
  for (const z of gates){
    const d=near-wall
    plot(0x786e66,(wall+near)/2,z,d+.217,7.37,.016)
    box(0xb6a18e,wall+.014,.025,z,.26,.074,7.7)
    for(const s of [-1,1])box(0xbdaa8e,(wall+near)/2,.049,z+3.74*s,d,.16,.22)
    for(let i=-4;i<=4;i++)plot(0xe4d5ae,road+i*2.03,z,.85,5.81,.017)
    for(let i=0;i<5;i++)plot(0xe1cfac,wall+3+i*5.14,z,2.97,.147,.032)
    const stop=far+2.47
    box(0x455658,stop,2.03,z-6.8,.17,4.12,.17)
    box(0x455658,stop,2.03,z-1.1,.17,4.12,.17)
    box(0x4d5f62,stop-.49,4.03,z-3.94,3.26,.19,6.27)
    box(stone,stop-.49,4.16,z-3.94,3.29,.09,6.3)
    box(0x966146,stop,.68,z-4,1.11,.19,5.13)
    for(const s of [-1,1])box(metal,stop,.31,z-4+1.98*s,.68,.61,.23)
  }
  shuttle(a,far-2.61,gates[0]-9.14)
  for(let z=-155*PLAN;z<165*PLAN;z+=33){
    const x=far-.397
    box(rain,x,5.6,z,.165,11.2,.165)
    box(rain,x-1.24,11.19,z,2.61,.113,.145)
    box(metal,x-2.61,11.14,z,.97,.161,.44)
    box(glow,x-2.61,11.04,z,.87,.069,.36,.44)
  }

  // Broken rows of low brick and painted concrete buildings, water tanks,
  // flat parapets and rooftop shade structures, seen between the trees.
  function row(side,offset,start,count,minHeight) {
    face(side,offset*PLAN)
    let x=start*PLAN
    for(let i=0;i<count;i++){
      const w=17+rng()*31,d=17+rng()*13
      const h=minHeight*1.63+Math.floor(rng()*4)*5.38
      const z=-rng()*42
      const tone=[brick,0xe3b789,0xd8bd93,0xf3ddae,0xd59366][Math.floor(rng()*5)]
      box(tone,x,h/2,z-d/2,w,h,d)
      box(stone,x,h+.18,z-d/2,w+.28,.36,d+.28)
      box(rust,x-w*.27,h+1.59,z-d/2,w*.32,2.98,d*.56)
      box(stone,x-w*.27,h+3.11,z-d/2,w*.33,.21,d*.58)
      if(i%3===1){
        box(rain,x+w*.29,h+1.31,z-d*.37,w*.18,2.74,d*.23)
        box(0x27373c,x+w*.29,h+2.72,z-d*.37,w*.19,.19,d*.24)
      }
      for(let floor=h-2.19;floor>1.4;floor-=5.38){
        panel(0x433a39,x,floor,z+.14,w-.72,1.88,.64)
        const cols=Math.floor(w/4.39)
        for(let k=1;k<cols;k++)panel(tone,x-w/2+w*k/cols,floor,z+.26,.65,2.04)
        box(0xd7bc9a,x,floor-1.05,z+.035,w+.32,.22,1.17)
      }
      x+=w*.58+(9+rng()*18)*PLAN
    }
  }
  row(3,-142,-171,11,6.7)
  row(0,-172,-118,9,8.2)
  row(2,-171,-142,8,5.3)
  row(1,-172,-136,7,5.4)
  face(0)
  for(const [u,v] of [[128,110],[137,-99],[-91,-154]]){
    const x=u*PLAN,z=v*PLAN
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
