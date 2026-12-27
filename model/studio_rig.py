"""Bake the game joints as editable Blender keys with native strand deformation.

A stand-alone .blend must work after closing the authoring project. The only
runtime components are an armature, animation curves and geometry nodes.
"""
import json
from itertools import permutations
import subprocess

import bpy
import numpy as np
from mathutils import Matrix

from skin import base, rig

Z=np.array([[1.,0,0,0],[0,0,-1.,0],[0,1.,0,0],[0,0,0,1.]])
BONES=rig['bones']
BIND=np.array([b['world'] for b in BONES]).reshape(-1,4,4).transpose(0,2,1)


def record(swatch,initial):
    raw=subprocess.check_output(['node','model/pose-study.mjs',swatch],cwd=base.parent)
    line,payload=raw.split(b'\n',1)
    info=json.loads(line)
    assert info['names']==[b['name'] for b in BONES]
    data=np.frombuffer(payload,'f8').reshape(info['count'],-1)
    world=data[:,:-4].reshape(len(data),-1,4,4).transpose(0,1,3,2)
    assert np.max(np.abs(initial-world[0]))<1e-6
    scene=bpy.context.scene
    scene['Hummer scarf']=swatch
    scene.frame_start=1
    scene.frame_end=len(data)
    scene.render.fps=info['fps']
    for k,v in info['markers'].items():
        scene.timeline_markers.new(k,frame=v)
    return Z@world@Z.T,data[:,-4:],info


def action(data,name):
    animation=data.animation_data_create()
    animation.action=bpy.data.actions.new(name)
    return animation.action


def key(take,path,values,group):
    count=len(values)
    frames=np.arange(1,count+1)
    linear=bpy.types.Keyframe.bl_rna.properties['interpolation'].enum_items['LINEAR'].value
    for i,column in enumerate(values.T):
        f=take.fcurves.new(data_path=path,index=i,action_group=group)
        points=f.keyframe_points
        points.add(count)
        points.foreach_set('co',np.column_stack((frames,column)).astype('f4').ravel())
        points.foreach_set('interpolation',np.full(count,linear,dtype='i4'))
        f.update()


def rotation(take,bone,rotations):
    # Quaternions of opposite signs encode the same rotation but interpolate
    # through zero. Keep sign continuity between consecutive game ticks.
    quat=np.array([tuple(Matrix(m.tolist()).to_quaternion()) for m in rotations])
    same=(quat[1:]*quat[:-1]).sum(1)>=0
    quat[1:]*=np.cumprod(np.where(same,1,-1))[:,None]
    key(take,bone.path_from_id('rotation_quaternion'),quat,bone.name)


def eyelid(matrices):
    # The game skews a lid around the sloping line between the corners.
    # Two nested transforms preserve that shear, including through a blink.
    a,s,b=np.linalg.svd(matrices)
    choices=np.array(list(permutations(range(3))))
    prior=np.identity(3)
    for i in range(len(a)):
        score=prior.T@a[i]
        pick=choices[np.argmax(abs(score[np.arange(3),choices]).sum(1))]
        a[i]=a[i][:,pick]
        s[i]=s[i][pick]
        b[i]=b[i][pick]
        signs=np.where(score[np.arange(3),pick]<0,-1.,1.)
        a[i]*=signs
        b[i]*=signs[:,None]
        if np.linalg.det(a[i])<0:
            a[i,:,2]*=-1
            s[i,2]*=-1
        if np.linalg.det(b[i])<0:
            b[i,2]*=-1
            s[i,2]*=-1
        prior=a[i]
    assert np.max(abs(matrices-(a*s[:,None,:])@b))<1e-7
    return a,s,b


