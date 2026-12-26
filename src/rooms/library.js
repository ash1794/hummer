import * as T from 'three'
import {paint,batch} from './kit.js'

// The two reading floors share these materials. In the game they occupy one
// room, with a continuous aisle from the door to the far reading tables.
export const libraryStyle = {floor:0xa09999, wall:0xf2ecdb, ceiling:0xe9e6dc}

const {PI, sin, cos, sqrt} = Math
const tau = 2*PI, cream = 0xfff3d6, birch = 0xeab879, paper = 0xfff9e1
const metal = 0x293543, indigo = 0x21457a, blue = 0x619aca, green = 0x18736a
const jackets = [
  0x9b3940,0xd75242,0x643445,0x162e4a,0x346a89,0xc9dddb,0x347a76,
  0xeda04a,0xedd9ac,0xddd4c9,0xfaf0db,0xa79654,0x332f3c,0x54699a
]

// Low contrast woven carpet, with coloured bays and a blue circular inset.
// Paint the whole floor in one pass so foot shadows fall across the inlay.
function carpet({group}) {
  if(typeof document==='undefined')return
  const cv=document.createElement('canvas')
  cv.width=1248
  cv.height=1344
  const g=cv.getContext('2d')
  g.setTransform(48,0,0,48,624,672)
  function area(color,x,z,w,d){
    g.fillStyle=color
    g.fillRect(x-w/2,z-d/2,w,d)
  }
  function disc(color,x,z,r){
    g.fillStyle=color
    g.beginPath()
    g.arc(x,z,r,0,tau)
    g.fill()
  }
  function light(x,z,w,d,shade) {
    g.save()
    g.translate(x,z)
    g.scale(w,d)
    const grad=g.createRadialGradient(0,0,0,0,0,1)
    grad.addColorStop(0,shade)
    grad.addColorStop(1,'rgba(0,0,0,0)')
    area(grad,0,0,2,2)
    g.restore()
  }
  area('#b0a9a6',0,0,26,28)
  area('#416589',10.87,-.14,4.48,23.33)
  area('#b04951',-7.81,-11.32,11.38,5.42)
  area('#74a18b',-7.98,10.8,10.87,6.42)
  for(const [x,z] of [[-9.82,-12.02],[-7.72,-12.02],[-4.57,-12.02],[-9.57,9.296],[-7.92,9.296],[-6.26,9.296]])light(x,z,1.29,1.24,'#2b1d344b')
  for(let i=0;i<4;i++)area('#947965',-6.75,5.15-i*3.71,6.48,1.174)
  disc('#213d5e',5.31,3.22,4.19)
  disc('#446885',5.31,3.22,4.102)
  disc('#284865',5.31,3.22,4.053)
  light(5.31,3.22,3.7,3.7,'#171a2a9a')
  for(const [x,z] of [[4.4,-6.49],[-7.38,9.27],[5.31,3.22]])light(x,z,4.66,4.65,'#ffcc8843')
  light(10,-1.56,7.5,19,'#ffdc904a')
  light(-6.21,-11,7.27,4.56,'#ffb57956')
  g.save()
  g.transform(1,-.265,0,1,0,0)
  for(let j=0;j<11;j++){
    area('#fff1ca47',9.4,-6.3+j*1.48,2.77,1.33)
    area('#ffedc93d',6.54,-6.3+j*1.48,2.62,1.33)
  }
  g.restore()
  // Keep the weave deterministic without perturbing the room's random seed.
  let seed=121
  const grain=()=>((seed=seed*16807%2147483647)/2147483647)
  g.resetTransform()
  for(let j=0;j<cv.height;j++){
    g.fillStyle=j%3===0?'#2d212b12':'#fffbed0d'
    g.fillRect(0,j,cv.width,1)
    for(let i=0;i<cv.width;i+=26){
      g.fillStyle=grain()>.5?'#fff4db1c':'#201b3718'
      g.fillRect(i+Math.floor(grain()*9),j,2+grain()*20,1)
    }
  }
  const map=new T.CanvasTexture(cv)
  map.colorSpace=T.SRGBColorSpace
  map.anisotropy=8
  const mesh=new T.Mesh(new T.PlaneGeometry(26,28),new T.MeshLambertMaterial({map}))
  mesh.rotation.x=-PI/2
  mesh.position.y=.003
  mesh.name='Library · woven carpet'
  mesh.receiveShadow=true
  group.add(mesh)
}

