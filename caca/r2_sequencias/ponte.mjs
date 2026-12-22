// R2-2: subir na ponte pelo botão LEVAR À PONTE (ela segue sozinha pela rota). ESPERADO: o pulinho leva o lobo do chão ao topo do tronco em arco. Mede o y do MODELO por quadro.
import { abrir } from './base.mjs';
const j = await abrir({ semente: +(process.argv[2] ?? 123), query: process.argv[3] ?? 'x=48&z=-160', largura: 412, altura: 915 });
await j.passar(500);
const r = await j.ev(async () => { const g = __GALAPAGO__, c = g.corpo, w = g.world.wolf, b = document.getElementById('testePonte'); b.click(); await new Promise((r) => setTimeout(r, 500)); const out = []; let a = w.root.position.y, txt = b.textContent;
  for (let k = 0; k < 420; k++) { __caca.quadro(1000 / 60); const y = w.root.position.y; const ev = c.noAr() ? 'ar' : 'chão'; out.push([k, +(y).toFixed(2), +(c.z / 32).toFixed(2), +(y - a).toFixed(2), ev, !!c._naPonte, +(g.origem.x + c.pos.x / 32).toFixed(2), +(g.origem.y + c.pos.y / 32).toFixed(2)]); a = y; if (k % 8 === 0) await new Promise((r) => setTimeout(r, 3)); }
  return { txt, out }; });
console.log(r.txt); let mostrou = 0;
r.out.forEach((o, i) => { if (Math.abs(o[3]) > 0.15 && i > 1 && mostrou++ < 4) console.log(r.out.slice(Math.max(0, i - 4), i + 4).map((l) => `q${l[0]} y=${l[1]} pulo=${l[2]} Δy=${l[3]} ${l[4]} ponte=${l[5]} (${l[6]},${l[7]})`).join('\n'), '\n--'); });
console.log('maior Δy num quadro', Math.max(...r.out.slice(2).map((o) => Math.abs(o[3]))), 'm;', mostrou, 'quadros > 0,15 m', j.erros); await j.fechar(); process.exit(0);
