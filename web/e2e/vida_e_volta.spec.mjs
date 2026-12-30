import { expect, test } from '@playwright/test';
import { semDesenho } from './sem_desenho.mjs';

// O save entre abas e as preferências na volta; a rede que cai na abertura; e
// a volta do contexto WebGL. Jogo real; só os `gl.draw*` viram nada (o que se
// confere aqui é estado, e o desenho por software levaria minutos).


async function preparar(context, guardado = {}) {
  await semDesenho(context);
  await context.addInitScript((g) => {
    if (localStorage.getItem('teste-pronto')) return;
    localStorage.setItem('teste-pronto', '1');
    for (const [k, v] of Object.entries(g)) localStorage.setItem(k, v);
  }, guardado);
}
const pronto = (page) => page.waitForFunction(() => window.__GALAPAGO__ && document.querySelector('#loading')?.classList.contains('off'), null, { timeout: 120_000 });
async function abrir(page, query = '?semente=42') {
  await page.goto(`/${query}`, { waitUntil: 'domcontentloaded' });
  await pronto(page);
}
const estado = (page) => page.evaluate(() => {
  const g = window.__GALAPAGO__;
  return { x: g.origem.x + g.corpo.pos.x / 32, hora: g.tempo.estado().hora };
});
const visibilidade = (page, v) => page.evaluate((v) => {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => v });
  document.dispatchEvent(new Event('visibilitychange'));
}, v);
/** Em quais de 96 quadros de uma tela de mentira de `hz` o jogo rodou (desenhou), e o FPS que ele mostra. */
const quadrosDaTela = (page, hz) => page.evaluate(async (hz) => {
  const g = window.__GALAPAGO__, raf = window.requestAnimationFrame, desenha = g.pipeline.render;
  let t = performance.now(), n = 0, fim;
  const rodou = [], acabou = new Promise((ok) => { fim = ok; });
  g.pipeline.render = (...a) => { n++; return desenha.apply(g.pipeline, a); };
  window.requestAnimationFrame = (f) => raf.call(window, () => {
    const antes = n;
    t += 1000 / hz;
    if (rodou.length === 96) { window.requestAnimationFrame = raf; fim(); }
    f(t);
    rodou.push(n - antes);
  });
  await acabou;
  delete g.pipeline.render;
  return { rodou: rodou.slice(0, 96).map((v) => Math.min(1, v)).join(''), fps: document.getElementById('fpsTela').textContent };
}, hz);
/** Clica num botão do ⚙ sem abrir o painel. */
const botao = (page, id) => page.evaluate((id) => document.getElementById(id).click(), id);

/** Anda `m` para leste, abre uma cratera e deixa a página: grava. (No mesmo ponto só cabem duas.) */
const cavar = (page, m = 8) => page.evaluate((m) => {
  const g = window.__GALAPAGO__;
  g.corpo.pos = { x: g.corpo.pos.x + m * 32, y: g.corpo.pos.y };
  g.editarRelevo('cratera');
  window.dispatchEvent(new Event('pagehide'));
}, m);
/** Quantas crateras o save da semente guarda. */
const crateras = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('galapago-save-42'))?.relevo.length ?? 0);

test('duas abas: a última em que se jogou grava, e a outra recarrega ao voltar', async ({ context }) => {
  await preparar(context);
  const a = await context.newPage();
  await abrir(a);
  await cavar(a);
  await visibilidade(a, 'hidden');
  const b = await context.newPage();
  await abrir(b);
  await cavar(b);
  // O que B gravou ao sair chega à outra aba um instante depois.
  await expect.poll(() => crateras(a)).toBe(2);
  await b.close();
  // A aba esquecida edita o relevo e sai sem mexer no save.
  await cavar(a);
  expect(await crateras(a)).toBe(2);
  const recarregou = a.waitForEvent('load');
  await visibilidade(a, 'visible').catch(() => undefined);
  await recarregou;
  await pronto(a);
  // De volta, ela traz as duas e volta a gravar.
  await cavar(a, 16);
  expect(await crateras(a)).toBe(3);
});

