import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { semDesenho } from './sem_desenho.mjs';

// TESTE DE LIMITES: o roteiro curto (a mata e o lago na cheia: o aquecimento, duas rodadas em ida e volta e as etapas
// da GPU na pior) roda até o fim no mundo de ensaio e volta ao save intacto. Só durante a vazão se desenha de verdade, e a
// prova olha por fora do jogo: antes de cada cerca houve um quadro inteiro de chamadas e a tela tinha imagem. O
// SwiftShader não diz nada do FPS.
const erros = [];
let antes;

const abriu = async (page) => {
  await page.waitForFunction(() => window.__GALAPAGO__ || document.querySelector('#loading.err'), null, { timeout: 300_000 });
  await expect(page.locator('#loading')).toHaveClass(/off/);
};
const lugar = (page) => page.evaluate(() => {
  const r = JSON.parse(window.__GALAPAGO__.registro());
  return [r.janela.semente, r.janela.origem[0] + r.corpo.pos[0] / 32, r.janela.origem[1] + r.corpo.pos[1] / 32].map(Math.round);
});
/** Vai ao ensaio, espera a volta e devolve o resultado; `noQuadro`: o que fazer no 2º quadro da vazão; `soGpu`: só o último passo, as etapas da GPU. */
const rodar = async (page, { noQuadro = '', soGpu = false } = {}) => {
  await page.evaluate(() => { document.getElementById('mapaTestesTela')?.remove(); for (const k of ['prova', 'janelas', 'presa', 'faltam']) sessionStorage.removeItem(k); window.__GALAPAGO__.irAoMapaTestes('limitesCurto'); });
  await page.waitForURL(/ensaio=1/, { timeout: 120_000 });
  await page.waitForFunction(() => window.__GALAPAGO__?.mapaTestes?.(), null, { timeout: 300_000 });
  const chegada = await page.evaluate(({ f, soGpu }) => {
    const m = window.__GALAPAGO__.mapaTestes();
    if (soGpu) {
      m.roteiro.splice(0, m.roteiro.length - 1);
      const olhar = () => { if (m.ctx.testeGpu.teste.progresso.feito > 1) document.getElementById('mapaTestesCancelar').click(); else requestAnimationFrame(olhar); };
      olhar();
    }
    window.__olharVazao(new Function('n', f));
    return window.__ls0;
  }, { f: noQuadro && `if (n === 2) { ${noQuadro} }`, soGpu });
  await page.waitForURL((u) => !u.searchParams.has('ensaio'), { timeout: 900_000 });
  await abriu(page);
  const volta = await page.evaluate(() => ({ ls: window.__ls0, r: window.__GALAPAGO__.mapaTestesResultado().mapa_testes, ...Object.fromEntries(['prova', 'janelas', 'presa', 'faltam'].map((k) => [k, JSON.parse(sessionStorage.getItem(k))])) }));
  // Nada se gravou no ensaio, e o jogador está onde estava.
  expect(volta.ls).toBe(chegada);
  expect(await lugar(page)).toEqual(antes);
  return volta;
};

