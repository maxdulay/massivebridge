"use strict";
// Shared audio helpers. Everything internal is mono, 48 kHz, signed 16-bit.
Object.defineProperty(exports, "__esModule", { value: true });
exports.SampleQueue = exports.FRAME_SAMPLES = exports.FRAME_MS = exports.SAMPLE_RATE = void 0;
exports.mix = mix;
exports.every = every;
exports.SAMPLE_RATE = 48000;
exports.FRAME_MS = 20;
exports.FRAME_SAMPLES = (exports.SAMPLE_RATE * exports.FRAME_MS) / 1000; // 960 samples per channel
var PRIME_SAMPLES = exports.FRAME_SAMPLES * 2; // buffer 40 ms before a source starts playing
var MAX_SAMPLES = exports.FRAME_SAMPLES * 10; // cap at 200 ms; older audio is dropped (clock drift)
/**
 * A FIFO of mono samples from one source (one Discord speaker or one Matrix track),
 * with a tiny jitter buffer: playback starts once PRIME_SAMPLES have accumulated and
 * restarts the priming if the queue ever runs dry.
 */
var SampleQueue = /** @class */ (function () {
    function SampleQueue() {
        this.chunks = [];
        this.length = 0;
        this.primed = false;
        this.ended = false;
    }
    SampleQueue.prototype.push = function (samples) {
        this.chunks.push(samples);
        this.length += samples.length;
        while (this.length > MAX_SAMPLES && this.chunks.length > 1) {
            this.length -= this.chunks.shift().length;
        }
    };
    /** Exactly n samples (zero-padded if short), or null if this source has nothing to play. */
    SampleQueue.prototype.pull = function (n) {
        if (!this.primed) {
            if (this.length === 0)
                return null;
            if (this.length < PRIME_SAMPLES && !this.ended)
                return null;
            this.primed = true;
        }
        if (this.length === 0) {
            this.primed = false; // underrun: re-prime
            return null;
        }
        var out = new Int16Array(n);
        var filled = 0;
        while (filled < n && this.chunks.length > 0) {
            var head = this.chunks[0];
            var take = Math.min(head.length, n - filled);
            out.set(head.subarray(0, take), filled);
            filled += take;
            if (take === head.length)
                this.chunks.shift();
            else
                this.chunks[0] = head.subarray(take);
            this.length -= take;
        }
        return out;
    };
    Object.defineProperty(SampleQueue.prototype, "done", {
        /** Source has finished and everything has been played out. */
        get: function () {
            return this.ended && this.length === 0;
        },
        enumerable: false,
        configurable: true
    });
    return SampleQueue;
}());
exports.SampleQueue = SampleQueue;
/** Sum n samples from every queue that has audio. Returns null if all are silent. Hard-clips. */
function mix(queues, n) {
    var acc = null;
    for (var _i = 0, queues_1 = queues; _i < queues_1.length; _i++) {
        var q = queues_1[_i];
        var s = q.pull(n);
        if (!s)
            continue;
        acc !== null && acc !== void 0 ? acc : (acc = new Int32Array(n));
        for (var i = 0; i < n; i++)
            acc[i] += s[i];
    }
    if (!acc)
        return null;
    var out = new Int16Array(n);
    for (var i = 0; i < n; i++)
        out[i] = Math.max(-32768, Math.min(32767, acc[i]));
    return out;
}
/** Run fn every `ms`, correcting for timer drift. Returns a stop function. */
function every(ms, fn) {
    var stopped = false;
    var next = performance.now() + ms;
    var tick = function () {
        if (stopped)
            return;
        try {
            fn();
        }
        catch (e) {
            console.error("tick error:", e);
        }
        next += ms;
        setTimeout(tick, Math.max(0, next - performance.now()));
    };
    setTimeout(tick, ms);
    return function () {
        stopped = true;
    };
}
