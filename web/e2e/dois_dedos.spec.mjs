import { expect, test } from '@playwright/test';

// CAM1 — girar a câmera com dois dedos, com toques reais do Chromium (CDP,
// `Input.dispatchTouchEvent` com dois pontos): os dois juntos para o lado
// giram como a barra do topo (0,35°/px) sem mudar o zoom; um dedo desenhando e
// o outro arrastando gira a câmera e o caminho do primeiro não se perde.
test('dois dedos giram a câmera; o segundo dedo gira sem cancelar o caminho', async ({ page }) => {
  test.setTimeout(900_000);
  const errors = [];
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.stack ?? error.message}`));
  page.on('crash', () => errors.push('A página do jogo encerrou inesperadamente'));
  await page.setViewportSize({ width: 360, height: 780 });
  // Sem a CÂMERA AUTO: só os dedos giram a câmera nesta medida.
  await page.addInitScript(() => localStorage.setItem('galapago-camera-auto', '0'));
  await page.goto('/?semente=42', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__GALAPAGO__ || document.querySelector('#loading.err'), null, { timeout: 180_000 });
  await expect(page.locator('#loading')).toHaveClass(/off/);
  await page.evaluate(() => {
    const g = window.__GALAPAGO__;
    g.corpo._autoEspera = 1e9;
    g.corpo.autonomia = 'parado';
  });
  const cdp = await page.context().newCDPSession(page);
  const toque = (type, pontos) => cdp.send('Input.dispatchTouchEvent', {
    type,
    touchPoints: pontos.map(([x, y, id]) => ({ x, y, id })),
  });
  const camera = () => page.evaluate(() => ({ yaw: window.__GALAPAGO__.rig.yaw, altura: window.__GALAPAGO__.rig.height }));
  const quadro = () => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const GRAU = Math.PI / 180;
  const voltas = (a) => Math.atan2(Math.sin(a), Math.cos(a));

  await test.step('dois dedos juntos para o lado: gira 0,35°/px, sem zoom', async () => {
    const antes = await camera();
    await toque('touchStart', [[100, 460, 1], [260, 470, 2]]);
    for (let k = 1; k <= 8; k++) {
      // os dois no mesmo evento, como no aparelho
      await toque('touchMove', [[100 + k * 10, 460, 1], [260 + k * 10, 470, 2]]);
    }
    await toque('touchEnd', []);
    await quadro();
    const depois = await camera();
    expect(voltas(depois.yaw - antes.yaw)).toBeCloseTo(80 * 0.35 * GRAU, 3);
    expect(depois.altura).toBeCloseTo(antes.altura, 6);
  });

  await test.step('um desenhando, o outro girando: o caminho continua', async () => {
    await page.evaluate(() => {
      const c = window.__GALAPAGO__.corpo;
      c.cancelarRota();
      // A um décimo do passo: sem GPU o quadro leva segundos, o dedo conta como parado (sem câmera lenta) e ela
      // chegaria ao fim do caminho curto no meio da prova.
      const passo = c.passo.bind(c);
      c.passo = (dt, m, alvos) => passo(dt / 10, m, alvos);
    });
    await toque('touchStart', [[120, 560, 1]]);
    for (let k = 1; k <= 5; k++) await toque('touchMove', [[120 + k * 14, 560 - k * 10, 1]]);
    await expect.poll(() => page.evaluate(() => window.__GALAPAGO__.corpo.traco.length >= 2), {
      message: 'o primeiro dedo já desenha o caminho',
    }).toBe(true);
    const antes = await camera();
    const tracoAntes = await page.evaluate(() => window.__GALAPAGO__.corpo.traco.length);
    // o segundo dedo desce no alto da tela e arrasta para a esquerda; o primeiro segue
    await toque('touchStart', [[190, 510, 1], [300, 300, 2]]);
    for (let k = 1; k <= 6; k++) {
      await toque('touchMove', [[190 + k * 6, 510 - k * 12, 1], [300 - k * 10, 300, 2]]);
    }
    await quadro();
    const girando = await camera();
    // o segundo dedo andou −60 px: −21°, como a barra (a câmera auto não age durante o traço)
    expect(voltas(girando.yaw - antes.yaw)).toBeCloseTo(-60 * 0.35 * GRAU, 2);
    expect(girando.altura).toBeCloseTo(antes.altura, 6);
    // o dedo do giro sai; o primeiro ainda desenha e depois solta
    await toque('touchMove', [[236 + 6, 438 - 12, 1]]);
    for (let k = 1; k <= 3; k++) await toque('touchMove', [[242 + k * 6, 426 - k * 12, 1]]);
    await quadro();
    const vivo = await page.evaluate(() => ({ emRota: window.__GALAPAGO__.corpo.emRota(), traco: window.__GALAPAGO__.corpo.traco.length }));
    expect(vivo.emRota).toBe(true);
    expect(vivo.traco).toBeGreaterThanOrEqual(tracoAntes);
    await toque('touchEnd', []);
    await quadro();
    expect(await page.evaluate(() => window.__GALAPAGO__.corpo.emRota())).toBe(true);
    await page.evaluate(() => { delete window.__GALAPAGO__.corpo.passo; });
  });

  // LR2: a corrida travada (função aprovada), do toque até parar. As regras de parada: tests/corrida_travada.test.ts.
  await test.step('segurar com rota, arrastar e soltar: ela segue correndo; segurar de novo e soltar, para', async () => {
    await page.evaluate(() => {
      const c = window.__GALAPAGO__.corpo;
      c.cancelarRota();
      // Só o gesto está em prova: nem a estamina nem uma árvore do caminho param a corrida.
      c._sprintCfg = { ...c._sprintCfg, gasto_s: 0 };
      c._checarEsbarrao = () => {};
      // E a um décimo do passo: sem GPU o quadro leva segundos, e o caminho acabaria no meio da prova.
      const passo = c.passo.bind(c);
      c.passo = (dt, m, alvos) => passo(dt / 10, m, alvos);
    });
    const corrida = () => page.evaluate(() => ({ correndo: window.__GALAPAGO__.corpo.correndo(), emRota: window.__GALAPAGO__.corpo.emRota() }));
    const arrastar = async (x, y, dx, dy) => {
      for (let k = 1; k <= 8; k++) await toque('touchMove', [[x + (k * dx) / 8, y + (k * dy) / 8, 1]]);
    };
    await toque('touchStart', [[60, 420, 1]]);
    await arrastar(60, 420, 260, 200);
    await toque('touchEnd', []);
    await expect.poll(corrida).toEqual({ correndo: false, emRota: true });
    await toque('touchStart', [[60, 420, 1]]);
    await expect.poll(async () => (await corrida()).correndo, { message: 'segurar com rota corre' }).toBe(true);
    await arrastar(60, 420, 260, 240);
    await quadro();
    await toque('touchEnd', []);
    await quadro();
    expect(await corrida()).toEqual({ correndo: true, emRota: true });
    await toque('touchStart', [[200, 420, 1]]);
    await page.waitForTimeout(600);
    await quadro();
    expect(await corrida()).toEqual({ correndo: true, emRota: true });
    await toque('touchEnd', []);
    // Com a rota ainda aberta: quem parou a corrida foi o soltar, não o fim do caminho.
    expect(await corrida(), 'soltar sem arrastar para a corrida').toEqual({ correndo: false, emRota: true });
    await page.evaluate(() => {
      const c = window.__GALAPAGO__.corpo;
      delete c._checarEsbarrao;
      delete c.passo;
      c.cancelarRota();
    });
  });

  await test.step('com o dedo da câmera na tela, o outro desenha de novo; parado no fim do traço, ela chega e para', async () => {
    const corpo = () => page.evaluate(() => {
      const c = window.__GALAPAGO__.corpo;
      return { emRota: c.emRota(), feito: c.tracoFeito(), anda: c.emDeslocamento(), x: c.pos.x, y: c.pos.y };
    });
    // desenha com o 1, gira com o 2, o 1 sai e um dedo novo desenha
    await toque('touchStart', [[120, 560, 1]]);
    for (let k = 1; k <= 5; k++) await toque('touchMove', [[120 + k * 10, 560, 1]]);
    await toque('touchStart', [[170, 560, 1], [300, 300, 2]]);
    await toque('touchEnd', [[170, 560, 1]]); // no CDP, a lista do touchEnd é a dos dedos que saem
    await quadro();
    await page.evaluate(() => window.__GALAPAGO__.corpo.cancelarRota());
    await toque('touchStart', [[300, 300, 2], [180, 560, 3]]);
    for (let k = 1; k <= 4; k++) await toque('touchMove', [[300, 300, 2], [180, 560 - k * 12, 3]]);
    await expect.poll(async () => (await corpo()).emRota, { message: 'o traço novo vale com o dedo da câmera na tela' }).toBe(true);
    // o dedo fica: ela chega ao fim e não recomeça
    await expect.poll(async () => { const c = await corpo(); return c.feito && !c.anda; }, { timeout: 240_000 }).toBe(true);
    const chegou = await corpo();
    await page.evaluate(() => { window.__GALAPAGO__.corpo._autoEspera = 1e9; });
    for (let k = 0; k < 6; k++) await quadro();
    expect(await corpo()).toEqual(chegou);
    await toque('touchEnd', []);
    await quadro();
    expect(await corpo()).toEqual(chegou);
  });

  // B71: ela bate na árvore com o dedo ainda desenhando. O traço em curso não
  // a põe de novo a andar; o toque novo, sim.
  await test.step('a batida na árvore encerra o traço em curso; um traço novo a leva', async () => {
    await page.evaluate(() => document.getElementById('testeCorrerArvore').click());
    await toque('touchStart', [[150, 560, 1]]);
    for (let k = 1; k <= 5; k++) await toque('touchMove', [[150 + k * 12, 560 - k * 10, 1]]);
    await expect.poll(() => page.evaluate(() => window.__GALAPAGO__.corpo.traco.length >= 2)).toBe(true);
    // O tronco posto à frente dela, no rumo do traço, com ela correndo: o esbarrão de verdade.
    await page.evaluate(() => {
      const c = window.__GALAPAGO__.corpo;
      window.__esbarrou = false;
      const passo = c.passo.bind(c);
      c.passo = (dt, m, alvos) => {
        c.energia = 1;
        c._sprint = !window.__esbarrou;
        passo(dt, m, alvos);
        if (c.eventos.includes('esbarrao:arvore')) window.__esbarrou = true;
      };
      const checar = c._checarEsbarrao.bind(c);
      c._checarEsbarrao = (base) => {
        if (!window.__esbarrou) c._tocado = { tipo: 'arvore', a: { x: base.x + 16, y: base.y }, b: { x: base.x + 16, y: base.y }, raio: 9, altura: 99 };
        return checar(base);
      };
    });
    await expect.poll(() => page.evaluate(() => window.__esbarrou)).toBe(true);
    await quadro();
    const parada = () => page.evaluate(() => {
      const c = window.__GALAPAGO__.corpo;
      return { emRota: c.emRota(), traco: c.traco.length };
    });
    expect(await parada()).toEqual({ emRota: false, traco: 0 });
    // o mesmo dedo segue desenhando, e solta: nada
    for (let k = 1; k <= 4; k++) await toque('touchMove', [[210 + k * 12, 510 - k * 10, 1]]);
    await quadro();
    expect(await parada()).toEqual({ emRota: false, traco: 0 });
    await toque('touchEnd', []);
    await quadro();
    expect(await parada()).toEqual({ emRota: false, traco: 0 });
    // o caminho novo do jogador
    await toque('touchStart', [[150, 560, 1]]);
    for (let k = 1; k <= 5; k++) await toque('touchMove', [[150 - k * 12, 560 - k * 10, 1]]);
    await expect.poll(async () => (await parada()).emRota).toBe(true);
    await toque('touchEnd', []);
  });

  expect(errors).toEqual([]);
});
