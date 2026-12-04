// Every sound is synthesised at runtime: a taiko for fronts, wooden clappers
// (hyōshigi) for UI clicks, a plucked string for news, a seal thud for battle
// results. No audio files, so nothing to license and nothing to download.

export type Sound = 'click' | 'taiko' | 'pluck' | 'warn' | 'stamp' | 'bomb' | 'build' | 'launch' | 'deny' | 'capture';

const MUTE_KEY = 'hf-muted';

class Sfx {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private last = new Map<Sound, number>();
  muted = readMuted();

  private ensure(): AudioContext | null {
    if (this.ctx) return this.ctx;
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    this.ctx = new Ctor();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.5;
    this.master.connect(this.ctx.destination);
    const len = this.ctx.sampleRate;
    this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = this.noise.getChannelData(0);
    let seed = 1;
    for (let i = 0; i < len; i++) {
      seed = (seed * 16807) % 2147483647;
      data[i] = (seed / 2147483647) * 2 - 1;
    }
    return this.ctx;
  }

  unlock() {
    const ctx = this.ensure();
    if (ctx?.state === 'suspended') void ctx.resume();
  }

  setMuted(m: boolean) {
    this.muted = m;
    try {
      localStorage.setItem(MUTE_KEY, m ? '1' : '0');
    } catch {
      // Storage can be unavailable in private windows; muting still works for the session.
    }
  }

  play(sound: Sound, volume = 1) {
    if (this.muted) return;
    const ctx = this.ensure();
    if (!ctx || !this.master || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    // Rate-limit so a burst of events does not turn into noise.
    const prev = this.last.get(sound) ?? 0;
    if (now - prev < 0.06) return;
    this.last.set(sound, now);
    switch (sound) {
      case 'click':
        this.clapper(now, volume * 0.5);
        break;
      case 'taiko':
        this.drum(now, volume);
        break;
      case 'pluck':
        this.string(now, 392, volume * 0.5);
        this.string(now + 0.09, 523.25, volume * 0.35);
        break;
      case 'warn':
        this.string(now, 466.16, volume * 0.5);
        this.string(now + 0.14, 349.23, volume * 0.5);
        break;
      case 'stamp':
        this.drum(now, volume * 0.6, 55);
        this.noiseBurst(now, 0.08, 900, volume * 0.4);
        break;
      case 'bomb':
        this.noiseBurst(now, 0.9, 300, volume * 0.8);
        this.drum(now, volume * 0.8, 45);
        break;
      case 'launch':
        // A war cry of drums: two quick taiko strikes and a rushing sweep.
        this.drum(now, volume * 0.9, 80);
        this.drum(now + 0.12, volume * 0.7, 62);
        this.sweep(now, volume * 0.35);
        break;
      case 'deny':
        this.drum(now, volume * 0.3, 140);
        break;
      case 'capture':
        this.clapper(now, volume * 0.18);
        break;
      case 'build':
        this.clapper(now, volume * 0.4);
        this.clapper(now + 0.11, volume * 0.3);
        break;
    }
  }

  private drum(t: number, v: number, base = 70) {
    const ctx = this.ctx!;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.frequency.setValueAtTime(base * 1.8, t);
    osc.frequency.exponentialRampToValueAtTime(base, t + 0.12);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.9 * v, t + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.6);
    osc.connect(gain).connect(this.master!);
    osc.start(t);
    osc.stop(t + 0.65);
    this.noiseBurst(t, 0.05, 1200, v * 0.25);
  }

  private sweep(t: number, v: number) {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = 2;
    filter.frequency.setValueAtTime(400, t);
    filter.frequency.exponentialRampToValueAtTime(2400, t + 0.35);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(v, t + 0.08);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.45);
    src.connect(filter).connect(gain).connect(this.master!);
    src.start(t, 0.1);
    src.stop(t + 0.5);
  }

  private clapper(t: number, v: number) {
    this.noiseBurst(t, 0.035, 2200, v, 6);
  }

  private noiseBurst(t: number, dur: number, freq: number, v: number, q = 1) {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = freq;
    filter.Q.value = q;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(v, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(filter).connect(gain).connect(this.master!);
    src.start(t, Math.random() * 0.5);
    src.stop(t + dur + 0.02);
  }

  private string(t: number, freq: number, v: number) {
    const ctx = this.ctx!;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(v, t + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 1.1);
    gain.connect(this.master!);
    for (const [mult, amp] of [
      [1, 1],
      [2, 0.35],
      [3, 0.15],
    ]) {
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.value = freq * mult;
      const g = ctx.createGain();
      g.gain.value = amp;
      osc.connect(g).connect(gain);
      osc.start(t);
      osc.stop(t + 1.15);
    }
  }
}

function readMuted(): boolean {
  try {
    return localStorage.getItem(MUTE_KEY) === '1';
  } catch {
    return false;
  }
}

export const sfx = new Sfx();

/** A short buzz on phones that support it; silent elsewhere. */
export function haptic(ms: number) {
  if (sfx.muted) return;
  try {
    navigator.vibrate?.(ms);
  } catch {
    // Some browsers throw when vibration is blocked; feedback is optional.
  }
}
