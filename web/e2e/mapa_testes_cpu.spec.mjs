import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { desenhar, semDesenho } from './sem_desenho.mjs';

// A CPU do desenho no MAPA DE TESTES para o jogo e desenha com o GL vazio: o quadro tem de voltar idêntico
// no fim, cancelada no meio e com erro no meio de um desenho. Água, sombra e flora numa estação só.
const { estacoes } = JSON.parse(readFileSync(new URL('../../dados/mapa_testes.json', import.meta.url), 'utf8'));
test('MAPA DE TESTES: a CPU do desenho mede e devolve o quadro idêntico, também cancelada ou com erro', async ({ page }) => {
  test.setTimeout(600_000);
  const erros = [];
  page.on('pageerror', (e) => erros.push(e.stack ?? e.message));
  await semDesenho(page);
  await page.setViewportSize({ width: 180, height: 400 });
  await page.goto('/?ensaio=1&debug=1', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__GALAPAGO__?.mapaTestes?.(), null, { timeout: 300_000 });
  expect((await page.evaluate((l) => window.__GALAPAGO__.mapaTestes().visitar(l), estacoes.find((e) => e.id === 'encosta'))).pronto).toBe(true);
  await desenhar(page, true);
  const r = await page.evaluate(() => {
    const g = window.__GALAPAGO__, { ctx } = g.mapaTestes(), { cpu } = ctx, gl = g.pipeline.renderer.getContext();
    const ler = () => {
      g.invalidarSombra('e2e');
      g.testeGpu.desenharParado();
      const px = new Uint8Array(gl.drawingBufferWidth * gl.drawingBufferHeight * 4);
      gl.readPixels(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight, gl.RGBA, gl.UNSIGNED_BYTE, px);
      return px;
    };
    const dif = (a, b) => a.reduce((n, v, i) => n + (v !== b[i]), 0), proprias = () => Object.keys(gl).sort().join();
    const comecar = () => {
      cpu.zerar();
      cpu.comecar({ ritmo: 1, longas: 1, grupos: 1, seguidos: 1 });
    };
    /** Anda até o GL estar vazio há `n` desenhos. */
    const atePassar = (n) => {
      while (!cpu.resultado().passou_no_vazio) cpu.quadro();
      for (let k = 0; k < n; k++) cpu.quadro();
    };
    // Parado, o espelho de plantas só se refaz a cada tantos desenhos, e o último pode ter saído com o desenho desligado.
    for (let k = 0; k < g.aguaEspelho.cada.parado; k++) ler();
    const base = ler(), funcoes = proprias(), firme = dif(base, ler());
    comecar();
    while (cpu.quadro());
    const inteira = { r: cpu.resultado(), dif: dif(base, ler()), funcoes: proprias() === funcoes };
    comecar();
    atePassar(2);
    const trocada = proprias() !== funcoes;
    cpu.parar();
    const cancelada = { trocada, dif: dif(base, ler()), funcoes: proprias() === funcoes, anda: cpu.quadro() };
    // A tela muda de tamanho com o GL vazio: os alvos novos nascem de verdade, e o quadro sai o do tamanho novo.
    comecar();
    atePassar(1);
    const [largura, altura] = [g.pipeline.getSize().cssW, g.pipeline.getSize().cssH];
    window.dispatchEvent(new Event('resize'));
    const girada = { erro: cpu.resultado().erro, funcoes: proprias() === funcoes };
    g.pipeline.resize(largura, altura);
    girada.dif = dif(base, ler());
    // O erro cai no meio da lista de desenhos, com metade do estado já mandado ao GL vazio.
    comecar();
    atePassar(1);
    const real = gl.drawElementsInstanced;
    let falta = 20;
    gl.drawElementsInstanced = (...a) => {
      if (!falta--) throw new Error('de propósito');
      return real.apply(gl, a);
    };
    let passou = null;
    try { cpu.quadro(); } catch (e) { passou = e.message; }
    const comErro = { passou, erro: cpu.resultado().erro, dif: dif(base, ler()), funcoes: proprias() === funcoes, anda: cpu.quadro() };
    return { firme, inteira, cancelada, girada, comErro };
  });
  expect(r.firme).toBe(0);
  const { r: m, ...volta } = r.inteira;
  expect(volta).toEqual({ dif: 0, funcoes: true });
  expect(m).toMatchObject({ voltou_igual: true, erro: null, passou_no_vazio: { alvos: 0 } });
  for (const k of ['no_ritmo', 'seguidos', 'vazio_no_ritmo', 'vazio_seguidos']) {
    expect(m[k].desenhos).toBe(1);
    // A água e a sombra desta estação aparecem na conta.
    for (const e of ['espelho', 'matrizes', 'cortes', 'percurso', 'sombra', 'cena', 'agua', 'pos']) expect(m[k].etapas[e], `${k} ${e}`).toBeGreaterThanOrEqual(0);
    expect(m[k].etapas.sombra + m[k].etapas.cena).toBeGreaterThan(0);
  }
  expect(m.chamadas_gl.chamadas).toBeGreaterThan(500);
  // Sem desenhar não sobra a espera do SwiftShader.
  expect(m.vazio_seguidos.ms).toBeLessThan(m.seguidos.ms);
  expect(r.cancelada).toEqual({ trocada: true, dif: 0, funcoes: true, anda: false });
  expect(r.girada).toEqual({ erro: 'a tela mudou', funcoes: true, dif: 0 });
  expect(r.comErro).toEqual({ passou: 'de propósito', erro: 'de propósito', dif: 0, funcoes: true, anda: false });
  expect(erros).toEqual([]);
});
