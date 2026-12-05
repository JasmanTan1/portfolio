// Adapted from drowned-heaven/tools/reader_music.js. Incoming scenes fade in only
// after decoding. Loops overlap the end of one buffer with the start of the next.
function bufferVoices(context, buffer, bus, start, cue) {
  const voices = [];
  const overlap = cue.loop ? Math.min(cue.loopCrossfadeSeconds, buffer.duration / 3) : 0;
  const span = buffer.duration - overlap;
  let next = start;

  function voice(at, first) {
    const source = context.createBufferSource();
    const gain = context.createGain();
    source.buffer = buffer;
    source.loop = cue.loop && overlap === 0;
    source.connect(gain).connect(bus);
    gain.gain.setValueAtTime(first || !overlap ? 1 : 0, at);
    if (overlap) {
      if (!first) gain.gain.linearRampToValueAtTime(1, at + overlap);
      gain.gain.setValueAtTime(1, at + span);
      gain.gain.linearRampToValueAtTime(0, at + buffer.duration);
    }
    source.start(at);
    voices.push({ source, gain, end: source.loop ? Infinity : at + buffer.duration });
  }

  return {
    schedule(until) {
      while (next < until + 1) {
        voice(next, next === start);
        next = overlap ? next + span : Infinity;
      }
      while (voices.length && voices[0].end < context.currentTime) {
        const ended = voices.shift();
        ended.source.disconnect();
        ended.gain.disconnect();
      }
    },
    stop() {
      for (const { source, gain } of voices) {
        source.stop();
        source.disconnect();
        gain.disconnect();
      }
      voices.length = 0;
    },
  };
}

export function createSceneMusic(book, assetUrl, onError) {
  let context;
  let master;
  let active = false;
  let current = null;
  let timer;
  const loads = new Map();
  const tracks = new Map();
  const requests = new AbortController();
  const duration = book.music.sceneCrossfadeSeconds;

  function tick() {
    if (!context) return;
    const now = context.currentTime;
    for (const [id, track] of tracks) {
      if (!track.to && now >= track.changed + duration) {
        track.stop();
        track.bus.disconnect();
        tracks.delete(id);
      } else track.schedule(now + .22);
    }
  }

  function fade(track, target, now) {
    const progress = duration ? Math.min(1, (now - track.changed) / duration) : 1;
    track.from += (track.to - track.from) * progress;
    track.to = target;
    track.changed = now;
    track.bus.gain.cancelScheduledValues(now);
    track.bus.gain.setValueAtTime(track.from, now);
    track.bus.gain.linearRampToValueAtTime(target, now + duration);
  }

  function crossfade(id, buffer) {
    if (!context || !master || !active || id !== current) return;
    const now = context.currentTime;
    if (id && buffer && !tracks.has(id)) {
      const bus = context.createGain();
      bus.gain.value = 0;
      bus.connect(master);
      const playback = bufferVoices(context, buffer, bus, now + .05, book.music.cues[id]);
      tracks.set(id, { bus, ...playback, from: 0, to: 0, changed: now });
      playback.schedule(now + .22);
    }
    for (const [name, track] of tracks) {
      const target = name === id ? 1 : 0;
      if (track.to !== target) fade(track, target, now);
    }
  }

  function setCue(id) {
    if (!active || !context || id === current) return;
    current = id;
    if (!id || tracks.has(id)) {
      crossfade(id);
      return;
    }
    const audio = context;
    const cue = book.music.cues[id];
    if (!cue) return;
    let load = loads.get(cue.assetId);
    if (!load) {
      load = fetch(assetUrl(cue.assetId), { signal: requests.signal }).then((response) => {
        if (!response.ok) throw new Error('Scene music could not be loaded.');
        return response.arrayBuffer();
      }).then((bytes) => audio.decodeAudioData(bytes));
      loads.set(cue.assetId, load);
    }
    void load.then((buffer) => crossfade(id, buffer), () => {
      loads.delete(cue.assetId);
      if (current === id) {
        current = null;
        crossfade(null);
        if (active) onError();
      }
    });
  }

  function visibility() {
    clearInterval(timer);
    if (!context) return;
    if (active && !document.hidden) {
      void context.resume().catch(() => {});
      tick();
      timer = setInterval(tick, 90);
    } else void context.suspend().catch(() => {});
  }

  function stop() {
    active = false;
    current = null;
    for (const track of tracks.values()) {
      track.stop();
      track.bus.disconnect();
    }
    tracks.clear();
    visibility();
  }

  function setVolume(volume) {
    if (context && master) master.gain.setTargetAtTime(volume / 100, context.currentTime, .04);
  }

  document.addEventListener('visibilitychange', visibility);
  return {
    start(volume, cue) {
      const Audio = window.AudioContext ?? window.webkitAudioContext;
      if (!Audio) return false;
      try {
        if (!context) {
          context = new Audio();
          master = context.createGain();
          master.gain.value = volume / 100;
          master.connect(context.destination);
        }
      } catch { return false; }
      active = true;
      setVolume(volume);
      visibility();
      setCue(cue);
      return true;
    },
    stop, setCue, setVolume,
    dispose() {
      document.removeEventListener('visibilitychange', visibility);
      requests.abort();
      stop();
      loads.clear();
      master?.disconnect();
      void context?.close().catch(() => {});
    },
  };
}
