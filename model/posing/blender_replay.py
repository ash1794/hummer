"""Build, save, reopen and sample an editable, four-influence Blender study."""

from pathlib import Path
import sys

import bpy
from mathutils import Vector
import numpy as np


def armature(data, scene):
    skeleton = bpy.data.armatures.new('Hummer • study')
    rig = bpy.data.objects.new('Hummer • joints', skeleton)
    scene.collection.objects.link(rig)
    bpy.context.view_layer.objects.active = rig
    rig.select_set(True)
    skeleton.display_type = 'STICK'
    bpy.ops.object.mode_set(mode='EDIT')
    origins, parents = data['origins'], data['parents']
    bones = []
    for i,name in enumerate(data['names']):
        bone = skeleton.edit_bones.new(str(name))
        bone.head = origins[i]
        if parents[i] >= 0:
            bone.parent = bones[parents[i]]
        # Short handles at each pivot share the study’s world-aligned
        # bind axes. Parenting still defines the anatomical chains.
        bone.tail = bone.head + Vector((0,.16,0))
        bones.append(bone)
    bpy.ops.object.mode_set(mode='OBJECT')
    rig.select_set(False)
    return rig


def hold_pads(data, rig, action):
    """Keep the four pad controls at bind throughout the loaded intervals.

    Linear quaternion channels do not preserve the closure of a bent limb.
    Gate pose-space position and rotation limits on every interval for which
    the authored compression solve already fixes both endpoints.
    """
    loaded = data['control.root'][:,2]<0
    held = loaded.copy()
    held[:-1] |= loaded[1:]
    if not held.any():
        return
    changes = np.r_[0,np.flatnonzero(held[:-1]!=held[1:])+1]
    for name in ('Wrist.L','Wrist.R','Rear paw.L','Rear paw.R'):
        index, = np.flatnonzero(data['names']==name)
        if np.max(abs(data['skin'][held,index]-np.eye(4)))>1.e-8:
            raise ValueError('Unplanted pad in loaded interval on '+name)
        bone = rig.pose.bones[name]
        position = bone.constraints.new('LIMIT_LOCATION')
        rotation = bone.constraints.new('LIMIT_ROTATION')
        for axis,x in zip('xyz',bone.bone.head_local):
            setattr(position,'use_min_'+axis,True)
            setattr(position,'use_max_'+axis,True)
            setattr(position,'min_'+axis,x)
            setattr(position,'max_'+axis,x)
            setattr(rotation,'use_limit_'+axis,True)
            setattr(rotation,'min_'+axis,0.)
            setattr(rotation,'max_'+axis,0.)
        for constraint in (position,rotation):
            constraint.owner_space = 'POSE'
            curve = action.fcurves.new(constraint.path_from_id('influence'),action_group=name)
            for i in changes:
                point = curve.keyframe_points.insert(int(i)+1,float(held[i]))
                point.interpolation = 'CONSTANT'
            curve.update()


def animate(data, scene, rig):
    rig.animation_data_create()
    action = bpy.data.actions.new('Articulation study')
    slot = action.slots.new(id_type='OBJECT',name=rig.name)
    rig.animation_data.action = action
    rig.animation_data.action_slot = slot
    length = len(data['labels'])
    scene.frame_start, scene.frame_end = 1,length
    scene.render.fps = int(data['fps'])
    times = np.arange(1,length+1)

    def channel(bone, path, values):
        for index,col in enumerate(values.T):
            if np.max(np.abs(col-col[0])) < 1e-13:
                continue
            curve = action.fcurves.new(bone.path_from_id(path),index=index,action_group=bone.name)
            keys = curve.keyframe_points
            keys.add(length)
            keys.foreach_set('co',np.column_stack([times,col]).astype('f4').ravel())
            for point in keys:
                point.interpolation = 'LINEAR'
            curve.update()

    # Blender orders quaternions w,x,y,z. The archive stores x,y,z,w.
    for i,name in enumerate(data['names']):
        bone = rig.pose.bones[str(name)]
        bone.rotation_mode = 'QUATERNION'
        basis = np.array(bone.bone.matrix_local)[:3,:3]
        if not np.array_equal(basis,np.eye(3)):
            raise ValueError('Unexpected bone basis on '+str(name))
        moves = data['move'][:,i]
        quat = data['quaternion'][:,i]
        quats = quat[:,[3,0,1,2]]
        for n in range(1,len(quats)):
            if quats[n-1] @ quats[n] < 0:
                quats[n] *= -1
        if not np.isfinite(moves).all() or not np.isfinite(quats).all():
            raise ValueError('Non-finite channels for '+str(name))
        channel(bone,'rotation_quaternion',quats)
        channel(bone,'location',moves)
    hold_pads(data,rig,action)
    for i in np.flatnonzero(data['keyframe']):
        scene.timeline_markers.new(str(data['labels'][i]),frame=int(i)+1)


