// Base das provas da área JANELA: anda de verdade e compara posição de MUNDO quadro a quadro.
import { abrir } from '../jogo.mjs';
import { servir } from './servidor.mjs';
export async function comecar(o = {}) {
  const j = await abrir({ base: await servir(), ...o });
  await j.ev(() => {
    const g = window.__GALAPAGO__, c = window.__caca;
    const w = window.__jan = { log: [], saltos: [], trocas: [] };
    let marca = null, presa = null;
    g.scene.traverse((o) => { if (o.material?.color?.getHex?.() === 0xff3b30 && o.renderOrder === 6) marca = o; });
    w.marca = marca;
    w.presa = () => { if (!presa) g.scene.traverse((o) => { if (o.material?.color?.getHex?.() === 0xd8c08a) presa = o; }); return presa; };
    w.mundo = (p) => ({ x: g.origem.x + p.x / 32, z: g.origem.y + p.y / 32 });
    w.ler = () => {
      const t = g.corpo.traco;
      return {
        o: [g.origem.x, g.origem.y], c: w.mundo(g.corpo.pos),
        lobo: { x: g.world.wolf.root.position.x, z: g.world.wolf.root.position.z, y: g.world.wolf.root.position.y },
        foco: { x: g.rig.focus.x, z: g.rig.focus.z, y: g.rig.focus.y },
        fimTraco: t.length ? w.mundo(t[t.length - 1]) : null, iniTraco: t.length ? w.mundo(t[0]) : null, nTraco: t.length,
        rota: g.corpo.emRota(), rotaT: g.corpo.rotaT, bote: g.corpo._bote ? w.mundo(g.corpo._boteAte) : null,
        marcaId: g.corpo.marcaId, marca: marca?.visible ? { x: marca.position.x, z: marca.position.z } : null,
        presa: w.presa()?.visible ? { x: presa.position.x, z: presa.position.z } : null,
        z: g.corpo.z, yaw: g.rig.yaw, tiros: g.corpo.efeitos.map((e) => w.mundo(e.pos)),
      };
    };
    // n quadros de dt ms no ritmo `real` (ms de espera por quadro, para o Worker acompanhar)
    w.andar = async (n, dt, real, parar) => {
      const out = [];
      for (let i = 0; i < n; i++) {
        const a = w.ler(); c.quadro(dt); const b = w.ler();
        out.push(b);
        const d = (p, q) => p && q ? Math.hypot(p.x - q.x, p.z - q.z) : 0;
        const troca = a.o[0] !== b.o[0] || a.o[1] !== b.o[1];
        if (troca) w.trocas.push({ de: a.o, para: b.o, a, b });
        for (const k of ['c', 'lobo', 'foco', 'fimTraco', 'bote', 'marca', 'presa']) {
          if (k === 'fimTraco' && a.nTraco !== b.nTraco) continue;
          if (k === 'marca' && a.marcaId !== b.marcaId) continue;
          const v = d(a[k], b[k]); if (v > (k === 'fimTraco' || k === 'bote' ? 1e-6 : 0.6)) w.saltos.push({ i, k, v: +v.toFixed(3), troca });
        }
        if (real) await new Promise((r) => setTimeout(r, real)); else if (i % 8 === 0) await new Promise((r) => setTimeout(r, 0));
        if (parar && parar(b)) break;
      }
      return out;
    };
    // caminho comprido reto para (dx,dz) em passos de 8 células
    w.ir = (dx, dz, cel = 20) => {
      const p = g.corpo.pos, pts = [];
      for (let s = 2; s <= cel; s += 2) pts.push({ x: p.x + dx * s * 32, y: p.y + dz * s * 32 });
      return g.corpo.comandar({ acao: 'mover', alvo: pts[pts.length - 1], pontos: pts }, g.mundo, g.alvos);
    };
  });
  return j;
}
