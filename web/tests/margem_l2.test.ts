import { describe, expect, it } from 'vitest';
import {
  AGRIAO_BOIA,
  ALCANCE_DESENHO,
  BOIA_RAIO_MAX,
  BOIA_RAIO_MIN,
  CARTAO_AGRIAO,
  CARTAO_FOLHAS,
  CARTAO_JUNCO,
  CARTAO_NENUFAR,
  CARTAO_NENUFAR_FLOR,
  MOLHO_RAIO_JUNCO,
  MOLHO_RAIO_JUNCO_TERRA,
  cartaoPlano,
  cartoesDaBeira,
  type PlantaBeira,
} from '../src/sim/mapa/beira_plantas';
import { aguaComBordaEm } from '../src/sim/mapa/relevo';
import { gramaDosChunks } from '../src/sim/mapa/grama_chunk';
import { BEIRA_LADO, texturaBeira } from '../src/grama_textura';
import { BOIA_VIES } from '../src/grama_view';
import { plantasPerto } from './apoio/margem';

/**
 * Lote L2 (B2, B3, B4 e a parte flutuante da R6b). Semente 42: a mata do
 * `--lobo 131,190` (lago, remanso, folhas), o campo do `--lobo 184,122`
 * (riacho com agrião) e o rio do `--lobo 160,146`.
 */
const S = 42;
const RAIO = 40;
const AREAS: [number, number][] = [[131, 190], [184, 122], [160, 146]];
const raioDoMolho = (p: PlantaBeira): number => (p.naAgua ? MOLHO_RAIO_JUNCO : MOLHO_RAIO_JUNCO_TERRA) * p.escala;
const plantas = (area: [number, number]): PlantaBeira[] => plantasPerto(S, area, RAIO);
const BOIAM = new Set(['nenufar', 'agriao', 'folhas']);
const alcance = (tipo: number): number =>
  tipo === CARTAO_AGRIAO ? ALCANCE_DESENHO.agriao : tipo === CARTAO_FOLHAS ? ALCANCE_DESENHO.folhas : ALCANCE_DESENHO.nenufar;

