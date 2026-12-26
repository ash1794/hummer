import * as THREE from 'three'

// Original geometry in metres. Each elevation is drawn facing +Z, then turned
// by quarter rotations before it is packed into a single mesh per material.
const brick = 'brick', screen = 'jaali'
const stone = 0xffdfb0, ivory = 0xffefce, soffit = 0xaf8164
const metal = 0x303444, sill = 0xedd1ac, oxide = 0xa43c2c
const terracotta = 0xc76345, shade = 0x6e3936, red = 0x94342a
const glazing = [0x45728b, 0x5a8a97, 0x467a8c, 0x6999a5, 0x528694, 0x7aa4b1, 0x457386, 0xe99f64]
const materials = new Map()

function canvasMap(w, h, draw, repeat = true) {
  if (typeof document === 'undefined') return null
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  draw(canvas.getContext('2d'))
  const map = new THREE.CanvasTexture(canvas)
  map.colorSpace = THREE.SRGBColorSpace
  if (repeat) map.wrapS = map.wrapT = THREE.RepeatWrapping
  map.anisotropy = 4
  return map
}

function masonry(ctx) {
  // Handmade running bond. A few darker fired ends catch the eye up close.
  ctx.fillStyle = '#bc7b5b'
  ctx.fillRect(0, 0, 512, 512)
  let seed = 87
  const colors = ['#a64934', '#bc533c', '#be5a3d', '#d47452', '#ac4633', '#c46242', '#bb533e', '#97453a', '#cf6643', '#aa513e', '#ba5336', '#c05738', '#904033', '#b74f38', '#c2563e', '#a8523b']
  for (let row = 0; row < 32; row++) {
    for (let col = 0; col < 16; col++) {
      seed = (seed * 16807) % 2147483647
      const x = 32 * col + (row % 2) * 16
      const y = 16 * row
      ctx.fillStyle = colors[seed % colors.length]
      ctx.fillRect(x, y, 31, 15)
      if (x > 480) ctx.fillRect(x - 512, y, 31, 15)
      ctx.fillStyle = 'rgba(81,27,21,.17)'
      ctx.fillRect(x, y + 14, 31, 1)
      if (x > 480) ctx.fillRect(x - 512, y + 14, 31, 1)
    }
  }
}

function jaali(ctx) {
  // Eight-petal rosettes with triangular cutouts, in two staggered rows.
  // The recessed colour is baked in to keep distant screens legible.
  ctx.fillStyle = '#ffe7be'
  ctx.fillRect(0, 0, 512, 512)
  function cut(points) {
    for (const [fill, offset] of [['#b18467', 4], ['#684e46', 0]]) {
      ctx.fillStyle = fill
      ctx.beginPath()
      for (const [x, y] of points) ctx.lineTo(x, y + offset)
      ctx.closePath()
      ctx.fill()
    }
  }
  for (let y = 0; y <= 512; y += 256) {
    for (let x = 0; x <= 512; x += 256) {
      ctx.save()
      ctx.translate(x, y)
      for (let k = 0; k < 8; k++) {
        cut([[0, -18], [21, -58], [0, -104], [-21, -58]])
        cut([[30, -72], [38, -109], [70, -88]])
        if (k % 2 === 0) {
          cut([[-25, -118], [-9, -96], [-24, -77]])
          cut([[25, -118], [9, -96], [24, -77]])
          cut([[44, -119], [115, -119], [83, -97]])
          cut([[93, -90], [117, -110], [117, -55]])
        }
        ctx.rotate(Math.PI / 4)
      }
      ctx.restore()
    }
  }
}

function material(layer) {
  if (!materials.has(layer)) {
    const map = layer === brick ? canvasMap(512, 512, masonry) :
      layer === screen ? canvasMap(512, 512, jaali) : null
    materials.set(layer, new THREE.MeshLambertMaterial({ vertexColors: true, map }))
  }
  return materials.get(layer)
}

