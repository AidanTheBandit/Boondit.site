// boondit easter egg: the real rabbit-3d rig, punk hat, real face decals.
// Loaded only after the trigger; summon() builds it, dismiss() tears it down.
import * as THREE from "./three/three.module.min.js"
import { loadShaders, loadGlb, loadDecal, dress, updateOutlines } from "./rabbit-toon.js"

const at = (p) => new URL(p, import.meta.url).href
// the two manifest fields dress() reads (outline widths in head units, glint presets: none used here)
const MANIFEST = { outline: { ink: "#18181b", body: 1.087, thick: 0.815, thin: 0.196 }, glints: {} }
const REST = { yaw: 0.7, pitch: 0.392 }
// face track of the face-cycle-idle clip (30 s)
const CYCLE = [[0, "curious"], [7.7, "curious-closed"], [7.7667, "giggling-closed"], [7.85, "giggling"], [16.5667, "giggling-closed"], [16.65, "catPlayful-closed"], [16.7167, "catPlayful"], [24.35, "catPlayful-closed"], [24.4167, "catSmug-closed"], [24.5, "catSmug"]]
const SEQ = [
  { clip: "peek-in", dur: 1.3506, face: "surprised" },
  { clip: "hat-lands", dur: 1.4733, face: "happy", hat: true },
  { clip: "groove", dur: 4, reps: 2, face: "blink" },
  { clip: "celebration", dur: 1.0255, face: "laughing" },
  { clip: "idle-sway", dur: Infinity, loop: true, face: "cycle" },
]
const FACES = ["surprised", "happy", "laughing", "wink", "blink", ...new Set(CYCLE.map((c) => c[1]))]

const CSS = `
.egg{position:fixed;right:16px;bottom:16px;width:180px;height:180px;z-index:5;pointer-events:none}
.egg canvas{position:absolute;inset:0;width:100%;height:100%;pointer-events:none;filter:drop-shadow(-2px 0 0 #ff0080) drop-shadow(2px 0 0 #995cd6)}
.egg-puff{position:absolute;left:0;right:0;bottom:2px;text-align:center;font:14px/1 ui-monospace,SFMono-Regular,Menlo,monospace;letter-spacing:0;color:rgba(153,92,214,.5);opacity:0;transition:opacity 1.35s ease}
.egg-puff.on{opacity:1}
.egg-cap{position:absolute;right:0;bottom:100%;margin-bottom:6px;white-space:nowrap;font:14px/1.2 ui-monospace,SFMono-Regular,Menlo,monospace;color:#995cd6;transition:opacity .4s ease}
.egg-cap.off{opacity:0}
@media (max-width:480px){.egg{width:140px;height:140px}}
@media (prefers-reduced-motion:reduce){.egg-puff,.egg-cap{transition:none}}`

