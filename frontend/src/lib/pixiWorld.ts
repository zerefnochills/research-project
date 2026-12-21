/**
 * WebGL observatory renderer (PixiJS v8).
 *
 * Level of detail:
 *  - far:   a soft tinted dot per organism (zoomed far out)
 *  - mid:   a cached texture rendered once per organism from its specimen
 *  - near:  live geometry redrawn every frame (appendage sway, membrane
 *           waves, photophore flicker) for the organisms nearest the camera
 * The camera wraps around the torus: every entity is drawn at its nearest
 * periodic image relative to the camera centre, so panning is seamless.
 */
import { Application, Container, Graphics, Sprite, Texture } from 'pixi.js'
import { lerpAngle, wrapDelta } from './frame'
import { buildSpecimen, hexToNum, pulseOmega, type Specimen } from './specimen'
import type { SimStream } from './stream'
import type { Phenotype } from './types'

const TEX_SCALE = 4 // texture pixels per world unit
const LIVE_LIMIT = 48
const LIVE_ZOOM = 2.6
const FAR_PX = 3.2 // below this on-screen body radius, use dots

export interface Overlays { food: boolean; vision: boolean; trail: boolean; lineage: boolean }

interface Entry {
  p: Phenotype
  sprite: Sprite
  glow: Sprite | null
  tex: Texture | null
  live: Graphics | null
  phase: number
  anchor: [number, number]
}

export function drawPixi(g: Graphics, s: Specimen): void {
  g.clear()
  for (const a of [...s.appendages, ...s.ornaments]) g.poly(a.pts, false).stroke({ width: a.width, color: a.color, alpha: a.alpha, cap: 'round', join: 'round' })
  for (const b of s.bulbs) g.circle(b.x, b.y, b.r).fill({ color: b.color, alpha: b.alpha })
  g.poly(s.membrane, true).fill({ color: s.fill.color, alpha: s.fill.alpha })
  g.poly(s.inner, true).fill({ color: s.innerFill.color, alpha: s.innerFill.alpha })
  for (const st of s.patternStrokes) g.poly(st.pts, false).stroke({ width: st.width, color: st.color, alpha: st.alpha, cap: 'round' })
  for (const d of s.patternDots) {
    if (d.stroke) g.circle(d.x, d.y, d.r).stroke({ width: d.stroke, color: d.color, alpha: d.alpha })
    else g.circle(d.x, d.y, d.r).fill({ color: d.color, alpha: d.alpha })
  }
  g.poly(s.membrane, true).stroke({ width: s.edge.width, color: s.edge.color, alpha: s.edge.alpha })
  g.circle(s.nucleus.x, s.nucleus.y, s.nucleus.r).fill({ color: s.nucleus.color, alpha: s.nucleus.alpha })
  g.circle(s.nucleolus.x, s.nucleolus.y, s.nucleolus.r).fill({ color: s.nucleolus.color, alpha: s.nucleolus.alpha })
  for (const ph of s.photophores) g.circle(ph.x, ph.y, ph.r * 1.6).fill({ color: ph.color, alpha: ph.alpha })
}

function radialTexture(size = 128, hard = 0): Texture {
  const c = document.createElement('canvas')
  c.width = c.height = size
  const ctx = c.getContext('2d')!
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
  g.addColorStop(0, 'rgba(255,255,255,1)')
  g.addColorStop(hard, 'rgba(255,255,255,0.6)')
  g.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, size, size)
  return Texture.from(c)
}

function lineageColour(founder: number): number {
  // deterministic hash -> muted hue, used only by the optional lineage overlay
  const h = ((founder * 2654435761) >>> 0) / 4294967296
  const r = 0.55 + 0.35 * Math.cos(6.283 * (h + 0.0))
  const g = 0.55 + 0.35 * Math.cos(6.283 * (h + 0.33))
  const b = 0.55 + 0.35 * Math.cos(6.283 * (h + 0.67))
  return (Math.round(r * 255) << 16) | (Math.round(g * 255) << 8) | Math.round(b * 255)
}

export class WorldRenderer {
  app = new Application()
  camera = { cx: 800, cy: 500, zoom: 1 }
  follow: number | null = null
  selected: number | null = null
  overlays: Overlays = { food: true, vision: false, trail: true, lineage: false }
  onSelect?: (id: number | null) => void
  private el: HTMLElement
  private stream: SimStream
  private ambient: boolean
  reduceMotion = false
  private world = new Container()
  private foodLayer = new Container()
  private glowLayer = new Container()
  private orgLayer = new Container()
  private overlay = new Graphics()
  private entries = new Map<number, Entry>()
  private foodSprites: Sprite[] = []
  private glowTex!: Texture
  private dotTex!: Texture
  private trail: number[] = []
  private trailId: number | null = null
  private ready = false
  private destroyed = false
  private positions = new Map<number, [number, number, number]>()
  private t0 = performance.now()
  private fitted = false

