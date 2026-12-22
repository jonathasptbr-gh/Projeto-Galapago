// Cético QUADRO-4: relógio virtual (sem carga da máquina). Toque de 100 ms reais; controle: quadros normais. Defeito: a subida é tratada depois do quadro longo.
// A ordem dos eventos é a que o navegador entrega: down tratado; thread presa; na volta, o evento de subida (alinhado ao rAF) ou o rAF antes dele.
// Relógio real: thread presa DENTRO de um quadro do jogo (rAF), como um engasgo de verdade.
import { abrir } from '../jogo.mjs'; import { servir } from '../quadro/servir.mjs';
const j = await abrir({ base: await servir(), semente: 7, relogio: false, largura: 240, altura: 480, pref: { 'galapago-sobrevivencia': '1', 'galapago-hab-cratera': '1' } });
await j.page.waitForTimeout(1500);
await j.ev(() => { window.__ev = []; const c = document.getElementById('game');
  for (const t of ['pointerdown', 'pointerup']) c.addEventListener(t, (e) => { __ev.push([t, e.timeStamp, performance.now()]);
    if (t === 'pointerdown' && window.__preso) { const ms = window.__preso; requestAnimationFrame(() => { const t0 = performance.now(); while (performance.now() - t0 < ms); }); } }, true); });
const alvo = () => j.ev(() => { const g = window.__GALAPAGO__; const w = g.world.wolf.root.position.clone().project(g.rig.camera); return [(w.x + 1) / 2 * innerWidth, (1 - w.y) / 2 * innerHeight - 3]; });
for (const b of [0, 0, 0, 0, 300, 300, 300, 300, 500, 500, 500, 500]) {
  await j.ev((b) => { __ev.length = 0; window.__preso = b; window.__GALAPAGO__.corpo.cancelarRota(); }, b); await j.page.waitForTimeout(500);
  const [x, y] = await alvo(); const antes = await j.ev(() => { document.getElementById('avisoNec').textContent = '-'; return window.__GALAPAGO__.edicoesRelevo.length; });
  const a = j.toque('touchStart', [[x, y, 1]]); await new Promise((r) => setTimeout(r, 70)); const z = j.toque('touchEnd', []); await a; await z;
  await j.page.waitForTimeout(700);
  const r = await j.ev(() => ({ e: __ev, aviso: document.getElementById('avisoNec').textContent, selos: window.__GALAPAGO__.edicoesRelevo.length }));
  const e = r.e; console.log(`preso ${b}: dedo ${(e[1]?.[1] - e[0]?.[1]).toFixed(0)} ms, medido ${(e[1]?.[2] - e[0]?.[2]).toFixed(0)} ms, aviso "${r.aviso}", crateras +${r.selos - antes}`);
}
console.log(j.erros); await j.fechar(); process.exit(0);
