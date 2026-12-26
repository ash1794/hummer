import * as T from 'three'
import {randomSeed} from '../layout.js'

export const diningStyle={floor:0xba8859,wall:0xf2eadb,ceiling:0xfff9ed}

const {PI,sin,cos,hypot,abs}=Math
const tau=2*PI
const ivory=0xfff3dc, yellow=0xffb224, steel=0xacb6ba, silver=0xdce0dd
const iron=0x34444b, slate=0x47555c, walnut=0x79513b
const bays=[-8.36,0,8.36]

function painted(r,name,w,h,draw){
  if(typeof document==='undefined')return null
  const cv=document.createElement('canvas')
  cv.width=r.low?w/2:w
  cv.height=r.low?h/2:h
  const g=cv.getContext('2d')
  if(r.low)g.scale(.5,.5)
  draw(g)
  const map=new T.CanvasTexture(cv)
  map.name=name
  map.colorSpace=T.SRGBColorSpace
  map.anisotropy=4
  return map
}

// Honey-coloured stone in long broken courses. The pools of late sunlight
// follow the window bays and point in the same direction as the room light.
function stone(r){
  const {random}=r
  const map=painted(r,'Mess · honey stone',1248,1344,g=>{
    const tones=['#bc946b','#bf956b','#ae8b66','#ae865d','#bf9c78','#b38a63','#c39668']
    g.fillStyle='#735445'
    g.fillRect(0,0,1248,1344)
    for(let j=0;j<28;j++)for(let i=0;i<14;i++){
      const x=96*i-(j%2)*48,y=48*j
      g.fillStyle=tones[Math.floor(random()*tones.length)]
      g.fillRect(x+.54,y+.45,95,47.1)
      g.fillStyle='#ffeabb65'
      g.fillRect(x+1,y+.6,94,.86)
      for(let k=0;k<15;k++){
        g.fillStyle=k%2?'#ffdfb411':'#3721280c'
        g.beginPath()
        g.ellipse(x+random()*96,y+random()*48,random()*14,random()*5,random()*.6,0,tau)
        g.fill()
      }
    }
    for(let i=0;i<46000;i++){
      g.fillStyle=i%3?'#32192111':'#ffedc91e'
      g.fillRect(1248*random(),1344*random(),1.5+2*random(),1.1)
    }
    g.save()
    g.transform(48,-20.75,0,48,624,672+264)
    for(const z of bays)for(let i=-2;i<=2;i++){
      const sun=g.createLinearGradient(5,0,12,0)
      sun.addColorStop(0,'#fff2cd00')
      sun.addColorStop(.12,'#fff4ce33')
      sun.addColorStop(.91,'#fff5de75')
      sun.addColorStop(1,'#ffeece23')
      g.fillStyle=sun
      g.fillRect(5,z+i*1.25-.575,7.34,1.15)
    }
    g.restore()
    for(const s of [-1,1]){
      const falloff=g.createLinearGradient(0,s<0?0:1344,0,s<0?162:1182)
      falloff.addColorStop(0,'#391b2a8f')
      falloff.addColorStop(1,'#391b2a00')
      g.fillStyle=falloff
      g.fillRect(0,0,1248,1344)
    }
  })
  const material=new T.MeshStandardMaterial({map,roughness:.56})
  // Resolve flecks and the edges of the slabs at paw distance without
  // making the whole hall texture any larger.
  const seed=randomSeed(2998),size=256
  const grit=new T.DataTexture(Uint8Array.from({length:size*size},()=>255*seed()),size,size,T.RedFormat)
  grit.magFilter=T.LinearFilter;grit.minFilter=T.LinearMipmapLinearFilter
  grit.wrapS=grit.wrapT=T.RepeatWrapping
  grit.generateMipmaps=grit.needsUpdate=true
  material.onBeforeCompile=shader=>{
    shader.uniforms.grit={value:grit}
    shader.fragmentShader='uniform sampler2D grit;\n'+shader.fragmentShader
      .replace('#include <map_fragment>',`
        #include <map_fragment>
        vec2 tile=vec2(vMapUv.x,1.-vMapUv.y)*vec2(26.,28.);
        vec2 fleck=vec2(texture2D(grit,tile*.76).r,texture2D(grit,tile*.213).r)-.5;
        float width=max(fwidth(tile.x),fwidth(tile.y));
        tile.x+=mod(floor(tile.y),2.);
        vec2 rim=abs(fract(tile*vec2(.5,1.)+.5)-.5)*vec2(2.,1.);
        float edge=min(rim.x,rim.y);
        float close=1.-smoothstep(.017,.057,width);
        float seam=(1.-smoothstep(.003,.006+width*.76,edge))*close;
        float lip=(1.-smoothstep(.005,.015+width,edge))*close;
        diffuseColor.rgb*=1.+.18*fleck.x+.097*fleck.y+.11*lip-.58*seam;
      `)
      .replace('#include <normal_fragment_maps>',`
        #include <normal_fragment_maps>
        normal=normalize(normal+mat3(viewMatrix)*vec3(fleck.x*.078,0.,fleck.y*.057));
      `)
  }
  const floor=new T.Mesh(new T.PlaneGeometry(26,28),material)
  floor.name='Mess · tiled floor'
  floor.position.y=.003
  floor.rotation.x=-PI/2
  floor.receiveShadow=true
  r.group.add(floor)
}

