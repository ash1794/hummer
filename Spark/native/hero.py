"""Bake the real 1.2 player to portable glTF. Run after actors.mjs, Bake.cs, deform.py."""
from deform import (WORK, BASE, FILES, takes, basis, scale, orient, shift, unit,
                    v, f, n, j, w, smooth, p)
from PIL import Image
import numpy as np
import io, json, struct, sys

data=np.load(WORK/'palettes.npz')
C=data['center']
parts=['asset','scenes','nodes','skins','meshes','animations','materials','buffers','bufferViews','accessors','textures','images']
doc={k:[] for k in parts}
doc.update(asset={'version':'2.0','generator':'Hummer on Campus 1.2 | Game by ash1794'},scene=0,
           scenes=[{'name':'Hummer','nodes':[0]}],buffers=[{}])
buf=bytearray()
def add(field,**values):
    doc[field].append(values)
    return len(doc[field])-1

def view(block,target=None):
    fields={'buffer':0,'byteOffset':len(buf),'byteLength':len(block)}
    if target: fields['target']=target
    buf.extend(block); buf.extend(bytes((-len(buf))%4))
    return add('bufferViews',**fields)

def acc(vals,kind=None,fmt='f',target=None,bounds=False,norm=False):
    vals=np.array(vals,dtype=fmt)
    assert np.isfinite(vals).all()
    kind=kind or ('SCALAR' if vals.ndim==1 else 'VEC'+str(vals.shape[-1]))
    opts={}
    if norm: opts['normalized']=True
    if bounds:
        arr=vals.reshape(len(vals),-1)
        opts.update(min=arr.min(0).tolist(),max=arr.max(0).tolist())
    return add('accessors',type=kind,count=len(vals),bufferView=view(vals.tobytes(),target),
               componentType={'f':5126,'H':5123,'B':5121,'I':5125}[fmt],**opts)

def tex(name,image,alpha=False):
    out=io.BytesIO()
    image.save(out,'PNG' if alpha else 'JPEG',quality=92,subsampling=0,optimize=True)
    return {'index':add('textures',source=add('images',name=name,bufferView=view(out.getvalue()),
             mimeType='image/png' if alpha else 'image/jpeg'))}

def mat(name,image=None,normal=None,tint=None,gloss=.88,two=False,alpha=False):
    finish={'metallicFactor':0.,'roughnessFactor':gloss}
    if tint: finish['baseColorFactor']=tint
    if image is not None: finish['baseColorTexture']=tex(name,image,alpha)
    opt={}
    if normal is not None: opt['normalTexture']={**tex('Groom',normal),'scale':.74}
    if alpha: opt.update(alphaMode='MASK',alphaCutoff=.38)
    return add('materials',name=name,doubleSided=two,pbrMetallicRoughness=finish,**opt)

root=add('nodes',name='Fitted',children=[])
nodes=doc['nodes']
bind=np.tile(np.eye(4),(len(C),1,1))
bind[:,:3,3]=-C
bones=[]
for i,c in enumerate(C):
    parent=add('nodes',name='Frame%02d'%i,translation=data['translation'][0,i].tolist(),
               rotation=data['rotation'][0,i].tolist(),scale=data['scale'][0,i].tolist())
    nodes[0]['children'].append(parent)
    name='Head' if i==13 else 'Tail_'+str(i-58) if 58<=i<87 else 'Control%02d'%i
    bone=add('nodes',name=name,rotation=data['joint'][0,i].tolist(),scale=[1/9,1.,1/3] if i<87 else [1.,1.,1.])
    bones.append(bone)
    nodes[parent]['children']=[bone]
