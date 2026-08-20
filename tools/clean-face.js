/*
 * clean-face.js — Stage 4 (cleanup) of the Casio watchface background pipeline.
 *
 * Operates on an already crop+blank+masked 466x466 face (see tools/README.md)
 * and removes the artifacts the panel-blanking stage leaves behind, giving the
 * three lit LCD regions clean, smooth, ANTIALIASED edges that sit directly
 * against the black bezel:
 *   - a dark blob / stray pixels inside the top-left date/weather panel,
 *   - a ragged / notched / dark-rimmed analog dial,
 *   - thin dark shadow bands along the top edges of the panels.
 *
 * KEY IDEA — preserve the ARC. The top-left panel's left edge and the bottom
 * panel's bottom/corners follow the round watch face (an arc concentric with the
 * 466 centre). We DO NOT redraw the panels as straight-edged polygons. Instead we
 * take each panel's EXISTING lit mask (which already has the correct arc), fill
 * its interior holes (blob/specks), dilate it a couple px to swallow the thin
 * dark rim/shadow, then composite a solid lit fill back with an antialiased edge
 * (box-blurred mask -> coverage alpha) so the lit meets black with a crisp smooth
 * line. The world-map panel is left untouched.
 *
 * The analog dial is filled as a clean, supersampled-antialiased geometric CIRCLE
 * (which also pins its exact centre for the hands/centre-dot).
 *
 * Pure Node, no deps. Usage:
 *   node tools/clean-face.js <in.png> <out.png> [--dial cx,cy,r] [--grow N] [--mask R]
 * Defaults: in=out=assets/common.r/background.png, dial=326,154,69, grow=2, mask=233
 */
const fs = require('fs');
const zlib = require('zlib');
const path = require('path');

// ---- minimal PNG codec (shared with blank-panels.js) -----------------------
function crc32(buf){ let t=crc32.t; if(!t){t=[];for(let n=0;n<256;n++){let c=n;for(let k=0;k<8;k++)c=(c&1)?(0xedb88320^(c>>>1)):(c>>>1);t[n]=c>>>0;}crc32.t=t;} let c=0xffffffff; for(const b of buf)c=t[(c^b)&255]^(c>>>8); return (c^0xffffffff)>>>0; }
function readPNG(file){
  const b=fs.readFileSync(file); const sig=[137,80,78,71,13,10,26,10]; for(let i=0;i<8;i++) if(b[i]!==sig[i]) throw Error('bad png');
  let pos=8,w,h,bit,color,interlace; const idats=[];
  while(pos<b.length){ const len=b.readUInt32BE(pos); pos+=4; const type=b.toString('ascii',pos,pos+4); pos+=4; const data=b.subarray(pos,pos+len); pos+=len; pos+=4;
    if(type==='IHDR'){ w=data.readUInt32BE(0); h=data.readUInt32BE(4); bit=data[8]; color=data[9]; interlace=data[12]; }
    else if(type==='IDAT') idats.push(data); else if(type==='IEND') break; }
  if(bit!==8||interlace!==0) throw Error(`Unsupported PNG bit=${bit} interlace=${interlace}`);
  const channels = color===6?4: color===2?3: color===0?1: null; if(!channels) throw Error(`color ${color}`);
  const raw=zlib.inflateSync(Buffer.concat(idats)); const stride=w*channels; const out=Buffer.alloc(w*h*4); let rp=0; let prev=Buffer.alloc(stride), cur=Buffer.alloc(stride);
  function paeth(a,b,c){ const p=a+b-c,pa=Math.abs(p-a),pb=Math.abs(p-b),pc=Math.abs(p-c); return pa<=pb&&pa<=pc?a:pb<=pc?b:c; }
  for(let y=0;y<h;y++){ const f=raw[rp++]; raw.copy(cur,0,rp,rp+stride); rp+=stride;
    for(let x=0;x<stride;x++){ const left=x>=channels?cur[x-channels]:0, up=prev[x]||0, ul=x>=channels?prev[x-channels]:0; let v=cur[x];
      if(f===1)v=(v+left)&255; else if(f===2)v=(v+up)&255; else if(f===3)v=(v+Math.floor((left+up)/2))&255; else if(f===4)v=(v+paeth(left,up,ul))&255; else if(f!==0)throw Error('filter'); cur[x]=v; }
    for(let x=0;x<w;x++){ const si=x*channels, di=(y*w+x)*4; if(color===6){out[di]=cur[si];out[di+1]=cur[si+1];out[di+2]=cur[si+2];out[di+3]=cur[si+3];} else if(color===2){out[di]=cur[si];out[di+1]=cur[si+1];out[di+2]=cur[si+2];out[di+3]=255;} else {out[di]=out[di+1]=out[di+2]=cur[si];out[di+3]=255;} }
    [prev,cur]=[cur,prev]; }
  return {w,h,data:out};
}
function writePNG(file,img){ const {w,h,data}=img; const stride=w*4; const raw=Buffer.alloc((stride+1)*h); let p=0;
  for(let y=0;y<h;y++){ raw[p++]=0; data.copy(raw,p,y*stride,(y+1)*stride); p+=stride; }
  const chunks=[]; function chunk(type,d){ const tb=Buffer.from(type,'ascii'); const len=Buffer.alloc(4); len.writeUInt32BE(d.length); const crc=Buffer.alloc(4); crc.writeUInt32BE(crc32(Buffer.concat([tb,d]))); chunks.push(len,tb,d,crc); }
  const ihdr=Buffer.alloc(13); ihdr.writeUInt32BE(w,0); ihdr.writeUInt32BE(h,4); ihdr[8]=8; ihdr[9]=6; chunk('IHDR',ihdr); chunk('IDAT',zlib.deflateSync(raw,{level:9})); chunk('IEND',Buffer.alloc(0));
  fs.writeFileSync(file,Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),...chunks])); }

