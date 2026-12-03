(() => {
  'use strict';
  const data = window.mixData;
  if (!data) return;
  const el = id => document.getElementById(id);
  const audio = el('audio'), button = el('play'), seek = el('seek');
  const wave = el('wave'), scope = el('pulse');
  const drawSleeve = createSleeveAnimator(el('portrait'), el('sleeve-frames'));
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
  // A short lead-in, sharp peak, dip and recovery for each detected beat.
  // Draw only the elapsed portion, so the luminous tip traces the current beat.
  const ecg = [[-.24,0],[-.19,.12],[-.13,0],[-.07,0],[-.035,-.18],[0,1],
    [.045,-.43],[.095,.02],[.17,0],[.25,.21],[.36,0]];
  function drawPulse(t, preview) {
    const {ctx,w,h} = fit(scope);
    const mid = h*.59, head = w*.94, span = 1.68;
    const time = preview ? span : t, start = time-span;
    ctx.strokeStyle = grid; ctx.lineWidth = 1; ctx.beginPath();
    for (let x=0;x<w;x+=16) {ctx.moveTo(x,0);ctx.lineTo(x,h);}
    for (let y=mid%16;y<h;y+=16) {ctx.moveTo(0,y);ctx.lineTo(w,y);}
    ctx.stroke();
    let tip = mid, lastX = -1, lastY = mid;
    ctx.strokeStyle = green;ctx.lineWidth = 2;ctx.lineJoin = 'round';
    ctx.beginPath();ctx.moveTo(0,mid);
    for (let i=Math.max(0,previousBeat(start-.35));i<stops.length;i++) {
      const beat=stops[i]/100;
      if(beat>time+.2) break;
      const interval = ((stops[i+1] ?? stops[i]+48)-stops[i])/100;
      const scale = (.53+.47*Number(data.accent[i])/9)*h*.49;
      for(const [phase,amplitude] of ecg) {
        const x=(beat+phase*interval-start)*head/span;
        const y=mid-amplitude*scale;
        if(x>head) {
          tip=lastY+(y-lastY)*(head-lastX)/(x-lastX);
          break;
        }
        lastX=x;lastY=y;tip=y;
        ctx.lineTo(x,y);
      }
      if(beat+.36*interval>time) break;
    }
    ctx.lineTo(head,tip);ctx.stroke();
    ctx.fillStyle=green;ctx.beginPath();ctx.arc(head,tip,2.6,0,2*Math.PI);ctx.fill();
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
    const beat = previousBeat(t);
    if (reduced.matches || t===0 || beat<0) {
      drawSleeve(-1,0);
    } else {
      const next = stops[beat+1] ?? stops[beat]+48;
      const phase = Math.min(1,(t*100-stops[beat])/(next-stops[beat]));
      const level = Number(data.accent[beat]);
      const strength = level<=2 ? .55 : level<=5 ? .78 : 1;
      drawSleeve(phase,strength);
    }
    if (force || (moving && !reduced.matches)) drawPulse(t,t===0 && !moving);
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
