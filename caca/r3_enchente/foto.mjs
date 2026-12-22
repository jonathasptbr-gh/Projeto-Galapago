// Fotos: node foto.mjs pantano|boia
import { abrir } from '../jogo.mjs'; import { servir } from '../clima_tempo/servidor.mjs';
const caso = process.argv[2], D = new URL('.', import.meta.url).pathname;
const P = { pantano: [42, -224, 214.5], boia: [42, 78.5, -15.5] }[caso];
const j = await abrir({ base: await servir(), semente: P[0], largura: 360, altura: 420, query: `x=${Math.floor((P[1] - 40) / 16) * 16}&z=${Math.floor((P[2] - 40) / 16) * 16}` });
const por = () => j.ev(async (P) => { const g = window.__GALAPAGO__; g.corpo.cancelarRota(); g.corpo.pos = { x: (P[1] - g.origem.x) * 32, y: (P[2] - g.origem.y) * 32 }; g.rig.setHeight(9); g.clima.forcar('ensolarado'); g.tempo.pularPara({ estacao: 1, diaDaEstacao: 14, hora: 11 }); await window.__caca.passar(1600, 33); return [g.origem, g.corpo.pos, g.agua.sobeCheia]; }, P);
const tirar = async (n) => { await j.ev(async () => { window.__caca.desenho = true; await window.__caca.passar(66, 33); }); await j.page.screenshot({ path: D + n, timeout: 90000 }); await j.ev(() => { window.__caca.desenho = false; }); };
console.log(await por()); await tirar(caso + '_antes.png');
if (caso === 'pantano') await j.ev(() => window.__GALAPAGO__.simularChuva(1, 170));
else console.log(await j.ev(async () => { const g = window.__GALAPAGO__; g.corpo.pos = { x: (79.48 - 3 - g.origem.x) * 32, y: (-19.41 - g.origem.y) * 32 }; g.corpo.olhar = { x: 1, y: 0 }; g.editarRelevo('cratera'); for (let k = 0; k < 20; k++) { await window.__caca.passar(1500, 50); await new Promise((r) => setTimeout(r, 60)); } return g.edicoesRelevo; }));
console.log(await por()); await tirar(caso + '_depois.png'); console.log(j.erros.slice(0, 2)); await j.fechar(); process.exit(0);