// ---- args ------------------------------------------------------------------
const REPO = path.resolve(__dirname, '..');
const rawArgs = process.argv.slice(2);
const pos = rawArgs.filter(a=>!a.startsWith('--'));
const flag = (name,def)=>{ const i=rawArgs.indexOf('--'+name); return i>=0 ? rawArgs[i+1] : def; };
const input = pos[0] || path.join(REPO,'assets','common.r','background.png');
const output = pos[1] || input;
const [DCX,DCY,DR] = flag('dial','326,152,71').split(',').map(Number);
const GROW = parseInt(flag('grow','5'),10);
const SMOOTH = parseInt(flag('smooth','2'),10);
const MASKR = parseInt(flag('mask','233'),10);

const img = readPNG(input); const {w:W,h:H,data} = img; const N=W*H;
const idx=(x,y)=>y*W+x;

// ---- lit mask --------------------------------------------------------------
const lit = new Uint8Array(N);
for(let i=0;i<N;i++){ const r=data[i*4+0]=data[i*4], g=data[i*4+1], b=data[i*4+2];
  const mx=Math.max(r,g,b), mn=Math.min(r,g,b), lum=0.299*r+0.587*g+0.114*b;
  if(lum>120 && (mx-mn)<60 && g>=r-6 && g>=b-8) lit[i]=1; }
// median lit colour
const rs=[],gs=[],bs=[];
for(let i=0;i<N;i+=3){ if(lit[i]){ rs.push(data[i*4]); gs.push(data[i*4+1]); bs.push(data[i*4+2]); } }
const med=a=>{ a.sort((x,y)=>x-y); return a[a.length>>1]; };
const LR=med(rs), LG=med(gs), LB=med(bs);
console.log('lit fill colour =',LR,LG,LB);

// ---- connected components to isolate panels --------------------------------
const comp=new Int32Array(N); let cid=0; const info={};
const stack=new Int32Array(N); 
for(let s=0;s<N;s++){ if(lit[s]&&comp[s]===0){ cid++; let sp=0; stack[sp++]=s; comp[s]=cid;
  let minx=W,miny=H,maxx=0,maxy=0,area=0,sx=0,sy=0;
  while(sp>0){ const i=stack[--sp]; const x=i%W, y=(i/W)|0; area++; sx+=x; sy+=y;
    if(x<minx)minx=x; if(x>maxx)maxx=x; if(y<miny)miny=y; if(y>maxy)maxy=y;
    if(x>0){const j=i-1; if(lit[j]&&!comp[j]){comp[j]=cid;stack[sp++]=j;}}
    if(x<W-1){const j=i+1; if(lit[j]&&!comp[j]){comp[j]=cid;stack[sp++]=j;}}
    if(y>0){const j=i-W; if(lit[j]&&!comp[j]){comp[j]=cid;stack[sp++]=j;}}
    if(y<H-1){const j=i+W; if(lit[j]&&!comp[j]){comp[j]=cid;stack[sp++]=j;}} }
  info[cid]={minx,miny,maxx,maxy,area,cx:sx/area,cy:sy/area}; } }
