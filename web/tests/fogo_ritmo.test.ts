/** O fogo é lento e cresce aos poucos (operador): a fagulha fica pequena por um tempo que se percebe, a frente anda devagar e cada combustível arde muito. */
import { describe, expect, it } from 'vitest';
import fogoJson from '../../dados/fogo.json';
import { forcaDaChama } from '../src/sim/chama';
import { AMBIENTE_NEUTRO, type AmbienteFogo, type BiomaFogo, Fogo, fichaDaCelula } from '../src/sim/fogo';

const SEMENTES = [42, 7, 1234, 99], L = 41, MEIO = 20 * L + 20;
const VERAO: AmbienteFogo = { ...AMBIENTE_NEUTRO, secura: 0.9, crescimento: 0 };
const vento = (x: number): AmbienteFogo => ({ ...VERAO, vento: { x, y: 0 } });
/** Sem brasa, que salta longe por sorte: aqui se mede a frente. */
const SEM_BRASA = { ...fogoJson, brasa: { ...fogoJson.brasa, chance_capim: 0, chance_arbusto: 0, chance_arvore: 0 } };

function aceso(semente: number, bioma: BiomaFogo, arvore: string | null = null, cfg: unknown = SEM_BRASA): Fogo {
  const f = new Fogo(L, L, [semente % 50, -3], semente, cfg);
  for (let i = 0; i < L * L; i++) f.definirCelula({ x: i % L, y: Math.floor(i / L) }, fichaDaCelula(bioma, arvore, bioma === 'floresta', fogoJson));
  f.acender({ x: 20, y: 20 }, VERAO);
  return f;
}
const tocadas = (f: Fogo): number[] => [...f.queimado.keys()].filter((i) => f.queimado[i] > 0);
const largura = (f: Fogo): number => { const x = tocadas(f).map((i) => i % L), z = tocadas(f).map((i) => Math.floor(i / L)); return 1 + Math.max(Math.max(...x) - Math.min(...x), Math.max(...z) - Math.min(...z)); };
/** O segundo em que o fogo passa de `m` metros de largura. */
function ate(f: Fogo, m: number, amb: AmbienteFogo): number {
  let t = 0;
  for (; t < 900 && largura(f) < m; t += 0.5) f.passo(0.5, amb);
  return t;
}

