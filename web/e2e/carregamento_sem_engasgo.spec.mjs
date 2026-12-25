import { expect, test } from '@playwright/test';
import { semDesenho } from './sem_desenho.mjs';

// AC18 (registro de caminhada da 0.1.169): programas compilados no meio do
// jogo (quadros de ~0,55 s) e uma troca de janela que não estava pronta
// (`troca_cena` 1793 ms). Aqui, com o jogo de verdade: os programas que existem
// no fim do desenho de aquecimento do boot são TODOS os que o jogo usa num
// percurso que cruza a janela (com o esmaecer da sombra), na tempestade e à
// noite (vagalumes); e a troca sai pela pré-carga, sem o caminho síncrono.
test('AC18: nenhum programa novo depois do aquecimento e a troca sem o síncrono', async ({ page }) => {
  const erros = [];
  const janelas = [];
  page.on('pageerror', (e) => erros.push(`pageerror: ${e.stack ?? e.message}`));
  page.on('console', (m) => {
    const t = m.text();
    if (m.type() === 'error' || t.includes('GALAPAGO_PREFETCH_ERRO')) erros.push(`console.${m.type()}: ${t}`);
    if (/^GALAPAGO_JANELA\b/.test(t)) {
      Promise.all(m.args().map((a) => a.jsonValue())).then(([, d]) => janelas.push(d)).catch(() => {});
    }
  });
  await semDesenho(page);
  await page.addInitScript(() => {
    localStorage.setItem('galapago-sobrevivencia', '0');
    // As chaves de programa no instante em que o boot termina o desenho de
    // aquecimento (o log `primeiroDesenhoMs` sai logo depois dele).
    const log = console.log;
    console.log = function (...a) {
      if (a[0] === 'GALAPAGO_BOOT' && a[1] && 'primeiroDesenhoMs' in a[1]) {
        const r = window.__GALAPAGO__.pipeline.renderer;
        window.__ac18Boot = r.info.programs.map((p) => p.cacheKey);
      }
      return log.apply(this, a);
    };
  });
  // Quadros do jogo, não relógio: no runner (SwiftShader) um quadro leva segundos.
  const quadros = (n) => page.evaluate((n) => new Promise((ok) => {
    let k = 0;
    const passo = () => (++k >= n ? ok() : requestAnimationFrame(passo));
    requestAnimationFrame(passo);
  }), n);
  const novos = () => page.evaluate(() => {
    const boot = new Set(window.__ac18Boot);
    return window.__GALAPAGO__.pipeline.renderer.info.programs
      .filter((p) => !boot.has(p.cacheKey))
      .map((p) => `${p.name || '?'} [${p.cacheKey.slice(0, 60)}]`);
  });

  await page.goto('/?semente=42&debug=1', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__ac18Boot || document.querySelector('#loading.err'), null, { timeout: 180_000 });
  await expect(page.locator('#loading')).not.toHaveClass(/err/);
  const nBoot = await page.evaluate(() => window.__ac18Boot.length);
  expect(nBoot).toBeGreaterThan(40);
  // DS27: até o fim, a lista por chunk dos cortes se compara com a cena inteira, a cada quadro.
  await page.evaluate(() => {
    const g = window.__GALAPAGO__;
    g.recorteFlora.percurso.conferir = g.recorteChunks.conferir = true;
  });

  await test.step('cruza a janela (sol baixo: a faixa nova esmaece a sombra)', async () => {
    const origem = await page.evaluate(() => JSON.stringify(window.__GALAPAGO__.janela.origem));
    const comecadas = () => page.evaluate(() => window.__GALAPAGO__.esmaecerSombra.estado.comecadas);
    const antes = await comecadas();
    // O sol pouco antes de se pôr (oeste) e ela andando para essa borda: a faixa nova entra entre ela e o sol.
    await page.evaluate(() => {
      const g = window.__GALAPAGO__;
      const { estacao, diaDaEstacao, porDoSol } = g.tempo.estado();
      g.tempo.pularPara({ estacao, diaDaEstacao, hora: porDoSol - 0.6 });
      const [m, margem] = [32, 28]; // sim por metro; `MARGEM_PROXIMA`
      const y = Math.max(g.corpo.pos.y, (margem + 8) * m);
      g.corpo.cancelarRota();
      g.corpo.pos = { x: (margem + 14) * m, y };
      g.corpo.comandar({ acao: 'mover', alvo: { x: (margem - 4) * m, y }, pontos: [{ x: (margem - 4) * m, y }] }, g.mundo, []);
    });
    await expect.poll(() => page.evaluate(() => JSON.stringify(window.__GALAPAGO__.janela.origem)), {
      message: 'o animal anda até a janela trocar',
      timeout: 600_000,
    }).not.toBe(origem);
    // O log da troca sai uns quadros depois (troca fatiada); o esmaecer (~1 s
    // de jogo) termina e os chunks da faixa nova montam.
    const trocas = () => janelas.filter((d) => d && typeof d.ms === 'number');
    await expect.poll(() => trocas().length, { timeout: 600_000 }).toBeGreaterThan(0);
    await expect.poll(() => page.evaluate(() => window.__GALAPAGO__.esmaecerSombra.estado.ativas), { timeout: 600_000 }).toBe(0);
    expect(await comecadas()).toBeGreaterThan(antes);
    await quadros(8);
    // DS27: a descida pula os chunks montados; nenhuma matriz fica para trás na troca.
    expect(await page.evaluate(() => window.__GALAPAGO__.conferirMatrizes())).toBe(0);
    // A troca usou a janela preparada (nunca o caminho síncrono da janela inteira)
    // e o trabalho dela no quadro é curto.
    for (const d of trocas()) {
      expect(d.prefetch).toBe(true);
      expect(d.ms).toBeLessThan(150);
    }
    expect(await novos()).toEqual([]);
  });

  await test.step('tempestade e noite (chuva, vagalumes)', async () => {
    for (let i = 0; i < 12; i++) {
      const rotulo = await page.evaluate(() => document.getElementById('climaForcado').textContent);
      if (/TEMPESTADE/.test(rotulo)) break;
      await page.evaluate(() => document.getElementById('climaForcado').click());
    }
    await expect(page.locator('#climaForcado')).toContainText('TEMPESTADE');
    await quadros(6);
    await page.evaluate(() => {
      const t = window.__GALAPAGO__.tempo;
      const e = t.estado();
      t.pularPara({ estacao: e.estacao, diaDaEstacao: e.diaDaEstacao, hora: 22 });
    });
    await quadros(10);
    expect(await novos()).toEqual([]);
  });

  // B57: a primeira poça da chuva e o primeiro caçador.
  await test.step('poças e caçador', async () => {
    await page.evaluate(() => window.__GALAPAGO__.simularChuva(1, 60));
    await expect.poll(() => page.evaluate(() => window.__GALAPAGO__.scene.getObjectByName('pocas_relevo').visible), { timeout: 600_000 }).toBe(true);
    await page.evaluate(() => document.getElementById('sobrevivencia').click());
    await quadros(2);
    await page.evaluate(() => document.getElementById('chamarCarnivoro').click());
    await quadros(4);
    expect(await novos()).toEqual([]);
  });

  const cortes = await page.evaluate(() => {
    const g = window.__GALAPAGO__, p = g.recorteFlora.percurso, c = g.recorteChunks;
    return { conferiu: p.conferidas > 0 && c.conferidos > 0, listas: p.divergencias, chunks: c.divergencias };
  });
  expect(cortes).toEqual({ conferiu: true, listas: 0, chunks: 0 });
  expect(erros).toEqual([]);
});
