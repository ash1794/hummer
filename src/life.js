import * as T from 'three'
import {ActorGroup} from './actors.js'
import {createLawn} from './lawn.js'
import {student,studentCount} from './students.js'
import {createTeaBreak} from './dhaba.js'
import {PLAN,fromMetres} from './scale.js'
import {spawn,surfaces} from './layout.js'

const { PI, sin, cos, atan2, hypot, abs, max, min, exp } = Math
const tau = 2 * PI
const clamp = (a, lo = 0, hi = 1) => max(lo, min(hi, a))
const smooth = a => (a = clamp(a), a * a * (3 - 2 * a))
const mix = (a, b, f) => a + f * (b - a)
const turn = (a, b, f) => a + atan2(sin(b - a), cos(b - a)) * f
const sides = [-1, 1]
const ink = 0x231e2c
const paint = new T.MeshStandardMaterial({ vertexColors: true, flatShading: true, side: T.DoubleSide, roughness: .94 })
const ring = (n, fn) => Array.from({length: n}, (_, i) => fn(tau * i / n, i))

// Build each character as one coloured mesh. The sections are drawn in the
// local coordinates of their bones, which all start with identity transforms.
function figure(name) {
  const joints = [], pos = [], rgb = [], index = [], skin = [], weights = []
  const tint = new T.Color()
  function bone(label, parent = -1) {
    return joints.push({label, parent}) - 1
  }
  function vertices(b, color, points) {
    const start = pos.length / 3
    tint.setHex(color)
    for (const point of points) {
      pos.push(...point)
      rgb.push(tint.r, tint.g, tint.b)
      skin.push(b, 0, 0, 0)
      weights.push(1, 0, 0, 0)
    }
    return start
  }
  function face(b, color, points) {
    const first = vertices(b, color, points)
    for (let i = 2; i < points.length; i++) index.push(first, first + i - 1, first + i)
  }
  function strip(b, color, low, high, end = b) {
    const l = vertices(b, color, low), h = vertices(end, color, high)
    for (let i = 0; i < low.length; i++) {
      const j = (i + 1) % low.length
      index.push(l+i, l+j, h+i, h+i, l+j, h+j)
    }
  }
  // Each section is [height, half width, half depth, forward offset, colour, x, bone].
  function shape(b, color, rows, n = 10, exponent = 1) {
    let prev, prevBone
    const curve = a => Math.sign(a) * abs(a) ** exponent
    for (const [y, w, d = w, z = 0, c = color, x = 0, joint = b] of rows) {
      const next = ring(n, a => [x + curve(sin(a))*w, y, z + curve(cos(a))*d])
      if (prev) strip(prevBone, c, prev, next, joint)
      prev = next
      prevBone = joint
    }
  }
  function oval(b, c, x, y, z, w, h, d, n = 8, count = 5) {
    const rows = []
    for (let i = 0; i <= count; i++) {
      const a = PI * (i / count - .5)
      rows.push([y + sin(a)*h, cos(a)*w, cos(a)*d, z, c, x])
    }
    shape(b, c, rows, n)
  }
  function tube(b, color, path, r, n = 6) {
    let prev
    const axis = new T.Vector3(), u = new T.Vector3(), v = new T.Vector3(), back = new T.Vector3()
    for (let i = 0; i < path.length; i++) {
      const [x,y,z,radius = r] = path[i]
      axis.fromArray(path[min(i+1,path.length-1)]).sub(back.fromArray(path[max(i-1,0)])).normalize()
      if (!i) v.set(0, abs(axis.y) > .92 ? 0 : 1, abs(axis.y) > .92 ? 1 : 0)
      u.crossVectors(v,axis).normalize()
      v.crossVectors(axis,u)
      const next = ring(n, a => {
        const h = radius * cos(a), k = radius * sin(a)
        return [x + u.x*h + v.x*k, y + u.y*h + v.y*k, z + u.z*h + v.z*k]
      })
      if (prev) strip(b, color, prev, next)
      else face(b, color, next)
      prev = next
    }
    face(b, color, prev)
  }
  function build(y, radius) {
    const geo = new T.BufferGeometry()
    geo.setAttribute('position', new T.Float32BufferAttribute(pos,3))
    geo.setAttribute('color', new T.Float32BufferAttribute(rgb,3))
    geo.setAttribute('skinWeight', new T.Float32BufferAttribute(weights,4))
    geo.setAttribute('skinIndex', new T.Uint16BufferAttribute(skin,4))
    geo.setIndex(index)
    geo.computeVertexNormals()
    return function instantiate() {
      const mesh = new T.SkinnedMesh(geo,paint)
      const bones = [], parts = {}
      for (const {label,parent} of joints) {
        const b = new T.Bone()
        parts[label] = b
        bones.push(b)
        b.name = label
        ;(bones[parent] || mesh).add(b)
      }
      mesh.name = name
      mesh.bind(new T.Skeleton(bones))
      mesh.boundingSphere = new T.Sphere(new T.Vector3(0,y,0),radius)
      mesh.receiveShadow = true
      return {mesh,parts}
    }
  }
  return {bone,face,strip,shape,oval,tube,build}
}

