import * as T from 'three'
import {PLAN,METRES} from './scale.js'
import {blocks,centre,surfaces} from './layout.js'

const { sin, cos, PI, abs, hypot } = Math
const tau = PI * 2
const ivory = 0xffefd0, chalk = 0xfff8df, ink = 0x303748, steel = 0xb9d7cf
const amber = 0xf99b39, rust = 0xaa4632, scarlet = 0xed573f, jade = 0x158e88
const bamboo = 0xce853b, cane = 0xebbd6a, wood = 0x734129
const clay = 0xc26346, sandstone = 0xe4a77c, biscuit = 0xfac896
const round = (x,y,z,r,a) => [x + r*cos(a), y, z + r*sin(a)]

// One static mesh per landmark, plus illuminated bulbs and painted shop signs.
// Coordinates in each mesh are relative to the local field or plaza center.
function painter(parent, name, ox, oz, solid) {
  const group = new T.Group()
  group.position.set(ox, 0, oz)
  group.name = name
  parent.add(group)
  const rgb = new T.Color()
  let scale=1,dx=0,dz=0
  // Keep separate stalls, tables and entire courts in one geometry batch.
  function at(x,z,k,draw){
    dx=x
    dz=z
    scale=k
    draw()
    dx=dz=0
    scale=1
  }
  function label(mesh,x,y,z){
    mesh.scale.setScalar(scale)
    mesh.position.set(dx+x*scale,y*scale,dz+z*scale)
    group.add(mesh)
  }
  const layers = [{p:[], c:[], i:[]}, {p:[], c:[], i:[]}]
  const v = new T.Vector3(), n = new T.Vector3(), b = new T.Vector3()

  function patch(color, a, l, r, d = null, lit = false) {
    const {p,c,i} = layers[+lit], start = p.length / 3
    rgb.setHex(color)
    for (const point of d ? [a,l,r,d] : [a,l,r]) {
      p.push(dx+scale*point[0],scale*point[1],dz+scale*point[2])
      c.push(rgb.r, rgb.g, rgb.b)
    }
    i.push(start,start+1,start+2)
    if (d) i.push(start,start+2,start+3)
  }
  function box(color,x,y,z,w,h,d) {
    const x1=x-w/2, x2=x+w/2, z1=z-d/2, z2=z+d/2, t=y+h/2, m=y-h/2
    const a=[x1,t,z1], b=[x1,t,z2], c=[x2,t,z2], e=[x2,t,z1]
    const A=[x1,m,z1], B=[x1,m,z2], C=[x2,m,z2], E=[x2,m,z1]
    patch(color,a,b,c,e)
    if (h===0) return
    patch(color,A,B,b,a)
    patch(color,B,C,c,b)
    patch(color,C,E,e,c)
    patch(color,E,A,a,e)
    if (m>.01) patch(color,E,C,B,A)
  }
  function disk(color,x,y,z,r,height=.0,sides=16,lit=false) {
    const mid = [x,y,z]
    let a = round(x,y,z,r,0)
    for(let k=1;k<=sides;k++) {
      const b = round(x,y,z,r,tau*k/sides)
      patch(color,mid,b,a,null,lit)
      if(height) {
        const A = [a[0],y-height,a[2]], B = [b[0],y-height,b[2]]
        patch(color,a,b,B,A,lit)
        if(y-height>.015) patch(color,[x,y-height,z],A,B,null,lit)
      }
      a=b
    }
  }
  function band(color,x,y,z,r,width,s=0,e=tau,count=48) {
    for(let k=0;k<count;k++) {
      const a=s+(e-s)*k/count, b=s+(e-s)*(k+1)/count
      patch(color,round(x,y,z,r-width/2,a),round(x,y,z,r-width/2,b),
        round(x,y,z,r+width/2,b),round(x,y,z,r+width/2,a))
    }
  }
  function pole(color,start,end,radius=.04,sides=5) {
    v.set(end[0]-start[0],end[1]-start[1],end[2]-start[2]).normalize()
    if (abs(v.y)>.96) n.set(1,0,0)
    else n.set(0,1,0)
    n.cross(v).normalize()
    b.crossVectors(v,n)
    const edge = (p,a) => {
      const u=radius*cos(a), w=radius*sin(a)
      return [p[0]+n.x*u+b.x*w,p[1]+n.y*u+b.y*w,p[2]+n.z*u+b.z*w]
    }
    let A=edge(start,0), B=edge(end,0)
    for(let j=1;j<=sides;j++) {
      const a=tau*j/sides, C=edge(start,a), D=edge(end,a)
      patch(color,A,C,D,B)
      A=C; B=D
    }
  }
  function collision(x,z,w,d,h) { return solid(ox+dx+x*scale,oz+dz+z*scale,w*scale,d*scale,h*scale) }
  // Painted faces stay in the solid mesh. Unmarked vertices sample the
  // white corner of the atlas, so ordinary coloured parts need no UVs.
  function paint(map) {
    const layer=layers[0]
    layer.map=map
    layer.uv=[]
    return (rect,a,b,c,d,tint=0xffffff)=>{
      if(map)layer.uv.push([layer.p.length/3,rect])
      patch(tint,a,b,c,d)
    }
  }
  function finish(shadowSide=null) {
    for (const [j,{p,c,i,map,uv}] of layers.entries()) {
      if (!i.length) continue
      const geo = new T.BufferGeometry()
      geo.setAttribute('position',new T.Float32BufferAttribute(p,3))
      geo.setAttribute('color',new T.Float32BufferAttribute(c,3))
      geo.setIndex(i)
      geo.computeVertexNormals()
      geo.computeBoundingSphere()
      const params = {vertexColors:true,side:T.DoubleSide,shadowSide}
      if(map){
        const coords=new Float32Array(p.length/3*2)
        const {width,height}=map.image
        for(const [start,region] of uv){
          const [x,y,w,h]=region
          const corners=region.length===4?[x,y,x+w,y,x+w,y+h,x,y+h]:region
          for(let i=0;i<corners.length;i+=2){
            coords[2*start+i]=corners[i]/width
            coords[2*start+i+1]=1-corners[i+1]/height
          }
        }
        geo.setAttribute('uv',new T.BufferAttribute(coords,2))
        params.map=map
      }
      const mesh = new T.Mesh(geo, j ? new T.MeshBasicMaterial(params) : new T.MeshLambertMaterial(params))
      mesh.castShadow=mesh.receiveShadow=!j
      mesh.name = name + (j ? ' • lights' : '')
      group.add(mesh)
    }
    return group
  }
  return {box,patch,disk,pole,band,collision,label,at,paint,finish}
}

// Dimensions inside these builders are in metres. Convert the geometry and
// its collision surfaces together, independently of the painted campus map.
function basketball({box,band,pole,disk,collision}){
  const {w,d,y}=surfaces.basketball, line=y*METRES, edge=.055
  box(0xd58456,0,.013,0,w*METRES,.026,d*METRES)
  box(0x247f83,0,.031,0,15,0,28)
  collision(0,0,w*METRES,d*METRES,line)
  for(const s of [-1,1]){
    box(chalk,s*7.5,line,0,edge,0,28.05)
    box(chalk,0,line,s*14,15.05,0,edge)
    const key=s*8.2, basket=s*12.425
    box(0xdf764a,0,.034,s*11.1,4.9,0,5.8)
    for(const k of [-1,1]){
      box(chalk,2.45*k,line,s*11.1,edge,0,5.8)
      box(chalk,6.60*k,line,s*12.5,edge,0,3.01)
      for(let j=0;j<4;j++)box(chalk,2.535*k,line,s*(12.21-j*.92),.17,0,edge)
    }
    box(chalk,0,line,key,4.95,0,edge)
    band(chalk,0,line,key,1.8,edge)
    const angle=Math.acos(6.6/6.75)
    band(chalk,0,line,basket,6.75,edge,-s*angle,-s*(PI-angle))
    band(chalk,0,line,basket,1.25,edge,0,-s*PI,20)
    const z=s*14.46
    box(ink,0,.135,z,.87,.22,.61)
    box(ink,0,1.665,z,.14,3.25,.14)
    box(0x237a8a,0,.86,z,.31,1.64,.31)
    pole(ink,[0,2.42,z],[0,3.32,s*12.85],.073)
    box(ink,0,3.33,s*13.56,.14,.17,1.59)
    box(chalk,0,3.425,s*12.86,1.8,1.05,.095)
    box(0x336379,0,3.425,s*12.805,1.7,.95,.036)
    box(0xb5e1d9,0,3.425,s*12.78,1.63,.89,.018)
    box(chalk,0,3.30,s*12.76,.59,.45,.04)
    box(0x478697,0,3.30,s*12.73,.51,.37,.04)
    box(scarlet,0,3.08,s*12.69,.17,.09,.18)
    band(scarlet,0,3.096,basket,.232,.028,0,tau,24)
    band(scarlet,0,3.075,basket,.232,.028,0,tau,24)
    for(let k=0;k<12;k++){
      const a=k*tau/12
      for(const dir of [-1,1])pole(chalk,round(0,3.076,basket,.22,a),
        round(0,2.68,basket,.143,a+.34*dir),.006,3)
    }
    collision(0,z,.45,.46,3.3)
  }
  box(chalk,0,line,0,15,0,edge)
  disk(0xdf764a,0,.0341,0,1.8,0,48)
  band(chalk,0,line,0,1.8,edge)
}

