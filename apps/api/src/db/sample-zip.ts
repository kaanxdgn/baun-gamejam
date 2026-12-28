import { writeZip as sampleZip } from '../common/zip';

export { sampleZip };

/** Tarayıcıda oynanan küçük örnek oyun: sepetle düşen zeytinleri topla. */
export const sampleGame = (title: string, color: string) => sampleZip([
  { name: 'index.html', data: `<!doctype html><html lang="tr"><meta charset="utf-8"><title>${title}</title><link rel="stylesheet" href="oyun.css"><canvas id="c" width="640" height="400"></canvas><p>Sol ve sağ ok tuşları veya fareyle sepeti oynat.</p><script src="oyun.js"></script></html>` },
  { name: 'oyun.css', data: `body{margin:0;background:${color};color:#fff;font:16px system-ui;text-align:center}p{display:inline-block;margin:12px;padding:6px 12px;background:#1b1b1b}canvas{display:block;margin:auto;max-width:100%;background:#1b1b1bcc}` },
  { name: 'oyun.js', data: `const c=document.getElementById('c'),g=c.getContext('2d');let x=320,puan=0,can=3,d=[],t=0,yon=0;
onkeydown=e=>{if(e.key==='ArrowLeft')yon=-1;if(e.key==='ArrowRight')yon=1};onkeyup=()=>yon=0;c.onpointermove=e=>x=e.offsetX*640/c.clientWidth;
function kare(){x=Math.max(40,Math.min(600,x+yon*7));if(can>0&&++t%45===0)d.push({x:30+Math.random()*580,y:0});g.clearRect(0,0,640,400);
g.fillStyle='#c9d86a';d=d.filter(o=>{o.y+=2.5+puan*.05;g.beginPath();g.ellipse(o.x,o.y,9,13,0,0,7);g.fill();if(o.y>360&&Math.abs(o.x-x)<45){puan++;return false}if(o.y>400){can--;return false}return true});
g.fillStyle='#f0e2c0';g.fillRect(x-40,365,80,22);g.fillStyle='#fff';g.font='20px system-ui';g.fillText('Puan '+puan+'   Can '+Math.max(0,can),16,28);if(can<=0)g.fillText('Bitti! Yeniden başlatmak için sayfayı yenile',120,200);else requestAnimationFrame(kare)}kare();` },
]);
