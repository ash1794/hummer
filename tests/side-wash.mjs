// node tests/side-wash.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { sideWashAt, sideWashDuration } from '../src/side-wash.js'

const at = f => sideWashAt(f/30)
const names = [
  'plant','brace','sleeve','recline','shoulder','flank',
  'bow','tongue','jaw','blink','nod','stroke',
]
assert.equal(sideWashDuration,8)
assert.deepEqual(sideWashAt(-1),at(0))
assert.deepEqual(sideWashAt(8),at(239))
assert.deepEqual(sideWashAt(10),at(239))
const out = {}
assert.equal(sideWashAt(.1,out),out)
assert.deepEqual(Object.keys(out).sort(),names.slice().sort())

// Check temporal continuity at 120 Hz and across every fitted knot. A
// stroke wrapping too early can otherwise leave a single-frame snap.
let prev = at(0)
for (let j=0; j<=8*120; j++) {
  const s = sideWashAt(j/120,out)
  assert.deepEqual(s,at(j/4))
  for (const key of names) {
    assert.ok(s[key]>=0 && s[key]<=1, key+' outside unit range at tick '+j)
    const fast = ['tongue','jaw','stroke','nod'].includes(key)
    assert.ok(Math.abs(s[key]-prev[key]) < (fast ? .16 : .08),key+' jump at tick '+j)
  }
  assert.ok(s.jaw>=s.tongue && s.tongue>=s.stroke)
  prev = {...s}
}
for (let i=0;i<240;i++) {
  const a = at(i-.000001), b = at(i+.000001)
  for (const key of names) {
    assert.ok(Math.abs(a[key]-b[key])<.000002,key+' discontinuity at frame '+i)
  }
}

// The white paw goes out, retracts, then goes out again. During the
// later catch the stripe-sleeve paw moves faster than the shoulder.
assert.ok(at(8).plant>at(18).plant+.30)
assert.ok(at(30).plant>at(44).plant+.45)
assert.ok(at(56).plant>.87 && at(56).brace<.45)
assert.ok(at(73).brace-at(69).brace>.6)
assert.ok(at(73).shoulder-at(69).shoulder<.14)
assert.ok(at(8).recline>.94 && at(110).recline<.16)
assert.ok(at(109).bow>.94 && at(144).bow<.35 && at(181).bow>.9)
assert.ok(at(143).flank<.07 && at(164).flank>.63)
for (let i=100;i<240;i++) assert.ok(at(i).brace>.95 && at(i).plant>.95)

// The lid lifts while the tongue is still out. During the last look up,
// his lips part without another full lick or a loss of paw support.
assert.ok(at(18).blink>.95 && at(28).blink<.2 && at(28).tongue>.7)
assert.ok(at(41).blink>.95 && at(53).blink<.5 && at(53).tongue>.7)
for (let i=90;i<=178;i++) assert.equal(at(i).tongue,0)
assert.ok(at(185).tongue>.5 && at(204).jaw>.45 && at(204).tongue===0)
assert.ok(at(235).jaw===0 && at(235).flank<.05)

// Verify the JS sampler against the excluded annotations in the fit
// script. Only the directly invertible channels are scored here.
const data = readFileSync(new URL('../model/fit-side-wash.py',import.meta.url),'utf8')
const rows = data.split('OBSERVATIONS = """')[1].split('"""')[0]
  .split('\n').filter(line=>/^\s*\d/.test(line)).map(line=>line.trim().split(/\s+/).map(Number))
assert.equal(rows.length,240)
const check = rows.filter(([i])=>i%5===2)
assert.equal(check.length,48)
const targets = {
  shoulder: [3,768,-80,.9],
  plant:    [5,549,96,.7],
  brace:    [6,714,105,1.4],
  sleeve:   [7,454,88,.9],
  tongue:   [8,0,27,.6],
  blink:    [10,0,10,.25],
}
const scores = {}
for (const [name,[col,offset,scale,limit]] of Object.entries(targets)) {
  const valid = check.filter(row=>row[col]>=0)
  const mae = valid.reduce((sum,row)=>sum+Math.abs(offset+scale*at(row[0])[name]-row[col]),0)/valid.length
  assert.ok(mae<limit,name+' held-out error '+mae)
  scores[name]=Number(mae.toFixed(3))
}
console.log('Side wash held-out mean absolute errors in px, lid in tenths',scores)