function typeMaterial(text) {
  if (!materials.has(text)) {
    const map = canvasMap(1024, 128, ctx => {
      ctx.font = 'bold 92px Georgia, serif'
      ctx.textBaseline = 'middle'
      ctx.textAlign = 'center'
      ctx.translate(512, 64)
      ctx.scale(984 / ctx.measureText(text).width, 1)
      ctx.fillStyle = '#572e2b'
      ctx.fillText(text, 3, 7)
      ctx.fillStyle = '#fff5d6'
      ctx.fillText(text, 0, 0)
    }, false)
    materials.set(text, new THREE.MeshLambertMaterial({ map, alphaTest: 0.28 }))
  }
  return materials.get(text)
}

function studio(name) {
  const root = new THREE.Group()
  root.name = name
  const batches = new Map()
  const color = new THREE.Color()
  let cos = 1, sin = 0, plane = 0
  function face(side, distance = 0) {
    cos = [1, 0, -1, 0][side]
    sin = [0, 1, 0, -1][side]
    plane = distance
  }

  function quad(p, a, b, c, d, value = 1) {
    const layer = typeof p === 'number' ? 'solid' : p
    if (!batches.has(layer)) batches.set(layer, { pos: [], uv: [], rgb: [], index: [] })
    const { pos, uv, rgb, index } = batches.get(layer)
    color.setHex(layer === 'solid' ? p : 0xffffff).multiplyScalar(value)
    const base = pos.length / 3
    for (const [x, y, z] of [a, b, c, d]) {
      pos.push(x * cos + (plane + z) * sin, y, (plane + z) * cos - x * sin)
      rgb.push(color.r, color.g, color.b)
    }
    if (layer !== 'solid') {
      const scale = layer === brick ? 4.8 : 1.52
      for (const [x, y, z] of [a, b, c, d]) {
        uv.push((a[0] === b[0] ? z : x) / scale, (a[1] === d[1] ? z : y) / scale)
      }
    }
    index.push(base, base + 1, base + 2, base, base + 2, base + 3)
  }

  function panel(p, x, y, z, w, h, value = 1) {
    const l = x - w / 2, r = x + w / 2, b = y - h / 2, t = y + h / 2
    quad(p, [l,b,z], [r,b,z], [r,t,z], [l,t,z], value)
  }

  // Cool upper sky and warmer low reflections vary across a pane. The
  // gradient is vertex colour, so a whole window wall is still one batch.
  function glass(p, x, y, z, w, h, bottom = .34, top = 1.41) {
    panel(p, x, y, z, w, h)
    const { rgb } = batches.get('solid')
    const offset = rgb.length - 12
    for (let i = 0; i < 12; i++) {
      rgb[offset + i] *= (i < 6 ? bottom : top) * (i < 3 || i > 8 ? .94 : 1.06)
    }
  }

  function box(p, x, y, z, w, h, depth, value = 1) {
    const l = x - w / 2, r = x + w / 2, b = y - h / 2, t = y + h / 2
    const f = z + depth / 2, k = z - depth / 2
    quad(p, [l,b,f], [r,b,f], [r,t,f], [l,t,f], value)
    quad(p, [r,b,k], [l,b,k], [l,t,k], [r,t,k], value)
    quad(p, [l,b,k], [l,b,f], [l,t,f], [l,t,k], value * .91)
    quad(p, [r,b,f], [r,b,k], [r,t,k], [r,t,f], value * .91)
    quad(p, [l,t,f], [r,t,f], [r,t,k], [l,t,k], value * 1.04)
    if (b > .01) quad(p, [l,b,k], [r,b,k], [r,b,f], [l,b,f], value * .72)
  }

  function text(label, x, y, z, w, h) {
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(w, h), typeMaterial(label))
    sign.position.set(x * cos + (plane + z) * sin, y, (plane + z) * cos - x * sin)
    sign.rotation.y = Math.atan2(sin, cos)
    sign.name = label
    root.add(sign)
  }

  function finish() {
    for (const [layer, batch] of batches) {
      const geometry = new THREE.BufferGeometry()
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(batch.pos, 3))
      geometry.setAttribute('color', new THREE.Float32BufferAttribute(batch.rgb, 3))
      if (batch.uv.length) geometry.setAttribute('uv', new THREE.Float32BufferAttribute(batch.uv, 2))
      geometry.setIndex(batch.index)
      geometry.computeVertexNormals()
      geometry.computeBoundingSphere()
      const mesh = new THREE.Mesh(geometry, material(layer))
      mesh.name = name + ' · ' + layer
      mesh.castShadow = mesh.receiveShadow = true
      root.add(mesh)
    }
    return root
  }
  return { face, box, panel, glass, quad, text, finish }
}