add('skins',name='Hummer',skeleton=0,joints=bones,inverseBindMatrices=acc(bind.transpose(0,2,1),'MAT4'))
targets=[]
def mesh(name,material,positions,normals,indices,ids,weights,uv=None,color=None,morph=None):
    assert np.abs(weights.sum(1)-1.).max()<2.e-6
    assert ids.max()<len(C) and ids.min()>=0
    assert indices.max()<len(positions)
    # The fan and tuft generators use the reverse corner convention. Spark
    # lights two-sided materials per face, so inward cards turn blue in sun.
    if name in ('Hummer_Fans','Hummer_Locks'):
        indices=np.asarray(indices).reshape(-1,3)[:,::-1]
    # Drop zero-weight indices and quantize relative to the dominant channel.
    quant=np.rint(weights*255).astype(int)
    row=np.arange(len(quant));quant[row,quant.argmax(1)]+=255-quant.sum(1)
    assert quant.min()>=0
    attrs={'POSITION':acc(positions@basis.T+shift,target=34962,bounds=True),
           'NORMAL':acc(unit(normals)@orient.T,target=34962),
           'JOINTS_0':acc(np.where(quant>0,ids,0),fmt='B',target=34962),
           'WEIGHTS_0':acc(quant,fmt='B',target=34962,norm=True)}
    if uv is not None:attrs['TEXCOORD_0']=acc(uv,target=34962)
    if name=="Hummer_Coat":
        tan=v[np.unique(f[group[f[:,0]]>1.]),6:10]
        attrs["TANGENT"]=acc(np.column_stack([unit(tan[:,:3])@orient.T,-tan[:,3]]),target=34962)
    if color is not None:attrs['COLOR_0']=acc(np.clip(np.column_stack([color,np.ones(len(color))])*255+.5,0,255),fmt='B',target=34962,norm=True)
    prim={'attributes':attrs,'material':material,'indices':acc(indices.ravel(),fmt='H' if len(positions)<65535 else 'I',target=34963)}
    mid=add('meshes',name=name,primitives=[prim])
    node=add('nodes',name=name,skin=0,mesh=mid)
    doc['scenes'][0]['nodes'].append(node)
    if morph is not None:
        doc['meshes'][mid].update(weights=[0]*len(morph),extras={'targetNames':['Wink','Lids','Shut','Open','Lick']})
        prim['targets']=[]
        for delta in morph:
            prim['targets'].append({'POSITION':acc(delta@basis.T,bounds=True,target=34962)})
        targets.append(node)
    return node

def feature_joints(points,ids,weights):
    ids=ids.copy(); weights=weights.copy()
    P=points.copy();P[:,0]=abs(P[:,0])
    ears=smooth((P-[.38,-3.04,9.91])/np.array([.75,.51,1.08])).prod(1)
    jaw=smooth((P-[.86,-2.57,8.59])/np.array([-.65,-.98,-.27])).prod(1)
    for mask,extra in [(ears,np.where(points[:,0]<0,87,88)),(jaw,np.full(len(points),89))]:
        k=np.where((mask>.001)&(ids[:,0]==13))[0]
        ids[k,3]=extra[k]
        weights[k,:3]*=(1-mask[k])[:,None]
        weights[k,3]=1-weights[k,:3].sum(1)
    return ids,weights
pos=p.copy()
ids,weights=feature_joints(p,j,w)
feat=v[:,21:25]
group=feat[:,3]
pigment=v[:,10:11].copy().view('u1').reshape(n,4)[:,:3]/255.
normals=v[:,3:6].astype(float)
uv=v[:,11:13].copy()
uv[:,1]=1-uv[:,1]
albedo=Image.open(BASE/'FittedAlbedo.png').convert('RGB')
normal=Image.open(BASE/'FittedNormal.png').convert('RGB').resize((1536,1536),Image.Resampling.LANCZOS)
skin=mat('Pearl',albedo,normal)
deltas=np.zeros((5,n,3))
lips=group>2.5
for k in range(3):
    deltas[k,~lips]=v[~lips,25+3*k:28+3*k]
    if k<2:deltas[k+3,lips]=v[lips,25+3*k:28+3*k]

def region(name,mask,material,coords=None,col=None,shape=False):
    faces=f[mask[f[:,0]]][:,::-1]
    active,indices=np.unique(faces.ravel(),return_inverse=True)
    return mesh(name,material,pos[active],normals[active],indices.reshape(-1,3),ids[active],weights[active],
                None if coords is None else coords[active],None if col is None else col[active],
                deltas[:,active] if shape else None)
region('Hummer_Coat',group>1.,skin,uv,None,True)
region('Hummer_Muzzle',(group<=1.)&(group>-2.),mat('Nose',gloss=.61),None,pigment,True)

