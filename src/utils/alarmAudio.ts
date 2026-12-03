let activeCtx: AudioContext | null = null;
let loopTimer: number | null = null;

function playChimeBurst(ctx: AudioContext) {
  const now = ctx.currentTime;
  const notes = [659.25, 880, 1046.5]; // E5 -> A5 -> C6 gentle alarm chime
  notes.forEach((freq, idx) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now + idx * 0.14);

    gain.gain.setValueAtTime(0.0001, now + idx * 0.14);
    gain.gain.exponentialRampToValueAtTime(0.16, now + idx * 0.14 + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.14 + 0.45);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now + idx * 0.14);
    osc.stop(now + idx * 0.14 + 0.48);
  });
}

export function startAlarmChime(): void {
  stopAlarmChime();
  if (typeof window === 'undefined') return;
  const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return;

  try {
    activeCtx = new AudioCtx();
    if (activeCtx.state === 'suspended') {
      void activeCtx.resume();
    }
    playChimeBurst(activeCtx);
    loopTimer = window.setInterval(() => {
      if (activeCtx && activeCtx.state === 'running') {
        playChimeBurst(activeCtx);
      }
    }, 2600);
  } catch {
    // Autoplay may be blocked before user interaction; visual alarm modal remains active
  }
}

export function stopAlarmChime(): void {
  if (loopTimer !== null) {
    window.clearInterval(loopTimer);
    loopTimer = null;
  }
  if (activeCtx) {
    try {
      void activeCtx.close();
    } catch {
      // ignore close errors
    }
    activeCtx = null;
  }
}
