// R22: quantos véus, folhas e grama por estação e clima; rajada e sopro; programas e buffers novos na primeira rajada; imagens em SAIDA.
import { pathToFileURL } from 'node:url'; import { writeFileSync, mkdirSync } from 'node:fs';
const imp = (p) => import(pathToFileURL(`${process.env.ALVO}/${p}`).href);
const { abrir } = await imp('caca/jogo.mjs'); const { servir } = await imp('caca/clima_tempo/servidor.mjs');
const OUT = process.env.SAIDA; if (OUT) mkdirSync(OUT, { recursive: true });
const j = await abrir({ base: await servir(), semente: Number(process.argv[2] ?? 42), largura: 400, altura: 800 });
const ar = () => j.ev(() => window.__GALAPAGO__.arVento?.());
const prog = () => j.ev(() => { const r = window.__GALAPAGO__.pipeline.renderer; return { prog: r.info.programs.length, geo: r.info.memory.geometries, tex: r.info.memory.textures }; });
const foto = async (nome) => { if (!OUT) return; await j.ev(() => { window.__caca.desenho = true; }); await j.passar(34, 17); await j.page.screenshot({ path: `${OUT}/${nome}.png` }); await j.ev(() => { window.__caca.desenho = false; }); };
const pico = async (ms, n) => { const m = { veus: 0, folhas: 0, grama: 0 }; for (let i = 0; i < n; i++) { await j.passar(ms / n, 17); const a = await ar(); if (a) for (const k in m) m[k] = Math.max(m[k], a[k]); } return m; };
const clicar = (id) => j.ev((id) => document.getElementById(id)?.click(), id);
await clicar('testeMeioMata'); await j.passar(4000, 40);
console.log('antes da 1ª rajada', await prog(), await ar());
await clicar('testeRajada'); const p1 = await pico(5000, 10); console.log('1ª rajada', p1, await prog());
await clicar('testeSoproPulo'); const p2 = await pico(1700, 6); console.log('sopro', p2, await prog());
if (process.env.SO_CURTO) { await j.fechar(); process.exit(0); }
const est = ['primavera', 'verao', 'outono', 'inverno'];
for (const [e, h, clima, frio] of [[0, 12, 'ensolarado', 0], [1, 12, 'ensolarado', 0], [2, 12, 'ensolarado', 0], [2, 12, 'tempestade', 0], [3, 12, 'ensolarado', 0], [3, 12, 'tempestade', -15], [2, 23, 'tempestade', 0]]) {
  await j.ev(([e, h, c, f]) => { const g = window.__GALAPAGO__; g.clima.forcar(c, f); g.tempo.pularPara({ estacao: e, diaDaEstacao: 14, hora: h }); }, [e, h, clima, frio]);
  await j.passar(9000, 50); const calma = await ar(); const t = await pico(3000, 6);
  await clicar('testeRajada'); const m = await pico(4000, 12);
  console.log(est[e], h + 'h', clima, 'parado', calma, 'pico 3 s', t, 'na rajada', m, await prog());
  if (e === 1 || e === 2) { await clicar('testeRajada'); await j.passar(1800, 17); await foto(`${est[e]}_${h}_${clima}`); }
}
await j.ev(() => { const g = window.__GALAPAGO__; g.clima.forcar('ensolarado', 0); g.tempo.pularPara({ estacao: 1, diaDaEstacao: 14, hora: 12 }); }); await j.passar(3000, 50);
await clicar('testeSoproPulo'); await j.passar(700, 17); await foto('sopro_novo');
await clicar('testeArVento'); await j.passar(500, 17); console.log('ANTES (botão)', await ar());
await clicar('testeSoproPulo'); await j.passar(700, 17); await foto('sopro_antes');
await j.ev(() => { const g = window.__GALAPAGO__; g.clima.forcar('tempestade', 0); }); await j.passar(6000, 50); await clicar('testeRajada'); await j.passar(1800, 17); await foto('tempestade_antes');
console.log('erros', j.erros.slice(0, 4)); await j.fechar(); process.exit(0);
