(() => {
  'use strict';
  const data = window.mixData;
  if (!data) return;
  const el = id => document.getElementById(id);
  const audio = el('audio'), button = el('play'), seek = el('seek');
  const wave = el('wave'), scope = el('pulse'), face = el('sleeve-motion'), heart = el('wrangled-heart');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const stops = data.beatCs;
  let frame = 0, pendingSeek = null, lastSecond = -1, lastWave = -1;
  const style = getComputedStyle(document.documentElement);
  const color = key => style.getPropertyValue('--' + key).trim();
  const ink = color('ink'), orange = color('accent'), grid = color('grid'), green = color('scope');
  function fit(canvas) {
    const ratio = Math.min(devicePixelRatio || 1, 2);
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (canvas.width !== Math.round(w * ratio) || canvas.height !== Math.round(h * ratio)) {
      canvas.width = Math.round(w * ratio); canvas.height = Math.round(h * ratio);
    }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, w, h);
    return {ctx, w, h};
  }
  function previousBeat(t) {
    let lo = 0, hi = stops.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (stops[mid] <= t * 100) lo = mid + 1; else hi = mid;
    }
    return lo - 1;
  }
  function drawWave(t) {
    const {ctx,w,h} = fit(wave);
    const n = Math.min(data.wave.length, Math.max(1, Math.floor(w / 3.5)));
    const cursor = w * t / data.duration;
    for (let i = 0; i < n; i++) {
      const level = data.wave[Math.floor(i * data.wave.length / n)];
      const bar = 3 + level * (h - 8);
      ctx.fillStyle = i * w / n < cursor ? orange : ink;
      ctx.fillRect(i * w / n, (h - bar) / 2, Math.max(1, w / n - 1.1), bar);
    }
    ctx.fillStyle = orange;
    ctx.fillRect(Math.max(0,Math.min(w-2,cursor)),0,2,h);
  }
  function drawPulse(t, moving) {
    const {ctx,w,h} = fit(scope);
    const mid = h * .56, span = 2.2;
    ctx.strokeStyle = grid; ctx.lineWidth = 1; ctx.beginPath();
    for (let x = 0; x < w; x += 17) {ctx.moveTo(x,0);ctx.lineTo(x,h);}
    for (let y = mid % 15; y < h; y += 15) {ctx.moveTo(0,y);ctx.lineTo(w,y);}
    ctx.stroke(); ctx.strokeStyle = green; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(0,mid);
    // Freeze a representative opening trace until playback begins.
    const end = !moving && t === 0 ? span : t;
    for (let i = Math.max(0,previousBeat(end-span)); i < stops.length && stops[i] / 100 <= end; i++) {
      const x = (stops[i] / 100 - end + span) * w / span;
      ctx.lineTo(x-8,mid);ctx.lineTo(x-5,mid+3);ctx.lineTo(x,mid-h*.43);
      ctx.lineTo(x+3,mid+h*.26);ctx.lineTo(x+7,mid-3);ctx.lineTo(x+11,mid);
    }
    ctx.lineTo(w,mid);ctx.stroke();
  }
  function display(force = false) {
    const t = pendingSeek ?? audio.currentTime;
    const moving = !audio.paused && !audio.ended && audio.readyState >= 2;
    const second = Math.floor(t);
    if (second !== lastSecond || force) {
      const min = Math.floor(second/60), sec = second%60;
      el('elapsed').textContent = min + ':' + String(sec).padStart(2,'0');
      seek.setAttribute('aria-valuetext', min + ' minutes, ' + sec + ' seconds');
      el('bpm').textContent = Math.round(data.tempo[Math.min(data.tempo.length - 1, Math.floor(t/data.window))]);
      lastSecond = second;
    }
    seek.value = t;
    const position = Math.floor(t/data.duration*wave.clientWidth);
    if (position !== lastWave || force) {drawWave(t);lastWave = position;}
    if (moving && !reduced.matches) {
      const idx = previousBeat(t);
      const kick = idx >= 0 ? Math.exp(-Math.max(0,t-stops[idx]/100)*13) : 0;
      face.style.transform = 'translateY('+(-1.3*kick)+'%) scale('+(1.015+.052*kick)+') rotate('+(-1.5*kick)+'deg)';
      heart.style.transform = 'translate('+(-5*kick)+'%,'+(-24*kick)+'%) scale('+(1+.20*kick)+') rotate('+(7*kick)+'deg)';
    } else {face.style.transform = '';heart.style.transform = '';}
    if (force || !reduced.matches) drawPulse(t,moving);
  }
  function tick() {
    frame = 0;display();
    if (!audio.paused && !audio.ended && !document.hidden) frame = requestAnimationFrame(tick);
  }
  function sync() {
    cancelAnimationFrame(frame);
    const playing = !audio.paused && !audio.ended;
    button.classList.toggle('playing',playing);
    el('play-text').textContent = playing ? 'Pause mix' : audio.ended ? 'Replay mix' : audio.currentTime > 0 ? 'Resume mix' : 'Play mix';
    display(true);
    if (playing && !document.hidden) frame = requestAnimationFrame(tick);
  }
  button.addEventListener('click',async () => {
    if (!audio.paused) {audio.pause();return;}
    el('error').hidden = true;
    try {
      if (audio.error) audio.load();
      if (audio.ended) audio.currentTime = 0;
      await audio.play();
    } catch (error) {if (error.name !== 'AbortError') el('error').hidden = false;}
    sync();
  });
  seek.addEventListener('input',() => {
    const target = Number(seek.value);
    if (audio.readyState >= 1) audio.currentTime = target;
    else {pendingSeek = target;if (audio.networkState === 0 || audio.networkState === 1) audio.load();}
    display(true);
  });
  audio.addEventListener('loadedmetadata',() => {
    if (pendingSeek !== null) {audio.currentTime = pendingSeek; pendingSeek = null;}
    sync();
  });
  audio.addEventListener('error',() => {el('error').hidden = false;sync();});
  ['play','pause','playing','ended','seeked'].forEach(name => audio.addEventListener(name,sync));
  document.addEventListener('visibilitychange',sync);
  window.addEventListener('resize',() => display(true));
  reduced.addEventListener('change',sync);
  // The same-origin stream keeps the source intact and supports native byte-range seeking.
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    const useStream = () => {
      if (!navigator.serviceWorker.controller || !audio.paused || audio.currentTime > 0) return;
      audio.src = new URL('media/original.mp3',document.baseURI).href;
    };
    navigator.serviceWorker.addEventListener('controllerchange',useStream);
    useStream();
    navigator.serviceWorker.register('./stream-worker.js').catch(() => {});
    audio.addEventListener('error',() => {
      if (navigator.serviceWorker.controller && !audio.src.endsWith('/media/original.mp3')) {
        audio.src = new URL('media/original.mp3',document.baseURI).href;
        audio.play().then(() => {el('error').hidden = true;}).catch(() => {});
      }
    });
  }
  audio.controls = false;
  audio.hidden = true;
  el('controls').hidden = false;
  sync();
})();
