/**
 * RT8b: a parede do barranco tem volume em qualquer semente — a casca sai da
 * parede sem fresta na divisa dos chunks e sem borda solta, e as peças nascem
 * presas à terra, sem barrar a criatura.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { VARIANTES_BARRANCO, malhaDoBarranco, type PecaBarranco } from '../src/sim/barranco_malha';
import { colisoresDaFlora } from '../src/sim/contato';
import { planejarFlora } from '../src/sim/flora_plano';
import { alturaJogoEm } from '../src/sim/mapa/altura_jogo';
import { PAREDE_DA_CASCA, SAI_MAX, cascaDoBarranco, estenderACasca, type CascaBarranco } from '../src/sim/mapa/casca_barranco';
import type { EdicaoRelevo } from '../src/sim/mapa/edicao_relevo';
import { lugarDoRelevo } from '../src/sim/mapa/lugares_relevo';
import { margemDoCampo } from '../src/sim/mapa/margem_chunk';
import { SERRA_DO_CLIMA, elevacao } from '../src/sim/mapa/campo';
import { aguaComBordaEm } from '../src/sim/mapa/relevo';
import { MONTANHA, primeiraMontanha } from '../src/sim/mapa/montanha';
import { pecasDosBarrancos, type PecaDoBarranco } from '../src/sim/mapa/pecas_barranco';
import { DENSIDADE_SUB_BOSQUE_JOGO, prepararJanela } from '../src/sim/mapa/preparo';
import { gerarChunkRelevo, type ChunkRelevo } from '../src/sim/mapa/relevo_chunk';
import { RELEVO_NOVO } from '../src/sim/mapa/relevo_opcao';
import type { V3 } from '../src/sim/v3';
import { floraDoJogo } from './apoio/flora';

const SEMENTES = [42, 20261130, 7, 1, 2, 3];
const N = 32;
const PECA = /^(Raizes_grossas|Blocos_de_terra|Torroes|Capins_da_borda)_/;

const lugares = (s: number): { x: number; z: number }[] => (['barranco', 'ravina'] as const).map((f) => lugarDoRelevo(f, s, { x: 0, z: 0 })!);
const cascaDe = (cx: number, cz: number, s: number, selos: EdicaoRelevo[] = []): { c: ChunkRelevo; k: CascaBarranco | null } => {
  const c = gerarChunkRelevo(cx, cz, s, { edicoes: selos });
  return { c, k: cascaDoBarranco(c, margemDoCampo(c)) };
};
/** Onde cada vértice da casca nasce no plano do chão, antes de sair da parede: `x`, `y` e `z` do terreno. */
function raizes(c: ChunkRelevo, k: CascaBarranco): Float32Array {
  const pos = new Float32Array((N + 1) ** 2 * 3);
  for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) {
    const [ox, oz] = c.campo.origem, x = ox + i / 2, z = oz + j / 2;
    pos.set([x, alturaJogoEm(x, z, c.semente), z], (j * (N + 1) + i) * 3);
  }
  return estenderACasca(pos, 3, k).slice(pos.length);
}

beforeEach(() => { RELEVO_NOVO.ligada = true; });
afterEach(() => { RELEVO_NOVO.ligada = MONTANHA.ligada = false; });

