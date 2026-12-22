// Tiro de fogo no caçador ou na presa que segue a própria regra, sem forçar estado: node tiros_natural.mjs carnivoro|presa [semente] [n]
// Esperado: marcado e com o caminho livre, o tiro o acerta. Mede acertos, a distância na hora do disparo, a velocidade do alvo e por quanto errou.
import { jogo } from '../r2_fauna/apoio.mjs';
const quem = process.argv[2] ?? 'carnivoro';
const j = await jogo({ semente: Number(process.argv[3] ?? 7), pref: { 'galapago-sobrevivencia': '1', 'galapago-hab-fogo': '1' } }); await j.passar(500);
const r = await j.ev(async ([quem, N]) => {
  const g = __GALAPAGO__, c = __caca, L = []; const ev = []; const d = g.corpo.drenarEventos.bind(g.corpo); g.corpo.drenarEventos = () => { const e = d(); ev.push(...e); return e; };
  const p0 = F.pos(), id = quem === 'presa' ? 'reativo:0' : 'reativo:1';
  const alvo = () => { const a = g.alvos.find((x) => x.id === id); return a && a.travavel ? a : null; };
  for (let n = 0; n < N; n++) {
    F.ir(p0.x, p0.z); F.clic('reporNecessidades');
    if (quem === 'presa') { F.clic('chamarBichos'); } else F.clic('chamarCarnivoro');
    for (let k = 0; k < 20 + n * 9; k++) { c.quadro(33); }
    await new Promise((r) => setTimeout(r, 0));
    if (!alvo()) { L.push('sem alvo'); continue; }
    g.corpo._recargas = {}; g.corpo.marcar(id); g.corpo.tiroComElemento = true; ev.length = 0;
    const o = g.corpo.comandar({ acao: 'tiro', alvo: g.corpo.pos, pontos: [] }, g.mundo, g.alvos); if (!o.startsWith('ok')) { L.push(o); continue; }
    let tiro = null, m = null, ant = null, erro = null;
    for (let k = 0; k < 60; k++) { ant = alvo() && { ...alvo().pos }; const t = g.corpo.efeitos[0] && { ...g.corpo.efeitos[0].pos }; c.quadro(1000 / 60); const a = alvo(); if (!a) break; if (ev.includes('tiro:disparo') && !tiro) { tiro = Math.hypot(a.pos.x - g.corpo.pos.x, a.pos.y - g.corpo.pos.y) / 32; m = Math.hypot(a.pos.x - ant.x, a.pos.y - ant.y) / 32 * 60; } if (t && !g.corpo.efeitos.length) { erro = Math.hypot(t.x - a.pos.x, t.y - a.pos.y) / 32; break; } }
    L.push({ acertou: ev.includes('acerto:' + id), dist: tiro && +tiro.toFixed(1), velAlvo: m && +m.toFixed(1), errouPor: erro && +erro.toFixed(1), est: quem === 'presa' ? '' : F.c.carnivoro?.estado });
  }
  return L;
}, [quem, +(process.argv[4] ?? 8)]);
for (const l of r) console.log(JSON.stringify(l)); console.log('acertos', r.filter((l) => l.acertou).length, 'de', r.filter((l) => l.dist).length, j.erros); await j.fechar(); process.exit(0);
