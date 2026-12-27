"""A neutral Cycles look-development stage. Run with Blender in background."""
import sys, argparse
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parent))
from groom import *
from irises import eyes
from pigment import paint
parser=argparse.ArgumentParser()
parser.add_argument('--views',default='threequarter,head')
parser.add_argument('--samples',type=int,default=16)
parser.add_argument('--size',type=int,default=1050)
parser.add_argument('--density',type=float,default=1.)
parser.add_argument('--save',action='store_true')
parser.add_argument('--bare',action='store_true')
parser.add_argument('--cpu',action='store_true')
args=parser.parse_args(sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else [])
bpy.ops.wm.read_factory_settings(use_empty=True)
sc=bpy.context.scene
sc.render.engine='CYCLES'
sc.cycles.samples=args.samples
sc.cycles.use_denoising=True
sc.cycles.use_adaptive_sampling=True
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
sc.view_settings.exposure=-.25
sc.render.image_settings.file_format='PNG'
sc.render.resolution_percentage=100
sc.render.resolution_x=args.size
sc.render.resolution_y=round(args.size*.765)
world=sc.world=bpy.data.worlds.new('Cool daylight')
world.use_nodes=True
world.node_tree.nodes.get('Background').inputs['Color'].default_value=(.65,.76,1.,1.)
world.node_tree.nodes.get('Background').inputs['Strength'].default_value=.47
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
        bs.inputs['Roughness'].default_value=.396
        bs.inputs['Radial Roughness'].default_value=.44
        bs.inputs['Random Roughness'].default_value=.175
        bs.inputs['IOR'].default_value=1.52
        bs.inputs['Coat'].default_value=.09
        rgb=bs.inputs['Color']
    else:
        bs=nodes.new('ShaderNodeBsdfPrincipled')
        bs.inputs['Roughness'].default_value=.64
        bs.inputs['Specular IOR Level'].default_value=.32
        rgb=bs.inputs['Base Color']
        if kind=='eye':
            bs.inputs['Roughness'].default_value=.115
            bs.inputs['Specular IOR Level'].default_value=.22
            bs.inputs['Coat Weight'].default_value=.20
            bs.inputs['Coat Roughness'].default_value=.093
        if kind in ('nose','ear','pads'):
            bs.inputs['Subsurface Weight'].default_value=.08
            bs.inputs['Subsurface Scale'].default_value=.01
            bs.inputs['Roughness'].default_value=.38 if kind=='nose' else .54
        if kind in ('cloth','base'):
            bs.inputs['Sheen Weight'].default_value=.27 if kind=='cloth' else .18
            detail=nodes.new('ShaderNodeTexNoise')
            detail.location=(-620,-150)
            detail.inputs['Scale'].default_value=192 if kind=='cloth' else 270
            detail.inputs['Detail'].default_value=3
            bump=nodes.new('ShaderNodeBump')
            bump.inputs['Distance'].default_value=.001
            bump.inputs['Strength'].default_value=.28
            bump.location=(-240,-210)
            conn(detail.outputs['Fac'],bump.inputs['Height'])
            conn(bump.outputs['Normal'],bs.inputs['Normal'])
    if color is None:
        pigment=nodes.new('ShaderNodeAttribute')
        pigment.attribute_name='Pigment'
        pigment.location=(-520,160)
        conn(pigment.outputs['Color'],rgb)
    else:rgb.default_value=(*color,1)
    conn(bs.outputs[0],put.inputs['Surface'])
    return mat
hair=material('Guard hair • directional melange','hair')
coat=material('Double coat • root colour','base')
def surface(name,data,mat):
    f=data['f'].copy()
    a,b,c=data['p'][f].transpose(1,0,2)
    invert=np.sum(np.cross(b-a,c-a)*data['n'][f].mean(axis=1),axis=1)<0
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
    save_colors(obj,data['c'])
    if name=='Iris':
        # Preserve the corneal normals over the subdivided iris. The
        # shallow lid aperture alone reflects the entire window at once.
        obj.data.normals_split_custom_set_from_vertices(zup(data['n']).tolist())
    obj.data.materials.append(mat)
    return obj
