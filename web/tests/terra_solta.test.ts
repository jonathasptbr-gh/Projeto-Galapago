/** O que está solto na terra nua: a regra do lote em várias sementes, na trilha da mata e na clareira do campo. */
import { describe, expect, it } from 'vitest';
import { deUmaVez } from '../src/sim/aos_poucos';
import { alturaJogoEm } from '../src/sim/mapa/altura_jogo';
import { TAMANHO_CHUNK } from '../src/sim/mapa/campo';
import { biomaDaCelula } from '../src/sim/mapa/habitat';
import { candidatoDoBioma } from '../src/sim/mapa/lugares_bioma';
import { terraDaTrilha } from '../src/sim/mapa/mata_zonas';
import { aguaComBordaEm } from '../src/sim/mapa/relevo';
import { baixaNaMargem, pertoDaTerra, terraFofa, terraNua } from '../src/sim/mapa/terra_nua';
import { DADOS_DA_PECA, GRAVETO, PEDRA_FIRME, PEDRA_SOLTA, terraDoChunkAosPoucos, type LoteTerra } from '../src/sim/mapa/terra_solta';
import { gramaDosChunks } from '../src/sim/mapa/grama_chunk';
import { lugarDaMata } from './apoio/lugares_mata_zonas';

const SEMENTES = [42, 7, 1234, 2026];
const doChunk = (cx: number, cz: number, s: number): LoteTerra | null => deUmaVez(terraDoChunkAosPoucos(cx, cz, s, null, () => true));
const pecas = (l: LoteTerra) => Array.from({ length: l.dados.length / DADOS_DA_PECA }, (_, i) => {
  const m = l.matrizes.subarray(i * 16, i * 16 + 16);
  return { i, x: m[12], y: m[13], z: m[14], meio: Math.hypot(m[0], m[1], m[2]), alto: Math.hypot(m[4], m[5], m[6]), larg: Math.hypot(m[8], m[9], m[10]), oque: l.dados[i * 3], tom: l.dados[i * 3 + 1], fofa: l.dados[i * 3 + 2] };
});
/** Chunks com terra: os da trilha da mata e os primeiros do campo que têm clareira. */
const lotesDe = (s: number): { cx: number; cz: number; l: LoteTerra }[] => {
  const p = lugarDaMata('trilha', s, { x: 0, z: 0 })!, c = [Math.floor(p.x / TAMANHO_CHUNK), Math.floor(p.z / TAMANHO_CHUNK)], out: { cx: number; cz: number; l: LoteTerra }[] = [];
  const por = (cx: number, cz: number): void => { const l = doChunk(cx, cz, s); if (l) out.push({ cx, cz, l }); };
  for (let a = 0; a < 4; a++) por(c[0] + (a % 2), c[1] + (a >> 1));
  for (let a = 0; a < 20 && out.length < 9; a++) por((a % 5) - 2, Math.floor(a / 5) - 2);
  return out;
};
const lotes = new Map(SEMENTES.map((s) => [s, lotesDe(s)]));

