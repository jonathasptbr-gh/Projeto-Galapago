/**
 * O raio do reflexo por bloco (`agua_raio_blocos.ts`) dá a MESMA imagem do raio inteiro. A água do quadro é
 * desenhada três vezes no mesmo alvo e do mesmo estado: com os blocos, sem eles (o raio inteiro, que a
 * perspectiva ainda usa) e com tudo dado como livre, que apaga o reflexo e prova que a conta o enxerga.
 * Um quarto desenho, com o REFLEXO ENXUTO, só pode mudar poucos pixels, mas algum onde há mata na beira.
 */
import { readFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import { desenhar, semDesenho } from './sem_desenho.mjs';

const { estacoes } = JSON.parse(readFileSync(new URL('../../dados/mapa_testes.json', import.meta.url), 'utf8'));
const lago = estacoes.find((e) => e.id === 'lago');
const SUBIDA = Number(/const SUBIDA_DO_ACERTO = ([\d.]+);/.exec(readFileSync(new URL('../src/agua_relevo_view.ts', import.meta.url), 'utf8'))[1]);
const CENAS = [
  { nome: 'lago', lugar: lago },
  { nome: 'tempestade de noite', lugar: { ...estacoes.find((e) => e.id === 'margem'), cena: { clima: 'tempestade', mes: 1, hora: 23 } }, enxutoMin: 500 },
  // Longe do zero o meio-float dos blocos erra mais.
  { nome: 'água no alto da montanha', lugar: { ...lago, x: -680, z: 462, yaw: 0 } },
];

/** Compara os desenhos da água do próximo quadro. */
const comparar = (subida) => new Promise((pronto, falha) => {
  const g = window.__GALAPAGO__.pipeline.renderer.getContext(), P = WebGL2RenderingContext.prototype;
  const soma = { desenhos: 0, comBlocos: 0, pintados: 0, contraInteiro: 0, semReflexo: 0, enxuto: 0 };
  const guardadas = {};
  for (const f of ['drawElements', 'drawArrays']) {
    const d = guardadas[f] = P[f];
    P[f] = function (...a) {
      const pr = g.getParameter(g.CURRENT_PROGRAM), u = pr && g.getUniformLocation(pr, 'uAguaBlocos');
      if (!u) return d.apply(this, a);
      const uSobe = g.getUniformLocation(pr, 'uAguaBlocoSobe'), sobe = g.getUniform(pr, uSobe), ligado = g.getUniform(pr, u);
      const [x, y, w, h] = g.getParameter(g.VIEWPORT), fundo = g.getParameter(g.COLOR_CLEAR_VALUE), mistura = g.isEnabled(g.BLEND);
      const foto = () => {
        const px = new Uint8Array(w * h * 4);
        g.clearColor(0, 0, 0, 0);
        g.clear(g.COLOR_BUFFER_BIT);
        d.apply(this, a);
        g.readPixels(x, y, w, h, g.RGBA, g.UNSIGNED_BYTE, px);
        return px;
      };
      const diferentes = (p, q) => p.reduce((n, v, i) => n + (v !== q[i] ? 1 : 0), 0);
      g.disable(g.BLEND);
      const uCedo = g.getUniformLocation(pr, 'uAguaRefCedo'), cedo = g.getUniform(pr, uCedo);
      g.uniform1f(uCedo, 0);
      const comBlocos = foto();
      g.uniform1f(u, 0);
      const inteiro = foto();
      g.uniform1f(u, ligado);
      g.uniform1f(uCedo, subida);
      const enxuto = foto();
      g.uniform1f(uCedo, 0);
      g.uniform1f(u, 1);
      g.uniform2f(uSobe, sobe[0], -1e4);
      const tudoLivre = foto();
      g.uniform1f(u, ligado);
      g.uniform2f(uSobe, sobe[0], sobe[1]);
      g.uniform1f(uCedo, cedo);
      g.clearColor(...fundo);
      if (mistura) g.enable(g.BLEND);
      soma.desenhos++;
      soma.comBlocos += ligado;
      for (let i = 3; i < comBlocos.length; i += 4) if (comBlocos[i]) soma.pintados++;
      soma.contraInteiro += diferentes(comBlocos, inteiro);
      soma.semReflexo += diferentes(comBlocos, tudoLivre);
      for (let i = 0; i < enxuto.length; i += 4) if ([0, 1, 2].some((c) => enxuto[i + c] !== comBlocos[i + c])) soma.enxuto++;
    };
  }
  // O nosso pedido entra na fila depois do quadro do jogo já pedido: o segundo vê um quadro inteiro.
  requestAnimationFrame(() => requestAnimationFrame(() => {
    Object.assign(P, guardadas);
    if (soma.desenhos) pronto(soma);
    else falha(new Error('nenhuma água desenhada no quadro'));
  }));
});

test('ÁGUA: o reflexo com os blocos é idêntico ao do raio inteiro', async ({ page }) => {
  await semDesenho(page);
  await page.goto('/?ensaio=1&debug=1', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__GALAPAGO__?.mapaTestes?.(), null, { timeout: 300_000 });
  for (const { nome, lugar, enxutoMin = 0 } of CENAS) await test.step(nome, async () => {
    await page.evaluate((l) => window.__GALAPAGO__.mapaTestes().visitar(l), lugar);
    await desenhar(page, true);
    await page.evaluate(() => new Promise((r) => { requestAnimationFrame(() => requestAnimationFrame(r)); }));
    const r = await page.evaluate(comparar, SUBIDA);
    await desenhar(page, false);
    console.log(`água, ${nome}`, JSON.stringify(r));
    expect(r.comBlocos, 'os blocos valem em todo desenho da água').toBe(r.desenhos);
    expect(r.pintados, 'há água na tela').toBeGreaterThan(5000);
    expect(r.contraInteiro, 'canais diferentes do raio inteiro').toBe(0);
    expect(r.semReflexo, 'sem o reflexo a imagem mudaria').toBeGreaterThan(100);
    expect(r.enxuto / r.pintados, 'pixels que o REFLEXO ENXUTO muda').toBeLessThan(0.02);
    expect(r.enxuto, 'o REFLEXO ENXUTO corta o refino').toBeGreaterThanOrEqual(enxutoMin);
  });
});
