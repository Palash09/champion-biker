# Prepare the rigged Tripo rider for the game:
#   blender -b --python tools/make_rider.py -- in.glb out.glb [clip.glb:name ...]
# Decimates the skinned mesh, shrinks textures, merges extra animation clips
# (each clip.glb is a retargeted Tripo animation on the same skeleton) and exports one glb.
import bpy, sys
from mathutils import Vector

MAX_TRIS, TEX_PX = 16000, 1024
args = sys.argv[sys.argv.index('--') + 1:]
src, out, clips = args[0], args[1], args[2:]

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
arm = next(o for o in bpy.context.scene.objects if o.type == 'ARMATURE')
meshes = [o for o in bpy.context.scene.objects if o.type == 'MESH']

for c in clips:   # import each clip's action and keep it under the requested name
    path, name = c.split(':')
    before = set(bpy.data.actions)
    bpy.ops.import_scene.gltf(filepath=path)
    for a in set(bpy.data.actions) - before: a.name = name; a.use_fake_user = True
    for o in list(bpy.context.selected_objects):
        if o != arm and o not in meshes: bpy.data.objects.remove(o, do_unlink=True)

# Tripo adds a stray helper sphere: keep only skinned meshes. Scale/facing are handled in src/rider.js
for o in list(meshes):
    if not any(m.type == 'ARMATURE' for m in o.modifiers): bpy.data.objects.remove(o, do_unlink=True); meshes.remove(o)

for o in meshes:
    tris = sum(len(p.vertices) - 2 for p in o.data.polygons)
    if tris > MAX_TRIS:
        m = o.modifiers.new('dec', 'DECIMATE'); m.ratio = MAX_TRIS / tris
        # keep the armature modifier last so weights survive
        bpy.context.view_layer.objects.active = o
        bpy.ops.object.modifier_move_to_index(modifier='dec', index=0)
        bpy.ops.object.modifier_apply(modifier='dec')
    for p in o.data.polygons: p.use_smooth = True

for img in bpy.data.images:
    if img.size[0] > TEX_PX: img.scale(TEX_PX, TEX_PX)

# every action becomes an NLA strip so the exporter writes them all
arm.animation_data_create()
for a in bpy.data.actions:
    t = arm.animation_data.nla_tracks.new(); t.name = a.name
    t.strips.new(a.name, int(a.frame_range[0]), a)
arm.animation_data.action = None

bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', export_animations=True, export_animation_mode='NLA_TRACKS',
                          export_image_format='JPEG', export_jpeg_quality=85)
print('rider: meshes', [o.name for o in meshes], 'actions', [a.name for a in bpy.data.actions])
