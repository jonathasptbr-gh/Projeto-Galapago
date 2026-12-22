// Quantos tiros de fogo acertam o caçador marcado, por estado e distância. Real: toque no canto da tela dispara; ele segue a própria regra.
import { jogo } from '../r2_fauna/apoio.mjs';
const j = await jogo({ semente: Number(process.argv[2] ?? 7), pref: { 'galapago-sobrevivencia': '1', 'galapago-hab-fogo': '1' } }); await j.passar(500);
const r = await j.ev(async ([ests, DD, N]) => {
  const g = __GALAPAGO__, c = __caca, res = {}; const ev = []; const d = g.corpo.drenarEventos.bind(g.corpo); g.corpo.drenarEventos = () => { const e = d(); ev.push(...e); return e; };
  const p0 = F.pos();
  for (const est of ests) for (const dist of DD) {
    let tiros = 0, acertos = 0, falta = []; 
    for (let n = 0; n < +N; n++) {
      F.ir(p0.x, p0.z); F.clic('reporNecessidades'); g.fogo.apagarTudo?.();
      let alvo;
      if (est === 'presa') { F.clic('chamarBichos'); c.quadro(33); alvo = 0; F.c.carnivoro && (F.c.carnivoro.estado = 'ausente', F.c.carnivoro.t = 0); }
      else { F.clic('chamarCarnivoro'); c.quadro(33); alvo = 1; const k = F.c.carnivoro; const a = n * 0.785; k.x = p0.x + Math.cos(a) * dist; k.z = p0.z + Math.sin(a) * dist; k.lugar = { x: p0.x + Math.cos(a) * 9, z: p0.z + Math.sin(a) * 9 }; k.cria = false; k.fome = est === 'perseguir' ? 0.9 : 0; k.vida = 1; k.motivo = est === 'perseguir' ? 'fome' : 'territorio'; k.estado = est; k.t = 0; k.recargaT = est === 'perseguir' ? 1.5 : 0; k.ignoraT = est === 'recuar' || est === 'ronda' ? 9 : 0; }
      if (est === 'presa' && dist !== DD[0]) continue;
      const vazio = g.alvos.find((x) => x.id === 'reativo:' + alvo); if (!vazio) continue;
      g.corpo._recargas = {}; g.corpo._pausaT = 0;
      if (est !== 'presa') { const k = F.c.carnivoro; const a = n * 0.785; k.x = p0.x + Math.cos(a) * dist; k.z = p0.z + Math.sin(a) * dist; k.vida = 1; k.estado = est; k.t = 0; k.ataque = null; k.golpeT = 0; k.hesitaT = 0; }
      F.ir(p0.x, p0.z); g.corpo.marcar('reativo:' + alvo); ev.length = 0;
      const resp = g.corpo.tiroComElemento = true; const o = g.corpo.comandar({ acao: 'tiro', alvo: g.corpo.pos, pontos: [] }, g.mundo, g.alvos); if (!o.startsWith('ok')) { continue; }
      let saiu = false; let fim = null; const a = () => g.alvos.find((x) => x.id === 'reativo:' + alvo);
      for (let k = 0; k < 75; k++) { const antes = g.corpo.efeitos.map((e) => ({ ...e.pos })); c.quadro(25); if (ev.includes('tiro:disparo')) saiu = true; if (saiu && antes.length && !g.corpo.efeitos.length) { const b = a(); fim = b ? Math.hypot(antes[0].x - b.pos.x, antes[0].y - b.pos.y) / 32 : null; break; } }
      if (!saiu) continue; tiros++; if (ev.some((e) => e === 'acerto:reativo:' + alvo)) acertos++; else falta.push(fim === null ? '-' : +fim.toFixed(1));
      await new Promise((r) => setTimeout(r, 0));
    }
    res[est + ' a ' + dist + ' m'] = `${acertos}/${tiros} acertos; errou por (m): ${falta.join(' ')}`;
  }
  return res;
}, [(process.argv[3] ?? 'recuar,rodear').split(','), (process.argv[4] ?? '3,6').split(',').map(Number), process.argv[5] ?? 4]);
console.log(r, j.erros); await j.fechar(); process.exit(0);
