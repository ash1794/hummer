"""Offline shading and strand interpolation for the neutral Cycles stage."""
from skin import C, J, bpy, faces, norm, np, rig, smooth, zup
from irises import eyes


def local_points(data):
    """Undo the authoring bind on a single-bone part, as in the live shader."""
    joint=data['j']
    if joint.ndim>1: joint=joint[:,0]
    local=np.empty_like(data['p'])
    for j in np.unique(joint):
        inv=np.linalg.inv(np.array(rig['bones'][j]['world']).reshape(4,4).T)
        ids=joint==j
        local[ids]=np.einsum('ij,kj->ik',data['p'][ids],inv[:3,:3])+inv[:3,3]
    assert np.isfinite(local).all()
    return local


def iris(live):
    """Preserve both corneal patches and the fitted blink aperture."""
    data=eyes()
    x,y,_=local_points(data).T
    side=np.sign(data['p'][:,0])
    # Dot the incoming ray against each posed joint axis, omitting its
    # scale just as in vOptic. Keep the axes in Blender object space.
    axes=live[data['j'],:3,:3]
    optics={'Eye '+label:zup(norm(axes[:,:,i])) for i,label in enumerate('XYZ')}
    optics['Cornea']=np.column_stack([x,y,side])
    optics['Tear film']=1-smooth(.72,1.11,np.hypot((x+side*.004)*20.6,(y-.004)*24.))
    data['optics']=optics
    # Use the shared subdivision from eyes(), replacing its export pigment
    # with stationary lid shade. The iris moves under that shade at render.
    shade=(1-.68*smooth(-.003,.022,y+.15*np.abs(x)))*(1-.34*smooth(.025,.048,np.abs(x)))
    data['c']=np.array([.117,.144,.056])*shade[:,None]
    data['n']=norm(np.column_stack([.117*side+x*18,y*23+.032,np.ones_like(x)]))
    return data


class _EyeGroup:
    """Build small, named Cycles groups with editable inputs in the saved scene."""
    def __init__(self,name,inputs):
        self.tree=bpy.data.node_groups.new(name,'ShaderNodeTree')
        self.inlet=self.tree.nodes.new('NodeGroupInput')
        for label,kind,value in inputs:
            sock=self.tree.interface.new_socket(name=label,in_out='INPUT',socket_type='NodeSocket'+kind)
            sock.default_value=value
            if kind=='Float':
                sock.min_value=-.028 if label.startswith('Gaze') else 0.
                sock.max_value=.048 if label=='Aperture' else .028

    def node(self,kind,*args,**options):
        n=self.tree.nodes.new('ShaderNode'+kind)
        for name,value in options.items():setattr(n,name,value)
        for socket,value in zip((s for s in n.inputs if s.enabled),args):
            if isinstance(value,bpy.types.NodeSocket):self.tree.links.new(value,socket)
            else:socket.default_value=value
        return [s for s in n.outputs if s.enabled]

    def scalar(self,op,*args):
        return self.node('Math',*args,operation=op)[0]

    def vector(self,op,*args):
        return self.node('VectorMath',*args,operation=op)[0]

    def ramp(self,x,low,high,a=0.,b=1.):
        return self.node('MapRange',x,low,high,a,b,interpolation_type='SMOOTHSTEP',clamp=True)[0]

    def install(self,mat,out,label,location):
        self.tree.interface.new_socket(name=label,in_out='OUTPUT',socket_type='NodeSocketVector')
        end=self.tree.nodes.new('NodeGroupOutput')
        self.tree.links.new(out,end.inputs[0])
        # Arrange each column by distance from the output. Leave input
        # controls visible, collapse only the internal arithmetic.
        levels={}
        def arrange(n,level):
            if level<=levels.get(n,-1):return
            levels[n]=level
            for inp in n.inputs:
                for link in inp.links:arrange(link.from_node,level+1)
        arrange(end,0)
        for level in range(max(levels.values())+1):
            column=[n for n in levels if levels[n]==level]
            for i,n in enumerate(column):
                n.location=(-level*233,(.5*(len(column)-1)-i)*248)
                n.hide=n.type in {'MATH','VECT_MATH','MAP_RANGE','COMBXYZ','SEPXYZ','TEX_NOISE','MIX'}
        group=mat.node_tree.nodes.new('ShaderNodeGroup')
        group.node_tree=self.tree
        group.name=self.tree.name
        group.location=location
        group.width=216
        return group


