/**
 * Tiny synthesised sound effects (WebAudio, no files). Sound is unlocked in the
 * game when the lineage evolves a vibration sense; the browser also requires a
 * user gesture before audio can start.
 */
export type Cue = 'eat' | 'divide' | 'hurt' | 'danger' | 'unlock' | 'choose' | 'death' | 'milestone' | 'heartbeat'

export class Sound {
  private ctx: AudioContext | null = null
  private master: GainNode | null = null
  private drone: OscillatorNode | null = null
  enabled = false

  start() {
    if (this.ctx) return
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!AC) return
    this.ctx = new AC()
    this.master = this.ctx.createGain()
    this.master.gain.value = 0.18
    this.master.connect(this.ctx.destination)
    // a soft underwater drone
    const o = this.ctx.createOscillator(), g = this.ctx.createGain(), f = this.ctx.createBiquadFilter()
    o.type = 'sawtooth'; o.frequency.value = 55
    f.type = 'lowpass'; f.frequency.value = 220
    g.gain.value = 0.06
    o.connect(f).connect(g).connect(this.master)
    o.start()
    this.drone = o
  }
  setEnabled(on: boolean) {
    this.enabled = on
    if (on) this.start()
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(on ? 0.18 : 0, this.ctx.currentTime, 0.05)
  }
  play(cue: Cue) {
    if (!this.enabled || !this.ctx || !this.master) return
    const t = this.ctx.currentTime
    const tone = (freq: number, dur: number, type: OscillatorType = 'square', vol = 0.25, at = 0, slide = 0) => {
      const o = this.ctx!.createOscillator(), g = this.ctx!.createGain()
      o.type = type
      o.frequency.setValueAtTime(freq, t + at)
      if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, freq + slide), t + at + dur)
      g.gain.setValueAtTime(0.0001, t + at)
      g.gain.exponentialRampToValueAtTime(vol, t + at + 0.01)
      g.gain.exponentialRampToValueAtTime(0.0001, t + at + dur)
      o.connect(g).connect(this.master!)
      o.start(t + at); o.stop(t + at + dur + 0.02)
    }
    if (cue === 'eat') tone(660, 0.06, 'square', 0.12)
    else if (cue === 'divide') { tone(392, 0.12); tone(523, 0.12, 'square', 0.25, 0.1); tone(784, 0.2, 'square', 0.25, 0.2) }
    else if (cue === 'hurt') tone(140, 0.2, 'sawtooth', 0.3, 0, -60)
    else if (cue === 'danger') { tone(90, 0.5, 'sawtooth', 0.3); tone(85, 0.5, 'sawtooth', 0.25, 0.25) }
    else if (cue === 'unlock') { tone(523, 0.1, 'triangle'); tone(659, 0.1, 'triangle', 0.25, 0.1); tone(1046, 0.3, 'triangle', 0.25, 0.2) }
    else if (cue === 'choose') tone(880, 0.05, 'square', 0.1)
    else if (cue === 'milestone') { tone(659, 0.12, 'triangle'); tone(880, 0.25, 'triangle', 0.25, 0.12) }
    else if (cue === 'heartbeat') { tone(60, 0.12, 'sine', 0.5); tone(52, 0.14, 'sine', 0.4, 0.22) }
    else if (cue === 'death') tone(220, 0.8, 'triangle', 0.3, 0, -150)
  }
  stop() { this.drone?.stop(); this.ctx?.close(); this.ctx = null; this.master = null; this.drone = null }
}
