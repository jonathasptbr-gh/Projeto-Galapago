// Ela perto do herbívoro, um tiro de fogo (de verdade): quantos da manada/filhotes estão na tela no quadro em que somem, e no quadro em que voltam (60 s depois).
import { jogo } from './apoio.mjs';
const j = await jogo({ semente: Number(process.argv[2] ?? 42) }); await j.passar(500);
const r = await j.ev(async () => {
  const g = __GALAPAGO__, c = __caca, out = [];
  F.clic('chamarHerbivoro'); c.quadro(33); c.quadro(33); const b = F.c.herbivoro; b.cria = true; const L = b.lugar;
  const man = [], cri = []; let corpo; for (const o of g.scene.children) { const h = o.material?.color?.getHex?.(); if (h === 0x806a4e) man.push(o); if (h === 0xb49a78) cri.push(o); if (o.isGroup && o.children[0]?.material?.color?.getHex?.() === 0x8b7355) corpo = o; }
  const nt = (o) => o.visible && F.tela(o.position.x, o.position.y, o.position.z);
  const conta = () => `herbívoro ${+nt(corpo)}, manada ${man.filter(nt).length}/3, filhotes ${cri.filter(nt).length}/2`;
  let melhor = [-1, 0]; for (let a = 0; a < 8; a++) { F.ir(L.x + Math.cos(a * 0.785) * 6.5, L.z + Math.sin(a * 0.785) * 6.5); b.estado = 'ronda'; b.ignoraT = 5; for (let k = 0; k < 25; k++) c.quadro(60); const n = man.filter(nt).length + cri.filter(nt).length; if (n > melhor[0]) melhor = [n, a]; }
  F.ir(L.x + Math.cos(melhor[1] * 0.785) * 6.5, L.z + Math.sin(melhor[1] * 0.785) * 6.5); b.estado = 'ronda'; b.ignoraT = 0; for (let k = 0; k < 40; k++) c.quadro(40);
  out.push(`antes do tiro (${b.estado}): ${conta()}`);
  g.corpo.marcar('reativo:2'); g.corpo.tiroComElemento = true; g.corpo.comandar({ acao: 'tiro', alvo: g.corpo.pos, pontos: [] }, g.mundo, g.alvos);
  let ant = conta(), t = 0, tf = 0; for (let k = 0; k < 300; k++) { c.quadro(33.3); t += 0.033; if (b.estado === 'fugir' && !tf) tf = t; if (b.estado === 'ausente') break; ant = conta(); if (k % 30 === 0) await new Promise((r) => setTimeout(r, 0)); }
  const p = F.pos(); out.push(`fugiu aos ${tf.toFixed(1)} s, sumiu aos ${t.toFixed(1)} s (${b.estado}, a ${Math.hypot(b.x - p.x, b.z - p.z).toFixed(1)} m); quadro anterior: ${ant}; quadro seguinte (33 ms): ${conta()}`);
  b.t = 58; for (let k = 0; k < 90; k++) { ant = conta(); c.quadro(33.3); if (b.estado !== 'ausente') { const q = F.pos(); c.quadro(33.3); out.push(`volta (60 s), ela parada ali: quadro anterior: ${ant}; seguinte: ${conta()}; herbívoro nasce a ${Math.hypot(b.x - q.x, b.z - q.z).toFixed(1)} m dela`); break; } }
  // morte: a vida no fim e um golpe
  for (let k = 0; k < 30; k++) c.quadro(33); b.vida = 0.1; g.corpo.marcar('reativo:2'); ant = conta(); g.corpo.tiroComElemento = true; for (let k = 0; k < 60; k++) c.quadro(33);
  g.corpo.comandar({ acao: 'tiro', alvo: g.corpo.pos, pontos: [] }, g.mundo, g.alvos); for (let k = 0; k < 90; k++) { ant = conta(); c.quadro(33.3); if (!JSON.parse(g.registro()).perigo.cacadores.herbivoro) { out.push(`morte: quadro anterior: ${ant}; seguinte: ${conta()}`); break; } }
  return out;
});
console.log('ESPERADO: a manada e os filhotes não somem nem surgem de estalo na tela.\n' + r.join('\n')); console.log(j.erros); await j.fechar(); process.exit(0);
