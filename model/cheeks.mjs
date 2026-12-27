// Tabby bars and the short fur around the face. The skin and the combed
// locks share the fitted head frame, even where the atlas turns sideways.
import {Matrix4,Vector3} from 'three'
import {smooth,bell} from './coat-file.mjs'
import assert from 'node:assert/strict'

export function paintCheeks({doc,a,pos,joints,array}){
  const skin=doc.skins[0]
  const head=skin.joints.findIndex(j=>/^Head(_|$)/.test(doc.nodes[j].name))
  assert(head>=0&&doc.accessors[a.COLOR_0].normalized)
  const bind=new Matrix4().fromArray(array(skin.inverseBindMatrices),head*16)
  const point=new Vector3(),color=array(a.COLOR_0)
  const uv=array(a._PIGMENT)
  for(let i=0;i<pos.length/3;i++){
    const k=i*4
    if(joints[k]!==head)continue
    const {x,y,z}=point.fromArray(pos,i*3).applyMatrix4(bind),u=Math.abs(x)
    // His dark cap streams back between the ears. Individual bands
    // split and converge as they approach the white nape. Painting the
    // left and right arcs independently keeps a diamond out of the centre.
    if(z<.08&&y>.032){
      const height=y+.025*Math.sin(19*x-3*z)+.011*Math.sin(58*x+7*z)
      const cap=smooth(.058,.137,height)*smooth(.08,-.014,z)*smooth(.199,.118,u)
      if(cap>.001){
        const {sin,cos,min,max}=Math
        const t=smooth(.082,-.327,z)
        const along=x+.008*sin(12*z-3*y)+.005*cos(18*y+32*x)-.015*t
        const d=along*(1+.31*t)+.004*sin(53*y+38*x)-.003*sin(78*x+39*z)
        const left=bell(d+.075+.025*t,.016)+.89*bell(d+.031+.009*cos(10*z+1),.014)
        const right=bell(d-.044+.015*t,.012)+.96*bell(d-.098+.024*t,.026)
        const split=.86*bell(d-.009+.017*cos(14*z),.013)*smooth(.032,-.126,z)
        const bar=min(1,max(split,max(left,right)))
        const stipple=sin(287*x+45*y-17*z)*cos(141*x+65*y-11*z)+.57*cos(493*x-79*z)
        const base=.126+.036*sin(93*x+14*y+19*z)+.047*stipple+.046*smooth(.065,.17,u)
        const tick=max(.016,base*(1-.827*bar))*(.86+.29*sin(281*x+37*z+43*y))
        const warm=.61+.27*sin(31*y+57*x)+.069*stipple
        const dye=[tick*(1+.43*warm),tick*.924,tick*(.89-.38*warm)]
        for(let j=0;j<3;j++)color[k+j]=Math.round(color[k+j]*(1-cap)+255*cap*dye[j])
      }
    }
    if(z<-.12||y<-.24)continue
    const mask=smooth(.117,.163,u)*smooth(.244,.198,z)*smooth(-.024,.056,z)
      *smooth(.081,.04,y)*smooth(-.127,-.086,y)
    let ink=0,sand=0,shade=0,blush=0,white=0,ash=0
    const grain=Math.cos(92*y-73*z+39*x)*Math.sin(116*x+71*y-47*z)
    const wave=.004*Math.sin(48*z+18*x)+.003*Math.sin(67*x-31*z)
    // The darker sweep turns under the existing temple. A shorter,
    // broken shadow below it leaves the whisker pads white.
    const turn=smooth(.19,.078,z)
    const d=y+.024+.033*turn-.013*bell(z-.171,.033)-wave
    const bar=bell(d,.013+.006*turn)
    const shadow=bell(d+.037+.006*Math.sin(29*z),.013)*smooth(.123,.172,u)*smooth(.023,.136,z)
    const corner=bell(y-.034+.051*smooth(.211,.113,z)-wave,.013)
    const sweep=mask*(x>0?1.01:.76)
    ink+=sweep*(.93*bar+.66*shadow+.83*corner)*(.93+.19*grain)
    // Warm buff patches wrap under the dark eye stripe. The lower
    // corner on his marked-leg side reaches farther toward his nose.
    const smudge=mask*bell(d+.009,.085)*smooth(.108,.152,u)
    const edge=smudge*(.83+.14*grain)*smooth(-.112,-.065,y-.16*(z-.168))
    sand+=.257*sweep*smooth(.122,.211,u)*bell(d-.012,.053)+edge*(x>0?.83:.742)
    shade+=edge*(x>0?.31:.36)
    if(x>0){
      ink+=smudge*bell(d+.021+.0027*grain,.043)*(.168+.16*grain)
    }
    // Two broken dark bars open around the white blaze. His left
    // brow reaches farther down than the one above his right eye.
    if(y>-.037){
      const side=x>0?1:-1
      const cap=smooth(.057,.132,y)*smooth(-.12,.017,z)
      const strand=u-.022-.047*smooth(.232,.097,y)-wave+.006*side
      const inside=bell(strand,.012+.002*side)
      const outside=bell(strand-.035-.007*Math.cos(35*y+side),.008)
      ink+=cap*(.97*inside+.78*outside)*(.99+.20*grain)
      ash=.92*cap*bell(strand+.011,.048)
      sand+=cap*bell(strand-.03,.028)*.29
      const arch=bell(y-.103-.209*(u-.085)-wave,.031)*bell(u-.107,.062)
      sand+=arch*smooth(.089,.172,z)*(.32+.17*side+.083*grain)
      // The white blaze fans farther over the right eye. Follow the
      // short oblique hairs at the edge of the darker brow.
      const lower=smooth(.246,.081,y)
      const edge=.089-.32*(u-.085)+.024*smooth(.123,.062,u)+wave
      const scallop=bell(y-.159,.04)
      const split=smooth(.032+.116*lower-.031*scallop,.008+.068*lower-.015*scallop,Math.abs(x+.021*lower+wave*.74)-.003*grain)
      const bridge=smooth(-.005,.106,z)*smooth(.241,.143,y)*split*smooth(-.037,.062,y)
      ink*=1-.91*bridge
      sand*=1-.9*bridge
      white+=bridge*(.84+.09*grain)
      const brow=bell(y-edge,.034)*bell(u-.103,.073)
      white+=smooth(.063,.15,z)*(.57-.19*side)*brow*(.97+.19*grain)*smooth(-.024,.035,y)
      // Pale hairs radiate from both brows, crossing the temple in
      // irregular combs. His white forehead continues between the two
      // dark streaks as a much narrower salt-and-pepper parting.
      const temple=smooth(-.025,.090,z)*smooth(.044,.127,u)*smooth(.217,.121,u)
      const tuft=bell(y-.109-.42*(u-.121)-.007*grain,.037)
      const rootLine=x+.009+.006*Math.sin(31*z)+.004*Math.sin(33*y+13*z)
      const flecks=bell(rootLine,.018+.006*grain)*smooth(.128,.208,y)*smooth(-.041,.078,z)
      white+=temple*tuft*(.195+.136*grain)+flecks*(.41+.13*grain)
      // The two charcoal crown streaks are visible from head-on, with
      // small pale bars interrupting them as they enter the white blaze.
      const fork=bell(strand-.005*side,.007+.003*smooth(.158,.226,y))
      const rays=bell(strand-.033+.005*Math.sin(35*y+side),.009)
      const root=cap*smooth(.125+.011*grain,.177,y)*smooth(-.082,.052,z)
      ink+=root*(fork+.84*rays)*(.88+.21*grain)
      white*=1-.8*root*(fork+.72*rays)
      ink*=1-.76*flecks
    }
    if(z>.141&&y>-.065&&y<.108){
      // A soft socket shadow remains when the lid closes. Keep the
      // canthus warm and the strip below the eye a little paler.
      const rise=y-.018-.32*(u-.113)
      const orbit=Math.hypot((u-.113)/.056,rise/.032)
      const bed=smooth(.141,.175,z)
      const lid=bell(orbit-.95,.38)*(.74+.26*smooth(-.019,.031,rise))
      const fold=bell(rise-.029+.004*grain,.012)*bell(u-.118,.056)
      const wing=smooth(.183,.153,z)*bell(y-.036-.36*(z-.174),.009)
      shade+=bed*(.386*lid+.077*fold)+.32*wing*smooth(.123,.167,u)
      // At the outer canthus a broken charcoal stripe continues
      // towards the temple, with a short pale ledge just below it.
      const outer=smooth(.136,.164,u)*smooth(.226,.18,u)
      const corner=bell(y-.042+.16*(u-.164)+.002*grain,.0077)*smooth(.14,.19,z)
      ink+=.69*outer*corner
      white+=.22*outer*bell(y-.023+.22*(u-.164),.010)
      // Soften the little peach point at the inner corner. Keep the
      // coat between the tear duct and the white bridge clean.
      const tear=bell(u-.061,.014)*bell(y+.005,.014)
      blush+=.338*tear
      white+=.42*bell(u-.057,.031)*bell(y+.034,.025)*bed
      white+=.26*bell(u-.127,.038)*bell(rise+.047,.012)*bed
    }
    if(y<-.071&&z>.22){
      // Follow the physical split in the pads. The colour softens
      // towards each lip corner and wraps round the moving chin.
      const f=Math.min(1,u/.066)
      const seam=-.174-.008*Math.sin(.888*f*Math.PI)-.003*f
      const mouth=bell(y-seam,.007)*smooth(.083,.011,u)
      const cleft=bell(u,.009)*bell(y+.163,.018)
      const chin=bell(y+.191,.014)*bell(u,.062)
      const roll=bell(y+.177-.21*(u-.078),.015)*bell(u-.091,.041)
      const nose=bell(u,.044)*bell(y+.128,.027)
      const bed=smooth(.221,.293,z)
      const lipShade=bell(y+.185-.106*u,.015)*bell(u,.075)
      shade+=bed*(.43*mouth+.50*cleft+.31*chin+.54*nose+.26*roll+.24*lipShade)
      blush+=bed*(.35*cleft+.24*mouth+.56*nose+.14*chin)
    }
    white=Math.min(.93,white)
    if(!(ink+sand+shade+blush+white+ash))continue
    const dark=Math.max(.045,1-.92*ink)*Math.max(.093,1-shade)
    // Silver guard hairs interrupt the warm tabby bands at the crown.
    const grey=(.23*color[k]+.77*color[k+2])*ash
    const tone=(channel,cream)=>((channel*(1-ash)+grey)*(1-white)+cream*white)*dark
    color[k]=Math.round(tone(color[k],228)*(1-.24*sand))
    color[k+1]=Math.round(tone(color[k+1],218)*(1-.45*sand)*(1-.34*blush))
    color[k+2]=Math.round(tone(color[k+2],207)*(1-.58*sand)*(1-.26*blush))
    // Retain the original short strokes. Let the local pigment
    // carry the colour where the atlas would wash out a thin mark.
    const w=3*i+2
    uv[w]*=1-.81*Math.min(1,ink+.43*sand+shade+white+.52*ash)*smooth(.036,.38,uv[w])
  }
}
