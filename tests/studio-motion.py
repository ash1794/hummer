"""Open the saved studio film rig in a new Blender process and exercise its native graph.

blender -b model/build/Hummer-motion.blend --python-exit-code 1 -P tests/studio-motion.py
Append -- --all to check every authored frame with the full groom.
"""
import json
from pathlib import Path
import subprocess
import sys

import bpy
import numpy as np

root=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(root/'model'))
from groom import fitted_coat
from studio_rig import Z, BIND, BONES

scene=bpy.context.scene
assert not bpy.data.libraries and not any(t.use_module for t in bpy.data.texts)
rig=scene.objects['Hummer · animation']
skin=scene.objects['Continuous sculpt • chin to paws']
# During retraction, the tongue rings almost coincide. Every shared edge
# must still face opposite ways on its two sides when he opens his mouth.
directed=set()
for f in scene.objects['Tongue'].data.polygons:
    v=tuple(f.vertices)
    for edge in zip(v,v[1:]+v[:1]):
        assert edge not in directed,('Reversed face in tongue mesh',edge)
        directed.add(edge)
coat=fitted_coat()
raw=subprocess.check_output(['node','model/pose-study.mjs',scene['Hummer scarf']],cwd=root)
line,payload=raw.split(b'\n',1)
info=json.loads(line)
n=info['count']
assert info['names']==[b['name'] for b in BONES]
assert (scene.frame_start,scene.frame_end,scene.render.fps)==(1,n,info['fps'])
assert {m.name:m.frame for m in scene.timeline_markers}==info['markers']
data=np.frombuffer(payload,'f8').reshape(n,-1)
world=Z@data[:,:-4].reshape(n,-1,4,4).transpose(0,1,3,2)@Z.T
axis=['Lid axis '+str(i) if name=='Lid' else f'{i:03} {name}' for i,name in enumerate(info['names'])]
bones=[rig.pose.bones[k] for k in axis]
tree=bpy.data.materials['Hummer • iris'].node_tree
sockets=[next(t.inputs[k] for t in tree.nodes if t.type=='GROUP' and k in t.inputs)
         for k in ('Gaze X','Gaze Y','Convergence','Aperture')]
# Evaluate the skin independently from the generated four-point deformation frames.
inv=np.linalg.inv(Z@BIND@Z.T)
x,y,z=coat['p'].T
v0=np.column_stack((x,-z,y,np.ones(len(x))))
indices=coat['j']
weights=coat['w']
MM=1000*info['metresPerUnit']

# Project the joint-local blade independently of Blender's deformation table.
tongue=scene.objects['Tongue']
v=np.array(info['tongue'])
assert len(v)==len(tongue.data.vertices)
blade=np.column_stack((v[:,0],-v[:,2],v[:,1],np.ones(len(v))))
controls=v[:,3:7].astype('i4')
influence=v[:,7:]

def read(seq,cols=3,kind='vector',dtype='f4'):
    a=np.empty((len(seq),cols),dtype)
    seq.foreach_get(kind,a.ravel())
    return a

def lengths(p):
    d=np.diff(p,axis=1)
    return np.sqrt(np.einsum('ijk,ijk->ij',d,d))

def prepare(ob):
    attrs=ob.data.attributes
    assert 'Pigment' in attrs and ob.data.materials
    count=len(ob.data.curves)
    rest=read(ob.data.position_data).reshape(count,-1,3)
    if 'Root weights' in attrs:
        bary=read(attrs['Root weights'].data)
        tri=np.hstack([read(attrs['Root '+str(i)].data,1,'value','i4') for i in range(3)])
        assert np.all((tri>=0)&(tri<len(indices)))
        assert np.max(abs(bary.sum(1)-1))<1e-5
    else:tri=bary=None
    return ob,count,lengths(rest),tri,bary

grooms=[prepare(o) for o in scene.objects if o.type=='CURVES']
assert len(grooms)==5 and sum(t[3] is not None for t in grooms)==3
samples=set(info['markers'].values())|{1,n,41,51,134,199,251,267,336,417,524,612,696,715}
for m in info['markers'].values():
    samples.update((m-1,m+1))
frames=range(1,n+1) if '--all' in sys.argv else sorted(t for t in samples if 1<=t<=n)
worst={'tongue':0.,'matrix':0.,'gaze':0.,'skin':0.,'length':0.,'root':0.,'below':0.}
limits={'tongue':.002,'matrix':1.e-5,'gaze':1.e-6,'skin':.005,'length':.003,'root':.8,'below':.0001}
def check(k,value):
    assert np.isfinite(value) and value<=limits[k],(frame,k,float(value))
    worst[k]=max(worst[k],float(value))

for frame in frames:
    scene.frame_set(frame)
    graph=bpy.context.evaluated_depsgraph_get()
    m=world[frame-1]
    check('matrix',np.abs(np.array([b.matrix[:] for b in bones])-m).max())
    check('gaze',np.abs(np.array([s.default_value for s in sockets])-data[frame-1,-4:]).max())
    deform=(m@inv)[:,:3,:]
    expected=np.zeros((len(v0),3))
    for joints,w in zip(indices.T,weights.T):
        expected+=np.einsum('ijk,ik->ij',deform[joints],v0)*w[:,None]
    p=read(skin.evaluated_get(graph).data.vertices,3,'co')
    check('skin',np.abs(expected-p).max()*MM)
    actual=read(tongue.evaluated_get(graph).data.vertices,3,'co')
    expected=np.zeros_like(actual,dtype='f8')
    for joints,w in zip(controls.T,influence.T):
        expected+=np.einsum('ijk,ik->ij',m[joints,:3],blade)*w[:,None]
    check('tongue',np.abs(expected-actual).max()*MM)
    for obj,count,natural,tri,bary in grooms:
        v=read(obj.evaluated_get(graph).data.position_data).reshape(count,-1,3)
        check('below',-v[:,:,2].min()*MM)
        check('length',np.abs(lengths(v)-natural).max()*MM)
        if tri is not None:
            anchored=np.einsum('ij,ijk->ik',bary,p[tri])
            d=v[:,0]-anchored
            # Roots sit slightly under the skin except on the floor.
            check('root',np.sqrt(np.einsum('ij,ij->i',d,d).max())*MM)
    if frame%100==0:print('Checked frame',frame,flush=True)
print(f'{len(frames)} frames, {len(bones)} joints, {len(p)} skin vertices, {sum(g[1] for g in grooms)} fibres')
print('Peak error (distances in mm)',{k:round(v,8) for k,v in worst.items()})
