// 1) Tiro com árvore em pé, pedra ou morro no meio. 2) O golpe do caçador (salto e investida) com o mesmo obstáculo no meio. Esperado: o sólido barra.
import { jogo } from '../r2_fauna/apoio.mjs';
const j = await jogo({ semente: Number(process.argv[2] ?? 7), pref: { 'galapago-sobrevivencia': '1', 'galapago-hab-fogo': '1' } }); await j.passar(500);
const r = await j.ev(async () => {
  const g = __GALAPAGO__, c = __caca, out = []; const ev = []; const d = g.corpo.drenarEventos.bind(g.corpo); g.corpo.drenarEventos = () => { const e = d(); ev.push(...e); return e; };
  const p0 = F.pos(), o = g.origem; const cel = (x, z) => ({ x: Math.floor(x - o.x), y: Math.floor(z - o.y) });
  const livre = (x, z) => g.mundo.andavel(cel(x, z), 'superficie') && g.profundidadeAgua(x, z) < 0.05; const alt = (x, z) => g.mundo.alturaEm({ x: (x - o.x) * 32, y: (z - o.y) * 32 });
  // o obstáculo: célula bloqueada por objeto a até 20 m com as duas pontas (±2,2 m) livres; morro: subida ≥ 1,2 m no meio
  const casos = { objeto: [], morro: [] };
  for (let x = Math.floor(p0.x) - 18; x < p0.x + 18; x++) for (let z = Math.floor(p0.z) - 18; z < p0.z + 18; z++) { const X = x + 0.5, Z = z + 0.5;
    if (g.mundo.bloqueio(cel(X, Z), 'superficie') === 'objeto') { for (const [ux, uz] of [[1, 0], [0, 1]]) if (livre(X + ux * 2, Z + uz * 2) && livre(X - ux * 2, Z - uz * 2) && Math.abs(alt(X + ux * 2, Z + uz * 2) - alt(X - ux * 2, Z - uz * 2)) < 0.5) casos.objeto.push([X, Z, ux, uz, 2]); }
    else for (const [ux, uz] of [[1, 0], [0, 1]]) { const h = alt(X, Z), a = alt(X + ux * 3, Z + uz * 3), b = alt(X - ux * 3, Z - uz * 3); if (h - Math.max(a, b) > 0.9 && livre(X + ux * 3, Z + uz * 3) && livre(X - ux * 3, Z - uz * 3)) casos.morro.push([X, Z, ux, uz, 3, +(h - Math.max(a, b)).toFixed(1)]); } }
  out.push({ objetos: casos.objeto.length, morros: casos.morro.length });
  for (const [nome, L] of Object.entries(casos)) for (const [X, Z, ux, uz, D] of L.filter((_, i) => i % Math.max(1, Math.floor(L.length / 4)) === 0).slice(0, 4)) {
    const eu = { x: X - ux * D, z: Z - uz * D }, ele = { x: X + ux * D, z: Z + uz * D }; const fixo = (est) => { const k = F.c.carnivoro; k.x = ele.x; k.z = ele.z; k.lugar = { ...ele }; k.cria = false; k.vida = 1; k.fome = 1; k.motivo = 'fome'; k.estado = est; k.t = 0; k.golpeT = 0; k.hesitaT = 0; };
    F.clic('reporNecessidades'); F.ir(eu.x, eu.z); F.clic('chamarCarnivoro'); c.quadro(16); F.ir(eu.x, eu.z); fixo('comer'); F.c.carnivoro.ataque = null;
    g.corpo._recargas = {}; c.quadro(16); F.ir(eu.x, eu.z); g.corpo.marcar('reativo:1'); ev.length = 0; g.corpo.tiroComElemento = true; const resp = g.corpo.comandar({ acao: 'tiro', alvo: g.corpo.pos, pontos: [] }, g.mundo, g.alvos);
    for (let k = 0; k < 60 && !ev.includes('acerto:reativo:1'); k++) { fixo('comer'); c.quadro(16); } const tiro = ev.includes('acerto:reativo:1');
    // o golpe dele
    F.clic('chamarCarnivoro'); c.quadro(16); F.ir(eu.x, eu.z); fixo('emboscada'); F.c.carnivoro.ataque = null; F.c.carnivoro.recargaT = 0; ev.length = 0; let atravessou = 0; const at = [];
    for (let k = 0; k < 70; k++) { c.quadro(16); const q = F.c.carnivoro; if (q.ataque && !at.includes(q.ataque.tipo)) at.push(q.ataque.tipo); } const golpe = ev.filter((e) => e === 'levou:golpe').length;
    const q = F.c.carnivoro; atravessou = ((q.x - X) * ux + (q.z - Z) * uz) < 0;
    out.push({ nome, onde: [X, Z], entre: (g.vegetacao.arvores.filter((t) => Math.hypot(t.x - X, t.z - Z) < 0.8).map((t) => t.especie + ' r')[0]) ?? 'pedra/chão', resp, tiroAcertou: tiro, golpeAcertou: golpe, at: at.join(), ladoDela: atravessou });
  }
  return out;
});
for (const l of r) console.log(JSON.stringify(l)); console.log(j.erros); await j.fechar(); process.exit(0);
