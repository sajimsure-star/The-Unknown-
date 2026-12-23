/**
 * Lightweight Web Audio synthesizer for subtle haunted corridor ambience
 * and a brief iron/wood door creak when opening a door.
 * Runs entirely in the browser with no external audio files.
 */

class HorrorAudioEngine {
  private ctx: AudioContext | null = null;
  private droneGain: GainNode | null = null;
  private droneNodes: OscillatorNode[] = [];
  private isAmbientRunning = false;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public startAmbient(): void {
    const ctx = this.ensureContext();
    if (!ctx || this.isAmbientRunning) return;

    const master = ctx.createGain();
    master.gain.setValueAtTime(0.0001, ctx.currentTime);
    master.gain.exponentialRampToValueAtTime(0.08, ctx.currentTime + 1.8);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(140, ctx.currentTime);

    const osc1 = ctx.createOscillator();
    osc1.type = 'sawtooth';
    osc1.frequency.setValueAtTime(41.2, ctx.currentTime);

    const osc2 = ctx.createOscillator();
    osc2.type = 'triangle';
    osc2.frequency.setValueAtTime(44.1, ctx.currentTime);

    const osc3 = ctx.createOscillator();
    osc3.type = 'sine';
    osc3.frequency.setValueAtTime(82.4, ctx.currentTime);

    osc1.connect(filter);
    osc2.connect(filter);
    osc3.connect(filter);
    filter.connect(master);
    master.connect(ctx.destination);

    osc1.start();
    osc2.start();
    osc3.start();

    this.droneGain = master;
    this.droneNodes = [osc1, osc2, osc3];
    this.isAmbientRunning = true;
  }

  public stopAmbient(): void {
    if (!this.ctx || !this.droneGain || !this.isAmbientRunning) return;
    const now = this.ctx.currentTime;
    const gain = this.droneGain;
    const nodes = this.droneNodes;

    gain.gain.cancelScheduledValues(now);
    gain.gain.setValueAtTime(Math.max(gain.gain.value, 0.0001), now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.45);

    this.droneGain = null;
    this.droneNodes = [];
    this.isAmbientRunning = false;

    window.setTimeout(() => {
      nodes.forEach((node) => {
        try {
          node.stop();
          node.disconnect();
        } catch {
          // already stopped
        }
      });
      gain.disconnect();
    }, 520);
  }

  public playDoorOpenEffect(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;

    // Deep sub-bass thud
    const subOsc = ctx.createOscillator();
    const subGain = ctx.createGain();
    subOsc.type = 'sine';
    subOsc.frequency.setValueAtTime(92, now);
    subOsc.frequency.exponentialRampToValueAtTime(28, now + 0.55);
    subGain.gain.setValueAtTime(0.28, now);
    subGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.65);
    subOsc.connect(subGain);
    subGain.connect(ctx.destination);
    subOsc.start(now);
    subOsc.stop(now + 0.7);

    // Metallic eerie hinge creak
    const creakOsc = ctx.createOscillator();
    const creakFilter = ctx.createBiquadFilter();
    const creakGain = ctx.createGain();
    creakOsc.type = 'sawtooth';
    creakOsc.frequency.setValueAtTime(175, now + 0.03);
    creakOsc.frequency.linearRampToValueAtTime(235, now + 0.28);
    creakOsc.frequency.linearRampToValueAtTime(140, now + 0.62);

    creakFilter.type = 'bandpass';
    creakFilter.frequency.setValueAtTime(520, now);
    creakFilter.Q.setValueAtTime(9, now);

    creakGain.gain.setValueAtTime(0.0001, now);
    creakGain.gain.linearRampToValueAtTime(0.06, now + 0.09);
    creakGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.64);

    creakOsc.connect(creakFilter);
    creakFilter.connect(creakGain);
    creakGain.connect(ctx.destination);
    creakOsc.start(now);
    creakOsc.stop(now + 0.68);
  }
}

export const horrorAudio = new HorrorAudioEngine();
