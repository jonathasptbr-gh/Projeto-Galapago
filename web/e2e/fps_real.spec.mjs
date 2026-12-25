import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { semDesenho } from './sem_desenho.mjs';

// FPS REAL SEM LIMITE: o roteiro curto (o campo, com o possível nas duas pontas, e a mata) roda até o fim no mundo
// de ensaio e volta ao save intacto. Só durante a vazão se desenha de verdade, e a prova olha por fora do
// jogo: antes de cada cerca houve um quadro inteiro de chamadas e a tela tinha imagem. O SwiftShader não diz
// nada do FPS.
test('FPS REAL: roda até o fim, só conta quadro desenhado, e cancelar ou o app no fundo voltam ao save', async ({ page }) => {
  const erros = [];
  page.on('pageerror', (e) => erros.push(e.stack ?? e.message));
  page.on('console', (m) => { if (m.type() === 'error') erros.push(m.text()); });
  await semDesenho(page);
  await page.setViewportSize({ width: 180, height: 320 });
  // O armazenamento de cada carga, antes de o jogo gravar algo, e a testemunha da vazão.
  await page.addInitScript(() => {
    window.__ls0 = JSON.stringify(Object.entries(localStorage).sort());
    window.__olharVazao = (aoQuadro = () => {}) => {
      const { vazao } = window.__GALAPAGO__.mapaTestes().ctx, P = WebGL2RenderingContext.prototype, gl = window.__GALAPAGO__.pipeline.renderer.getContext();
      const comecar = vazao.comecar.bind(vazao), nada = Object.fromEntries(Object.keys(window.__glReal).map((f) => [f, P[f]]));
      const lugares = JSON.parse(sessionStorage.getItem('prova') ?? '[]');
      vazao.comecar = (plano, aoFim) => {
        const quadros = [];
        let chamadas = 0;
        lugares.push(quadros);
        for (const [f, real] of Object.entries(window.__glReal)) P[f] = function (...a) { chamadas++; return real.apply(this, a); };
        gl.fenceSync = (...a) => {
          const antes = gl.getParameter(gl.FRAMEBUFFER_BINDING), w = gl.drawingBufferWidth, linha = new Uint8Array(w * 4);
          gl.bindFramebuffer(gl.FRAMEBUFFER, null);
          gl.readPixels(0, gl.drawingBufferHeight >> 1, w, 1, gl.RGBA, gl.UNSIGNED_BYTE, linha);
          gl.bindFramebuffer(gl.FRAMEBUFFER, antes);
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
  const abriu = async () => {
    await page.waitForFunction(() => window.__GALAPAGO__ || document.querySelector('#loading.err'), null, { timeout: 300_000 });
    await expect(page.locator('#loading')).toHaveClass(/off/);
  };
  const lugar = () => page.evaluate(() => {
    const r = JSON.parse(window.__GALAPAGO__.registro());
    return [r.janela.semente, r.janela.origem[0] + r.corpo.pos[0] / 32, r.janela.origem[1] + r.corpo.pos[1] / 32].map(Math.round);
  });
  /** Vai ao ensaio, espera a volta e devolve o resultado; `noQuadro`: o que fazer no 2º quadro da vazão. */
  const rodar = async (noQuadro = '') => {
    await page.evaluate(() => { document.getElementById('mapaTestesTela')?.remove(); sessionStorage.removeItem('prova'); window.__GALAPAGO__.irAoMapaTestes('realCurto'); });
    await page.waitForURL(/ensaio=1/, { timeout: 120_000 });
    await page.waitForFunction(() => window.__GALAPAGO__?.mapaTestes?.(), null, { timeout: 300_000 });
    const chegada = await page.evaluate((f) => { window.__olharVazao(new Function('n', f)); return window.__ls0; }, noQuadro && `if (n === 2) { ${noQuadro} }`);
    await page.waitForURL((u) => !u.searchParams.has('ensaio'), { timeout: 600_000 });
    await abriu();
    const volta = await page.evaluate(() => ({ ls: window.__ls0, prova: JSON.parse(sessionStorage.getItem('prova')), r: window.__GALAPAGO__.mapaTestesResultado().mapa_testes }));
    // Nada se gravou no ensaio, e o jogador está onde estava.
    expect(volta.ls).toBe(chegada);
    expect(await lugar()).toEqual(antes);
    return volta;
  };

  await page.goto('/?semente=42&debug=1', { waitUntil: 'domcontentloaded' });
  await abriu();
  await page.evaluate(() => Object.assign(window.__GALAPAGO__.corpo, { _autoEspera: 1e9, autonomia: 'parado' }));
  await expect(page.locator('#grupoMedicao #fpsReal')).toHaveText('FPS REAL SEM LIMITE (≈3 MIN)');
  // No jogo normal o teste nem existe.
  expect(await page.evaluate(() => window.__GALAPAGO__.mapaTestes())).toBeNull();
  const antes = await lugar();

  const { r, prova } = await rodar();
  expect([r.estado, r.roteiro]).toEqual(['fim', 'realCurto']);
  expect(r.medidas.map((m) => [m.estacao, m.repete])).toEqual([['campo', false], ['campo', true], ['mata', false]]);
  const { lugares, aparelho } = r.fps_real;
  expect(lugares.map((l) => l.estacao)).toEqual(['campo', 'mata']);
  expect(prova).toHaveLength(2);
  lugares.forEach((l, i) => {
    expect(l.aviso).toBeNull();
    expect(l.sem_desenho).toBe(0);
    // Todo quadro enviado foi terminado, contado pela GPU e visto pela testemunha.
    expect(l.trechos.map((t) => [t.acalmando, t.quadros])).toEqual([[true, 1], [false, 3], [false, 3]]);
    expect(l.enviados).toBe(7);
    expect([l.provados, l.enviados_na_prova]).toEqual([7, 7]);
    expect(l.real.quadros).toBe(6);
    expect(prova[i]).toHaveLength(7);
    for (const q of prova[i]) {
      // Um quadro da cena, não só o passe final, e uma imagem, não uma cor chapada.
      expect(q.chamadas).toBeGreaterThan(40);
      expect(q.cores).toBeGreaterThan(10);
    }
    expect(l.real.fps).toBeGreaterThan(0);
    expect(l.comparado.possivel).toBeGreaterThan(0);
    for (const t of l.trechos) for (const k of ['carga_gpu_ms', 'carga_cpu_ms']) expect(t[k], k).toBeGreaterThan(0);
  });
  // Com o possível nas duas pontas, cada um fica com o real da ponta dele; sem isso, com o da medida inteira.
  const [campo, mata] = lugares;
  expect([campo.comparado.real, campo.comparado_fim.real, mata.comparado.real]).toEqual([campo.real.fps_comeco, campo.real.fps_fim, mata.real.fps]);
  expect(campo.comparado_fim.possivel).toBe(r.medidas[1].potencial.fps);
  expect(mata.comparado_fim).toBeNull();
  expect(aparelho.carga_cpu_ms).toBeGreaterThan(0);

  // A tela abre na volta, em português, e o BAIXAR leva tudo.
  await expect(page.locator('#mapaTestesTela')).toContainText('FPS REAL SEM LIMITE');
  await expect(page.locator('#mapaTestesTela')).toContainText(`${campo.real.fps.toFixed(0)} FPS reais`);
  await expect(page.locator('#mapaTestesTela')).toContainText('nos 5% piores quadros');
  const [arquivo] = await Promise.all([page.waitForEvent('download'), page.evaluate(() => document.getElementById('mapaTestesBaixar').click())]);
  expect(arquivo.suggestedFilename()).toMatch(/^galapago-fps-real-/);
  expect(JSON.parse(readFileSync(await arquivo.path(), 'utf8')).mapa_testes.fps_real).toEqual(r.fps_real);

  for (const [motivo, acao] of [
    ['cancelado', "document.getElementById('mapaTestesCancelar').click()"],
    ['app em segundo plano', "Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true }); document.dispatchEvent(new Event('visibilitychange'))"],
  ]) {
    await test.step(`${motivo} no meio da vazão: volta ao save com o que mediu`, async () => {
      const p = await rodar(acao);
      expect([p.r.estado, p.r.motivo]).toEqual(['interrompido', motivo]);
      // Parou ali: nenhum quadro a mais.
      expect(p.prova.map((q) => q.length)).toEqual([2]);
      await expect(page.locator('#mapaTestesTela')).toContainText(`interrompido (${motivo})`);
    });
  }
  expect(erros).toEqual([]);
});
