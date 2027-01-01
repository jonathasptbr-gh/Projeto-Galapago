/** O fogo que dura seca o que está em volta (operador): a árvore verde no capim seco acaba pegando, e o fogo grande avança aos poucos na beira úmida. */
import { describe, expect, it } from 'vitest';
import aguaJson from '../../dados/agua.json';
import fogoJson from '../../dados/fogo.json';
import { Agua } from '../src/sim/agua';
import { AMBIENTE_NEUTRO, type AmbienteFogo, type BiomaFogo, Fogo, fichaDaCelula } from '../src/sim/fogo';
import { Queimada } from '../src/sim/queimada';

const SEMENTES = [42, 7, 1234, 99, 2024, 31], L = 41, MEIO = 20 * L + 20;
const VERAO: AmbienteFogo = { ...AMBIENTE_NEUTRO, secura: 0.9, crescimento: 0 }, PRIMAVERA: AmbienteFogo = { ...VERAO, secura: 0.3 };
/** Sem brasa, que salta longe por sorte: aqui se mede a beira. */
const CFG = { ...fogoJson, brasa: { ...fogoJson.brasa, chance_capim: 0, chance_arbusto: 0, chance_arvore: 0 } };
/** A mesma regra sem a secagem. */
const SEM = { ...CFG, resseca: { ...CFG.resseca, ritmo: 0 } };

interface Lugar { bioma: BiomaFogo; arvore?: boolean; verdor?: number }
const SECO: Lugar = { bioma: 'campo' }, MATA: Lugar = { bioma: 'floresta', arvore: true }, BEIRA: Lugar = { bioma: 'margem' };
function mundo(s: number, em: (x: number, y: number) => Lugar, cfg: unknown = CFG, classe = Fogo): Fogo {
  const f = new classe(L, L, [s % 50, -3], s, cfg);
  for (let i = 0; i < L * L; i++) {
    const { bioma, arvore, verdor = 0 } = em(i % L, Math.floor(i / L));
    f.definirCelula({ x: i % L, y: Math.floor(i / L) }, fichaDaCelula(bioma, arvore ? 'mata' : null, bioma !== 'campo' && bioma !== 'agua', cfg));
    f.verdor[i] = verdor;
  }
  return f;
}
/** Queima de (5, 20) até apagar, ou até a célula `basta` pegar: o segundo em que cada célula acendeu (−1: nunca) e quanto durou. */
function queimar(f: Fogo, amb: AmbienteFogo = VERAO, agua?: Agua, basta = -1): { em: Float64Array; fim: number } {
  const em = new Float64Array(L * L).fill(-1);
  f.acender({ x: 5, y: 20 }, amb, agua);
  let t = 0;
  for (; t < 3000 && f.queimando() && !(em[basta] >= 0); t += 0.5) {
    f.passo(0.5, amb, agua);
    for (const i of f.quentes()) if (f.calor[i] > 0 && em[i] < 0) em[i] = t;
  }
  return { em, fim: t };
}
const coluna = (em: Float64Array, x: number): number[] => Array.from({ length: L }, (_, y) => em[y * L + x]).filter((t) => t >= 0);
const arderam = (em: Float64Array, qual: (x: number, y: number) => boolean): number => em.reduce((n, t, i) => n + Number(t >= 0 && qual(i % L, Math.floor(i / L))), 0);
/** Uma árvore de copa verde no meio do capim seco. */
const naCopa = (x: number, y: number): boolean => Math.hypot(x - 20, y - 20) < 2.3;
const isolada = (x: number, y: number): Lugar => ({ bioma: 'campo', arvore: x === 20 && y === 20, verdor: naCopa(x, y) ? 0.6 : 0 });
/** O lado esquerdo queima; o direito é a beira. */
const comBeira = (lado: (x: number, y: number) => Lugar, beira = BEIRA) => (x: number, y: number): Lugar => (x <= 20 ? lado(x, y) : beira);
const mata = (x: number, y: number): Lugar => ((x + y) % 2 ? MATA : { bioma: 'floresta' });

