// Caçador e presa contornando água/rocha/tronco: o rumo desenhado vai e volta de um quadro para o outro? (120, 60 e 30 fps)
import { jogo } from './apoio.mjs';
const j = await jogo({ semente: Number(process.argv[2] ?? 42) }); await j.passar(500);
const r = await j.ev(async () => {
  const g = __GALAPAGO__, c = __caca, out = [];
  const W = g.mundo.largura; const livre = (x, z) => g.mundo.andavel({ x: Math.floor(x - g.origem.x), y: Math.floor(z - g.origem.y) }, 'superficie') && g.profundidadeAgua(x, z) <= 0.3;
  // um obstáculo: ponto não livre com livre a oeste e a leste (3 m)
  const p0 = F.pos(); const alvos = [];
  for (let rr = 3; rr < 22 && alvos.length < 5; rr += 1.5) for (let k = 0; k < 16 && alvos.length < 5; k++) { const x = p0.x + Math.cos(k * .39) * rr, z = p0.z + Math.sin(k * .39) * rr; if (!livre(x, z) && livre(x - 3.5, z) && livre(x + 3.5, z) && livre(x - 2.5, z) && !alvos.some((a) => Math.hypot(a.x - x, a.z - z) < 4)) alvos.push({ x, z }); }
  F.clic('chamarCarnivoro'); c.quadro(16); c.quadro(16); const b = F.c.carnivoro; let grupo; for (const o of g.scene.children) if (o.isGroup && o.children[0]?.material?.color?.getHex?.() === 0x4a3a30) grupo = o;
  const dif = (a, b) => { let d = a - b; d -= Math.round(d / 6.283185307) * 6.283185307; return d * 57.2958; };
  for (const a of alvos) for (const dt of [8.33, 16.7, 33.3]) {
    F.ir(a.x + 3.5, a.z); g.corpo.cancelarRota(); b.x = a.x - 3.5; b.z = a.z; b.lugar = { x: a.x, z: a.z }; b.estado = 'perseguir'; b.motivo = 'fome'; b.fome = 0.95; b.folego = 1; b.recargaT = 99; b.ataque = null; b.ignoraT = 0; b.hesitaT = 0; b.cria = false; b.golpeT = 0;
    let vira = 0, n = 0, ant = null, dAnt = 0, x0 = b.x, z0 = b.z, and = 0; const T = 9000; b.folego = 1; let t = 0;
    for (; t < T; t += dt) { b.rosnadoT = 0; b.folego = 1; b.intimidaT = 9; b.recargaT = 99; const bx = b.x, bz = b.z; c.quadro(dt); if (b.estado !== 'perseguir') break; if (Math.hypot(b.x - F.pos().x, b.z - F.pos().z) < 1.2) break; const ru = grupo.rotation.y; n++; and += Math.hypot(b.x - bx, b.z - bz); if (ant !== null) { const d = dif(ru, ant); if (Math.abs(d) > 20) { if (dAnt * d < 0) vira++; dAnt = d; } } ant = ru; }
    out.push(`obst (${a.x.toFixed(1)},${a.z.toFixed(1)}) ${dt} ms: ${n} quadros em ${(t / 1000).toFixed(2)} s, idas e voltas do rumo > 20°: ${vira}, andou ${and.toFixed(1)} m, ficou a ${Math.hypot(b.x - F.pos().x, b.z - F.pos().z).toFixed(1)} m dela, fim ${b.estado}`);
    await new Promise((r) => setTimeout(r, 0));
  }
  return out;
});
console.log(r.join('\n')); console.log(j.erros); await j.fechar(); process.exit(0);
