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
  const servidor = spawn('pnpm', ['exec', 'vite', '--host', '127.0.0.1', '--port', String(porta), '--strictPort', '--bypass-lock'], { cwd: web, stdio: 'ignore', detached: true });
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
    // Neva `neveHoras` pela regra da superfície, e o céu abre.
    if (c.neveHoras) {
      await p.evaluate((h) => {
        const G = window.__GALAPAGO__;
        G.clima.forcar('chuva', -5);
        window.__laco.anda(1);
        for (let i = 0; i < h; i++) G.superficie.passo(3600, { ...G.clima.estado, neve: 1, chuva: 0 }, 3, 3.25);
        G.clima.forcar('limpo');
        window.__laco.anda(2);
        // Ela some e volta: num salto a luz da neve chega de uma vez (`NeveDaVista`).
        G.corpo.pos.x += 320;
        window.__laco.anda(1);
        G.corpo.pos.x -= 320;
        window.__laco.anda(4);
      }, c.neveHoras);
    }
    for (const f of c.fotos) {
      const r = await p.evaluate(async ({ f, em }) => {
        const G = window.__GALAPAGO__, { porNoJogo } = await import('/bench/corpos_pagina.ts'), [fx, fz] = f.foco ?? [0, 0];
        const triangulos = await porNoJogo(f.pecas, em[0], em[1]);
        G.corpo.pos.x = (em[0] + fx - G.origem.x) * 32;
        G.corpo.pos.y = (em[1] + fz - G.origem.y) * 32;
        G.rig.zoomBy(f.altura / G.rig.height);
        for (let i = 0; i < (f.quadros ?? 4); i++) { G.world.wolf.root.visible = false; window.__laco.anda(1); }
        // O último quadro, com a câmera firme no meio da cena.
        const r = G.world.wolf.root.position;
        G.rig.focusOn(r.x, r.y + G.world.wolf.foot + 0.5, r.z);
        G.world.wolf.root.visible = false;
        // Mais perto que a pinça deixa, só para ver a forma.
        if (f.altura < 6) { G.rig.height = f.altura; G.rig.updateProjection(); }
        G.testeGpu.desenharParado();
        return { url: document.querySelector('canvas').toDataURL('image/png'), triangulos, quadro: G.pipeline.getStats(), foco: [r.x, r.z] };
      }, { f, em: c.em });
      grava(f.nome, r.url);
      console.log(f.nome, JSON.stringify({ triangulos: r.triangulos, quadro: { chamadas: r.quadro.calls, triangulos: r.quadro.triangles }, foco: r.foco }));
    }
    for (const f of c.filmes ?? []) {
      // Cada quadro do filme é um do jogo: a sombra e a grama seguem o corpo.
      await p.evaluate(async ({ f, em }) => {
        const G = window.__GALAPAGO__, { porNoJogo } = await import('/bench/corpos_pagina.ts');
        await porNoJogo(f.pecas, em[0], em[1]);
        G.corpo.pos.x = (em[0] + (f.foco?.[0] ?? 0) - G.origem.x) * 32;
        G.corpo.pos.y = (em[1] + (f.foco?.[1] ?? 0) - G.origem.y) * 32;
        G.rig.zoomBy(f.altura / G.rig.height);
        G.world.wolf.root.visible = false;
        window.__laco.anda(3);
      }, { f, em: c.em });
      for (let i = 0; i < f.quadros; i++) {
        const url = await p.evaluate(async ({ f, em, i }) => {
          const G = window.__GALAPAGO__, { filmar } = await import('/bench/corpos_pagina.ts'), r = G.world.wolf.root;
          filmar(em[0], em[1], i / f.fps, 1 / f.fps);
          r.visible = false;
          window.__laco.anda(1);
          G.rig.focusOn(r.position.x, r.position.y + G.world.wolf.foot + 0.5, r.position.z);
          G.testeGpu.desenharParado();
          return document.querySelector('canvas').toDataURL('image/png');
        }, { f, em: c.em, i });
        grava(`${f.nome}_${String(i).padStart(2, '0')}`, url);
      }
      console.log(f.nome, f.quadros);
    }
    await p.close();
  }
} finally {
  await b.close();
}
process.exit(0);