describe('RT8b: a casca do barranco', () => {
  it.each(SEMENTES)('semente %i: sai da parede, nunca longe demais, e some sob o chão onde a parede acaba', (s) => {
    let saem = 0, parede = 0;
    for (const p of lugares(s)) for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) {
      const { c, k } = cascaDe(Math.floor(p.x / 16) + i, Math.floor(p.z / 16) + j, s);
      if (!k) continue;
      const chao = raizes(c, k);
      for (let v = 0; v < k.pos.length / 3; v++) {
        const longe = Math.hypot(k.pos[v * 3] - chao[v * 3], k.pos[v * 3 + 1] - chao[v * 3 + 1], k.pos[v * 3 + 2] - chao[v * 3 + 2]), forca = k.parede[v * 2];
        expect(longe).toBeLessThanOrEqual(SAI_MAX + 0.1);
        if (forca === 0) expect(k.pos[v * 3 + 1]).toBeLessThan(chao[v * 3 + 1]);
        else if (forca > 0.99) { parede++; if (longe > 0.25) saem++; }
        expect(k.pos[v * 3 + 1]).not.toBeNaN();
      }
      expect(Math.max(...k.indices)).toBeLessThan(k.pos.length / 3);
      expect(k.pos.length / 3 + (N + 1) ** 2).toBeLessThan(65536);
    }
    expect(parede).toBeGreaterThan(300);
    // Volume de verdade: um bom pedaço da parede sai mais de um palmo.
    expect(saem / parede).toBeGreaterThan(0.3);
  });

  it.each(SEMENTES)('semente %i: na divisa, os dois chunks fazem a mesma borda', (s) => {
    let iguais = 0, meios = 0;
    for (const p of lugares(s)) {
      const cx = Math.floor(p.x / 16), cz = Math.floor(p.z / 16);
      for (let q = -1; q < 2; q++) for (const deLado of [true, false]) for (const passo of [0, 1]) {
        // Os vértices da borda, pelo lugar deles no chão.
        const borda = (outro: boolean): Map<string, number[]> => {
          const { c, k } = deLado ? cascaDe(cx + passo - (outro ? 0 : 1), cz + q, s) : cascaDe(cx + q, cz + passo - (outro ? 0 : 1), s);
          const out = new Map<string, number[]>();
          if (!k) return out;
          const chao = raizes(c, k), linha = (deLado ? cx : cz) * 16 + passo * 16, eixo = deLado ? 0 : 2;
          for (let v = 0; v < k.pos.length / 3; v++) if (Math.abs(chao[v * 3 + eixo] - linha) < 1e-4) out.set(`${chao[v * 3].toFixed(3)},${chao[v * 3 + 2].toFixed(3)}`, [...k.pos.slice(v * 3, v * 3 + 3), k.parede[v * 2]]);
          return out;
        };
        const a = borda(false), b = borda(true);
        for (const [onde, va] of a) {
          const vb = b.get(onde);
          if (!vb) {
            // De um lado só: a borda enterrada, ou o ponto a mais do lado fino, que fica na reta dos dois vizinhos dele.
            if (va[3] === 0) continue;
            const [x, z] = onde.split(',').map(Number), viz = [-1, 1].map((e) => a.get(`${(x + (deLado ? 0 : e / 16)).toFixed(3)},${(z + (deLado ? e / 16 : 0)).toFixed(3)}`) ?? va);
            for (let e = 0; e < 3; e++) expect((viz[0][e] + viz[1][e]) / 2, onde).toBeCloseTo(va[e], 3);
            meios++;
            continue;
          }
          iguais++;
          for (let e = 0; e < 3; e++) expect(vb[e], onde).toBeCloseTo(va[e], 3);
        }
      }
    }
    expect(iguais).toBeGreaterThan(10);
    expect(meios).toBeLessThan(iguais * 1.5);
  });

  it('não há casca no chão manso, no buraco da cratera, na montanha nem com o relevo de sempre', () => {
    for (const s of SEMENTES.slice(0, 3)) {
      const p = lugares(s)[0], cx = Math.floor(p.x / 16), cz = Math.floor(p.z / 16);
      const chunks = [-1, 0, 1].flatMap((j) => [-1, 0, 1].map((i) => [cx + i, cz + j] as const)), com = chunks.find(([a, b]) => cascaDe(a, b, s).k)!;
      const { c, k } = cascaDe(...com, s), d = 0.5;
      for (let v = 0; v < k!.de.length / 3; v++) if (k!.parede[v * 2] > 0) {
        // Algum canto do triângulo dele é mesmo de parede.
        const g = [0, 1, 2].map((q) => {
          const n = k!.de[v * 3 + q], x = c.campo.origem[0] + (n % (N + 1)) / 2, z = c.campo.origem[1] + Math.floor(n / (N + 1)) / 2, h = (a: number, b: number): number => alturaJogoEm(x + a, z + b, s);
          return Math.hypot(h(d, 0) - h(-d, 0), h(0, d) - h(0, -d)) / (2 * d);
        });
        expect(Math.max(...g)).toBeGreaterThan(PAREDE_DA_CASCA[0] - 0.02);
      }
      const chao = raizes(c, k!), forca = k!.parede.filter((_, i) => i % 2 === 0), forte = forca.indexOf(Math.max(...forca));
      const selo = { x: chao[forte * 3], z: chao[forte * 3 + 2], raio: 3, altura: -0.8 }, depois = cascaDe(...com, s, [selo]);
      if (depois.k) {
        const novo = raizes(depois.c, depois.k);
        for (let v = 0; v < novo.length / 3; v++) if (Math.hypot(novo[v * 3] - selo.x, novo[v * 3 + 2] - selo.z) < 2) expect(depois.k.parede[v * 2]).toBe(0);
      }
      RELEVO_NOVO.ligada = false;
      expect(cascaDoBarranco(c, null)).toBeNull();
      RELEVO_NOVO.ligada = true;
    }
    MONTANHA.ligada = true;
    const m = primeiraMontanha(42)!;
    for (let j = -2; j < 3; j++) for (let i = -2; i < 3; i++) expect(cascaDe(Math.floor(m.x / 16) + i, Math.floor(m.z / 16) + j, 42).k).toBeNull();
  });
});

