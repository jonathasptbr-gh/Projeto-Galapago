import { describe, expect, it } from 'vitest';
import aguaJson from '../src/data/agua.json';
import terrenosJson from '../src/data/terrenos.json';
import { Agua, EVAPORA, EVAPORA_ENCHARCADO } from '../src/sim/agua';
import {
  BOLSAO_MAX, CICLO_CHUVA, ENCHARCA_S, ESCOA_MAX, RAIO_SEM_BOLSAO, SECA_SOLO_S, TETO_CHUVA,
  atualizarEncharque, bolsoesDaJanela, capacidadeBolsao, chover, escoamento, fatorBolsao, pulsoChuva, tetoChuva,
} from '../src/sim/chuva_agua';
import { gerarJanela } from '../src/sim/mapa/janela';
import { PASSO_BACIA } from '../src/sim/mapa/bacia';
import { descreverBacia, type Passagem } from '../src/sim/mapa/hidrografia';
import { baseJogo } from '../src/sim/mapa/relevo';
import { herdarSobreposicao } from '../src/sim/continuidade';
import type { Terrenos } from '../src/sim/mundo';
import {
  campoAguaDaJanela, gerarVegetacaoDaJanela, mundoDaJanela, origemDoSelo, superficieDaJanela,
} from '../src/mundo_chunks';

/** `segundos` de chuva (ou sem chuva, intensidade 0) a 30 passos por segundo. */
function chuva(g: Agua, intensidade: number, segundos: number, passo = { n: 0 }): void {
  for (let k = 0; k < Math.round(segundos * 30); k++) {
    chover(g, intensidade, 1 / 30, passo.n++);
    g.passo(1 / 30);
  }
}

/** Bacia rasa em x = 6 (o chão sobe 0,05 por célula para os lados). */
function bacia(largura = 13, altura = 5): Agua {
  const g = new Agua(largura, altura);
  for (let z = 0; z < altura; z++) for (let x = 0; x < largura; x++) {
    g.definirChao({ x, y: z }, Math.abs(x - 6) * 0.05 + Math.abs(z - 2) * 0.05);
  }
  return g;
}

