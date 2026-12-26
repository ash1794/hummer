"""Turn the movement rig's profile curves into one continuous animal in Blender."""
from pathlib import Path
import json, math, os
import bpy, bmesh
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
base=Path(__file__).resolve().parent
work=base/'build'
rig=json.loads((work/'rig.json').read_text())
parts=rig['parts']
def read(name,stride,fmt='f4'):
    return np.fromfile(work/(name+'.bin'),fmt).reshape(-1,stride)
P=read('position',3)
PRESSED=read('pressed',3)
C=read('color',3)
N=read('normal',3)
J=read('joints',4,'u2')
W=read('weights',4)
F=read('faces',3,'u4')
S=read('surface',1)
B=len(rig['bones'])
def zup(p):
    return p[:,[0,2,1]]*np.array([1,-1,1],dtype='f4')
def yup(p):
    return p[:,[0,2,1]]*np.array([1,1,-1],dtype='f4')
def norm(p):
    return p/np.maximum(.0000001,np.linalg.norm(p,axis=-1,keepdims=True))
def clip(x):
    return np.clip(x,0,1)
def smooth(a,b,x):
    t=clip((x-a)/(b-a))
    return t*t*(3-2*t)
def faces(name):
    if isinstance(name,str): name=[name]
    return np.concatenate([F[p['start']//3:(p['start']+p['count'])//3] for p in parts if p['name'] in name])
def make_mesh(name,p,f):
    mesh=bpy.data.meshes.new(name)
    mesh.from_pydata(zup(p).tolist(),[],f.tolist())
    mesh.update()
    obj=bpy.data.objects.new(name,mesh)
    bpy.context.collection.objects.link(obj)
    return obj
def subset(f):
    idx,rev=np.unique(f.reshape(-1),return_inverse=True)
    return idx,rev.reshape(-1,3)
def from_mesh(obj):
    me=obj.data
    me.calc_loop_triangles()
    pos=np.empty((len(me.vertices),3),'f4')
    nor=np.empty_like(pos)
    f=np.empty((len(me.loop_triangles),3),'i4')
    me.vertices.foreach_get('co',pos.ravel())
    me.vertices.foreach_get('normal',nor.ravel())
    me.loop_triangles.foreach_get('vertices',f.ravel())
    return yup(pos),yup(nor),f
def fill(obj):
    bm=bmesh.new()
    bm.from_mesh(obj.data)
    bmesh.ops.remove_doubles(bm,verts=list(bm.verts),dist=.00005)
    bmesh.ops.holes_fill(bm,edges=[e for e in bm.edges if e.is_boundary],sides=0)
    bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces))
    bm.to_mesh(obj.data)
    bm.free()
    obj.data.update()
def smooth_mesh(obj,n,factor):
    mod=obj.modifiers.new('Contour polish','SMOOTH')
    mod.iterations=n
    mod.factor=factor
    bpy.ops.object.modifier_apply(modifier=mod.name)
def continuous_body():
    # One watertight skin from nose bridge to heel. Articulation through
    # the throat and nape is transferred below, after fairing the union.
    orig=faces(['body','leg','neck','paw','head'])
    ids,f=subset(orig)
    obj=make_mesh('Hummer • torso and legs',P[ids],f)
    bpy.context.view_layer.objects.active=obj
    fill(obj)
    obj.data.remesh_voxel_size=.005
    obj.data.remesh_voxel_adaptivity=0
    bpy.ops.object.voxel_remesh()
    smooth_mesh(obj,6,.66)
    # Preserve extra loops at the eye line, bridge, toes and jaw.
    v=np.empty((len(obj.data.vertices),3),'f4')
    obj.data.vertices.foreach_get('co',v.ravel())
    px,py,pz=yup(v).T
    fine=obj.vertex_groups.new(name='Face and paws')
    fine.add(list(range(len(v))),1.,'REPLACE')
    fine.add(np.flatnonzero((py>.846)&(pz>.078)).tolist(),.81,'REPLACE')
    fine.add(np.flatnonzero((py>1.015)&(pz>.45)).tolist(),.52,'REPLACE')
    fine.add(np.flatnonzero((py<.7)&(py>.11)&(np.abs(px)>.08)).tolist(),.89,'REPLACE')
    fine.add(np.flatnonzero((py>1.031)&(pz>.745)).tolist(),.12,'REPLACE')
    fine.add(np.flatnonzero(py<.148).tolist(),.28,'REPLACE')
    mod=obj.modifiers.new('Preserve the profile','DECIMATE')
    mod.vertex_group=fine.name
    mod.vertex_group_factor=.93
    mod.ratio=min(1,74100/max(1,2*len(obj.data.polygons)))
    bpy.ops.object.modifier_apply(modifier=mod.name)
    smooth_mesh(obj,2,.38)
    pos,nor,tri=from_mesh(obj)
    # Round the join at the occiput and fair the underside of the throat.
    # Neighbour relaxation is restricted to the collar, away from eyelids.
    x,y,z=pos.T
    fair=smooth(.76,1.046,y)*smooth(1.414,1.226,y)*smooth(.768,.561,z)*smooth(.028,.229,z)
    edge=links(tri,len(pos))
    pos=pos+(relax(pos,edge,33,.73)-pos)*fair[:,None]
    # The contour seen in profile crosses the upper edge of the scapula.
    # Carry that slope continuously up the nape and into the back of the head.
    x,y,z=pos.T
    ridge=smooth(.913,1.062,y)*smooth(.017,.128,z)*smooth(.605,.464,z)
    bell=lambda a,b:np.exp(-a*a/(b*b))
    pos[:,1]+=ridge*(.033*bell(z-.177,.085)+.043*bell(z-.399,.085)-.021*bell(z-.48,.093))
    pos[:,2]-=.019*bell(z-.459,.095)*bell(y-1.323,.103)
    # Soften both transitions along the jaw hinge without moving the actual
    # muzzle, nasal cartilage, the lip seam, or the eyelid margins.
    x,y,z=pos.T
    lower=bell(y-1.038,.081)*smooth(.539,.686,z)*smooth(.881,.744,z)
    pos[:,1]-=.018*lower
    pos[:,2]+=.039*lower
    pos=pos+(relax(pos,edge,18,.67)-pos)*np.maximum(lower*.83,ridge*.57)[:,None]
    # Broad shoulder blade, soft underarm and an actual abdominal tuck.
    x,y,z=pos.T
    shoulder=np.exp(-((z-.29-.38*(y-.82))/.139)**2-((y-.84)/.145)**2)
    waist=np.exp(-((z+.212)/.24)**2-((y-.68)/.23)**2)
    pos[:,0]*=1+.025*shoulder-.061*waist
    pos[:,1]+=.008*waist*smooth(.82,.6,y)
    pos[:,1]+=.014*bell(z-.204,.42)*smooth(.746,.51,y)*smooth(.35,.5,y)
    # Blend the hamstrings into a narrower rump below the root of the plume.
    pos[:,2]+=.044*bell(z+.826,.115)*bell(y-.575,.172)
    pos[:,0]*=1-.066*bell(z+.537,.215)*bell(y-.568,.25)
    # Ease into the shoulder over the length of the cervical spine.
    nape=np.exp(-((z-.297)/.10)**2-((y-1.087)/.114)**2)
    pos[:,1]+=(.012*nape-.015*np.exp(-((z-.43)/.10)**2-((y-1.271)/.10)**2))
    ax=np.abs(pos[:,0])
    pad=np.exp(-((ax-.059)/.038)**2-((y-1.111)/.034)**2)*smooth(.826,.903,z)
    cheek=np.exp(-((ax-.154)/.067)**2-((y-1.156)/.08)**2)*smooth(.62,.74,z)
    pos[:,0]*=1+.022*cheek+.016*pad
    # Open fine toe channels and broaden the end of the wrist just above the pads.
    toes=np.exp(-((y-.049)/.04)**2)*smooth(.085,.123,abs(x))
    side=(x-np.sign(x)*.149)
    pos[:,1]-=.005*toes*np.cos(side*math.pi*2/.029)
    pos[:,1]=np.maximum(.002,pos[:,1])
    obj.data.vertices.foreach_set('co',zup(pos).astype('f4').ravel())
    obj.data.update()
    pos,nor,tri=from_mesh(obj)
    data=transfer(orig,pos,nor,tri)
    return obj,data
def project(p,orig):
    tree=BVHTree.FromPolygons(P.tolist(),orig.tolist(),all_triangles=True)
    hits=[tree.find_nearest(x) for x in p.tolist()]
    q=np.asarray([x[0][:] for x in hits],'f4')
    source=orig[np.asarray([x[2] for x in hits])]
    a,b,c=P[source].transpose(1,0,2)
    ab,ac,ap=b-a,c-a,q-a
    def dot(x,y):return (x*y).sum(axis=1)
    aa,bb,cc,dd,ee=dot(ab,ab),dot(ab,ac),dot(ac,ac),dot(ap,ab),dot(ap,ac)
    denom=np.maximum(aa*cc-bb*bb,1e-17)
    v=clip((cc*dd-bb*ee)/denom)
    w=clip((aa*ee-bb*dd)/denom)
    bary=np.stack([clip(1-v-w),v,w],axis=1)
    bary/=np.maximum(1e-8,bary.sum(axis=1,keepdims=True))
    return source,bary
def links(f,n):
    ed=np.concatenate([f[:,[0,1]],f[:,[1,2]],f[:,[2,0]]])
    ed=np.concatenate([ed,ed[:,::-1]])
    a,b=ed.T
    return a,b,np.maximum(1,np.bincount(a,minlength=n))[:,None]
def relax(a,edge,count,amount):
    u,v,d=edge
    for _ in range(count):
        accumulation=np.zeros_like(a)
        np.add.at(accumulation,u,a[v])
        a=a*(1-amount)+amount*accumulation/d
    return a
def compress_weights(m):
    j=np.argpartition(-m,3,axis=1)[:,:4]
    weights=np.take_along_axis(m,j,axis=1)
    order=np.argsort(-weights,axis=1)
    j=np.take_along_axis(j,order,axis=1)
    w=np.take_along_axis(weights,order,axis=1)
    w/=np.maximum(1e-9,w.sum(axis=1,keepdims=True))
    return j,w
def transfer(orig,pos,nor,tri):
    source,bary=project(pos,orig)
    def blend(a):return np.einsum('ij,ijk->ik',bary,a[source])
    l=links(tri,len(pos))
    mat=np.zeros((len(pos),B),'f4')
    for i in range(3):
        np.add.at(mat,(np.arange(len(pos))[:,None],J[source[:,i]]),W[source[:,i]]*bary[:,i,None])
    # Blend across the scapula/hip seam while preserving toes and heels.
    x,y,z=pos.T
    upper=np.maximum(smooth(.19,.59,y),smooth(.021,.053,y)*smooth(.198,.13,y))[:,None]
    mat=mat*(1-upper)+relax(mat,l,18,.69)*upper
    # Keep expression geometry rigid relative to the skull. The middle
    # cervical joint progressively takes the turn towards the shoulders.
    crown=.852*(y-1.226)+.524*(z-.663)
    head=np.maximum(smooth(-.216,-.054,crown),smooth(.687,.795,z)*smooth(.913,1.0,y))
    throat=smooth(-.438,-.232,crown)*smooth(.149,.415,z)
    throat=np.maximum(throat,head)
    blend_neck=np.zeros_like(mat)
    blend_neck[:,1]=1-head
    blend_neck[:,2]=head
    mat=mat*(1-throat[:,None])+blend_neck*throat[:,None]
    # Distribute a turn through the cervical chain, keeping muzzle,
    # eyelids and whisker follicles rigid in skull space. The resulting
    # slices follow the oblique neck axis in the standing bind pose.
    joints={b['name']:i for i,b in enumerate(rig['bones'])}
    collar=mat[:,1].copy()
    low=1-smooth(-.354,-.211,crown)
    high=smooth(-.251,-.101,crown)
    mat[:,joints['Lower neck']]=collar*low
    mat[:,joints['Nape']]=collar*high
    mat[:,1]=collar*(1-low-high)
    # Slip each shoulder independently along the upper outer rib cage.
    for sign,label in [(-1,'Scapula R'),(1,'Scapula L')]:
        blade=np.exp(-((x*sign-.14)/.135)**2-((y-.953)/.183)**2-((z-.312)/.154)**2)
        blade*=smooth(.016,.108,sign*x)*.83
        mat[:,joints[label]]=mat[:,0]*blade
        mat[:,0]*=1-blade
    trunk=mat[:,0].copy()
    lumbar=smooth(-.614,-.195,z)
    ribs=smooth(-.313,.147,z)
    mat[:,joints['Lumbar']]=trunk*lumbar*(1-ribs)
    mat[:,joints['Ribcage']]=trunk*lumbar*ribs
    mat[:,0]=trunk*(1-lumbar)
    j,w=compress_weights(mat)
    wet=pos+relax(blend(PRESSED-P),l,16,.76)*(1-head[:,None])
    # A compressed coat reveals the narrow sternum, waist and the base of
    # the haunch. Follow the ribs instead of eroding every radius equally.
    mass=smooth(.238,.629,y)*(1-head)
    hollow=np.exp(-((z+.195)/.286)**2)*mass
    wet[:,0]*=1-.072*mass-.061*hollow
    wet[:,1]+=(.024*mass+.027*hollow)*smooth(.874,.561,y)
    wet[:,2]-=.029*mass*smooth(.26,.617,z)
    wet=wet+(relax(wet,l,9,.42)-wet)*mass[:,None]
    colors=relax(blend(C),l,2,.45)
    # The saddle narrows into the nape and follows the shoulder blade.
    patch=np.exp(-np.abs((z-.184+x*.29)/.109)**3-np.abs((x-.012)/.151)**3)*smooth(.893,1.029,y)
    fore=np.exp(-((y-.293+.02*np.sin(33*z))/.086)**4-((z-.467)/.082)**2)*smooth(.095,.171,x)
    sock=smooth(.108,.142,x)*smooth(.327,.418,z)*smooth(.517,.397,y)
    # The asymmetric foreleg marking ends above the white ankle and toes.
    colors=colors*(1-sock[:,None])+np.array([.84,.798,.732])*sock[:,None]
    tabby=patch[:,None]*np.array([.083,.048,.03])
    colors=colors*(1-patch[:,None])+tabby
    bars=.5+.5*np.sin(139*y-41*z+15*x+.39*np.sin(96*z))
    colors=colors*(1-fore[:,None])+fore[:,None]*np.array([.207,.116,.071])*(.41+.9*bars[:,None])
    root=smooth(-.693,-.866,z)*smooth(.67,.88,y)*smooth(.263,.095,np.abs(x+.021*np.sin(16*y)))
    colors=colors*(1-root[:,None])+root[:,None]*np.array([.223,.139,.084])
    shade=face_colour(pos,colors)
    colors=colors*(1-head[:,None])+shade*head[:,None]
    return dict(p=pos,n=nor,f=tri,wet=wet,c=colors,j=j,w=w,s=(.68+.13*head)[:,None])
def original(name):
    ids,tri=subset(faces(name))
    return dict(p=P[ids],n=N[ids],f=tri,wet=PRESSED[ids],c=C[ids],j=J[ids],w=W[ids],s=S[ids])
def face_colour(pos,colors):
    c=colors.copy()
    # Keep the natural asymmetry of the tan temples and white blaze.
    ax=np.abs(pos[:,0])
    y=pos[:,1]-.046
    x,z=pos[:,0],pos[:,2]
    shade=np.exp(-((ax-.09)/.048)**2-((y-1.204)/.038)**2)*smooth(.734,.834,pos[:,2])
    c*=1-.15*shade[:,None]
    warm=smooth(.03,.145,pos[:,0])*smooth(1.31,1.14,pos[:,1])*smooth(.64,.77,pos[:,2])
    c*=1+np.array([.024,-.06,-.08])[None,:]*warm[:,None]
    # Strengthen the dark guard hairs, fine M at the crown and lateral cheek stripe.
    stripe=smooth(.056,.127,ax)*smooth(.85,.74,z)*smooth(.585,.69,z)*np.exp(-((y-1.192+.24*(ax-.096))/.0105)**2)
    cap=smooth(1.173,1.324,y)*(1-smooth(.31,.62,c.mean(axis=1)))
    tabby=np.exp(-((y-1.205+.45*(ax-.118))/.0115)**2)*smooth(.112,.15,ax)*smooth(.608,.734,z)
    cheek=np.exp(-((y-1.177+.37*(ax-.115))/.008)**2)*smooth(.114,.176,ax)*smooth(.62,.75,z)
    lines=ax+.008*np.sin(47*y+.235)+.013*np.sin(25*z-4*x)
    stripeM=.72*np.exp(-((lines-.057)/.012)**2)+.56*np.exp(-((lines-.103)/.009)**2)+.49*np.exp(-((lines-.143)/.011)**2)
    stripeM*=smooth(1.222,1.315,y)*smooth(.49,.632,z)
    tint=(1-.66*stripe-.36*cap)*(1-.83*tabby)*(1-.72*cheek)*(1-stripeM)
    eye=np.exp(-((ax-.099)/.065)**2-((y-1.2)/.038)**2)*smooth(.768,.833,z)
    tint*=1-eye*.21
    side=smooth(.142,.204,ax)*smooth(1.121,1.175,y)*smooth(1.258,1.224,y)
    c*=1-side[:,None]*np.array([.24,.31,.38])
    c*=1-.16*np.exp(-((z-.834)/.041)**2-((ax-.073)/.071)**2-((y-1.197)/.023)**2)[:,None]
    c*=tint[:,None]
    return c
def bake(data,near=.09):
    p,n,f=data['p'],data['n'],data['f']
    tree=BVHTree.FromPolygons(p.tolist(),f.tolist(),all_triangles=True)
    # Cast a short cosine hemisphere at each vertex. Retain the occlusion
    # separately from coat pigmentation for the two lighting pipelines.
    rng=np.random.default_rng(2026)
    ax=norm(np.cross(n,np.where((np.abs(n[:,1])>.85)[:,None],[1,0,0],[0,1,0])))
    az=np.cross(n,ax)
    rays=18
    cov=np.zeros(len(p))
    seeds=rng.random(len(p))*math.tau
    src=(p+n*.0014).tolist()
    for i in range(rays):
        a=seeds+2.39996*i
        r=math.sqrt((.5+i)/rays)
        direction=n*math.sqrt(1-r*r)+r*(np.cos(a)[:,None]*ax+np.sin(a)[:,None]*az)
        ds=[tree.ray_cast(o,d,near)[3] for o,d in zip(src,direction.tolist())]
        cov+=np.array([0 if v is None else 1-v/near for v in ds])
    data['ao']=1-relax(cov[:,None]/rays,links(f,len(p)),3,.53)*.78
    print('Baked',len(p),'vertices',len(f),'triangles',float(data['ao'].min()),flush=True)
def save_colors(obj,c):
    me=obj.data
    attr=me.color_attributes.new(name='Pigment',type='FLOAT_COLOR',domain='POINT')
    attr.data.foreach_set('color',np.column_stack([c,np.ones(len(c))]).astype('f4').ravel())
    me.polygons.foreach_set('use_smooth',np.ones(len(me.polygons),dtype=bool))
    me.update()
def generate():
    import sys
    sys.path.insert(0,str(base))
    from pigment import paint
    obj,data=continuous_body()
    bake(data)
    paint(data,'whole')
    save_colors(obj,data['c'])
    np.savez(work/'coat.npz',**data)
    print('Sculpt complete')
if __name__=='__main__':generate()
