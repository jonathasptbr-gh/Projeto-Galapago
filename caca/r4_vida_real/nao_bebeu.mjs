// Parada com sede em cima/na beira de água rasa: bebe? Mede ação por segundo.
import { abrir, instalar, save } from './ap.mjs';
const [sem, x, z] = process.argv.slice(2).map(Number);
const j = await abrir({ semente: sem, largura: 240, altura: 480, pref: { 'galapago-sobrevivencia': '1', 'galapago-vida-v1': save(sem, { sede: .4 }, {}, { semente: sem, origemX: Math.floor((x - 40) / 16) * 16, origemZ: Math.floor((z - 40) / 16) * 16, x, z, olharX: 1, olharZ: 0 }) } });
await instalar(j); await j.ev(() => { window.__GALAPAGO__.pipeline.render = () => {}; });
for (let k = 0; k < 24; k++) { await j.passar(500, 25); console.log(await j.ev(() => { const g = window.__GALAPAGO__, P = window.P(), s = window.S(), m = []; for (let k = 0; k < 8; k++) for (const r of [.6, 1.2]) m.push(g.profundidadeAgua(P[0] + Math.cos(k * Math.PI / 4) * r, P[1] + Math.sin(k * Math.PI / 4) * r)); return [P.map((v) => v.toFixed(1)).join(), 'prof', g.profundidadeAgua(...P).toFixed(2), 'maxBeira', Math.max(...m).toFixed(2), 'sede', s.sede, window.aviso(), 'desloca', g.corpo.emDeslocamento(), 'autonomia', g.corpo.autonomia, g.corpo.estado].join(' '); })); }
await j.fechar(); process.exit(0);
