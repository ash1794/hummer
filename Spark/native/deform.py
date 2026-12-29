"""Convert the 1.2 elastic palette to joint TRS without discarding shear.

glTF cannot key shear directly. A rotation, scale and second rotation can
represent every fitted matrix. The fixed stretch on the right is cancelled
by the child. It separates the singular values, so the axes keep their order
even for pure rotations and keys interpolate without a flip.
"""
from pathlib import Path
import json
import numpy as np
from scipy.spatial.transform import Rotation as Rot
from scipy import sparse

BASE=Path('Unity/Assets/Hummer/Fitted/Resources')
WORK=Path('checks/spark/bake')
FILES=Path('checks/spark/drop')
FILES.mkdir(parents=True,exist_ok=True)
takes=json.loads((WORK/'actors.json').read_text())
actors=np.fromfile(WORK/'actors.bin','<f4').reshape(-1,116,3,4).astype(float)
skin=np.fromfile(WORK/'skin.bin','<f4').reshape(-1,87,3,4).astype(float)
assert len(skin)==len(actors)==sum(len(t['times']) for t in takes)
raw=(BASE/'FittedSurface.bytes').read_bytes()
signature,n,ni,stride=np.frombuffer(raw,'<i4',4)
assert signature==0x31534648 and stride==148
conversion=np.diag([-1,1,1,1])@np.frombuffer(raw,'<f4',16,16).reshape(4,4)
basis=conversion[:3,:3]
shift=conversion[:3,3]
scale=np.linalg.norm(basis[0])
orient=basis/scale
v=np.frombuffer(raw,'<f4',n*37,96).reshape(n,37).copy()
f=np.frombuffer(raw,'<u2',ni,96+n*stride).reshape(-1,3)
p=v[:,:3].astype(float)
j=v[:,13:17].astype(int)
w=v[:,17:21].astype(float)
assert np.abs(w.sum(axis=1)-1).max()<1e-5

def smooth(x):
    t=np.clip(x,0.,1.)
    return t*t*(3.-2.*t)

def unit(x):
    return x/np.maximum(np.linalg.norm(x,axis=-1,keepdims=True),1.e-10)

def skin_trs():
    idx=(np.repeat(np.arange(n),4),j.ravel())
    W=sparse.csr_matrix((w.ravel(),idx),shape=(n,87))
    sums=np.asarray(W.sum(0)).ravel()
    center=(W.T@p)/np.maximum(sums[:,None],1.e-7)
    A=skin[...,:3]
    T=(A@center[...,None])[...,0]+skin[...,3]
    stretch=np.array([9.,3.,1.])
    rot,S,child=np.linalg.svd(A*stretch)
    sign=np.sign(np.diagonal(child,axis1=2,axis2=3))
    rot*=sign[...,None,:]
    child*=sign[...,None]
    assert np.min(np.diagonal(child,axis1=2,axis2=3))>.80
    assert np.min(np.linalg.det(rot))>.999 and np.min(np.linalg.det(child))>.999
    residual=np.abs((rot*S[...,None,:])@(child/stretch)-A).max()
    print('Factorization max error',residual)
    assert residual<1.e-9
    return center,T,rot,S,child,{'maxCoefficientError':residual}

def animate():
    center,T,rot,S,child,errors=skin_trs()
    head=13
    root=np.linalg.inv(np.concatenate([actors[:,2],np.tile([[[0.,0.,0.,1.]]],(len(actors),1,1))],axis=1))
    def relative(i):
        a=actors[:,i]
        return root[:,:3,:3]@a[:,:,:3], (root[:,:3,:3]@a[:,:,3:4]+root[:,:3,3:4])[...,0]
    hinge=relative(3)[0]
    angle=np.arctan2(-hinge[:,1,2],hinge[:,2,2])
    mouth=np.clip((angle-.00001)/.25,0,1)
    tongue=relative(109)[1]
    lick=np.minimum(np.clip((tongue[:,2]-.306)/.090,0,1),np.clip((angle-.01)/.1,0,1))
    lid=np.linalg.norm(actors[:,[6,9]][:,:,:,1],axis=-1).mean(1)/np.linalg.norm(actors[:,2,:,1],axis=-1)
    blink=np.clip((lid-.065)/.925,0.,1.)
    t1=np.clip(blink/.055,0.,1.)
    t2=np.clip((blink-.055)/.075,0.,1.)
    t3=np.clip((blink-.13)/.87,0.,1.)
    morph=np.stack([t1-t2,t2-t3,t3,mouth,lick],axis=1)
    # Capture secondary ear swivel and jaw hinge as extra joints anchored in
    # sculpt space. Corrective lip and lid deltas are retained on the surface.
    extra=[]
    for ear,tip,rest,side in [(4,104,[-.18259060,-.34947910,.04371221,.91794024],-1),
                               (7,105,[-.18511023,.39277401,.00362719,.90080499],1)]:
        def aim(i):
            m=relative(i)[0]
            z=unit(m[...,2]); x=unit(np.cross(m[...,1],z)); y=np.cross(z,x)
            return Rot.from_matrix(np.stack([x,y,z],axis=-1))
        base=aim(ear)
        q=(base*(base.inv()*aim(tip))**.32*Rot.from_quat(rest)).as_quat(canonical=True)
        u=q[:,[0,2,1]]*np.array([1,1,-1])
        u*=.89/np.sqrt(1+13*(u*u).sum(1,keepdims=True))
        movement=Rot.from_quat(np.column_stack([u,np.sqrt(1-(u*u).sum(1))]))
        extra.append(([1.16*side,-2.10,10.41],movement.as_matrix()))
    extra.append(([0.,-2.57,8.64],Rot.from_euler('x',2*np.arcsin(.043*mouth[:,None])).as_matrix()))
    for pivot,move in extra:
        newT=(skin[:,head,:,:3]@np.asarray(pivot)[:,None])[...,0]+skin[:,head,:,3]
        T=np.concatenate([T,newT[:,None]],axis=1)
        rot=np.concatenate([rot,(rot[:,head]@move)[:,None]],axis=1)
        S=np.concatenate([S,np.ones((len(S),1,3))],axis=1)
        child=np.concatenate([child,np.tile(np.eye(3),(len(S),1,1,1))],axis=1)
        center=np.vstack([center,pivot])
    pos=T@basis.T+shift
    R=orient@rot@orient.T
    Q=Rot.from_matrix(R.reshape(-1,3,3)).as_quat().reshape(len(R),-1,4)
    C=Rot.from_matrix((orient@child@orient.T).reshape(-1,3,3)).as_quat().reshape(len(R),-1,4)
    return center@basis.T+shift,pos,Q,S[...,[0,2,1]],C,morph,errors
if __name__=='__main__':
    c,t,q,s,joint,m,e=animate()
    print('Morph amplitude',m.max(0))
    np.savez(WORK/'palettes.npz',center=c,translation=t,rotation=q,scale=s,joint=joint,morph=m)
    (WORK/'error.json').write_text(json.dumps(e))
