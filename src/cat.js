import * as T from 'three'

const { sin, cos, PI, max, min, sqrt, exp, abs, atan2, hypot } = Math
const tau = 2 * PI, V = T.Vector3
const clamp = x => min(1, max(0, x))
const mix = (x, y, t) => x + (y - x) * t
const smooth = t => (t = clamp(t), t * t * (3 - 2 * t))
const sq = x => x * x
const color = hex => new T.Color(hex)
const tint = (a, b, t) => color(a).lerp(color(b), clamp(t))
const tone = (a, v) => color(a).multiplyScalar(v)
const up = new V(0, 1, 0)

// Base colour, guard hairs, tabby stripes, bib, iris, inner ear.
const coats = [
  [0x9d7b60, 0xc6aa87, 0x493b35, 0xfffaf2, 0xa5bb81, 0xedaaa0],
  [0x8792a5, 0xafbdd1, 0x404860, 0xfff9ed, 0xffce54, 0xf499a6],
  [0x383442, 0x494455, 0x261f30, 0xfff8ea, 0x9ade88, 0xce7e8b],
  [0xffe2b9, 0xffefdd, 0xd59a63, 0xfffcf2, 0x69c7f4, 0xff94a2],
  [0x966341, 0xce925e, 0x452a29, 0xffdfa7, 0xa2d858, 0xff928b],
  [0xe8cab0, 0xf9e7d1, 0x613e3c, 0xfff6e9, 0x7dc8ff, 0xd88698]
]

// Keep everything, including both sides of the fine hairs, in one draw.
// Fur normals follow the underlying coat, independent of the ribbon winding.
// A little transmitted light on the edges separates the guard hairs at dusk.
// Mipmapped monochrome grain for the short, dense fibres underneath the
// geometry. Its coordinates stay attached to the rest pose during animation.
function makeGrain() {
  const data=new Uint8Array(128*128)
  let state=61853
  for(let i=0;i<data.length;i++) {
    state=(Math.imul(1664525,state)+1013904223)>>>0
    data[i]=state>>>24
  }
  const texture=new T.DataTexture(data,128,128,T.RedFormat)
  texture.wrapS=texture.wrapT=T.RepeatWrapping
  texture.generateMipmaps=true
  texture.minFilter=T.LinearMipmapLinearFilter
  texture.magFilter=T.LinearFilter
  texture.needsUpdate=true
  return texture
}
const grain=makeGrain()
const coatMaterial = new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide })
coatMaterial.onBeforeCompile = shader => {
  shader.uniforms.coatGrain={value:grain}
  shader.vertexShader = 'attribute float surface; varying float vSurface; varying vec3 vRest;\n' +
    shader.vertexShader
      // At most two joints affect each vertex. Skip unused bone fetches.
      .replace('#include <skinbase_vertex>', `
        #ifdef USE_SKINNING
          mat4 boneMatX = getBoneMatrix(skinIndex.x);
          mat4 boneMatY = skinWeight.y > 0. ? getBoneMatrix(skinIndex.y) : boneMatX;
          mat4 boneMatZ = mat4(0.);
          mat4 boneMatW = mat4(0.);
        #endif`)
      .replace('#include <color_vertex>', '#include <color_vertex>\n vSurface = surface; vRest = position;')
  shader.fragmentShader = 'varying float vSurface; varying vec3 vRest; uniform sampler2D coatGrain;\n' + shader.fragmentShader
    .replace('#include <color_fragment>', `
      #include <color_fragment>
      if(vSurface > .55 && vSurface < .9){
        vec3 p = vec3(abs(vRest.x),vRest.yz);
        vec2 flow = vec2(p.y - .36*p.z + .25*p.x, p.z+.39*p.x);
        if(vSurface < .63) flow=vec2(p.x-.28*p.z,.73*p.y-.23*p.z);
        if(vSurface > .73) flow=vec2(p.y+.36*p.x-.18*p.z,.64*p.x-.76*p.z);
        vec2 uv = flow * vec2(3.,.51);
        float hairs = texture2D(coatGrain,uv).r;
        float shadow = texture2D(coatGrain,uv*.487).r;
        if(vSurface > .73){
          vec2 blaze = vec2(p.x-.33*p.y-.18*p.z,p.y+.16*p.z);
          float fore = texture2D(coatGrain,blaze * vec2(3.6,.67)).r;
          hairs=mix(fore,hairs,smoothstep(-.027,.071,p.x-.15-.46*p.y));
        }
        diffuseColor.rgb *= .815 + .271*hairs + .099*shadow;
      }`)
    .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n normal *= faceDirection;')
    .replace('#include <opaque_fragment>', `
      vec3 eye = normalize(vViewPosition);
      float grazing = 1. - abs(dot(eye,normal));
      float fur = max(0.,vSurface);
      outgoingLight += fur * grazing * grazing * vec3(1.,.91,.81) *
                     (.056 + .16 * sqrt(diffuseColor.rgb));
      if(vSurface < -.5) {
        float reflection = smoothstep(.10,.74,reflect(-eye,normal).y);
        outgoingLight += vec3(.066,.095,.116) * reflection * reflection;
        outgoingLight += max(0.,-vSurface - 1.) * diffuseColor.rgb;
      }
      if(vSurface > .3){
        vec3 bright = max(outgoingLight - vec3(.69), vec3(0.));
        outgoingLight += .31 * (1. - exp(-3.22*bright)) - bright;
      }
      #include <opaque_fragment>`)
}

// Cubic interpolation of the radii and offsets through an anatomical profile.
function loft(rows, t) {
  t = clamp(t) * (rows.length - 1)
  const k = min(rows.length - 2, Math.floor(t)), f = t - k
  const a = rows[max(0, k-1)], b = rows[k], c = rows[k+1], d = rows[min(rows.length-1, k+2)]
  return b.map((v, i) => v + .5*f*(c[i]-a[i]+f*(2*a[i]-5*v+4*c[i]-d[i]+f*(3*(v-c[i])+d[i]-a[i]))))
}

