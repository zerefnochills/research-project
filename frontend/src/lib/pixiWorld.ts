/**
 * WebGL observatory renderer (PixiJS v8), pixel-art style.
 *
 * Level of detail:
 *  - far:  a square pixel "dot" per organism, tinted with its colour
 *  - near: its pixel sprite (lib/pixelSprite.ts), chosen by body plan and life
 *          stage, with a two-frame walk cycle while it moves. Sprites face left
 *          or right (flipped, not rotated) as in classic pixel art.
 * The camera wraps around the torus: every entity is drawn at its nearest
 * periodic image relative to the camera centre, so panning is seamless.
 */
import { Application, Container, Graphics, Sprite, Texture } from 'pixi.js'
import { lerpAngle, wrapDelta } from './frame'
import { pixelSprite, PX_PER_SIZE, stageOf } from './pixelSprite'
import { hexToNum, pulseOmega } from './specimen'
import type { SimStream } from './stream'
import type { Phenotype } from './types'

const FAR_PX = 3.2 // below this on-screen body radius, use dots

export interface Overlays { food: boolean; vision: boolean; trail: boolean; lineage: boolean }

interface Entry {
  p: Phenotype
  sprite: Sprite
  glow: Sprite | null
  phase: number
}

/** A stepped (pixelated) radial texture: concentric square-ish rings, nearest-neighbour sampled. */
function pixelRadial(size: number, steps: number): Texture {
  const c = document.createElement('canvas')
  c.width = c.height = size
  const ctx = c.getContext('2d')!
  const img = ctx.createImageData(size, size)
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const d = Math.hypot(x + 0.5 - size / 2, y + 0.5 - size / 2) / (size / 2)
    const a = d >= 1 ? 0 : Math.ceil((1 - d) * steps) / steps
    const i = (y * size + x) * 4
    img.data[i] = img.data[i + 1] = img.data[i + 2] = 255
    img.data[i + 3] = Math.round(255 * a * a)
  }
  ctx.putImageData(img, 0, 0)
  const t = Texture.from(c)
  t.source.scaleMode = 'nearest'
  return t
}

const texCache = new WeakMap<HTMLCanvasElement, Texture>()
function canvasTexture(c: HTMLCanvasElement): Texture {
  let t = texCache.get(c)
  if (!t) {
    t = Texture.from(c)
    t.source.scaleMode = 'nearest'
    texCache.set(c, t)
  }
  return t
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
    await this.app.init({ resizeTo: this.el, background: '#0B0618', antialias: false, roundPixels: true, resolution: Math.min(window.devicePixelRatio, 2), autoDensity: true, preference: 'webgl' })
    if (this.destroyed) {
      this.app.destroy(true)
      return
    }
    this.el.appendChild(this.app.canvas)
    this.app.canvas.style.display = 'block'
    this.glowTex = pixelRadial(16, 3)
    this.dotTex = pixelRadial(4, 1)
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
    e = { p, sprite, glow, phase: (id * 0.618) % 1 * Math.PI * 2 }
    this.entries.set(id, e)
    return e
  }

  private remove(id: number, e: Entry) {
    e.sprite.destroy()
    e.glow?.destroy()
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
      s.tint = 0xa6ff3a
      s.alpha = 0.7
      this.foodLayer.addChild(s)
      this.foodSprites.push(s)
    }
    for (let i = 0; i < this.foodSprites.length; i++) {
      const s = this.foodSprites[i]
      if (i >= nf) { s.visible = false; continue }
      const dx = wrapDelta(f.food[i * 2] - cx, W), dy = wrapDelta(f.food[i * 2 + 1] - cy, H)
      s.visible = Math.abs(dx) < halfW && Math.abs(dy) < halfH
      s.position.set(cx + dx, cy + dy)
      s.scale.set(Math.max(2, 3 / zoom) / 4)
    }

    // organisms
    const seen = new Set<number>()
    for (let i = 0; i < f.ids.length; i++) {
      const id = f.ids[i]
      const pos = this.positions.get(id)
      const p = this.stream.appearance.get(id)
      if (!p || !pos) continue
      const [x, y, h] = pos
      seen.add(id)
      const e = this.entry(id, p)
      const dx = wrapDelta(x - cx, W), dy = wrapDelta(y - cy, H)
      const visible = Math.abs(dx) < halfW && Math.abs(dy) < halfH
      const px = cx + dx, py = cy + dy
      const pulse = 1 + 0.045 * p.pulsation_frequency * Math.sin(t * pulseOmega(p) + e.phase)
      const screenR = p.size * zoom
      e.sprite.visible = visible
      if (visible) {
        if (screenR < FAR_PX) {
          e.sprite.texture = this.dotTex
          e.sprite.tint = this.overlays.lineage ? lineageColour(p.founder ?? 0) : hexToNum(p.primary_rgb)
          e.sprite.scale.set((p.size * 2.2) / 4)
          e.sprite.alpha = 1
        } else {
          const moving = f.org[i * 5 + 3] > 0.08
          const step = this.reduceMotion || !moving ? 0 : Math.floor(t * (3 + 6 * f.org[i * 5 + 3]) + e.phase) % 2
          const spr = pixelSprite(p, stageOf(p, f.tick), step)
          e.sprite.texture = canvasTexture(spr.canvas)
          e.sprite.tint = this.overlays.lineage ? lineageColour(p.founder ?? 0) : 0xffffff
          const k = p.size / PX_PER_SIZE
          e.sprite.scale.set(Math.cos(h) < 0 ? -k : k, k)
          e.sprite.alpha = 1
        }
        e.sprite.position.set(Math.round(px * zoom) / zoom, Math.round(py * zoom) / zoom)
      }
      if (e.glow) {
        e.glow.visible = visible
        e.glow.position.set(px, py)
        const r = (1.5 + 1.3 * p.glow_intensity) * p.size * pulse
        e.glow.scale.set((r * 2) / 16)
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
          o.stroke({ width: 2 / zoom, color: 0x19e3ff, alpha: 0.6 })
        }
        if (this.overlays.vision && p.vision) o.circle(px, py, p.vision).stroke({ width: 1 / zoom, color: 0xfff6e5, alpha: 0.18 })
        // pixel selection brackets
        const rr = p.size * 2 + 6 / zoom, c = Math.max(3 / zoom, rr * 0.35), wdt = 2 / zoom
        for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
          o.rect(px + sx * rr - (sx > 0 ? wdt : 0), py + sy * rr - (sy > 0 ? wdt : 0), -sx * c, wdt).fill({ color: 0xffe14d })
          o.rect(px + sx * rr - (sx > 0 ? wdt : 0), py + sy * rr - (sy > 0 ? wdt : 0), wdt, -sy * c).fill({ color: 0xffe14d })
        }
      } else if (!sp) {
        this.selected = null
        this.onSelect?.(null)
      }
    }
  }
}