// Two cylindrical views share the same glazing. Projecting the sightline
// onto a nearer band of foliage and a farther brick facade gives the trees
// real parallax from one reading bay to the next, even up on the sill.
function glazing(low,random){
  if(typeof document==='undefined')return new T.MeshBasicMaterial({color:0xc3e6ea})
  const width=2304,height=768,res=low?.5:1
  function layer(draw){
    const canvas=document.createElement('canvas')
    canvas.width=width*res
    canvas.height=height*res
    const g=canvas.getContext('2d')
    g.scale(res,res)
    draw(g)
    const t=new T.CanvasTexture(canvas)
    t.colorSpace=T.SRGBColorSpace
    t.anisotropy=4
    return t
  }
  const buildings=layer(g=>{
    const sky=g.createLinearGradient(0,0,0,416)
    sky.addColorStop(0,'#78b3ca')
    sky.addColorStop(.62,'#d2e7e7')
    sky.addColorStop(1,'#fff1cf')
    g.fillStyle=sky
    g.fillRect(0,0,width,height)
    g.fillStyle='#acb78b'
    g.fillRect(0,445,width,326)
    for(let j=0;j<13;j++){
      const x=j*194-41,y=349-random()*43
      g.fillStyle=j%2?'#b1aaa3':'#beb5a7'
      g.fillRect(x,y,197,127)
      g.fillStyle='#949695'
      for(let a=x+11;a<x+176;a+=28)g.fillRect(a,y+15,13,16)
    }
    for(let x=-87;x<width;){
      const count=Math.floor(6+random()*6), size=count*36+21
      const top=138+Math.floor(random()*160)
      const side=31+random()*27
      g.fillStyle='#88574e'
      g.fillRect(x-side,top+6,side,477)
      g.fillStyle='#bb866b'
      g.fillRect(x+33,top-18,65,19)
      g.fillStyle='#ac6048'
      g.fillRect(x,top,size,443)
      const tint=['#984f3d','#aa5d46','#b56854','#c57c60','#ae6751']
      for(let y=top;y<top+436;y+=5){
        for(let u=x;u<x+size-10;u+=13){
          g.fillStyle=tint[Math.floor(random()*5)]
          g.fillRect(u+(y%2)*4,y,12,4)
        }
      }
      g.fillStyle='#f3c292'
      g.fillRect(x,top,size+1,6)
      g.fillStyle='#683c33'
      g.fillRect(x,top+7,size,3)
      for(let row=0;row<7;row++){
        const y=top+23+row*56
        g.fillStyle='#914d40'
        g.fillRect(x,y+34,size,5)
        for(let col=0;col<count;col++){
          const a=x+16+36*col
          g.fillStyle='#724232'
          g.fillRect(a-2,y-3,25,36)
          g.fillStyle=random()>.8?'#e7cda5':'#3d586e'
          g.fillRect(a,y,21,31)
          g.fillStyle='#a9bdbd'
          g.fillRect(a+1,y+1,19,7)
          g.fillStyle='#374253'
          g.fillRect(a+9,y,2,31)
          g.fillRect(a,y+8,21,2)
          g.fillStyle='#e9b48a'
          g.fillRect(a-3,y+31,28,3)
          if(col%4===2){
            g.fillStyle='#974833'
            g.fillRect(a+24,y-9,8,55)
          }
        }
      }
      x+=size+side+random()*113+42
    }
    g.fillStyle='rgba(222,238,245,.30)'
    g.fillRect(0,0,width,height)
  })
  const trees=layer(g=>{
    const shades=['#334e42','#476548','#678551','#82954c','#aeb565','#bfc881']
    const umber=['#5d4539','#864731','#b25833','#c45734','#e57943','#eca74f']
    for(let k=0;k<16;k++){
      const x=k*159-16,y=485+154*random(),radius=96+66*random()
      const palette=k%4===1?umber:shades
      g.strokeStyle='#614a3b'
      g.lineWidth=14
      g.beginPath()
      g.moveTo(x,765)
      g.lineTo(x+12,y+42)
      g.lineTo(x-44,y-8)
      g.stroke()
      // Dark canopy mass, loose branch clusters and sun-facing leaf tips.
      for(let j=0;j<29;j++){
        const a=random()*tau,t=sqrt(random())
        const u=x+radius*t*cos(a),v=y+.81*radius*t*sin(a)
        const density=Math.floor((1.12-t*sin(a))*1.28)
        g.fillStyle=palette[density]
        g.beginPath()
        g.ellipse(u,v,35,24,a,0,tau)
        g.fill()
        for(let i=0;i<47;i++){
          const angle=random()*tau,r=46*sqrt(random())
          const bright=density+Math.floor(random()*2.43+(1-sin(angle))*.59)
          g.fillStyle=palette[Math.min(5,bright)]
          g.beginPath()
          g.ellipse(u+r*cos(angle),v+.76*r*sin(angle),3+random()*6,1+random()*4,angle,0,tau)
          g.fill()
        }
      }
    }
  })
  return new T.ShaderMaterial({
    uniforms:{buildings:{value:buildings},trees:{value:trees},dusk:{value:0}},
    vertexShader:`
      varying vec3 point;
      void main(){
        point=(modelMatrix*vec4(position,1.)).xyz;
        gl_Position=projectionMatrix*viewMatrix*vec4(point,1.);
      }`,
    fragmentShader:`
      varying vec3 point;
      uniform sampler2D buildings;
      uniform sampler2D trees;
      uniform float dusk;
      vec2 projectWindow(vec3 ray,float radius){
        vec2 d=normalize(ray.xz);
        float along=point.z*d.y;
        float travel=sqrt(radius*radius-point.z*point.z+along*along)-along;
        vec2 hit=vec2(0.,point.z)+travel*d;
        float altitude=point.y-2.92+travel*ray.y/max(.01,length(ray.xz));
        return vec2(.5+atan(hit.y,hit.x)/3.14159265,clamp(.5+altitude/radius,.002,.998));
      }
      void main(){
        vec3 ray=normalize(point-cameraPosition);
        vec3 wall=texture2D(buildings,projectWindow(ray,45.)).rgb;
        vec4 leaves=texture2D(trees,projectWindow(ray,19.)).rgba;
        vec3 view=mix(wall,leaves.rgb,leaves.a*.96);
        float fresnel=pow(1.-abs(ray.x),3.);
        float glow=pow(max(0.,dot(ray,normalize(vec3(1.,.17,-.67)))),17.);
        vec3 light=vec3(.075,.093,.096)+vec3(.117,.086,.052)*glow;
        vec3 day=view+light+vec3(.12,.15,.17)*fresnel;
        vec3 evening=view*vec3(.29,.30,.4)+vec3(.08,.06,.066)+glow*vec3(.53,.16,.065);
        gl_FragColor=vec4(mix(day,evening,dusk),1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  })
}

function windows({group,random,box,solid,low}) {
  const w=23.6,h=4.28
  const material=glazing(low,random)
  const view = new T.Mesh(new T.PlaneGeometry(w,h),material)
  view.rotation.y=-PI/2
  view.position.set(12.74,3.42,0)
  view.name='Reading bays · canopy beyond the glass'
  group.add(view)
  box(indigo,12.84,3.3,0,.13,6.55,27.56)
  for(let i=0;i<=16;i++) {
    const wide=i%4===0
    box(wide?indigo:metal,wide?12.56:12.66,3.42,(i-8)*w/16,wide?.27:.107,4.4,wide?.31:.07)
  }
  for(const y of [1.32,3.5,5.55])box(metal,12.67,y,0,.115,.087,23.6)
  box(0x2e5673,12.5,.58,0,.79,1.16,23.8)
  box(cream,12.14,1.2,0,1.43,.14,23.8)
  box(birch,12.12,1.1,0,1.45,.06,23.8)
  solid(12.14,0,1.43,23.8,1.27)
  return material.uniforms?.dusk
}

// Only the visible faces of each spine are needed. Batch the paper, bands,
// labels, covers and shadows of all stacks in a single mesh.
function stacks({box,sign,shadow,solid,group,random}) {
  const xyz=[], colors=[], index=[]
  const color=new T.Color()
  function face(c,amount,a,b,d,e) {
    const v=xyz.length/3
    color.setHex(c).multiplyScalar(amount)
    xyz.push(...a,...b,...d,...e)
    for(let i=0;i<4;i++)colors.push(color.r,color.g,color.b)
    index.push(v,v+1,v+2,v,v+2,v+3)
  }
  function books(x,y,z,side) {
    const limit=x+1.0, groupColor=jackets[Math.floor(random()*jackets.length)]
    let left=x-.995
    while (left<limit-.073) {
      const right=Math.min(limit,left+.064+random()*.115)
      const h=.28+.14*random(), front=z+side*(.354+.044*random())
      const back=z+side*.023, c=random()<.31?groupColor:jackets[Math.floor(random()*jackets.length)]
      const point=(x,dy,depth=front)=>[x,y+dy,depth]
      const stripe=(col,dy,thick,margin=0)=>{
        const u=left+margin,v=right-margin,t=front+side*.002
        face(col,.94,point(u,dy,t),point(v,dy,t),point(v,dy+thick,t),point(u,dy+thick,t))
      }
      face(c,1,point(left,0),point(right,0),point(right,h),point(left,h))
      face(c,.54,point(right,0),point(right,0,back),point(right,h,back),point(right,h))
      face(c,.55,point(left,0),point(left,0,back),point(left,h,back),point(left,h))
      face(0xffe8b9,.9,point(left,h),point(left,h,back),point(right,h,back),point(right,h))
      stripe(0xfff6dc,.047,.057,.006)
      stripe(random()>.45?0xf7d08c:0xf7ecd3,h-.077,.015,.012)
      if(random()>.65)stripe(0xd8a450,h-.109,.009,.012)
      left=right+.006
    }
  }
  const x=-6.75
  for(let row=0;row<4;row++) {
    const z=5.15-row*3.71
    box(0x676158,x,.105,z,6.15,.21,.75)
    box(0x605652,x,1.58,z,6.15,2.85,.05)
    for(let i=0;i<=3;i++)box(0xe8ede7,x+(i-1.5)*2.05,1.61,z,.072,3.04,.886)
    for(let j=0;j<=6;j++){
      const y=.204+j*.472
      box(paper,x,y,z,6.23,.057,.864)
      if(j<6)for(let i=-1;i<=1;i++)for(const s of [-1,1])books(x+2.05*i,y+.03,z,s)
    }
    box(0xb6c2bf,x,3.115,z,6.26,.118,.9)
    box(paper,x,3.196,z,6.27,.076,.911)
    const tag='A'+(14-row*2).toString().padStart(2,'0')
    sign(tag,x+2.72,3.032,z+.465,.82,.298,0,paper,metal)
    sign(tag,x+3.153,2.78,z,.72,.339,PI/2,paper,metal)
    solid(x,z,6.26,.89,3.23)
    shadow(x,z,7.1,2.26,.51)
  }
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position',new T.Float32BufferAttribute(xyz,3))
  geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  geometry.setIndex(index)
  geometry.computeVertexNormals()
  const shelf = new T.Mesh(geometry,new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide}))
  shelf.name='Library · numbered stacks'
  shelf.receiveShadow=true
  group.add(shelf)
}

// A clear middle passage separates the stacks from the reading counter.
// The round tops use short collision strips to keep the curved routes open.
function circularTop(solid,x,z,r,h) {
  const n=Math.ceil(5*r), dz=2*r/n
  for(let i=0;i<n;i++) {
    const t=-r+dz*(i+.5)
    solid(x,z+t,2*sqrt(r*r-t*t),dz+.003,h)
  }
}

// One illustrated spread shared by the five books. Broken strokes suggest
// type at cat scale, with a curled-up campus cat sketched in the margin.
function openBooks(room){
  const map=paint(768,512,g=>{
    const wash=g.createLinearGradient(0,0,768,0)
    for(const [u,c] of [[0,'#fff6da'],[.42,'#fffaf0'],[.5,'#caa27e'],[.58,'#fffaf0'],[1,'#fff6da']])wash.addColorStop(u,c)
    g.fillStyle=wash
    g.fillRect(0,0,768,512)
    for(const x of [48,435]){
      g.fillStyle='#21646a'
      g.fillRect(x,44,96,7)
      g.fillStyle='#b97a51'
      g.fillRect(x,60,284,2)
      g.fillRect(x+134,465,16,4)
      for(let j=0;j<21;j++){
        if(x===48&&j<10)continue
        const y=94+j*17
        if(x!==48&&(j===5||j===14)){
          g.fillStyle='#f9cc6e'
          g.fillRect(x+(j===5?6:58),y-5,181,14)
        }
        g.fillStyle='#594c49'
        const end=x+(j%7===6?179:282)
        for(let u=x;u<end-10;){
          const w=Math.min(end-u,11+(j*19+u*13)%38)
          g.fillRect(u,y,w,4)
          u+=w+7
        }
      }
    }
    g.strokeStyle='#433d49'
    g.lineWidth=5
    g.lineJoin=g.lineCap='round'
    function stroke(d,fill){
      const path=new Path2D(d)
      if(fill){g.fillStyle=fill;g.fill(path)}
      g.stroke(path)
    }
    stroke('M105 189 C97 76 264 81 285 164 Q303 227 205 228 Q110 228 105 189Z','#cf8560')
    stroke('M216 147 L226 112 L247 139 L269 142 L298 122 L294 167 Q306 211 243 210 Q194 202 216 147Z','#fff1c8')
    stroke('M229 173 q9 8 17 1 M266 176 q8 9 15 1 M250 184 l8 1 -5 4Z')
    stroke('M165 134 C97 128 90 232 217 208 C249 201 248 228 215 232 C63 261 65 129 130 114','#e8ac79')
    stroke('M146 201 l-6 20 M167 207 l-4 17 M190 211 l-1 15')
    // A woven ribbon with a split end lies in the gutter.
    stroke('M370 2 L397 2 L405 346 L389 330 L375 347Z','#c43936')
    g.fillStyle='#ffb057'
    g.fillRect(378,12,3,304)
    g.fillRect(395,12,3,304)
  })
  const pages=new T.BoxGeometry(.732,1,.48,16)
  const {position,normal,uv}=pages.attributes
  for(let i=0;i<position.count;i++){
    const x=Math.abs(position.getX(i))
    position.setY(i,position.getY(i)>0?.042-.009*Math.exp(-x*36):.012)
    if(normal.getY(i)!==1)uv.setXY(i,.01,.01)
  }
  pages.computeVertexNormals()
  const put=batch(room.group,'Library · open books',pages,new T.MeshLambertMaterial({map}),true)
  function openBook(x,y,z,yaw){
    room.books.push({x,y,z,yaw})
    const across=Math.abs(sin(yaw))>.5
    room.solid(x,z,across?.48:.732,across?.732:.48,y+.042)
    room.box(0x81323b,x,y+.006,z,.77,.012,.512,yaw)
    room.shadow(x,z,across?.76:1.06,across?1.06:.76,.35,y-.01)
    put(0xffffff,x,y,z,1,1,1,yaw)
  }
  openBook.finish=put.finish
  return openBook
}

// Reuse one rounded shell for the high stools, lounge cushions and desk
// chairs. Each edge has one bevel on mobile and two at full detail.
function upholstery({low,group}) {
  const n=low?3:5, geo=new T.BoxGeometry(1,1,1,n,n,n)
  const {position,normal}=geo.attributes
  const v=new T.Vector3(),s=new T.Vector3()
  for(let i=0;i<position.count;i++){
    v.fromBufferAttribute(position,i)
    s.set(Math.sign(v.x),Math.sign(v.y),Math.sign(v.z))
    v.addScaledVector(s,-.5/n).normalize()
    normal.setXYZ(i,v.x,v.y,v.z)
    v.multiplyScalar(.184).addScaledVector(s,.316)
    position.setXYZ(i,v.x,v.y,v.z)
  }
  const pieces=[]
  function pad(color,x,y,z,w,h,d,yaw=0,pitch=0){
    pieces.push([color,x,y,z,w,h,d,yaw,pitch])
  }
  function finish(){
    const batch=new T.InstancedMesh(geo,new T.MeshStandardMaterial({roughness:.93}),pieces.length)
    batch.name='Library · upholstered seating'
    batch.castShadow=batch.receiveShadow=true
    const pose=new T.Object3D(),tint=new T.Color()
    pieces.forEach(([c,x,y,z,w,h,d,yaw,pitch],i)=>{
      pose.position.set(x,y,z)
      pose.scale.set(w,h,d)
      pose.rotation.set(pitch,yaw,0,'YXZ')
      pose.updateMatrix()
      batch.setMatrixAt(i,pose.matrix)
      batch.setColorAt(i,tint.setHex(c))
    })
    group.add(batch)
  }
  return {pad,finish}
}

function seat({box,pad,solid,shadow},x,z,yaw,tint,high=false) {
  const dx=sin(yaw), dz=cos(yaw), level=high?.915:.73
  const local=(color,u,y,v,w,h,d,tilt=0)=>{
    box(color,x+dz*u+dx*v,y,z-dx*u+dz*v,w,h,d,yaw,tilt)
  }
  for(const s of [-1,1]) {
    for(const k of [-1,1])local(high?metal:0x949193,s*.25,level*.47,k*.235,.053,level*.935,.053,k*-.113)
    local(high?metal:0x949193,s*.25,.052,0,.054,.055,.598)
  }
  if(high)local(metal,0,.31,.235,.526,.043,.045)
  pad(tint,x,level-.052,z,.825,.174,.745,yaw)
  pad(tint,x-.367*dx,level+.252,z-.367*dz,.765,.677,.143,yaw,-.175)
  solid(x,z,.74,.73,level+.035)
  solid(x-.371*dx,z-.371*dz,Math.abs(dz)*.595+.11,Math.abs(dx)*.595+.11,level+.588)
  shadow(x,z,1.16,1.06)
}

function lounge({box,pad,solid,shadow},x,z,tint) {
  const cushion=tint===0xb63843?0xcb4650:0x759f7b
  box(0x493743,x,.116,z,1.28,.172,1.13)
  pad(tint,x,.34,z,1.49,.456,1.29)
  pad(cushion,x,.69,z+.12,1.316,.27,1.15)
  pad(cushion,x,1.185,z-.326,1.243,.806,.246,0,-.121)
  pad(tint,x,1.08,z-.52,1.494,1.129,.266,0,-.137)
  for(const dx of [-.69,.69]){
    pad(tint,x+dx,.743,z,.185,.665,1.318)
    pad(cushion,x+dx,1.075,z,.219,.083,1.35)
    solid(x+dx,z,.184,1.318,1.072)
  }
  solid(x,z,1.45,1.292,.825)
  solid(x,z-.54,1.48,.286,1.64)
  shadow(x,z,2,1.96,.42)
}

function plant({ball,rod,solid,shadow},x,z) {
  rod(0xb58357,x,.095,z,.4,.17)
  rod(cream,x,.437,z,.44,.67)
  rod(0x653d2c,x,.763,z,.4,.053)
  for(let i=0;i<11;i++) {
    const a=i*2.4, r=i%3*.146+.122
    const h=1.89-i%3*.35
    const color=[0x327360,0x749445,0x48965e,0x9db343][i%4]
    ball(color,x+r*sin(a),.735+h*.446,z+r*cos(a),.211,h,.123,a,r*1.38)
  }
  solid(x,z,.825,.825,.791)
  shadow(x,z,1.88,1.8)
}

// The fingers are smaller than one texel of the room shadow. Move a soft
// contact print with each wrist and keep it flush with the table.
function handShadows(group){
  const map=paint(128,128,g=>{
    function shade(x,y,w,d,alpha){
      g.save()
      g.translate(x,y)
      g.scale(w,d)
      const grad=g.createRadialGradient(0,0,0,0,0,1)
      grad.addColorStop(0,'rgba(48,20,18,'+alpha+')')
      grad.addColorStop(1,'rgba(48,20,18,0)')
      g.fillStyle=grad
      g.fillRect(-1,-1,2,2)
      g.restore()
    }
    shade(64,58,53,56,.49)
    shade(64,88,35,26,.38)
    for(const x of [46,58,70,82])shade(x,x===46||x===82?90:96,11,12,.6)
  })
  const planes=new T.InstancedMesh(new T.PlaneGeometry(.4,.4).rotateX(-PI/2),
    new T.MeshBasicMaterial({map,transparent:true,depthWrite:false}),6)
  planes.name='Library · hands on desks'
  planes.frustumCulled=false
  group.add(planes)
  const m=new T.Matrix4()
  let index=0
  return (mesh,s,desk)=>{
    const i=index++,yaw=mesh.rotation.y,a=yaw-s*.16
    const sinY=sin(yaw),cosY=cos(yaw),offset=.14*mesh.scale.x
    let last=NaN
    return (u,v)=>{
      const offsetX=mesh.visible?u:0
      if(Math.abs(last-offsetX)<.00001)return
      last=offsetX
      m.makeRotationY(a).scale(mesh.scale).setPosition(mesh.position.x+u*cosY+v*sinY+sin(a)*offset,
        mesh.visible?desk+.0008:-1,mesh.position.z+v*cosY-u*sinY+cos(a)*offset)
      planes.setMatrixAt(i,m)
      planes.instanceMatrix.needsUpdate=true
    }
  }
}

// Keep the two palms on the desktop while the student breathes and turns.
// Work in the reader's frame so the same reach fits the three desk heights.
function readingAt(contact,mesh,desk,reach,bias){
  const bone=name=>mesh.skeleton.getBoneByName(name)
  const body=bone('body'),head=bone('head'),eyes=bone('eyes')
  const scale=mesh.scale.x,level=(desk-mesh.position.y)/scale
  const facing=new T.Vector3(0,0,1).applyQuaternion(mesh.quaternion)
  const spread=new T.Vector3(),line=new T.Vector3(),upper=new T.Vector3(),lower=new T.Vector3()
  const down=new T.Vector3(0,-1,0),shoulder=new T.Quaternion(),forearm=new T.Quaternion()
  const arms=[-1,1].map(s=>{
    const arm=bone('arm'+s),elbow=bone('elbow'+s),hand=bone('hand'+s)
    const a=-elbow.position.y,b=-hand.position.y
    const palm=new T.Quaternion().setFromEuler(new T.Euler(-1.45,-s*.16,0,'YZX'))
    palm.multiply(new T.Quaternion().setFromAxisAngle(T.Object3D.DEFAULT_UP,-s*PI/2))
    const shadow=contact(mesh,s,desk)
    return {s,arm,elbow,hand,a,b,shadow,palm,forward:down.clone().applyQuaternion(palm)}
  })
  let space=0
  return (dt,player,action,age)=>{
    const dx=player.x-mesh.position.x-facing.x, dz=player.z-mesh.position.z-facing.z
    const close=player.y>desk-.12&&player.y<desk+.56
    const invite=close?1-T.MathUtils.smoothstep(dx*dx+dz*dz,.38,1.56):0
    space+=(invite-space)*(1-Math.exp(-dt*(invite>space?6:2.8)))
    // Make room first. A cat settling in earns a slow blink.
    head.rotation.z-=space*.083
    if(action==='nap'||action==='loaf'){
      const blink=1-T.MathUtils.smoothstep(Math.abs(age-1.36),.08,.51)
      eyes.scale.y*=1-.94*space*blink
    }
    for(const {s,arm,elbow,hand,a,b,shadow,palm,forward} of arms){
      line.copy(arm.position).applyQuaternion(body.quaternion).add(body.position).negate()
      const u=s*(.525+.093*space),v=reach-.038*space+.013*s
      shadow(u,v)
      line.x+=u/scale
      line.y+=level+.08
      line.z+=v/scale
      // Two-link reach. Bias the elbows out so cuffs clear the edge.
      const d=line.length(),run=(d*d+a*a-b*b)/(2*d)
      line.divideScalar(d)
      spread.set(s,bias,0).addScaledVector(line,-spread.dot(line)).normalize()
      upper.copy(line).multiplyScalar(run).addScaledVector(spread,sqrt(Math.max(0,a*a-run*run)))
      lower.copy(line).multiplyScalar(d).sub(upper).normalize()
      upper.normalize()
      forearm.setFromUnitVectors(forward,lower).multiply(palm)
      shoulder.setFromUnitVectors(lower,upper).multiply(forearm)
      arm.quaternion.copy(body.quaternion).invert().multiply(shoulder)
      elbow.quaternion.copy(shoulder).invert().multiply(forearm)
      hand.quaternion.copy(forearm).invert().multiply(palm)
    }
  }
}

function studySpaces(room) {
  const readers=[],contact=handShadows(room.group)
  const {pad,finish}=upholstery(room)
  const openBook=openBooks(room)
  const r={...room,pad}
  const {box,rod,solid,shadow,actor,spot}=r
  const x=5.31,z=3.22
  // Curved birch carrel and its white support column.
  shadow(x,z,6.85,6.8,.39)
  rod(0x6d4833,x,.134,z,2.18,.169)
  rod(birch,x,.704,z,2.305,1.022)
  rod(0xc3864f,x,1.198,z,2.74,.107)
  rod(cream,x,1.27,z,2.78,.084)
  rod(0xe6ae6f,x,1.506,z,1.67,.416)
  rod(cream,x,1.73,z,1.692,.051)
  rod(0xf5e5d2,x,4.175,z,.588,4.88)
  circularTop(solid,x,z,2.765,1.31)
  circularTop(solid,x,z,1.67,1.754)
  solid(x,z,1.036,1.036,6.7)
  // Leave an open section on the aisle side for jumping to the top.
  for(let i=-1;i<6;i++) {
    const angle=i*tau/10
    const X=x+3.235*sin(angle), Z=z+3.235*cos(angle)
    seat(r,X,Z,angle+PI,i%3===0?indigo:0xc1cbd9,true)
  }
  openBook(x,1.312,z+2.243,0)
  openBook(x-2.18,1.312,z-.58,PI/2)
  readers.push(readingAt(contact,actor(x,6.465,PI,0,'read',.18),1.312,.619,-.41))
  // A shared table in the blue window bay, and a low padded window ledge.
  box(0xe9bb82,11.3,1.159,-6.95,1.526,.125,8.25)
  box(paper,11.287,1.245,-6.95,1.562,.081,8.27)
  for(const zz of [-10.78,-6.97,-3.1])box(metal,10.72,.564,zz,.105,1.093,.128)
  solid(11.29,-6.95,1.56,8.25,1.286)
  for(const zz of [-9.79,-7.95,-5.98,-3.9])seat(r,10.018,zz,PI/2,blue)
  readers.push(readingAt(contact,actor(10.01,-5.98,PI/2,4,'read'),1.2855,.646,-.06))
  openBook(11.04,1.2855,-5.98,-PI/2)
  for(let j=0;j<3;j++) {
    box(jackets[5-j],11.2,1.341+j*.116,-9.56,.555,.114,.752,.12*j)
    box(paper,11.16,1.337+j*.116,-9.56,.511,.076,.738,.12*j)
  }
  box(0xb04d3f,12.04,1.343,3.39,1.31,.144,6.89)
  box(0xea9856,12.03,1.443,3.39,1.292,.082,6.85)
  for(const zz of [.615,6.17]){
    r.ball(0xefd8ac,12.07,1.664,zz,1.19,.56,.956,.08,-.052)
    r.ball(0xb34043,12.068,1.668,zz,1.205,.568,.248,.08,-.052)
  }
  solid(12.032,3.39,1.31,6.89,1.484)
  spot(11.991,3.39,'nap','Nap in the window seat')
  // Round table, open book, pale task chairs.
  const tx=4.4,tz=-6.49
  rod(metal,tx,.085,tz,.821,.134)
  rod(cream,tx,.65,tz,.169,1.17)
  rod(0xb87952,tx,1.136,tz,1.67,.125)
  rod(cream,tx,1.218,tz,1.693,.084)
  circularTop(solid,tx,tz,1.692,1.26)
  shadow(tx,tz,4.41,4.41,.43)
  for(let j=0;j<4;j++){
    const a=j*PI/2
    seat(r,tx+2.089*sin(a),tz+2.089*cos(a),a+PI,j%2?indigo:blue)
  }
  openBook(tx,1.26,tz-1.123,PI)
  readers.push(readingAt(contact,actor(tx,tz-2.09,0,5,'read'),1.26,.724,-.427))
  // A forgotten pencil case and a student's water bottle.
  box(0xffab43,tx+.721,1.337,tz+.844,.606,.151,.249,.28)
  box(0x7e3c37,tx+.721,1.419,tz+.844,.528,.021,.022,.28)
  box(0xdf7642,tx+.516,1.286,tz+.376,.584,.029,.032,-.279)
  rod(0x008a8b,tx-.835,1.504,tz-.265,.125,.479)
  rod(0x17516a,tx-.835,1.769,tz-.265,.102,.091)
  rod(cream,tx-.835,1.583,tz-.265,.131,.048)
  // Red alcove beside the stacks.
  for(const x of [-9.82,-7.72,-4.57])lounge(r,x,-12.02,0xb63843)
  rod(metal,-6.166,.07,-11.67,.38,.087)
  rod(cream,-6.166,.537,-11.67,.052,.92)
  rod(cream,-6.166,.985,-11.67,.55,.091)
  solid(-6.166,-11.67,.926,.926,1.027)
  openBook(-6.164,1.0305,-11.69,0)
  // Green carpet and sofas at the entrance.
  for (const x of [-9.57,-7.92,-6.26])lounge(r,x,9.296,0x5d8e6d)
  pad(0x679071,-10.89,.356,10.961,1.16,.69,1.16)
  solid(-10.89,10.961,1.16,1.16,.701)
  shadow(-10.89,10.961,1.82,1.72)
  spot(-7.93,10.817,'loaf','Rest by the reading sofas')
  for(const [x,z] of [[-11.695,8.45],[10.66,10.85],[8.94,-12.13],[-11.82,-12.28]])plant(r,x,z)
  openBook.finish()
  finish()
  return readers
}

function wallPanels(r) {
  const {box,rod,sign,solid,group}=r
  // Backlit screen in the red bay. Cutouts are drawn from a repeated
  // eight-point star, with framed rectangular panels in front.
  const pane=new T.MeshBasicMaterial({color:0xffe2b2})
  if(typeof document!=='undefined'){
    const cv=document.createElement('canvas')
    cv.width=cv.height=256
    const g=cv.getContext('2d')
    g.fillStyle='#fff4cd'
    g.fillRect(0,0,256,256)
    g.fillStyle='#d1b887'
    for(let y=0;y<3;y++)for(let x=0;x<3;x++)if((x+y)%2===0){
      g.save()
      g.translate(x*128,y*128)
      for(let j=0;j<8;j++){
        g.beginPath()
        g.moveTo(0,9)
        g.lineTo(18,57)
        g.lineTo(0,104)
        g.lineTo(-18,57)
        g.fill()
        g.rotate(PI*.25)
      }
      g.restore()
    }
    pane.map=new T.CanvasTexture(cv)
    pane.map.wrapS=pane.map.wrapT=T.RepeatWrapping
    pane.map.repeat.set(7,3)
    pane.map.colorSpace=T.SRGBColorSpace
    pane.map.anisotropy=4
    pane.color.setHex(0xffffff)
  }
  const screen=new T.Mesh(new T.PlaneGeometry(9.52,4.6),pane)
  screen.name='Library · screened reading corner'
  screen.position.set(-7.69,3.158,-13.57)
  group.add(screen)
  box(0xa33342,-7.69,3.3,-13.728,10.45,6.6,.207)
  for(let i=-3;i<=3;i++)box(metal,-7.69+i*1.58,3.16,-13.471,.092,4.62,.119)
  for(const h of [.86,3.16,5.46])box(metal,-7.69,h,-13.461,9.592,.109,.144)
  box(0xffdfad,-7.69,.817,-13.433,9.69,.196,.432)
  // The glazed entry in the full library bears a white-on-dark wordmark.
  box(0x126260,1.81,3.32,-13.72,8.92,6.49,.195)
  box(0x133f48,1.81,3.352,-13.523,8.047,1.511,.227)
  sign('HDFC LIBRARY',1.81,3.397,-13.393,7.71,1.207,0,0x133f48,paper)
  box(birch,1.81,2.423,-13.381,8.012,.073,.221)
  for(const x of [-2.46,6.11])box(birch,x,3.33,-13.507,.112,6.46,.24)
  box(indigo,9.535,3.33,-13.72,6.49,6.51,.21)
  // Four tiers of face-out periodicals by the doors. Keep the space
  // opposite the middle sofa clear for the cat and the follow camera.
  const stand=-4.59
  box(green,-7.77,3.26,13.925,10.264,6.49,.103)
  box(0xbebdaf,stand,1.482,13.777,3.64,2.927,.132)
  for(const dx of [-1.812,0,1.812])box(paper,stand+dx,1.482,13.523,.065,2.927,.548)
  solid(stand,13.524,3.69,.578,2.957)
  for(let i=0;i<=4;i++){
    const y=.125+i*.7
    box(paper,stand,y,13.512,3.684,.064,.595)
    if(i===4)break
    for(let j=0;j<6;j++){
      if((i+j*2)%10===1)continue
      const x=stand+(j-2.5)*.596, tint=jackets[(j*5+i*3)%jackets.length]
      box(tint,x,y+.324,13.502,.433,.559,.062,0,.21)
      box(cream,x,y+.49,13.495,.35,.069,.017,0,.21)
      box((i+j)%2?birch:indigo,x,y+.251,13.447,.28,.209,.019,0,.21)
    }
    box(cream,stand,y+.073,13.309,3.589,.097,.06)
  }
  sign('Periodicals',stand,3.438,13.787,3.127,.595,PI,green)
  for(const x of [-12.68,-3.94])box(green,x,3.22,9.14,.53,6.42,.7)
  solid(-3.94,9.14,.53,.7,6.46)
  solid(-12.68,9.14,.53,.7,6.46)
  box(green,-7.82,5.807,9.14,8,.589,.742)
  box(green,-12.729,3.21,2.1,.208,6.42,22.917)
  // Wall clock across from the desk.
  rod(metal,-12.545,3.769,.24,.638,.11,PI/2,PI/2)
  rod(paper,-12.468,3.769,.24,.571,.067,PI/2,PI/2)
  for(let i=0;i<12;i++){
    const a=tau*i/12
    box(metal,-12.404,3.769+.494*cos(a),.24+.494*sin(a),.033,.087,.032,0,a)
  }
  box(metal,-12.384,3.86,.344,.048,.321,.043,0,.861)
  box(0xb94230,-12.361,3.981,.18,.048,.47,.03,0,-.27)
}

function ceiling({rod,group,random}) {
  // Suspended longitudinal fins. Each row is split to reveal the offset
  // joints and white linear lights seen from below the shelves.
  const zones=[
    [-11.7,-1.88,-7.71,6.58,0x535454],
    [-1.54,9.62,-11.99,10.62,0x66544d],
    [-11.86,-3.03,-13.28,-8.61,0xaa2f38]
  ]
  const linear=[],fins=[]
  for(const [l,r,f,b,tint] of zones){
    const spacing=.405
    fins.push([0x302c32,(l+r)/2,6.521,(f+b)/2,r-l+.2,.136,b-f])
    for(let i=0;l+spacing*i<=r;i++) {
      const x=l+i*spacing
      for(let z=f;z<b-.05;) {
        const span=Math.min(b-z,2.52+random()*2.5)
        fins.push([tint,x,6.199,z+span/2,.104,.511,span-.038])
        z+=span
      }
      if(i%6===3)for(let z=f+2.534;z<b-1.444;z+=6.72)linear.push([x+.201,5.951,z])
    }
  }
  const strips=new T.InstancedMesh(new T.BoxGeometry(.126,.069,3.014),
    new T.MeshBasicMaterial({color:0xfffbe8}),linear.length)
  const m=new T.Matrix4()
  const panels=new T.InstancedMesh(new T.BoxGeometry(),new T.MeshLambertMaterial(),fins.length)
  const color=new T.Color()
  fins.forEach(([tint,x,y,z,w,h,d],i)=>{
    panels.setMatrixAt(i,m.makeScale(w,h,d).setPosition(x,y,z))
    panels.setColorAt(i,color.setHex(tint))
  })
  panels.name='Library · acoustic baffles'
  group.add(panels)
  linear.forEach(([x,y,z],i)=>strips.setMatrixAt(i,m.makeTranslation(x,y,z)))
  strips.name='Library · inset lights'
  group.add(strips)
  const lamps=[]
  for(let j=0;j<6;j++){
    const a=j*tau/6
    lamps.push([5.31+2.199*sin(a),4.42,3.22+2.199*cos(a),.65])
  }
  lamps.push([4.4,4.242,-6.49,1],[-8.77,4.52,9.23,.9],[-6.3,4.52,9.23,.9])
  const shade=new T.SphereGeometry(.748,16,6,0,tau,0,PI*.481)
  const shades=new T.InstancedMesh(shade,new T.MeshStandardMaterial({
    color:0xfff6e6,emissive:0xe2a565,emissiveIntensity:.7,side:T.DoubleSide
  }),lamps.length)
  const discs=new T.InstancedMesh(new T.CylinderGeometry(.719,.719,.043,16),
    new T.MeshBasicMaterial({color:0xfff1c6}),lamps.length)
  lamps.forEach(([x,y,z,k],i)=>{
    const top=y+.731*k
    rod(metal,x,(6.602+top)/2,z,.021,6.602-top)
    rod(0xba8346,x,top+.052,z,.095,.178)
    m.makeScale(k,k,k).setPosition(x,y,z)
    shades.setMatrixAt(i,m)
    discs.setMatrixAt(i,m.setPosition(x,y+.052*k,z))
  })
  shades.name='Library · dome pendants'
  discs.name='Library · frosted light'
  group.add(shades,discs)
}

export function buildLibrary(r) {
  carpet(r)
  const shade=windows(r)
  stacks(r)
  const readers=studySpaces(r)
  wallPanels(r)
  ceiling(r)
  return (t,dt,player,dusk,action,age)=>{
    if(shade)shade.value=dusk
    for(const reader of readers)reader(dt,player,action,age)
  }
}
