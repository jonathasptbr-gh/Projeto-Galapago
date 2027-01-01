/** O mato seco leva o fogo até o que o para, o verde não, e a brasa passa por cima, com o vento. */
import { describe, expect, it } from 'vitest';
import fogoJson from '../../dados/fogo.json';
import { AMBIENTE_NEUTRO, type AmbienteFogo, type BiomaFogo, Fogo, fichaDaCelula } from '../src/sim/fogo';
import { Brasas } from '../src/sim/brasas';

const SEMENTES = [42, 7, 1234, 99], L = 36, A = 18;
const VERAO: AmbienteFogo = { ...AMBIENTE_NEUTRO, secura: 0.9, crescimento: 0 }, PRIMAVERA: AmbienteFogo = { ...VERAO, secura: 0.3 };

/** A mesma regra sem o fogo secar o que está em volta: prova a beirada do verde por si. Que a barreira segura no jogo se prova com a regra inteira. */
const SEM_SECAR = { ...fogoJson, resseca: { ...fogoJson.resseca, ritmo: 0 } };

/** Um campo com uma faixa de outro bioma nas colunas `de`..`ate`. */
function campo(semente: number, faixa: BiomaFogo = 'campo', de = 18, ate = 20, origem: [number, number] = [semente % 50, -3], cfg: unknown = fogoJson): Fogo {
  const f = new Fogo(L, A, origem, semente, cfg);
  for (let y = 0; y < A; y++) for (let x = 0; x < L; x++) f.definirCelula({ x, y }, fichaDaCelula(x >= de && x <= ate ? faixa : 'campo', null, false, fogoJson));
  return f;
}
/** Queima a partir de (6, 9) até apagar; quantas células arderam nas colunas `x0`..`x1`. */
function queimar(f: Fogo, amb: AmbienteFogo, s = 4000): (x0: number, x1: number) => number {
  f.acender({ x: 6, y: 9 }, amb);
  for (let t = 0; t < s && (f.queimando() || f.brasas.voando.length); t += 0.5) f.passo(0.5, amb);
  return (x0, x1) => { let n = 0; for (let i = 0; i < L * A; i++) if (i % L >= x0 && i % L <= x1 && (f.queimado[i] > 0 || f.calor[i] > 0)) n++; return n; };
}

describe('o mato seco', () => {
  it.each(SEMENTES)('no verão o fogo segue até o fim do campo; na primavera, para perto (semente %i)', (s) => {
    expect(queimar(campo(s), VERAO)(0, L - 1)).toBeGreaterThan(0.97 * L * A);
    expect(queimar(campo(s), PRIMAVERA)(0, L - 1)).toBeLessThan(40);
  });

  it.each((['agua', 'margem', 'serra'] as const).flatMap((b) => SEMENTES.map((s) => [b, s] as const)))('para em %s (semente %i)', (faixa, s) => {
    const n = queimar(campo(s, faixa), VERAO);
    expect(n(0, 17)).toBeGreaterThan(0.97 * 18 * A);
    expect(n(21, L - 1)).toBe(0);
  });

  it('a chuva o para, e o que já queimou não queima de novo', () => {
    const f = campo(42), n = queimar(f, VERAO, 120), antes = n(0, L - 1);
    for (let t = 0; t < 60; t++) f.passo(0.5, { ...VERAO, chuva: 0.5, secura: 0.45 });
    expect(f.queimando()).toBe(0);
    expect(n(0, L - 1)).toBeLessThan(antes + 40);
    expect(n(0, L - 1)).toBeLessThan(0.7 * L * A);
    f.acender({ x: 34, y: 9 }, VERAO);
    for (let t = 0; t < 8000 && f.queimando(); t++) { f.passo(0.5, VERAO); expect(f.calor[9 * L + 6]).toBe(0); }
    expect(n(0, L - 1)).toBeGreaterThan(0.9 * L * A);
  });

  it('o vento forte apaga o foco pequeno no verde e espalha o do mato seco', () => {
    const forte = { vento: { x: 1.2, y: 0 } };
    for (const s of SEMENTES) {
      expect(queimar(campo(s), { ...PRIMAVERA, ...forte })(0, L - 1)).toBeLessThan(5);
      expect(queimar(campo(s), { ...VERAO, ...forte })(12, L - 1)).toBeGreaterThan(0.8 * (L - 12) * A);
      // A terra quase nua da serra não é mato seco, nem no verão.
      expect(queimar(campo(s, 'serra', 0, L - 1), { ...VERAO, ...forte })(0, L - 1)).toBeLessThan(5);
    }
  });

  it('é a estação, a umidade e o que há para queimar', () => {
    const seca = (b: BiomaFogo, secura: number): boolean => { const f = new Fogo(1, 1, [0, 0], 1, fogoJson); f.definirCelula({ x: 0, y: 0 }, fichaDaCelula(b, null, b === 'floresta', fogoJson)); return f.seca(0, { ...VERAO, secura }); };
    const em = (secura: number): string[] => (['campo', 'floresta', 'charneca', 'urzal', 'serra', 'margem', 'pantano', 'agua'] as const).filter((b) => seca(b, secura));
    expect(em(0.9)).toEqual(['campo', 'floresta', 'charneca', 'urzal']);
    // O começo do outono seca o aberto; a mata, só do meio para o fim.
    expect(em(0.6)).toEqual(['campo', 'charneca', 'urzal']);
    expect(em(0.3)).toEqual([]);
  });
});

