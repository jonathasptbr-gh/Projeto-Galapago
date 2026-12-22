import { abrir } from '../jogo.mjs';
const j = await abrir({ base: process.env.BASE, semente: 42 });
const tela = () => j.ev(() => { const l = document.getElementById('loading'); return { classe: l.className, opacidade: getComputedStyle(l).opacity, texto: l.textContent.slice(0, 90), quemRecebeOToque: document.elementFromPoint(120, 240)?.id, engrenagem: (() => { const r = document.getElementById('config').getBoundingClientRect(); return document.elementFromPoint(r.x + r.width/2, r.y + r.height/2)?.id; })(), jogoVivo: __GALAPAGO__.tempo.segundos }; });
await j.ev(() => { window.__l = []; for (const t of ['pointerdown','pointerup','pointercancel']) addEventListener(t, (e) => __l.push(t.slice(7) + e.pointerId + '@' + (e.target.id)), true); });
await j.passar(1000); console.log('antes', await tela());
// tres dedos: 1 desenha, 2 e 3 (roteiro do B67)
const m = async (t, p) => { await j.toque(t, p); await j.passar(60); };
await m('touchStart', [[80,300,1]]);
for (let k=1;k<=6;k++) await m('touchMove', [[80+k*8,300-k*8,1]]);
await m('touchStart', [[128,252,1],[200,300,2]]);
for (let k=1;k<=4;k++) await m('touchMove', [[128,252-k*4,1],[200-k*6,300,2]]);
await m('touchStart', [[128,236,1],[176,300,2],[60,380,3]]);
await m('touchEnd', [[176,300,2]]);
await m('touchEnd', [[128,236,1]]);
await m('touchStart', [[60,380,3],[150,200,4]]);
await m('touchMove', [[60,380,3],[160,190,4]]);
await m('touchEnd', []); await j.passar(500);
await m('touchCancel', []).catch(() => {});
console.log('depois', await tela()); await j.passar(3000); console.log('3 s depois', await tela());
console.log(await j.ev(() => __l.join(' ')), j.erros);
// controle: qualquer erro solto, com o jogo rodando
await j.ev(() => { setTimeout(() => { throw new Error('erro solto de teste'); }, 0); }); await new Promise((r)=>setTimeout(r,200)); await j.passar(3000);
console.log('erro solto com o jogo vivo: ESPERADO jogo visivel; OBTIDO', await tela());
await j.fechar(); process.exit(0);