describe('A7d — o solo absorve: chão molhado, poça rasa, alagamento', () => {
  it('o encharque sobe com a chuva e seca sem ela; a chuva só corre com o solo encharcado', () => {
    let s = 0;
    for (let k = 0; k < ENCHARCA_S * 30; k++) s = atualizarEncharque(s, 1, 1 / 30);
    expect(s).toBeCloseTo(1, 6);
    for (let k = 0; k < (SECA_SOLO_S / 2) * 30; k++) s = atualizarEncharque(s, 0, 1 / 30);
    expect(s).toBeCloseTo(0.5, 6);
    expect(atualizarEncharque(Number.NaN, 1, Number.NaN)).toBe(0);
    // Três estágios: seco absorve tudo; as poças rasas antes do alagamento.
    expect(escoamento(0.4)).toBe(0);
    expect(fatorBolsao(0.4)).toBeGreaterThan(0.5);
    expect(escoamento(1)).toBeCloseTo(ESCOA_MAX, 9);
    expect(ESCOA_MAX).toBeLessThan(0.5);
  });

  it('nos primeiros segundos de chuva o chão absorve: nada empoça, nem na bacia', () => {
    const g = bacia();
    chuva(g, 1, 10);
    expect(g.total()).toBe(0);
    expect(g.encharque).toBeCloseTo(10 / ENCHARCA_S, 3);
  });

  it('a microdepressão junta a chuva dela e das vizinhas até a borda, e não transborda', () => {
    const g = new Agua(9, 9);
    const cap = new Float32Array(81);
    cap[4 * 9 + 4] = BOLSAO_MAX;
    g.bolsao = cap;
    g.encharque = 0.45; // poças rasas sim, escoamento ainda não
    const pulso = pulsoChuva(1, 1 / 30);
    for (let k = 0; k < CICLO_CHUVA; k++) chover(g, 1, 1 / 30, k);
    // Ela e as quatro vizinhas: cinco pulsos por ciclo.
    expect(g.agua[4 * 9 + 4]).toBeCloseTo(5 * pulso, 9);
    // Dois minutos só de poça rasa (o solo ainda absorve o resto).
    for (let k = 0; k < 120 * 30; k++) {
      g.chuvaEmFaixa(k % CICLO_CHUVA, CICLO_CHUVA, pulso, 0, 1);
      g.passo(1 / 30);
    }
    expect(g.agua[4 * 9 + 4]).toBeLessThanOrEqual(BOLSAO_MAX + 1e-6);
    expect(g.agua[4 * 9 + 4]).toBeGreaterThan(BOLSAO_MAX * 0.95);
    // Mais funda que ESCOA_MIN e mesmo assim parada: não transborda.
    for (const v of [3 * 9 + 4, 5 * 9 + 4, 4 * 9 + 3, 4 * 9 + 5, 0]) expect(g.agua[v]).toBe(0);
  });

  it('a chuva guardada tem teto: a tempestade longa não alaga sem fim', () => {
    const g = bacia(41, 41);
    const teto = tetoChuva(1, g.celulasTerra());
    expect(teto).toBeCloseTo(TETO_CHUVA * 41 * 41, 6);
    chuva(g, 1, 120);
    const aos120 = g.total();
    chuva(g, 1, 480);
    // Não passa do teto (mais um pulso de folga) e não cresce mais.
    expect(g.retido).toBeLessThanOrEqual(teto + 41 * 41 * pulsoChuva(1, 1 / 30));
    expect(g.total()).toBeLessThanOrEqual(aos120 * 1.05 + 1e-6);
    // Chuva mais fraca, teto mais baixo.
    expect(tetoChuva(0.55, 100)).toBeCloseTo(0.55 * tetoChuva(1, 100), 9);
  });

  it('a chuva guardada cai com o que a terra perde; com o solo encharcado a água parada seca devagar', () => {
    const g = new Agua(5, 5);
    g.definirAgua({ x: 2, y: 2 }, 0.02);
    g.retido = 0.01;
    g.encharque = 1;
    g.passo(1);
    expect(g.agua[12]).toBeCloseTo(0.02 - EVAPORA * EVAPORA_ENCHARCADO, 6);
    expect(g.retido).toBeCloseTo(0.01 * g.agua[12] / 0.02, 6);
    const seco = new Agua(5, 5);
    seco.definirAgua({ x: 2, y: 2 }, 0.02);
    seco.passo(1);
    expect(seco.agua[12]).toBeCloseTo(0.02 - EVAPORA, 6);
  });
});

describe('A7d — microdepressões do mundo', () => {
  it('a capacidade é do ponto de mundo (igual em qualquer janela) e some na encosta', () => {
    let com = 0;
    for (let z = 0; z < 60; z++) for (let x = 0; x < 60; x++) {
      const c = capacidadeBolsao(x + 0.5, z + 0.5, 42, 0);
      expect(c).toBe(capacidadeBolsao(x + 0.5, z + 0.5, 42, 0));
      expect(c).toBeGreaterThanOrEqual(0);
      expect(c).toBeLessThanOrEqual(BOLSAO_MAX);
      expect(capacidadeBolsao(x + 0.5, z + 0.5, 42, 0.2)).toBe(0);
      if (c > 0.005) com++;
    }
    // Manchas isoladas: uma minoria do chão.
    expect(com / 3600).toBeGreaterThan(0.03);
    expect(com / 3600).toBeLessThan(0.3);
  });

  it('a janela real tem poças rasas, mas não no rio nem na beira dele', () => {
    const [ox, oz] = origemDoSelo(42);
    const g = campoAguaDaJanela(gerarJanela(ox, oz, 42), aguaJson);
    expect(g.bolsao).not.toBeNull();
    const cap = g.bolsao!;
    let com = 0;
    for (let i = 0; i < cap.length; i++) {
      if (!(cap[i] > 0)) continue;
      com++;
      const x = i % g.largura, z = (i - x) / g.largura;
      for (let dz = -RAIO_SEM_BOLSAO; dz <= RAIO_SEM_BOLSAO; dz++) for (let dx = -RAIO_SEM_BOLSAO; dx <= RAIO_SEM_BOLSAO; dx++) {
        const xx = x + dx, zz = z + dz;
        if (xx < 0 || zz < 0 || xx >= g.largura || zz >= g.altura) continue;
        expect(g.rios.has(zz * g.largura + xx)).toBe(false);
      }
    }
    expect(com).toBeGreaterThan(100);
    // O campo de antes da janela é o mesmo do ponto de mundo.
    expect(bolsoesDaJanela(g, { x: ox, y: oz }, 42)).toEqual(cap);
  });
});

