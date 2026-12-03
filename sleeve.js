// Coordinates follow the artwork on a 500px square. Each landmark has a rest
// position and the travel of that point at full tension. Fixed points pin the
// face, jacket and outside edges while the fingers and grip travel together.
function createSleeveAnimator(poster, canvas) {
  const size = 500, patchWidth = 300;
  const ctx = canvas.getContext('2d');
  if (!ctx) return () => {};
  canvas.width = patchWidth;
  canvas.height = size;
  const xs = [-64, 0, 4, 18, 34, 52, 72, 94, 116, 138, 160, 182, 204, 220, 235, 247, 258, 269, 282, 300];
  const ys = [0, 10, 30, 65, 105, 150, 190, 225, 260, 300, 340, 380, 420, 460, 499];
  // Horizontal and vertical travel of the outer loop, grip, then cuff.
  const rows = [
    [0,0,0,0], [38,18,7,19], [40,16,6,15], [42,10,4,10],
    [43,5,1,12], [39,4,2,15], [33,4,1,19], [23,12,8,22],
    [23,17,17,20], [22,18,16,17], [20,15,13,12], [16,10,6,7],
    [8,5,0,0], [2,1,0,0], [0,0,0,0]
  ];
  const clamp = x => Math.max(0,Math.min(1,x));
  // Follow the leather from the fingers, over the back rim, around the far
  // fold and along the front rim. Neighbouring material shares the ripple so
  // the edge, highlight and cast shadow bend together.
  const path = [[222,246],[239,210],[248,165],[243,132],[226,103],[197,77],
    [156,55],[113,37],[76,32],[45,40],[26,60],[23,88],[35,119],[55,145],
    [79,164],[108,175],[139,173],[169,163],[195,151],[218,147],[239,154]];
  const samples=[];
  let length=0;
  for(let i=1;i<path.length;i++) {
    const [x,y]=path[i-1],dx=path[i][0]-x,dy=path[i][1]-y;
    const segment=Math.hypot(dx,dy),steps=Math.ceil(segment/10);
    for(let j=0;j<steps;j++){
      const t=(j+.5)/steps;
      samples.push({x:x+dx*t,y:y+dy*t,s:length+segment*t,
        nx:dy/segment,ny:-dx/segment,weight:segment/steps});
    }
    length+=segment;
  }
  for(const sample of samples) sample.s/=length;
  const smooth = value => {const t=clamp(value);return t*t*(3-2*t);};
  function binding(x,y) {
    const weights=samples.map(p=>p.weight*Math.exp(-((p.x-x)**2+(p.y-y)**2)/(2*29**2)));
    const total=weights.reduce((sum,w)=>sum+w,0);
    return weights.flatMap((w,i)=>w>total*.004 ? [{sample:samples[i],weight:w/total}] : []);
  }
  const vertices = [];
  for (let row=0; row<ys.length; row++) {
    const y=ys[row], [outerX,outerY,innerX,innerY]=rows[row];
    for (const x of xs) {
      const fadeLeft = y <= 190 ? clamp((x+64)/64) : clamp(x/48);
      const pinRight = clamp(((y<220 ? 279 : 282)-x) / (y<220 ? 13 : 35));
      const blend = clamp((x-104)/125);
      const gain = fadeLeft*pinRight;
      vertices.push({x,y,dx:gain*(outerX+(innerX-outerX)*blend),
        dy:gain*(outerY+(innerY-outerY)*blend),loop:smooth((248-y)/57),
        free:gain*smooth(y/12),binding:y>250 ? [] : binding(x,y)});
    }
  }
  const triangles=[];
  for (let r=0;r<ys.length-1;r++) for(let c=0;c<xs.length-1;c++){
    const a=r*xs.length+c,b=a+1,d=a+xs.length;
    triangles.push([a,b,d],[b,d+1,d]);
  }
  // At a kick the fist snaps shut. A wave of released slack then runs along
  // the two rims in order; equal x coordinates can be half a beat apart.
  const phases=[0,.065,.13,.20,.27,.34,.41,.48,.55,.62,.69,.76,.83,.90,.96];
  const hand=[1,1,.92,.73,.48,.25,.08,0,0,0,0,0,0,0,.17];
  function strapOffset(vertex, phase) {
    let tension=0, rippleX=0, rippleY=0;
    for(const {sample,weight} of vertex.binding) {
      const arrival=.19+sample.s*.54;
      const delay=(phase-arrival)/.136;
      const attack=.56+.44*smooth(phase/.08);
      const load=attack*(1-smooth((delay+.20)/1.3));
      // A folded crest and a shallower trailing trough give the slack a
      // direction even after the hand has fully released.
      const bend=Math.exp(-delay*delay*1.65)-.40*Math.exp(-((delay-.95)**2)*2.1);
      const envelope=Math.sin(Math.PI*sample.s);
      tension+=weight*load;
      rippleX+=weight*sample.nx*bend*envelope;
      rippleY+=weight*sample.ny*bend*envelope;
    }
    const span=smooth((254-vertex.x)/115);
    return {
      x:vertex.free*((13+45*span)*tension+31*rippleX),
      y:vertex.free*((14+(57-.48*vertex.y)*span)*tension+34*rippleY)
    };
  }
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
    const dest=vertices.map(p=>{
      const grip=hand[pose]*(1-p.loop);
      const strap=p.loop ? strapOffset(p,phases[pose]) : {x:0,y:0};
      return {x:p.x+Math.round(strength*(1.23*p.dx*grip+strap.x*p.loop)),
        y:p.y+Math.round(strength*(1.22*p.dy*grip+strap.y*p.loop))};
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
