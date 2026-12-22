// TROCAR SEMENTE, joga na outra, e o gesto VOLTAR do aparelho (bfcache ligado, como no Chrome de verdade).
import { createRequire } from 'node:module'; import { servir } from '../clima_tempo/servidor.mjs';
const { chromium } = createRequire(new URL('../../web/', import.meta.url))('@playwright/test');
const base = (await servir()).replace('127.0.0.1', 'localhost');
const nav = await chromium.launch({ ...(process.env.GALAPAGO_CHROMIUM ? { executablePath: process.env.GALAPAGO_CHROMIUM } : { channel: 'chromium' }), headless: true, ignoreDefaultArgs: ['--disable-back-forward-cache'], args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader-webgl', '--enable-unsafe-swiftshader'] });
const ctx = await nav.newContext({ viewport: { width: 240, height: 480 }, hasTouch: true, isMobile: true }); const p = await ctx.newPage();
await p.addInitScript(() => { if (!localStorage.getItem('galapago-sobrevivencia')) localStorage.setItem('galapago-sobrevivencia', '1'); addEventListener('pageshow', (e) => { window.__volta = e.persisted; }); const P = WebGL2RenderingContext.prototype; for (const f of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced', 'drawRangeElements']) P[f] = () => {}; });
const pronto = () => p.waitForFunction(() => window.__GALAPAGO__, null, { timeout: 60000 });
const save = () => p.evaluate(() => { const v = JSON.parse(localStorage.getItem('galapago-vida-v1')); return v && { semente: v.posicao.semente, relogioS: Math.round(v.relogioS), sede: +v.sobrevivencia.necessidades.sede.toFixed(3) }; });
await p.goto(base + '?semente=42'); await pronto(); await p.waitForTimeout(1500);
await p.evaluate(() => document.getElementById('trocarSemente')?.click() ?? [...document.querySelectorAll('button')].find((b) => /TROCAR SEMENTE/.test(b.textContent)).click());
await p.waitForSelector('#aberturaForm', { state: 'visible' }); console.log('na abertura', await save());
await p.fill('#sementeCampo', '7'); await p.click('#sementeEntrar'); await pronto();
await p.evaluate(() => { window.__GALAPAGO__.tempo.segundos += 5 * 86400; }); await p.waitForTimeout(5000); console.log('jogou 5 dias na 7', await save());
await p.goBack({ waitUntil: 'commit' }).catch((e) => console.log(String(e).slice(0, 100))); await p.waitForTimeout(1500); await pronto();
console.log('voltou', await p.evaluate(() => [location.search, 'bfcache', window.__volta, Math.round(window.__GALAPAGO__.tempo.segundos)]), await save());
await p.waitForTimeout(5000); console.log('ESPERADO relógio ≥ o da semente 7; OBTIDO 5 s depois', await save());
await nav.close(); process.exit(0);
