// Apoio: inverno no jogo de verdade e corredores livres.
import { abrir } from '../jogo.mjs';
import { servir } from '../clima_tempo/servidor.mjs';
export async function inverno(o = {}) {
  const j = await abrir({ semente: 42, base: await servir(), ...o });
  await j.ev(() => {
    const g = window.__GALAPAGO__;
    window.G = g;
    window.un = (p) => ({ x: g.origem.x + p.x / 16, z: g.origem.y + p.y / 16 });
    // corredor reto livre, no seco e sem lama, com `L` u; devolve de/ate em mundo
    window.corredor = (L, ok = () => true) => {
      const PX = window.PX;
      const o = g.origem, s = (x, z) => ({ x: (x - o.x) * PX, y: (z - o.y) * PX });
      const c = { x: o.x + g.corpo.pos.x / PX, z: o.y + g.corpo.pos.y / PX };
      let best = null, bd = 1e9;
      for (let x = o.x + 6; x < o.x + 74; x += 1) for (let z = o.y + 6; z < o.y + 74; z += 1) for (let a = 0; a < 8; a++) {
        const x1 = x + Math.cos(a * Math.PI / 4) * L, z1 = z + Math.sin(a * Math.PI / 4) * L;
        if (x1 < o.x + 6 || z1 < o.y + 6 || x1 > o.x + 74 || z1 > o.y + 74) continue;
        const d = Math.hypot((x + x1) / 2 - (o.x + 40), (z + z1) / 2 - (o.y + 40)); if (d >= bd) continue;
        let bom = g.mundo.caminhoLivre(s(x, z), s(x1, z1), 'superficie');
        for (let k = 0; bom && k <= L; k += 0.5) { const t = k / L, px = x + (x1 - x) * t, pz = z + (z1 - z) * t;
          if (g.profundidadeAgua(px, pz) > 0 || g.superficie.lamaEm(px, pz) > 0 || !ok(px, pz)) bom = false; }
        if (bom) { bd = d; best = { x, z, x1, z1 }; }
      }
      return best;
    };
    window.por = (x, z) => { g.corpo.cancelarRota(); g.corpo.pos = { x: (x - g.origem.x) * window.PX, y: (z - g.origem.y) * window.PX }; };
    window.ir = (x, z, x1, z1) => { const p = []; for (let i = 1; i <= 24; i++) p.push({ x: (x + (x1 - x) * i / 24 - g.origem.x) * window.PX, y: (z + (z1 - z) * i / 24 - g.origem.y) * window.PX });
      return g.corpo.comandar({ acao: 'mover', alvo: p[23], pontos: p }, g.mundo, g.alvos); };
  });
  return j;
}