def build_mesh(scene, rig, data, name, materials):
    me = bpy.data.meshes.new(name)
    v,f = data[name+'.v'],data[name+'.f']
    me.from_pydata(v.tolist(),[],f.tolist())
    me.update()
    me.polygons.foreach_set('use_smooth', np.ones(len(f),dtype=bool))
    me.materials.append(materials[0])
    if name.startswith('Eye'):
        for material in materials[1:]:
            me.materials.append(material)
        z = data[name+'.z']
        me.polygons.foreach_set('material_index',np.where(z=='Iris',1,np.where(z=='Pupil',2,0)).astype('i4'))
    obj = bpy.data.objects.new(name,me)
    scene.collection.objects.link(obj)
    if name == 'body':
        groups = [obj.vertex_groups.new(name=str(n)) for n in data['names']]
        weights = data['weights']
        ids = data['ids']
        for i,j in zip(*np.nonzero(weights)):
            groups[ids[i,j]].add([int(i)],float(weights[i,j]),'REPLACE')
    else:
        obj.vertex_groups.new(name='Head').add(list(range(len(v))),1.,'REPLACE')
    deform = obj.modifiers.new('Study • linear skin', 'ARMATURE')
    deform.object = rig
    deform.use_deform_preserve_volume = False
    deform.use_bone_envelopes = False
    tri = obj.modifiers.new('Export • fixed 0–2', 'TRIANGULATE')
    tri.quad_method = 'FIXED'
    return obj


def setup(scene, body):
    scene.unit_settings.system = 'METRIC'
    scene.unit_settings.scale_length = .38931/8.304
    scene['Scope'] = 'Offline articulation study. One sample per integer frame. No player takes.'
    scene['Axes'] = 'Blender +X left, −Y forward, +Z up. Game world ≈ (−x, z, −y) × .38931/8.304.'
    scene['Geometry'] = 'Quad source, linear skin, then fixed 0–2 export split. Markers name the test endpoints.'
    bpy.context.view_layer.objects.active = body
    body.select_set(True)
    for area in bpy.context.screen.areas:
        if area.type != 'VIEW_3D':
            continue
        view = area.spaces.active
        view.overlay.show_overlays = False
        view.clip_start, view.clip_end = .01, 200
        view.shading.color_type = 'MATERIAL'
        view.shading.light = 'STUDIO'
        view.shading.show_cavity = True
        view.shading.cavity_type = 'WORLD'
        region = view.region_3d
        region.view_perspective = 'ORTHO'
        region.view_location = (0,4.6,5.5)
        region.view_rotation = Vector((-1,.58,-.15)).to_track_quat('-Z','Y')
        region.view_distance = 17.5


def indices(mesh):
    if len(mesh.loops) != 3*len(mesh.polygons):
        raise ValueError('Expected evaluated triangles')
    data = np.empty(len(mesh.loops), dtype=np.int32)
    mesh.loops.foreach_get('vertex_index',data)
    return data.reshape(-1,3)


def canonical(t):
    # Ignore Blender's loop rotation and polygon ordering, preserve winding.
    first = np.argmin(t,axis=1)
    ordered = np.take_along_axis(t,(first[:,None]+np.arange(3))%3,axis=1)
    return ordered[np.lexsort(ordered.T)]


def sample(data, path):
    scene = bpy.context.scene
    if scene.frame_end != len(data['labels']):
        raise ValueError('Timeline changed')
    names = [str(n) for n in data['parts']]
    frames = np.lib.format.open_memmap(path, mode='w+', dtype='f4',
        shape=(scene.frame_end,sum(len(data[n+'.v']) for n in names),3))
    initial = {}
    for i in range(scene.frame_end):
        scene.frame_set(i+1)
        graph = bpy.context.evaluated_depsgraph_get()
        start = 0
        for name in names:
            obj = bpy.data.objects[name].evaluated_get(graph)
            if not np.array_equal(np.array(obj.matrix_world), np.eye(4)):
                raise ValueError('Unexpected object transform on '+name)
            mesh = obj.data
            t = indices(mesh)
            if i == 0:
                expected = data[name+'.f'][:,[0,1,2,0,2,3]].reshape(-1,3)
                if not np.array_equal(canonical(t),canonical(expected)):
                    raise ValueError('Export split changed for '+name)
                initial[name] = t
            elif not np.array_equal(t,initial[name]):
                raise ValueError(f'Connectivity changed for {name} at frame {i+1}')
            count = len(mesh.vertices)
            if count != len(data[name+'.v']):
                raise ValueError('Vertex count changed for '+name)
            mesh.vertices.foreach_get('co',frames[i,start:start+count].ravel())
            start += count
    frames.flush()
    print('Replayed',len(frames),'frames with fixed triangles',flush=True)


def main(path):
    data = dict(np.load(path/'skin.npz'))
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.name = 'Hummer • articulation'
    rig = armature(data, scene)
    animate(data,scene,rig)
    materials = []
    for name,gray in [('Clay',.42),('Iris',.14),('Pupil',.025)]:
        mat = bpy.data.materials.new(name)
        mat.diffuse_color = (gray,gray*.99,gray*.965,1)
        mat.roughness = .58
        materials.append(mat)
    for name in data['parts']:
        build_mesh(scene,rig,data,str(name),materials)
    setup(scene,bpy.data.objects['body'])
    scene.frame_set(1)
    output = str(path/'Hummer movement.blend')
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=output,compress=True)
    bpy.ops.wm.open_mainfile(filepath=output,load_ui=False,use_scripts=False)
    sample(data,path/'evaluated.npy')


if __name__ == '__main__':
    main(Path(sys.argv[sys.argv.index('--')+1]).resolve())