function parakeet() {
  const {bone,face,strip,shape,oval,tube,build} = figure('Rose-ringed parakeet')
  const body = bone('body'), head = bone('head', body), eyes = bone('eyes', head)
  const tail = bone('tail',body)
  const green = 0x83db31, apple = 0x9ae83b, lime = 0xc0ee4b
  const forest = 0x16964e, teal = 0x138078, blue = 0x187698, claw = 0x83564b
  shape(body, green, [
    [-.181,0,0,.068],[-.14,.123,.184,.069,lime],[-.068,.177,.276,.032,apple],
    [.016,.188,.345,.004],[.10,.15,.256,.035,0x62c83b],[.162,.079,.169,.061,0x43bb4f],[.18,0,0,.109]
  ],12)
  // The dark bib dips under the chin, with a thin rose band at the nape.
  let last
  for (const [y,r,c] of [[-.153,.108,green],[-.129,.151,apple],[-.099,.167,0xff8386],[-.069,.18,ink]]) {
    const next = ring(14, a => [r*sin(a),y - .046*max(0,cos(a))**4, r*cos(a)-.005])
    if (last) strip(head,c,last,next)
    last = next
  }
  shape(head,apple,[
    [-.083,.174,.174],[-.009,.198,.194,0,green],[.081,.183,.17,-.004],
    [.147,.128,.125,-.015],[.18,.063,.061,-.019,0xb4ec47],[.186,0,0,-.018]
  ],14)
  // A hooked upper mandible and a shorter, darker lower bill.
  shape(head,0xcf3225,[[-.126,0,0,.269],[-.09,.044,.034,.26],[-.053,.079,.069,.232,0xf33720],
    [.011,.084,.075,.205,0xff4922],[.054,.055,.052,.18,0xff8032],[.061,0,0,.169]])
  oval(head,0x842d33,0,-.091,.181,.069,.061,.059)
  for (const s of sides) {
    face(head,ink,[[.155*s,.006,.132],[.055*s,.019,.192],[.153*s,.038,.131]])
    oval(eyes,ink,.133*s,0,.128,.05,.055,.045,10)
    oval(eyes,0xffdf93,.14*s,.002,.137,.042,.047,.041,10)
    oval(eyes,0x1a1825,.149*s,.003,.147,.032,.039,.032,10)
    oval(eyes,0xffffff,.159*s,.019,.17,.011,.013,.012,6,4)
    const foot = bone('foot'+s)
    tube(foot,claw,[[0,.027,0],[0,.102,-.024],[0,.192,.014]],.018,5)
    for (const k of sides) {
      tube(foot,claw,[[0,.023,0],[.035*k,.023,.066],[.044*k,.01,.093,.004]],.012,4)
    }
    tube(foot,claw,[[0,.018,0],[0,.011,-.051,.006]],.011,4)

    // The inner wing folds back over the flank. The wrist sweeps and
    // flexes independently, carrying the long blue-green primaries.
    const arm = bone('wing'+s,body), tip = bone('tip'+s,arm)
    const chord = (x,y,z,w,h) => ring(8,a => [s*x,y + h*sin(a),z + w*cos(a)])
    let prev
    for (const [x,y,z,w,h,c] of [[-.06,0,0,.10,.032,green],[.128,.038,-.033,.229,.062,0x5dc939],
      [.266,.049,-.074,.234,.045,0x43ba38],[.382,0,-.067,.178,.024,0x2ca747]]) {
      const row = chord(x,y,z,w,h)
      if (prev) strip(arm,c,prev,row)
      prev = row
    }
    const base = chord(-.03,.005,-.067,.171,.022)
    strip(tip,forest,base,chord(.207,-.024,-.098,.131,.017))
    for (let j = 0; j < 5; j++) {
      const z = .084 - j*.066, extent = .52 - .045*j
      const a = chord(.065,-.008,z-.033,.048,.021)
      const b = chord(extent*.68,-.027,z-.076,.047,.016)
      const end = chord(extent,-.035,z-.14,.004,.002)
      strip(tip,[forest,0x28ad50,forest,teal,0x168868][j],a,b)
      strip(tip,j<2 ? teal : blue,b,end)
    }
    for (let j = 0; j < 3; j++) {
      const length = .84 - .162*j, x = s*(.023 + .035*j)
      const row = (z,w,y) => ring(6,a => [x*(1-.38*z)+w*sin(a),y+.012*cos(a),z])
      const a = row(0,.044,.01), b = row(-length*.66,.039,.011-j*.021)
      strip(tail,[0x1bad88,0x32bd56,0x75cf3d][j],a,b)
      strip(tail,[0x1a88a9,teal,forest][j],b,row(-length,.005,-.009-j*.02))
    }
  }
  return build(.3,1.22)
}

