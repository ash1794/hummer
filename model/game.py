"""Write the Blender sculpt and groom to a portable, skinned glTF binary.

Hummer's articulated face parts, cloth and tail use procedural meshes at run
time. The web asset is only the continuous skin and groom. A second GLB for
art review includes the whole animal and has a real skeleton in the bind pose.
"""
from pathlib import Path
import struct,sys
sys.path.insert(0,str(Path(__file__).resolve().parent))
from groom import *
from irises import eyes
from pigment import paint

def join_meshes(layers):
    end=0
    faces=[]
    for d in layers:
        faces.append(d['f'].astype('u4')+end)
        end+=len(d['p'])
        if 'ao' not in d:d['ao']=np.ones((len(d['p']),1))
        if 'uvcoat' not in d:d['uvcoat']=np.zeros((len(d['p']),3))
    data={key:np.vstack([d[key] for d in layers]) for key in ('p','n','c','j','w','s','wet','ao','uvcoat')}
    data['f']=np.vstack(faces)
    return data

def glb(path,mesh,title):
    views=[]
    access=[]
    buf=bytearray()
    def put(arr,layout,dtype='f4',normalize=False,target=34962,extremes=False):
        while len(buf)%4: buf.append(0)
        a=np.ascontiguousarray(arr,dtype=dtype)
        idx=len(views)
        raw=a.tobytes()
        view=dict(buffer=0,byteOffset=len(buf),byteLength=len(raw))
        if target:view['target']=target
        views.append(view)
        rec=dict(bufferView=idx,componentType={'u1':5121,'u2':5123,'u4':5125,'f4':5126}[dtype],count=len(arr),type=layout)
        if extremes:rec.update(min=a.min(axis=0).tolist(),max=a.max(axis=0).tolist())
        if normalize:rec['normalized']=True
        access.append(rec)
        buf.extend(raw)
        return idx
    # Use sparse four-influence skinning. Quantise weights with an exact sum.
    q=np.rint(mesh['w']*255).astype('i4')
    k=np.arange(len(q))
    q[k,np.argmax(q,axis=1)]+=255-q.sum(axis=1)
    joints=np.where(q>0,mesh['j'],0)
    assert np.min(q)>=0 and np.max(q)<=255
    c=clip(mesh['c']*mesh['ao'])
    color=np.hstack([np.rint(c*255),np.full((len(c),1),255)])
    normals=norm(mesh['n'])
    zero=np.linalg.norm(normals,axis=1)<.01
    normals[zero]=[0,1,0]
    attrib={
      'POSITION':put(mesh['p'],'VEC3',extremes=True),
      'NORMAL':put(normals,'VEC3'),
      'COLOR_0':put(color,'VEC4','u1',True),
      'JOINTS_0':put(joints,'VEC4','u1'),
      'WEIGHTS_0':put(q,'VEC4','u1',True),
      '_SURFACE':put(mesh['s'],'SCALAR'),
      '_PIGMENT':put(mesh['uvcoat'],'VEC3')}
    pressed=put(mesh['wet']-mesh['p'],'VEC3',extremes=True)
    indices=put(mesh['f'].ravel(),'SCALAR','u2' if len(c)<65535 else 'u4',target=34963)
    bones=rig['bones']
    inv=np.array([np.linalg.inv(np.asarray(b['world']).reshape(4,4)).flatten() for b in bones])
    inv[:,[3,7,11,15]]=[0,0,0,1]
    ibm=put(inv,'MAT4',target=None)
    while len(buf)%4:buf.append(0)
    nodes=[{'name':'Hummer','children':[2]},{'name':title,'mesh':0,'skin':0},{'name':'Rig','children':[]}]
    for i,b in enumerate(bones):
        name=b['name']+'_'+str(i)
        node=dict(name=name,translation=b['translation'],rotation=b['rotation'],scale=b['scale'])
        parent=b['parent']+3 if b['parent']>=0 else 2
        nodes[parent].setdefault('children',[]).append(len(nodes))
        nodes.append(node)
    doc={
      'asset':{'version':'2.0','generator':'Hummer on Campus • Blender skin and groom'},
      'scene':0,'scenes':[{'nodes':[0,1]}],'nodes':nodes,
      'meshes':[{'name':title,'primitives':[{'attributes':attrib,'indices':indices,'material':0,'targets':[{'POSITION':pressed}]}],
         'weights':[0.],'extras':{'targetNames':['Compressed']}}],
      'materials':[{'name':'Groom','doubleSided':True,'pbrMetallicRoughness':{'metallicFactor':0.,'roughnessFactor':.72}}],
      'skins':[{'name':'Movement','joints':list(range(3,len(bones)+3)),'skeleton':2,'inverseBindMatrices':ibm}],
      'bufferViews':views,'accessors':access,'buffers':[{'byteLength':len(buf)}]
    }
    s=json.dumps(doc,separators=(',',':'),allow_nan=False).encode('utf8')
    s+=b' '*((-len(s))%4)
    with path.open('wb') as file:
        file.write(struct.pack('<4sIIII',b'glTF',2,28+len(s)+len(buf),len(s),0x4e4f534a))
        file.write(s)
        file.write(struct.pack('<II',len(buf),0x004e4942))
        file.write(buf)
    print(title,len(c),'vertices',len(mesh['f']),'triangles,',path.stat().st_size,'bytes')
def main():
    body=dict(np.load(work/'coat.npz'))
    # Separate guides from fur geometry. This preserves the outline without
    # the memory cost of evaluating hundreds of thousands of curves on a phone.
    # Carry each sampled skin triangle through the offline sculpt. The
    # final shoulder and hip weights are only available after that pass.
    anchors=[]
    def layer(count,head,offset):
        field=sample(body,count,head)
        roots=offset+3*np.arange(count)
        anchors.append(np.column_stack([roots,field['tri'],field['bary']]))
        return locks(field,head)
    body_coat=layer(15120,False,len(body['p']))
    face_coat=layer(8910,True,len(body['p'])+len(body_coat['p']))
    np.vstack(anchors).astype('<f8').tofile(work/'coat-anchors.bin')
    mesh=join_meshes([body,body_coat,face_coat])
    glb(work/'hummer-coat.glb',mesh,'Hummer coat')
    # Standalone DCC handoff. Add the dynamic details in their rest pose.
    detail=original(['lid','whiskers','mouth','tongue','nose','jaw','scarf','pads','tail','tailFur'])
    iris=eyes()
    n=len(iris['p'])
    iris.update(wet=iris['p'],w=np.tile([1.,0.,0.,0.],(n,1)),s=np.zeros((n,1)),j=np.column_stack([iris['j'],np.zeros((n,3))]))
    glb(work/'Hummer.glb',join_meshes([mesh,paint(original('ear'),'ear'),detail,iris]),'Hummer')
if __name__=='__main__': main()
