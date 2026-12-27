"""Neutral Cycles look development. Run after staging the game mesh and atlas.

sh model/build.sh --studio --bare --views portrait,threequarter,side,rearquarter
sh model/build.sh --studio --motion --bare
Or render another outfit from the same stage with Blender and --scarf sky.
"""
import sys, argparse
from pathlib import Path
from mathutils import Matrix
sys.path.insert(0,str(Path(__file__).resolve().parent))
from groom import *
from studio_fibres import (ear_fibres, iris, iris_shader, pinna, grain_coordinates, ink,
                           ticking, guard_hairs, tail_tips, ruff, local_points)
parser=argparse.ArgumentParser()
parser.add_argument('--views')
parser.add_argument('--samples',type=int,default=32)
parser.add_argument('--size',type=int,default=1050)
parser.add_argument('--density',type=float,default=1.)
parser.add_argument('--save',action='store_true')
parser.add_argument('--bare',action='store_true')
parser.add_argument('--motion',action='store_true',help='Bind the studio groom and bake the editable pose study')
parser.add_argument('--scarf',default='brick',type=str.lower,help='Colour name from the game wardrobe')
parser.add_argument('--cpu',action='store_true')
args=parser.parse_args(sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else [])
args.views=args.views or ('study' if args.motion else 'threequarter,head')
if 'study' in args.views.split(',') and (args.views!='study' or not args.motion):
    parser.error('The moving camera needs --motion and a single study view')
bpy.ops.wm.read_factory_settings(use_empty=True)
entries=None
if args.motion:
    from studio_rig import register,animate,attach_roots,bind_guards,study_camera
    entries=[]
sc=bpy.context.scene
sc.render.engine='CYCLES'
sc.cycles.samples=args.samples
sc.cycles.use_denoising=True
sc.cycles.use_adaptive_sampling=True
sc.cycles.adaptive_threshold=.017
sc.cycles.filter_width=.93
sc.cycles.max_bounces=6
sc.cycles.diffuse_bounces=2
sc.cycles.glossy_bounces=3
sc.cycles.transparent_max_bounces=6
sc.cycles.sample_clamp_indirect=5.
if not args.cpu:
    try:
        cp=bpy.context.preferences.addons['cycles'].preferences
        try:
            cp.compute_device_type='METAL'
        except TypeError:
            cp.compute_device_type='OPTIX'
        cp.refresh_devices()
        for device in cp.devices: device.use=(device.type!='CPU')
        sc.cycles.device='GPU' if any(d.use for d in cp.devices) else 'CPU'
    except Exception as e: print('Default CPU engine',e)
sc.view_settings.view_transform='AgX'
sc.view_settings.look='AgX - Medium High Contrast'
sc.view_settings.exposure=-.365
sc.render.image_settings.file_format='PNG'
sc.render.resolution_percentage=100
sc.render.resolution_x=args.size
sc.render.resolution_y=round(args.size*.765)
world=sc.world=bpy.data.worlds.new('Cool daylight')
world.use_nodes=True
world.node_tree.nodes.get('Background').inputs['Color'].default_value=(.769,.855,1.,1.)
world.node_tree.nodes.get('Background').inputs['Strength'].default_value=.72

