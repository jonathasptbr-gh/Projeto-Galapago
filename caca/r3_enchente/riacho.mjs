// No jogo: cratera no riacho (semente 42, 79,5/-19,4) seca e o riacho de cima para no vazio; e ela parada na margem enquanto a cheia sobe e desce.
import { abrir } from '../jogo.mjs'; import { servir } from '../clima_tempo/servidor.mjs';
const j = await abrir({ base: await servir(), semente: 42, query: 'x=32&z=-64' });
console.log(await j.ev(async () => { const g = window.__GALAPAGO__, c = window.__caca, o = () => g.origem; g.clima.forcar('ensolarado'); g.tempo.pularPara({ estacao: 1, diaDaEstacao: 14, hora: 11 });
  const ir = async (x, z) => { g.corpo.cancelarRota(); g.corpo.pos = { x: (x - o().x) * 32, y: (z - o().y) * 32 }; await c.passar(1200, 33); };
  await ir(76.48, -17.4); const P = { centro: [79.48, -19.41], 'riacho acima': [76.9, -19.4], 'fixo mais acima': [74.5, -18.5] };
  const ler = () => Object.fromEntries(Object.entries(P).map(([k, [x, z]]) => [k, +g.profundidadeAgua(x, z).toFixed(3)])); const L = { antes: ler() };
  g.corpo.pos = { x: (76.48 - o().x) * 32, y: (-19.41 - o().y) * 32 }; g.corpo.olhar = { x: 1, y: 0 }; g.editarRelevo('cratera'); await c.passar(10000, 33); L['10 s'] = ler(); g.simularChuva(0, 110); L['120 s'] = ler(); g.simularChuva(0, 480); L['600 s'] = ler();
  return { ...L, alimentadores: g.agua.alimentadores.size, selo: g.edicoesRelevo }; }));
console.log(await j.ev(async () => { const g = window.__GALAPAGO__, c = window.__caca; g.corpo.pos = { x: (70 - g.origem.x) * 32, y: (-3.5 - g.origem.y) * 32 }; await c.passar(1500, 33);
  let m = 0, ant = null, pmax = 0; const a = g.agua; g.clima.forcar('tempestade'); for (let k = 0; k < 170; k++) { g.simularChuva(1, 1); c.quadro(16.7); const y = g.world.wolf.root.position.y; if (ant !== null) m = Math.max(m, Math.abs(y - ant)); ant = y; const p = g.corpo.pos; pmax = Math.max(pmax, g.profundidadeAgua(g.origem.x + p.x / 32, g.origem.y + p.y / 32)); if (k % 20 === 0) await new Promise((r) => setTimeout(r, 0)); }
  return { 'maior salto de altura dela por SEGUNDO de cheia': m, 'água onde ela está': pmax, cheia: a.sobeCheia }; }));
console.log(j.erros.slice(0, 2)); await j.fechar(); process.exit(0);
