// Ember Wardens: every sound is synthesized with WebAudio — no audio files.
// Short blips for selecting and moving, a noise burst for a hit, a chime for a
// heal, and a small arpeggio when the garden is won or lost.
export function createAudio() {
  let context = null;
  let muted = false;

  function ensure() {
    if (!context) {
      try {
        const AudioContext = window.AudioContext ?? window.webkitAudioContext;
        context = new AudioContext();
      } catch {
        context = null;
      }
    }
    if (context && context.state === 'suspended') context.resume().catch(() => {});
    return context;
  }

  function tone(freq, dur, type, gain, when = 0) {
    const ac = ensure();
    if (!ac || muted) return;
    const osc = ac.createOscillator();
    const amp = ac.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    const t = ac.currentTime + when;
    amp.gain.setValueAtTime(gain, t);
    amp.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(amp);
    amp.connect(ac.destination);
    osc.start(t);
    osc.stop(t + dur);
  }

  function noise(dur, gain, when = 0) {
    const ac = ensure();
    if (!ac || muted) return;
    const len = Math.floor(ac.sampleRate * dur);
    const buffer = ac.createBuffer(1, len, ac.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ac.createBufferSource();
    src.buffer = buffer;
    const amp = ac.createGain();
    amp.gain.value = gain;
    src.connect(amp);
    amp.connect(ac.destination);
    src.start(ac.currentTime + when);
  }

  return {
    get muted() {
      return muted;
    },
    toggleMute() {
      muted = !muted;
      return muted;
    },
    unlock() {
      ensure();
    },
    select() {
      tone(660, 0.07, 'sine', 0.12);
    },
    move() {
      tone(330, 0.06, 'triangle', 0.12);
      tone(440, 0.06, 'triangle', 0.1, 0.06);
    },
    attack() {
      noise(0.12, 0.25);
      tone(180, 0.12, 'sawtooth', 0.15);
    },
    magic() {
      tone(880, 0.18, 'sine', 0.14);
      tone(1320, 0.22, 'sine', 0.1, 0.08);
    },
    miss() {
      tone(220, 0.15, 'sine', 0.1);
      tone(160, 0.2, 'sine', 0.08, 0.08);
    },
    heal() {
      tone(523, 0.15, 'sine', 0.12);
      tone(784, 0.2, 'sine', 0.1, 0.09);
    },
    kill() {
      noise(0.2, 0.2);
      tone(110, 0.25, 'sawtooth', 0.14);
    },
    win() {
      [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.3, 'sine', 0.14, i * 0.12));
    },
    lose() {
      [392, 330, 262, 196].forEach((f, i) => tone(f, 0.35, 'sine', 0.12, i * 0.14));
    },
  };
}
