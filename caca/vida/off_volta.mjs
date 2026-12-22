// Desligar a SOBREVIVÊNCIA e seguir jogando: a recarga (sempre) volta ao lugar e ao relógio de QUANDO DESLIGOU.
import { abrir, LIG, clicar, est } from './apoio.mjs';
const j = await abrir({ pref: LIG });
await j.passar(1000);
await j.ev(() => { const t = window.__GALAPAGO__.tempo; t.pularPara({ ...t.estado(), hora: 23 }); }); await j.passar(300); // a vida parou às 23 h
await new Promise((r) => setTimeout(r, 4500)); // o save de 4 s
const save = await j.ev(() => localStorage.getItem('galapago-vida-v1')), s = JSON.parse(save);
await clicar(j, 'sobrevivencia');
await j.ev(() => { const t = window.__GALAPAGO__.tempo; t.pularPara({ ...t.estado(), hora: 12 }); });
await j.page.keyboard.down('w'); await j.passar(20000, 50); await j.page.keyboard.up('w'); await j.passar(500);
const a = await est(j), url = await j.ev(() => location.search);
await j.recarregar(); const d = await est(j);
await j.ev((u) => { localStorage.removeItem('galapago-vida-v1'); history.replaceState(null, '', u); }, url);
await j.recarregar(); const c = await est(j);
const dist = (p) => Math.hypot(p.pos[0] - a.pos[0], p.pos[1] - a.pos[1]).toFixed(1);
console.log('save ao desligar:', [s.posicao.x, s.posicao.z], 'relógio', s.relogioS.toFixed(0));
console.log('jogando DESLIGADA, antes da recarga:', a.pos, 'h', a.h.toFixed(1), 'janela', a.origem, url);
console.log('recarga com o save velho:', d.pos, 'h', d.h.toFixed(1), 'janela', d.origem, '| ligada', d.s.ligada, '| a', dist(d), 'm');
console.log('ESPERADO (desligada, sem save, a mesma URL):', c.pos, 'h', c.h.toFixed(1), 'janela', c.origem, '| a', dist(c), 'm');
console.log(j.erros); await j.fechar(); process.exit(0);
