import { abrirComSom } from './apoio.mjs';
import { save } from '../cetico_vida/ap.mjs';
const j = await abrirComSom({ semente: 42, pref: { 'galapago-sobrevivencia': '1', 'galapago-vida-v1': save(42, { sede: .1, sono: .35 }, { idadeDias: 3, viuDia: true }, null, 20 * 86400 + Number(process.argv[2] ?? 11) * 3600) } });
console.log(await j.ev(() => Object.keys(localStorage).join(' ')));
// leva à margem mais perto (seco com água a menos de 1 m), à noite, com sono e sede
const p = await j.ev(() => {
  const g = window.__GALAPAGO__, PX = 32, c = g.corpo;
  const aqui = { x: g.origem.x + c.pos.x / PX, z: g.origem.y + c.pos.y / PX };
  for (let r = 1; r < 45; r += 0.5) for (let k = 0; k < 48; k++) {
    const a = k / 48 * 6.283, x = aqui.x + Math.cos(a) * r, z = aqui.z + Math.sin(a) * r;
    if (g.profundidadeAgua(x, z) > 0.02) continue;
    if ([0, 1, 2, 3].some((q) => g.profundidadeAgua(x + Math.cos(q * 1.57) * 0.7, z + Math.sin(q * 1.57) * 0.7) > 0.1)) return { x, z, aqui, px: c.pos.x };
  }
  return null;
});
console.log('margem', p, await j.ev(() => window.__GALAPAGO__.origem));
await j.ev((p) => {
  const g = window.__GALAPAGO__; g.corpo.cancelarRota();
  g.corpo.pos = { x: (p.x - g.origem.x) * 32, y: (p.z - g.origem.y) * 32 };
}, p);
const aviso = () => j.ev(() => document.getElementById('avisoNec').textContent);
await j.passar(1500, 50);
const golesEm = async (ms) => { await j.ev(() => (window.__som.golpes.length = 0)); await j.passar(ms, 90); return j.ev(() => window.__som.golpes.filter((g) => Math.abs(g.inicio - 0.68) < 0.001).length); };
console.log('acordada na beira: aviso', await aviso(), '| goles em 1 s:', await golesEm(1000));
// toque no próprio animal: projeta a posição dela na tela
const alvo = await j.ev(() => {
  const g = window.__GALAPAGO__, v = g.world.wolf.root.position.clone(); v.y += 0.4; v.project(g.rig.camera);
  return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight];
});
await j.toque('touchStart', [[...alvo, 1]]); await j.passar(60); await j.toque('touchEnd', []);
await j.passar(1500, 50);
console.log('depois do toque: aviso', await aviso());
const n = await golesEm(6000);
console.log('aviso', await aviso(), '| relatório aberto:', await j.ev(() => !document.getElementById('relatorio').hidden));
console.log(`ESPERADO: 0 goles em 6 s dormindo | OBTIDO: ${n}`);
console.log(n > 0 ? 'DEFEITO' : 'ok', j.erros);
await j.fechar(); process.exit(0);
