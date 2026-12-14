import { describe, expect, it } from 'vitest';
import aguaJson from '../src/data/agua.json';
import terrenosJson from '../src/data/terrenos.json';
import { Agua, BACIA_MAX, DESNIVEL_LAGO } from '../src/sim/agua';
import { chover } from '../src/sim/chuva_agua';
import { gerarJanela } from '../src/sim/mapa/janela';
import { PASSO_BACIA } from '../src/sim/mapa/bacia';
import { descreverBacia, type Passagem } from '../src/sim/mapa/hidrografia';
import { baseJogo } from '../src/sim/mapa/relevo';
import { herdarSobreposicao } from '../src/sim/continuidade';
import { criarCampoNiveis } from '../src/sim/niveis';
import type { MapaGerado } from '../src/sim/mapa/janela';
import type { Terrenos } from '../src/sim/mundo';
import { geometriaPocas } from '../src/agua_relevo_view';
import {
  campoAguaDaJanela, gerarVegetacaoDaJanela, mundoDaJanela, origemDoSelo, superficieDaJanela,
} from '../src/mundo_chunks';

/**
 * B1 (operador): na tempestade a água das poças nascia de repente em grande
 * volume — bolhas que subiam como nascente no meio do nada e se espalhavam.
 * Três causas na simulação: a gota de uma bacia inteira (até ~2 mil células)
 * assentava numa célula só (13 cm em 1/30 s); a faixa nova da troca de janela
 * despejava a chuva guardada no mesmo ponto (7,7 u); e a poça rasa isolada
 * (A7d) ficava até 6 cm ACIMA do chão, um platô redondo de água.
 */

/** Bacia redonda: o chão sobe 0,02 por célula de distância ao centro. */
function tigela(n = 15): Agua {
  const g = new Agua(n, n, { campo: { evaporacao: 0 } });
  const c = (n - 1) / 2;
  for (let z = 0; z < n; z++) for (let x = 0; x < n; x++) g.definirChao({ x, y: z }, Math.hypot(x - c, z - c) * 0.02);
  return g;
}

describe('B1 — a água que chega a uma depressão enche pelo nível', () => {
  it('a bacia enche plana, sem monte no ponto de chegada, e conserva o volume', () => {
    const g = tigela();
    const centro = 7 * 15 + 7;
    const kept = g.encherBacia(centro, 0.5);
    expect(kept).toBeCloseTo(0.5, 5);
    expect(g.total()).toBeCloseTo(0.5, 5);
    const nivel = g.chao[centro] + g.agua[centro];
    let molhadas = 0;
    for (let i = 0; i < g.agua.length; i++) {
      if (!(g.agua[i] > 0)) continue;
      molhadas++;
      expect(g.chao[i] + g.agua[i]).toBeCloseTo(nivel, 5);
    }
    expect(molhadas).toBeGreaterThan(20);
    // Antes: 0,5 u numa célula só.
    expect(g.agua[centro]).toBeLessThan(0.1);
  });

  it('pouca água vai direto para a célula (a película da chuva no plano continua)', () => {
    const g = new Agua(5, 5);
    expect(g.encherBacia(12, DESNIVEL_LAGO * 0.5)).toBeCloseTo(DESNIVEL_LAGO * 0.5, 9);
    expect(g.agua[12]).toBeCloseTo(DESNIVEL_LAGO * 0.5, 9);
    expect(g.agua[11]).toBe(0);
  });

  it('passou do vertedouro, desce e enche a bacia de baixo', () => {
    // Duas covas em x = 2 e x = 8; a soleira em x = 4 é mais alta que o lado de x = 8.
    const g = new Agua(11, 1, { campo: { evaporacao: 0 } });
    const chao = [0.2, 0.1, 0, 0.1, 0.12, 0.1, 0.05, 0, -0.1, 0, 0.3];
    chao.forEach((h, x) => g.definirChao({ x, y: 0 }, h));
    g.encherBacia(2, 0.5);
    expect(g.total()).toBeCloseTo(0.5, 5);
    // A cova de cima fica no nível da soleira; o resto foi para a de baixo.
    expect(g.chao[2] + g.agua[2]).toBeCloseTo(0.12, 4);
    expect(g.agua[8]).toBeGreaterThan(0.1);
    for (let x = 5; x <= 9; x++) if (g.agua[x] > 0) expect(g.chao[x] + g.agua[x]).toBeCloseTo(g.chao[8] + g.agua[8], 4);
  });

  it('a bacia que chega ao nível do rio não sobe acima dele: o resto é sorvido', () => {
    const g = new Agua(9, 1, { campo: { evaporacao: 0 } });
    for (let x = 0; x < 9; x++) g.definirChao({ x, y: 0 }, Math.abs(x - 3) * 0.05);
    g.rio({ x: 8, y: 0 }, 0.05); // superfície do rio: 0,25 + 0,05
    const ficou = g.encherBacia(3, 5);
    expect(ficou).toBeLessThan(5);
    expect(g.total() - 0.05).toBeCloseTo(ficou, 4);
    for (let x = 0; x < 8; x++) expect(g.chao[x] + g.agua[x]).toBeLessThanOrEqual(0.3 + 1e-4);
  });

  it('a região tem teto de células (custo limitado)', () => {
    const g = new Agua(40, 40);
    expect(g.encherBacia(20 * 40 + 20, 10)).toBeCloseTo(10, 4);
    let molhadas = 0;
    for (let i = 0; i < g.agua.length; i++) if (g.agua[i] > 0) molhadas++;
    expect(molhadas).toBeLessThanOrEqual(BACIA_MAX);
  });
});