  constructor(el: HTMLElement, stream: SimStream, ambient = false) {
    this.el = el
    this.stream = stream
    this.ambient = ambient
  }

  async init(): Promise<void> {
    await this.app.init({ resizeTo: this.el, background: '#090909', antialias: true, resolution: Math.min(window.devicePixelRatio, 2), autoDensity: true, preference: 'webgl' })
    if (this.destroyed) {
      this.app.destroy(true)
      return
    }
    this.el.appendChild(this.app.canvas)
    this.app.canvas.style.display = 'block'
    this.glowTex = radialTexture(128)
    this.dotTex = radialTexture(32, 0.45)
    this.glowLayer.blendMode = 'add'
    this.world.addChild(this.foodLayer, this.glowLayer, this.orgLayer, this.overlay)
    this.app.stage.addChild(this.world)
    this.app.ticker.add(() => this.frame())
    if (!this.ambient) this.bindInput()
    this.ready = true
  }

  destroy(): void {
    this.destroyed = true
    if (!this.ready) return
    for (const e of this.entries.values()) e.tex?.destroy(true)
    this.app.destroy(true, { children: true })
  }

  private bindInput() {
    const c = this.app.canvas
    c.style.touchAction = 'none'
    let drag: { x: number; y: number; cx: number; cy: number; moved: boolean } | null = null
    const touches = new Map<number, { x: number; y: number }>()
    let pinch: { d: number; zoom: number } | null = null
    const spread = () => { const [a, b] = [...touches.values()]; return Math.hypot(a.x - b.x, a.y - b.y) }
    c.addEventListener('pointerdown', (e) => {
      touches.set(e.pointerId, { x: e.clientX, y: e.clientY })
      c.setPointerCapture(e.pointerId)
      if (touches.size === 2) {
        pinch = { d: spread(), zoom: this.camera.zoom }
        drag = null
        return
      }
      drag = { x: e.clientX, y: e.clientY, cx: this.camera.cx, cy: this.camera.cy, moved: false }
    })
    c.addEventListener('pointermove', (e) => {
      if (touches.has(e.pointerId)) touches.set(e.pointerId, { x: e.clientX, y: e.clientY })
      if (pinch && touches.size === 2) {
        this.camera.zoom = Math.min(24, Math.max(0.25, pinch.zoom * (spread() / Math.max(1, pinch.d))))
        return
      }
      if (!drag) return
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y
      if (Math.hypot(dx, dy) > 4) {
        drag.moved = true
        this.follow = null
      }
      this.camera.cx = drag.cx - dx / this.camera.zoom
      this.camera.cy = drag.cy - dy / this.camera.zoom
    })
    const release = (e: PointerEvent) => {
      touches.delete(e.pointerId)
      if (touches.size < 2) pinch = null
    }
    c.addEventListener('pointerup', (e) => {
      if (drag && !drag.moved && !pinch) this.pick(e.clientX, e.clientY)
      drag = null
      release(e)
    })
    c.addEventListener('pointercancel', (e) => { drag = null; release(e) })
    c.addEventListener('wheel', (e) => {
      e.preventDefault()
      const r = c.getBoundingClientRect()
      const sx = e.clientX - r.left - r.width / 2, sy = e.clientY - r.top - r.height / 2
      const wx = this.camera.cx + sx / this.camera.zoom, wy = this.camera.cy + sy / this.camera.zoom
      const z = Math.min(24, Math.max(0.25, this.camera.zoom * Math.exp(-e.deltaY * 0.0015)))
      this.camera.zoom = z
      if (this.follow === null) {
        this.camera.cx = wx - sx / z
        this.camera.cy = wy - sy / z
      }
    }, { passive: false })
  }

  private pick(clientX: number, clientY: number) {
    const r = this.app.canvas.getBoundingClientRect()
    const wx = this.camera.cx + (clientX - r.left - r.width / 2) / this.camera.zoom
    const wy = this.camera.cy + (clientY - r.top - r.height / 2) / this.camera.zoom
    const f = this.stream.curr
    if (!f) return
    let best: number | null = null, bd = Infinity
    for (const [id, [x, y]] of this.positions) {
      const p = this.stream.appearance.get(id)
      const d = Math.hypot(wrapDelta(x - wx, f.width), wrapDelta(y - wy, f.height)) - (p?.size ?? 5)
      if (d < bd) { bd = d; best = id }
    }
    const hit = bd < 14 / this.camera.zoom + 4 ? best : null
    this.select(hit)
  }

  select(id: number | null) {
    this.selected = id
    this.trail = []
    this.trailId = id
    this.onSelect?.(id)
  }

