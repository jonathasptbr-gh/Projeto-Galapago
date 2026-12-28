/**
 * A água em 1/3 da tela, no jogo: a tela que gira, o MODO, o contexto perdido e o chunk que chega andando mantêm a lâmina
 * certa, sem programa novo; e com desenho de verdade só a água muda, nos dois modos.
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
  await page.goto('/?ensaio=1', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__GALAPAGO__?.mapaTestes?.(), null, { timeout: 300_000 });
  const noBoot = await page.evaluate(() => window.__GALAPAGO__.pipeline.renderer.info.programs.filter((p) => ['agua_prof', 'agua_menor'].includes(p.name)).length);
  const ir = () => page.evaluate((l) => window.__GALAPAGO__.mapaTestes().visitar(l), estacoes.find((e) => e.id === estacao));
  await ir();
  return { erros, noBoot, ir };
};
/** O estado da água depois de um quadro do jogo. */
const agua = (page) => page.evaluate(async () => {
  for (let i = 0; i < 3; i++) await new Promise((ok) => requestAnimationFrame(ok));
  const g = window.__GALAPAGO__, r = g.pipeline.renderer, alvo = g.alvoDaAgua(), t = g.pipeline.target, laminas = [];
  let cena = g.world.sun;
  while (cena.parent) cena = cena.parent;
  cena.traverse((o) => { if (o.name === 'lago_rio' || o.name === 'pocas_relevo') laminas.push(o); });
  return {
    alvo: alvo ? [alvo.width, alvo.height] : null, cena: [t.width, t.height],
    compor: [...new Set(laminas.map((o) => 'AGUA_COMPOR' in o.material.defines))], plana: [...new Set(laminas.map((o) => 'AGUA_PLANA' in o.material.defines))], malhas: laminas.filter((o) => o.name === 'lago_rio').map((o) => o.uuid),
    programas: r.info.programs.length, quebrados: r.info.programs.filter((p) => p.diagnostics?.runnable === false).length, erro: r.getContext().getError(),
  };
});
const terco = ([w, h]) => [Math.round(w / 3), Math.round(h / 3)];
const tocar = (page, id) => page.evaluate((id) => document.getElementById(id).click(), id);

test('ÁGUA: girar a tela, trocar o MODO, andar e perder o contexto não deixam lâmina velha nem água por compilar', async ({ page }) => {
  test.setTimeout(400_000);
  const { erros, noBoot, ir } = await abrir(page, 'lago');
  // O rio e lago, a poça e a profundidade: prontos com a tela de carregamento ainda na frente.
  expect(noBoot).toBe(3);
  const a = await agua(page), certo = (x) => expect(x).toMatchObject({ alvo: terco(x.cena), compor: [true], quebrados: 0, erro: 0 });
  certo(a);

  const tela = page.viewportSize();
  await page.setViewportSize({ width: tela.height, height: tela.width });
  await page.waitForFunction(([w]) => window.__GALAPAGO__.pipeline.target.width !== w, a.cena);
  const c = await agua(page);
  certo(c);
  expect(c.cena[0]).toBeGreaterThan(c.cena[1]);
  expect(c.programas).toBe(a.programas);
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
  certo(e);
  // De volta ao lago: onde o passeio parou depende do Worker.
  await ir();

  // No ARTÍSTICO a água é a plana, também em 1/3 e com os programas prontos no toque; na volta, a de antes, sem programa novo.
  const lamina = () => page.evaluate(() => ['agua_contorno', 'agua_menor'].map((n) => window.__GALAPAGO__.pipeline.renderer.info.programs.filter((p) => p.name === n).length));
  expect(await lamina()).toEqual([2, 2]);
  await page.evaluate(() => { document.getElementById('modo').click(); window.__noToque = ['agua_contorno', 'agua_menor'].map((n) => window.__GALAPAGO__.pipeline.renderer.info.programs.filter((p) => p.name === n).length); });
  expect(await page.evaluate(() => window.__noToque)).toEqual([4, 4]);
  const f = await agua(page);
  certo(f);
  expect([f.plana, await lamina()]).toEqual([[true], [4, 4]]);
  await tocar(page, 'modo');
  const h = await agua(page);
  certo(h);
  expect([h.programas, h.plana, await lamina()]).toEqual([f.programas, [false], [4, 4]]);

  await page.evaluate(() => { window.__perda = window.__GALAPAGO__.pipeline.renderer.getContext().getExtension('WEBGL_lose_context'); window.__perda.loseContext(); });
  await page.waitForTimeout(500);
  await page.evaluate(() => window.__perda.restoreContext());
  await page.waitForFunction(() => !window.__GALAPAGO__.pipeline.renderer.getContext().isContextLost());
  // Uma vez, o three apaga objetos do contexto que se foi, e o WebGL reclama.
  await agua(page);
  certo(await agua(page));
  expect(erros.filter((x) => !/context/i.test(x))).toEqual([]);
});

