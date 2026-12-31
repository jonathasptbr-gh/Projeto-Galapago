// Os corpos dos animais (`src/corpos/`) em imagem: na bancada vazia ou postos no jogo aberto, no chão e na câmera dele.
//   node bench/corpos.mjs <cenas.json> <pasta>
// O JSON é uma lista: { "bancada": [{ "nome", ...Vista }] } ou { "url": "semente=42&x=..&z=..", "em": [x, z], "estacao": 3,
// "hora": 11, "tela": [w, h], "fotos": [{ "nome", "altura", "foco": [x, z], "pecas": [...] }] } (tipos em `corpos_pagina.ts`).
// O jogo roda pelo servidor de desenvolvimento, com o laço parado: cada foto anda poucos quadros, num relógio de mentira.
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { abrirChromium } from '../../tools/navegador.mjs';

const [arquivo, pasta] = process.argv.slice(2), web = fileURLToPath(new URL('../', import.meta.url));
const cenas = JSON.parse(readFileSync(arquivo, 'utf8'));
mkdirSync(pasta, { recursive: true });
let base = process.env.CORPOS_URL;
if (!base) {
  const porta = 5200 + (process.pid % 700);
  const servidor = spawn('pnpm', ['exec', 'vite', '--host', '127.0.0.1', '--port', String(porta), '--strictPort'], { cwd: web, stdio: 'ignore', detached: true });
  process.on('exit', () => { try { process.kill(-servidor.pid, 'SIGTERM'); } catch { /* já saiu */ } });
  base = `http://127.0.0.1:${porta}/`;
  for (let i = 0; i < 40; i++) {
    if (await fetch(base).then((r) => r.ok, () => false)) break;
    await new Promise((ok) => setTimeout(ok, 500));
  }
}
const grava = (nome, url) => writeFileSync(`${pasta}/${nome}.png`, Buffer.from(url.split(',')[1], 'base64'));
const b = await abrirChromium();
try {
  for (const c of cenas) {
    const [w, h] = c.tela ?? [390, 844], p = await b.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 2 });
    p.on('pageerror', (e) => console.error('erro da página:', e.message));
    if (c.bancada) {
      await p.route('**/bancada.html', (r) => r.fulfill({ contentType: 'text/html', body: '<!doctype html><body></body>' }));
      await p.goto(`${base}bancada.html`);
      for (const { nome, ...vista } of c.bancada) {
        const r = await p.evaluate(async (v) => (await import('/bench/corpos_pagina.ts')).bancada(v), vista);
        grava(nome, r.url);
        console.log(nome, JSON.stringify({ triangulos: r.triangulos, chamadas: r.chamadas }));
      }
      await p.close();
      continue;
    }
    await p.addInitScript(() => {
      const laco = { parado: false, fila: [], agora: 0 }, pede = window.requestAnimationFrame.bind(window);
      window.requestAnimationFrame = (f) => (laco.parado ? laco.fila.push(f) : pede(f));
      laco.anda = (n) => { for (let i = 0; i < n; i++) { laco.agora += 33; for (const f of laco.fila.splice(0)) f(laco.agora); } };
      window.__laco = laco;
    });
    await p.goto(`${base}?${c.url}`);
    await p.waitForFunction(() => window.__GALAPAGO__?.world?.wolf, null, { timeout: 180_000, polling: 300 });
    await p.evaluate(({ em, estacao, hora, dia }) => {
      const G = window.__GALAPAGO__;
      if (estacao !== undefined) G.tempo.pularPara({ estacao, diaDaEstacao: dia ?? 14, hora: hora ?? 11 });
      G.corpo.pos.x = (em[0] - G.origem.x) * 32;
      G.corpo.pos.y = (em[1] - G.origem.y) * 32;
    }, c);
    // O jogo assenta: chunks, estação e sombra. Daí em diante, quadro a quadro.
    await p.waitForTimeout(c.espera ?? 9000);
    await p.evaluate(() => { window.__laco.agora = performance.now(); window.__laco.parado = true; });
    await p.waitForTimeout(700);
    for (const f of c.fotos) {
      const r = await p.evaluate(async ({ f, em, neve }) => {
        const G = window.__GALAPAGO__, { porNoJogo } = await import('/bench/corpos_pagina.ts'), [fx, fz] = f.foco ?? [0, 0];
        const triangulos = await porNoJogo(f.pecas, em[0], em[1], neve ?? 0);
        G.corpo.pos.x = (em[0] + fx - G.origem.x) * 32;
        G.corpo.pos.y = (em[1] + fz - G.origem.y) * 32;
        G.rig.zoomBy(f.altura / G.rig.height);
        for (let i = 0; i < (f.quadros ?? 4); i++) { G.world.wolf.root.visible = false; window.__laco.anda(1); }
        // O último quadro, com a câmera firme no meio da cena.
        const r = G.world.wolf.root.position;
        G.rig.focusOn(r.x, r.y + G.world.wolf.foot + 0.5, r.z);
        G.world.wolf.root.visible = false;
        G.testeGpu.desenharParado();
        return { url: document.querySelector('canvas').toDataURL('image/png'), triangulos, quadro: G.pipeline.getStats(), foco: [r.x, r.z] };
      }, { f, em: c.em, neve: c.neve });
      grava(f.nome, r.url);
      console.log(f.nome, JSON.stringify({ triangulos: r.triangulos, quadro: { chamadas: r.quadro.calls, triangulos: r.quadro.triangles }, foco: r.foco }));
    }
    await p.close();
  }
} finally {
  await b.close();
}
process.exit(0);