# Iris pigment, aperture and glints are sampled in the corneal coordinate frame.
y,x=np.mgrid[.064:-.064:384j,-.064:.064:384j]
r=np.hypot(21.1*x,22.75*y);a=np.arctan2(y,x)
q=np.abs(x)/.020;h=(y+.001)/.031
pupil=np.hypot(q,h)*.8+(q+h*h)*.2
ph=a+.007*np.sin(17*a)+.016*np.sin(6*a+2*r)
grain=np.sin(57*ph+.33*np.sin(15*a)+r*2.)+.51*np.sin(107*ph-r*3.)
iris=np.array([.24,.31,.13])*(.72+.13*grain+.12*r)[...,None]
iris+=np.array([.049,.024,.004])*np.exp(-28.*abs(pupil-1.15-.05*grain))[...,None]
def mix(lo,hi,t): return lo+(np.array(hi)-lo)*t[...,None]
iris=mix(iris,[.008,.005,.005],smooth((r-.67)/.27))
iris=mix(np.array([.0015,.002,.004]),iris,smooth((pupil-.945)/.11))
iris*=1.-.53*smooth((y+.15*abs(x)+.006)/.024)[...,None]
iris+=np.array([.92,.95,.98])*(np.exp(-((x+.008)**2+(y-.009)**2)/.000009)+.34*np.exp(-((x+.002)**2+(y-.014)**2)/.000003))[...,None]
eye=Image.fromarray(np.clip(255*np.maximum(0,iris)**(1/2.2),0,255).astype('u1'))
side=np.where(group<-3.5,-1,1)
u=(.9962*feat[:,0]+.087*side*feat[:,1]+side*.003)
z=(.9962*feat[:,1]-.087*side*feat[:,0])*.91+.0032
region('Hummer_Iris',group<-2,mat('Olive',eye,gloss=.22),np.column_stack([.5+u/.128,.5-z/.128]),None,True)

# Thin layer follows the same neck seam as FittedCloth.hlsl.
X,Y,Z=pos.T
along=(Y+1)*.725+(Z-7.6)*.689
height=-(Y+1)*.689+(Z-7.6)*.725
bib=np.clip(-along*1.15,0,1)*np.clip(1-abs(X+.09)*.69,0,1)
turn=.058*np.sin(2.2*X+1.1*along)+.023*X
hem=np.minimum(.345+turn-height,height+.23+.76*bib-turn)
suit=f[(hem[f].mean(1)>-.042)&(group[f[:,0]]>1.)& (Z[f[:,0]]>5.3) & (Y[f[:,0]]<1.5)]
mask,idx=np.unique(suit[:,::-1].ravel(),return_inverse=True)
seam=np.repeat((.8+.15*np.sin(17*hem[mask]))[:,None],3,axis=1)
mesh('Hummer_Bandana',mat('Sky',tint=[.09,.37,.68,1.],two=True),pos[mask]+.044*normals[mask],normals[mask],
     idx.reshape(-1,3),ids[mask],weights[mask],color=seam)

# Reuse the original 30 guard strands.
wh=(BASE/'FittedFans.bytes').read_bytes()
sig,head,lift,num,count,strands=struct.unpack_from('<Iifiii',wh)
assert sig==0x31524B57 and head==13
rows=np.frombuffer(wh,'<f4',num*9,24).reshape(num,9)
fan=np.frombuffer(wh,'<i4',count,24+num*36).reshape(-1,3)[:,::-1]
mesh('Hummer_Fans',mat('Ivory',two=True),rows[:,:3],rows[:,3:6],fan,np.tile([13,0,0,0],(num,1)),
     np.tile([1.,0.,0.,0.],(num,1)),color=rows[:,6:9])

# Convert the compact device groom to tapered cards in the same rest space.
def coat():
    raw=(BASE/'FittedLocks.bytes').read_bytes()
    sig,version,count=struct.unpack_from('<III',raw)
    assert sig==0x54414f43 and version==1
    dtype=np.dtype([('root','<3f'),('d','<i2',(3,3)),('normal','4u1'),
                    ('dye','4u1'),('bones','4u1'),('weights','3f'),('moment','<i2',(3,3))])
    rec=np.frombuffer(raw,dtype,count,12+64*128)[::5]
    root=rec['root'].astype(float)
    nrm=unit(rec['normal'][:,:3].astype(float)-127.5)
    head=smooth((root[:,2]-7.62)/.84)*(1-smooth((root[:,1]+1.)/1.2))
    ear=head*smooth((root[:,2]-9.87)/.37)*smooth((abs(root[:,0])-.34)/.4)
    plume=smooth((root[:,1]-4.7)/.72)
    width=rec['normal'][:,3:4]/255.*(.050-.032*head+.040*plume)[:,None]*(1-.48*ear[:,None])
    bend=rec['d']/16384.
    bend*=(.64-.079*head+.31*plume)[:,None,None]
    axis=unit(bend[:,2])
    cross=unit(np.cross(axis,nrm))*width
    xyz=np.stack([root-.002*nrm,root+bend[:,0]-cross,root+bend[:,0]+cross,root+bend[:,1]-.52*cross,
                  root+bend[:,1]+.52*cross,root+bend[:,2]],axis=1)
    F=np.arange(len(rec))[:,None,None]*6+np.array([[0,1,2],[2,1,3],[2,3,4],[4,3,5]])
    col=rec['dye'][:,:3]/255.
    strip=np.frombuffer(raw,'u1',64*128,12).reshape(128,64)[::-1]
    rgba=np.full((128,64,4),255,'u1')
    rgba[:,:,3]=np.clip(strip.astype(float)*1.08,0,255)
    grain=Image.fromarray(rgba)
    texcoords=np.tile([[.5,1],[.01,.63],[.99,.63],[.01,.19],[.99,.19],[.5,0]],(len(rec),1))
    links=rec['bones'].astype(int)
    w=rec['weights'].astype(float)
    joints,mix=feature_joints(root,links,np.column_stack([1-w.sum(1),w]))
    def rpt(a):return np.repeat(a,6,axis=0)
    mesh('Hummer_Locks',mat('Soft edges',grain,two=True,alpha=True),xyz.reshape(-1,3),rpt(nrm),F.reshape(-1,3),
          rpt(joints),rpt(mix),uv=texcoords,color=rpt(col))
