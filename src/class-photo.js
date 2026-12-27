// Print a local keepsake. Only the supplied frame and the game's own artwork
// go into the picture. The footer always uses the public, unparameterized URL.
async function artwork(src){
  const image=new Image()
  image.src=src
  try{await image.decode();return image}catch{return null}
}

const ink='#143638',rust='#aa3c28',gold='#eca936'
const serif='Newsreader,Georgia,serif',sans='Atkinson,sans-serif'

function seal(c,x,y,r){
  c.save()
  c.translate(x,y)
  c.rotate(.17)
  c.scale(r/100,r/100)
  c.fillStyle=c.strokeStyle=rust
  c.globalAlpha=.9
  for(const [radius,width] of [[96,4],[89,1.5],[58,2]]){
    c.beginPath();c.arc(0,0,radius,0,2*Math.PI);c.lineWidth=width;c.stroke()
  }
  c.textAlign='center'
  c.textBaseline='middle'
  c.font='750 22px '+sans
  function arc(word,step,sign){
    for(let i=0;i<word.length;i++){
      c.save()
      c.rotate(sign*step*(i-(word.length-1)/2))
      c.fillText(word[i],0,-72*sign)
      c.restore()
    }
  }
  arc('EXCUSED',.31,1)
  arc('BY HUMMER',.301,-1)
  c.fill(new Path2D('M-32 22C-32 9-12-11 0-11S32 9 32 22C32 42 12 31 0 31S-32 42-32 22Z'))
  for(const side of [-1,1]){
    for(const [x,y,a,b,tilt] of [[73,0,4,4,0],[14,-26,10,15,.18],[35,-10,9,13,.48]]){
      c.beginPath()
      c.ellipse(side*x,y,a,b,side*tilt,0,2*Math.PI)
      c.fill()
    }
  }
  c.restore()
}

export async function classPhoto(photo,result,format='post'){
  const story=format==='story'
  const frame=photo?.width&&photo.height?photo:null
  const [art,paper]=await Promise.all([
    frame||artwork('/hummer.webp'),artwork('/paper.png'),
    ...['600 154px Newsreader','italic 500 85px Newsreader','650 40px Atkinson']
      .map(face=>document.fonts?.load(face).catch(()=>null))
  ])
  const canvas=document.createElement('canvas')
  const w=canvas.width=1080,h=canvas.height=story?1920:1350
  const c=canvas.getContext('2d',{alpha:false})
  c.imageSmoothingQuality='high'
  const top=story?204:50,footer=h-(story?348:151)
  const sheet=c.createLinearGradient(0,0,w,h)
  sheet.addColorStop(0,'#ffefcf')
  sheet.addColorStop(.47,'#fff6e4')
  sheet.addColorStop(1,'#f6e4c1')
  c.fillStyle=sheet
  c.fillRect(0,0,w,h)
  if(paper){
    c.fillStyle=c.createPattern(paper,'repeat')
    c.fillRect(0,0,w,h)
  }
  function type(text,x,y,font,color=ink,align='center',width=960,spacing=0){
    c.font=font
    c.fillStyle=color
    c.textAlign=align
    c.letterSpacing=spacing+'px'
    c.fillText(text,x,y,width)
    c.letterSpacing='0px'
  }
  function rule(l,r,y){
    c.fillStyle='#aa8456'
    c.fillRect(l,y,r-l,2)
  }
  // A thin rule on either side of the game's name, as on a yearbook leaf.
  const byline=top+48
  rule(65,239,byline-18);rule(841,1015,byline-18)
  type('Hummer',506,byline,'590 62px '+serif,ink,'right',236,-2)
  type('on',551,byline,'italic 490 50px '+serif,rust,'center',64,-1)
  type('Campus',594,byline,'590 62px '+serif,ink,'left',228,-2)

  const {count,time,best,record,target}=result
  const seconds=Number(time.toFixed(1))
  const joke=count?['One cat.','Zero remorse.']:['One cat.','Perfect attendance.']
  const ratio=art?art.width/art.height:16/9
  const tall=ratio<1
  const left=tall?329:540
  const center=tall?(top+footer)/2:footer-(story?530:468)
  const ph=Math.min((tall?524:958)/ratio,tall?footer-top-276:story?688:560)
  const pw=ph*ratio
  const compact=tall||pw<783
  const metric=target===8&&count===8&&result.friend?(result.outcome>0?'Beat '+(result.friend.ticks/10).toFixed(1)+'s':result.outcome===0?'Tied your friend':'Target '+(result.friend.ticks/10).toFixed(1)+'s')
    :target>0?(count>target?'Won by '+(count-target):count===target?'Tied at '+target:target+' to beat')
    :compact?(record?'New best':'Best '+best)
    :record?'New personal best':'Personal best '+best
  const note=seconds+(compact?'s':seconds===1?' second':' seconds')+'   ·   '+metric
  // Rotate the print as a whole. A full-source draw keeps the raised hands
  // and the two outer students inside the mat for every camera ratio.
  function print(){
    c.save()
    c.translate(left,center)
    c.rotate(-.024)
    const x=-pw/2,y=-ph/2
    c.fillStyle='#fffcf4'
    c.shadowColor='#54280946';c.shadowBlur=24;c.shadowOffsetY=10
    c.fillRect(x-19,y-19,pw+38,ph+98)
    c.shadowColor='transparent'
    if(art)c.drawImage(art,x,y,pw,ph)
    else{
      c.fillStyle='#ffe3a3';c.fillRect(x,y,pw,ph)
      rule(x+45,-ph*.45,0);rule(ph*.45,-x-45,0)
      seal(c,0,0,ph*.36)
    }
    type(note,art?x+10:0,ph/2+51,'560 33px '+sans,ink,art?'left':'center',pw-(tall?20:178))
    c.restore()
  }
  print()
  if(tall){
    const right=823,middle=center-68
    type(String(count),right,middle-104,'600 276px '+serif,ink,'center',340,-6)
    type('late to',right,middle+4,'570 105px '+serif,ink,'center',350,-4)
    type('class.',right,middle+105,'570 112px '+serif,ink,'center',350,-4)
    for(let i=0;i<2;i++)type(joke[i],right,middle+198+62*i,'italic 500 62px '+serif,rust,'center',381,-1.3)
    seal(c,right,middle+401,99)
  }else{
    const y=top+(story?270:225)
    type(count+' late to class.',540,y,'600 166px '+serif,ink,'center',962,-5.7)
    type(joke.join(' '),540,y+(story?116:99),'italic 485 86px '+serif,rust,'center',948,-2.6)
    c.save()
    c.translate(514,y+(story?127:108))
    c.fillStyle=gold
    c.fill(new Path2D('M0 9Q179-13 386 4L393 10L341 9L376 13Q221 3 11 18L20 14L2 15Z'))
    c.restore()
    if(art)seal(c,left+pw/2-98,center+ph/2+85,86)
  }

  rule(65,1015,footer)
  type('hummer.ash1794.me/',65,footer+88,'690 42px '+sans,ink,'left',570,-.8)
  type('Game by Ashwin',1015,footer+63,'600 35px '+sans,ink,'right')
  type('ash1794',1015,footer+105,'650 35px '+sans,rust,'right')
  return new Promise((resolve,reject)=>canvas.toBlob(blob=>{
    if(blob)resolve(blob)
    else reject(new Error('Could not print the class photo.'))
  },'image/png'))
}