// Recesses use multiple depth planes, with deeper projecting sills on the
// sun-facing elevations. Only the key details need complete solid geometry.
function pane(a, x, y, z, w, h, seed, trim = false) {
  const { panel, box } = a
  const glass = glazing[Math.abs(seed) % glazing.length]
  panel(trim ? ivory : shade, x, y, z + .012, w + .20, h + .2)
  panel(metal, x, y, z + .022, w + .08, h + .08)
  a.glass(glass, x, y, z + .035, w - .035, h - .045)
  panel(metal, x, y + h * .23, z + .05, w, .066)
  if (trim) box(sill, x, y - h / 2 - .065, z + .068, w + .29, .12, .28)
}

function curtainWall(a, x, base, z, w, h, cols, rows, frame = metal) {
  const { panel } = a, cw = w / cols, rh = h / rows
  panel(frame, x, base + h / 2, z, w, h)
  for (let i = 0; i < cols; i++) {
    for (let j = 0; j < rows; j++) {
      const tone = [0x628fa6, 0x75a1ad, 0x6797ac, 0x79a2aa, 0x658fa7, 0x7099aa][(i + 4 * j) % 6]
      const cx = x - w / 2 + cw * (i + .5), cy = base + rh * (j + .5)
      a.glass(tone, cx, cy, z + .018, cw - .067, rh - .075,
        .24 + .99 * j / rows, .3 + .94 * (j + 1) / rows)
      if (i % 5 === 2 && cw > .8) {
        const l = cx - cw * .44, b = cy - rh * .40
        const r = cx + cw * .38, t = cy + rh * .4
        const u = z + .028
        a.quad(0x81a2ac, [l,b,u], [l+.08,b,u], [r,t,u], [r-.08,t,u], .59 + .6 * j / rows)
      }
    }
  }
}

function doors(a, x, base, z, width, height) {
  a.box(metal, x, base + height / 2, z, width + .16, height, .16)
  curtainWall(a, x, base + .05, z + .084, width, height - .1, 2, 1)
  for (const sign of [-1, 1]) a.box(stone, x + sign * .12, base + 1.12, z + .15, .04, .54, .046)
}

function railing(a, x, y, z, span) {
  for (let i = 0; i <= 3; i++) a.box(i === 3 ? sill : metal, x, y + .2 + i * .24, z, span, .05, .05)
  const count = Math.ceil(span / 1.65)
  for (let i = 0; i <= count; i++) a.box(metal, x - span / 2 + span * i / count, y + .46, z, .055, .92, .06)
}

function steps(a, w, count = 3, depth = 1.2, end = .32) {
  for (let i = 0; i < count; i++) {
    const h = (i + 1) * .14
    const d = depth * (1 - i / count)
    a.box(i % 2 === 0 ? sill : stone, 0, h / 2, end - depth + d / 2, w, h, d)
  }
}

// Low stone pots sit just inside the two screened entryways.
function planters(a, opening, y, z) {
  if (opening < 4) return
  for (const s of [-1, 1]) {
    const x = s * (opening / 2 - .43)
    a.box(sill, x, y + .24, z, .51, .48, .51)
    a.box(ivory, x, y + .53, z, .6, .13, .6)
    a.box(shade, x, y + .60, z, .5, .02, .5)
    for (let i = 0; i < 14; i++) {
      const angle = i * 2.4, dx = Math.sin(angle), dz = Math.cos(angle)
      const h = .43 + (i % 5) * .14, spread = .55 - h * .34
      const l = [x + dx * .05, y + .58, z + dz * .05]
      const m = [x + dx * spread * .64, y + .58 + h * .54, z + dz * spread * .64]
      const tip = [x + dx * spread, y + .58 + h, z + dz * spread]
      const leaf = [l, [m[0] + dz * .1, m[1], m[2] - dx * .1], tip, [m[0] - dz * .1, m[1], m[2] + dx * .1]]
      const tone = [0x417e44, 0x719842, 0x9dbd43][i % 3]
      a.quad(tone, ...leaf)
      a.quad(tone, ...leaf.reverse(), .86)
    }
  }
}

