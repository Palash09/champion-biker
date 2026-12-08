# Render a 3/4 preview of a glb: blender -b -P tools/preview_prop.py -- in.glb out.png
import bpy, sys, math
from mathutils import Vector
src, out = sys.argv[-2], sys.argv[-1]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
vs = [o.matrix_world @ v.co for o in bpy.data.objects if o.type == 'MESH' for v in o.data.vertices]
mn = Vector([min(v[i] for v in vs) for i in range(3)]); mx = Vector([max(v[i] for v in vs) for i in range(3)])
c = (mn + mx) / 2; r = (mx - mn).length
s = bpy.context.scene; s.render.engine = 'BLENDER_WORKBENCH'; s.display.shading.color_type = 'TEXTURE'
s.render.resolution_x, s.render.resolution_y = 600, 450
cam = bpy.data.objects.new('c', bpy.data.cameras.new('c')); s.collection.objects.link(cam); s.camera = cam
cam.location = c + Vector((r * 0.9, -r * 0.7, r * 0.5))
cam.rotation_euler = (c - cam.location).to_track_quat('-Z', 'Y').to_euler()
s.render.filepath = out; bpy.ops.render.render(write_still=True)