describe('o fogo que dura seca o que está em volta', () => {
  it('a árvore verde isolada no capim seco acaba pegando, e não de imediato', () => {
    const pegou = (cfg: unknown): number[] => SEMENTES.map((s) => queimar(mundo(s, isolada, cfg), VERAO, undefined, MEIO).em[MEIO]);
    const com = pegou(CFG), secas = SEMENTES.map((s) => queimar(mundo(s, (x, y) => ({ ...isolada(x, y), verdor: 0 })), VERAO, undefined, MEIO).em[MEIO]);
    expect(com.filter((t) => t >= 0).length).toBeGreaterThanOrEqual(SEMENTES.length - 1);
    expect(com.filter((t) => t >= 0).length).toBeGreaterThan(pegou(SEM).filter((t) => t >= 0).length);
    // O capim em volta já ardia antes; a árvore seca, no mesmo lugar, pega mais cedo.
    com.forEach((t, k) => { if (t >= 0) expect(t).toBeGreaterThan(secas[k] + 8); });
  });

  it.each(SEMENTES.slice(0, 4))('o fogo da mata, grande e demorado, avança aos poucos na beira úmida, e para (semente %i)', (s) => {
    const { em, fim } = queimar(mundo(s, comBeira(mata))), chega = [20, 21, 22].map((x) => Math.min(...coluna(em, x)));
    expect(coluna(em, 21).length).toBeGreaterThan(0.8 * L);
    expect(coluna(em, 22).length).toBeGreaterThan(5);
    expect(chega[2]).toBeGreaterThan(chega[1] + 15);
    expect(arderam(em, (x) => x >= 26)).toBe(0);
    expect(fim).toBeLessThan(900);
    // Sem a secagem, a beira é barreira.
    expect(arderam(queimar(mundo(s, comBeira(mata), SEM)).em, (x) => x > 20)).toBe(0);
  });

  it.each(SEMENTES.slice(0, 4))('o fogo do capim, mais curto, entra menos; o foco pequeno para na beira e no verde (semente %i)', (s) => {
    const capim = queimar(mundo(s, comBeira(() => SECO))).em;
    expect(arderam(capim, (x) => x > 21)).toBe(0);
    const ilha = (x: number, y: number): boolean => Math.hypot(x - 5, y - 20) < 1.6;
    expect(arderam(queimar(mundo(s, (x, y) => (ilha(x, y) ? SECO : BEIRA))).em, (x, y) => !ilha(x, y))).toBe(0);
    // No verde ele chamusca a volta, e a secagem não o leva mais que uma célula além do que o foco alcança sem ela.
    const noVerde = (cfg: unknown): number => queimar(mundo(s, (x, y) => ({ ...SECO, verdor: ilha(x, y) ? 0 : 0.8 }), cfg)).em.reduce((longe, t, i) => (t >= 0 ? Math.max(longe, Math.hypot((i % L) - 5, Math.floor(i / L) - 20)) : longe), 0);
    expect(noVerde(CFG)).toBeLessThanOrEqual(Math.min(4, noVerde(SEM) + 1));
  });

  it.each(SEMENTES)('na beira do rio, verde dos dois lados, o fogo que o jogador alimenta com tiros entra; o de um tiro só, não (semente %i)', (s) => {
    const VERDOR = 0.6, rio = (cfg: unknown, tiros: number, x0 = 20): { entrou: number; fundo: number } => {
      const f = mundo(s, (x) => ({ ...(x <= 20 ? SECO : BEIRA), verdor: VERDOR }), cfg), ardeu = new Set<number>();
      for (let k = 0, t = 0; (k < tiros || f.queimando()) && t < 900; t += 0.5) {
        // Um tiro a cada 2 s, para cá e para lá ao longo da beira.
        if (k < tiros && t >= 2 * k) f.acender({ x: x0 - (k % 3), y: 20 + (((k++ * 5) % 13) - 6) }, VERAO);
        f.passo(0.5, VERAO);
        for (const i of f.quentes()) if (f.calor[i] > 0 && i % L > 20) ardeu.add(i);
      }
      expect(f.queimando()).toBe(0);
      return { entrou: ardeu.size, fundo: Math.max(20, ...[...ardeu].map((i) => i % L)) - 20 };
    };
    const alimentado = rio(CFG, 20);
    expect(alimentado.entrou).toBeGreaterThan(5);
    expect(alimentado.fundo).toBeLessThan(5);
    // A 2 m é o pior: encostado na água ele arde de um lado só, e de longe não a alcança.
    for (const x0 of [20, 19, 18]) expect(rio(CFG, 1, x0).entrou, `a ${21 - x0} m`).toBe(0);
    expect(rio(SEM, 20).entrou).toBe(0);
  });

  it.each(SEMENTES.slice(0, 4))('a mata verde e úmida não vira pavio: o fogo que entra nela acaba perto de onde entrou (semente %i)', (s) => {
    for (const beira of [{ bioma: 'margem', arvore: true, verdor: 0.5 }, { ...MATA, verdor: 0.7 }] as const) {
      const { em } = queimar(mundo(s, comBeira(mata, beira)));
      expect(arderam(em, (x) => x >= 27)).toBe(0);
    }
  });

  it('no canto da janela o fogo seca cada lugar como no meio', () => {
    const TUDO = { ...CFG, resseca: { ...CFG.resseca, calor_minimo: 0, some_s: 1e9 } };
    const secou = (x0: number, y0: number): number[] => {
      const f = new Fogo(L, L, [-x0, -y0], 42, TUDO), em = [0, 1, 2, 3, 4].flatMap((y) => [0, 1, 2, 3, 4].map((x) => (y0 + y) * L + x0 + x));
      for (let i = 0; i < L * L; i++) f.definirCelula({ x: i % L, y: Math.floor(i / L) }, fichaDaCelula('margem', null, false, CFG));
      // Uma cruz em chamas no meio do quadrado de 5 × 5, que só ela aquece.
      for (const k of [7, 11, 12, 13, 17]) { f.ressecado[em[k]] = 1; f.acender({ x: em[k] % L, y: Math.floor(em[k] / L) }, VERAO); f.calor[em[k]] = 0.8; f.verdor[em[k]] = 0; f.ressecado[em[k]] = 0; }
      f.passo(1.01, VERAO);
      return em.map((i) => f.ressecado[i]);
    };
    const meio = secou(18, 18);
    for (const k of [0, 2, 4, 10, 14, 20, 22, 24]) expect(meio[k]).toBeGreaterThan(0);
    for (const [x, y] of [[0, 0], [L - 5, L - 5]]) secou(x, y).forEach((r, k) => expect(r).toBeCloseTo(meio[k], 5));
  });

  it('longe do fogo nada seca, e na primavera o capim verde queima como antes', () => {
    for (const s of SEMENTES.slice(0, 3)) {
      const f = mundo(s, comBeira(() => SECO));
      queimar(f);
      for (let i = 0; i < L * L; i++) if (i % L > 24) expect(f.ressecado[i]).toBe(0);
      const verde = (cfg: unknown): number[] => [...queimar(mundo(s, () => SECO, cfg), PRIMAVERA).em].map((t) => Number(t >= 0));
      expect(verde(CFG)).toEqual(verde(SEM));
    }
  });

  it('a água e o lugar que não pode queimar não queimam nem secam', () => {
    class ComRecanto extends Fogo {
      override podeQueimar(i: number): boolean { return i % this.largura !== 21 && super.podeQueimar(i); }
    }
    for (const s of SEMENTES.slice(0, 3)) {
      const f = mundo(s, comBeira(mata), CFG, ComRecanto), g = mundo(s, (x, y) => (x === 21 ? { bioma: 'agua' } : comBeira(mata)(x, y))), h = mundo(s, comBeira(mata)), agua = new Agua(L, L, aguaJson);
      for (let y = 0; y < L; y++) agua.agua[y * L + 21] = 0.3;
      for (const [q, a] of [[f], [g], [h, agua]] as const) {
        const { em } = queimar(q, VERAO, a);
        expect(coluna(em, 21)).toEqual([]);
        for (let y = 0; y < L; y++) expect(q.ressecado[y * L + 21], q === f ? 'recanto' : q === g ? 'rio' : 'poça').toBe(0);
      }
    }
  });
});