// A soft radial gradient, drawn in one batch underneath all the characters.
export function contactShadows(parent, count) {
  const n = 16, pos = [], rgb = [], indices = []
  for (const [size,alpha] of [[0,.32],[.47,.185],[1,0]]) {
    for (let j = 0; j < n; j++) {
      const a = tau*j/n, i = pos.length/3, k = i + (j===n-1 ? 1-n : 1)
      pos.push(size*sin(a),0,size*cos(a))
      rgb.push(.04,.024,.027,alpha)
      if (size) indices.push(i-n,i,k-n,k-n,i,k)
    }
  }
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position',new T.Float32BufferAttribute(pos,3))
  geometry.setAttribute('color',new T.Float32BufferAttribute(rgb,4))
  geometry.setIndex(indices)
  const material = new T.MeshBasicMaterial({vertexColors:true,transparent:true,depthWrite:false})
  const shadows = new T.InstancedMesh(geometry,material,count)
  shadows.name = 'Contact shadows'
  shadows.instanceMatrix.setUsage(T.DynamicDrawUsage)
  shadows.frustumCulled = false
  parent.add(shadows)
  const matrix = new T.Matrix4()
  return {
    begin() { shadows.count = 0 },
    add(x,y,z,angle,w,d) {
      const c = cos(angle), s = sin(angle)
      matrix.set(c*w,0,s*d,x, 0,1,0,y, -s*w,0,c*d,z, 0,0,0,1)
      shadows.setMatrixAt(shadows.count++,matrix)
    },
    finish() { shadows.instanceMatrix.needsUpdate = true },
    dispose() {
      shadows.removeFromParent()
      shadows.dispose()
      geometry.dispose()
      material.dispose()
    }
  }
}

