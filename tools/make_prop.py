# Normalise a Tripo prop for the game.
# Usage: blender -b --python-exit-code 1 -P tools/make_prop.py -- in.glb out.glb <fit: length|height> <metres> <max_tris> [tex_px] [turn_deg]
# turn_deg: extra turn about the vertical axis after fitting, e.g. so a person faces glTF +Z (the way the game turns props)
# Output (glTF axes): longest horizontal side along Z, centred on X/Z, base on y=0, one mesh "prop".
import bpy, sys, math
from mathutils import Vector, Matrix

a = sys.argv[sys.argv.index('--') + 1:]
src, dst, fit, metres, max_tris = a[0], a[1], a[2], float(a[3]), int(a[4])
tex_px = int(a[5]) if len(a) > 5 else 1024
turn = math.radians(float(a[6])) if len(a) > 6 else 0

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
meshes = [o for o in bpy.data.objects if o.type == 'MESH']
for o in meshes:
    mw = o.matrix_world.copy(); o.parent = None; o.matrix_world = mw
    o.data.transform(o.matrix_world); o.matrix_world = Matrix()
for o in [o for o in bpy.data.objects if o.type != 'MESH']: bpy.data.objects.remove(o)
bpy.ops.object.select_all(action='DESELECT')
for o in meshes: o.select_set(True)
bpy.context.view_layer.objects.active = meshes[0]
if len(meshes) > 1: bpy.ops.object.join()
obj = bpy.context.active_object; obj.name = 'prop'

def bbox():
    vs = [v.co for v in obj.data.vertices]
    return Vector([min(v[i] for v in vs) for i in range(3)]), Vector([max(v[i] for v in vs) for i in range(3)])

mn, mx = bbox(); size = mx - mn
if size.x > size.y:   # longest horizontal side -> Blender Y (glTF Z)
    obj.data.transform(Matrix.Rotation(math.pi / 2, 4, 'Z')); mn, mx = bbox(); size = mx - mn
s = metres / (size.y if fit == 'length' else size.z)
obj.data.transform(Matrix.Scale(s, 4) @ Matrix.Translation(Vector((-(mn.x + mx.x) / 2, -(mn.y + mx.y) / 2, -mn.z))))

if turn: obj.data.transform(Matrix.Rotation(turn, 4, 'Z'))
tris = sum(len(p.vertices) - 2 for p in obj.data.polygons)
if tris > max_tris:
    m = obj.modifiers.new('dec', 'DECIMATE'); m.ratio = max_tris / tris
    bpy.ops.object.modifier_apply(modifier='dec')
for p in obj.data.polygons: p.use_smooth = True   # smooth normals: decimated shapes stay clean
for img in bpy.data.images:
    if img.size[0] > tex_px: img.scale(tex_px, tex_px); img.pack()

bpy.ops.export_scene.gltf(filepath=dst, export_format='GLB', export_image_format='JPEG')
mn, mx = bbox()
print(f"prop {dst}: {sum(len(p.vertices) - 2 for p in obj.data.polygons)} tris, size {tuple(round(x, 2) for x in (mx - mn))} (blender x,y,z)")
