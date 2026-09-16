/*
 * blank-panels.js — Stage 2 of the Casio watchface background pipeline.
 *
 * Takes a raw 466x466 crop of the Casio dial (produced by crop-face.ps1) and
 * "blanks" the three DYNAMIC LCD panels — the top-left date/weather panel, the
 * right analog dial, and the bottom digital panel — by flood-filling each with
 * a solid lit LCD colour sampled from that panel. This erases the reference
 * photo's baked readouts (MAR 27 / 08C / 20:22 / SAN FRANCISCO / 9% ...) so the
 * live watchface widgets can be drawn on top with nothing showing through.
 *
 * The world-map panel (between the date/weather panel and the dial) is
 * deliberately LEFT INTACT — it is static decoration, not a readout.
 *
 * Panels are located automatically: a light-LCD colour mask -> morphological
 * close/fill -> connected components -> classify by position/size. This adapts
 * to a re-cropped/zoomed face as long as the panels keep their relative layout.
 *
 * Pure Node, no dependencies (hand-rolled PNG codec below).
 *
 * Usage:
 *   node tools/blank-panels.js <input.png> [output.png] [--debug]
 *     input.png   raw cropped face (default: assets/common.r/background.png)
 *     output.png  blanked face      (default: overwrite input)
 *     --debug     also write <output>.overlay.png and <output>.regions.json
 *
 * See tools/README.md for the end-to-end process.
 */
const fs = require('fs');
const zlib = require('zlib');
const path = require('path');

function crc32(buf){
  let table=crc32.table; if(!table){ table=[]; for(let n=0;n<256;n++){let c=n; for(let k=0;k<8;k++) c=(c&1)?(0xedb88320^(c>>>1)):(c>>>1); table[n]=c>>>0;} crc32.table=table; }
  let c=0xffffffff; for(const b of buf) c=table[(c^b)&255]^(c>>>8); return (c^0xffffffff)>>>0;
}
function readPNG(file){
  const b=fs.readFileSync(file); const sig=[137,80,78,71,13,10,26,10]; for(let i=0;i<8;i++) if(b[i]!==sig[i]) throw Error('bad png');
  let pos=8,w,h,bit,color,interlace; const idats=[];
  while(pos<b.length){ const len=b.readUInt32BE(pos); pos+=4; const type=b.toString('ascii',pos,pos+4); pos+=4; const data=b.subarray(pos,pos+len); pos+=len; pos+=4;
    if(type==='IHDR'){ w=data.readUInt32BE(0); h=data.readUInt32BE(4); bit=data[8]; color=data[9]; interlace=data[12]; }
    else if(type==='IDAT') idats.push(data); else if(type==='IEND') break;
  }
  if(bit!==8 || interlace!==0) throw Error(`Unsupported PNG bit=${bit} interlace=${interlace}`);
  let channels = color===6?4: color===2?3: color===0?1: null; if(!channels) throw Error(`Unsupported color ${color}`);
  const raw=zlib.inflateSync(Buffer.concat(idats)); const stride=w*channels; const out=Buffer.alloc(w*h*4); let rp=0; let prev=Buffer.alloc(stride), cur=Buffer.alloc(stride);
  function paeth(a,b,c){ const p=a+b-c, pa=Math.abs(p-a), pb=Math.abs(p-b), pc=Math.abs(p-c); return pa<=pb&&pa<=pc?a:pb<=pc?b:c; }
  for(let y=0;y<h;y++){
    const filter=raw[rp++]; raw.copy(cur,0,rp,rp+stride); rp+=stride;
    for(let x=0;x<stride;x++){ const left=x>=channels?cur[x-channels]:0, up=prev[x]||0, ul=x>=channels?prev[x-channels]:0; let v=cur[x];
      if(filter===1) v=(v+left)&255; else if(filter===2) v=(v+up)&255; else if(filter===3) v=(v+Math.floor((left+up)/2))&255; else if(filter===4) v=(v+paeth(left,up,ul))&255; else if(filter!==0) throw Error('bad filter'); cur[x]=v;
    }
    for(let x=0;x<w;x++){ const si=x*channels, di=(y*w+x)*4; if(color===6){ out[di]=cur[si];out[di+1]=cur[si+1];out[di+2]=cur[si+2];out[di+3]=cur[si+3]; } else if(color===2){ out[di]=cur[si];out[di+1]=cur[si+1];out[di+2]=cur[si+2];out[di+3]=255; } else { out[di]=out[di+1]=out[di+2]=cur[si];out[di+3]=255; } }
    [prev,cur]=[cur,prev];
  }
  return {w,h,data:out};
}
function writePNG(file,img){
  const {w,h,data}=img; const stride=w*4; const raw=Buffer.alloc((stride+1)*h); let p=0;
  for(let y=0;y<h;y++){ raw[p++]=0; data.copy(raw,p,y*stride,(y+1)*stride); p+=stride; }
  const chunks=[]; function chunk(type,data){ const tb=Buffer.from(type,'ascii'); const len=Buffer.alloc(4); len.writeUInt32BE(data.length); const crc=Buffer.alloc(4); crc.writeUInt32BE(crc32(Buffer.concat([tb,data]))); chunks.push(len,tb,data,crc); }
  const ihdr=Buffer.alloc(13); ihdr.writeUInt32BE(w,0); ihdr.writeUInt32BE(h,4); ihdr[8]=8; ihdr[9]=6; ihdr[10]=0; ihdr[11]=0; ihdr[12]=0;
  chunk('IHDR',ihdr); chunk('IDAT',zlib.deflateSync(raw,{level:9})); chunk('IEND',Buffer.alloc(0)); fs.writeFileSync(file,Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),...chunks]));
}

