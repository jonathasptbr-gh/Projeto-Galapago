import { inverno } from './base.mjs';
const j = await inverno();
console.log(await j.ev(async () => {
  const g = G; window.PX = +(g.corpo.pos.x && 32);
  g.tempo.pularPara({ estacao: 3, diaDaEstacao: 14, hora: 7 }); g.clima.forcar('chuva', -5);
  g.tempo.definirVelocidade(40);
  const L = []; let c = null;
  for (let k = 0; k < 40; k++) { await __caca.passar(500, 50); c ??= corredor(14); const a = g.superficie.amostrar(c.x, c.z); L.push(a.neve.toFixed(2)); if (a.neve > .6) break; }
  g.clima.forcar('nublado', -5); g.tempo.definirVelocidade(1);
  return { c, L, vel: g.corpo.velocidadeCaminhada, tr: g.corpo.velocidade };
}));
const anda = (alvo) => j.ev(async (alvo) => {
  const g = G; const c = corredor(14, (x, z) => { const a = g.superficie.amostrar(x, z); return a.pegada < .02 && a.neve > .5; });
  if (!c) return 'sem corredor';
  por(c.x, c.z); await __caca.passar(300, 1000 / 60); 
  const r = ir(c.x, c.z, c.x1, c.z1); const S = [];
  for (let k = 0; k < 360; k++) {
    const p0 = { ...g.corpo.pos }; const f = g.corpo._fatorTerreno(); const x = g.origem.x + p0.x / PX, z = g.origem.y + p0.y / PX; const a = g.superficie.amostrar(x, z);
    __caca.quadro(1000 / 60); S.push([Math.hypot(g.corpo.pos.x - p0.x, g.corpo.pos.y - p0.y) / PX * 60, f, a.neve, a.pegada]);
    if (k % 20 === 0) await new Promise(r => setTimeout(r, 0));
  }
  return { r, c, S };
}, alvo);
const R = await anda();
if (R.S) { console.log(R.r, JSON.stringify(R.c)); console.log(R.S.slice(60, 200).map((s) => s.map((v) => v.toFixed(2)).join('/')).join('  ')); }
console.log(j.erros); await j.fechar(); process.exit(0);
