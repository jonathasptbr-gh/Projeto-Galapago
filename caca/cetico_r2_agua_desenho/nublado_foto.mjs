// AGD2: mesma cena, nublado como está x uAguaChuva zerado (controle).
import { abrir } from '../jogo.mjs'; import { servir } from '../clima_tempo/servidor.mjs';
const D = new URL('.', import.meta.url).pathname;
const j = await abrir({ base: await servir(), semente: 7, largura: 360, altura: 480, query: 'x=130&z=60' });
const w = await j.ev(async () => { const g = window.__GALAPAGO__, c = window.__caca; g.clima.forcar('nublado'); g.tempo.pularPara({ estacao: 1, diaDaEstacao: 14, hora: 11 });
  const a = g.agua, o = g.origem; let m = -1, at = null; for (let z = 25; z < 55; z++) for (let x = 25; x < 55; x++) { let n = 0; for (let d = -4; d <= 4; d++) for (let e = -4; e <= 4; e++) if (a.agua[(z + d) * a.largura + x + e] > .1) n++; if (n > m) { m = n; at = [x, z]; } }
  g.corpo.cancelarRota(); g.corpo.pos = { x: (at[0]) * 32, y: (at[1] + 3) * 32 }; g.rig.dist = 7; await c.passar(5000, 33);
  const props = g.pipeline.renderer.properties; let u = null; g.scene.traverse((o) => { if (o.material?.name === 'agua_contorno') u ??= props.get(o.material).uniforms; }); window.__u = u; return [m, at, u.uAguaChuva.value, g.clima.atualizar(g.tempo.estado()).rotulo]; });
console.log(w);
for (const n of ['nublado_como_esta.png', 'nublado_sem_aneis.png']) { await j.ev(async (z) => { const c = window.__caca; if (z) { const v = window.__u.uAguaChuva; Object.defineProperty(v, 'value', { get: () => 0, set() {} }); } c.desenho = true; await c.passar(z ? 1 : 20, 20); }, n.includes('sem')); await j.page.screenshot({ path: D + n, timeout: 60000 }); }
await j.fechar(); process.exit(0);