module.exports = { readPNG, writePNG };

if (require.main === module) {
// ---- CLI args -------------------------------------------------------------
const argv = process.argv.slice(2).filter(a=>a!=='--debug');
const DEBUG = process.argv.includes('--debug');
const REPO = path.resolve(__dirname, '..');
const input = argv[0] || path.join(REPO, 'assets', 'common.r', 'background.png');
const output = argv[1] || input;
const outdir = path.dirname(output);
const outStem = path.basename(output).replace(/\.png$/i, '');

const img=readPNG(input); const {w,h,data}=img;
const N=w*h;
// Base light LCD mask: grey-green, bright, low chroma. Includes panel background, excludes orange/text/green map mostly.
let light=new Uint8Array(N);
for(let i=0;i<N;i++){ const r=data[4*i],g=data[4*i+1],b=data[4*i+2]; const max=Math.max(r,g,b), min=Math.min(r,g,b); const lum=0.299*r+0.587*g+0.114*b; if(lum>125 && (max-min)<65 && g>=r-4 && g>=b-6) light[i]=1; }
// morphological close/dilate helper with disk radius
function morph(src,op,rad){ const dst=new Uint8Array(N); const offs=[]; for(let dy=-rad;dy<=rad;dy++) for(let dx=-rad;dx<=rad;dx++) if(dx*dx+dy*dy<=rad*rad) offs.push([dx,dy]);
  for(let y=0;y<h;y++) for(let x=0;x<w;x++){ let val=op==='erode'?1:0; for(const [dx,dy] of offs){ const xx=x+dx, yy=y+dy; const inside=xx>=0&&xx<w&&yy>=0&&yy<h; const m=inside?src[yy*w+xx]:0; if(op==='dilate'){ if(m){val=1;break;} } else { if(!m){val=0;break;} } } dst[y*w+x]=val; }
  return dst;
}
function close(src,rad){ return morph(morph(src,'dilate',rad),'erode',rad); }
function open(src,rad){ return morph(morph(src,'erode',rad),'dilate',rad); }
function fillHoles(src){
  const outside=new Uint8Array(N), q=[]; let qi=0; function add(i){ if(!src[i]&&!outside[i]){outside[i]=1;q.push(i);} }
  for(let x=0;x<w;x++){ add(x); add((h-1)*w+x); } for(let y=0;y<h;y++){ add(y*w); add(y*w+w-1); }
  while(qi<q.length){ const i=q[qi++], x=i%w, y=(i/w)|0; if(x>0)add(i-1); if(x<w-1)add(i+1); if(y>0)add(i-w); if(y<h-1)add(i+w); }
  const dst=new Uint8Array(src); for(let i=0;i<N;i++) if(!src[i]&&!outside[i]) dst[i]=1; return dst;
}
function components(mask){ const seen=new Uint8Array(N), comps=[]; const q=[]; for(let i=0;i<N;i++) if(mask[i]&&!seen[i]){ let qi=0; q.length=0; q.push(i); seen[i]=1; let minx=w,miny=h,maxx=0,maxy=0, area=0, sx=0, sy=0; const pix=[]; while(qi<q.length){ const p=q[qi++], x=p%w, y=(p/w)|0; pix.push(p); area++; sx+=x; sy+=y; if(x<minx)minx=x;if(x>maxx)maxx=x;if(y<miny)miny=y;if(y>maxy)maxy=y; const ns=[]; if(x>0)ns.push(p-1); if(x<w-1)ns.push(p+1); if(y>0)ns.push(p-w); if(y<h-1)ns.push(p+w); for(const n of ns) if(mask[n]&&!seen[n]){seen[n]=1;q.push(n);} }
    comps.push({area,minx,miny,maxx,maxy,w:maxx-minx+1,h:maxy-miny+1,cx:sx/area,cy:sy/area,pixels:pix}); }
  return comps.sort((a,b)=>b.area-a.area);
}
let panelSeed=fillHoles(close(light,5));
// remove tiny artifacts and connect interrupted panel interiors with modest closing
let comps=components(panelSeed).filter(c=>c.area>300);
console.log('Initial components:', comps.map(c=>({area:c.area,bbox:[c.minx,c.miny,c.w,c.h],centroid:[+c.cx.toFixed(1),+c.cy.toFixed(1)]})));
// Classify by location/shape. Some printed text can be components; keep meaningful light panels.
function classify(c){
  if(c.cx<210 && c.cy<150) return 'date_weather';
  if(c.cx<220 && c.cy>=135 && c.cy<275) return 'world_map';
  if(c.cx>250 && c.cy<285) return 'analog_dial';
  if(c.cy>275 && c.w>180) return 'bottom_digital';
  return 'other';
}
let selected=[];
for(const c of comps){ const name=classify(c); if(['date_weather','world_map','analog_dial','bottom_digital'].includes(name) && !selected.find(s=>s.name===name)) selected.push({...c,name}); }
// If date/weather and map accidentally connected, split using expected y ranges via seed mask.
if(!selected.find(s=>s.name==='date_weather') || !selected.find(s=>s.name==='world_map')){
  const maskspec=[['date_weather',0,0,230,145],['world_map',0,130,240,285],['analog_dial',245,70,430,270],['bottom_digital',70,285,395,430]];
  selected=[];
  for(const [name,x0,y0,x1,y1] of maskspec){ const m=new Uint8Array(N); for(let y=y0;y<=y1;y++) for(let x=x0;x<=x1;x++){ const i=y*w+x; if(panelSeed[i]) m[i]=1; } const cc=components(m).filter(c=>c.area>100).sort((a,b)=>b.area-a.area)[0]; if(cc) selected.push({...cc,name}); }
}
// Build solid panel masks by growing seed within a local ROI from light mask, closing/fill holes. Use per-panel tailored radii.
function maskFromComponent(comp, margin, closeRad){
  const roi=new Uint8Array(N); const x0=Math.max(0,comp.minx-margin), y0=Math.max(0,comp.miny-margin), x1=Math.min(w-1,comp.maxx+margin), y1=Math.min(h-1,comp.maxy+margin);
  for(let y=y0;y<=y1;y++) for(let x=x0;x<=x1;x++){ const i=y*w+x; if(light[i]) roi[i]=1; }
  let m=fillHoles(close(roi,closeRad));
  // Keep component overlapping original comp centroid to avoid nearby text/ticks.
  const cc=components(m).filter(c=>!(c.maxx<comp.minx||c.minx>comp.maxx||c.maxy<comp.miny||c.miny>comp.maxy));
  let best=null, bestOverlap=-1; const origSet=new Set(comp.pixels);
  for(const c of cc){ let ov=0; for(const p of c.pixels) if(origSet.has(p)) ov++; if(ov>bestOverlap){bestOverlap=ov;best=c;} }
  if(!best) best=comp;
  const out=new Uint8Array(N); for(const p of best.pixels) out[p]=1;
  return fillHoles(close(out, Math.max(1, Math.floor(closeRad/2))));
}
let panels={};
for(const s of selected){
  let rad=s.name==='analog_dial'?8:s.name==='bottom_digital'?7:s.name==='date_weather'?5:3; let margin=s.name==='analog_dial'?3:5;
  let m;
  if (s.name === 'world_map') {
    m = new Uint8Array(N);
    for (const px of s.pixels) m[px] = 1;
    m = fillHoles(close(m, 2));
  } else {
    m = maskFromComponent(s, margin, rad);
  }
  panels[s.name]={seed:s,mask:m};
}
// Recompute properties from final masks.
function propsFromMask(mask){ const cc=components(mask).sort((a,b)=>b.area-a.area)[0]; return cc; }
function median(vals){ vals.sort((a,b)=>a-b); return vals[Math.floor(vals.length/2)]; }
function fillColor(mask){ const rs=[],gs=[],bs=[]; for(let i=0;i<N;i++) if(mask[i]&&light[i]){ const r=data[4*i],g=data[4*i+1],b=data[4*i+2]; const max=Math.max(r,g,b), min=Math.min(r,g,b); const lum=0.299*r+0.587*g+0.114*b; if(lum>130 && max-min<45){rs.push(r);gs.push(g);bs.push(b);} } if(rs.length<10){ for(let i=0;i<N;i++) if(mask[i]){rs.push(data[4*i]);gs.push(data[4*i+1]);bs.push(data[4*i+2]);} } return [median(rs),median(gs),median(bs)]; }
function hex(c){ return '#'+c.map(v=>v.toString(16).padStart(2,'0')).join('').toUpperCase(); }
// Boundary and contour simplification
function boundaryPoints(mask){ const pts=[]; for(let y=0;y<h;y++) for(let x=0;x<w;x++){ const i=y*w+x; if(!mask[i]) continue; if(x===0||x===w-1||y===0||y===h-1||!mask[i-1]||!mask[i+1]||!mask[i-w]||!mask[i+w]) pts.push([x,y]); } return pts; }
function angleSortPoly(pts,cx,cy,target=28){ // robust approx: farthest boundary point in angular bins
  const bins=Array.from({length:target},()=>null); for(const [x,y] of pts){ let a=Math.atan2(y-cy,x-cx); if(a<0)a+=2*Math.PI; const bi=Math.min(target-1,Math.floor(a/(2*Math.PI)*target)); const d=(x-cx)*(x-cx)+(y-cy)*(y-cy); if(!bins[bi]||d>bins[bi].d) bins[bi]={x,y,d}; }
  return bins.filter(Boolean).map(p=>[p.x,p.y]);
}
function drawBoundary(img,mask,col,thick=2){ const b=boundaryPoints(mask); for(const [x,y] of b){ for(let yy=y-thick+1;yy<=y+thick-1;yy++) for(let xx=x-thick+1;xx<=x+thick-1;xx++) if(xx>=0&&xx<w&&yy>=0&&yy<h){ const di=(yy*w+xx)*4; img[di]=col[0];img[di+1]=col[1];img[di+2]=col[2];img[di+3]=255; } } }
function drawText(img,x,y,text,col){ // tiny 3x5 bitmap labels
 const font={A:['111','101','111','101','101'],B:['110','101','110','101','110'],C:['111','100','100','100','111'],D:['110','101','101','101','110'],E:['111','100','110','100','111'],G:['111','100','101','101','111'],I:['111','010','010','010','111'],L:['100','100','100','100','111'],M:['101','111','111','101','101'],N:['101','111','111','111','101'],O:['111','101','101','101','111'],P:['111','101','111','100','100'],R:['110','101','110','101','101'],T:['111','010','010','010','010'],W:['101','101','111','111','101'],_:['000','000','000','000','000']};
 let cx=x; for(const ch of text){ const pat=font[ch]||font._; for(let yy=0;yy<5;yy++) for(let xx=0;xx<3;xx++) if(pat[yy][xx]==='1'){ const px=cx+xx,py=y+yy; if(px>=0&&px<w&&py>=0&&py<h){ const di=(py*w+px)*4; img[di]=col[0];img[di+1]=col[1];img[di+2]=col[2];img[di+3]=255; } } cx+=4; }
}
const order=['date_weather','analog_dial','bottom_digital','world_map']; const displayNames={date_weather:'date/weather panel',analog_dial:'analog dial',bottom_digital:'bottom digital panel',world_map:'world map panel'};
const base={w,h,data:Buffer.from(data)}; const overlay={w,h,data:Buffer.from(data)};
const colors={date_weather:[255,0,255], analog_dial:[0,255,255], bottom_digital:[255,255,0], world_map:[0,255,0]};
const regions=[]; const variance={};
for(const name of order){ if(!panels[name]) continue; const mask=panels[name].mask; const p=propsFromMask(mask); const col=fillColor(mask); const ignored=name==='world_map';
  if(!ignored){ for(let i=0;i<N;i++) if(mask[i]){ base.data[4*i]=col[0];base.data[4*i+1]=col[1];base.data[4*i+2]=col[2];base.data[4*i+3]=255; } }
  drawBoundary(overlay.data,mask,colors[name], name==='world_map'?2:1); drawText(overlay.data,p.minx,Math.max(0,p.miny-8),ignored?'IGNORED':name.split('_')[0].toUpperCase(),colors[name]);
  const pts=boundaryPoints(mask); const poly=angleSortPoly(pts,p.cx,p.cy,name==='analog_dial'?36:28);
  regions.push({name:displayNames[name], ignored, bbox:[p.minx,p.miny,p.w,p.h], centroid:[+p.cx.toFixed(2),+p.cy.toFixed(2)], fill_color:hex(col), polygon:poly});
}
writePNG(output, base);
if (DEBUG) {
  writePNG(path.join(outdir, outStem + '.overlay.png'), overlay);
  fs.writeFileSync(path.join(outdir, outStem + '.regions.json'), JSON.stringify(regions,null,2));
}
console.log('Classified regions:'); for(const r of regions) console.log(`${r.name}${r.ignored?' (ignored)':''}: bbox=${JSON.stringify(r.bbox)} centroid=${JSON.stringify(r.centroid)} fill=${r.fill_color} polygon_pts=${r.polygon.length}`);
console.log('Wrote blanked background ->', output);
}