def material(name,kind='',color=None):
    mat=bpy.data.materials.new(name)
    mat.use_nodes=True
    nodes=mat.node_tree.nodes
    conn=mat.node_tree.links.new
    nodes.clear()
    put=nodes.new('ShaderNodeOutputMaterial')
    put.location=(440,30)
    if kind=='hair':
        bs=nodes.new('ShaderNodeBsdfHairPrincipled')
        bs.parametrization='COLOR'
        bs.inputs['Roughness'].default_value=.338
        bs.inputs['Radial Roughness'].default_value=.377
        bs.inputs['Random Roughness'].default_value=.212
        bs.inputs['IOR'].default_value=1.52
        bs.inputs['Coat'].default_value=.09
        rgb=bs.inputs['Color']
    else:
        bs=nodes.new('ShaderNodeBsdfPrincipled')
        bs.inputs['Roughness'].default_value=.64
        bs.inputs['Specular IOR Level'].default_value=.32
        rgb=bs.inputs['Base Color']
        if kind in ('nose','ear','pads','tongue'):
            bs.inputs['Subsurface Weight'].default_value=.047
            bs.inputs['Subsurface Scale'].default_value=.004 if kind=='ear' else .008
            bs.inputs['Roughness'].default_value=.38 if kind in ('nose','tongue') else .54
        if kind in ('cloth','base','nose','ear'):
            bs.inputs['Sheen Weight'].default_value=.135 if kind=='cloth' else .08 if kind=='base' else 0.
            if kind=='cloth':
                bs.inputs['Specular IOR Level'].default_value=.135
                bs.inputs['Roughness'].default_value=.818
            detail=nodes.new('ShaderNodeTexNoise')
            detail.location=(-620,-150)
            detail.inputs['Scale'].default_value={'cloth':524,'nose':35,'ear':511,'base':364}[kind]
            detail.inputs['Detail'].default_value=3
            bump=nodes.new('ShaderNodeBump')
            bump.inputs['Distance'].default_value=.0016
            bump.inputs['Strength'].default_value=.56
            bump.location=(-240,-210)
            conn(detail.outputs['Fac'],bump.inputs['Height'])
            conn(bump.outputs['Normal'],bs.inputs['Normal'])
            if kind in ('base','ear','cloth'):
                coord=nodes.new('ShaderNodeAttribute')
                coord.attribute_name='Grain'
                coord.location=(-900,-150)
                conn(coord.outputs['Vector'],detail.inputs['Vector'])
    if color is not None:
        bs.inputs['Specular IOR Level'].default_value=0.
        bs.inputs['Roughness'].default_value=1.
        rgb.default_value=(*color,1)
    elif kind=='eye':
        iris_shader(mat,bs,gaze)
    else:
        pigment=nodes.new('ShaderNodeAttribute')
        pigment.attribute_name='Pigment'
        pigment.location=(-520,160)
        tint=pigment.outputs['Color']
        if kind in ('hair','nose','base','ear','cloth'):
            # A tapered hair becomes more translucent toward its tip. On
            # the skin, preserve the fine directional grain between fibres.
            if kind=='hair':
                shaft=nodes.new('ShaderNodeHairInfo')
                shaft.location=(-950,-144)
                source=shaft.outputs['Intercept']
                slope,offset=.53,.683
            else:
                source=detail.outputs['Fac']
                slope=1.18 if kind=='base' else .78
                offset=1-.5*slope
            ramp=nodes.new('ShaderNodeMath')
            ramp.operation='MULTIPLY_ADD'
            ramp.location=(-395,-76)
            ramp.inputs[1].default_value=slope
            ramp.inputs[2].default_value=offset
            conn(source,ramp.inputs[0])
            gain=nodes.new('ShaderNodeVectorMath')
            gain.operation='SCALE'
            gain.location=(-183,175)
            conn(tint,gain.inputs[0])
            conn(ramp.outputs[0],gain.inputs['Scale'])
            tint=gain.outputs[0]
        conn(tint,rgb)
    conn(bs.outputs[0],put.inputs['Surface'])
    return mat

hair=material('Guard hair • directional melange','hair')
coat=material('Double coat • root colour','base')

def surface(name,data,mat):
    f=data['f'].copy()
    a,b,c=data['p'][f].transpose(1,0,2)
    invert=np.sum(np.cross(b-a,c-a)*data['n'][f].mean(axis=1),axis=1)<0
    if name=='Tongue':
        # Retraction collapses all 20 rings to the lip. Computing winding
        # on that near-flat surface flips random faces when it extends.
        # Rings advance clockwise along the blade in articulation.js.
        f=f[:,::-1]
    else:
        f[invert]=f[invert,::-1]
    obj=make_mesh(name,data['p'],f)
    if name=='Scarf':
        # On the narrow ribbon edges, the averaged vertex normals can
        # face the wrong side. Keep each connected cloth strip coherent.
        bm=bmesh.new()
        bm.from_mesh(obj.data)
        bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces))
        bm.to_mesh(obj.data)
        bm.free()
        # Round the angular knot and free-cut ends for close inspection.
        finish=obj.modifiers.new('Folded edge','SUBSURF')
        finish.levels=1
        finish.render_levels=1
    save_colors(obj,data['c'])
    if 'grain' in data:
        attr=obj.data.attributes.new(name='Grain',type='FLOAT_VECTOR',domain='POINT')
        attr.data.foreach_set('vector',data['grain'].astype('f4').ravel())
    if name=='Iris':
        for label,values in data['optics'].items():
            kind,field=('FLOAT','value') if values.ndim==1 else ('FLOAT_VECTOR','vector')
            attr=obj.data.attributes.new(name=label,type=kind,domain='POINT')
            attr.data.foreach_set(field,values.astype('f4').ravel())
        # Preserve the corneal normals over the subdivided iris. The
        # shallow lid aperture alone reflects the entire window at once.
        obj.data.normals_split_custom_set_from_vertices(zup(data['n']).tolist())
    obj.data.materials.append(mat)
    if args.motion:register(entries,obj,data,local=mat!=coat)
    return obj

