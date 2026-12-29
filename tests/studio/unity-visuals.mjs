// Check for visible responses in the 1152 x 740 desktop player. Broad
// regions tolerate differences in fonts, coat, animation and anti-aliasing.
// The Editor checks the game state independently of these screenshots.
import assert from 'node:assert/strict'
import sharp from 'sharp'

const gold=(r,g,b)=>r>235&&g>183&&g<236&&b<165&&g-b>54
const cream=(r,g,b)=>r>225&&g>213&&b>175&&r>=g
const light=(r,g,b)=>r>188&&g>173&&b>145
export async function desktopFrame(image){
  const width=320,height=206
  const pixels=await sharp(image).resize(width,height).removeAlpha().raw().toBuffer()
  function region(test,x1,y1,x2,y2){
    let count=0,n=0
    for(let y=Math.ceil(y1*height);y<y2*height;y++)
      for(let x=Math.ceil(x1*width);x<x2*width;x++){
        const at=3*(y*width+x)
        if(test(pixels[at],pixels[at+1],pixels[at+2]))count++
        n++
      }
    return Math.round(count*1000/n)/10
  }
  return {
    bodyTab:region(gold,.32,.837,.424,.88),
    profileTab:region(gold,.45,.837,.55,.88),
    portrait:region(light,.45,.493,.55,.67),
    roam:region(gold,.807,.025,.90,.075),
    grooming:region(gold,.54,.917,.61,.965),
    prompt:region(gold,.389,.908,.611,.965),
    // Require both the tilted top edge and the caption strip. Measuring
    // inside the photograph counted Hummer's white fur as paper.
    print:Math.min(region(cream,.028,.097,.231,.116),
                   region(cream,.028,.344,.228,.388)),
    feet:region(light,.456,.58,.543,.807),
    paws:region(light,.46,.689,.54,.847),
    panel:region(cream,.315,.15,.68,.87),
    resume:region(gold,.34,.23,.66,.29)
  }
}
export function verifyDesktop(f){
  assert(f.meet.bodyTab>37 && f.meet.profileTab<12,'Meet Hummer did not open at full body')
  assert(f.profile.profileTab>37 && f.profile.bodyTab<12,'Profile did not replace full body')
  assert(f.adventure.roam<12 && f.adventure.portrait<30 && f.face.portrait>35,'Photo mode did not turn to Hummer')
  assert(f['free-roam'].roam>35 && f['free-roam'].grooming<15,'Free roam did not open')
  assert(f.groom.roam>35 && f.groom.grooming>35 && f.groom.paws>f['free-roam'].paws+1,
    'Groom did not light up and lower Hummer')
  assert(f.lane.roam<12 && f.lane.prompt>46 && f.lane.print<10,'Class did not open at the first pair')
  assert(f.hop.feet<f.lane.feet && f.hop.prompt<18,'Short hop missing or asked for a second key')
  assert(f['phone-wait'].print>30 && f['phone-wait'].prompt<18,'Phone preview missing during the sit')
  assert(f['first-pair'].print>30 && f['first-pair'].prompt<18,'Class photo missing after one jump')
  assert(f.hold.feet>1 && f.hold.print<12,'Long press launched early or photo never cleared')
  assert(f.leap.feet<1 && f.leap.feet<f.hold.feet*.45,'Release did not lift Hummer off the path')
  assert(f.pause.panel>55 && f.pause.resume>33,'Pause panel did not open')
  assert(f['wrong-sit'].print<10 && f['lounge-live'].print>30,'Lounge did not require the requested action')
  assert(f['lounge-print'].print>30 && f['lounge-held'].print>30,'Missing Lounge close-up')
}

// Compare the picture only. The player, timer and students behind the
// print must remain live while the print itself holds the shutter frame.
export async function verifyExposure(wait,print,frozen,region={left:57,top:102,width:177,height:115}){
  async function pixels(data){
    return sharp(data).extract(region).removeAlpha().raw().toBuffer()
  }
  const [a,b,c]=await Promise.all([wait,print,frozen].map(pixels))
  function difference(x,y){
    let delta=0
    for(let i=0;i<x.length;i++)delta+=Math.abs(x[i]-y[i])
    return delta/x.length
  }
  assert(difference(a,b)>5,'The phone image never changed before the shutter')
  assert(difference(b,c)<1,'The portrait kept changing after the shutter')
}

export async function verifyPhoto(data,dims){
  const image=sharp(data,{failOn:'warning'})
  const {width,height,format}=await image.metadata()
  assert.equal(format,'jpeg')
  assert(width>=300 && height>=300 && Math.abs((width/height)/(dims[0]/dims[1])-1)<.02,
    'Saved photo is cropped or the wrong size')
  // Decode once. Header and byte length alone pass for a black render target.
  const sample=await image.resize(96).removeAlpha().png().toBuffer()
  const {entropy,channels}=await sharp(sample).stats()
  assert(entropy>3 && channels.every(c=>c.stdev>10),'Blank or flat saved photo')
  return {width,height,entropy:+entropy.toFixed(2)}
}
