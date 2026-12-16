import { describe, expect, it } from 'vitest';
import defsJson from '../src/data/necessidades.json';
import calendario from '../src/data/calendario.json';
import { Necessidades, fraseDaMorte, type DefsNecessidades } from '../src/sim/necessidades';
import {
  COMIDAS,
  Comidos,
  decidirComer,
  ehToxico,
  escondidoPorComido,
  fomeDaMordida,
  naBeira,
  nomeDoItem,
  procurarNoBuffer,
  seCome,
} from '../src/sim/comer';
import {
  ESPECIES_FRUTO,
  contagemVazia,
  estadoDoFruto,
  fenologiaDe,
  novosBuffersFruto,
  pontosDoFruto,
  preencherFrutos,
  sorteiosDoFruto,
  PASSO_FRUTO,
} from '../src/sim/frutos';

const DEFS = defsJson as unknown as DefsNecessidades;
const C = DEFS.comer;
const S_DIA = calendario.escala.segundos_reais_por_dia;

/** Uma moita com fruto em volta da origem, baixa (ao alcance), num chão plano em y = 0. */
function moita(especie: string, alturaAncora = 0.5): number[] {
  const out: number[] = [];
  const ancoras = [[0, alturaAncora, 0], [0.3, alturaAncora, 0.2], [-0.2, alturaAncora, -0.3]];
  pontosDoFruto({ especie, ancoras, x: 0.2, y: 0, z: 0.1, giro: 0, escala: [1, 1, 1], balanco: 0 }, () => 0, null, out);
  return out;
}

/** Uma fração do ano em que algum fruto do buffer está maduro na planta. */
function fracaoMadura(p: number[]): number {
  for (let f = 0; f < 1; f += 0.002) {
    const c = contagemVazia();
    preencherFrutos(p, f, novosBuffersFruto(p.length / PASSO_FRUTO), c);
    if (c.maduro > 0) return f;
  }
  throw new Error('nenhum maduro');
}

const vis = (p: number[], f: number, comidos?: Comidos): number =>
  preencherFrutos(p, f, novosBuffersFruto(p.length / PASSO_FRUTO), undefined, undefined,
    comidos ? (s, x, z, fase) => escondidoPorComido(comidos, s, x, z, fase) : null);

