"""One set of growth fields drives the Cycles strands and real-time locks."""
from skin import *
from pigment import saddle,temple
rng=np.random.default_rng(92084)
def fields(p,n,is_face):
    x,y,z=p.T
    if is_face:y=y-.046
    ax=np.abs(x)
    sign=np.sign(x)
    twirl=.36*np.sin(58*y+28*z-17*x)+.17*np.cos(74*x-56*z+45*y)+.26*np.cos(96*z-36*x+24*y)
    clump=.5*np.sin(75*x+35*y+8*z)+.29*np.cos(31*x+38*y-28*z)+.21*np.cos(126*y-26*x-49*z)
    if is_face:
        temples=smooth(.096,.189,ax)
        back=smooth(.85,.60,z)
        cheek=smooth(1.26,1.13,y)*smooth(1.04,1.12,y)*temples
        brow=smooth(1.188,1.296,y)
        eye=np.exp(-((ax-.094)/.059)**4-((y-1.204)/.043)**4)*smooth(.72,.809,z)
        nose=smooth(.817,.918,z)*smooth(.095,.054,ax)*smooth(1.168,1.13,y)
        d=np.column_stack([sign*(.55-.35*brow+.12*twirl),-.36+1.14*brow-.54*back+.24*twirl,-.72+twirl*.21])
        length=(.009+.023*temples+.046*cheek+.012*back+.009*brow)*(1-.96*eye)*(1-.94*nose)
        lift=.0011+.005*temples+.007*cheek+.005*brow
        lift*=1-.96*np.maximum(eye,nose)
        neck=smooth(1.138,1.024,y)*smooth(.905,.745,z)
        length+=.071*neck
        lift+=.012*neck
        # The short fur around the chin follows the masseter. A longer
        # trailing fringe grows beneath the ears and at the jaw hinge.
        fringe=smooth(.072,.14,ax)*smooth(1.196,1.097,y)*smooth(.905,.744,z)
        beard=smooth(1.085,1.016,y)*smooth(.926,.796,z)
        length+=.029*fringe+.024*beard
        lift+=.003*cheek+.007*fringe+.004*beard
        d[:,1]-=.91*neck+.39*fringe+.71*beard
        d[:,0]+=sign*fringe*.48+.093*twirl
        d[:,2]+=.18*fringe+.26*beard
    else:
        back=smooth(.31,-.55,z)
        bib=smooth(.43,.67,z)*smooth(.37,.76,y)
        belly=smooth(.17,-.914,n[:,1])*smooth(.4,.54,y)
        long=smooth(.27,.73,y)
        haunch=back*smooth(.4,.65,y)
        d=np.column_stack([(.17+.259*bib)*sign+.27*twirl,-1.05+long*.63-.74*bib-.32*haunch-.25*belly+.24*twirl,-.23-long*.75+.82*bib+.16*twirl])
        collar=smooth(.794,.964,y)*smooth(1.373,1.219,y)*smooth(-.04,.293,z)
        length=.014+.049*long+.078*bib+.043*haunch+.055*belly+.043*collar
        lift=.0019+.011*long+.013*haunch+.017*belly+.019*bib+.012*collar
        d[:,0]+=(.274*clump+.053)*long+.133*sign*collar
        d[:,1]-=.257*clump*long+.48*collar+.312*belly
        d[:,2]-=.159*clump+.206*collar
        d[:,0]*=1-.63*smooth(.15,0.,ax)
        toe=smooth(.16,.077,y)
        d[:,2]+=1.3*toe
        length*=1-.46*toe
    # Comb along the tangent, with irregular pennants at the chest and thigh.
    tangent=norm(d-n*(d*n).sum(1,keepdims=True))
    return tangent,length*(1+.13*twirl+.24*clump),lift*(1+.19*twirl+.18*clump)
def sample(data,count,head=False):
    pos,nor,faces=data['p'],data['n'],data['f']
    a,b,c=pos[faces].transpose(1,0,2)
    area=np.linalg.norm(np.cross(b-a,c-a),axis=1).astype('f8')
    weight=smooth(.705,.781,data['s'][faces].mean(axis=1)[:,0])
    if head:area*=weight*(1.+.98*smooth(1.185,1.1,a[:,1]))
    else:area*=(1-weight)*(1+.54*smooth(.157,.067,a[:,1])+1.01*smooth(.22,.72,a[:,2])*smooth(.55,.95,a[:,1]))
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
    colors=blend(data['c'])
    if head:
        # Vary colour per lock. The tips inherit the base colour so
        # the markings follow the groom as it bends.
        colors+=.72*(temple(.64*p+.36*tip,colors)-colors)
    else:
        # Fine dark fibres overlap white down at the border. Avoid dark
        # spikes extending far beyond the marking on the longest locks.
        dye=saddle(.71*p+.29*tip,colors)
        colors+=.79*(dye-colors)
    colors*=rng.uniform(.795,1.103,(count,1))
    colors=colors**1.033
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
    # The longer locks bend at an intermediate station. A tuft and its
    # tip share skin weights so the clavicle never pulls them apart.
    a,b,n=field['start'],field['tip'],field['n']
    count=len(a)
    width=(.00112 if head else .00203)*rng.uniform(.49,1.51,(count,1))*smooth(0,.024,field['length'])[:,None]
    r=norm(field['across']+rng.normal(0,.48,(count,1))*n)*width
    tipn=norm(n+.12*norm(b-a))
    curved=(field['length']>(.037 if head else .073))&(rng.random(count)<(.39 if head else .63))
    width[curved]*=1.17
    r[curved]*=1.17
    m=.53*a[curved]+.47*b[curved]+field['arc'][curved]*.71
    midr=r[curved]*.64
    tips=np.stack([a-r,a+r,b],axis=1).reshape(-1,3)
    bends=np.stack([m-midr,m+midr],axis=1).reshape(-1,3)
    p=np.vstack([tips,bends])
    root=np.stack([n,n,tipn],axis=1).reshape(-1,3)
    normal=np.vstack([root,np.repeat(norm(n[curved]+tipn[curved]),2,axis=0)])
    color=field['colors'][:,None,:]*np.array([.94,.96,1.099])[None,:,None]
    color=np.vstack([color.reshape(-1,3),np.repeat(field['colors'][curved],2,axis=0)])
    tri=np.arange(count*3).reshape(-1,3)
    l,r,t=tri[curved].T
    i,j=(3*count+np.arange(len(l)*2)).reshape(-1,2).T
    curved_tri=np.column_stack([l,r,i,r,j,i,i,j,t]).reshape(-1,3)
    f=np.vstack([tri[~curved],curved_tri])
    uv=np.vstack([np.tile([[0,0,0],[1,0,0],[.5,1,0]],(count,1)),np.tile([[.18,.47,0],[.82,.47,0]],(len(l),1))])
    data=dict(p=p,n=normal,c=color,f=f,uvcoat=uv,s=(1.+.32*uv[:,1:2]))
    for k in ('wet','j','w','ao'):
        data[k]=np.vstack([np.repeat(field[k],3,axis=0),np.repeat(field[k][curved],2,axis=0)])
    return data