// Steer onto a small orbit above the lawn. The control points match the
// velocity on the circle, so the birds can stay aloft as long as needed.
function gardenBird(parent, makeBird, x, z, id, ground) {
  const {mesh,parts:p} = makeBird()
  const phase = (id + 1) * 2.399963
  // Scale the feeding silhouette against the 33 cm cat, including his ears.
  const scale = .225 + .018 * sin(phase*3)
  mesh.scale.setScalar(scale)
  const pos = mesh.position, home = new T.Vector3(x,ground+.024*scale,z)
  pos.copy(home)
  parent.add(mesh)
  const a = new T.Vector3(), b = new T.Vector3(), c = new T.Vector3(), end = new T.Vector3()
  const curve = new T.CubicBezierCurve3(a,b,c,end), tangent = new T.Vector3()
  const radius = 3.28 + .76*sin(phase), height = 5.72 + 1.3*cos(phase)
  const rate = (id % 2 ? -1 : 1) * (1.74 + .27*sin(phase*.68))
  let state = 'feeding', elapsed = 0, safe = 0, angle = phase, lean = 0, lift = 0
  let heading = phase, pitch = 0, hop = 0, hopTime = 1 + cos(phase), hopCount = id
  let targetX = x, targetZ = z, fromX = x, fromZ = z
  // The three parakeets by the garden wall turn towards the open lawn.
  // Keep the low part of their circuit clear of the tallest capstone.
  const overWall=x>-18*PLAN&&x<-14*PLAN&&z>50*PLAN
  const cx=overWall?x+3.45:x,cz=overWall?z-1.2:z
  function orbit(out,theta) {
    out.set(cx+radius*cos(theta),height+.48*sin(2*theta),cz+radius*sin(theta))
    tangent.set(-radius*sin(theta)*rate,.96*cos(2*theta)*rate,radius*cos(theta)*rate)
  }
  function launch(player) {
    elapsed = safe = 0
    state = 'rising'
    a.copy(pos)
    const away = atan2(pos.z-player.z,pos.x-player.x) + .47*sin(phase)
    angle = away + .46*rate
    orbit(end,angle)
    b.set(a.x+cos(away)*2.45,max(a.y+2.65,height*.58),a.z+sin(away)*2.45)
    c.copy(end).addScaledVector(tangent,-.42)
  }
  function returnHome() {
    state = 'returning'
    elapsed = 0
    a.copy(pos)
    b.copy(a).addScaledVector(tangent,.465)
    c.set(cx + radius*cos(angle+rate*.99),ground+.28,cz + radius*sin(angle+rate*.99))
    end.copy(home)
  }
  return function update(t,dt,player,call,shadows) {
    const dist = hypot(player.x-x,player.z-z)
    mesh.visible = dist < 65
    if (!mesh.visible) {
      if (state !== 'feeding') {
        state = 'feeding'
        pos.copy(home)
        lift = pitch = lean = hop = 0
      }
      return
    }
    mesh.castShadow = dist < 28
    elapsed += dt
    const scare = dist < 3.76 + .46*cos(phase) || (call && dist < 11.7 + .72*cos(phase))
    if ((state === 'feeding' || state === 'returning') && scare) launch(player)
    const clock = t + phase
    const feed = state === 'feeding'
    let rise = 0, bank = 0, fly = 1
    if (feed) {
      hopTime -= dt
      if (hopTime <= 0) {
        const q = ++hopCount * 2.57
        fromX = pos.x
        fromZ = pos.z
        targetX = x+.38*sin(q)
        targetZ = z+.34*cos(q)
        hopTime = 2.15 + .67*cos(q*.68)
        hop = .41
      }
      hop = max(0,hop-dt)
      if (hop > 0) {
        const u = clamp(1-hop/.31)
        heading = turn(heading,atan2(targetX-fromX,targetZ-fromZ),1-exp(-dt*17))
        pos.set(mix(fromX,targetX,u),home.y+.68*u*(1-u),mix(fromZ,targetZ,u))
      }
      else pos.set(targetX,home.y,targetZ)
      fly = 0
    } else {
      if (state === 'circling') {
        angle += rate * dt
        orbit(pos,angle)
        safe = dist > 8 && !scare ? safe+dt : 0
        bank = .38 * rate
        if (safe > 1.25+.63*cos(phase)) returnHome()
      } else {
        const climbing = state === 'rising'
        const u = clamp(elapsed / (climbing ? 1.26 : 1.53))
        curve.getPoint(u,pos)
        curve.getTangent(u,tangent)
        bank = climbing ? .38*rate*smooth(u) : .38*rate*(1-smooth(u))
        fly = climbing ? smooth(elapsed/.14) : smooth((1-u)*7)
        if (u === 1) {
          if (climbing) state = 'circling'
          else {
            state = 'feeding'
            targetX = x
            targetZ = z
            hop = 0
            hopTime = 1.3
          }
          elapsed = 0
        }
      }
      heading = turn(heading,atan2(tangent.x,tangent.z),1-exp(-dt*19))
      rise = -atan2(tangent.y,hypot(tangent.x,tangent.z))
    }
    pitch = mix(pitch,rise,1-exp(-dt*11))
    lean = mix(lean,bank,1-exp(-dt*9))
    lift = mix(lift,fly,1-exp(-dt*32))
    const beat = clock*(28+.85*cos(phase))
    const glide = state === 'circling' ? smooth((sin(clock*2.6)-.49)*3) : 0
    const flap = mix(.89*sin(beat)+.13,.16,glide)
    const sway = .021*sin(clock*3.1)
    const idle = 1-lift
    const peck = feed && !hop ? max(0,sin(clock*5.3))**6*smooth((cos(clock*1.75)+.2)*4) : 0
    const scan = .48*sin(clock*2.13 + .63*sin(clock*5.7))*(1-peck)
    mesh.rotation.y = heading
    p.body.position.set(idle*sway,.323 - .03*peck + .009*sin(clock*4.2) - lift*.02*flap,0)
    p.body.rotation.set(mix(-.47+.81*peck+.032*sin(clock*3.82),pitch,lift),0,lean+sway)
    p.head.position.set(0,.115-.023*lift,.276+.047*lift)
    p.head.rotation.set(mix(.442+.235*peck+.048*sin(clock*4.73),-.47*pitch,lift),scan*idle,-lean*.46+sway*3)
    p.eyes.position.y = .024
    p.eyes.scale.y = 1-.94*max(0,cos(clock*1.73))**520
    p.tail.position.set(0,.014,-.226)
    p.tail.rotation.set(mix(.32-.39*peck+.035*sin(clock*3.82),-.084+.062*sin(beat-.55),lift),.064*sin(clock*2.8),-lean*.31)
    for (const s of sides) {
      const foot = p['foot'+s], arm = p['wing'+s], tip = p['tip'+s]
      foot.position.set(s*.077, lift*.232 + idle*max(0,s*sway)*.69,-.004-lift*.05)
      foot.rotation.x = 1.76*lift
      arm.position.set(s*(.187-.081*lift),.056-.017*lift,.126-.027*lift)
      arm.rotation.set(-1.48*idle+.116*lift*cos(beat),s*(1.49*idle+.084*lift),s*flap*lift,'YXZ')
      arm.scale.set(.68+.32*lift,.84+.16*lift,.74+.26*lift)
      tip.position.set(s*.382,0,0)
      tip.scale.z = .72+.28*lift
      tip.rotation.set(.08*lift,s*(-.232*idle+.055*lift+.14*lift*(1+cos(beat))),-s*lift*(.12+.4*cos(beat))*(1-glide))
    }
    const shadow = clamp(1-pos.y*.48)
    if (shadow && dist < 36) shadows.add(pos.x,.003+ground,pos.z,heading,.343*shadow*scale,.53*shadow*scale)
  }
}