function sculpt(hero) {
  const positions = [], normals = [], colors = [], surfaces = [], indices = []
  const joints = [], weights = [], bones = []
  // Export labels, intentionally separate from BufferGeometry.groups so the
  // real-time player mesh still renders in a single draw.
  const parts=[]
  function part(name) {
    const last=parts[parts.length-1]
    if(last) {
      last.count=indices.length-last.start
      last.vertexCount=surfaces.length-last.vertexStart
      if(!last.count)parts.pop()
    }
    if(name) parts.push({name,start:indices.length,count:0,vertexStart:surfaces.length,vertexCount:0})
  }
  let pressed = [], full, position, amount = 1
  const rgb = new T.Color()
  function joint(name, parent) {
    const b = new T.Bone()
    b.index = bones.push(b) - 1
    b.name = name
    if (parent) parent.add(b)
    return b
  }
  // A fractional bone index blends neighbouring segments of a continuous loft.
  function vert(b, p, n, c, type = 1, flattened = p) {
    const index = typeof b === 'number' ? b : b.index
    const first = Math.floor(index), w = Math.round((index - first) * 255)
    joints.push(first, w ? first + 1 : first, 0, 0)
    weights.push(255 - w, w, 0, 0)
    rgb.set(c)
    positions.push(p.x,p.y,p.z)
    if(hero) {
      const wet=b.press ? b.press(flattened) : flattened
      pressed.push(wet.x,wet.y,wet.z)
    }
    normals.push(Math.round(n.x*127),Math.round(n.y*127),Math.round(n.z*127))
    colors.push(rgb.r,rgb.g,rgb.b)
    surfaces.push(type)
    return surfaces.length - 1
  }
  function bridge(a,b) {
    for (let i=0; i<a.length; i++) {
      const j=(i+1)%a.length
      indices.push(a[i],a[j],b[j], a[i],b[j],b[i])
    }
  }
  function ring(n, fn) { return Array.from({length:n},(_,i)=>fn(tau*i/n,i)) }
  function skin(b, shape, pigment, circ, rows, type = 1) {
    const grid = Array.from({length: rows+1}, (_,j)=>ring(circ,a=>shape(a,j/rows)))
    let previous
    const dx = new V(), dy = new V(), normal = new V()
    for (let j=0; j<=rows; j++) {
      const row = ring(circ,(a,i)=>{
        const points = grid[min(rows-1,max(1,j))]
        dx.subVectors(points[(i+1)%circ],points[(i+circ-1)%circ])
        dy.subVectors(grid[min(rows,j+1)][i],grid[max(0,j-1)][i])
        normal.crossVectors(dx,dy).normalize()
        const p = grid[j][i]
        return vert(b,p,normal,typeof pigment === 'function' ? pigment(a,j/rows,p) : pigment,type)
      })
      if (previous) bridge(previous,row)
      previous=row
    }
  }
  function oval(b,c,x,y,z,rx,ry,rz,n=10,h=6,type=1) {
    skin(b,(a,t)=>{
      const v = PI*(t-.5)
      return new V(x+rx*sin(a)*cos(v),y+ry*sin(v),z+rz*cos(a)*cos(v))
    },c,n,h,type)
  }
  function line(b,c,points,n=5,type=0) {
    const axis = new V(), side = new V(), across = new V()
    let last
    for (let i=0;i<points.length;i++) {
      axis.fromArray(points[min(i+1,points.length-1)]).sub(new V().fromArray(points[max(0,i-1)])).normalize()
      if (!i) side.set(0,abs(axis.y)<.85?1:0,abs(axis.y)<.85?0:1)
      side.addScaledVector(axis,-side.dot(axis)).normalize()
      across.crossVectors(axis,side)
      const row = ring(n,a=>{
        const r = side.clone().multiplyScalar(cos(a)).addScaledVector(across,sin(a))
        return vert(b,new V().fromArray(points[i]).addScaledVector(r,points[i][3]),r,c,type)
      })
      if (last) bridge(last,row)
      last = row
    }
  }
  function ribbon(b,p,n,q,m,c,width,bEnd=b,bend=0) {
    const right = new V().subVectors(q,p).cross(n)
    if (right.lengthSq()<1e-10) right.set(1,0,0)
    right.setLength(width)
    const a = vert(b,p.clone().sub(right),n,c,1,p)
    const d = vert(b,p.clone().add(right),n,c,1,p)
    const tip = vert(bEnd,q,m,tone(c,1.13),1.32,p)
    if (!bend) indices.push(a,d,tip)
    else {
      const mid = p.clone().lerp(q,.54).addScaledVector(n,bend)
      const j = vert(b,mid.clone().addScaledVector(right,-.62),n,c,1,p)
      const k = vert(b,mid.clone().addScaledVector(right,.62),n,c,1,p)
      indices.push(a,d,k,a,k,j,j,k,tip)
    }
  }
  // The coat slider only touches the buffer when changed. Fully pressed
  // fibres collapse to their roots, including the hairs on the ears and feet.
  function setFur(value) {
    const f=clamp(value)
    if(!hero || f===amount) return
    amount=f
    full ||= position.array.slice()
    for(let i=0;i<full.length;i++) position.array[i]=mix(pressed[i],full[i],f)
    position.needsUpdate=true
  }
  function finish() {
    const geo = new T.BufferGeometry()
    geo.setAttribute('position',new T.Float32BufferAttribute(positions,3))
    position=geo.attributes.position
    if(hero) pressed=new Float32Array(pressed)
    geo.setAttribute('normal',new T.Int8BufferAttribute(normals,3,true))
    geo.setAttribute('color',new T.Float32BufferAttribute(colors,3))
    geo.setAttribute('surface',new T.Float32BufferAttribute(surfaces,1))
    geo.setAttribute('skinIndex',new T.Uint8BufferAttribute(joints,4))
    geo.setAttribute('skinWeight',new T.Uint8BufferAttribute(weights,4,true))
    part(null)
    geo.setIndex(indices)
    // BufferGeometry now owns typed copies. Release the procedural staging
    // arrays so retaining the live coat control does not retain a second mesh.
    for(const values of [positions,normals,colors,surfaces,indices,joints,weights]) values.length=0
    const mesh = new T.SkinnedMesh(geo,coatMaterial)
    mesh.userData.parts=parts
    mesh.name = hero ? 'Hummer' : 'Campus cat'
    for (const b of bones) if (!b.parent) mesh.add(b)
    // The bind pose is identity. Each vertex above is local to its own joint.
    mesh.bind(new T.Skeleton(bones))
    mesh.boundingSphere = new T.Sphere(new V(0,.83,-.63),2.6)
    mesh.castShadow = true
    return mesh
  }
  return {part,joint,vert,bridge,ring,skin,oval,line,ribbon,finish,setFur,tailFaces:indices}
}

