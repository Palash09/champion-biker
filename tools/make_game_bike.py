# Turn Tripo's parts model + textured twin into a game bike glb.
# Usage: blender -b --python-exit-code 1 -P tools/make_game_bike.py -- parts.glb colour.glb out.glb
# Output: nodes "body", "wheel_F", "wheel_R"; forward +Z, up +Y (glTF), ground y=0, wheel origins at axles.
import bpy, bmesh, sys, math
from mathutils import Vector, Matrix

parts_path, colour_path, out_path = sys.argv[sys.argv.index('--') + 1:][:3]
WHEELBASE = 1.48          # metres, axle to axle (full-size 450 MX bike: 21" front wheel, ~2.18 m long)
BODY_TRIS, WHEEL_TRIS = 24000, 3000
TEX = 2048

bpy.ops.wm.read_factory_settings(use_empty=True)

def import_glb(path):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    objs = [o for o in bpy.data.objects if o not in before and o.type == 'MESH']
    for o in objs:  # bake parent transforms into mesh data
        mw = o.matrix_world.copy(); o.parent = None; o.matrix_world = mw
        o.data.transform(o.matrix_world); o.matrix_world = Matrix()
    for o in [o for o in bpy.data.objects if o not in before and o.type != 'MESH']:
        bpy.data.objects.remove(o)
    return objs

def bbox(objs):
    vs = [v.co for o in objs for v in o.data.vertices]
    return Vector([min(v[i] for v in vs) for i in range(3)]), Vector([max(v[i] for v in vs) for i in range(3)])

def bbox1(o): return bbox([o])

def face_plus_y(objs):
    """Turn the model so its front is +Y: the handlebars (top 10% of height) sit over the front half."""
    mn, mx = bbox(objs)
    top = [v.co.y for o in objs for v in o.data.vertices if v.co.z > mx.z - 0.1 * (mx.z - mn.z)]
    if sum(top) / len(top) < (mn.y + mx.y) / 2:
        R = Matrix.Rotation(math.pi, 4, 'Z')
        for o in objs: o.data.transform(R)
        print("model faced -Y: turned 180")

parts = import_glb(parts_path)
pmin, pmax = bbox(parts)
size = pmax - pmin
# bike length must run along Y; turn it if the model came in sideways
if size.x > size.y:
    R = Matrix.Rotation(math.pi / 2, 4, 'Z')
    for o in parts: o.data.transform(R)
    pmin, pmax = bbox(parts); size = pmax - pmin
face_plus_y(parts); pmin, pmax = bbox(parts)
height = size.z

# wheels: the parts touching the ground at the front-most and rear-most ends
ground = [o for o in parts if bbox1(o)[0].z < pmin.z + 0.05 * height and (bbox1(o)[1].z - bbox1(o)[0].z) > 0.25 * height]
assert len(ground) >= 2, f"need 2 ground parts, found {len(ground)}"
front_part = max(ground, key=lambda o: bbox1(o)[1].y)
rear_part = min(ground, key=lambda o: bbox1(o)[0].y)
assert front_part is not rear_part, "front and rear wheel are the same part"

def wheel_axle(o, front):
    mn, mx = bbox1(o)
    r = (mx.z - mn.z) / 2
    cy = mx.y - r if front else mn.y + r
    return Vector((0, cy, mn.z + r)), r

def split_wheel(o, axle, r, name):
    """Move faces inside the wheel circle (YZ plane) into a new object."""
    bm = bmesh.new(); bm.from_mesh(o.data)
    inside = lambda v: (v.co.y - axle.y) ** 2 + (v.co.z - axle.z) ** 2 <= (r * 1.04) ** 2
    wheel_faces = [f for f in bm.faces if all(inside(v) for v in f.verts)]
    wbm = bm.copy()
    keep = set(f.index for f in wheel_faces)
    bmesh.ops.delete(wbm, geom=[f for f in wbm.faces if f.index not in keep], context='FACES')
    bmesh.ops.delete(bm, geom=wheel_faces, context='FACES')
    bm.to_mesh(o.data); bm.free()
    me = bpy.data.meshes.new(name); wbm.to_mesh(me); wbm.free()
    w = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(w)
    print(f"{name}: {len(me.polygons)} faces, radius {r:.3f}")
    return w

