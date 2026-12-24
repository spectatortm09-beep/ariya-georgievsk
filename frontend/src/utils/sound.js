let sharedAudioCtx = null;

function getAudioContext() {
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) return null;
  if (!sharedAudioCtx) {
    sharedAudioCtx = new AudioCtx();
  }
  return sharedAudioCtx;
}

export async function unlockAudio() {
  const ctx = getAudioContext();
  if (!ctx) return false;
  if (ctx.state === 'suspended') {
    await ctx.resume();
  }
  return ctx.state === 'running';
}

export function playOrderBell() {
  const ctx = getAudioContext();
  if (!ctx || ctx.state !== 'running') return;

  const now = ctx.currentTime;
  // Мягкий двойной колокольчик (E6 -> B5 -> E6), без внешних файлов
  const notes = [
    { freq: 1046.5, start: 0, duration: 0.45, gain: 0.16 },
    { freq: 1318.5, start: 0.16, duration: 0.65, gain: 0.18 },
    { freq: 1568.0, start: 0.34, duration: 0.75, gain: 0.12 },
  ];

  notes.forEach(({ freq, start, duration, gain }) => {
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now + start);

    env.gain.setValueAtTime(0.0001, now + start);
    env.gain.exponentialRampToValueAtTime(gain, now + start + 0.02);
    env.gain.exponentialRampToValueAtTime(0.0001, now + start + duration);

    osc.connect(env);
    env.connect(ctx.destination);
    osc.start(now + start);
    osc.stop(now + start + duration + 0.02);
  });
}