export function createCat(variant=0) {
  const hero = variant===0, root = new T.Group()
  root.name = 'Cat'
  const {part,joint,vert,bridge,ring,skin,oval,line,ribbon,finish,setFur,tailFaces} = sculpt(hero)
  const [coat,side,stripe,cream,iris,pink] = coats[variant] || coats[0]
  const ink=0x231c20, lip=0x683e3b
  const torso=joint('Spine'), neck=joint('Ruff'), head=joint('Head'), jaw=joint('Jaw',head)
  const ears=[], eyes=[], lids=[], limbs=[], ties=[]
  let seed=32197
  function rand() {
    seed=(Math.imul(1664525,seed)+1013904223)>>>0
    return seed/4294967296
  }
  const noise = () => rand()*2-1

  // The long back is nearly level. The abdomen tucks up in front of the hips
  // and the rib cage drops into a longer, feathery white bib.
  const trunk=[
    [-.329,.008,.014,.016],[-.303,-.006,.144,.154],[-.231,-.005,.213,.244],
    [-.126,-.005,.238,.292],[.003,.004,.239,.304],[.135,.015,.218,.280],
    [.302,.015,.191,.256],[.481,-.003,.207,.272],[.637,-.026,.237,.304],
    [.779,-.042,.248,.320],[.929,-.045,.252,.313],[1.041,-.058,.225,.294],
    [1.142,-.068,.191,.26],[1.221,-.051,.116,.175],[1.257,-.038,.007,.012]
  ]
  torso.press=p=>new V(.88*p.x,p.y*.925+.014,p.z)
  neck.press=p=>new V(.84*p.x,.96*p.y,.87*p.z)
  const bodyPoint=(a,t)=>{
    const [z,y,w,h]=loft(trunk,t)
    const vertical=y+sin(a)*h
    return new V(cos(a)*w,vertical*(vertical<0?.77:1),z)
  }
  const bodyColor=(a,t,p)=>{
    const x=p.x,z=p.z,h=sin(a)
    let c
    if (hero) {
      const shoulder = sq((z-.688-.21*x+.067*cos(a*3))/.173)+sq((x-.022)/.213)
      const rump = sq((z+.206)/.193)+sq((x+.04)/.194)
      const mask=1-smooth((min(shoulder,rump)-.82+.086*sin(32*z+11*a))/.29)
      const tabby=tint(coat,stripe,.29+.28*cos(31*z+14*x+1.6*cos(a*3)))
      c=tint(cream,tabby,mask*smooth((h-.24)/.42))
    } else {
      const bar=.5+.5*cos(30*z+3.4*h)
      c=tint(tint(side,coat,smooth(h+.3)),stripe,smooth((bar-.54)*3)*smooth(1.5*h+.38))
      c.lerp(color(cream),smooth((-h-.57)*3.5))
    }
    const hollow=exp(-sq((abs(x)-.19)/.12)-sq((z-.90)/.2))
    return c.multiplyScalar(.87+.112*h-.11*hollow)
  }
  part('body')
  skin(torso,bodyPoint,bodyColor,hero?44:16,hero?46:18,.68)
  part('coatFur')
  for(let i=0;i<(hero?8300:0);i++) {
    const a=rand()*tau,t=.035+rand()*.933
    const p=bodyPoint(a,t)
    const n=new V(cos(a),sin(a)*.82, .85*(smooth((t-.73)*4)-smooth((.25-t)*4))).normalize()
    const tuft=sin(a*15+11*t)+.6*cos(a*26-23*t)
    const length=(.026+rand()*.044+.009*tuft)*(1-.75*smooth((t-.69)/.21))
    const direction=new V(.084*noise()+.09*tuft, -.47-.16*tuft+.14*noise(),-.75+.91*smooth((t-.72)*4)).normalize()
    const q=p.clone().addScaledVector(direction,length).addScaledVector(n,(.012+rand()*.023)*(1-.78*smooth((t-.74)*5)))
    const c=bodyColor(a,t,p).multiplyScalar(.80+rand()*.23)
    p.addScaledVector(n,-.003)
    ribbon(torso,p,n,q,n.clone().addScaledVector(direction,.12).normalize(),c,.0016+rand()*.0036,torso,i%3===0?.007:0)
  }
  part('neck')
  oval(neck,hero?tone(cream,.826):side,0,0,0,.186,.276,.192,hero?24:12,hero?14:6,.591)
  part('coatFur')
  for(let i=0; i<(hero?1950:0); i++) {
    const a=rand()*tau,h=.03+1.36*rand(),n=new V(sin(a)*cos(h),sin(h),cos(a)*cos(h))
    const p=new V(.186*n.x,.276*n.y,.192*n.z)
    const q=p.clone().addScaledVector(n,.009+rand()*.026)
    q.y-=.022+.052*rand()
    q.z-=.02+.028*rand()
    q.x+=.006*noise()
    ribbon(neck,p,n,q,n,tone(cream,.716+.177*rand()),.0018+.0036*rand(),neck,i%3===0?.009:0)
  }

  // Cheeks, bridge and whisker pads share a single surface. Sculpting the
  // muzzle into the cheek keeps the profile continuous even in a close-up.
  const skull=[
    [-.236,.010,.012,.128],[-.222,.096,.113,.112],[-.193,.173,.170,.081],
    [-.145,.233,.215,.046],[-.093,.276,.236,.019],[-.038,.298,.252,.003],
    [.018,.296,.259,-.003],[.074,.288,.262,-.008],[.126,.270,.251,-.014],
    [.174,.242,.226,-.020],[.213,.194,.181,-.026],[.241,.135,.124,-.028],
    [.257,.072,.071,-.028],[.263,.003,.003,-.028]
  ]
  function facialDepth(x,y) {
    const x2=abs(x)
    const brow=.021*exp(-sq((x2-.126)/.082)-sq((y-.091)/.034))
    const socket=.022*exp(-sq((x2-.131)/.068)-sq((y-.034)/.043))
    const bridge=.072*exp(-sq(x/.075)-sq((y+.095)/.091))
    const pads=.077*exp(-sq((x2-.071)/.076)-sq((y+.132)/.068))
    const cheek=.036*exp(-sq((x2-.185)/.073)-sq((y+.062)/.076))
    const chin=.059*exp(-sq(x/.121)-sq((y+.198)/.047))
    return brow-socket+bridge+pads+chin+cheek
  }
  function facePoint(a,t) {
    const [y,w,d,offset]=loft(skull,t)
    const x=sin(a)*w
    return new V(x,y,offset+cos(a)*d+smooth(cos(a)*1.6)*facialDepth(x,y))
  }
  // Sample the same profile for the nose, lash line and individual whiskers.
  function depth(x,y) {
    let lo=0,hi=1
    for (let i=0;i<13;i++) {
      const mid=(hi+lo)*.5
      if (loft(skull,mid)[0]<y) lo=mid
      else hi=mid
    }
    const [,w,d,offset]=loft(skull,(hi+lo)/2)
    return offset+d*sqrt(max(0,1-sq(x/w)))+facialDepth(x,y)
  }
  function headColor(a,t,p) {
    const x=abs(p.x), y=p.y, f=cos(a), sideAngle=Math.acos(f)
    const crown=smooth((y-.06)/.18)
    const blaze=.091-.081*smooth((y-.01)/.165)+.006*sin(y*51)+.007*sin(a*5)
    const cheek=-.032-.045*smooth((x-.139)/.103)-.011*sin(6*a)
    const mask=smooth((x-blaze+.015)/.028)*smooth((y-cheek+.012)/.037)
    let marked=max(mask,smooth((.23-f)*3.5)*smooth((y+.119-.112*abs(sin(a)))*14),smooth((y-.17)*15))
    let tabby=tint(side,coat,.28+.64*crown+.21*cos(5*a-.77))
    const bar=x+.025*sin(y*13+.2)+.006*sin(9*a)
    const brow = max(exp(-sq((bar-.054)/.015)),exp(-sq((bar-.116)/.012)),.7*exp(-sq((bar-.168)/.016)))
    const cheekStroke=exp(-sq((y-.043+.096*(sideAngle-.69))/.015))*smooth((sideAngle-.60)*8)
    const back=smooth(-f*3)*(.53+.37*cos(14*a+13*y))
    tabby.lerp(color(stripe),clamp(.95*brow*smooth((y-.079)/.064)+.66*cheekStroke+.76*back+.15*crown))
    if (!hero) {
      marked=smooth((y+.073+min(.115,.46*x))/.075) * smooth((x-.025+max(0,y-.058))/.057)
      if(variant===5) tabby.lerp(color(stripe),smooth((f-.237)*2)*smooth((.209-y)*7))
    }
    const c=tint(cream,tabby,marked)
    const angleShadow=.35*exp(-sq((x-.132)/.083)-sq((y-.034)/.044))*smooth(f)
    return c.multiplyScalar(.915+.078*sin(t*PI)-angleShadow-.15*smooth((-y-.148)/.08))
  }
  part('head')
  skin(head,facePoint,headColor,hero?86:24,hero?47:14,.81)
  part('faceFur')
  for(let i=0;i<(hero?5880:0);i++) {
    const a=tau*rand(),t=.043+rand()*.935
    const p=facePoint(a,t), sideFur=smooth((abs(p.x)-.165)/.095)
    if(cos(a)>.28 && abs(p.y-.034)<.077 && abs(p.x)<.208 && abs(p.x)>.044) continue
    if(cos(a)>.32 && abs(p.x)<.123 && p.y<.008) continue
    const n=new V(sin(a),.91*sin((t-.497)*PI),cos(a)).normalize()
    const cheek=sideFur*smooth((.138-p.y)*6)*smooth((p.y+.225)*15)
    const tuft=.8+.32*rand()+.19*sin(21*a+44*t)+.11*cos(43*a+17*t)
    const length=(.014+.058*cheek+.017*rand())*tuft
    const flow=new V(.39*sin(a)+.086*noise(),cos(a)*smooth((p.y+.007)*9)-.49*cheek-.19+.23*noise()+.17*sin(61*t+13*a),-.63).normalize()
    const q=p.clone().addScaledVector(n,(.006+.011*rand()+.021*cheek)*tuft).addScaledVector(flow,length)
    const c=headColor(a,t,p).multiplyScalar(.776+.38*rand())
    ribbon(head,p.addScaledVector(n,-.0016),n,q,n,c,.0011+.0016*rand()+.001*cheek,head,i%5===0?.006+.009*cheek:0)
  }

  for (const sign of [-1,1]) {
    part('faceFur')
    // Layer short locks over each cheekbone. Their tips follow the changing
    // contours of the face instead of leaving a straight edge under the eye.
    for(let i=0;i<(hero?1070:0);i++) {
      const a=sign*(.419+1.086*rand()), t=.192+.203*rand()
      const p=facePoint(a,t)
      if(abs(p.x)<.083+rand()*.065)continue
      const f=smooth((abs(p.x)-.117)*11)
      const n=new V(sin(a),-.29+.076*noise(),cos(a)).normalize()
      const q=facePoint(a+sign*(.084+.165*f+.073*rand()),t-.03-.029*rand())
      q.addScaledVector(n,.011+.024*rand()*f)
      q.y+=.008*noise()+.012*sin(66*t+9*a)
      const c=headColor(a,t,p).multiplyScalar(.84+.252*rand())
      ribbon(head,p,n,q,n,c,.0006+.0016*rand(),head,i%3===0?.009:0)
    }
    part('ear')
    // The concave pinna is cupped towards the sound, with a darker back,
    // a fine buff rim, a rose lining and a fan of ivory guard hairs.
    const ear=joint('Ear',head)
    ears.push(ear)
    const pinna=[
      [-.058,.124,-.011,.079],[.001,.122,.009,.076],[.062,.115,.032,.065],
      [.126,.094,.062,.053],[.186,.067,.091,.041],[.235,.039,.120,.031],
      [.262,.014,.134,.009],[.267,.003,.137,.003]
    ]
    function pinnaPoint(a,t) {
      const [y,w,dx,d]=loft(pinna,t)
      const front=max(0,cos(a))
      const hollow=(.06-.033*t)*front**3*sin(PI*t)**.72
      return new V(sign*(dx+w*sin(a)),y,-.17*y+cos(a)*d-hollow)
    }
    let last
    const n=hero?32:12,m=hero?16:7
    for(let j=0;j<=m;j++) {
      const row=ring(n,a=>{
        const t=j/m,o=pinnaPoint(a,t),f=cos(a)
        let c=tint(coat,stripe,.24+.6*t)
        if (f>-.03) c.lerp(color(side),.74)
        const inner=smooth((f-.376)*4.4)*smooth((t-.069)*6)*smooth((.907-t)*9)
        c.lerp(tone(pink,.35+.48*t-.112*cos(3*a)),inner)
        const normal=new V(sign*sin(a),.21,cos(a)).normalize()
        return vert(ear,o,normal,c,.44)
      })
      if(last) bridge(last,row)
      last=row
    }
    part('faceFur')
    if(hero) for(let k=0;k<220;k++) {
      const t=.15+.612*rand(), a=noise()*(.9+rand()*.72)
      const p=pinnaPoint(a,t),n=new V(.53*sign*sin(a),.3,.84).normalize()
      p.z+=.003
      const q=p.clone().add(new V(-sign*sin(a)*(.015+.04*rand()),.008+.05*rand(),.015+.019*rand()))
      ribbon(ear,p,n,q,n,tone(cream,.69+.34*rand()),.0004+.00085*rand(),ear,.006)
    }

    if(hero) for(let k=0;k<240;k++) {
      const t=.088+.839*rand(),a=PI+noise()*1.575
      const p=pinnaPoint(a,t),n=new V(sign*sin(a),.21,cos(a)).normalize()
      const q=p.clone().add(new V(sign*(.007+.015*rand()),.013+.028*rand(),-.014))
      ribbon(ear,p,n,q,n,tone(tint(coat,stripe,t*.78),.641+.657*rand()),.001+.0018*rand())
    }

    // Angular corners and curved lids wrap the globe. Radial pigment streaks
    // catch a little amber around the pupil, with two separate corneal glints.
    part('iris')
    const eye=joint('Eye',head), lid=joint('Lid',head)
    eyes.push(eye)
    lids.push(lid)
    const width=hero?.065:.073,h=hero?.045:.055
    const steps=hero?56:16
    const eyeRings=hero?[0,.23,.424,.442,.497,.577,.69,.789,.84,.898,.938,.984,1.027,1.076,1.14,1.204]:
      [0,.421,.49,.807,.888,.948,1.034]
    last=null
    function cornea(x,y,r) {
      const dome=(.005+.028*(1-sq(clamp(r))))*(1-smooth((r-.935)/.272))
      return depth(x+.12*sign,y+.033)-.214+dome
    }
    for (const r of eyeRings) {
      const row=ring(steps,a=>{
        const s=sin(a),c=cos(a)
        const opening=max(0,(r-.43)/.57), radius=clamp(r/.43)
        const x=radius*mix(.029*c-.003*sign,width*c+.002*sign*s*s,opening)
        const y=radius*mix(.032*s,h*s*(1-.17*c*c)+.011*sign*c-.003*s*s-.003*sign*c*s,opening)
        const z=cornea(x,y,r)
        const normal=new V(.57*x/width+.274*sign,.68*y/h,1).normalize()
        let pigment
        if(r<.43) pigment=tint(0x0e1617,0x222e2d,smooth(-s)*.4)
        else if(r>.904) {
          // Both lids thicken towards the outer corner. A darker upper lash
          // gives way to a narrow warm rim in the lower lid.
          const eyelid=tint(0x816952,0xefd0ac,smooth(-s))
          const shade=smooth((r-.995-.032*s)/.123)
          pigment=tint(ink,eyelid,shade)
          if(r>1.12) pigment.lerp(color(sign*c<-.52?cream:side),smooth((r-1.12)*11))
        } else {
          const light=.882-.496*s+.102*sin(29*a)+.108*cos(17*a)
          pigment=tint(iris,hero?0xd4b16b:0xe4b768,1-smooth((r-.436)*5.8))
          pigment.multiplyScalar(light*(r>.87?.45:r>.823?.74:1))
        }
        return vert(eye,new V(x,y,z),normal,pigment,r>.91?0:-1)
      })
      if (last) bridge(last,row)
      last=row
    }
    oval(eye,0xf2ffff,-.013,.014,cornea(-.013,.014,.237)+.001,.007,.0076,.0038,hero?10:6,hero?6:4,-2.1)
    if (hero) {
      oval(eye,0xf6ffff,.002,.021,cornea(.002,.021,.291)+.0008,.0031,.0033,.0026,7,4,-1.7)
      const tear=[]
      for(let k=0;k<=6;k++) {
        const t=k/6,x=-sign*(width-.008+.024*t),y=-.013-.014*t*t
        tear.push([x,y,cornea(x,y,1),.0039*(1-.89*t)])
      }
      line(eye,0x624034,tear,4)
    }
    part('lid')
    const corner=[]
    for (let i=0; i<=10; i++) {
      const v=i/5-1
      corner.push([v*width,.006*(1-v*v)+.009*v*sign,.004-.009*v*v,.001+.004*(1-v*v)])
    }
    line(lid,ink,corner,4)
    part('whiskers')
    // Softly shaded whisker follicles and long, tapered vibrissae.
    const count=hero?8:4
    for(let j=0;j<count;j++) {
      const x=sign*(.074+.024*(j%3)), y=-.109-.014*Math.floor(j/3)-.006*(j%3)
      const z=depth(x,y)
      if(hero) oval(head,0xb09b8c,x,y,z,.0028,.0024,.0021,5,3)
      const arc=[]
      const level=1-2*j/(count-1), length=(hero?.266:.283)+rand()*.107
      for(let k=0;k<=6;k++) {
        const f=k/6
        arc.push([x+sign*f*length,y+f*(level*.079+.044)-f*f*.078,z+.058*sin(PI*f)-.11*f**1.4,.00175*(1-.968*f)])
      }
      line(head,0xfff9ea,arc,3,1.16)
    }
    if(hero) for(let i=0;i<3;i++) {
      const x=sign*(.132+.021*i), y=.095+.007*i,z=depth(x,y)
      line(head,0xfaedd4,[[x,y,z,.0016],[x+sign*.035,y+.058,z+.018,.0013],
        [x+sign*(.079+.025*i),y+.097,z+.009,.0008],[x+sign*(.113+.033*i),y+.119,z-.031,.0002]],3,1.1)
    }
    part('mouth')
    const mouth=[]
    for (let k=0;k<=10;k++) {
      const f=k/10, x=sign*.068*f, y=-.155-.010*sin(.777*f*PI)+.001*f
      mouth.push([x,y,depth(x,y)+.0018,.0028*(1-.838*f)])
    }
    line(head,lip,mouth,5)
  }
  part('mouth')
  const groove=[]
  for (let i=0;i<5;i++) {
    const y=-.119-.009*i
    groove.push([0,y,depth(0,y)+.002,.0029])
  }
  line(head,lip,groove)
  part('nose')
  const nose=[
    [-.135,.004,.008],[-.129,.016,.014],[-.115,.034,.019],[-.102,.043,.021],
    [-.091,.044,.018],[-.087,.030,.013],[-.085,.002,.004]
  ]
  skin(head,(a,t)=>{
    const [y,w,d]=loft(nose,t)
    return new V(sin(a)*w,y-.004*sq(cos(a))*smooth((t-.38)*3),.364+cos(a)*d)
  },(a,t)=>tint(0xb85d60,0xfaa5a1,t+.081*cos(5*a)),hero?24:10,hero?9:5,.06)
  for(const sign of [-1,1]) {
    line(head,0x864445,[[.017*sign,-.119,.379,.001],[.021*sign,-.112,.382,.0033],
      [.026*sign,-.11,.381,.0042],[.032*sign,-.109,.379,.0036],[.04*sign,-.106,.373,.0013]],6)
  }
  part('jaw')
  oval(jaw,0x3a2227,0,-.036,0,.059,.042,.029,14,7,0)
  oval(jaw,0xf6878d,0,-.056,.017,.041,.015,.015,12,6,.02)
  oval(jaw,cream,0,-.084,-.035,.083,.032,.062,14,7)

  // A bias-cut bandana with folds, a stitched edge, and two fluttering ends.
  part('scarf')
  const scarf=joint('Bandana')
  if(hero) {
    const borders=[
      [-.075,.81,0x961322],[-.061,.969,0xb01622],[-.054,.989,0xff9a59],
      [-.047,1,0xd51d20],[-.02,1.021,0xf22a21],[.009,.997,0xce1822],
      [.023,1.004,0xfe432b],[.049,.983,0xe42220],[.064,.92,0xad1322],[.071,.80,0x931427]
    ]
    let previous
    for(const [offset,radius,c] of borders) {
      const row=ring(56,a=>{
        const drop=max(0,cos(a+.07))**10*max(0,-offset*1.83+.027)
        const ripple=.011*cos(5*a+.9)+.006*sin(3*a)
        const x=.276*sin(a)*radius
        const y=offset-.159*cos(a)*radius-drop+ripple
        const z=.226*cos(a)*radius+offset*.68+.37*drop
        const normal=new V(sin(a),-.77*cos(a),cos(a)).normalize()
        return vert(scarf,new V(x,y,z),normal,tone(c,.92+.078*sin(5*a)),0)
      })
      if(previous) bridge(previous,row)
      previous=row
    }
    oval(scarf,0xc61921,.193,.133,-.142,.082,.064,.076,14,7,0)
    for(let k=0;k<2;k++) {
      const tie=joint('Ribbon',scarf)
      ties.push(tie)
      const strip=[[0,.029,0,0xe32121],[.057,.057,.048,0xff4022],[.114,.070,.055,0xd92520],
        [.183,.079,.031,0xfd3021],[.218,.073,.021,0xff9b58],[.229,.069,.021,0xe12520],
        [.277,.046,.028,0xfe3827],[.358,.003,.061,0xbe1723]]
      let previous
      for (const [z,w,y,c] of strip) {
        const row=ring(10,a=>{
          const p=new V(w*cos(a),y+.013*sin(a)+.021*sq(cos(a)),-z)
          return vert(tie,p,new V(.3*cos(a),sin(a),.09).normalize(),c,0)
        })
        if(previous)bridge(previous,row)
        previous=row
      }
    }
  }

  // Continuous limb lofts, from the upper arm or haunch over the joint,
  // down the long shin, through the wrist / hock and into the heel.
  const frontLeg=[
    [0,.118,.011,.026],[0,.085,.067,.088],[0,0,.091,.114],[.31,0,.093,.109],
    [.69,0,.088,.093],[1,0,.074,.077],[1.23,0,.070,.072],[1.51,0,.063,.064],
    [1.78,0,.057,.058],[2,0,.054,.054],[2.42,0,.053,.050],[2.83,0,.056,.057],[3,0,.058,.056]
  ]
  const hindLeg=[
    [0,.196,.013,.029],[0,.153,.085,.112],[0,.078,.122,.16],[0,0,.137,.183],
    [.30,0,.142,.185],[.63,0,.133,.166],[.86,0,.122,.132],[1,0,.109,.107],
    [1.24,0,.098,.105],[1.54,0,.082,.086],[1.85,0,.066,.065],[2,0,.063,.064],
    [2.24,0,.055,.051],[2.61,0,.052,.047],[2.89,0,.055,.050],[3,0,.058,.057]
  ]
  const subdivisions=hero?4:2
  const hinge=x=>x<-.42?0:x>.42?x:sq(x+.42)/1.68
  for (const front of [false,true]) for(const sign of [-1,1]) {
    const names=front?['Shoulder','Elbow','Wrist','Heel']:['Thigh','Stifle','Hock','Heel']
    const chain=Array.from({length:3*subdivisions+1},(_,i)=>joint(names[i/subdivisions]||'Leg'))
    const upper=new V(), knee=new V(), ankle=new V(), heel=new V(), paw=joint('Paw')
    limbs.push({front,sign,upper,knee,ankle,heel,paw,chain})
    const at=t=>chain[0].index+subdivisions*3*clamp(t/3)
    const profile=front?frontLeg:hindLeg
    function legShade(id,a) {
      if(!hero) return tint(coat,cream,smooth((id-1.4)*1.67))
      const patch=front&&sign>0 ? smooth((id-1.43+.133*sin(3*a))*5)*smooth((2.75-id+.14*cos(2*a))*5) : 0
      const line=.055+.76*exp(-sq((id-2.12-.05*cos(3*a))/.21))
      const c=tint(cream,tint(0xa39a88,0x413c36,line),patch)
      return c.multiplyScalar(.89-.11*exp(-sq((id-.43)/.65))+.092*sin(a)*sign)
    }
    let last
    part('leg')
    const sections=(profile.length-1)*(hero?2:1)
    for(let j=0;j<=sections;j++) {
      const [id,y,w,d]=loft(profile,j/sections)
      const row=ring(hero?16:9,a=>{
        const p=new V(w*sin(a),y,d*cos(a)), n=new V(sin(a),.78*smooth(y*10),cos(a)).normalize()
        const lean=front?.875:.838
        return vert(at(id),p,n,legShade(id,a),1,new V(lean*p.x,y,lean*p.z))
      })
      if(last)bridge(last,row)
      last=row
    }
    part('coatFur')
    for(let k=0;k<(hero?(front?640:1100):0);k++) {
      const a=tau*rand(),t=.05+.916*rand(),[id,y,w,d]=loft(profile,t)
      const j=clamp(id/3)*3
      const n=new V(sin(a),0,cos(a)).normalize()
      const p=new V(sin(a)*w,y,cos(a)*d)
      const long=front?.011:.024
      const extension=(.006+rand()*long)*(.45+.73*smooth((2-j)*.69))
      const q=p.clone().addScaledVector(n,extension)
      q.y-=.016+.022*rand()
      q.z-=.011+(front?.009:.036)*smooth((1.73-id)*1.4)
      ribbon(at(j),p,n,q,n,tone(legShade(id,a),.81+.26*rand()),.0029+.003*rand(),at(j+.032))
    }
    part('paw')
    const m=hero?14:10,h=hero?8:5
    paw.scale.set(.897,.96,.862)
    oval(paw,tone(cream,.94),0,.059,.042,.071,.056,.098,m,h)
    for(const direction of [-1.5,-.5,.5,1.5]) {
      const z=.106-.015*abs(direction), x=.032*direction
      oval(paw,tone(cream,.969),x,.038,z,.027,.035,.051,hero?10:6,hero?6:4)

    }
    if(hero) {
      part('pads')
      for(const direction of [-1.5,-.5,.5,1.5]) {
        oval(paw,0x32282a,.032*direction,.009,.105-.015*abs(direction),.0149,.008,.024,8,5,0)
      }
      oval(paw,0x302629,0,.009,.027,.037,.009,.035,10,6,0)
      for(const d of [-1,1]) oval(paw,0x403030,.024*d,.011,.018,.022,.009,.025,8,4,0)
    }
  }

  // The tail has a narrow core, a woolly undercoat and longer, sweeping
  // awn and guard hairs. Every strand spans independently weighted joints,
  // so it curves with the plume, including around the tight bend at the tip.
  const count=hero?28:16, length=hero?1.63:1.45
  const tail=Array.from({length:count+1},(_,i)=>joint('Tail '+i))
  const linkAt=s=>tail[0].index+clamp(s)*count
  const taper=s=>sqrt(max(.0001,1-sq(clamp((s-.914)/.086))))
  const dryRadius=s=>(hero?.101:.075)*(.74+.28*smooth(s*3.8))*taper(s)
  const wetRadius=s=>(.055-.027*s)*taper(s)
  const tailColor=(s,a)=>{
    if(!hero) return s>.84?cream:Math.floor(s*9)%2?stripe:coat
    const h=.5+.5*cos(a)
    // The darker dorsal saddle gives way to three irregular silver bands.
    const dark=tint(0x554539,0x282325,smooth((s-.28)/.52))
    const warm=tint(0xd8bc96,0x664937,smooth((h-.11)/.84))
    const silver=tint(0xf0e9df,0xaea8a3,h)
    const q=s+.012*sin(4*a+9*s)+.007*cos(7*a-4*s)+.013*cos(a)
    const bands=max(1-smooth((abs(q-.527)-.027)/.025),1-smooth((abs(q-.671)-.027)/.019),
      1-smooth((abs(q-.802)-.025)/.021))
    return warm.lerp(dark,smooth((q-.313)/.201)).lerp(silver,bands).lerp(color(0x211e20),smooth((s-.828)/.071))
  }
  function tailVertex(s,a,r,c,n,rootAngle=a,rootS=s) {
    const point=new V(sin(a)*r,cos(a)*r,length*max(0,s-1))
    const w=wetRadius(rootS)
    return vert(linkAt(s),point,n,c,1.22,new V(sin(rootAngle)*w,cos(rootAngle)*w,0))
  }
  let prev
  part('tail')
  const sections=hero?count*2:count
  for(let k=0;k<=sections;k++) {
    const s=k/sections
    const row=ring(hero?22:10,a=>{
      const normal=new V(sin(a),cos(a),smooth((s-.89)*9)).normalize()
      return tailVertex(s,a,dryRadius(s),tone(tailColor(s,a),.81),normal)
    })
    if(prev)bridge(prev,row)
    prev=row
  }
  part('tailFur')
  for(let k=0;k<(hero?8900:0);k++) {
    const s=rand()*.993, a=rand()*tau
    const tuft=sin(24*a-19*s)+.59*cos(39*a+32*s)
    const guard=k%3===0
    const dl=(.029+.042*rand()+.01*tuft+(guard?.026:0))*(1-.65*smooth((s-.822)*6))
    const end=s+dl
    const da=.09*noise()+.060*tuft-.069*sin(a)
    const width=(guard?.014:.032)+rand()*(guard?.019:.044)
    const r=dryRadius(s)*.972
    const flare=(.026+.037*rand()+.008*tuft+(guard?.017:0))*(.61+.4*smooth(s*5.2))
    const tip=(r+flare)*taper(end-.059)
    const c=tone(tailColor(s+.014*noise(),a),.721+.546*rand())
    const n=new V(sin(a),cos(a),.055*noise()).normalize()
    const m=new V(sin(a+da),cos(a+da),.084+.129*noise()+.57*smooth((s-.835)*7)).normalize()
    const j=tailVertex(s,a-width,r,c,n,a,s)
    const h=tailVertex(s,a+width,r,c,n,a,s)
    const l=tailVertex(end,a+da,tip,tone(c,1.14),m,a,s)
    if(k%3) {
      const v=mix(s,end,.48),angle=a+.34*da,mid=mix(r,tip,.72)+.006
      const e=tailVertex(v,angle-width*.61,mid,c,n,a,s)
      const f=tailVertex(v,angle+width*.61,mid,c,n,a,s)
      tailFaces.push(j,h,e,h,f,e,e,f,l)
    } else tailFaces.push(j,h,l)
  }
  for(let i=0;i<(hero?1200:0);i++) {
    const s=.919+.079*rand(),a=rand()*tau,w=.038+.041*rand()
    const n=new V(sin(a),cos(a),.58).normalize()
    const m=new V(.54*sin(a),.54*cos(a),.85).normalize()
    const c=tone(0x231f21,.73+.72*rand())
    const j=tailVertex(s,a-w,dryRadius(s),c,n,a,s)
    const k=tailVertex(s,a+w,dryRadius(s),c,n,a,s)
    const r=rand()*.113
    const tip=tailVertex(1.012+(.052-.43*r)*rand(),a+noise()*.22,r,c,m,a,s)
    tailFaces.push(j,k,tip)
  }
  root.add(finish())

  // Desired tangent directions are sampled at equal arc length. A separate
  // spring drives each link and responds more slowly near the plume's end.
  const path=points=>{
    const samples=new T.CatmullRomCurve3(points.map(p=>new V(...p))).getSpacedPoints(count)
    return samples.slice(1).map((p,i)=>p.clone().sub(samples[i]).normalize())
  }
  const upright=path([[0,0,0],[.121,.107,-.26],[.334,.36,-.364],[.393,.702,-.362],[.55,.974,-.302],[.807,1.05,-.198],[.968,.90,-.104]])
  const trail=path([[0,0,0],[.006,-.119,-.323],[.048,-.276,-.69],[.106,-.269,-1.188],[.046,-.091,-1.58]])
  const curl=path([[0,0,0],[.24,-.138,-.171],[.486,-.176,-.057],[.538,-.17,.356],[.496,-.17,.743],[.309,-.166,1.078]])
  const rest=path([[0,0,0],[.287,-.125,-.163],[.525,-.159,.077],[.491,-.166,.449],[.512,-.163,.91],[.446,-.163,1.216]])
  const stretch=path([[0,0,0],[.07,-.048,-.232],[.16,-.33,-.548],[.37,-.528,-.88],[.48,-.61,-1.173],[.42,-.575,-1.42]])
  const velocity=upright.map(()=>new V()), tangents=upright.map(p=>p.clone())
  const axis=new V(), radial=new V(), other=new V(), goal=new V(), matrix=new T.Matrix4()
  const hip=new V(), chest=new V(), end=new V(), snout=new V()
  const mesh=root.children[0]
  let fur=1
  function coatLength(amount) {
    fur=hero?clamp(amount):1
    setFur(fur)
  }
  let stride=0, running=0, flying=0, seated=0, sleeping=0, lastTurn=0, initialized=false
  function update(time,delta=0,speed=0,airborne=false,action='',actionTime=0,turnRate=0) {
    const dt=min(.055,max(0,delta)), t=time+variant*2.318, u=actionTime
    const response=hz=>initialized?1-exp(-dt*hz):1
    const envelope=(name,duration,fadeIn,fadeOut)=>action===name?smooth(u/fadeIn)*smooth((duration-u)/fadeOut):0
    const call=envelope('meow',.95,.18,.38)
    const wash=envelope('groom',3,.49,.4)
    const reach=envelope('stretch',2,.52,.49)
    const jump=envelope('pounce',.45,.10,.20)
    const purr=action==='purr'?smooth(u/.26):0
    const roll=envelope('roll',2.4,.39,.39)
    running=mix(running,clamp(speed),response(15))
    flying=mix(flying,airborne?1:0,response(22))
    sleeping=mix(sleeping,action==='nap'?1:0,response(6))
    seated=mix(seated,action==='sit'?1:wash,response(7))
    lastTurn=mix(lastTurn,clamp(.5+turnRate*.5)*2-1,response(10))
    const idle=1-running, floor=1-flying
    const sit=seated*idle*floor*(1-roll), nap=sleeping*idle*floor*(1-roll)*(1-sit)
    const down=nap+roll, gait=1-sit-down
    const breath=sin(t*2.61)*.011*idle+purr*sin(t*31)*.003
    const lick=.5+.5*sin(u*tau*1.3)
    const activity=smooth(running*4.2)*floor*gait, gallop=smooth((running-.48)/.4)
    const cadence=1.42+2.23*running
    stride=(stride+dt*cadence)%1
    const beat=tau*stride
    const bob=activity*mix(-cos(beat*2)*.022,sin(beat+.12)*.066,gallop)
    const arch=gallop*activity*cos(beat+.15)
    const lean=-lastTurn*running*.08
    // Ease down to one side, linger belly-up, then bring all four paws under.
    const spin=action==='roll'?PI*(smooth((u-.32)/.69)+smooth((u-1.43)/.65)):0
    const wiggle=sin(22*u)*roll
    const theta=spin+.083*wiggle*smooth((u-.37)*3)*smooth((2.05-u)*3)
    const flank=abs(sin(theta)), bellyUp=.5*(1-cos(theta))
    mesh.rotation.z=theta
    mesh.position.set(.322*sin(theta)+.17*sin(.5*spin),.629*bellyUp+.032*flank*flank,0)
    hip.set(-lean*.28,.746+breath*.45+bob+.114*reach-.364*sit-.416*down-.097*jump,
      -.565+.079*sit+.034*down+.047*arch)
    chest.set(lean,.784+breath+bob*(1-.66*gallop)-.41*reach+.098*sit-.452*down-.137*jump,
      .391-.215*sit+.073*reach+.061*jump-.041*arch)
    torso.position.copy(hip)
    torso.rotation.set(-atan2(chest.y-hip.y,chest.z-hip.z),atan2(chest.x-hip.x,chest.z-hip.z),lean,'YXZ')
    torso.scale.set(1+breath*.84+.057*down,1-.069*down+.05*arch-.037*sit,hip.distanceTo(chest)/.956)
    const look=idle*(1-down)*(1-wash)*(1-reach)
    const turn=(.128*sin(t*1.22)+.082*sin(t*.686))*look-.18*lastTurn+.245*wash-.216*nap-.245*roll
    head.position.set(chest.x+turn*.121+.052*wash,1.18+breath+bob*.44+.101*sit-.817*down-.053*bellyUp-.525*reach
      -.241*wash-.069*lick*wash+.058*call-.137*jump-.112*running,
      chest.z+.278+.104*reach+.072*running+.097*down-.104*sit+.072*jump+.129*wash)
    head.scale.set(.762,.783,.771)
    head.rotation.set(.011-.023*look-.029*sin(t*1.95)*look+.086*running-.185*call+.32*wash+.17*lick*wash+
      .082*nap-.078*flying-.056*purr+.147*roll,turn,.059*sin(t*1.074)*look+.106*call-.155*wash+.257*nap+.096*purr+lean+.29*roll,'YXZ')
    neck.position.copy(chest).lerp(head.position,.48)
    neck.position.z-=.032*(1-down)
    neck.rotation.set(atan2(head.position.z-chest.z,head.position.y-chest.y),0,lean,'YXZ')
    neck.scale.set(1,1.13-.14*down,1)
    snout.set(0,-.155,.359).multiply(head.scale).applyQuaternion(head.quaternion).add(head.position)
    const mouth=call*(.94+.056*sin(u*16))+.716*wash*lick
    jaw.position.set(0,-.153,.302+.056*mouth)
    jaw.scale.set(.86,.036+mouth,.94)
    function blink(period,phase) {
      const elapsed=((t+phase)%period)-.103
      return 1-smooth((abs(elapsed)-.013)/.09)
    }
    const closed=max(blink(4.783,1.95),blink(6.13,.36),nap,reach*.92,wash*lick*.9,purr*.95,.47*roll)
    for(let k=0;k<2;k++) {
      const dir=k?1:-1, ear=ears[k], eye=eyes[k], lid=lids[k]
      const twitch=max(0,sin(t*1.427+dir*1.26))**24*sin(t*32)
      ear.position.set(dir*.157,.13,-.005)
      ear.rotation.set(-.16*running+.157*twitch-.17*down-.74*bellyUp,dir*(.436+.229*twitch),
        -dir*(.019+.213*down+.18*bellyUp+.115*running-.09*call+.034*sin(t*2.52+k)))
      eye.position.set(dir*.12,.033,.214-.047*smooth((closed-.66)/.26))
      eye.rotation.set(0,0,0)
      eye.scale.set(1,max(.001,1-closed*1.1),1-.38*closed)
      lid.position.set(dir*.12,.033,.225)
      lid.rotation.set(-.037,.376*dir,.015*dir,'YXZ')
      lid.scale.setScalar(.001+smooth((closed-.61)/.34))
    }
    scarf.position.copy(chest).lerp(head.position,.401)
    scarf.position.z-=.018
    scarf.scale.set(.94,.91-.133*down,.944-.06*down)
    scarf.rotation.set(-.318*sit+.379*reach+.536*down,turn*.34,lean)
    for(let k=0;k<ties.length;k++) {
      ties[k].position.set(.19,.13,-.14)
      ties[k].rotation.set(-.027-.59*bellyUp-.274*flank+.252*running+.142*sin(t*8-k)*running-.221*k+.049*sin(t*3.4-k),-.17-k*.57+.067*sin(t*2)+.218*lastTurn,.275-k*.46)
    }

    // Linear contact while planted reduces foot sliding. The swing interval
    // lifts the toes and reaches forwards. A four-beat walk becomes a trot,
    // then a gallop with a leading paw, spinal compression and suspension.
    const duty=mix(.604-.194*running,.306,gallop)
    const extent=min(.478,5*running*duty/cadence)*activity
    for(const {front,sign,upper,knee,ankle,heel,paw,chain} of limbs) {
      const base=front?chest:hip, flip=front?1:-1
      const walk=(sign>0?0:.5)+(front?0:.303+.197*smooth(running*2.15))
      const sprint=(sign>0?.093:0)+(front?0:.46)
      const phase=(stride+mix(walk,sprint,gallop))%1
      const swing=max(0,(phase-duty)/(1-duty))
      const step=extent*(phase<duty?1-2*phase/duty:-cos(PI*swing))
      const lift=activity*sq(sin(PI*swing))*(.076+.103*running)
      const x=sign*(front?.144:.149),z=base.z+(front?.014:-.011)
      const knead=front?purr*max(0,sin(t*8.6)*sign):0
      const groom=front&&sign===1?wash:0
      const twitch=sin(t*17+sign*1.78+flip*.93)
      const tuck=roll*(.152+.035*twitch)
      upper.set(base.x+x,base.y-(front?.035:.018),z+.118*step)
      let pz=z+step+(front?.057+.482*reach+.146*sit+.24*nap+.292*jump:-.015+.29*sit+.182*nap-.142*jump)
        +flying*flip*.336+groom*(.19+.043*lick)+knead*.043
      let py=lift+.226*flying+.041*knead+groom*(.744+.048*lick)+jump*.083
      const px=x+sign*(.027*nap+.033*lift)+groom*(-.061)-sign*.039*roll
      pz+=tuck+.071*roll*sign+idle*gait*sign*(front?.031:-.057)
      py=mix(py,.025*roll+.031*flank+(-.109+.058*twitch)*bellyUp,roll)
      paw.position.set(px,py,pz)
      if(groom) {
        paw.position.lerp(end.set(snout.x+.036,snout.y-.118-.038*lick,snout.z+.028),groom)
        pz=paw.position.z
        py=paw.position.y
      }
      paw.rotation.set(.31*sin(tau*swing)*activity-.248*flying*flip-.83*groom+.256*knead-.524*bellyUp+.119*wiggle,
        sign*(.078+.184*nap+.28*roll),-.20*groom+.16*roll*sign)
      heel.set(0,.065,.007).applyQuaternion(paw.quaternion).add(paw.position)
      const back=front?.006:.087
      ankle.set(mix(px,base.x+x,.156),
        py+(front?.165:.251)-.068*nap-.043*sit-.187*groom+.034*lift-.076*reach,
        pz-back+.013*step-.038*nap-.056*sit-.127*groom-.082*lift)
      const start=upper, stop=ankle
      const dy=start.y-stop.y,dz=stop.z-start.z
      const span=max(.001,hypot(dy,dz))
      const flex=sqrt(max(.001,sq(front?.315:.29)-.25*span*span))
      const bend=(front?-.373:.96)*flex
      knee.set(mix(start.x,stop.x,.44)+sign*(.014+.062*nap+.045*roll),
        max(.104-.18*roll,mix(start.y,stop.y,.48)+bend*dz/span-.084*groom),
        mix(start.z,stop.z,.48)+bend*dy/span-.055*groom)
      if(!front) {
        // Fold the hind legs alongside the belly when sitting or asleep.
        knee.lerp(end.set(x*1.10,.207-.053*nap,z+.248),sit+nap)
        ankle.lerp(end.set(x,.082,z+.038),sit+nap)
      }
      if(roll>0) {
        knee.lerp(end.set(x*1.012,.144-.068*bellyUp,z+(front?-.106:.211)),roll)
        ankle.lerp(end.set(px,py+.083,pz-(front?.119:.175)),roll)
      }
      // A rounded polyline through four anatomical anchors avoids the sharp
      // pinch that linear interpolation creates over flexed knees and hocks.
      for(let i=0;i<chain.length;i++) {
        const f=i/subdivisions,v=hinge(f-1),w=hinge(f-2)
        chain[i].position.copy(upper).multiplyScalar(1-f+v).addScaledVector(knee,f-2*v+w)
          .addScaledVector(ankle,v-2*w).addScaledVector(heel,w)
      }
      for(let i=0;i<chain.length;i++) {
        const a=chain[max(i-1,0)].position,b=chain[min(i+1,chain.length-1)].position
        const tilt=atan2(a.z-b.z,max(.004,a.y-b.y))
        chain[i].rotation.x=tilt*(.12+.66*smooth(i/subdivisions))*smooth((chain.length-1-i)/subdivisions)
      }
    }
    const steps=max(1,Math.ceil(dt*80)), springDt=dt/steps
    const yaw=-lastTurn*.94
    const trailAmount=max(smooth(running*1.59),jump,flying,roll)
    tail[0].position.set(hip.x,hip.y+.072,hip.z-.231)
    radial.copy(up)
    for (let i=0;i<=count;i++) {
      if (i<count) {
        const s=(i+.5)/count
        const target=goal.copy(upright[i]).lerp(trail[i],trailAmount).lerp(curl[i],sit).lerp(rest[i],nap).lerp(stretch[i],reach)
        target.x+=gait*((.189+.156*s)*sin(t*2.32-3.8*s)+.058*sin(t*4.59-1.43*s)+yaw*s)
          +(nap+sit)*.24*sin(t*3.31-5*s)*s**5+roll*.23*sin(t*11-5*s)
        target.y+=gait*(.065*cos(t*2.193-4*s)+.094*sin(beat-3*s)*running+.188*jump-.152*flying)
        target.z+=.154*gait*sin(t*2.216-2*s)*(1-trailAmount)
        target.normalize()
        const link=tangents[i],vel=velocity[i]
        if(!initialized) link.copy(target)
        else {
          const freq=34-22*s
          for(let step=0;step<steps;step++) {
            vel.addScaledVector(axis.subVectors(target,link),freq*freq*springDt)
            vel.multiplyScalar(1/(1+1.52*freq*springDt))
            link.addScaledVector(vel,springDt).normalize()
          }
        }
        const start=tail[i].position,tip=tail[i+1].position
        tip.copy(start).addScaledVector(link,length/count)
        const radius=hero?mix(wetRadius(s),.183*taper(s-.052),fur):dryRadius(s)
        const floorDelta=radius-(start.x*sin(theta)+start.y*cos(theta)+mesh.position.y)
        const vertical=link.x*sin(theta)+link.y*cos(theta)
        if(floorDelta>vertical*length/count) {
          // Preserve link length on contact, even while the body rolls.
          const rise=min(1,floorDelta*count/length)
          const slide=sqrt(max(0,1-rise*rise)/max(1e-6,1-vertical*vertical))
          axis.copy(link).multiplyScalar(slide)
          axis.x+=(rise-slide*vertical)*sin(theta)
          axis.y+=(rise-slide*vertical)*cos(theta)
          tip.copy(start).addScaledVector(axis,length/count)
        }
        axis.subVectors(tip,start).normalize()
      }
      if(i>0&&i<count)axis.add(end.subVectors(tail[i].position,tail[i-1].position).normalize()).normalize()
      if(abs(radial.dot(axis))>.998) radial.set(1,0,0)
      radial.addScaledVector(axis,-radial.dot(axis)).normalize()
      other.crossVectors(radial,axis).normalize()
      tail[i].quaternion.setFromRotationMatrix(matrix.makeBasis(other,radial,axis))
    }
    initialized=true
  }
  update(0,0)
  return {root,update,setFur:coatLength}
}
