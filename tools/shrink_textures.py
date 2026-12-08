# Downscale every embedded texture in a GLB that is wider than MAX px (JPEG, Lanczos) and repack the binary chunk.
# Usage: python3 tools/shrink_textures.py assets/bike_450.glb [MAX=1024]   (rewrites the file in place)
import io, json, struct, sys
from PIL import Image

path, MAX = sys.argv[1], int(sys.argv[2]) if len(sys.argv) > 2 else 1024
b = open(path, 'rb').read()
jlen = struct.unpack('<I', b[12:16])[0]
gltf = json.loads(b[20:20 + jlen])
blen = struct.unpack('<I', b[20 + jlen:24 + jlen])[0]
binc = b[28 + jlen:28 + jlen + blen]
views = gltf['bufferViews']
data = [binc[v.get('byteOffset', 0):v.get('byteOffset', 0) + v['byteLength']] for v in views]

changed = 0
for img in gltf.get('images', []):
    i = img['bufferView']; im = Image.open(io.BytesIO(data[i]))
    if im.width <= MAX: continue
    out = io.BytesIO(); im.convert('RGB').resize((MAX, round(im.height * MAX / im.width)), Image.LANCZOS).save(out, 'JPEG', quality=88, optimize=True)
    data[i] = out.getvalue(); img['mimeType'] = 'image/jpeg'; changed += 1
if not changed: print(path, 'nothing to shrink'); sys.exit()

blob = bytearray()
for v, d in zip(views, data):   # repack, 4-byte aligned as glTF requires
    blob += b'\0' * (-len(blob) % 4); v['byteOffset'] = len(blob); v['byteLength'] = len(d); blob += d
blob += b'\0' * (-len(blob) % 4)
gltf['buffers'][0]['byteLength'] = len(blob)
js = json.dumps(gltf, separators=(',', ':')).encode(); js += b' ' * (-len(js) % 4)
out = struct.pack('<III', 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(blob)) + struct.pack('<II', len(js), 0x4E4F534A) + js + struct.pack('<II', len(blob), 0x004E4942) + bytes(blob)
assert struct.unpack('<I', out[8:12])[0] == len(out)   # self-check: header length matches
open(path, 'wb').write(out)
print(path, f'{len(b) // 1024} KB -> {len(out) // 1024} KB, {changed} texture(s) shrunk')
