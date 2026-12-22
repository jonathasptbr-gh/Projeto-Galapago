// Com rota em curso o jogador gira a câmera (barra / 2º dedo). ESPERADO: a vista fica onde ele pôs enquanto o dedo está lá; OBTIDO: yaw no tempo. arg: barra | dedo2 | controle(auto=0)
import { abrir } from '../jogo.mjs'; import { servir } from '../clima_tempo/servidor.mjs';
const modo = process.argv[2] ?? 'barra', auto = process.argv[3] ?? '1';
const j = await abrir({ base: await servir(), semente: 42, largura: 360, altura: 640, pref: { 'galapago-camera-auto': auto } });
await j.passar(300);
const yaw = () => j.ev(() => +(window.__GALAPAGO__.rig.yaw * 57.2958).toFixed(1));
const rota = () => j.ev(() => window.__GALAPAGO__.corpo.emRota());
const barra = await j.ev(() => { const e = [...document.querySelectorAll('*')].filter((e) => /bar/i.test(e.id)); return e.map((e) => { const r = e.getBoundingClientRect(); return [e.id, r.x, r.y, r.width, r.height]; }); });
console.log(JSON.stringify(barra));
const base = [180, 520, 1];
await j.toque('touchStart', [base]);
for (let k = 1; k <= 20; k++) { await j.toque('touchMove', [[180, 520 - k * 18, 1]]); await j.passar(33); }
const fim = [180, 160, 1];
if (modo === 'barra') await j.toque('touchEnd', []);
await j.passar(1500);
console.log('antes do giro yaw', await yaw(), 'rota', await rota());
const by = modo === 'barra' ? Number(process.argv[4] ?? 10) : 400;
const dedos = (x) => modo === 'barra' ? [[x, by, 2]] : [fim, [x, by, 2]];
await j.toque('touchStart', dedos(60));
for (let k = 1; k <= 10; k++) { await j.toque('touchMove', dedos(60 + k * 20)); await j.passar(33); }
console.log('girou 200 px (pedido 70 graus): yaw', await yaw(), 'rota', await rota());
for (let s = 1; s <= 8; s++) { await j.passar(500); console.log(`dedo ainda na tela +${s * .5}s yaw`, await yaw(), 'rota', await rota()); }
console.log(j.erros.slice(0, 3)); await j.fechar(); process.exit(0);
