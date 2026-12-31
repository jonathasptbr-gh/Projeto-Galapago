import { describe, expect, it } from 'vitest';
import aguaJson from '../../dados/agua.json';
import type { Agua } from '../src/sim/agua';
import { chover } from '../src/sim/chuva_agua';
import { herdarSobreposicao } from '../src/sim/continuidade';
import { origemDoSelo } from '../src/mundo_chunks';
import { janela, planicieDaJanela } from './apoio/agua';

/**
 * A7d e B1 em janelas reais: 150 s de tempestade e a troca de janela na chuva.
 * Cada tempestade (e cada troca) é simulada uma vez, com as medidas por passo
 * do B1 na mesma passada; os casos só leem o resultado, e cada um roda sozinho.
 * As regras do solo, das poças e das bacias estão em `agua_solo_absorve` e `agua_depressao_enche`.
 */

const [OX, OZ] = origemDoSelo(42);
function janelaMedida(ox: number, oz: number) {
  const j = janela(ox, oz);
  // As células de rio e lago são as mesmas a simulação inteira (a cheia só muda o nível).
  const rio = new Uint8Array(j.agua.agua.length);
  for (const i of j.agua.rios.keys()) rio[i] = 1;
  return { ...j, rio, ...planicieDaJanela(j.origem, j.agua) };
}
type Janela = ReturnType<typeof janelaMedida>;

/** Terra a mais de 3 células do rio/mar e da borda (a cheia da A7e empurra água na margem). */
function longeDoRio({ agua: { largura: w, altura: h }, rio }: Janela): Uint8Array {
  const m = new Uint8Array(w * h);
  for (let z = 1; z < h - 1; z++) for (let x = 1; x < w - 1; x++) {
    let ok = true;
    for (let dz = -3; dz <= 3 && ok; dz++) for (let dx = -3; dx <= 3 && ok; dx++) {
      const xx = x + dx, zz = z + dz;
      if (xx >= 0 && zz >= 0 && xx < w && zz < h && rio[zz * w + xx]) ok = false;
    }
    m[z * w + x] = ok ? 1 : 0;
  }
  return m;
}
/** Quanto a superfície da água passa da vizinha MAIS ALTA (o monte, a "bolha"). */
function monte(g: Agua, i: number): number {
  let alta = -Infinity;
  for (const d of [1, -1, g.largura, -g.largura]) alta = Math.max(alta, g.fundo(i + d) + g.agua[i + d]);
  return g.fundo(i) + g.agua[i] - alta;
}

interface Tempestade {
  jan: Janela;
  /** B1, longe do rio: a maior subida de uma célula num passo e o maior monte. */
  salto: number;
  maiorMonte: number;
  /** B1: a maior subida do volume num passo na terra que não alaga, e a chuva de um passo na janela inteira. */
  saltoTotal: number;
  pulsoMax: number;
}
const tempestades = new Map<string, Tempestade>();
/** 150 s de tempestade na janela do início + (dx, dz). */
function tempestade(dx: number, dz: number): Tempestade {
  const chave = `${dx},${dz}`;
  const memo = tempestades.get(chave);
  if (memo) return memo;
  const jan = janelaMedida(OX + dx, OZ + dz);
  const { agua: g, rio, alagavel } = jan;
  const longe = longeDoRio(jan);
  const pulsoMax = g.celulasTerra() * aguaJson.campo.chuva_vazao / 30;
  const antes = Float32Array.from(g.agua);
  let salto = 0, maiorMonte = 0, totalAntes = 0, saltoTotal = 0;
  for (let k = 0; k < 150 * 30; k++) {
    chover(g, 1, 1 / 30, k);
    g.passo(1 / 30);
    const agua = g.agua;
    let total = 0;
    for (let i = 0; i < agua.length; i++) {
      if (rio[i]) continue;
      if (!alagavel[i]) total += agua[i];
      if (!longe[i]) continue;
      salto = Math.max(salto, agua[i] - antes[i]);
      if (k % 5 === 0 && agua[i] >= 0.02) maiorMonte = Math.max(maiorMonte, monte(g, i));
    }
    if (k > 0) saltoTotal = Math.max(saltoTotal, total - totalAntes);
    totalAntes = total;
    antes.set(agua);
  }
  const t = { jan, salto, maiorMonte, saltoTotal, pulsoMax };
  tempestades.set(chave, t);
  return t;
}

function medir({ agua: g, rio }: Janela, filtro: (x: number) => boolean, fora?: Uint8Array) {
  let terra = 0, molhada = 0, funda = 0, maior = 0;
  for (let i = 0; i < g.agua.length; i++) {
    const x = i % g.largura;
    if (rio[i] || !filtro(x) || fora?.[i]) continue;
    terra++;
    if (g.agua[i] > 0.006) molhada++;
    if (g.agua[i] > 0.05) funda++;
    maior = Math.max(maior, g.agua[i]);
  }
  return { molhada: molhada / terra, funda: funda / terra, maior };
}
const janelaToda = (): boolean => true;

/**
 * A troca na chuva: a janela 16 u a leste herda a tempestade, medida ao chegar
 * e depois de mais 5 s de chuva. A faixa nova são as últimas 16 colunas.
 */