test('aba aberta em segundo plano não toma o save de quem joga', async ({ context }) => {
  await preparar(context);
  const a = await context.newPage();
  await abrir(a);
  const b = await context.newPage();
  await b.addInitScript(() => Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' }));
  await b.goto('/?semente=42', { waitUntil: 'load' });
  await b.waitForTimeout(4000);
  await cavar(a);
  expect(await crateras(a)).toBe(1);
  // Vista, ela entra com o que a outra gravou.
  await visibilidade(b, 'visible');
  await pronto(b);
  await cavar(b);
  expect(await crateras(b)).toBe(2);
});

test('abre no lugar do link às 9 h, sem ler a vida de versões antigas; PULO AUTO, FPS NA TELA e LIMITE DE QUADROS voltam na próxima visita', async ({ context }) => {
  const antigas = { 'galapago-sobrevivencia': '1', 'galapago-vida-v1': '{"versao":1}', 'galapago-dieta': 'carnivora' };
  await preparar(context, antigas);
  const page = await context.newPage();
  await abrir(page, '?semente=42&x=512&z=256');
  const e = await estado(page);
  expect(e.x).toBeGreaterThan(400);
  expect(e.hora).toBeGreaterThan(8.9);
  expect(e.hora).toBeLessThan(9.5);
  expect(await page.evaluate((c) => c.filter((k) => localStorage.getItem(k) !== null), Object.keys(antigas))).toEqual([]);
  // O PULO AUTO escolhido fica para a próxima visita.
  await botao(page, 'puloAuto');
  // O FPS NA TELA nasce desligado; ligado, aparece, não pega toque e volta ligado.
  await expect(page.locator('#fpsTela')).toBeHidden();
  await botao(page, 'fpsNaTela');
  await expect(page.locator('#fpsTela')).toHaveText(/^\d+ FPS$/);
  expect(await page.evaluate(() => { const r = document.getElementById('fpsTela').getBoundingClientRect(); return document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)?.id; })).not.toBe('fpsTela');
  // LIMITE DE QUADROS: em 60 roda em todo quadro da tela, e a 120 Hz em um a cada dois; em 30, em um a cada dois (ou quatro, a 120 Hz), e o número diz 30.
  await expect(page.locator('#limiteQuadros')).toHaveText('LIMITE DE QUADROS: 60');
  expect((await quadrosDaTela(page, 60)).rodou).toMatch(/^.1{95}$/);
  expect((await quadrosDaTela(page, 120)).rodou.slice(48)).toMatch(/^1?(01)+0?$/);
  await botao(page, 'limiteQuadros');
  await expect(page.locator('#limiteQuadros')).toHaveText('LIMITE DE QUADROS: 30');
  // O registro passa a julgar o quadro por esse ritmo.
  expect(await page.evaluate(() => window.__GALAPAGO__.streaming().ritmo_fps)).toBe(30);
  const em30 = await quadrosDaTela(page, 60);
  expect(em30.rodou.slice(32)).toMatch(/^1?(01)+0?$/);
  expect(em30.fps).toBe('30 FPS');
  expect((await quadrosDaTela(page, 120)).rodou.slice(48)).toMatch(/^0{0,3}(1000)+1?0{0,2}$/);
  const pulo = await page.evaluate(() => window.__GALAPAGO__.corpo.puloAuto);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await pronto(page);
  expect(await page.evaluate(() => window.__GALAPAGO__.corpo.puloAuto)).toBe(pulo);
  await expect(page.locator('#limiteQuadros')).toHaveText('LIMITE DE QUADROS: 30');
  await expect(page.locator('#fpsTela')).toHaveText(/^\d+ FPS$/, { timeout: 60_000 });
});

test('o código que não baixou é pedido de novo sozinho, e o jogo abre', async ({ context }) => {
  await preparar(context);
  const page = await context.newPage();
  let semRede = true;
  await page.route('**/assets/three-*.js', (rota) => (semRede ? rota.abort() : rota.continue()));
  await page.goto('/?semente=42', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('#cargaDenovo')).toBeVisible();
  semRede = false;
  await pronto(page);
  expect(new URL(page.url()).searchParams.has('guardada')).toBe(false);
});

test.describe('a mata que não baixou', () => {
// O service worker baixa por conta própria, fora do `page.route`, e consertaria a falha.
test.use({ serviceWorkers: 'block' });
for (const arquivo of ['flora.json', 'flora_f1.json', 'flora_estilo.json', 'flora_t3.bin']) test(`${arquivo} não baixou: avisa, e tentar de novo traz a mata inteira`, async ({ context }) => {
  await preparar(context);
  const page = await context.newPage();
  let semRede = true;
  await page.route(`**/data/${arquivo}*`, (rota) => (semRede ? rota.abort() : rota.continue()));
  await page.goto('/?semente=42', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('#loading')).toContainText('A MATA NÃO BAIXOU INTEIRA', { timeout: 60_000 });
  expect(await page.evaluate(() => window.__GALAPAGO__ ?? null)).toBeNull();
  if (arquivo === 'flora.json') {
    // Entrar assim: o jogo abre com a mata simples.
    await page.locator('#cargaAssim').click();
    await pronto(page);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.locator('#cargaAssim')).toBeVisible({ timeout: 60_000 });
  }
  semRede = false;
  await page.locator('#cargaDenovo').click();
  await pronto(page);
  await expect(page.locator('#cargaAssim')).toHaveCount(0);
});
});

test('contexto WebGL perdido e devolvido: nenhum quadro quebra e o passe de sombra do jogo continua', async ({ context }) => {
  await preparar(context);
  const page = await context.newPage();
  const erros = [];
  page.on('pageerror', (e) => erros.push(e.message));
  await abrir(page);
  const passes = () => page.evaluate(() => { const c = window.__GALAPAGO__.cacheSombra; return c.remendos + c.redesenhos + c.inteiros; });
  await page.evaluate(() => { window.__perda = window.__GALAPAGO__.pipeline.renderer.getContext().getExtension('WEBGL_lose_context'); window.__perda.loseContext(); });
  await page.waitForTimeout(500);
  await page.evaluate(() => window.__perda.restoreContext());
  await page.waitForFunction(() => !window.__GALAPAGO__.pipeline.renderer.getContext().isContextLost());
  const antes = await passes();
  await page.evaluate(() => { const g = window.__GALAPAGO__; g.tempo.segundos += 3600; });
  await expect.poll(passes).toBeGreaterThan(antes);
  await expect(page.locator('#loading')).toHaveClass(/off/);
  expect(erros).toEqual([]);
});