  focus(id: number, zoom?: number) {
    this.follow = id
    if (zoom) this.camera.zoom = zoom
  }

  private entry(id: number, p: Phenotype): Entry {
    let e = this.entries.get(id)
    if (e) return e
    const sprite = new Sprite(this.dotTex)
    sprite.anchor.set(0.5)
    let glow: Sprite | null = null
    if (p.glow_intensity > 0.03 || p.bioluminescence > 0.2) {
      glow = new Sprite(this.glowTex)
      glow.anchor.set(0.5)
      glow.tint = hexToNum(p.secondary_rgb)
      this.glowLayer.addChild(glow)
    }
    this.orgLayer.addChild(sprite)
    e = { p, sprite, glow, tex: null, live: null, phase: (id * 0.618) % 1 * Math.PI * 2, anchor: [0.5, 0.5] }
    this.entries.set(id, e)
    return e
  }

  private ensureTexture(e: Entry) {
    if (e.tex) return
    const g = new Graphics()
    drawPixi(g, buildSpecimen(e.p, 0))
    g.scale.set(e.p.size * TEX_SCALE)
    const wrap = new Container()
    wrap.addChild(g)
    const b = wrap.getLocalBounds()
    e.tex = this.app.renderer.generateTexture({ target: wrap, resolution: 1, antialias: true })
    e.anchor = [-b.x / b.width, -b.y / b.height]
    wrap.destroy({ children: true })
  }

  private remove(id: number, e: Entry) {
    e.sprite.destroy()
    e.glow?.destroy()
    e.live?.destroy()
    e.tex?.destroy(true)
    this.entries.delete(id)
  }