export async function summon({ onGone } = {}) {
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches
  if (!document.getElementById("egg-css")) {
    const s = document.createElement("style")
    s.id = "egg-css"
    s.textContent = CSS
    document.head.append(s)
  }
  const wrap = document.createElement("div")
  wrap.className = "egg"
  wrap.innerHTML = '<span class="egg-puff" aria-hidden="true">⣀⣤⣶⣿⣿⣶⣤⣀</span><canvas aria-hidden="true"></canvas><span class="egg-cap" role="status">you found it.</span>'
  const cv = wrap.querySelector("canvas"), puff = wrap.querySelector(".egg-puff"), cap = wrap.querySelector(".egg-cap")

  const [shaders, rabbit, hat, tex] = await Promise.all([
    loadShaders(new URL("./", import.meta.url)),
    loadGlb(at("rabbit.glb")),
    loadGlb(at("punk.glb")),
    Promise.all(FACES.map((f) => loadDecal(at(`faces/${f}.png`)))).then((ts) => Object.fromEntries(FACES.map((f, i) => [f, ts[i]]))),
  ])
  document.body.append(wrap)

  const look = dress(shaders, rabbit, MANIFEST, { fur: "#ffffff" })
  dress(shaders, hat, MANIFEST, { fur: "#ffffff" })
  rabbit.getObjectByName("hat_slot").add(hat)
  updateOutlines(rabbit)

  const scene = new THREE.Scene()
  const tilt = new THREE.Group(), turn = new THREE.Group()
  tilt.rotation.x = REST.pitch
  turn.rotation.y = REST.yaw
  scene.add(tilt)
  tilt.add(turn)
  turn.add(rabbit)
  // head units: head centre at 0, bottom at -8.4; leave room above for the hat and the celebration jump
  const camera = new THREE.OrthographicCamera(-32, 32, 32, -32, -500, 500)
  camera.position.set(0, 14, 100)
  camera.updateProjectionMatrix()

  const renderer = new THREE.WebGLRenderer({ canvas: cv, alpha: true, antialias: true })
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2))
  renderer.setClearColor(0x000000, 0)
  const size = () => renderer.setSize(wrap.clientWidth, wrap.clientHeight, false)
  size()

  let face = null
  const setFace = (n) => { if (n !== face) { face = n; look.setDecal(tex[n], { inkOnly: true }) } }

  const mixer = new THREE.AnimationMixer(rabbit)
  const clips = Object.fromEntries(rabbit.animations.map((a) => [a.name, a]))
  let cur = null
  function play(name, { loop = false, reps = 1, fade = 0.15 } = {}) {
    const a = mixer.clipAction(clips[name])
    a.reset()
    a.setLoop(loop ? THREE.LoopRepeat : reps > 1 ? THREE.LoopRepeat : THREE.LoopOnce, loop ? Infinity : reps)
    a.clampWhenFinished = true
    a.play()
    if (cur && cur !== a) cur.crossFadeTo(a, fade, false)
    cur = a
    return a
  }

  let raf = 0, gone = false, phase = "seq", step = -1, nextAt = 0, idleAt = 0, pokeUntil = 0, outUntil = 0, swallow = false
  let last = performance.now()
  const t0 = last
  const clock = () => (performance.now() - t0) / 1000

  function cycleFace(t) {
    const x = t % 30
    let v = CYCLE[0][1]
    for (const [k, f] of CYCLE) if (k <= x) v = f
    return v
  }

  function tick(now) {
    raf = requestAnimationFrame(tick)
    const dt = Math.min(0.05, (now - last) / 1000)
    last = now
    const t = Math.max(0, (now - t0) / 1000)
    if (phase === "seq") {
      while (t >= nextAt && step < SEQ.length - 1) {
        const s = SEQ[++step]
        if (s.hat) hat.visible = true
        play(s.clip, { loop: s.loop, reps: s.reps })
        if (s.face === "cycle") { phase = "idle"; idleAt = nextAt }
        nextAt += s.dur
      }
    }
    if (phase === "idle" && pokeUntil && t >= pokeUntil) { pokeUntil = 0; play("idle-sway", { loop: true, fade: 0.2 }) }
    if (phase === "out") setFace("surprised")
    else if (pokeUntil) setFace("wink")
    else if (phase === "idle") setFace(cycleFace(t - idleAt))
    else setFace(SEQ[step].face)
    mixer.update(dt)
    renderer.render(scene, camera)
    if (phase === "out" && t >= outUntil) teardown()
  }

  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2()
  function onRabbit(e) {
    const r = cv.getBoundingClientRect()
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) return false
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1)
    ray.setFromCamera(ndc, camera)
    return ray.intersectObject(rabbit, true).length > 0
  }
  function onDown(e) {
    if (!e.isPrimary || gone || phase === "out") return
    if (onRabbit(e)) {
      e.preventDefault()
      e.stopPropagation()
      swallow = true
      if (phase === "idle" && !reduced && !pokeUntil) { play("poke-hop", { fade: 0.1 }); pokeUntil = clock() + 1.5 }
    } else dismiss()
  }
  function onClick(e) { if (swallow) { swallow = false; e.preventDefault(); e.stopPropagation() } }
  function onKey(e) { if (e.key === "Escape") dismiss() }
  document.addEventListener("pointerdown", onDown, true)
  document.addEventListener("click", onClick, true)
  document.addEventListener("keydown", onKey)
  addEventListener("resize", size)

  function teardown() {
    if (gone) return
    gone = true
    cancelAnimationFrame(raf)
    document.removeEventListener("pointerdown", onDown, true)
    document.removeEventListener("click", onClick, true)
    document.removeEventListener("keydown", onKey)
    removeEventListener("resize", size)
    mixer.stopAllAction()
    scene.traverse((o) => { o.geometry?.dispose(); o.material?.dispose() })
    for (const t of Object.values(tex)) t.dispose()
    renderer.dispose()
    renderer.forceContextLoss()
    wrap.remove()
    onGone?.()
  }
  function dismiss(now = false) {
    if (gone || phase === "out") return
    if (reduced || now) return teardown()
    phase = "out"
    pokeUntil = 0
    play("dive-out", { fade: 0.08 })
    outUntil = clock() + 0.3969
  }

  setTimeout(() => cap.classList.add("off"), 3000)
  if (reduced) {
    // static idle, happy face, hat on, still dismissible
    phase = "idle"
    setFace("happy")
    puff.classList.add("on")
    renderer.render(scene, camera)
  } else {
    hat.visible = false
    requestAnimationFrame(() => puff.classList.add("on"))
    raf = requestAnimationFrame(tick)
  }
  return { dismiss }
}