def _cornea(mat,gaze):
    # Match coatShader and HummerPigment. Trace each incoming ray in the
    # local eye frame, including when the artist moves the saved camera.
    gx,gy,focus,_=gaze
    g=_EyeGroup('Corneal refraction',[('Gaze X','Float',gx),('Gaze Y','Float',gy),
                                    ('Convergence','Float',focus)])
    sx,sy,vergence=g.inlet.outputs[:3]
    m,v=g.scalar,g.vector
    def xyz(x,y,z):return g.node('CombineXYZ',x,y,z)[0]
    def attr(name):
        n=g.tree.nodes.new('ShaderNodeAttribute')
        n.label=n.attribute_name=name
        return n.outputs['Vector']
    ray=g.tree.nodes.new('ShaderNodeNewGeometry').outputs['Incoming']
    ray=g.node('VectorTransform',ray,vector_type='VECTOR',convert_from='WORLD',convert_to='OBJECT')[0]
    sight=xyz(*(v('DOT_PRODUCT',ray,attr('Eye '+label)) for label in 'XYZ'))
    rest=attr('Cornea')
    side=g.node('SeparateXYZ',rest)[2]
    xy=v('MULTIPLY',rest,(1,1,0))
    axis=v('NORMALIZE',xyz(m('MULTIPLY',side,.325),.063,1))
    normal=v('NORMALIZE',v('MULTIPLY_ADD',xy,(13.64,14.1,0),axis))
    def trace(incoming):
        bent=v('REFRACT',incoming,normal,.748)
        descent=m('MAXIMUM',.48,m('MULTIPLY',-1,v('DOT_PRODUCT',bent,axis)))
        return v('SCALE',bent,m('DIVIDE',1,descent))
    # Subtract the head-on trace to retain the original portrait fit.
    shift=v('SUBTRACT',trace(v('SCALE',v('NORMALIZE',sight),-1)),trace((0,0,-1)))
    shift.node.label='Ray deflection'
    depth=m('MAXIMUM',.0045,m('MULTIPLY_ADD',-3.18,v('DOT_PRODUCT',xy,xy),.0138))
    depth.node.label='Iris depth'
    aim=xyz(m('SUBTRACT',m('MULTIPLY',side,vergence),sx),m('SUBTRACT',.001,sy),0)
    st=v('ADD',v('ADD',xy,aim),v('SCALE',shift,depth))
    return g.install(mat,v('MULTIPLY',st,(1,1,0)),'Refracted ST',(-768,42))


def iris_shader(mat,bs,gaze):
    """The live gaze sits behind a clear coat with separate reflections."""
    nodes=mat.node_tree.nodes
    conn=mat.node_tree.links.new
    bs.inputs['IOR'].default_value=1/.748
    bs.inputs['Coat IOR'].default_value=1/.748
    bs.inputs['Roughness'].default_value=.104
    bs.inputs['Coat Roughness'].default_value=.062
    film=nodes.new('ShaderNodeAttribute')
    film.attribute_name='Tear film'
    film.location=(-723,-212)
    for i,(key,amount) in enumerate([('Specular IOR Level',.251),('Coat Weight',.134)]):
        intensity=nodes.new('ShaderNodeMath')
        intensity.operation='MULTIPLY'
        intensity.inputs[1].default_value=amount
        intensity.location=(-345,-196-191*i)
        conn(film.outputs['Fac'],intensity.inputs[0])
        conn(intensity.outputs[0],bs.inputs[key])

    lens=_cornea(mat,gaze)
    g=_EyeGroup('Feline iris',[('Refracted ST','Vector',(0,0,0)),('Aperture','Float',gaze[3])])
    st,aperture=g.inlet.outputs[:2]
    m,v,ramp=g.scalar,g.vector,g.ramp
    def mix(a,b,t):return g.node('Mix',t,a,b,data_type='VECTOR')[0]
    x,y,_=g.node('SeparateXYZ',st)
    radius=v('LENGTH',v('MULTIPLY',st,(21.1,22.75,0)))
    # A narrow pupil has tapered ends. In low light its outline rounds.
    dusk=ramp(aperture,.016,.034)
    width=m('MINIMUM',.033,m('MULTIPLY_ADD',.738,aperture,.008))
    height=m('MULTIPLY_ADD',.005,dusk,.028)
    h=m('DIVIDE',m('ABSOLUTE',x),width)
    k=m('DIVIDE',m('ABSOLUTE',m('ADD',y,.001)),height)
    ellipse=m('SQRT',m('ADD',m('MULTIPLY',h,h),m('MULTIPLY',k,k)))
    slit=m('MULTIPLY_ADD',k,k,h)
    pupil=m('MULTIPLY_ADD',m('SUBTRACT',ellipse,slit),m('MULTIPLY_ADD',.333,dusk,.667),slit)
    pupil.node.label='Pupil'
    # Sample noise around a cylinder so the radial fibres never meet at a seam.
    direction=v('NORMALIZE',st)
    def spokes(freq,drift):
        up=g.node('CombineXYZ',0,0,m('MULTIPLY',radius,drift))[0]
        p=v('ADD',v('SCALE',direction,freq),up)
        return g.node('TexNoise',p,1.,2.17,.538,2.,.229)[0]
    threads=spokes(33.,9.51)
    folds=spokes(12.6,4.4)
    rays=m('ADD',m('MULTIPLY',1.63,threads),m('MULTIPLY',.94,folds))
    field=g.node('Attribute',attribute_name='Pigment',label='Iris shade')[0]
    border=m('MULTIPLY_ADD',-.27,m('SUBTRACT',threads,.5),pupil)
    collar=ramp(border,1.06,1.28,.34,0.)
    field=mix(field,(.159,.116,.045),collar)
    field=v('SCALE',field,m('SUBTRACT',rays,.285))
    arc=ramp(m('SUBTRACT',m('MULTIPLY',x,.29),y),.003,.031)
    light=m('MULTIPLY',arc,ramp(radius,.38,.718))
    field=v('ADD',field,v('SCALE',(.041,.027,.008),light))
    field=v('SCALE',field,ramp(pupil,.97,1.19,.52,1.))
    rim=m('MULTIPLY_ADD',.04,m('SUBTRACT',folds,.5),radius)
    field=mix(field,(.008,.008,.009),ramp(rim,.685,.974))
    field=v('SCALE',field,m('MULTIPLY_ADD',-.56,dusk,1.))
    black=mix((.0017,.0027,.0042),(.0027,.0045,.0082),dusk)
    pigment=mix(black,field,ramp(pupil,.938,1.062))
    colour=g.install(mat,pigment,'Pigment',(-405,42))
    conn(lens.outputs[0],colour.inputs[0])
    conn(colour.outputs[0],bs.inputs['Base Color'])


