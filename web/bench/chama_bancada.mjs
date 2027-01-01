// Ensaio da chama com volume: o jogo aberto e parado, à espera de ordens por HTTP. O relógio é virtual: só anda quando se pede.
//   node web/bench/chama_bancada.mjs <dist> <porta> [largura altura escala]
//   POST /js      corpo: função assíncrona em JS que roda na página; devolve JSON
//   POST /foto    {saida, giro, inclina, altura, foco:[x,y,z], passos}
import { createServer } from 'node:http';
import { abrirChromium, abrirPreview } from '../../tools/navegador.mjs';

const [dist, porta, largura = '360', altura = '640', escala = '2'] = process.argv.slice(2);
const url = new URL(await abrirPreview(dist));
url.searchParams.set('semente', process.env.SEMENTE ?? '42');
if (process.env.ONDE) { const [x, z] = process.env.ONDE.split(','); url.searchParams.set('x', x); url.searchParams.set('z', z); }
const b = await abrirChromium();
const p = await b.newPage({ viewport: { width: Number(largura), height: Number(altura) }, deviceScaleFactor: Number(escala) });
p.on('pageerror', (e) => console.error('erro', e.message));
p.on('console', (m) => { if (m.type() === 'error') console.error(m.text().slice(0, 600)); });
await p.addInitScript(() => {
  const raf = window.requestAnimationFrame.bind(window);
  const B = (window.__B = { manual: false, fila: [], agora: 0, desenha: true, quadros: 0, camera: null });
  window.requestAnimationFrame = (f) => (B.manual ? (B.fila.push(f), 1) : raf((t) => { B.agora = t; f(t); }));
  let g;
  Object.defineProperty(window, '__GALAPAGO__', { configurable: true, get: () => g, set(v) {
    g = v;
    const o = v.pipeline.render.bind(v.pipeline);
    v.pipeline.render = (...a) => { if (!B.desenha) return; B.quadros++; return o(...a); };
  } });
  // `n` quadros de `dt` s; sem desenho, só o último.
  B.anda = async (n, dt, desenha) => {
    for (let i = 0; i < n; i++) {
      B.desenha = desenha || i === n - 1;
      B.agora += dt * 1000;
      for (const f of B.fila.splice(0)) f(B.agora);
      if (i % 20 === 19) await new Promise((r) => setTimeout(r, 0));
    }
  };
  B.olha = ({ giro = 0, inclina = -45, altura = 10, foco }) => {
    const r = g.rig;
    // O foco fica onde se pede: ela pode estar fora da tela.
    const para = () => { if (foco) { r.focus.set(...foco); r.ela.set(...foco); } };
    r.elasticFollow = para;
    r.manterNaVista = para;
    r.setHeight(altura);
    Object.defineProperty(r, 'pitch', { configurable: true, get: () => inclina * Math.PI / 180, set() {} });
    Object.defineProperty(r, 'ajustePitch', { configurable: true, get: () => 0, set() {} });
    Object.defineProperty(r, 'yaw', { configurable: true, get: () => giro * Math.PI / 180, set() {} });
    para();
    r.updateProjection();
  };
});
await p.goto(url.href, { waitUntil: 'domcontentloaded', timeout: 60_000 });
await p.waitForFunction(() => window.__B.quadros >= 4 || document.querySelector('#loading.err'), null, { timeout: 240_000 });
await p.evaluate(() => { window.__B.manual = true; });
await p.waitForTimeout(300);
await p.addStyleTag({ content: 'body > *:not(:has(canvas)):not(canvas) { visibility: hidden !important }' });
console.log('pronto');
createServer((q, r) => {
  let c = '';
  q.on('data', (d) => { c += d; });
  q.on('end', async () => {
    try {
      if (q.url === '/foto') {
        const o = JSON.parse(c);
        const d = await p.evaluate(async (o) => {
          const B = window.__B;
          B.olha(o);
          // O quadro se lê na mesma tarefa em que se desenha: o buffer não se guarda.
          await B.anda(o.passos ?? 2, o.dt ?? 0.033, true);
          return window.__GALAPAGO__.pipeline.renderer.domElement.toDataURL('image/png');
        }, o);
        (await import('node:fs')).writeFileSync(o.saida, Buffer.from(d.split(',')[1], 'base64'));
        r.end('ok\n');
      } else r.end(JSON.stringify(await p.evaluate(`(async () => { const G = window.__GALAPAGO__, B = window.__B; ${c} })()`)) + '\n');
    } catch (e) { r.statusCode = 500; r.end(`${e.message}\n`); }
  });
}).listen(Number(porta), '127.0.0.1');
