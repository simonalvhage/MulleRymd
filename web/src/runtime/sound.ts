/** Ersätter BASS-xtran med Web Audio. */
import { speed } from './speed';
import { F, LL, Native, PL, PList, S, Val, num, str, toInt } from './values';

export type Info = [number, number, number]; // sekunder, frekvens, kanaler
export const audio = {
  ctx: null as AudioContext | null, master: null as GainNode | null, base: 'assets/sound/', files: new Map<string, string>(), info: {} as Record<string, Info>, cache: new Map<string, Promise<AudioBuffer | null>>(), buf: new Map<string, AudioBuffer>(),
  init() { if (!this.ctx) { this.ctx = new AudioContext(); this.master = this.ctx.createGain(); this.master.connect(this.ctx.destination); } return this.ctx; },
  key(path: string) { return path.split(/[\\/:]/).pop()!.toLowerCase(); },
  url(k: string) { return this.base + encodeURIComponent(this.files.get(k) ?? k); },
  load(k: string, u?: string): Promise<AudioBuffer | null> {
    const url = u ?? this.url(k);
    let p = this.cache.get(k); if (p) { this.cache.delete(k); this.cache.set(k, p); return p; }
    p = fetch(url).then(r => { if (!r.ok) throw new Error(String(r.status)); return r.arrayBuffer(); }).then(b => this.init().decodeAudioData(b)).then(b => { this.buf.set(k, b); return b; }, e => { console.warn('Ljud saknas:', k, e); return null; });
    this.cache.set(k, p);
    if (this.cache.size > 60) { const o = this.cache.keys().next().value!; this.cache.delete(o); this.buf.delete(o); }
    return p;
  },
};

class Channel {
  gain: GainNode; pan: StereoPannerNode; src: AudioBufferSourceNode | null = null; state: 'idle' | 'loading' | 'playing' | 'stopped' | 'done' = 'idle';
  loop = false; freq: number; vol = 100; panV = 0; startAt = 0; offset = 0; len: number; sr: number; ch: number; token = 0; buffer: AudioBuffer | null = null;
  constructor(readonly key: string, readonly url?: string) {
    const c = audio.init(); this.gain = c.createGain(); this.pan = c.createStereoPanner(); this.gain.connect(this.pan).connect(audio.master!);
    const i = audio.info[key] ?? [1, 44100, 1]; [this.len, this.sr, this.ch] = i; this.freq = this.sr; void audio.load(key, url);
  }
  get rate() { return Math.max(0.05, this.freq / this.sr) * speed.factor; }
  play(loop: boolean, from = 0) {
    this.halt(); this.loop = loop; this.state = 'loading'; const t = ++this.token, c = audio.ctx!; this.startAt = c.currentTime; this.offset = from;
    const go = (b: AudioBuffer | null) => {
      if (t !== this.token) return; if (!b) { this.state = 'done'; return; }
      this.buffer = b; const s = c.createBufferSource(); s.buffer = b; s.loop = this.loop; s.playbackRate.value = this.rate; s.connect(this.gain); s.start(0, from); this.src = s; this.state = 'playing'; this.startAt = c.currentTime; this.offset = from;
      s.onended = () => { if (this.src === s) { this.src = null; this.state = 'done'; } };
    };
    const b = audio.buf.get(this.key); if (b) go(b); else audio.load(this.key, this.url).then(go);
  }
  halt() { this.token++; const s = this.src; this.src = null; if (s) { s.onended = null; try { s.stop(); } catch { /* redan stoppad */ } s.disconnect(); } }
  stop() { this.halt(); this.state = 'stopped'; }
  free() { this.stop(); this.gain.disconnect(); this.pan.disconnect(); }
  get pos() { if (this.state !== 'playing') return this.state === 'done' ? this.len : this.offset; const p = this.offset + (audio.ctx!.currentTime - this.startAt) * this.rate; return this.loop ? p % Math.max(this.len, .01) : Math.min(p, this.len); }
  setVol(v: number, ms = 0) { this.vol = v; const g = this.gain.gain, t = audio.ctx!.currentTime; g.cancelScheduledValues(t); if (ms) { g.setValueAtTime(g.value, t); g.linearRampToValueAtTime(v / 100, t + ms / 1000); } else g.value = v / 100; }
  setFreq(f: number) { if (f <= 0) return; if (this.state === 'playing') { this.offset = this.pos; this.startAt = audio.ctx!.currentTime; } this.freq = f; if (this.src) this.src.playbackRate.value = this.rate; }
  setPan(p: number) { this.panV = p; this.pan.pan.value = Math.max(-1, Math.min(1, p / 100)); }
  /** Toppnivå 0–128 per kanal runt aktuell position (styr munrörelserna). */
  level(): number[] {
    const b = this.buffer; if (this.state !== 'playing' || !b) return [0, 0];
    const at = Math.floor(this.pos * b.sampleRate), n = Math.floor(b.sampleRate * .02), one = (c: number) => { const d = b.getChannelData(c); let m = 0; for (let i = at; i < Math.min(at + n, d.length); i += 4) { const v = Math.abs(d[i]); if (v > m) m = v; } return Math.min(128, Math.round(m * 128 * this.vol / 100)); };
    const l = one(0); return [l, b.numberOfChannels > 1 ? one(1) : l];
  }
}

