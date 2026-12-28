import { crc32 } from 'node:zlib';

/** Örnek veri ve testler için sıkıştırmasız ZIP. mode, Unix dosya türünü (ör. sembolik bağlantı) dener. */
export function sampleZip(files: { name: string; data: string | Buffer; mode?: number }[]): Buffer {
  const locals: Buffer[] = [], central: Buffer[] = [];
  let offset = 0;
  for (const f of files) {
    const name = Buffer.from(f.name), data = Buffer.from(f.data as string), crc = crc32(data);
    const common = Buffer.alloc(26);
    common.writeUInt16LE(20, 0); common.writeUInt16LE(0x0800, 2); common.writeUInt16LE(0x21, 8); common.writeUInt32LE(crc, 10); common.writeUInt32LE(data.length, 14); common.writeUInt32LE(data.length, 18); common.writeUInt16LE(name.length, 22);
    const local = Buffer.concat([Buffer.from('PK\x03\x04', 'latin1'), common, name, data]);
    const tail = Buffer.alloc(14);
    tail.writeUInt32LE((((f.mode ?? 0o100644) << 16) >>> 0), 6); tail.writeUInt32LE(offset, 10);
    central.push(Buffer.concat([Buffer.from('PK\x01\x02', 'latin1'), Buffer.from([20, 3]), common, tail, name]));
    locals.push(local); offset += local.length;
  }
  const dir = Buffer.concat(central), end = Buffer.alloc(22);
  end.write('PK\x05\x06', 'latin1'); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10); end.writeUInt32LE(dir.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, dir, end]);
}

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
