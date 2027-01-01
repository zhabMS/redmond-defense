/** Tiny WebAudio synth for sound effects. No assets. */
export class Sfx {
  private ctx: AudioContext | null = null;
  muted = false;
  private last = new Map<string, number>();
  private ensure() {
    if (this.muted) return null;
    try {
      this.ctx ??= new (window.AudioContext || (window as any).webkitAudioContext)();
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      return this.ctx;
    } catch { return null; }
  }
  unlock() { this.ensure(); }
  private tone(freq: number, dur: number, type: OscillatorType, vol: number, slide = 0, delay = 0) {
    const c = this.ensure(); if (!c) return;
    const t = c.currentTime + delay;
    const o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(c.destination); o.start(t); o.stop(t + dur + 0.02);
  }
  private gate(name: string, ms: number) {
    const now = performance.now();
    if ((this.last.get(name) ?? 0) + ms > now) return false;
    this.last.set(name, now); return true;
  }
  play(name: string) {
    if (this.muted || !this.gate(name, name === 'shot' ? 70 : name === 'kill' ? 55 : 0)) return;
    switch (name) {
      case 'shot': this.tone(640, 0.06, 'square', 0.03, -300); break;
      case 'boom': this.tone(140, 0.22, 'sawtooth', 0.07, -90); break;
      case 'zap': this.tone(900, 0.1, 'sawtooth', 0.04, -600); break;
      case 'kill': this.tone(520, 0.08, 'triangle', 0.05, 380); break;
      case 'coin': this.tone(880, 0.07, 'square', 0.035); this.tone(1320, 0.09, 'square', 0.035, 0, 0.07); break;
      case 'build': this.tone(260, 0.09, 'triangle', 0.08, 200); this.tone(390, 0.12, 'triangle', 0.08, 0, 0.08); break;
      case 'upgrade': this.tone(400, 0.08, 'triangle', 0.07); this.tone(600, 0.08, 'triangle', 0.07, 0, 0.08); this.tone(800, 0.14, 'triangle', 0.07, 0, 0.16); break;
      case 'error': this.tone(170, 0.16, 'square', 0.05, -40); break;
      case 'leak': this.tone(220, 0.35, 'sawtooth', 0.09, -150); break;
      case 'wave': this.tone(330, 0.14, 'square', 0.05); this.tone(440, 0.14, 'square', 0.05, 0, 0.14); this.tone(660, 0.22, 'square', 0.05, 0, 0.28); break;
      case 'win': for (let i = 0; i < 5; i++) this.tone(440 * Math.pow(1.26, i), 0.2, 'triangle', 0.08, 0, i * 0.12); break;
      case 'lose': this.tone(300, 0.6, 'sawtooth', 0.09, -200); this.tone(200, 0.8, 'sawtooth', 0.09, -120, 0.3); break;
      case 'facility': this.tone(520, 0.1, 'sine', 0.08); this.tone(780, 0.2, 'sine', 0.08, 0, 0.1); break;
    }
  }
}
