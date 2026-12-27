import {facePoint,socketDepth as depth,opening,cornea,landmarks,sculptEye,closeEye} from './skull.js'
import * as T from 'three'
import {exposeSun} from './coat-light.js'
import {sculptNose} from './nose.js'
import {whiskerFans} from './whiskers.js'
import {secondaryRig,washDuration,stretchAt,rollAngle} from './articulation.js'
import {articulationAt} from './temperament.js'
import {tailDrive} from './tail-drive.js'
import {wetRadius,restingRadius,tipSweep,plumeTuft,drapeAt} from './tail-profile.js'
import {sitMotion} from './sit.js'
import {rollSupport} from './grounding.js'
import {perchRest} from './perch-rest.js'
import {seatedWash} from './grooming.js'
import {sideWashPose} from './side-wash-pose.js'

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

// Base colour, guard hairs, tabby stripes, bib, iris, inner ear.
const coats = [
  [0x8c7768, 0xbca48c, 0x3c3430, 0xfbf9f5, 0xb6c082, 0xedaaa0],
  [0x8792a5, 0xafbdd1, 0x404860, 0xfff9ed, 0xffce54, 0xf499a6],
  [0x383442, 0x494455, 0x261f30, 0xfff8ea, 0x9ade88, 0xce7e8b],
  [0xffe2b9, 0xffefdd, 0xd59a63, 0xfffcf2, 0x69c7f4, 0xff94a2],
  [0x53565b, 0x858689, 0x19191d, 0xb7b5ad, 0xb1ca67, 0xbc8387],
  [0xe8cab0, 0xf9e7d1, 0x613e3c, 0xfff6e9, 0x7dc8ff, 0xd88698],
  // Visiting cats have their own coats, distinct from both the five
  // permanent residents and the white blaze seen by the local player.
  [0x222128, 0x322e34, 0x17151a, 0x403e42, 0xffcb60, 0xb56f74],
  [0xe2934e, 0xffb96d, 0xa2481e, 0xffdea4, 0xa5c36b, 0xfaa487],
  [0x6a554f, 0x948076, 0x272229, 0xe5cfb9, 0x83bee6, 0xb27072],
  [0xb9bcc1, 0xd3d0c5, 0x686673, 0xf9f1d9, 0xbeca77, 0xe58c85],
  [0x9a5429, 0xb56939, 0x553225, 0xefd2a4, 0xd7ac61, 0xdf8c7d],
  [0x56606b, 0x697780, 0x272936, 0x9a9eae, 0xc5dc70, 0xad7875]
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
function coatShader(shader, gaze, whiskerFloor) {
  shader.uniforms.felineGaze={value:gaze}
  shader.uniforms.whiskerFloor={value:whiskerFloor}
  shader.uniforms.coatGrain={value:grain}
  // Both rigs share the cornea. Only the campus cats draw the entire
  // coat here. Hummer's separate groom already measures its own clearance.
  const optic=`centroid varying vec3 vOptic;
    #ifndef HUMMER_EYES
      centroid varying float vPadHeight;
    #endif
  `
  shader.vertexShader = optic+'attribute float surface; uniform vec3 whiskerFloor; centroid varying float vSurface; centroid varying vec3 vRest; centroid varying vec3 vPigment;\n' +
    shader.vertexShader
      // Only the tongue needs all four controls. Skip unused bone fetches.
      .replace('#include <skinbase_vertex>', `
        #ifdef USE_SKINNING
          mat4 boneMatX = getBoneMatrix(skinIndex.x);
          mat4 boneMatY = skinWeight.y > 0. ? getBoneMatrix(skinIndex.y) : boneMatX;
          mat4 boneMatZ = skinWeight.z > 0. ? getBoneMatrix(skinIndex.z) : boneMatX;
          mat4 boneMatW = skinWeight.w > 0. ? getBoneMatrix(skinIndex.w) : boneMatX;
        #endif`)
      .replace('#include <color_vertex>', '#include <color_vertex>\n vSurface = surface; vRest = position; vPigment = color.rgb;')
      .replace('#include <skinning_vertex>', `#include <skinning_vertex>
        vOptic=vec3(0.,0.,1.);
        if(surface < -2.5){
          mat4 frame=modelViewMatrix*bindMatrixInverse*boneMatX;
          vec3 ray=normalize(-(modelViewMatrix*vec4(transformed,1.)).xyz);
          // Strip the lid scale out of the viewing basis during a blink.
          vOptic=vec3(dot(ray,normalize(frame[0].xyz)),dot(ray,normalize(frame[1].xyz)),dot(ray,normalize(frame[2].xyz)));
        }
        #ifndef HUMMER_EYES
          // Leg and plume rings each start at their own bone's origin.
          // Join their coordinates before interpolating the grain.
          float link=skinIndex.x+skinWeight.y;
          if(abs(surface-1.)<.001)vRest.y+=.15*link;
          if(abs(surface-1.22)<.001)vRest.z+=.091*link;
          vPadHeight=dot(whiskerFloor,vec3(transformed.xy,1.));
        #endif
        // Soft contact sweeps the whisker tips back along the floor.
        if(abs(surface-1.16)<.001 || abs(surface-.94)<.001){
          float d=.004-dot(whiskerFloor,vec3(transformed.xy,1.));
          float bend=.5*(d+sqrt(d*d+.00025));
          transformed.xy+=whiskerFloor.xy*bend;
          transformed.z-=.78*bend;
        }`)
  exposeSun(shader)
  shader.fragmentShader = optic+'centroid varying float vSurface; centroid varying vec3 vRest; centroid varying vec3 vPigment; uniform sampler2D coatGrain; uniform vec4 felineGaze;\n' + shader.fragmentShader
    .replace('#include <color_fragment>', `
      // Centroid interpolation keeps narrow whiskers and eyelid triangles
      // inside their covered samples on a multisampled HDR target.
      float coatSurface=clamp(vSurface,-4.,1.4);
      diffuseColor.rgb*=clamp(vPigment,vec3(0.),vec3(1.));
      if(any(isnan(diffuseColor.rgb))) diffuseColor.rgb=vec3(.45);
      // Short hairs on the folds travel with the skin. Keep the wet
      // edge clear, so a slit of light survives in the last blink frame.
      if(coatSurface>.027 && coatSurface<.038){
        vec2 fold=vec2(vRest.x-.26*vRest.y,vRest.y+.17*vRest.x);
        float guard=texture2D(coatGrain,fold*vec2(4.5,2.55)).r;
        float under=texture2D(coatGrain,fold*vec2(2.52,.84)).r;
        diffuseColor.rgb*=1.+.469*(guard-.5)+.182*(under-.5);
      }
      if(coatSurface > .055 && coatSurface < .065){
        vec2 tissue = vec2(vRest.x, vRest.y-.49*vRest.z);
        float pores = texture2D(coatGrain,tissue*4.3).r;
        float speckle = texture2D(coatGrain,tissue*1.83).r;
        diffuseColor.rgb *= .855+.214*pores+.079*speckle;
        diffuseColor.rgb *= 1.-.19*exp(-pow(abs(vRest.x)*339.,2.)) * (1.-smoothstep(-.14,-.109,vRest.y));
      }
      if(coatSurface > .18 && coatSurface < .20){
        vec2 threads=vec2(vRest.x+.62*vRest.z, vRest.y-.39*vRest.z);
        float weave=texture2D(coatGrain,threads*vec2(5.,3.)).r;
        diffuseColor.rgb *= .839+.306*weave;
      }
      #ifdef HUMMER_EYES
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
      }
      #else
      // Short nap under longer locks. Both scales filter into the same
      // grain mip chain, keeping the marks attached to the moving coat.
      float loft=0.;
      if(coatSurface>.4 && abs(coatSurface-1.16)>.001){
        vec3 p=vec3(abs(vRest.x),vRest.yz);
        vec2 flow=vec2(p.y-.39*p.z+.42*p.x,.38*p.z+.12*p.x);
        if(coatSurface<.63)
          flow=vec2(vRest.x-.33*p.z,.325*p.y+.124*p.z);
        if(coatSurface>.73 && coatSurface<.9){
          vec2 brow=vec2(p.x-.19*p.y*smoothstep(.0,.098,p.x),.29*p.y+.121*p.z);
          vec2 cheek=vec2(p.y+.34*p.x-.29*p.z,.36*p.x-.177*p.z);
          flow=mix(brow,cheek,smoothstep(.062,.158,p.x-.32*p.y));
        }
        if(abs(coatSurface-1.)<.001)
          flow=vec2(.094*atan(max(p.x,.0001),p.z),.239*p.y+.19*p.z);
        if(coatSurface>1.2)flow=vec2(vRest.x+.64*p.y-.23*p.z,.23*p.z);
        flow.x+=.003*sin(24.*p.y+35.*p.z)+.002*sin(61.*vRest.x+51.*p.z);
        float locks=texture2D(coatGrain,.763*flow).r-.5;
        float hairs=texture2D(coatGrain,3.62*flow).r-.5;
        loft=.256*locks+.447*hairs;
        diffuseColor.rgb*=1.+loft*(1.-.35*smoothstep(.35,.92,diffuseColor.r));
      }
      #endif`)
    .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n normal *= faceDirection; if(!(dot(normal,normal)>.001)) normal=vec3(0.,0.,1.);')
    .replace('#include <opaque_fragment>', `
      vec3 eye = vViewPosition*inversesqrt(max(1.e-8,dot(vViewPosition,vViewPosition)));
      float grazing = clamp(1. - abs(dot(eye,normal)),0.,1.);
      #ifdef HUMMER_EYES
        float fur = max(0.,coatSurface);
        outgoingLight += fur * grazing * grazing * mix(vec3(.24,.29,.34),vec3(1.,.91,.81),coatSun) *
                       (.056 + .16 * sqrt(max(vec3(0.),diffuseColor.rgb)));
      #else
        // Follow the player's sky, reflected stone and low backlight.
        // Scatter at the fibre tips, never across the broad face of the coat.
        if(coatSurface>.4){
          vec3 sun=vec3(.93,.73,.51);
          #if NUM_DIR_LIGHTS > 0
            float back=max(0.,dot(-eye,directionalLights[0].direction));
            sun+=vec3(1.,.65,.33)*2.3*back*back;
          #endif
          vec3 sky=mix(vec3(.19,.235,.28),sun,coatSun);
          float silk=grazing*grazing*(.62+.38*grazing);
          outgoingLight+=silk*sky*(.102+.28*loft)*(.37+sqrt(diffuseColor.rgb));
          outgoingLight+=mix(vec3(.038,.044,.052),vec3(.063,.047,.04),coatSun)*diffuseColor.rgb;
          outgoingLight=mix(outgoingLight,diffuseColor.rgb*mix(vec3(.62,.663,.705),vec3(.92,.874,.83),coatSun),.155);
          outgoingLight*=.45+.55*smoothstep(-.003,.092,vPadHeight);
        }
      #endif
      if(coatSurface > .055 && coatSurface < .065){
        vec3 ref = reflect(-eye,normal);
        float highlight = max(0.,dot(ref,normalize(vec3(-.136,.65,1.))));
        float glisten=texture2D(coatGrain,vRest.xy*3.58).r;
        outgoingLight+=vec3(.107,.083,.06)*pow(highlight,15.)*glisten*(.28+.72*coatSun);
      }
      #ifdef HUMMER_EYES
        // A whisker reflects along its full circumference. A single
        // dark tube face must not read as a break in a one-pixel shaft.
        if(abs(coatSurface-.94)<.001)
          outgoingLight=mix(outgoingLight,diffuseColor.rgb*(.366+.54*coatSun),.69);
      #endif
      if(coatSurface < -2.5){
          float side = coatSurface < -3.5 ? -1. : 1.;
          vec2 st = vRest.xy + vec2(side*felineGaze.z,.001) - felineGaze.xy;
          // Refract toward a recessed iris. Subtract the head-on ray so
          // the fitted gaze stays registered to the lids in portrait.
          vec3 sight=normalize(vOptic);
          vec3 axisN=normalize(vec3(.325*side,.063,1.));
          vec3 surfaceN=normalize(vec3(vRest.xy*vec2(13.64,14.1),0.)+axisN);
          vec3 lensRay=refract(-sight,surfaceN,.748);
          vec3 primary=refract(vec3(0.,0.,-1.),surfaceN,.748);
          vec3 trace=lensRay/max(.48,-dot(lensRay,axisN))-primary/max(.48,-dot(primary,axisN));
          float depth=max(.0045,.0138-3.18*dot(vRest.xy,vRest.xy));
          st+=depth*trace.xy;
          float r = length(st * vec2(21.1,22.75));
          float a = r>1.e-5?atan(st.y,st.x):0.;
          // The iris moves behind the cornea. Keep the pupil edge smooth
          // as its fibres contract into the collarette in dim light.
          float aperture=felineGaze.w;
          float dusk=smoothstep(.016,.034,aperture);
          vec2 axis=abs(st+vec2(0.,.001))/vec2(min(.033,.008+.738*aperture),.028+.005*dusk);
          float pupil=mix(axis.x+axis.y*axis.y,length(axis),.667+.333*dusk);
          float soft=max(.062,.65*fwidth(pupil));
          // Fibres run outward from the contracting iris. A broken warm
          // ring wraps the pupil and light collects under the lower rim.
          vec2 fibre=vec2(a*.31831,r*.068);
          float strands=texture2D(coatGrain,fibre*.5).r;
          float ray=texture2D(coatGrain,fibre+vec2(.008*strands,.021*pupil)).r;
          float fold=1.-smoothstep(1.03+.09*strands,1.21+.15*strands,pupil+.27*(.5-ray));
          float sunArc=smoothstep(.003,.031,-st.y+.29*st.x);
          vec3 field=outgoingLight*vec3(.601,.630,.496)*(.31+.84*ray+.532*strands);
          field=mix(field,vec3(.224,.166,.072),(.14+.36*ray)*fold);
          field+=vec3(.099,.069,.022)*sunArc*(.11+strands)*smoothstep(.38,.718,r);
          field*=.52+.48*smoothstep(.97,1.19,pupil);
          field=mix(field,vec3(.008,.008,.009),smoothstep(.685,.974,r+.04*(strands-.5)));
          field*=1.-.57*smoothstep(-.003,.022,vRest.y+.15*abs(vRest.x));
          field=mix(vec3(.0017,.0027,.0042)+vec3(.001,.0018,.004)*dusk,field*(1.-.56*dusk),smoothstep(1.-soft,1.+soft,pupil));

          // Both corners sit in shadow, even as the pupil dilates.
          float lid=.34*smoothstep(.025,.048,abs(vRest.x));
          field*=1.-lid;
          // The cornea reflects a broad skylight. Keep the catchlight
          // on the glass while the pupil looks around beneath it.
          vec3 dome=normalize(normal+vec3(vRest.xy*vec2(7.,6.2)-vec2(.29*side,.05),.155));
          vec3 reflected=reflect(-eye,dome);
          float glass=1.-smoothstep(.72,1.11,length((vRest.xy+vec2(side*.004,-.004))*vec2(20.6,24.)));
          float sky=smoothstep(.064,.77,reflected.y);
          vec2 windowRay=reflected.xy-vec2(-.212,.525);
          vec2 q=vec2(windowRay.x+.17*windowRay.y,windowRay.y-.16*windowRay.x);
          float pane=exp(-dot(q,q)*6.4);
          float aa=clamp(fwidth(q.x)+fwidth(q.y),.012,.46);
          // A narrow mullion and a quiet secondary return break up
          // the specular shape without turning it into a pair of dots.
          float border=max(abs(q.x)-.112,abs(q.y)-.064);
          float glint=(1.-smoothstep(-.51*aa,.59*aa,border))
            *(.16+.84*smoothstep(.008,.019+.41*aa,abs(q.x-.049)));
          glint*=min(1.,.153/aa);
          vec2 bead=(q-vec2(.221,.072))*vec2(16.5,21.);
          glint+=.247*exp(-dot(bead,bead));
          float light=glass*(.54+.46*coatSun)*(1.-.32*dusk)*smoothstep(.02,.59,reflected.z);
          float fresnel=1.-abs(dot(dome,eye));
          float sheen=fresnel*fresnel*smoothstep(-.32,.49,reflected.y)*glass;
          field+=vec3(.011,.019,.031)*(sky+.63*pane)*light+vec3(.074,.11,.149)*sheen;
          // At a shallow angle the dark pupil rolls under the far lip.
          // A reflected ribbon of sky stays on the exposed glass.
          float outer=smoothstep(.27,.87,abs(sight.x));
          vec2 ribbon=(reflected.xy-vec2(-.864*side,.326))*vec2(8.8,14.1);
          float skylight=exp(-dot(ribbon,ribbon))*smoothstep(-.45,.43,reflected.z);
          float roll=smoothstep(.64,1.,abs(sight.x));
          float horizon=smoothstep(-.02,.02,vRest.y+.27*side*vRest.x);
          float rim=1.-smoothstep(-.042,.008,side*vRest.x);
          float film=outer*glass*(.042*sky+.46*skylight+.44*roll*rim*(.19+.81*horizon));
          field+=vec3(.43,.57,.69)*film*(.53+.47*coatSun);
          outgoingLight=field+vec3(.542,.594,.623)*glint*light;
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

function sculpt(hero,gaze,whiskerFloor) {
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
    const first=surfaces.length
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
    return first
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
    if(hero)coatMaterial.defines={...coatMaterial.defines,HUMMER_EYES:1}
    coatMaterial.onBeforeCompile=shader=>coatShader(shader,gaze,whiskerFloor)
    const mesh = new T.SkinnedMesh(geo,coatMaterial)
    mesh.userData.parts=parts
    mesh.name = hero ? 'Hummer' : 'Campus cat'
    for (const b of bones) if (!b.parent) mesh.add(b)
    // The bind pose is identity. Each vertex above is local to its own joint.
    mesh.bind(new T.Skeleton(bones))
    mesh.boundingSphere = new T.Sphere(new V(0,.83,-.63),2.6)
    mesh.castShadow = true
    mesh.receiveShadow = true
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
  coil:   [.574,-.48,    .722,.39,    .997,.735,   .083,.489,       0,-.498,  -.105,.335,0,.014],
  load:   [.491,-.459,   .659,.377,   .941,.739,   .069,.49,        0,-.493,  -.164,.372,0,.019],
  lift:   [.718,-.481,   .999,.402,  1.207,.755,   .339,.639,    .019,-.689,  -.197,.713,.148,.014],
  push:   [.699,-.504,  1.078,.377,  1.307,.738,   .529,.752,   -.077,-.809,  -.229,.811,1.23,.009],
  extend: [.757,-.558,  1.071,.401,  1.281,.764,   .805,.742,    .204,-1.183, -.067,.733,2.01,.009],
  apex:   [.9,-.565,    1.01,.416,   1.292,.765,   .983,.992,    .343,-1.058,  .052,.191,1.732,.012],
  brace:  [.892,-.524,   .693,.421,   .9,.79,      .075,.845,    .303,-.671,   .214,.182,.69,.036],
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
function aerialPose(p,phase,u,vy,origin,entry) {
  const k=poses
  switch(phase) {
    case 'gather':
      // A tap releases from the first crouch. A longer hold sinks
      // onto the hocks, then drives the chest up before toe-off.
      if(u<.6)poseBetween(p,k.stand,k.coil,u/.6)
      else if(u<.84)poseBetween(p,k.coil,k.load,(u-.6)/.24)
      else poseBetween(p,k.load,k.lift,(u-.84)/.16)
      return smooth(u*2.6)
    case 'rise':
      // The shoulders lead while both hocks drive back. Unfold the
      // wrists below his chin and bring the spine level by the apex.
      if(u<.16)poseBetween(p,origin==='gather'?entry:k.lift,k.push,u/.16)
      else if(u<.55)poseBetween(p,k.push,k.extend,(u-.16)/.39)
      else {
        poseBetween(p,k.extend,k.apex,(u-.55)/.45)
        // Lift the wrists before reaching out over a high lip.
        p[7]=mix(k.extend[7],k.apex[7],smooth((u-.85)/.15))
      }
      break
    case 'reach': poseBetween(p,origin==='rise'||origin==='fall'?entry:k.apex,k.hang,u); break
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
      if(origin==='rise'){
        // The forepaws reach down as the hind feet fold under the rump.
        if(u<.65)poseBetween(p,entry,k.brace,u/.65)
        else poseBetween(p,k.brace,k.touch,(u-.65)/.29)
      }else if(u>.81) poseBetween(p,k.fall,k.touch,(u-.81)/.19)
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

// A landing allows the waist to overhang a cushion. For a rested pose,
// move the body inside its usable top, leaving the motor where it landed.
function chairSupport(ground,p) {
  if(!ground?.indoor||!ground.near||p.y<=0)return
  const local=ground.near(p.x,p.z)
  for(const b of local) {
    if(b.occupied||abs(b.h-p.y)>.012||p.x<b.left-.16||p.x>b.right+.16||p.z<b.front-.16||p.z>b.back+.16)continue
    let {left,right,front,back}=b
    const w=right-left,d=back-front
    if(max(w,d)>1.75||max(w,d)<.54||min(w,d)<.11)continue
    for(const a of local) {
      if(a.h<=p.y+.035||a.left>=right||a.right<=left||a.front>=back||a.back<=front)continue
      if(a.front>=p.z)back=a.front
      else if(a.back<=p.z)front=a.back
      else if(a.left>=p.x)right=a.left
      else if(a.right<=p.x)left=a.right
    }
    if(min(right-left,back-front)<.11)continue
    // The red lecture chair has a curved, rearward-leaning crown.
    // Only its central arc reaches the flat top of the collision box.
    if(abs(w-.91)<.001&&abs(d-.145)<.001)
      return {left:b.x-.163,right:b.x+.163,front:b.z+.003,back:b.z+.059}
    const x=min(.081,(right-left)*.23),z=min(.081,(back-front)*.23)
    return {left:left+x,right:right-x,front:front+z,back:back-z}
  }
}

// Optional pose.aim is a point relative to the cat's root. pose.feet supplies
// signed ground heights in the order front left, front right, rear left, rear
// right. The returned feet array exposes live sample points in that same order.
export function createCat(variant=0) {
  const hero = variant===0, root = new T.Group()
  root.name = 'Cat'
  const gaze=new T.Vector4(0,0,.007,.018)
  const whiskerFloor=new V(0,1,0)
  const api=sculpt(hero,gaze,whiskerFloor)
  const {part,joint,vert,bridge,ring,skin,oval,line,ribbon,finish,setFur,tailFaces} = api
  const [coat,side,stripe,cream,iris,pink] = coats[variant] || coats[0]
  const ink=0x231c20
  const torso=joint('Spine'), neck=joint('Ruff'), head=joint('Head'), jaw=joint('Jaw',head)
  const ears=[], eyes=[], lids=[], limbs=[], ties=[], vibrissae=[]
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
    [-.126,-.005,.231,.292],[.003,.004,.233,.304],[.135,.015,.218,.280],
    [.302,.015,.19,.252],[.481,-.003,.2,.271],[.637,-.026,.227,.294],
    [.779,-.033,.228,.308],[.929,-.021,.225,.31],[1.041,-.008,.199,.277],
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
    [-.103,.201,.19,.19],[.014,.195,.219,.19],[.102,.202,.217,.183],
    [.176,.174,.196,.175],[.236,.147,.138,.132],[.279,.041,.033,.038],[.281,.004,.008,.006]]
  skin(neck,(a,t)=>{
    const [y,w,back,front]=loft(ruff,t),c=cos(a)
    return new V(w*sin(a),y,c*(c>0?front:back))
  },(a,t)=>{
    if(hero)return tone(cream,.887-.062*cos(a))
    const c=tint(side,coat,.52*smooth(t*2.8)+.28*(1-cos(a)))
    return c.multiplyScalar(.82+.13*cos(a)-.14*smooth((t-.47)*4))
  },hero?42:14,hero?29:9,.591)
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
    tabby.lerp(color(stripe),clamp(.98*brow*smooth((y-.035)/.074)+.9*cheekStroke+.43*back+.197*crown))
    if (!hero) {
      marked=smooth((y+.073+min(.115,.46*x))/.075) * smooth((x-.025+max(0,y-.058))/.057)
      if(variant===5||variant===8) tabby.lerp(color(stripe),smooth((f-.237)*2)*smooth((.209-y)*7))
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
    // to the canal, and white tufts sweep across the rose-coloured cup.
    const ear=joint('Ear',head)
    ears.push(ear)
    const contour=[
      [-.056,-.027],[.017,-.056],[.056,-.041],[.09,-.004],[.113,.049],
      [.128,.129],[.139,.204],[.137,.267],[.124,.291],[.101,.288],
      [.052,.263],[-.004,.211],[-.052,.147],[-.086,.078],[-.095,.036],
      [-.083,.001],[-.056,-.027]
    ]
    // The outside wall begins behind the cheek. The auricular pocket
    // rolls underneath it and the highest corner is soft and asymmetric.
    if(hero){
      contour[2]=[.071,-.043]
      contour[3]=[.081,-.043]
      contour[4]=[.109,.004]
      contour[5]=[.122,.079]
      contour[6]=[.136,.188]
      contour[7]=[.14,.261]
      contour[8]=[sign<0?.135:.12,.295]
      contour[9]=[.095,.291]
      contour[10]=[.045,.265]
      contour[11]=[-.009,.214]
    }
    const rim=[
      [.001,-.097,0x513f33],[.405,-.092,0x745838],[.685,-.067,0x8b7255],
      [.882,-.034,0x997d63],[.971,-.008,0x96765e],[1,.016,0xba9577],
      [.973,.029,0xe3bea6],[.929,.038,0xd79f8f],[.867,.037,0xc67f7a],
      [.816,.025,0xd88782],[.775,.013,0xed9894],[.696,-.003,0xf69f99],
      [.575,-.02,0xe18a85],[.443,-.035,0xb06468],[.29,-.046,0x884554],
      [.176,-.055,0x6d3447],[.002,-.056,0x632e3f]
    ]
    function earPoint(a,r,d) {
      const [x0,y0]=loft(contour,a/tau)
      const x=mix(.023,x0,r),y=mix(.093,y0,r)+.009*smooth((y0-.13)*8)*smooth((r-.1)*2)
      const base=.049-.186*y-.068*x-.052*smooth((.13-y)/.15)
      if(!hero)return new V(sign*x,y,d+base)
      // The scapha opens toward the gaze. Its sides are a rolled
      // rim, broad at the root and thinning to a soft point.
      const fold=smooth((y-.095)/.204),open=smooth((y+.013)/.19)
      // The broad surface between the helical folds opens just above
      // the forehead. Fullness here changes the cup, not the ear span.
      const width=smooth((y+.008)/.133)
      const fan=x+.019*fold+.33*(x-.04)*width*(1-.81*fold)
        -.014*width*(1-fold)*smooth((x-.04)/.096)
        -.006*width*fold*smooth((.129-x)/.072)
      const rise=y+.008*fold-.001*sign*open+.0067*width*(1-fold)
        -.034*smooth((x-.065)/.061)*width*(1-fold)
      const angle=(.493+.023*sign)*open
      const lip=smooth((r-.72)/.18)
      const curl=.009*lip*smooth((x-.057)/.066)*open*(1-fold)
      const ridge=.014*exp(-sq((y+.69*x-.147)/.016))*smooth((x+.018)/.076)*(1-lip)
      // The small pouch on the outer margin folds back into the
      // temple. Its upper lip catches the sky above the shaded seam.
      const groove=y-.078-.41*(x-.101)
      const pocket=smooth((x-.052)/.065)*smooth((r-.34)/.45)
        *(.014*exp(-sq((groove+.016)/.022))-.014*exp(-sq((groove-.012)/.018)))
      const depth=d*(.88-.465*fold)+base+.031*fold+curl+.65*ridge+pocket
      // Turn about the tip so its contact with the ground in a roll
      // stays in step with the pinna pivot.
      const pivot=.134*fold
      const outer=smooth((x-.070)/.063)
      const round=outer*(.018*exp(-sq((y-.205)/.058))-.005*exp(-sq((y-.115)/.087)))
      return new V(sign*(pivot+(fan-pivot)*cos(angle)-(depth-.034)*sin(angle)+round),rise,
        .034+(depth-.034)*cos(angle)+(fan-pivot)*sin(angle))
    }
    function pinnaDye(a,j,p,c) {
      const grain=.046*cos(11*a+4*p.y)+.026*sin(23*a+6*p.x)
      const dye=tone(c,.774+.143*cos(3*a)+grain+.249*smooth(p.y*4.6))
      if(j<5){
        const flow=sign*p.x-.36*p.y+.18*p.z
        dye.lerp(color(0x665041),.23*smooth((.22-p.y)/.16))
        return dye.multiplyScalar(.86+.127*cos(131*flow+6*p.y)+.084*sin(207*flow-14*p.y)-grain*.6)
      }
      // Thin cartilage catches warm light above the hollow. The
      // darker roots of the inner fringe soften the roll by the brow.
      const hollow=smooth((j-5)/5)
      const glint=exp(-sq((a-2.84-.076*sin(j))/.44)-sq((j-9.3)/2.19))
      const blush=exp(-sq((a-2.24)/.37)-sq((j-11.7)/1.86))
      const shadow=smooth((a-3.43)/.56)*smooth((5.53-a)/.41)
      const down=smooth((a-.95)/.41)*smooth((2.47-a)/.57)*smooth((.14-p.y)/.079)
      const fold=exp(-sq((a-2.04-.038*(j-7))/.15)-sq((j-8)/3.8))
      dye.lerp(color(0xf89473),.86*glint+.33*blush)
      dye.lerp(color(0x75513b),down*.69)
      dye.multiplyScalar(1-.264*fold)
      dye.lerp(color(0x713940),shadow*(.49+.18*hollow))
      dye.lerp(color(0x75503d),.54*smooth((.153-p.y)/.137)*(1-hollow))
      // Follow the existing folded rows from the pale lip into the
      // shadow of the helix. The smaller fold above the pouch runs
      // obliquely across them and fades into the warm inner cartilage.
      const roll=smooth((a-1.68)/.49)*smooth((3.91-a)/.68)
      const seam=j-8.61-.79*sin(a*5.7)-.32*sin(a*11+.8*sign)
      const pearl=roll*exp(-sq((seam+2.53)/1.17))
      const crease=roll*exp(-sq(seam/1.25))
      const pocket=exp(-sq((a-2.1-.073*(j-8.4))/.119)-sq((j-10.5)/3.5))
      const foldLight=exp(-sq((a-2.27-.059*(j-8.4))/.098)-sq((j-10.8)/2.85))
      const ridge=roll*exp(-sq((seam-2.26)/1.29))
      dye.lerp(color(0xffac85),.45*foldLight+.31*ridge)
      dye.lerp(color(0xffebd5),.46*pearl)
      dye.lerp(color(0x6e2634),.58*crease+.66*pocket)
      return dye.multiplyScalar(1+.51*glint+.16*blush+.069*sin(7*a+.84*j)+.046*cos(15*a-1.14*j))
    }
    let last
    const n=hero?80:16
    const cups=hero?rim.map(([r,d])=>ring(n,a=>earPoint(a,r,d))):null
    const tangent=new V(),across=new V()
    for(let j=0;j<rim.length;j+=hero?1:2) {
      const [r,d,c]=rim[j]
      const row=ring(n,(a,i)=>{
        const p=hero?cups[j][i]:earPoint(a,r,d)
        const outer=new V(p.x-.023*sign,p.y-.093,0).normalize()
        const angle=j<5?-1:j<7?-.1:1
        const normal=outer.multiplyScalar(j<7?.67:j<10?.14:-.46).add(new V(0,.04,angle)).normalize()
        if(hero){
          tangent.subVectors(cups[j][(i+1)%n],cups[j][(i+n-1)%n])
          across.subVectors(cups[min(j+1,rim.length-1)][i],cups[max(0,j-1)][i])
          normal.lerp(tangent.cross(across).normalize().multiplyScalar(sign),.78).normalize()
        }
        const base=hero?c:j<6?coat:j<9?tint(coat,c,.37):tint(c,pink,.24)
        const pigment=pinnaDye(a,j,p,base)
        // Keep the whole pinna below the .55 body-grain branch. The ear
        // shader blends its own grain over the rim using the .45–.54 span.
        return vert(ear,p,normal,pigment,hero&&j<6?.54:.45)
      })
      if(last) bridge(last,row)
      last=row
    }
    if(hero) {
      const fold=(a,j,width)=>[...earPoint(a,rim[j][0],rim[j][1]-.001).toArray(),width]
      line(ear,0xbc7366,[fold(1.53,10,.001),fold(1.58,11,.003),fold(1.77,12,.005),
        fold(1.96,13,.003),fold(2.18,14,.0006)],7,.31)
      line(ear,0xc48477,[fold(4.93,10,.001),fold(5.12,11,.004),
        fold(5.34,12,.003),fold(5.67,13,.001)],7,.42)
    }
    // Root the guard hairs on the triangles of the folded lip, including
    // the steep return just inside it.
    function samplePinna(a,row,normal) {
      const u=(a+tau)%tau*n/tau,i=Math.floor(u),next=(i+1)%n,j=Math.floor(row)
      const s=u-i,t=row-j
      const corner=cups[j][i],opposite=cups[j+1][next]
      const elbow=t<s?cups[j][next]:cups[j+1][i]
      if(normal)normal.subVectors(elbow,corner).cross(across.subVectors(opposite,corner))
        .normalize().multiplyScalar(t<s?sign:-sign)
      return corner.clone().multiplyScalar(1-max(s,t))
        .addScaledVector(elbow,abs(s-t)).addScaledVector(opposite,min(s,t))
    }

    part('faceFur')
    // Guide locks from the tip to the brow. Each row gives the angles
    // on the two lips, the fraction crossed and the rise of the curl.
    const fringe=[
      [3.52,2.84,.26,.041],[3.81,2.74,.57,.126],[4.04,2.66,.85,.143],
      [4.19,2.49,.49,.119],[4.34,2.37,.69,.089],[4.53,2.18,.95,.116],
      [4.68,2.08,.42,.088],[4.83,2.17,.71,.149],[5.07,2.46,.3,.104]
    ]
    const locks=44,fibres=12
    const guides=hero?Array.from({length:locks},(_,i)=>loft(fringe,(i+.5)/locks)):null
    if(hero) for(let k=0;k<1054;k++) {
      // Keep nine samples per fibre so the rest of the groom is unchanged.
      const jitter=noise(),row=rand(),reach=rand(),flick=noise(),lift=rand()
      const warmth=rand(),shine=rand(),width=rand(),twist=noise()
      if(k>=locks*fibres+360){
        // A pale fan at the foot of the ear blends into the temple.
        const p=samplePinna(4.74+.73*row,5.3+4.3*lift)
        const q=samplePinna(2.28+.21*twist,7.43+1.43*width).lerp(p,.48+.33*reach)
        const normal=new V(-.31*sign,.72+.19*flick,1).normalize()
        // The higher roots lie on the fold which bears against the floor.
        const rise=1-.66*smooth((p.y-.087)/.061)
        q.addScaledVector(normal,rise*(.008+.009*warmth))
        q.y+=rise*(.008+.013*shine)
        const hair=tint(0x946747,0xffdfb8,warmth)
        ribbon(ear,p,normal,q,normal,tone(hair,.48+.46*shine),.00036+.00053*width,ear,k%2?0:.008*rise)
        continue
      }
      if(k>=locks*fibres+197){
        // Below the tip the outer fan starts further inside the fold.
        // Turn the short locks up the wall in small groups, keeping
        // the tips that support the ear during a roll in place.
        const a=1.19+1.48*row
        const wave=sin(19*a+.84*sin(7*a)+.63*sign)
        const turn=smooth((a-1.49)/.57)*smooth((2.57-a)/.35)
        const p=samplePinna(a+.026*wave*turn,5.32+2.36*lift+turn*(1.65+1.24*twist))
        const step=.11+.30*reach+.026*jitter+turn*(.042-.129*reach)
        const q=samplePinna(a+step,7.26+1.83*lift+turn*(1.65+1.26*shine+.46*wave+1.06*twist))
        const normal=new V(-.37*sign,.31+.26*flick,1).normalize()
        q.addScaledVector(normal,.002+.008*width+turn*(.006-.004*width))
        q.x-=sign*(.004+.015*shine)*(1-turn)
        const down=tint(0xa35b43,0xffe6cd,.19*twist+.18+.42*smooth((a-1.62)/.64))
        const shade=.59+.31*warmth+.094*wave
        ribbon(ear,p,normal,q,normal,tone(down,shade),.00024+.00032*width,ear,k%3?0:.0041+.006*turn)
        continue
      }
      if(k>=locks*fibres){
        // Short down grows up the outside wall, then turns in at the tip.
        const a=1.13+4.05*row
        const p=samplePinna(a,5.6+2.4*lift)
        const side=smooth((a-1.66)/.68)*smooth((3.06-a)/.61)
        const step=(a<3.29?1:-1)*(.043+.069*reach+.061*side)
        const q=samplePinna(a+step,6.23+2.63*lift+.65*jitter+side*(.47+.48*reach))
        const normal=new V(-.36*sign,.61+.2*flick,1).normalize()
        q.addScaledVector(normal,.0018+.002*width+.001*side)
        const down=tint(0xe7a791,0xffead2,warmth+.19*side)
        ribbon(ear,p,normal,q,normal,tone(down,.75+.26*shine),.00021+.0004*width)
        continue
      }
      // Each tuft leaves the medial wall as a lock, then fans apart.
      // Keep the far end inside the opposite lip even as the pinna folds.
      const [inner,outer,length,bow]=guides[Math.floor(k/fibres)]
      const wave=sin(19*inner+.78*sin(6*inner)+.4*sign)
      const p=samplePinna(inner+.049*sin(34*inner+.48*sign)+.035*jitter,5.7+4.76*row)
      const q=samplePinna(outer+.071*wave+.043*flick,7+.93*lift)
      const normal=new V(sign*(-.47+.18*wave+.11*flick),.69+.18*twist,1).normalize()
      const fine=.00036+.00048*width
      const ivory=tint(0xe8af8d,0xfff6e7,.6+.39*warmth)
      q.lerp(p,1-min(.914,length*(.62+.56*reach+.086*wave)))
      const span=q.distanceTo(p)
      q.addScaledVector(normal,span*(.025+.063*lift))
      if(k%3){
        q.lerp(p,.47+.21*twist)
        q.y+=span*(.033+.045*flick)
        q.z+=.005*lift
        const down=tint(0xc18b6b,ivory,.58+.36*warmth)
        ribbon(ear,p,normal,q,normal,tone(down,.32+.35*shine),fine*.93,ear,k%2?.09*span:0)
        continue
      }
      // Bow out of the concha, curl upward, then flick back down. Five
      // short spans retain the curl from both the front and the side.
      const up=q.clone().sub(p).cross(normal).normalize().multiplyScalar(-sign)
      const base=tint(0x905246,ivory,.15*warmth),tip=tone(ivory,.69+.30*shine+.12*wave)
      let previous
      for(let j=0;j<5;j++){
        const t=j*.2,arch=4*t*(1-t)
        const bend=bow+.035*wave+.026*twist+(.135*twist-.076)*(t-.5)+.014*sin(tau*t+wave)
        const center=p.clone().lerp(q,t).addScaledVector(normal,span*arch*(.058+.035*lift))
          .addScaledVector(up,span*arch*bend)
        const radius=fine*(1-.77*t)
        const dye=tint(base,tip,smooth(1.7*t))
        const strip=[-1,1].map(side=>vert(ear,center.clone().addScaledVector(up,side*radius),normal,dye,1,p))
        if(previous)bridge(previous,strip,false)
        previous=strip
      }
      // Close the taper with a single triangle in the shared index buffer.
      tailFaces.push(previous[0],previous[1],vert(ear,q,normal,tip,1.32,p))
    }
    // Flat, short coat on the back of the pinna.
    if(hero) for(let k=0;k<1050;k++) {
      const wall=k%4===0
      const a=wall?1.12+1.97*rand():1.07+4.66*rand()
      const r=wall?.865+.135*rand():sqrt(.01+.99*rand())
      let j=0
      while(rim[j+1][0]<r)j++
      const t=(r-rim[j][0])/(rim[j+1][0]-rim[j][0])
      const normal=tangent,p=samplePinna(a,j+t,normal)
      const edge=smooth((r-.75)/.19)
      const scale=(1-.68*smooth((p.y-.153)/.128))*(1-.29*edge)
      const lock=sin(156*(sign*p.x-.36*p.y+.18*p.z)+.21*sign)
      const flow=new V(sign*(.3+.19*lock+.12*cos(2*k)),1,-.18)
      flow.addScaledVector(normal,-normal.dot(flow)).setLength((.023+.007*sin(k*2.782))*scale)
      const q=p.clone().add(flow).addScaledVector(normal,(.0042-.00175*edge)*scale)
      const hair=pinnaDye(a,j,p,tint(rim[j][2],rim[j+1][2],t))
      normal.lerp(new V(.35*sign,.24,-1),.22).normalize()
      const shade=wall?1.16+.29*sin(2.39*k):1.04+.23*sin(2.39*k)
      ribbon(ear,p,normal,q,normal,tone(hair,shade),.00076+.00029*cos(5.62*k),
        ear,k%12?0:.0017*scale)
    }

    // The velvet edge changes direction where the two sides meet.
    if(hero)for(let k=0;k<512;k++){
      const a=1.17+(k+.32*sin(k*1.57))*4.19/512
      const d=.50+.50*sin(k*22.319)
      const p=samplePinna(a,4.38+2.2*d)
      const normal=new V()
      const edge=smooth((a-1.61)/.58)*smooth((3.94-a)/.76)
      const q=samplePinna(a+(a<3.28?1:-1)*(.064+.037*sin(k*6.71)),4.54+1.66*d,normal)
      q.addScaledVector(normal,.0011+.0017*d)
      normal.lerp(new V(-.34*sign,.64,1),.36).normalize()
      ribbon(ear,p,normal,q,normal,tint(0xac7656,0xffeacf,.15+.66*d+.19*edge),.00025+.00038*d,ear,k%5?0:.0016)
    }

    // The cornea sits in the socket, behind asymmetric upper and lower
    // lid margins. Its circular iris is seen through the almond aperture.
    const eye=joint('Eye',head), lid=joint('Lid',head)
    eyes.push(eye)
    lids.push(lid)
    if(hero)sculptEye(api,eye,sign,iris)
    else {
      part('iris')
      const width=landmarks.eyeHalfWidth, halfX=landmarks.leftEye[0], level=landmarks.leftEye[1]
      const steps=12, rows=6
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
      const lidBands=[1,1.041,1.075,1.133,1.282,1.478]
      previous=null
      for(let k=0;k<lidBands.length;k++) {
        const row=ring(24,a=>{
          const u=cos(a), top=sin(a)>0
          const r=1+.744*(lidBands[k]-1)
          const x=sign*u*width*r,y=opening(u,top?1:-1)*r
          const z=eyeSurface(x,y)+[.0032,.0041,.0045,.004,.0015,-.002][k]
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
        const u=i/8-1,x=sign*u*width,y=.002*(1-u*u)+.010*u-.003
        fold.push([x,y,eyeSurface(x,y)+.004,.0009+.0033*(1-u*u)])
      }
      line(lid,ink,fold,5)
    }
    part('whiskers')
    // Softly shaded whisker follicles and long, tapered vibrissae.
    const count=hero?12:4
    for(let j=0;j<count;j++) {
      const x=sign*(.052+.021*(j%4))+.01*noise(), y=-.115-.011*Math.floor(j/4)-.007*(j%4)+.003*noise()
      // Seat the follicles on the fitted pad and its return into the cheek.
      let z=depth(x,y)
      if(hero){
        const pad=.018*exp(-sq((abs(x)-.049)/.046)-sq((y+.148)/.03))
        const cheek=.0058*exp(-sq((abs(x)-.109)/.035)-sq((y+.163)/.09))
        z+=pad+cheek-.0002
        oval(head,0xb9a997,x,y,z-.00054,.00179,.00157,.00142,5,3)
      }
      const arc=[]
      const level=1-2*j/(count-1), length=(hero?.216+.021*sin(j*2.68+sign):.283)+rand()*.147
      // Keep the first bend beside the pad, clear of the nose in profile.
      const samples=hero?26:5, sweep=hero?.001+.007*rand():.018+.021*rand()
      const drag=.058+.057*rand()
      const randArc=rand(),rise=hero?.023*cos(j*4.37+sign)+.009*sin(9.31*j+sign):0
      const radius=hero?.000786+.000155*sin(1.781*j+.97*sign):.00118
      for(let k=0;k<=samples;k++) {
        const f=k/samples
        // The upper row holds a flatter arc. Low whiskers bow down
        // sooner, to explore the space immediately ahead of the chin.
        const fall=hero?f*f*(.008-.024*level+.023*sin(j*2.55+sign))+.007*f:0
        arc.push([x+sign*f*length,y+f*(level*.077+.059+rise)-f*f*(.087+.069*randArc+.014*level)-fall,
          z-.00068+f*sweep*2.1-f*f*(sweep*2.1+drag*1.17),radius*(1-.954*f)])
      }
      const first=line(head,hero?0xfffaf2:0xfff6df,arc,4,hero?.94:1.16)
      if(hero)vibrissae.push({first,steps:samples,j,sign,root:new V(x,y,z)})
    }
    if(hero) for(let i=0;i<3;i++) {
      const x=sign*(.132+.021*i), y=.095+.007*i,z=depth(x,y)+.0168*exp(-sq((abs(x)-.151)/.05))
      const curve=[]
      for(let k=0;k<=12;k++) {
        const f=k/12
        curve.push([x+sign*(.078+.031*i)*f,y+(.092-.017*i)*f+.022*sin(f*PI),z+.012*sin(f*PI)-.056*f*f,.00086*(1-.965*f)])
      }
      line(head,0xdec9a8,curve,3,.94)
    }
    part('mouth')
    const mouth=[]
    for (let k=0;k<=22;k++) {
      const f=k/22, x=sign*(hero?.066:.076)*f, y=-.174-.008*sin(.888*f*PI)-.003*f
      const seam=hero?-.002-.008*f-.0017*exp(-sq((f-.18)/.152))-.002*smooth((f-.48)/.25):.00238
      mouth.push([x,y,depth(x,y)+seam,(hero?.00153:.00246)*(1-.971*f)])
    }
    line(head,hero?0x765052:0x9f7870,mouth,8)
  }
  part('mouth')
  const groove=[]
  for (let i=0;i<=15;i++) {
    const y=-.139-.036*i/15
    groove.push([0,y,depth(0,y)+.00211-(hero?.0047*smooth((i-8)/7):0),(hero?.00153:.00218)*(1-.023*i)])
  }
  line(head,hero?0x88555a:0xa06567,groove,8)
  part('nose')
  sculptNose(head,vert,bridge,hero)
  part('jaw')
  // Match the original Jaw bind. The fitted chin and mouth lining
  // share this transform, so only the hinge turns during a call.
  const jawRest=new V(0,-.175,.266),jawSize=new V(.88,.015,.94)
  const jawHinge=new V(0,-.117,.088)
  if(hero){
    // Shade the tongue at the floor of the opening. Keep the corners
    // on Head and take the centre down with the fitted lower jaw.
    // Jaw weight, lining colour, and the rise and depth of the corners.
    const bands=[
      [0,0x502127,.0006,-.001],[.1,0x35151a,.0024,.00019],[.27,0x29111a,.0038,.00095],
      [.374,0x250e1b,.0013,.00027],[.472,0x270e19],
      [.516,0x5b2232],[.58,0xa7475c],[.647,0xd77883],[.71,0xc65c6a],[.79,0x892e45],
      [.90,0x782f39],[.97,0x522630],[1,0x58312a]
    ]
    let last
    for(const [f,c,lift=0,offset=0] of bands){
      const row=[]
      for(let j=0;j<=42;j++){
        const u=j/21-1,v=abs(u),r=1-u*u
        const x=.057*u,a=abs(x)/.066
        const lip=-.174-.008*sin(.888*a*PI)-.003*a
        const corner=smooth((v-.10)/.24)
        const y=mix(lip+.005,-.166-.004*u*u,smooth(f*1.35))+lift*corner
        // Tuck the lining beneath the pads at rest. The upper edge
        // reaches the corners as the lower jaw pulls the chin clear.
        const roll=.0017*exp(-sq(u/.15))+.00132*exp(-sq((v-.49)/.25))
        const z=.3071+.0074*sin(PI*f)-.0028*u*u+roll*(1-f)-.008*smooth((v-.591)/.397)+offset*corner
        // vert packs one point in a blend of two joint spaces. Undo
        // that blend once here, with the same byte precision as vert.
        const w=Math.round(255*f*r**1.08)/255
        const pos=new V(x,y,z).addScaledVector(jawRest,-w).divide(new V(1,1,1).lerp(jawSize,w))
        const n=new V(.44*u,-.16+.72*sin(PI*f),1).normalize()
        const groove=.17*exp(-sq(u/.043))*smooth((.82-f)/.197)
        const pigment=f>.49&&f<.96?tint(c,0x371324,groove+smooth((v-.24)/.36)):c
        row.push(vert(head.index+w,pos,n,pigment,0))
      }
      if(last)bridge(last,row,false)
      last=row
    }
  }else{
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
      return new V(.173+.061*sin(a)*cos(v)*fold,.112+.061*sin(v)+.011*sin(a),-.131+.067*cos(a)*cos(v)*fold)
    },(a,t)=>tint(0x990d18,0xee3929,.31+.466*cos(t*14+3*a)),26,13,.19)
    for(let k=0;k<2;k++) {
      const tie=joint('Ribbon',scarf)
      ties.push(tie)
      const clothLength=k?.253:.316
      skin(tie,(a,t)=>{
        const r=(.017+.022*sin(t*PI)**.7)*(1-.973*smooth((t-.643)/.366))
        const x=cos(a)*r+.008*sin(t*tau)
        const curl=.008*cos(a)**2+.003*sin(a*3+8*t)
        const y=.004*sin(a)+.011*sin(t*4.82+.63*k)+.009*sin(8*t-1.22*k)*t+curl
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
    [0,.196,.013,.029],[0,.153,.085,.112],[0,.078,.12,.161],[0,0,.127,.169],
    [.30,0,.13,.172],[.63,0,.124,.144],[.86,0,.112,.123],[1,0,.095,.098],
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
      const line=.055+.76*exp(-sq((id-1.95-.05*cos(3*a))/.21))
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
      // The outer pads turn towards the longer middle digits. Keep the
      // original vertex and triangle budget, using the spare rings for a
      // single palm with two lobes at the toe end and three at the heel.
      const leather=(a,t,p)=>tone(0xf1a7a1,.29+.87*exp(-sq(t/.294))+
        .123*cos(190*p.x+96*p.z)+.067*sin(76*p.x-271*p.z))
      for(const [u,z] of [[-.048,.084],[-.016,.101],[.017,.098],[.049,.079]]) {
        const inner=abs(u)<.03
        skin(paw,(a,t)=>{
          const r=sin(PI*t),s=r*cos(a)
          return new V(sign*u+.0168*r*sin(a)-.074*sign*u*s,.0129-.008*cos(PI*t),z+(inner?.024:.022)*s)
        },leather,inner?9:8,inner?6:5,.06)
      }
      const palm=[
        [0,55],[9,63],[17,62],[24,55],[31,45],[38,38],[42,30],[42,21],
        [36,13],[29,11],[21,14],[15,19],[10,11],[3,7],[-6,8],[-12,12],
        [-16,18],[-24,11],[-33,11],[-40,17],[-41,27],[-34,41],[-23,56],[-11,63]
      ]
      skin(paw,(a,t)=>{
        const [x,z]=palm[Math.round(a*24/tau)],ring=Math.round(t*4)
        const r=[0,.73,1,.97,0][ring]*.001
        return new V(x*r,[.0062,.0078,.0102,.014,.021][ring],.031+(z-31)*r)
      },leather,24,4,.06)
    }
  }

  // The tail has a narrow core, a woolly undercoat and longer, sweeping
  // awn and guard hairs. Every strand spans independently weighted joints,
  // so it curves with the plume, including around the tight bend at the tip.
  const count=hero?28:16, length=hero?1.495:1.45
  const tail=Array.from({length:count+1},(_,i)=>joint('Tail '+i))
  const linkAt=s=>tail[0].index+clamp(s)*count
  const taper=s=>sqrt(max(.0001,1-sq(clamp((s-.914)/.086))))
  const dryRadius=hero?restingRadius:s=>.075*(.682+.34*smooth(s*3.2))*taper(s)
  const tailColor=(s,a)=>{
    if(!hero) return s>.84?cream:Math.floor(s*9)%2?stripe:coat
    const h=.5+.5*cos(a)
    // The darker dorsal saddle gives way to three irregular silver bands.
    const dark=tint(0x54493e,0x211f21,smooth((s-.205)/.411))
    const strand=.013*sin(17*a+13*s)+.009*sin(6*a-23*s)
    const warm=tint(0xb29983,0x453930,smooth((h-.126)/.697))
    // The narrow mantle under the rump shares its darker, muted roots.
    if(s<.27)warm.lerp(tint(0x6a5b50,0x59483e,h),1-smooth((s-.04+strand)/.206))
    const strandAxis=a+.115*sin(3*a-3*s)+.069*cos(11*a+6*s)
    const fleck=.44*cos(39*strandAxis+22*s)+.31*sin(47*a-27*s)+.25*cos(17*a+51*s)
    const mantle=smooth((h-.227+.121*fleck)/.604)
    // The long dark topcoat ends in fine ticking along the sides.
    // The pale, feathery underside carries through into the first ring.
    warm.lerp(dark,.72*mantle*smooth(s/.163))
    warm.multiplyScalar(1+strand*9+.49*fleck)
    const silver=tint(0xd3cbc6,0xb0aba7,h)
    const q=s+.013*sin(3*a+14*s)+.008*cos(6*a-5*s)+.009*cos(a)+.008*sin(11*a+14*s)+.011*fleck
    const bands=max(.56*(1-smooth((abs(q-.522)-.013)/.049)),1-smooth((abs(q-.667)-.019)/.032),
      .91*(1-smooth((abs(q-.803)-.016)/.035)))
    const feather=.16*smooth((q-.246)/.204)*smooth((.55-q)/.17)*(.91+fleck)*(1-.6*mantle)
    return warm.lerp(dark,smooth((q-.242)/.311)).lerp(silver,max(bands,feather))
      .lerp(color(0x1b1a1d),smooth((q-.822)/.062))
  }
  function tailNormal(s,a,z) {
    // Ease the surface lighting out of the hip’s broader round plane.
    const shoulder=hero?.47*(1-smooth((s-.031)/.157)):0
    return new V(sin(a),cos(a),z+shoulder).normalize()
  }
  function tailVertex(s,a,r,c,n,rootAngle=a,rootS=s) {
    const drape=hero?drapeAt(s):0
    const point=new V(sin(a)*r*(1-.025*drape),cos(a)*r*(1+.053*drape),length*max(0,s-1))
    const w=wetRadius(rootS)
    return vert(linkAt(s),point,n,c,1.22,new V(sin(rootAngle)*w,cos(rootAngle)*w,0))
  }
  let prev
  part('tail')
  const sections=hero?count*2:count
  for(let k=0;k<=sections;k++) {
    const s=k/sections
    const row=ring(hero?22:10,a=>{
      const normal=tailNormal(s,a,smooth((s-.89)*9))
      return tailVertex(s,a,dryRadius(s),tone(tailColor(s,a),.81),normal)
    })
    if(prev)bridge(prev,row)
    prev=row
  }
  part('tailFur')
  // Stagger the roots on a jittered golden-angle spiral. Guard hairs
  // and awns follow the same swept clumps, with finer individual tips.
  const strands=hero?14700:0
  for(let k=0;k<strands;k++) {
    const s=.955*(k+rand())/strands, a=(.61803398875*k+.08*rand())%1*tau
    const tuft=plumeTuft(s,a)
    const guard=k%3===0
    const dl=(.034+.045*rand()+.007*tuft+(guard?.024:0))*(1-.34*smooth((s-.81)*7))
    const end=s+dl
    const fall=.226+.061*(1-smooth(s/.22))
    const da=.068*noise()+.11*tuft+fall*sin(a)+.092*cos(6*a+13*s)+.048*sin(3*a-15*s)
    const width=(guard?.0044:.0108)+rand()*(guard?.0082:.017)
    const r=dryRadius(s)*.984
    const falloff=smooth((s-.663)/.223)
    const flare=(.0076+.011*rand()+.0033*tuft+(guard?.0056:0))*(.68+.32*smooth(s*4.7))
      *(1-.06*cos(a))*(1+.15*sin(8*a+11*s)*(1-falloff))
    const tip=(dryRadius(min(end,.906))+flare)*tipSweep(end)
    const c=tone(tailColor(s+.014*noise(),a),.58+.64*rand()+.102*tuft)
    const n=tailNormal(s,a,.049*noise())
    const m=tailNormal(end,a+da,.038+.073*noise()+.74*smooth((end-.882)/.14))
    const j=tailVertex(s,a-width,r,c,n,a,s)
    const h=tailVertex(s,a+width,r,c,n,a,s)
    const l=tailVertex(end,a+da,tip,tone(c,guard?1.39:1.17),m,a,s)
    if(k%3) {
      const v=mix(s,end,.48),angle=a+.34*da
      const mid=(dryRadius(min(v,.906))+.66*flare+.0019)*tipSweep(v)
      n.lerp(m,.42).normalize()
      const e=tailVertex(v,angle-width*.61,mid,c,n,a,s)
      const f=tailVertex(v,angle+width*.61,mid,c,n,a,s)
      tailFaces.push(j,h,e,h,f,e,e,f,l)
    } else tailFaces.push(j,h,l)
  }
  // Fold a fan of long black hairs over the end of the core. An
  // area-uniform disk avoids a pinwheel of tips all meeting at its axis.
  for(let i=0;i<(hero?1200:0);i++) {
    const s=.905+.06*rand(),a=rand()*tau,w=.01+.017*rand()
    const n=new V(sin(a),cos(a),.28).normalize()
    const m=new V(.54*sin(a),.54*cos(a),.85).normalize()
    const c=tone(0x211f22,.79+.54*rand())
    const j=tailVertex(s,a-w,dryRadius(s)*.984,c,n,a,s)
    const k=tailVertex(s,a+w,dryRadius(s)*.984,c,n,a,s)
    const u=rand(),r=.059*sqrt(u)
    const tip=tailVertex(1.006+(.03-.028*u)*(.63+.37*rand()),a+noise()*.22,r,c,m,a,s)
    tailFaces.push(j,k,tip)
  }
  const details=secondaryRig(api,head,ears,hero)
  const fans=hero?whiskerFans(joint,head,vibrissae):null
  const perch=hero?perchRest():null
  const washPose={},stretchPose={},sitCue={},sideCare=sideWashPose(),washCare=seatedWash()
  root.add(finish())
  details.bind(root.children[0])
  fans?.bind(root.children[0])

  const hip=new V(), chest=new V(), end=new V()
  const mesh=root.children[0]
  const tailMotion=tailDrive({hero,root,mesh,tail,length,perch,dryRadius})
  let fur=1,voiceSample=0,replyAge=10,washSign=1,washVariant=0
  const groundRoll=rollSupport(mesh,ears)
  let rolling=0,rollWeight=0,rollTime=0,recovery=null,bankRoll=null
  function react(sample){voiceSample=sample;replyAge=0}
  function washSide(sign,variant=0){washSign=sign;washVariant=variant}
  function coatLength(amount) {
    fur=hero?clamp(amount):1
    setFur(fur)
    tailMotion.setFur(fur)
  }
  const airbornePose=new Float32Array(14),transitionPose=new Float32Array(14)
  const feet=Array.from({length:4},()=>new V()), contact=new Float32Array(4)
  let tracking=0, gazeYaw=0, gazePitch=0, focus=0, lastMode, origin
  let stride=0, running=0, flying=0, seated=0, sleeping=0, loafing=0, purr=0, lastTurn=0, initialized=false
  const footfalls=[],previousRoot=new V()
  const plants=feet.map(()=>({
    held:false,phase:0,duty:0,offset:0,x:0,z:0,yaw:0,dx:0,dz:0,twist:0,first:0,
    seat:0,seatStart:null,exitLift:null
  }))
  const lumbar=mesh.skeleton.getBoneByName('Lumbar'),ribs=mesh.skeleton.getBoneByName('Ribcage')
  const blades=['Scapula R','Scapula L'].map(name=>mesh.skeleton.getBoneByName(name))
  let strideSpeed=0,previousHeading=0,steering=0,striding=false,braking=0,lookAhead=0,atRest=false,pivot=0
  const cushionShift=new V()
  let reachingBank=0,weightShift=0,placing=0,riseTime=1
  function update(time,delta=0,speed=0,airborne=false,action='',actionTime=0,turnRate=0,pose=null) {
    const dt=min(.055,max(0,delta)), t=time+variant*2.318, u=actionTime
    const response=hz=>initialized?1-exp(-dt*hz):1
    const envelope=(name,duration,fadeIn,fadeOut)=>action===name?smooth(u/fadeIn)*smooth((duration-u)/fadeOut):0
    const swimming=clamp(pose?.swim||0),stroke=t*12.9
    const wading=!!pose?.swimPhase
    const hauling=pose?.swimPhase==='climb'
    const haul=hauling?clamp(pose.swimAge/.538):0
    const nearBank=pose?.swimPhase==='paddle'&&pose.terrain?.water&&
      !pose.terrain.water(root.position.x+.675*sin(root.rotation.y),root.position.z+.675*cos(root.rotation.y))
    reachingBank=wading?mix(reachingBank,nearBank||hauling?1:0,response(15)):0
    const purchase=smooth(haul/.181)*(1-smooth((haul-.341)/.317))
    const heave=smooth((haul-.245)/.251)*(1-smooth((haul-.646)/.323))
    const event=pose?.jump, progress=clamp(event?.u||0), vy=event?.vy||0
    // The motor sends a landing envelope while clearing the lip, then a
    // second one for real impact. The first keeps the hind feet in the air.
    const mode=event?.phase==='land'&&airborne?'crest':event?.phase
    if(lastMode!==mode) {
      origin=lastMode
      transitionPose.set(airbornePose)
      lastMode=mode
    }
    let airborneWeight=aerialPose(airbornePose,mode,progress,vy,origin,transitionPose)
    if(mode==='land'&&!origin)airborneWeight*=smooth(progress/.38)
    // Use hind-paw pitch to stagger the outstretched paws, then
    // square them up again as the forefeet take the load.
    const trailing=airborneWeight?smooth((airbornePose[12]-.8)/1.1):0
    const grip=event?.grip
    const catchWeight=!grip?0:mode==='hang'||mode==='pull'?1:mode==='reach'?smooth(progress*1.36):
      mode==='slip'?1-smooth(progress/.41):0
    const support=mode==='pull'?smooth(progress):0
    const brace=mode==='reach'&&grip?smooth((progress-.48)/.52):catchWeight
    let suspension=mode==='hang'||mode==='slip'||mode==='pull'?1-support:mode==='reach'?smooth(progress):0
    // Preserve the vertical release from a slip and the feet under
    // the chest after a missed step until he rights himself.
    if(mode==='fall'&&origin!=='rise') {
      const vertical=origin==='slip'||origin==='reach'
      const blend=smooth(progress*(vertical?1.72:2.36))
      const entry=origin?transitionPose:poses.stand
      if(vertical)suspension=1-blend
      for(let i=0;i<airbornePose.length;i++)airbornePose[i]=mix(entry[i],airbornePose[i],blend)
    }else if(mode==='land'&&origin==='fall'&&progress<.325) {
      poseBetween(airbornePose,transitionPose,poses.land,progress/.325)
    }
    replyAge+=dt
    const call=action==='meow'&&voiceSample>=0&&voiceSample!==9?articulationAt(voiceSample,u):0
    const protest=voiceSample===9?articulationAt(9,replyAge):0
    const refuse=voiceSample===-1?smooth(replyAge/.146)*smooth((1.03-replyAge)/.483):0
    const seatedDuration=4*washDuration
    const lastWash=action==='groom'&&(pose?.fullWash?u>=seatedDuration:washVariant===4)
    const lastAge=lastWash?u-(pose?.fullWash?seatedDuration:0):-1
    // The idle face washes alternate. On his side the striped foreleg
    // always catches his weight. An explicit fifth pose can be mirrored.
    const recline=sideCare.frame(lastAge,pose?.fullWash?1:washSign,dt,airborne||!!mode||action==='roll')
    const request=lastWash?0:envelope('groom',pose?.fullWash?seatedDuration:washDuration,.46,.49)
    const settlingWash=washCare.frame(u,request,washSign,washVariant,dt,airborne||!!mode||action==='roll')
    const waking=stretchAt(action==='stretch'?u:0,stretchPose)
    const reach=waking.drop,press=waking.press
    const jump=envelope('pounce',.56,.10,.29)
    purr=mix(purr,action==='purr'?smooth(u/.24):0,response(18))
    if(action==='roll'){
      bankRoll=pose?.bank
      rollTime=u
      rolling=rollAngle(rollTime)
      rollWeight=envelope('roll',5.4,.82,.76)
      recovery=null
    }else if(rollWeight>0){
      // Gather the paws before pushing up, including an early release.
      recovery??={from:rolling,weight:rollWeight,progress:0}
      const r=recovery
      const duration=(.18+.093*abs(r.from))*(mode?.69:1)
      r.progress=clamp(r.progress+dt/duration)
      rolling=r.from*(1-smooth(r.progress*1.33))
      rollWeight=r.weight*(1-smooth((r.progress-.36)/.64))
      if(r.progress>=1){rolling=rollWeight=rollTime=0;recovery=null}
    }
    const roll=rollWeight
    if(!roll)bankRoll=null
    // On a jump request, right the trunk before opening into the leap.
    if(recovery)airborneWeight*=1-smooth(roll)
    if(recline)airborneWeight*=1-recline
    if(settlingWash)airborneWeight*=1-settlingWash
    running=mix(running,wading?0:clamp(speed),response(15))
    flying=mix(flying,airborne?1:0,response(22))
    sleeping=mix(sleeping,action==='nap'?1:0,response(6))
    // While watching the tunnel he sweeps twice before sitting. A manual
    // request enters on the last sweep. Both share the measured transfer
    // onto the hocks, then the same late wrap around the planted feet.
    const fitting=hero&&action==='sit'&&!wading
    const sampleFrame=(pose?.relaxedSit?0:26)+15*u
    // Lead the spring targets by one observation interval. The tip
    // follows the base, even if the action stops during the sweep.
    if(fitting)sitMotion(sampleFrame+1,sitCue)
    placing=mix(placing,fitting?smooth(u/.25):0,response(19))
    const sinking=fitting?clamp((sitCue.down-.125)/.86):1
    // Prepare the resting pose under the brace so the two planted paws
    // lift separately during the final second of the automatic wash.
    const prepareRest=lastAge>=5.71
    const holdSit=action==='groom'&&(pose?.fullWash||lastWash)&&!prepareRest
    const settleWash=pose?.fullWash&&prepareRest
    const sitTarget=action==='sit'?sinking:holdSit?1:settlingWash
    // Measure the travel that survived collisions. In a stationary preview
    // the caller's speed still drives a complete stride on the spot.
    footfalls.length=0
    const scale=max(.001,root.scale.x)
    const prevX=previousRoot.x,prevZ=previousRoot.z,prevYaw=previousHeading
    const travel=hypot(root.position.x-prevX,root.position.z-prevZ)
    previousRoot.copy(root.position)
    const movingRoot=dt>0 && travel>1e-6 && travel<max(.12,delta*14)
    const mobile=!wading&&!airborne&&!mode&&(!action||action==='meow')
    const fromSeat=riseTime<1
    const rising=fromSeat&&mobile&&!movingRoot
    // A parked rise starts with both hocks loaded. Use the ratio of
    // successive critically damped samples, so the first beat starts
    // at rest at any refresh rate. A walking departure can still interrupt.
    const release=10.5*dt
    const lift=rising&&speed===0
      ?1-exp(-release)*(1+release/(1+10.5*riseTime)):response(fitting?23:7)
    seated=mix(seated,sitTarget,lift)
    weightShift=mix(weightShift,fitting?(1-sitCue.chest)*smooth(u/.38):0,response(11))
    // Sphinx rest. Keep a reversible clock so he can stand back up halfway
    // through a reach. The paws arrive separately before the sternum settles.
    loafing=initialized?clamp(loafing+dt*(action==='loaf'||settleWash?1/1.32:-1/.69)):Number(action==='loaf')
    const perched=perch?.frame(pose?.perch,u,dt,airborne||!!mode||action==='roll')
    if(perched&&pose?.perch)loafing=1-.5*(perch.sample.hip+perch.sample.chest)
    lastTurn=mix(lastTurn,clamp(.5+turnRate*.5)*2-1,response(10))
    const idle=1-running, floor=1-flying
    const sit=seated*idle*floor*(1-roll), nap=sleeping*idle*floor*(1-roll)*(1-sit)
    const restWeight=idle*floor*(1-roll)*(1-sit)*(1-nap)
    const loaf=smooth((loafing-.073)/.895)*restWeight
    const foldHip=smooth((loafing-.024)/.723)*restWeight
    const foldChest=smooth((loafing-.182)/.786)*restWeight
    const settling=sin(PI*smooth((loafing-.568)/.423))*restWeight
    const down=nap+roll+loaf, gait=1-sit-down
    const room=clamp(1-down)*(1-reach)*(1-recline)*(1-swimming)
    const wash=settlingWash*room
    const care=washCare.sample(wash,washPose)
    if(perched)care.blink=max(care.blink,perched*perch.sample.blink)
    if(recline){
      care.side=sideCare.side
      care.tongue=mix(care.tongue,sideCare.motion.tongue,recline)
      care.stroke=mix(care.stroke,sideCare.motion.stroke,recline)
      care.blink=mix(care.blink,sideCare.motion.blink,recline)
    }
    const side=care.side
    const breath=sin(t*2.61)*.011*idle+purr*(sin(t*31)*.0026+.009*sin(t*3.8))
    const yawChange=root.rotation.y-previousHeading
    previousHeading=root.rotation.y
    const yawSpeed=movingRoot?atan2(sin(yawChange),cos(yawChange))/delta:0
    steering=mix(steering,limit(yawSpeed,11),response(31))
    // Shorten a stride as soon as the turn starts. Lengthen it over the
    // next step so a free paw doesn't shoot forward as steering settles.
    pivot=max(smooth((abs(steering)-1.25)/4.3),pivot-6.8*dt)
    const pace=movingRoot?travel/(scale*delta):9.25*clamp(speed)/scale
    strideSpeed=mix(strideSpeed,min(26,pace),response(26))
    const drive=clamp(strideSpeed*scale/9.25),trot=smooth((drive-.19)/.177),gallop=smooth((drive-.465)/.422)
    const pouncing=action==='pounce'
    // A new direction can interrupt the final step. Take the new origins
    // from the current paw positions, including a partly lifted foot.
    const restart=braking>0&&(pose?.turnAim!=null||speed>running)
    // A walking start takes over every current footprint. Otherwise keep
    // the seated placements until the pads step back under the rising hips.
    const startPlacement=fitting?riseTime>0:rising&&riseTime===0
    const pushOff=(atRest||restart||fromSeat)&&mobile&&movingRoot
    riseTime=fitting?0:rising?min(1,riseTime+dt):1
    if(rising)placing=1
    atRest=mobile&&!movingRoot&&running<.005&&gait>.98&&dt>0
    const activity=pouncing||wading?0:smooth(max(running*7.6,abs(steering)*.182))*floor*gait*(1-airborneWeight)
    // The eyes and muzzle pick up the new line first. The shoulder girdle
    // follows the neck while the pelvis is still finishing the old stride.
    const bearing=hero&&mobile?gait*floor*(1-airborneWeight):0
    const wanted=pose?.turnAim
    let gazeLead=wanted==null?limit(.093*yawSpeed,.714):atan2(sin(wanted),cos(wanted))
    if(abs(gazeLead)>PI-.06&&abs(yawSpeed)>.05)gazeLead=Math.sign(yawSpeed)*abs(gazeLead)
    // While walking round a bend, watch the path ahead of the paws.
    // Ease off as the target settles and during a sharp change of mind.
    const amble=bearing*(1-smooth((drive-.078)/.115))
    const bendAhead=wanted==null?0:amble*(1-smooth((abs(steering)-2.3)/2.8))*smooth(steering*yawSpeed)
    const sightLine=limit(gazeLead+.134*steering*bendAhead,.806)
    lookAhead=mix(lookAhead,sightLine,response(abs(sightLine)<abs(lookAhead)?48:22))
    const curve=bearing*limit(.069*steering+.581*lastTurn,1)
    const crouch=abs(curve),bank=curve*(.088+.119*running)
    // At a gallop the body travels several lengths per stride. Keep the
    // reach anatomical and give that extra distance to the flight phase.
    // The measured walk quickens before the trot. Keep the first few
    // slow steps long enough for the body to pass over each planted paw.
    const stroll=1-smooth((drive-mix(.111,.044,bearing))/.073)
    // On a small radius take short, staggered steps before rotation
    // carries a planted foot across the centre of the body.
    const cadence=max(1.193+5.085*min(.39,drive)+1.54*max(0,drive-.39)-.415*stroll,.778+3.46*pivot,
      amble*min(3.12,.79*abs(steering)))
    // Shorten the free swing at walking pace. Ease out of the longer
    // contact as steering takes over or the cat settles back into idle.
    const careful=bearing*smooth((drive-.005)/.017)*(1-smooth((drive-.04)/.08))*(1-smooth(abs(steering)/1.25))
    const stance=mix(mix(.645+.13*careful-.167*drive,.469-.307*(drive-.4),trot),.238+.226*amble,pivot)
    const reachLimit=.461-.077*trot+.061*gallop-.047*pivot
    const duty=min(stance,2*reachLimit*cadence/max(.01,strideSpeed))
    // Place the hind foot close to the print vacated on its own side.
    // Its phase depends on how far the body moves in one stride.
    const register=min(.607,max(.24,1-1.218*cadence/max(.01,strideSpeed)))
    const hindPhase=mix(mix(register,.485,gallop),.248,pivot)
    const advance=dt*cadence
    // Lift the inside forepaw first and turn about the inside hind foot.
    // The first step must be independent of how long he was standing still.
    if(pushOff)stride=gazeLead>.016?.804:.304
    stride=(stride+advance)%1
    const beat=tau*stride
    const bob=activity*mix(-cos(beat*2-tau*duty)*(.012+.011*trot),.038*sin(beat*2)-.028*cos(beat-2.43),gallop)
    const arch=gallop*activity*sin(beat+.18)
    // Contact points update first. The shoulders share a portion of the
    // height difference, and the legs absorb the remainder independently.
    const cushion=hero&&!airborne&&!mode&&(action==='sit'||action==='stretch')&&chairSupport(pose?.terrain,root.position)
    for(let k=0;k<4;k++) {
      const h=cushion?0:limit(pose?.feet?.[k]||0,.345)
      contact[k]=mix(contact[k],h*floor*(1-down*(1-recline))*(1-airborneWeight),response(31))
    }
    const frontHeight=(contact[0]+contact[1])*.5, hindHeight=(contact[2]+contact[3])*.5
    const grade=frontHeight-hindHeight
    const tilt=limit((contact[0]-contact[1]+contact[2]-contact[3])*.84,.244)
    const lean=tilt-side*care.hold*.033-bank*.36
    // The marked shoulder takes his weight first. The pelvis follows.
    const theta=rolling
    const follow=recovery?1-smooth(recovery.progress*2):action==='roll'?1:0
    const lag=follow*(rollAngle(rollTime-.084)-(recovery?.from??theta))
    const lead=follow*(rollAngle(rollTime+.109)-(recovery?.from??theta))
    const flank=abs(sin(theta)),foldSide=.5*(1-cos(theta))
    const relax=flank*smooth((rollTime-1.02)/.86)*smooth((4.37-rollTime)/.65)
    const cheek=flank*smooth((rollTime-1.18)/.9)*smooth((4.08-rollTime)/.62)
    mesh.rotation.set(0,0,theta)
    // Water height is the root. Keep his nose and eyes clear, pitching the
    // pelvis down until his front paws take the load again at the coping.
    mesh.position.set(.014*flank*(1-relax),swimming*(-.757+.028*sin(2*stroke-.33)),0)
    hip.set(-lean*.28,.746+.041*gait-.034*loaf+breath*.45+bob+.093*waking.hips+.031*press-.058*waking.settle-.364*sit-.416*down-.097*jump,
      -.565+.079*sit+.034*down+.084*arch)
    chest.set(lean,.784+.045*gait-.035*loaf+breath+bob*(1-.66*gallop)-.39*reach-.034*press+.098*sit-.452*down-.137*jump,
      .391-.215*sit+.073*reach+.061*jump-.078*arch)
    // Residents have a shorter coat. Lower the ribs and pelvis onto
    // the pads instead of suspending the belly above the stone.
    if(!hero){
      hip.y-=.063*(nap+loaf)
      chest.y-=.076*nap+.044*loaf
    }
    chest.y-=.123*weightShift*idle*floor
    chest.z+=.041*weightShift*idle
    hip.y+=.45*(loaf-foldHip)-.052*foldHip
    chest.y+=.487*(loaf-foldChest)+.004*foldChest-.011*settling
    chest.z+=.021*foldChest
    // Settle the pelvis between the folded hocks before the ribs take
    // weight. Short, pressed fur leaves less depth under the sternum.
    const restFloor=hero?(1-recline)*(1-perched):0
    const folded=restFloor*(sit+nap+loaf)
    const kneeling=restFloor*(foldChest+nap)
    if(restFloor){
      const damp=1-fur
      hip.y-=restFloor*((.116+.066*damp)*sit+(.080+.063*damp)*nap+(.016+.078*damp)*foldHip)
      chest.y-=restFloor*((.038+.057*damp)*foldChest+(.079+.041*damp)*nap+.024*sit)
    }
    chest.x+=.029*(sin(tau*loafing)-.36*sin(2*tau*loafing))*restWeight
    // A pressed coat has less depth between the ribs and the lawn.
    // Sink into it without dragging the weight-bearing leg sideways.
    const dampSide=.041*flank*(1-fur)
    hip.x+=.027*flank-.074*lag+dampSide
    chest.x+=.021*flank-.11*lead+.051*flank*(1-relax)+dampSide
    hip.y+=.058*roll*(1-flank)
    chest.y-=.052*roll*(1-flank)
    chest.y-=.064*waking.settle
    if(swimming){
      // Raise the chest first. The last kick brings the pelvis up and
      // over the rim as the shoulders pass the planted forefeet.
      hip.y+=.158*heave-swimming*(.063+.027*sin(stroke*2))
      chest.y+=swimming*(.052+.029*sin(stroke*2)+.093*reachingBank)+.306*purchase+.038*heave
      chest.z+=.057*purchase
      chest.x+=.033*swimming*cos(stroke)
    }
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
    hip.x+=.087*curve
    chest.x+=.162*curve+bank*.48
    hip.y-=.054*crouch
    chest.y-=.093*crouch
    hip.z+=.014*curve*curve
    chest.z-=.014*curve*curve
    const stalk=pose?.stalk
    stalk?.body(hip,chest)
    const visit=pose?.socialWash
    if(visit)visit.body(chest,nap)
    const hipTurn=perched?perch.body(mesh,hip,chest,breath):recline?sideCare.body(hip,chest,breath,frontHeight,hindHeight):0
    torso.position.copy(hip)
    torso.rotation.set(-atan2(chest.y-hip.y,chest.z-hip.z),atan2(chest.x-hip.x,chest.z-hip.z),lean-.64*bank+.41*lag+hipTurn,'YXZ')
    torso.scale.set(1+breath*.84+.057*down,1-.037*down+.05*arch-.037*sit,hip.distanceTo(chest)/.956)
    // The eyes acquire a target first. The head follows, and the nearer ear
    // swivels into the turn. Near targets also bring the pupils together.
    const look=idle*(1-down+.67*loaf)*(1-wash)*(1-reach)*(1-airborneWeight)
    const aim=pose?.aim
    const wants=aim?(1-refuse)*(1-protest)*(1-down+loaf)*(1-wash)*(1-reach)*(1-.53*airborneWeight):0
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
    const turnToSit=placing>.001?placing*sitCue.look*look:0
    const spontaneous=turnToSit+(.102*sin(t*1.22)+.074*sin(t*.686))*look*(1-crouch)+mix(.283*lastTurn,lookAhead,bearing)-.216*nap-.085*roll+.104*cheek-.49*refuse
    let turn=mix(spontaneous+.041*purr*sin(t*3.94)+.168*lead,gazeYaw*.914,tracking*(1-.84*crouch))
    let pitch=.011-.063*look-.029*sin(t*1.95)*look+.086*running-.185*call-
      .115*protest+.091*refuse+
      .082*nap-.078*flying-.056*purr+.157*roll+.242*cheek-.16*grade+.027*sniff+.151*weightShift*look
    head.position.set(chest.x+turn*.131-.109*flank+.137*cheek+.193*lead,
      1.18+.046*gait+breath+bob*.44+.101*sit-.817*down+.159*loaf+.116*roll-.144*cheek-.367*reach-.14*waking.head-.043*press-.093*waking.settle
      -.137*weightShift*look+.058*call-.137*jump-.112*running+frontHeight-.008*sniff,
      chest.z+.278+.104*reach+.072*running-.062*arch+.097*down-.143*loaf-.104*sit+.072*jump+.012*sniff-.086*turn*turn)
    if(airborneWeight) {
      const k=airbornePose
      head.position.lerp(end.set(chest.x+.13*turn,chest.y+k[4]-k[2],
        chest.z+mix(k[5]-k[3],.196,suspension)),airborneWeight)
      pitch=mix(pitch,k[10]-.104*suspension,airborneWeight)
    }
    // Settle the poll between the scapulae. The sternum carries his
    // weight while the two white forepaws stay extended on the ground.
    head.position.y+=(hero?.047:.122)*loaf-.043*settling
    const doze=nap*restFloor
    if(doze){
      head.position.y-=.073*doze
      head.position.z-=.059*doze
    }
    if(!hero)head.position.y-=.065*nap+.047*loaf
    head.position.z+=(hero?.057:.019)*loaf+.035*settling
    head.position.y+=swimming*(.085+.071*reachingBank)+.238*purchase+.049*heave
    pitch=mix(pitch-.022*loaf+.074*settling,gazePitch*.86,tracking)-.096*swimming
    head.position.y-=pitch*.079*tracking
    head.position.x+=.096*curve
    head.position.y-=.103*crouch
    // In a quiet stand he carries the chin close to his bib. Let the
    // existing action clips take over as he bears down for a step.
    const settled=hero?idle*gait*(1-down)*(1-reach)*(1-airborneWeight)*(1-wash):0
    // When following something below eye level, bring the skull
    // forward over the wrists. Keep the weight on the planted paws.
    const dip=smooth((gazePitch-.04)/.408)*tracking*settled
    head.position.y-=.024*settled+.077*dip
    head.position.z+=.026*dip-.013*settled
    pitch+=.042*settled*(1-tracking)
    stalk?.head(head.position)
    if(hero)head.scale.set(.737,.717,.748)
    else head.scale.set(.762,.783,.771)
    head.rotation.set(pitch,turn,.059*sin(t*1.074)*look+.106*call+.257*nap+
      .096*purr+lean+.416*flank-.469*cheek-.58*lead-.045*refuse+.024*tracking*sin(t*3.53),'YXZ')
    if(wash){washCare.face(head,chest,care);turn=head.rotation.y}
    if(recline){
      sideCare.face(head,chest)
      turn=head.rotation.y
    }
    if(visit){
      visit.face(head,nap,care)
      turn=head.rotation.y
    }
    if(perched)turn=perch.face(head,chest)
    const blinkAim=limit(targetYaw-turn,.348)
    const eyeLead=mix(lastTurn,limit(2*(gazeLead-lookAhead),1),bearing)
    // Hold the pupil still between small glances. His upper lid follows
    // the vertical gaze while the corners stay anchored to the socket.
    const eyeX=mix(.0034*glance+(hero?.00043:.0014)*sin(11*t)+.0071*eyeLead-.009*refuse,.046*blinkAim,tracking)
    const eyeY=mix((hero?.0013:.0021)*sin(2.927*t)+.00065*glance,-.035*limit(targetPitch-pitch,.314),tracking)
    gaze.x=mix(gaze.x,eyeX,response(36))
    gaze.y=mix(gaze.y,eyeY+(hero?.006:0),response(36))
    gaze.z=(hero?.0048:.0038)+.0034*focus
    gaze.w=mix(gaze.w,(hero?.0126:.0137)+.0015*curiosity+.001*tracking+.003*airborneWeight+(hero?.0171:.0157)*clamp(pose?.shadow||0)+.008*protest,response(4.7))
    neck.position.copy(chest).lerp(head.position,.48)
    neck.position.z-=.032*(1-down)
    neck.rotation.set(atan2(head.position.z-chest.z,head.position.y-chest.y),.374*curve,lean,'YXZ')
    neck.scale.set(1-.105*recline,1.13-.14*down-.127*recline,1-.105*recline)
    const aperture=recline?care.tongue+recline*(sideCare.motion.jaw-sideCare.motion.tongue):care.tongue
    if(hero){
      const open=call*(.278+.017*sin(u*15))+.128*aperture+.315*protest
      jaw.rotation.x=open
      jaw.position.copy(jawRest).sub(jawHinge).applyQuaternion(jaw.quaternion).add(jawHinge)
      // Tuck the lower lip behind the pads as the two lips separate.
      jaw.position.z-=(.007+.008*(1-smooth(open/.175)))*smooth(open/.034)
      jaw.scale.copy(jawSize)
    }else{
      const mouth=call*(.681+.067*sin(u*15))+.469*aperture+.978*protest
      jaw.position.set(0,-.175,.266+.066*smooth(mouth*3.1))
      jaw.scale.set(.88,.015+mouth,.94)
    }
    function blink(period,phase) {
      if(hero){
        // Close quickly, rest briefly, then open more slowly. Vary the
        // duration per blink without depending on the render frame rate.
        const cycle=Math.floor((t+phase)/period)
        const age=((t+phase)%period)/(.99+.15*sin(cycle*4.35+phase))
        return smooth(age/.082)*(1-smooth((age-.114)/.142))
      }
      const elapsed=((t+phase)%period)-.103
      return 1-smooth((abs(elapsed)-.013)/.09)
    }
    const closed=max(.975*(pose?.blink||0),blink(4.783,1.95),blink(6.13,.36),nap*(1-(visit?.look||0)),waking.eyes,care.blink,.21*protest,.43*refuse,purr*(.975-.026*cos(t*4.88)),.23*roll+.76*cheek)
    for(let k=0;k<2;k++) {
      const dir=k?1:-1, ear=ears[k], eye=eyes[k], lid=lids[k]
      const twitch=max(0,sin(t*1.427+dir*1.26))**24*sin(t*32)
      const swivel=limit((gazeYaw-turn)*tracking+.061*glance*look+.116*turn,.285)
      const aperture=(hero?.964:1)-.073*(1-curiosity)*(1-tracking)+.017*tracking+.039*airborneWeight+
        dir*(.027*sin(t*2.47)+.029*turn)-.098*sniff
      ear.position.set(dir*(landmarks.earRoot[0]-(hero?.007:0)),landmarks.earRoot[1]-(hero?.0195:0),landmarks.earRoot[2]-(hero?.046:0))
      if(hero)ear.scale.set(1.026,.929,.766)
      ear.rotation.set((hero?.488:0)-.16*running+.157*twitch-.17*(down-loaf)-(dir===side?.45*care.fold:0)-.74*foldSide-.614*protest-(dir>0?.527*refuse:0)-.267*airborneWeight+.105*tracking,dir*((hero?.732:.297)+.244*twitch)+swivel,
        -dir*(.186+(dir<0?.052:.013)+.128*(down-loaf)+.18*foldSide+.476*protest+.115*running-.09*call+.034*sin(t*2.52+k)-.093*tracking+.11*airborneWeight))
      // In the relaxed, level gaze the pinnae fan out from the crown.
      // Release each pinna to the fold of a wash, roll or landing.
      if(hero){
        ear.rotation.z-=dir*(.013+.090*tracking)*(1-down+loaf)*(1-wash)*(1-airborneWeight)*(1-protest)
        // The near ear folds back before the outer edge touches the floor.
        ear.rotation.x-=.154*foldSide+.088*roll*flank
        const rest=clamp(1-aperture-4.8*(gaze.y-.006))
        closeEye(eye,lid,dir,mix(rest,1,clamp(1.04*closed)))
      }else{
        eye.position.set(dir*.113,.021,.212-.043*smooth((closed-.753)/.145))
        eye.scale.set(1,max(.001,1-closed*1.1)*aperture,1-.38*closed)
        lid.position.set(dir*.113,.021,.212)
        lid.rotation.set(0,0,0)
        lid.scale.setScalar(.001+smooth((closed-.476)/.277))
      }
    }
    fans?.pose(dt,focus,sniff,limit(gazeYaw*tracking+turn*.36,1),nap,running,protest,care)
    scarf.position.copy(chest).lerp(head.position,.401)
    scarf.position.z-=.018-.036*reach+.071*wash+.023*care.duck
    scarf.position.y+=.023*reach-.063*wash-.016*care.duck
    scarf.scale.set(.97+.043*wash,.91-.133*down,.976-.06*down-.031*wash)
    scarf.rotation.set(-.318*sit+.681*wash+.292*reach+.536*down-.298*loaf-.202*suspension,turn*.22,lean)
    if(wash)washCare.collar(neck,scarf,chest,head,care)
    if(recline)sideCare.cloth(scarf,chest,head)
    for(let k=0;k<ties.length;k++) {
      // The knot sits on the shoulder. Fold one end along the nape and
      // the other down the ribs, with only a little lift in a gallop.
      ties[k].position.set(.138,.102,-.119)
      const fall=-.16-.44*recline-.59*foldSide-.274*flank-.32*down-.39*sit+.081*reach
      ties[k].rotation.set(fall-.157*k+.064*running+.034*sin(t*8-k)*running+.017*sin(t*3.4-k),
        .076-k*.161+.018*sin(t*2)+.286*lastTurn,-.714+.16*k)
    }

    // A quiet back still needs a full reach. Move the resting paw
    // offsets out of the way as the steps lengthen.
    const placingFeet=mix(activity,1,careful)
    const extent=.5*strideSpeed*duty/cadence*placingFeet
    const heading=root.rotation.y,c=cos(heading),s=sin(heading)
    // Turn along a narrow backrest. Centre the stance before shortening
    // any reach, so a paw never has to cross under the opposite shoulder.
    end.set(0,0,0)
    if(cushion) {
      const {left,right,front,back}=cushion
      const w=right-left,d=back-front
      const angle=d<.16?atan2(c*Math.sign(s||1),abs(s)):w<.16?atan2(-s*Math.sign(c||1),abs(c)):0
      const fx=sin(heading+angle),fz=cos(heading+angle)
      const mid=action==='stretch'?.107:0,span=action==='stretch'?.326:.249
      const rx=max(0,w*.5-abs(fx)*span-abs(fz)*.075)
      const rz=max(0,d*.5-abs(fz)*span-abs(fx)*.075)
      const x=(left+right)*.5-root.position.x-fx*mid
      const z=(front+back)*.5-root.position.z-fz*mid
      end.set(x-limit(x,rx),angle,z-limit(z,rz))
    }
    if(cushion||cushionShift.lengthSq()>1e-10) {
      cushionShift.lerp(end,response(26))
      mesh.position.x+=(c*cushionShift.x-s*cushionShift.z)/scale
      mesh.position.z+=(s*cushionShift.x+c*cushionShift.z)/scale
      mesh.rotation.y+=cushionShift.y
    }
    // The motor carries the root from .321 short of the edge to .767
    // beyond it. Subtract that travel from each stationary footfall.
    const bankHeight=hauling?pose.terrain?.base(root.position.x+.51*s,root.position.z+.51*c):null
    const deckY=((bankHeight??root.position.y)-root.position.y)/scale-mesh.position.y
    const pullLength=1.088/scale,travelOnDeck=pullLength*(1-swimming)
    // Even a short, tentative step needs time to set down. A speed-only
    // blend loses that interval at low throttle. Keep the support paws
    // planted until the free pair has had time to reach the ground.
    const stepping=drive>=.11||movingRoot&&(wanted!=null||speed>=running)
    striding=mobile&&(stepping||striding&&(running>.004||braking>0&&braking<1))
    const released=wanted==null&&(wanted===null||abs(steering)<.82)&&(!movingRoot||running>speed*1.28+.004)
    const slowing=!pushOff&&striding&&drive<.11&&(released||braking>0)
    braking=slowing?min(1,braking+dt/.24):0
    const planted=max(activity,1-smooth((braking-.48)/.52))
    // A released stick can leave one or two coasting frames below the
    // motion threshold. Keep the same footprints until braking takes over.
    const coasting=striding&&speed<running
    const leavingSeat=striding&&placing>.001
    const afterSit=placing>.0001
    const walking=mobile&&(slowing||pushOff||movingRoot&&(coasting||leavingSeat||wanted!=null||activity>.03||gait>.98&&speed>running))
    const gripWeight=max(smooth((drive-.012)/.097),pivot)*smooth((activity-.03)/.57)
    const traction=slowing?max(gripWeight,1-smooth(braking/.48)):gripWeight
    for(const {front,sign,upper,knee,ankle,heel,paw,chain} of limbs) {
      const base=front?chest:hip, flip=front?1:-1
      const footIndex=(front?0:2)+(sign>0?0:1)
      const terrain=contact[footIndex]
      // Hind then fore on the same side, then nearly diagonal pairs.
      // Draw the pairs together for a gallop without ever reversing a foot.
      const pin=plants[footIndex]
      const inside=max(0,sign*curve),outside=max(0,-sign*curve)
      const legDuty=duty*(1-.14*inside)
      const offset=(sign>0?0:.5)+(1-pivot)*sign*.193*gallop+(front?0:hindPhase)
      if(!initialized||pushOff)pin.offset=offset
      else if(!pin.held)pin.offset+=limit(offset-pin.offset,advance*.59*smooth((1-pin.phase)/.201))
      const phase=(stride+pin.offset)%1
      const landing=!pushOff&&pin.phase>phase+.5
      const firstPlant=landing&&pin.first>0
      const x=sign*(front?.144:.149),z=base.z+(front?.014:-.011)
      const home=front?.462:-.591,centre=curve*(front?.116:.061)
      if(pushOff){
        // The feet already under him remain in world space until their
        // own toe-off. Preserve the other two origins through first swing.
        const a=cos(prevYaw),b=sin(prevYaw)
        const {x,z}=paw.position
        pin.held=phase<legDuty
        pin.duty=legDuty
        pin.first=pin.held?0:1-phase+advance
        pin.x=pin.held?prevX+scale*(a*x+b*z):x
        pin.z=pin.held?prevZ+scale*(a*z-b*x):z
        pin.exitLift=fromSeat?max(0,paw.position.y-terrain):null
        pin.yaw=prevYaw+paw.rotation.y
        pin.dx=pin.dz=pin.twist=0
      }else if(landing||!walking){
        pin.first=0
        pin.exitLift=null
      }
      // A braking cat finishes the step already in the air. Extending its
      // contact phase mid-swing would pull the foot back onto the ground.
      if(landing||!walking||!initialized)pin.duty=legDuty
      else if(pin.held)pin.duty=min(pin.duty,max(legDuty,phase-.033))
      if(pin.held&&walking&&!slowing&&!landing&&phase<pin.duty){
        const dx=(pin.x-root.position.x)/scale,dz=(pin.z-root.position.z)/scale
        const across=sign*(c*dx-s*dz-centre),along=s*dx+c*dz-home
        if(across<.042||across>.462||abs(along)>.623||abs(pin.yaw-heading)>.736)
          pin.duty=max(.001,phase-.038)
      }
      const swing=max(0,(phase-pin.duty)/(1-pin.duty))
      const arc=sin(PI*swing)
      // Roll just past the arc's endpoint so the free foot is moving
      // backwards again by the instant it takes weight.
      const rollThrough=.266*(1-pin.duty)/max(.25,duty)*sin(tau*swing)*exp(-21*swing*(1-swing))
      const sweep=phase<pin.duty?1-2*phase/pin.duty:-cos(PI*swing)-rollThrough
      const step=extent*sweep*mix(min(1,pin.duty/duty),1-.14*inside,smooth(swing))
      // Pick up the wrist before the hind foot reaches the old foreprint.
      // The toes trail beneath the carpus, then uncurl for a level landing.
      const upstroke=front?sin(PI*(swing+(.191-.106*gallop)*arc*(1-swing))):arc
      const fold=front?activity*sq(upstroke)*(1-smooth((swing-.221)/.356)):0
      const lift=activity*sq(upstroke)*(.112+.062*drive+.059*gallop)*(1+.143*cos(PI*swing))
      const knead=front?purr*max(0,sin(t*7.21+.147*cos(t*2.55))*sign):0
      const groom=front&&sign===side?care.hold:0
      // A level pounce lands at .485 s. Open the forefeet first, then
      // bring the hind pads down as the body reaches the floor.
      const extension=pouncing?1-smooth((u-(front?.292:.321))/.164):1
      const extended=front?(sign>0?waking.left:waking.right):0
      const flexToe=front?(sign>0?waking.kneadL:waking.kneadR):0
      // The white wrist folds back over the extended marked foreleg.
      // The hocks lengthen a little later, then gather before he rises.
      const marked=sign>0
      const unfold=front?relax:flank*smooth((rollTime-(marked?1.12:1.24))/.93)*smooth((4.35-rollTime)/.77)
      upper.set(base.x+x,base.y-(front?.035:.018)+.39*(terrain-(front?frontHeight:hindHeight)),z+.118*step)
      upper.x-=dampSide
      upper.z-=x*curve*(front?.345:-.312)
      upper.y-=x*bank
      let pz=z+step+(front?.057+.482*reach+.146*sit+.24*nap+.292*jump:-.015+.29*sit+.182*(nap+loaf)-.142*jump)
        +flying*extension*flip*.336+knead*.043
      let py=lift+(.226*flying+.083*jump)*extension+.068*knead
      let px=x+sign*(.027*nap+.033*lift-.001*loaf+(front?-.048*extended:0))
      // When his weight settles the white paw stands just behind the
      // marked one. Bring the free hind foot back beneath the rump.
      const restZ=hero?(front?-.016+.043*sign:-.031-.168*sign)
        :(front?-.047+.038*sign:.028-.226*sign)
      // At rest the wrists draw in under the brisket. Let each
      // free foot return here on the last step, before it takes weight.
      const gather=front&&hero?.051*sign:0
      px-=gather*settled*(1-placingFeet)
      pz+=idle*gait*(1-reach)*(1-placingFeet)*restZ
      let seatLift=0
      if(fitting||placing>.001){
        // The trailing hind paw has a longer trip than the other three.
        // Bring it forward under the hip while the chest carries the load.
        // The lead forepaw waits until the hocks begin to take weight.
        const since=sitCue.frame-(front?(sign>0?41:46):(sign>0?31:37))
        let plant=fitting?smooth(since/(front?4.8:sign>0?6.4:4.2)):pin.seat
        // A second press can reverse a half-finished step in either
        // direction. Resume each paw from its own point on the arc.
        if(startPlacement)pin.seatStart=fromSeat?pin.seat:null
        const returning=pin.seatStart!=null
        if(returning&&(rising||fitting)){
          const span=front?.161:sign>0?.258:.192
          if(rising){
            // The trailing hind foot leads. Each forepaw follows the
            // opposite hock. A pad already off the floor needn't wait.
            const delay=front?(sign>0?.365:.113):(sign>0?.023:.291)
            const start=delay*smooth((pin.seatStart-.92)/.08)
            plant=pin.seatStart*(1-smooth((riseTime-start)/span))
          }else if(pin.seatStart)plant=mix(pin.seatStart,1,smooth(u/span))
        }
        pin.seat=plant
        const weight=returning?(rising||fitting?1:smooth(placing)):placing
        const share=weight*idle*floor*(1-activity)*(1-roll)
        const travel=(front?-.069:.369)-restZ
        // Keep the wrists narrow until their own lift, then let the
        // fitted chest motion carry them once both pads have landed.
        const spread=returning&&!fitting?1:1-smooth((sitCue.frame-51)/3)
        px+=share*gather*(plant-sit)*spread
        pz+=share*(travel*(plant-sit)-(front?.041*weightShift:0))
        if(!walking&&plant<1)seatLift=share*(front?.061:sign>0?.133:.071)*sin(PI*plant)
      }
      // If movement interrupts a lift, put the free paw down at the
      // same speed as the other settling steps before it takes weight.
      if(walking&&pin.exitLift){
        pin.exitLift=max(0,pin.exitLift-1.14*dt)
        seatLift=max(0,pin.exitLift-py)
      }
      px+=sign*.122*seatLift
      py+=seatLift
      // Keep the arch in the back and draw the free paw beneath the body.
      pz+=(front?.078:-.084)*arch-flip*.122*max(0,arch)*sq(arc)
      if(front&&(extended||reach)){
        // Reach first and settle the pads, then let the shoulder pass over
        // the planted feet. A tiny alternate press fans the toes.
        pz+=.482*(extended-reach)+.017*flexToe
        pz=mix(pz,1.026+.033*sign+.012*flexToe,extended)
        py+=.081*sin(PI*extended)+.018*flexToe
      }
      const placePaw=front?smooth((loafing-(sign>0?.08:.298))/.422):0
      const bracePaw=placePaw*restWeight
      const reachArc=sin(PI*placePaw)*restWeight
      if(front&&doze){
        px-=sign*.082*doze
        pz+=doze*(sign<0?.162:.048)
      }
      if(bracePaw){
        // Long parallel forearms. Leave a finger's width between his paws,
        // with a slight offset to avoid mirror symmetry.
        px=mix(px,sign*.132,bracePaw)
        pz=mix(pz,.91+sign*.018-.038*restFloor,bracePaw)
        py+=.087*reachArc
      }
      py+=terrain
      paw.rotation.set(1.59*seatLift+.386*fold+(.303+.073*gallop)*sin(tau*swing)*arc*activity-.248*flying*extension*flip+.319*knead-.326*reachArc
          -.842*sin(PI*extended)-.208*flexToe,
        sign*(.078+.184*nap-.054*bracePaw),0)
      if(roll){
        // Hold three pads in place while the trailing foot steps up.
        const load=idle*floor*(1-placingFeet)
        px-=load*gather*roll*(2-roll)
        pz+=load*roll*(restZ-(front?0:.034))
        if(!front&&marked){
          const plant=smooth((roll-.042)/.852)
          pz+=plant*(-.429-home-restZ)
          py+=.094*sin(PI*plant)
        }
        const x=front?(marked?.072:-.011):(marked?.074:.114)
        const z=front?(marked?.383:.431):(marked?-.258:-.087)
        const y=front?(marked?-.359:-.151):(marked?-.438:-.396)
        px=mix(px,x,unfold)+(marked?.039*smooth((unfold-.64)/.36):0)
        if(marked)py+=flank*(front?.082:.117)*(1-unfold)
        py=mix(py,y+terrain,unfold)
        pz=mix(pz,z,unfold)
        paw.rotation.x+=unfold*(front?(marked?1.26:2.5):.91)
        paw.rotation.y-=sign*.078*unfold
      }
      paw.position.set(px,py,pz)
      if(airborneWeight) {
        const k=airbornePose
        const scramble=sin(t*14.1+sign*PI*.5)*suspension
        const height=front?k[6]+.019*sign*trailing:k[8]+.061*scramble-.041*sign*trailing
        const advance=front?k[7]+.028*sign*trailing:k[9]+.095*scramble+.065*sign*trailing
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
      // The front feet lead into a bend, the hind feet step around the
      // other way. Shorter, wider placements let him pivot on a tight turn.
      if(walking) {
        const ahead=steering*duty/(2*cadence)*activity
        const swivel=curve*(front?.252:-.174)
        px=centre+sign*max(.051,sign*(px+limit(ahead*(front?.79:-.387),.166)*sweep)+.042*pivot+.068*outside*arc)
        pz+=.052*fold-x*(ahead*sweep+swivel)
        if(!front)pz-=.092*placingFeet*(1-gallop)*(1-pivot)
        // Keep the outer reach under the chin as the head looks inwards.
        if(front)pz-=max(0,step)*(.074+.181*crouch+.077*outside)
        paw.rotation.y+=ahead*sweep+swivel
        const open=pin.first?smooth(1-(1-phase)/pin.first):1
        if(pin.first){
          px=mix(pin.x,px,open)
          pz=mix(pin.z,pz,open)
        }
        // Even a slow start must clear the floor on the first swing.
        if(pin.exitLift!=null)py+=.069*(1-activity)*(pin.first?sin(PI*open):arc)
      }
      // On a slow turning rise, stride length can change under the pad
      // before it has lifted. Keep its world anchor until it clears.
      const toeOff=afterSit&&!slowing&&swing>0&&swing<.15
      const toeLoaded=toeOff&&!pin.first&&py-terrain<.002
      const anchored=pin.held||toeLoaded
      // Save each landing in world space. Undo the root's translation and
      // yaw for as long as this foot supports the cat. The vertical solve
      // above still follows the individual stair or slope under each pad.
      const contactPhase=phase<pin.duty||slowing&&pin.held
      if(walking&&(anchored||contactPhase&&landing&&(!slowing||traction>.86))) {
        if(!anchored) {
          pin.x=root.position.x+scale*(c*px+s*pz)
          pin.z=root.position.z+scale*(c*pz-s*px)
          pin.yaw=heading+paw.rotation.y
          // A late frame can contain almost the entire landing. Preserve
          // the previous toe location if it was already touching down.
          const toe=feet[footIndex]
          // The first plant still needs room to take the turn.
          const down=afterSit?1-smooth((toe.y-terrain-.001)/.002):0
          const near=max(smooth((pin.phase-.96)/.04),firstPlant?.9*down:down)
          if(near){
            const a=cos(prevYaw),b=sin(prevYaw)
            pin.x=mix(pin.x,prevX+scale*(a*toe.x+b*toe.z-.086*sin(pin.yaw)),near)
            pin.z=mix(pin.z,prevZ+scale*(a*toe.z-b*toe.x-.086*cos(pin.yaw)),near)
          }
          if(traction>.56)footfalls.push(sign)
        }
        const dx=(pin.x-root.position.x)/scale,dz=(pin.z-root.position.z)/scale
        const localX=c*dx-s*dz,localZ=s*dx+c*dz
        // A hard reversal releases the old foothold before the leg crosses
        // the other one. Carry the residual correction into toe-off.
        const settle=contactPhase||toeLoaded?1:1-smooth(swing*12)
        pin.dx=mix(pin.dx,(localX-px)*planted,settle)
        pin.dz=mix(pin.dz,(localZ-pz)*planted,settle)
        const twist=pin.yaw-heading-paw.rotation.y
        pin.twist=atan2(sin(twist),cos(twist))*planted
        pin.held=contactPhase
      }else{
        pin.held=false
        if(!walking||swing>.46)pin.dx=pin.dz=pin.twist=0
      }
      if(walking) {
        const release=pin.held||toeLoaded?1:1-smooth(swing/.46)
        const across=sign*(px+release*pin.dx-centre),along=pz+release*pin.dz-home
        px=centre+sign*max(.034,across)
        pz=home+limit(along,.637)
        // A pivot can reach the leg limit on the very frame of toe-off.
        // Lift the pad in proportion to the travel the clamps took up.
        if(toeOff){
          const blocked=max(0,.034-across,abs(along)-.637)
          py=max(py,terrain+min(.022,.16*blocked))
        }
        paw.rotation.y=limit(paw.rotation.y+release*pin.twist,.749)
        // Set the free feet down first. The feet bearing weight can then
        // lift for their last short steps into the resting stance.
        if(slowing){
          if(pin.held){
            py=terrain+.26*planted*(1-planted)
            paw.rotation.x=0
          }else{
            const settle=1-traction
            px=mix(px,x-gather,settle)
            py=mix(py,terrain,settle)+.152*settle*traction
            pz=mix(pz,home+restZ,settle)
            paw.rotation.x*=traction
          }
        }
        paw.position.set(px,py,pz)
      }
      if(wading){
        const paddle=stroke+(front?0:2.65)+(sign<0?PI:0)
        const sweep=cos(paddle),recovery=-sin(paddle)
        const y=front?.389+.178*recovery:.248+.123*recovery
        const zTarget=front?.492+.176*sweep:-.717+.237*sweep
        px=mix(px,sign*(.166+.034*(1-recovery)),swimming)
        py=mix(py,y,swimming)
        pz=mix(pz,zTarget,swimming)
        paw.rotation.x=mix(paw.rotation.x,.413-.375*recovery,swimming)
        paw.rotation.y*=1-swimming
        if(front&&reachingBank){
          // Fold the wrists on the final stroke before reaching up.
          py=mix(py,.792+.041*sign,reachingBank)
          pz=mix(pz,.462,reachingBank)
          paw.rotation.x*=1-.82*reachingBank
        }
        if(hauling){
          // Lift each pad on the water side before carrying it over the
          // coping. The front pair take two short steps, the rear one.
          const u=haul-(sign>0?0:front?.038:.045)
          const lift=smooth((u-(front?0:.245))/(front?.076:.154))
          const reach=smooth((u-(front?.073:.392))/(front?.086:.174))
          const settle=smooth((u-(front?.138:.519))/(front?.063:.073))
          const step=smooth((u-(front?.339:.657))/(front?.218:.247))
          const follow=front?smooth((u-.679)/.217):0
          const rim=front?.997+.017*sign:1.091+.031*sign
          const finish=pullLength+home+restZ
          const target=mix(mix(rim,front?2.193+.047*sign:finish,step),finish,follow)
          px=mix(px,sign*mix(.196,front?.144:.149,front?follow:step),lift)
          py=mix(py,deckY+.086*(1-settle)+.133*sin(PI*step)+.098*sin(PI*follow),lift)
          pz=mix(mix(pz,front?.466:-.805,lift),target-travelOnDeck,reach)
          paw.rotation.x=mix(paw.rotation.x,.166*sin(tau*step)+.149*sin(tau*follow),lift)
          paw.rotation.y=mix(paw.rotation.y,sign*.078,lift)
        }
        paw.position.set(px,py,pz)
      }
      if(groom){
        washCare.foot(paw,chest,head,care)
        px=paw.position.x;py=paw.position.y;pz=paw.position.z
      }
      const swipe=front&&stalk?.paw(sign,paw,walking,swing,pin.duty,cadence,terrain)
      if(perched||recline||front&&stalk){
        if(perched)perch.foot(front,sign,paw)
        else if(recline)sideCare.foot(front,sign,paw,terrain)
        px=paw.position.x
        py=paw.position.y
        pz=paw.position.z
      }
      if(cushion) {
        const {left,right,front,back}=cushion
        const a=cos(heading+cushionShift.y),b=sin(heading+cushionShift.y)
        end.set(0,0,.086).applyQuaternion(paw.quaternion).add(paw.position)
        const x=root.position.x+cushionShift.x+scale*(a*end.x+b*end.z)
        const z=root.position.z+cushionShift.z+scale*(a*end.z-b*end.x)
        const dx=max(left,min(right,x))-x,dz=max(front,min(back,z))-z
        const weight=smooth(u/.21)/scale
        px=paw.position.x+=weight*(a*dx-b*dz)
        pz=paw.position.z+=weight*(a*dz+b*dx)
      }
      pin.phase=phase
      feet[footIndex].set(0,0,.086).applyQuaternion(paw.quaternion).add(paw.position)
      heel.set(0,.058,.007).applyQuaternion(paw.quaternion).add(paw.position)
      const back=front?.006:.058
      ankle.set(mix(px,base.x+x,.156),
        py+(front?.165:.257)-.068*nap-.043*sit+.034*lift-.076*reach,
        pz-back+.013*step-(front?0:.054)*gait*(1-activity)-.038*nap-.056*sit-.082*lift)
      if(hero&&!front&&sign>0)ankle.z+=.102*idle*gait*(1-activity)*(1-reach)*(1-placingFeet)
      if(front&&activity){
        const glide=Math.tanh((pz-home)*2.37)*activity
        upper.z+=.122*glide
        upper.y+=.024*fold-.035*glide*glide
        ankle.z+=.101*fold
        ankle.y+=.027*fold
      }
      if(airborneWeight) {
        // Keep the wrist above the extended toes. The hock sweeps
        // forward of the rear paw as it leaves the ground.
        const high=front?smooth((py-upper.y+.304)/.457)*(1-.6*trailing):0
        ankle.lerp(end.set(px,py+mix(front?.127:.203-.04*trailing,-.158,high),
          pz-(front?.136:.081-.235*trailing)),airborneWeight)
      }
      if(swipe)ankle.lerp(end.set(px-.079*sign,py-.13,pz-.107),swipe)
      const start=upper, stop=ankle
      const dy=start.y-stop.y,dz=stop.z-start.z
      const span=max(.001,hypot(dy,dz))
      const slack=sq(front?.315:.29)-.25*span*span
      const flex=sqrt(max(.001,slack))
      // Give the load-bearing elbow some suspension even at maximum
      // extension. Rounding the transition also avoids a locked joint.
      const bend=front?mix(-.373*flex,-.452*sqrt(.009+.5*(slack+sqrt(sq(slack)+.00032)))-.015*fold,activity):.91*flex
      knee.set(mix(start.x,stop.x,.44)+sign*(.014+.062*nap),
        max(.104-.73*airborneWeight,mix(start.y,stop.y,.48)+bend*dz/span),
        mix(start.z,stop.z,.48)+bend*dy/span)
      if(groom)washCare.arm(upper,knee,ankle,paw,care)
      if(front && bracePaw){
        const settle=bracePaw*(.22+.78*foldChest)
        knee.lerp(end.set(sign*(.169+.016*restFloor),.078,z-.053),settle)
        ankle.lerp(end.set(px+sign*.009,.055,pz-.127),settle)
      }
      if(front&&doze){
        ankle.lerp(end.set(px+.014*sign,.070,pz-.108),doze)
        knee.lerp(end.set(.167*sign,.097,z-.056),doze)
      }
      if(front && suspension) {
        knee.lerp(end.set(upper.x+sign*.038,mix(upper.y,ankle.y,.39)-.135,
          mix(upper.z,ankle.z,.58)),suspension)
      }
      if(!front) {
        // Fold the hind legs alongside the belly when sitting or asleep.
        knee.lerp(end.set(x*1.10,.207-.053*(nap+loaf),z+.248),sit+nap+loaf)
        ankle.lerp(end.set(x,.082,z+.038),sit+nap+loaf)
        if(folded){
          ankle.y-=.014*folded
          ankle.z-=.052*folded
          knee.x+=.018*sign*folded
        }
      }
      if(roll){
        if(front){
          knee.lerp(end.set(x,.142,z-.268),roll)
          ankle.lerp(end.set(x,.109,marked?.391:.318),roll)
          knee.lerp(end.set(marked?.15:-.131,.087,marked?.254:.246),unfold)
          ankle.lerp(end.set(marked?.118:-.071,marked?-.231:-.113,marked?.363:.548),unfold)
        }else{
          knee.lerp(end.set(x*1.1,.222,z+.211),roll)
          ankle.lerp(end.set(x,.105+.076*flank,z-.103),roll)
          knee.lerp(end.set(marked?.137:-.098,.066,marked?-.392:-.282),unfold)
          ankle.lerp(end.set(marked?.129:.034,-.213,marked?-.403:-.266),unfold)
        }
      }
      if(perched)perch.limb(front,sign,base,knee,ankle,paw)
      if(recline)sideCare.limb(front,sign,base,upper,knee,ankle,paw,terrain)
      // The caudal flexors now support the weight of a folded foreleg.
      // Allow their measured depth without moving the planted pads.
      // A raised wrist or a foot hanging over a lip is unsupported.
      if(hero&&front&&(bracePaw||recline||perched)){
        const weight=max(bracePaw,recline,perched||0)
        const support=weight*smooth((.235-knee.y+terrain)/.11)*smooth((.112-abs(py-terrain))/.095)
        knee.y+=.014*support
        ankle.y+=.011*support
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
        if(recline)sideCare.orient(chain[i],dx,dy,dz)
      }
      // The seated thigh rolls over the shin and up against the ribs.
      // Shape the interior sections after solving their tangents so the
      // hip and planted hock keep their frames. The left leg trails in bind.
      if(!front&&restFloor&&sit>.001){
        const support=restFloor*smooth(sit),rise=.128+.028*fur+.016*sign
        for(let i=1;i<2*subdivisions;i++){
          const f=i/subdivisions,w=support*smooth(1-abs(f-1))
          const thigh=(2-f)*w,bone=chain[i]
          bone.position.x+=.024*sign*thigh
          bone.position.y+=rise*(w+2*thigh)/3
          bone.position.z+=(.19-.012*sign)*thigh
          bone.rotateY(.28*sign*w)
        }
      }
    }
    care.flatten=.56*protest+.142*flank+.325*swimming
    // Hummer only needs the protruding tongue for grooming.
    details.pose(hip,chest,neck,torso,limbs,care,turn*(1-.69*care.flank),arch,sit,down,activity,airborneWeight,hero?0:call,t)
    // The chest fur hangs below the spine in stance and lies flat
    // in water. Keep the wet outline, width and paw geometry unchanged.
    if(hero){
      const drape=fur*clamp(gait)*(1-recline)*(1-airborneWeight)*(1-reach)*(1-swimming)
      ribs.position.y-=.017*drape
      lumbar.position.y-=.012*drape
      ribs.scale.y*=1+.063*drape
      lumbar.scale.y*=1+.039*drape
    }
    // The GLB blends the rump, waist and ribs along the back. Bow the
    // centreline away from the inside shoulder and turn each section onto
    // its own tangent. The tail leaves the pelvis on the trailing tangent.
    if(curve){
      torso.rotateY(-.378*curve)
      lumbar.position.x-=.066*curve
      lumbar.rotateY(-.124*curve)
      ribs.position.x-=.072*curve
      ribs.rotateY(.181*curve)
      for(let i=0;i<2;i++){
        blades[i].position.z+=(i?-.036:.036)*curve
        blades[i].rotateY(.254*curve)
      }
    }
    // The thorax rests on the floor. Compress the loose belly fur between
    // ribs and hocks while keeping the spine long and the paws independent.
    lumbar.position.y-=mix(.046*loaf,.086,recline)
    lumbar.position.y-=(.056+(1-fur)*.022)*nap*restFloor
    ribs.position.y-=.008*kneeling
    if(recline)ribs.rotateZ(-hipTurn*.38)
    // A small arc remains in the waist as he lets the hocks out.
    lumbar.position.y+=.045*relax
    if(roll)mesh.position.y=groundRoll(theta,roll,bankRoll?.align(roll,heading),1-fur)*(1-airborneWeight*flying)
    whiskerFloor.set(sin(theta),cos(theta),mesh.position.y)
    if(roll&&bankRoll){
      mesh.position.applyQuaternion(bankRoll.incline)
      mesh.quaternion.premultiply(bankRoll.incline)
    }
    tailMotion.update({t,dt,pose,hip,torso,curve,lastTurn,bearing,yawSpeed,running,crouch,jump,flying,roll,
      airborneWeight,stalk,curiosity,tracking,call,purr,protest,refuse,replyAge,fitting,u,sitCue,
      idle,floor,reach,press,vy,mode,sit,nap,loaf,recline,wading,suspension,gait,beat,
      perched,swimming,theta,fur,uncurl:rising&&speed===0?riseTime:0})
    initialized=true
  }
  update(0,0)
  return {root,update,setFur:coatLength,feet,head,ears,react,washSide,steps:footfalls}
}
