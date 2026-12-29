"""Check the exported mouth and exercise the HLSL vertex code without Unity."""

import argparse
import ctypes as ct
from pathlib import Path
import re
import subprocess
import sys
from tempfile import TemporaryDirectory

import numpy as np
from scipy.spatial.transform import Rotation

HERE = Path(__file__).resolve().parent
ART = HERE.parent
MODEL = ART.parents[1]
sys.path[:0] = list(map(str, (ART, MODEL/"posing", MODEL/"portrait")))
from mouth import LIP, keep_follicles, mouth
import continuity
import test_features
import test_whiskers

# Just the fields used by mouth(). A UV chart boundary on this patch is
# explicitly rejected by the exporter, so no chart splitting is required.
LAYOUT = np.dtype([(k, "f4", shape) for k,shape in (
    ("p",3),("n",3),("t",4),("uv",2),("id",4),("weight",4),
    ("feature",4),("blink",(3,3)),("shutN",3))])


def kernel(temp):
    # Use Clang's native swizzles. Translate only parameter qualifiers,
    # vector constructors and the precision of HLSL floating constants.
    source = (ART/"FittedArticulation.hlsl").read_text()
    source = re.sub(r"\b(inout|out) float3 ", "float3& ", source)
    source = source.replace("float3(", "make3(").replace("float4(", "make4(")
    source = re.sub(r"(?<![\w.])(\d*\.\d*)(?![\w.])", r"\1f", source)
    (temp/"parsed.h").write_text(source)
    lib = temp/"deform.so"
    subprocess.run(["clang++","-ffp-contract=off","-O3","-shared","-fPIC",
                    "-std=c++17","-I",temp,HERE/"kernel.cpp","-o",lib],check=True)
    run = ct.CDLL(str(lib)).deform
    run.argtypes = [np.ctypeslib.ndpointer(np.float32,flags="C_CONTIGUOUS")]*3+[ct.c_int]
    run.restype = None

    def deform(data, control):
        points = np.empty((len(data),3),"f4")
        run(np.ascontiguousarray(control,"f4"), data, points, len(data))
        if not np.isfinite(points).all():
            raise AssertionError("Invalid transformed coordinates")
        return points
    return deform


def pack(b):
    return np.column_stack((b["p"],b["feature"],b["blink"].reshape(-1,9))).astype("f4")


def assemble(v, f, blink=None):
    b = np.zeros(len(v),LAYOUT)
    b["p"] = v
    b["id"][:,0] = 13
    b["weight"][:,0] = 1
    b["feature"][:,3] = 2.
    if blink is not None:
        b["blink"] = (blink[1:]-blink[0]).transpose(1,0,2)
    src = np.arange(len(v))
    # A corrupt eye key should fail even when its displacement is very small.
    broken = b.copy()
    broken["blink"][LIP[3,6],0,0] = .000001
    try:
        mouth(broken,src,f)
    except ValueError as exc:
        if "eye keys" not in str(exc):
            raise
    else:
        raise AssertionError("Overlapping blink keys accepted")
    result,index,faces = mouth(b,src,f)
    assert len(result)==len(index)==len(v)+1026
    assert len(faces)==len(f)+2052
    assert np.array_equal(result["p"][:len(v)], np.asarray(v,"f4"))
    assert not keep_follicles(f)[np.isin(f,LIP).all(1)].any()
    return pack(result),faces


def boundary(f):
    edges = np.vstack((f[:,[0,1]],f[:,[1,2]],f[:,[2,0]]))
    directed = set(map(tuple,edges))
    assert len(directed)==len(edges), "Duplicated or reversed triangle"
    return {(a,b) for a,b in directed if (b,a) not in directed}


def synthetic(deform):
    # The synthetic patch can run on any checkout without private inputs.
    u,t = np.meshgrid(np.linspace(-.3,.3,13),np.linspace(0,1,7))
    v = np.zeros((LIP.max()+1,3),"f4")
    v[LIP] = np.stack((u,-3.9+.035*np.sin(np.pi*t),8.55-.13*t),2)
    a,b,c,d = LIP[:-1,:-1],LIP[:-1,1:],LIP[1:,1:],LIP[1:,:-1]
    f = np.stack((a,d,c,a,c,b),2).reshape(-1,3)
    data,faces = assemble(v,f)
    assert boundary(f)==boundary(faces)
    identity = np.array([[0,0,0,1],[0,0,0,1],[0,0,0,0]],"f4")
    rest = deform(data,identity)
    assert np.array_equal(rest,data[:,:3])
    identity[2,0] = 1.
    call = deform(data,identity)
    identity[2,:] = [.5,1.,0.,0.]
    lick = deform(data,identity)
    assert (call[:,1]-rest[:,1]).max()>.06, "Missing mouth cavity"
    assert (rest[:,1]-lick[:,1]).max()>.28, "Missing tongue"
    assert (rest[:,2]-call[:,2]).max()>.03, "Missing jaw"
    print("Passed synthetic lip, perimeter, corrupt blink, meow and lick")