// A painted frieze takes a sun, a pair of parakeets and a cup of chai
// from one end of the dining hall to the other. All art is drawn here.
function windowWall(r){
  const {box,solid,group,random}=r
  const texture=painted(r,'Mess · courtyard and painted wall',1664,384,g=>{
    function rect(c,x,y,w,h){
      g.fillStyle=c
      g.fillRect(x,y,w,h)
    }
    function oval(c,x,y,a,b,angle=0){
      g.fillStyle=c
      g.beginPath()
      g.ellipse(x,y,a,b,angle,0,tau)
      g.fill()
    }
    function triangle(c,x,y,u,v,X,Y){
      g.fillStyle=c
      g.beginPath();g.moveTo(x,y);g.lineTo(u,v);g.lineTo(X,Y);g.fill()
    }
    const cream='#fff1cc',dark='#182e55',aqua='#63c5b9',gold='#ffbf45'
    const sky=g.createLinearGradient(0,82,0,321)
    sky.addColorStop(0,'#8fbfdb')
    sky.addColorStop(.66,'#ffdfb0')
    sky.addColorStop(1,'#ebba80')
    rect('#274986',0,0,1664,384)
    for(let i=0;i<4;i++){
      const x=58+i*516
      if(i%2)rect('#b94338',x-65,0,130,384)
      for(let j=0;j<6;j++){
        const y=j*72+6, side=j%2?1:-1
        oval(j%2?aqua:gold,x-26*side,y,13,42,side*.75)
        oval(j%2?cream:'#f38459',x+24*side,y+23,13,35,-side*.84)
      }
    }
    for(let j=0;j<3;j++){
      const x=832+(j-1)*515
      const start=x-195
      rect(sky,start,91,390,245)
      for(let k=0;k<2;k++){
        const top=134+random()*64
        const left=start+k*226
        rect('#c57a58',left,top,164,212)
        rect('#ffe0bd',left,top,164,7)
        for(let i=0;i<5;i++){
          rect('#edab76',left+5+i*31,top+12,6,156)
          for(let p=0;p<4;p++)rect('#626878',left+13+i*31,top+17+p*32,17,20)
        }
      }
      for(let i=0;i<14;i++){
        const a=start+56+random()*280,b=214+random()*118
        rect('#886650',a,b,7,335-b)
        for(let k=0;k<26;k++){
          const u=random()*tau,d=random()*38
          oval(k%3?'#799e58':'#a9bd69',a+d*cos(u),b+d*sin(u),12,9)
        }
      }
      rect('#fff5d77a',start,91,390,245)
      for(let i=0;i<3;i++){
        const k=start+121*i
        triangle('#fffbef4d',k+18,106,k+97,106,k+5,314)
      }
      oval(gold,x-116,53,38,38)
      for(let i=0;i<4;i++)rect('#f46e42',x-153,53+i*8,73,3)
      for(let i=0;i<24;i++)oval(i%3?aqua:cream,x-182+16*i,71+12*sin(i*.62),6,3,.24)
      if(j!==1){
        g.save();g.translate(x+35,45);g.scale(j===0?1:-1,1)
        triangle('#419987',11,-3,135,23,30,11)
        oval('#b0ce59',0,0,53,18,.14)
        oval('#218a6d',14,-2,42,13,.29)
        oval('#cbdb73',-38,-13,17,17)
        triangle('#ee5c43',-51,-19,-63,-13,-52,-6)
        oval(dark,-43,-18,3.6,3.6)
        g.restore()
      }else{
        oval('#a73128',x+29,63,57,7)
        rect('#e46236',x-11,25,80,36)
        oval('#fff3cb',x+29,25,40,7)
        oval('#674027',x+29,26,34,5)
        for(let p=0;p<3;p++)oval(cream,x+18+12*p,10,3,9,.25)
      }
    }
  })
  const facade=new T.Mesh(new T.PlaneGeometry(27,6.24),new T.MeshBasicMaterial({map:texture}))
  facade.name='Mess · parakeet mural'
  facade.rotation.y=-PI/2
  facade.position.set(12.91,3.15,0)
  group.add(facade)
  for(const z of bays){
    for(let i=0;i<=5;i++)box(silver,12.796,2.8,z+(i-2.5)*1.27,.115,4.13,.071)
    for(const y of [.72,1.95,3.95,4.835])box(silver,12.79,y,z,.12,.086,6.46)
    box(walnut,12.66,.342,z,.5,.684,6.55)
    box(ivory,12.315,.741,z,1.195,.114,6.617)
    solid(12.315,z,1.195,6.617,.798)
  }
  box(0xe1d1b4,12.76,5.97,0,.332,.57,27.86)
  for(const z of [-12.78,-4.18,4.18,12.78])box(ivory,12.64,3.27,z,.51,6.54,.237)
  // Reuse the courtyard and the chai panel for the shorter high windows
  // opposite and the framed painting beside the exit.
  function panel(w,h,x,y,z,yaw,left,top,sw,sh){
    const geo=new T.PlaneGeometry(w,h),uv=geo.attributes.uv
    for(let i=0;i<uv.count;i++){
      uv.setXY(i,(left+sw*uv.getX(i))/1664,1-(top+sh*(1-uv.getY(i)))/384)
    }
    const part=new T.Mesh(geo,facade.material)
    part.name='Mess · courtyard light'
    part.position.set(x,y,z)
    part.rotation.y=yaw
    group.add(part)
  }
  for(const [z,u] of [[-6.592,124],[-.344,1152]]){
    panel(6.19,3.042,-12.884,3.85,z,PI/2,u,95,384,233)
    for(const y of [2.316,4.639,5.391])box(steel,-12.789,y,z,.139,.076,6.287)
    for(let i=-2;i<=2;i++)box(ivory,-12.764,3.86,z+1.549*i,.117,3.152,.098)
    box(ivory,-12.643,2.297,z,.701,.134,6.37)
  }
  box(walnut,-7.733,3.063,13.894,7.38,1.87,.174)
  box(ivory,-7.733,3.063,13.774,7.263,1.77,.074)
  panel(7.116,1.625,-7.733,3.063,13.726,PI,640,2,383,86)
}