// choose top-left (cy<140,cx<235) and bottom (cy>250, wide) panels by area
let topLeft=0, bottom=0;
for(const id in info){ const c=info[id]; if(c.area<1500) continue; const wdt=c.maxx-c.minx;
  if(c.cy<140 && c.cx<235){ if(!topLeft||c.area>info[topLeft].area) topLeft=id; }
  else if(c.cy>250 && wdt>180){ if(!bottom||c.area>info[bottom].area) bottom=id; } }
console.log('panels topLeft=',topLeft,info[topLeft]&&[info[topLeft].minx,info[topLeft].miny,info[topLeft].maxx,info[topLeft].maxy],'bottom=',bottom,info[bottom]&&[info[bottom].minx,info[bottom].miny,info[bottom].maxx,info[bottom].maxy]);

function fillHoles(m,x0,y0,x1,y1){ const outside=new Uint8Array(N); const q=new Int32Array((x1-x0+1)*(y1-y0+1)); let qh=0,qt=0;
  const add=i=>{ if(!m[i]&&!outside[i]){outside[i]=1;q[qt++]=i;} };
  for(let x=x0;x<=x1;x++){ add(idx(x,y0)); add(idx(x,y1)); }
  for(let y=y0;y<=y1;y++){ add(idx(x0,y)); add(idx(x1,y)); }
  while(qh<qt){ const i=q[qh++], x=i%W, y=(i/W)|0;
    if(x>x0)add(i-1); if(x<x1)add(i+1); if(y>y0)add(i-W); if(y<y1)add(i+W); }
  for(let y=y0;y<=y1;y++) for(let x=x0;x<=x1;x++){ const i=idx(x,y); if(!m[i]&&!outside[i]) m[i]=1; } }
function dilate(m,rad,x0,y0,x1,y1){ const offs=[]; for(let dy=-rad;dy<=rad;dy++)for(let dx=-rad;dx<=rad;dx++) if(dx*dx+dy*dy<=rad*rad) offs.push([dx,dy]);
  const src=m.slice(); for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){ const i=idx(x,y); if(src[i])continue; for(const[dx,dy]of offs){ const xx=x+dx,yy=y+dy; if(xx>=0&&xx<W&&yy>=0&&yy<H&&src[idx(xx,yy)]){m[i]=1;break;} } } }

// ---- build clean panel mask ------------------------------------------------
const clean=new Uint8Array(N);
for(const id of [topLeft,bottom]){ if(!id) continue; const c=info[id];
  const x0=Math.max(0,c.minx-GROW-2), y0=Math.max(0,c.miny-GROW-2), x1=Math.min(W-1,c.maxx+GROW+2), y1=Math.min(H-1,c.maxy+GROW+2);
  const m=new Uint8Array(N);
  for(let y=c.miny;y<=c.maxy;y++)for(let x=c.minx;x<=c.maxx;x++){ const i=idx(x,y); if(comp[i]==id) m[i]=1; }
  fillHoles(m,x0,y0,x1,y1); dilate(m,GROW,x0,y0,x1,y1); fillHoles(m,x0,y0,x1,y1);
  for(let i=0;i<N;i++) if(m[i]) clean[i]=1; }

// smooth the panel-mask boundary (3x3 majority) so the arcs read as clean
// curves instead of the photo's slightly wavy lit edge — without straightening.
function smoothMask(m,iters){ for(let t=0;t<iters;t++){ const src=m.slice();
  for(let y=1;y<H-1;y++)for(let x=1;x<W-1;x++){ let c=0; for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++) c+=src[idx(x+dx,y+dy)]; m[idx(x,y)]=c>=5?1:0; } } }
if(SMOOTH>0) smoothMask(clean,SMOOTH);

