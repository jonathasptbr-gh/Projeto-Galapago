// B63: cratera em terra seca + chuva comum. A poça relê a célula, o sorteio muda e o bicho à vista some de um quadro para o outro.
// uso: node poca_troca_bicho.mjs [semente] [crateras 0|3] [segundos]
import { jogo } from '../r2_fauna/apoio.mjs';
const [s, n, T] = [Number(process.argv[2] ?? 1234), Number(process.argv[3] ?? 3), Number(process.argv[4] ?? 75)];
const j = await jogo({ semente: s, pref: { 'galapago-sobrevivencia': '0' }, largura: 160, altura: 240 });
const r = await j.ev(async ([n, T]) => {
  const g = __GALAPAGO__, c = __caca, w = g.janela; const t0 = Date.now(); const espera = () => new Promise((r) => setTimeout(r, 0));
  let m = { d: -1 };
  for (let z = 28; z < w.altura - 28; z += 4) for (let x = 28; x < w.largura - 28; x += 4) { let d = 99; for (let b = -24; b <= 24; b += 2) for (let a = -24; a <= 24; a += 2) if (g.profundidadeAgua(w.origem[0] + x + a + .5, w.origem[1] + z + b + .5) > 0.02) d = Math.min(d, Math.hypot(a, b)); if (d > m.d) m = { d, x: w.origem[0] + x, z: w.origem[1] + z }; }
  F.ir(m.x, m.z); for (let k = 0; k < 60; k++) { c.quadro(50); if (k % 8 === 0) await espera(); }
  const o = { ...g.corpo.olhar };
  for (const [dx, dz] of [[4, 0], [-4, 3], [0, -5]].slice(0, n)) { const p = { ...g.corpo.pos }; g.corpo.olhar = { x: dx, y: dz }; const l = Math.hypot(dx, dz); g.corpo.pos = { x: p.x + dx * 32 * (1 - 3 / l), y: p.y + dz * 32 * (1 - 3 / l) }; g.editarRelevo('cratera'); g.corpo.pos = p; } g.corpo.olhar = o;
  g.clima.forcar?.('chuva');
  const out = []; let antes = new Map(), k = 0;
  for (; k < T * 20 && Date.now() - t0 < 85000; k++) {
    c.quadro(50); if (k % 8 === 0) await espera();
    const p = F.pos(), agora = new Map();
    for (const b of [...F.bichos.values(), ...(F.seres ? [...F.seres.values()] : [])]) { if (b.esp === 'peixe' || b.esp === 'sapo' || b.estado === 'escondido' || b.alfa < 0.5 || b.toca > 0.5) continue; agora.set(b.id, { d: Math.hypot(b.x - p.x, b.z - p.z), tela: F.tela(b.x, g.rig.focus.y + (b.poleiroY !== null && b.poleiroY !== undefined ? 1.5 : 0.2), b.z), est: b.estado }); }
    for (const [id, v] of antes) if (!agora.has(id) && !F.bichos.has(id) && !F.seres?.has(id) && v.d < 14) out.push(`${(k / 20).toFixed(1)} s: ${id} (${v.est}) sumiu a ${v.d.toFixed(1)} m${v.tela ? ', NA TELA' : ''}`);
    antes = agora;
  }
  return { lugar: m, crateras: g.edicoesRelevo.length, segundos: k / 20, chuva: g.clima.estado?.chuva, seco: out };
}, [n, T]).catch((e) => String(e));
console.log(`semente ${s}, ${n} crateras. ESPERADO: ninguém some à vista. OBTIDO:`, JSON.stringify(r, null, 1));
console.log(j.erros.slice(0, 3)); await j.fechar(); process.exit(0);