describe('comer e beber (E2)', () => {
  it('o registro marca comestível e tóxico das F1/F2 (a pinha não se come)', () => {
    for (const e of ['macieira', 'pereira', 'castanheiro', 'amora', 'mirtilo', 'cenoura', 'boleto', 'ostra']) {
      expect(seCome(e), e).toBe(true);
      expect(ehToxico(e), e).toBe(false);
    }
    for (const e of ['azevinho', 'mata_moscas']) expect(ehToxico(e), e).toBe(true);
    expect(seCome('conifera')).toBe(false);
    // Toda espécie comível tem fenologia na camada de fruto.
    for (const e of Object.keys(COMIDAS)) if (seCome(e) && ESPECIES_FRUTO.includes(e)) expect(fenologiaDe(e)).not.toBeNull();
    expect(nomeDoItem('macieira')).toBe('MAÇÃ');
    expect(nomeDoItem('cenoura')).toBe('RAIZ DE CENOURA');
  });

  it('comer repõe a fome', () => {
    const n = new Necessidades(DEFS, S_DIA);
    n.fome = 0.4;
    n.comer(fomeDaMordida(C, 'macieira'));
    expect(n.fome).toBeCloseTo(0.4 + C.fome_por_mordida.macieira, 6);
    n.comer(fomeDaMordida(C, 'tilia_inexistente'));
    expect(n.fome).toBeCloseTo(0.4 + C.fome_por_mordida.macieira + C.fome_por_mordida.padrao, 6);
    // Comendo, a fome não zera: a vida não cai por fome em 3 dias de jogo com uma mordida por minuto.
    const m = new Necessidades(DEFS, S_DIA);
    for (let t = 0; t < 3 * S_DIA; t += 1) {
      m.passo(1, 'andando');
      if (t % 60 === 0) m.comer(fomeDaMordida(C, 'amora'));
      m.sede = 1;
      m.sono = 1;
    }
    expect(m.fome).toBeGreaterThan(0);
    expect(m.vida).toBe(1);
  });

  it('o tóxico faz mal: tira vida, não repõe fome e pode matar', () => {
    const n = new Necessidades(DEFS, S_DIA);
    n.fome = 0.5;
    expect(fomeDaMordida(C, 'mata_moscas')).toBe(C.toxico_fome);
    n.comer(fomeDaMordida(C, 'mata_moscas'), C.toxico_vida);
    expect(n.vida).toBeCloseTo(1 - C.toxico_vida, 6);
    expect(n.fome).toBeCloseTo(0.5 + C.toxico_fome, 6);
    let morreu = false;
    for (let i = 0; i < 20 && !morreu; i++) morreu = n.comer(0, C.toxico_vida);
    expect(morreu).toBe(true);
    expect(n.morta).toBe(true);
    expect(fraseDaMorte(n.causa)).toBe('MORREU ENVENENADO');
  });

  it('bebe na beira de qualquer água e beber repõe a sede', () => {
    // Água a partir de x = 5 (rio, lago ou poça: só a profundidade importa).
    const prof = (x: number): number => (x >= 5 ? 0.3 : 0);
    expect(naBeira(prof, 4.2, 0, C.beira)).toBe(true);
    expect(naBeira(prof, 5.5, 0, C.beira)).toBe(true);
    expect(naBeira(prof, 2, 0, C.beira)).toBe(false);
    const n = new Necessidades(DEFS, S_DIA);
    n.sede = 0.1;
    const base = { ligada: true, morta: false, parada: true, paradaS: 1, desdeMordidaS: 0, fome: 1, sede: n.sede, naBeira: true, temComida: false };
    expect(decidirComer(base, C)).toBe('beber');
    expect(decidirComer({ ...base, naBeira: false }, C)).toBe('nada');
    for (let t = 0; t < 10; t += 1 / 60) n.beber(1 / 60, C.sede_por_segundo);
    expect(n.sede).toBe(1);
    // Cheia, não bebe mais.
    expect(decidirComer({ ...base, sede: 1 }, C)).toBe('nada');
  });

  it('só come parada há tempo, com fome e no ritmo da mordida', () => {
    const base = { ligada: true, morta: false, parada: true, paradaS: 1, desdeMordidaS: 5, fome: 0.5, sede: 1, naBeira: false, temComida: true };
    expect(decidirComer(base, C)).toBe('morder');
    expect(decidirComer({ ...base, parada: false }, C)).toBe('nada');
    expect(decidirComer({ ...base, paradaS: C.parado_para_agir / 2 }, C)).toBe('nada');
    expect(decidirComer({ ...base, desdeMordidaS: 0 }, C)).toBe('nada');
    expect(decidirComer({ ...base, fome: 1 }, C)).toBe('nada');
    expect(decidirComer({ ...base, morta: true }, C)).toBe('nada');
  });

  it('acha o comível maduro ao alcance; o da copa alta fica fora', () => {
    const p = moita('amora');
    const f = fracaoMadura(p);
    const vazio = new Comidos();
    const a = procurarNoBuffer(p, f, 0, 0, 0, C.alcance, C.alcance_alto, ESPECIES_FRUTO, vazio, null);
    expect(a?.especie).toBe('amora');
    expect(a!.d).toBeLessThanOrEqual(C.alcance);
    // Longe: nada.
    expect(procurarNoBuffer(p, f, 10, 0, 10, C.alcance, C.alcance_alto, ESPECIES_FRUTO, vazio, null)).toBeNull();
    // No alto (fruto a 4 u, sem ter caído): fora do alcance.
    const alto = moita('amora', 4);
    const fa = fracaoMadura(alto);
    const g = procurarNoBuffer(alto, fa, 0, 0, 0, C.alcance, C.alcance_alto, ESPECIES_FRUTO, vazio, null);
    if (g) {
      // Só se o achado for um caído (no chão, ao alcance).
      const o = Array.from({ length: alto.length / PASSO_FRUTO }, (_, i) => i).find((i) => (alto[i * PASSO_FRUTO + 11] | 0) === g.semente)!;
      const fen = fenologiaDe(alto[o * PASSO_FRUTO + 10])!;
      expect(estadoDoFruto(fen, fa, ...sorteiosDoFruto(g.semente)).fase).toBe('chao');
    }
    // A pinha nunca.
    const pinha = moita('conifera');
    for (let fr = 0; fr < 1; fr += 0.01) {
      expect(procurarNoBuffer(pinha, fr, 0, 0, 0, 5, 5, ESPECIES_FRUTO, vazio, null)).toBeNull();
    }
  });

  it('o comido some da planta e volta pela regra da janela', () => {
    const p = moita('amora');
    const f = fracaoMadura(p);
    const comidos = new Comidos();
    const antes = vis(p, f, comidos);
    const a = procurarNoBuffer(p, f, 0, 0, 0, C.alcance, C.alcance_alto, ESPECIES_FRUTO, comidos, null)!;
    comidos.marcar(a.semente, a.x, a.z);
    // Some do desenho e da procura.
    expect(vis(p, f, comidos)).toBe(antes - 1);
    const b = procurarNoBuffer(p, f, 0, 0, 0, C.alcance, C.alcance_alto, ESPECIES_FRUTO, comidos, null);
    expect(b === null || b.semente !== a.semente || b.x !== a.x).toBe(true);
    // Fica sumido enquanto ainda estaria comível neste ciclo...
    const idx = Array.from({ length: p.length / PASSO_FRUTO }, (_, i) => i).find((i) => (p[i * PASSO_FRUTO + 11] | 0) === a.semente)!;
    const fen = fenologiaDe(p[idx * PASSO_FRUTO + 10])!;
    const h = sorteiosDoFruto(a.semente);
    let fora = f;
    while (['maduro', 'chao'].includes(estadoDoFruto(fen, fora % 1, ...h).fase)) {
      expect(comidos.tem(a.semente, a.x, a.z)).toBe(true);
      vis(p, fora % 1, comidos);
      fora += 0.004;
    }
    // ...e o calendário o leva para fora: o registro o esquece (sem memória nova).
    vis(p, fora % 1, comidos);
    expect(comidos.tamanho).toBe(0);
    // No ano seguinte, na mesma fração, ele está de volta.
    expect(vis(p, f, comidos)).toBe(antes);
  });

  it('desligada, nada muda: sem decisão, sem nada escondido', () => {
    const base = { ligada: false, morta: false, parada: true, paradaS: 9, desdeMordidaS: 9, fome: 0, sede: 0, naBeira: true, temComida: true };
    expect(decidirComer(base, C)).toBe('nada');
    // Sem registro (a opção desligada limpa o registro), o desenho é o de antes.
    const p = moita('mirtilo');
    for (let f = 0; f < 1; f += 0.05) {
      const sem = preencherFrutos(p, f, novosBuffersFruto(p.length / PASSO_FRUTO));
      expect(vis(p, f, new Comidos())).toBe(sem);
    }
  });
});