function screenPanel(a, x, y, z, w, h, border = .14) {
  a.box(ivory, x, y, z - .1, w, h, .2)
  a.panel(screen, x, y, z + .01, w - border * 2, h - border * 2)
}

function stairTower(a, x, z, w, height) {
  a.box(brick, x, height / 2, z - 1.17, w, height, 2.34)
  a.box(shade, x, height - .15, z - 1.17, w + .08, .12, 2.45)
  const slots = w > 2.3 ? 3 : 2
  for (let i = 0; i < slots; i++) {
    const sx = x + (i - (slots - 1) / 2) * w / (slots + 1)
    a.panel(metal, sx, height * .5, z + .01, w * .14, height - 1.25)
    a.panel(0x608087, sx, height * .5, z + .024, w * .115, height - 1.36)
    for (let j = 3; j < height - 1; j += 3.4) a.panel(0xc4baa8, sx, j, z + .031, w * .12, .18)
    a.box(brick, sx - w * .1, height / 2, z + .055, .12, height, .17)
  }
}

function atrium(a, w, h, inset) {
  const { box, panel, quad, text } = a
  const portalWidth = Math.min(w * .49, h * 1.28)
  const top = h * .92, opening = portalWidth * .365, openingTop = top * .58
  const wing = (w - portalWidth) / 2, wingX = (w + portalWidth) / 4
  const floors = Math.max(3, Math.round(h / 3.7))
  const fh = (h - .48) / floors
  const bays = Math.max(2, Math.round(wing / 2.5))
  const bw = wing / bays

  // The two wings differ. The east side has a deep open red-brick gallery,
  // while the administration side is punctuated by shaded window slots.
  box(brick, -wingX, h / 2, -.98, wing, h, 1.28)
  for (let i = 0; i < bays; i++) {
    const x = -w / 2 + bw * (i + .5)
    for (let j = 0; j < floors; j++) {
      const y = (j + .50) * fh
      pane(a, x, y, -.34, bw * .56, fh * .64, i + 3 * j, true)
      box(ivory, x, y + fh * .36, -.12, bw * .9, .105, .67)
      for (const s of [-1, 1]) box(metal, x + s * bw * .32, y + fh * .34, -.12, .065, .085, .66)
    }
    box(brick, x - bw * .415, h / 2, -.13, bw * .2, h, .55)
  }
  box(ivory, -wingX, h - .06, -.5, wing + .34, .24, 2.2)
  stairTower(a, -portalWidth / 2 - wing * .135, .20, wing * .29, h + 1.04)
  const rightBays = Math.max(2, Math.floor(wing / 3.3))
  const module = wing / rightBays
  panel(0x623331, wingX, top / 2, -inset + .018, wing, top)
  for (let i = 0; i <= rightBays; i++) {
    const x = portalWidth / 2 + i * module
    box(i % 2 ? brick : ivory, x - .12, fh / 2, -.36, .43, fh, .49)
    box(brick, x - .12, (fh + top) / 2, -.53, .52, top - fh, 1.27)
    if (i < rightBays) {
      for (let j = 0; j < floors; j++) {
        curtainWall(a, x + module / 2, fh * j + .11, -inset + .04, module * .86, fh * .79, 3, 2)
      }
    }
  }
  for (let j = 1; j < floors; j++) {
    box(ivory, wingX, j * fh - .09, -.73, wing, .18, 1.68)
    box(brick, wingX, j * fh + .49, -.12, wing, .99, .25)
    box(oxide, wingX, j * fh + 1.02, -.12, wing, .072, .3)
    for (let i = 1; i < rightBays * 3; i++) panel(shade, portalWidth / 2 + i * module / 3, j * fh + .50, .012, .032, .98)
  }
  box(red, wingX, h - .38, -.46, wing + .38, .24, 2.66)
  box(terracotta, wingX, h - .27, .91, wing + .42, .09, .105)

  // A large portal of carved sandstone enclosing a suspended ring light.
  const outer = (portalWidth - opening) / 2
  const columnX = (portalWidth + opening) / 4
  for (const s of [-1, 1]) {
    box(stone, s * columnX, openingTop / 2, -.67, outer, openingTop, 1.64)
    panel(screen, s * columnX, openingTop / 2 + .09, .165, outer - .26, openingTop - .18)
    box(soffit, s * (opening / 2 + .05), openingTop / 2, -.6, .17, openingTop, 1.39)
    box(ivory, s * opening / 2, openingTop / 2, .14, .13, openingTop, .14)
  }
  box(stone, 0, (openingTop + top) / 2, -.67, portalWidth, top - openingTop, 1.64)
  panel(screen, 0, (openingTop + top) / 2 - .07, .165, portalWidth - .26, top - openingTop - .14)
  box(ivory, 0, top, -.57, portalWidth + .09, .135, 1.67)
  box(ivory, 0, openingTop, .14, opening + .17, .13, .14)
  curtainWall(a, 0, .30, -inset + .04, opening, openingTop - .32, 6, 3)
  doors(a, 0, .42, -inset + .075, Math.min(2.6, opening * .63), 2.35)
  steps(a, opening + .8, 3, inset + .35)
  planters(a, opening, .42, -inset + .36)

  for (let i = 0; i < 4; i++) {
    const radius = Math.min(opening * .21, inset * .61) * (1 - i * .15)
    const y = openingTop - .27 - i * .225
    for (let k = 0; k < 16; k++) {
      const t = k * Math.PI / 8, next = t + Math.PI / 8
      const p = (u, v) => [Math.sin(u) * radius, v, -.78 + Math.cos(u) * radius]
      quad(i % 2 ? 0xffce7b : 0x9a542f, p(t, y), p(next, y), p(next, y + .1), p(t, y + .1))
      if (!(k % 4)) box(metal, ...p(t, (openingTop + y) / 2), .028, openingTop - y, .028)
    }
  }
  const labelWidth = Math.min(10, portalWidth * .84)
  box(0x893422, 0, openingTop + .85, .21, labelWidth + .4, 1.16, .1)
  text('ASHOKA UNIVERSITY', 0, openingTop + .87, .274, labelWidth, 1.05)
}

