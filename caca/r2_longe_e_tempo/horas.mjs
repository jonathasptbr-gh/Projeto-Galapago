// horas de sessão: adianta os relógios (vento, água, partículas) 0 h e 30 h e o ano 3; erros, uniforms finitos, quadro
import { abrir } from '../jogo.mjs'; import { servir } from '../clima_tempo/servidor.mjs';
const base = await servir(); const j = await abrir({ base, semente: 42, query: 'x=-48000&z=-48000', pref: { 'galapago-sobrevivencia': '1' } });
const ler = () => j.ev(() => { const g = window.__GALAPAGO__; const t = g.tempo.estado(), c = g.clima; let ruim = []; g.scene.traverse((o) => { if (o.isInstancedMesh) { const a = o.instanceMatrix.array; for (let i = 0; i < Math.min(a.length, o.count * 16); i++) if (!Number.isFinite(a[i])) { ruim.push(o.name); break; } } });
  return { origem: g.origem, ano: t.ano, dia: t.dia, est: t.nomeEstacao, h: +t.hora.toFixed(2), temp: +t.temperatura.toFixed(1), lua: +t.faseLua.toFixed(3), vento: +g.world.wind.time.value.toFixed(1), forca: +g.world.wind.force.value.toFixed(2), ruim }; });
await j.passar(1000, 33); console.log(await ler());
await j.ev(() => { const g = window.__GALAPAGO__; g.tempo.segundos = (3 * 112 - 0.02) * 86400; });
let ant = null; for (let k = 0; k < 6; k++) { await j.passar(2000, 50); const e = await ler(); console.log(JSON.stringify(e)); }
// vira de semana/ano sem salto de cor: temperatura e posição de estação contínuas
await j.ev(async () => { const c = window.__GALAPAGO__.corpo; for (let q = 0; q < 200; q++) { c.pos.x -= 8; c.pos.y -= 8; window.__caca.quadro(50); if (q % 2) await new Promise(r => setTimeout(r, 0)); } });
console.log(await ler(), 'erros', j.erros.slice(0, 4)); await j.fechar(); process.exit(0);
