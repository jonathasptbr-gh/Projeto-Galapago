/**
 * A água em menos pixels (⚙ › ÁGUA), no jogo: a troca, a tela que gira, o MODO, o contexto perdido e o chunk que chega andando
 * mantêm a lâmina certa, sem programa novo; e com desenho de verdade só a água muda, em 2/3 e em 1/3.
 */
import { readFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import { desenhar, semDesenho } from './sem_desenho.mjs';

const { estacoes } = JSON.parse(readFileSync(new URL('../../dados/mapa_testes.json', import.meta.url), 'utf8'));
const abrir = async (page, estacao) => {
  const erros = [];
  page.on('pageerror', (e) => erros.push(e.stack ?? e.message));
  page.on('console', (m) => { if (m.type() === 'error') erros.push(m.text()); });
  await semDesenho(page);
  await page.goto('/?ensaio=1&debug=1', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__GALAPAGO__?.mapaTestes?.(), null, { timeout: 300_000 });
  const noBoot = await page.evaluate(() => window.__GALAPAGO__.pipeline.renderer.info.programs.filter((p) => ['agua_prof', 'agua_menor'].includes(p.name)).length);
  await page.evaluate((l) => window.__GALAPAGO__.mapaTestes().visitar(l), estacoes.find((e) => e.id === estacao));
  return { erros, noBoot };
};
/** O estado da água depois de um quadro do jogo. */
const agua = (page) => page.evaluate(async () => {
  for (let i = 0; i < 3; i++) await new Promise((ok) => requestAnimationFrame(ok));
  const g = window.__GALAPAGO__, r = g.pipeline.renderer, alvo = g.alvoDaAgua(), t = g.pipeline.target, laminas = [];
  let cena = g.world.sun;
  while (cena.parent) cena = cena.parent;
  cena.traverse((o) => { if (o.name === 'lago_rio' || o.name === 'pocas_relevo') laminas.push(o); });
  return {
    alvo: alvo ? [alvo.width, alvo.height] : null, cena: [t.width, t.height], botao: document.getElementById('tamanhoAgua').textContent,
    compor: [...new Set(laminas.map((o) => 'AGUA_COMPOR' in o.material.defines))], malhas: laminas.filter((o) => o.name === 'lago_rio').map((o) => o.uuid),
    programas: r.info.programs.length, quebrados: r.info.programs.filter((p) => p.diagnostics?.runnable === false).length, erro: r.getContext().getError(),
  };
});
const parte = ([w, h], f) => [Math.round(w / f), Math.round(h / f)];
const tocar = (page, id) => page.evaluate((id) => document.getElementById(id).click(), id);

test('ÁGUA: trocar a opção, girar a tela, andar e perder o contexto não deixam lâmina velha nem compilam nada', async ({ page }) => {
  test.setTimeout(400_000);
  const { erros, noBoot } = await abrir(page, 'lago');
  // O rio e lago, a poça e a profundidade: prontos com a tela de carregamento ainda na frente.
  expect(noBoot).toBe(3);
  const a = await agua(page), certo = (x, f) => expect(x).toMatchObject({ alvo: parte(x.cena, f), compor: [true], quebrados: 0, erro: 0 });
  certo(a, 1.5);
  expect(a.botao).toBe('ÁGUA: 2/3');
  await tocar(page, 'tamanhoAgua');
  const b = await agua(page);
  certo(b, 3);
  expect([b.botao, b.programas]).toEqual(['ÁGUA: 1/3', a.programas]);

  const tela = page.viewportSize();
  await page.setViewportSize({ width: tela.height, height: tela.width });
  await page.waitForFunction(([w]) => window.__GALAPAGO__.pipeline.target.width !== w, b.cena);
  const c = await agua(page);
  certo(c, 3);
  expect(c.cena[0]).toBeGreaterThan(c.cena[1]);
  await page.setViewportSize(tela);
  await page.waitForFunction(([w]) => window.__GALAPAGO__.pipeline.target.width !== w, c.cena);

  // Andando: os chunks que chegam trazem malhas novas, com o mesmo material.
  const d = await agua(page);
  await page.evaluate(async () => {
    const { pos } = window.__GALAPAGO__.corpo;
    for (let i = 0; i < 240; i++) {
      pos.x += 16;
      await new Promise((ok) => requestAnimationFrame(ok));
    }
  });
  await expect.poll(async () => (await agua(page)).malhas.filter((m) => !d.malhas.includes(m)).length, { timeout: 60_000 }).toBeGreaterThan(0);
  const e = await agua(page);
  certo(e, 3);

  // Na pintura do ARTÍSTICO a água é a cheia; de volta ao NATURAL, a escolhida.
  await tocar(page, 'modo');
  expect(await agua(page)).toMatchObject({ alvo: null, compor: [false], quebrados: 0 });
  await tocar(page, 'modo');
  certo(await agua(page), 3);

  await page.evaluate(() => { window.__perda = window.__GALAPAGO__.pipeline.renderer.getContext().getExtension('WEBGL_lose_context'); window.__perda.loseContext(); });
  await page.waitForTimeout(500);
  await page.evaluate(() => window.__perda.restoreContext());
  await page.waitForFunction(() => !window.__GALAPAGO__.pipeline.renderer.getContext().isContextLost());
  // Uma vez, o three apaga objetos do contexto que se foi, e o WebGL reclama.
  await agua(page);
  certo(await agua(page), 3);
  expect(erros.filter((x) => !/context/i.test(x))).toEqual([]);
});

/** O mesmo quadro parado, cru (sem o passe final, que espalha a cor): cheia, 2/3 e 1/3. */
const comparar = () => {
  const g = window.__GALAPAGO__, t = g.testeGpu, r = g.pipeline.renderer, gl = r.getContext(), w = gl.drawingBufferWidth, h = gl.drawingBufferHeight;
  t.prepararAgua(['agua-2-3']);
  const etapas = t.etapas(), cru = g.pipeline.passeFinalCru();
  const foto = (id) => {
    const volta = id && etapas.find((e) => e.id === id).aplicar(), px = new Uint8Array(w * h * 4);
    t.desenharParado();
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
    const alvo = g.alvoDaAgua();
    let pintou = 0;
    if (alvo) {
      const a = new Uint8Array(alvo.width * alvo.height * 4);
      r.readRenderTargetPixels(alvo, 0, 0, alvo.width, alvo.height, a, undefined, 2);
      for (let i = 3; i < a.length; i += 4) if (a[i]) pintou++;
    }
    volta?.();
    return { px, pintou };
  };
  for (const id of ['agua', 'agua-2-3', 'agua-1-3', null]) foto(id);
  const cheia = foto().px, sem = foto('agua').px, nivel = (a, b, i) => Math.max(...[0, 1, 2].map((k) => Math.abs(a[i * 4 + k] - b[i * 4 + k])));
  const agua = Array.from({ length: w * h }, (_, i) => nivel(cheia, sem, i) > 0);
  const perto = (i) => { for (let y = -3; y <= 3; y++) for (let x = -3; x <= 3; x++) if (agua[i + y * w + x]) return true; return false; };
  const v = { tela: w * h, agua: agua.filter(Boolean).length };
  for (const id of ['agua-2-3', 'agua-1-3']) {
    const { px, pintou } = foto(id), d = (v[id] = { pintou, mudou: 0, muito: 0, fora: 0 });
    for (let i = 0; i < w * h; i++) {
      const k = nivel(cheia, px, i);
      if (!k) continue;
      d.mudou++;
      if (k > 24) d.muito++;
      // Um nível ou dois são água tão rala que escondê-la não muda nada.
      if (k > 2 && !agua[i] && !perto(i)) d.fora++;
    }
  }
  v.voltou = foto().px.every((x, i) => x === cheia[i]);
  cru();
  t.prepararAgua([]);
  return v;
};

test('ÁGUA: em 2/3 e em 1/3 ela roda em menos pixels, atrás da pedra não roda, e fora dela nada muda', async ({ page }) => {
  test.setTimeout(400_000);
  await page.setViewportSize({ width: 240, height: 420 });
  const { erros } = await abrir(page, 'pedras');
  await desenhar(page, true);
  const v = await page.evaluate(comparar);
  await desenhar(page, false);
  console.log('água em menos pixels nas pedras', JSON.stringify(v));
  expect(v.agua / v.tela).toBeGreaterThan(0.05);
  for (const [id, f] of [['agua-2-3', 1.5], ['agua-1-3', 3]]) {
    // Sem a profundidade no alvo menor, a água atrás das pedras rodaria à toa e passaria do teto.
    expect(v[id].pintou * f * f / v.agua, id).toBeGreaterThan(0.9);
    expect(v[id].pintou * f * f / v.agua, id).toBeLessThan(1.45);
    expect(v[id].mudou, id).toBeGreaterThan(0);
    expect(v[id].muito / v.agua, `${id}: a água mudou de cara`).toBeLessThan(0.03);
    expect(v[id].fora, `${id}: mudou fora da água`).toBe(0);
  }
  expect(v.voltou, 'a água cheia volta idêntica').toBe(true);
  expect(erros).toEqual([]);
});