coat()

def keys(track,seconds,eps):
    # Retain both ends of a hold and any samples outside interpolation tolerance.
    keep={0,len(seconds)-1}
    stack=[(0,len(seconds)-1)]
    while stack:
        a,b=stack.pop()
        if b<=a+1: continue
        w=((seconds[a+1:b]-seconds[a])/(seconds[b]-seconds[a]))[:,None]
        errors=np.abs(track[a+1:b]-track[a]-(track[b]-track[a])*w)
        if errors.max()>eps:
            i=np.unravel_index(errors.argmax(),errors.shape)[0]+a+1
            keep.add(i);stack.extend([(a,i),(i,b)])
    return np.array(sorted(keep))

tracks={k:data[k] for k in ['translation','rotation','scale','joint','morph']}
cursor=0
compact='--game' in sys.argv
# The source archive retains unused transitions. Only bake
# authored clips that a player can call into this release's download.
required=set('idle sit nap loaf roll standFromSit soloPhoto smallPhoto classPhoto meow purr stretch groom fullGroom walk walkL walkR trot trotL trotR run runL runR gather rise fall land reach hang pull crest slip pounce'.split())
for clip in takes:
    name=clip['name']
    secs=np.asarray(clip['times'])
    span=slice(cursor,cursor+len(secs));cursor+=len(secs)
    if compact and name not in required:continue
    channels=[];samplers=[];cache={}
    def addtrack(track,path,node,eps):
        if path=='rotation':
            signs=np.where((track[1:]*track[:-1]).sum(1)<0,-1,1)
            track=track*np.r_[1,np.cumprod(signs)][:,None]
        # A clip must reset the channels that another clip touched. Spark
        # otherwise leaves a grooming paw extended when returning to idle.
        # keys() keeps two cheap endpoints for a static channel.
        ids=keys(track,secs,eps)
        index=ids.tobytes()
        if index not in cache:cache[index]=acc(secs[ids],bounds=True)
        vals=track[ids]
        if path=='weights':vals=vals.ravel()
        channels.append({'target':{'node':node,'path':path},'sampler':len(samplers)})
        samplers.append({'input':cache[index],'output':acc(vals)})
    for key,tol in [('translation',.00023),('rotation',.0015),('scale',.003),('joint',.00042)]:
        for i,bone in enumerate(bones):
            addtrack(tracks[key][span,i],'rotation' if key=='joint' else key,bone if key=='joint' else bone-1,tol)
    for node in targets:addtrack(tracks['morph'][span],'weights',node,.004)
    add('animations',name=name,channels=channels,samplers=samplers,extras={'loopStart':clip['loop']})
doc['buffers'][0]['byteLength']=len(buf)
js=bytearray(json.dumps(doc,separators=(',',':')).encode())
js.extend(b' '*(-len(js)%4))
result=FILES/'Hummer.glb' if compact else WORK/'AllTakes.glb'
result.write_bytes(struct.pack('<IIIII',0x46546c67,2,len(js)+len(buf)+28,len(js),0x4e4f534a)+js+struct.pack('<II',len(buf),0x004e4942)+buf)
print(result,len(doc['animations']),'clips',result.stat().st_size,'bytes')
