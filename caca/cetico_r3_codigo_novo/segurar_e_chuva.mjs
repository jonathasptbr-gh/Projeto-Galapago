// Cético: a cratera aberta por TOQUE REAL (segurar), no ponto de partida ou num rumo andado, e a chuva comum.
// uso: node segurar_e_chuva.mjs <semente> <crateras 0..3> <s de chuva> <dx> <dz>
// dx,dz (m): deslocamento do ponto inicial (para achar terra seca)
import { jogo } from '../r2_fauna/apoio.mjs';
const [s, n, T, dx, dz] = [7, 1, 90, 0, 0].map((d, i) => Number(process.argv[i + 2] ?? d));
const j = await jogo({ semente: s, pref: { 'galapago-sobrevivencia': '0', 'galapago-hab-cratera': '1' }, largura: 240, altura: 420 });
await j.ev(async ([dx, dz]) => { const p = F.pos(); F.ir(p.x + dx, p.z + dz); }, [dx, dz]);
await j.passar(4000, 50);
const crateras = [];
for (let k = 0; k < n; k++) {
  await j.toque('touchStart', [[120, 380, 1]]); await j.passar(700, 33);
  await j.toque('touchEnd', []); await j.passar(1500, 33);
  crateras.push(await j.ev(() => { const g = __GALAPAGO__, p = F.pos(); return { n: g.edicoesRelevo.length, pos: [p.x, p.z], selos: g.edicoesRelevo.map((e) => [e.x, e.z, e.raio]) }; }));
  if (k < n - 1) { // anda por toque: traço para o lado
    const l = k % 2 ? -1 : 1;
    await j.toque('touchStart', [[120, 230, 1]]); for (let q = 1; q < 9; q++) { await j.toque('touchMove', [[120 + l * q * 10, 230 + q * 4, 1]]); await j.passar(40, 20); } await j.toque('touchEnd', []); await j.passar(3500, 40);
  }
}
console.log('crateras por toque', JSON.stringify(crateras.at(-1) ?? null));
const r = await j.ev(async (T) => {
  const g = __GALAPAGO__, c = __caca, t0 = Date.now(), out = []; let k = 0, antes = new Map(), entrou = 0;
  let agua = 99; const p0 = F.pos(); for (let b = -20; b <= 20; b++) for (let a = -20; a <= 20; a++) if (g.profundidadeAgua(p0.x + a, p0.z + b) > 0.03) agua = Math.min(agua, Math.hypot(a, b));
  g.clima.forcar('chuva');
  for (; k < T * 20 && Date.now() - t0 < 100000; k++) {
    c.quadro(50); if (k % 8 === 0) await new Promise((r) => setTimeout(r, 0));
    const p = F.pos(), ag = new Map();
    for (const b of [...F.bichos.values(), ...F.seres.values()]) { if (b.esp === 'peixe' || b.esp === 'sapo' || b.estado === 'escondido' || b.alfa < 0.9 || b.toca > 0.5) continue; ag.set(b.id, { x: b.x, z: b.z, d: Math.hypot(b.x - p.x, b.z - p.z), tela: F.tela(b.x, g.rig.focus.y + 0.3, b.z), est: b.estado }); }
    for (const [id, v] of antes) if (!ag.has(id) && !F.bichos.has(id) && !F.seres.has(id) && v.d < 14) { const [i, q] = id.split(':')[0].split(',').map(Number); out.push(`${(k / 20).toFixed(1)}s ${id} (${v.est}) a ${v.d.toFixed(1)} m${v.tela ? ' NA TELA' : ''}; agora na célula: ${[...F.bichos.keys(), ...F.seres.keys()].filter((o) => o.startsWith(`${i},${q}:`)).join(' ') || 'nada'}; água no ponto ${g.profundidadeAgua(v.x, v.z).toFixed(3)}`); }
    antes = ag;
  }
  return { aguaAntesDaChuvaA_m: +agua.toFixed(1), crateras: g.edicoesRelevo.length, s: k / 20, chuva: g.clima.estado, sumicos: out };
}, T).catch(String);
console.log(`semente ${s}, ${n} toques de segurar. ESPERADO 0 sumiços. OBTIDO`, JSON.stringify(r, null, 1)); console.log(j.erros.slice(0, 3)); await j.fechar(); process.exit(0);