/**
 * N6 (decisão do líder, 2026-12-13): a planície aluvial é a terra que alaga
 * na cheia, por regra. `planicie`: células a menos do alcance + a rampa do
 * aterro de alguma baixada de passagem (a planície aterrada rente ao nível,
 * com o brejo e as lagoas). `alagavel`: a planície e a beira de 3 células da
 * água fixa — a mesma margem que a cheia da A7e empurra (B1 já a excluía).
 * Medido nas janelas do início (semente 42): só a máscara do brejo deixava
 * 15–17% de fundo fora dela; com a planície e a beira, 4–13%.
 */
function distLinha(l: Float64Array, x: number, z: number): number {
  let d = Infinity;
  for (let i = 0; i + 3 < l.length; i += 2) {
    const ax = l[i], az = l[i + 1], sx = l[i + 2] - ax, sz = l[i + 3] - az;
    const l2 = sx * sx + sz * sz;
    const u = l2 > 0 ? Math.max(0, Math.min(1, ((x - ax) * sx + (z - az) * sz) / l2)) : 0;
    d = Math.min(d, Math.hypot(x - ax - sx * u, z - az - sz * u));
  }
  return d;
}
function planicieDaJanela(origem: { x: number; y: number }, g: Agua): { planicie: Uint8Array; alagavel: Uint8Array } {
  const W = g.largura, H = g.altura;
  const passagens: Passagem[] = [];
  const g0 = Math.floor(origem.x / PASSO_BACIA) - 1, h0 = Math.floor(origem.y / PASSO_BACIA) - 1;
  for (let gx = g0; gx <= g0 + 2; gx++) for (let gz = h0; gz <= h0 + 2; gz++) {
    for (const r of descreverBacia(gx, gz, 42, baseJogo).rios) passagens.push(...r.passagens);
  }
  const planicie = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) {
    const x = origem.x + (i % W) + 0.5, z = origem.y + Math.floor(i / W) + 0.5;
    for (const pa of passagens) {
      if (x < pa.caixa[0] || x > pa.caixa[2] || z < pa.caixa[1] || z > pa.caixa[3]) continue;
      if (distLinha(pa.linha, x, z) < pa.alcance + pa.banda) { planicie[i] = 1; break; }
    }
  }
  const alagavel = Uint8Array.from(planicie);
  for (const [i] of g.rios) {
    const x0 = i % W, z0 = Math.floor(i / W);
    for (let dz = -3; dz <= 3; dz++) for (let dx = -3; dx <= 3; dx++) {
      const x = x0 + dx, z = z0 + dz;
      if (x >= 0 && z >= 0 && x < W && z < H) alagavel[z * W + x] = 1;
    }
  }
  return { planicie, alagavel };
}