# The authoring bind keeps the eyes looking forward, the plume raised
# and all paw contacts fixed for export. Preview the same relaxed pose
# as the profile check, including every articulated attachment.
def standing():
    import subprocess
    source=r"""
        import {Vector3} from 'three'
        import {starter,scarves} from './src/wardrobe.js'
        import {loadCharacter,sampleIdentity} from './model/identity.mjs'
        const cat=await loadCharacter({staged:true})
        sampleIdentity(cat)
        const swatch=[starter,...scarves].find(s=>s.name.toLowerCase()===process.argv[1])
        if(!swatch)throw Error('Unknown scarf colour '+process.argv[1])
        cat.scarf(true,swatch.color)
        cat.detail(true)
        cat.root.updateMatrixWorld(true)
        const bones=cat.body.skeleton.bones
        const shader={uniforms:{},vertexShader:'',fragmentShader:''}
        cat.body.parent.material.onBeforeCompile(shader)
        const detail=cat.body.parent
        const {vertexStart,vertexCount}=detail.userData.parts.find(p=>p.name==='scarf')
        const dye=detail.geometry.attributes.color.array.slice(3*vertexStart,3*(vertexStart+vertexCount))
        const {_surface,_pigment}=cat.body.geometry.attributes
        // Only the skin uses atlas UVs. The strips use local root and tip UVs.
        const n=_surface.array.findIndex(x=>x>.95)
        process.stdout.write(JSON.stringify([bones.map(b=>[b.name,b.matrixWorld.toArray()]),
          shader.uniforms.felineGaze.value.toArray(),n,vertexCount])+'\n')
        process.stdout.write(Buffer.from(dye.buffer))
        process.stdout.write(Buffer.from(new Float32Array(_pigment.array.subarray(0,n*3)).buffer))
        // Store the rest root for ticking plus the posed root, bend, tip and dye.
        const rows=[]
        for(const mesh of [cat.body,cat.body.getObjectByName('Guard hairs')]){
          const {attributes:a,index:{array:f}}=mesh.geometry
          const point=i=>mesh.getVertexPosition(i,new Vector3()).applyMatrix4(mesh.matrixWorld)
          for(let i=0;i<f.length;i+=3){
            const l=f[i],r=f[i+1]
            if(a._surface.getX(l)<.95)continue
            const bent=a._surface.getX(f[i+2])<1.28,t=f[i+(bent?8:2)]
            if(!(a._surface.getX(t)>1.28))throw Error('Missing tip on a portrait guide')
            const root=point(l).lerp(point(r),.5),tip=point(t)
            const mid=bent?point(f[i+2]).lerp(point(f[i+4]),.5):root.clone().lerp(tip,.47)
            const tint=new Vector3().fromBufferAttribute(a.color,l)
              .lerp(new Vector3().fromBufferAttribute(a.color,t),.68)
            const rest=new Vector3().fromBufferAttribute(a.position,l)
            if(process.argv[2]==='motion')rest.lerp(new Vector3().fromBufferAttribute(a.position,r),.5)
            rows.push(...rest,...root,...mid,...tip,...tint)
            if(process.argv[2]==='motion'){
              for(const attr of [a.skinIndex,a.skinWeight])for(let k=0;k<4;k++)rows.push(attr.getComponent(l,k))
            }
            if(bent)i+=6
          }
        }
        process.stdout.write(Buffer.from(new Float32Array(rows).buffer))
    """
    # A small JSON header precedes contiguous float RGB, UV and guide
    # records. No intermediate geometry or textures go into the project.
    packed=subprocess.check_output(['node','--input-type=module','-e',source,'--',args.scarf,'motion' if args.motion else 'still'],cwd=base.parent)
    header,buffer=packed.split(b'\n',1)
    bones,gaze,n,m=json.loads(header)
    dye,uv,rows=np.split(np.frombuffer(buffer,'f4'),[3*m,3*(m+n)])
    dye,uv=dye.reshape(-1,3),uv.reshape(-1,3)
    rows=rows.reshape(-1,23 if args.motion else 15)
    assert np.isfinite(rows).all()
    assert [name for name,matrix in bones]==[bone['name'] for bone in rig['bones']]
    frames=lambda world:np.asarray(world).reshape(-1,4,4).transpose(0,2,1)
    live=frames([matrix for name,matrix in bones])
    bind=frames([bone['world'] for bone in rig['bones']])
    deform=live@np.linalg.inv(bind)
    def pose(data,local=False):
        j=data['j']
        if j.ndim==1:
            matrix=deform[j]
        else:
            w=data['w']
            matrix=deform[j[:,0]]
            blend=w[:,0]<1
            def mix(palette):
                return np.einsum('ij,ijkl->ikl',w[blend],palette[j[blend]])
            # Detail vertices originate in joint space. Recover the
            # original point from the whole blended transform. The skin
            # and its hair roots use separate inverse bind matrices.
            matrix[blend]=mix(live)@np.linalg.inv(mix(bind)) if local else mix(deform)
        posed=dict(data)
        for key in ('p','start','tip','n','arc','across'):
            if key not in data:continue
            v=np.einsum('ijk,ik->ij',matrix[:,:3,:3],data[key])
            if key in ('p','start','tip'):v+=matrix[:,:3,3]
            if key in ('n','across'):v=norm(v)
            posed[key]=v
        return posed
    return pose,gaze,uv,rows,dye,live

