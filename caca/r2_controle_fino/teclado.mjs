// PC: (a) direção na tela de WASD x câmera; (b) Shift segurado depois da estamina zerar; (c) fome baixa: a ida sozinha briga com o WASD?
import { abrir } from '../jogo.mjs'; import { servir } from '../clima_tempo/servidor.mjs';
const sob = process.argv[2] ?? '0';
const j = await abrir({ base: await servir(), semente: 42, largura: 640, altura: 400, pref: { 'galapago-sobrevivencia': sob } });
await j.passar(300); const kb = j.page.keyboard;
await j.ev(() => { const g = window.__GALAPAGO__; window.__ev = []; const d = g.corpo.drenarEventos.bind(g.corpo); g.corpo.drenarEventos = () => { const e = d(); window.__ev.push(...e); return e; }; });
const st = () => j.ev(() => { const c = window.__GALAPAGO__.corpo; return { x: c.pos.x, y: c.pos.y, e: +c.energia.toFixed(2), corre: c.correndo(), dir: c.dirigindo(), rota: c.emRota() }; });
if (sob === '0') {
  for (const yaw of [0, 1, -2]) for (const [k, ex, ey] of [['KeyW', 0, -1], ['KeyD', 1, 0], ['KeyS', 0, 1], ['KeyA', -1, 0]]) {
    await j.ev((y) => { const g = window.__GALAPAGO__; g.corpo.cancelarRota(); g.corpo.pos = { x: 1776, y: 1648 }; g.rig.yaw = y; }, yaw); await j.passar(60);
    const a = await st(); await kb.down(k); await j.passar(500); const b = await st(); await kb.up(k); await j.passar(300);
    const dx = b.x - a.x, dy = b.y - a.y, tx = Math.cos(yaw) * dx - Math.sin(yaw) * dy, ty = Math.sin(yaw) * dx + Math.cos(yaw) * dy, l = Math.hypot(tx, ty);
    console.log(`yaw ${yaw} ${k}: tela (${(tx / l).toFixed(2)}, ${(ty / l).toFixed(2)}) esperado (${ex}, ${ey}) andou ${(l / 32).toFixed(2)} m`);
  }
  await j.ev(() => { const g = window.__GALAPAGO__; g.corpo.cancelarRota(); g.corpo.pos = { x: 1776, y: 1648 }; g.rig.yaw = 0; });
  await kb.down('KeyW'); await kb.down('ShiftLeft'); let p = await st();
  for (let s = 0; s < 14; s++) { const t = ['KeyW', 'KeyD', 'KeyS', 'KeyA'], n = t[(s + 1) % 4], v = t[s % 4]; if (s) { await kb.down(v); await kb.up(t[(s + 3) % 4]); } await j.passar(1000); const q = await st(); console.log(`Shift+W ${s + 1}s: ${(Math.hypot(q.x - p.x, q.y - p.y) / 32).toFixed(2)} m/s corre ${q.corre} energia ${q.e}`); p = q; }
} else {
  await j.ev(() => document.getElementById('baixarFomeSono').click()); let p = await st();
  await kb.down('KeyW');
  for (let s = 0; s < 14; s++) { if (s === 7) { await kb.up('KeyW'); await kb.down('KeyD'); } await j.passar(1000); const q = await st(); const e = await j.ev(() => window.__ev.splice(0)); console.log(`andou ${(Math.hypot(q.x - p.x, q.y - p.y) / 32).toFixed(2)} m/s dirigindo ${q.dir}`, 'rota:nova', e.filter((x) => x === 'rota:nova').length, 'canceladas', e.filter((x) => x === 'rota:cancelada').length, 'aviso', await j.ev(() => JSON.stringify(JSON.parse(window.__GALAPAGO__.registro()).sobrevivencia.ida))); p = q; }
}
console.log(j.erros.slice(0, 3)); await j.fechar(); process.exit(0);
