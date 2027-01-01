// Top-down debug render of the baked map (roads, facilities, grid) -> shots/debug-map.png
import { chromium } from 'playwright-core';
import { readFileSync } from 'node:fs';
const m = JSON.parse(readFileSync('public/map.json', 'utf8'));
const extra = process.argv[2] ? JSON.parse(readFileSync(process.argv[2], 'utf8')) : {};
const S = 0.8, W = Math.round((m.bounds.maxX - m.bounds.minX) * S), H = Math.round((m.bounds.maxZ - m.bounds.minZ) * S);
const html = `<body style="margin:0"><canvas id=c width=${W} height=${H}></canvas><script>
const m=${JSON.stringify(m)};const ex=${JSON.stringify(extra)};const S=${S};
const c=document.getElementById('c').getContext('2d');
const X=x=>(x-m.bounds.minX)*S,Z=z=>(z-m.bounds.minZ)*S;
c.fillStyle='#e8efd8';c.fillRect(0,0,${W},${H});
for(const a of m.areas){c.fillStyle=a.k=='water'?'#9cc8ee':'#bfe0a0';c.beginPath();for(let i=0;i<a.p.length;i+=2)c[i?'lineTo':'moveTo'](X(a.p[i]),Z(a.p[i+1]));c.fill();}
c.fillStyle='#bbb';for(const b of m.buildings){c.beginPath();for(let i=0;i<b.p.length;i+=2)c[i?'lineTo':'moveTo'](X(b.p[i]),Z(b.p[i+1]));c.fill();}
const cols={primary:['#d33',4],secondary:['#e93',3],tertiary:['#c90',2.5],residential:['#777',1.6],unclassified:['#777',1.6],service:['#aaa',0.8],footway:['#cde',0.5],cycleway:['#8b8',0.8],motorway:['#408',4],motorway_link:['#408',2]};
for(const r of m.roads){const s=cols[r.k]||['#aaa',0.6];c.strokeStyle=s[0];c.lineWidth=s[1];c.beginPath();for(let i=0;i<r.p.length;i+=2)c[i?'lineTo':'moveTo'](X(r.p[i]),Z(r.p[i+1]));c.stroke();}
for(const r of m.waterways){c.strokeStyle='#59f';c.lineWidth=4;c.beginPath();for(let i=0;i<r.p.length;i+=2)c[i?'lineTo':'moveTo'](X(r.p[i]),Z(r.p[i+1]));c.stroke();}
c.font='11px sans-serif';
const fc={cafe:'#a52',hospital:'#f0f',clinic:'#f0f',fire:'#f00',police:'#00f',school:'#0a0',library:'#0a0',townhall:'#000',market:'#f80',food:'#ccc',bank:'#aa0'};
for(const f of m.facilities){c.fillStyle=fc[f.k];c.beginPath();c.arc(X(f.x),Z(f.z),f.k=='food'?2:5,0,7);c.fill();if(f.k!='food'&&f.k!='bank'&&f.k!='school'){c.fillStyle='#000';c.fillText(f.n.slice(0,22),X(f.x)+6,Z(f.z)+3);}}
for(const p of (ex.paths||[])){c.strokeStyle=p.c;c.lineWidth=3;c.beginPath();for(let i=0;i<p.p.length;i+=2)c[i?'lineTo':'moveTo'](X(p.p[i]),Z(p.p[i+1]));c.stroke();}
for(const p of (ex.points||[])){c.fillStyle=p.c;c.beginPath();c.arc(X(p.x),Z(p.z),7,0,7);c.fill();c.fillStyle='#000';c.fillText(p.t||'',X(p.x)+8,Z(p.z));}
// 200m grid labels
c.strokeStyle='rgba(0,0,0,.15)';c.lineWidth=1;c.fillStyle='#000';
for(let x=Math.ceil(m.bounds.minX/200)*200;x<m.bounds.maxX;x+=200){c.beginPath();c.moveTo(X(x),0);c.lineTo(X(x),${H});c.stroke();c.fillText(x,X(x)+2,10);}
for(let z=Math.ceil(m.bounds.minZ/200)*200;z<m.bounds.maxZ;z+=200){c.beginPath();c.moveTo(0,Z(z));c.lineTo(${W},Z(z));c.stroke();c.fillText(z,2,Z(z)-2);}
</script></body>`;
const browser = await chromium.launch({ executablePath: process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe' });
const page = await browser.newPage({ viewport: { width: W, height: H } });
await page.setContent(html);
await page.screenshot({ path: 'shots/debug-map.png' });
await browser.close();
