import { abrir } from '../jogo.mjs';
const j = await abrir({ base: process.env.BASE,  semente: 42, pref: { 'galapago-sobrevivencia': '1' } });
const cl = (id) => j.ev((id) => document.getElementById(id).click(), id);
const ui = () => j.ev(() => { const v = (id) => { const e = document.getElementById(id); return e.hidden ? 'oculto' : e.textContent.slice(0, 70); }; const l = document.getElementById('loading');
  return { bot: v('sobrevivencia'), morte: v('morte'), rel: v('relatorio'), fase: v('faseTeste'), faseNec: v('faseNec'), loading: l.className, op: getComputedStyle(l).opacity, topo: document.elementFromPoint(120, 240)?.id, href: performance.timeOrigin }; });
await j.passar(500);
// fase natural x botao
await cl('faseTeste'); console.log('fase', await ui());
// morte e desliga
for (let i=0;i<20 && (await ui()).morte==='oculto';i++) { await cl('ferirVida'); await cl('zerarTrecho'); await cl('relogioTeste'); for (let k=0;k<20 && (await ui()).morte==="oculto";k++) await j.passar(400, 100); }
console.log('morreu', await ui(), await j.ev(()=>__GALAPAGO__.sobrevivencia?.estado?.()));
await cl('sobrevivencia'); await j.passar(15000, 50); console.log('OFF durante a morte, 15 s depois', await ui());
await cl('sobrevivencia'); await j.passar(500); console.log('ON de novo', await ui());
await new Promise(r=>setTimeout(r,1500)); 
console.log(j.erros); await j.fechar(); process.exit(0);
