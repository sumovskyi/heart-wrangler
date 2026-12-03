// Serve exact source bytes as one seekable MP3, including the two-byte probe used by Safari.
const total = 132171136;
const blockSize = 4 * 1024 * 1024;
const track = new URL('media/original.mp3', self.registration.scope).href;
self.addEventListener('install', e => e.waitUntil(self.skipWaiting()));
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  if (e.request.url !== track) return;
  e.respondWith(streamAudio(e.request));
});
function streamAudio(request) {
  const range = request.headers.get('range');
  let start = 0, end = total - 1;
  if (range) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(range);
    if (!match || (!match[1] && !match[2])) return invalidRange();
    if (match[1]) {
      start = Number(match[1]);
      if (match[2]) end = Math.min(end, Number(match[2]));
    } else start = Math.max(0, total - Number(match[2]));
    if (start > end) return invalidRange();
  }
  const headers = {'Content-Type':'audio/mpeg','Accept-Ranges':'bytes','Content-Length':String(end-start+1)};
  if (range) headers['Content-Range'] = 'bytes '+start+'-'+end+'/'+total;
  let at = start;
  const abort = new AbortController();
  const body = request.method === 'HEAD' ? null : new ReadableStream({
    async pull(controller) {
      const block = Math.floor(at / blockSize);
      const url = new URL('media/audio/'+String(block).padStart(2,'0')+'.bin',self.registration.scope);
      const offset = at % blockSize;
      const through = Math.min(end-block*blockSize, blockSize-1);
      const res = await fetch(url,{headers:{Range:'bytes='+offset+'-'+through},signal:abort.signal});
      if (!res.ok) throw Error('Audio block unavailable');
      const bytes = new Uint8Array(await res.arrayBuffer());
      const chunk = res.status === 206 ? bytes : bytes.subarray(offset,through+1);
      if (chunk.length !== through-offset+1) throw Error('Incomplete audio block');
      if (abort.signal.aborted) return;
      controller.enqueue(chunk);at+=chunk.length;
      if (at>end) controller.close();
    },
    cancel() {abort.abort();}
  });
  return new Response(body,{status:range?206:200,headers});
}
function invalidRange(){return new Response(null,{status:416,headers:{'Content-Range':'bytes */'+total}});}