function volleyball({box,collision,pole}){
  const {w,d,y}=surfaces.volleyball, line=y*METRES+.006, post=4.86, tape=line+2.38
  box(0xc8503d,0,.036,0,w*METRES,.072,d*METRES)
  box(0x349976,0,line-.01,0,9,0,18)
  collision(0,0,w*METRES,d*METRES,y*METRES)
  for(const s of [-1,1]){
    box(chalk,s*4.5,line,0,.06,0,18.06)
    for(const z of [3,9])box(chalk,0,line,s*z,9.06,0,.06)
    pole(ink,[s*post,.077,0],[s*post,tape+.15,0],.053,7)
    pole(jade,[s*post,.075,0],[s*post,1.24,0],.105,8)
    box(chalk,s*post,1.17,0,.2,.063,.2)
    pole(chalk,[s*4.5,tape-.57,0],[s*4.5,tape+.76,0],.017,5)
    for(let j=0;j<4;j++)pole(scarlet,[s*4.5,tape+j*.2,0],[s*4.5,tape+j*.2+.1,0],.02,5)
    // The cat can walk under the net between the two padded supports.
    collision(s*post,0,.21,.21,tape+.15)
  }
  box(chalk,0,line,0,9,0,.053)
  const knot=(x,q)=>[x,tape-.06*(1-x*x/(post*post))-q,0]
  for(let col=0;col<=64;col++){
    const x=post*(col/32-1)
    pole(ink,knot(x,0),knot(x,1),.007,3)
    if(!col||col%4)continue
    const prev=x-post/8
    for(let row=0;row<=7;row++){
      const edge=row===0||row===7
      pole(edge?chalk:ink,knot(prev,row/7),knot(x,row/7),edge?.022:.007,4)
    }
  }
}

function football({box,band,pole,disk,collision,patch}){
  const {w,d,y}=surfaces.football, line=y*METRES, width=w*METRES, depth=d*METRES
  collision(0,0,width,depth,line)
  for(let i=0;i<16;i++)box(i%2?0x719e42:0x80ac4b,0,.018,(i-7.5)*depth/16,width,0,depth/16)
  box(chalk,0,line,0,64.1,0,.12)
  band(chalk,0,line,0,9.15,.12,0,tau,80)
  disk(chalk,0,line,0,.18)
  for(const s of [-1,1]){
    box(chalk,32*s,line,0,.12,0,90.1)
    box(chalk,0,line,s*45,64.1,0,.12)
    box(chalk,0,line,s*28.5,40.32,0,.12)
    box(chalk,0,line,s*39.5,18.32,0,.12)
    disk(chalk,0,line,s*34,.15)
    const spread=Math.acos(5.5/9.15)
    band(chalk,0,line,s*34,9.15,.12,-s*PI/2-spread,-s*PI/2+spread,28)
    for(const k of [-1,1]){
      box(chalk,k*20.16,line,s*36.75,.12,0,16.5)
      box(chalk,k*9.16,line,s*42.25,.12,0,5.5)
      box(chalk,k*3.72,1.27,s*45,.12,2.5,.12)
      pole(steel,[k*3.72,.025,s*45.98],[k*3.72,2.47,s*45],.04)
      for(let i=1;i<6;i++)pole(ivory,[k*3.72,.05,s*(45+i*.16)],[k*3.72,2.47-.4*i,s*(45+i*.16)],.01,3)
      collision(k*3.72,s*45,.15,.15,2.5)
      pole(chalk,[k*32,.03,s*45],[k*32,1.68,s*45],.032)
      patch(scarlet,[k*32,1.68,s*45],[k*32,1.24,s*45],[k*31.41,1.49,s*45.2])
      const start=Math.atan2(-s,-k)
      band(chalk,k*32,line,s*45,1,.1,start-PI/4,start+PI/4,12)
    }
    box(chalk,0,2.53,s*45,7.56,.12,.12)
    for(let i=-15;i<=15;i++)pole(ivory,[i*.247,.025,s*45.98],[i*.247,2.49,s*45],.01,3)
    for(let i=0;i<=10;i++){
      const z=s*(45.98-.98*i/10), h=.035+2.45*i/10
      pole(ivory,[-3.72,h,z],[3.72,h,z],.01,3)
    }
  }
}

function pool({box,pole,collision}){
  // Published Ashoka pool size, 25 x 21 metres. The dry apron is extra.
  const {w,d,y,deck}=surfaces.pool
  const rim=deck*METRES
  box(0xdcb597,0,.026,0,w*METRES,.052,d*METRES)
  collision(0,0,w*METRES,d*METRES,y*METRES)
  for(const s of [-1,1]){
    box(ivory,s*11,rim/2,0,1,rim,27)
    box(ivory,0,rim/2,s*13,21,rim,1)
    collision(s*11,0,1,27,rim)
    collision(0,s*13,21,1,rim)
    for(let i=0;i<27;i++)box(0xb29e82,s*11,rim+.001,i-13,1,0,.02)
    for(let i=-10;i<=10;i++)box(0xb29e82,i,rim+.001,s*13,.02,0,1)
    box(0x7d8381,s*10.66,rim+.003,0,.126,0,25.32)
    box(0x7d8381,0,rim+.003,s*12.66,21.32,0,.126)
    box(steel,s*10.66,rim+.005,0,.024,0,25.32)
    box(steel,0,rim+.005,s*12.66,21.32,0,.024)
    const z=s*9.1
    for(const v of [z-.305,z+.305]){
      const path=[[-11,rim,v],[-11,.8,v],[-10.868,.934,v],[-10.42,.934,v],[-10.3,.816,v],[-10.3,.064,v]]
      path.slice(1).forEach((point,i)=>pole(steel,path[i],point,.032,8))
      collision(-10.65,v,.83,.12,.96)
    }
    box(steel,-10.3,.172,z,.163,.045,.65)
  }
  for(let i=0;i<8;i++){
    const x=(i-3.5)*2.5
    box(steel,x,.411,13,.28,.55,.32)
    box(ivory,x,.711,13,.65,.13,.6)
    box(0x306595,x,.79,13,.71,.04,.63)
    for(const side of [-1,1]){
      pole(steel,[x+side*.224,.63,12.725],[x+side*.224,.47,12.49],.022)
      pole(steel,[x+side*.224,.47,12.49],[x+side*.224,.62,12.49],.022)
    }
    pole(steel,[x-.224,.47,12.49],[x+.224,.47,12.49],.022)
    collision(x,13,.71,.63,.81)
  }
}

