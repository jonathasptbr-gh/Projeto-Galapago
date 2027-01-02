/** O que há na terra nua e no capim sob as árvores: a regra do lote em várias sementes, na trilha da mata e na clareira do campo. */
import { describe, expect, it } from 'vitest';
import { deUmaVez } from '../src/sim/aos_poucos';
import { alturaJogoEm } from '../src/sim/mapa/altura_jogo';
import { TAMANHO_CHUNK } from '../src/sim/mapa/campo';
import { biomaDaCelula } from '../src/sim/mapa/habitat';
import { candidatoDoBioma } from '../src/sim/mapa/lugares_bioma';
import { terraDaTrilha } from '../src/sim/mapa/mata_zonas';
import { aguaComBordaEm } from '../src/sim/mapa/relevo';
import { baixaNaMargem, pertoDaTerra, terraFofa, terraNua } from '../src/sim/mapa/terra_nua';
import { raioDaCopa } from '../src/sim/mapa/folhas_chao';
import { DADOS_DA_PECA, GALHO_NO_CAPIM, GRAVETO, GRAVETO_PRESO, PEDRA_FIRME, PEDRA_SOLTA, presaAoChao, terraDoChunkAosPoucos, type LoteTerra } from '../src/sim/mapa/terra_solta';
import { gramaDosChunks } from '../src/sim/mapa/grama_chunk';
import { DENSIDADE_ARVORES_JOGO } from '../src/sim/mapa/preparo';
import { gerarRegiao } from '../src/sim/mapa/regiao';
import type { ArvoreMapa } from '../src/sim/mapa/vegetacao';
import { arvoresNaArea } from './apoio/de_uma_vez';
import { lugarDaMata } from './apoio/lugares_mata_zonas';

const SEMENTES = [42, 7, 1234, 2026];
const LADO = TAMANHO_CHUNK;
const arvoresDe = (cx: number, cz: number, s: number): ArvoreMapa[] =>
  arvoresNaArea(gerarRegiao((cx - 1) * LADO, (cz - 1) * LADO, 3 * LADO, 3 * LADO, s), s, DENSIDADE_ARVORES_JOGO, { x0: cx * LADO, z0: cz * LADO, largura: LADO, altura: LADO }, 10);
