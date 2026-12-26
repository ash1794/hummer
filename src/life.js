import * as T from 'three'

const { PI, sin, cos, atan2, hypot, abs, max, min, exp } = Math
const tau = 2 * PI
const clamp = (a, lo = 0, hi = 1) => max(lo, min(hi, a))
const smooth = a => (a = clamp(a), a * a * (3 - 2 * a))
const mix = (a, b, f) => a + f * (b - a)
const turn = (a, b, f) => a + atan2(sin(b - a), cos(b - a)) * f
const sides = [-1, 1]
const ink = 0x231e2c, paper = 0xfff5db, gold = 0xffbc4d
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
  function block(b,c,x,y,z,w,h,d) {
    const edge = q => [[x-w/2,q,z-d/2],[x-w/2,q,z+d/2],[x+w/2,q,z+d/2],[x+w/2,q,z-d/2]]
    const a = edge(y-h/2), f = edge(y+h/2)
    strip(b,c,a,f)
    face(b,c,a)
    face(b,c,f)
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
  return {bone,face,strip,shape,oval,tube,block,build}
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
function contactShadows(parent, count) {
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
    finish() { shadows.instanceMatrix.needsUpdate = true }
  }
}

// Steer onto a small orbit above the lawn. The control points match the
// velocity on the circle, so the birds can stay aloft as long as needed.
function gardenBird(parent, makeBird, x, z, id) {
  const {mesh,parts:p} = makeBird()
  const phase = (id + 1) * 2.399963
  const scale = .94 + .09 * sin(phase*3)
  mesh.scale.setScalar(scale)
  const pos = mesh.position, home = new T.Vector3(x,z < -61 ? .036 : .024,z)
  pos.copy(home)
  parent.add(mesh)
  const a = new T.Vector3(), b = new T.Vector3(), c = new T.Vector3(), end = new T.Vector3()
  const curve = new T.CubicBezierCurve3(a,b,c,end), tangent = new T.Vector3()
  const radius = 3.28 + .76*sin(phase), height = 5.72 + 1.3*cos(phase)
  const rate = (id % 2 ? -1 : 1) * (1.74 + .27*sin(phase*.68))
  let state = 'feeding', elapsed = 0, safe = 0, angle = phase, lean = 0, lift = 0
  let heading = phase, pitch = 0, hop = 0, hopTime = 1 + cos(phase), hopCount = id
  let targetX = x, targetZ = z, fromX = x, fromZ = z
  function orbit(out,theta) {
    out.set(x+radius*cos(theta),height+.48*sin(2*theta),z+radius*sin(theta))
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
    c.set(x + radius*cos(angle+rate*.99),.28,z + radius*sin(angle+rate*.99))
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
    if (shadow && dist < 36) shadows.add(pos.x,home.y+.024,pos.z,heading,.343*shadow*scale,.53*shadow*scale)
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
    const a = .097*t - 1.14
    mesh.position.set(-7 + 92*cos(a),28+3*sin(2*a),-7 + 63*sin(a))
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

// Skin, shirt, contrasting trim, trousers, backpack, hair and accessories.
const students = [
  [0xb96a44,0xffad26,0xc23e39,0x314c75,0x20777b,'braid','kurta'],
  [0x854535,0x3678b5,0xffe9bc,0xdba469,0xc14432,'wave','id'],
  [0xdf9266,0xc94756,0xffc04c,0x31536a,0,'curls','books'],
  [0xba734e,0x2fad99,0xfee7b6,0x29344c,0xff8e28,'crop','cycle'],
  [0x955138,0x9f72cd,0xffdbc4,0x433452,0x244473,'bun','id'],
  [0xda8c5b,0xf4773c,0x22425e,0x41588d,0,'wave','stripe'],
  [0x8e4e37,0x255976,0xf7ad34,0x485161,0,'crop','books'],
  [0xc37b56,0x168b89,0xfbdd82,0x603852,0xcf563c,'bun','kurta']
]

function portrait(g,body,id) {
  const {bone,shape,strip,oval,tube} = g
  const [skin,,trim,,,style,look] = students[id]
  const hair = [0x2b1c2a,0x201c29,0x48232a,0x261e25][id%4]
  const head = bone('head',body), eyes = bone('eyes',head)
  const earrings = style==='bun' || style==='braid'
  const specs = id===2 || id===1 || id===7
  shape(body,skin,[[.761,.126],[.906,.112],[1.03,.117]])
  shape(head,skin,[
    [-.289,0,0,.071],[-.262,.14,.155,.056],[-.167,.243,.225,.024],[-.059,.278,.256,.011],
    [.102,.285,.267],[.22,.233,.22,-.015],[.299,.12,.122,-.018],[.33,0,0,-.02]
  ],16)
  for (const s of sides) {
    oval(head,skin,s*.267,-.062,.004,.058,.079,.053)
    if (earrings) {
      oval(head,gold,s*.291,-.115,.029,.026,.029,.022)
      oval(head,trim,s*.295,-.152,.03,.028,.033,.023)
    }
    oval(eyes,ink,.107*s,0,.244,.033,.056,.024)
    oval(eyes,paper,.107*s-.009,.021,.264,.009,.011,.007,6,4)
    tube(head,hair,[[.058*s,.073,.266,.009],[.11*s,.089,.25,.015],[.171*s,.076,.215,.006]],.012,5)
    if (specs) {
      const loop = ring(16,a=>[s*(.117+.094*cos(a)),.082*sin(a)-.015,.291-.02*cos(a)])
      tube(head,ink,[...loop,loop[0]],.011,4)
      tube(head,ink,[[s*.207,.01,.272],[s*.286,.022,.063],[s*.287,-.035,-.016]],.01,4)
    }
  }
  if (specs) tube(head,ink,[[-.024,-.007,.31],[.024,-.007,.31]],.012)
  oval(head,skin,0,-.072,.262,.034,.033,.036)
  tube(head,0x592834,[[-.076,-.141,.253,.006],[-.04,-.163,.256],[0,-.166,.255],[.042,-.161,.255],[.074,-.141,.252,.006]],.009,5)
  // A scalloped hairline above the temples, low behind the ears.
  const edge = ring(16,a => {
    const nape = max(0,-cos(a))
    return [(.297-.051*nape)*sin(a),-.043+.166*cos(a)+.027*sin(2*a),(.294-.102*nape)*cos(a)-.01]
  })
  let cap = ring(16,a => [.30*sin(a),.031+.108*cos(a)+.019*sin(2*a),.287*cos(a)-.017])
  strip(head,hair,edge.map(([x,y,z])=>[.75*x,y+.023,.64*z]),edge)
  strip(head,hair,edge,cap)
  for (const [y,w,d] of [[.169,.295,.292],[.25,.249,.258],[.324,.155,.163],[.365,0,0]]) {
    const row = ring(16,a=>[w*sin(a),y,d*cos(a)-.019])
    strip(head,hair,cap,row)
    cap = row
  }
  if (style==='wave') {
    for (let i=0; i<4; i++) oval(head,hair,-.192+i*.115,.187+.061*sin(i*.95),.17+.026*sin(i),.119,.12,.115)
    oval(head,hair,-.16,.265,.089,.145,.112,.156)
  } else if (style==='curls') {
    for (let i=0; i<14; i++) {
      const a = tau*i/14
      oval(head,hair,.245*sin(a),.102+.119*cos(a)+.039*sin(4*a),.227*cos(a),.119,.128,.118)
    }
    for (let i=0; i<7; i++) oval(head,hair,.163*sin(i*.907),.271,.16*cos(i*.907),.135,.123,.139)
  } else if (earrings) {
    oval(head,hair,-.125,.23,.132,.161,.125,.159)
    oval(head,hair,.132,.217,.116,.154,.134,.146)
    if (style==='bun') {
      oval(head,trim,0,.245,-.219,.164,.153,.148)
      oval(head,hair,0,.291,-.298,.193,.179,.178,10)
    } else {
      const plait = bone('plait',head)
      oval(head,hair,0,-.076,-.19,.251,.191,.149)
      for (let j=0; j<5; j++) {
        oval(plait,hair,.024*cos(PI*j),-.092*j,-.04*j,.101-.009*j,.102,.095)
      }
      oval(plait,trim,0,-.472,-.18,.071,.042,.065)
      oval(plait,hair,0,-.539,-.193,.064,.08,.064)
    }
  } else {
    for (let j=-1; j<=1; j++) oval(head,hair,.108*j,.223+.04*j,.172,.137,.113,.102)
  }
}

function clothes(g,body,id) {
  const {shape,tube,oval,block,face} = g
  const [,shirt,trim,pants,pack,,look] = students[id]
  const hem = look==='kurta' ? -.125 : look==='cycle' ? .097 : -.045
  const hemBone = g.bone('hem',body)
  oval(body,pants,0,-.006,0,.282,.165,.186,12)
  shape(body,shirt,[
    [hem,.345,.261,.018,shirt,0,hemBone],[hem+.039,.345,.261,.018,look==='kurta'?trim:shirt,0,hemBone],
    [.244,.266,.198],[.542,.296,.211],[.72,.326,.175],[.792,.281,.152],[.846,.149,.135],[.826,.11,.11,0,trim]
  ],12,.86)
  if (look==='stripe' || look==='cycle') {
    for (let i=0;i<3;i++) {
      const y = .376+.083*i
      shape(body,i===1?paper:trim,[[y,.291+.008*i,.215],[y+.059,.297+.008*i,.216]],12,.86)
    }
  } else if (look==='kurta') {
    for (let i=0; i<4; i++) oval(body,trim,0,.682-i*.078,.212,.019,.016,.016,6,4)
    for (const s of sides) {
      tube(body,trim,[[.087*s,.81,-.105],[.167*s,.791,.088],[.139*s,.604,.188],[0,.437,.219]],.046)
    }
    tube(body,trim,[[.167,.78,.077],[.162,.685,.186],[.172,.328,.209],[.218,-.129,.19],[.222,-.188,.19]],.052,6)
    oval(body,gold,.213,-.192,.19,.056,.022,.053)
  } else if (look==='id') {
    for (const s of sides) {
      tube(body,0xd1363f,[[.106*s,.843,.047],[.102*s,.749,.16],[0,.422,.225]],.014,4)
    }
    block(body,paper,0,.34,.222,.147,.189,.017)
    block(body,0xd1363f,0,.414,.235,.147,.04,.011)
    block(body,0x6286b0,-.025,.343,.235,.047,.062,.011)
    block(body,ink,0,.281,.235,.089,.012,.011)
  }
  if (pack) {
    for (const s of sides) {
      tube(body,pack,[[.198*s,.636,-.201],[.213*s,.793,-.119],[.22*s,.821,.03],
        [.215*s,.711,.148],[.209*s,.423,.171],[.245*s,.218,.119],[.262*s,.126,-.176]],.041)
      block(body,ink,.21*s,.455,.191,.087,.052,.023)
    }
    shape(body,pack,[[.041,.18,.111,-.318],[.08,.271,.145,-.311],[.56,.273,.161,-.31],
      [.68,.235,.132,-.301],[.734,.139,.10,-.31],[.744,0,0,-.31]],12,.63)
    shape(body,pack,[[.103,.163,.024,-.448],[.141,.209,.067,-.448],
      [.32,.207,.067,-.448],[.346,.186,.051,-.448,ink],[.358,.015,0,-.449]],10,.6)
    block(body,0xe8ad66,0,.527,-.474,.116,.095,.028)
    block(body,ink,0,.528,-.49,.059,.017,.008)
    tube(body,pack,[[-.08,.689,-.305],[-.065,.778,-.305],[.066,.778,-.305],[.081,.689,-.305]],.02)
    face(body,trim,[[.117,.322,-.517],[.146,.322,-.517],[.15,.251,-.518],[.129,.249,-.517]])
  }
  if (look==='books') {
    for (let j=0; j<2; j++) {
      const x=-.071+.012*j, y=.488-.023*j, z=.245+j*.071
      const cover=j ? 0x267f81 : 0xe56f36
      block(body,paper,x,y,z,.353,.431,.057)
      for (const s of sides) block(body,cover,x,y,z+s*.031,.369,.44,.012)
      block(body,cover,x-.176,y,z,.021,.441,.071)
    }
    block(body,gold,-.055,.578,.356,.179,.043,.008)
  }
}

function limbs(g,body,id) {
  const {bone,shape,oval,block,tube} = g
  const [skin,shirt,trim,pants,,,look] = students[id]
  const sneakers = [0xc94431,0x314d64,0xe59931,0xefe2ba][id%4]
  for (const s of sides) {
    const leg = bone('thigh'+s), calf = bone('calf'+s), foot = bone('shoe'+s)
    shape(leg,pants,[
      [.021,.088,.099,0,paper,0,foot],[.156,.091,.088,0,paper,0,foot],
      [.149,.119,.115,0,pants,0,foot],[.202,.119,.115,0,pants,0,foot],
      [-.21,.124,.127,0,pants,0,calf],[-.07,.115,.123,0,pants,0,calf],
      [.012,.116,.126,0,pants,0,calf],[-.464,.122,.135],[-.202,.144,.16],[.024,.147,.162]
    ],9)
    shape(foot,sneakers,[
      [-.121,0,0,.084],[-.119,.124,.232,.083,paper],[-.066,.125,.235,.084,paper],
      [-.01,.123,.222,.078],[.034,.115,.168,.031],[.074,.098,.104],[.078,.071,.089]
    ],10,.73)
    for (let i=0;i<2;i++) tube(foot,paper,[[-.064,.049-i*.015,.101+i*.044],[.064,.049-i*.015,.101+i*.044]],.009,4)
    block(foot,trim,.121*s,-.022,.055,.013,.025,.135)

    const arm = bone('arm'+s,body), lower = bone('elbow'+s,arm)
    const sleeve = look==='kurta' || look==='books'
    shape(arm,shirt,[
      [-.343,.061,.061,0,skin,0,lower],[-.21,.076,.074,0,skin,0,lower],
      [-.16,.083,.082,0,skin,0,lower],[-.139,.094,.091,0,sleeve?trim:skin,0,lower],
      [.004,.093,.094,0,sleeve?shirt:skin,0,lower],
      [-.251,.098,.096,0,sleeve?shirt:skin],[-.244,.116,.119],
      [-.212,.117,.117,0,look==='stripe'?trim:shirt],[-.065,.126,.133],[.051,.118,.106],[.108,.069,.069],[.125,0]
    ],8)
    oval(lower,skin,0,-.405,.013,.079,.107,.078)
    oval(lower,skin,-s*.05,-.387,.066,.041,.065,.043,6,4)
    if (s===1) {
      shape(lower,look==='kurta'?gold:ink,[[-.329,.071],[-.289,.072]],8)
      if (look!=='kurta') block(lower,0xabc9cd,.066,-.308,.014,.015,.063,.068)
    }
  }
}

function bicycle(g) {
  const {bone,oval,tube,block} = g
  const frame = bone('frame'), crank = bone('crank')
  const red = 0xe84f32, steel = 0xcbdbce, tyre = 0x282839
  for (const s of sides) {
    const wheel = bone('wheel'+s)
    for (const [r,w,c] of [[.464,.046,tyre],[.426,.018,steel]]) {
      const loop = ring(28,a=>[0,cos(a)*r,sin(a)*r])
      tube(wheel,c,[...loop,loop[0]],w,6)
    }
    for (let i=0; i<12; i++) {
      const angle = i*tau/12
      tube(wheel,steel,[[.041*cos(PI*i),0,0],[0,.432*cos(angle),.432*sin(angle)]],.006,3)
    }
    tube(wheel,tyre,[[-.093,0,0],[.093,0,0]],.045)
    block(wheel,gold,0,.352,0,.028,.092,.05)
    tube(frame,red,[[.073*s,.51,.86],[.056*s,1.067,.669],[.01*s,1.364,.621]],.032)
    tube(frame,red,[[.071*s,.516,-.86],[.042*s,1.102,-.248]],.026)
    tube(frame,red,[[.073*s,.51,-.86],[.044*s,.514,-.116]],.026)
    tube(frame,ink,[[.27*s,1.7,.488],[.44*s,1.7,.488]],.038)
    tube(crank,steel,[[.097*s,0,0],[.097*s,.246*s,0],[.22*s,.246*s,0]],.023)
    tube(frame,ink,[[.108,.526+.124*s,-.107],[.108,.505+.058*s,-.856]],.011)
  }
  tube(frame,red,[[0,1.188,-.272],[0,.512,-.122],[0,1.161,.654]],.048)
  tube(frame,red,[[0,1.113,-.244],[0,1.294,.628]],.039)
  tube(frame,steel,[[0,1.14,-.263],[0,1.302,-.317]],.039)
  tube(frame,steel,[[0,1.275,.621],[0,1.593,.568],[0,1.654,.54]],.035)
  tube(frame,steel,[[-.4,1.7,.488],[-.146,1.697,.51],[0,1.656,.537],[.146,1.697,.51],[.4,1.7,.488]],.025)
  oval(frame,ink,0,1.30,-.322,.151,.064,.233)
  oval(frame,paper,0,1.337,.696,.083,.085,.064)
  oval(frame,red,0,1.093,-.33,.049,.042,.05)
  tube(crank,ink,[[-.115,0,0],[.115,0,0]],.114,14)
  tube(crank,steel,[[.111,0,0],[.123,0,0]],.087,14)
}

function student(parent,id,lane,paired) {
  const g = figure('Student '+(id+1))
  const body = g.bone('body')
  const bike = students[id][6]==='cycle', books = students[id][6]==='books'
  portrait(g,body,id)
  clothes(g,body,id)
  limbs(g,body,id)
  if (bike) bicycle(g)
  const {mesh,parts:p} = g.build(1.46,bike ? 2.28 : 1.88)()
  const scale = [.989,1.024,.98,1.0,.993,1.023,1.017,.975][id]
  mesh.scale.setScalar(scale)
  parent.add(mesh)
  let attention = 0, crouch = 0, heading = null, avoid = 0
  return function update(t,dt,player,route,shadows) {
    const {x,z,ux,uz,yaw,distance,speed,watch} = route
    const lateral = (player.x-x)*uz - (player.z-z)*ux
    const forward = (player.x-x)*ux + (player.z-z)*uz
    // Keep the middle of the walk clear and drift aside before passing Hummer.
    const yieldSpace = smooth((4.4-abs(forward))*.49)*smooth((1.68-abs(lateral-lane))*1.15)
    avoid = mix(avoid,Math.sign(lane)*yieldSpace*(paired ? .32 : .79),1-exp(-dt*4))
    const offset = lane + avoid + .093*sin(t*.91+id)
    const pos = mesh.position
    pos.set(x+uz*offset,.043,z-ux*offset)
    const dx = player.x-pos.x, dz = player.z-pos.z, range = hypot(dx,dz)
    mesh.visible = range < 95
    if (!mesh.visible) return
    mesh.castShadow = range < 37
    const focus = atan2(dx,dz)
    const phase = t+1.76*id
    attention = mix(attention,watch*smooth((10-range)/3),1-exp(-dt*5.6))
    const greet = bike || id===1 || id===5 ? 0 : attention*smooth((5.2-range)*.54)
    crouch = mix(crouch,greet,1-exp(-dt*4.5))
    const facing = turn(yaw,focus,bike ? 0 : attention*.92)
    heading = turn(heading ?? yaw,facing,1-exp(-dt*7.4))
    mesh.rotation.y = heading
    const lookAt = clamp(turn(heading,focus,1)-heading,-.91,.91)
    const chat = paired ? -Math.sign(lane)*cos(yaw-atan2(ux,uz))*smooth(sin(phase*1.2)*1.3) : 0
    const stride = distance/scale/2.01 + id*.318
    const gait = tau*stride, bend = .475*crouch
    const travel = bike ? 0 : speed
    const pedalling = distance/scale*1.46
    const hipY = bike ? 1.45 : 1.288-.046*travel*(1+cos(2*gait)) - .62*crouch
    const hipZ = bike ? -.322 : -.268*crouch
    const sway = .037*travel*sin(gait) + .006*sin(phase*2.84)
    const tilt = bike ? .31 : .063+ .023*travel*sin(2*gait) + bend
    p.body.position.set(sway,hipY,hipZ)
    p.body.rotation.set(tilt,-.091*travel*cos(gait)+.057*chat,-sway*.7)
    p.hem.rotation.x = -tilt
    p.hem.position.y = .071*crouch
    p.hem.scale.z = 1+.1*travel
    const lookDown = atan2(max(.1,hipY+1.14-(player.y||0)-.97),max(.4,range))
    const nod = .059*sin(2.3*phase)*(.4+attention)
    p.head.position.set(0,1.194+.008*sin(phase*3),.013)
    p.head.rotation.set(-tilt*.86 + attention*lookDown + nod,
      mix(.12*sin(phase*.91) + chat*.58,lookAt,attention),.058*sin(phase*1.8)+.12*attention,'YXZ')
    p.eyes.position.y = -.012
    p.eyes.scale.y = 1-.93*max(0,sin(phase*1.78))**285
    if (p.plait) {
      p.plait.position.set(0,-.131,-.254)
      p.plait.rotation.set(.146+.128*travel*sin(2*gait)-.14*crouch,0,.23*sin(gait)*travel+.105*sin(phase))
    }
    if (bike) {
      p.crank.position.set(0,.514,-.116)
      p.crank.rotation.x = pedalling
    }
    for (const s of sides) {
      const leg = p['thigh'+s], calf = p['calf'+s], shoe = p['shoe'+s]
      const upper = p['arm'+s], lower = p['elbow'+s]
      const step = (stride+(s===1 ? 0 : .5))%1
      const swing = max(0,-sin(step*tau))
      // A linear planted half-stride fixes the shoe in world space. Solve
      // hip and knee angles from the ankle for steps, squats and pedalling.
      const az = .5025*(step < .5 ? 1-4*step : -cos(tau*(step-.5)))
      const ankleZ = bike ? -.208+s*.246*sin(pedalling) : az*travel + .113*s*crouch
      const ankleY = bike ? .641+s*.246*cos(pedalling) : .121+travel*swing*.193
      const hipX = s*(bike ? .19 : .151+.045*crouch)
      const dy = hipY-ankleY, dz = ankleZ-hipZ
      const angle = atan2(dz,dy), flex = Math.acos(clamp(hypot(dy,dz)/1.19))
      leg.position.set(hipX+sway,hipY,hipZ)
      leg.rotation.x = -angle-flex
      calf.position.set(hipX,hipY-.595*cos(angle+flex),hipZ+.595*sin(angle+flex))
      calf.rotation.x = flex-angle
      shoe.position.set(hipX,ankleY,ankleZ)
      shoe.rotation.set(bike ? 0 : travel*.36*swing*cos(PI*(step-.5)*2),bike ? 0 : s*(.097+.177*crouch),0)
      if (bike) {
        p['wheel'+s].position.set(0,.51,s*.86)
        p['wheel'+s].rotation.x = distance/scale/.51
      }
      const hold = books && s<0
      const armSwing = travel*s*cos(gait)
      upper.position.set(s*.327,.737,0)
      lower.position.set(0,-.37,0)
      upper.rotation.set(bike ? -.95 : hold ? -.773 : .33*armSwing-.016-1.11*crouch,0,s*(bike ? .025 : hold ? .074 : .092+.078*crouch))
      lower.rotation.set(bike ? -.524 : hold ? -.522 : -.296+.122*armSwing-.18*crouch+.109*crouch*sin(phase*3.2),0,hold ? 1.066 : 0)
    }
    if (range < 47) shadows.add(pos.x,.068,pos.z,heading,(bike ? .43 : .53)*scale,(bike ? 1.62 : .66)*scale)
  }
}

// Companions share one route clock, so a greeting never splits the pair.
function walk(parent,ids,x0,z0,x1,z1,start,pace) {
  const length = hypot(x1-x0,z1-z0), ux=(x1-x0)/length, uz=(z1-z0)/length
  const bearing = atan2(ux,uz), cyclist = ids[0]===3
  const route = {x:0,z:0,yaw:bearing,ux,uz,distance:0,speed:1,watch:0}
  const group = ids.map((id,i)=>student(parent,id,ids.length>1 ? (i?1:-1)*.957 : cyclist ? .001 : .52,ids.length>1))
  let progress = start, direction = 1, pause = 0, stop = 0
  return function update(t,dt,player,meow,purr,shadows) {
    const d = hypot(x0+ux*progress-player.x,z0+uz*progress-player.z)
    if ((meow && d<9) || (purr && d<5.1)) stop = 2.7
    else stop = max(0,stop-dt)
    route.watch = smooth(stop/.79)
    const cruising = cyclist ? 1 : (1-route.watch)*(pause>0 ? 0 : .12+.88*smooth(min(progress,length-progress)/.92))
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

export function createLife(scene) {
  const root = new T.Group()
  root.name = 'Campus life'
  scene.add(root)
  const makeBird = parakeet()
  const flock = skyFlock(root), birds = []
  const lawns = [
    [-16,52,3], [-5.6,32,2], [-40,2,3], [.1,-16.8,2],
    [-30,-23,2], [-48,-77,3], [-54,66,2], [29.85,-9,2]
  ]
  for (const [x,z,count] of lawns) {
    for (let i=0; i<count; i++) {
      const a = .27*x + tau*i/count
      birds.push(gardenBird(root,makeBird,x+.985*cos(a),z+.883*sin(a),birds.length))
    }
  }
  const routes = [
    walk(root,[0,1],-10,16,-10,69,12,1.58),
    walk(root,[2],-46,54,-46,23,8,1.73),
    walk(root,[3],33,38,33,-61,24,4.53),
    walk(root,[4,5],-23,-30,39,-30,21,1.66),
    walk(root,[6],30,60,-58,60,9,1.82),
    walk(root,[7],-22,-68,34,-68,16,1.59)
  ]
  const shadows = contactShadows(root,birds.length+students.length)
  function update(t,dt,playerPos,action='',actionTime=0) {
    const meow = action==='meow' && actionTime<.72
    const delta = clamp(dt,0,.1)
    shadows.begin()
    flock(t)
    for (const bird of birds) bird(t,delta,playerPos,meow,shadows)
    for (const route of routes) route(t,delta,playerPos,meow,action==='purr',shadows)
    shadows.finish()
  }
  update(0,0,{x:-10,z:46})
  return {update}
}