// One shaded surface projects the two adjacent wings into the water. This
// keeps the reflection aligned to camera motion without a second scene pass.
function poolWater(scene){
  const {x,z,y,waterW,waterD}=surfaces.pool
  const uniforms={
    poolTime:{value:0},poolDusk:{value:0},poolDirection:{value:new T.Vector2(0,1)},
    poolWake:{value:new T.Vector3()},poolSplash:{value:new T.Vector3(0,0,10)}
  }
  for(const [key,label,side] of [['poolEast','RH 5',-1],['poolWest','Sports',1]]){
    const [,cx,cz,w,d,h,turn]=blocks.find(b=>b[7]===label)
    const dx=(turn%2?d:w)/2, dz=(turn%2?w:d)/2
    uniforms[key]={value:new T.Vector4(cx+side*dx-x,cz-dz-z,cz+dz-z,h).multiplyScalar(METRES)}
  }
  const material=new T.MeshLambertMaterial()
  material.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,uniforms)
    shader.vertexShader='varying vec2 vPool; varying vec3 vPoolRay;\n'+shader.vertexShader
      .replace('#include <begin_vertex>',`
        #include <begin_vertex>
        vPool=position.xz*${METRES};
        vPoolRay=(modelMatrix*vec4(position,1.)).xyz-cameraPosition;
      `)
    shader.fragmentShader=`
      varying vec2 vPool;
      varying vec3 vPoolRay;
      uniform float poolTime,poolDusk;
      uniform vec2 poolDirection;
      uniform vec3 poolWake,poolSplash;
      uniform vec4 poolEast,poolWest;
      vec3 reflection(vec3 ray){
        float height=clamp(ray.y*1.45,0.,1.);
        vec3 sky=mix(vec3(.96,.82,.69),vec3(.26,.52,.80),height);
        sky=mix(sky,mix(vec3(.98,.46,.32),vec3(.16,.19,.39),height),poolDusk);
        vec4 wall=ray.x>0.?poolEast:poolWest;
        float distanceToWall=abs(wall.x-vPool.x)/max(.01,abs(ray.x));
        vec2 hit=vec2(vPool.y,0.)+ray.zy*distanceToWall;
        float edge=min(min(hit.x-wall.y,wall.z-hit.x),wall.w-hit.y);
        float bays=ray.x>0.?3.1:8.8;
        vec2 grid=abs(fract(vec2((hit.x-wall.y)/bays,hit.y/3.45))-.5);
        float opening=1.-smoothstep(.18,.25,max(grid.x,grid.y*.76));
        if(ray.x<0.)opening=1.-smoothstep(.096,.123,grid.x);
        vec3 brick=mix(vec3(.41,.217,.15),vec3(.099,.16,.215),opening);
        brick+=vec3(.07,.04,.01)*smoothstep(.44,.5,grid.y);
        return mix(sky,brick,smoothstep(-.18,.16,edge)*.79);
      }
    `+shader.fragmentShader
      .replace('#include <color_fragment>',`
        vec2 p=vPool;
        vec3 ray=normalize(vPoolRay);
        float t=poolTime;
        vec3 waves=sin(vec3(dot(p,vec2(2.69,4.11))+t*.93,
          dot(p,vec2(-7.21,4.29))-t*1.31,dot(p,vec2(12.61,8.2))+t*1.89));
        vec2 delta=p-poolWake.xy;
        float r=length(delta);
        // Short paddle strokes radiate from the shoulders. The trailing
        // ripples diverge behind the swimmer in the direction of travel.
        float behind=-dot(delta,poolDirection);
        float along=abs(dot(delta,vec2(-poolDirection.y,poolDirection.x)));
        float wakeEdge=along-.13-.48*max(0.,behind)+.019*waves.y;
        float tail=poolWake.z*exp(-1.63*max(0.,behind)-38.*wakeEdge*wakeEdge);
        tail*=smoothstep(-.22,.12,behind);
        float wake=poolWake.z*exp(-2.91*r)*sin(r*22.-t*13.+.44*waves.y);
        wake+=tail*sin(wakeEdge*19.+.39*waves.z);
        vec2 splash=p-poolSplash.xy;
        float radius=length(splash);
        float crest=radius-.13-1.34*poolSplash.z+.012*waves.x;
        float ring=(1.-smoothstep(.11,1.86,poolSplash.z))*exp(-102.*crest*crest);
        vec2 slope=vec2(.014*waves.x+.009*waves.y,.011*waves.x-.013*waves.z);
        slope+=wake*.049*delta/max(.03,r)+ring*.047*splash/max(.03,radius);
        vec2 q=p+slope*1.1;
        float axis=abs(fract(q.x*.4)-.5)*2.5;
        float lane=min(max(axis-.088,abs(q.y)-10.5),max(axis-.49,abs(abs(q.y)-10.5)-.088));
        float aa=clamp(fwidth(lane)*.7,.004,.19);
        vec3 water=mix(vec3(.016,.13,.24),vec3(.09,.56,.79),smoothstep(-aa,aa,lane));
        float light=.98+.09*sin(q.y*5.+waves.x)*waves.y+.055*waves.z;
        diffuseColor.rgb=water*light;
      `)
      .replace('#include <opaque_fragment>',`
        vec3 surface=normalize(vec3(slope.x,1.,slope.y));
        vec3 mirror=reflect(ray,surface);
        float glancing=pow(1.-max(0.,dot(-ray,surface)),3.);
        vec3 sun=normalize(vec3(-.6-.12*poolDusk,.47-.21*poolDusk,.78));
        float glint=pow(max(0.,dot(mirror,sun)),256.);
        outgoingLight=mix(outgoingLight,reflection(mirror),.12+.62*glancing);
        outgoingLight+=vec3(1.,.82,.57)*glint*.56;
        outgoingLight+=vec3(.79,.93,1.)*(.14*ring+.13*max(0.,wake)+.15*tail);
        #include <opaque_fragment>
      `)
  }
  const water=new T.Mesh(new T.PlaneGeometry(waterW,waterD).rotateX(-PI/2),material)
  water.name='Swimming pool · lane markers and reflections'
  water.position.set(x,y,z)
  water.receiveShadow=true
  scene.add(water)
  let entry=-10,swimming=false
  function update(t,dusk,player,camera,state){
    uniforms.poolTime.value=t
    uniforms.poolDusk.value=dusk||0
    const u=(player.x-x)*METRES,v=(player.z-z)*METRES
    const depth=state?.swim||0,active=state?.swimPhase==='splash'||depth>0
    if(active&&!swimming){
      entry=t
      uniforms.poolSplash.value.set(u,v,0)
    }
    swimming=active
    const heading=state?.swimHeading||0
    uniforms.poolDirection.value.set(sin(heading),cos(heading))
    uniforms.poolSplash.value.z=Math.min(10,Math.max(0,t-entry))
    uniforms.poolWake.value.set(u,v,depth)
  }
  return {update}
}

const stageX = centre.x, stageRadius = 5.85*PLAN, stageHeight = .08
const tierDepth = 1.7*PLAN, rise = .35, tiers = 4
const outerRadius = stageRadius + tiers * tierDepth
const stepAngle = tau / 64, halfSpan = 12 * stepAngle
const tolerance = 1e-7

// Project the point onto the normal of its nearest chord. The steps and
// stage use the same 64-sided polygon, including at the four aisle corners.
export function amphitheatreHeight(x,z) {
  const dx = abs(x-stageX), dz = abs(z)
  if (dx>outerRadius+tolerance || dz>outerRadius+tolerance) return 0
  const angle = Math.atan2(dz,dx)
  const offset = angle % stepAngle - stepAngle/2
  const r = hypot(dx,dz) * cos(offset) / cos(stepAngle/2) - tolerance
  if (r<=stageRadius) return stageHeight
  if (angle>halfSpan+tolerance || r>outerRadius) return 0
  return rise * Math.ceil((r-stageRadius)/tierDepth)
}

// One running bond, in large honed slabs on the apron and small fired
// brick on the risers. Both live on the same opaque, shadow-receiving mesh.
function terraceStone() {
  if(typeof document==='undefined')return
  const canvas=document.createElement('canvas')
  canvas.width=canvas.height=768
  const c=canvas.getContext('2d')
  let seed=8503
  const random=()=>((seed=seed*16807%2147483647)/2147483647)
  const rect=(color,x,y,w,h)=>{c.fillStyle=color;c.fillRect(x,y,w,h)}
  const tones=['#efe8dd','#e8e2d4','#f5ede0','#eae2d6','#f2e6d6']
  rect('#b8aa9b',0,0,768,768)
  for(let j=0;j<8;j++)for(let i=0;i<6;i++){
    const x=i*128,y=j*96
    const fill=c.createLinearGradient(x,y,x+54,y+96)
    for(const t of [0,.44,1])fill.addColorStop(t,tones[Math.floor(random()*tones.length)])
    rect(fill,x+.42,y+.42,127.16,95.16)
    rect('#fffcef9b',x+1,y+1,126,1)
    rect('#fffceb88',x+1,y+2,1,93)
    rect('#826f5a1d',x+1,y+94,126,1)
    // Small cream veins, inclusions and softened arrises in the cut stone.
    for(let k=0;k<22;k++){
      const a=x+18+random()*92,b=y+8+random()*80
      c.fillStyle=k%2?'#ab846312':'#fffdf132'
      c.beginPath()
      c.ellipse(a,b,3+random()*13,.6+random()*2,-.2,0,tau)
      c.fill()
    }
    for(let k=0;k<86;k++){
      const a=x+random()*124,b=y+random()*94
      rect(k%3?'#fff9e942':'#735d4736',a,b,random()*2+.42,random()+.38)
    }
  }
  // Give alternate courses a half-stone offset, wrapping the cut end.
  const pixels=c.getImageData(0,0,768,768)
  for(let i=0;i<pixels.data.length;i+=4){
    const fleck=(random()-.5)*11
    for(let j=0;j<3;j++)pixels.data[i+j]+=fleck
  }
  c.putImageData(pixels,0,0)
  for(let y=96;y<768;y+=192){
    c.putImageData(pixels,64,0,0,y,704,96)
    c.putImageData(pixels,-704,0,704,y,64,96)
  }
  const map=new T.CanvasTexture(canvas)
  map.colorSpace=T.SRGBColorSpace
  map.wrapS=map.wrapT=T.RepeatWrapping
  map.anisotropy=4
  return map
}