// One moulded shell sweeps from the turned front lip to the curved back.
// A second skin closes the edge so it still reads from beneath the table.
function chairShell(){
  const path=[
    [.37,.671],[.346,.724],[.19,.735],[-.212,.724],
    [-.309,.768],[-.329,.917],[-.383,1.245],[-.425,1.405],[-.45,1.421]
  ]
  const positions=[],faces=[],w=5,n=path.length*w
  const quad=(a,b,c,d)=>faces.push(a,b,d,b,c,d)
  for(let side=0;side<2;side++)for(let j=0;j<path.length;j++){
    const [z,y]=path[j],rise=Math.min(1,Math.max(0,(y-.73)*6))
    for(let i=0;i<w;i++){
      const u=(i-2)/2,corner=(j===0||j===path.length-1)?.054*u*u:0
      const x=u*(.371+.019*rise-corner)
      positions.push(x,y+.034*u*u*(1-rise)-side*.054*(1-rise)-corner*rise,
        z+.077*rise*u*u-side*.052*rise-corner*(1-rise))
      const v=positions.length/3-1
      if(i&&j){
        if(side)quad(v,v-w,v-w-1,v-1)
        else quad(v,v-1,v-w-1,v-w)
      }
      if(side&&j&&(i===0||i===w-1))quad(v,v-w,v-w-n,v-n)
      if(side&&i&&(j===0||j===path.length-1))quad(v,v-1,v-1-n,v-n)
    }
  }
  const geom=new T.BufferGeometry()
  geom.setAttribute('position',new T.Float32BufferAttribute(positions,3))
  geom.setIndex(faces)
  geom.computeVertexNormals()
  return geom
}

function seats(r){
  const {box,solid,shadow,actor}=r,chairs=[]
  function chair(x,z,yaw,c,person){
    const a=cos(yaw),b=sin(yaw)
    const leg=(u,v,y,w,h,d,pitch=0,roll=0)=>{
      box(steel,x+a*u+b*v,y,z-b*u+a*v,w,h,d,yaw,pitch,roll)
    }
    for(const side of [-1,1]){
      for(const s of [-1,1])leg(side*.287,.25*s,.347,.038,.69,.038,-s*.155,side*.123)
      leg(.252*side,0,.637,.043,.051,.53)
    }
    chairs.push([x,z,yaw,c])
    shadow(x,z,1.33,1.17,.29)
    if(person!==undefined){
      actor(x,z,yaw,person)
      solid(x,z,.728,.82,2.21)
    }else{
      solid(x,z,.736,.697,.745)
      solid(x-b*.38,z-a*.38,abs(a)*.659+.09,abs(b)*.659+.09,1.416)
    }
  }
  function flush(){
    const seats=new T.InstancedMesh(chairShell(),new T.MeshStandardMaterial({
      roughness:.426,side:T.DoubleSide
    }),chairs.length)
    const matrix=new T.Matrix4(),tint=new T.Color()
    chairs.forEach(([x,z,yaw,c],i)=>{
      seats.setMatrixAt(i,matrix.makeRotationY(yaw).setPosition(x,0,z))
      seats.setColorAt(i,tint.setHex(c))
    })
    seats.name='Mess · moulded chairs'
    seats.castShadow=seats.receiveShadow=true
    r.group.add(seats)
  }
  return {chair,flush}
}

