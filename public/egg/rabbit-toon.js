// three.js helper for the rabbit assets: flat colour, face decals, corner glints and inverted-hull outlines.
// Import map needs "three" and "three/addons/".
import * as THREE from "./three/three.module.min.js"
import { GLTFLoader } from "./three/addons/loaders/GLTFLoader.js"
import { mergeVertices } from "./three/addons/utils/BufferGeometryUtils.js"

const here = new URL("./", import.meta.url)

export async function loadShaders(base = here) {
  const read = async (name) => (await fetch(new URL(name, base))).text()
  const [flatVert, flatFrag, outlineVert, outlineFrag] = await Promise.all(
    ["flat.vert", "flat.frag", "outline.vert", "outline.frag"].map(read)
  )
  return { flatVert, flatFrag, outlineVert, outlineFrag }
}

const hexRgb = (hex) => hex.replace("#", "").match(/../g).map((h) => parseInt(h, 16))
const raw = (hex) => {
  const [r, g, b] = hexRgb(hex)
  return new THREE.Color(r / 255, g / 255, b / 255)
}

export const inkFor = (fur) => {
  const [r, g, b] = hexRgb(fur)
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255 < 0.36 ? "#f2f2f2" : "#151515"
}
export const wireFor = (fur) => {
  const [r, g, b] = hexRgb(fur)
  return 0.213 * r + 0.715 * g + 0.072 * b < 100 ? "#ece7de" : "#29262a"
}

export function flatMaterial(shaders, { colour = "#ffffff", opacity = 1, decal = null, inkOnly = false, ink = "#151515", glint = null, geometry = null, side = THREE.DoubleSide }) {
  const uniforms = {
    uColor: { value: raw(colour) },
    uOpacity: { value: opacity },
    uDecal: { value: decal },
    uHasDecal: { value: decal !== null },
    uInkOnly: { value: inkOnly },
    uInk: { value: raw(ink) },
    uGlintCount: { value: 0 },
    uGlintMode: { value: 0 },
    uGlintCurved: { value: false },
    uGlintA: { value: new THREE.Vector4() },
    uGlintB: { value: new THREE.Vector4() },
    uGlintSize: { value: new THREE.Vector2() },
    uGlintCentre: { value: new THREE.Vector3() },
    uGlintRadius: { value: new THREE.Vector3(1, 1, 1) },
  }
  if (glint && geometry) {
    geometry.computeBoundingBox()
    const box = geometry.boundingBox
    uniforms.uGlintCentre.value.copy(box.getCenter(new THREE.Vector3()))
    uniforms.uGlintRadius.value.copy(box.getSize(new THREE.Vector3()).multiplyScalar(0.5).max(new THREE.Vector3(0.01, 0.01, 0.01)))
    const [a, b] = glint.marks
    uniforms.uGlintCount.value = glint.marks.length
    uniforms.uGlintA.value.set(...a.at, ...a.axis)
    if (b) uniforms.uGlintB.value.set(...b.at, ...b.axis)
    uniforms.uGlintSize.value.set(a.size, b?.size ?? 0)
    uniforms.uGlintMode.value = glint.kind === "screen" ? 1 : glint.kind === "bubble" ? 2 : 0
    uniforms.uGlintCurved.value = glint.kind === "enamel" || glint.kind === "bubble"
  }
  return new THREE.ShaderMaterial({
    uniforms,
    vertexShader: shaders.flatVert,
    fragmentShader: shaders.flatFrag,
    transparent: opacity < 1,
    side: glint?.kind === "bubble" ? THREE.FrontSide : side,
  })
}

// Smooth normals over welded positions, so the hull does not crack at hard edges.
const hulls = new WeakMap()
function hullGeometry(geometry) {
  if (hulls.has(geometry)) return hulls.get(geometry)
  const g = new THREE.BufferGeometry()
  g.setAttribute("position", geometry.getAttribute("position"))
  if (geometry.index) g.setIndex(geometry.index)
  const welded = mergeVertices(g, 1e-3)
  welded.computeVertexNormals()
  hulls.set(geometry, welded)
  return welded
}

export function addOutline(shaders, mesh, width, line = "#18181b") {
  const material = new THREE.ShaderMaterial({
    uniforms: { uWidth: { value: width }, uLine: { value: raw(line) } },
    vertexShader: shaders.outlineVert,
    fragmentShader: shaders.outlineFrag,
    side: THREE.BackSide,
  })
  const hull = new THREE.Mesh(hullGeometry(mesh.geometry), material)
  hull.name = `${mesh.name}_outline`
  hull.userData.headUnits = width
  hull.raycast = () => {}
  mesh.add(hull)
  return hull
}

// Keeps hull widths in head units when the rabbit is scaled. Call after moving or scaling.
export function updateOutlines(root) {
  const scale = new THREE.Vector3()
  root.traverse((o) => {
    if (o.userData.headUnits === undefined) return
    o.getWorldScale(scale)
    o.material.uniforms.uWidth.value = o.userData.headUnits * Math.max(scale.x, scale.y, scale.z)
  })
}

const loader = new GLTFLoader()
const textures = new THREE.TextureLoader()
// The scene comes back with the file's animation clips on scene.animations.
export const loadGlb = (url) =>
  loader.loadAsync(url).then((g) => {
    g.scene.animations = g.animations
    return g.scene
  })
export async function loadDecal(url) {
  const texture = await textures.loadAsync(url)
  texture.flipY = false
  texture.colorSpace = THREE.NoColorSpace
  return texture
}

// Gives every mesh under root the flat look. Reads paint, glint and outline from each mesh's extras.
// Returns setters for the fur colour and for the face decal.
export function dress(shaders, root, manifest, { fur = "#ffffff", outline = true } = {}) {
  const meshes = []
  root.traverse((o) => o.isMesh && meshes.push(o))
  const parts = []
  for (const mesh of meshes) {
    const extras = mesh.userData
    const source = mesh.material
    const colour = source.color ? "#" + source.color.clone().convertLinearToSRGB().getHexString() : "#ffffff"
    const kind = extras.glint
    mesh.geometry.computeVertexNormals()
    mesh.material = flatMaterial(shaders, {
      colour,
      opacity: source.opacity ?? 1,
      glint: kind ? { kind, marks: manifest.glints[kind] } : null,
      geometry: mesh.geometry,
    })
    parts.push({ mesh, extras, colour })
    const width = extras.outline === "none" ? 0 : manifest.outline[extras.outline ?? "body"]
    if (outline && width > 0) addOutline(shaders, mesh, width, manifest.outline.ink)
  }
  const api = {
    setFur(hex) {
      for (const { mesh, extras, colour } of parts) {
        const u = mesh.material.uniforms
        u.uColor.value.copy(raw(extras.paint === "fur" ? hex : extras.paint === "wire" ? wireFor(hex) : colour))
        u.uInk.value.copy(raw(inkFor(hex)))
      }
    },
    setDecal(texture, { inkOnly = false, slot = "face" } = {}) {
      for (const { mesh, extras } of parts) {
        if (!extras.decal || (extras.decalSlot ?? "face") !== slot) continue
        const u = mesh.material.uniforms
        u.uDecal.value = texture
        u.uHasDecal.value = true
        u.uInkOnly.value = inkOnly
      }
    },
  }
  api.setFur(fur)
  return api
}