def pinna(data):
    # The pinnae carry their own folded cartilage and root colours. Projecting
    # the flat face artwork across the inner cup erases that pigmentation.
    x,y,z=local_points(data).T
    inner=smooth(.016,.05,z+y*.22)
    root=1-smooth(-.01,.16,y)
    # The inner wall slopes away from the lip. Keep the translucent high
    # rim separate from the much narrower, shadowed entrance to the canal.
    hollow=smooth(.025,-.033,z-.385*np.abs(x))*smooth(.279,.108,y)*smooth(.59,.45,data['s'][:,0])
    data['c']=np.minimum(data['c'],1)
    data['c']*=1.-hollow[:,None]*np.array([.393,.451,.312])
    data['c']*=((.704+.046*inner)*(1-.23*root))[:,None]*np.array([1.,.937,.901])
    data['c']+=np.array([.039,.019,.011])*(smooth(.085,.28,y)*inner)[:,None]
    data['grain']=np.column_stack([np.abs(x)-.38*y+.009*np.sin(16*y),.23*y+.066*np.abs(x),.59*z])


def ear_fibres(placed,entries=None):
    # Each isolated ribbon has 3, 5 or 11 vertices. The long hairs have five
    # spans with a rolled tip and a dark root. The 5-vertex ribbon stores its
    # tip *before* the two intermediate stations. Preserve both layouts.
    ear=[i for i,b in enumerate(rig['bones']) if b['name']=='Ear']
    f=faces('faceFur')
    f=f[np.isin(J[f[:,0],0],ear)]
    v,indices=np.unique(f.ravel(),return_inverse=True)
    edges=indices.reshape(-1,3)
    end=np.arange(len(v))
    np.maximum.at(end,edges.min(1),edges.max(1))
    cuts=np.flatnonzero(np.maximum.accumulate(end)==np.arange(len(v)))+1
    sizes=np.diff(np.r_[0,cuts])
    assert np.isin(sizes,[3,5,11]).all()
    points=[]
    radii=[]
    colors=[]
    roots=[]
    for size in (3,5,11):
        start=v[(cuts-sizes)[sizes==size]]
        ids=start[:,None]+np.arange(size)
        roots.append(start)
        p=placed['p'][ids]
        a=(p[:,0]+p[:,1])*.5
        radius=.5*np.linalg.norm(p[:,1]-p[:,0],axis=1)
        t=np.linspace(0,1,6)[None,:,None]
        if size==11:
            pos=np.concatenate([.5*(p[:,0:10:2]+p[:,1:10:2]),p[:,10:11]],axis=1)
            col=C[ids[:,::2]]
        else:
            delta=p[:,2]-a
            arc=placed['n'][start]*np.linalg.norm(delta,axis=1,keepdims=True)*.041
            if size==5: arc=.5*(p[:,3]+p[:,4])-a-.54*delta
            pos=a[:,None]+t*delta[:,None]+4*t*(1-t)*arc[:,None]
            col=(1-t)*C[ids[:,0:1]]+t*C[ids[:,2:3]]
        points.append(pos)
        radii.append(radius[:,None]*np.array([.76,.85,.73,.57,.36,.045]))
        colors.append(col*1.104)
    p=np.concatenate(points)
    c=np.concatenate(colors).reshape(-1,3)
    curves=bpy.data.hair_curves.new('Inner ear tufts')
    curves.add_curves([6]*len(p))
    curves.position_data.foreach_set('vector',zup(p.reshape(-1,3)).astype('f4').ravel())
    curves.attributes.new(name='radius',type='FLOAT',domain='POINT').data.foreach_set('value',np.concatenate(radii).astype('f4').ravel())
    curves.attributes.new(name='Pigment',type='FLOAT_COLOR',domain='POINT').data.foreach_set('color',np.column_stack([c,np.ones(len(c))]).astype('f4').ravel())
    obj=bpy.data.objects.new(curves.name,curves)
    bpy.context.collection.objects.link(obj)
    if entries is not None:
        from studio_rig import register
        ids=np.concatenate(roots)
        register(entries,obj,dict(j=J[ids],w=placed['w'][ids]),True,'CURVE')
    return obj


