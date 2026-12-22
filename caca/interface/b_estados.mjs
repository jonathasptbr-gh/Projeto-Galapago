import { abrir } from '../jogo.mjs';
const j = await abrir({ base: process.env.BASE,  semente: 42, pref: { 'galapago-sobrevivencia': '0' } });
const cl = (id) => j.ev((id) => document.getElementById(id).click(), id);
const p = () => j.ev(() => { const g = __GALAPAGO__, c = g.corpo, o = 0; return { x: +(c.pos.x/16).toFixed(1), z: +(c.pos.y/16).toFixed(1), noAr: c.noAr(), bote: c._bote, est: c.estado, correndo: c.correndo(), rota: c.emRota(), seg: c._segurando ?? c.segurando, carregando: c.carregando(), ox: g.janela?.origem }; });
await j.passar(500);
// 1 teleporte no meio do pulo
const pular = await j.ev(() => { const g = __GALAPAGO__; return g.corpo.comandar({ acao: 'pular', pontos: [], alvo: g.corpo.pos }, g.mundo, g.alvos); });
for (let i=0;i<60 && !(await p()).noAr;i++) await j.passar(17);
console.log('pulo', pular, await p());
await cl('testeBeiraMata'); console.log('logo apos o teleporte', await p(), await j.ev(() => document.getElementById('testeBeiraMata').textContent));
await j.passar(17); console.log('1 quadro depois', await p());
await j.passar(1500); console.log('1,5 s depois', await p());
await cl('testeBeiraMata'); await j.passar(1500); console.log('sem pulo, 1,5 s depois', await p());
// 2 correr contra arvore
await cl('testeCorrerArvore'); console.log(await j.ev(() => document.getElementById('testeCorrerArvore').textContent), await p());
for (let i=0;i<5;i++) { await j.passar(2000); console.log('correr +', (i+1)*2, 's', await p()); }
await j.ev(() => { const g = __GALAPAGO__; const c = g.corpo; const pts = []; for (let i=1;i<=10;i++) pts.push({x:c.pos.x-i*12,y:c.pos.y+i*6}); window.__r = c.comandar({acao:'mover',alvo:pts[9],pontos:pts}, g.mundo, g.alvos); });
await j.passar(400); console.log('traco novo depois do teste', await j.ev(() => window.__r), await p());
console.log(j.erros); await j.fechar(); process.exit(0);