// A single low-detail flock crosses the campus on a wide, continuous ellipse.
function skyFlock(parent) {
  const {bone,face,build} = figure('Parakeets overhead')
  const count = 9
  for (let i=0; i<count; i++) {
    const bird = bone('bird'+i)
    const center = [0,.12,0], beak = [0,0,.49], tail = [0,0,-.99]
    for (const s of sides) {
      const wing = bone('wing'+s+'_'+i,bird)
      const side = [s*.17,0,.06]
      face(bird,0x5cba35,[beak,side,center])
      face(bird,0x8bd943,[beak,side,tail])
      face(bird,0x17915d,[center,side,tail])
      face(wing,0x4eb03b,[[0,0,.22],[s*.43,.07,.26],[s*.52,0,-.12],[0,0,-.21]])
      face(wing,0x25895c,[[s*.43,.07,.26],[s*1.08,-.045,-.09],[s*.54,0,-.23],[s*.52,0,-.12]])
    }
  }
  const {mesh,parts} = build(0,21)()
  mesh.receiveShadow = false
  parent.add(mesh)
  return function update(t) {
    const a = .097*t/PLAN - 1.14
    mesh.position.set((-7 + 92*cos(a))*PLAN,48+3*sin(2*a),(-7 + 63*sin(a))*PLAN)
    mesh.rotation.y = atan2(-92*sin(a),63*cos(a))
    for (let i=0; i<count; i++) {
      const b = parts['bird'+i], k = i%2 ? -1 : 1
      const phase = 2.15*i + t*(1+.042*i)
      b.position.set(k*i*1.23+sin(phase*.83),.3*i+sin(phase),-i*1.32+.92*cos(phase*.42))
      b.rotation.z = .23*sin(.72*phase)
      const glide = smooth(2*sin(.9*t+i*.62))
      for (const s of sides) parts['wing'+s+'_'+i].rotation.z = s*(.18+.81*sin(21*t+2*phase)*(1-glide))
    }
  }
}