# Stop the dense hair curves at the first fold of the removable scarf.
# A quadratic arc restricted to [0,t] has the same bow scaled by t².
def tuck(field,cloth):
    a=field['start']
    d=field['tip']-a
    m=field['arc']
    inside=(a[:,1]>.59)&(a[:,1]<1.32)&(a[:,2]>.057)&(a[:,2]<.831)
    ids=np.flatnonzero(inside)
    t=np.ones((len(ids),1))
    # Test the four intervals used by the Cycles curves. Convert the rays
    # to the Z-up space of the evaluated cloth.
    for u in (0.,.25,.5,.75):
        start=a[ids]+u*d[ids]+4*u*(1-u)*m[ids]
        delta=.25*d[ids]+(.75-2*u)*m[ids]
        length=np.linalg.norm(delta,axis=1)
        for i,(p,v,span) in enumerate(zip(zup(start).tolist(),zup(delta).tolist(),length)):
            if t[i,0]<1 or span<1e-6:continue
            hit=cloth.ray_cast(p,v,float(span))[3]
            if hit is not None:t[i,0]=max(.015,u+.25*(hit-.00355)/span)
    field['tip'][ids]=a[ids]+d[ids]*t+4*m[ids]*t*(1-t)
    field['arc'][ids]*=t*t
    print('Tucked',np.sum(t<1),'curves',flush=True)

pose,gaze,uv,guards,dye,live=standing()
if not args.bare:
    cloth=original('scarf')
    # Bias-cut threads in the band's own coordinates, including the ties.
    x,y,z=local_points(cloth).T
    cloth['grain']=np.column_stack([x+.62*z, .65*(y-.39*z), .24*z])
    cloth=pose(cloth,local=True)
    assert dye.shape==cloth['c'].shape
    # Compensate the more saturated original brick dye for diffuse bounce.
    cloth['c']=(.351 if args.scarf=='brick' else .637)*dye+.022*dye.max(axis=1,keepdims=True)
    scarf=surface('Scarf',cloth,material('Hummer • scarf','cloth'))
    if args.density>0:
        # Trace against the same rounded hem that Cycles sees.
        collar=BVHTree.FromObject(scarf,bpy.context.evaluated_depsgraph_get())
