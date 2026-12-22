// (1) Cratera aberta na neve e cheia do rio: a neve continua no fundo? (2) Fogo aceso com ela na água: o que acontece quando ela pisa na neve.
import { inverno } from './base.mjs';
const j = await inverno();
console.log(JSON.stringify(await j.ev(async () => {
  window.PX = 32; const g = G; g.corpo._autonomia = () => {}; g.tempo.pularPara({ estacao: 3, diaDaEstacao: 14, hora: 7 }); g.clima.forcar('chuva', -8); g.tempo.definirVelocidade(40);
  const c = corredor(8); por(c.x, c.z); for (let k = 0; k < 90; k++) { await __caca.passar(400, 50); if (g.superficie.amostrar(c.x1, c.z1).neve > .95) break; }
  g.tempo.pularPara({ estacao: 3, diaDaEstacao: 14, hora: 11 }); g.tempo.definirVelocidade(1); g.clima.forcar('limpo', -8); await __caca.passar(3000, 50);
  const o = g.origem, raso = []; for (let x = o.x + 25; x < o.x + 55; x += .5) for (let z = o.y + 25; z < o.y + 55; z += .5) { const p = g.profundidadeAgua(x, z); if (p > .05 && p < .3) raso.push({ x, z, n: g.superficie.amostrar(x, z).neve }); }
  const rio = raso.filter((r) => r.n < .05)[0];
  // fogo com ela no raso, depois ela sobe na neve
  por(rio.x, rio.z); await __caca.passar(300, 16.67);
  const f = g.fogo; let i0 = null; for (let z = 30; z < 50 && !i0; z++) for (let x = 30; x < 50 && !i0; x++) { const i = f.indice({ x, y: z }); if (f.combustivel(i) > .8 && f.umidadeBase[i] < .5 && g.superficie.amostrar(o.x + x + .5, o.y + z + .5).neve > .9) i0 = { x, y: z }; }
  const an = g.corpo.drenarImpactos; let um = [{ x: (i0.x + .5) * PX, y: (i0.y + .5) * PX }]; g.corpo.drenarImpactos = () => { const u = um; um = []; return u; };
  await __caca.passar(1500, 16.67); g.corpo.drenarImpactos = an; const fogoNaAgua = f.queimando(); await __caca.passar(600, 16.67); const fogoNaAgua2 = f.queimando();
  por(c.x1, c.z1); await __caca.passar(500, 16.67); const fogoNaNeve = f.queimando();
  // cratera
  por(c.x, c.z); await __caca.passar(500, 16.67); g.editarRelevo('cratera'); await __caca.passar(15000, 50); const e = g.edicoesRelevo.at(-1);
  const m = (x, z) => { por(x, z); return { prof: +g.profundidadeAgua(x, z).toFixed(2), neve: +g.superficie.amostrar(x, z).neve.toFixed(2), fator: +g.corpo._fatorTerreno().toFixed(2) }; };
  return { fogo: { comElaNaAgua_1_5s: fogoNaAgua, comElaNaAgua_2_1s: fogoNaAgua2, meioSegundoDepoisNaNeve: fogoNaNeve }, rio: m(rio.x, rio.z), cratera: [0, .7, 1.4].map((d) => m(e.x + d, e.z)) };
}))); console.log(j.erros.slice(0, 3)); await j.fechar(); process.exit(0);
