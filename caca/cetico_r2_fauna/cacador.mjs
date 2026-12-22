// CETICO r2_fauna-3 e 5: so botoes do jogo (CARNIVORO PERTO + MOTIVO FOME) e ela parada/andando; nada do estado dele e tocado.
import { jogo } from '../r2_fauna/apoio.mjs';
const [, , s = '7', dt = '16.67'] = process.argv;
const j = await jogo({ semente: +s }); await j.passar(500);
const r = await j.ev(async (dt) => { const g = __GALAPAGO__, c = __caca, out = [], prof = g.profundidadeAgua; const G = g.scene.children.find((o) => o.isGroup && o.children[0]?.material?.color?.getHex?.() === 0x4a3a30);
  const livre = (x, z) => g.mundo.andavel({ x: Math.floor(x - g.origem.x), y: Math.floor(z - g.origem.y) }, 'superficie') && prof(x, z) <= .3;
  const perto = (x, z) => { for (let a = 0; a < 6.28; a += .5) if (!livre(x + Math.cos(a) * .5, z + Math.sin(a) * .5)) return true; return false; };
  document.getElementById('motivoTeste').click(); out.push(document.getElementById('motivoTeste').textContent);
  const T = { obst: { q: 0, v: 0 }, aberto: { q: 0, v: 0 } }, est = {}; let pior = 0; const p0 = F.pos();
  for (let e = 0; e < 6; e++) { const a = e * .63 * 2; let q = null; for (let r = 4; r < 14; r++) { const x = p0.x + Math.cos(a) * r, z = p0.z + Math.sin(a) * r; if (livre(x, z)) q = { x, z }; } if (!q) continue; F.ir(q.x, q.z); g.corpo.vida = 1; for (let k = 0; k < 10; k++) c.quadro(dt);
    F.clic('chamarCarnivoro'); c.quadro(dt); c.quadro(dt); let ant = null, dA = 0, v = 0; const b = F.c.carnivoro;
    // ela fica parada ate ele saltar e dai foge correndo em volta do lugar (rotas novas quando a rota acaba)
    const L = { ...b.lugar }; let volta = 0;
    for (let t = 0; t < 16000; t += dt) { if ((b.estado === 'perseguir' || volta || t > 7000) && !g.corpo.emRota()) { volta++; const s0 = F.pos(), an = Math.atan2(s0.z - L.z, s0.x - L.x) + .9; const al = { x: (L.x + Math.cos(an) * 8 - g.origem.x) * 32, y: (L.z + Math.sin(an) * 8 - g.origem.y) * 32 }; g.corpo.comandar({ acao: 'mover', alvo: al, pontos: [al] }, g.mundo, g.alvos); } if (JSON.parse('0')) break; const bx = b.x, bz = b.z; c.quadro(dt); if (!F.c.carnivoro || b.estado === 'ausente') break; const ru = G.rotation.y; est[b.estado] = (est[b.estado] ?? 0) + 1; const mv = Math.hypot(b.x - bx, b.z - bz) > .01 && b.golpeT <= 0;
      if (ant !== null && mv) { let d = (ru - ant); d = Math.atan2(Math.sin(d), Math.cos(d)) * 57.3; const K = perto(b.x, b.z) ? T.obst : T.aberto; K.q++; if (Math.abs(d) > 20) { if (dA * d < 0) { K.v++; v++; const e1 = "vira_" + b.estado; est[e1] = (est[e1] ?? 0) + 1; } dA = d; } } ant = ru; if (F.pos && JSON.parse('0')) break; }
    pior = Math.max(pior, v); await new Promise((r) => setTimeout(r)); }
  out.push(`dt ${dt}: junto de obstaculo ${T.obst.v} idas e voltas >20 em ${T.obst.q} quadros andando; em aberto (controle) ${T.aberto.v} em ${T.aberto.q}; pior perseguicao ${pior}; estados ${JSON.stringify(est)}`); return out; }, +dt);
console.log('semente', s, r.join('\n'), j.erros); await j.fechar(); process.exit(0);