def skeleton(world):
    ref=Z@BIND@Z.T
    # Blender's rest frames are rigid. Keep scale on the pose, including
    # the tiny folded tongue, rather than baking it into the rest axes.
    left,_,right=np.linalg.svd(ref[:,:3,:3])
    ref[:,:3,:3]=left@right
    sk=bpy.data.armatures.new('Hummer · skeleton')
    obj=bpy.data.objects.new('Hummer · animation',sk)
    bpy.context.collection.objects.link(obj)
    bpy.context.view_layer.objects.active=obj
    obj.select_set(True)
    obj.show_in_front=False
    sk.display_type='STICK'
    bpy.ops.object.mode_set(mode='EDIT')
    controls=[]
    helpers={}
    for i,b in enumerate(BONES):
        bone=sk.edit_bones.new(f"{i:03} {b['name']}")
        bone.tail=(0,.07 if b['parent']<0 else .037,0)
        bone.matrix=Matrix(ref[i].tolist())
        if b['parent']>=0:
            bone.parent=sk.edit_bones[controls[b['parent']]]
        controls.append(bone.name)
        if b['name']=='Lid':
            helper=sk.edit_bones.new('Lid axis '+str(i))
            helper.parent=bone
            helper.head=bone.head
            helper.tail=bone.tail
            helper.roll=bone.roll
            helpers[i]=helper.name
    bpy.ops.object.mode_set(mode='OBJECT')
    rest=np.array([sk.bones[k].matrix_local[:] for k in controls],dtype=float)
    take=action(obj,'Hummer · sit, wash and stand')
    for i,b in enumerate(BONES):
        p=b['parent']
        local=world[:,i]
        if p>=0:
            local=rest[p]@np.linalg.inv(world[:,p])@local
        basis=np.linalg.inv(rest[i])@local
        matrix=basis[:,:3,:3]
        target=obj.pose.bones[controls[i]]
        if i in helpers:
            r,s,back=eyelid(matrix)
            rotation(take,obj.pose.bones[helpers[i]],back)
        else:
            s=np.linalg.norm(matrix,axis=1)
            r=matrix/s[:,None,:]
            assert np.max(abs(r.transpose(0,2,1)@r-np.eye(3)))<1e-6,(i,b['name'])
        key(take,target.path_from_id('location'),basis[:,:3,3],target.name)
        key(take,target.path_from_id('scale'),s,target.name)
        rotation(take,target,r)
    names=[helpers.get(i,n) for i,n in enumerate(controls)]
    obj.animation_data.action_slot=take.slots[0]
    bpy.context.scene.frame_set(1)
    for i,name in enumerate(names):
        np.testing.assert_allclose(obj.pose.bones[name].matrix[:],world[0,i],atol=8e-6,err_msg=name)
    return obj,names,rest


def eye_motion(gaze):
    tree=bpy.data.materials['Hummer • iris'].node_tree
    take=action(tree,'Hummer · gaze and pupil response')
    for i,label in enumerate(('Gaze X','Gaze Y','Convergence','Aperture')):
        socket=next(n.inputs[label] for n in tree.nodes if n.type=='GROUP' and label in n.inputs)
        key(take,socket.path_from_id('default_value'),gaze[:,i:i+1],label)
    tree.animation_data.action_slot=take.slots[0]

def attr(asset,label,kind,values,domain='POINT'):
    a=asset.attributes.new(name=label,type=kind,domain=domain)
    a.data.foreach_set('value',np.asarray(values,'i4' if kind=='INT' else 'f4').ravel())


