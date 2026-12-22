// Tempestade inteira na água do jogo: em quantos pontos o rio passa de 0,45 m (onde ela nada e não bebe)?
import { abrir, instalar } from './ap.mjs';
const sem = Number(process.argv[2] ?? 42);
const j = await abrir({ semente: sem, largura: 240, altura: 480, pref: { 'galapago-sobrevivencia': '1' } }); await instalar(j); await j.ev(() => { window.__GALAPAGO__.pipeline.render = () => {}; }); await j.passar(300);
for (let k = 0; k <= 5; k++) { console.log(sem, k * 60, 's de tempestade', await j.ev(() => { const g = window.__GALAPAGO__; let v = 0, n = 0, m = 0; for (let x = .5; x < 80; x++) for (let z = .5; z < 80; z++) { const p = g.profundidadeAgua(g.origem.x + x, g.origem.y + z); if (p > .03) v++; if (p >= .45) n++; m = Math.max(m, p); } return `molhadas ${v} m², >=0,45 m ${n} m², máx ${m.toFixed(2)}`; })); await j.ev(() => window.__GALAPAGO__.simularChuva(.95, 60)); }
await j.fechar(); process.exit(0);
