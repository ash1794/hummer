"""One set of growth fields drives the Cycles strands and real-time locks."""
from skin import *
rng=np.random.default_rng(92084)
def fields(p,n,is_face):
    x,y,z=p.T
    ax=np.abs(x)
    sign=np.sign(x)
    twirl=.36*np.sin(58*y+28*z-17*x)+.17*np.cos(74*x-56*z+45*y)+.26*np.cos(96*z-36*x+24*y)
    if is_face:
        temples=smooth(.096,.189,ax)
        back=smooth(.85,.60,z)
        cheek=smooth(1.26,1.13,y)*smooth(1.04,1.12,y)*temples
        brow=smooth(1.188,1.296,y)
        eye=np.exp(-((ax-.094)/.059)**4-((y-1.204)/.043)**4)*smooth(.72,.809,z)
        nose=smooth(.817,.918,z)*smooth(.095,.054,ax)*smooth(1.168,1.13,y)
        d=np.column_stack([sign*(.55-.35*brow+.12*twirl),-.36+1.14*brow-.54*back+.24*twirl,-.72+twirl*.21])
        length=(.012+.028*temples+.039*cheek+.012*back+.012*brow)*(1-.96*eye)*(1-.94*nose)
        lift=.0015+.008*temples+.014*cheek+.007*brow
        lift*=1-.96*np.maximum(eye,nose)
        neck=smooth(1.138,1.024,y)*smooth(.905,.745,z)
        length+=.069*neck
        lift+=.012*neck
        d[:,1]-=.9*neck
    else:
        back=smooth(.31,-.55,z)
        bib=smooth(.43,.67,z)*smooth(.37,.76,y)
        belly=smooth(.17,-.914,n[:,1])*smooth(.4,.54,y)
        long=smooth(.27,.73,y)
        haunch=back*smooth(.4,.65,y)
        d=np.column_stack([.17*sign+.21*twirl,-1.05+long*.63-.74*bib-.32*haunch-.25*belly+.24*twirl,-.23-long*.75+.82*bib+.16*twirl])
        length=.024+.042*long+.040*bib+.036*haunch+.044*belly
        lift=.004+.014*long+.006*haunch+.012*belly+.009*bib
        toe=smooth(.16,.077,y)
        d[:,2]+=1.3*toe
        length*=1-.46*toe
    # Comb along the tangent, with irregular pennants at the chest and thigh.
    tangent=norm(d-n*(d*n).sum(1,keepdims=True))
    return tangent,length*(1+.19*twirl),lift*(1+.28*twirl)
def sample(data,count,head=False):
    pos,nor,faces=data['p'],data['n'],data['f']
    a,b,c=pos[faces].transpose(1,0,2)
    area=np.linalg.norm(np.cross(b-a,c-a),axis=1).astype('f8')
    if not head:
        area*=1+4.5*smooth(.157,.068,a[:,1])
    picks=rng.choice(len(area),size=count,p=area/area.sum())
    tri=faces[picks]
    u=np.sqrt(rng.random(count))
    v=rng.random(count)*u
    bary=np.stack([1-u,u-v,v],axis=1)
    blend=lambda a:np.einsum('ij,ijk->ik',bary,a[tri])
    p=blend(pos)
    n=norm(blend(nor))
    direction,length,lift=fields(p,n,head)
    across=norm(np.cross(direction,n))
    weight=rng.uniform(.65,1.45,count)
    length*=weight
    lift*=weight*rng.uniform(.65,1.17,count)
    direction=norm(direction+across*rng.normal(0,.121,count)[:,None])
    start=p-n*(.001 if head else .002)
    tip=p+direction*length[:,None]+n*lift[:,None]
    tip[:,1]=np.maximum(.001,tip[:,1])
    arc=n*(lift*.33)[:,None]+across*(length*rng.normal(0,.06,count))[:,None]
    colors=blend(data['c'])*rng.uniform(.77,1.09,(count,1))
    colors=colors**1.17
    # Give the kerchief an undisturbed fall across the upper chest.
    if not head:
        mask=smooth(.44,.63,p[:,2])*smooth(.58,.73,p[:,1])*smooth(1.012,.884,p[:,1])
        tip-=.85*(tip-start)*mask[:,None]
        arc*=1-.85*mask[:,None]
    dominant=tri[np.arange(count),bary.argmax(1)]
    return dict(start=start,tip=tip,arc=arc,n=n,across=across,colors=colors,
                wet=blend(data['wet']),j=data['j'][dominant],w=data['w'][dominant],ao=blend(data['ao']),length=length)