describe('o que está solto na terra nua', () => {
  it('a trilha do pântano é lama: ali não há peça', () => {
    let nua = 0;
    for (const s of SEMENTES) {
      const p = candidatoDoBioma('pantano', s, { x: 0, z: 0 })!, c = [Math.floor(p.x / TAMANHO_CHUNK), Math.floor(p.z / TAMANHO_CHUNK)];
      for (let a = 0; a < 9; a++) {
        const cx = c[0] + (a % 3) - 1, cz = c[1] + Math.floor(a / 3) - 1, l = doChunk(cx, cz, s);
        for (let z = 0; z < TAMANHO_CHUNK; z++) for (let x = 0; x < TAMANHO_CHUNK; x++) if (biomaDaCelula(cx * TAMANHO_CHUNK + x, cz * TAMANHO_CHUNK + z, s) === 'pantano' && terraNua(cx * TAMANHO_CHUNK + x + 0.5, cz * TAMANHO_CHUNK + z + 0.5, s) > 0.9) nua++;
        if (l) for (const q of pecas(l)) if (q.meio > 0) expect(biomaDaCelula(Math.floor(q.x), Math.floor(q.z), s)).not.toBe('pantano');
      }
    }
    expect(nua).toBeGreaterThan(10);
  });

  it.each(SEMENTES)('fica na terra, sobre o chão e fora da água, nos três portes e em graveto: semente %i', (s) => {
    const n = { firme: 0, pequena: 0, graveto: 0, cascalho: 0 };
    for (const { cx, cz, l } of lotes.get(s)!) for (const p of pecas(l)) {
      if (p.meio === 0) continue;
      expect(Math.floor(p.x / TAMANHO_CHUNK)).toBe(cx);
      expect(Math.floor(p.z / TAMANHO_CHUNK)).toBe(cz);
      expect(terraNua(p.x, p.z, s)).toBeGreaterThan(0.29);
      expect(aguaComBordaEm(p.x, p.z, s).borda).toBeLessThan(0);
      expect(Math.abs(p.y - alturaJogoEm(p.x, p.z, s))).toBeLessThan(0.1);
      expect(p.fofa).toBeCloseTo(terraFofa(Math.floor(p.x) + 0.5, Math.floor(p.z) + 0.5, s), 5);
      if (p.oque === PEDRA_FIRME) { n.firme++; expect(p.larg).toBeGreaterThan(0.14); } else if (p.oque === GRAVETO) { n.graveto++; expect(p.meio).toBeGreaterThan(p.larg * 5); } else {
        expect(p.oque).toBe(PEDRA_SOLTA);
        // Nenhuma pedra que rola é do tamanho da que fica.
        expect(p.larg).toBeLessThan(0.11);
        n[p.larg < 0.048 ? 'cascalho' : 'pequena']++;
      }
    }
    // A firme é uma ou outra.
    expect(Math.min(n.firme * 2, n.pequena / 5, n.graveto / 5), JSON.stringify(n)).toBeGreaterThan(1);
    expect(n.cascalho).toBeGreaterThan(n.pequena * 2);
  });

  it('cada graveto tem a vaga da outra metade, e nenhuma outra peça tem tamanho zero', () => {
    for (const s of SEMENTES) for (const { l } of lotes.get(s)!) {
      const [de, n] = l.gravetos;
      pecas(l).forEach((p, i) => {
        const vaga = i >= de + n && i < de + 2 * n;
        expect(p.meio === 0).toBe(vaga);
        expect(p.oque === GRAVETO).toBe(i >= de && i < de + 2 * n);
        if (vaga) expect([p.tom, p.fofa]).toEqual([l.dados[(i - n) * 3 + 1], l.dados[(i - n) * 3 + 2]]);
      });
    }
  });

  it('o lote da grama leva as mesmas peças com o chunk sozinho ou com o vizinho, e dois chunks não repetem nenhuma', () => {
    for (const s of SEMENTES.slice(0, 2)) {
      const { cx, cz } = lotes.get(s)![0], so = gramaDosChunks([[cx, cz]], s)[0].lote.terra!, [a, b] = gramaDosChunks([[cx, cz], [cx + 1, cz]], s);
      const par = a.cx === cx ? a : b, outro = a.cx === cx ? b : a;
      expect(par.lote.terra!.dados).toEqual(so.dados);
      expect(Math.max(...so.matrizes.map((v, i) => Math.abs(v - par.lote.terra!.matrizes[i])))).toBeLessThan(1e-3);
      const onde = new Set(pecas(so).filter((p) => p.meio).map((p) => `${p.x},${p.z}`));
      if (outro.lote.terra) for (const p of pecas(outro.lote.terra)) expect(onde.has(`${p.x},${p.z}`)).toBe(false);
    }
  });

  it('a mata tem mais graveto, e o campo mais cascalho', () => {
    const conta = { mata: { g: 0, c: 0 }, campo: { g: 0, c: 0 } };
    for (const s of SEMENTES) for (const { l } of lotes.get(s)!) for (const p of pecas(l)) {
      if (!p.meio || (p.fofa > 0.3 && p.fofa < 0.5)) continue;
      const q = conta[p.fofa >= 0.5 ? 'mata' : 'campo'];
      if (p.oque === GRAVETO) q.g++; else if (p.larg < 0.048) q.c++;
    }
    expect(Math.min(conta.mata.c, conta.campo.c)).toBeGreaterThan(50);
    expect(conta.mata.g / conta.mata.c).toBeGreaterThan(2 * (conta.campo.g / conta.campo.c));
  });
});

describe('a terra nua', () => {
  it('é contínua de um lado ao outro, e longe dela a grama não muda', () => {
    for (const s of SEMENTES) {
      const { cx, cz } = lotes.get(s)![0], x0 = cx * TAMANHO_CHUNK, z0 = cz * TAMANHO_CHUNK, passo = 0.002;
      let salto = 0, longe = 0, terra = 0;
      for (let z = z0; z < z0 + 16; z += 2.9) for (let x = x0 - 8; x < x0 + 24; x += passo) {
        const t = terraNua(x, z, s);
        salto = Math.max(salto, Math.abs(terraNua(x + passo, z, s) - t), Math.abs(baixaNaMargem(x + passo, z, s) - baixaNaMargem(x, z, s)));
        if (t > 0.9) terra++;
        if (!pertoDaTerra(x, z, s)) { longe++; expect(t).toBe(0); expect(baixaNaMargem(x, z, s)).toBe(1); }
      }
      expect(salto, `semente ${s}`).toBeLessThan(0.05);
      // Onde se diz que não há terra por perto não há mesmo: a grama não muda de altura de uma vez.
      for (let z = z0 - 16; z < z0 + 32; z += 0.31) for (let x = x0 - 16; x < x0 + 32; x += 0.31) if (!pertoDaTerra(x, z, s)) expect(terraDaTrilha(x, z, s), `${s}: ${x}, ${z}`).toBeLessThan(0.06);
      expect(Math.min(longe, terra), `semente ${s}`).toBeGreaterThan(50);
    }
  });
});
