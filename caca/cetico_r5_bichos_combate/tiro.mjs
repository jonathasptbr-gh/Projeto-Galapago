// Toque real: marca o caçador e toca no vazio (tiro de fogo). O tronco fica exatamente na linha, no meio. ESPERADO: o tiro para no tronco.
import { jogo } from '../r2_fauna/apoio.mjs';
const j = await jogo({ semente: +(process.argv[2] ?? 42), pref: { 'galapago-sobrevivencia': '1', 'galapago-hab-fogo': '1' } }); await j.passar(500);
const lista = await j.ev(() => { const g = __GALAPAGO__, o = g.origem, p = F.pos(), L = []; window.EV = []; const d = g.corpo.drenarEventos.bind(g.corpo); g.corpo.drenarEventos = () => { const e = d(); EV.push(...e); return e; };
  window.TELA = (x, z, h) => { const v = g.rig.focus.clone(); v.set(x, g.mundo.alturaEm({ x: (x - o.x) * 32, y: (z - o.y) * 32 }) + h, z).project(g.rig.camera); return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight]; };
  const ok = (x, z) => g.mundo.andavel({ x: Math.floor(x - o.x), y: Math.floor(z - o.y) }, 'superficie') && g.profundidadeAgua(x, z) < .03;
  for (const t of g.vegetacao.arvores) { const r = Math.hypot(t.x - p.x, t.z - p.z); if (r > 28) continue; for (const [ux, uz] of [[1, 0], [0.7, 0.7], [0.7, -0.7]]) if (ok(t.x - ux * 2, t.z - uz * 2) && ok(t.x + ux * 2, t.z + uz * 2)) { L.push({ x: t.x, z: t.z, ux, uz, esp: t.especieF1 ?? t.especie, raio: Math.max(.2, Math.min(.6, .3 * (t.porte ?? 1))), r }); break; } }
  return L.sort((a, b) => a.r - b.r).slice(0, 6); });
for (const L of lista) {
  await j.ev((L) => { const g = __GALAPAGO__; F.clic('reporNecessidades'); g.corpo.marcar(''); F.ir(L.x - L.ux * 2, L.z - L.uz * 2); F.clic('chamarCarnivoro'); __caca.quadro(16);
    window.FIXO = () => { const k = F.c.carnivoro; k.x = L.x + L.ux * 2; k.z = L.z + L.uz * 2; k.lugar = { x: k.x, z: k.z }; k.estado = 'comer'; k.t = 0; k.ataque = null; k.vida = 1; }; F.ir(L.x - L.ux * 2, L.z - L.uz * 2); FIXO(); }, L);
  const andar = (n) => j.ev((n) => { for (let i = 0; i < n; i++) { FIXO(); __caca.quadro(16.7); } }, n);
  await andar(60); const t = await j.ev((L) => TELA(L.x + L.ux * 2, L.z + L.uz * 2, .4), L);
  await j.toque('touchStart', [[...t, 1]]); await andar(3); await j.toque('touchEnd', []); await andar(40);
  const marca = await j.ev(() => { EV.length = 0; return __GALAPAGO__.corpo.marcaId; });
  await j.toque('touchStart', [[20, 420, 1]]); await andar(3); await j.toque('touchEnd', []);
  const r = await j.ev((L) => { const g = __GALAPAGO__, o = g.origem; let min = 9, voou = 0; const p0 = F.pos(); for (let i = 0; i < 140; i++) { FIXO(); __caca.quadro(16.7); const e = g.corpo.efeitos[0]; if (e) { voou++; min = Math.min(min, Math.hypot(e.pos.x / 32 + o.x - L.x, e.pos.y / 32 + o.y - L.z)); } } return { quadrosVoando: voou, menorDistAoEixo: +min.toFixed(2), acertou: EV.includes('acerto:reativo:1'), ela: Math.hypot(p0.x - L.x, p0.z - L.z).toFixed(2) }; }, L);
  console.log(L.esp, 'raio do tronco', L.raio.toFixed(2), 'marca', marca, JSON.stringify(r));
}
console.log(j.erros); await j.fechar(); process.exit(0);