/** O mesmo quadro parado, cru (sem o passe final, que espalha a cor): a água cheia e em 1/3. */
const comparar = () => {
  const g = window.__GALAPAGO__, t = g.testeGpu, r = g.pipeline.renderer, gl = r.getContext(), w = gl.drawingBufferWidth, h = gl.drawingBufferHeight;
  // A água cheia é a base; 'agua' tira a água do quadro.
  const escolhida = g.aguaMenor.escolha;
  const etapas = t.etapas(), cru = g.pipeline.passeFinalCru();
  const foto = (id) => {
    g.aguaMenor.escolha = id === 'terco' ? escolhida : 0;
    const volta = id === 'agua' && etapas.find((e) => e.id === id).aplicar(), px = new Uint8Array(w * h * 4);
    // A mistura dos dois mapas de sombra segue o relógio: a foto a refaz.
    g.invalidarSombra('e2e');
    t.desenharParado();
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
    const alvo = g.alvoDaAgua();
    let pintou = 0;
    if (alvo) {
      const a = new Uint8Array(alvo.width * alvo.height * 4);
      r.readRenderTargetPixels(alvo, 0, 0, alvo.width, alvo.height, a, undefined, 2);
      for (let i = 3; i < a.length; i += 4) if (a[i]) pintou++;
    }
    if (volta) volta();
    return { px, pintou };
  };
  // Sem o triângulo da profundidade (`agua_prof`), a água roda também atrás da pedra.
  const semProfundidade = (f) => {
    const desenha = gl.drawArrays;
    gl.drawArrays = function (modo, de, n) { if (n !== 3 || gl.getParameter(gl.VIEWPORT)[2] === w) desenha.call(this, modo, de, n); };
    try { return f(); } finally { delete gl.drawArrays; }
  };
  // O espelho de plantas se refaz a cada foto: refeito só na foto sem água, ele ficaria vazio nas seguintes.
  const { cada } = g.aguaEspelho, parado = cada.parado;
  cada.parado = 1;
  for (const id of ['agua', 'terco', null]) foto(id);
  const cheia = foto().px, sem = foto('agua').px, nivel = (a, b, i) => Math.max(...[0, 1, 2].map((k) => Math.abs(a[i * 4 + k] - b[i * 4 + k])));
  const agua = Array.from({ length: w * h }, (_, i) => nivel(cheia, sem, i) > 0);
  // Com o que a planta e a pedra escondem: na beira do junco, a água mais perto pode não aparecer.
  const laminas = new Set();
  let cena = g.world.sun;
  while (cena.parent) cena = cena.parent;
  cena.traverse((o) => { if (o.name === 'lago_rio' || o.name === 'pocas_relevo') laminas.add(o.material); });
  for (const m of laminas) m.depthTest = false;
  const nua = foto().px, inteira = agua.map((x, i) => x || nivel(nua, sem, i) > 0);
  for (const m of laminas) m.depthTest = true;
  // A linha d'água sai da distância filtrada, que lê até um pixel do alvo pequeno, 3 da tela.
  // Em cima do que tapa a água, só conta a que se vê.
  const perto = (i, n) => { const mapa = inteira[i] ? agua : inteira; for (let y = -n; y <= n; y++) for (let x = -n; x <= n; x++) if (mapa[i + y * w + x]) return true; return false; };
  const v = { tela: w * h, agua: agua.filter(Boolean).length };
  const { px, pintou } = foto('terco');
  Object.assign(v, { pintou, semProf: semProfundidade(() => foto('terco').pintou), mudou: 0, oito: 0, muito: 0, fora: 0 });
  for (let i = 0; i < w * h; i++) {
    const k = nivel(cheia, px, i);
    if (!k) continue;
    v.mudou++;
    if (k > 8) v.oito++;
    if (k > 24) v.muito++;
    // Um nível ou dois são água tão rala que escondê-la não muda nada.
    if (k > 2 && !agua[i] && !perto(i, 3)) v.fora++;
  }
  v.voltou = foto().px.every((x, i) => x === cheia[i]);
  cru();
  g.aguaMenor.escolha = escolhida;
  cada.parado = parado;
  return v;
};

for (const modo of ['natural', 'artistico']) test(`ÁGUA, ${modo}: em 1/3 ela roda em menos pixels, atrás da pedra não roda, e fora dela nada muda`, async ({ page }) => {
  test.setTimeout(400_000);
  await page.setViewportSize({ width: 240, height: 420 });
  const { erros } = await abrir(page, 'pedras');
  if (modo === 'artistico') await tocar(page, 'modo');
  await desenhar(page, true);
  const v = await page.evaluate(comparar);
  await desenhar(page, false);
  console.log('água em 1/3 nas pedras', modo, JSON.stringify(v));
  expect(v.agua / v.tela).toBeGreaterThan(0.05);
  // A profundidade do que tapa a água poupa pixel.
  expect(v.pintou / v.semProf, 'a água roda atrás da pedra').toBeLessThan(0.97);
  expect(v.pintou * 9 / v.agua).toBeGreaterThan(0.9);
  expect(v.pintou * 9 / v.agua).toBeLessThan(1.45);
  expect(v.mudou).toBeGreaterThan(0);
  expect(v.muito / v.agua, 'a água mudou de cara').toBeLessThan(0.03);
  expect(v.fora, 'mudou fora da água').toBe(0);
  expect(v.voltou, 'a água cheia volta idêntica').toBe(true);
  expect(erros).toEqual([]);
});
