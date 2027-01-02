import { expect, test } from '@playwright/test';
import { semDesenho } from './sem_desenho.mjs';

// O joystick invisível com toques reais do Chromium (CDP): a regra está em tests/joystick.test.ts; aqui, que cada dedo chega a ela.
test.describe.configure({ mode: 'parallel' });

const GRAU = Math.PI / 180;
const voltas = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const errors = [];
/** `touchStart` e `touchMove` levam todos os dedos na tela; `touchEnd`, os que saem (vazio, todos). */
let toque;

async function abrir(page, width, height, controle) {
  test.setTimeout(900_000);
  errors.length = 0;
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.stack ?? error.message}`));
  page.on('crash', () => errors.push('A página do jogo encerrou inesperadamente'));
  await semDesenho(page);
  await page.setViewportSize({ width, height });
  await page.addInitScript((c) => {
    localStorage.setItem('galapago-camera-auto', '0');
    if (c && !localStorage.getItem('galapago-controle')) localStorage.setItem('galapago-controle', c);
  }, controle);
  await page.goto('/?semente=42', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__GALAPAGO__ || document.querySelector('#loading.err'), null, { timeout: 180_000 });
  await expect(page.locator('#loading')).toHaveClass(/off/);
  const cdp = await page.context().newCDPSession(page);
  toque = (type, pontos) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pontos.map(([x, y, id]) => ({ x, y, id })) });
}
/** No mundo: a janela pode trocar no meio, e a posição nela salta sem ela andar. */
const ler = (page) => page.evaluate(() => {
  const { corpo: c, janela: { origem }, rig } = window.__GALAPAGO__;
  return { dirigindo: c.dirigindo(), correndo: c.correndo(), emRota: c.emRota(), traco: c.traco.length, olhar: c.olhar.x, x: c.pos.x + origem[0] * 32, y: c.pos.y + origem[1] * 32, yaw: rig.yaw };
});

test.afterEach(() => expect(errors).toEqual([]));

for (const [nome, l, a] of [['em pé', 360, 780], ['deitado', 780, 360]]) {
  test(`${nome}: um dedo leva, o segundo gira ou corre, e solto ela para`, async ({ page }) => {
    await abrir(page, l, a, 'joystick');
    const x = l * 0.25, y = a * 0.6, x2 = l * 0.75, y2 = a * 0.4, antes = await ler(page);
    await toque('touchStart', [[x, y, 1]]);
    for (let k = 1; k <= 6; k++) await toque('touchMove', [[x + k * 10, y, 1]]);
    await expect.poll(async () => { const d = await ler(page); return d.dirigindo && Math.hypot(d.x - antes.x, d.y - antes.y) > 32; }, { message: 'ela anda' }).toBe(true);
    // Com a tela em pé, 60 px já são o trote; deitada, ainda não.
    expect(await page.evaluate(() => window.__GALAPAGO__.corpo._diretaQuanto > 0.99)).toBe(a > l);
    const andando = await ler(page);
    expect([andando.emRota, andando.traco]).toEqual([false, 0]);
    // O segundo desliza para a esquerda: no joystick a vista vai ao contrário do arraste, que levaria o yaw para menos.
    expect(await page.evaluate(([px, py]) => document.elementFromPoint(px, py)?.tagName + ' ' + document.elementFromPoint(px, py)?.id, [x2, y2])).toContain('CANVAS');
    // Sem esperar um evento pelo outro: parado, ele correria.
    await Promise.all([toque('touchStart', [[x + 60, y, 1], [x2, y2, 2]]), ...[1, 2, 3, 4, 5, 6].map((k) => toque('touchMove', [[x + 60, y, 1], [x2 - 20 - k * 10, y2, 2]]))]);
    await expect.poll(async () => voltas((await ler(page)).yaw - andando.yaw)).toBeGreaterThan(40 * 0.35 * GRAU);
    expect((await ler(page)).dirigindo).toBe(true);
    // Volta o giro e dá meia-volta: por onde ela veio não há nada que a pare.
    await toque('touchMove', [[x + 60, y, 1], [x2, y2, 2]]);
    await toque('touchEnd', [[x2, y2, 2]]);
    // O dedo foi longe e o centro o seguiu: volta pouco, sem chegar ao ponto em que tocou, e ela já vai para lá.
    for (const dx of [100, 170, 100, 40]) await toque('touchMove', [[x + dx, y, 1]]);
    await expect.poll(async () => { const d = await ler(page); return d.dirigindo && d.olhar; }, { message: 'ela dá meia-volta' }).toBeLessThan(-0.7);
    // Outro segura: corre até soltar.
    await toque('touchStart', [[x + 40, y, 1], [x2, y2, 3]]);
    await expect.poll(async () => (await ler(page)).correndo, { message: 'o segundo dedo que segura corre' }).toBe(true);
    await toque('touchEnd', [[x2, y2, 3]]);
    await expect.poll(async () => (await ler(page)).correndo).toBe(false);
    await toque('touchEnd', []);
    await expect.poll(async () => (await ler(page)).dirigindo).toBe(false);
  });
}

test('o primeiro dedo sai e o que segura a corrida dirige; o de volta só gira a câmera; solto o que dirige, ela para', async ({ page }) => {
  await abrir(page, 360, 780, 'joystick');
  // Só os dedos estão em prova: o que houver no caminho não a para nem a desvia, e ela não sai da janela na máquina lenta.
  await page.evaluate(() => { const c = window.__GALAPAGO__.corpo, passo = c.passo.bind(c); c.passo = (dt, m, alvos) => passo(dt / 10, m, alvos); });
  const pedido = () => page.evaluate(() => { const { corpo: c, rig } = window.__GALAPAGO__; return { corre: c.correndo(), dirige: c.dirigindo(), x: c._direta.x, y: c._direta.y, yaw: rig.yaw }; });
  await toque('touchStart', [[90, 560, 1]]);
  for (let k = 1; k <= 6; k++) await toque('touchMove', [[90 + k * 10, 560, 1]]);
  await toque('touchStart', [[150, 560, 1], [260, 400, 2]]);
  await expect.poll(async () => (await pedido()).corre, { message: 'o segundo dedo corre' }).toBe(true);
  const antes = await pedido();
  await page.evaluate(() => { const c = window.__GALAPAGO__.corpo, d = c.drenarEventos.bind(c); window.__parou = 0; c.drenarEventos = () => { const e = d(); window.__parou += e.filter((x) => x === 'sprint:off' || x === 'direta:off').length; return e; }; });
  await toque('touchEnd', [[150, 560, 1]]);
  await page.waitForTimeout(600);
  let d = await pedido();
  expect([d.corre, d.dirige, await page.evaluate(() => window.__parou)]).toEqual([true, true, 0]);
  expect([d.x, d.y]).toEqual([expect.closeTo(antes.x, 3), expect.closeTo(antes.y, 3)]);
  // Ele arrasta para baixo: ela vira, sem a vista girar.
  for (let k = 1; k <= 10; k++) await toque('touchMove', [[260, 400 + k * 15, 2]]);
  await expect.poll(async () => { const q = await pedido(); return q.x * antes.x + q.y * antes.y; }, { message: 'ela vira com o dedo que ficou' }).toBeLessThan(0.5);
  d = await pedido();
  expect([d.corre, d.yaw]).toEqual([true, antes.yaw]);
  // O primeiro volta: só a câmera.
  await toque('touchStart', [[260, 550, 2], [90, 500, 3]]);
  for (let k = 1; k <= 6; k++) await toque('touchMove', [[260, 550, 2], [90 + k * 10, 500, 3]]);
  await expect.poll(async () => Math.abs(voltas((await pedido()).yaw - antes.yaw)) / GRAU, { message: 'a vista gira' }).toBeGreaterThan(10);
  expect((await pedido()).corre).toBe(true);
  await toque('touchEnd', [[260, 550, 2]]);
  await expect.poll(async () => { const q = await pedido(); return [q.corre, q.dirige]; }).toEqual([false, false]);
  for (let k = 1; k <= 4; k++) await toque('touchMove', [[150 - k * 15, 500, 3]]);
  await page.waitForTimeout(600);
  d = await pedido();
  expect([d.corre, d.dirige]).toEqual([false, false]);
  await toque('touchEnd', []);
});

test('INVERTER GIRO troca o lado do segundo dedo, dos dois juntos e da barra, que no joystick é um só', async ({ page }) => {
  await abrir(page, 360, 780, 'joystick');
  const yaw = async () => (await ler(page)).yaw;
  /** Arrasta 60 px para a direita, sem esperar um evento pelo outro: parado, o segundo dedo correria. Devolve os graus. */
  async function arrastar(pontos, movem) {
    const de = await yaw(), passos = [toque('touchStart', pontos)];
    for (let k = 1; k <= 6; k++) passos.push(toque('touchMove', pontos.map(([x, y, id]) => [x + (movem.includes(id) ? k * 10 : 0), y, id])));
    await Promise.all(passos);
    await expect.poll(async () => Math.abs(voltas((await yaw()) - de)) / GRAU, { message: 'a vista gira' }).toBeGreaterThan(10);
    const graus = voltas((await yaw()) - de) / GRAU;
    await toque('touchEnd', []);
    await expect.poll(async () => (await ler(page)).dirigindo).toBe(false);
    return graus;
  }
  async function segundo() {
    await toque('touchStart', [[90, 560, 1]]);
    for (let k = 1; k <= 6; k++) await toque('touchMove', [[90, 560 - k * 10, 1]]);
    await expect.poll(async () => (await ler(page)).dirigindo).toBe(true);
    return arrastar([[90, 500, 1], [220, 400, 2]], [2]);
  }
  const barra = await page.locator('#bar').boundingBox(), by = barra.y + barra.height / 2;
  expect(await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.closest('#bar')?.id, [barra.x + 100, by])).toBe('bar');
  const todos = async () => [await segundo(), await arrastar([[90, 400, 1], [200, 400, 2]], [1, 2]), await arrastar([[barra.x + 100, by, 1]], [1])].map(Math.sign);
  expect(await todos()).toEqual([-1, -1, -1]);
  await page.evaluate(() => document.getElementById('inverterGiro').click());
  expect(await todos()).toEqual([1, 1, 1]);
});

test('o toque morde o tronco e outro o solta; com o TIRO ligado, o dedo posto de novo leva o marcador, e o tiro sai ao soltar', async ({ page }) => {
  await abrir(page, 360, 780, 'joystick');
  const tocar = async () => { await toque('touchStart', [[60, 600, 1]]); await toque('touchEnd', []); }, naBoca = () => page.evaluate(() => window.__GALAPAGO__.corpo.golpes.preso?.id ?? '');
  await page.evaluate(() => document.getElementById('testeGolpes').click());
  await expect(async () => { await tocar(); await expect.poll(naBoca, { timeout: 3_000 }).toMatch(/^tronco:/); }).toPass({ timeout: 120_000 });
  await expect(async () => { await tocar(); await expect.poll(naBoca, { timeout: 3_000 }).toBe(''); }).toPass({ timeout: 120_000 });
  await page.evaluate(() => document.getElementById('testeToque').click());
  await expect(page.locator('#testeToque')).toContainText('TIRO');
  // A carga é longa para a máquina lenta: o tiro que sair saiu por soltar.
  const estado = () => page.evaluate(() => {
    const { corpo: c } = window.__GALAPAGO__, m = c.mira();
    return { carregando: c.carregando(), dirigindo: c.dirigindo(), longe: m && Math.hypot(m.x - c.pos.x, m.y - c.pos.y), recarga: c._recargas.tiro ?? 0 };
  });
  await page.evaluate(() => { window.__GALAPAGO__.corpo.cargaTiroS = 600; });
  // Na máquina lenta o dedo pode demorar a sair, e aí não foi toque: toca de novo.
  await expect(async () => {
    await toque('touchStart', [[60, 600, 1]]);
    await toque('touchEnd', []);
    await expect.poll(async () => (await estado()).carregando, { timeout: 3_000 }).toBe(true);
  }).toPass({ timeout: 120_000 });
  await toque('touchStart', [[180, 600, 1]]);
  for (let k = 1; k <= 6; k++) await toque('touchMove', [[180, 600 - k * 10, 1]]);
  await expect.poll(async () => (await estado()).longe ?? 0).toBeGreaterThan(32);
  expect(await estado()).toMatchObject({ carregando: true, dirigindo: false, recarga: 0 });
  await toque('touchEnd', []);
  await expect.poll(async () => { const e = await estado(); return [e.carregando, e.longe, e.recarga > 0]; }).toEqual([false, null, true]);
});

test('a escolha em ⚙ vale na hora, também com ela andando, e fica guardada', async ({ page }) => {
  await abrir(page, 360, 780, null);
  const botao = page.locator('#controleModo'), trocar = () => page.evaluate(() => document.getElementById('controleModo').click());
  await expect(botao).toHaveText('CONTROLE: CAMINHO');
  // Cada controle tem a sua SENSIBILIDADE, e o slider é o do que está em uso.
  const sens = page.locator('#sensTraco'), numero = page.locator('#sensTracoValor');
  const por = (v) => page.evaluate((x) => { const s = document.getElementById('sensTraco'); s.value = x; s.dispatchEvent(new Event('input')); }, v);
  await por('2');
  await expect(numero).toHaveText('2,0×');
  await toque('touchStart', [[120, 560, 1]]);
  for (let k = 1; k <= 8; k++) await toque('touchMove', [[120 + k * 20, 560 - k * 20, 1]]);
  await expect.poll(async () => (await ler(page)).emRota).toBe(true);
  await trocar();
  await expect(botao).toHaveText('CONTROLE: JOYSTICK INVISÍVEL');
  await expect(numero).toHaveText('1,0×');
  await expect(sens).toHaveValue('1');
  await por('1.5');
  await expect(numero).toHaveText('1,5×');
  // O dedo que desenhava não faz mais nada.
  for (let k = 1; k <= 4; k++) await toque('touchMove', [[280 - k * 20, 400, 1]]);
  await page.waitForTimeout(300);
  let d = await ler(page);
  expect([d.emRota, d.dirigindo]).toEqual([false, false]);
  await toque('touchEnd', []);
  await toque('touchStart', [[120, 560, 1]]);
  for (let k = 1; k <= 5; k++) await toque('touchMove', [[120, 560 - k * 12, 1]]);
  await expect.poll(async () => (await ler(page)).dirigindo).toBe(true);
  await trocar();
  await expect.poll(async () => { d = await ler(page); return [d.emRota, d.dirigindo]; }).toEqual([false, false]);
  await expect(numero).toHaveText('2,0×');
  await expect(sens).toHaveValue('2');
  await toque('touchEnd', []);
  await trocar();
  expect(await page.evaluate(() => ['galapago-controle', 'galapago-sens-traco', 'galapago-sens-joystick'].map((k) => localStorage.getItem(k)))).toEqual(['joystick', '2', '1.5']);
  const giro = page.locator('#inverterGiro');
  await expect(giro).toHaveText('INVERTER GIRO: OFF');
  await page.evaluate(() => document.getElementById('inverterGiro').click());
  await expect(giro).toHaveText('INVERTER GIRO: ON');
  expect(await page.evaluate(() => localStorage.getItem('galapago-inverter-giro'))).toBe('1');
});

for (const [controle, lento] of [['joystick', 4], ['caminho', 1]]) test(`ANIMAL, em ⚙, troca com ela andando: ${controle}, com o processador a 1/${lento}`, async ({ page }) => {
  await abrir(page, 360, 780, controle);
  await (await page.context().newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate: lento });
  const botao = page.locator('#testeAnimal');
  await expect(botao).toHaveText('ANIMAL: LOBO (TESTE)');
  const quem = () => page.evaluate(() => {
    const g = window.__GALAPAGO__, vistos = [];
    g.scene.traverseVisible((o) => { if (o === g.world.wolf.root) vistos.push('lobo'); else if (o.name.startsWith('animal-')) vistos.push(o.name.slice(7)); });
    return [g.corpo.animal, ...vistos];
  });
  await toque('touchStart', [[90, 560, 1]]);
  for (let k = 1; k <= 6; k++) await toque('touchMove', [[90 + k * 20, 560 - k * 20, 1]]);
  for (const [nome, animal] of [['COBRA', 'cobra'], ['GARÇA', 'garca'], ['BISÃO', 'bisao'], ['ANUAF', 'bola'], ['LOBO', 'lobo'], ['COBRA', 'cobra'], ['GARÇA', 'garca']]) {
    const de = await ler(page);
    await page.evaluate(() => document.getElementById('testeAnimal').click());
    await expect(botao).toHaveText(`ANIMAL: ${nome} (TESTE)`);
    expect(await quem()).toEqual([animal, animal]);
    await expect.poll(async () => { const d = await ler(page); return Math.hypot(d.x - de.x, d.y - de.y); }, { message: `${animal} segue andando` }).toBeGreaterThan(16);
  }
  await toque('touchEnd', []);
});

test('GIRO AUTOMÁTICO: o slider vale na hora, e com o dedo parado para baixo a câmera vira para trás dela', async ({ page }) => {
  await abrir(page, 360, 780, 'joystick');
  const giro = page.locator('#giroAuto'), numero = page.locator('#giroAutoValor');
  await expect(giro).toBeDisabled();
  await expect(numero).toHaveText('1,0×');
  await page.evaluate(() => document.getElementById('cameraAuto').click());
  await expect(giro).toBeEnabled();
  await page.evaluate(() => { const s = document.getElementById('giroAuto'); s.value = '1'; s.dispatchEvent(new Event('input')); });
  await expect(numero).toHaveText('4,0×');
  expect(await page.evaluate(() => localStorage.getItem('galapago-giro-automatico'))).toBe('4');
  const antes = await ler(page);
  await toque('touchStart', [[120, 520, 1]]);
  for (let k = 1; k <= 6; k++) await toque('touchMove', [[120, 520 + k * 10, 1]]);
  await expect.poll(async () => Math.abs(voltas((await ler(page)).yaw - antes.yaw)), { message: 'a vista dá meia-volta' }).toBeGreaterThan(150 * GRAU);
  expect((await ler(page)).dirigindo).toBe(true);
  await toque('touchEnd', []);
});