data=fitted_coat()
ink(data,uv)
ticking(data['p'],data['c'])
data['grain']=grain_coordinates(data)
obj=surface('Continuous sculpt • chin to paws',pose(data),coat)
if args.density>0:
    field=guard_hairs(guards,args.density)
    if not args.bare:tuck(field,collar)
    guards_obj=emit_curves('Portrait • guard hairs',field,.000704)
    guards_obj.data.materials.append(hair)
    if args.motion:
        register(entries,guards_obj,field,domain='CURVE')
        bind_guards(data,field)
        attach_roots(guards_obj,field)
    for name,label,hcount in [('body','Body and ruff',154000),('head','Face',107000)]:
        field=sample(data,int(hcount*args.density),name=='head')
        field['colors']*=np.random.default_rng(hcount).uniform(.785,1.17,(len(field['start']),1))
        ruff(field)
        field=pose(field)
        if not args.bare:tuck(field,collar)
        groom=emit_curves(label+' • groom',field,.000382 if name=='head' else .000538)
        groom.data.materials.append(hair)
        if args.motion:
            register(entries,groom,field,domain='CURVE')
            attach_roots(groom,field)
for name,kind in [('ear','ear'),('iris','eye'),('lid',''),('whiskers',''),('mouth',''),('nose','nose'),('jaw',''),('pads','pads'),('tail','base')]:
    data=iris(live) if name=='iris' else original(name)
    if name=='ear':
        pinna(data)
    if name=='nose':
        data['c']*=np.array([.89,.766,.755])
    if name=='whiskers':
        data['c']*=1.123
    if name=='tail':
        data['grain']=data['p']
    surface(name.title(),pose(data,local=True),material('Hummer • '+name,kind))
if args.density>0:
    placed=pose(dict(p=P,n=N,j=J,w=W),local=True)
    tail=plume(int(103000*args.density),placed['p'],placed['n'])
    tail_tips(tail)
    fan=emit_curves('Ringed plume • fan groom',tail,.000809)
    fan.data.materials.append(hair)
    if args.motion:
        # Interpolate along the chain, not just between the bones at the
        # root. Long hairs cross several links on a tight tail turn.
        t=np.linspace(0,1,5)
        root,tip=tail['links'].T
        along=(root[:,None]*(1-t)+tip[:,None]*t).ravel()
        chain=[i for i,b in enumerate(rig['bones']) if b['name'].startswith('Tail ')]
        assert chain==list(range(chain[0],chain[-1]+1))
        assert along.min()>chain[0]-.001 and along.max()<chain[-1]+.001
        u=np.clip(along,chain[0],chain[-1])
        lo=np.minimum(np.floor(u).astype(int),chain[-1]-1)
        j=np.zeros((len(lo),4),int)
        j[:,0],j[:,1]=lo,lo+1
        w=np.zeros((len(lo),4))
        w[:,1]=u-lo
        w[:,0]=1-w[:,1]
        register(entries,fan,dict(j=j,w=w),True)
    ear_fibres(placed,entries).data.materials.append(hair)
if args.motion:
    surface('Tongue',pose(original('tongue'),local=True),material('Hummer • tongue','tongue'))
    controller=animate(entries,live,args.scarf)

def look(obj,target):
    obj.rotation_euler=(Vector(target)-obj.location).to_track_quat('-Z','Y').to_euler()
# Broad sources describe the fur. Restrict the sharper reflected window to
# the cornea so the larger panels do not fill its entire convex surface.
coats=bpy.data.collections.new('Studio • coat receivers')
corneas=bpy.data.collections.new('Studio • eyes')
for ob in sc.objects:
    (corneas if ob.name=='Iris' else coats).objects.link(ob)
lamps=[]
def softbox(name,p,target,width,power,temp,stretch=1):
    lamp=bpy.data.lights.new(name,'AREA')
    lamp.energy=power
    lamp.color=temp
    lamp.shape='RECTANGLE' if name.startswith('Pane') else 'DISK'
    lamp.size=width
    if lamp.shape=='RECTANGLE':lamp.size_y=width*stretch
    ob=bpy.data.objects.new(name,lamp)
    bpy.context.collection.objects.link(ob)
    ob.location=p
    look(ob,target)
    if name.startswith(('Pane','Skylight')):
        ob.light_linking.receiver_collection=corneas
    elif name!='Sweep light':
        ob.light_linking.receiver_collection=coats
    if name in ('Sweep light','Skylight'):ob.visible_glossy=False
    lamps.append((ob,Vector(p),Vector(target)))
    return ob

