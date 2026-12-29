"""Read actual subframes from a saved Blender articulation study."""

from pathlib import Path
import sys

import bpy
import numpy as np

sys.path.insert(0,str(Path(__file__).resolve().parent))
from blender_replay import canonical, indices


def read(folder, out):
    bpy.ops.wm.open_mainfile(filepath=str(folder/'Hummer movement.blend'),
                             load_ui=False,use_scripts=False)
    scene = bpy.context.scene
    times = np.load(out/'times.npy')
    with np.load(folder/'skin.npz') as data:
        names = [str(k) for k in data['parts']]
        counts = [len(data[k+'.v']) for k in names]
        expected = [canonical(data[k+'.f'][:,[0,1,2,0,2,3]].reshape(-1,3)) for k in names]
        if scene.frame_end!=len(data['labels']) or times.min()<1 or times.max()>scene.frame_end:
            raise ValueError('Study timeline changed')
    result = np.lib.format.open_memmap(out/'evaluated.npy',mode='w+',dtype='f4',
                                       shape=(len(times),sum(counts),3))
    first = {}
    for i,t in enumerate(times):
        scene.frame_set(int(t),subframe=float(t-int(t)))
        graph = bpy.context.evaluated_depsgraph_get()
        at = 0
        for key,n,faces in zip(names,counts,expected,strict=True):
            obj = bpy.data.objects[key].evaluated_get(graph)
            if len(obj.data.vertices)!=n or not np.array_equal(obj.matrix_world,np.eye(4)):
                raise ValueError(f'Changed {key} geometry at {t}')
            triangles = indices(obj.data)
            if not i:
                if not np.array_equal(canonical(triangles),faces):
                    raise ValueError('Incorrect split on '+key)
                first[key] = triangles
            elif not np.array_equal(first[key],triangles):
                raise ValueError(f'Changed {key} connectivity at {t}')
            obj.data.vertices.foreach_get('co',result[i,at:at+n].ravel())
            at += n
    result.flush()
    print('Evaluated',len(times),'fractional Blender frames',flush=True)


if __name__=='__main__':
    read(*(Path(a).resolve() for a in sys.argv[sys.argv.index('--')+1:]))
