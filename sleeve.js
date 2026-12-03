// Coordinates follow the artwork on a 500px square. Each landmark has a rest
// position and the travel of that point at full tension. Fixed points pin the
// face, jacket and outside edges while the fingers and grip travel together.
function createSleeveAnimator(poster, canvas) {
  const size = 500, patchWidth = 300;
  const ctx = canvas.getContext('2d');
  if (!ctx) return () => {};
  canvas.width = patchWidth;
  canvas.height = size;
  const xs = [-64, 0, 4, 30, 60, 100, 150, 195, 220, 245, 269, 282, 300];
  const ys = [0, 10, 30, 65, 105, 150, 190, 225, 260, 300, 340, 380, 420, 460, 499];
  // Horizontal and vertical travel of the outer loop, grip, then cuff.
  const rows = [
    [0,0,0,0], [38,18,7,19], [40,16,6,15], [42,10,4,10],
    [43,5,1,12], [39,4,2,15], [33,4,1,19], [23,12,8,22],
    [23,17,17,20], [22,18,16,17], [20,15,13,12], [16,10,6,7],
    [8,5,0,0], [2,1,0,0], [0,0,0,0]
  ];
  const clamp = x => Math.max(0,Math.min(1,x));
  const vertices = [];
  for (let row=0; row<ys.length; row++) {
    const y=ys[row], [outerX,outerY,innerX,innerY]=rows[row];
    for (const x of xs) {
      const fadeLeft = y <= 190 ? clamp((x+64)/64) : clamp(x/48);
      const pinRight = clamp(((y<220 ? 279 : 282)-x) / (y<220 ? 13 : 35));
      const blend = clamp((x-104)/125);
      const gain = fadeLeft*pinRight;
      vertices.push({x,y,dx:gain*(outerX+(innerX-outerX)*blend),
        dy:gain*(outerY+(innerY-outerY)*blend),loop:clamp((250-y)/77)});
    }
  }
  const triangles=[];
  for (let r=0;r<ys.length-1;r++) for(let c=0;c<xs.length-1;c++){
    const a=r*xs.length+c,b=a+1,d=a+xs.length;
    triangles.push([a,b,d],[b,d+1,d]);
  }
  // Each pose has separately timed hand and strap travel. The grip leads,
  // the loop catches up under tension, then the slack rolls back outward.
  const poses=[[1,.67],[.96,1],[.81,.94],[.60,.79],[.34,.57],[.12,.32],[0,.12],[0,0],[.42,.04]];
  const phases=[0,.10,.20,.32,.46,.60,.72,.82,.92];
  const cache=new Map();
  let texture, previous='';
  function prepare() {
    if (texture || !poster.naturalWidth) return;
    const source=document.createElement('canvas');
    source.width=patchWidth;source.height=size;
    const sourceCtx=source.getContext('2d');
    sourceCtx.drawImage(poster,0,0,size,size);
    texture=new Uint32Array(sourceCtx.getImageData(0,0,patchWidth,size).data.buffer);
  }
  function render(pose, strength) {
    const [grip,loop]=poses[pose];
    const dest=vertices.map(p=>{
      const amount=strength*(grip+(loop-grip)*p.loop);
      return {x:p.x+Math.round(p.dx*amount),y:p.y+Math.round(p.dy*amount)};
    });
    const pixels=ctx.createImageData(patchWidth,size);
    const output=new Uint32Array(pixels.data.buffer);
    output.set(texture);
    // Inverse-map contiguous triangles onto the pixel grid. Nearest-neighbour
    // sampling keeps one shared edge between the strap and the gripping hand.
    for (const [ia,ib,ic] of triangles) {
      const a=dest[ia],b=dest[ib],c=dest[ic];
      const A=vertices[ia],B=vertices[ib],C=vertices[ic];
      const bx=b.x-a.x,by=b.y-a.y,cx=c.x-a.x,cy=c.y-a.y;
      const det=bx*cy-by*cx;
      if(!det) continue;
      const left=Math.max(0,Math.ceil(Math.min(a.x,b.x,c.x)));
      const right=Math.min(patchWidth-1,Math.floor(Math.max(a.x,b.x,c.x)));
      const top=Math.max(0,Math.ceil(Math.min(a.y,b.y,c.y)));
      const bottom=Math.min(size-1,Math.floor(Math.max(a.y,b.y,c.y)));
      for(let y=top;y<=bottom;y++) for(let x=left;x<=right;x++) {
        const u=((x-a.x)*cy-(y-a.y)*cx)/det;
        const v=(bx*(y-a.y)-by*(x-a.x))/det;
        if(u<0 || v<0 || u+v>1) continue;
        const sx=Math.min(patchWidth-1,Math.round(A.x+u*(B.x-A.x)+v*(C.x-A.x)));
        const sy=Math.round(A.y+u*(B.y-A.y)+v*(C.y-A.y));
        // Uncovered space at the left of the moving loop takes its orange
        // paper texture from inside the loop.
        output[y*patchWidth+x]=sx<0 ? texture[(86+sy%12)*patchWidth+126+(-sx)%14] : texture[sy*patchWidth+sx];
      }
    }
    return pixels;
  }
  return (phase, accent) => {
    if (phase<0) {canvas.hidden=true;previous='';return;}
    let pose=0;
    while(pose+1<phases.length && phases[pose+1]<=phase) pose++;
    prepare();
    if(!texture) return;
    const key=pose+'/'+accent;
    if(previous===key) return;
    if(!cache.has(key)) cache.set(key,render(pose,accent));
    ctx.putImageData(cache.get(key),0,0);
    canvas.hidden=false;previous=key;
  };
}
