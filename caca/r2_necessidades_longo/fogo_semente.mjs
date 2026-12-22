import { abrir, save } from '../cetico_vida/ap.mjs';
const pos = { semente: 7, origemX: 512, origemZ: 512, x: 600, z: 600, olharX: 1, olharZ: 0 };
const j = await abrir({ semente: 42, largura: 240, altura: 480, pref: { 'galapago-sobrevivencia': '1', 'galapago-vida-v1': save(42, { vida: .8, fome: .7, sono: .5, sede: .7 }, { idadeDias: 8 }, pos, 40 * 86400 + 11 * 3600) } });
const E = () => j.ev(() => { const g = window.__GALAPAGO__, r = JSON.parse(g.registro()), s = r.sobrevivencia ?? r.jogo.sobrevivencia, px = g.mundo.celulaPx; return { p: [+(g.origem.x + g.corpo.pos.x / px).toFixed(1), +(g.origem.y + g.corpo.pos.y / px).toFixed(1)], and: g.mundo.andavel(g.mundo.celulaDe(g.corpo.pos), 'superficie'), vida: s.vida, fome: s.fome, sono: s.sono, ic: s.icones.join(), fase: s.fase, dia: g.tempo.estado().dia, dorm: s.dormindo, luz: g.fogo.nAtivos }; });
await j.passar(500); console.log('vida da semente 7 na 42 (esperado início 167.5,-76.5; fase FILHOTE; dia 40)', JSON.stringify(await E()));
console.log('acende sob ela:', await j.ev(() => { const g = window.__GALAPAGO__, c = g.mundo.celulaDe(g.corpo.pos); let n = 0; for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { g.fogo.acender({ x: c.x + a, y: c.y + b }, { chuva: 0, umidade: 0, neve: 0, vento: { x: 0, y: 0 } }); } return g.fogo.nAtivos; }));
for (let k = 0; k < 12; k++) { await j.passar(1000, 20); console.log('  ', k + 1, 's', JSON.stringify(await E())); }
console.log(j.erros.slice(0, 2)); await j.fechar(); process.exit(0);