class Graph:
    def __init__(self,label):
        self.tree=bpy.data.node_groups.new(label,'GeometryNodeTree')
        for io in ('INPUT','OUTPUT'):
            self.tree.interface.new_socket(name='Geometry',in_out=io,socket_type='NodeSocketGeometry')
        self.geo=self.node('NodeGroupInput',0,0).outputs[0]
        self.p=self.node('GeometryNodeInputPosition',0,-6).outputs[0]

    def node(self,kind,x,y,**opts):
        n=self.tree.nodes.new(kind)
        for k,v in opts.items():setattr(n,k,v)
        n.location=(214*x,234*y)
        return n

    def connect(self,socket,value):
        if isinstance(value,bpy.types.NodeSocket):self.tree.links.new(value,socket)
        else:socket.default_value=value

    def read(self,name,kind,x,y):
        n=self.node('GeometryNodeInputNamedAttribute',x,y,data_type=kind)
        n.inputs['Name'].default_value=name
        return n.outputs['Attribute']

    def vector(self,op,a,b,x,y):
        n=self.node('ShaderNodeVectorMath',x,y,operation=op)
        self.connect(n.inputs[0],a)
        if b is not None:self.connect(n.inputs['Scale'] if op=='SCALE' else n.inputs[1],b)
        return n.outputs[0]

    def finish(self,target,x):
        n=self.node('GeometryNodeSetPosition',x,0)
        self.connect(n.inputs['Geometry'],self.geo)
        self.connect(n.inputs['Position'],target)
        self.connect(self.node('NodeGroupOutput',x+1,0).inputs[0],n.outputs[0])
        return self.tree

    def weights(self):
        # Sum the contributions for each of the four frame corners. Every
        # contributor receives the same total, so only the first is sampled.
        w=self.read('Influence','FLOAT',0,-2)
        index=self.read('Corner','INT',0,-4)
        n=self.node('GeometryNodeAccumulateField',3,-1,data_type='FLOAT_VECTOR',domain='POINT')
        self.connect(n.inputs['Group ID'],index)
        self.connect(n.inputs['Value'],self.vector('SCALE',self.p,w,1,-1))
        return self.finish(n.outputs['Total'],4)

    def previous(self,value,x,y):
        prev=self.node('FunctionNodeIntegerMath',x,y,operation='SUBTRACT')
        self.connect(prev.inputs[0],self.node('GeometryNodeInputIndex',x-1,y).outputs[0])
        prev.inputs[1].default_value=1
        n=self.node('GeometryNodeFieldAtIndex',x+1,y,data_type='FLOAT_VECTOR',domain='POINT')
        self.connect(n.inputs['Index'],prev.outputs[0])
        self.connect(n.inputs['Value'],value)
        return n.outputs[0]

    def scalar(self,op,a,b,x,y):
        n=self.node('ShaderNodeMath',x,y,operation=op)
        self.connect(n.inputs[0],a)
        if b is not None:self.connect(n.inputs[1],b)
        return n.outputs[0]

    def anchor(self,body):
        # Use the exact deformed triangle under each follicle, even on
        # the creases where shoulder and elbow weights change quickly.
        source=self.node('GeometryNodeObjectInfo',-5,4)
        source.inputs['Object'].default_value=body
        sample=self.node('GeometryNodeInputPosition',-5,2).outputs[0]
        normal=self.node('GeometryNodeInputNormal',-5,1).outputs[0]
        buried=self.vector('ADD',sample,self.vector('SCALE',normal,-.00125,-4,1),-3,2)
        bary=self.node('ShaderNodeSeparateXYZ',-1,7)
        self.connect(bary.inputs[0],self.read('Root weights','FLOAT_VECTOR',-2,7))
        root=None
        for i in range(3):
            fetch=self.node('GeometryNodeSampleIndex',-1,5-i,data_type='FLOAT_VECTOR',domain='POINT')
            self.connect(fetch.inputs['Geometry'],source.outputs['Geometry'])
            self.connect(fetch.inputs['Value'],buried)
            self.connect(fetch.inputs['Index'],self.read('Root '+str(i),'INT',-2,5-i))
            point=self.vector('SCALE',fetch.outputs[0],bary.outputs[i],0,5-i)
            root=point if root is None else self.vector('ADD',root,point,i,5-i)
        n=self.node('GeometryNodeFieldOnDomain',3,3,data_type='FLOAT_VECTOR',domain='CURVE')
        self.connect(n.inputs[0],root)
        return n.outputs[0]

    def hair(self,body=None):
        # Accumulate segment vectors along each fibre from its posed root.
        # This retains the animated bend without stretching the keratin on
        # the outside of a curl. Near the ground the arc rolls sideways.
        curve=self.node('GeometryNodeCurveOfPoint',2,-6)
        self.connect(curve.inputs[0],self.node('GeometryNodeInputIndex',1,-6).outputs[0])

        def chain(root,delta,x,y):
            switch=self.node('GeometryNodeSwitch',x,y,input_type='VECTOR')
            self.connect(switch.inputs['Switch'],curve.outputs['Index in Curve'])
            self.connect(switch.inputs['False'],root)
            self.connect(switch.inputs['True'],delta)
            total=self.node('GeometryNodeAccumulateField',x+1,y,data_type='FLOAT_VECTOR',domain='POINT')
            self.connect(total.inputs['Group ID'],curve.outputs['Curve Index'])
            self.connect(total.inputs['Value'],switch.outputs[0])
            return total.outputs['Leading']

        def height(v,x,y):
            split=self.node('ShaderNodeSeparateXYZ',x,y)
            self.connect(split.inputs[0],v)
            return split.outputs['Z']

        length=self.read('Grown length','FLOAT',2,-2)
        diff=self.vector('SUBTRACT',self.p,self.previous(self.p,1,-4),3,-4)
        normal=self.vector('NORMALIZE',diff,None,4,-4)
        root=self.anchor(body) if body else self.p
        exact=chain(root,self.vector('SCALE',normal,length,5,-4),6,-1)
        z=height(exact,8,-2)
        # Smooth maximum with the floor. The derivative stays between zero
        # and one, so each segment always has enough length for this change.
        m=self.scalar
        d=m('SUBTRACT',z,.001,9,-2)
        hyp=m('SQRT',m('ADD',m('MULTIPLY',d,d,10,-3),.000016,11,-3),None,12,-3)
        pad=m('MULTIPLY',.5,m('SUBTRACT',hyp,d,13,-2),14,-2)
        up=self.vector('SCALE',(0,0,1),pad,15,-2)
        contact=self.vector('ADD',exact,up,16,-1)
        delta=self.vector('SUBTRACT',contact,self.previous(contact,16,-3),18,-1)
        dz=height(delta,19,-1)
        square=m('SUBTRACT',m('MULTIPLY',length,length,20,-4),m('MULTIPLY',dz,dz,20,-2),21,-3)
        horizontal=m('SQRT',m('MAXIMUM',square,0.,22,-3),None,23,-3)
        tangent=self.vector('MULTIPLY',normal,(1,1,0),20,-6)
        tangent=self.vector('NORMALIZE',tangent,None,22,-6)
        xy=self.vector('SCALE',tangent,horizontal,24,-4)
        step=self.vector('ADD',xy,self.vector('SCALE',(0,0,1),dz,24,-1),25,-1)
        return self.finish(chain(contact,step,26,-1),28)

    def follow(self,table,eyes=False,hair=False):
        if hair:
            before=self.previous(self.p,6,2)
            dist=self.node('ShaderNodeVectorMath',8,2,operation='DISTANCE')
            self.connect(dist.inputs[0],self.p)
            self.connect(dist.inputs[1],before)
            n=self.node('GeometryNodeStoreNamedAttribute',9,1,data_type='FLOAT',domain='POINT')
            self.connect(n.inputs['Geometry'],self.geo)
            n.inputs['Name'].default_value='Grown length'
            self.connect(n.inputs['Value'],dist.outputs['Value'])
            self.geo=n.outputs[0]
        source=self.node('GeometryNodeObjectInfo',0,-1)
        source.inputs['Object'].default_value=table
        index=self.read('Frame index','INT',0,-3)
        points=[]
        for i in range(4):
            n=self.node('FunctionNodeIntegerMath',2,-1-i,operation='ADD')
            self.connect(n.inputs[0],index)
            n.inputs[1].default_value=i
            fetch=self.node('GeometryNodeSampleIndex',3,-1-i,data_type='FLOAT_VECTOR',domain='POINT')
            self.connect(fetch.inputs['Geometry'],source.outputs['Geometry'])
            self.connect(fetch.inputs['Value'],self.p)
            self.connect(fetch.inputs['Index'],n.outputs[0])
            points.append(fetch.outputs[0])
        axes=[self.vector('SUBTRACT',points[i+1],points[0],4,-2-i) for i in range(3)]

        def apply(p,offset,y):
            split=self.node('ShaderNodeSeparateXYZ',5,y)
            self.connect(split.inputs[0],p)
            for i,direction in enumerate(axes):
                part=self.vector('SCALE',direction,split.outputs[i],6,y-i)
                offset=part if offset is None else self.vector('ADD',offset,part,7+i,y)
            return offset

        pos=apply(self.p,points[0],-1)
        if eyes:
            # A coating moves with the cornea. Transform the three axes that
            # its shader uses to refract a ray into the plane of the iris.
            for i,label in enumerate(('Eye X','Eye Y','Eye Z')):
                y=-5-4*i
                v=apply(self.read(label,'FLOAT_VECTOR',4,y),None,y)
                n=self.node('GeometryNodeStoreNamedAttribute',11+i,0,data_type='FLOAT_VECTOR',domain='POINT')
                n.inputs['Name'].default_value=label
                self.connect(n.inputs['Geometry'],self.geo)
                self.connect(n.inputs['Value'],self.vector('NORMALIZE',v,None,10,y))
                self.geo=n.outputs['Geometry']
        return self.finish(pos,14 if eyes else 10)


