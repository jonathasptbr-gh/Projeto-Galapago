// Com fome ela vai sozinha ao fruto; o jogador toca no chão vazio. ANTES: nada. HOJE: tiro de fogo no fruto?
import { abrir, save } from './apoio.mjs';
const sem = +(process.argv[2] ?? 42), dia = +(process.argv[3] ?? 63), marcar = process.argv[4] === 'marca';
const j = await abrir(sem, save(sem, { fome: marcar ? .5 : .2 }, {}, dia * 86400 + 9 * 3600));
let alvo = null;
for (let k = 0; k < 120 && !alvo; k++) { await j.passar(500, 50); alvo = await j.ev(() => { const s = S(), i = s.ida; return i && __GALAPAGO__.corpo.emRota() ? { x: i.x, z: i.z, por: i.por, p: P(), av: aviso(), fome: s.fome } : null; }); if (k % 20 === 19 && !alvo) await j.traco((k % 40 ? 1 : -1) * 90, -90); }
console.log('ida', alvo); if (!alvo) { console.log(await j.ev(() => S())); await j.fechar(); process.exit(1); }
await j.ev(() => EV.splice(0));
const a0 = await j.ev(() => __GALAPAGO__.fogo.nAtivos);
await j.tap(270, 570);
for (let k = 0; k < 20; k++) { await j.passar(300); const e = await j.ev((a) => { const g = __GALAPAGO__, f = g.fogo, q = []; for (let x = -2; x <= 2; x++) for (let y = -2; y <= 2; y++) { const c = { x: Math.floor(a.x - f.origem[0]) + x, y: Math.floor(a.z - f.origem[1]) + y }; if (f.estado(c) === 'queimando') q.push([x, y].join()); } const s = S(); return { ativos: f.nAtivos, pertoDoFruto: q.length, fome: s.fome, ida: !!s.ida, comeu: s.comeu, av: aviso(), e: EV.splice(0).filter((x) => /tiro|rosn|rota/.test(x)).join(), d: Math.hypot(P()[0] - a.x, P()[1] - a.z).toFixed(1) }; }, alvo); if (e.e || k % 4 === 0) console.log((k * .3 + .3).toFixed(1), JSON.stringify(e)); }
console.log(j.erros, 'fogo antes', a0); await j.fechar(); process.exit(0);
