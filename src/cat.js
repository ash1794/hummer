import {facePoint,socketDepth as depth,opening,cornea,landmarks} from './skull.js'
import * as T from 'three'

const { sin, cos, PI, max, min, sqrt, exp, abs, atan2, hypot } = Math
const tau = 2 * PI, V = T.Vector3
const clamp = x => min(1, max(0, x))
const limit = (x,m) => min(m,max(-m,x))
const mix = (x, y, t) => x + (y - x) * t
const smooth = t => (t = clamp(t), t * t * (3 - 2 * t))
const sq = x => x * x
const color = hex => new T.Color(hex)
const tint = (a, b, t) => color(a).lerp(color(b), clamp(t))
const tone = (a, v) => color(a).multiplyScalar(v)
const up = new V(0, 1, 0)

// Base colour, guard hairs, tabby stripes, bib, iris, inner ear.
const coats = [
  [0x8c7768, 0xbca48c, 0x3c3430, 0xfbf9f5, 0xb6c082, 0xedaaa0],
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
function coatShader(shader, gaze) {
  shader.uniforms.felineGaze={value:gaze}
  shader.uniforms.coatGrain={value:grain}
  shader.vertexShader = 'attribute float surface; centroid varying float vSurface; centroid varying vec3 vRest; centroid varying vec3 vPigment;\n' +
    shader.vertexShader
      // At most two joints affect each vertex. Skip unused bone fetches.
      .replace('#include <skinbase_vertex>', `
        #ifdef USE_SKINNING
          mat4 boneMatX = getBoneMatrix(skinIndex.x);
          mat4 boneMatY = skinWeight.y > 0. ? getBoneMatrix(skinIndex.y) : boneMatX;
          mat4 boneMatZ = mat4(0.);
          mat4 boneMatW = mat4(0.);
        #endif`)
      .replace('#include <color_vertex>', '#include <color_vertex>\n vSurface = surface; vRest = position; vPigment = color.rgb;')
  shader.fragmentShader = 'centroid varying float vSurface; centroid varying vec3 vRest; centroid varying vec3 vPigment; uniform sampler2D coatGrain; uniform vec4 felineGaze;\n' + shader.fragmentShader
    .replace('#include <color_fragment>', `
      // Centroid interpolation keeps narrow whiskers and eyelid triangles
      // inside their covered samples on a multisampled HDR target.
      float coatSurface=clamp(vSurface,-4.,1.4);
      diffuseColor.rgb*=clamp(vPigment,vec3(0.),vec3(1.));
      if(any(isnan(diffuseColor.rgb))) diffuseColor.rgb=vec3(.45);
      if(coatSurface > .18 && coatSurface < .20){
        vec2 threads=vec2(vRest.x+.62*vRest.z, vRest.y-.39*vRest.z);
        float weave=texture2D(coatGrain,threads*vec2(5.,3.)).r;
        diffuseColor.rgb *= .839+.306*weave;
      }
      if(coatSurface > .55 && coatSurface < .9){
        vec3 p = vec3(abs(vRest.x),vRest.yz);
        vec2 flow = vec2(p.y - .36*p.z + .25*p.x, p.z+.39*p.x);
        if(coatSurface < .63) flow=vec2(p.x-.28*p.z,.73*p.y-.23*p.z);
        if(coatSurface > .73) flow=vec2(p.y+.36*p.x-.18*p.z,.64*p.x-.76*p.z);
        vec2 uv = flow * vec2(3.,.51);
        float hairs = texture2D(coatGrain,uv).r;
        float shadow = texture2D(coatGrain,uv*.487).r;
        if(coatSurface > .73){
          vec2 blaze = vec2(p.x-.33*p.y-.18*p.z,p.y+.16*p.z);
          float fore = texture2D(coatGrain,blaze * vec2(3.6,.67)).r;
          hairs=mix(fore,hairs,smoothstep(-.027,.071,p.x-.15-.46*p.y));
        }
        diffuseColor.rgb *= .815 + .271*hairs + .099*shadow;
      }`)
    .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n normal *= faceDirection; if(!(dot(normal,normal)>.001)) normal=vec3(0.,0.,1.);')
    .replace('#include <opaque_fragment>', `
      vec3 eye = vViewPosition*inversesqrt(max(1.e-8,dot(vViewPosition,vViewPosition)));
      float grazing = clamp(1. - abs(dot(eye,normal)),0.,1.);
      float fur = max(0.,coatSurface);
      outgoingLight += fur * grazing * grazing * vec3(1.,.91,.81) *
                     (.056 + .16 * sqrt(max(vec3(0.),diffuseColor.rgb)));
      if(coatSurface < -2.5){
        float side = coatSurface < -3.5 ? -1. : 1.;
        vec2 st = vRest.xy + vec2(side*felineGaze.z,.001) - felineGaze.xy;
        float r = length(st * vec2(22.6,23.));
        float a = r>1.e-5?atan(st.y,st.x):0.;
        vec2 fibre=vec2(a*.178,r*.049);
        float ray=texture2D(coatGrain,fibre).r;
        float strands=texture2D(coatGrain,fibre*.45).r;
        float dusk=smoothstep(.015,.031,felineGaze.w);
        float collarette=1.-smoothstep(.31+.13*ray,.66+.13*ray,r);
        vec3 field=outgoingLight*(.48+.37*ray+.27*strands);
        field=mix(field,vec3(.314,.205,.072),.36*collarette);
        vec3 rim=vec3(.023,.017,.014);
        field=mix(field,rim,smoothstep(.706,.926,r));
        field*=mix(vec3(.74,.79,.73),vec3(.065,.09,.117),dusk);
        float h=abs(st.y+.001)/mix(.027,.033,dusk);
        float width=abs(st.x)/max(.001,felineGaze.w);
        float pupil=mix(width+.32*h+.68*h*h,sqrt(width*width+h*h),.19+.81*dusk);
        float soft=max(.018,.72*fwidth(pupil));
        field=mix(vec3(.0024,.0032,.0029),field,smoothstep(1.-soft,1.+soft,pupil));
        field*=1.-.74*smoothstep(-.006,.025,st.y);
        vec3 reflected=reflect(-eye,normal);
        float ambient=smoothstep(-.08,.74,reflected.y);
        field+=vec3(.036,.056,.068)*ambient*ambient*mix(.93,.31,dusk);
        float offset=clamp(eye.x,-.73,.73)*.009;
        vec2 sparkle=(st-vec2(-.006+offset,.01))*vec2(476.,548.);
        vec2 pin=(st-vec2(.001+offset,.013))*810.;
        float glint=exp(-dot(sparkle,sparkle)*.87)+.81*exp(-dot(pin,pin));
        outgoingLight=field+vec3(.89,.95,.972)*glint*(1.-.54*dusk);
      }else if(coatSurface < -.5) {
        float reflection = smoothstep(.10,.74,reflect(-eye,normal).y);
        outgoingLight += vec3(.066,.095,.116) * reflection * reflection;
        outgoingLight += max(0.,-coatSurface - 1.) * diffuseColor.rgb;
      }
      if(coatSurface > .15){
        vec3 bright = max(outgoingLight - vec3(.69), vec3(0.));
        outgoingLight += .31 * (1. - exp(-3.22*bright)) - bright;
      }
      if(any(isnan(outgoingLight))||any(isinf(outgoingLight))) outgoingLight=diffuseColor.rgb*.52;
      outgoingLight=clamp(outgoingLight,vec3(0.),vec3(1.1));
      #include <opaque_fragment>`)
}

// Cubic interpolation of the radii and offsets through an anatomical profile.
function loft(rows, t) {
  t = clamp(t) * (rows.length - 1)
  const k = min(rows.length - 2, Math.floor(t)), f = t - k
  const a = rows[max(0, k-1)], b = rows[k], c = rows[k+1], d = rows[min(rows.length-1, k+2)]
  return b.map((v, i) => v + .5*f*(c[i]-a[i]+f*(2*a[i]-5*v+4*c[i]-d[i]+f*(3*(v-c[i])+d[i]-a[i]))))
}

function sculpt(hero,gaze) {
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
  function bridge(a,b,closed=true) {
    for (let i=0; i<a.length-(closed?0:1); i++) {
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
      if((j===0||j===rows)&&(b.name==='Spine'||b.name==='Head')) {
        for(let i=1;i+1<row.length;i++)indices.push(row[0],row[j?i:i+1],row[j?i+1:i])
      }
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
    const coatMaterial=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide})
    coatMaterial.onBeforeCompile=shader=>coatShader(shader,gaze)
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

// The root follows the game's ballistic path. These keys only articulate
// the cat around it. Positions are pairs (height, forward) in cat space,
// followed by the head pitch, forepaw pitch, hind-paw pitch and splay.
const poses = {
  //       hip           shoulder     head          forefeet     hind feet      angles & splay
  stand:  [.746,-.565,   .784,.391,   1.18,.669,    0,.461,        0,-.59,      0, 0,0,0],
  coil:   [.521,-.465,   .578,.365,   .826,.738,    0,.492,        0,-.48,    -.18, 0,0,.034],
  push:   [.785,-.456,   1.126,.425,  1.381,.739,   .674,.873,    -.111,-.772,-.284,.44,.51,.035],
  extend: [.71,-.571,    1.14,.326,   1.349,.689,  1.24,.943,   .151,-1.121, -.194,.126,.705,.019],
  shelf:  [.721,-.472,   .718,.332,   1.02,.634,    .042,.428,   .218,-.484,  .095,.087,.174,.038],
  hang:   [.348,-.282,   1.08,.314,   1.285,.493,  1.51,.872,   -.195,-.324, -.238,.03,.47,.016],
  lever:  [.485,-.43,    .861,.361,   1.023,.709,   .69,.704,    .073,-.247,  .088,0,.463,.034],
  haul:   [.767,-.519,   .652,.406,   .879,.729,        0,.561,   .103,-.672, .177,0,.152,-.011],
  slip:   [.361,-.284,   1.121,.267,  1.378,.488,  1.597,.674,  -.109,-.462, -.31,.146,.63,.098],
  right:  [.86,-.485,    .768,.479,   .972,.786,    .456,.83,    .328,-.819, .223,.337,.568,.113],
  fall:   [.842,-.528,   .731,.408,   .893,.742,    .086,.732,   .133,-.785, .165,.176,.264,.096],
  touch:  [.767,-.519,   .652,.406,   .879,.729,        0,.608,  .103,-.672, .177,0,.152,.055],
  land:   [.488,-.504,   .438,.411,   .665,.743,        0,.623,      0,-.562,.198,0,0,.045]
}
function poseBetween(p,a,b,u) {
  const f=smooth(u)
  for(let i=0;i<p.length;i++)p[i]=mix(a[i],b[i],f)
}
function aerialPose(p,phase,u,vy) {
  const k=poses
  switch(phase) {
    case 'gather': poseBetween(p,k.stand,k.coil,u); return smooth(u*3.3)
    case 'rise':
      if(u<.355) poseBetween(p,k.coil,k.push,u/.355)
      else poseBetween(p,k.push,k.extend,(u-.355)/.645)
      break
    case 'reach': poseBetween(p,k.extend,k.hang,u); break
    case 'crest':
      if(u<.47) poseBetween(p,k.haul,k.shelf,u/.47)
      else poseBetween(p,k.shelf,k.touch,(u-.47)/.53)
      break
    case 'hang': p.set(k.hang); break
    case 'pull':
      if(u<.48) poseBetween(p,k.hang,k.lever,u/.48)
      else poseBetween(p,k.lever,k.haul,(u-.48)/.52)
      break
    case 'slip': poseBetween(p,k.hang,k.slip,u); break
    case 'fall':
      if(u>.81) poseBetween(p,k.fall,k.touch,(u-.81)/.19)
      else poseBetween(p,k.right,k.fall,max(u/.81,-vy*.125))
      break
    case 'land':
      if(u<.325) poseBetween(p,k.touch,k.land,u/.325)
      else poseBetween(p,k.land,k.stand,(u-.325)/.675)
      return 1-smooth((u-.435)/.565)
    default:return 0
  }
  return 1
}

// Optional pose.aim is a point relative to the cat's root. pose.feet supplies
// signed ground heights in the order front left, front right, rear left, rear
// right. The returned feet array exposes live sample points in that same order.
export function createCat(variant=0) {
  const hero = variant===0, root = new T.Group()
  root.name = 'Cat'
  const gaze=new T.Vector4(0,0,.007,.018)
  const {part,joint,vert,bridge,ring,skin,oval,line,ribbon,finish,setFur,tailFaces} = sculpt(hero,gaze)
  const [coat,side,stripe,cream,iris,pink] = coats[variant] || coats[0]
  const ink=0x231c20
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
    [.779,-.038,.238,.309],[.929,-.031,.237,.312],[1.041,-.015,.211,.286],
    [1.142,.013,.183,.228],[1.221,.036,.118,.141],[1.245,.055,.007,.012]
  ]
  torso.press=p=>new V(.827*p.x,p.y*.841+.025,p.z)
  neck.press=p=>new V(.789*p.x,.96*p.y,.799*p.z)
  const bodyPoint=(a,t)=>{
    const [z,y,w,h]=loft(trunk,t)
    const vertical=y+sin(a)*h
    return new V(cos(a)*w,vertical*(vertical<0?.77:1),z)
  }
  const bodyColor=(a,t,p)=>{
    const x=p.x,z=p.z,h=sin(a)
    let c
    if (hero) {
      const shoulder=sq((z-.688-.21*x+.056*cos(a*3))/.164)+sq((x-.028)/.197)
      const blade=sq((z-.753-.16*x)/.052)+sq((x+.14)/.141)
      const rump = sq((z+.206)/.193)+sq((x+.04)/.194)
      const mask=1-smooth((min(shoulder,rump,blade)-.82+.086*sin(32*z+11*a))/.29)
      const tabby=tint(coat,stripe,.29+.28*cos(31*z+14*x+1.6*cos(a*3)))
      c=tint(cream,tabby,mask*smooth((h-.126)/.474))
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
  // Flow from sternum to the occiput, with room for the jaw to rotate.
  // An oval ends too soon behind the ear and reads as a detached ball.
  const ruff=[
    [-.282,.004,.012,.011],[-.242,.103,.1,.096],[-.194,.156,.159,.143],
    [-.103,.201,.19,.19],[.014,.212,.205,.222],[.102,.206,.209,.21],
    [.176,.173,.186,.183],[.236,.123,.119,.141],[.279,.041,.033,.038],[.281,.004,.008,.006]]
  skin(neck,(a,t)=>{
    const [y,w,back,front]=loft(ruff,t),c=cos(a)
    return new V(w*sin(a),y,c*(c>0?front:back))
  },a=>hero?tone(cream,.887-.062*cos(a)):side,hero?42:14,hero?29:9,.591)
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

  function headColor(a,t,p) {
    const x=abs(p.x), y=p.y, f=cos(a), sideAngle=Math.acos(f)
    const crown=smooth((y-.036)/.18)
    const blaze=.085-.071*smooth((y-.032)/.132)+.005*sin(y*51)+.006*sin(a*5)
      +(hero&&p.x<0?.058*exp(-sq((y-.071)/.06)):.002)
    const cheek=-.014-.047*smooth((x-.147)/.091)-.008*sin(6*a)
    const mask=smooth((x-blaze+.015)/.028)*smooth((y-cheek+.012)/.037)
    let marked=max(mask,smooth((.23-f)*3.5)*smooth((y+.119-.112*abs(sin(a)))*14),smooth((y-.17)*15))
    let tabby=tint(hero?0xb6a494:side,hero?0x726054:coat,.155+.64*crown+.21*cos(5*a-.77))
    const bar=x+.026*sin(y*13+.2)+.004*sin(9*a)
    const brow = max(exp(-sq((bar-.054)/.015)),exp(-sq((bar-.116)/.012)),.7*exp(-sq((bar-.168)/.016)))
    const cheekStroke=exp(-sq((y-.046+.087*(sideAngle-.71))/.012))*smooth((sideAngle-.55)*11)
    const back=smooth(-f*3)*(.54+.19*cos(11*a+13*y+.49*sin(14*y+4*a))+.09*cos(7*a+23*y)+.07*sin(81*y+28*a))
    tabby.lerp(color(stripe),clamp(.98*brow*smooth((y-.035)/.074)+.9*cheekStroke+.79*back+.31*crown))
    if (!hero) {
      marked=smooth((y+.073+min(.115,.46*x))/.075) * smooth((x-.025+max(0,y-.058))/.057)
      if(variant===5) tabby.lerp(color(stripe),smooth((f-.237)*2)*smooth((.209-y)*7))
    }
    const c=tint(cream,tabby,marked)
    const eyeRadius=sqrt(sq((x-.113)/.068)+sq((y-.021)/.046))
    c.lerp(color(0xffebcb),.73*exp(-sq((eyeRadius-1.193)/.317))*smooth(f))
    const angleShadow=.548*exp(-sq((x-.113)/.064)-sq((y-.027)/.043))*smooth(f)
    return c.multiplyScalar(.915+.078*sin(t*PI)-angleShadow-.15*smooth((-y-.148)/.08))
  }
  part('head')
  skin(head,facePoint,headColor,hero?166:24,hero?92:14,.81)
  part('faceFur')
  for(let i=0;i<(hero?5880:0);i++) {
    const a=tau*rand(),t=.043+rand()*.935
    const p=facePoint(a,t), sideFur=smooth((abs(p.x)-.145)/.098)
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
      const a=sign*(.419+1.086*rand()), t=.245+.232*rand()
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
    // The rim curls back on itself. A second raised fold guards the entrance
    // to the canal, and fine blonde hairs sweep across the rose-coloured cup.
    const ear=joint('Ear',head)
    ears.push(ear)
    const contour=[
      [-.056,-.027],[.017,-.056],[.056,-.041],[.09,-.004],[.113,.049],
      [.128,.129],[.139,.204],[.137,.267],[.124,.291],[.101,.288],
      [.052,.263],[-.004,.211],[-.052,.147],[-.086,.078],[-.095,.036],
      [-.083,.001],[-.056,-.027]
    ]
    const rim=[
      [.001,-.097,0x564234],[.405,-.092,0x6b5244],[.685,-.067,0x7c644f],
      [.882,-.034,0x95775c],[.971,-.008,0x805c4a],[1,.016,0x67403a],
      [.973,.029,0xbc8b76],[.929,.038,0xf1d8b6],[.867,.037,0xc58677],
      [.816,.025,0xbc8073],[.775,.013,0xd19388],[.696,-.003,0xd58b82],
      [.575,-.02,0xba605e],[.443,-.035,0xad5a55],[.29,-.046,0x89514b],
      [.176,-.055,0x5e342f],[.002,-.056,0x492626]
    ]
    function earPoint(a,r,d) {
      const [x0,y0]=loft(contour,a/tau)
      const x=mix(.023,x0,r),y=mix(.093,y0,r)
      return new V(sign*x,y,d+.049-.186*y-.068*x-.052*smooth((.13-y)/.15))
    }
    let last
    const n=hero?80:16
    for(let j=0;j<rim.length;j+=hero?1:2) {
      const [r,d,c]=rim[j]
      const row=ring(n,a=>{
        const p=earPoint(a,r,d)
        const outer=new V(p.x-.023*sign,p.y-.093,0).normalize()
        const angle=j<5?-1:j<7?-.1:1
        const normal=outer.multiplyScalar(j<7?.67:j<10?.14:-.46).add(new V(0,.04,angle)).normalize()
        const pigment=hero?tone(c,.819+.097*cos(3*a)+.083*cos(7*a)+.25*smooth(p.y*4.6)):j<9?coat:pink
        return vert(ear,p,normal,pigment,.45)
      })
      if(last) bridge(last,row)
      last=row
    }
    if(hero) {
      line(ear,0x9c624e,[[.083*sign,.044,.033,.007],[.066*sign,.069,.034,.011],
        [.054*sign,.077,.034,.009],[.041*sign,.095,.021,.004],[.037*sign,.124,.02,.0009]],7,.31)
      line(ear,0xf4c2a4,[[-.041*sign,.091,.066,.007],[-.021*sign,.071,.063,.014],
        [.003*sign,.067,.058,.012],[.032*sign,.08,.046,.004]],7,.42)
    }
    part('faceFur')
    if(hero) for(let k=0;k<498;k++) {
      const a=rand()*tau
      const p=earPoint(a,.85+rand()*.08,.032),n=new V(.25*sign,.025,1).normalize()
      const q=p.clone()
      const tuft=(.013+rand()*.083)*(1-.59*smooth((p.y-.215)*10))
      const rootDir=p.x*sign
      q.x+=1.13*(.076*sign-p.x)*tuft*11
      q.y+=.021+.03*rand()-.029*smooth((p.y-.16)*11)-.032*rootDir
      q.z+=.011+.018*rand()
      const hair=tint(0xebcc9b,cream,.63*rand())
      ribbon(ear,p,n,q,n,tone(hair,.57+.41*rand()),.00031+.00061*rand(),ear,.004+rand()*.008)
    }
    if(hero) for(let k=0;k<350;k++) {
      const a=tau*rand(), r=.22+.76*rand(), d=-.097+.09*r*r
      const p=earPoint(a,r,d),n=new V(.23*sign,.32,-.79).normalize()
      const q=p.clone().add(new V(sign*(.003+.012*rand()),.006+.012*rand(),-.009))
      ribbon(ear,p,n,q,n,tone(tint(coat,stripe,.58),.681+.763*rand()),.00059+.00097*rand())
    }

    // The cornea sits in the socket, behind asymmetric upper and lower
    // lid margins. Its circular iris is seen through the almond aperture.
    part('iris')
    const eye=joint('Eye',head), lid=joint('Lid',head)
    eyes.push(eye)
    lids.push(lid)
    const width=landmarks.eyeHalfWidth, halfX=landmarks.leftEye[0], level=landmarks.leftEye[1]
    const steps=hero?52:12, rows=hero?24:6
    const height=u=>max(0,1-u*u)**.615
    function eyeSurface(x,y) { return depth(sign*halfX+x,level+y)-.212 }
    let previous
    for(let i=0;i<=rows;i++) {
      const v=i*2/rows-1
      const row=[]
      for(let j=0;j<=steps;j++) {
        const u=j*2/steps-1,x=sign*width*u,y=opening(u,v)
        const z=cornea(u,v)-.212
        const normal=new V(sign*(.32+.78*u),.086+.79*v*height(u),1).normalize()
        const pigment=tone(iris,.90-.22*v)
        row.push(vert(eye,new V(x,y,z),normal,pigment,sign>0?-3:-4))
      }
      if(previous)bridge(previous,row,false)
      previous=row
    }
    part('lid')
    const lidBands=[1,1.054,1.112,1.159,1.256,1.402]
    previous=null
    for(let k=0;k<lidBands.length;k++) {
      const r=1+.744*(lidBands[k]-1)
      const row=ring(hero?68:24,a=>{
        const u=cos(a), top=sin(a)>0
        const x=sign*u*width*r,y=opening(u,top?1:-1)*r
        const z=eyeSurface(x,y)+[.0039,.0048,.0046,.0031,.0003,-.0025][k]
        const base=tint(0x8d6243,0xf0d1aa,top?.17:.88)
        const colour=top?[ink,0x2a1b11,0x392317,0x58371b,base,side]:
          [0x321e15,0x482821,0x693626,0x945c3d,base,cream]
        const normal=new V(sign*(.35+.47*u),top?.07:-.08,1).normalize()
        return vert(eye,new V(x,y,z),normal,colour[k],0)
      })
      if(previous)bridge(previous,row)
      previous=row
    }
    for(const outer of [false,true]) {
      const sweep=[]
      for(let i=0;i<9;i++) {
        const t=i/8
        const x=sign*(outer?1:-1)*(width-.004+(outer?.023:.008)*t)
        const y=outer?.017+.001*sin(PI*t)-.006*t:-.024-.012*t
        sweep.push([x,y,eyeSurface(x,y)+.003,.00265*(1-.968*t)])
      }
      line(eye,outer?0x3c271e:0x924d41,sweep,4)
    }
    const fold=[]
    for(let i=0;i<=16;i++) {
      const u=i/8-1,x=sign*u*width,y=.006*(1-u*u)+.011*u-.003
      fold.push([x,y,eyeSurface(x,y)+.004,.0009+.0033*(1-u*u)])
    }
    line(lid,ink,fold,5)
    part('whiskers')
    // Softly shaded whisker follicles and long, tapered vibrissae.
    const count=hero?12:4
    for(let j=0;j<count;j++) {
      const x=sign*(.052+.021*(j%4))+.01*noise(), y=-.115-.011*Math.floor(j/4)-.007*(j%4)+.003*noise()
      const z=depth(x,y)
      if(hero) oval(head,0xa07351,x,y,z-.00025,.0023,.0021,.0013,5,3)
      const arc=[]
      const level=1-2*j/(count-1), length=(hero?.213:.283)+rand()*.147
      const samples=hero?26:5, sweep=.018+.021*rand(), drag=.058+.057*rand()
      const randArc=rand()
      for(let k=0;k<=samples;k++) {
        const f=k/samples
        arc.push([x+sign*f*length,y+f*(level*.077+.059)-f*f*(.087+.069*randArc+.014*level),
          z+f*sweep*3-f*f*(sweep*3+drag),.00094*(1-.97*f)])
      }
      line(head,0xfff6df,arc,4,1.16)
    }
    if(hero) for(let i=0;i<3;i++) {
      const x=sign*(.132+.021*i), y=.095+.007*i,z=depth(x,y)
      const curve=[]
      for(let k=0;k<=12;k++) {
        const f=k/12
        curve.push([x+sign*(.096+.027*i)*f,y+.091*f+.027*sin(f*PI),z+.022*sin(f*PI)-.039*f*f,.00114*(1-.965*f)])
      }
      line(head,0xe8d7bc,curve,3,.94)
    }
    part('mouth')
    const mouth=[]
    for (let k=0;k<=10;k++) {
      const f=k/10, x=sign*.059*f, y=-.177-.009*sin(.815*f*PI)-.004*f
      mouth.push([x,y,depth(x,y)+.00065,.00214*(1-.994*f)])
    }
    line(head,0x956862,mouth,6)
  }
  part('mouth')
  const groove=[]
  for (let i=0;i<5;i++) {
    const y=-.139-.0095*i
    groove.push([0,y,depth(0,y)+.0012,.00243*(1-.13*i)])
  }
  line(head,0x995b52,groove)
  part('nose')
  const nose=[
    [-.149,.003,.009],[-.141,.011,.015],[-.125,.019,.017],[-.115,.036,.019],
    [-.104,.043,.017],[-.097,.031,.012],[-.094,.002,.008]
  ]
  skin(head,(a,t)=>{
    const [y,w,d]=loft(nose,t)
    const lobe=.0024*exp(-sq((abs(sin(a))-.58)/.21))
    return new V(sin(a)*w,y+lobe,.3505+cos(a)*d)
  },(a,t)=>tint(0xb35262,0xffb4ad,t+.076*cos(5*a)),hero?44:10,hero?18:5,.06)
  for(const sign of [-1,1]) {
    line(head,0x67333c,[[.012*sign,-.134,.362,.0004],[.015*sign,-.123,.3632,.0026],
      [.020*sign,-.119,.365,.0033],[.029*sign,-.116,.362,.0027],[.037*sign,-.111,.359,.0012],
      [.04*sign,-.109,.356,.0003]],8)
  }
  part('jaw')
  // The two corners remain attached when the middle of the jaw drops.
  // A shaped tongue occupies only the floor of the mouth.
  const mouthRows=[
    [0,0x402420],[.10,0x361b1d],[.38,0x321a20],[.49,0x512127],
    [.63,0xeb8485],[.8,0xf69891],[.933,0xd56d70],[1,0x632d2c],
    [1.068,0xb08a75],[1.167,0xf3e4d6],[1.31,cream],[1.52,cream]
  ]
  let lower
  for(const [f,c] of mouthRows) {
    const row=[]
    for(let j=0;j<=22;j++) {
      const u=j/11-1, v=abs(u), x=(f>1?.076:.064)*u
      const open=(1-v*v)**.64
      const y=-.01*sin(.875*v*PI)-.002*v-.067*f*open
      const z=.008*sq(sin(PI*v))+.004*sin(f*PI)-.012*v*v-.038*smooth((f-1.13)*2.54)
      const n=new V(.47*u,.33*cos(PI*f),1).normalize()
      const pigment=f>.51&&f<.96?tint(c,0x552026,smooth((v-.55)/.263)):c
      row.push(vert(jaw,new V(x,y,z),n,pigment,0))
    }
    if(lower)bridge(lower,row,false)
    lower=row
  }

  // A bias-cut bandana with folds, a stitched edge, and two fluttering ends.
  part('scarf')
  const scarf=joint('Bandana')
  if(hero) {
    // The cloth is cut on the bias. Its diagonal folds gather at the knot
    // and spread out at the long point over the breast.
    function kerchief(a,t) {
      const f=cos(a), v=clamp((t-.045)/.918)
      const front=max(0,1-Math.acos(cos(a+.074))*.86)
      const point=.113*front**1.35*(1-v)**1.14
      const gathered=smooth((cos(a-2.293)+.22)/1.22)
      const pleat=sin(16*v+.9*sin(2*a)+1.1*f+.37*sin(a*4+v*3))
      const grain=.0048*pleat+.0036*sin(33*v+1.48*a)+.007*sin(v*8+3*a)
      const radius=1-.137*(1-smooth(t*18))-.207*smooth((t-.935)*16)
      const r=(.251-.039*v)*radius+grain*(.87+.55*gathered)+.005*cos(5*a)
      const offset=.125*(v-.47)+.016*sin(a*3-v*4)+.007*cos(a*5+.3)
      return new V((r+.027)*sin(a), offset-.151*f*radius-point-.48*grain,
        f*(r+.013)+.059*offset+.112*point)
    }
    function cloth(a,t) {
      const weave=.55+.36*sin(t*15+sin(a*2)*1.29)+.23*cos(35*t+a*3)+.12*sin(12*a)
      const hem=smooth((.123-t)*22)+smooth((t-.886)*18)
      return tint(0x951327,0xe1211c,weave).multiplyScalar(1-.32*hem)
    }
    skin(scarf,kerchief,cloth,76,25,.19)
    const seam=[]
    for(let j=0;j<=86;j++) {
      const a=tau*j/86,p=kerchief(a,.102)
      p.addScaledVector(endNormal(a),.002)
      seam.push([p.x,p.y,p.z,.0019])
    }
    function endNormal(a) {return new V(sin(a),-.61*cos(a),cos(a)).normalize()}
    line(scarf,0xe34630,seam,4,.19)
    skin(scarf,(a,t)=>{
      const v=PI*(t-.5)
      const fold=.95+.091*sin(t*14+3*a)+.094*sin(22*t+1.58*a)
      return new V(.198+.071*sin(a)*cos(v)*fold,.128+.071*sin(v)+.015*sin(a),-.145+.073*cos(a)*cos(v)*fold)
    },(a,t)=>tint(0x990d18,0xee3929,.31+.466*cos(t*14+3*a)),26,13,.19)
    for(let k=0;k<2;k++) {
      const tie=joint('Ribbon',scarf)
      ties.push(tie)
      const clothLength=k?.396:.443
      skin(tie,(a,t)=>{
        const r=(.028+.035*sin(t*PI)**.7)*(1-.973*smooth((t-.643)/.366))
        const x=cos(a)*r+.019*sin(t*tau)-.024*k*t
        const curl=.029*cos(a)**2+.004*sin(a*3+8*t)
        const y=.006*sin(a)+.067*sin(t*4.82+.63*k)+.096*t+.026*sin(8*t-1.22*k)*t+curl
        return new V(x,y,-clothLength*t+.033*cos(a)*sin(PI*t))
      },(a,t)=>tint(0xa61a1f,0xee3928,.51+.31*sin(a*3+t*6)+.233*cos(t*7)),12,18,.19)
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
        oval(paw,0x70474a,.032*direction,.011,.102-.015*abs(direction),.0149,.007,.022,8,5,0)
      }
      oval(paw,0x6f484b,0,.011,.027,.037,.009,.035,10,6,0)
      for(const d of [-1,1]) oval(paw,0x403030,.024*d,.011,.018,.022,.009,.025,8,4,0)
    }
  }

  // The tail has a narrow core, a woolly undercoat and longer, sweeping
  // awn and guard hairs. Every strand spans independently weighted joints,
  // so it curves with the plume, including around the tight bend at the tip.
  const count=hero?28:16, length=hero?1.495:1.45
  const tail=Array.from({length:count+1},(_,i)=>joint('Tail '+i))
  const linkAt=s=>tail[0].index+clamp(s)*count
  const taper=s=>sqrt(max(.0001,1-sq(clamp((s-.914)/.086))))
  const dryRadius=s=>(hero?.141:.075)*(.682+.34*smooth(s*3.2))*taper(s)
  const wetRadius=s=>(.052-.026*s)*taper(s)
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
  for(let k=0;k<(hero?14700:0);k++) {
    const s=rand()*.993, a=rand()*tau
    const tuft=sin(24*a-19*s)+.59*cos(39*a+32*s)
    const guard=k%3===0
    const dl=(.023+.036*rand()+.011*tuft+(guard?.022:0))*(1-.54*smooth((s-.864)*7))
    const end=s+dl
    const da=.061*noise()+.042*tuft-.05*sin(a)
    const width=(guard?.0041:.0104)+rand()*(guard?.009:.017)
    const r=dryRadius(s)*.984
    const flare=(.018+.026*rand()+.005*tuft+(guard?.013:0))*(.69+.33*smooth(s*4.9))
    const tip=(dryRadius(min(s,.88))+flare)*taper(end-.031)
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
    const s=.913+.085*rand(),a=rand()*tau,w=.01+.017*rand()
    const n=new V(sin(a),cos(a),.58).normalize()
    const m=new V(.54*sin(a),.54*cos(a),.85).normalize()
    const c=tone(0x231f21,.73+.72*rand())
    const j=tailVertex(s,a-w,dryRadius(s),c,n,a,s)
    const k=tailVertex(s,a+w,dryRadius(s),c,n,a,s)
    const r=rand()*.144
    const tip=tailVertex(1.024+(.02-1.92*r*r)*rand(),a+noise()*.22,r,c,m,a,s)
    tailFaces.push(j,k,tip)
  }
  root.add(finish())

  // Desired tangent directions are sampled at equal arc length. A separate
  // spring drives each link and responds more slowly near the plume's end.
  const path=points=>{
    const samples=new T.CatmullRomCurve3(points.map(p=>new V(...p))).getSpacedPoints(count)
    return samples.slice(1).map((p,i)=>p.clone().sub(samples[i]).normalize())
  }
  const upright=path([[0,0,0],[.12,.012,-.229],[.38,.127,-.527],[.54,.424,-.68],[.613,.711,-.692],[.787,.848,-.66],[1.026,.796,-.54]])
  const lowPlume=path([[0,0,0],[.05,-.085,-.214],[.088,-.345,-.393],[.1,-.564,-.622],[.118,-.634,-.959],[.123,-.585,-1.202]])
  const lazy=path([[0,0,0],[.211,-.053,-.232],[.424,-.279,-.471],[.704,-.475,-.655],[1.03,-.536,-.763],[1.238,-.417,-.835]])
  const tall=path([[0,0,0],[.213,.121,-.173],[.47,.502,-.197],[.573,.843,-.204],[.785,1.16,-.19],[1.034,1.223,-.052],[1.157,1.074,.012]])
  const balance=path([[0,0,0],[-.077,-.172,-.235],[-.053,-.473,-.451],[.095,-.781,-.566],[.304,-1.12,-.631],[.47,-1.24,-.575]])
  const trail=path([[0,0,0],[.006,-.119,-.323],[.048,-.276,-.69],[.106,-.269,-1.188],[.046,-.091,-1.58]])
  const curl=path([[0,0,0],[.24,-.138,-.171],[.486,-.176,-.057],[.538,-.17,.356],[.496,-.17,.743],[.309,-.166,1.078]])
  const wrapped=path([[0,0,0],[.208,-.131,-.214],[.501,-.164,-.092],[.496,-.163,.246],[.431,-.176,.58],[.405,-.176,.81]])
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
  const airbornePose=new Float32Array(14),transitionPose=new Float32Array(14)
  const feet=Array.from({length:4},()=>new V()), contact=new Float32Array(4)
  let tracking=0, gazeYaw=0, gazePitch=0, focus=0, lastMode, origin
  let stride=0, running=0, flying=0, seated=0, sleeping=0, loafing=0, purr=0, lastTurn=0, initialized=false
  function update(time,delta=0,speed=0,airborne=false,action='',actionTime=0,turnRate=0,pose=null) {
    const dt=min(.055,max(0,delta)), t=time+variant*2.318, u=actionTime
    const response=hz=>initialized?1-exp(-dt*hz):1
    const envelope=(name,duration,fadeIn,fadeOut)=>action===name?smooth(u/fadeIn)*smooth((duration-u)/fadeOut):0
    const event=pose?.jump, progress=clamp(event?.u||0), vy=event?.vy||0
    // The motor sends a landing envelope while clearing the lip, then a
    // second one for real impact. The first keeps the hind feet in the air.
    const mode=event?.phase==='land'&&airborne?'crest':event?.phase
    if(lastMode!==mode) {
      origin=lastMode
      transitionPose.set(airbornePose)
      lastMode=mode
    }
    const airborneWeight=aerialPose(airbornePose,mode,progress,vy)
    const grip=event?.grip
    const catchWeight=!grip?0:mode==='hang'||mode==='pull'?1:mode==='reach'?smooth(progress*1.36):
      mode==='slip'?1-smooth(progress/.41):0
    const support=mode==='pull'?smooth(progress):0
    const brace=mode==='reach'&&grip?smooth((progress-.48)/.52):catchWeight
    let suspension=mode==='hang'||mode==='slip'||mode==='pull'?1-support:mode==='reach'?smooth(progress):0
    // A slip starts vertical, a free jump starts extended and a missed
    // step starts with all four feet under the cat. Preserve those origins
    // until the righting reflex has moved the forepaws under the chest.
    if(mode==='fall') {
      const vertical=origin==='slip'||origin==='reach'
      const blend=smooth(progress*(vertical?1.72:2.36))
      const entry=origin?transitionPose:poses.stand
      if(vertical)suspension=1-blend
      for(let i=0;i<airbornePose.length;i++)airbornePose[i]=mix(entry[i],airbornePose[i],blend)
    }else if(mode==='reach'&&origin==='fall') {
      poseBetween(airbornePose,transitionPose,poses.hang,progress)
    }else if(mode==='land'&&origin==='fall'&&progress<.325) {
      poseBetween(airbornePose,transitionPose,poses.land,progress/.325)
    }
    const call=envelope('meow',1.05,.17,.47)
    const wash=envelope('groom',3.4,.49,.51)
    const wipe=wash*smooth((u-2.041)/.332)*smooth((2.978-u)/.415)
    const reach=envelope('stretch',2.2,.592,.56)
    const press=reach*(.5+.5*sin(6.86*u-3.13))
    const jump=envelope('pounce',.56,.10,.29)
    purr=mix(purr,action==='purr'?smooth(u/.24):0,response(18))
    const roll=envelope('roll',2.4,.39,.39)
    running=mix(running,clamp(speed),response(15))
    flying=mix(flying,airborne?1:0,response(22))
    sleeping=mix(sleeping,action==='nap'?1:0,response(6))
    seated=mix(seated,action==='sit'?1:wash,response(7))
    loafing=mix(loafing,action==='loaf'?1:0,response(6))
    lastTurn=mix(lastTurn,clamp(.5+turnRate*.5)*2-1,response(10))
    const idle=1-running, floor=1-flying
    const sit=seated*idle*floor*(1-roll), nap=sleeping*idle*floor*(1-roll)*(1-sit)
    const loaf=loafing*idle*floor*(1-roll)*(1-sit)*(1-nap)
    const down=nap+roll+loaf, gait=1-sit-down
    const breath=sin(t*2.61)*.011*idle+purr*(sin(t*31)*.0026+.009*sin(t*3.8))
    const lick=.5+.5*sin(u*tau*1.3)
    const activity=smooth(running*4.2)*floor*gait*(1-airborneWeight), gallop=smooth((running-.48)/.4)
    const cadence=1.42+2.23*running
    stride=(stride+dt*cadence)%1
    const beat=tau*stride
    const bob=activity*mix(-cos(beat*2)*.022,sin(beat+.12)*.066,gallop)
    const arch=gallop*activity*cos(beat-2.14)
    // Contact points update first. The shoulders share a portion of the
    // height difference, and the legs absorb the remainder independently.
    for(let k=0;k<4;k++) {
      const h=limit(pose?.feet?.[k]||0,.345)
      contact[k]=mix(contact[k],h*floor*(1-down)*(1-airborneWeight),response(31))
    }
    const frontHeight=(contact[0]+contact[1])*.5, hindHeight=(contact[2]+contact[3])*.5
    const grade=frontHeight-hindHeight
    const tilt=limit((contact[0]-contact[1]+contact[2]-contact[3])*.84,.244)
    const lean=-lastTurn*running*.08+tilt
    // Ease down to one side, linger belly-up, then bring all four paws under.
    const spin=action==='roll'?PI*(smooth((u-.32)/.69)+smooth((u-1.43)/.65)):0
    const wiggle=sin(22*u)*roll
    const theta=spin+.083*wiggle*smooth((u-.37)*3)*smooth((2.05-u)*3)
    const flank=abs(sin(theta)), bellyUp=.5*(1-cos(theta))
    mesh.rotation.z=theta
    mesh.position.set(.322*sin(theta)+.17*sin(.5*spin),.629*bellyUp+.045*flank*flank,0)
    hip.set(-lean*.28,.746+.041*gait-.034*loaf+breath*.45+bob+.102*reach+.039*press-.364*sit-.416*down-.097*jump,
      -.565+.079*sit+.034*down+.084*arch)
    chest.set(lean,.784+.045*gait-.035*loaf+breath+bob*(1-.66*gallop)-.39*reach-.034*press+.098*sit-.452*down-.137*jump,
      .391-.215*sit+.073*reach+.061*jump-.078*arch)
    hip.y+=hindHeight
    chest.y+=frontHeight
    if(airborneWeight>0) {
      const k=airbornePose
      hip.lerp(end.set(-lean*.28,k[0],k[1]),airborneWeight)
      chest.lerp(end.set(lean,k[2],k[3]),airborneWeight)
      if(brace) {
        const hold=mode==='pull'?1-support:smooth((grip.y-.46)/.64)
        const palmY=mode==='reach'?max(1.44,grip.y):grip.y
        const anchorY=palmY+mix(.397,-.455,hold)+max(0,.255-palmY)*support
        const anchorZ=grip.z-.605+.371*sq(1-hold)
        chest.lerp(end.set(grip.x*.44,anchorY,anchorZ),brace)
        const swing=.056*hold*sin(t*8.3)
        hip.lerp(end.set(-.023*grip.x+.042*hold*sin(t*7.7),anchorY-.727*hold+.115*support,
          anchorZ-.925+.388*hold+swing),brace)
      }
    }
    torso.position.copy(hip)
    torso.rotation.set(-atan2(chest.y-hip.y,chest.z-hip.z),atan2(chest.x-hip.x,chest.z-hip.z),lean,'YXZ')
    torso.scale.set(1+breath*.84+.057*down,1-.037*down+.05*arch-.037*sit,hip.distanceTo(chest)/.956)
    // The eyes acquire a target first. The head follows, and the nearer ear
    // swivels into the turn. Near targets also bring the pupils together.
    const look=idle*(1-down+.67*loaf)*(1-wash)*(1-reach)*(1-airborneWeight)
    const aim=pose?.aim
    const wants=aim?(1-down+loaf)*(1-wash)*(1-reach)*(1-.53*airborneWeight):0
    tracking=mix(tracking,wants,response(11))
    const glance=Math.tanh(10*(sin(t*2.35)+.59*sin(t*3.63)+.34*cos(t*.84)))
    const curiosity=.5+.5*sin(t*1.93+.72*sin(t*2.58))
    const sniff=look*max(0,cos(t*1.21-.88))**6*(.35+.65*sin(t*21.7))
    let targetYaw=0,targetPitch=0,distance=4
    if(aim) {
      const dx=aim.x-chest.x,dy=aim.y-(chest.y+.392),dz=aim.z-(chest.z+.28)
      targetYaw=atan2(dx,dz)
      targetPitch=-atan2(dy,hypot(dx,dz))
      distance=hypot(dx,dy,dz)
    }
    gazeYaw=mix(gazeYaw,limit(targetYaw,.925),response(9.6))
    gazePitch=mix(gazePitch,limit(targetPitch,.568),response(10.8))
    focus=mix(focus,wants*(1-smooth((distance-.22)/3.2)),response(8))
    const spontaneous=(.102*sin(t*1.22)+.074*sin(t*.686))*look-.16*lastTurn+.245*wash-.216*nap-.245*roll
    const turn=mix(spontaneous+.041*purr*sin(t*3.94)-.159*wipe,gazeYaw*.914,tracking)
    let pitch=.011-.063*look-.029*sin(t*1.95)*look+.086*running-.185*call+.32*wash+.17*lick*wash+
      .082*nap-.078*flying-.056*purr+.147*roll-.16*grade+.027*sniff
    head.position.set(chest.x+turn*.131+.052*wash+.038*roll*sin(theta)**3,
      1.18+.046*gait+breath+bob*.44+.101*sit-.817*down+.159*loaf-.053*bellyUp-.503*reach-.043*press
      -.241*wash-.069*lick*wash-.027*wipe+.058*call-.137*jump-.112*running+frontHeight-.008*sniff,
      chest.z+.278+.104*reach+.072*running-.062*arch+.097*down-.143*loaf-.104*sit+.072*jump+.129*wash+.012*sniff-.086*turn*turn)
    if(airborneWeight) {
      const k=airbornePose
      head.position.lerp(end.set(chest.x+.13*turn,chest.y+k[4]-k[2],
        chest.z+mix(k[5]-k[3],.196,suspension)),airborneWeight)
      pitch=mix(pitch,k[10]-.104*suspension,airborneWeight)
    }
    pitch=mix(pitch,gazePitch*.86,tracking)
    head.position.y-=pitch*.079*tracking
    head.scale.set(.762,.783,.771)
    head.rotation.set(pitch,turn,.059*sin(t*1.074)*look+.106*call-.155*wash+.257*nap+
      .096*purr+.112*wipe+lean+.29*roll+.124*tracking*sin(t*3.53),'YXZ')
    const blinkAim=limit(targetYaw-turn,.348)
    const eyeX=mix(.0034*glance+.0014*sin(11*t),.046*blinkAim,tracking)
    const eyeY=mix(.0021*sin(2.927*t)+.00065*glance,-.035*limit(targetPitch-pitch,.314),tracking)
    gaze.x=mix(gaze.x,eyeX,response(36))
    gaze.y=mix(gaze.y,eyeY,response(36))
    gaze.z=.0038+.0034*focus
    gaze.w=mix(gaze.w,.0112+.0022*curiosity+.001*tracking+.003*airborneWeight+.0165*clamp(pose?.shadow||0),response(4.7))
    neck.position.copy(chest).lerp(head.position,.48)
    neck.position.z-=.032*(1-down)
    neck.rotation.set(atan2(head.position.z-chest.z,head.position.y-chest.y),0,lean,'YXZ')
    neck.scale.set(1,1.13-.14*down,1)
    snout.set(0,-.176,.313).multiply(head.scale).applyQuaternion(head.quaternion).add(head.position)
    const mouth=call*(.681+.067*sin(u*15))+.787*wash*lick*(1-wipe)
    jaw.position.set(0,-.175,.266+.052*smooth(mouth*3.1))
    jaw.scale.set(.88,.015+mouth,.94)
    function blink(period,phase) {
      const elapsed=((t+phase)%period)-.103
      return 1-smooth((abs(elapsed)-.013)/.09)
    }
    const closed=max(blink(4.783,1.95),blink(6.13,.36),nap,reach*.92,wash*lick*.9,wipe,purr*(.975-.026*cos(t*4.88)),.47*roll)
    for(let k=0;k<2;k++) {
      const dir=k?1:-1, ear=ears[k], eye=eyes[k], lid=lids[k]
      const twitch=max(0,sin(t*1.427+dir*1.26))**24*sin(t*32)
      const swivel=limit((gazeYaw-turn)*tracking+.061*glance*look+.116*turn,.285)
      const aperture=1-.073*(1-curiosity)*(1-tracking)+.017*tracking+.039*airborneWeight+
        dir*(.027*sin(t*2.47)+.029*turn)-.098*sniff
      ear.position.set(dir*landmarks.earRoot[0],landmarks.earRoot[1],landmarks.earRoot[2])
      ear.rotation.set(-.16*running+.157*twitch-.17*(down-loaf)-(dir>0?.348*wipe:0)-.74*bellyUp-.267*airborneWeight+.105*tracking,dir*(.297+.244*twitch)+swivel,
        -dir*(.181+.128*(down-loaf)+.18*bellyUp+.115*running-.09*call+.034*sin(t*2.52+k)-.093*tracking+.11*airborneWeight))
      eye.position.set(dir*.113,.021,.212-.043*smooth((closed-.753)/.145))
      eye.rotation.set(0,0,0)
      eye.scale.set(1,max(.001,1-closed*1.1)*aperture,1-.38*closed)
      lid.position.set(dir*.113,.021,.212)
      lid.rotation.set(0,0,0)
      lid.scale.setScalar(.001+smooth((closed-.476)/.277))
    }
    scarf.position.copy(chest).lerp(head.position,.401)
    scarf.position.z-=.018-.036*reach
    scarf.position.y+=.023*reach
    scarf.scale.set(.94,.91-.133*down,.944-.06*down)
    scarf.rotation.set(-.318*sit+.292*reach+.536*down-.298*loaf-.202*suspension,turn*.22,lean)
    for(let k=0;k<ties.length;k++) {
      ties[k].position.set(.19,.13,-.14)
      ties[k].rotation.set(-.176-.59*bellyUp-.274*flank-.32*down+.252*running+.142*sin(t*8-k)*running-.221*k+.049*sin(t*3.4-k),-.17-k*.57+.067*sin(t*2)+.218*lastTurn,.275-k*.46)
    }

    // Linear contact while planted reduces foot sliding. The swing interval
    // lifts the toes and reaches forwards. A four-beat walk becomes a trot,
    // then a gallop with a leading paw, spinal compression and suspension.
    const duty=mix(.604-.194*running,.306,gallop)
    const extent=min(.478,5*running*duty/cadence)*activity
    for(const {front,sign,upper,knee,ankle,heel,paw,chain} of limbs) {
      const base=front?chest:hip, flip=front?1:-1
      const footIndex=(front?0:2)+(sign>0?0:1)
      const terrain=contact[footIndex]
      const walk=(sign>0?0:.5)+(front?0:.303+.197*smooth(running*2.15))
      const sprint=(sign>0?.093:0)+(front?0:.46)
      const phase=(stride+mix(walk,sprint,gallop))%1
      const swing=max(0,(phase-duty)/(1-duty))
      const step=extent*(phase<duty?1-2*phase/duty:-cos(PI*swing))
      const lift=activity*sq(sin(PI*swing))*(.076+.089*running+.089*gallop)
      const x=sign*(front?.144:.149),z=base.z+(front?.014:-.011)
      const knead=front?purr*max(0,sin(t*7.21+.147*cos(t*2.55))*sign):0
      const groom=front&&sign===1?wash:0
      const twitch=sin(t*17+sign*1.78+flip*.93)
      const tuck=roll*(.152+(front?.035:.061)*twitch)
      upper.set(base.x+x,base.y-(front?.035:.018)+.39*(terrain-(front?frontHeight:hindHeight)),z+.118*step)
      let pz=z+step+(front?.057+.482*reach+.146*sit+.24*nap+.121*loaf+.292*jump:-.015+.29*sit+.182*(nap+loaf)-.142*jump)
        +flying*flip*.336+groom*(.19+.043*lick)+knead*.043
      let py=lift+.226*flying+.068*knead+groom*(.744+.048*lick)+jump*.083
      let px=x+sign*(.027*nap+.033*lift-.001*loaf+(front?.021*reach:0))+groom*(-.061)-sign*.039*roll
      pz+=tuck+.071*roll*sign+idle*gait*(1-reach)*(front?-.041+.034*sign:.052-.175*sign)
      pz+=flip*.214*max(0,-arch)*sin(PI*swing)
      if(reach) {
        // The leading foot slides out first, the other follows before the
        // weight shifts back over the hocks. His toes then flex in turn.
        if(front) {
          const lead=sign>0?.074:0
          const extend=smooth((u-lead)/.431)*smooth((2.2-u-lead)/.56)
          pz+=.482*(extend-reach)+sign*.024*press
          py+=.038*sin(PI*extend)
        }else pz-=.045*press
      }
      py=mix(py,.025*roll+.031*flank+(-.109+(front?.058:.086)*twitch)*bellyUp,roll)
      py+=terrain
      paw.position.set(px,py,pz)
      if(groom) {
        paw.position.lerp(end.set(snout.x+.036,snout.y-.124-.031*lick,snout.z+.028),groom)
        if(wipe) {
          end.set(.296,.072+.063*sin(7.15*u),.145).multiply(head.scale).applyQuaternion(head.quaternion).add(head.position)
          paw.position.lerp(end,wipe)
        }
        pz=paw.position.z
        py=paw.position.y
      }
      paw.rotation.set(.31*sin(tau*swing)*activity-.248*flying*flip-.83*groom-.44*wipe+.319*knead-.524*bellyUp+.119*wiggle+.08*loaf,
        sign*(.078+.184*nap+.28*roll-.365*loaf),-.20*groom-.28*wipe+.16*roll*sign)
      if(airborneWeight) {
        const k=airbornePose
        const scramble=sin(t*14.1+sign*PI*.5)*suspension
        const height=front?k[6]:k[8]+.061*scramble
        const advance=front?k[7]:k[9]+.095*scramble
        const toeX=x+sign*(k[13]+(!front&&mode==='crest'?.067*(1-smooth(progress*2.25)):0))
        paw.position.lerp(end.set(toeX,height,advance+.032*sign),airborneWeight)
        paw.rotation.x=mix(paw.rotation.x,front?k[11]:k[12],airborneWeight)
        if(catchWeight) {
          const finger=sign*.133
          if(front) {
            const weight=mode==='slip'?1-smooth((progress-(sign>0?.12:0))/.355):catchWeight
            paw.position.lerp(end.set(grip.x+finger,grip.y,grip.z-.086),weight)
            paw.rotation.set(paw.rotation.x*(1-weight),0,0)
          } else {
            const plant=smooth((support-.58)/.42)
            paw.position.lerp(end.set(hip.x+sign*(.173+.032*plant),
              mix(hip.y-.55+.083*scramble,.103,plant),
              mix(hip.z+.082+.143*scramble,-.672+.032*sign,plant)),mode==='reach'?smooth((progress-.694)/.306):brace)
          }
        }
        px=paw.position.x
        py=paw.position.y
        pz=paw.position.z
      }
      feet[footIndex].set(0,0,.086).applyQuaternion(paw.quaternion).add(paw.position)
      heel.set(0,.058,.007).applyQuaternion(paw.quaternion).add(paw.position)
      const back=front?.006:.058
      ankle.set(mix(px,base.x+x,.156),
        py+(front?.165:.251)-.068*nap-.043*sit-.187*groom+.034*lift-.076*reach,
        pz-back+.013*step-.038*nap-.056*sit-.127*groom-.082*lift)
      if(airborneWeight) {
        const high=front?smooth((py-upper.y+.304)/.457):0
        ankle.lerp(end.set(px,py+mix(front?.127:.203,-.158,high),
          pz-(front?.136:.081)),airborneWeight)
      }
      const start=upper, stop=ankle
      const dy=start.y-stop.y,dz=stop.z-start.z
      const span=max(.001,hypot(dy,dz))
      const flex=sqrt(max(.001,sq(front?.315:.29)-.25*span*span))
      const bend=(front?-.373:.96)*flex
      knee.set(mix(start.x,stop.x,.44)+sign*(.014+.062*nap+.045*roll),
        max(.104-.18*roll-.73*airborneWeight,mix(start.y,stop.y,.48)+bend*dz/span-.084*groom),
        mix(start.z,stop.z,.48)+bend*dy/span-.055*groom)
      if(groom) {
        knee.x+=.083*groom
        ankle.x+=.028*groom
      }
      if(front && loaf){
        knee.lerp(end.set(x*1.65,.106,z-.12),loaf)
        ankle.lerp(end.set(px,.083,pz-.068),loaf)
      }
      if(front && suspension) {
        knee.lerp(end.set(upper.x+sign*.038,mix(upper.y,ankle.y,.39)-.135,
          mix(upper.z,ankle.z,.58)),suspension)
      }
      if(!front) {
        // Fold the hind legs alongside the belly when sitting or asleep.
        knee.lerp(end.set(x*1.10,.207-.053*(nap+loaf),z+.248),sit+nap+loaf)
        ankle.lerp(end.set(x,.082,z+.038),sit+nap+loaf)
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
        // Orient every radial section to the full joint tangent, including
        // above the shoulder when a paw catches a ledge.
        const dx=a.x-b.x, dy=a.y-b.y, dz=a.z-b.z
        const blend=.59+.41*airborneWeight+.41*(1-airborneWeight)*smooth(i/subdivisions)
        chain[i].rotation.set(atan2(dz,dy)*blend,0,atan2(-dx,hypot(dy,dz))*blend)
      }
    }
    const steps=max(1,Math.ceil(dt*80)), springDt=dt/steps
    const yaw=-lastTurn*.94
    const trailAmount=max(smooth(running*1.59),jump,flying,roll,airborneWeight)
    const perky=clamp(.24*curiosity+.51*tracking+.43*call+.52*purr)
    const lounge=(.17+.83*max(0,cos(t*.431-1.49))**4)*(1-tracking)*(1-purr)
    const tipFlick=max(0,cos(t*2.813-.69))**12
    const stretchLift=reach*smooth((u-.43)*2.1)*smooth((2.066-u)*2.5)
    const flyingLift=airborneWeight*limit(-vy*.077,.61)
    const inFlight=airborneWeight&&mode!=='gather'&&mode!=='land'
    tail[0].position.set(0,.066,-.223*torso.scale.z).applyQuaternion(torso.quaternion).add(hip)
    radial.copy(up)
    for (let i=0;i<=count;i++) {
      if (i<count) {
        const s=(i+.5)/count
        const target=goal.copy(upright[i]).lerp(tall[i],perky).lerp(lazy[i],lounge)
          .lerp(lowPlume[i],clamp(pose?.profileTail||0)).lerp(trail[i],trailAmount).lerp(balance[i],suspension)
          .lerp(curl[i],sit).lerp(rest[i],nap).lerp(wrapped[i],loaf).lerp(stretch[i],reach)
        const swish=(.29*purr+.172*tracking+.17*reach+.52*suspension)*sin(4.47*t-4.18*s)
        target.x+=swish+.56*tipFlick*s**4*sin(t*16-6*s)
        target.y+=.34*stretchLift*s+.187*purr*sin(t*3.93-6*s)+flyingLift*s
        target.z+=purr*.17*sin(t*2.7-4*s)+.22*tracking*s**4*cos(t*6.1)
        target.x+=gait*((.123+.146*s)*sin(t*2.32-3.8*s)+.058*sin(t*4.59-1.43*s)+yaw*s)
          +(nap+sit+loaf)*.24*sin(t*3.31-5*s)*s**5+roll*.23*sin(t*11-5*s)
        target.y+=gait*(.065*cos(t*2.193-4*s)+.094*sin(beat-3*s)*running+.188*jump-.077*flying)
        target.z+=.154*gait*sin(t*2.216-2*s)*(1-trailAmount)
        target.lerp(lowPlume[i],clamp(pose?.profileTail||0)*.85*gait*(1-trailAmount))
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
        if(!inFlight && floorDelta>vertical*length/count) {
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
  return {root,update,setFur:coatLength,feet}
}
