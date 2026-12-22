// Cético QUADRO-2: relatório aberto pelo caminho natural (dorme à noite), sem habilidade nenhuma; semente 7; controle sem toque.
import { abrir } from '../jogo.mjs'; import { servir } from '../quadro/servir.mjs';
const j = await abrir({ base: await servir(), semente: 7, largura: 412, altura: 915, pref: { 'galapago-sobrevivencia': '1' } });
await j.passar(1000);
const est = () => j.ev(() => { const g = window.__GALAPAGO__, s = JSON.parse(g.registro()).sobrevivencia; return { x: +(g.origem.x + g.corpo.pos.x / 32).toFixed(2), z: +(g.origem.y + g.corpo.pos.y / 32).toFixed(2), rota: g.corpo.emRota(), noAr: g.corpo.noAr(), selos: g.edicoesRelevo.length, t: Math.round(g.tempo.segundos), painel: !document.querySelector('#relatorio').hidden, dorm: s.dormindo, sono: s.sono, sede: s.sede, fome: s.fome }; });
const log = async (n) => console.log(n, JSON.stringify(await est()));
console.log(await j.ev(() => [...document.querySelectorAll('button')].map((b) => b.id).filter((i) => /noite|hora|sono|dorm|fome/i.test(i))), await j.ev(() => Object.keys(window.__GALAPAGO__.tempo).concat(Object.getOwnPropertyNames(Object.getPrototypeOf(window.__GALAPAGO__.tempo)))));
await j.ev(() => { const g = window.__GALAPAGO__; const d = g.tempo.constructor; });
await log('inicio');
const noite = process.argv[2];
await j.ev(() => { const g = window.__GALAPAGO__; const T = 86400; g.tempo.segundos = Math.ceil(g.tempo.segundos / T) * T + 23 * 3600; });
await j.passar(300);
const btn = await j.ev(() => { const b = document.getElementById('baixarFomeSono'); b?.click(); return b?.id + '|' + b?.textContent; });
console.log('botao', btn); await j.passar(500); await log('noite');
const alvo = await j.ev(() => { const g = window.__GALAPAGO__; const w = g.world.wolf.root.position.clone().project(g.rig.camera); return [(w.x + 1) / 2 * innerWidth, (1 - w.y) / 2 * innerHeight - 3]; });
await j.toque('touchStart', [[...alvo, 1]]); await j.passar(60); await j.toque('touchEnd', []);
for (let i = 0; i < 20; i++) { await j.passar(1000, 50); if ((await est()).painel) break; }
await log('relatorio?');
await j.passar(1500); await log('controle sem toque');
await j.toque('touchStart', [[120, 700, 1]]); for (let k = 1; k < 9; k++) { await j.toque('touchMove', [[120 + k * 12, 700, 1]]); await j.passar(33); } await j.toque('touchEnd', []); await j.passar(500);
await log('risco no painel');
await j.ev(() => document.querySelector('#relatorioOpcoes button').click()); await j.passar(1500); await log('fechou +1,5s');
console.log(j.erros); await j.fechar(); process.exit(0);