describe('o verde', () => {
  /** Mato seco com uma faixa que segura `v` nas colunas 18 a 20, e o que ela tem a mais. */
  const comFaixa = (s: number, v: number, cfg: unknown = fogoJson): Fogo => { const f = campo(s, 'campo', 18, 20, undefined, cfg); for (let i = 0; i < L * A; i++) if (i % L >= 18 && i % L <= 20) f.verdor[i] = v; return f; };

  it.each(SEMENTES)('segura o fogo no mato seco: a borda dele chamusca aqui e ali, e o outro lado fica de pé (semente %i)', (s) => {
    const n = queimar(comFaixa(s, 0.6, SEM_SECAR), VERAO);
    expect(n(0, 17)).toBeGreaterThan(0.97 * 18 * A);
    expect(n(18, 18)).toBeGreaterThan(1);
    expect(n(18, 18)).toBeLessThan(0.8 * A);
    expect(n(19, L - 1)).toBe(0);
    // O incêndio seca a beirada da faixa e entra nela, mas três metros de verde ainda o param.
    const noJogo = queimar(comFaixa(s, 0.6), VERAO);
    expect(noJogo(18, 20)).toBeGreaterThan(n(18, 20));
    expect(noJogo(18, 20)).toBeLessThan(0.8 * 3 * A);
    expect(noJogo(21, L - 1)).toBe(0);
  });

  it.each(SEMENTES)('a borda chamuscada não é ponte: sem secar, o fogo não passa nem a faixa verde de uma célula, nem a de esquinas (semente %i)', (s) => {
    const f = campo(s, 'campo', 18, 20, undefined, SEM_SECAR), g = campo(s);
    for (let i = 0; i < L * A; i++) {
      if (i % L === 18) f.verdor[i] = 0.6;
      // Em degraus, duas por linha: não há quina por onde o fogo passe de seco a seco.
      const d = (i % L) - 12 - Math.floor(i / L);
      if (d >= 0 && d <= 1) g.verdor[i] = 0.6;
    }
    expect(queimar(f, { ...VERAO, vento: { x: 0.4, y: 0 } }, 600)(0, 17)).toBeGreaterThan(200);
    const semBrasa = new Fogo(L, A, f.origem, s, { ...SEM_SECAR, brasa: { ...fogoJson.brasa, chance_capim: 0, chance_arbusto: 0, chance_arvore: 0 } });
    for (const h of [f, g]) {
      for (let i = 0; i < L * A; i++) { semBrasa.definirCelula({ x: i % L, y: Math.floor(i / L) }, fichaDaCelula('campo', null, false, fogoJson)); semBrasa.verdor[i] = h.verdor[i]; semBrasa.queimado[i] = 0; }
      queimar(semBrasa, VERAO);
      for (let i = 0; i < L * A; i++) if ((i % L) - (h === g ? 13 + Math.floor(i / L) : 18) > 0) expect(semBrasa.queimado[i]).toBe(0);
    }
  });

  it.each(SEMENTES)('o incêndio seca e atravessa a faixa verde de um metro (semente %i)', (s) => {
    const f = campo(s);
    for (let i = 0; i < L * A; i++) if (i % L === 18) f.verdor[i] = 0.6;
    expect(queimar(f, VERAO)(19, L - 1)).toBeGreaterThan(0.9 * 17 * A);
  });

  it('o que chamuscou não reacende a cada fio que rebrota ao lado de uma árvore em chamas', () => {
    const f = new Fogo(9, 9, [0, 0], 3, fogoJson), amb = { ...VERAO, crescimento: 1, dias: 0.0003 };
    for (let i = 0; i < 81; i++) { f.definirCelula({ x: i % 9, y: Math.floor(i / 9) }, fichaDaCelula('campo', i % 4 === 0 ? 'mata' : null, false, fogoJson)); f.verdor[i] = i % 4 === 0 ? 0 : 0.6; }
    const vezes = new Uint8Array(81), arde = new Uint8Array(81);
    f.acender({ x: 4, y: 4 }, amb);
    for (let t = 0; t < 4000; t++) { f.passo(0.1, amb); for (let i = 0; i < 81; i++) { const a = Number(f.calor[i] > 0); if (a && !arde[i] && Math.hypot((i % 9) - 4, Math.floor(i / 9) - 4) > 4) vezes[i]++; arde[i] = a; } }
    expect(Math.max(...vezes)).toBeLessThanOrEqual(2);
  });

  it('pouco verde não segura; a clareira de terra segura e não chamusca', () => {
    for (const s of SEMENTES) {
      expect(queimar(comFaixa(s, 0.2), VERAO)(21, L - 1)).toBeGreaterThan(0.95 * 15 * A);
      expect(queimar(comFaixa(s, 1), VERAO)(18, L - 1)).toBe(0);
    }
  });

  it('na primavera não muda nada', () => {
    for (const s of SEMENTES) {
      const [a, b] = [0, 0.6].map((v) => { const f = campo(s); f.verdor.fill(v); queimar(f, PRIMAVERA); return f; });
      expect([...b.resta.capim]).toEqual([...a.resta.capim]);
    }
  });
});