let nextId = 1; const chans = new Map<number, Channel>(), samples = new Map<number, string>();
export const soundState = () => [...chans].map(([id, c]) => ({ id, key: c.key, state: c.state, pos: c.pos, len: c.len, vol: c.vol, loop: c.loop }));
export const stopAllSounds = () => { for (const c of chans.values()) c.free(); chans.clear(); };
export function openChannel(name: string, url?: string) { const k = audio.key(name), id = nextId++, c = new Channel(k, url); chans.set(id, c); return { id, c }; }

export class Bass extends Native {
  readonly ilk = 'instance'; private err = 0;
  call(n: string, a: Val[]): Val {
    const c = () => chans.get(toInt(a[0]));
    switch (n) {
      case 'new': return this; case 'xaregister': return 1;
      case 'xabass_getdevicedescription': return toInt(a[0]) === 0 ? 'Web Audio' : 0;
      case 'xabass_init': audio.init(); return 1;
      case 'xabass_free': stopAllSounds(); return 1;
      case 'xabass_errorgetcode': return this.err;
      case 'xabass_streamcreatefile': { const k = audio.key(str(a[1])); if (!audio.files.has(k)) { this.err = 2; return 0; } this.err = 0; return openChannel(k).id; }
      case 'xabass_channelgetinfo': { const x = c(); return x ? PL([S('Flags'), 0, S('chans'), x.ch, S('freq'), x.sr]) : 0; }
      case 'xabass_streamgetlength': { const x = c(); return x ? Math.round(x.len * x.sr) * x.ch * 2 : 0; }
      case 'xabass_channelbytes2seconds': { const x = c(); return x ? F(num(a[1]) / (x.sr * x.ch * 2)) : F(0); }
      case 'xabass_streamplay': { const x = c(); if (!x) return 0; x.play((toInt(a[2]) & 4) !== 0); return 1; }
      case 'xabass_channelstop': c()?.stop(); return 1;
      case 'xabass_channelresume': { const x = c(); if (!x) return 0; x.play(x.loop, x.state === 'done' ? 0 : x.offset); return 1; }
      case 'xabass_streamfree': c()?.free(); chans.delete(toInt(a[0])); return 1;
      case 'xabass_channelsetattributes': { const x = c(); if (!x) return 0; if (num(a[1]) !== -1) x.setFreq(num(a[1])); if (num(a[2]) !== -1) x.setVol(num(a[2])); if (num(a[3]) !== -101) x.setPan(num(a[3])); return 1; }
      case 'xabass_channelslideattributes': { const x = c(); if (!x) return 0; if (num(a[2]) !== -1) x.setVol(num(a[2]), num(a[4])); return 1; }
      case 'xabass_channelisactive': { const x = c(); return x && (x.state === 'playing' || x.state === 'loading') ? 1 : 0; }
      case 'xabass_channelgetlevel': { const x = c(); return x ? LL(x.level()) : 0; }
      case 'xabass_channelgetposition': { const x = c(); return x ? Math.round(x.pos * x.sr) * x.ch * 2 : 0; }
      case 'xabass_channelsetposition': { const x = c(); if (!x) return 0; const s = num(a[1]) / (x.sr * x.ch * 2); if (x.state === 'playing') x.play(x.loop, s); else x.offset = s; return 1; }
      case 'xabass_sampleload': { const k = audio.key(str(a[1])); if (!audio.files.has(k)) return 0; const id = nextId++; samples.set(id, k); void audio.load(k); return id; }
      case 'xabass_samplegetinfo': { const i = audio.info[samples.get(toInt(a[0])) ?? ''] ?? [1, 44100, 1]; return PL([S('Flags'), i[2] === 1 ? 2 : 0, S('freq'), i[1], S('length'), Math.round(i[0] * i[1]) * i[2] * 2]); }
      case 'xabass_sampleplayex': case 'xabass_sampleplay3dex': { const k = samples.get(toInt(a[0])); if (!k) return 0; const { id, c: x } = openChannel(k); const o = n.endsWith('3dex') ? [a[5], a[6], 0, a[7]] : [a[2], a[3], a[4], a[5]]; if (num(o[0]) > 0) x.setFreq(num(o[0])); x.setVol(num(o[1])); x.setPan(num(o[2])); x.play(num(o[3]) !== 0); return id; }
      case 'xabass_channelsetfx': return nextId++; case 'xabass_fxgetparameters': return new PList();
      case 'xabass_channelremovefx': case 'xabass_fxsetparameters': case 'xabass_set3dposition': case 'xabass_apply3d': return 1;
    }
    return super.call(n, a);
  }
}
