import type { FindLines, SnapLine } from './snap-lines';

// For scanned sheets look for sustained strokes in a small patch around the
// pointer, on the raw page before theme filters, labels and pins are applied.
export function scanFinder(source: HTMLCanvasElement): FindLines | undefined {
  const scale=Math.min(1,2400/Math.max(source.width,source.height));
  const canvas=document.createElement('canvas');
  const w=canvas.width=Math.floor(source.width*scale), h=canvas.height=Math.floor(source.height*scale);
  const ctx=canvas.getContext('2d',{willReadFrequently:true});
  if (!w || !h || !ctx) return;
  ctx.drawImage(source,0,0,w,h);
  const rgba=ctx.getImageData(0,0,w,h).data;
  const pixels=new Uint8Array(w*h);
  for (let i=0;i<pixels.length;i++) pixels[i]=(rgba[4*i]+2*rgba[4*i+1]+rgba[4*i+2])/4;
  canvas.width=canvas.height=0;
  return (raw,size,tolerance) => {
    const lines:SnapLine[]=[];
    for (const vertical of [false,true]) {
      const along=vertical?h:w, across=vertical?w:h;
      const x=Math.floor((vertical?raw.y:raw.x)*along), y=Math.floor((vertical?raw.x:raw.y)*across);
      const radius=Math.min(36,Math.ceil(tolerance*across/(vertical?size.width:size.height)));
      const span=Math.max(12,Math.min(85,Math.round(27*along/(vertical?size.height:size.width))));
      const ink=(i:number,j:number) => pixels[vertical?i*w+j:j*w+i]<163;
      const at=(i:number,j:number) => vertical?{x:j/w,y:i/h}:{x:i/w,y:j/h};
      let start=-1, lo=0, hi=0;
      const from=Math.max(0,y-radius-6), to=Math.min(across-1,y+radius+6);
      for (let j=from; j<=to+1; j++) {
        let run=0, first=0, last=0;
        if (j<=to) for(let i=Math.max(x-span,0);i<=Math.min(along-1,x+span);i++){
          if (ink(i,j)) {
            if (++run>last-first && i>=x-radius && i-run+1<=x+radius) { first=i-run+1; last=i+1; }
          } else run=0;
        }
        if (last-first>=span*.88) {
          if (start<0) start=j;
          if (last-first>hi-lo) {lo=first;hi=last;}
        } else if (start>=0) {
          if (j-start<=Math.max(4,radius*1.6) && start>from && j<=to) {
            const center=(start+j)/2;
            lines.push({a:at(lo,center),b:at(hi,center),source:'Skan'});
          }
          start=-1; lo=hi=0;
        }
      }
    }
    return lines;
  };
}