// The top-left panel's FLAT top edge is meant to be a straight horizontal line
// (only its LEFT edge is the round-face arc). The photo leaves it wavy/dashed and
// a few px low, so snap the flat-top columns to one clean line RAISE px higher and
// clear any stray pixels above it. Arc columns are lifted by RAISE so they still
// meet the flat line at the rounded top-left corner.
function clampFlatTop(m,x0,x1,raise){
  let minTop=H, xPeak=x1; const tops=new Int32Array(x1+1);
  for(let x=x0;x<=x1;x++){ let t=-1; for(let y=0;y<H;y++){ if(m[idx(x,y)]){t=y;break;} } tops[x]=t; if(t>=0&&t<minTop){minTop=t;xPeak=x;} }
  const flatY=minTop-raise;
  // right of the arc's peak -> clean flat line; left of it -> the arc lifted by
  // `raise` so it meets the flat line with no step (a smooth rounded corner).
  for(let x=x0;x<=x1;x++){ const t=tops[x]; if(t<0) continue;
    const nt=(x>=xPeak)?flatY:Math.max(flatY,t-raise);
    for(let y=0;y<nt;y++) m[idx(x,y)]=0;      // clear stray pixels above the edge
    for(let y=nt;y<t;y++) m[idx(x,y)]=1;      // raise the top up to the clean line
  }
  return flatY;
}
// square the top-RIGHT corner: the top rows are notched in a few px from the
// panel's straight right edge, so extend them out to that edge -> a clean 90 deg.
function squareTopRight(m,panel,flatY){
  const rights=[];
  for(let y=flatY+8;y<=panel.maxy;y++){ let rx=-1; for(let x=panel.maxx+4;x>=panel.minx;x--){ if(m[idx(x,y)]){rx=x;break;} } if(rx>0)rights.push(rx); }
  if(!rights.length) return; rights.sort((a,b)=>a-b); const RIGHT=rights[Math.floor(rights.length/2)];
  for(let y=flatY;y<flatY+12;y++){ let rx=-1; for(let x=RIGHT+1;x>=panel.minx;x--){ if(m[idx(x,y)]){rx=x;break;} } if(rx<0) continue;
    for(let x=rx+1;x<=RIGHT;x++) m[idx(x,y)]=1;                  // fill notch out to the edge
    for(let x=RIGHT+1;x<=panel.maxx+4;x++) m[idx(x,y)]=0; }      // trim anything past it
}
// smooth just a region (blends the top-LEFT arc->top-edge junction bump without
// touching the squared right corner).
function smoothRegion(m,x0,y0,x1,y1,iters){ for(let t=0;t<iters;t++){ const src=m.slice();
  for(let y=Math.max(1,y0);y<=Math.min(H-2,y1);y++)for(let x=Math.max(1,x0);x<=Math.min(W-2,x1);x++){ let c=0; for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++) c+=src[idx(x+dx,y+dy)]; m[idx(x,y)]=c>=5?1:0; } } }
if(topLeft){ const c=info[topLeft];
  const flatY=clampFlatTop(clean, c.minx, c.maxx, 3);
  smoothRegion(clean, c.minx, flatY-2, c.minx+62, flatY+24, 1);   // blend left arc->top
  squareTopRight(clean, c, flatY);                                 // sharpen right corner
}

// ---- antialiased composite of clean panel mask -> lit over BLACK ------------
// Blend the solid lit fill over BLACK (not the shadowy original) at the edge, so
// every window edge is a clean antialiased lit->black line with no dark rim.
const out=Buffer.from(data);
for(let y=1;y<H-1;y++)for(let x=1;x<W-1;x++){
  let sum=0; for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++) sum+=clean[idx(x+dx,y+dy)];
  if(sum===0) continue; const a=sum/9; const o=idx(x,y)*4;
  out[o]  =Math.round(a*LR);
  out[o+1]=Math.round(a*LG);
  out[o+2]=Math.round(a*LB);
  out[o+3]=255; }

// ---- analog dial: supersampled AA circle -----------------------------------
const SS=4; const inv=1/SS;
const y0=Math.max(0,DCY-DR-1), y1=Math.min(H-1,DCY+DR+1), x0=Math.max(0,DCX-DR-1), x1=Math.min(W-1,DCX+DR+1);
for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){ let cov=0;
  for(let sy=0;sy<SS;sy++)for(let sx=0;sx<SS;sx++){ const px=x+(sx+0.5)*inv, py=y+(sy+0.5)*inv; const dx=px-DCX, dy=py-DCY; if(dx*dx+dy*dy<=DR*DR) cov++; }
  if(cov===0) continue; const a=cov/(SS*SS); const o=idx(x,y)*4;
  out[o]  =Math.round(a*LR);
  out[o+1]=Math.round(a*LG);
  out[o+2]=Math.round(a*LB);
  out[o+3]=255; }

// ---- round display mask ----------------------------------------------------
if(MASKR>0){ const cx=(W-1)/2, cy=(H-1)/2, r2=MASKR*MASKR;
  for(let y=0;y<H;y++)for(let x=0;x<W;x++){ const dx=x-cx, dy=y-cy; if(dx*dx+dy*dy>r2){ const o=idx(x,y)*4; out[o]=0;out[o+1]=0;out[o+2]=0;out[o+3]=255; } } }

writePNG(output,{w:W,h:H,data:out});
console.log(`clean-face -> ${output} (dial ${DCX},${DCY} r${DR}; grow ${GROW})`);
