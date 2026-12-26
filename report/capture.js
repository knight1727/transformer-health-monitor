// High-resolution greyscale screenshots of the running dashboard (needs npm start).
import { readFileSync, writeFileSync } from 'node:fs';
import { withPage } from './chrome.js';
const base = 'http://127.0.0.1:4310', password = JSON.parse(readFileSync('data/accounts.json', 'utf8')).engineer;

async function shot(name, { width, height, scale = 3, hash, prepare = '', clip }) {
  await withPage(async ({ send, evaluate, until, go }) => {
    await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: scale, mobile: false });
    await go(`${base}/`);
    await evaluate(`fetch('/api/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({user:'engineer',password:${JSON.stringify(password)}})}).then(r=>{if(!r.ok)throw Error(r.status)})`);
    await go(`${base}/?s=1#${hash}`);
    await until(`document.querySelector('#outlook svg') && document.querySelector('#trend svg')`);
    await evaluate(`document.documentElement.style.filter='grayscale(1) contrast(1.15)';document.documentElement.style.scrollbarWidth='none';${prepare}`);
    await new Promise((r) => setTimeout(r, 900));
    const box = clip ? await evaluate(`(()=>{const b=document.querySelector(${JSON.stringify(clip)}).getBoundingClientRect();return {x:b.x+scrollX,y:b.y+scrollY,width:b.width,height:b.height,scale:1}})()`) : { x: 0, y: 0, width, height, scale: 1 };
    const { data } = await send('Page.captureScreenshot', { format: 'png', clip: box, captureBeyondViewport: true });
    writeFileSync(`report/figures/${name}.png`, Buffer.from(data, 'base64'));
  });
}
await Promise.all([
  shot('dashboard', { width: 1440, height: 1000, hash: 'TX-03' }),
  shot('forecast', { width: 1100, height: 1000, hash: 'TX-01', clip: 'section[aria-labelledby=out-h]',
    prepare: `const k=document.getElementById('k');k.value=125;k.dispatchEvent(new Event('input'));` }),
  shot('mobile', { width: 375, height: 812, hash: 'TX-02' }),
]);
