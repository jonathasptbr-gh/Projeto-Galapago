// Recarga nadando na cratera do lago; e troca de janela nadando.
import { abrir, fim } from './base.mjs';
const j = await abrir({ semente: 5, query: 'x=128&z=48', pref: { 'galapago-sobrevivencia': '1' } });
const est = () => j.ev(() => { const G = __GALAPAGO__, a = G.agua, m = G.janela, o = G.edicoesRelevo.at(-1); const mm = G.origem.x + G.corpo.pos.x / 32, mz = G.origem.y + G.corpo.pos.y / 32; const i = (o.x - m.origem[0] | 0) + (o.z - m.origem[1] | 0) * m.largura; return `ela ${mm.toFixed(2)},${mz.toFixed(2)} y ${G.world.wolf.root.position.y.toFixed(3)} | cratera ${o.x},${o.z}: fundo ${a.agua[i].toFixed(3)} lâmina ${(a.chao[i] + a.agua[i]).toFixed(3)} origem ${G.origem.x},${G.origem.y}`; });
await j.ev(async () => { const G = __GALAPAGO__; T.por(168.5, 96.5); await __caca.passar(500, 16.7); G.corpo.olhar = { x: 1, y: 0 }; G.editarRelevo('cratera'); });
for (const t of [16, 500, 2000, 6000]) { await j.passar(t); console.log('+', t, await est()); }
await j.ev(async () => { const e = __GALAPAGO__.edicoesRelevo.at(-1); T.por(e.x, e.z); await __caca.passar(500, 16.7); });
console.log('antes', await est()); await j.recarregar(); console.log('depois', await est());
for (const t of [16, 200, 500, 1000, 3000, 6000]) { await j.passar(t); console.log('+', t, await est()); }
await fim(j);
