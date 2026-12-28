// One woven cotton spread at the centre of the amphitheatre. Its centre
// sits between the two rows of sleeping cats. Units here precede the X flip
// in campus.mjs. Use the same light and contact shadows as the surrounding
// stone. No screen-space overlay or extra texture fetch on other surfaces.
export function catnap(T,scene,centre,terrain,petal,random){
  const cloth=document.createElement('canvas')
  cloth.width=768
  cloth.height=576
  const g=cloth.getContext('2d')
  const cotton='#ecd7ae',indigo='#174150',turmeric='#e6ac52',brick='#b55639',lagoon='#427e83'
  function patch(ink,x,y,w,h){
    g.fillStyle=ink
    g.fillRect(x,y,w,h)
  }
  function edge(offset,width,color){
    const d=offset*2
    patch(color,offset,offset,768-d,width)
    patch(color,offset,576-offset-width,768-d,width)
    patch(color,offset,offset,width,576-d)
    patch(color,768-offset-width,offset,width,576-d)
  }
  function eye(x,y,r,ink){
    // Stepped diamonds follow the warp and weft.
    for(let i=1;i<=r;i+=2) {
      patch(ink,x-r+i-1,y+i-1,(r-i+1)*2,2)
      patch(ink,x-r+i-1,y-i-1,(r-i+1)*2,2)
    }
  }
  patch(lagoon,0,0,768,576)
  for(let i=0;i<12;i++){
    patch('#3767784d',0,i*48,768,18)
    patch('#bbd2ab24',0,i*48+20,768,2)
  }
  for(let x=96;x<=672;x+=48)for(let y=96;y<=480;y+=48)
    eye(x,y,3,(x+y)%96===0?'#c6d1ab96':'#23576966')
  edge(0,58,indigo)
  for(const [inset,width,color] of [
    [4,3,cotton],[10,3,brick],[15,2,turmeric],[18,4,lagoon],
    [42,4,lagoon],[47,2,turmeric],[51,4,cotton],[61,2,cotton],[66,1,indigo]
  ])edge(inset,width,color)
  function knot(x,y,i){
    eye(x,y,9,i%3?cotton:turmeric)
    eye(x,y,5,i%3?brick:indigo)
  }
  for(const y of [32,544])for(let x=32;x<=736;x+=22)knot(x,y,(x-32)/22)
  for(const x of [32,736])for(let y=56;y<=520;y+=24)knot(x,y,(y-32)/24)
  for(let j=0;j<576;j++){
    g.globalAlpha=.016+random()*.046
    patch(j%2?'#fff5d0':'#172137',0,j,768,1)
  }
  for(let j=0;j<768;j++){
    g.globalAlpha=.009+random()*.018
    patch(j%2?'#fff5d0':'#172137',j,0,1,576)
  }
  const tex=new T.CanvasTexture(cloth)
  tex.colorSpace=T.SRGBColorSpace
  tex.anisotropy=4
  const pos=[],uv=[],tri=[],shade=[]
  function point(x,z,y,u,v,k=1){
    pos.push(x,y,z)
    uv.push(u,v)
    shade.push(k,k,k)
    return pos.length/3-1
  }
  const w=1.77,h=1.33
  const rim=(x,z)=>.005+.005*Math.sin(17*x+4*z)+.003*Math.cos(8*z-9*x)
  const mx=36,mz=28
  for(let j=0;j<=mz;j++)for(let i=0;i<=mx;i++){
    const u=i/mx,v=j/mz,x=(2*u-1)*w,z=(2*v-1)*h
    const edge=Math.max(Math.abs(2*u-1),Math.abs(2*v-1))**9
    const fold=Math.sin(18*x+7*z+3)*Math.cos(13*z-x)
    // The flat centre stays below the paw stamps at .008 world units.
    const y=.0045+.001*fold+edge*rim(x,z)
    const a=point(x+.008*Math.sin(6*z+x),z+.012*Math.cos(4*x-z),y,u,v,1+.082*edge*fold)
    if(i&&j)tri.push(a-mx-2,a-1,a,a-mx-2,a,a-mx-1)
  }
  // Paired cotton ties fan away from the two short ends.
  for(const s of [-1,1])for(let i=1;i<84;i++){
    const z=(i/42-1)*h,x=s*w+.008*Math.sin(6*z+s*w)
    const base=z+.012*Math.cos(4*s*w-z)
    const root=point(x-.003*s,base-.009,.006+rim(s*w,z),.007,.5,.89)
    point(x-.003*s,base+.009,.006+rim(s*w,z),.007,.5)
    const tip=x+s*(.04+.041*random()),dz=(random()-.5)*.032
    point(tip,base+dz-.006,.004,.007,.5,.8)
    point(tip,base+dz+.006,.004,.007,.5,.9)
    if(s>0)tri.push(root,root+1,root+2,root+2,root+1,root+3)
    else tri.push(root,root+2,root+1,root+2,root+3,root+1)
  }
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(pos,3))
  geo.setAttribute('color',new T.Float32BufferAttribute(shade,3))
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  geo.setIndex(tri)
  geo.computeVertexNormals()
  const mesh=new T.Mesh(geo,new T.MeshStandardMaterial({map:tex,roughness:1,vertexColors:true}))
  mesh.name='Sunset catnap · cotton dhurrie'
  mesh.position.set(centre.x-.294,terrain.base(centre.x,centre.z),centre.z+.51)
  mesh.rotation.y=-.26
  mesh.receiveShadow=true
  scene.add(mesh)

  // A few fallen petals on the fringe echo the tree next to the steps.
  const bloom=[0xbb6481,0xd68aaa,0xf7c3bb,0xc97995]
  for(let i=0;i<56;i++){
    const s=i%2?1:-1
    const x=s*(1.56+random()*1.16),z=random()*3.1-1.21
    const p=mesh.localToWorld(new T.Vector3(x,0,z))
    petal(bloom[i%4],p.x,p.y+(Math.abs(x)>w?.01:.02),p.z,.022,.006,.041,random()*Math.PI,.065,.08)
  }
}