const doChunk = (cx: number, cz: number, s: number, arvores = arvoresDe(cx, cz, s)): LoteTerra | null => deUmaVez(terraDoChunkAosPoucos(cx, cz, s, null, () => true, [], undefined, arvores));
const FLORA = { vegetacao: { arvores: [], pois: [] }, densidadeSub: 0, densidadeArvores: DENSIDADE_ARVORES_JOGO };
const pecas = (l: LoteTerra) => Array.from({ length: l.dados.length / DADOS_DA_PECA }, (_, i) => {
  const m = l.matrizes.subarray(i * 16, i * 16 + 16);
  return { i, x: m[12], y: m[13], z: m[14], eixo: [m[0], m[1], m[2]], meio: Math.hypot(m[0], m[1], m[2]), alto: Math.hypot(m[4], m[5], m[6]), larg: Math.hypot(m[8], m[9], m[10]), oque: l.dados[i * 3], tom: l.dados[i * 3 + 1], fofa: l.dados[i * 3 + 2] };
});
/** Chunks com terra: os da trilha da mata e os primeiros do campo que têm clareira. */
interface DoChunk { cx: number; cz: number; l: LoteTerra; arvores: ArvoreMapa[] }
const lotesDe = (s: number): DoChunk[] => {
  const p = lugarDaMata('trilha', s, { x: 0, z: 0 })!, c = [Math.floor(p.x / TAMANHO_CHUNK), Math.floor(p.z / TAMANHO_CHUNK)], out: DoChunk[] = [];
  const por = (cx: number, cz: number): void => { const arvores = arvoresDe(cx, cz, s), l = doChunk(cx, cz, s, arvores); if (l) out.push({ cx, cz, l, arvores }); };
  for (let a = 0; a < 4; a++) por(c[0] + (a % 2), c[1] + (a >> 1));
  for (let a = 0; a < 20 && out.length < 9; a++) por((a % 5) - 2, Math.floor(a / 5) - 2);
  return out;
};
const lotes = new Map(SEMENTES.map((s) => [s, lotesDe(s)]));
/** As peças de verdade (sem as vagas) dos lotes de todas as sementes. */
const todas = SEMENTES.flatMap((s) => lotes.get(s)!.flatMap(({ l, arvores }) => pecas(l).filter((p) => p.meio > 0).map((p) => ({ ...p, s, arvores }))));
const daTerra = todas.filter((p) => p.oque < GALHO_NO_CAPIM), noCapim = todas.filter((p) => p.oque >= GALHO_NO_CAPIM);
const pedra = (p: { oque: number }): boolean => p.oque === PEDRA_FIRME || p.oque === PEDRA_SOLTA, graveto = (p: { oque: number }): boolean => p.oque === GRAVETO || p.oque === GRAVETO_PRESO;
/** A distância à copa mais perto, em raios dela. */
const daCopa = (x: number, z: number, arvores: readonly ArvoreMapa[]): number => Math.min(Infinity, ...arvores.map((a) => Math.hypot(a.x - x, a.z - z) / raioDaCopa(a)));
/** Pontos de terra inteira dos lotes, um a cada `PASSO` u: a área e a distância à copa. */
const PASSO = 0.5;
const chao = SEMENTES.flatMap((s) => lotes.get(s)!.flatMap(({ cx, cz, arvores }) => Array.from({ length: (LADO / PASSO) ** 2 }, (_, i) => ({ s, x: cx * LADO + ((i % (LADO / PASSO)) + 0.5) * PASSO, z: cz * LADO + (Math.floor(i / (LADO / PASSO)) + 0.5) * PASSO, arvores }))))
  .filter((p) => terraNua(p.x, p.z, p.s) > 0.5 && aguaComBordaEm(p.x, p.z, p.s).borda < -1 && biomaDaCelula(Math.floor(p.x), Math.floor(p.z), p.s) !== 'pantano').map((p) => ({ ...p, d: daCopa(p.x, p.z, p.arvores) }));
const area = (serve: (p: (typeof chao)[number]) => boolean = () => true): number => chao.filter(serve).length * PASSO * PASSO;