/** A malha da peça no mundo: escala, giro e a inclinação (o +Y pende para `inclina`), como a flora a põe. */
function noMundo(p: PecaDoBarranco, variante: number, chao: (x: number, z: number) => number): V3[] {
  const { v } = malhaDoBarranco(p.peca as PecaBarranco, variante), y0 = chao(p.x, p.z) + p.sobe, out: V3[] = [];
  const cg = Math.cos(p.giro), sg = Math.sin(p.giro), ex = -p.dx, ez = -p.dz, ct = Math.cos(p.tomba), st = Math.sin(p.tomba);
  for (let i = 0; i < v.length; i += 3) {
    const [a, b, c] = [v[i], v[i + 1], v[i + 2]].map((n) => n * p.escala), x = a * cg + c * sg, z = c * cg - a * sg;
    const ao = x * ex + z * ez, novo = ao * ct + b * st;
    out.push([p.x + x + (novo - ao) * ex, y0 + b * ct - ao * st, p.z + z + (novo - ao) * ez]);
  }
  return out;
}

describe('RT8b: as peças do barranco', () => {
  const area = (s: number, p: { x: number; z: number }): [number, number, number, number, number] => [Math.floor(p.x) - 12, Math.floor(p.z) - 12, Math.floor(p.x) + 12, Math.floor(p.z) + 12, s];

  it.each(SEMENTES)('semente %i: nascem na parede, na borda e no pé, presas à terra, e iguais em qualquer janela', (s) => {
    const chao = (x: number, z: number): number => alturaJogoEm(x, z, s), contas: Record<string, number> = {};
    for (const p of lugares(s)) {
      const [x0, z0, x1, z1] = area(s, p), todas = pecasDosBarrancos(x0, z0, x1, z1, s, chao, () => true);
      const partes = [...pecasDosBarrancos(x0, z0, x0 + 9, z1, s, chao, () => true), ...pecasDosBarrancos(x0 + 9, z0, x1, z1, s, chao, () => true)];
      const ordem = (l: PecaDoBarranco[]): string[] => l.map((q) => JSON.stringify(q)).sort();
      expect(ordem(partes)).toEqual(ordem(todas));
      for (const q of todas) {
        contas[q.peca] = (contas[q.peca] ?? 0) + 1;
        if (q.peca === 'pedra') {
          // O centro da pedra fica rente ao chão: metade dela está na terra.
          expect(chao(q.x, q.z) + q.sobe - q.escala * 0.8).toBeLessThan(chao(q.x, q.z));
          continue;
        }
        for (let k = 0; k < VARIANTES_BARRANCO; k++) {
          const pts = noMundo(q, k, chao), fundo = Math.max(...pts.map(([x, y, z]) => chao(x, z) - y)), fora = Math.max(...pts.map(([x, y, z]) => y - chao(x, z)));
          if (q.peca === 'raiz') {
            // As duas pontas entram na terra: a de cima e a de baixo.
            const alto = Math.max(...pts.map((v) => v[1])), baixo = pts.reduce((m, v) => (v[1] < m[1] ? v : m));
            expect(baixo[1] - chao(baixo[0], baixo[2]), `raiz no ar em ${q.x},${q.z}`).toBeLessThan(0.15);
            expect(alto - chao(q.x, q.z), `raiz alta em ${q.x},${q.z}`).toBeLessThan(0.45 * q.escala + 0.1);
          }
          expect(fundo, `${q.peca} solta em ${q.x},${q.z}`).toBeGreaterThan(0.01);
          expect(fora, `${q.peca} enterrada em ${q.x},${q.z}`).toBeGreaterThan(0.03);
        }
      }
    }
    for (const peca of ['raiz', 'bloco', 'torrao', 'capim']) expect(contas[peca] ?? 0, peca).toBeGreaterThan(0);
  });

  it('na serra a parede é de rocha: muita pedra, e nem terra, nem raiz, nem capim', () => {
    let serra = 0;
    for (const s of SEMENTES) {
      const chao = (x: number, z: number): number => alturaJogoEm(x, z, s);
      for (let j = -6; j < 6; j++) for (let i = -6; i < 6; i++) {
        const x = i * 48, z = j * 48;
        if (elevacao(x, z, s) < SERRA_DO_CLIMA[0] + 0.03) continue;
        for (const q of pecasDosBarrancos(x - 8, z - 8, x + 8, z + 8, s, chao, () => true)) {
          if (elevacao(q.x, q.z, s) < SERRA_DO_CLIMA[0] + 0.01) continue;
          expect(q.peca).toBe('pedra');
          serra++;
        }
      }
    }
    expect(serra).toBeGreaterThan(30);
  });

  it('nem a casca nem as peças entram na água', () => {
    let naBeira = 0;
    for (const s of SEMENTES.slice(0, 4)) {
      const p = lugares(s)[1], cx = Math.floor(p.x / 16), cz = Math.floor(p.z / 16), chao = (x: number, z: number): number => alturaJogoEm(x, z, s);
      const { mapa, vegetacao } = prepararJanela((cx - 2) * 16, (cz - 2) * 16, s, [], []);
      const itens = planejarFlora(mapa, vegetacao, floraDoJogo(), { densidadeSubBosque: DENSIDADE_SUB_BOSQUE_JOGO, alturaChao: chao }).itens;
      for (const i of itens) if (PECA.test(i.malha)) expect(aguaComBordaEm(i.x, i.z, s).borda).toBeLessThanOrEqual(-0.1);
      // A linha d'água posta no meio do chunk da parede: dentro dela a casca some.
      const { c, k: seca } = [-1, 0, 1].map((i) => cascaDe(cx + i, cz, s)).find((q) => q.k)!, meio = (seca!.pos[0] + seca!.pos[seca!.pos.length - 3]) / 2;
      const m = Float32Array.from({ length: (N + 1) ** 2 }, (_, v) => c.campo.origem[0] + (v % (N + 1)) / 2 - meio), k = cascaDoBarranco(c, m);
      for (let v = 0; v < (k?.pos.length ?? 0) / 3; v++) if (Math.min(...[0, 1, 2].map((q) => m[k!.de[v * 3 + q]])) > 0.05) expect(k!.parede[v * 2]).toBe(0);
      naBeira += seca!.indices.length - (k?.indices.length ?? 0);
    }
    expect(naBeira).toBeGreaterThan(0);
  });

  it('mais raiz na mata que no campo, e nenhuma com o relevo de sempre', () => {
    let mata = 0, campo = 0;
    for (const s of SEMENTES) for (const p of lugares(s)) {
      const chao = (x: number, z: number): number => alturaJogoEm(x, z, s), a = area(s, p);
      mata += pecasDosBarrancos(...a, chao, () => true).filter((q) => q.peca === 'raiz').length;
      campo += pecasDosBarrancos(...a, chao, () => false).filter((q) => q.peca === 'raiz').length;
      RELEVO_NOVO.ligada = false;
      expect(pecasDosBarrancos(...a, chao, () => true)).toEqual([]);
      RELEVO_NOVO.ligada = true;
    }
    expect(mata).toBeGreaterThan(campo * 1.4);
  });

  it('na janela pronta as peças estão lá, sem colisor, fora da cratera, e o Worker manda a mesma casca', () => {
    const s = 7, p = lugares(s)[0], cx = Math.floor(p.x / 16), cz = Math.floor(p.z / 16), chao = (x: number, z: number): number => alturaJogoEm(x, z, s);
    const dados = prepararJanela((cx - 2) * 16, (cz - 2) * 16, s, [[cx, cz], [cx, cz - 1], [cx - 1, cz]], [], undefined, { semGrama: true }), pega = (crateras: { x: number; z: number; raio: number; altura: number }[] = []) =>
      planejarFlora(dados.mapa, dados.vegetacao, floraDoJogo(), { densidadeSubBosque: DENSIDADE_SUB_BOSQUE_JOGO, alturaChao: chao, crateras }).itens.filter((i) => PECA.test(i.malha));
    const itens = pega();
    expect(itens.length).toBeGreaterThan(15);
    expect(itens.every((i) => i.solta)).toBe(true);
    expect(colisoresDaFlora(itens)).toHaveLength(0);
    const selo = { x: itens[0].x, z: itens[0].z, raio: 3, altura: -0.8 };
    expect(pega([selo]).filter((i) => Math.hypot(i.x - selo.x, i.z - selo.z) < 3)).toEqual([]);
    let comCasca = 0;
    for (const m of dados.margens ?? []) {
      const c = gerarChunkRelevo(m.cx, m.cz, s), k = cascaDoBarranco(c, margemDoCampo(c));
      expect(m.casca).toEqual(k);
      if (k) comCasca++;
    }
    expect(comCasca).toBeGreaterThan(0);
  });
});
