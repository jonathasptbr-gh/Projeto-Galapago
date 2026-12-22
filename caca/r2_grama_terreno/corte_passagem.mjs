// (1) grama/chão cortados na borda da tela: quadro com os cortes × sem corte nenhum, também depois de crateras e longe da origem; (2) a passagem na grama em coordenada de mundo através da troca, correndo.
import { base } from '../sombra_recorte/base.mjs';
import { readFile } from 'node:fs/promises';
const j = await base({ semente: +(process.argv[2] ?? 42), q: process.argv[3] ?? '', largura: 300, altura: 480, pref: { 'galapago-hab-cratera': '1' } });
const src = await readFile(new URL('costuras.mjs', import.meta.url), 'utf8');
await j.page.evaluate('(' + src.slice(src.indexOf('await j.ev(() => {') + 'await j.ev('.length, src.indexOf('\n});\nconst L') + 2) + ')()');
const esp = async (n) => { for (let i = 0; i < n; i++) { await j.passar(300, 30); await new Promise(r => setTimeout(r, 60)); } };
await j.ev(() => relogio(false)); const [ox, oz] = await j.ev(() => __GALAPAGO__.janela.origem);
const foto = async (t) => console.log('corte ×sem corte', t, JSON.stringify(await j.ev(() => { __GALAPAGO__.invalidarSombra('x'); const a = foto(), b = semCorte(() => { __GALAPAGO__.invalidarSombra('x'); return foto(); }); return dif(a, b); })), '(esperado n 0)');
await foto('inicial');
for (const [x, z] of [[48, 40], [32, 32]]) { await j.ev(([x, z]) => cratera(x, z), [ox + x, oz + z]); await esp(4); } await foto('apos crateras');
const r = await j.ev(async () => { const g = __GALAPAGO__, v = Object.entries(g.passagem).filter(([, a]) => a?.length).map(([k, a]) => k + ':' + a.length); return { v, vel: g.corpo.velocidade / 32, metodos: Object.getOwnPropertyNames(Object.getPrototypeOf(g.passagem)).join() }; });
console.log('passagem', JSON.stringify(r)); console.log(j.erros); await j.fechar(); process.exit(0);
