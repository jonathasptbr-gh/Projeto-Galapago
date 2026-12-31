// prova.mjs <árvore> <conteúdo> : abre o build da árvore e prova que o conteúdo fictício vive no jogo.
import { createRequire } from 'node:module'; import { spawn } from 'node:child_process'; import net from 'node:net';
const [arv, qual] = process.argv.slice(2), W = `${import.meta.dirname}/${arv}/web`;
const { chromium } = createRequire('/home/user/Projeto-Galapago/web/package.json')('@playwright/test');
const { semDesenho } = await import(`${W}/e2e/sem_desenho.mjs`);
const porta = await new Promise((r) => { const s = net.createServer().listen(0, () => { const p = s.address().port; s.close(() => r(p)); }); });
const srv = spawn('node_modules/.bin/vite', ['preview', '--host', '127.0.0.1', '--port', porta, '--strictPort'], { cwd: W, stdio: 'ignore' });
let nav, ruim = 0;
const ok = (c, m, v) => { if (!c) ruim++; console.log(`${c ? 'ok  ' : 'FALHA'} ${arv}: ${m}`, v ?? ''); };
try {
  await new Promise((r) => setTimeout(r, 1500));
  nav = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--disable-dev-shm-usage'] });
  const page = await nav.newPage({ viewport: { width: 390, height: 844 } }), erros = [];
  page.on('pageerror', (e) => erros.push(e.message)); page.on('console', (m) => m.type() === 'error' && erros.push(m.text()));
  await semDesenho(page);
  if (qual === 'habilidade') await page.addInitScript(() => localStorage.setItem('galapago-hab-tremor', '1'));
  const t0 = Date.now();
  await page.goto(`http://127.0.0.1:${porta}/?semente=42`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__GALAPAGO__, null, { timeout: 120000 });
  await page.waitForFunction(() => document.querySelector('#loading').classList.contains('off'));
  console.log(arv, 'aberto em', Date.now() - t0, 'ms');
  await page.evaluate(() => { const g = window.__GALAPAGO__; g.corpo._autoEspera = 1e9; g.corpo.autonomia = 'parado';
    window.espera = (s) => new Promise((r) => { const t = performance.now(); (function q() { performance.now() - t > s * 1000 ? r() : requestAnimationFrame(q); })(); });
    window.vigia = (s, f) => new Promise((r) => { const t = performance.now(), v = []; (function q() { v.push(f()); performance.now() - t > s * 1000 ? r(v) : requestAnimationFrame(q); })(); });
    window.reto = (m) => { const c = g.corpo; for (const [x, y] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { c.comandar({ acao: 'mover', pontos: Array.from({ length: m + 1 }, (_, i) => ({ x: c.pos.x + x * 32 * i, y: c.pos.y + y * 32 * i })) }, g.mundo, g.alvos); if (c.emRota()) return [x, y]; } return null; };
  });
  await (await import('./casos.mjs'))[qual]({ page, ok });
  ok(erros.length === 0, 'sem erro na página', erros.slice(0, 3));
} catch (e) { ruim++; console.log('FALHA', arv, e.message.slice(0, 600)); } finally { await nav?.close(); srv.kill(); }
process.exit(ruim ? 1 : 0);
