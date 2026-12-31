import { expect, test } from '@playwright/test';
import { semDesenho } from './sem_desenho.mjs';

// CAM1 — girar a câmera com dois dedos, com toques reais do Chromium (CDP,
// `Input.dispatchTouchEvent` com dois pontos): os dois juntos para o lado
// giram como a barra do topo (0,35°/px) sem mudar o zoom; um dedo desenhando e
// o outro arrastando gira a câmera e o caminho do primeiro não se perde.
// Cada gesto é um teste, com o jogo aberto do zero: no CI eles se repartem entre os jobs.
test.describe.configure({ mode: 'parallel' });

const GRAU = Math.PI / 180;
const voltas = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const errors = [];
let toque, camera, quadro;

test.beforeEach(async ({ page }) => {
  test.setTimeout(900_000);
  errors.length = 0;
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.stack ?? error.message}`));
  page.on('crash', () => errors.push('A página do jogo encerrou inesperadamente'));
  await semDesenho(page);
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
  toque = (type, pontos) => cdp.send('Input.dispatchTouchEvent', {
    type,
    touchPoints: pontos.map(([x, y, id]) => ({ x, y, id })),
  });
  camera = () => page.evaluate(() => ({ yaw: window.__GALAPAGO__.rig.yaw, altura: window.__GALAPAGO__.rig.height }));
  quadro = () => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
});

test.afterEach(() => expect(errors).toEqual([]));

test('dois dedos juntos para o lado: gira 0,35°/px, sem zoom', async ({ page }) => {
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

test('um desenhando, o outro girando: o caminho continua', async ({ page }) => {
  await page.evaluate(() => {
    const c = window.__GALAPAGO__.corpo;
    c.cancelarRota();
    // A um décimo do passo: se o quadro demora no CI, o dedo conta como parado (sem câmera lenta) e ela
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
test('segurar com rota, arrastar e soltar: ela segue correndo; segurar de novo e soltar, para', async ({ page }) => {
  await page.evaluate(() => {
    const c = window.__GALAPAGO__.corpo;
    c.cancelarRota();
    // Só o gesto está em prova: uma árvore do caminho não para a corrida.
    c._checarEsbarrao = () => {};
    // E a um décimo do passo: se o quadro demora no CI, o caminho acabaria no meio da prova.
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

test('com o dedo da câmera na tela, o outro desenha de novo; parado no fim do traço, ela chega e para', async ({ page }) => {
  const corpo = () => page.evaluate(() => {
    // No mundo: a janela do mapa pode trocar no meio, e a posição nela salta sem a criatura andar.
    const { corpo: c, janela: { origem } } = window.__GALAPAGO__;
    return { emRota: c.emRota(), feito: c.tracoFeito(), anda: c.emDeslocamento(), x: c.pos.x + origem[0] * 32, y: c.pos.y + origem[1] * 32 };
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
test('a batida na árvore encerra o traço em curso; um traço novo a leva', async ({ page }) => {
  await toque('touchStart', [[150, 560, 1]]);
  for (let k = 1; k <= 5; k++) await toque('touchMove', [[150 + k * 12, 560 - k * 10, 1]]);
  await expect.poll(() => page.evaluate(() => window.__GALAPAGO__.corpo.traco.length >= 2)).toBe(true);
  // O tronco posto à frente dela, no rumo do traço, com ela correndo: o esbarrão de verdade.
  await page.evaluate(() => {
    const c = window.__GALAPAGO__.corpo;
    window.__esbarrou = false;
    const passo = c.passo.bind(c);
    c.passo = (dt, m, alvos) => {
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

// CF2: com a CÂMERA AUTO, o giro da mão vale até o próximo traço (regras: tests/camera_vista.test.ts).
test('CÂMERA AUTO: vira para o fim do caminho; o giro do segundo dedo fica; o traço novo a religa', async ({ page }) => {
  await page.evaluate(() => {
    document.getElementById('cameraAuto').click();
    window.__GALAPAGO__.corpo.passo = () => {}; // parada: só a câmera em prova
  });
  const desenhar = async (dx) => {
    await toque('touchStart', [[180, 520, 1]]);
    for (let k = 1; k <= 5; k++) await toque('touchMove', [[180 + k * dx, 520 - k * 4, 1]]);
  };
  const virou = async (de) => Math.abs(voltas((await camera()).yaw - de)) > 2 * GRAU;
  const partida = (await camera()).yaw;
  await desenhar(28);
  await expect.poll(() => virou(partida), { timeout: 240_000, message: 'a câmera vira para o fim do caminho' }).toBe(true);
  await toque('touchStart', [[320, 500, 1], [80, 300, 2]]);
  for (let k = 1; k <= 4; k++) await toque('touchMove', [[320, 500, 1], [80 + k * 10, 300, 2]]);
  await toque('touchEnd', []);
  await quadro();
  const daMao = (await camera()).yaw;
  for (let k = 0; k < 10; k++) await quadro();
  expect((await camera()).yaw).toBe(daMao);
  expect(await page.evaluate(() => window.__GALAPAGO__.corpo.traco.length)).toBeGreaterThanOrEqual(2);
  await desenhar(-28);
  await expect.poll(() => virou(daMao), { timeout: 240_000, message: 'o traço novo religa a câmera' }).toBe(true);
  await toque('touchEnd', []);
});

// B120: o traço começado enquanto o TELEPORTE procura o lugar acaba na chegada: mexer o dedo não a manda de volta.
test('o dedo desenhando na chegada do TELEPORTE não faz rota nenhuma', async ({ page }) => {
  const ela = () => page.evaluate(() => {
    const { corpo: c, janela: { origem } } = window.__GALAPAGO__;
    return { x: c.pos.x / 32 + origem[0], z: c.pos.y / 32 + origem[1], emRota: c.emRota(), rota: c.totalRota };
  });
  const de = await ela();
  await page.evaluate(() => document.getElementById('ir_campo').click());
  await toque('touchStart', [[120, 560, 1]]);
  for (let k = 1; k <= 5; k++) await toque('touchMove', [[120 + k * 10, 560, 1]]);
  await expect(page.locator('#ir_campo'), 'o traço começou antes de ela chegar').toContainText('PROCURANDO');
  await expect(page.locator('#ir_campo')).toHaveText('CAMPO: TOQUE DE NOVO PARA OUTRO', { timeout: 180_000 });
  const la = await ela();
  expect(Math.hypot(la.x - de.x, la.z - de.z)).toBeGreaterThan(10);
  for (let k = 1; k <= 5; k++) await toque('touchMove', [[170, 560 - k * 12, 1]]);
  await quadro();
  expect((await ela()).emRota).toBe(false);
  await toque('touchEnd', []);
  await quadro();
  expect((await ela()).emRota).toBe(false);
  // O traço novo vale.
  await toque('touchStart', [[120, 560, 1]]);
  for (let k = 1; k <= 5; k++) await toque('touchMove', [[120 + k * 10, 560 - k * 10, 1]]);
  await expect.poll(async () => (await ela()).emRota).toBe(true);
  await toque('touchEnd', []);
});