function trocar(dx: number, dz: number) {
  const a = tempestade(dx, dz).jan;
  const b = janelaMedida(OX + dx + 16, OZ + dz);
  herdarSobreposicao(a, b);
  const g = b.agua;
  const naFaixa = (x: number): boolean => x >= g.largura - 16;
  const foraDaFaixa = (x: number): boolean => x < g.largura - 16;
  let maiorMonte = 0;
  for (let i = 0; i < g.agua.length; i++) {
    if (b.rio[i]) continue;
    const x = i % g.largura, z = (i - x) / g.largura;
    if (x > 0 && z > 0 && x < g.largura - 1 && z < g.altura - 1 && g.agua[i] >= 0.02) maiorMonte = Math.max(maiorMonte, monte(g, i));
  }
  const chegada = {
    encharque: g.encharque,
    maior: medir(b, janelaToda).maior,
    maiorMonte,
    comum: medir(b, foraDaFaixa),
    // A chuva da faixa se compara com a do resto fora da planície: a
    // planície já alagada pela cheia (N6) não é poça de chuva.
    comumChuva: medir(b, foraDaFaixa, b.alagavel),
    faixa: medir(b, naFaixa),
    faixaChuva: medir(b, naFaixa, b.alagavel),
  };
  for (let k = 0; k < 5 * 30; k++) {
    chover(g, 1, 1 / 30, k);
    g.passo(1 / 30);
  }
  return { ...chegada, depois: medir(b, naFaixa), depoisChuva: medir(b, naFaixa, b.alagavel) };
}
const trocas = new Map<string, ReturnType<typeof trocar>>();
function troca(dx: number, dz: number): ReturnType<typeof trocar> {
  const chave = `${dx},${dz}`;
  if (!trocas.has(chave)) trocas.set(chave, trocar(dx, dz));
  return trocas.get(chave)!;
}

// Pela regra, em várias janelas em volta do início.
const JANELAS = [[0, 0], [48, 16], [-48, 0], [0, -48]] as const;
/** As janelas de onde se anda 16 u na chuva. */
const COM_TROCA = [[0, 0], [-48, 0], [0, -48]] as const;

describe('janela real em tempestade: a poça cresce aos poucos', () => {
  // Antes: 8,8–13 cm numa célula num passo e montes de 5–6 cm.
  // N6: a planície aluvial alaga na cheia por regra — a cheia que transborda
  // nela num passo não é chuva nascendo: o volume por passo conta a terra
  // fora dela.
  it.each(JANELAS)('150 s de tempestade na janela %i,%i do início: nenhum salto por passo nem monte de água longe do rio', (dx, dz) => {
    const t = tempestade(dx, dz);
    expect(t.salto).toBeLessThan(0.025);
    // A enxurrada da encosta íngreme tem marola de ~3 cm (já era 2,5 cm antes
    // do B1); o monte da poça que nascia era de 6–11 cm.
    expect(t.maiorMonte).toBeLessThan(0.04);
    // O volume da terra não sobe num passo mais que a chuva da janela inteira.
    expect(t.saltoTotal).toBeLessThan(t.pulsoMax);
  });

  it.each(COM_TROCA)('troca na janela %i,%i: a chuva guardada não nasce num ponto', (dx, dz) => {
    const t = troca(dx, dz);
    // Antes: 7,7 u numa célula da faixa nova.
    expect(t.maior).toBeLessThanOrEqual(medir(tempestade(dx, dz).jan, janelaToda).maior + 0.01);
    expect(t.maiorMonte).toBeLessThan(0.03);
  });
});

describe('janela real: alagamento limitado e faixa nova já alagada', () => {
  // Fora da planície aluvial (que alaga por regra, N6) a chuva não afoga o
  // mapa; dentro dela, parte fica funda.
  it.each(COM_TROCA)('150 s de tempestade na janela %i,%i: poças e alagamento, sem cobrir o mapa (antes: 29% fundo, 0,9 u)', (dx, dz) => {
    const a = tempestade(dx, dz).jan;
    const m = medir(a, janelaToda, a.alagavel);
    // Medido: 6–7% (a encosta das colinas não segura poça).
    expect(m.molhada).toBeGreaterThan(0.04);
    expect(m.funda).toBeLessThan(0.15);
    expect(m.maior).toBeLessThan(0.4);
    let np = 0, fp = 0;
    for (let i = 0; i < a.planicie.length; i++) {
      if (!a.planicie[i] || a.rio[i]) continue;
      np++;
      if (a.agua.agua[i] > 0.05) fp++;
    }
    // Medido: 13–16% da planície fica funda (> 5 cm).
    if (np > 100) expect(fp / np, 'planície alaga').toBeGreaterThan(0.08);
  });

  it.each(COM_TROCA)('andando na chuva a partir da janela %i,%i: a faixa nova chega com poças e alagamento, não seca', (dx, dz) => {
    const t = troca(dx, dz);
    expect(t.encharque).toBe(tempestade(dx, dz).jan.agua.encharque);
    expect(t.faixaChuva.molhada).toBeGreaterThan(t.comumChuva.molhada * 0.35);
    // A chuva guardada chega às bacias da faixa já no nível (B1): nenhum
    // ponto acima do resto da janela (antes, 7,5 u³ numa célula só — a
    // "nascente" — e o que passa do nível do rio é sorvido).
    expect(t.faixa.maior).toBeLessThanOrEqual(t.comum.maior + 0.01);
    expect(t.depoisChuva.molhada).toBeGreaterThan(t.comumChuva.molhada * 0.35);
  });

  it('alguma das três faixas novas tem água funda', () => {
    // Nem toda faixa de 16 u tem bacia: a exigência vale sobre as três.
    expect(COM_TROCA.some(([dx, dz]) => {
      const t = troca(dx, dz);
      return t.faixa.funda > 0 && t.depois.funda > 0;
    })).toBe(true);
  });
});
