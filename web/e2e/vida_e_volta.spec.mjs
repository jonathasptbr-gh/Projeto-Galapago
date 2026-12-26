import { expect, test } from '@playwright/test';
import { semDesenho } from './sem_desenho.mjs';

// A vida salva entre abas, opção e morte; a rede que cai na abertura; e a
// volta do contexto WebGL. Jogo real; só os `gl.draw*` viram nada (o que se
// confere aqui é estado, e o desenho por software levaria minutos).

/** Uma vida e uma cratera como as gravou a versão 0.1.374, no lugar em que a semente 42 nasce, 200 m a leste. */
const VIDA = '{"versao":1,"sobrevivencia":{"necessidades":{"fome":0.2,"sede":0.9987994559585579,"sono":0.4,"vida":1,"venenoS":0,"queimaduraS":0,"apagada":false},"ciclo":{"idadeDias":7,"luas":1,"dia":{},"semana":{},"adulto":{},"pesos":{},"escolhas":[],"mudancas":[],"lembrar":[],"viuDia":true,"viuNoite":false,"relatorioAberto":false,"opcoes":[]},"afinidade":0.5,"recusas":{},"dormindo":false,"molhado":0},"relogioS":810691.5133678654,"posicao":{"semente":42,"origemX":112,"origemZ":-128,"x":167.5,"z":-76.5,"olharX":1,"olharZ":0}}';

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
const vida = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('galapago-vida-v1')));
const estado = (page) => page.evaluate(() => {
  const g = window.__GALAPAGO__, v = JSON.parse(g.registro()).sobrevivencia;
  return { x: g.origem.x + g.corpo.pos.x / 32, z: g.origem.y + g.corpo.pos.y / 32, hora: g.tempo.estado().hora, relogio: g.tempo.segundos, sobrevivencia: v };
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

test('duas abas: a última em que se jogou grava, e a outra recarrega ao voltar', async ({ context }) => {
  await preparar(context, { 'galapago-sobrevivencia': '1', 'galapago-vida-v1': VIDA });
  const a = await context.newPage();
  await abrir(a);
  expect((await estado(a)).x).toBeCloseTo(167.5, 0);
  await a.evaluate(() => window.__GALAPAGO__.editarRelevo('cratera'));
  await visibilidade(a, 'hidden');
  const b = await context.newPage();
  await abrir(b);
  await b.evaluate(() => {
    const g = window.__GALAPAGO__;
    g.tempo.segundos += 3 * 86400;
    g.corpo.pos = { x: g.corpo.pos.x + 8 * 32, y: g.corpo.pos.y };
    g.editarRelevo('cratera');
    window.dispatchEvent(new Event('pagehide'));
  });
  const relevo = () => a.evaluate(() => JSON.parse(localStorage.getItem('galapago-save-42')).relevo.length);
  // O que B gravou ao sair chega à outra aba um instante depois.
  await expect.poll(async () => (await vida(a)).posicao.x).toBeCloseTo(175.5, 0);
  await b.close();
  const deB = await vida(a);
  expect(await relevo()).toBe(2);
  // A aba esquecida passa pela hora de gravar e pela edição do relevo sem mexer em nada.
  await a.evaluate(() => { window.__GALAPAGO__.editarRelevo('cratera'); window.dispatchEvent(new Event('pagehide')); });
  expect(await vida(a)).toEqual(deB);
  expect(await relevo()).toBe(2);
  // Se ela morre esquecida, não apaga a vida da outra nem recomeça sozinha.
  await a.evaluate(() => {
    window.__velha = true;
    for (let i = 0; i < 10; i++) document.getElementById('ferirVida').click();
    for (let i = 0; i < 4; i++) document.getElementById('estadoTeste').click();
  });
  await expect(a.locator('#morte')).toBeVisible({ timeout: 120_000 });
  await a.waitForTimeout(6000);
  expect(await a.evaluate(() => window.__velha)).toBe(true);
  expect(await vida(a)).toEqual(deB);
  const recarregou = a.waitForEvent('load');
  await visibilidade(a, 'visible').catch(() => undefined);
  await recarregou;
  await pronto(a);
  expect((await estado(a)).relogio).toBeGreaterThanOrEqual(deB.relogioS);
  expect((await estado(a)).x).toBeCloseTo(deB.posicao.x, 0);
});

test('aba aberta em segundo plano não toma o save de quem joga', async ({ context }) => {
  await preparar(context, { 'galapago-sobrevivencia': '1', 'galapago-vida-v1': VIDA });
  const a = await context.newPage();
  await abrir(a);
  const b = await context.newPage();
  await b.addInitScript(() => Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' }));
  await b.goto('/?semente=42', { waitUntil: 'load' });
  await b.waitForTimeout(4000);
  await a.evaluate(() => { window.__GALAPAGO__.tempo.segundos += 86400; window.dispatchEvent(new Event('pagehide')); });
  expect((await vida(a)).relogioS).toBeGreaterThan(810691 + 86400);
  // Vista, ela entra com o que a outra gravou.
  await visibilidade(b, 'visible');
  await pronto(b);
  expect((await estado(b)).relogio).toBeGreaterThan(810691 + 86400);
});

test('SOBREVIVÊNCIA desligada: abre no lugar do link às 9 h, a vida espera intacta e volta ao ligar', async ({ context }) => {
  await preparar(context, { 'galapago-sobrevivencia': '0', 'galapago-vida-v1': VIDA });
  const page = await context.newPage();
  await abrir(page, '?semente=42&x=512&z=256');
  const e = await estado(page);
  expect(e.x).toBeGreaterThan(400);
  expect(e.hora).toBeGreaterThan(8.9);
  expect(e.hora).toBeLessThan(9.5);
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
  expect(await page.evaluate(() => window.__GALAPAGO__.desempenho.ritmoDoLimite.fps)).toBe(30);
  const em30 = await quadrosDaTela(page, 60);
  expect(em30.rodou.slice(32)).toMatch(/^1?(01)+0?$/);
  expect(em30.fps).toBe('30 FPS');
  expect((await quadrosDaTela(page, 120)).rodou.slice(48)).toMatch(/^0{0,3}(1000)+1?0{0,2}$/);
  await expect(page.locator('#tamanhoAgua')).toHaveText('ÁGUA: 2/3');
  await botao(page, 'tamanhoAgua');
  const pulo = await page.evaluate(() => window.__GALAPAGO__.corpo.puloAuto);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await pronto(page);
  expect(await page.evaluate(() => window.__GALAPAGO__.corpo.puloAuto)).toBe(pulo);
  await expect(page.locator('#limiteQuadros')).toHaveText('LIMITE DE QUADROS: 30');
  await expect(page.locator('#tamanhoAgua')).toHaveText('ÁGUA: 1/3');
  await expect(page.locator('#fpsTela')).toHaveText(/^\d+ FPS$/, { timeout: 60_000 });
  expect(await page.evaluate(() => localStorage.getItem('galapago-vida-v1'))).toBe(VIDA);
  const recarregou = page.waitForEvent('load');
  await botao(page, 'sobrevivencia').catch(() => undefined);
  await recarregou;
  await pronto(page);
  const volta = await estado(page);
  expect(volta.x).toBeCloseTo(167.5, 0);
  expect(volta.z).toBeCloseTo(-76.5, 0);
  expect(volta.relogio).toBeGreaterThanOrEqual(810691);
});

test('recarregar na tela de morte recomeça na origem da semente, numa vida nova', async ({ context }) => {
  const longe = JSON.parse(VIDA);
  Object.assign(longe.posicao, { origemX: 512, origemZ: 256, x: 567.5, z: 307.5 });
  longe.sobrevivencia.necessidades = { ...longe.sobrevivencia.necessidades, vida: 0.03, fome: 0, sede: 0, sono: 0, venenoS: 60 };
  await preparar(context, { 'galapago-sobrevivencia': '1', 'galapago-vida-v1': JSON.stringify(longe) });
  const page = await context.newPage();
  await abrir(page);
  expect((await estado(page)).x).toBeGreaterThan(400);
  await page.waitForFunction(() => !document.getElementById('morte').hidden && localStorage.getItem('galapago-vida-v1') === null, null, { timeout: 120_000 });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await pronto(page);
  const e = await estado(page);
  expect(Math.abs(e.x - 151) + Math.abs(e.z + 53)).toBeLessThan(20);
  expect((await page.evaluate(() => document.getElementById('morte').hidden))).toBe(true);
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
