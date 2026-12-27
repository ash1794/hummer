"""Render the saved study to numbered PNGs, with a 30 fps pass first.

blender -b model/build/Hummer-motion.blend --python-exit-code 1 -P model/render-study.py -- checks/wash
"""
import argparse
import hashlib
import json
import os
from pathlib import Path
import sys
import time

import bpy

parser=argparse.ArgumentParser()
parser.add_argument('directory',type=Path)
parser.add_argument('--width',type=int,default=1200)
parser.add_argument('--samples',type=int,default=14)
parser.add_argument('--cpu',action='store_true')
parser.add_argument('--frames',help='Render only these frames, separated by commas')
args=parser.parse_args(sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else [])
s=bpy.context.scene
assert s.frame_start==1 and s.render.fps==60 and 'Hummer · animation' in s.objects
assert args.width>0 and args.width%2==0 and args.samples>0
s.render.resolution_x=args.width
s.render.resolution_y=2*round(args.width*.765/2)
s.render.resolution_percentage=100
s.render.use_persistent_data=True
s.render.image_settings.file_format='PNG'
s.render.image_settings.color_mode='RGB'
s.render.use_motion_blur=True
s.render.motion_blur_shutter=.32
s.cycles.samples=args.samples
s.cycles.use_animated_seed=False
s.cycles.use_denoising=True
s.cycles.denoiser='OPENIMAGEDENOISE'
s.cycles.device='CPU'
if not args.cpu:
    p=bpy.context.preferences.addons['cycles'].preferences
    for api in ['METAL','OPTIX','CUDA','HIP','ONEAPI']:
        try:
            p.compute_device_type=api
        except TypeError:
            continue
        if api=='METAL':
            # Deforming curve motion blur stalled on MetalRT in Blender 4.5.
            p.metalrt='OFF'
        p.refresh_devices()
        if not any(d.type==api for d in p.devices):
            continue
        for d in p.devices:d.use=d.type==api
        s.cycles.device='GPU'
        break

dest=args.directory.resolve()
dest.mkdir(parents=True,exist_ok=True)
stamp=dest/'study.json'
def digest(file):
    return hashlib.sha256(Path(file).read_bytes()).hexdigest()
settings=dict(blend=digest(bpy.data.filepath),renderer=digest(__file__),
              fps=s.render.fps,frames=s.frame_end,device=s.cycles.device,
              width=s.render.resolution_x,height=s.render.resolution_y,samples=args.samples,
              blender=bpy.app.version_string)
if stamp.is_file():
    if json.loads(stamp.read_text())!=settings:
        raise ValueError('The scene or settings have changed. Choose another output directory.')
elif any(dest.glob('f*.png')):
    raise ValueError('Unrecognised frames in output directory')
else:
    stamp.write_text(json.dumps(settings,indent=2)+'\n')
print('Rendering',settings,flush=True)
passes=[range(1,s.frame_end+1,2),range(2,s.frame_end+1,2)]
if args.frames:
    passes=[[int(f) for f in args.frames.split(',')]]
for ids in passes:
    for i in ids:
        assert 1<=i<=s.frame_end
        path=dest/f'f{i:04d}.png'
        if path.is_file() and path.stat().st_size>0:continue
        start=time.monotonic()
        s.frame_set(i)
        partial=dest/f'.pending-{i:04d}.png'
        s.render.filepath=str(partial)
        bpy.ops.render.render(write_still=True)
        os.replace(partial,path)
        print('Complete',i,round(time.monotonic()-start,2),flush=True)
    print('Finished pass',ids[0],len(ids),flush=True)