softbox('Window • key',(-3.77,-2.31,3.82),(0,-.27,1.05),2.82,342,(1,.938,.831))
softbox('Soft sky • fill',(4.187,-4.172,2.5),(0,-.39,1.11),4.6,276,(.731,.836,1.))
softbox('Late sun • edge',(1.9,2.8,3.63),(0,.1,.79),2.1,207,(1,.847,.731))

softbox('Skylight',(0,-3.,2.15),(0,-.74,1.18),2.5,79,(.927,.963,1.))
softbox('Pane • left',(-.956,-4.04,3.18),(0,-.74,1.18),.829,111,(.84,.92,1.),.92)
softbox('Pane • right',(-.207,-4.04,3.18),(0,-.74,1.18),.35,45,(.84,.92,1.),2.22)

# A broad, feathered reflection of the sky surrounds the two panes.
# It follows the cornea as the camera orbits, independently of the gaze.
def reflected_sky():
    ob=softbox('Skylight • diffusion',(-.35,-3.44,2.69),(0,-.77,1.21),5.37,143,(.468,.677,1.))
    ob.visible_diffuse=False
    lamp=ob.data
    lamp.shape='ELLIPSE'
    lamp.size_y=3.62
    lamp.use_nodes=True
    nodes=lamp.node_tree.nodes
    wire=lamp.node_tree.links.new
    panel=nodes.new('ShaderNodeNewGeometry')
    panel.location=(-875,90)
    dist=nodes.new('ShaderNodeVectorMath')
    dist.location=(-655,90)
    dist.operation='DISTANCE'
    dist.inputs[1].default_value=(.5,.5,0)
    fall=nodes.new('ShaderNodeMapRange')
    fall.location=(-417,90)
    fall.interpolation_type='SMOOTHSTEP'
    fall.inputs[1].default_value=.033
    fall.inputs[2].default_value=.55
    fall.inputs[3].default_value=1.
    fall.inputs[4].default_value=0.
    wire(panel.outputs['Parametric'],dist.inputs[0])
    wire(dist.outputs['Value'],fall.inputs[0])
    wire(fall.outputs[0],next(n for n in nodes if n.type=='EMISSION').inputs['Strength'])
    return ob
diffuser=reflected_sky()

# One continuous, curved studio sweep for all sides of the turntable.
rings=[(.001,-.004),(5.46,-.004)]
for k in range(1,49):
    a=k*math.pi/96
    rings.append((5.46+1.75*math.sin(a),-.004+1.75*(1-math.cos(a))))
rings.append((7.21,8))
sides=192
verts=np.array([(r*math.cos(i*math.tau/sides),h,r*math.sin(i*math.tau/sides)) for r,h in rings for i in range(sides)])
polys=[]
for k in range(len(rings)-1):
    for side in range(sides):
        i=k*sides+side
        j=k*sides+(side+1)%sides
        polys.extend([(i,j,i+sides),(i+sides,j,j+sides)])
