// Prova: a pisada (canal A) e a vala na neve são carimbadas durante o voo do bote.
import { inverno } from './base.mjs';
const j = await inverno();
console.log(await j.ev(async () => {
  window.PX = 32; const g = G; g.tempo.pularPara({ estacao: 3, diaDaEstacao: 14, hora: 7 }); g.clima.forcar('chuva', -5); g.tempo.definirVelocidade(40);
  let c = corredor(10); for (let k = 0; k < 90; k++) { await __caca.passar(500, 50); if (g.superficie.amostrar(c.x, c.z).neve > .9) break; }
  g.clima.forcar('nublado', -5); g.tempo.definirVelocidade(1);
  c = corredor(10, (x, z) => { const a = g.superficie.amostrar(x, z); return a.pegada < .02 && a.neve > .85; });
  por(c.x, c.z); await __caca.passar(500, 1000 / 60);
  const un = { x: (c.x1 - c.x) / 10, y: (c.z1 - c.z) / 10 }; g.corpo.olhar = { ...un };
  const r = g.corpo.comandar({ acao: 'pular', alvo: { x: (c.x1 - g.origem.x) * PX, y: (c.z1 - g.origem.y) * PX } }, g.mundo, g.alvos);
  const T = []; const ar = [];
  for (let k = 0; k < 120; k++) { __caca.quadro(1000 / 60); const x = g.origem.x + g.corpo.pos.x / PX, z = g.origem.y + g.corpo.pos.y / PX; if (g.corpo.noAr()) ar.push([x, z, g.corpo.z / PX]); if (!g.corpo.noAr() && ar.length) break; }
  for (const [x, z, h] of ar.filter((_, i) => i % 3 === 0)) { const a = g.superficie.amostrar(x, z); T.push([Math.hypot(x - c.x, z - c.z).toFixed(1), h.toFixed(2), a.pegada.toFixed(2), a.neve.toFixed(2)].join(' / ')); }
  return { r, colunas: 'dist / altura do voo / pegada depois / neve depois', T };
}));
console.log(j.erros); await j.fechar(); process.exit(0);
