"""Render the sculpt in colour or wire a baked replacement into the same set."""
import argparse
import json
import math
from pathlib import Path
import sys
import time

import bpy
from mathutils import Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
import eyes
import whiskers


def arguments():
    ap = argparse.ArgumentParser()
    ap.add_argument('out', type=Path)
    ap.add_argument('--views', default='face,side,three')
    ap.add_argument('--width', type=int, default=1100)
    ap.add_argument('--samples', type=int, default=16)
    ap.add_argument('--hairs', type=int, default=950000)
    ap.add_argument('--seed', type=int, default=941)
    ap.add_argument('--headscale', type=float)
    ap.add_argument('--bust', action='store_true')
    ap.add_argument('--save', action='store_true')
    ap.add_argument('--device', choices=['auto','cpu'], default='auto')
    if '--' not in sys.argv:
        ap.error('Pass output folder after Blender --')
    args = ap.parse_args(sys.argv[sys.argv.index('--')+1:])
    sidecar = Path(bpy.data.filepath).parent / 'headscale'
    if sidecar.is_file():
        scale = float(sidecar.read_text())
        if args.headscale is not None and args.headscale != scale:
            ap.error('Head scale disagrees with the master')
        args.headscale = scale
    if args.headscale is None or not math.isfinite(args.headscale):
        ap.error('Provide the master headscale sidecar or pass --headscale')
    if min(args.samples, args.width, args.hairs, args.headscale) <= 0:
        ap.error('All sizes and counts must be positive')
    return args


def lamp(label, where, focus, energy, width, height, colour, glint=False):
    data = bpy.data.lights.new(label, 'AREA')
    data.energy = energy
    data.shape = 'ELLIPSE' if glint else 'RECTANGLE'
    data.size = width
    data.size_y = height
    data.color = colour
    ob = bpy.data.objects.new(label, data)
    stage = next(c for c in bpy.context.scene.collection.children if c.name.startswith('03'))
    stage.objects.link(ob)
    ob.location = where
    ob.rotation_euler = (Vector(focus)-ob.location).to_track_quat('-Z', 'Y').to_euler()
    ob.visible_diffuse = not glint
    ob.visible_glossy = glint or label in {'Tail edge', 'Skylight'}
    ob.hide_set(True)


PORTRAIT = {'face', 'three', 'straight', 'portrait', 'reverse', 'sideface', 'otherface', 'detail',
            'nose', 'eyes', 'cheek', 'pinna', 'shell', 'scruff', 'nape', 'bust'}


def light(view):
    for old in list(bpy.context.scene.objects):
        if old.type == 'LIGHT':
            bpy.data.objects.remove(old, do_unlink=True)
    close = view in PORTRAIT
    floor = bpy.data.objects.get('Floor')
    if floor is not None:
        floor.hide_render = close
    elif not close:
        raise ValueError('A full-body view needs a standing master with its floor')
    centre = (0, -2.115, 9.499)
    if close:
        lamp('Window', (-5.55,-7.45,14.6), centre, 934, 5.6, 6.3, (1.,.963,.887))
        lamp('Wall return', (4.53,-5.86,10.72), centre, 321, 5.0, 5.6, (.806,.894,1.))
        lamp('Skylight', (3.94,3.72,13.08), centre, 724, 3.5, 4.1, (.816,.925,1.))
        lamp('Plaster', (-.75,-5.85,6.73), centre, 53, 4.02, 3.48, (1.,.862,.741))
    else:
        k = -1 if view in ('right','hip') else 1
        lamp('Window', (9*k,-8,16), (0,2,5), 3120, 8.5, 11, (1,.95,.88))
        lamp('Wall return', (-12*k,-6,9), (0,3,7), 1450, 11, 14, (.828,.902,1))
        lamp('Skylight', (-6*k,12,16), (0,5,6), 4290, 6.2, 12, (.88,.956,1))
        lamp('Tail edge', (7*k,16,9), (0,10,3), 1650, 6, 9, (.916,.955,1))
        lamp('Wall', (12*k,3,6), (0,6,4), 1650, 10, 14, (.994,.948,.871))
    panes = [(-.36,-8.8,11.09,18,.39,.43), (.14,-8.8,11.04,2,.14,.17), (-1.,-7.8,11.55,24,3.82,2.55)]
    for i, (x, y, z, watts, w, h) in enumerate(panes):
        lamp('Window reflection %d' % i, (x,y,z), centre, watts,w,h, (.918,.966,1), True)


def device(sc, cpu):
    sc.cycles.device = 'CPU'
    if cpu:
        return
    dev = bpy.context.preferences.addons['cycles'].preferences
    for backend in ['METAL', 'OPTIX', 'CUDA', 'HIP', 'ONEAPI']:
        try:
            dev.compute_device_type = backend
            dev.get_devices()
        except (TypeError, ValueError, RuntimeError):
            continue
        if any(d.type == backend for d in dev.devices):
            for d in dev.devices:
                d.use = (d.type == backend)
            sc.cycles.device = 'GPU'
            print('DEVICE', backend, flush=True)
            break