describe('L2 — o que boia e os molhos de junco', () => {
  it('B3: o que boia não se cobre — cada desenho cabe no raio livre e os raios não se tocam', () => {
    let n = 0, pares = 0;
    for (const area of AREAS) {
      const boia = plantas(area).filter((p) => BOIAM.has(p.tipo));
      for (const p of boia) {
        n++;
        expect(p.raio).toBeGreaterThanOrEqual(BOIA_RAIO_MIN);
        expect(p.raio).toBeLessThanOrEqual(BOIA_RAIO_MAX);
        // Todo cartão da planta (o agrião tem dois) fica dentro do raio dela.
        for (const c of cartoesDaBeira([p])) {
          const ocupa = Math.hypot(c.x - p.x, c.z - p.z) + alcance(c.tipo) * c.largura;
          expect(ocupa).toBeLessThanOrEqual(p.raio! + 1e-9);
        }
      }
      // Dois que boiam: a distância passa da soma dos raios (não se sobrepõem).
      for (let a = 0; a < boia.length; a++) {
        for (let b = a + 1; b < boia.length; b++) {
          const d = Math.hypot(boia[a].x - boia[b].x, boia[a].z - boia[b].z);
          if (d > 2 * BOIA_RAIO_MAX) continue;
          pares++;
          expect(d).toBeGreaterThanOrEqual(boia[a].raio! + boia[b].raio! - 1e-9);
        }
      }
    }
    process.stdout.write(`L2 B3: ${n} plantas que boiam, ${pares} pares vizinhos conferidos\n`);
    expect(n).toBeGreaterThan(60);
    expect(pares).toBeGreaterThan(20);
  });

  describe('B2/R6b: o cartão que boia segue a superfície', () => {
    // Um recorte por caso: juntos encostam no limite de tempo num runner lento.
    // Os chunks dos três recortes: a matriz final (`grama_lote`) é o que a GPU desenha.
    // Procedural: além dos três recortes, procura mais recortes (janelas de
    // 80 u em volta do primeiro) até achar cartões inclinados — onde a lâmina
    // tem declive sob o que boia; o rio da N6 mudou de lugar e os três
    // recortes fixos ficaram com só 4.
    const areas: [number, number][] = [...AREAS];
    for (let i = -1; i <= 1; i++) for (let k = -1; k <= 1; k++) if (i || k) areas.push([AREAS[0][0] + i * 80, AREAS[0][1] + k * 80]);
    const erros: number[] = [], errosPlano: number[] = [];
    let inclinados = 0;
    const vistos = new Set<string>();
    it.each(areas)('os cantos ficam no nível da água (recorte em %i, %i)', (cx, cz) => {
      // Os recortes a mais só enquanto faltarem cartões inclinados.
      const extra = !AREAS.some(([a, b]) => a === cx && b === cz);
      if (extra && inclinados > 5) return void expect(vistos.size).toBeGreaterThan(0);
      const chunks: [number, number][] = [];
      for (let i = -1; i <= 1; i++) for (let k = -1; k <= 1; k++) {
        const c: [number, number] = [Math.floor(cx / 16) + i, Math.floor(cz / 16) + k];
        if (!vistos.has(c.join())) chunks.push(c);
        vistos.add(c.join());
      }
      const feitos = [...gramaDosChunks(chunks, S)];
      expect(feitos).toHaveLength(chunks.length);
      for (const { lote } of feitos) {
        for (let i = 0; i < lote.beira; i++) {
          const tipo = lote.tonsBeira[i * 3];
          if (!cartaoPlano(tipo) || lote.tonsBeira[i * 3 + 2] > 0.5) continue;
          const m = lote.matrizesBeira.subarray(i * 16, i * 16 + 16);
          const centro = aguaComBordaEm(m[12], m[14], S).agua;
          if (!centro) continue;
          // Quanto o centro boia acima da lâmina (a altura própria de cada tipo).
          const boia = m[13] - centro.nivel;
          expect(boia).toBeGreaterThanOrEqual(AGRIAO_BOIA - 1e-4);
          if (Math.abs(m[1]) + Math.abs(m[9]) > 0.002) inclinados++;
          // O cartão deitado: local (x, 0, z) com x, z em ±0,5.
          for (const [lx, lz] of [[-0.5, -0.5], [0.5, -0.5], [-0.5, 0.5], [0.5, 0.5]]) {
            const x = m[12] + m[0] * lx + m[8] * lz;
            const y = m[13] + m[1] * lx + m[9] * lz;
            const z = m[14] + m[2] * lx + m[10] * lz;
            const agua = aguaComBordaEm(x, z, S).agua;
            if (!agua) continue;
            erros.push(Math.abs(y - agua.nivel - boia));
            errosPlano.push(Math.abs(m[13] - agua.nivel - boia));
          }
        }
      }
    });

    it('nos recortes juntos, o desvio é da curvatura do nível, não da horizontal', () => {
      const p95 = (v: number[]): number => [...v].sort((a, b) => a - b)[Math.floor(v.length * 0.95)];
      process.stdout.write(
        `L2 B2: ${erros.length} cantos, ${inclinados} cartões inclinados; desvio P95 ${(p95(erros) * 100).toFixed(2)} cm ` +
        `(na horizontal seria ${(p95(errosPlano) * 100).toFixed(2)} cm), máx ${(Math.max(...erros) * 100).toFixed(2)} cm\n`,
      );
      expect(inclinados).toBeGreaterThan(5);
      // O que sobra é a curvatura do próprio nível rente à beira (um cartão
      // plano não a segue); o viés de profundidade do shader cobre isso.
      // Medido: 2,6 cm no pior trecho, onde a margem anda com o chão.
      expect(p95(erros)).toBeLessThan(0.035);
      expect(p95(erros)).toBeLessThan(0.4 * p95(errosPlano));
      // A lâmina que ainda sobe (lama, cheia da grade) fica atrás do viés de
      // profundidade do shader: ≥ 7 cm com a câmera a 30° de altura.
      expect(BOIA_VIES * Math.sin(Math.PI / 6)).toBeGreaterThanOrEqual(0.07);
    });
  });

  it('B4: no molho de junco os cartões ficam espaçados e os molhos vizinhos se sobrepõem', () => {
    const juncos = plantas(AREAS[0]).filter((p) => p.tipo === 'junco');
    expect(juncos.length).toBeGreaterThan(150);
    let molhos = 0;
    for (const p of juncos) {
      // L7 (B15): o ponto é uma touceira de molhos de 3–4 planos (duas
      // instâncias cada); os molhos se espalham em setores, não saem todos
      // de um pé estreito (o "facho" do B4).
      // B5 (lote L3): o molho da terra (na borda) abre num raio menor.
      const cs = cartoesDaBeira([p]).filter((c) => c.tipo === CARTAO_JUNCO);
      const pes = cs.filter((_, i) => i % 2 === 0);
      let dmax = 0;
      for (let a = 0; a < pes.length; a++) {
        for (let b = a + 1; b < pes.length; b++) dmax = Math.max(dmax, Math.hypot(pes[a].x - pes[b].x, pes[a].z - pes[b].z));
      }
      // Os pés dos molhos em setores de 120° (± 30°), dois a ≥ 0,4 do raio: ≥ 0,4 entre eles.
      expect(dmax).toBeGreaterThan(0.35 * raioDoMolho(p));
      molhos++;
    }
    // A densidade vem da sobreposição: os molhos (raio ~0,5 u) alcançam os vizinhos (grade de 0,7 u).
    // B5 (lote L3): a conta é do juncal na água; na terra o junco virou só
    // a franja da borda (`JUNCO_TERRA`), uma linha, não uma área.
    const naAgua = juncos.filter((p) => p.naAgua);
    let sobrepostos = 0;
    for (const p of naAgua) {
      const r = raioDoMolho(p);
      if (juncos.some((q) => q !== p && Math.hypot(q.x - p.x, q.z - p.z) < r + raioDoMolho(q))) sobrepostos++;
    }
    process.stdout.write(`L2 B4: ${molhos} molhos de junco, ${sobrepostos} sobrepostos a um vizinho\n`);
    expect(sobrepostos / naAgua.length).toBeGreaterThan(0.8);

    // A arte: hastes individuais com a base espalhada pela largura (não um leque).
    const t = texturaBeira();
    const bases: number[] = [];
    const opacos: number[] = [];
    let dentro = false;
    for (let x = 0; x < BEIRA_LADO; x++) {
      const opaco = t.dados[x * 4 + 3] > 0;
      if (opaco) opacos.push(x);
      if (opaco && !dentro) bases.push(x);
      dentro = opaco;
    }
    // B23 (lote L12): 8 hastes por plano (`hastesJunco`), cada uma com o
    // seu pé (o vão entre elas é conferido em `margem_l12`).
    expect(t.hastesJunco).toBe(8);
    expect(bases.length).toBe(t.hastesJunco);
    expect(opacos[opacos.length - 1] - opacos[0]).toBeGreaterThan(BEIRA_LADO * 0.7);
  });

  it('o nenúfar continua deitado no nível (sem regressão do tipo)', () => {
    const lista = plantas(AREAS[0]).filter((p) => p.tipo === 'nenufar');
    // Medido: 36 nenúfares no lago da área, um cartão cada.
    expect(lista.length).toBeGreaterThan(20);
    const cartoes = cartoesDaBeira(lista);
    expect(cartoes.length).toBeGreaterThanOrEqual(lista.length);
    for (const c of cartoes) {
      expect([CARTAO_NENUFAR, CARTAO_NENUFAR_FLOR]).toContain(c.tipo);
      expect(Number.isFinite(c.nivel)).toBe(true);
    }
  });
});