def controls(tracks):
    # Independent head-relative solve. Remove the non-uniform source scale
    # by taking forward first, then rebuilding an orthonormal frame.
    poses = tracks["pose"]
    registration, = np.flatnonzero((tracks["clip"]=="registration") & (tracks["tick"]==89))
    inv = np.linalg.inv(poses[:,2])

    def unit(v):
        return v/np.linalg.norm(v,axis=1,keepdims=True)

    def orientation(i):
        a = inv @ poses[:,i]
        z = unit(a[:,:3,2])
        x = unit(np.cross(a[:,:3,1],z))
        return Rotation.from_matrix(np.stack((x,np.cross(z,x),z),2))

    def ear(i,j):
        a = orientation(i)
        rim = (a.inv()*orientation(j)).as_rotvec()
        rot = a*Rotation.from_rotvec(.32*rim)*a[registration].inv()
        v = rot.as_quat(canonical=True)[:,[0,2,1]]*[1,1,-1]
        square = lambda u: np.sum(u*u,axis=1)
        v *= .89/np.sqrt(1+13*square(v))[:,None]
        return np.column_stack((v,np.sqrt(1-square(v))))

    jaw = inv @ poses[:,3]
    angle = np.arctan2(-jaw[:,1,2],jaw[:,2,2])
    tongue = (inv @ poses[:,109])[:,:3,3]
    mouth_control = np.column_stack((
        np.clip((angle-.00001)/.25,0,1),
        np.clip(np.minimum((tongue[:,2]-.306)/.09,(angle-.01)/.1),0,1),
        np.clip(-tongue[:,0],-.026,.026),np.clip(tongue[:,1]+.26,-.03,.03)))
    return np.stack((ear(7,105),ear(4,104),mouth_control),1).astype("f4")


def recorded(deform,cage,neutral,tracks,full_mouth):
    data = np.load(neutral,allow_pickle=False)
    part = np.load(cage/"body.npz",allow_pickle=False)
    assert np.array_equal(part["v"],data["body.base.v"])
    split = lambda q: q[:,[0,1,2,0,2,3]].reshape(-1,3)
    body,faces = assemble(data["body.v"],split(part["f"]),data["body.blink"])
    assert not boundary(faces), "Open or reversed edges after insertion"
    nose = np.load(cage/"Nose.npz",allow_pickle=False)
    insert = np.zeros((len(data["Nose.v"]),16),"f4")
    insert[:,:3] = data["Nose.v"]
    all_points = np.vstack((body,insert))
    all_faces = np.vstack((faces,split(nose["f"])+len(body)))
    recording = np.load(tracks,allow_pickle=False)
    ctrl = controls(recording)
    channels = ctrl.reshape(len(ctrl),-1)
    moving = np.flatnonzero(ctrl[:,2,0]>0.)
    selected = np.unique(np.r_[channels.argmin(0),channels.argmax(0),
                               moving[::37],np.arange(len(ctrl))[::371]])
    assert ctrl[:,2,0].max()>.9 and ctrl[:,2,1].max()>.9

    def region(name,mask,samples):
        tris = all_faces[mask[all_faces].any(1)]
        index = np.unique(tris)
        tris = np.searchsorted(index,tris)
        raw = all_points[index]
        tree = test_features.Sweep(raw[:,:3],tris)
        assert not len(tree.static(raw[:,:3]))
        step = 0
        peak = 0.
        for i in samples:
            p = deform(raw,ctrl[i])
            assert not len(tree.static(p)), (name,"contact",i)
            peak = max(peak,float(np.linalg.norm(p-raw[:,:3],axis=1).max()))
            if i+1<len(ctrl) and recording_clip[i]==recording_clip[i+1]:
                q = deform(raw,ctrl[i+1])
                count,pair = tree.unresolved(p,q)
                assert not count, (name,"sweep",i,pair)
                step += 1
        assert peak>.25
        print(f"{name} passed {len(samples)} samples and {step} adjacent intervals, peak {peak:.5f}")

    x,y,z = all_points[:,:3].T
    recording_clip = recording["clip"]
    jaw_samples = selected
    if full_mouth:
        jaw_samples = np.unique(np.r_[selected,moving,np.maximum(0,moving-1)])
    region("Mouth and nose",(abs(x)<1.1)&(y<-2.56)&(z<8.96),jaw_samples)
    region("Ears",z>9.8,selected)
    whiskers = test_whiskers.whiskers.build(cage)["Whiskers"]
    strands = np.zeros((len(whiskers["v"]),16),"f4")
    strands[:,:3] = data["whisker.v"]
    head = faces[(body[faces,2].max(axis=1)>8.15)]
    for i in selected:
        point = deform(strands,ctrl[i])
        test_whiskers.collars(dict(whiskers,v=point),deform(body,ctrl[i]),head)
    print(f"64 whisker collars passed {len(selected)} sampled poses")


if __name__=="__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--recorded",nargs=3,type=Path,metavar=("CAGE","NEUTRAL","TRACKS"))
    parser.add_argument("--full-mouth",action="store_true")
    args = parser.parse_args()
    if not __debug__:
        parser.error("Assertions must be enabled")
    with TemporaryDirectory() as folder:
        temp = Path(folder)
        deform = kernel(temp)
        synthetic(deform)
        if args.recorded:
            continuity.compile_guard(temp/"sweep.so")
            recorded(deform,*args.recorded,args.full_mouth)