function library(a, w, h, inset, floors) {
  const { box, panel, text } = a
  const top = h * .75, span = Math.min(w * .55, top * .98)
  const opening = span * .55, openingTop = top * .62
  const wing = (w - span) / 2
  const count = Math.max(2, Math.round(wing / 2.05))
  const fh = (h - .5) / floors
  for (let j = 0; j < floors; j++) {
    for (const s of [-1, 1]) {
      for (let i = 0; i < count; i++) {
        pane(a, s * (span / 2 + wing * (i + .5) / count), fh * (j + .48), -inset, .88, fh * .54, i + j * 2, true)
      }
      box(oxide, s * (span / 2 + wing / 2), j * fh + .08, -inset, wing, .11, .13)
    }
    if ((j + .2) * fh > top) {
      for (let i = 0; i < count * 2; i++) {
        pane(a, span * ((i + .5) / (count * 2) - .5), (j + .48) * fh, -inset, .88, fh * .54, 2 * i + 5, true)
      }
    }
  }
  stairTower(a, w / 2 - wing * .19, -.45, wing * .38, h + 1.5)
  box(brick, 0, h - .28, -inset / 2, w - 1, .57, inset + .3)
  box(sill, 0, h - .56, -inset / 2, w - 1, .07, inset + .31)
  for (const s of [-1, 1]) {
    const x = (span + opening) / 4
    box(stone, s * x, openingTop / 2, -inset / 2, (span - opening) / 2, openingTop, inset)
    panel(screen, s * x, openingTop / 2 + .15, .02, (span - opening) / 2 - .33, openingTop - .30)
    box(ivory, s * opening / 2, openingTop / 2, .02, .17, openingTop, .14)
  }
  box(stone, 0, (top + openingTop) / 2, -inset / 2, span, top - openingTop, inset)
  panel(screen, 0, (top + openingTop) / 2 - .09, .02, span - .33, top - openingTop - .18)
  box(ivory, 0, openingTop, .02, opening + .12, .18, .15)
  curtainWall(a, 0, 1, -inset + .045, opening, openingTop - 1, 10, 4)
  doors(a, 0, .98, -inset + .08, opening * .36, 2.33)
  steps(a, opening + .2, 7, inset + .39, .39)
  planters(a, opening, .98, -inset + .27)
  const plaque = Math.min(8.5, span * .75)
  box(0x773429, 0, openingTop + .75, .054, plaque, 1.04, .14)
  text('HDFC LIBRARY', 0, openingTop + .75, .145, plaque - .15, .93)
}

