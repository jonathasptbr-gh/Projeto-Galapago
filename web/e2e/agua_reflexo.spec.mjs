/**
 * O reflexo da água, com desenho de verdade: o espelho de plantas (`agua_espelho.ts`) pinta o lago e, com a câmera
 * andando, o alvo de um quadro atrás dá a mesma imagem que o refeito; e o animal aparece inteiro na poça.
 */
import { readFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import { semDesenho } from './sem_desenho.mjs';

const { estacoes } = JSON.parse(readFileSync(new URL('../../dados/mapa_testes.json', import.meta.url), 'utf8'));

/** Quantos pixels mudam mais de 4 níveis: sem o espelho, e com o alvo de um passo atrás no lugar do refeito. */
const espelhoNoLago = () => {
  const G = window.__GALAPAGO__, E = G.aguaEspelho, r = G.pipeline.renderer, g = r.getContext(), P = WebGL2RenderingContext.prototype;
  const parados = Object.fromEntries(Object.keys(window.__glReal).map((f) => [f, P[f]])), ritmo = E.cada, foco = G.rig.focus.clone();
  Object.assign(P, window.__glReal);
  let lamina;
  G.world.wolf.root.parent.traverse((o) => { if (o.name === 'lago_rio') lamina ??= o; });
  const w = g.drawingBufferWidth, h = g.drawingBufferHeight;
  const refaz = (sim) => { const n = sim ? 1 : Infinity; E.cada = { girando: n, andando: n, parado: n }; };
  const foto = () => {
    // A mistura dos dois mapas de sombra segue o relógio, e os feitos sem desenho estão vazios: a foto a refaz.
    G.invalidarSombra('e2e');
    G.testeGpu.desenharParado();
    const px = new Uint8Array(w * h * 4);
    g.readPixels(0, 0, w, h, g.RGBA, g.UNSIGNED_BYTE, px);
    return px;
  };
  const mudam = (a, b) => { let n = 0; for (let i = 0; i < a.length; i += 4) if (Math.max(...[0, 1, 2].map((k) => Math.abs(a[i + k] - b[i + k]))) > 4) n++; return n; };
  refaz(true);
  G.testeGpu.desenharParado();
  const gasto = { ...E.gasto };
  G.rig.focusOn(foco.x + 0.12, foco.y, foco.z + 0.07);
  refaz(false);
  const atrasado = foto(), { uAguaEspelhoLigado: ligado } = r.properties.get(lamina.material).uniforms;
  ligado.value = 0;
  const sem = foto();
  ligado.value = 1;
  refaz(true);
  const refeito = foto();
  E.cada = ritmo;
  G.rig.focusOn(foco.x, foco.y, foco.z);
  Object.assign(P, parados);
  return { gasto, reflexo: mudam(refeito, sem), atraso: mudam(refeito, atrasado), tela: w * h };
};

test('ÁGUA: o espelho de plantas pinta o lago, e andando o alvo de um quadro atrás serve', async ({ page }) => {
  const erros = [];
  page.on('console', (m) => { if (m.type() === 'error') erros.push(m.text()); });
  await semDesenho(page);
  await page.goto('/?ensaio=1', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__GALAPAGO__?.mapaTestes?.(), null, { timeout: 300_000 });
  await page.evaluate((l) => window.__GALAPAGO__.mapaTestes().visitar(l), estacoes.find((e) => e.id === 'lago'));
  const r = await page.evaluate(espelhoNoLago);
  console.log('espelho no lago', JSON.stringify(r));
  expect(r.gasto.chamadas).toBeGreaterThan(5);
  expect(r.gasto.chamadas, 'uma chamada por planta, não por chunk').toBeLessThan(60);
  expect(r.reflexo / r.tela, 'sem o reflexo a imagem mudaria').toBeGreaterThan(0.01);
  expect(r.atraso / r.reflexo, 'o reflexo treme ao andar').toBeLessThan(0.05);
  expect(erros).toEqual([]);
});

/** Leva o animal ao meio da poça mais larga perto dele. */
const naPoca = () => {
  const G = window.__GALAPAGO__, a = G.agua, L = a.largura, cx = Math.round(G.corpo.pos.x / 32), cz = Math.round(G.corpo.pos.y / 32);
  let onde = null, melhor = 0;
  for (let z = Math.max(3, cz - 25); z < Math.min(a.altura - 4, cz + 25); z++) for (let x = Math.max(3, cx - 25); x < Math.min(L - 3, cx + 25); x++) {
    let n = 0;
    for (let dz = -1; dz <= 3; dz++) for (let dx = -2; dx <= 2; dx++) if (a.agua[(z + dz) * L + x + dx] > 0.02) n++;
    if (n - Math.hypot(x - cx, z - cz) * 0.01 > melhor) { melhor = n - Math.hypot(x - cx, z - cz) * 0.01; onde = [x, z]; }
  }
  if (onde) [G.corpo.pos.x, G.corpo.pos.y] = onde.map((v) => (v + 0.5) * 32);
  G.corpo.olhar.x = 1;
  G.corpo.olhar.y = 0;
  return melhor;
};

/** O mesmo quadro com e sem o reflexo do animal: quantos pixels mudam, em que retângulo, e o do reflexo (px da tela). Só desenha enquanto lê. */
const reflexoDoAnimal = () => {
  const G = window.__GALAPAGO__, r = G.pipeline.renderer, g = r.getContext(), P = WebGL2RenderingContext.prototype;
  const parados = Object.fromEntries(Object.keys(window.__glReal).map((f) => [f, P[f]]));
  Object.assign(P, window.__glReal);
  let lamina;
  G.world.wolf.root.parent.traverse((o) => { if (o.name === 'pocas_relevo') lamina = o; });
  const w = g.drawingBufferWidth, h = g.drawingBufferHeight;
  const foto = () => {
    G.invalidarSombra('e2e');
    G.testeGpu.desenharParado();
    const px = new Uint8Array(w * h * 4);
    g.readPixels(0, 0, w, h, g.RGBA, g.UNSIGNED_BYTE, px);
    return px;
  };
  const com = foto(), c = r.properties.get(lamina.material).uniforms.uAguaCorpoCaixa.value, [x, y, mx, my] = [c.x, c.y, -1 / c.z, 1 / c.w];
  c.set = () => { c.x = c.y = c.z = c.w = 0; return c; };
  const sem = foto();
  delete c.set;
  Object.assign(P, parados);
  let n = 0;
  const m = [w, h, 0, 0];
  for (let i = 0; i < com.length; i += 4) {
    if (Math.max(...[0, 1, 2].map((k) => Math.abs(com[i + k] - sem[i + k]))) <= 6) continue;
    const px = (i / 4) % w, py = Math.floor(i / 4 / w);
    n++;
    m[0] = Math.min(m[0], px); m[1] = Math.min(m[1], py); m[2] = Math.max(m[2], px); m[3] = Math.max(m[3], py);
  }
  return { n, mudou: m, caixa: [(x - mx + 1) * w / 2, (y - my + 1) * h / 2, (x + mx + 1) * w / 2, (y + my + 1) * h / 2], tela: w * h };
};

test('ÁGUA: o animal do jogador aparece inteiro na poça, parado e depois de andar', async ({ page }) => {
  await semDesenho(page);
  await page.goto('/?ensaio=1', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__GALAPAGO__?.mapaTestes?.(), null, { timeout: 300_000 });
  const campo = estacoes.find((e) => e.id === 'campo');
  await page.evaluate((l) => window.__GALAPAGO__.mapaTestes().visitar(l), { ...campo, yaw: 0, cena: { clima: 'tempestade', mes: 1, hora: 13, poca: true } });
  expect(await page.evaluate(naPoca), 'células de água em volta dele').toBeGreaterThan(12);
  for (const anda of [0, 0.7]) {
    await page.evaluate((d) => { window.__GALAPAGO__.corpo.pos.x -= d * 32; }, anda);
    // A malha das poças acompanha a câmera nova em pedaços.
    await page.evaluate(() => new Promise((r) => { let n = 40; const f = () => (n-- ? requestAnimationFrame(f) : r()); f(); }));
    const r = await page.evaluate(reflexoDoAnimal);
    console.log(`animal na poça, andou ${anda} u`, JSON.stringify(r));
    expect(r.n, 'pixels do reflexo').toBeGreaterThan(300);
    // Sem corte na borda e sem rastro: o que muda cabe, com folga, no retângulo do lugar de agora.
    for (const k of [0, 1]) {
      expect(r.mudou[k]).toBeGreaterThan(r.caixa[k] + 2);
      expect(r.mudou[k + 2]).toBeLessThan(r.caixa[k + 2] - 2);
    }
    // Deitado na tela, o corpo ocupa a maior parte da largura do retângulo.
    expect((r.mudou[2] - r.mudou[0]) / (r.caixa[2] - r.caixa[0])).toBeGreaterThan(0.45);
    // O custo: uma leitura por pixel, só ali.
    expect((r.caixa[2] - r.caixa[0]) * (r.caixa[3] - r.caixa[1]) / r.tela, 'parte da tela').toBeLessThan(0.06);
  }
});
