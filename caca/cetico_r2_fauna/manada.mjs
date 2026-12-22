// CETICO r2_fauna-4 e 5: semente 7, cria NATURAL (MOTIVO CRIA nao; so o sorteio), ela atira com FOGO ligado; espera os 60 s de verdade. Bote de verdade mede o salto; controle: bote que nao acerta.
import { jogo } from '../r2_fauna/apoio.mjs';
const j = await jogo({ semente: +(process.argv[2] ?? 7), largura: 300, altura: 600 }); await j.passar(500);
const r = await j.ev(async () => { const g = __GALAPAGO__, c = __caca, out = [];
  F.clic('habFogo'); F.clic('chamarHerbivoro'); c.quadro(33); c.quadro(33); const b = F.c.herbivoro, L = b.lugar;
  const man = [], cri = []; let G; for (const o of g.scene.children) { const h = o.material?.color?.getHex?.(); if (h === 0x806a4e) man.push(o); if (h === 0xb49a78) cri.push(o); if (o.isGroup && o.children[0]?.material?.color?.getHex?.() === 0x8b7355) G = o; }
  const nt = (o) => o.visible && F.tela(o.position.x, o.position.y, o.position.z), conta = () => `herb ${+nt(G)} manada ${man.filter(nt).length} filhotes ${cri.filter(nt).length} (cria sorteada ${b.cria})`;
  // onde ela ja esta (o botao pos o lugar a 7 m dela); a camera gira ate ver a manada
  for (let k = 0; k < 12 && man.filter(nt).length < 3; k++) { g.rig.yaw += .52; for (let q = 0; q < 12; q++) c.quadro(33); }
  const tiro = () => { g.corpo.marcar('reativo:2'); g.corpo.tiroComElemento = true; return g.corpo.comandar({ acao: 'tiro', alvo: g.corpo.pos, pontos: [] }, g.mundo, g.alvos); };
  out.push('antes: ' + conta() + ' ' + b.estado); let ant = '', t = 0, ausente = 0, volta = 0; out.push(tiro());
  for (let k = 0; k < 2400 && !volta; k++) { ant = conta(); const m0 = man.map((o) => [o.position.x, o.position.z]); const e0 = b.estado; c.quadro(33.3); t += .0333; if (k % 90 === 89 && !ausente && b.estado !== 'fugir') tiro();
    if (e0 !== 'ausente' && b.estado === 'ausente') { ausente = t; c.quadro(1); out.push(`${t.toFixed(1)} s SOME: antes ${ant} | depois ${conta()}`); }
    if (e0 === 'ausente' && b.estado !== 'ausente') { volta = t; c.quadro(1); const p = F.pos(); out.push(`${t.toFixed(1)} s VOLTA: antes ${ant} | depois ${conta()}, a ${Math.hypot(b.x - p.x, b.z - p.z).toFixed(1)} m dela`); }
    if (k % 60 === 0) await new Promise((r) => setTimeout(r)); }
  // 5: bote
  for (const acerta of [true, false]) { b.ignoraT = 99; b.estado = 'ronda'; const d = acerta ? 2 : 6; F.ir(b.x + d, b.z); for (let k = 0; k < 4; k++) c.quadro(16.7); g.corpo.marcar(acerta ? 'reativo:2' : ''); if (!acerta) g.corpo.olhar = { x: 1, y: 0 }; const v0 = b.vida; let ax = G.position.x, az = G.position.z; const ds = []; g.corpo.comandar({ acao: 'pular', alvo: g.corpo.pos, pontos: [] }, g.mundo, g.alvos);
    for (let k = 0; k < 60; k++) { c.quadro(16.7); ds.push(Math.hypot(G.position.x - ax, G.position.z - az)); ax = G.position.x; az = G.position.z; } const i = ds.indexOf(Math.max(...ds)); out.push(`bote ${acerta ? 'que acerta' : 'que erra (controle)'}: vida ${v0.toFixed(2)}->${b.vida.toFixed(2)}, passos por quadro em volta do maior: ${ds.slice(Math.max(0, i - 2), i + 3).map((v) => v.toFixed(3)).join(' ')}`); }
  return out; });
console.log(r.join('\n'), j.erros); await j.fechar(); process.exit(0);