def modifier(obj,tree,first=False):
    attach=obj.modifiers.new(tree.name,'NODES')
    attach.node_group=tree
    if first and len(obj.modifiers)>1:
        obj.modifiers.move(len(obj.modifiers)-1,0)


def register(entries,obj,data,local=False,domain='POINT'):
    j=data['j']
    rows=np.zeros((len(j),9),'f8')
    if j.ndim==1:
        rows[:,0]=j
        rows[:,4]=1
    else:
        rows[:,:4]=j
        rows[:,4:8]=data['w']
        rows[:,:4][rows[:,4:8]==0]=0
    rows[:,8]=float(local)
    count=len(obj.data.curves) if domain=='CURVE' else len(obj.data.vertices) if obj.type=='MESH' else len(obj.data.points)
    assert count==len(rows),(obj.name,len(rows),count)
    assert np.max(abs(rows[:,4:8].sum(1)-1))<1e-5,obj.name
    entries.append((obj,domain,rows))


def attach_roots(groom,field):
    for i in range(3):
        attr(groom.data,'Root '+str(i),'INT',field['tri'][:,i],'CURVE')
    weights=groom.data.attributes.new(name='Root weights',type='FLOAT_VECTOR',domain='CURVE')
    weights.data.foreach_set('vector',field['bary'].astype('f4').ravel())


