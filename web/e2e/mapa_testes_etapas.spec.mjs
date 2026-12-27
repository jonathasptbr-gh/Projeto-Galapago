import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { desenhar, semDesenho } from './sem_desenho.mjs';

// Cada etapa do TESTE DE GPU do MAPA DE TESTES tira mesmo o que diz, na estação em que ele a
// mede: com ela o quadro parado muda, ou faz menos chamadas (a sombra guardada é a mesma
// imagem), e volta idêntico sem ela. Etapa que não muda nada mediria ruído e diria "de graça".
const cfg = JSON.parse(readFileSync(new URL('../../dados/mapa_testes.json', import.meta.url), 'utf8'));
// Cada estação em partes de até POR_TESTE etapas, para o CI as repartir entre os jobs.
const POR_TESTE = 8;
const ROTEIROS = { completo: 'MAPA DE TESTES', agua: 'TESTE DA ÁGUA' };
// Longe da montanha a pedra do chão já não pinta nada: a etapa mede o programa menor, e o que se prova é que ele entrou.
// Também a troca de alvo não pinta nada: a etapa mede o preço dela.
const MESMA_IMAGEM = { agua: { vagalumes: ['chao-sem-pedra', 'agua-troca'], lago: ['agua-troca'] } };
const SEM_PROGRAMA = ['agua-troca'];
// Com os mesmos contatos zerados, a água menor pinta o mesmo que a inteira.
const IGUAL_A = { 'agua-enxuta': 'agua-contato', 'agua-lastro': 'agua-contato' };
const casos = Object.entries(ROTEIROS).flatMap(([versao, nome]) => cfg.versoes[versao].gpu.flatMap(({ estacao, etapas }) => Array.from({ length: Math.ceil(etapas.length / POR_TESTE) }, (_, i) =>
  ({ versao, nome, estacao, parte: i + 1, etapas: etapas.slice(i * POR_TESTE, (i + 1) * POR_TESTE), mesmaImagem: MESMA_IMAGEM[versao]?.[estacao] ?? [] }))));
for (const { versao, nome, estacao, parte, etapas, mesmaImagem } of casos) test(`${nome}: cada etapa da GPU em ${estacao} tira algo do quadro e devolve, parte ${parte}`, async ({ page }) => {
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
  await page.evaluate((ids) => window.__GALAPAGO__.testeGpu.prepararAgua(ids), cfg.versoes[versao].gpu.find((g) => g.estacao === estacao).etapas);
  const medir = () => page.evaluate(({ ids, igualA }) => {
    const g = window.__GALAPAGO__, t = g.testeGpu, gl = g.pipeline.renderer.getContext();
    // Como no teste do aparelho: o espelho de plantas da referência se refaz em todo desenho.
    g.aguaEspelho.cada = { girando: 1, andando: 1, parado: 1 };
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
    const lidas = {}, compilou = (id) => r.info.programs.some((p) => p.cacheKey.includes(`|teste:${id}|`));
    const todas = t.etapas(), base = ler(), cheio = chamadas(), firme = dif(base, ler());
    return { firme, cheia: naCena(), etapas: ids.map((id) => {
      const e = todas.find((x) => x.id === id);
      if (!e) return { id, falta: true };
      const desfazer = e.aplicar(), px = lidas[id] = ler(e), mudou = dif(base, px), menos = cheio - chamadas(), sobra = id === 'quadro-vazio' ? naCena() : 0;
      desfazer();
      return { id, mudou, menos, sobra, voltou: dif(base, ler()), compilou: compilou(id), ...(igualA[id] ? { fora: dif(lidas[igualA[id]], px) } : {}) };
    }) };
  }, { ids: etapas, igualA: IGUAL_A });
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
    expect(r.etapas.filter((e) => e.fora), 'a água menor não pinta o mesmo que a inteira').toEqual([]);
    for (const e of r.etapas.filter((x) => x.id in IGUAL_A || mesmaImagem.includes(x.id) && !SEM_PROGRAMA.includes(x.id))) expect(e.compilou, e.id).toBe(true);
    for (const e of r.etapas.filter((x) => SEM_PROGRAMA.includes(x.id))) expect(e.menos, `${e.id}: não fez nada a mais`).toBeLessThan(0);
    for (const e of r.etapas) if (e.mudou > 0 || e.menos > 0 || mesmaImagem.includes(e.id)) semEfeito.delete(e.id);
  }
  expect([...semEfeito]).toEqual([]);
  expect(erros).toEqual([]);
});

// Pelo TESTE DE GPU de verdade: todo quadro da referência faz as mesmas chamadas, também o primeiro depois de
// uma etapa, e todo quadro de uma etapa as dela. Bloco de sombra solto e remontado entre as duas entraria na medida.
for (const { estacao, etapas } of cfg.versoes.completo.gpu.filter((g) => g.etapas.includes('sombra-copas'))) test(`MAPA DE TESTES: as chamadas da GPU em ${estacao} não mudam no meio da medida`, async ({ page }) => {
  test.setTimeout(600_000);
  await semDesenho(page);
  await page.setViewportSize({ width: 180, height: 400 });
  await page.goto('/?ensaio=1&debug=1', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__GALAPAGO__?.mapaTestes?.(), null, { timeout: 300_000 });
  expect((await page.evaluate((l) => window.__GALAPAGO__.mapaTestes().visitar(l), cfg.estacoes.find((e) => e.id === estacao))).pronto).toBe(true);
  await page.evaluate((ids) => {
    const g = window.__GALAPAGO__, t = g.testeGpu, quadro = t.teste.quadro, registrar = t.teste.registrar;
    let item = null;
    window.__chamadas = [];
    t.teste.quadro = function (...a) { return (item = quadro.apply(this, a)); };
    t.teste.registrar = function (...a) { window.__chamadas.push([item.par, item.etapa?.id ?? null, g.pipeline.getStats().calls]); return registrar.apply(this, a); };
    // Um desenho por quadro: a conta é a de cada um, sem o primeiro sumir na rajada.
    t.exigirPainel = false;
    t.iniciar({ aquecerMs: 0, medirMs: 0, aquecerQuadros: 40, medirQuadros: 1, rajada: 1, intercalado: { blocos: 4, quadros: 2, descartar: 1 } }, ids);
  }, etapas);
  await page.waitForFunction(() => window.__GALAPAGO__.testeGpu.teste.estado === 'fim', null, { timeout: 300_000 });
  const lido = await page.evaluate(() => window.__chamadas);
  for (const id of etapas) {
    const doPar = lido.filter(([par]) => par === id), conta = (e) => [...new Set(doPar.filter(([, x]) => x === e).map(([,, n]) => n))];
    expect(conta(null), `referência de ${id}`).toHaveLength(1);
    expect(conta(id), id).toHaveLength(1);
  }
});