fa, fr = wheel_axle(front_part, True)
ra, rr = wheel_axle(rear_part, False)
wheel_F = split_wheel(front_part, fa, fr, 'wheel_F')
wheel_R = split_wheel(rear_part, ra, rr, 'wheel_R')
print("wheels found: 2")

# join the rest into body
bpy.ops.object.select_all(action='DESELECT')
for o in parts: o.select_set(True)
bpy.context.view_layer.objects.active = parts[0]
bpy.ops.object.join()
body = bpy.context.active_object; body.name = 'body'

# textured twin, fitted onto the parts model's bounding box
colour = import_glb(colour_path)
cmin, cmax = bbox(colour)
if (cmax - cmin).x > (cmax - cmin).y:
    R = Matrix.Rotation(math.pi / 2, 4, 'Z')
    for o in colour: o.data.transform(R)
    cmin, cmax = bbox(colour)
face_plus_y(colour); cmin, cmax = bbox(colour)
fit = Matrix.Translation(pmin) @ Matrix.Diagonal([(pmax - pmin)[i] / max((cmax - cmin)[i], 1e-9) for i in range(3)] + [1]) @ Matrix.Translation(-cmin)
for o in colour: o.data.transform(fit)

# normalise: scale to wheelbase, centre between axles, ground at 0, face -Y (glTF +Z)
s = WHEELBASE / (fa.y - ra.y)
mid = (fa + ra) / 2
T = Matrix.Rotation(math.pi, 4, 'Z') @ Matrix.Scale(s, 4) @ Matrix.Translation(Vector((-(pmin.x + pmax.x) / 2, -mid.y, -pmin.z)))
for o in [body, wheel_F, wheel_R] + colour: o.data.transform(T)
for w, axle in ((wheel_F, fa), (wheel_R, ra)):
    a = T @ Vector((0, axle.y, axle.z))
    w.data.transform(Matrix.Translation(-a)); w.location = a

def decimate(o, tris):
    n = sum(len(p.vertices) - 2 for p in o.data.polygons)
    if n <= tris: return
    m = o.modifiers.new('dec', 'DECIMATE'); m.ratio = tris / n
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.modifier_apply(modifier='dec')
for o, t in ((body, BODY_TRIS), (wheel_F, WHEEL_TRIS), (wheel_R, WHEEL_TRIS)): decimate(o, t)

# bake colour from the twin onto each game mesh
scene = bpy.context.scene
scene.render.engine = 'CYCLES'; scene.cycles.samples = 1; scene.cycles.device = 'CPU'
for o in (body, wheel_F, wheel_R):
    bpy.ops.object.select_all(action='DESELECT')
    o.select_set(True); bpy.context.view_layer.objects.active = o
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(island_margin=0.003); bpy.ops.object.mode_set(mode='OBJECT')
    img = bpy.data.images.new(o.name + '_col', TEX if o is body else TEX // 2, TEX if o is body else TEX // 2)
    mat = bpy.data.materials.new(o.name); mat.use_nodes = True
    nt = mat.node_tree; bsdf = nt.nodes['Principled BSDF']; bsdf.inputs['Roughness'].default_value = 0.6
    tex = nt.nodes.new('ShaderNodeTexImage'); tex.image = img
    nt.links.new(tex.outputs['Color'], bsdf.inputs['Base Color'])
    nt.nodes.active = tex
    o.data.materials.clear(); o.data.materials.append(mat)
    for c in colour: c.select_set(True)
    bpy.ops.object.bake(type='DIFFUSE', pass_filter={'COLOR'}, use_selected_to_active=True,
                        cage_extrusion=0.02, max_ray_distance=0.08, margin=4)
    img.pack()
for c in colour: bpy.data.objects.remove(c)

bpy.ops.object.select_all(action='DESELECT')
for o in (body, wheel_F, wheel_R): o.select_set(True)
bpy.ops.export_scene.gltf(filepath=out_path, use_selection=True, export_format='GLB', export_image_format='JPEG')
tris = sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in (body, wheel_F, wheel_R))
print(f"exported {out_path}: {tris} tris, wheel radius {fr * s:.3f} / {rr * s:.3f} m")