def bind_guards(data,field):
    """The fine guard layer is fitted to the already sculpted skin surface."""
    from mathutils.bvhtree import BVHTree
    skin=data['p']
    tree=BVHTree.FromPolygons(skin.tolist(),data['f'].tolist(),all_triangles=True)
    hits=[tree.find_nearest(q) for q in field['rest'].tolist()]
    field['tri']=data['f'][[h[2] for h in hits]]
    a,b,c=skin[field['tri']].transpose(1,0,2).astype(float)
    ab,ac=b-a,c-a
    d=np.array([h[0][:] for h in hits])-a
    dot=lambda x,y:np.einsum('ij,ij->i',x,y)
    u,v,s=dot(ab,ab),dot(ac,ac),dot(ab,ac)
    area=u*v-s*s
    assert np.all(area>0.)
    x=(v*dot(ab,d)-s*dot(ac,d))/area
    y=(u*dot(ac,d)-s*dot(ab,d))/area
    bary=np.maximum(0,np.column_stack([1.-x-y,x,y]))
    field['bary']=bary/bary.sum(axis=1)[:,None]


def palette(entries,rig_obj,names,rest,initial):
    # One 4-point frame for each distinct set of weights. This keeps two
    # million control points editable in their native Blender curves, without
    # repeating four bone transforms for every strand on every playback tick.
    r=np.ascontiguousarray(np.concatenate([rows for _,_,rows in entries]))
    record_type=np.dtype((np.void,r.strides[0]))
    _,idx,lookup=np.unique(r.view(record_type).ravel(),return_index=True,return_inverse=True)
    ids=r[idx,:4].astype('i4')
    weights=r[idx,4:8]
    weights/=weights.sum(1,keepdims=True)
    group,slot=np.nonzero(weights)
    bone=ids[group,slot]
    w=weights[group,slot]
    # Skin uses inverse bind matrices. Facial inserts and the plume were
    # authored in joint space and share the blended local point instead.
    inv=np.linalg.inv(Z@BIND@Z.T)[bone]
    inv[r[idx[group],8]>0]=np.eye(4)
    first=np.zeros((len(idx),4,4))
    np.add.at(first,group,w[:,None,None]*(initial[bone]@inv))
    space=rest[bone]@inv@np.linalg.inv(first)[group]
    origin=space[:,:3,3]
    corners=np.empty((len(bone),4,3))
    corners[:,0]=origin
    corners[:,1:]=origin[:,None,:]+space[:,:3,:3].transpose(0,2,1)
    coord=corners.reshape(-1,3).astype('f4')
    assert np.isfinite(coord).all()
    mesh=bpy.data.meshes.new('Joint reference frames')
    mesh.vertices.add(len(coord))
    mesh.vertices.foreach_set('co',coord.ravel())
    attr(mesh,'Corner','INT',4*group[:,None]+np.arange(4))
    attr(mesh,'Influence','FLOAT',np.repeat(w,4))
    mesh.update()
    table=bpy.data.objects.new('Hummer · deformation frames',mesh)
    bpy.context.collection.objects.link(table)
    table.hide_render=True
    table.hide_set(True)
    table.hide_select=True
    for j in np.unique(bone):
        ids=(4*np.flatnonzero(bone==j)[:,None]+np.arange(4)).ravel()
        table.vertex_groups.new(name=names[j]).add(ids.tolist(),1.,'REPLACE')
    arm=table.modifiers.new('Hummer · joint transforms','ARMATURE')
    arm.object=rig_obj
    modifier(table,Graph('Hummer · blend joint weights').weights())
    follow=Graph('Hummer · follow skin').follow(table)
    optics=Graph('Hummer · follow cornea').follow(table,eyes=True)
    fur=Graph('Hummer · guide strands').follow(table,hair=True)
    contact=Graph('Hummer · length and contact').hair()
    sculpt=next(obj for obj,_,_ in entries if obj.name.startswith('Continuous sculpt'))
    attached=Graph('Hummer · follicle and contact').hair(sculpt)
    first=4*np.searchsorted(group,lookup)
    start=0
    for obj,domain,rows in entries:
        attr(obj.data,'Frame index','INT',first[start:start+len(rows)],domain)
        if obj.type=='CURVES':
            modifier(obj,fur)
            modifier(obj,attached if 'Root weights' in obj.data.attributes else contact)
        else:
            # The scarf's folded-edge subdivision follows skinning.
            modifier(obj,optics if obj.name=='Iris' else follow,first=True)
        start+=len(rows)
    assert start==len(first)
    print('Rig frames',len(idx),'assignments',len(r),flush=True)