function academicTwo(a, w, h, inset, floors) {
  const { box, panel } = a
  const fh = (h - .45) / floors
  const opening = w * .155
  const wing = (w - opening) / 2
  const tower = Math.min(2.6, wing * .19)
  const count = Math.max(1, Math.round((wing - 2 * tower) / 4.3))
  const bw = (wing - 2 * tower) / count
  for (const s of [-1, 1]) {
    const edge = opening / 2
    stairTower(a, s * (edge + tower / 2), -.02, tower, h + .31)
    stairTower(a, s * (w / 2 - tower / 2), -.02, tower, h + .48)
    const x = s * (w + opening) / 4
    const size = wing - 2 * tower
    curtainWall(a, x, .08, -inset + .022, size, fh - .13, count * 3, 2)
    box(ivory, x, h - .32, -.57, size + .22, .25, 2.2)
    for (let i = 0; i < count; i++) {
      const cx = s * (edge + tower + bw * (i + .5))
      screenPanel(a, cx, (fh + h - .6) / 2, -.29, bw - .35, h - .6 - fh)
      for (let j = 1; j < floors; j++) {
        pane(a, cx, (j + .42) * fh, -.26, Math.min(1, bw * .38), fh * .54, i + 2 * j, true)
      }
      box(brick, cx + s * (bw / 2 - .13), (h - .5) / 2, -.71, .4, h - .5, 1.54)
    }
  }
  curtainWall(a, 0, .05, -inset + .018, opening, h - .05, 6, floors * 2)
  doors(a, 0, .14, -inset + .055, opening * .55, 2.45)
  for (let i = -1; i <= 1; i++) {
    screenPanel(a, i * opening / 3, h * .50, -.63, opening / 3 - .1, h * .45, .07)
  }
  box(stone, 0, h * .75, -.51, opening, .22, inset + .65)
  railing(a, 0, h * .75 + .1, -.12, opening)
  box(ivory, 0, h - .22, -.51, opening, .28, inset + .65)
  steps(a, opening, 1, inset + .3)
  box(0x893422, 0, h * .75, .604, Math.min(2.3, opening * .8), .72, .09)
  a.text('AC 02', 0, h * .75, .67, Math.min(1.8, opening * .68), .56)
}

function dining(a, w, h, inset) {
  const { box, text } = a
  const floor = Math.min(3.8, h * .39)
  const shaft = Math.min(w * .16, 4.5)
  const block = w - shaft, offset = shaft / 2
  const count = Math.round(block / 1.32)
  stairTower(a, -block / 2, .07, shaft, h + 1.25)
  curtainWall(a, offset, .1, -inset + .018, block, floor, count, 2)
  doors(a, 0, .14, -inset + .06, 2.6, 2.48)
  const cols = Math.max(3, Math.floor(block / 5))
  for (let i = 0; i <= cols; i++) {
    let x = offset - block / 2 + .25 + i * (block - .5) / cols
    if (Math.abs(x) < 1.4) x = Math.sign(x || 1) * 1.8
    box(stone, x, floor / 2, -.53, .46, floor, .5)
  }
  const frontHeight = h - floor - 1.5
  box(brick, offset, floor + .32, -.52, block, .64, inset + .54)
  box(stone, offset, floor, -.52, block, .10, inset + .55)
  curtainWall(a, offset, floor + .6, -.92, block - .72, frontHeight, count, Math.max(3, Math.round(frontHeight / 1.6)))
  box(brick, w / 2 - .28, (h + floor) / 2, -.72, .56, h - floor, 1.53)
  box(brick, offset, h - .45, -.58, block, .91, inset + .6)
  box(terracotta, offset, h - .05, -.58, block + .1, .13, inset + .7)
  railing(a, offset, floor + .64, .025, block - .8)
  steps(a, 4.5, 1, inset + .34)
  text('DINING HALL', 0, floor + .32, (inset - .5) / 2 + .03, 4.8, .52)
}