const tableTop=1.19
function tables(r){
  const {box,solid,shadow,spot}=r
  const {chair,flush}=seats(r)
  function table(x,z,w,d){
    const foot=w*.365
    for(const s of [-1,1]){
      const end=x+foot*s
      box(steel,end,.573,z,.113,1.083,.119)
      box(slate,end-.061,.58,z,.017,1.035,.106)
      box(silver,end,.056,z,.12,.079,d*.84)
      box(iron,end,1.095,z,.187,.059,d*.756)
      for(const f of [-1,1]){
        box(slate,end,.019,z+f*d*.381,.114,.038,.109)
        shadow(end,z+f*d*.376,.33,.326,.39)
      }
    }
    box(steel,x,1.011,z,w*.787,.083,.073)
    box(0xbda786,x,tableTop-.077,z,w-.062,.035,d-.053)
    box(ivory,x,tableTop-.036,z,w,.072,d)
    solid(x,z,w,d,tableTop)
    shadow(x,z,w*1.46,d*1.68,.352)
  }
  // The free chair is pulled back just enough for a jump. A diner sits
  // opposite, with a notebook on the edge of the table within arm's reach.
  const guest=r.actor(-3.46,4.39,0,0)
  solid(-3.46,4.39,.73,.8,2.21)
  for(const [row,z] of [5.68,.14,-5.49].entries()){
    for(const s of [-1,1]){
      const x=s*4.39
      table(x,z,4.13,1.74)
      for(const side of [-1,1])for(const end of [-1,1]){
        const hero=row===0&&s<0&&end>0
        if(hero&&side>0){
          chair(-2.93,7.304,-1.865,yellow)
          continue
        }
        let person
        if(side<0&&end<0&&s>0&&row===1)person=4
        if(side>0&&end>0&&s>0&&row===1)person=5
        if(side>0&&end<0&&s<0&&row===2)person=3
        const xpos=hero?-3.46:x+end*1.044
        const area=hero||person!==undefined?1.29:1.17+.17*r.random()
        const twist=hero||person!==undefined?0:.14*(r.random()-.5)
        chair(xpos,z+side*area,(side>0?PI:0)+twist,yellow,person)
      }
    }
    table(9.65,z,2.92,1.66)
    for(const end of [-1,1])for(const side of [-1,1]){
      const color=(end+side+row)%3===0?yellow:0xf0ead6
      chair(9.65+end*.696,z+side*1.26,side>0?PI:0,color,row===2&&end>0&&side<0?1:undefined)
    }
  }
  for(const z of [-5.43,.14]){
    table(-10.026,z,2.875,1.671)
    for(const side of [-1,1])for(const end of [-1,1]){
      chair(-10.026+end*.698,z+side*1.237,side>0?PI:0,side<0?0xf1eee2:yellow)
    }
  }
  flush()
  spot(-2.904,7.128,'sit','Sit in the spare chair')
  spot(12.239,2.11,'stretch','Stretch on the sunny sill')
  return guest
}

// Small repeating parts share geometry and a single material per batch.
function copies(r,name,geometry,items,material,cast=true){
  const mesh=new T.InstancedMesh(geometry,material,items.length)
  const q=new T.Quaternion(),e=new T.Euler(),m=new T.Matrix4(),p=new T.Vector3(),s=new T.Vector3(),color=new T.Color()
  items.forEach(([c,x,y,z,w,h,d,yaw=0,pitch=0,roll=0],i)=>{
    q.setFromEuler(e.set(pitch,yaw,roll,'YXZ'))
    mesh.setMatrixAt(i,m.compose(p.set(x,y,z),q,s.set(w,h,d)))
    mesh.setColorAt(i,color.setHex(c))
  })
  mesh.name='Mess · '+name
  mesh.castShadow=cast
  mesh.receiveShadow=true
  r.group.add(mesh)
  return mesh
}

function notebook(r,guest){
  const book=copies(r,'borrowed space',new T.BoxGeometry(),[
    [0x284856,0,.019,0,.648,.038,.483],
    [0xfff5d8,0,.063,.004,.629,.061,.456],
    [0x185865,0,.102,0,.648,.029,.483],
    [0x528b94,-.276,.119,0,.024,.008,.482],
    [ivory,.048,.119,-.031,.247,.005,.107],
    [iron,.048,.123,-.031,.175,.004,.016],
    [0xd8a336,.242,.119,0,.028,.009,.483],
    [0xa83b3b,-.041,.139,.144,.448,.038,.038,-.082],
    [0xefd09d,.196,.139,.164,.05,.035,.035,-.082]
  ],new T.MeshStandardMaterial({roughness:.7}))
  let progress=0,near=false
  return (dt,player)=>{
    const distance=hypot(player.x+3.07,player.z-6.27)
    if(distance<3.25)near=true
    else if(distance>4.96)near=false
    progress=T.MathUtils.clamp(progress+dt*(near?1.07:-.63),0,1)
    const t=progress*progress*(3-2*progress)
    guest.userData.gesture(t)
    book.position.set(-3.65-.47*t,tableTop,5.327+.054*t)
    book.rotation.y=-.045-.217*t
  }
}

