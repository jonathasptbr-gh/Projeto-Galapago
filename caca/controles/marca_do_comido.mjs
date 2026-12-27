// Marca um fruto com vizinho a menos de 0,3 m; ela o come ("COMEU ..."). A marca (anel) sai? Controle: fruto sem vizinho.
import { abrir } from '../jogo.mjs';
const semente = Number(process.argv[2] ?? 42), pref = { 'galapago-camera-auto': '0', 'galapago-sobrevivencia': '1' };
let j = await abrir({ semente, largura: 300, altura: 640, pref });
await j.passar(500, 17); await new Promise((r) => setTimeout(r, 4500));
const vida = JSON.parse(await j.ev(() => localStorage.getItem('galapago-vida-v1'))); await j.fechar();
// Fome a 66 %: come, mas sem instinto (que começa em 60 %); afinidade cheia: vai até a marca.
vida.sobrevivencia.necessidades.fome = 0.66; vida.sobrevivencia.afinidade = 1;
j = await abrir({ semente, largura: 300, altura: 640, pref: { ...pref, 'galapago-vida-v1': JSON.stringify(vida) } });
await j.ev(() => {
  const g = window.__GALAPAGO__; document.getElementById('frutosMaduros').click();
  window.tela = (x, y, z) => { g.rig.camera.updateMatrixWorld(); const v = g.rig.focus.clone().set(x, y, z).project(g.rig.camera); return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight]; };
});
await j.passar(1500, 17);
// Os frutos desenhados de pé de alcance (até 1,2 u acima do chão da célula), pela malha.
const lista = await j.ev(() => {
  const g = window.__GALAPAGO__, out = [], o = g.origem, m = g.mundo;
  g.scene.traverse((q) => { if (q.name !== 'frutos') return; const v = g.rig.focus.clone(), M = q.matrixWorld.clone(); q.updateWorldMatrix(true, false);
    for (let i = 0; i < q.count; i++) { q.getMatrixAt(i, M); v.setFromMatrixPosition(M).applyMatrix4(q.matrixWorld); out.push([v.x, v.y, v.z]); } });
  const [ax, az] = [o.x + g.corpo.pos.x / 32, o.y + g.corpo.pos.y / 32];
  return out.filter((p) => Math.hypot(p[0] - ax, p[2] - az) < 40);
});
const viz = (p) => lista.filter((q) => q !== p && Math.hypot(q[0] - p[0], q[2] - p[2]) < 0.29).length;
console.log(`frutos desenhados a até 40 m: ${lista.length}; com vizinho a < 0,3 m: ${lista.filter(viz).length}`);
let com = 0, sem = 0, resta = { com: 0, sem: 0 }, comeu = { com: 0, sem: 0 };
const longe = new Set(), um = (a) => a.filter((p) => { const k = Math.round(p[0]) + ',' + Math.round(p[2]); if (longe.has(k)) return false; longe.add(k); return true; });
const porque = {};
const nota = (k) => { porque[k] = (porque[k] ?? 0) + 1; };
const alvo0 = [...lista.filter((p, i) => viz(p)).filter(() => true), ...lista.filter((p) => !viz(p)).slice(0, 200)];
const so = process.argv[3]; // 'com' ou 'sem': só esse grupo
const alvo = um(alvo0.filter((p) => !so || (viz(p) ? 'com' : 'sem') === so));
const t0 = Date.now();
for (const p of alvo) {
  if (comeu.com + comeu.sem >= 7 || Date.now() - t0 > 200000) break;
  const ok = await j.ev(([x, z]) => { const g = window.__GALAPAGO__, c = g.corpo, o = g.origem, lx = x - o.x, lz = z - o.y; for (const [a, b] of [[1.6, 0], [-1.6, 0], [0, 1.6], [0, -1.6]]) { const q = { x: Math.floor(lx + a), y: Math.floor(lz + b) }; if (q.x > 24 && q.y > 24 && q.x < 55 && q.y < 55 && g.mundo.andavel(q, 'superficie') && g.profundidadeAgua(x + a, z + b) <= 0) { c.porEm({ x: (lx + a) * 32, y: (lz + b) * 32 }); c.marcar(''); return true; } } return false; }, [p[0], p[2]]);
  if (!ok) { nota('sem lugar ao lado'); continue; }
  await j.passar(200, 17);
  if (await j.ev((y) => { const g = window.__GALAPAGO__, h = y - g.world.wolf.root.position.y - g.world.wolf.foot; return h > 1.2; }, p[1])) { nota('alto demais'); continue; }
  await j.passar(1000, 17);
  const t = await j.ev((q) => window.tela(...q), p);
  await j.toque('touchStart', [[...t, 1]]); await j.passar(51, 17); await j.toque('touchEnd', []); await j.passar(340, 17);
  const marca = await j.ev(() => window.__GALAPAGO__.corpo.marcaId); if (!marca.startsWith('comida')) { nota('toque não marcou'); continue; }
  // O grupo é o do fruto MARCADO (o toque pode pegar o do lado).
  const [mx, mz] = marca.slice(7).split(',').map(Number), tipo = lista.filter((q) => Math.hypot(q[0] - mx, q[2] - mz) < 0.3).length > 1 ? 'com' : 'sem';
  let aviso = ''; for (let k = 0; k < 90 && !aviso.startsWith('COMEU'); k++) { await j.passar(68, 17); aviso = await j.ev(() => document.getElementById('avisoNec').textContent); }
  if (!aviso.startsWith('COMEU')) { nota('não comeu: ' + aviso); continue; }
  await j.passar(3000, 17);
  const fim = await j.ev(() => window.__GALAPAGO__.corpo.marcaId);
  comeu[tipo]++; if (fim === marca) resta[tipo]++;
  if (comeu[tipo] <= 3) console.log(`${tipo} vizinho: ${marca} ${aviso}; 3 s depois a marca é "${fim}" (esperado "")`);
}
console.log(`semente ${semente}: comidos com vizinho ${comeu.com}, a marca ficou em ${resta.com}; sem vizinho (controle) ${comeu.sem}, ficou em ${resta.sem}`, porque, j.erros);
await j.fechar(); process.exit(0);