function amphitheatre(p) {
  const paint=p.paint(terraceStone())
  const point = (i,r,h=stageHeight) => round(0,h,0,r,i*stepAngle)
  const ring = (i,r1,r2,color,h=stageHeight,uv=[4,12,120,66]) =>
    paint(uv,point(i,r1,h),point(i+1,r1,h),point(i+1,r2,h),point(i,r2,h),color)
  const face = (i,r,lo,hi,color,uv=[4,12,120,66]) =>
    paint(uv,point(i,r,hi),point(i+1,r,hi),point(i+1,r,lo),point(i,r,lo),color)

  // Project an uninterrupted bed of stone across the polygon. The service
  // channel and cut border are flush so paws sit on the exact contact plane.
  const uv=([x,,z])=>[64+x*80,48+z*80]
  const mid=[0,stageHeight,0],rim=stageRadius-.76
  for (let i=0;i<64;i++) {
    const a=point(i,rim),b=point(i+1,rim)
    paint([...uv(mid),...uv(b),...uv(a)],mid,b,a,null,0xffe6c2)
    ring(i,rim,rim+.035,0x756256)
    ring(i,rim+.035,rim+.17,0xac9580,stageHeight,[0,0,256,96])
    ring(i,rim+.17,rim+.20,0x665449)
    // Four short stage-tape marks by the aisle mouths. Cut the strips
    // into the paving along each chord, without a raised decal or overlap.
    const x=(i%3)*256
    if(i%32===12||i%32===19){
      const edge=(t,r)=>{
        const a=point(i,r),b=point(i+1,r)
        return a.map((v,j)=>v+t*(b[j]-v))
      }
      const strip=(lo,hi,width)=>{
        const left=.5-width,right=.5+width
        for(const [u,v,tint] of [[0,left,biscuit],[left,right,chalk],[right,1,biscuit]])
          paint([x+u*256,4,(v-u)*256,88],edge(u,lo),edge(v,lo),edge(v,hi),edge(u,hi),tint)
      }
      ring(i,rim+.20,rim+.36,biscuit,stageHeight,[x,0,256,27])
      strip(rim+.36,rim+.41,.11)
      strip(rim+.41,rim+.59,.016)
      ring(i,rim+.59,stageRadius,biscuit,stageHeight,[x,67,256,29])
    }else ring(i,rim+.20,stageRadius,biscuit,stageHeight,[x,0,256,96])
    face(i,stageRadius,0,stageHeight,clay,[0,0,512,96])
  }

  for (const center of [0,32]) {
    for (let row=0;row<tiers;row++) {
      const r = stageRadius + row*tierDepth, end = r+tierDepth
      const h = (row+1)*rise, base = row ? row*rise : stageHeight
      for (let i=center-12;i<center+12;i++) {
        const course=(4+row)*128
        face(i,r,h-.1,base,clay,[i*course,row*192,course,192])
        face(i,r,h-.065,h-.1,0x8b4230)
        face(i,r,h,h-.065,0xf4d6b2,[i*128,10,128,64])
        ring(i,r,r+.22,0xffe6bc,h,[i*128,0,128,96])
        ring(i,r+.22,end-.1,0xebb896,h,[i*256,row*96,256,480])
        ring(i,end-.1,end,0xb97856,h)
        if (row===tiers-1) face(i,end,0,h,clay,[i*1024,0,1024,1056])
      }
      for (const edge of [center-12,center+12]) {
        const [a,b] = edge<center ? [end,r] : [r,end]
        paint([0,0,1536,(row+1)*288],point(edge,a,0),point(edge,b,0),point(edge,b,h-.065),point(edge,a,h-.065),clay)
        paint([0,12,384,48],point(edge,a,h-.065),point(edge,b,h-.065),point(edge,b,h),point(edge,a,h),0xf4d6b2)
      }
    }
  }
}

const eaves = surfaces.food.eaves

// One original paint sheet covers the court. The left half is a plan view
// with the contact shadows of the furniture painted into the stone paving.
// The right half holds woven cane, the two kitchens and cast plaster.
function courtPaint(p) {
  if(typeof document==='undefined')return {face:p.paint(),shade(){}}
  const canvas=document.createElement('canvas')
  canvas.width=canvas.height=1024
  const c=canvas.getContext('2d')
  const rect=(color,x,y,w,h)=>{c.fillStyle=color;c.fillRect(x,y,w,h)}
  let seed=641
  const random=()=>((seed=seed*16807%2147483647)/2147483647)
  function wash(x,y,w,h,colors){
    const fill=c.createLinearGradient(x,y,x,y+h)
    colors.forEach((v,i)=>fill.addColorStop(i/(colors.length-1),v))
    rect(fill,x,y,w,h)
  }
  function oval(color,x,y,w,h){
    c.fillStyle=color
    c.beginPath();c.ellipse(x,y,w,h,0,0,tau);c.fill()
  }
  rect('#fff',0,0,1024,1024)
  rect('#af7050',3,4,506,1010)
  const tones=['#d4ac88','#d2aa85','#deb793','#cda07b','#dcb08a']
  for(let j=0;j<56;j++)for(let i=0;i<28;i++){
    const x=4+18*i,y=5+18*j
    const edging=i===0||i===27||j===0||j===55||i===7
    rect(edging?'#c68358':tones[Math.floor(random()*tones.length)],x,y,17.83,17.83)
    rect('#fff9dc29',x,y,17.6,1.28)
    rect('#fff9dc25',x,y,1.23,17.5)
  }
  // Split strips run diagonally across the bamboo lattice. Finer fibres
  // merge into a warm, low-contrast ground at a distance.
  rect('#d59e60',520,4,496,264)
  for(let i=0;i<61;i++){
    const x=520+i*8
    rect(i%3?'#e9bb7a':'#e2ae69',x,4,7.2,264)
    rect('#fff1c586',x,4,1,264)
    for(let j=0;j<9;j++)rect('#8a552053',x+random()*6,4+random()*233,.8,random()*32)
  }
  c.save();c.beginPath();c.rect(520,4,496,264);c.clip()
  for(const side of [-1,1])for(let i=-5;i<14;i++){
    c.save();c.translate(528+60*i,4);c.transform(1,0,side*.94,1,0,0)
    rect('#78401c67',-7,0,12,270)
    rect('#c78840',-3,0,6,270)
    rect('#ffe3a0',-2,0,1.6,270);c.restore()
  }
  c.restore()
  for(let k=0;k<2;k++){
    c.save();c.translate(528,280+140*k)
    wash(0,0,480,124,['#4b3027','#bd7341','#fbc676','#98623d'])
    for(let j=0;j<8;j++)for(let i=0;i<17;i++){
      const x=i*29,y=j*16
      rect('#3e231a4f',x,y,28,15)
      rect('#ffcb9457',x,y+1,27,1)
    }
    for(const x of [19,257,395]){
      wash(x,5,67,103,['#54352d','#9f6442','#544542','#392d2f'])
      for(const y of [36,66,95]){
        for(let i=0;i<5;i++){
          const h=random()*11+7,u=x+i*12.5+4
          rect(['#e4ce97','#993e29','#df892e','#9ca071','#8ea793'][i],u,y-h,8,h)
          rect('#eed9b5',u,y-h-2,8,2)
          rect('#ffe7a593',u+1,y-h+3,2,h-6)
        }
        rect('#40252a',x,y,67,5)
        rect('#ffd888',x,y,65,1)
      }
    }
    // Copper canopy over the cooking surface and a row of small pans.
    wash(121,4,122,28,['#483333','#824628','#ffca78','#703a27'])
    rect('#fff1b0',130,32,104,3)
    for(let i=0;i<5;i++){
      const x=130+21*i,y=71-8*(i%2)
      rect('#523830',x,35,3,y-35)
      oval('#eeaa61',x+1,y+1,10,10)
      oval(i%2?'#784328':'#433437',x,y,10,10)
      oval('#a16a3c',x+1,y-2,7,6)
    }
    wash(0,103,480,21,['#4a3028','#a87455','#432a28'])
    for(const x of [87,336]){
      const light=c.createRadialGradient(x,65,3,x,65,80)
      light.addColorStop(0,'#ffe78a9b');light.addColorStop(1,'#ff963300')
      rect(light,x-76,2,151,119)
    }
    c.restore()
  }
  wash(520,560,488,211,['#dfbf99','#ffebc8','#fff2d6','#ffe4c0','#ca9e7b'])
  for(let j=0;j<47;j++){
    rect('#9b5c353d',521,561+j*4.5,485,.85)
    rect('#fffdf8cd',521,562+j*4.5,485,1.15)
  }
  for(let i=0;i<23500;i++){
    const x=4+random()*1004,y=6+random()*1007
    rect(i%3?'#faf1d52d':'#60322b32',x,y,random()*1.9+.35,.85)
  }
  // The clock is read from the open side of the serving lane.
  c.save();c.translate(644,894)
  oval('#fff7cf',0,0,113,113)
  for(let i=0;i<60;i++){
    c.rotate(PI/30)
    rect(i%5?'#ac895f':'#35282a',i%5?-1:-3,-103,i%5?2:6,i%5?7:18)
  }
  c.rotate(-.78);rect('#442529',-4,-83,8,94)
  c.rotate(-2.54);rect('#442529',-6,-56,12,63);oval('#c65b2a',0,0,8,8);c.restore()
  wash(768,784,244,229,['#75452c','#a26938','#dba15d','#926139','#643924'])
  for(let i=0;i<690;i++){
    rect(i%2?'#48291244':'#f9c78347',769+random()*193,785+random()*225,10+random()*40,1.1)
  }
  // Small recycled inclusions in otherwise quiet pale tabletops.
  rect('#ede0c6',777,780,233,106)
  for(let i=0;i<1950;i++){
    rect(['#62382c77','#47735d8c','#fffcde','#b55d3d75','#efe6d0'][i%5],
      779+random()*227,782+random()*101,random()*1.9+.65,random()*1.05+.6)
  }
  const map=new T.CanvasTexture(canvas)
  map.colorSpace=T.SRGBColorSpace
  map.anisotropy=4
  const {w,d}=surfaces.food
  function shade(x,z,r,s=r,tone='#48232a90'){
    c.save();c.translate(256+x*504/w,509+z*1008/d);c.scale(r*504/w,s*1008/d)
    const gradient=c.createRadialGradient(0,0,0,0,0,1)
    gradient.addColorStop(0,tone);gradient.addColorStop(1,'#44212b00')
    rect(gradient,-1,-1,2,2);c.restore()
  }
  return {face:p.paint(map),shade}
}