describe('A7d — janela real: alagamento limitado e faixa nova já alagada', () => {
  const TERRENOS = terrenosJson as unknown as Terrenos;
  const [OX, OZ] = origemDoSelo(42);
  function janela(ox: number, oz: number) {
    const mapa = gerarJanela(ox, oz, 42);
    const v = gerarVegetacaoDaJanela(mapa);
    return {
      origem: { x: mapa.origem[0], y: mapa.origem[1] },
      mundo: mundoDaJanela(mapa, TERRENOS, v),
      superficie: superficieDaJanela(mapa, v),
      agua: campoAguaDaJanela(mapa, aguaJson),
    };
  }
  function medir(g: Agua, filtro: (x: number) => boolean, fora?: Uint8Array) {
    let terra = 0, molhada = 0, funda = 0, maior = 0;
    for (let i = 0; i < g.agua.length; i++) {
      const x = i % g.largura;
      if (g.rios.has(i) || !filtro(x) || fora?.[i]) continue;
      terra++;
      if (g.agua[i] > 0.006) molhada++;
      if (g.agua[i] > 0.05) funda++;
      maior = Math.max(maior, g.agua[i]);
    }
    return { molhada: molhada / terra, funda: funda / terra, maior };
  }

  // Pela regra, em várias janelas em volta do início: fora da planície
  // aluvial (que alaga por regra, N6) a chuva não afoga o mapa; dentro
  // dela, parte fica funda. De cada janela anda-se 16 u na chuva.
  // B9: um caso por janela (as três juntas passavam de 20 s no CI); a
  // exigência de alguma faixa funda continua valendo sobre as três, no
  // caso final, que lê o que cada janela mediu.
  const JANELAS_A7D = [[0, 0], [-48, 0], [0, -48]] as const;
  const faixaFunda = new Map<string, boolean>();
  it.each(JANELAS_A7D)('150 s de tempestade na janela %i,%i: poças e alagamento, sem cobrir o mapa (antes: 29% fundo, 0,9 u)', (dx, dz) => {
    {
      const a = janela(OX + dx, OZ + dz);
      const { planicie, alagavel } = planicieDaJanela(a.origem, a.agua);
      chuva(a.agua, 1, 150);
      const m = medir(a.agua, () => true, alagavel);
      expect(m.molhada, `${dx},${dz}`).toBeGreaterThan(0.1);
      expect(m.funda, `${dx},${dz}`).toBeLessThan(0.15);
      expect(m.maior, `${dx},${dz}`).toBeLessThan(0.4);
      let np = 0, fp = 0;
      for (let i = 0; i < planicie.length; i++) {
        if (!planicie[i] || a.agua.rios.has(i)) continue;
        np++;
        if (a.agua.agua[i] > 0.05) fp++;
      }
      // Medido: 39–44% da planície fica funda (> 5 cm).
      if (np > 100) expect(fp / np, `planície alaga ${dx},${dz}`).toBeGreaterThan(0.2);

      // Andando na chuva: a faixa nova chega com poças e alagamento, não seca.
      const b = janela(OX + dx + 16, OZ + dz);
      herdarSobreposicao(a, b);
      expect(b.agua.encharque).toBe(a.agua.encharque);
      const naFaixa = (x: number): boolean => x >= b.agua.largura - 16;
      const foraDaFaixa = (x: number): boolean => x < b.agua.largura - 16;
      // A chuva da faixa se compara com a do resto fora da planície: a
      // planície já alagada pela cheia (N6) não é poça de chuva.
      const { alagavel: fb } = planicieDaJanela(b.origem, b.agua);
      const comum = medir(b.agua, foraDaFaixa);
      const comumChuva = medir(b.agua, foraDaFaixa, fb);
      const faixa = medir(b.agua, naFaixa);
      expect(medir(b.agua, naFaixa, fb).molhada, `${dx},${dz}`).toBeGreaterThan(comumChuva.molhada * 0.35);
      // A chuva guardada chega às bacias da faixa já no nível (B1): nenhum
      // ponto acima do resto da janela (antes, 7,5 u³ numa célula só — a
      // "nascente" — e o que passa do nível do rio é sorvido).
      expect(faixa.maior, `${dx},${dz}`).toBeLessThanOrEqual(comum.maior + 0.01);
      chuva(b.agua, 1, 5);
      const depois = medir(b.agua, naFaixa);
      expect(medir(b.agua, naFaixa, fb).molhada, `${dx},${dz}`).toBeGreaterThan(comumChuva.molhada * 0.35);
      // Há água funda na faixa onde ela tem bacia (nem toda faixa de 16 u tem).
      faixaFunda.set(`${dx},${dz}`, faixa.funda > 0 && depois.funda > 0);
    }
  });

  it('alguma das três faixas novas tem água funda', () => {
    // Depende dos casos por janela acima; rodando este sozinho, falha.
    expect(faixaFunda.size, 'rode as três janelas antes').toBe(JANELAS_A7D.length);
    expect([...faixaFunda.values()].some(Boolean)).toBe(true);
  });
});
