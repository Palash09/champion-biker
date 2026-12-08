import bpy, sys
from mathutils import Vector
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=sys.argv[-1])
for o in bpy.context.scene.objects:
    if o.type!='MESH': continue
    bb=[o.matrix_world@Vector(c) for c in o.bound_box]
    mn=Vector((min(v[i] for v in bb) for i in range(3))); mx=Vector((max(v[i] for v in bb) for i in range(3)))
    print(f"{o.name:30s} tris~{len(o.data.polygons):7d} min={tuple(round(x,3) for x in mn)} max={tuple(round(x,3) for x in mx)}")