  private frame() {
    const f = this.stream.curr
    if (!f) return
    const now = performance.now()
    const t = this.reduceMotion ? 0 : (now - this.t0) / 1000
    const prev = this.stream.prev
    const a = this.stream.alpha(now)
    const W = f.width, H = f.height
    const view = { w: this.app.screen.width, h: this.app.screen.height }
    if (!this.fitted) {
      this.fitted = true
      this.camera.cx = W / 2
      this.camera.cy = H / 2
      this.camera.zoom = this.ambient ? Math.max(view.w / W, view.h / H) * 1.25 : Math.min(view.w / W, view.h / H) * 0.98
    }
    if (this.ambient && !this.reduceMotion) {
      this.camera.cx += 0.06
      this.camera.cy += 0.025
    }

    // interpolate positions
    this.positions.clear()
    for (let i = 0; i < f.ids.length; i++) {
      const id = f.ids[i]
      let x = f.org[i * 5], y = f.org[i * 5 + 1], h = f.org[i * 5 + 2]
      const j = prev?.index.get(id)
      if (prev && j !== undefined) {
        const px = prev.org[j * 5], py = prev.org[j * 5 + 1], ph = prev.org[j * 5 + 2]
        x = px + wrapDelta(x - px, W) * a
        y = py + wrapDelta(y - py, H) * a
        h = lerpAngle(ph, h, a)
      }
      this.positions.set(id, [x, y, h])
    }
    if (this.follow !== null) {
      const fp = this.positions.get(this.follow)
      if (fp) {
        this.camera.cx += wrapDelta(fp[0] - this.camera.cx, W) * 0.15
        this.camera.cy += wrapDelta(fp[1] - this.camera.cy, H) * 0.15
      } else this.follow = null
    }
    this.camera.cx = ((this.camera.cx % W) + W) % W
    this.camera.cy = ((this.camera.cy % H) + H) % H
    const { cx, cy, zoom } = this.camera
    this.world.scale.set(zoom)
    this.world.position.set(view.w / 2 - cx * zoom, view.h / 2 - cy * zoom)
    const halfW = view.w / 2 / zoom + 40, halfH = view.h / 2 / zoom + 40

    // food
    const nf = this.overlays.food ? f.food.length / 2 : 0
    while (this.foodSprites.length < nf) {
      const s = new Sprite(this.dotTex)
      s.anchor.set(0.5)
      s.tint = 0xb8a27a
      s.alpha = 0.55
      this.foodLayer.addChild(s)
      this.foodSprites.push(s)
    }
    for (let i = 0; i < this.foodSprites.length; i++) {
      const s = this.foodSprites[i]
      if (i >= nf) { s.visible = false; continue }
      const dx = wrapDelta(f.food[i * 2] - cx, W), dy = wrapDelta(f.food[i * 2 + 1] - cy, H)
      s.visible = Math.abs(dx) < halfW && Math.abs(dy) < halfH
      s.position.set(cx + dx, cy + dy)
      s.scale.set(Math.max(2.4, 3 / zoom) / 32)
    }

    // organisms
    const seen = new Set<number>()
    const nearest: [number, number][] = []
    for (const [id, [x, y]] of this.positions) {
      const dx = wrapDelta(x - cx, W), dy = wrapDelta(y - cy, H)
      if (Math.abs(dx) < halfW && Math.abs(dy) < halfH) nearest.push([dx * dx + dy * dy, id])
    }
    const liveSet = new Set<number>()
    if (zoom >= LIVE_ZOOM && !this.ambient) {
      nearest.sort((u, v) => u[0] - v[0])
      for (const [, id] of nearest.slice(0, LIVE_LIMIT)) liveSet.add(id)
    }
    for (const [id, [x, y, h]] of this.positions) {
      const p = this.stream.appearance.get(id)
      if (!p) continue
      seen.add(id)
      const e = this.entry(id, p)
      const dx = wrapDelta(x - cx, W), dy = wrapDelta(y - cy, H)
      const visible = Math.abs(dx) < halfW && Math.abs(dy) < halfH
      const px = cx + dx, py = cy + dy
      const pulse = 1 + 0.045 * p.pulsation_frequency * Math.sin(t * pulseOmega(p) + e.phase)
      const screenR = p.size * zoom
      e.sprite.visible = visible && !liveSet.has(id)
      if (e.sprite.visible) {
        if (screenR < FAR_PX) {
          e.sprite.texture = this.dotTex
          e.sprite.anchor.set(0.5)
          e.sprite.tint = this.overlays.lineage ? lineageColour(p.founder ?? 0) : hexToNum(p.primary_rgb)
          e.sprite.scale.set((p.size * 2.6) / 32)
          e.sprite.alpha = 0.9
        } else {
          this.ensureTexture(e)
          e.sprite.texture = e.tex!
          e.sprite.anchor.set(e.anchor[0], e.anchor[1])
          e.sprite.tint = this.overlays.lineage ? lineageColour(p.founder ?? 0) : 0xffffff
          e.sprite.scale.set(pulse / TEX_SCALE)
          e.sprite.alpha = 1
        }
        e.sprite.position.set(px, py)
        e.sprite.rotation = h
      }
      if (liveSet.has(id) && visible) {
        if (!e.live) {
          e.live = new Graphics()
          this.orgLayer.addChild(e.live)
        }
        drawPixi(e.live, buildSpecimen(p, t + e.phase))
        e.live.visible = true
        e.live.position.set(px, py)
        e.live.rotation = h
        e.live.scale.set(p.size)
        e.live.tint = this.overlays.lineage ? lineageColour(p.founder ?? 0) : 0xffffff
      } else if (e.live) {
        e.live.destroy()
        e.live = null
      }
      if (e.glow) {
        e.glow.visible = visible
        e.glow.position.set(px, py)
        const r = (1.5 + 1.3 * p.glow_intensity) * p.size * pulse
        e.glow.scale.set((r * 2) / 128)
        e.glow.alpha = (0.4 * p.glow_intensity + 0.12 * p.bioluminescence) * (0.85 + 0.15 * Math.sin(t * pulseOmega(p) + e.phase))
      }
    }
    for (const [id, e] of this.entries) if (!seen.has(id)) this.remove(id, e)

    // overlays
    const o = this.overlay
    o.clear()
    if (this.selected !== null) {
      const sp = this.positions.get(this.selected)
      const p = this.stream.appearance.get(this.selected)
      if (sp && p) {
        const px = cx + wrapDelta(sp[0] - cx, W), py = cy + wrapDelta(sp[1] - cy, H)
        if (this.trailId === this.selected) {
          this.trail.push(sp[0], sp[1])
          if (this.trail.length > 600) this.trail.splice(0, 2)
        }
        if (this.overlays.trail && this.trail.length > 4) {
          o.moveTo(cx + wrapDelta(this.trail[0] - cx, W), cy + wrapDelta(this.trail[1] - cy, H))
          for (let i = 2; i < this.trail.length; i += 2) {
            const tx = cx + wrapDelta(this.trail[i] - cx, W), ty = cy + wrapDelta(this.trail[i + 1] - cy, H)
            const lx = cx + wrapDelta(this.trail[i - 2] - cx, W)
            if (Math.abs(tx - lx) > W / 2) o.moveTo(tx, ty)
            else o.lineTo(tx, ty)
          }
          o.stroke({ width: 1 / zoom, color: 0xff5a1f, alpha: 0.45 })
        }
        if (this.overlays.vision && p.vision) o.circle(px, py, p.vision).stroke({ width: 1 / zoom, color: 0xf1f0eb, alpha: 0.18 })
        const rr = p.size * 2.2 + 6 / zoom
        o.circle(px, py, rr).stroke({ width: 1.2 / zoom, color: 0xff5a1f, alpha: 0.9 })
      } else if (!sp) {
        this.selected = null
        this.onSelect?.(null)
      }
    }
  }
}