// Stamped steel thalis, toasted phulkas, rice, dal and little katoris.
// Food details stay in two small opaque instanced batches throughout the hall.
function meals(r){
  const {box,random}=r
  const round=[],pieces=[]
  function dish(c,x,y,z,d,h){
    round.push([c,x,y,z,d,h,d])
  }
  function glass(x,y,z){
    dish(slate,x,y+.017,z,.183,.032)
    dish(steel,x,y+.157,z,.193,.278)
    dish(0xf3fcf9,x,y+.293,z,.207,.03)
    dish(iron,x,y+.31,z,.166,.008)
    dish(0x7fa0b0,x,y+.315,z,.135,.004)
  }
  function thali(x,z,side){
    const y=tableTop
    box(slate,x,y+.027,z,1.075,.045,.739)
    box(silver,x,y+.054,z,1.06,.018,.728)
    for(const edge of [-1,1]){
      box(steel,x+edge*.52,y+.065,z,.034,.04,.73)
      box(steel,x,y+.064,z+edge*.349,1.042,.042,.032)
    }
    for(let i=-1;i<=1;i++){
      const X=x+.32*i,Z=z+.189*side
      dish(iron,X,y+.095,Z,.272,.073)
      dish(0xe9eeeb,X,y+.135,Z,.288,.02)
      dish([0xe99316,0xb84b27,0x88a538][i+1],X,y+.147,Z,.245,.009)
      for(let j=0;j<4;j++){
        pieces.push([i===0?0x793829:0x577931,X+.069*cos(j*1.9),y+.154,Z+.068*sin(j*1.9),.047,.017,.031,j])
      }
    }
    const X=x-.271*side,Z=z-.156*side
    dish(0xb87438,X,y+.085,Z,.365,.041)
    dish(0xeaa750,X-.035,y+.114,Z,.369,.028)
    for(let i=0;i<10;i++){
      const rad=random()*.147
      pieces.push([i%2?0xa14a21:0xc27b36,X-.035+rad*cos(i*2.4),y+.131,Z+rad*sin(i*2.4),.031+random()*.053,.012,.04,i])
    }
    const rice=x+.165*side
    pieces.push([0xfff2d8,rice,y+.083,Z,.453,.147,.331])
    for(let j=0;j<13;j++){
      const a=j*2.4,rad=random()
      pieces.push([j%5?ivory:0xe5d0b4,rice+rad*.178*cos(a),y+.17-.032*rad,Z+.112*rad*sin(a),.096,.056,.078,a])
    }
    box(0x62737d,x+.42*side,y+.079,z,.04,.022,.54)
    pieces.push([silver,x+.42*side,y+.088,z-.214*side,.119,.047,.171])
  }
  for(const [x,z,side,cupSide=side] of [[-5.107,5.48,1,-1],[3.34,-.12,1],[5.424,.377,-1],
    [10.3,-5.67,1,-1],[-5.37,-5.178,-1],[-9.75,-.13,1],[8.926,5.442,1]]){
    thali(x,z,side)
    glass(x+.744*cupSide,tableTop,z-.259*side)
  }
  for(const [x,z] of [[3.16,5.13],[3.98,-5.44],[9.89,.47],[-3.27,.22]]){
    glass(x,tableTop,z)
  }
  // A stainless-steel water jug and a slim napkin holder on shared tables.
  for(const [x,z] of [[4.97,5.62],[-4.63,.32],[8.62,-.17],[-9.1,-5.66],[4.3,-5.79]]){
    dish(0x6f838b,x,tableTop+.31,z,.41,.591)
    dish(silver,x,tableTop+.607,z,.425,.037)
    dish(iron,x,tableTop+.628,z,.384,.01)
    for(const h of [.166,.536])box(steel,x+.263,tableTop+h,z,.172,.047,.05)
    box(steel,x+.338,tableTop+.35,z,.046,.401,.051)
    box(walnut,x-.678,tableTop+.14,z,.476,.263,.207)
    box(ivory,x-.677,tableTop+.293,z,.441,.112,.143)
    box(0x8f513a,x-.672,tableTop+.209,z-.101,.303,.088,.012)
  }
  copies(r,'steel and enamel',new T.CylinderGeometry(.5,.48,1,14),round,
    new T.MeshStandardMaterial({metalness:.24,roughness:.27}))
  copies(r,'dinner',new T.IcosahedronGeometry(.5,0),pieces,new T.MeshLambertMaterial(),false)
}

// The menu belongs to the serving hatch, visible from the central aisle.
function menu(r){
  const map=painted(r,'Mess · dinner menu',768,448,g=>{
    g.fillStyle='#133c43'
    g.fillRect(0,0,768,448)
    g.lineWidth=4;g.strokeStyle='#eeac5c'
    g.strokeRect(13,13,742,422)
    g.fillStyle='#ffcf6c'
    g.font='bold 61px system-ui'
    g.fillText('Dinner',42,91)
    g.fillRect(44,112,277,4)
    g.font='500 43px system-ui'
    g.fillStyle='#fff2d5'
    for(const [n,dish] of ['Rajma','Jeera rice','Moong dal','Phulka','Kachumber'].entries()){
      g.fillText(dish,44,174+56*n)
    }
    const circle=(c,x,y,a)=>{
      g.fillStyle=c;g.beginPath();g.arc(x,y,a,0,tau);g.fill()
    }
    circle('#bcc9bd',547,227,163)
    circle('#688286',547,227,151)
    for(const [x,y,c] of [[478,152,'#b54025'],[573,139,'#ffa43c'],[652,202,'#92ad4b']]){
      circle('#f8e3bf',x,y,48)
      circle(c,x,y,42)
      for(let i=0;i<5;i++)circle('#577744',x+22*cos(i*2.45),y+19*sin(i*2.45),4.5)
    }
    circle('#fff2d5',595,277,65)
    for(let i=0;i<34;i++)circle('#dfdfc3',595+41*cos(i*2.41),278+47*sin(i*2.41),3)
    circle('#f4af4a',484,278,68)
    circle('#ffd083',500,264,67)
    for(let k=0;k<17;k++)circle('#b9732d',500+50*cos(k*1.62)*sin(k),263+52*sin(k*1.62),3+2*cos(k))
  })
  const sign=new T.Mesh(new T.PlaneGeometry(4.4,2.567),new T.MeshBasicMaterial({map}))
  sign.position.set(0,3.49,-13.36)
  sign.name='Mess · dinner menu'
  r.group.add(sign)
  r.box(walnut,0,3.49,-13.45,4.58,2.75,.15)
}