describe('a secura que o fogo deixou', () => {
  /** A beira seca por um fogo que já acabou. */
  const seca = (s = 42): Fogo => { const f = mundo(s, () => BEIRA); f.ressecado[MEIO] = 1; f.acender({ x: 2, y: 2 }, VERAO); (f as unknown as { _ativos: Set<number> })._ativos.add(MEIO); return f; };
  const ate = (f: Fogo, amb: AmbienteFogo): number => { let t = 0; for (; t < 900 && f.ressecado[MEIO] > 0; t += 0.5) f.passo(0.5, amb); return t; };

  it('some em uns minutos, e logo na chuva; depois a célula sai das ativas', () => {
    const f = seca(), g = seca();
    expect(f.seca(MEIO, VERAO)).toBe(true);
    expect(ate(f, VERAO)).toBeGreaterThan(180);
    expect(f.seca(MEIO, VERAO)).toBe(false);
    expect(f.nAtivos).toBe(0);
    expect(ate(g, { ...VERAO, chuva: 0.8 })).toBeLessThan(20);
  });

  it('na chuva o fogo não seca nada', () => {
    const f = mundo(42, comBeira(mata)), CHUVA = { ...VERAO, chuva: 0.7 };
    for (let y = 10; y < 30; y++) f.acender({ x: 20, y }, VERAO);
    for (let t = 0; t < 60; t += 0.5) { f.passo(0.5, CHUVA); expect(Math.max(...f.ressecado)).toBeLessThan(CFG.resseca.folga); }
  });

  it('a cratera a leva', () => {
    const f = seca();
    f.removerCombustivel({ x: 20, y: 20 }, true);
    expect(f.ressecado[MEIO]).toBe(0);
  });

  it('passa a troca de janela, e o fogo segue igual ao que não trocou', () => {
    const [f, g] = [mundo(7, comBeira(mata)), mundo(7, comBeira(mata))];
    for (const h of [f, g]) { h.acender({ x: 18, y: 20 }, VERAO); for (let t = 0; t < 120; t += 0.5) h.passo(0.5, VERAO); h.passo(0.3, VERAO); }
    expect(Math.max(...f.ressecado)).toBeGreaterThan(0.1);
    const nova = mundo(7, comBeira(mata));
    nova.copiarSobreposicaoDe(f, 0, 0);
    for (let t = 0; t < 400; t += 0.5) { nova.passo(0.5, VERAO); g.passo(0.5, VERAO); }
    expect([...nova.ressecado]).toEqual([...g.ressecado]);
    expect([...nova.queimado]).toEqual([...g.queimado]);
  });

  it('na janela que andou, cada lugar do mundo seca no mesmo passo de antes', () => {
    const f = mundo(7, comBeira(mata)), ANDOU = { x: 2, z: 3 }, g = new Fogo(L, L, [f.origem[0] + ANDOU.x, f.origem[1] + ANDOU.z], 7, CFG);
    for (let i = 0; i < L * L; i++) {
      const { bioma, arvore } = comBeira(mata)((i % L) + ANDOU.x, Math.floor(i / L) + ANDOU.z);
      g.definirCelula({ x: i % L, y: Math.floor(i / L) }, fichaDaCelula(bioma, arvore ? 'mata' : null, bioma !== 'campo', CFG));
    }
    f.acender({ x: 18, y: 20 }, VERAO);
    for (let t = 0; t < 60; t += 0.5) f.passo(0.5, VERAO);
    g.copiarSobreposicaoDe(f, ANDOU.x, ANDOU.z);
    for (let t = 0; t < 5; t += 0.1) {
      for (const h of [f, g]) h.passo(0.1, VERAO);
      // O que umedece anda noutro rodízio, pela célula da janela: pode estar um passo dele atrás ou à frente.
      for (let z = 12; z < 29; z++) for (let x = 12; x < 29; x++) expect(Math.abs(g.ressecado[(z - ANDOU.z) * L + x - ANDOU.x] - f.ressecado[z * L + x])).toBeLessThan(1.01 / CFG.resseca.some_s);
    }
    expect(Math.max(...g.ressecado)).toBeGreaterThan(0.05);
  });

  it('a beira úmida que ardia ao fechar o jogo volta ardendo', () => {
    const f = mundo(42, () => BEIRA), q = new Queimada(CFG);
    f.ressecado[MEIO] = 1;
    f.acender({ x: 20, y: 20 }, VERAO);
    for (let t = 0; t < 5; t += 0.5) { f.passo(0.5, VERAO); q.passo(f, VERAO); }
    expect(f.calor[MEIO]).toBeGreaterThan(0);
    const g = mundo(42, () => BEIRA), volta = new Queimada(CFG);
    volta.ler(q.texto(f), g);
    volta.entrar(g, null);
    expect(g.calor[MEIO]).toBeGreaterThan(0);
  });
});
