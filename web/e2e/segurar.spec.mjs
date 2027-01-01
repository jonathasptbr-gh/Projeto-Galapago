import { expect, test } from '@playwright/test';
import { semDesenho } from './sem_desenho.mjs';

// E6a — segurar é o mundo, com toques reais do Chromium num celular: junto da moita, come enquanto o dedo fica, e soltar
// para; sem nada por perto, não há ícone. A regra, em números: tests/interagir.test.ts e tests/sistema_interacao.test.ts.
test.describe.configure({ mode: 'parallel' });
test.use({ viewport: { width: 384, height: 832 }, hasTouch: true, isMobile: true });

for (const lento of [1, 4]) test(`segurar come enquanto o dedo fica, com o processador a 1/${lento}`, async ({ page }) => {
  const erros = [];
  page.on('pageerror', (e) => erros.push(`pageerror: ${e.stack ?? e.message}`));
  await semDesenho(page);
  await page.goto('/?semente=42', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__GALAPAGO__ || document.querySelector('#loading.err'), null, { timeout: 180_000 });
  await expect(page.locator('#loading')).toHaveClass(/off/);
  await page.evaluate(() => {
    document.getElementById('frutosMaduros').click();
    const c = window.__GALAPAGO__.corpo, passo = c.passo.bind(c);
    window.__e6a = { t: 0, fez: 0 };
    c.passo = (dt, m, alvos) => {
      // Só os deste passo: os eventos esperam na lista até o fim do quadro.
      const antes = c.eventos.length;
      passo(dt, m, alvos);
      window.__e6a.t += dt;
      window.__e6a.fez += c.eventos.slice(antes).filter((e) => e === 'fez:comer').length;
    };
  });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: lento });
  const toque = (type, p) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [{ x: p[0], y: p[1], id: 1 }] : [] });
  const ler = () => page.evaluate(() => {
    const g = window.__GALAPAGO__, c = g.corpo, { origem } = g.janela;
    // No mundo: a janela pode trocar de lugar com ela parada, e a posição local salta.
    return { ...window.__e6a, icone: g.icone(), faz: c.fazendo()?.oque ?? null, ha: g.comida(1.3).length, x: c.pos.x + origem[0] * 32, y: c.pos.y + origem[1] * 32, noAr: c.noAr() };
  });
  const viver = async (s) => {
    const { t } = await ler();
    await page.waitForFunction((ate) => window.__e6a.t >= ate, t + s, { timeout: 120_000 });
  };
  const icone = page.locator('#icone');

  await test.step('longe de tudo não há ícone, e segurar não faz nada', async () => {
    await page.waitForFunction(() => window.__GALAPAGO__.comida(1.3).length === 0);
    await expect(icone).toBeHidden();
    const { x, y } = await ler();
    await toque('touchStart', [192, 700]);
    await viver(1.2);
    expect(await ler()).toMatchObject({ faz: null, fez: 0, x, y });
    await toque('touchEnd');
  });

  await test.step('junto da moita, um toque não come; segurar come uma e outra; soltar para', async () => {
    await page.evaluate(() => {
      const g = window.__GALAPAGO__, i = g.comida(40).filter((f) => f.d > 2).sort((a, b) => a.d - b.d)[0];
      g.corpo.pos = { x: i.x - 26, y: i.y + 6 };
    });
    await expect.poll(async () => (await ler()).icone).toBe('comer');
    await expect(icone).toBeVisible();
    const { ha } = await ler();
    expect(ha).toBeGreaterThan(1);
    await toque('touchStart', [60, 760]);
    await toque('touchEnd');
    await viver(1);
    expect((await ler()).fez).toBe(0);
    await toque('touchStart', [60, 760]);
    await expect.poll(async () => (await ler()).fez, { timeout: 60_000 }).toBeGreaterThanOrEqual(2);
    await toque('touchEnd');
    await expect.poll(async () => (await ler()).faz).toBe(null);
    const largou = await ler();
    expect(largou.ha).toBeLessThanOrEqual(ha - 2);
    await viver(1.5);
    expect((await ler()).fez).toBe(largou.fez);
  });

  await test.step('o traço curto até a moita, com o dedo parado no fim dele, come sem levantar o dedo', async () => {
    await page.evaluate(() => {
      const g = window.__GALAPAGO__, i = g.comida(40).filter((f) => f.d > 2).sort((a, b) => a.d - b.d)[0];
      g.corpo.pos = { x: i.x - 80, y: i.y + 6 };
    });
    await expect.poll(async () => (await ler()).icone).toBe(null);
    const { fez } = await ler();
    // Desenha para a direita até o fim do traço ficar junto da fruta.
    await toque('touchStart', [60, 700]);
    for (let k = 1; k <= 60; k++) {
      await toque('touchMove', [60 + k * 5, 700]);
      await page.evaluate(() => new Promise((ok) => requestAnimationFrame(ok)));
      if (await page.evaluate(() => { const t = window.__GALAPAGO__.corpo.traco; return t.length > 1 && t.at(-1).x - t[0].x > 55; })) break;
    }
    await expect.poll(async () => (await ler()).fez, { timeout: 60_000 }).toBeGreaterThan(fez);
    await toque('touchEnd');
    await expect.poll(async () => (await ler()).faz).toBe(null);
  });

  // Uma vez basta: a regra do processador lento é a de cima.
  if (lento === 1) await test.step('na mata, a fruta pouco acima dela: ela se ergue, come, e ao soltar volta ao chão', async () => {
    // Junto de uma do alto, sem nenhuma baixa por perto, por um lado em que nada a barra.
    const junto = (k, lado) => page.evaluate(([k, lado]) => {
      const g = window.__GALAPAGO__, todas = g.comida(50);
      const altas = todas.filter((i) => i.acima > 1.05 && i.acima < 1.25 && !todas.some((o) => o.acima <= 1.02 && Math.hypot(o.x - i.x, o.y - i.y) < 64));
      const f = altas[k];
      if (f) g.corpo.porEm({ x: f.x + Math.cos(lado * Math.PI / 2) * 19, y: f.y + Math.sin(lado * Math.PI / 2) * 19 });
      return !!f;
    }, [k, lado]);
    /** Até ela se erguer, ou até um segundo e meio dela passar sem isso: em cima da laje a boca chega do chão. */
    const ergueSe = () => page.evaluate(() => new Promise((ok) => {
      const { corpo } = window.__GALAPAGO__, fim = window.__e6a.t + 1.5;
      const olha = () => (corpo.erguida === 1 || window.__e6a.t > fim ? ok(corpo.erguida === 1) : requestAnimationFrame(olha));
      olha();
    }));
    let fez = 0, ergueu = false;
    // Cada toque leva a outra parte da mata.
    for (let vez = 0; vez < 4 && !ergueu; vez++) {
      await page.evaluate(() => document.getElementById('ir_mata').click());
      await expect(page.locator('#ir_mata')).toHaveText(/^MATA: DE /, { timeout: 180_000 });
      await page.waitForFunction(() => window.__GALAPAGO__.comida(50).length > 50, null, { timeout: 90_000 });
      await viver(0.5);
      for (let k = 0; k < 24 && !ergueu && await junto(k >> 2, k & 3); k++) {
        await viver(0.3);
        if ((await ler()).icone !== 'comer') continue;
        ({ fez } = await ler());
        await toque('touchStart', [60, 760]);
        if (!(ergueu = await ergueSe())) await toque('touchEnd');
      }
    }
    expect(ergueu).toBe(true);
    await expect.poll(async () => (await ler()).fez, { timeout: 60_000 }).toBeGreaterThan(fez);
    await toque('touchEnd');
    await expect.poll(() => page.evaluate(() => window.__GALAPAGO__.corpo.erguida), { timeout: 60_000 }).toBe(0);
    expect((await ler()).faz).toBe(null);
  });
  expect(erros).toEqual([]);
});
