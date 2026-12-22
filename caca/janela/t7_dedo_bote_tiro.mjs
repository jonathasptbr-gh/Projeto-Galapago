// Traço vivo com o dedo na tela, bote e tiro no ar cruzando a troca de janela.
import { comecar } from './base.mjs';
const sem = +(process.argv[2] ?? 42);
const j = await comecar({ semente: sem, largura: 240, altura: 480, pref: { 'galapago-sobrevivencia': '1' } });
const por = (lx) => j.ev((lx) => { const g = window.__GALAPAGO__; g.corpo.cancelarRota(); const x = g.origem.x + lx; g.corpo.pos = { x: lx * 32, y: g.corpo.pos.y }; g.rig.focusOn(x, g.rig.focus.y, g.rig.focus.z); }, lx);
const passo = (n) => j.ev((n) => window.__jan.andar(n, 16.67, 8).then(() => 0), n);
const limpa = () => j.ev(() => { const w = window.__jan; const r = { trocas: w.trocas.map((t) => ({ para: t.para, nTraco: [t.a.nTraco, t.b.nTraco], fim: [t.a.fimTraco, t.b.fimTraco], ini: [t.a.iniTraco, t.b.iniTraco], bote: [t.a.bote, t.b.bote], tiros: [t.a.tiros, t.b.tiros] })), saltos: w.saltos }; w.trocas = []; w.saltos = []; return r; });
await passo(20); await por(55); await passo(80); await limpa();
await j.toque('touchStart', [[120, 260, 1]]); await passo(2);
for (let k = 1; k <= 26; k++) { await j.toque('touchMove', [[120 + k * 3.6, 260 + Math.sin(k / 3) * 12, 1]]); await passo(4); }
console.log('dedo', JSON.stringify(await limpa())); await j.toque('touchEnd', []); await passo(30); await limpa();
await por(55.5); await passo(80); await limpa();
await j.ev(() => { const w = window.__jan, g = window.__GALAPAGO__; w.ir(1, 0, 14); }); await passo(6);
console.log('pular:', await j.ev(() => { const g = window.__GALAPAGO__; return g.corpo.comandar({ acao: 'pular', pontos: [], alvo: g.corpo.pos }, g.mundo, g.alvos); })); await passo(60);
console.log('bote', JSON.stringify(await limpa()));
console.log(j.erros); await j.fechar(); process.exit(0);