function canopy({patch,pole,disk,collision},{face,shade}) {
  // Four leaves touch the original support line at their folds. The
  // opposite eave dips as the public side curls out over the tables.
  function leaf(i,j){
    const u=i/6,t=j/6
    const lift=abs(sin(PI*t))
    const sweep=sin(PI*t/2)
    const x=(9.18*u-7.78)*PLAN+lift*(5.3*u-.7)+2.16*sweep*u
    const y=eaves+u-1+(3.29-1.58*lift)*sin(PI*u)+(5.7*u-1.07)*lift+.82*sweep*u
    const z=(t-2)*6.9*PLAN+2.8*(u-.4)*sin(2*PI*t)+1.89*sin(PI*u)*cos(PI*t/2)
    return [x,y,z]
  }
  const low=([x,y,z],d)=>[x,y-d,z]
  for(let j=0;j<24;j++)for(let i=0;i<6;i++){
    const a=leaf(i,j),b=leaf(i+1,j),c=leaf(i+1,j+1),d=leaf(i,j+1)
    face([528,10,480,252],a,b,c,d)
    if(i%2===0)pole(wood,low(a,.07),low(d,.07),i===0?.124:.074,5)
    if(j%2===0)pole(bamboo,low(a,.07),low(b,.07),j%6===0?.14:.075,6)
    if(j===23)pole(bamboo,low(c,.07),low(d,.07),.143,6)
    const [u,v]=j%12<6?[a,c]:[b,d]
    pole(cane,low(u,.058),low(v,.058),.051,4)
    if(i===5){
      pole(wood,b,c,.133,6)
      pole(cane,low(b,.2),low(c,.2),.073,6)
    }
  }
  // Lamps hang at the crests of the folded ribs, clear of the service lane.
  for(const j of [3,9,15,21]){
    const [x,y,z]=leaf(3,j)
    pole(ink,[x,y,z],[x,y-1.6,z],.023,4)
    disk(0xffdb82,x,y-1.78,z,.217,.43,8,true)
    disk(0x75412b,x,y-1.57,z,.201,.16,8)
    for(let i=0;i<12;i++){
      const a=i*PI/6,b=a+PI/6
      patch(i%2?0xc57c36:0xe6a558,round(x,y-1.54,z,.157,a),round(x,y-1.54,z,.157,b),
        round(x,y-2.08,z,.541,b),round(x,y-2.08,z,.541,a))
    }
    disk(0xffe69b,x,y-2.082,z,.502,0,12,true)
  }
  for(const j of [0,12,24])for(const x of [-7.35*PLAN,.45*PLAN]){
    const z=(j/6-2)*6.9*PLAN,socket=[x,1.44,z],side=x<0?0:6
    shade(x,z,1.11)
    disk(0xb97a52,x,.31,z,.29,.31,8)
    disk(sandstone,x,.38,z,.325,.09,8)
    pole(bamboo,[x,.32,z],socket,.16,8)
    pole(cane,socket,leaf(side,j),.129,7)
    pole(bamboo,socket,leaf(3,j),.102,7)
    for(const k of [-1,1]){
      if(j+k<0||j+k>24)continue
      const joint=leaf(side,j+2*k)
      pole(cane,socket,joint,.11,7)
      pole(bamboo,socket,leaf(3,j+2*k),.071,5)
      pole(wood,leaf(side,j),joint,.086,5)
    }
    for(const y of [1.19,1.33,1.47])disk(wood,x,y,z,.2,.055,8)
    collision(x,z,.4,.4,eaves)
  }
}

function festoon({pole,disk,collision}) {
  const bulbs = [0xfff1ad,0xffab49,0xfff8d2,0xff7752]
  function strand(x,z,X,Z,count) {
    function cord(t) {
      return [x+(X-x)*t,eaves-2.15*t*(1-t),z+(Z-z)*t]
    }
    let last=cord(0)
    for(let i=1;i<=count;i++) {
      const next = cord(i/count)
      pole(ink,last,next,.02,4)
      last=next
      if(i===count) continue
      const [u,h,v]=next
      disk(ink,u,h,v,.046,.103,5)
      disk(bulbs[i%4],u,h-.092,v,.095,.156,6,true)
    }
  }
  const x=7.37*PLAN,inner=1.4*PLAN,span=13.8*PLAN
  for(const z of [-span,0,span]){
    disk(wood,x,eaves+.21,z,.117,eaves+.18,7)
    disk(amber,x,eaves+.26,z,.152,.105,7)
    disk(bamboo,x,.32,z,.212,.32,7)
    collision(x,z,.27,.27,eaves+.26)
    strand(inner,z,x,z,11)
    if(z===span)continue
    strand(x,z,x,z+span,21)
    strand(inner,z,inner,z+span,21)
  }
}