def setup(sc, args):
    sc.render.engine = 'CYCLES'
    device(sc, args.device == 'cpu')
    sc.cycles.samples = args.samples
    sc.cycles.use_denoising = True
    sc.cycles.max_bounces = 7
    sc.cycles.glossy_bounces = 4
    sc.cycles.transmission_bounces = 4
    sc.cycles.diffuse_bounces = 3
    sc.cycles.seed = args.seed
    sc.cycles.use_adaptive_sampling = True
    sc.cycles.adaptive_threshold = .009
    sc.render.image_settings.file_format = 'PNG'
    sc.render.image_settings.color_mode = 'RGB'
    sc.render.resolution_percentage = 100
    sc.render.use_persistent_data = True
    sc.view_settings.view_transform = 'AgX'
    sc.view_settings.look = 'AgX - Medium High Contrast'
    sc.view_settings.exposure = .232
    sc.world.node_tree.nodes['Background'].inputs[1].default_value = .325
    sc.name = 'Hummer • studio'
    cam = bpy.data.objects['face'].copy()
    cam.data = cam.data.copy()
    cam.name = 'bust'
    cam.data.lens *= .596
    cam['Frame aspect'] = 1.29
    cam.location.z -= .249
    sc.collection.objects.link(cam)
    cam.hide_set(True)
    study = bpy.data.objects['side'].copy()
    study.name = 'profile'
    study.data = study.data.copy()
    target = Vector((0., 6.285, 5.59))
    study.location = target + Vector((85., 0., 6.79))
    study.rotation_euler = (target-study.location).to_track_quat('-Z', 'Y').to_euler()
    study.data.type = 'PERSP'
    study.data.lens = 36*85/23.4
    study['Frame aspect'] = 1.68
    sc.collection.objects.link(study)
    study.hide_set(True)
    sc['Study'] = 'Portrait and coat evaluation. No runtime approval.'


def configure(sc, args, view):
    if not view.isidentifier() or view not in sc.objects or sc.objects[view].type != 'CAMERA':
        raise ValueError(f'Expected a named studio camera, got {view!r}')
    if args.bust and view not in PORTRAIT:
        raise ValueError('A partial coat requires a portrait camera')
    sc.camera = sc.objects[view]
    light(view)
    sc.render.resolution_x = args.width
    sc.render.resolution_y = round(args.width/sc.camera['Frame aspect'])
    sc.render.filepath = str((args.out/(view+'.png')).resolve())


def main():
    args = arguments()
    t0 = time.monotonic()
    args.out.mkdir(exist_ok=True, parents=True)
    sc = bpy.context.scene
    setup(sc, args)
    objs = list(sc.objects)
    def find(prefix):
        return [o for o in objs if o.type == 'MESH' and o.name.startswith(prefix)]
    body, = find('Hummer ')
    nose, = find('Rhinarium ')
    inserts = find('Eye ')
    if len(inserts) != 2:
        raise ValueError('Start with the neutral sculpt and two inserts')
    import groom
    eyes.apply(body, nose, inserts, args.headscale, args.seed)
    whiskers.apply(body, args.headscale, args.seed)
    coat = groom.apply(body, args.hairs, args.headscale, args.seed, args.bust)
    total = sum(len(o.data.curves) for o in coat)
    print('COAT', total, 'built', round(time.monotonic()-t0, 2), flush=True)
    report = {'roots': total, 'face_only': args.bust, 'seed': args.seed,
              'samples': args.samples, 'views': {}}
    render(sc, args, report)


def render(sc, args, report, filename='Hummer-Portrait.blend'):
    for i, view in enumerate(args.views.split(',')):
        configure(sc, args, view)
        if args.save and i == 0:
            old = sc.cycles.device
            sc.cycles.device = 'CPU'
            file = sc.render.filepath
            sc.render.filepath = '//portrait.png'
            bpy.context.preferences.filepaths.save_version = 0
            bpy.ops.wm.save_as_mainfile(filepath=str((args.out/filename).resolve()), compress=True)
            sc.cycles.device = old
            sc.render.filepath = file
        print('VIEW', view, flush=True)
        begin = time.monotonic()
        bpy.ops.render.render(write_still=True)
        report['views'][view] = {'width': sc.render.resolution_x, 'height': sc.render.resolution_y,
                                 'seconds': round(time.monotonic()-begin, 3)}
        (args.out/'render.json').write_text(json.dumps(report, indent=2)+'\n')


if __name__ == '__main__':
    main()