def plume(n):
    # Select the three guide vertices shared by each lock, including curved tips.
    idx=next(p for p in parts if p['name']=='tailFur')['vertexStart']
    end=next(p for p in parts if p['name']=='tailFur')['vertexCount']+idx
    guides=[]
    for t in faces('tailFur'):
        if t[0]==idx:
            guides.append(int(idx))
            idx+=5 if t[2]==idx+3 else 3
    assert idx==end
    start_indices=rng.choice(guides,n,replace=True)
    u=rng.random((n,1))
    start=P[start_indices]*(1-u)+P[start_indices+1]*u
    tip=P[start_indices+2]
    shape=tip-start
    spread=np.linalg.norm(shape,axis=1,keepdims=True)
    normal=N[start_indices]
    side=norm(np.cross(shape,normal))
    start=start-normal*.004+rng.normal(0,.003,(n,3))
    end=start+shape*rng.uniform(.72,1.18,(n,1))+rng.normal(0,.004,(n,3))
    arc=normal*(.006+.064*spread)+side*rng.normal(0,.0035,(n,1))
    return dict(start=start,tip=end,arc=arc,n=normal,across=side,colors=C[start_indices]*rng.uniform(.75,1.12,(n,1)))
def emit_curves(name,field,base_radius):
    a=field['start']
    q=field['tip']
    m=field['arc']
    c=field['colors']
    size=len(a)
    t=np.linspace(0,1,5)[None,:,None]
    points=a[:,None,:]*(1-t)+q[:,None,:]*t+4*m[:,None,:]*t*(1-t)
    points+=field['across'][:,None,:]*np.sin(t*6.28+1.1)*t*rng.normal(0,base_radius*2.4,(size,1,1))
    radii=base_radius*rng.uniform(.66,1.21,(size,1))*np.array([.75,1.,.78,.52,.07])[None,:]
    geo=bpy.data.hair_curves.new(name)
    geo.add_curves([5]*size)
    geo.position_data.foreach_set('vector',zup(points.reshape(-1,3)).astype('f4').ravel())
    geo.attributes.new(name='radius',type='FLOAT',domain='POINT').data.foreach_set('value',radii.astype('f4').ravel())
    color=np.column_stack([c,np.ones(size)])
    geo.attributes.new(name='Pigment',type='FLOAT_COLOR',domain='CURVE').data.foreach_set('color',color.astype('f4').ravel())
    obj=bpy.data.objects.new(name,geo)
    bpy.context.collection.objects.link(obj)
    return obj
def locks(field,head):
    # Tapered swept triangles project the same colour and local direction
    # field onto the browser silhouette. No animated surface texture is baked.
    a,b,n=field['start'],field['tip'],field['n']
    count=len(a)
    width=(.00105 if head else .00206)*rng.uniform(.53,1.49,(count,1))*smooth(0,.018,field['length'])[:,None]
    r=norm(field['across']+rng.normal(0,.56,(count,1))*n)*width
    tipn=norm(n+.13*norm(b-a))
    p=np.stack([a-r,a+r,b],axis=1).reshape(-1,3)
    color=field['colors'][:,None,:]*np.array([.93,.96,1.126])[None,:,None]
    data=dict(p=p,n=np.stack([n,n,tipn],axis=1).reshape(-1,3),c=color.reshape(-1,3),f=np.arange(count*3).reshape(-1,3),
              s=np.tile([1.,1.,1.32],count).reshape(-1,1))
    for k in ('wet','j','w','ao'):data[k]=np.repeat(field[k],3,axis=0)
    return data