// Atlas the chalkboard with the shop name. The two faces sit at different
// depths under the awning, and still share a single draw call per stall.
function chalkboard(c,tea){
  c.save()
  c.translate(0,236)
  c.fillStyle='#183c39'
  c.fillRect(0,0,410,276)
  c.strokeStyle='#9aaf87'
  c.lineWidth=2
  c.strokeRect(9,9,392,258)
  c.translate(205,138)
  c.rotate(-.017)
  function line(path,tone='#ffcc6b',width=3){
    c.strokeStyle=tone
    c.lineJoin=c.lineCap='round'
    c.lineWidth=width
    c.stroke(new Path2D(path))
  }
  function letter(word,x,y,size,tone='#fff8d8',width=348){
    c.font='italic 650 '+size+'px Newsreader, Georgia, serif'
    c.fillStyle=tone
    c.fillText(word,x,y,width)
  }
  if(tea){
    letter('Chai',-33,-66,54,'#ffcf72')
    // Steam curls over a little earthen cup.
    line('M40 -86Q63 -81 84 -86L75 -59Q64 -54 51 -59ZM38 -90Q59 -94 86 -90')
    line('M58 -102Q62 -107 57 -113M70 -101Q75 -110 69 -116','#fff8d8')
    letter('Honey chilli potatoes',0,13,39)
    letter('Jalebi',-29,92,54,'#ffdf8d')
    line('M56 78C41 36 128 50 90 91S24 60 75 57S98 103 67 82S88 57 79 75','#ffae50',5)
  }else{
    letter('Masala dosa',0,-58,51,'#ffcf72')
    line('M-77 14L-28 -18L93 1L53 28ZM-76 14Q-67 -9 -28 -18M55 28Q54 8 93 1Q109 21 55 28')
    line('M-93 21Q-78 41 27 36Q123 35 113 13','#fff8d8')
    letter('Sambar rice',0,99,46)
  }
  for(const s of [-1,1]){
    c.scale(s,1)
    line('M137 -80L167 -81M132 -89L157 -99M132 -72L156 -61','#c0cf98')
  }
  c.restore()
}
function sign(label,title,z,paint) {
  if (typeof document==='undefined') return
  const canvas=document.createElement('canvas')
  canvas.width=1024
  canvas.height=512
  const c=canvas.getContext('2d')
  c.fillStyle='#'+paint.toString(16).padStart(6,'0')
  c.fillRect(0,0,1024,224)
  c.strokeStyle='#ffcf75'
  c.lineWidth=6
  c.strokeRect(10,10,1004,204)
  for(const x of [142,882]) {
    c.save()
    c.translate(x,112)
    for (let i=0;i<8;i++) {
      c.fillStyle=i%2?'#ffb945':'#fff1c6'
      c.beginPath()
      c.moveTo(0,-15)
      c.lineTo(12,-37)
      c.lineTo(0,-67)
      c.lineTo(-12,-37)
      c.fill()
      c.rotate(PI/4)
    }
    c.restore()
  }
  c.font='italic bold 186px Georgia, serif'
  c.textAlign='center'
  c.fillStyle='#642e23'
  c.fillText(title,515,177,584)
  c.fillStyle='#fff3c4'
  c.fillText(title,511,169,584)
  chalkboard(c,title==='Dhaba')
  const map=new T.CanvasTexture(canvas)
  map.colorSpace=T.SRGBColorSpace
  map.anisotropy=4
  const geometry=new T.BufferGeometry()
  const vertices=[],uv=[],indices=[]
  function face(x,y,depth,w,h,pixelWidth,start,end){
    const i=vertices.length/3
    for(const v of [-1,1])for(const u of [-1,1]){
      vertices.push(x+u*w/2,y+v*h/2,depth)
      uv.push((u<0?1:pixelWidth-1)/1024,1-(v>0?start+1:end-1)/512)
    }
    indices.push(i,i+1,i+2,i+2,i+1,i+3)
  }
  face(0,0,0,5.5,1.2,1024,0,224)
  face(1.02,-1.36,-.625,1.54,1.05,410,236,512)
  geometry.setAttribute('position',new T.Float32BufferAttribute(vertices,3))
  geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  geometry.setIndex(indices)
  const mesh=new T.Mesh(geometry,new T.MeshBasicMaterial({map}))
  mesh.rotation.y=PI/2
  mesh.name=title
  label(mesh,-3.08,3.17,z)
}

// A continuous cast kitchen with a rolled end and a sun screen of
// standing timber fins. The square plinth follows the old shutter footprint.
function pod({box,patch,pole},{face,shade},x,z,s,clock){
  const front=x+2.365,back=x-2.185,end=z+s*3.915
  box(0x8a5f45,x+.09,.142,z,4.55,.28,7.83)
  shade(x+.39,z,4.32,8.17)
  const edge=[[front,z-s*3.915]]
  for(const k of [1,-1])for(let i=0;i<=6;i++){
    const a=(k>0?0:PI/2)+PI*i/12
    edge.push([(k>0?front-1.46:back+1.46)+1.46*cos(a),end+s*1.46*(sin(a)-1)])
  }
  edge.push([back,z-s*3.915])
  const at=([u,v],h)=>[u,h,v]
  for(let i=0;i<edge.length-1;i++){
    const a=edge[i],b=edge[i+1]
    face([528,565,470,200],at(a,4.46),at(b,4.46),at(b,.284),at(a,.284))
    patch(0xa26842,at(a,4.46),at(b,4.46),at(b,4.56),at(a,4.56))
    patch(ivory,at(a,4.56),at(b,4.56),at(b,4.71),at(a,4.71))
    patch(0xddb486,at(a,4.71),at(b,4.71),[x,4.71,z])
  }
  patch(0xddb486,at(edge[0],4.71),at(edge.at(-1),4.71),[x,4.71,z])
  for(let i=0;i<11;i++){
    const u=front+.082,v=z+s*(i*.377-3.8)
    const a=v-.096,b=v+.096
    box(i%3?0xb8793c:0x9a5f32,u,2.37,v,.23,4.16,.19)
    face([772,898,222,106],[u+.12,4.45,a],[u+.12,.29,a],[u+.12,.29,b],[u+.12,4.45,b])
  }
  if(clock){
    const u=front+.137,v=z+s*1.55,h=3.01,r=.853
    // Recess the dial a little inside a dark enamel rim.
    const rim=t=>[u,h+r*sin(t),v+r*cos(t)]
    pole(0x603e2b,[front-.02,h,v],[u+.027,h,v],r,32)
    for(let i=0;i<32;i++){
      const a=i*PI/16,b=a+PI/16
      face([644,894,644-113*cos(a),894-113*sin(a),644-113*cos(b),894-113*sin(b)],
        [u,h,v],rim(a),rim(b))
      pole(0x493734,rim(a),rim(b),.049,4)
    }
  }
  // A few trailing plants break the repeated fins. Shorter stems over
  // the clock keep its silhouette readable from across the cafe.
  const a=front-.18,b=z+s*1.51
  box(0x72422a,a-.286,4.82,b,.76,.27,2.21)
  for(let i=0;i<9;i++){
    const t=2.4*i+z,l=.91+1.17*abs(cos(2*t))
    const root=b+s*(i*.24-.95),length=clock&&i<8?.52+.36*abs(sin(t)):l
    let base=[a-.18,4.929,root]
    for(let j=1;j<=5;j++){
      const f=j/5,u=front-.35+.65*sin(1.87*f)+.093*cos(t)
      const tip=[u,4.977+.36*sin(PI*f)-length*f*f,root+.19*f*sin(t*2)]
      patch(0x4c642f,base,tip,[u,tip[1],tip[2]+.023],[base[0],base[1],base[2]+.023])
      for(const dir of [-1,1]){
        const reach=.46-.21*f,w=.135-.047*f
        const [x0,y0,z0]=base
        const mid=[x0+reach*.53,y0+.096+sin(t)*.11,z0+dir*.13]
        const point=[x0+reach,y0+.28-f*.49,z0+dir*reach]
        patch([0x699343,0x9cb94b,0x7caa47,0x526b34][(i+j+dir+1)%4],base,
          [mid[0]+.065,mid[1]+w,mid[2]-w],point,[mid[0]-.056,mid[1]-w,mid[2]+w])
      }
      base=tip
    }
  }
}