# The authoring bind keeps the eyes looking forward, the plume raised
# and all paw contacts fixed for export. Preview the same relaxed pose
# as the profile check, including every articulated attachment.
def standing():
    import subprocess
    source="""
        import {loadCharacter,sampleIdentity} from './model/identity.mjs'
        const cat=await loadCharacter({staged:true})
        sampleIdentity(cat)
        cat.root.updateMatrixWorld(true)
        const bones=cat.body.skeleton.bones
        process.stdout.write(JSON.stringify(bones.map(b=>[b.name,b.matrixWorld.toArray()])))
    """
    bones=json.loads(subprocess.check_output(['node','--input-type=module','-e',source],cwd=base.parent))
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
    return pose

# Stop the dense hair curves at the first fold of the removable scarf.
# A quadratic arc restricted to [0,t] has the same bow scaled by t².
def tuck(field,cloth):
    a=field['start']
    d=field['tip']-a
    m=field['arc']
    inside=(a[:,1]>.59)&(a[:,1]<1.32)&(a[:,2]>.057)&(a[:,2]<.831)
    ids=np.flatnonzero(inside)
    t=np.ones((len(ids),1))
    for half in range(2):
        start=a[ids]+half*(.5*d[ids]+m[ids])
        delta=.5*d[ids]+(1-2*half)*m[ids]
        length=np.linalg.norm(delta,axis=1)
        for i,(p,v,span) in enumerate(zip(start.tolist(),delta.tolist(),length)):
            if t[i,0]<1 or span<1e-6:continue
            hit=cloth.ray_cast(p,v,float(span))[3]
            if hit is not None:t[i,0]=max(.02,.5*(half+(hit-.0016)/span))
    field['tip'][ids]=a[ids]+d[ids]*t+4*m[ids]*t*(1-t)
    field['arc'][ids]*=t*t
    print('Tucked',np.sum(t<1),'curves',flush=True)

pose=standing()
if not args.bare:
    cloth=pose(original('scarf'),local=True)
    if args.density>0:collar=BVHTree.FromPolygons(cloth['p'].tolist(),cloth['f'].tolist(),all_triangles=True)
data=fitted_coat()
obj=surface('Continuous sculpt • chin to paws',pose(data),coat)
if args.density>0:
    for name,label,hcount in [('body','Body and ruff',154000),('head','Face',107000)]:
        field=pose(sample(data,int(hcount*args.density),name=='head'))
        if not args.bare:tuck(field,collar)
        emit_curves(label+' • groom',field,.000397 if name=='head' else .00061).data.materials.append(hair)
for name,kind in [('ear','ear'),('iris','eye'),('lid',''),('whiskers',''),('mouth',''),('nose','nose'),('jaw',''),('scarf','cloth'),('pads','pads'),('tail','base')]:
    if name=='scarf':
        if args.bare:continue
        cloth['c']*=np.array([.73,.74,.74])
        surface('Scarf',cloth,material('Hummer • scarf',kind))
        continue
    data=eyes() if name=='iris' else original(name)
    if name=='ear':
        paint(data,'ear')
        depth=data['p'][:,2]
        data['c']*=1-.58*smooth(.683,.595,depth)[:,None]
    if name=='whiskers':
        data['c']*=.82
    surface(name.title(),pose(data,local=True),material('Hummer • '+name,kind))