def study_camera(camera):
    """Dolly with the folded posture in the continuous wash study."""
    from mathutils import Vector
    s=bpy.context.scene
    t=np.arange(s.frame_end)/s.render.fps
    def ease(a,b):
        u=np.clip((t-a)/(b-a),0.,1.)
        return u**3*(10+u*(6*u-15))
    fold=ease(2.15,4.7)*(1-ease(9.32,11.45))
    arc=ease(0,12.9)
    az=np.radians(42.-3*ease(0,2.2)+14.*arc)
    el=np.radians(8.+.76*fold)
    target=np.column_stack([.296-.219*fold,.213-.263*fold,.737-.04*fold])
    distance=6.64-1.39*fold+.32*arc
    direction=np.column_stack([np.sin(az)*np.cos(el),-np.cos(az)*np.cos(el),np.sin(el)])
    q=np.array([Vector(-v).to_track_quat('-Z','Y')[:] for v in direction])
    camera.rotation_mode='QUATERNION'
    take=action(camera,'Hummer · quiet dolly')
    key(take,'location',target+direction*distance[:,None],'Dolly')
    key(take,'rotation_quaternion',q,'Dolly')
    camera.animation_data.action_slot=take.slots[0]
    s.frame_set(1)


def extended_bind(entries,world,info):
    # A closed tongue is at 1/1000 scale. Inverting that pose amplifies
    # float32 errors along the lip. Bind only this mesh at the first lick.
    first=world[0].copy()
    joint=[i for i,b in enumerate(BONES) if b['name'].startswith('Tongue ')]
    assert len(joint)==4
    first[joint]=world[info['markers']['Lick']-1,joint]
    obj,_,rows=next(e for e in entries if e[0].name=='Tongue')
    blade=np.asarray(info['tongue'])
    assert len(rows)==len(blade)
    xyz=blade[:,[0,2,1]]*[1,-1,1]
    points=np.column_stack((xyz,np.ones(len(xyz))))
    ids=blade[:,3:7].astype('i4')
    assert np.all(ids==joint) and np.allclose(rows[:,4:8],blade[:,7:])
    blend=np.einsum('ij,ijkl->ikl',blade[:,7:],first[ids])
    assert np.all(np.abs(np.linalg.det(blend[:,:3,:3]))>.1)
    posed=np.einsum('ijk,ik->ij',blend[:,:3,:],points)
    obj.data.vertices.foreach_set('co',posed.astype('f4').ravel())
    obj.data.update()
    return first


def animate(entries,initial,swatch):
    world,gaze,info=record(swatch,initial)
    obj,names,rest=skeleton(world)
    eye_motion(gaze)
    palette(entries,obj,names,rest,extended_bind(entries,world,info))
    bpy.context.scene.frame_set(1)
    return obj