floor=make_mesh('Continuous studio sweep',verts,np.asarray(polys))
floor.data.polygons.foreach_set('use_smooth',np.ones(len(floor.data.polygons),dtype=bool))
floor.data.materials.append(material('Warm pressed paper',color=(.389,.343,.282)))
# The sweep receives rays, but the camera can stand beyond its near wall.
m=floor.data.materials[0]
nodes=m.node_tree.nodes
geom=nodes.new('ShaderNodeNewGeometry')
mix=nodes.new('ShaderNodeMixShader')
transparent=nodes.new('ShaderNodeBsdfTransparent')
wire=m.node_tree.links.new
wire(geom.outputs['Backfacing'],mix.inputs[0])
wire(nodes.get('Principled BSDF').outputs[0],mix.inputs[1])
wire(transparent.outputs[0],mix.inputs[2])
wire(mix.outputs[0],next(n for n in nodes if n.type=='OUTPUT_MATERIAL').inputs[0])
coats.objects.link(floor)
softbox('Sweep light',(-.8,2.25,3.8),(0,6.79,1.12),4.2,330,(1.,.937,.87))
bpy.ops.object.camera_add()
camera=bpy.context.object
sc.camera=camera
camera.data.clip_end=3000
def frame(azimuth,altitude,target,dist,focal=69,ortho=0):
    az=math.radians(azimuth)
    el=math.radians(altitude)
    lookat=Vector((target[0],-target[2],target[1]))
    camera.location=lookat+Vector((math.sin(az)*math.cos(el),-math.cos(az)*math.cos(el),math.sin(el)))*dist
    camera.data.lens=focal
    camera.data.type='ORTHO' if ortho else 'PERSP'
    camera.data.ortho_scale=ortho or 1
    # Carry the softboxes with the turntable. At oblique angles the far
    # brow screens the reflected window. Lower the panes, keeping them
    # within 43 degrees of the muzzle, to clear the lid in side views.
    oblique=smooth(9.,56.,abs(azimuth))
    swing=np.clip(-az*(.71+.12*oblique),-.75,.75)
    for lamp,p,target in lamps:
        if lamp.name=='Sweep light':
            spin=Matrix.Rotation(az,3,'Z')
            lamp.location=spin@p
            look(lamp,spin@target)
        else:
            travel=.423 if lamp==diffuser else float(lamp.name.startswith('Pane'))
            spin=Matrix.Rotation(swing*travel if travel else az*.895,3,'Z')
            lamp.location=target+spin@(p-target)
            lamp.location.z-=1.11*oblique*travel
            look(lamp,target)
    look(camera,lookat)
    camera.data.dof.use_dof=False

views={
    'threequarter':(42,8,(.296,.737,-.213),6.64,75),
    'rearquarter':(-127,13,(.24,.775,-.482),6.84,68),
    'head':(27,6,(.055,1.122,.72),2.472,73),
    'portrait':(5.38,3.3,(.049,1.132,.694),2.54,73),
    'front':(0,4.8,(.23,.823,0),6.,72,2.58),
    'rear':(180,4.8,(.23,.823,0),6.,72,2.58),
    'side':(90,5.7,(0,.769,-.42),6.,72,3.19),
    'profile':(89,4,(.016,1.23,.65),2.49,73),
    'straight':(0,3,(.006,1.123,.69),2.51,73),
    'plume':(62,13,(.315,.538,-1.217),3.73,68)}
suffix='-bare' if args.bare else '' if args.scarf=='brick' else '-'+args.scarf
for i,key in enumerate(args.views.split(',')):
    frame(*views['threequarter' if key=='study' else key])
    if key=='study':study_camera(camera)
    if args.save and i==0:
        sc.render.filepath='//frames/Hummer-' if args.motion else '//build/'
        bpy.ops.object.select_all(action='DESELECT')
        if args.motion:
            sc.sync_mode='FRAME_DROP'
            bpy.context.view_layer.objects.active=controller
            controller.select_set(True)
            guide=bpy.data.texts.new('Hummer • Start here')
            guide.write('HUMMER   /   A quiet wash\n\n'
                        'Scrub the timeline between the labelled moments. Render a frame with F12 for the fitted coat and eyes.\n'
                        'The studio lights, camera, skin and hair are inside this file. Playback speed depends on the machine.\n\n'
                        'To pose him, enable overlays and select Hummer · animation. Choose Pose Mode.\n'
                        'The numbered bones correspond to the game rig. The extra lid axes preserve the blink.\n'
                        'The hidden deformation frames supply the hair and surface modifiers. Leave them in the scene.\n')
        for screen in bpy.data.screens:
            for area in screen.areas:
                if area.type!='VIEW_3D':continue
                view=area.spaces.active
                view.region_3d.view_perspective='CAMERA'
                view.region_3d.view_camera_zoom=6
                view.overlay.show_overlays=False
                view.shading.type='SOLID'
                view.shading.color_type='VERTEX'
                view.shading.show_backface_culling=True
        sc.render.use_file_extension=True
        bpy.context.preferences.filepaths.save_version=0
        file=work/'Hummer-motion.blend' if args.motion else base/'Hummer.blend'
        bpy.ops.wm.save_as_mainfile(filepath=str(file),compress=True)
    sc.render.filepath=str(base.parent/'checks'/('cycles-'+key+suffix+'.png'))
    bpy.ops.render.render(write_still=True)
