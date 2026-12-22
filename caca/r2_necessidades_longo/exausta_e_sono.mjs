import { abrir, save } from '../cetico_vida/ap.mjs';
const est = (j) => j.ev(() => { const g = window.__GALAPAGO__, r = JSON.parse(g.registro()), s = r.sobrevivencia ?? r.jogo.sobrevivencia, o = g.origem, px = g.mundo.celulaPx; return { dorm: s.dormindo, apag: s.apagada, abrigo: s.abrigo, rel: s.relatorio, sono: s.sono, vida: s.vida, fome: s.fome, ic: s.icones, p: [+(o.x + g.corpo.pos.x / px).toFixed(2), +(o.y + g.corpo.pos.y / px).toFixed(2)], rota: g.corpo.emRota(), av: document.getElementById('avisoNec').textContent, h: +g.tempo.estado().hora.toFixed(1), luz: g.tempo.estado().luzSolar, mor: s.morta, carn: (r.perigo ?? r.jogo.perigo)?.cacadores?.carnivoro?.estado }; });
const SEM = Number(process.argv[2] ?? 42);
const rot = async (j, dia, hora, nec) => { const v = JSON.parse(save(SEM, nec, { idadeDias: 3, viuDia: true }, null, dia * 86400 + hora * 3600)); await j.ev((t) => { localStorage.setItem('x-vida', t); }, JSON.stringify(v)); };
const j = await abrir({ semente: SEM, largura: 240, altura: 480, pref: { 'galapago-sobrevivencia': '1', 'galapago-vida-v1': JSON.stringify({ ...JSON.parse(save(SEM, { sono: .5 }, { idadeDias: 3 }, null, 98 * 86400 + 12 * 3600)), sobrevivencia: { ...JSON.parse(save(SEM, { sono: .5 }, { idadeDias: 3 })).sobrevivencia, dormindo: true } }) } });
console.log('A) INVERNO, meio-dia, deitada por ela mesma (save), sono 50 %');
for (let k = 0; k < 9; k++) { await j.passar(20000, 50); const e = await est(j); console.log('  ', (k + 1) * 20, 's', e.h, 'h', 'dormindo', e.dorm, 'sono', e.sono, 'vida', e.vida, 'fome', e.fome, e.ic.join(), e.av); if (!e.dorm || e.rel) { if (e.rel) await j.ev(() => document.querySelector('#relatorioOpcoes button').click()); else break; } }
console.log('B) noite, sono zerado de pé perto de copa: abrigo x relatório x traço');
await j.ev(() => { const g = window.__GALAPAGO__; g.tempo.segundos = 20 * 86400 + 12 * 3600; }); await j.passar(500);
await j.ev(() => { document.getElementById('reporNecessidades').click(); });
await j.ev(() => { const g = window.__GALAPAGO__; g.tempo.segundos = 20 * 86400 + 22 * 3600; }); await j.passar(200);
// acorda por um traço curto
await j.toque('touchStart', [[120, 260, 1]]); for (let q = 1; q <= 6; q++) { await j.toque('touchMove', [[120 + q * 8, 260 - q * 8, 1]]); await j.passar(17); } await j.toque('touchEnd', []); await j.passar(2500);
console.log('   antes', await est(j));
await j.ev(() => { const b = document.getElementById('zerarTrecho'); b.click(); b.click(); b.click(); document.getElementById('x'); });
await j.passar(17); let e = await est(j); console.log('   +1 quadro', JSON.stringify(e)); await j.passar(33); e = await est(j); console.log('   +3 quadros', JSON.stringify(e));
if (e.rel) { await j.ev(() => document.querySelector('#relatorioOpcoes button').click()); await j.passar(50); console.log('   escolheu', JSON.stringify(await est(j))); }
const p0 = (await est(j)).p;
await j.toque('touchStart', [[120, 260, 2]]); for (let q = 1; q <= 8; q++) { await j.toque('touchMove', [[120 - q * 12, 260 + q * 12, 2]]); await j.passar(33); }
for (let k = 0; k < 4; k++) { await j.passar(600); console.log('   dedo na tela', JSON.stringify(await est(j))); } await j.toque('touchEnd', []); await j.passar(500); console.log('   soltou', JSON.stringify(await est(j)), 'de', p0);
console.log('erros', j.erros.slice(0, 3)); await j.fechar(); process.exit(0);
