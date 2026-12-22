// Cheia + pinça rápida, cratera durante a cheia, troca de janela no meio dela: água vista e água do corpo antes/depois.
import { abrir } from '../jogo.mjs'; import { servir } from '../clima_tempo/servidor.mjs';
const sem = +(process.argv[2] ?? 42), LENTO = 2;
const j = await abrir({ base: await servir(), semente: sem, largura: 300, altura: 560 });
await j.ev(async (LENTO) => { const g = window.__GALAPAGO__, c = window.__caca; g.clima.forcar('ensolarado'); g.tempo.pularPara({ estacao: 1, diaDaEstacao: 14, hora: 11 }); await c.passar(500, 33); document.getElementById('testeSapoLama').click(); await c.passar(3000, 33); g.clima.forcar('tempestade'); await c.passar(1000, 33); g.simularChuva(1, 170); await c.passar(2000, 33);
  const real = Performance.prototype.now.bind(performance); let t0 = real(); const velho = c.quadro; c.quadro = (dt) => { t0 = real(); velho(dt); }; performance.now = () => c.t + (real() - t0) * LENTO;
  const V = g.rig.camera.position.constructor, v = new V(); let geo = null, tem = new Set();
  window.__medir = () => { const a = g.agua, o = g.origem, m = g.scene.getObjectByName('pocas_relevo');
    if (m.geometry !== geo) { geo = m.geometry; tem = new Set(); const p = geo.getAttribute('position'); if (p) for (let i = 0; i < p.count; i++) tem.add(Math.floor(p.getX(i)) + ',' + Math.floor(p.getZ(i))); }
    let ve = 0, falta = 0; g.rig.camera.updateMatrixWorld();
    for (const i of a.rioDeCheia) { const x = i % a.largura, z = Math.floor(i / a.largura); v.set(o.x + x + .5, a.chao[i] + a.agua[i], o.y + z + .5).project(g.rig.camera); if (Math.abs(v.x) > 1 || Math.abs(v.y) > 1) continue; ve++; if (!tem.has((o.x + x) + ',' + (o.y + z))) falta++; }
    return [ve, falta]; };
}, LENTO);
console.log('pinça 6→18,75 em 10 quadros, falta por quadro:', await j.ev(() => { const g = window.__GALAPAGO__, c = window.__caca, L = []; g.rig.setHeight(6); for (let k = 0; k < 40; k++) c.quadro(16.7); for (let k = 0; k < 40; k++) { if (k < 10) g.rig.setHeight(6 + 12.75 * (k + 1) / 10); c.quadro(16.7); L.push(window.__medir().join('/')); } return L.join(' '); }));
// cratera na margem alagada, na cheia
console.log('cratera', await j.ev(async () => { const g = window.__GALAPAGO__, c = window.__caca, a = g.agua, o = g.origem; const n0 = a.alimentadores.size;
  let m = null; for (const i of a.rioDeCheia) { const k = i + 2; if (!a.rios.has(k)) { const d = Math.hypot(k % 80 + o.x - (o.x + g.corpo.pos.x / 32), Math.floor(k / 80) - g.corpo.pos.y / 32); if (d < 12 && d > 4 && (!m || d < m[1])) m = [k, d]; } }
  const x = o.x + m[0] % 80 + .5, z = o.y + Math.floor(m[0] / 80) + .5; g.corpo.pos = { x: (x - 3.4 - o.x) * 32, y: (z - o.y) * 32 }; g.corpo.olhar = { x: 1, y: 0 }; g.editarRelevo('cratera'); const s = g.edicoesRelevo.at(-1); const S = [];
  for (let k = 0; k < 40; k++) { await c.passar(500, 33); const i = Math.floor(s.z - o.y) * 80 + Math.floor(s.x - o.x); if (k % 5 === 0) S.push(+(a.chao[i] + a.agua[i]).toFixed(3)); }
  return { s, alimentadores: [n0, a.alimentadores.size], nivel: S.join(' ') }; }));
console.log('troca', await j.ev(async () => { const g = window.__GALAPAGO__, c = window.__caca; const out = []; const o0 = JSON.stringify(g.origem); let ant = null, antO = null, pior = [0], faltas = [];
  for (let k = 0; k < 1500 && out.length < 3; k++) { const o = { ...g.origem }; ant = g.agua.agua.slice(); const antChao = g.agua.chao.slice(); const antRio = new Set(g.agua.rios.keys()); antO = o; const ch = g.agua.sobeCheia;
    const p = g.corpo.pos; g.corpo.pos = { x: p.x + 32 * .08, y: p.y }; c.quadro(16.7); if (k % 5 === 0) await new Promise((r) => setTimeout(r, 4));
    const f = window.__medir(); if (f[1]) faltas.push([k, ...f]);
    if (g.origem.x !== o.x || g.origem.y !== o.y) { const a = g.agua, dx = g.origem.x - o.x, dz = g.origem.y - o.y; let mx = 0, on = '', n = 0; for (let z = 0; z < 80; z++) for (let x = 0; x < 80; x++) { const X = x + dx, Z = z + dz; if (X < 0 || Z < 0 || X >= 80 || Z >= 80) continue; const d = Math.abs(a.agua[z * 80 + x] - ant[Z * 80 + X]); if (d > .02) n++; if (d > mx) { mx = d; on = `${x + g.origem.x},${z + g.origem.y} ${ant[Z * 80 + X].toFixed(3)}→${a.agua[z * 80 + x].toFixed(3)} fixa ${antRio.has(Z * 80 + X)}→${a.rios.has(z * 80 + x)} chão ${antChao[Z * 80 + X].toFixed(2)}→${a.chao[z * 80 + x].toFixed(2)}`; } }
      out.push({ k, de: o, para: { ...g.origem }, cheia: [ch, a.sobeCheia], 'células que mudaram >2 cm': n, maior: +mx.toFixed(3), on, retido: a.retido }); } }
  return { o0, out, faltas: faltas.slice(0, 10), nf: faltas.length }; }));
console.log(j.erros.slice(0, 3)); await j.fechar(); process.exit(0);
