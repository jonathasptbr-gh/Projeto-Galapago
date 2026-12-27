import { it, expect } from 'vitest';
import { Microfauna, chaoSeco } from '../../src/sim/microfauna';
import { mundoReal } from './fauna_apoio';
import { origemDoSelo, gerarVegetacaoDaJanela } from '../../src/mundo_chunks';
import { copasParaParticulas } from '../../src/sim/mapa/estatico_janela';
import { alturaEm } from '../../src/sim/niveis';
/** Assusta cada pássaro do chão de 8 lados e vê onde pousa (com as copas reais); depois 90 s de calma. */
it('pássaro assustado pousa na água', { timeout: 900000 }, () => {
  let n = 0, mol = 0, tempoMol = 0; const ex: string[] = [];
  for (const s of [42, 7, 1234, 5, 99, 1, 2, 3]) {
    const [ox, oz] = origemDoSelo(s);
    for (const [dx, dz] of [[0, 0], [96, 0], [0, 96], [-96, 0]]) {
      const w = mundoReal(ox + 40 + dx, oz + 40 + dz, s);
      const copas = copasParaParticulas(gerarVegetacaoDaJanela(w.mapa), (x, z) => alturaEm(w.mapa.relevo!, Math.min(w.ox + w.mapa.largura, Math.max(w.ox, x)), Math.min(w.oz + w.mapa.altura, Math.max(w.oz, z))));
      const m = { ...w.m, copa: (x: number, z: number, raio: number) => { let r = null, dm = raio; for (const c of copas) { const d = Math.hypot(c.x - x, c.z - z); if (d <= dm) { dm = d; r = { x: c.x, z: c.z, raio: c.raio, topo: c.topo }; } } return r; } };
      const L = w.mapa.largura;
      for (let x = w.ox + 40; x < w.ox + L - 36; x += 40) for (let z = w.oz + 40; z < w.oz + L - 36; z += 40) for (let r = 0; r < 8; r++) {
        const ctx = { estacao: 0, noite: false, dias: 0, come: () => false, comFome: false } as never;
        const mf = new Microfauna(s); mf.refazer(x, z, m, ctx);
        const alvo = [...mf.bichos.values()].find((b) => b.esp === 'passaro' && b.poleiroY === null && Math.hypot(b.x - x, b.z - z) < 24);
        if (!alvo) break;
        const a = r * Math.PI / 4, j = { x: alvo.x + 2 * Math.cos(a), z: alvo.z + 2 * Math.sin(a), movendo: true, correndo: false, noAr: false, nadando: false, escondida: false };
        n++; let molhou = 0;
        for (let t = 0; t < 90; t += 1 / 30) {
          mf.passo(1 / 30, { ...j, movendo: t < 1 }, ctx, m, null, {});
          const b = mf.bichos.get(alvo.id); if (!b) break;
          if (!b.trajeto && b.poleiroY === null && b.estado !== 'escondido' && !chaoSeco(m, b.x, b.z)) { if (!molhou && ex.length < 10) ex.push(`${s} ${b.id} (${b.x.toFixed(1)}, ${b.z.toFixed(1)}) t ${t.toFixed(1)} prof ${m.prof(b.x, b.z).toFixed(2)} borda ${m.borda!(b.x, b.z).toFixed(1)} ${b.estado}`); molhou += 1 / 30; }
        }
        if (molhou > 0.5) { mol++; tempoMol += molhou; }
      }
    }
  }
  console.log(`sustos ${n}, pousou na água ${mol}, ${(tempoMol / Math.max(1, mol)).toFixed(1)} s cada\n`, ex.join('\n'));
  expect(mol).toBe(0);
});
