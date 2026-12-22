// Fogo aceso a 3 m dela (não nela), alastra sozinho; dorme por toque. ESPERADO: acorda ao se queimar.
import { jogo } from '../r2_fauna/apoio.mjs';
const j = await jogo({ semente: +(process.argv[2] ?? 3) }); await j.passar(500);
await j.ev(() => { F.clic('baixarFomeSono'); const g = __GALAPAGO__; window.TELA = () => { const v = g.rig.focus.clone(); v.set(F.pos().x, g.world.wolf.root.position.y + 0.2, F.pos().z).project(g.rig.camera); return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight]; }; }); await j.passar(500);
const t = await j.ev(() => TELA()); await j.toque('touchStart', [[...t, 1]]); await j.passar(60); await j.toque('touchEnd', []); await j.passar(900);
console.log('acesas', await j.ev(() => { const g = __GALAPAGO__, p = F.pos(); let n = 0; for (const [x, y] of [[3, 0], [-3, 0], [0, 3], [0, -3]]) n += g.fogo.acender({ x: Math.floor(p.x - g.fogo.origem[0]) + x, y: Math.floor(p.z - g.fogo.origem[1]) + y }, undefined, g.agua) ? 1 : 0; return n; }));
let ant = ''; for (let k = 0; k < 100; k++) { await j.passar(500, 33); const q = await j.ev(() => { const g = __GALAPAGO__, p = F.pos(), v = JSON.parse(g.registro()).sobrevivencia; return { dorm: v.dormindo, vida: v.vida.toFixed(2), icones: JSON.stringify(v.icones), cel: g.fogo.estado({ x: Math.floor(p.x - g.fogo.origem[0]), y: Math.floor(p.z - g.fogo.origem[1]) }) }; }); const c = JSON.stringify(q); if (c !== ant) console.log(k * .5, c); ant = c; }
await j.fechar(); process.exit(0);