describe('B1 — a poça rasa isolada fica no chão, não acima dele', () => {
  function plano(): Agua {
    const g = new Agua(7, 7, { campo: { evaporacao: 0 } });
    for (let z = 0; z < 7; z++) for (let x = 0; x < 7; x++) g.definirChao({ x, y: z }, 1);
    const b = new Float32Array(49);
    for (let z = 2; z <= 4; z++) for (let x = 2; x <= 4; x++) b[z * 7 + x] = 0.06;
    g.bolsao = b;
    for (let z = 2; z <= 4; z++) for (let x = 2; x <= 4; x++) g.definirAgua({ x, y: z }, 0.06);
    return g;
  }

  it('cheia, a superfície fica no nível do chão e a água não escorre', () => {
    const g = plano();
    expect(g.fundo(3 * 7 + 3)).toBeCloseTo(0.94, 6);
    for (let k = 0; k < 90; k++) g.passo(1 / 30);
    for (let i = 0; i < 49; i++) expect(g.fundo(i) + g.agua[i]).toBeLessThanOrEqual(1 + 1e-6);
    expect(g.agua[3 * 7 + 3]).toBeCloseTo(0.06, 6);
    expect(g.agua[0]).toBe(0);
  });

  it('o que passa da borda escorre só pelo excesso', () => {
    const g = plano();
    g.definirAgua({ x: 3, y: 3 }, 0.12);
    for (let k = 0; k < 300; k++) g.passo(1 / 30);
    // O excesso (6 cm) se espalhou; nenhuma célula fica 2 cm acima do chão.
    for (let i = 0; i < 49; i++) expect(g.fundo(i) + g.agua[i]).toBeLessThan(1.02);
  });

  it('desenho: a lâmina da poça rasa cheia fica no chão, com o mesmo contorno', () => {
    const campo = criarCampoNiveis([0, 0], 7, 7, 2, () => 1);
    const mapa = { origem: [0, 0], relevo: campo, semente: 1 } as MapaGerado;
    const com = plano();
    const sem = plano();
    sem.bolsao = null;
    const geoCom = geometriaPocas(com, mapa);
    const geoSem = geometriaPocas(sem, mapa);
    const yMax = (geo: ReturnType<typeof geometriaPocas>): number => {
      const p = geo.getAttribute('position');
      let m = -Infinity;
      for (let i = 0; i < p.count; i++) m = Math.max(m, p.getY(i));
      return m;
    };
    // Sem a microdepressão a mesma água é um platô de ~6 cm (a "bolha").
    expect(yMax(geoSem)).toBeGreaterThan(1.05);
    expect(yMax(geoCom)).toBeLessThan(1.015);
    // Contorno, cobertura e profundidade visual iguais: a poça continua à vista.
    for (const nome of ['margemAgua', 'profAgua']) {
      const a = geoCom.getAttribute(nome), b = geoSem.getAttribute(nome);
      expect(a.count).toBe(b.count);
      for (let i = 0; i < a.count; i++) expect(a.getX(i)).toBeCloseTo(b.getX(i), 6);
    }
    geoCom.dispose();
    geoSem.dispose();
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

describe('B1 — janela real em tempestade: a poça cresce aos poucos', () => {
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
  /** Terra a mais de 3 células do rio/mar e da borda (a cheia da A7e empurra água na margem). */
  function longeDoRio(g: Agua): Uint8Array {
    const { largura: w, altura: h } = g;
    const m = new Uint8Array(w * h);
    for (let z = 1; z < h - 1; z++) for (let x = 1; x < w - 1; x++) {
      let ok = true;
      for (let dz = -3; dz <= 3 && ok; dz++) for (let dx = -3; dx <= 3 && ok; dx++) {
        const xx = x + dx, zz = z + dz;
        if (xx >= 0 && zz >= 0 && xx < w && zz < h && g.rios.has(zz * w + xx)) ok = false;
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

  // Antes: 8,8–13 cm numa célula num passo e montes de 5–6 cm.
  // Pela regra, em várias janelas em volta do início. N6: a planície
  // aluvial alaga na cheia por regra — a cheia que transborda nela num
  // passo não é chuva nascendo: o volume por passo conta a terra fora dela.
  // B9: um caso por janela (as quatro juntas passavam de 20 s no CI).
  it.each([[0, 0], [48, 16], [-48, 0], [0, -48]])('150 s de tempestade na janela %i,%i do início: nenhum salto por passo nem monte de água longe do rio', (dx, dz) => {
    const [ox, oz] = [OX + dx, OZ + dz];
    {
      const jan = janela(ox, oz);
      const g = jan.agua;
      const { alagavel } = planicieDaJanela(jan.origem, g);
      const longe = longeDoRio(g);
      let antes = Float32Array.from(g.agua);
      let salto = 0, maiorMonte = 0, totalAntes = 0, saltoTotal = 0;
      const pulsoMax = g.celulasTerra() * aguaJson.campo.chuva_vazao / 30;
      for (let k = 0; k < 150 * 30; k++) {
        chover(g, 1, 1 / 30, k);
        g.passo(1 / 30);
        let total = 0;
        for (let i = 0; i < g.agua.length; i++) {
          if (g.rios.has(i)) continue;
          if (!alagavel[i]) total += g.agua[i];
          if (!longe[i]) continue;
          salto = Math.max(salto, g.agua[i] - antes[i]);
          if (k % 5 === 0 && g.agua[i] >= 0.02) maiorMonte = Math.max(maiorMonte, monte(g, i));
        }
        if (k > 0) saltoTotal = Math.max(saltoTotal, total - totalAntes);
        totalAntes = total;
        antes = Float32Array.from(g.agua);
      }
      expect(salto).toBeLessThan(0.025);
      // A enxurrada da encosta íngreme tem marola de ~3 cm (já era 2,5 cm antes
      // do B1); o monte da poça que nascia era de 6–11 cm.
      expect(maiorMonte).toBeLessThan(0.04);
      // O volume da terra não sobe num passo mais que a chuva da janela inteira.
      expect(saltoTotal).toBeLessThan(pulsoMax);
    }
  });

  it('troca de janela na tempestade: a chuva guardada não nasce num ponto', () => {
    const a = janela(OX, OZ);
    for (let k = 0; k < 150 * 30; k++) {
      chover(a.agua, 1, 1 / 30, k);
      a.agua.passo(1 / 30);
    }
    let maiorAntes = 0;
    for (let i = 0; i < a.agua.agua.length; i++) if (!a.agua.rios.has(i)) maiorAntes = Math.max(maiorAntes, a.agua.agua[i]);
    const b = janela(OX + 16, OZ);
    herdarSobreposicao(a, b);
    const g = b.agua;
    let maior = 0, maiorMonte = 0;
    for (let i = 0; i < g.agua.length; i++) {
      if (g.rios.has(i)) continue;
      maior = Math.max(maior, g.agua[i]);
      const x = i % g.largura, z = (i - x) / g.largura;
      if (x > 0 && z > 0 && x < g.largura - 1 && z < g.altura - 1 && g.agua[i] >= 0.02) maiorMonte = Math.max(maiorMonte, monte(g, i));
    }
    // Antes: 7,7 u numa célula da faixa nova.
    expect(maior).toBeLessThanOrEqual(maiorAntes + 0.01);
    expect(maiorMonte).toBeLessThan(0.03);
  });
});
