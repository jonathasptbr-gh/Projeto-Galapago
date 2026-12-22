// Cresce no meio da corrida × a mesma fase depois da recarga: escala, pé, apoio, colisor e velocidade iguais?
import { abrir, LIG, clicar, est } from './apoio.mjs';
const j = await abrir({ pref: LIG });
const med = () => j.ev(() => { const g = window.__GALAPAGO__, w = g.world.wolf, c = g.corpo; return JSON.stringify({ esc: +w.root.scale.x.toFixed(4), foot: +w.foot.toFixed(4), apoio: w.patas.apoio.map((v) => +v.toFixed(4)), porte: c.porte, fv: +c.fatorVelocidade.toFixed(3), fp: c.fatorPulo, y: +(w.root.position.y + w.foot - g.chao.alturaEm?.(w.root.position.x, w.root.position.z) || 0).toFixed(3) }); });
await j.passar(500);
const correr = async () => { await j.toque('touchStart', [[120, 260, 1]]); for (let k = 1; k < 12; k++) { await j.toque('touchMove', [[120 + k * 7, 260 - k * 12, 1]]); await j.passar(33); } await j.toque('touchEnd', []); await j.passar(500); };
await correr(); console.log('bola', await med());
await clicar(j, 'faseTeste'); await j.passar(200); console.log('filhote', await med());
await clicar(j, 'faseTeste'); await j.passar(200); console.log('adulto', await med());
await clicar(j, 'sobrevivencia'); await j.passar(200); console.log('desligada', await med());
await clicar(j, 'sobrevivencia'); await j.passar(200); console.log('religada', await med());
await j.passar(4000);
await j.recarregar(); await j.passar(300); console.log('recarga', await med());
await clicar(j, 'sobrevivencia'); await j.passar(200); console.log('recarga+desligada', await med());
console.log(j.erros); await j.fechar(); process.exit(0);