describe('a brasa', () => {
  const VENTANIA: AmbienteFogo = { ...VERAO, vento: { x: 0.65, y: 0 } };

  it('com vento, pula o riacho e começa outro fogo do outro lado; sem vento, não', () => {
    const passou = SEMENTES.filter((s) => queimar(campo(s, 'agua', 18, 20), VENTANIA)(21, L - 1) > 0);
    expect(passou.length).toBeGreaterThanOrEqual(3);
  });

  it('só acende onde é mato seco: o banhado do outro lado não pega, nem com o fogo secando a beirada dele', () => {
    for (const s of SEMENTES) {
      expect(queimar(campo(s, 'margem', 18, L - 1, undefined, SEM_SECAR), VENTANIA)(18, L - 1)).toBe(0);
      expect(queimar(campo(s, 'margem', 18, L - 1), VENTANIA)(21, L - 1)).toBe(0);
    }
  });

  it('no ar parado cai onde nasceu', () => {
    const b = new Brasas(fogoJson.brasa);
    b.soltar(3, 5, 0.5);
    let caiu: readonly { x: number; z: number }[] = [];
    for (let t = 0; t < 40 && !caiu.length; t++) caiu = b.passo(0.1, () => ({ x: 0, y: 0 }));
    expect(caiu.map((v) => [v.x, v.z])).toEqual([[3, 5]]);
  });

  it('o mato verde não solta brasa', () => {
    const f = campo(42);
    f.acender({ x: 6, y: 9 }, PRIMAVERA);
    for (let t = 0; t < 3000; t++) { f.passo(0.1, PRIMAVERA); expect(f.brasas.voando).toEqual([]); }
  });

  it('anda com o vento do lugar dela, cai na hora e respeita o teto', () => {
    const b = new Brasas({ vida_min_s: 1, vida_max_s: 3, limiar_vento: 0.1, leva_ms: 8, teto: 2 });
    for (const x of [0, 10, 20]) b.soltar(x, 5, 0.5);
    expect(b.voando.map((v) => v.x)).toEqual([0, 10]);
    const caiu: number[][] = [];
    for (let k = 0; k < 41; k++) for (const v of b.passo(0.05, (x) => ({ x: 0, y: x < 5 ? 0.6 : 0.05 }))) caiu.push([v.x, v.z]);
    // 2 s a 8 × (0,6 − 0,1) m/s; abaixo do limiar ela cai onde nasceu.
    expect(caiu).toEqual([[0, expect.closeTo(13, 0)], [10, 5]]);
    expect(b.voando).toEqual([]);
  });

  it('passa a troca de janela no mesmo lugar do mundo, e o fogo segue igual ao que não trocou', () => {
    const f = campo(7), g = campo(7), voo = (h: Fogo): number[][] => h.brasas.voando.map((v) => [v.x, v.z]);
    for (const h of [f, g]) { h.acender({ x: 6, y: 9 }, VENTANIA); for (let t = 0; t < 4000 && !voo(h).length; t++) h.passo(0.1, VENTANIA); }
    expect(voo(f).length).toBeGreaterThan(0);
    const nova = campo(7);
    nova.copiarSobreposicaoDe(f, 0, 0);
    expect(voo(nova)).toEqual(voo(f));
    // Na janela que andou, a brasa continua nos mesmos metros de mundo.
    const andou = new Fogo(L, L, [f.origem[0] + 3, f.origem[1] - 2], 7, fogoJson);
    andou.copiarSobreposicaoDe(f, 3, -2);
    expect(voo(andou)).toEqual(voo(f));
    for (let t = 0; t < 2000; t++) { nova.passo(0.1, VENTANIA); g.passo(0.1, VENTANIA); }
    expect([...nova.queimado]).toEqual([...g.queimado]);
    expect(nova.brasas.voando.length).toBe(g.brasas.voando.length);
  });
});