test.beforeEach(async ({ page }) => {
  erros.length = 0;
  page.on('pageerror', (e) => erros.push(e.stack ?? e.message));
  page.on('console', (m) => { if (m.type() === 'error') erros.push(m.text()); });
  await semDesenho(page);
  await page.setViewportSize({ width: 180, height: 320 });
  // O armazenamento de cada carga, antes de o jogo gravar algo, e a testemunha da vazão.
  await page.addInitScript(() => {
    window.__ls0 = JSON.stringify(Object.entries(localStorage).sort());
    window.__olharVazao = (aoQuadro) => {
      const m = window.__GALAPAGO__.mapaTestes(), { vazao } = m.ctx, P = WebGL2RenderingContext.prototype, gl = window.__GALAPAGO__.pipeline.renderer.getContext();
      const comecar = vazao.comecar.bind(vazao), nada = Object.fromEntries(Object.keys(window.__glReal).map((f) => [f, P[f]])), lugares = [], janelas = [], faltam = [];
      vazao.comecar = (plano, aoFim) => {
        janelas.push(m.ctx.janela());
        sessionStorage.setItem('janelas', JSON.stringify(janelas));
        // Bloco de sombra por montar são chamadas a mais, que mudam de uma visita para a outra.
        const b = window.__GALAPAGO__.blocosSombra;
        faltam.push(b.pendentes + b.juntas.faltam);
        sessionStorage.setItem('faltam', JSON.stringify(faltam));
        // A hora da cena fica presa na medida: adiantada 1 h, o jogo normal a deixa, e a medida a traz de volta.
        if (janelas.length === 1) {
          const { cena } = m.roteiro[m.passoAtual].estacao, t = window.__GALAPAGO__.tempo, e = t.estado(), hora = () => Number(t.estado().hora.toFixed(2));
          t.pularPara({ estacao: e.estacao, diaDaEstacao: e.diaDaEstacao, hora: cena.hora + 1 });
          m.ctx.manter(cena, false);
          const solta = hora();
          m.ctx.manter(cena, true);
          sessionStorage.setItem('presa', JSON.stringify([cena.hora, solta, hora()]));
        }
        const quadros = [];
        let chamadas = 0;
        lugares.push(quadros);
        for (const [f, real] of Object.entries(window.__glReal)) P[f] = function (...a) { chamadas++; return real.apply(this, a); };
        gl.fenceSync = (...a) => {
          const alvo = gl.getParameter(gl.FRAMEBUFFER_BINDING), w = gl.drawingBufferWidth, linha = new Uint8Array(w * 4);
          gl.bindFramebuffer(gl.FRAMEBUFFER, null);
          gl.readPixels(0, gl.drawingBufferHeight >> 1, w, 1, gl.RGBA, gl.UNSIGNED_BYTE, linha);
          gl.bindFramebuffer(gl.FRAMEBUFFER, alvo);
          quadros.push({ chamadas, cores: new Set(new Uint32Array(linha.buffer)).size });
          chamadas = 0;
          sessionStorage.setItem('prova', JSON.stringify(lugares));
          aoQuadro(quadros.length);
          return P.fenceSync.apply(gl, a);
        };
        comecar(plano, (erro) => {
          Object.assign(P, nada);
          delete gl.fenceSync;
          aoFim(erro);
        });
      };
    };
  });
  await page.goto('/?semente=42', { waitUntil: 'domcontentloaded' });
  await abriu(page);
  await page.evaluate(() => Object.assign(window.__GALAPAGO__.corpo, { _autoEspera: 1e9, autonomia: 'parado' }));
  antes = await lugar(page);
});

test.afterEach(() => expect(erros).toEqual([]));