// Companions share one route clock, so a greeting never splits the pair.
function walk(parent,listeners,ids,x0,z0,x1,z1,start,pace,chatFor=0) {
  const length = hypot(x1-x0,z1-z0), ux=(x1-x0)/length, uz=(z1-z0)/length
  const bearing = atan2(ux,uz), cyclist = ids[0]===3
  const route = {x:0,z:0,yaw:bearing,ux,uz,distance:0,speed:1,watch:0,chat:0,reset:false}
  const group = ids.map((id,i)=>student(parent,id,ids.length>1 ? (i?1:-1)*.957 : cyclist ? .001 : .52,ids.length>1,listeners[id]))
  let progress = start, direction = 1, pause = 0, stop = 0, previous=0
  return function update(t,dt,player,meow,purr,shadows) {
    // A new game can reuse the campus scene. Start the walk afresh while
    // retaining the listener identities held by the scoring system.
    route.reset=t<previous
    previous=t
    if(route.reset){
      progress=start;direction=1;pause=stop=route.distance=0;route.speed=1
    }
    // Use the nearer companion's position after stepping around Hummer.
    // The centre line of a pair can be too far away to hear a quiet purr.
    let d=Infinity
    if(meow||purr)for(const id of ids){
      const at=listeners[id]
      d=min(d,hypot(at.x-player.x,at.z-player.z))
    }
    if ((meow && d<9) || (purr && d<fromMetres(3.45))) stop = 2.7
    else stop = max(0,stop-dt)
    route.watch = smooth(stop/.79)
    route.chat=chatFor?smooth(t/.9)*(1-smooth((t-chatFor)/.84)):0
    const cruising = cyclist ? 1 : (1-route.watch)*(1-route.chat)*(pause>0 ? 0 : .12+.88*smooth(min(progress,length-progress)/.92))
    route.speed = mix(route.speed,cruising,1-exp(-dt*8))
    const advance = route.speed*dt*pace
    route.distance += advance
    let cross = 0
    if (cyclist) {
      // Semicircular turns keep the bike moving through the ends of its lane.
      const r = 1.26, half = length + PI*r, arc = (start + route.distance)%(2*half)
      const u = arc % half, a = max(0,u-length)/r
      direction = arc<half ? 1 : -1
      progress = (direction<0 ? length : 0)+direction*(min(u,length)+r*sin(a))
      cross = -direction*r*cos(a)
      route.yaw = bearing + a + (direction<0 ? PI : 0)
    } else if (pause>0) {
      pause = max(0,pause-dt*(1-route.watch))
      if (!pause) direction *= -1
    } else {
      progress = clamp(progress+advance*direction,0,length)
      if (progress===0 || progress===length) pause = 1.8
    }
    if (!cyclist) route.yaw = bearing + (direction<0 ? PI : 0) + PI*smooth((1.48-pause)/1.14)*(pause>0?1:0)
    route.x = x0 + ux*progress + uz*cross
    route.z = z0 + uz*progress - ux*cross
    for (const person of group) person(t,dt,player,route,shadows)
  }
}

