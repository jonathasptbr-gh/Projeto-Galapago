import { describe, expect, it } from 'vitest';
import {
  AVANCO_MAX, FATOR_LAGO, INCL_MIN, MICRO_MAX, MICRO_MIN, ONDA_AMP, ONDA_COMP, ONDA_PERIODOS, RECUO_MAX,
  avancoDaOndaAlta, beiraAnda, beiraHash, beiraRuido, deslocamentoDaBeira, fatorOndulacao, formaMicro,
  inclinacaoEm, microRelevoEm, ondaDaBeira, ondulacaoEm, receitaDaBeira, ritmoDaOndulacao,
  type OndaBeira, type ReceitaBeira,
} from '../src/sim/beira_viva';
import { descreverBacia } from '../src/sim/mapa/hidrografia';
import { aguaComBordaEm, alturaProcedural, baseJogo, margemVivaDoRelevo } from '../src/sim/mapa/relevo';
import { gerarChunkRelevo } from '../src/sim/mapa/relevo_chunk';
import { CANAIS_VIVA, margemDoCampo, vivaDoCampo } from '../src/sim/mapa/margem_chunk';
import { TAMANHO_CHUNK } from '../src/sim/mapa/campo';

/**
 * R7 — beira viva (opção D): micro-relevo e ondulação da margem, a regra
 * pura que a lâmina, o chão, a lama e a flora leem.
 */
const SEMENTES = [42, 7, 1234];

/** Receita da beira no ponto, a mesma que os vértices levam (`margem_chunk.vivaDoCampo`). */
function receitaBeiraEm(x: number, z: number, semente: number): ReceitaBeira {
  const v = margemVivaDoRelevo(x, z, semente);
  return receitaDaBeira(v, inclinacaoEm((a, b) => alturaProcedural(a, b, semente), x, z));
}

interface Beira { x: number; z: number; nx: number; nz: number; semente: number }

/** Pontos da linha d'água dos rios (o zero do contorno), andando do eixo pela normal. */
function beiras(semente: number, passo = 6): Beira[] {
  const out: Beira[] = [];
  for (const [gx, gz] of [[0, 0], [1, 0], [0, 1]]) {
    for (const r of descreverBacia(gx, gz, semente, baseJogo).rios) {
      const nf = r.fino.length / 2 - 1;
      for (let i = 4; i < nf * 0.9; i += passo) {
        const px = r.fino[i * 2], pz = r.fino[i * 2 + 1];
        const sx = r.fino[i * 2 + 2] - r.fino[i * 2 - 2], sz = r.fino[i * 2 + 3] - r.fino[i * 2 - 1];
        const l = Math.hypot(sx, sz);
        if (l < 1e-6) continue;
        for (const lado of [-1, 1]) {
          const nx = (-sz / l) * lado, nz = (sx / l) * lado;
          for (let d = 0; d < 6; d += 0.05) {
            if (aguaComBordaEm(px + nx * d, pz + nz * d, semente).borda <= 0) {
              out.push({ x: px + nx * d, z: pz + nz * d, nx, nz, semente });
              break;
            }
          }
        }
      }
    }
  }
  return out;
}

const PONTOS = new Map(SEMENTES.map((s) => [s, beiras(s)]));
const todas = (): Beira[] => SEMENTES.flatMap((s) => PONTOS.get(s)!);
const mediana = (v: number[]): number => {
  const o = [...v].sort((a, b) => a - b);
  return o[Math.floor(o.length / 2)];
};