function kitchen(r){
  const {box,rod,solid,shadow,actor,sign}=r
  // Glazed warm stone piers, two service hatches, stainless pass shelves.
  box(0x926646,0,2.53,-13.91,26,5.06,.162)
  for(let row=0;row<5;row++)for(let i=0;i<16;i++){
    box([0xbd9972,0xc39c75,0xbe926b,0xcda782][(i*3+row)%4],(i-7.5)*1.625,
      .514+row*1.012,-13.792,1.614,1,.063)
  }
  box(ivory,0,5.444,-11.8,26,.885,4.37)
  box(0x646864,0,5.37,-9.577,25.4,.264,.089)
  for(const y of [5.31,5.38,5.45])box(0xa1a197,0,y,-9.522,25.4,.015,.036)
  for(const x of [-6.03,6.03]){
    box(0x475463,x,2.612,-13.65,6.48,2.52,.137)
    box(0x667784,x,2.91,-13.545,6.24,1.66,.083)
    for(let j=-3;j<=3;j++)for(const y of [2.391,2.923,3.455]){
      box(0x8a9ca1,x+j*.881,y,-13.472,.87,.517,.046)
    }
    for(const s of [-1,1]){
      box(steel,x+s*3.21,2.631,-13.403,.122,2.596,.27)
      box(silver,x,2.631+s*1.23,-13.394,6.536,.116,.29)
    }
    box(slate,x,3.421,-13.32,5.46,.52,.233)
    box(silver,x,3.14,-13.214,5.587,.108,.22)
    box(steel,x,1.447,-13.175,6.6,.153,.866)
    solid(x,-13.175,6.6,.866,1.525)
    for(const dx of [-2.02,.03,2.03]){
      const X=x+dx
      rod(iron,X,1.564,-13.13,.439,.084)
      rod(steel,X,1.873,-13.13,.417,.562)
      rod(silver,X,2.16,-13.13,.44,.061)
      rod(iron,X,2.229,-13.13,.103,.09)
      box(slate,X,1.982,-13.12,1.108,.091,.144)
    }
  }
  menu(r)
  // Low blue tray rail and sectioned bain-marie, with clear side passages.
  const z=-10.68
  box(iron,0,.138,z,19.25,.276,1.337)
  box(0x765244,0,.746,z,19.46,1.145,1.549)
  box(steel,0,1.322,z,19.7,.165,1.674)
  box(silver,0,1.392,z,19.72,.044,1.763)
  box(0x184f88,0,1.281,z+.954,19.698,.15,.426)
  box(silver,0,1.358,z+1.148,19.72,.028,.042)
  shadow(0,z,25.8,3.51,.52)
  solid(0,z+.132,19.72,2.068,1.414)
  for(let j=0;j<16;j++){
    const x=(j-7.5)*1.207
    box(j%3?0x724740:0x825140,x,.724,z+.79,1.197,.988,.031)
    box(0x3b434e,x-.591,.725,z+.817,.024,1.025,.037)
  }
  for(let i=0;i<8;i++){
    const x=(i-3.5)*1.766
    box(iron,x,1.425,z,1.491,.026,1.096)
    box([0xd48a26,0xcd9c57,0xf3d7a2,0xb44221,0xf7af22,0x86a943,0xe8ac73,0xfff3d7][i],
      x,1.463,z,1.341,.061,.977)
    for(const s of [-1,1]){
      box(silver,x+s*.714,1.445,z,.095,.192,1.132)
      box(silver,x,1.445,z+s*.538,1.422,.192,.08)
    }
    box(0x51595e,x+.473,1.564,z-.355,.075,.075,.687,0,.34)
  }
  for(const x of [-8.86,-8.02,8.02,8.86]){
    for(let i=0;i<7;i++){
      box(i%2?0x98a8b0:0xcdcfcb,x,1.444+i*.059,z,.754,.055,1.126,.007*(i%3))
    }
    solid(x,z,.752,1.12,1.826)
  }
  for(const x of [-11.23,11.23]){
    box(walnut,x,1.79,-13.612,2.23,3.58,.243)
    box(0x8f5f3f,x,1.71,-13.461,2.041,3.381,.09)
    box(0x465765,x,2.353,-13.391,.963,1.164,.061)
    box(silver,x-.746,1.485,-13.308,.075,.434,.117)
  }
  sign('Kitchen',-11.23,3.97,-13.47,2.19,.503,0,iron)
  actor(-4.78,-12.04,0,5,'stand')
  actor(6.566,-8.771,PI-.123,3,'stand')
  // A low queue belt leaves a wide path to both counters from the aisle.
  for(const x of [-9.31,-6.31,-3.31]){
    rod(slate,x,.042,-8.389,.242,.084)
    rod(silver,x,.784,-8.389,.049,1.515)
    rod(iron,x,1.47,-8.389,.086,.231)
    solid(x,-8.389,.163,.163,1.588)
    shadow(x,-8.389,.887,.861)
  }
  box(0x244b81,-6.31,1.482,-8.389,5.91,.136,.037)
}

