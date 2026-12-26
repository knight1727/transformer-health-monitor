// Minimal headless Chrome/Edge driver over the DevTools protocol, so the report needs no extra packages.
import { spawn } from 'node:child_process';
import { mkdtempSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const found = [process.env.CHROME, 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', '/usr/bin/google-chrome'].find((p) => p && existsSync(p));

export async function withPage(fn) {
  const proc = spawn(found, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${mkdtempSync(join(tmpdir(), 'thm-'))}`, '--no-first-run', 'about:blank']);
  try {
    const ws = new WebSocket(await new Promise((ok, bad) => {
      proc.stderr.on('data', (d) => { const m = /ws:\/\/\S+/.exec(d); if (m) ok(m[0]); });
      proc.once('error', bad);
      setTimeout(() => bad(new Error('Browser did not start')), 15e3).unref();
    }));
    await new Promise((ok) => ws.addEventListener('open', ok, { once: true }));
    let id = 0, session;
    const waiting = new Map();
    ws.addEventListener('message', (e) => {
      const m = JSON.parse(e.data), w = waiting.get(m.id);
      if (w) { waiting.delete(m.id); m.error ? w.bad(new Error(m.error.message)) : w.ok(m.result); }
    });
    const send = (method, params = {}) => new Promise((ok, bad) => { waiting.set(++id, { ok, bad }); ws.send(JSON.stringify({ id, method, params, sessionId: session })); });
    const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
    session = (await send('Target.attachToTarget', { targetId, flatten: true })).sessionId;
    const evaluate = async (expression) => {
      const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
      return r.result.value;
    };
    const until = async (expression) => {
      for (let i = 0; i < 100; i++) { if (await evaluate(expression)) return; await new Promise((r) => setTimeout(r, 100)); }
      throw new Error(`Timed out: ${expression}`);
    };
    const go = async (url) => { await send('Page.navigate', { url }); await until(`location.href.startsWith(${JSON.stringify(url.split('#')[0])}) && document.readyState === 'complete'`); };
    await fn({ send, evaluate, until, go });
    ws.close();
  } finally { proc.kill(); }
}
