import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { desenhar, semDesenho } from './sem_desenho.mjs';

// Cada etapa do TESTE DE GPU do MAPA DE TESTES tira mesmo o que diz, na estação em que ele a
// mede: com ela o quadro parado muda, ou faz menos chamadas (a sombra guardada é a mesma
// imagem), e volta idêntico sem ela. Etapa que não muda nada mediria ruído e diria "de graça".
const cfg = JSON.parse(readFileSync(new URL('../../dados/mapa_testes.json', import.meta.url), 'utf8'));
// Cada estação em partes de até POR_TESTE etapas, para o CI as repartir entre os jobs.
const POR_TESTE = 8;
const casos = cfg.versoes.completo.gpu.flatMap(({ estacao, etapas }) => Array.from({ length: Math.ceil(etapas.length / POR_TESTE) }, (_, i) =>
  ({ estacao, parte: i + 1, etapas: etapas.slice(i * POR_TESTE, (i + 1) * POR_TESTE) })));
for (const { estacao, parte, etapas } of casos) test(`MAPA DE TESTES: cada etapa da GPU em ${estacao} tira algo do quadro e devolve, parte ${parte}`, async ({ page }) => {
  test.setTimeout(600_000);
  const erros = [];
  page.on('pageerror', (e) => erros.push(e.stack ?? e.message));
  await semDesenho(page);
  await page.setViewportSize({ width: 180, height: 400 });
  await page.goto('/?ensaio=1&debug=1', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__GALAPAGO__?.mapaTestes?.(), null, { timeout: 300_000 });
  const chegou = await page.evaluate((l) => window.__GALAPAGO__.mapaTestes().visitar(l), cfg.estacoes.find((e) => e.id === estacao));
  expect(chegou.pronto).toBe(true);
  // A densidade do S24: com 2 (a desta janela) o jogo não tem antisserrilhado para a etapa tirar.
  await page.evaluate(() => window.__GALAPAGO__.pipeline.setDpr(1.75));
  await desenhar(page, true);
  const medir = () => page.evaluate((ids) => {
    const g = window.__GALAPAGO__, t = g.testeGpu, gl = g.pipeline.renderer.getContext();
    const ler = (etapa) => {
      etapa?.porQuadro?.();
      g.invalidarSombra('e2e');
      t.desenharParado();
      const px = new Uint8Array(gl.drawingBufferWidth * gl.drawingBufferHeight * 4);
      gl.readPixels(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight, gl.RGBA, gl.UNSIGNED_BYTE, px);
      return px;
    };
    // Os desenhos da cena do jogo: os passes de tela têm uma cena de uma malha só.
    const r = g.pipeline.renderer, desenha = r.renderBufferDirect;
    const naCena = () => {
      let n = 0;
      r.renderBufferDirect = function (...a) { let o = a[4]; while (o.parent) o = o.parent; if (o.children.length > 1) n++; return desenha.apply(this, a); };
      t.desenharParado();
      r.renderBufferDirect = desenha;
      return n;
    };
    const dif = (a, b) => a.reduce((n, v, i) => n + (v !== b[i]), 0), chamadas = () => g.pipeline.getStats().calls;
    ler();
    const todas = t.etapas(), base = ler(), cheio = chamadas(), firme = dif(base, ler());
    return { firme, cheia: naCena(), etapas: ids.map((id) => {
      const e = todas.find((x) => x.id === id);
      if (!e) return { id, falta: true };
      const desfazer = e.aplicar(), mudou = dif(base, ler(e)), menos = cheio - chamadas(), sobra = id === 'quadro-vazio' ? naCena() : 0;
      desfazer();
      return { id, mudou, menos, sobra, voltou: dif(base, ler()) };
    }) };
  }, etapas);
  // O que a etapa tira pode estar entre dois anéis (na margem, o contato é só o que o lobo parado faz na
  // corrente): a que não mudou nada tem mais três instantes do jogo para mudar. Firme e devolvida, sempre.
  const semEfeito = new Set(etapas);
  for (let vez = 0; semEfeito.size && vez < 4; vez++) {
    if (vez) await page.waitForTimeout(1500);
    const r = await medir();
    expect(r.firme).toBe(0);
    expect(r.cheia).toBeGreaterThan(0);
    expect(r.etapas.filter((e) => e.sobra), 'o quadro vazio ainda desenha a cena').toEqual([]);
    expect(r.etapas.filter((e) => e.falta || e.voltou !== 0), JSON.stringify(r.etapas)).toEqual([]);
    for (const e of r.etapas) if (e.mudou > 0 || e.menos > 0) semEfeito.delete(e.id);
  }
  // Na margem a cheia cobre o rio, e o espelho de plantas só serve a rio e lago: ali ele não pode mudar nem custar nada.
  const semRio = estacao === 'margem' ? ['agua-espelho', 'agua-espelho-refeito'] : [];
  expect([...semEfeito].sort()).toEqual(etapas.filter((id) => semRio.includes(id)).sort());
  expect(erros).toEqual([]);
});
