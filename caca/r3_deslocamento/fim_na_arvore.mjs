// Traço que TERMINA em cima de uma árvore ou pedra. ESPERADO: ela chega ao lado, a rota acaba e ela fica parada (Idle).
import { abrir } from '../r2_sequencias/base.mjs';
const j = await abrir({ semente: +(process.argv[2] ?? 42), largura: 240, altura: 480 });
await j.passar(300);
const N = +(process.argv[3] ?? 14), tipo = process.argv[4] ?? 'arvore';
const r = await j.ev(async ([N, tipo]) => { const g = __GALAPAGO__, w = g.world.wolf, c = g.corpo, m = g.mundo, out = [];
  const q = async (n, f) => { for (let k = 0; k < n; k++) { __caca.quadro(1000 / 60); f?.(k); if (k % 8 === 0) await new Promise((r) => setTimeout(r)); } };
  const vistos = new Set(); const orig = c._raioContato; c._raioContato = function (mm, k, l) { vistos.add(k); return orig.call(c, mm, k, l); };
  c._mundoDoPasso(m); for (let y = 26; y < m.alturaGrade - 26; y++) for (let x = 26; x < m.largura - 26; x++) c._cortarContato(m, { x: x * 32, y: y * 32 }, { x: x * 32 + 32, y: y * 32 + 32 });
  delete c._raioContato; const lim = c.limitesContato();
  const l = [...vistos].filter((k) => k.tipo === tipo && k.altura > lim.passaPorCima && k.a.x > 27 * 32 && k.a.x < (m.largura - 27) * 32 && k.a.y > 27 * 32 && k.a.y < (m.alturaGrade - 27) * 32).slice(0, N);
  for (const k of l) { let de = null; for (let a = 0; a < 16 && !de; a++) { const p = { x: k.a.x + Math.cos(a * .393) * 110, y: k.a.y + Math.sin(a * .393) * 110 }; const e = { x: k.a.x + Math.cos(a * .393) * 45, y: k.a.y + Math.sin(a * .393) * 45 }; if ([...vistos].every((o) => o === k || Math.hypot(o.a.x - p.x, o.a.y - p.y) > 60 && Math.hypot(o.a.x - e.x, o.a.y - e.y) > 45)) de = p; }
    if (!de) continue; const ox = g.origem.x, oy = g.origem.y; c.cancelarRota(); c._autoEspera = 1e9; c.pos = { ...de }; await q(5);
    const pts = []; for (let i = 0; i <= 10; i++) pts.push({ x: de.x + (k.a.x - de.x) * i / 10, y: de.y + (k.a.y - de.y) * i / 10 }); c.tracar(pts, m, true, []); let tFim = null, t = 0; await q(300, () => { t += 1 / 60; if (tFim === null && !c.emRota()) tFim = t; });
    if (g.origem.x !== ox || g.origem.y !== oy) { out.push(['trocou janela']); continue; }
    const p0 = { ...c.pos }; let and = 0, ant = p0, giro = 0, ya = w.root.rotation.y, f0 = w.faseMarcha().fase, soma = 0; const cl = {};
    await q(180, () => { and += Math.hypot(c.pos.x - ant.x, c.pos.y - ant.y); ant = { ...c.pos }; let d = w.root.rotation.y - ya; ya = w.root.rotation.y; giro += Math.abs(Math.atan2(Math.sin(d), Math.cos(d))); const f = w.faseMarcha(); cl[f.clipe] = (cl[f.clipe] ?? 0) + 1; d = f.fase - f0; soma += d < -0.5 ? d + 1 : d; f0 = f.fase; });
    out.push([tipo, 'raio', +(k.raio / 32).toFixed(2), 'alt', +k.altura.toFixed(2), tFim === null ? 'NAO ACABA' : 'acabou em ' + tFim.toFixed(1) + ' s', 'dist ao centro', +(Math.hypot(c.pos.x - k.a.x, c.pos.y - k.a.y) / 32).toFixed(2), '| de 5 a 8 s: andou', +(and / 32).toFixed(2), 'm girou', Math.round(giro * 57.3), 'clipe', JSON.stringify(cl), 'ciclos', +soma.toFixed(1), 'barrado', c.barrado()]); }
  return out; }, [N, tipo]);
for (const c of r) console.log(...c); console.log(j.erros);
await j.fechar(); process.exit(0);