test('TESTE DE LIMITES: o aquecimento, duas rodadas em ordens opostas com a mesma cena, só quadro desenhado na conta, o que pesa na pior e a volta ao save', async ({ page }) => {
  await expect(page.locator('#grupoMedicao #testeLimites')).toHaveText('TESTE DE LIMITES (≈6 MIN)');
  // No jogo normal o teste nem existe.
  expect(await page.evaluate(() => window.__GALAPAGO__.mapaTestes())).toBeNull();
  const { r, prova, janelas, presa, faltam } = await rodar(page);
  expect(faltam, 'blocos de sombra por montar no começo de cada medida').toEqual([0, 0, 0, 0, 0]);
  // O aquecimento é a primeira medida: na mata, às 10 h.
  expect(presa).toEqual([10, 11, 10]);
  expect([r.estado, r.roteiro]).toEqual(['fim', 'limitesCurto']);
  // O aquecimento na mata e as rodadas, ida e volta.
  expect(r.visitas.map((v) => [v.estacao, v.rodada])).toEqual([['e-copas', null], ['e-copas', 0], ['e-agua', 0], ['e-agua', 1], ['e-copas', 1]]);
  expect(prova).toHaveLength(5);
  r.visitas.forEach((v, i) => {
    // A cena é a pedida (a cheia no lago), e todo quadro enviado foi terminado, contado pela GPU e visto pela testemunha.
    expect(v.aviso, `${v.estacao} ${v.rodada}`).toBeNull();
    expect(v.sem_desenho).toBe(0);
    expect(v.trechos.map((t) => [t.acalmando, t.quadros])).toEqual([[true, 1], [false, 3], [false, 3]]);
    expect([v.enviados, v.provados, v.enviados_na_prova]).toEqual([7, 7, 7]);
    expect(prova[i]).toHaveLength(7);
    for (const q of prova[i]) {
      // Um quadro da cena, não só o passe final, e uma imagem, não uma cor chapada.
      expect(q.chamadas).toBeGreaterThan(40);
      expect(q.cores).toBeGreaterThan(10);
    }
    expect(v.real).toMatchObject({ quadros: 6, fps: expect.any(Number) });
    expect(v.real.fps).toBeGreaterThan(0);
    expect([v.firmou, v.no_degrau]).toEqual([true, true]);
    for (const t of v.trechos) for (const k of ['carga_gpu_ms', 'carga_cpu_ms']) expect(t[k], k).toBeGreaterThan(0);
  });
  // A mesma estação, vinda de lugares diferentes, cai na mesma janela e desenha a mesma cena.
  expect(janelas).toHaveLength(5);
  for (const k of [1, 4]) expect(janelas[k], `mata ${k}`).toEqual(janelas[0]);
  expect(janelas[3], 'lago').toEqual(janelas[2]);
  expect(janelas[0]).not.toEqual(janelas[2]);
  const custo = (id, rodada) => r.visitas.find((v) => v.estacao === id && v.rodada === rodada).custo;
  for (const id of ['e-copas', 'e-agua']) {
    expect(Math.abs(custo(id, 0).chamadas - custo(id, 1).chamadas), id).toBeLessThanOrEqual(6);
    expect(Math.abs(custo(id, 0).triangulos / custo(id, 1).triangulos - 1), id).toBeLessThan(0.03);
  }

  // O resumo: as duas estações, as duas rodadas e a margem.
  const e = r.resumo;
  expect(e.rodadas).toEqual([0, 1]);
  expect(e.estacoes.map((x) => x.estacao).sort()).toEqual(['e-agua', 'e-copas']);
  for (const x of e.estacoes) {
    expect(x.rodadas).toHaveLength(2);
    expect(x.faixa[0]).toBeLessThanOrEqual(x.fps);
    expect(x.faixa[1]).toBeGreaterThanOrEqual(x.fps);
  }
  expect(e.rodada_pct[0]).toBe(0);
  // As etapas da GPU foram à de menos FPS, com a carga fixa nas duas pontas e a sombra contada nas visitas.
  expect(r.gpu.map((g) => [g.estacao, g.estado, g.aviso])).toEqual([[e.estacoes[0].estacao, 'fim', null]]);
  expect(r.gpu[0].resultado.etapas.map((x) => x.id).sort()).toEqual(['ceu', 'lobo']);
  expect(Object.keys(r.gpu[0].carga_ms)).toEqual(['inicio', 'fim']);
  expect(r.gpu[0].pesa).toEqual(expect.any(Array));
  expect(r.energia.economia).toBe('não informada');
  expect(r.estacoes.map((x) => x.id)).toContain('e-tudo');

  // A tela abre na volta, em português, e o BAIXAR leva tudo.
  const tela = page.locator('#mapaTestesTela');
  for (const parte of ['TESTE DE LIMITES', 'GRAMA E COPAS: MATA FECHADA', 'em cada rodada', 'antes de medir, esquentou por', 'QUANTO CONFIAR', 'cada rodada em relação à primeira', '⚠ economia de energia não informada']) await expect(tela).toContainText(parte);
  const [arquivo] = await Promise.all([page.waitForEvent('download'), page.evaluate(() => document.getElementById('mapaTestesBaixar').click())]);
  expect(arquivo.suggestedFilename()).toMatch(/^galapago-teste-de-limites-/);
  expect(JSON.parse(readFileSync(await arquivo.path(), 'utf8')).mapa_testes.resumo).toEqual(e);
});

test('TESTE DE LIMITES: cancelar na vazão ou nas etapas da GPU, ou o app no fundo, volta ao save com o que mediu', async ({ page }) => {
  for (const [motivo, noQuadro] of [
    ['cancelado', "document.getElementById('mapaTestesCancelar').click()"],
    ['app em segundo plano', "Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true }); document.dispatchEvent(new Event('visibilitychange'))"],
  ]) await test.step(`${motivo} no meio da vazão`, async () => {
    const { r, prova } = await rodar(page, { noQuadro });
    expect([r.estado, r.motivo, r.resumo, r.gpu]).toEqual(['interrompido', motivo, null, []]);
    // Parou ali: nenhum quadro a mais.
    expect(prova.map((q) => q.length)).toEqual([2]);
    await expect(page.locator('#mapaTestesTela')).toContainText(`interrompido (${motivo})`);
    await expect(page.locator('#mapaTestesTela')).toContainText('nenhuma rodada chegou ao fim');
  });
  await test.step('cancelado no meio das etapas da GPU', async () => {
    const { r } = await rodar(page, { soGpu: true });
    expect([r.estado, r.motivo, r.gpu.map((g) => g.estado)]).toEqual(['interrompido', 'cancelado', ['interrompido']]);
  });
});