function stall(p,painted,z,title,paint,trim) {
  const {box,patch,pole,disk,collision,label}=p
  const {face}=painted
  const tea=title==='Dhaba'
  // The serving wall is behind the pass. Keep the old ledge and its free
  // centre, with a deep shadow line below the stone lip.
  box(0xeccea4,-5.915,1.8,z,2.53,3.58,9.3)
  box(0x9d673f,-5.55,3.66,z,3.55,.21,9.48)
  box(ivory,-5.55,3.75,z,3.63,.13,9.54)
  box(0x633c30,-4,3.045,z,1.53,1.085,8.85)
  face([530,282+140*Number(!tea),476,120],
    [-4.628,2.65,z+4.26],[-4.628,2.65,z-4.26],[-4.628,.94,z-4.26],[-4.628,.94,z+4.26])
  box(wood,-3.7,.52,z,.69,.92,8.5)
  box(0x56342a,-3.32,.55,z,.09,.73,8.5)
  for(let i=-15;i<=15;i++){
    const v=z+i*.27
    box(i%3?paint:trim,-3.26,.55,v,.06,.69,.234)
    patch(0xffcb81,[-3.226,.888,v-.12],[-3.226,.888,v+.12],[-3.226,.851,v+.12],[-3.226,.851,v-.12])
  }
  box(0x6b422b,-3.47,1,z,1.03,.14,8.84)
  box(0xf3dfbc,-3.47,1.097,z,1.08,.067,8.88)
  box(cane,-3.006,1.023,z,.087,.036,8.74)
  for(const h of [.176,.928])box(0xbb7949,-3.273,h,z,.095,.064,8.42)
  collision(-5.52,z,3.32,9.3,3.76)
  collision(-3.41,z,.96,8.84,1.13)
  for(const s of [-1,1]) {
    box(wood,-4.037,1.81,z+s*4.39,1.276,3.52,.36)
    box(cane,-3.378,1.82,z+s*4.39,.08,3.46,.19)
    collision(-3.66,z+s*4.39,.5,.36,3.57)
    const v=z+s*2.28
    pole(ink,[-3.47,2.64,v],[-3.47,2.27,v],.021)
    disk(0xffda76,-3.47,2.216,v,.132,.143,8,true)
    disk(0xffd880,-3.47,2.227,v,.288,.029,10,true)
    for(let i=0;i<10;i++){
      const a=i*tau/10,b=a+tau/10
      patch(tea?0xc06635:0x417575,round(-3.47,2.38,v,.091,a),round(-3.47,2.38,v,.091,b),
        round(-3.47,2.22,v,.297,b),round(-3.47,2.22,v,.297,a))
    }
  }
  // A slender brass drip edge and a lit soffit below the painted sign.
  box(wood,-3.46,2.514,z,1.78,.116,9.26)
  box(cane,-2.56,2.534,z,.083,.096,9.3)
  box(0x904a29,-3.24,3.17,z,.28,1.36,5.68)
  for(const s of [-1,1])pole(bamboo,[-3.3,3.1,z+2.5*s],[-4,3.65,z+2.5*s],.055)
  patch(0xffdf89,[-2.75,2.45,z-4.28],[-2.83,2.45,z-4.28],[-2.83,2.45,z+4.28],[-2.75,2.45,z+4.28],true)
  sign(label,title,z,paint)

  box(cane,-3.83,1.81,z-1.02,.11,1.18,1.66)
  box(0x174444,-3.75,1.81,z-1.02,.07,1.05,1.54)
  for(const v of [z-1.67,z-.36])pole(wood,[-3.841,2.36,v],[-4.12,2.51,v],.025)
  if(tea){
    box(bamboo,-4.112,1.4,z+2.4,.98,.084,2.69)
    for(let i=0;i<7;i++) {
      const v=z+1.32+i*.36, color=[0xc85432,0x96a450,amber,jade][i%4]
      disk(color,-3.91,1.76,v,.103,.32,7)
      disk(color,-3.91,1.88,v,.052,.12,7)
      disk(ivory,-3.91,1.9,v,.056,.044,6)
      disk(0xffedc1,-3.91,1.666,v,.107,.11,7)
    }
  }else{
    // Two metal filter-coffee urns with short taps and stacked tumblers.
    for(const v of [z+1.46,z+2.065]){
      disk(0x657878,-3.524,1.24,v,.241,.111,10)
      disk(0xc89964,-3.524,1.863,v,.205,.626,12)
      for(const h of [1.36,1.79,1.86])disk(steel,-3.524,h,v,.223,.042,12)
      disk(0x70442b,-3.524,1.943,v,.065,.077,7)
      box(steel,-3.245,1.385,v,.202,.056,.068)
      box(ink,-3.154,1.435,v,.054,.182,.052)
    }
    for(let i=0;i<3;i++)disk(steel,-3.51,1.31,z+2.62+i*.25,.089,.183,8)
  }
  for(let i=0;i<3;i++) {
    const v=z-3.56+i*.45
    disk(steel,-3.29,1.29,v,.19,.16,8)
    disk([amber,0xa2c344,scarlet][i],-3.29,1.298,v,.15,0,8)
    disk(i%2?steel:ivory,-3.35,1.2+i*.07,z+3.66,.23,.068,9)
  }
}

const cafeScale=1.37,outerRow=15.54,stoolRadius=1.237,tableHeight=.85
const cafeRow=i=>6.37+7.73*i
// The umbrella-free table behind Toofan. Sit across the sightline from
// Mess Lawns so one guest does not hide the other.
const chaiRow=1
export const chaiTable={
  x:surfaces.food.x+outerRow,z:surfaces.food.z+cafeRow(chaiRow),
  rotation:PI/2,radius:cafeScale*stoolRadius,top:cafeScale*tableHeight,ground:surfaces.food.y
}

function cafeTable(p,face,x,z,color,umbrella,angle,occupied=false) {
  const {disk,pole,patch,collision}=p
  // Open-ended bases tuck into the paving and under the seats.
  function base(u,v,r,h){
    const bottom=r*2.82
    pole(ink,[u,.024,v],[u,.089,v],bottom,6)
    disk(0x5c5852,u,.089,v,bottom,0,6)
    pole(0x674835,[u,.089,v],[u,h,v],r,6)
  }
  base(x,z,.131,.78)
  function top(u,v,h,r,tint,side,n){
    for(let i=0;i<n;i++){
      const a=i*tau/n,b=(i+1)*tau/n
      const A=round(u,h,v,r,a),B=round(u,h,v,r,b)
      const C=round(u,h-.079,v,r,b),D=round(u,h-.079,v,r,a)
      face([890,832,890+66*cos(b),832+46*sin(b),890+66*cos(a),832+46*sin(a)],
        [u,h,v],B,A,null,tint)
      patch(side,A,B,C,D)
      patch(0x70513c,[u,h-.079,v],D,C)
    }
  }
  top(x,z,tableHeight,.786,0xfffbeb,0xc49668,14)
  collision(x,z,1.39,1.39,tableHeight)
  for (let i=0;i<4;i++) {
    const [u,,v]=round(x,0,z,stoolRadius,angle+i*PI/2)
    base(u,v,.078,.447)
    top(u,v,.52,.292,color,color,8)
    const stool=collision(u,v,.5,.5,.52)
    // Two occupied stools keep their existing footprint. The narrower
    // upper part clears the camera and is too small for a ledge catch.
    if(occupied&&i%2===0){
      const guest=collision(u,v,.412,.412,i===0?1.56:1.66)
      if(stool)stool.occupied=true
      if(guest)guest.occupied=true
    }
  }
  if(occupied)return
  if (!umbrella) {
    const u=x+.32,v=z+.28
    disk(ivory,u,.88,v,.2,.036,10)
    for(let i=0;i<9;i++){
      const a=i*tau/9,b=a+tau/9
      patch(clay,round(u,1.048,v,.092,a),round(u,1.048,v,.092,b),round(u,.879,v,.056,b),round(u,.879,v,.056,a))
    }
    disk(0xe9925a,u,1.06,v,.096,.014,9)
    disk(wood,u,1.062,v,.08,0,9)
    return
  }
  pole(wood,[x,.837,z],[x,3.12,z],.055,6)
  disk(cane,x,3.15,z,.131,.13,8)
  collision(x,z,.11,.11,3.15)
  for (let i=0;i<12;i++) {
    const a = (i+.5)*tau/12, b=a+tau/12
    const u=round(x,2.48,z,1.82,a), v=round(x,2.48,z,1.82,b)
    const A=round(x,2.36,z,1.82,a), B=round(x,2.36,z,1.82,b)
    const shade = i%2 ? ivory : color
    patch(shade,[x,3.04,z],v,u)
    patch(shade,u,v,B,A)
    patch(shade,A,B,round(x,2.25,z,1.76,(a+b)/2))
    if (i%2===0) pole(cane,[x,2.44,z],u,.022,4)
  }
}

