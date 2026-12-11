const tracks = {
  start: { file: "fanfare-depart.mp3", gain: .82 },
  ambient: { file: "ambiance-aventure.mp3", gain: .58 },
  finish: { file: "fanfare-fin.mp3", gain: .82 },
};

export function createArenaAudio() {
  let context;
  let buffers;
  let voice;
  let phase;
  let cue;
  let ambientOffset = 0;
  let enabled = false;

  function stop() {
    if (!voice) return;
    const { name, source, gain, startedAt } = voice;
    voice = null;
    const now = context.currentTime;
    if (name === "ambient") ambientOffset = (ambientOffset + now - startedAt) % source.buffer.duration;
    gain.gain.cancelScheduledValues(now);
    gain.gain.setTargetAtTime(0, now, .018);
    source.stop(now + .08);
  }

  function play(name) {
    const source = context.createBufferSource();
    const gain = context.createGain();
    const startedAt = context.currentTime;
    source.buffer = buffers[name];
    source.loop = name === "ambient";
    source.connect(gain);
    gain.connect(context.destination);
    gain.gain.setValueAtTime(0, startedAt);
    gain.gain.linearRampToValueAtTime(tracks[name].gain, startedAt + .055);
    voice = { name, source, gain, startedAt };
    source.onended = () => {
      source.disconnect();
      gain.disconnect();
      if (voice?.source !== source) return;
      voice = null;
      sync();
    };
    source.start(startedAt, source.loop ? ambientOffset : 0);
  }

  function sync() {
    if (!enabled || !buffers || voice) return;
    if (cue) {
      const next = cue;
      cue = null;
      play(next);
    } else if (phase === "active") {
      play("ambient");
    }
  }

  function disable() {
    enabled = false;
    cue = null;
    stop();
  }

  return {
    get enabled() { return enabled; },
    async enable() {
      const Audio = globalThis.AudioContext || globalThis.webkitAudioContext;
      if (!Audio) throw new Error("Le son est indisponible sur ce navigateur.");
      context ??= new Audio();
      enabled = true;
      try {
        const load = buffers ?? Promise.all(Object.entries(tracks).map(async ([name, track]) => {
          const response = await fetch(new URL(track.file, import.meta.url));
          if (!response.ok) throw new Error("La piste audio est indisponible.");
          return [name, await context.decodeAudioData(await response.arrayBuffer())];
        })).then(Object.fromEntries);
        const [, loaded] = await Promise.all([context.resume(), load]);
        buffers = loaded;
        sync();
      } catch (error) {
        disable();
        throw error;
      }
    },
    disable,
    update(next) {
      if (next === phase) return;
      const previous = phase;
      phase = next;
      stop();
      cue = null;
      if (next === "ready" || !next || (next === "active" && previous !== "paused")) ambientOffset = 0;
      if (enabled && next === "active" && (previous === "ready" || previous === "finished")) cue = "start";
      if (enabled && next === "finished" && (previous === "active" || previous === "paused")) cue = "finish";
      sync();
    },
  };
}
