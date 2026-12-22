// CF3 duração do 2o toque; CF4 intervalo dentro/fora da carga; CF6 Shift reto x toque segurado
import { abrir } from '../jogo.mjs'; import { servir } from '../clima_tempo/servidor.mjs';
const modo = process.argv[2];
const j = await abrir({ base: await servir(), semente: 7, largura: 360, altura: 640, pref: modo === 'shift' ? {} : { 'galapago-sobrevivencia': '1', 'galapago-hab-fogo': '1' } });
await j.passar(300);
await j.ev(() => { const g = window.__GALAPAGO__; window.__ev = []; const d = g.corpo.drenarEventos.bind(g.corpo); g.corpo.drenarEventos = () => { const e = d(); window.__ev.push(...e); return e; }; });
const ev = () => j.ev(() => window.__ev.splice(0)), S = () => j.ev(() => JSON.parse(window.__GALAPAGO__.registro()).sobrevivencia);
if (modo === 'duplo') for (const [d1, vao, d2] of [[60, 180, 60], [60, 180, 120], [60, 120, 120], [60, 120, 180], [120, 120, 240], [60, 250, 30]]) {
  await ev(); const t = async (id, d) => { await j.toque('touchStart', [[80, 560, id]]); await j.passar(d, 10); await j.toque('touchEnd', []); };
  await t(1, d1); await j.passar(vao, 10); await t(2, d2); await j.passar(600);
  console.log(`toque ${d1} ms, vão ${vao} ms, toque ${d2} ms -> bote ${(await ev()).some((x) => x.startsWith('bote:')) ? 'SIM' : 'NAO'}`); await j.passar(2500, 33);
}
if (modo === 'tiro') for (const [n, gap] of [[1, 0], [2, 400], [2, 1100], [2, 340]]) {
  await j.ev(() => { document.getElementById('reporNecessidades').click(); document.getElementById('chamarCarnivoro').click(); }); await j.passar(600, 33);
  await j.ev(() => window.__GALAPAGO__.corpo.marcar('reativo:1')); await j.passar(100); await ev(); const a = await S();
  for (let k = 0; k < n; k++) { await j.toque('touchStart', [[20, 620, 3 + k]]); await j.passar(60, 10); await j.toque('touchEnd', []); if (k < n - 1) await j.passar(gap - 60, 10); }
  await j.passar(900); const e = await ev(), b = await S();
  console.log(`${n} toque(s) a ${gap} ms: disparos ${e.filter((x) => x === 'tiro:disparo').length} fome gasta ${(a.fome - b.fome).toFixed(3)}`, e.join(',').slice(0, 200)); await j.passar(1500, 33);
}
if (modo === 'shift') {
  const st = () => j.ev(() => { const c = window.__GALAPAGO__.corpo; return [c.correndo(), +c.energia.toFixed(2), c.dirigindo(), c.emRota()].join(' '); });
  const kb = j.page.keyboard; const T = ['KeyW', 'KeyD', 'KeyS', 'KeyA'];
  await kb.down('ShiftLeft'); await kb.down('KeyW');
  for (let s = 0; s < 12; s++) { if (s) { await kb.down(T[s % 4]); await kb.up(T[(s + 3) % 4]); } await j.passar(1000); console.log('Shift segurado', s + 1, 's corre/energia/dirige/rota', await st()); }
  await kb.up('ShiftLeft'); await j.passar(50); await kb.down('ShiftLeft'); await j.passar(300); console.log('CONTROLE: soltou e apertou', await st());
}
console.log(j.erros.slice(0, 2)); await j.fechar(); process.exit(0);
