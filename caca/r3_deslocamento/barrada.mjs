// Parada diante de obstáculo com a rota guardada: qual clipe toca? ESPERADO: pose de parada (Idle) e nenhum passo. Também a carga do tiro.
import { abrir } from '../r2_sequencias/base.mjs';
const j = await abrir({ semente: +(process.argv[2] ?? 42), largura: 240, altura: 480 });
await j.passar(300);
const r = await j.ev(async () => { const g = __GALAPAGO__, w = g.world.wolf, c = g.corpo, m = g.mundo, out = [];
  const q = async (n, f) => { for (let k = 0; k < n; k++) { __caca.quadro(1000 / 60); f?.(k); if (k % 8 === 0) await new Promise((r) => setTimeout(r)); } };
  c.passo(1 / 60, m, []); await q(60);
  let cs; { const pg = c._mc; const col = c._cols; } 
  // colisores: os da cópia usada pelo corpo, via _cortarContato -> perto; lidos pelo espião
  const vistos = new Set(); const orig = c._raioContato.bind(c); c._raioContato = (mm, k, l) => { vistos.add(k); return orig(mm, k, l); };
  for (let y = 12; y < m.alturaGrade - 12; y += 1) for (let x = 12; x < m.largura - 12; x += 1) c._cortarContato(m, { x: x * 32, y: y * 32 }, { x: x * 32 + 32, y: y * 32 + 32 });
  c._raioContato = orig; delete c._raioContato;
  const P = 32; const lim = c.limitesContato(); const alt = [...vistos].filter((k) => k.tipo !== 'arvore' && k.altura > lim.sobe);
  const res = { n: vistos.size, tipos: {}, casos: [] }; for (const k of vistos) res.tipos[k.tipo] = (res.tipos[k.tipo] ?? 0) + 1; res.altos = alt.length;
  for (const k of alt.slice(0, 14)) { const mx = (k.a.x + k.b.x) / 2, my = (k.a.y + k.b.y) / 2; let ex = k.b.x - k.a.x, ey = k.b.y - k.a.y; const L = Math.hypot(ex, ey) || 1; if (L < 2) { ex = 0; ey = 1; } else { ex /= L; ey /= L; } const nx = -ey, ny = ex;
    const de = { x: mx + nx * 110, y: my + ny * 110 }; c.cancelarRota(); c._autoEspera = 1e9; c.pos = { ...de }; c.olhar = { x: -nx, y: -ny }; await q(10); const ox = g.origem.x, oy = g.origem.y;
    const pts = [{ ...c.pos }]; for (let i = 1; i <= 14; i++) pts.push({ x: de.x - nx * 16 * i, y: de.y - ny * 16 * i }); c.tracar(pts, m, true, []); await q(420);
    if (g.origem.x !== ox || g.origem.y !== oy) { res.casos.push('trocou janela'); continue; }
    if (!c.emRota()) { res.casos.push([k.tipo, +k.altura.toFixed(2), +(L / 32).toFixed(1), 'chegou']); continue; }
    const p0 = { ...c.pos }; let voltas = 0, f0 = w.faseMarcha().fase, soma = 0; const cl = {}; await q(180, () => { const f = w.faseMarcha(); cl[f.clipe] = (cl[f.clipe] ?? 0) + 1; const d = f.fase - f0; soma += d < -0.5 ? d + 1 : d; f0 = f.fase; });
    res.casos.push([k.tipo, +k.altura.toFixed(2), +(L / 32).toFixed(1), 'BARRADA', 'andou em 3 s', +(Math.hypot(c.pos.x - p0.x, c.pos.y - p0.y) / 32).toFixed(2), JSON.stringify(cl), 'ciclos', +soma.toFixed(2), 'barrado()', c.barrado()]); }
  return res; });
console.log(JSON.stringify({ ...r, casos: 0 })); for (const c of r.casos) console.log(...[c].flat()); console.log(j.erros);
await j.fechar(); process.exit(0);