def ink(data,uv):
    """Reinstate the game's final UV mask on the corrected skin, in linear RGB."""
    from skin import work
    image=bpy.data.images.load(str(work/'coat-atlas.webp'))
    w,h=image.size
    pixels=np.empty(w*h*4,'f4')
    image.pixels.foreach_get(pixels)
    bpy.data.images.remove(image)
    pixels=pixels.reshape(h,w,4)[:,:,:3]
    pixels=np.where(pixels<.04045,pixels/12.92,((pixels+.055)/1.055)**2.4)
    assert len(uv)==len(data['p'])
    active=uv[:,2]>.005
    x,y=(uv[active,:2]*[w,h]-.5).T
    i,j=x.astype(int),y.astype(int)
    u,v=(x-i)[:,None],(y-j)[:,None]
    colour=(1-v)*((1-u)*pixels[j,i]+u*pixels[j,i+1])+v*((1-u)*pixels[j+1,i]+u*pixels[j+1,i+1])
    dye=np.clip((colour*[1,1.06,1.09]-.019)*1.014,.007,1)
    c=data['c']
    c[active]+=(dye-c[active])*(.776*uv[active,2:3])


def ticking(p,c):
    # Break the dorsal bars across the ribs and preserve the white sock below
    # the warm patch. Use rest coordinates so the bars wrap with the coat.
    x,y,z=p.T
    grain=np.sin(229*x+131*z+97*y)*np.cos(301*y-169*z-411*x)
    back=(z<.277)&(z>-.535)&(y>.576)&(y<1.18)
    arc=z+.42*np.abs(x)+.061+.015*grain
    bands=np.sin(68*arc+.96*np.sin(49*x-18*z+17*y))
    c*=1+(.61*bands*back*smooth(.52,.19,c[:,0]))[:,None]
    edge=y+.019*np.sin(38*z)+.011*grain
    mark=smooth(.158,.22,edge)*smooth(.43,.332,edge)*smooth(.092,.182,x)
    mark*=smooth(.081,.023,np.abs(z-.463-.31*(y-.289)))
    bars=.5+.5*np.sin(139*edge-33*z+1.1+.26*grain)
    c+=(np.array([.153,.101,.072])*(.54+.87*bars)[:,None]-c)*(.81*mark)[:,None]