describe('R7 — regra pura da beira viva', () => {
  it('o hash e o ruído são os da água: inteiros exatos, em [0, 1), determinísticos', () => {
    // Valores fixos: a conta do shader (aguaHash) tem de dar o mesmo.
    expect(beiraHash(0, 0)).toBeCloseTo(beiraHash(0, 0), 12);
    let soma = 0;
    for (let i = -50; i < 50; i++) for (let j = -50; j < 50; j++) {
      const h = beiraHash(i, j);
      expect(h).toBeGreaterThanOrEqual(0);
      expect(h).toBeLessThan(1);
      soma += h;
    }
    expect(Math.abs(soma / 10000 - 0.5)).toBeLessThan(0.01);
    // O ruído passa pelo valor do canto (contínuo entre células).
    expect(beiraRuido(3, -7)).toBeCloseTo(beiraHash(3, -7), 9);
    expect(Math.abs(beiraRuido(3.9999, 2) - beiraRuido(4, 2))).toBeLessThan(1e-3);
  });

  it('micro-relevo: média zero, dentro da amplitude, grão fino × lóbulos largos', () => {
    for (const grao of [0, 1]) {
      const v: number[] = [];
      for (let i = 0; i < 20000; i++) v.push(formaMicro((i % 200) * 0.37 + 11, Math.floor(i / 200) * 0.41 - 5, grao));
      const media = v.reduce((a, b) => a + b, 0) / v.length;
      expect(Math.abs(media)).toBeLessThan(0.06);
      expect(Math.max(...v.map(Math.abs))).toBeLessThanOrEqual(1);
      // Não é ruído chapado: a forma usa a amplitude (P90 de |forma| alto).
      const p90 = [...v].map(Math.abs).sort((a, b) => a - b)[Math.floor(v.length * 0.9)];
      expect(p90).toBeGreaterThan(0.5);
    }
    // O grão fino muda mais em 0,25 u que o largo.
    const variacao = (grao: number): number => {
      let s = 0;
      for (let i = 0; i < 4000; i++) s += Math.abs(formaMicro(i * 0.53, i * 0.29, grao) - formaMicro(i * 0.53 + 0.25, i * 0.29, grao));
      return s;
    };
    expect(variacao(1)).toBeGreaterThan(variacao(0) * 1.3);
  });

  it('fator da ondulação: rio correndo > remanso > lago > brejo > poça (0), contínuo', () => {
    const base = { lago: 0, corrente: 0, varzea: 0, banhado: 0, laje: 0 };
    const rio = fatorOndulacao({ ...base, corrente: 1 });
    const remanso = fatorOndulacao(base);
    const lago = fatorOndulacao({ ...base, lago: 1 });
    const brejo = fatorOndulacao({ ...base, lago: 1, banhado: 1 });
    expect(rio).toBeCloseTo(1, 6);
    expect(rio).toBeGreaterThan(remanso);
    expect(remanso).toBeGreaterThan(lago);
    expect(lago).toBe(FATOR_LAGO);
    expect(lago).toBeGreaterThan(brejo);
    expect(brejo).toBeGreaterThan(0);
    // Contínuo: sem salto ao andar a corrente ou o brejo.
    for (let k = 0; k < 100; k++) {
      const a = fatorOndulacao({ ...base, corrente: k / 100, varzea: k / 100 });
      const b = fatorOndulacao({ ...base, corrente: (k + 1) / 100, varzea: (k + 1) / 100 });
      expect(Math.abs(a - b)).toBeLessThan(0.02);
    }
    // Na hidrografia real (3 sementes): a beira do rio forte ondula mais que a do lago e a do brejo.
    const porTipo = { forte: [] as number[], lago: [] as number[], brejo: [] as number[] };
    for (const p of todas()) {
      const v = margemVivaDoRelevo(p.x - p.nx * 0.1, p.z - p.nz * 0.1, p.semente);
      const f = fatorOndulacao(v);
      if (Math.max(v.varzea, v.banhado) > 0.7) porTipo.brejo.push(f);
      else if (v.lago > 0.5) porTipo.lago.push(f);
      else if (v.corrente > 0.6 && v.laje < 0.1) porTipo.forte.push(f);
    }
    expect(porTipo.forte.length).toBeGreaterThan(5);
    expect(porTipo.brejo.length).toBeGreaterThan(5);
    expect(mediana(porTipo.forte)).toBeGreaterThan(0.8);
    expect(mediana(porTipo.brejo)).toBeLessThan(0.4);
    if (porTipo.lago.length) expect(mediana(porTipo.lago)).toBeLessThanOrEqual(FATOR_LAGO + 1e-9);
  });

  describe('ondulação da margem (R7c: pela corrente, várias ondas correndo rio abaixo)', () => {
    /** Onda de um ponto da margem reta ao longo de x (a corrente desce para x maior). */
    const onda = (aoLongo: number, corrente: number): OndaBeira =>
      ondaDaBeira({ aoLongo, corrente, lago: 0, varzea: 0, banhado: 0 });
    const serie = (x: number, o: OndaBeira, dur: number, passo = 0.1, wx = x): number[] => {
      const v: number[] = [];
      for (let t = 0; t < dur; t += passo) v.push(ondulacaoEm(wx, 3, t, 1, o));
      return v;
    };
    const cruzamentos = (v: number[]): number => {
      let n = 0;
      for (let i = 1; i < v.length; i++) if ((v[i - 1] < 0) !== (v[i] < 0)) n++;
      return n;
    };

    it('média zero, nunca acima da crista (ONDA_AMP × fator); poça e par nulo parados', () => {
      for (const r of [0, 0.5, 1]) for (const x of [10, 47.3, -120]) {
        const v = serie(x, onda(x, r), 440, 0.2);
        const media = v.reduce((a, b) => a + b, 0) / v.length;
        expect(Math.abs(media)).toBeLessThan(ONDA_AMP * 0.12);
        const maior = Math.max(...v.map(Math.abs));
        expect(maior).toBeLessThanOrEqual(ONDA_AMP + 1e-12);
        expect(maior).toBeGreaterThan(ONDA_AMP * 0.5);
        // Com fator 0,4 a envoltória é 0,4 × ONDA_AMP.
        for (let t = 0; t < 60; t += 0.7) expect(Math.abs(ondulacaoEm(x, 3, t, 0.4, onda(x, r)))).toBeLessThanOrEqual(0.4 * ONDA_AMP + 1e-12);
      }
      // Poça (fator 0) e vértice sem conta (par 0): parados.
      expect(ondulacaoEm(10, 20, 3.7, 0, onda(10, 1))).toBe(0);
      expect(ondulacaoEm(10, 20, 3.7, 1, { c: 0, s: 0, ritmo: 1 })).toBe(0);
      // Na junção (par interpolado encolhido) a ondulação só diminui.
      for (let t = 0; t < 60; t += 0.5) {
        const o = onda(5, 0.7);
        const meio = { c: o.c * 0.5, s: o.s * 0.5, ritmo: o.ritmo };
        expect(Math.abs(ondulacaoEm(5, 3, t, 1, meio))).toBeLessThanOrEqual(Math.abs(ondulacaoEm(5, 3, t, 1, o)) * 0.5 + 1e-12);
      }
    });

    it('o período encurta com a corrente (subida, descida e espera)', () => {
      let lento = 0, meio = 0, rapido = 0;
      for (const x of [3, 31, 77, 150]) {
        lento += cruzamentos(serie(x, onda(x, 0), 600));
        meio += cruzamentos(serie(x, onda(x, 0.5), 600));
        rapido += cruzamentos(serie(x, onda(x, 1), 600));
      }
      expect(meio).toBeGreaterThan(lento);
      expect(rapido).toBeGreaterThan(meio);
      expect(rapido).toBeGreaterThan(lento * 1.6);
      // Ciclo do trem longo: 22 s na água parada, 11 s na corredeira.
      expect(ONDA_PERIODOS[0] / 2).toBe(11);
      // A espera: na água parada a linha passa mais tempo perto dos extremos.
      const pertoDoExtremo = (r: number): number => {
        let n = 0, tot = 0;
        for (const x of [3, 31, 77]) for (const v of serie(x, onda(x, r), 400)) { tot++; if (Math.abs(v) > 0.6 * ONDA_AMP) n++; }
        return n / tot;
      };
      expect(pertoDoExtremo(0)).toBeGreaterThan(pertoDoExtremo(1));
    });

    it('a fase avança no sentido da corrente, mais depressa na água rápida', () => {
      // Atraso (s) que melhor alinha o ponto rio abaixo com o de cima.
      const atraso = (r: number): number => {
        let melhorT = 0, melhorC = -Infinity;
        for (let tau = -8; tau <= 8; tau += 0.2) {
          let c = 0;
          for (const x of [12, 60, 133]) {
            for (let t = 10; t < 300; t += 0.5) {
              // Mesmo ponto do mundo (o peso e a fase dos trens iguais), 2 u mais abaixo na corrente.
              c += ondulacaoEm(x, 3, t, 1, onda(x, r)) * ondulacaoEm(x, 3, t + tau, 1, onda(x + 2, r));
            }
          }
          if (c > melhorC) { melhorC = c; melhorT = tau; }
        }
        return melhorT;
      };
      const lento = atraso(0), rapido = atraso(1);
      expect(lento).toBeGreaterThan(0.5);
      expect(rapido).toBeGreaterThan(0.2);
      expect(rapido).toBeLessThan(lento * 0.75);
    });

    it('trechos vizinhos nunca em uníssono; o lago deriva devagar', () => {
      // 12 pontos a cada 2 u ao longo da margem (24 u): quase nunca todos do mesmo lado.
      let juntos = 0, n = 0, espalho = 0;
      for (let t = 0; t < 300; t += 0.5) {
        const v: number[] = [];
        for (let k = 0; k < 12; k++) v.push(ondulacaoEm(40 + 2 * k, 3, t, 1, onda(40 + 2 * k, 0.6)));
        if (v.every((a) => a > 0) || v.every((a) => a < 0)) juntos++;
        const m = v.reduce((a, b) => a + b, 0) / v.length;
        espalho += Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / v.length);
        n++;
      }
      expect(juntos / n).toBeLessThan(0.05);
      expect(espalho / n).toBeGreaterThan(0.25 * ONDA_AMP);
      // Vizinhos a 0,5 u quase juntos (sem ruído de pixel).
      let perto = 0, longe = 0;
      for (let t = 0; t < 60; t += 0.5) {
        perto += Math.abs(ondulacaoEm(40, 3, t, 1, onda(40, 0.6)) - ondulacaoEm(40.5, 3, t, 1, onda(40.5, 0.6)));
        longe += Math.abs(ondulacaoEm(40, 3, t, 1, onda(40, 0.6)) - ondulacaoEm(48, 3, t, 1, onda(48, 0.6)));
      }
      expect(perto).toBeLessThan(longe * 0.25);
      // Lago: ritmo 0 (lento); o par anda com a deriva, contínuo.
      expect(ritmoDaOndulacao({ lago: 1, corrente: 0, varzea: 0, banhado: 0 })).toBe(0);
      expect(ritmoDaOndulacao({ lago: 0, corrente: 1, varzea: 0, banhado: 0 })).toBe(1);
      expect(ritmoDaOndulacao({ lago: 0, corrente: 1, varzea: 1, banhado: 0 })).toBeLessThan(0.5);
      const a = onda(ONDA_COMP * 1000 - 0.01, 0), b = onda(ONDA_COMP * 1000 + 0.01, 0);
      expect(Math.hypot(a.c - b.c, a.s - b.s)).toBeLessThan(0.01);
    });

    it('na hidrografia real: aoLongo cresce rio abaixo e a corredeira tem ritmo maior que o lago', () => {
      let cresce = 0, total = 0;
      for (const s of SEMENTES) {
        for (const r of descreverBacia(0, 0, s, baseJogo).rios) {
          const nf = r.fino.length / 2 - 1;
          for (let i = 10; i < nf * 0.8; i += 40) {
            const a = margemVivaDoRelevo(r.fino[i * 2], r.fino[i * 2 + 1], s);
            const b = margemVivaDoRelevo(r.fino[i * 2 + 8], r.fino[i * 2 + 9], s);
            if (a.lago > 0 || b.lago > 0) continue;
            total++;
            if (b.aoLongo > a.aoLongo + 1) cresce++;
          }
        }
      }
      expect(total).toBeGreaterThan(5);
      expect(cresce / total).toBeGreaterThan(0.9);
    });
  });

  it('a linha anda pela inclinação, com teto; crista a 10–25 cm no rio', () => {
    expect(beiraAnda(0.01, 0.1)).toBeCloseTo(0.1, 9);
    expect(beiraAnda(0.01, 0.01)).toBeCloseTo(0.01 / INCL_MIN, 9);
    expect(beiraAnda(1, 0.1)).toBe(AVANCO_MAX);
    expect(beiraAnda(-1, 0.1)).toBe(-RECUO_MAX);
    const vaiVem: number[] = [];
    for (const p of todas()) {
      const r = receitaBeiraEm(p.x - p.nx * 0.2, p.z - p.nz * 0.2, p.semente);
      // Nada fora da faixa.
      expect(r.amp).toBeGreaterThanOrEqual(MICRO_MIN);
      expect(r.amp).toBeLessThanOrEqual(MICRO_MAX);
      expect(r.incl).toBeGreaterThanOrEqual(INCL_MIN);
      for (const t of [0, 2.5, 5.5, 8]) {
        const d = deslocamentoDaBeira(p.x, p.z, r, t, { c: 1, s: 0, ritmo: 0.5 });
        expect(d).toBeLessThanOrEqual(AVANCO_MAX);
        expect(d).toBeGreaterThanOrEqual(-RECUO_MAX);
      }
      // A crista é o maior avanço possível, em qualquer instante.
      const onda = ondaDaBeira(margemVivaDoRelevo(p.x - p.nx * 0.2, p.z - p.nz * 0.2, p.semente));
      for (const t of [1.3, 7.9, 40.2]) {
        expect(avancoDaOndaAlta(p.x, p.z, r)).toBeGreaterThanOrEqual(deslocamentoDaBeira(p.x, p.z, r, t, onda) - 1e-9);
      }
      if (r.fator > 0.8) vaiVem.push(Math.min(AVANCO_MAX, ONDA_AMP * r.fator / r.incl));
    }
    // A beira anda ~10–25 cm com 2 cm de ondulação (mediana do meio ciclo no rio correndo).
    expect(vaiVem.length).toBeGreaterThan(10);
    expect(mediana(vaiVem)).toBeGreaterThan(0.07);
    expect(mediana(vaiVem)).toBeLessThan(0.25);
  });

  it('receita por tipo: o cascalho é o mais forte, o gramado fraco, o brejo largo', () => {
    const t = { lago: 0, corrente: 0.5, cascalho: 0, varzea: 0, banhado: 0, gramado: 0, laje: 0 };
    const comum = receitaDaBeira(t, 0.15);
    const cascalho = receitaDaBeira({ ...t, cascalho: 1 }, 0.15);
    const gramado = receitaDaBeira({ ...t, gramado: 1 }, 0.15);
    const brejo = receitaDaBeira({ ...t, varzea: 1 }, 0.15);
    expect(cascalho.amp).toBeGreaterThan(brejo.amp);
    expect(brejo.amp).toBeGreaterThan(comum.amp);
    expect(comum.amp).toBeGreaterThan(gramado.amp);
    expect(cascalho.grao).toBeGreaterThan(comum.grao);
    expect(brejo.grao).toBeLessThan(comum.grao);
    // No barranco (parede) a linha quase não anda.
    const parede: ReceitaBeira = receitaDaBeira(t, 2.5);
    expect(Math.abs(deslocamentoDaBeira(3, 4, parede, 2, { c: 0.6, s: 0.8, ritmo: 1 }))).toBeLessThan(0.02);
    expect(Math.abs(microRelevoEm(3, 4, cascalho))).toBeLessThanOrEqual(MICRO_MAX);
  });

  it('inclinação: a dos vértices do chunk é a do ponto (a lâmina, o chão e a flora concordam)', () => {
    for (const s of SEMENTES) {
      const p = PONTOS.get(s)![Math.floor(PONTOS.get(s)!.length / 3)];
      const c = gerarChunkRelevo(Math.floor(p.x / TAMANHO_CHUNK), Math.floor(p.z / TAMANHO_CHUNK), s);
      const viva = vivaDoCampo(c, margemDoCampo(c))!;
      expect(viva).toBeTruthy();
      const r = c.campo.resolucao, lado = c.campo.largura * r + 1;
      const difs: number[] = [];
      let fatores = 0;
      for (let i = 0; i < viva.length / CANAIS_VIVA; i += 7) {
        const k = i * CANAIS_VIVA;
        if (viva[k + 11] <= 0) continue;
        const wx = c.campo.origem[0] + (i % lado) / r, wz = c.campo.origem[1] + Math.floor(i / lado) / r;
        const ponto = Math.max(INCL_MIN, inclinacaoEm((a, b) => alturaProcedural(a, b, s), wx, wz, 1 / r));
        difs.push(Math.abs(viva[k + 9] - ponto) / ponto);
        const rp = receitaBeiraEm(wx, wz, s);
        expect(viva[k + 10]).toBeCloseTo(rp.fator, 5);
        expect(viva[k + 11]).toBeCloseTo(rp.amp, 5);
        // R7c: a onda do vértice é a do ponto (cos/sen ao longo da corrente, ritmo).
        const op = ondaDaBeira(margemVivaDoRelevo(wx, wz, s));
        expect(viva[k + 13]).toBeCloseTo(op.c, 5);
        expect(viva[k + 14]).toBeCloseTo(op.s, 5);
        expect(viva[k + 15]).toBeCloseTo(op.ritmo, 5);
        fatores++;
      }
      expect(fatores).toBeGreaterThan(10);
      expect(mediana(difs)).toBeLessThan(0.05);
    }
  });
});