describe('o que está solto na terra nua', () => {
  it('a trilha do pântano é lama: ali não há peça', () => {
    let nua = 0;
    for (const s of SEMENTES) {
      const p = candidatoDoBioma('pantano', s, { x: 0, z: 0 })!, c = [Math.floor(p.x / TAMANHO_CHUNK), Math.floor(p.z / TAMANHO_CHUNK)];
      for (let a = 0; a < 9; a++) {
        const cx = c[0] + (a % 3) - 1, cz = c[1] + Math.floor(a / 3) - 1, l = doChunk(cx, cz, s, []);
        for (let z = 0; z < TAMANHO_CHUNK; z++) for (let x = 0; x < TAMANHO_CHUNK; x++) if (biomaDaCelula(cx * TAMANHO_CHUNK + x, cz * TAMANHO_CHUNK + z, s) === 'pantano' && terraNua(cx * TAMANHO_CHUNK + x + 0.5, cz * TAMANHO_CHUNK + z + 0.5, s) > 0.9) nua++;
        if (l) for (const q of pecas(l)) if (q.meio > 0) expect(biomaDaCelula(Math.floor(q.x), Math.floor(q.z), s)).not.toBe('pantano');
      }
    }
    expect(nua).toBeGreaterThan(10);
  });

  it.each(SEMENTES)('fica sobre o chão e fora da água; a presa é cortada por ele, e a solta, pousada: semente %i', (s) => {
    const n = { presa: 0, solta: 0, capim: 0 };
    for (const { cx, cz, l } of lotes.get(s)!) for (const p of pecas(l)) {
      if (p.meio === 0) continue;
      expect([Math.floor(p.x / LADO), Math.floor(p.z / LADO)]).toEqual([cx, cz]);
      expect(aguaComBordaEm(p.x, p.z, s).borda).toBeLessThan(0);
      expect(p.fofa).toBeCloseTo(terraFofa(Math.floor(p.x) + 0.5, Math.floor(p.z) + 0.5, s), 5);
      const sobre = (p.y - alturaJogoEm(p.x, p.z, s)) / p.alto;
      if (p.oque >= GALHO_NO_CAPIM) { n.capim++; expect(terraNua(p.x, p.z, s)).toBeLessThan(0.5); continue; }
      expect(terraNua(p.x, p.z, s)).toBeGreaterThan(graveto(p) ? 0.11 : 0.29);
      // O centro da presa está abaixo do chão, e o topo dela, acima.
      if (presaAoChao(p.oque)) { n.presa++; expect(sobre).toBeLessThan(0); expect(sobre).toBeGreaterThan(-0.7); } else { n.solta++; expect(sobre).toBeGreaterThan(0.2); expect(p.larg).toBeLessThan(0.11); }
    }
    expect(Math.min(n.presa, n.solta), JSON.stringify(n)).toBeGreaterThan(8);
  });

  it('a maioria está presa: das pequenas, perto de uma em cada quatro está solta', () => {
    for (const qual of [pedra, graveto]) {
      const p = daTerra.filter((q) => qual(q) && q.larg < 0.13), soltas = p.filter((q) => !presaAoChao(q.oque)).length / p.length;
      expect(p.length).toBeGreaterThan(40);
      expect(soltas).toBeGreaterThan(0.15);
      expect(soltas).toBeLessThan(0.36);
    }
  });

  it('o graveto cai das árvores: a terra longe de toda copa só tem um ou outro', () => {
    const por = (serve: (d: number) => boolean): number => daTerra.filter((p) => graveto(p) && terraNua(p.x, p.z, p.s) > 0.5 && serve(daCopa(p.x, p.z, p.arvores))).length / area((p) => serve(p.d));
    const sob = por((d) => d < 0.9), fora = por((d) => d > 1.6);
    expect(sob).toBeGreaterThan(0.12);
    expect(sob).toBeLessThan(0.6);
    expect(fora).toBeLessThan(0.05);
    // Sem árvore nenhuma, quase nada.
    for (const s of SEMENTES) expect(pecas(doChunk(lotes.get(s)![0].cx, lotes.get(s)![0].cz, s, [])!).filter((p) => p.meio && graveto(p)).length).toBeLessThan(5);
  });

  it('o chão de terra se lê primeiro: a pedra é pouca, em grupinhos com chão limpo entre eles, e mais na borda que no meio', () => {
    const p = daTerra.filter((q) => pedra(q) && terraNua(q.x, q.z, q.s) > 0.5), casas = new Map<string, number>();
    for (const q of p) { const k = `${q.s},${Math.floor(q.x / PASSO)},${Math.floor(q.z / PASSO)}`; casas.set(k, (casas.get(k) ?? 0) + 1); }
    const media = p.length / area();
    expect(media).toBeGreaterThan(0.8);
    expect(media).toBeLessThan(3);
    // Espalhadas por igual, só exp(-média) das casas ficariam limpas.
    const limpas = 1 - casas.size / (area() / PASSO ** 2);
    expect(limpas).toBeGreaterThan(0.65);
    expect(1 - limpas).toBeLessThan(0.85 * (1 - Math.exp(-media * PASSO * PASSO)));
    const noMeio = ({ x, z, s }: { x: number; z: number; s: number }): boolean => [[0.5, 0], [-0.5, 0], [0, 0.5], [0, -0.5]].every(([a, b]) => terraNua(x + a, z + b, s) > 0.95);
    expect(area(noMeio)).toBeGreaterThan(30);
    expect(p.filter(noMeio).length / area(noMeio)).toBeLessThan(0.6 * (p.filter((q) => !noMeio(q)).length / area((q) => !noMeio(q))));
  });

  it('há galho pousado no capim, só perto de árvore, acima do chão e fora da terra nua', () => {
    expect(noCapim.length).toBeGreaterThan(30);
    for (const p of noCapim) {
      expect(daCopa(p.x, p.z, p.arvores)).toBeLessThan(1.5);
      const sobre = p.y - alturaJogoEm(p.x, p.z, p.s);
      expect(sobre).toBeGreaterThan(0.05);
      expect(sobre).toBeLessThan(0.2);
      // Nenhuma ponta fura o chão nem sai do capim para o ar: ele pende menos do que está alto.
      for (const lado of [-1, 1]) {
        const ponta = p.y + lado * p.eixo[1] - alturaJogoEm(p.x + lado * p.eixo[0], p.z + lado * p.eixo[2], p.s);
        expect(ponta).toBeGreaterThan(-0.03);
        expect(ponta).toBeLessThan(0.32);
      }
      for (const [a, b] of [[0.6, 0], [-0.6, 0], [0, 0.6], [0, -0.6]]) expect(terraNua(p.x + a, p.z + b, p.s)).toBe(0);
    }
  });

  it('a árvore maior solta mais: com a copa pela metade caem menos por u²', () => {
    const quantos = (k: number): number => {
      let n = 0, a = 0;
      for (const s of SEMENTES) for (const { cx, cz, arvores } of lotes.get(s)!) {
        const menores = arvores.map((q) => ({ ...q, raio: q.raio * k })), l = doChunk(cx, cz, s, menores), sob = (x: number, z: number): boolean => daCopa(x, z, menores) < 0.7;
        if (l) n += pecas(l).filter((p) => p.oque >= GALHO_NO_CAPIM && sob(p.x, p.z)).length;
        for (let i = 0; i < LADO * LADO; i++) if (sob(cx * LADO + (i % LADO) + 0.5, cz * LADO + Math.floor(i / LADO) + 0.5)) a++;
      }
      return n / a;
    };
    const cheia = quantos(1), metade = quantos(0.5);
    expect(cheia).toBeGreaterThan(1.3 * metade);
  });

  it('há pedra maior, pouca, e sempre presa', () => {
    const maiores = daTerra.filter((p) => pedra(p) && p.larg > 0.145);
    expect(maiores.length).toBeGreaterThan(5);
    expect(maiores.length).toBeLessThan(0.1 * daTerra.length);
    for (const p of maiores) expect(p.oque).toBe(PEDRA_FIRME);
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
      const { cx, cz } = lotes.get(s)![0], so = gramaDosChunks([[cx, cz]], s, undefined, undefined, undefined, FLORA)[0].lote.terra!, [a, b] = gramaDosChunks([[cx, cz], [cx + 1, cz]], s, undefined, undefined, undefined, FLORA);
      const par = a.cx === cx ? a : b, outro = a.cx === cx ? b : a;
      expect(par.lote.terra!.dados).toEqual(so.dados);
      expect(Math.max(...so.matrizes.map((v, i) => Math.abs(v - par.lote.terra!.matrizes[i])))).toBeLessThan(1e-3);
      expect(pecas(so).filter((p) => p.oque > PEDRA_SOLTA).length).toBeGreaterThan(5);
      const onde = new Set(pecas(so).filter((p) => p.meio).map((p) => `${p.x},${p.z}`));
      if (outro.lote.terra) for (const p of pecas(outro.lote.terra)) expect(onde.has(`${p.x},${p.z}`)).toBe(false);
    }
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