if args.density>0:
    placed=pose(dict(p=P,n=N,j=J,w=W),local=True)
    tail=plume(int(103000*args.density),placed['p'],placed['n'])
    emit_curves('Ringed plume • fan groom',tail,.00095).data.materials.append(hair)
    # Use ear guides directly for fine hairs on the pinnae.
    f=faces('faceFur')
    ears=[i for i,b in enumerate(rig['bones']) if b['name']=='Ear']
    sel=f[np.isin(J[f[:,0],0],ears)]
    tips=sel[S[sel[:,2],0]>1.2]
    # A curved ribbon ends with its two midpoints and tip. Starting
    # there produces a halo of hooks. Use its full planted length.
    p=placed['p']
    t=tips[:,2]
    a=(p[t-2]+p[t-1])*.5
    b=p[t]
    length=np.linalg.norm(b-a,axis=1,keepdims=True)
    m=placed['n'][t-2]*np.minimum(.003,length*.095)
    across=norm(np.cross(b-a,placed['n'][t-2]))*smooth(.003,.016,length)
    emit_curves('Inner ear tufts',dict(start=a,tip=b,arc=m,colors=C[t-2],across=across),.00036).data.materials.append(hair)
def look(obj,target):
    obj.rotation_euler=(Vector(target)-obj.location).to_track_quat('-Z','Y').to_euler()
def softbox(name,p,target,width,power,temp,stretch=1):
    lamp=bpy.data.lights.new(name,'AREA')
    lamp.energy=power
    lamp.color=temp
    lamp.shape='RECTANGLE'
    lamp.size=width
    lamp.size_y=width*stretch
    ob=bpy.data.objects.new(name,lamp)
    bpy.context.collection.objects.link(ob)
    ob.location=p
    look(ob,target)
    if name=='Floor bounce':ob.visible_glossy=False
softbox('Window • key',(-2.5,-3.2,3.8),(0,-.27,1.05),2.6,310,(1,.879,.716))
softbox('Soft sky • fill',(2.7,-1.5,2.18),(0,-.39,1.11),3.4,98,(.76,.85,1.))
softbox('Late sun • edge',(1.05,2.1,2.7),(0,.1,.79),1.05,335,(1,.692,.385),2.4)
softbox('Floor bounce',(-.52,-2.59,.51),(0,-.45,1.01),2.17,32,(1.,.939,.845),.33)
softbox('Eye light',(.26,-3.8,2.12),(0,-.74,1.18),.58,15,(1.,.919,.789),1.6)
# One continuous, curved studio sweep for all sides of the turntable.
rings=[(.001,-.004),(3.4,-.004)]
for k in range(1,49):
    a=k*math.pi/96
    rings.append((3.4+1.75*math.sin(a),-.004+1.75*(1-math.cos(a))))
rings.append((5.15,8))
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
floor.data.materials.append(material('Midnight green',color=(.053,.129,.126)))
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
softbox('Sweep light',(-.8,1.4,3.8),(0,4.8,1.12),2.2,170,(.68,.88,1.))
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
    look(camera,lookat)
    camera.data.dof.use_dof=False
views={'threequarter':(46,8,(.19,.85,-.206),6.59,71),'head':(27,6,(.02,1.175,.72),2.46,73),
       'front':(0,4.8,(.23,.823,0),6.,72,2.58),'rear':(180,4.8,(.23,.823,0),6.,72,2.58),
       'side':(90,5.7,(0,.929,-.388),6.,72,3.08),'profile':(89,4,(.016,1.23,.65),2.49,73),
       'straight':(0,3,(.006,1.173,.69),2.51,73),'plume':(62,13,(.315,.538,-1.217),3.73,68)}
for i,key in enumerate(args.views.split(',')):
    frame(*views[key])
    if args.save and i==0:
        sc.render.filepath='//build/'
        sc.render.use_file_extension=True
        bpy.context.preferences.filepaths.save_version=0
        bpy.ops.wm.save_as_mainfile(filepath=str(base/'Hummer.blend'),compress=True)
    sc.render.filepath=str(base.parent/'checks'/('cycles-'+key+('-bare' if args.bare else '')+'.png'))
    bpy.ops.render.render(write_still=True)
