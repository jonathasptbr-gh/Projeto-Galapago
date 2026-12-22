import { abrir as ab } from '../jogo.mjs';
import { servir } from '../quadro/servir.mjs';
export const abrir = async (o = {}) => {
  const j = await ab({ ...o, pref: { 'galapago-hab-cratera': '1', ...(o.pref ?? {}) }, base: await servir() });
  await j.ev((desenho) => { const G = __GALAPAGO__; if (!desenho) { G.pipeline.compilarFaltantes = () => 0; G.pipeline.render = (s, c) => { c.updateMatrixWorld(); }; }
    window.T = { ev: [],
      m: () => ({ x: G.origem.x + G.corpo.pos.x / 32, z: G.origem.y + G.corpo.pos.y / 32 }),
      por: (x, z) => { const c = G.corpo; c.cancelarRota(); c._inerciaT = 0; c._autoEspera = 1e9; c.pos = { x: (x - G.origem.x) * 32, y: (z - G.origem.y) * 32 }; c._ultimaPosValida = { ...c.pos }; },
      p: (x, z) => ({ x: (x - G.origem.x) * 32, y: (z - G.origem.y) * 32 }),
      ir: (ps) => G.corpo.comandar({ acao: 'mover', pontos: ps.map((q) => T.p(...q)) }, G.mundo, G.alvos),
      lam: (x, z) => { const m = G.janela, a = G.agua, c = { x: Math.floor(x - m.origem[0]), y: Math.floor(z - m.origem[1]) }; const i = a.indice(c); return a.agua[i] > 0.01 ? a.chao[i] + a.agua[i] : null; },
      topo: () => { const w = G.world.wolf; w.root.updateMatrixWorld(true); let alto = -1e9, total = 0; const ys = []; const v = w.root.position.clone(); w.root.traverse((o) => { if (!o.isSkinnedMesh) return; o.skeleton.update(); const n = o.geometry.attributes.position.count; for (let k = 0; k < n; k += 2) { v.fromBufferAttribute(o.geometry.attributes.position, k); o.applyBoneTransform(k, v); v.applyMatrix4(o.matrixWorld); ys.push(v.y); if (v.y > alto) alto = v.y; } }); return { alto, ys }; },
    };
    const c = G.corpo, d = c.drenarEventos.bind(c); c.drenarEventos = () => { const e = d(); T.ev.push(...e); return e; };
  }, !!o.desenho);
  return j;
};
export const fim = async (j) => { if (j.erros.length) console.log('erros', j.erros.slice(0, 3)); await j.fechar(); process.exit(0); };
