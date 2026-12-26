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
            bs.inputs['Coat Weight'].default_value=.32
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
    save_colors(obj,data['c'])
    obj.data.materials.append(mat)
    return obj
for name,label,hcount in [('body','Shoulders, torso and legs',142000),('head','Skull and muzzle',88000)]:
    data=dict(np.load(work/(name+'.npz')))
    # Soften and desaturate the undercoat, so the pale fibres carry the light.
    obj=surface(label,data,coat)
    if args.density>0:
        field=sample(data,int(hcount*args.density),name=='head')
        emit_curves(label+' • groom',field,.00062 if name=='head' else .00084).data.materials.append(hair)
for name,kind in [('ear','ear'),('iris','eye'),('lid',''),('whiskers',''),('mouth',''),('nose','nose'),('jaw',''),('scarf','cloth'),('pads','pads'),('tail','base')]:
    if args.bare and name=='scarf':continue
    data=eyes() if name=="iris" else original(name)
    if name=='scarf': data['c']*=np.array([.73,.74,.74])
    if name=='ear':
        paint(data,'ear')
        y=data['p'][:,1]
        depth=data['p'][:,2]
        data['c']*=1-.58*smooth(.683,.595,depth)[:,None]
    if name=='whiskers':
        data['c']*=.82
    surface(name.title(),data,material('Hummer • '+name,kind))
if args.density>0:
    emit_curves('Ringed plume • fan groom',plume(int(103000*args.density)),.00095).data.materials.append(hair)
    # Use ear guides directly for fine hairs on the pinnae.
    f=faces('faceFur')
    sel=f[np.isin(J[f[:,0],0],[4,7])]
    tips=sel[S[sel[:,2],0]>1.2]
    a=P[tips[:,0]]
    b=P[tips[:,2]]
    m=N[tips[:,0]]*.002
    emit_curves('Inner ear tufts',dict(start=a,tip=b,arc=m,colors=C[tips[:,0]],across=N[tips[:,0]]),.00048).data.materials.append(hair)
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
softbox('Window • key',(-2.5,-3.2,3.8),(0,-.27,1.05),2.6,310,(1,.879,.716))
softbox('Soft sky • fill',(2.7,-1.5,2.18),(0,-.39,1.11),3.4,98,(.76,.85,1.))
softbox('Late sun • edge',(1.05,2.1,2.7),(0,.1,.79),1.05,335,(1,.692,.385),2.4)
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
views={'threequarter':(46,8,(.18,.92,-.09),6.59,71),'head':(27,6,(.02,1.19,.72),2.21,75),
       'front':(0,3,(.21,.95,0),6.,72,3.21),'rear':(180,3,(.22,.95,0),6.,72,3.21),
       'side':(90,1,(0,.94,-.23),6.,72,3.08),'profile':(89,4,(.016,1.19,.65),1.9,78),
       'straight':(0,3,(.006,1.19,.69),2.24,73),'plume':(128,14,(.29,1.24,-.97),4.35,67)}
for i,key in enumerate(args.views.split(',')):
    frame(*views[key])
    if args.save and i==0:
        sc.render.filepath='//build/'
        sc.render.use_file_extension=True
        bpy.context.preferences.filepaths.save_version=0
        bpy.ops.wm.save_as_mainfile(filepath=str(base/'Hummer.blend'),compress=True)
    sc.render.filepath=str(base.parent/'checks'/('cycles-'+key+('-bare' if args.bare else '')+'.png'))
    bpy.ops.render.render(write_still=True)
