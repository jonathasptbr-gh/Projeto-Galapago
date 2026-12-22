// Fotos: queimando, copa pela metade na rebrota, e a volta.
import { abrir } from '../relevo_fogo/servir.mjs';
const j = await abrir({ semente: 42, largura: 420, altura: 640 });
await j.ev(() => { const g = window.__GALAPAGO__; g.tempo.pularPara({ estacao: 1, diaDaEstacao: 10, hora: 11 }); g.clima.forcar('limpo'); });
const a = await j.ev(() => { const g = window.__GALAPAGO__, f = g.fogo; return g.vegetacao.arvores.filter((v) => { const c = { x: Math.floor(v.x) - f.origem[0], y: Math.floor(v.z) - f.origem[1] }; return c.x > 28 && c.x < 52 && c.y > 28 && c.y < 52 && f.umidadeBase[f.indice(c)] < .4 && !g.vegetacao.arvores.some((w) => w !== v && Math.hypot(w.x - v.x, w.z - v.z) < 3.5); })[0]; });
console.log(a.x, a.z, a.especie);
await j.por(a.x + 1.5, a.z + 3.5); await j.jogar(800, 50);
const foto = async (n) => { await j.ev(() => { window.__caca.desenho = true; }); await j.passar(50); await j.page.screenshot({ path: new URL(`./${n}.png`, import.meta.url).pathname }); await j.ev(() => { window.__caca.desenho = false; }); };
await j.ev((a) => { const g = window.__GALAPAGO__, f = g.fogo; f.acender({ x: Math.floor(a.x) - f.origem[0], y: Math.floor(a.z) - f.origem[1] }); }, a);
await j.jogar(12000, 100); await j.por(a.x + 1.5, a.z + 4.5); await foto('ardendo');
await j.jogar(24000, 200);
await j.ev(() => { const f = window.__GALAPAGO__.fogo; const p = f.passo.bind(f); for (let d = 0; d < 22; d++) p(0.1, { vento: { x: 0, y: 0 }, chuva: 0, neve: 0, secura: .5, crescimento: 1, dias: 1 }); });
await j.jogar(600, 100); await j.por(a.x + 1.5, a.z + 4.5); await foto('rebrota');
console.log(j.erros); await j.fechar(); process.exit(0);