function foodCourt(p) {
  const {box,collision,at}=p
  const {w,d,y}=surfaces.food
  for(const sign of [-1,1]){
    box(clay,w*sign/2,y/2,0,.041,y,d)
    box(clay,0,y/2,d*sign/2,w,y,.041)
  }
  collision(0,0,w,d,y)
  const painted=courtPaint(p)
  // The upper surface faces the sun so its shadow bias points away from
  // the paving even when the light is low across the serving lane.
  painted.face([4,1013,504,-1008],[-w/2,y,d/2],[w/2,y,d/2],[w/2,y,-d/2],[-w/2,y,-d/2])
  // Narrow mortar joints need sharp edges right down at paw height.
  for(let j=1;j<56;j++){
    const v=(j/56-.5)*d
    box(0x9a7057,0,y+.002,v,w,0,.024)
    box(0xe8c59e,0,y+.002,v+.019,w,0,.013)
    if(j<28)box(0x926950,(j/28-.5)*w,y+.003,0,.019,0,d)
  }
  canopy(p,painted)
  festoon(p)
  // Spread fixtures across the plaza without enlarging the stools, plated
  // food, doors or serving counter to the scale of the geography.
  const stallScale=1.37
  for(const side of [-1,1]){
    const x=-5.6*PLAN,z=side*6.9*PLAN
    const title=side<0?'Dosai':'Dhaba'
    const paint=side<0?0x126464:0xb13023, trim=side<0?jade:scarlet
    at(x+5.6*stallScale,z,stallScale,()=>stall(p,painted,0,title,paint,trim))
    painted.shade(x+3,z,4.4,10.75)
    for(const end of [-1,1]){
      const v=z+end*10.24
      pod(p,painted,x,v,end,side>0&&end<0)
      collision(x+.09,v,4.55,7.83,4.72)
    }
  }
  function seats(x,z,tone,umbrella,angle,occupied=false){
    painted.shade(x,z,1.62,1.62,'#4f2c24cd')
    for(let j=0;j<4;j++){
      const [u,,v]=round(x,0,z,cafeScale*stoolRadius,angle+j*PI/2)
      painted.shade(u,v,.65)
    }
    at(x,z,cafeScale,()=>cafeTable(p,painted.face,0,0,tone,umbrella,angle,occupied))
  }
  for(const side of [-1,1]){
    for(let i=0;i<5;i++){
      const z=side*cafeRow(i)
      const tone=i%2?0xedab5b:side<0?0x328b83:0xcf5744
      seats(-3.91,z,tone,false,PI/4)
      if(i!==2)seats(6.27,z+.63*side,tone,i%2===1,.31)
      const occupied=side>0&&i===chaiRow
      const angle=PI/4-(occupied?chaiTable.rotation:0)
      seats(outerRow,z,tone,i%2===0,angle,occupied)
    }
  }
}


// Table coordinates run along and across the diagonal between the stools.
// The two cups and snacks share one small, local batch.
export function setChaiTable(parent){
  const {x,z,top}=chaiTable
  const {disk,band,patch,box,pole,finish}=painter(parent,'Chai and jalebis',x,z)
  const q=Math.SQRT1_2
  function saucer(f,r,filled){
    const a=(f+r)*q,b=(f-r)*q
    disk(0xc08a61,a,top+.003,b,.162,0,16)
    disk(ivory,a,top+.023,b,.151,.019,16)
    band(0x39807e,a,top+.024,b,.136,.009,0,tau,16)
    if(!filled)return
    for(let j=0;j<12;j++){
      const l=j*PI/6,h=l+PI/6
      const A=round(a,top+.19,b,.073,l),B=round(a,top+.19,b,.073,h)
      patch(clay,A,B,round(a,top+.023,b,.049,h),round(a,top+.023,b,.049,l))
    }
    disk(0xe68550,a,top+.201,b,.079,.015,12)
    disk(0x743622,a,top+.202,b,.07,0,12)
    disk(0xae5c2a,a,top+.203,b,.063,0,12)
    band(0xf7b658,a,top+.205,b,.053,.004,.14,1.13,5)
  }
  saucer(.74,-.31,true)
  saucer(.87-chaiTable.radius,.218,false)
  disk(0xac7552,0,top+.004,0,.393,0,20)
  disk(0x829896,0,top+.036,0,.386,.029,20)
  disk(0xece1be,0,top+.04,0,.374,.006,20)
  band(steel,0,top+.052,0,.362,.034,0,tau,20)
  // Two imperfect, syrupy coils on the same steel plate.
  for(const s of [-1,1]){
    let last
    for(let j=0;j<=44;j++){
      const t=j/44,a=t*(5.61+.3*s)*PI+s,r=.045+.068*t+.015*sin(3*a+.4*s)
      const f=s*.141+.034*cos(a*.54),g=s*.063+.037*sin(a*.54)
      const v=(d,h)=>[f+(r+d)*cos(a),top+.072+h+.011*sin(a*.6),g+(r+d)*sin(a)]
      const next=[v(-.021,0),v(-.009,.022),v(.013,.019),v(.024,-.008),v(0,-.023)]
      if(last)for(let i=0;i<5;i++){
        const k=(i+1)%5
        const color=[0xeb6c07,j%5===0?0xffdb63:0xffa20d,0xfb7704,0xd74806,0xa3340d][i]
        patch(color,last[i],next[i],next[k],last[k])
      }
      if(!j||j===44)patch(0xf68b0b,next[0],next[1],next[2],next[3])
      last=next
    }
  }
  // A notebook left open, pencil tucked into the fold.
  box(0x1a5d59,-.555,top+.013,.44,.57,.02,.382)
  for(const s of [-1,1]){
    box(ivory,-.555+s*.139,top+.037,.44,.262,.028,.35)
    box(chalk,-.555+s*.139,top+.052,.44,.259,.003,.346)
  }
  patch(0xe4c890,[-.822,top+.055,.541],[-.816,top+.081,.608],[-.751,top+.055,.613])
  box(0xc4503b,-.608,top+.052,.616,.022,.006,.089)
  pole(0xf2992c,[-.546,top+.067,.233],[-.565,top+.067,.585],.014,6)
  pole(0x263c3e,[-.565,top+.067,.585],[-.567,top+.067,.61],.009,5)
  const setting=finish().children[0]
  setting.rotation.y=chaiTable.rotation
  return setting
}

function flagpole({box,pole,patch,disk,collision}){
  for(let i=0;i<3;i++){
    const size=2.28-.42*i
    box(i===2?ivory:clay,0,.085+i*.17,0,size,.17,size)
    collision(0,0,size,size,(i+1)*.17)
  }
  pole(steel,[0,.5,0],[0,13.9,0],.077,12)
  disk(amber,0,14,0,.122,.16,12)
  collision(0,0,.18,.18,14)
  const point=(u,v,d=0)=>[.085+u,12.54+v-.075*u+.06*sin(3*u),.19*sin(2.2*u)+d]
  const stripes=[0xff9933,0xffffff,0x138808],blue=0x000080
  for(let row=0;row<3;row++){
    const top=1.08-.72*row,bottom=top-.72
    for(let j=0;j<36;j++){
      const a=.09*j,b=.09*(j+1)
      patch(stripes[row],point(a,top),point(a,bottom),point(b,bottom),point(b,top))
    }
  }
  const spoke=(i,r,d)=>point(1.62+r*cos(i*tau/24),r*sin(i*tau/24),d)
  for(const d of [-.009,.009])for(let i=0;i<24;i++){
    patch(blue,spoke(i,.319,d),spoke(i+1,.319,d),spoke(i+1,.291,d),spoke(i,.291,d))
    patch(blue,spoke(i-.08,.29,d),spoke(i+.08,.29,d),point(1.62,0,d))
    patch(blue,spoke(i,.046,d),spoke(i+1,.046,d),point(1.62,0,d))
  }
}

export function placeProps(scene,solid) {
  const landmarks = [
    ['Flagpole',{x:-11.7*PLAN,z:99.45*PLAN},flagpole,1.5],
    ['Food court',surfaces.food,foodCourt,1],
    ['Basketball court',surfaces.basketball,basketball,1/METRES],
    ['Volleyball court',surfaces.volleyball,volleyball,1/METRES],
    ['Football pitch',surfaces.football,football,1/METRES],
    ['Swimming pool',surfaces.pool,pool,1/METRES],
    ['Amphitheatre',centre,amphitheatre,1]
  ]
  for(const [name,{x,z},draw,scale] of landmarks){
    const p=painter(scene,name,x,z,solid)
    if(scale===1)draw(p)
    else p.at(0,0,scale,()=>draw(p))
    // Keep the sun-facing playing surfaces out of their own depth map.
    // Riser backs still cast. Thin cloth and canopies need both sides.
    const paving=draw===amphitheatre||draw===basketball||draw===volleyball||draw===football||draw===pool
    p.finish(paving?T.BackSide:null)
  }
  return poolWater(scene)
}