def grain_coordinates(data):
    # Use a rest-space growth chart for the fine nap between strands, from
    # the same directional fields as peltMaterial. The muzzle turns across
    # the bridge, the bib down and outward over the sternum.
    x,y,z=data['p'].T
    ax=np.sqrt(.00039+x*x)
    swirl=.009*np.sin(34*x+18*y-11*z)+.006*np.sin(21*y+27*z)
    bib=smooth(.37,.601,z)*smooth(.356,.711,y)
    def pair(u,v):return np.column_stack([u,v])
    def blend(a,b,t):return a+(b-a)*t[:,None]
    body=pair(y-.46*z+.49*ax+swirl,.2*z+.12*ax)
    breast=pair(x+.22*np.tanh(7.4*x+.1)*(y-.8)+swirl+.005*np.cos(39*y+52*x),.173*y+.081*z)
    coat=blend(body,breast,bib)
    brow=pair(x-.174*(y-1.15)*np.tanh(12*x)+.052*z,.122*y+.107*z)
    cheek=pair(y+.316*ax-.214*z,.18*ax-.096*z)
    face=blend(brow,cheek,smooth(.056,.158,ax-.34*(y-1.19)))
    off=.0017*np.sin(112*x+91*y)+.0009*np.cos(149*z+74*ax)
    short=pair(x*(1.217-.74*(y-1.22))+off,.39*y-.224*z)
    muzzle=pair(y-.19*z+.352*ax+off,.317*ax-.183*z)
    nap=blend(short,muzzle,smooth(.024,.08,ax+.45*(1.179-y)))
    face=blend(face*1.43,nap*1.83,smooth(.74,.864,z)*smooth(1.026,1.093,y))
    chart=blend(coat,face,smooth(.724,.771,data['s'][:,0]))
    chart[:,0]+=.0019*np.sin(69*z+59*x+42*y)+.0013*np.sin(94*y)
    return np.column_stack([chart,np.zeros(len(x))])


def guard_hairs(rows,density):
    # The same guide strips and close-up fans as the portrait shader. Lift the
    # individual tips just above the dense down, with a natural tapered radius.
    rng=np.random.default_rng(2142)
    if density<1: rows=rows[rng.random(len(rows))<density]
    p,start,mid,tip,c=np.split(rows[:,:15].astype(float),5,axis=1)
    delta=tip-start
    arc=(mid-start-.47*delta)/(4*.47*.53)
    across=norm(np.cross(arc,delta))
    ticking(p,c)
    c*=rng.uniform(.76,1.14,(len(c),1))
    length=np.linalg.norm(delta,axis=1)
    field=dict(start=start,tip=tip,arc=arc,across=across,colors=c,taper=np.zeros(len(p)))
    if rows.shape[1]==23:
        field.update(j=rows[:,15:19].astype(int),w=rows[:,19:],rest=p)
    field['thickness']=.46+.54*smooth(.009,.042,length)
    return field


def tail_tips(tail):
    # A few awns rise through the longer silver fibres. Vary their lift and
    # taper with the length of each lock, preserving the resting guide fan.
    rng=np.random.default_rng(72626)
    a,b,n=tail['start'],tail['tip'],tail['n']
    length=np.linalg.norm(b-a,axis=1)
    outer=rng.random(len(a))**5
    lift=outer*smooth(.033,.114,length)
    b+=n*(lift*.018)[:,None]
    tail['arc']+=n*(lift*.0046)[:,None]
    tail['arc']+=tail['across']*(lift*rng.normal(0,.009,len(a)))[:,None]
    tail['taper']=1.-outer
    tail['thickness']=.995-.185*outer
    c=tail['colors']
    pale=smooth(.061,.315,c[:,0])
    c*=((1+.28*outer)*(1.069+.104*pale)*rng.uniform(.61,1.39,len(a)))[:,None]


def ruff(field):
    """Separate the soft underlayer into locks trailing over the breastbone."""
    p=field['start']
    x,y,z=p.T
    n=field['n']
    delta=field['tip']-p
    length=np.linalg.norm(delta,axis=1)
    bib=smooth(.367,.607,z)*smooth(.863,.749,z)*smooth(.49,.69,y)*smooth(1.16,1.02,y)
    bib*=smooth(.027,.085,length)*smooth(-.025,.49,n[:,2])
    # Neighbouring fibres first follow the hollow of the throat, then fan
    # out over the shoulders. Follow the curved chest instead of a flat arc.
    along=x-.28*np.tanh(11*x)*(1-y)+.009*np.sin(24*y+7*z)
    wave=.61*np.sin(81*along+11*y)+.39*np.sin(129*along-9*y+14*z)
    fan=np.tanh(12*x)*(.454*smooth(.696,.99,y)-.094)
    side=norm(np.column_stack([n[:,2],np.zeros(len(x)),-n[:,0]]))
    reach=np.minimum(.142,length)*bib
    drift=np.random.default_rng(9012).normal(0,.076,len(p))
    turn=side*((fan+.107*wave+drift)*reach)[:,None]
    lift=n*(wave*reach)[:,None]
    field['tip']+=norm(delta+turn+.044*lift)*length[:,None]-delta
    field['arc']+=.214*turn+.029*lift
    field['colors']*=(1+.061*wave*bib)[:,None]
