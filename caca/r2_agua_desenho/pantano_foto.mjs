// Pântano (semente 42, -28,-400): foto antes, e 40 s depois de uma cratera no meio da água turva.
import { abrir } from '../jogo.mjs'; import { servir } from '../clima_tempo/servidor.mjs';
const D = new URL('.', import.meta.url).pathname;
const j = await abrir({ base: await servir(), semente: 42, largura: 300, altura: 400, query: 'x=-64&z=-432' });
const foto = async (n) => { await j.ev(async () => { window.__caca.desenho = true; await window.__caca.passar(40, 20); }); await j.page.screenshot({ path: D + n, timeout: 60000 }); await j.ev(() => { window.__caca.desenho = false; }); };
console.log(await j.ev(async () => { const g = window.__GALAPAGO__, c = window.__caca; g.clima.forcar('ensolarado'); g.tempo.pularPara({ estacao: 1, diaDaEstacao: 14, hora: 12 }); g.corpo.pos = { x: (-28 - g.origem.x) * 32, y: (-400 - g.origem.y) * 32 }; g.corpo.olhar = { x: 1, y: 0 }; await c.passar(1500, 33); return [g.origem, g.corpo.pos, g.profundidadeAgua(-25, -400)]; }));
await foto('pantano_antes.png');
console.log(await j.ev(async () => { const g = window.__GALAPAGO__; g.corpo.olhar = { x: 1, y: 0 }; g.editarRelevo('cratera'); for (let k = 0; k < 40; k++) { await window.__caca.passar(1000, 50); await new Promise((r) => setTimeout(r, 60)); } return [g.edicoesRelevo, g.profundidadeAgua(g.edicoesRelevo[0].x, g.edicoesRelevo[0].z)]; }));
await j.ev(async () => { const g = window.__GALAPAGO__; g.corpo.cancelarRota(); g.tempo.pularPara({ estacao: 1, diaDaEstacao: 14, hora: 12 }); g.corpo.pos = { x: (-28 - g.origem.x) * 32, y: (-400 - g.origem.y) * 32 }; await window.__caca.passar(1500, 33); });
await foto('pantano_depois.png');
console.log(j.erros.slice(0, 3)); await j.fechar(); process.exit(0);