function residence(a, w, h, inset, floors) {
  const { box, text } = a
  const fh = (h - .42) / floors
  const shaft = Math.min(w * .20, 5.4)
  const wing = w - shaft
  const count = Math.max(3, Math.floor(wing / 3.4))
  const bw = wing / count
  const center = -shaft / 2
  const span = Math.min(2.4, bw * .71)
  box(brick, center, h / 2, -.8, wing, h, 1.04)
  curtainWall(a, center, .16, -.255, wing - .28, fh - .52, count * 3, 2)
  for (let i = 0; i <= count; i++) {
    const x = -w / 2 + i * bw
    if (Math.abs(x) > 1.4) box(ivory, x + .1, fh / 2, -.18, .28, fh, .31)
  }
  doors(a, 0, .15, -.2, 2.45, Math.min(fh - .49, 2.43))
  for (let j = 1; j < floors; j++) {
    if (j % 2 === 0) box(oxide, center, j * fh - .04, -.22, wing, .11, .17)
    for (let i = 0; i < count; i++) {
      const x = -w / 2 + bw * (i + .5)
      for (const s of [-1, 1]) {
        pane(a, x + s * span * .28, fh * (j + .50), -.28, span * .345, fh * .56, i + s + j * 2)
      }
      box(sill, x, fh * (j + .22) - .05, -.22, span + .14, .095, .28)
      box(shade, x, fh * (j + .81), -.22, span + .17, .12, .21)
    }
  }
  box(oxide, center, fh - .075, -.15, wing, .52, .44)
  text('RESIDENCE HALL', 0, fh - .075, .084, 5.8, .48)
  box(brick, wing / 2, (h + .92) / 2, -1.26, shaft, h + .92, 2.29)
  screenPanel(a, wing / 2, h / 2, .11, shaft, h - .46)
  box(shade, wing / 2, h + .93, -1.26, shaft + .1, .13, 2.39)
}

function sports(a, w, h, inset) {
  const { box, panel, text } = a
  const span = Math.min(w * .46, 10), wing = (w - span) / 2
  box(ivory, 0, h * .5, -.71, span, h, 1.2)
  curtainWall(a, 0, .22, -.089, span * .43, h - .6, 4, 5)
  doors(a, 0, .28, -.04, 2.45, 2.43)
  for (const s of [-1, 1]) {
    const x = s * (w + span) / 4
    box(brick, x, h * .5, -.96, wing, h, 1.26)
    curtainWall(a, x, .91, -.305, wing - 1.1, 2.4, Math.round(wing / 1.36), 2)
    box(stone, x, 3.33, -.18, wing - .85, .16, .53)
    const n = Math.ceil(wing / .42)
    for (let i = 0; i < n; i++) {
      const cx = x - wing / 2 + (i + .5) * wing / n
      panel(oxide, cx, (h + 4) / 2, -.298, .12, h - 4)
    }
    for (let i = 0; i <= 9; i++) {
      box(0xd8d0b7, s * span * (.22 + i * .03), h / 2, -.055, .071, h, .19)
    }
  }
  box(0x485861, 0, 3.72, -.1, span * .84, .86, .92)
  text('SPORTS COMPLEX', 0, 3.76, .376, span * .76, .73)
  box(0x607675, 0, h, -.4, w + .7, .17, inset + 1.17)
  steps(a, span * .49, 2, .7, .4)
}