function details(r){
  const {box,rod,shadow,sign,solid,random}=r
  const mosaic=painted(r,'Mess · inlaid piers',256,512,g=>{
    g.fillStyle='#583127'
    g.fillRect(0,0,256,512)
    const stone=['#8d492c','#ca6f49','#e2a875','#977257','#d8b38a','#562419','#3a3f41','#737a84']
    for(let i=0;i<2800;i++){
      const x=256*random(),y=512*random(),a=random()*tau,d=2+11*random()
      g.fillStyle=stone[Math.floor(random()*stone.length)]
      g.beginPath()
      for(let k=0;k<4;k++){
        const theta=a+k*1.62
        g.lineTo(x+d*cos(theta),y+1.2*d*sin(theta))
      }
      g.fill()
    }
  })
  if(mosaic){mosaic.wrapT=T.RepeatWrapping;mosaic.repeat.y=2.8}
  const columns=[[-7.34,-2.668],[6.997,2.926]]
  copies(r,'mosaic piers',new T.BoxGeometry(),columns.map(([x,z])=>[0xffffff,x,3.32,z,.921,6.64,.921]),
    new T.MeshLambertMaterial({map:mosaic}))
  for(const [x,z] of columns){
    box(walnut,x,.146,z,.98,.292,.98)
    box(0x53473d,x,.27,z,.997,.067,.997)
    solid(x,z,.978,.978,6.7)
    shadow(x,z,2.61,2.7,.65)
  }
  // Narrow folded leaves and new spears beside the windows.
  const geometry=new T.BufferGeometry()
  geometry.setAttribute('position',new T.Float32BufferAttribute([
    0,0,0, -.44,.36,.09,0,.41,.19,.44,.36,.09,
    -.49,.82,.39,0,.84,.495,.49,.82,.39,0,1,.694
  ],3))
  geometry.setIndex([0,2,1,0,3,2,1,2,4,2,5,4,2,3,5,3,6,5,4,5,7,5,6,7])
  geometry.computeVertexNormals()
  const leaves=[]
  for(const [x,z] of [[11.91,-11.78],[11.85,4.18],[11.85,-4.18],[11.85,10.47],
    [7.951,2.944],[-12.09,3.267],[-3.436,12.488],[3.442,12.488]]){
    rod(0x244965,x,.367,z,.396,.68)
    rod(0x376281,x,.706,z,.434,.105)
    rod(0x47362b,x,.765,z,.394,.017)
    for(let i=0;i<15;i++){
      const a=i*2.4,reach=(i%5)/5
      leaves.push([[0x376842,0x77a739,0x31864c,0x96ad41][i%4],x+.17*sin(a),.729,z+.17*cos(a),
        .229+.167*random(),1.43-.777*reach,.33+.536*reach,a,-.214+reach*.41])
    }
    solid(x,z,.805,.805,.76)
    shadow(x,z,1.7,1.67,.46)
  }
  copies(r,'potted greens',geometry,leaves,new T.MeshLambertMaterial({side:T.DoubleSide}))
  // Cooler taps above a recessed drip tray on the wall opposite the mural.
  box(0xb48c64,-12.907,1.085,0,.086,2.17,27.919)
  box(walnut,-12.82,2.192,0,.176,.077,27.962)
  box(0x746454,-12.846,.097,0,.16,.192,27.942)
  box(slate,-12.076,.61,7.021,1.36,1.22,5.996)
  box(steel,-12.08,1.25,7.021,1.412,.091,6.101)
  box(0x163e57,-12.467,2.176,7.021,.695,1.826,5.922)
  solid(-12.077,7.021,1.412,6.101,1.296)
  solid(-12.467,7.021,.698,5.924,3.089)
  shadow(-12.2,7.021,3.87,7.89,.49)
  for(let i=-2;i<=2;i++){
    const z=7.02+i*1.117
    box(iron,-11.79,1.303,z,.638,.039,.955)
    for(let h=-4;h<=4;h++)box(steel,-11.78,1.327,z+h*.102,.632,.017,.057)
    rod(silver,-11.994,1.977,z,.076,.346,PI/2,PI/2)
    rod(steel,-11.819,1.919,z,.068,.229)
    box(i===2?0xa93c31:0x427f9f,-11.936,2.078,z,.288,.052,.082)
    box(silver,-12.064,2.447,z,.139,.128,.398)
  }
  sign('Drinking water',-12.09,2.819,7.021,3.49,.532,PI/2,0x163e57)
  // A two-level tray trolley at the door, with an empty shelf at one end.
  const tx=7.546
  box(slate,tx,.701,12.859,5.43,1.134,1.298)
  box(0x23373e,tx,.694,12.173,5.12,.861,.128)
  box(silver,tx,1.306,12.817,5.58,.114,1.477)
  box(steel,tx,.305,12.157,5.182,.071,.234)
  for(const end of [-1,1]){
    box(steel,tx+end*.927,.686,12.151,.092,.834,.155)
    for(const side of [-1,1])rod(iron,tx+end*2.453,.134,12.84+side*.492,.113,.098,PI/2,PI/2)
    for(let j=0;j<(end>0?4:6);j++){
      box(j%2?silver:steel,tx+end*1.519,1.389+j*.061,12.763,1.121,.06,.815,.031*sin(j))
    }
    solid(tx+end*1.519,12.763,1.121,.821,end>0?1.604:1.726)
  }
  solid(tx,12.817,5.58,1.477,1.363)
  shadow(tx,12.736,7.082,2.761,.48)
  sign('Tray return',tx,2.526,13.833,3.171,.69,PI,0x164652)
  // Tea-coloured clock face over the hatch. Hands point to dinner time.
  rod(iron,-5.088,4.45,-13.62,.49,.178,0,PI/2)
  rod(ivory,-5.088,4.45,-13.513,.44,.079,0,PI/2)
  for(let j=0;j<12;j++){
    const a=j*tau/12
    box(iron,-5.088+.377*sin(a),4.45+.377*cos(a),-13.456,.027,.071,.022,0,0,-a)
  }
  box(iron,-5.159,4.355,-13.441,.042,.252,.032,0,0,-.618)
  box(iron,-5.088,4.585,-13.429,.026,.327,.02)
}

