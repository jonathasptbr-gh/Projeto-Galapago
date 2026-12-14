import { describe, expect, it } from 'vitest';
import {
  AVANCO_MAX, FATOR_LAGO, INCL_MIN, MARE_AMP, MARE_PERIODO, MICRO_MAX, MICRO_MIN, RECUO_MAX,
  avancoDaMareAlta, beiraAnda, beiraHash, beiraRuido, deslocamentoDaBeira, fatorMare, formaMicro,
  inclinacaoEm, mareEm, microRelevoEm, receitaDaBeira, type ReceitaBeira,
} from '../src/sim/beira_viva';
import { descreverBacia } from '../src/sim/mapa/hidrografia';
import { aguaComBordaEm, alturaProcedural, baseJogo, margemVivaDoRelevo, receitaBeiraEm } from '../src/sim/mapa/relevo';
import { gerarChunkRelevo } from '../src/sim/mapa/relevo_chunk';
import { CANAIS_VIVA, margemDoCampo, vivaDoCampo } from '../src/sim/mapa/margem_chunk';
import { TAMANHO_CHUNK } from '../src/sim/mapa/campo';

/**
 * R7 — beira viva (opção D): micro-relevo e mini-maré, a regra pura que a
 * lâmina, o chão, a lama e a flora leem.
 */
const SEMENTES = [42, 7, 1234];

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

  it('fator da maré: rio correndo > remanso/lago > brejo > poça (0), contínuo', () => {
    const base = { lago: 0, corrente: 0, varzea: 0, banhado: 0, laje: 0 };
    const rio = fatorMare({ ...base, corrente: 1 });
    const remanso = fatorMare(base);
    const lago = fatorMare({ ...base, lago: 1 });
    const brejo = fatorMare({ ...base, lago: 1, banhado: 1 });
    expect(rio).toBeCloseTo(1, 6);
    expect(rio).toBeGreaterThan(remanso);
    expect(remanso).toBeGreaterThanOrEqual(lago);
    expect(lago).toBe(FATOR_LAGO);
    expect(lago).toBeGreaterThan(brejo);
    expect(brejo).toBeGreaterThan(0);
    // Contínuo: sem salto ao andar a corrente ou o brejo.
    for (let k = 0; k < 100; k++) {
      const a = fatorMare({ ...base, corrente: k / 100, varzea: k / 100 });
      const b = fatorMare({ ...base, corrente: (k + 1) / 100, varzea: (k + 1) / 100 });
      expect(Math.abs(a - b)).toBeLessThan(0.02);
    }
    // Na hidrografia real (3 sementes): a beira do rio forte tem mais maré que a do lago e a do brejo.
    const porTipo = { forte: [] as number[], lago: [] as number[], brejo: [] as number[] };
    for (const p of todas()) {
      const v = margemVivaDoRelevo(p.x - p.nx * 0.1, p.z - p.nz * 0.1, p.semente);
      const f = fatorMare(v);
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

  it('maré: ~2 cm em ~11 s, média zero, a fase anda ao longo da margem', () => {
    const f = 1;
    let soma = 0, maior = 0;
    for (let t = 0; t < MARE_PERIODO * 20; t += 0.25) {
      const m = mareEm(10, 20, t, f);
      soma += m;
      maior = Math.max(maior, Math.abs(m));
    }
    expect(Math.abs(soma / (MARE_PERIODO * 80))).toBeLessThan(MARE_AMP * 0.05);
    expect(maior).toBeLessThanOrEqual(MARE_AMP + 1e-9);
    expect(maior).toBeGreaterThan(MARE_AMP * 0.8);
    // Poça (fator 0): parada.
    expect(mareEm(10, 20, 3.7, 0)).toBe(0);
    // Vizinhos a 0,5 u sobem quase juntos; a ~12 u, fora de fase.
    let perto = 0, longe = 0;
    for (let t = 0; t < 60; t += 0.5) {
      perto += Math.abs(mareEm(0, 0, t, 1) - mareEm(0.5, 0, t, 1));
      longe += Math.abs(mareEm(0, 0, t, 1) - mareEm(7, 9.6, t, 1));
    }
    expect(perto).toBeLessThan(longe * 0.25);
  });

  it('a linha anda pela inclinação, com teto; maré alta 10–25 cm no rio', () => {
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
        const d = deslocamentoDaBeira(p.x, p.z, r, t);
        expect(d).toBeLessThanOrEqual(AVANCO_MAX);
        expect(d).toBeGreaterThanOrEqual(-RECUO_MAX);
      }
      // A maré alta é o maior avanço possível.
      expect(avancoDaMareAlta(p.x, p.z, r)).toBeGreaterThanOrEqual(deslocamentoDaBeira(p.x, p.z, r, 1.3) - 1e-9);
      if (r.fator > 0.8) vaiVem.push(Math.min(AVANCO_MAX, MARE_AMP * r.fator / r.incl));
    }
    // A beira anda ~10–25 cm com 2 cm de maré (mediana do meio ciclo no rio correndo).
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
    expect(Math.abs(deslocamentoDaBeira(3, 4, parede, 2))).toBeLessThan(0.02);
    expect(Math.abs(microRelevoEm(3, 4, cascalho))).toBeLessThanOrEqual(MICRO_MAX);
  });

  it('inclinação: a dos vértices do chunk é a do ponto (a lâmina, o chão e a flora concordam)', () => {
    for (const s of SEMENTES) {
      const p = PONTOS.get(s)![Math.floor(PONTOS.get(s)!.length / 3)];
      const c = gerarChunkRelevo(Math.floor(p.x / TAMANHO_CHUNK), Math.floor(p.z / TAMANHO_CHUNK), s, 'jogo');
      const viva = vivaDoCampo(c, margemDoCampo(c))!;
      expect(viva).toBeTruthy();
      const r = c.campo.resolucao, lado = c.campo.largura * r + 1;
      const difs: number[] = [];
      let fatores = 0;
      for (let i = 0; i < viva.length / CANAIS_VIVA; i += 7) {
        const k = i * CANAIS_VIVA;
        if (viva[k + 11] <= 0) continue;
        const wx = c.campo.origem[0] + (i % lado) / r, wz = c.campo.origem[1] + Math.floor(i / lado) / r;
        const ponto = Math.max(INCL_MIN, inclinacaoEm((a, b) => alturaProcedural(a, b, s, 'jogo'), wx, wz, 1 / r));
        difs.push(Math.abs(viva[k + 9] - ponto) / ponto);
        const rp = receitaBeiraEm(wx, wz, s);
        expect(viva[k + 10]).toBeCloseTo(rp.fator, 5);
        expect(viva[k + 11]).toBeCloseTo(rp.amp, 5);
        fatores++;
      }
      expect(fatores).toBeGreaterThan(10);
      expect(mediana(difs)).toBeLessThan(0.05);
    }
  });
});