function endWalls(a, w, d, h, inset, floors, kind) {
  const { face, box, panel } = a
  const fh = (h - .42) / floors
  for (const side of [1, 3]) {
    face(side, w / 2)
    // On the short facades a tall stair light runs through the brickwork.
    const x = (side === 1 ? 1 : -1) * inset / 2
    const slot = Math.min(2.25, d * .13)
    curtainWall(a, x, .68, .018, slot, h - 1.55, 2, floors * 2)
    for (let j = 1; j < floors; j++) {
      if (j % 2 === 0) box(oxide, x, j * fh + .08, .01, d - inset, .115, .12)
      if (d > 13) {
        for (const s of [-1, 1]) {
          const wx = x + s * (d - inset) * .305
          pane(a, wx, (j + .48) * fh, 0, 1.0, fh * .58, 3 * j + side + s, true)
        }
      }
    }
    for (const s of [-1, 1]) box(terracotta, x + s * (slot * .5 + .05), h * .5, .044, .14, h - 1.22, .15)
  }
  face(2, d / 2)
  const n = Math.max(4, Math.round(w / 2.88))
  const bw = w / n
  for (let i = 0; i < n; i++) {
    const x = -w / 2 + bw * (i + .5)
    if (kind === 'sports') {
      panel(0xb65539, x, h * .62, .012, .21, h * .68)
      pane(a, x, h * .72, .015, bw * .7, 1.44, i, true)
      continue
    }
    curtainWall(a, x, .32, .019, bw - .25, fh * .76, 2, 2)
    for (let j = 1; j < floors; j++) {
      const y = fh * (j + .51)
      pane(a, x, y, 0, bw * .43, fh * .58, 3 * i + j * 5)
      box(j % 3 === 0 ? sill : oxide, x, y + fh * .32, .11, bw * .58, .13, .34)
    }
  }
  box(brick, 0, fh, .09, w, .31, .45)
  box(stone, 0, fh - .15, .09, w, .055, .46)
}

export function building(kind, width, depth, height) {
  const a = studio(kind), { face, box } = a
  const inset = kind === 'library' ? 2.36 : 1.55
  const floors = Math.max(3, Math.round((height - .4) / (kind === 'residence' ? 3 : 3.62)))
  const w = width, h = height, d = depth
  box(brick, 0, h / 2, -inset / 2, w, h, d - inset)
  box(oxide, 0, .175, -inset / 2, w + .14, .35, d - inset + .11)
  box(soffit, 0, h, -inset / 2, w + .14, .18, d - inset + .15)
  box(shade, 0, h - .39, -inset / 2, w + .11, .095, d - inset + .08)
  // A stair headhouse and screened service roof, set back from street views.
  const core = kind === 'library' ? .35 : -.34
  box(brick, w * core, h + .48, -d * .22, w * .17, 1.01, d * .28)
  box(oxide, w * core, h + 1.01, -d * .22, w * .17 + .19, .12, d * .28 + .17)
  for (let i = 0; i < 3; i++) box(0xa69d8d, w * core - 1 + i * .88, h + .46, -d * .057, .7, .72, .64)
  endWalls(a, w, d, h, inset, floors, kind)
  face(0, d / 2)
  const fronts = { academic: atrium, library, ac02: academicTwo, residence, dining, sports }
  ;(fronts[kind] || atrium)(a, w, h, inset, floors)
  return a.finish()
}

export function gate(width = 18) {
  const a = studio('Main gate'), { box, text, face } = a
  const road = width * .46, wing = (width - road) / 2
  const center = (width + road) / 4
  // The entry is open to the sky, with a low booth opposite the brick sign.
  for (const s of [-1, 1]) {
    box(brick, s * center, 1.51, 0, wing, 3.02, 2.74)
    box(oxide, s * center, .16, 0, wing + .08, .32, 2.81)
    box(shade, s * center, 3.03, 0, wing + .06, .15, 2.82)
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
  for (const side of [0, 2]) {
    face(side, 1.37)
    const x = side ? -center : center
    const signW = Math.min(wing * .88, 5.4)
    text('ASHOKA', x, 1.87, .035, signW, 1.13)
    text('UNIVERSITY', x, 1.25, .035, signW * .93, .61)
    curtainWall(a, -x, 1.1, .022, wing * .67, 1.27, 3, 1)
    box(sill, -x, 2.45, .14, wing * .74, .115, .48)
    box(sill, -x, 1.09, .09, wing * .71, .09, .32)
    box(0x264c79, -x, .73, .05, Math.min(2.34, wing * .76), .42, .07)
    text('MAIN GATE', -x, .733, .11, Math.min(2.15, wing * .7), .36)
  }
  return a.finish()
}