function ceiling(r){
  const {box,rod}=r
  const lights=[]
  // Red sprinkler runs, galvanised air duct and suspended baffles above
  // the window seats. Only the light strips need their own material.
  for(const z of [-7.55,-2.05,3.49,9.04]){
    rod(0x9f3631,0,6.45,z,.038,25.74,0,0,PI/2)
    for(const x of [-11.1,-5.81,.37,5.81,11.1]){
      rod(steel,x,6.34,z,.048,.245)
      rod(0xa3382e,x,6.197,z,.084,.036)
    }
  }
  for(const x of [-11.91,7.256]){
    rod(steel,x,6.111,1.61,.178,23.544,0,PI/2)
    box(0xaa402f,x-.399,6.388,1.568,.538,.102,23.8)
    for(let i=0;i<7;i++){
      const z=i*3.611-9.301
      rod(slate,x,6.111,z,.195,.056,0,PI/2)
      box(iron,x-.31,6.298,z,.049,.61,.061)
    }
  }
  for(let i=0;i<83;i++)box(0xb6b8b8,10.059,5.705,-10.021+i*.286,5.678,.19,.071)
  for(const z of [-8.073,-2.066,3.343,9.06])lights.push([0xfffae5,10.141,5.579,z,3.33,.057,.172])
  for(const x of [-10,-6,-2,2,6,10]){
    lights.push([0xfff4d9,x,4.968,-11.477,2.72,.071,.136])
    for(const z of [-7.8,2.996,9.012]){
      if(x>7)continue
      rod(ivory,x,6.452,z,.132,.446)
      lights.push([0xfffbdf,x,6.225,z,.198,.032,.192])
    }
  }
  copies(r,'warm white lights',new T.BoxGeometry(),lights,new T.MeshBasicMaterial(),false)
  const hubs=[[-7.721,6.124],[-2.71,-3.943],[2.513,6.114],[4.201,-4.611],[-9.333,-3.763]]
  const blades=new T.InstancedMesh(new T.BoxGeometry(.241,.034,1.091),
    new T.MeshLambertMaterial({color:0xfff9ec}),3*hubs.length)
  const m=new T.Matrix4()
  for(const [x,z] of hubs){
    rod(ivory,x,6.125,z,.039,1.081)
    rod(0xd8cebc,x,5.619,z,.285,.139)
    rod(ivory,x,5.529,z,.215,.062)
  }
  blades.name='Mess · ceiling fans'
  r.group.add(blades)
  return time=>{
    hubs.forEach(([x,z],i)=>{
      for(let k=0;k<3;k++){
        const angle=time*(2.13+.127*i)+i*1.97+k*tau/3
        blades.setMatrixAt(3*i+k,m.makeRotationY(angle).setPosition(x+.733*sin(angle),5.59,z+.733*cos(angle)))
      }
    })
    blades.instanceMatrix.needsUpdate=true
  }
}

export function buildDining(r){
  stone(r)
  windowWall(r)
  const guest=tables(r)
  meals(r)
  kitchen(r)
  details(r)
  const spin=ceiling(r)
  const greet=notebook(r,guest)
  return (time,dt,player)=>{greet(dt,player);spin(time)}
}
