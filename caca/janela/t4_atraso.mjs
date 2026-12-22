// Worker atrasado (relógio virtual rápido): espera na borda, troca forçada, ida e volta e salto longe com preparo pendente.
import { comecar } from './base.mjs';
const sem = +(process.argv[2] ?? 42), modo = process.argv[3] ?? 'correr';
const j = await comecar({ semente: sem, largura: 160, altura: 320 });
console.log('aberto');
j.page.on('console', (m) => { const t = m.text(); if (/ESPERA|SOCORRO|JANELA|ERRO/.test(t)) console.log('  ', t.slice(0, 140)); });
const fase = async (nome, fonte) => console.log(nome, JSON.stringify(await j.ev(async (fonte) => {
  const w = window.__jan, g = window.__GALAPAGO__; const n = w.trocas.length; w.saltos.length = 0; const c0 = w.ler().c;
  const extra = await (new Function('w', 'g', `return (async()=>{${fonte}})()`))(w, g);
  const s = w.ler(); return { de: c0, para: s.c, y: +s.lobo.y.toFixed(2), rota: s.rota, local: [g.corpo.pos.x / 32, g.corpo.pos.y / 32].map((v) => +v.toFixed(1)), trocas: w.trocas.slice(n).map((t) => t.para.join()), saltos: w.saltos.slice(0, 6), extra };
}, fonte)));
await fase('assenta', 'await w.andar(20,16.67,0)');
if (modo === 'correr') await fase('correr', `w.ir(1,0,38); let p=0,m=0,a=w.ler().c; await w.andar(450,16.67,0,(s)=>{const d=Math.hypot(s.c.x-a.x,s.c.z-a.z);a=s.c;p=d<1e-3?p+1:0;m=Math.max(m,p);return !s.rota}); return {maiorParada:m}`);
if (modo === 'vaivem') for (let k = 0; k < 4; k++) await fase('vaivem ' + k, `w.ir(${k % 2 ? -1 : 1},0,18); await w.andar(240,16.67,8,(s)=>!s.rota)`);
if (modo === 'salto') { await fase('anda', 'w.ir(1,0,20); await w.andar(20,16.67,0)'); await fase('salto +150', 'g.corpo.cancelarRota(); g.corpo.pos={x:g.corpo.pos.x+150*32,y:g.corpo.pos.y}; await w.andar(240,16.67,15)'); }
console.log(j.erros); await j.fechar(); process.exit(0);
