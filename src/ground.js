// Photo-scanned ground (CC0, Poly Haven: Dirt Aerial 02, Sand 01, Sparse Grass), WebP in assets/tex.
// The track keeps its generated ruts and wet patches and takes its grain, stones and colour from the scans.
import * as THREE from 'three';

// average linear colour of each scan's colour map (measured offline), to even out a scan when only its detail is wanted
const MEAN = { dirt: [0.2076, 0.1192, 0.0559], sand: [0.3812, 0.3072, 0.1618], grass: [0.0816, 0.0492, 0.0085] };

export async function loadScans(names, renderer) {
  const loader = new THREE.TextureLoader(), aniso = Math.min(4, renderer.capabilities.getMaxAnisotropy());   // 4x: a few % faster than 8x on day tracks, looks the same at race speed
  const one = (n, map) => loader.loadAsync(`assets/tex/${n}_${map}.webp`).then(t => {
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = aniso;
    t.colorSpace = map === 'color' ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    return t;
  });
  const out = {};
  await Promise.all(names.map(async n => {
    const [color, normal, arm] = await Promise.all(['color', 'normal', 'arm'].map(m => one(n, m)));
    out[n] = { color, normal, arm, mean: new THREE.Color(...MEAN[n]) };
  }));
  return out;
}

// average linear colour of a generated (DataTexture) colour map
export function meanOf(tex) {
  const d = tex.image.data, c = [0, 0, 0], lin = v => (v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  let n = 0;
  for (let i = 0; i < d.length; i += 4 * 61) { c[0] += lin(d[i]); c[1] += lin(d[i + 1]); c[2] += lin(d[i + 2]); n++; }
  return new THREE.Color(c[0] / n, c[1] / n, c[2] / n);
}

// Track surface: generated maps (ruts, wet patches, clods) times the scan. uv runs 12 m across and 6 m per unit along,
// so `scale` sets the scan's tile size. A `surf` vertex attribute (1 = sand) switches to the sand scan.
export function trackGroundMaterial(gen, scans, { tile = 3, normalScale = 1.4 } = {}) {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, ...gen, normalScale: new THREE.Vector2(normalScale, normalScale) });
  const sand = scans.sand || scans.dirt;
  const u = {
    dC: { value: scans.dirt.color }, dN: { value: scans.dirt.normal }, dA: { value: scans.dirt.arm },
    sC: { value: sand.color }, sN: { value: sand.normal }, sA: { value: sand.arm },
    scanScale: { value: new THREE.Vector2(12 / tile, 6 / tile) }, genMean: { value: meanOf(gen.map) },
    dMean: { value: scans.dirt.mean }, sMean: { value: sand.mean },
  };
  mat.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = 'attribute float surf;\nuniform vec2 scanScale;\nvarying vec2 vScanUv;\nvarying float vSurf;\n' + sh.vertexShader
      .replace('#include <uv_vertex>', '#include <uv_vertex>\n  vScanUv = uv * scanScale; vSurf = surf;');
    sh.fragmentShader = `uniform sampler2D dC, dN, dA, sC, sN, sA;
uniform vec3 genMean, dMean, sMean;
varying vec2 vScanUv;
varying float vSurf;
` + sh.fragmentShader
      .replace('#include <map_fragment>', `
  vec3 gen = texture2D(map, vMapUv).rgb;
  // dirt everywhere; the sand scan is only read on sand sections (most of the track never pays for it)
  vec3 scanC = texture2D(dC, vScanUv).rgb; vec4 scanA = texture2D(dA, vScanUv); vec3 scanMean = dMean;
  vec3 macro = texture2D(dC, mat2(0.8, 0.6, -0.6, 0.8) * vScanUv * 0.11).rgb;   // a much larger, rotated sample breaks up the repeat
  if (vSurf > 0.0) {
    scanC = mix(scanC, texture2D(sC, vScanUv).rgb, vSurf); scanA = mix(scanA, texture2D(sA, vScanUv), vSurf);
    scanMean = mix(dMean, sMean, vSurf); macro = mix(macro, texture2D(sC, vScanUv * 0.11).rgb, vSurf);
  }
  float tiling = dot(macro, vec3(0.333)) / dot(scanMean, vec3(0.333));
  // ruts and wet patches darken it the way they darkened the generated dirt
  // same brightness as the generated dirt it replaces (the scans are darker), the scan's own hue and detail
  float match = dot(genMean, vec3(0.2126, 0.7152, 0.0722)) / dot(scanMean, vec3(0.2126, 0.7152, 0.0722));
  diffuseColor.rgb *= scanC * match * (gen / genMean) * mix(1.0, tiling, 0.45) * mix(1.0, scanA.r, 0.4);`)
      .replace('#include <roughnessmap_fragment>', `
  float roughnessFactor = roughness * texture2D(roughnessMap, vRoughnessMapUv).g;
  roughnessFactor = scanA.g * mix(1.0, roughnessFactor, 0.6);   // the generated map keeps the wet sheen in the ruts`)
      .replace('#include <normal_fragment_maps>', `
  vec3 mapN = texture2D(normalMap, vNormalMapUv).xyz * 2.0 - 1.0; mapN.xy *= normalScale;
  vec3 scanN = texture2D(dN, vScanUv).xyz;
  if (vSurf > 0.0) scanN = mix(scanN, texture2D(sN, vScanUv).xyz, vSurf);
  scanN = scanN * 2.0 - 1.0;
  mapN = normalize(vec3(mapN.xy + scanN.xy, mapN.z * scanN.z));   // whiteout blend: ruts and grain both show
  normal = normalize(tbn * mapN);`);
  };
  mat.customProgramCacheKey = () => 'scan-track';
  return mat;
}

// Plain scanned surface on a mesh with ordinary uvs (stadium floor, outdoor terrain). `tint` multiplies the evened-out
// scan, so vertex or material colour keeps the hue and the scan adds grain, bumps, roughness and contact shadow (AO).
// luma: keep only the scan's brightness (hue entirely from the tint / vertex colours), for grass with almost no blue in it.
export function scanMaterial(scan, { repeat = [1, 1], tint = new THREE.Color(1, 1, 1), vertexColors = false, luma = false } = {}) {
  const t = k => { const x = scan[k].clone(); x.repeat.set(...repeat); x.needsUpdate = true; return x; };
  const arm = t('arm'), m = scan.mean, L = m.r * 0.2126 + m.g * 0.7152 + m.b * 0.0722;
  const mat = new THREE.MeshStandardMaterial({
    map: t('color'), normalMap: t('normal'), roughnessMap: arm, aoMap: arm, aoMapIntensity: 0.8, vertexColors,
    color: luma ? tint.clone().multiplyScalar(1 / L) : tint.clone().multiply(new THREE.Color(1 / m.r, 1 / m.g, 1 / m.b)),
  });
  if (luma) {
    mat.onBeforeCompile = sh => { sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>',
      'diffuseColor.rgb *= vec3(dot(texture2D(map, vMapUv).rgb, vec3(0.2126, 0.7152, 0.0722)));'); };
    mat.customProgramCacheKey = () => 'scan-luma';
  }
  return mat;
}