export function createLife(scene,terrain) {
  const root = new ActorGroup()
  root.name = 'Campus life'
  scene.add(root)
  const makeBird = parakeet()
  const flock = skyFlock(root), birds = []
  const lawns = [
    [-16,52,3], [-5.6,32,2], [-40,2,3,surfaces.cricket.y], [.1,-16.8,2],
    [-30,-23,2], [-48,-77,3,surfaces.football.y], [-54,66,2], [29.85,-9,2]
  ]
  for (const [x,z,count,y=0] of lawns) {
    for (let i=0; i<count; i++) {
      const a = .27*x + tau*i/count
      birds.push(gardenBird(root,makeBird,x*PLAN+.985*cos(a),z*PLAN+.883*sin(a),birds.length,y))
    }
  }
  // Only the route endpoints and starting distance belong to the campus
  // plan. Bodies, stride lengths and speeds stay at pedestrian scale.
  const listeners=Array.from({length:studentCount},(_,id)=>({id,x:0,y:0,z:0,attention:0}))
  const stroll=(ids,x,z,u,v,start,pace,chat)=>walk(root,listeners,ids,x*PLAN,z*PLAN,u*PLAN,v*PLAN,start*PLAN,pace,chat)
  const routes = [
    // Two friends pass within earshot at the start. Their lane leaves
    // the middle of Central Pathway open towards Chai and Mess Lawns.
    stroll([0,1],-9.24,16,-9.24,56,31.14,1.58,3.8),
    stroll([2],-46,54,-46,23,8,1.73),
    stroll([3],31,11,31,-65,24,4.53),
    stroll([4,5],6,-4,62,-4,21,1.66),
    stroll([6],30,59.5,-58,59.5,9,1.82),
    stroll([7],-22,-71,34,-71,16,1.59)
  ]
  const chai=createTeaBreak(root,listeners)
  const lawn=createLawn(root,listeners,terrain)
  const shadows = contactShadows(root,birds.length+3*studentCount+10)
  function update(t,dt,playerPos,action='',actionTime=0) {
    const meow = action==='meow' && actionTime<.72
    const delta = clamp(dt,0,.1)
    shadows.begin()
    flock(t)
    for (const bird of birds) bird(t,delta,playerPos,meow,shadows)
    for (const route of routes) route(t,delta,playerPos,meow,action==='purr',shadows)
    chai(t,delta,playerPos,meow,action==='purr',shadows)
    lawn(t,delta,playerPos,meow||action==='purr',shadows)
    shadows.finish()
  }
  update(0,0,spawn)
  return {update,listeners,root}
}