describe('o ritmo do fogo', () => {
  it.each((['campo', 'charneca', 'urzal', 'floresta'] as const).flatMap((b) => SEMENTES.map((s) => [b, s] as const)))('no mato seco, uma célula só por uns 10 s ou mais, e 10 m só perto de 1 min (%s, semente %i)', (bioma, s) => {
    for (const [v, um, dez] of [[0, 12, 50], [0.3, 11, 45], [1, 9, 35]] as const) {
      const f = aceso(s, bioma), sai = ate(f, 2, vento(v)), larga = sai + ate(f, 10, vento(v));
      expect(sai, `vento ${v}`).toBeGreaterThan(um);
      expect(larga, `vento ${v}`).toBeGreaterThan(dez);
      // Lento, mas anda: a mata é a que mais demora.
      expect(larga, `vento ${v}`).toBeLessThan(bioma === 'floresta' ? 140 : 80);
    }
  });

  it.each(SEMENTES)('o vento forte acelera a frente a favor dele, sem voltar a 1 m por segundo (semente %i)', (s) => {
    const em = (v: number): number => {
      const f = aceso(s, 'campo');
      let t = 0;
      for (; t < 900 && !tocadas(f).some((i) => i % L >= 32); t += 0.5) f.passo(0.5, vento(v));
      return t;
    };
    expect(em(1)).toBeLessThan(0.8 * em(0));
    expect(em(1)).toBeGreaterThan(40);
  });

  it.each(SEMENTES)('a fagulha nasce fraca e a chama cresce sem salto até a cheia (semente %i)', (s) => {
    for (const arvore of [null, 'mata']) {
      const f = aceso(s, 'campo', arvore), cheia = f.calorCheio(MEIO);
      expect(f.calor[MEIO]).toBeLessThan(0.2 * cheia);
      let antes = f.calor[MEIO], t = 0;
      for (; f.calor[MEIO] < cheia - 1e-6 && t < 60; t += 0.5) {
        f.passo(0.5, VERAO);
        expect(f.calor[MEIO]).toBeGreaterThanOrEqual(antes);
        expect(f.calor[MEIO] - antes).toBeLessThan(0.1 * cheia);
        antes = f.calor[MEIO];
      }
      expect(t).toBeGreaterThan(8);
      expect(t).toBeLessThan(20);
    }
  });

  it.each(SEMENTES)('a chama que se vê cresce com a fagulha e só baixa perto do fim do capim (semente %i)', (s) => {
    const f = aceso(s, 'campo'), vista: number[] = [];
    f.carga.arbusto[MEIO] = f.resta.arbusto[MEIO] = 0;
    for (let t = 0; f.calor[MEIO] > 0 && t < 60; t += 0.1) { vista.push(forcaDaChama(f, MEIO)); f.passo(0.1, VERAO); }
    const pico = Math.max(...vista), onde = vista.indexOf(pico);
    expect(vista[0]).toBeLessThan(0.5 * pico);
    expect(onde).toBeGreaterThan(60);
    for (let k = 1; k <= onde; k++) expect(vista[k]).toBeGreaterThanOrEqual(vista[k - 1] - 1e-6);
    // Aos 10 s ainda é mais da metade da maior.
    expect(vista[100]).toBeGreaterThan(0.5 * pico);
    expect(vista.at(-1)).toBeLessThan(0.1);
  });

  it('o capim arde uns 15 s, o arbusto perto de 1 min e a árvore, 2 a 3 min', () => {
    const dura = (ficha: Partial<Record<'capim' | 'arbusto' | 'arvore', number>>): number => {
      const f = new Fogo(1, 1, [0, 0], 1, fogoJson);
      f.definirCelula({ x: 0, y: 0 }, { capim: 0, arbusto: 0, arvore: 0, umidade: 0.1, ...ficha });
      f.acender({ x: 0, y: 0 }, VERAO);
      let t = 0;
      for (; t < 900 && f.queimando(); t += 0.1) f.passo(0.1, VERAO);
      return t;
    };
    const capim = dura({ capim: 1 }), arbusto = dura({ capim: 1, arbusto: 0.5 }), arvore = dura({ capim: 1, arbusto: 0.5, arvore: 1 });
    // Os 15 s e mais uns dois até a chama baixar.
    expect([capim > 16 && capim < 20, arbusto > 40 && arbusto < 60, arvore > 120 && arvore < 180], `${capim} ${arbusto} ${arvore}`).toEqual([true, true, true]);
  });

  it('o sopro curto de um pulo não apaga a fagulha no verde; o vento forte que dura, sim', () => {
    const verde: AmbienteFogo = { ...VERAO, secura: 0.3 }, forte = { ...verde, vento: { x: 0.9, y: 0 } };
    for (const s of SEMENTES) {
      const [pulo, dura] = [aceso(s, 'campo'), aceso(s, 'campo')];
      for (const f of [pulo, dura]) f.passo(0.5, verde);
      pulo.passo(0.4, forte);
      dura.passo(3, forte);
      expect([pulo.queimando(), dura.queimando()]).toEqual([1, 0]);
    }
  });

  it.each(SEMENTES)('o mato que esquentou e não pegou esfria no mesmo passo lento, em segundos (semente %i)', (s) => {
    const f = aceso(s, 'campo'), ao_lado = MEIO + 1;
    for (let t = 0; t < 8; t += 0.1) f.passo(0.1, VERAO);
    f.restaurar(MEIO, 0, 0, 0);
    f.calor[MEIO] = 0;
    const quente = f.aquecimento[ao_lado];
    expect(quente).toBeGreaterThan(0.1);
    for (let t = 0; t < 1; t += 0.1) f.passo(0.1, VERAO);
    expect(quente - f.aquecimento[ao_lado]).toBeCloseTo(0.1, 1);
    for (let t = 0; t < 15; t += 0.1) f.passo(0.1, VERAO);
    expect(f.aquecimento[ao_lado]).toBe(0);
    expect(f.queimando()).toBe(0);
  });

  it('a brasa só sai da chama crescida', () => {
    const sempre = { ...fogoJson, brasa: { ...fogoJson.brasa, chance_capim: 1, chance_arbusto: 1, chance_arvore: 1 } };
    for (const s of SEMENTES) {
      const f = aceso(s, 'campo', null, sempre);
      let t = 0;
      for (; t < 60 && !f.brasas.voando.length; t += 0.1) f.passo(0.1, VERAO);
      expect(t).toBeGreaterThan(5);
      expect(t).toBeLessThan(15);
      expect(f.calor[MEIO]).toBeGreaterThan(0.45);
      // Uma por célula.
      for (let k = 0; k < 20; k++) f.passo(0.1, VERAO);
      expect(f.brasas.voando.length).toBeLessThanOrEqual(1);
    }
  });

  it('a cinza que rebrota ao lado da árvore em chamas não pega fogo de novo', () => {
    // Os dias no passo do jogo: a árvore arde tempo bastante para os primeiros fios voltarem.
    const amb = { ...VERAO, crescimento: 1.5, dias: 0.5 / 386 };
    for (const s of SEMENTES) {
      const f = aceso(s, 'campo'), vezes = new Uint8Array(L * L), ardia = new Uint8Array(L * L);
      for (const x of [19, 22]) f.definirCelula({ x, y: 20 }, fichaDaCelula('campo', 'mata', false, fogoJson));
      for (let t = 0; t < 260; t += 0.5) {
        f.passo(0.5, amb);
        for (let i = 0; i < L * L; i++) { const arde = Number(f.calor[i] > 0); if (arde > ardia[i]) vezes[i]++; ardia[i] = arde; }
      }
      expect(tocadas(f).length).toBeGreaterThan(50);
      expect(Math.max(...vezes)).toBe(1);
    }
  });

  it('a célula que volta à vista ardendo traz a chama da idade dela', () => {
    for (const idade of [0, 4, 60]) {
      const vivo = aceso(7, 'campo', 'mata'), volta = aceso(7, 'campo', 'mata'), i = MEIO + 15;
      vivo.passo(0.1, VERAO);
      vivo.acender({ x: 35, y: 20 }, VERAO);
      for (let t = 0; t < idade * 10; t++) vivo.passo(0.1, VERAO);
      volta.relogio = 200;
      volta.reacender(i, 200 - idade, true);
      expect(volta.calor[i]).toBeCloseTo(vivo.calor[i], 1);
    }
  });
});
