// Shared audio helpers. Everything internal is mono, 48 kHz, signed 16-bit.

export const SAMPLE_RATE = 48000;
export const FRAME_MS = 20;
export const FRAME_SAMPLES = (SAMPLE_RATE * FRAME_MS) / 1000; // 960 samples per channel

const PRIME_SAMPLES = FRAME_SAMPLES * 2; // buffer 40 ms before a source starts playing
const MAX_SAMPLES = FRAME_SAMPLES * 10;  // cap at 200 ms; older audio is dropped (clock drift)

/**
 * A FIFO of mono samples from one source (one Discord speaker or one Matrix track),
 * with a tiny jitter buffer: playback starts once PRIME_SAMPLES have accumulated and
 * restarts the priming if the queue ever runs dry.
 */
export class SampleQueue {
  private chunks: Int16Array[] = [];
  private length = 0;
  private primed = false;
  ended = false;

  push(samples: Int16Array): void {
    this.chunks.push(samples);
    this.length += samples.length;
    while (this.length > MAX_SAMPLES && this.chunks.length > 1) {
      this.length -= this.chunks.shift()!.length;
    }
  }

  /** Exactly n samples (zero-padded if short), or null if this source has nothing to play. */
  pull(n: number): Int16Array | null {
    if (!this.primed) {
      if (this.length === 0) return null;
      if (this.length < PRIME_SAMPLES && !this.ended) return null;
      this.primed = true;
    }
    if (this.length === 0) {
      this.primed = false; // underrun: re-prime
      return null;
    }
    const out = new Int16Array(n);
    let filled = 0;
    while (filled < n && this.chunks.length > 0) {
      const head = this.chunks[0];
      const take = Math.min(head.length, n - filled);
      out.set(head.subarray(0, take), filled);
      filled += take;
      if (take === head.length) this.chunks.shift();
      else this.chunks[0] = head.subarray(take);
      this.length -= take;
    }
    return out;
  }

  /** Source has finished and everything has been played out. */
  get done(): boolean {
    return this.ended && this.length === 0;
  }
}

/** Sum n samples from every queue that has audio. Returns null if all are silent. Hard-clips. */
export function mix(queues: Iterable<SampleQueue>, n: number): Int16Array | null {
  let acc: Int32Array | null = null;
  for (const q of queues) {
    const s = q.pull(n);
    if (!s) continue;
    acc ??= new Int32Array(n);
    for (let i = 0; i < n; i++) acc[i] += s[i];
  }
  if (!acc) return null;
  const out = new Int16Array(n);
  for (let i = 0; i < n; i++) out[i] = Math.max(-32768, Math.min(32767, acc[i]));
  return out;
}

/** Run fn every `ms`, correcting for timer drift. Returns a stop function. */
export function every(ms: number, fn: () => void): () => void {
  let stopped = false;
  let next = performance.now() + ms;
  const tick = () => {
    if (stopped) return;
    try {
      fn();
    } catch (e) {
      console.error("tick error:", e);
    }
    next += ms;
    setTimeout(tick, Math.max(0, next - performance.now()));
  };
  setTimeout(tick, ms);
  return () => {
    stopped = true;
  };
}
