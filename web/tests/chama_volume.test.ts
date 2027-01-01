import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import chamaJson from '../../dados/chama.json';
import { CampoDaChama, ChaoDaChama } from '../src/sim/chama';
import { passaDaChama } from '../src/sim/chama_altura';
import { type ArvoreDesenhada, CAMADAS, FolhagemEmChamas, VOXEIS_POR_METRO } from '../src/sim/chama_folhagem';
import type { CorpoEmChamas } from '../src/sim/chama_planta';
import { CAMPOS_DA_CAIXA, MAX_CAIXAS, MapaDoVolume, POR_METRO } from '../src/sim/chama_volume';
import { Rng } from '../src/sim/rng';
import { type FogoFalso, fogoFalso, plantasDe } from './apoio/chama_palco';

const plano = (): number => 0;
/** O mapa do que arde, com plantas de `h` m e os corpos dados. */
function mapaDe(f: FogoFalso, { h = 0.3, corpos = [] as CorpoEmChamas[], chao = plano as (x: number, z: number) => number, desenhada = undefined as ((x: number, z: number) => ArvoreDesenhada | null) | undefined, vezes = 1 } = {}): MapaDoVolume {
  const c = new CampoDaChama(f.largura, f.altura, f.origem), m = new MapaDoVolume(f.largura, f.altura, f.origem, 0), solo = new ChaoDaChama(f.largura, f.altura, f.origem, chao);
  for (let i = 0; i < 80; i++) c.passo(f, plantasDe(h), 1 / 20);
  for (let i = 0; i < vezes; i++) m.encher(c, solo, corpos, desenhada);
  return m;
}
const corpo = (x: number, z: number, mais: Partial<CorpoEmChamas> = {}): CorpoEmChamas => ({ x, y: 0, z, raio: 0.3, alto: 0.5, arvore: false, baixo: 1, sobe: 1.4, copa: 0, ...mais });
const maior = (v: Float32Array, canal: number): number => { let n = 0; for (let i = canal; i < v.length; i += 4) n = Math.max(n, v[i]); return n; };
/** As caixas que cobrem o ponto. */
const cobre = (m: MapaDoVolume, x: number, y: number, z: number): boolean => { for (let p = 0; p < m.nCaixas * CAMPOS_DA_CAIXA; p += CAMPOS_DA_CAIXA) { const c = m.caixas; if (Math.abs(x - c[p]) <= c[p + 2] && Math.abs(z - c[p + 1]) <= c[p + 2] && y >= c[p + 3] && y <= c[p + 4]) return true; } return false; };

describe('a altura por combustível', () => {
  it('é uma escada: grama baixa < grama alta < arbusto < folha < madeira', () => {
    const { folha, madeira } = chamaJson.passa_m, degraus = [passaDaChama('grama', 0.3), passaDaChama('grama', 0.9), passaDaChama('arbusto', 0.5), folha, madeira];
    for (let i = 1; i < degraus.length; i++) expect(degraus[i], `degrau ${i}`).toBeGreaterThan(1.1 * degraus[i - 1]);
    expect(0.3 + degraus[0], 'a grama baixa arde rente').toBeLessThan(0.6);
  });
  it('vem da planta que arde ali, na encosta também', () => {
    const f = fogoFalso();
    for (let x = 36; x < 45; x++) for (let z = 36; z < 45; z++) f.acender(x, z);
    for (const chao of [plano, (x: number, z: number) => 0.6 * x - 0.3 * z]) for (const h of [0.25, 0.5, 1]) expect(maior(mapaDe(f, { h, chao }).baixo, 1)).toBeCloseTo(h + passaDaChama('grama', h), 1);
  });
});

it('todo ponto que arde está dentro de uma caixa até o alto da língua, em qualquer forma de fogo e de qualquer tamanho', () => {
  for (const [semente, quantas] of [[1, 3], [2, 40], [3, 500], [4, 2500], [5, 6000]]) {
    const rng = new Rng(semente), f = fogoFalso(80, 80, [160, -320]);
    for (let i = 0; i < quantas; i++) f.acender(Math.floor(rng.range(1, 79)), Math.floor(rng.range(1, 79)));
    const m = mapaDe(f, { h: 0.6, chao: (x, z) => 3 * Math.sin(x / 9) + 2 * Math.cos(z / 7) });
    expect(m.nCaixas).toBeGreaterThan(0);
    expect(m.nCaixas).toBeLessThan(MAX_CAIXAS);
    for (let b = 0; b < m.altura; b++) for (let a = 0; a < m.largura; a++) {
      const p = (b * m.largura + a) * 4;
      if (m.baixo[p + 2] < 0.2) continue;
      const x = 160 + (a + 0.5) / POR_METRO, z = -320 + (b + 0.5) / POR_METRO;
      for (const y of [0.02, m.baixo[p + 1] * 0.7]) expect(cobre(m, x, m.baixo[p] + y, z), `${semente}: ${x}, ${z} a ${y} m`).toBe(true);
    }
  }
});

it('o arbusto pequeno e sozinho arde à vista: cheio no meio, mais alto ali, e marcado para não ter vãos', () => {
  for (const [x, z] of [[40.5, 40.5], [33.1, 52.9], [20, 61.25]]) {
    const f = fogoFalso();
    f.acender(Math.floor(x), Math.floor(z), 0);
    f.carga.arbusto[Math.floor(z) * 80 + Math.floor(x)] = f.resta.arbusto[Math.floor(z) * 80 + Math.floor(x)] = 0.25;
    const m = mapaDe(f, { corpos: [corpo(x, z, { raio: 0.17, baixo: 0.5 })], h: 0.01 }), perto = (Math.floor(z * POR_METRO) * m.largura + Math.floor(x * POR_METRO)) * 4;
    expect(m.baixo[perto + 2]).toBeGreaterThan(0.25);
    expect(m.baixo[perto + 1]).toBeGreaterThan(0.6);
    expect(m.baixo[perto + 3]).toBeGreaterThan(0.5);
    expect(cobre(m, x, 1.2, z)).toBe(true);
  }
});

it('o que mudou no mapa está no pedaço que ele diz, no fogo que anda e no que apaga', () => {
  const f = fogoFalso(), c = new CampoDaChama(80, 80, [0, 0]), m = new MapaDoVolume(80, 80, [0, 0], 0), solo = new ChaoDaChama(80, 80, [0, 0], plano), gpu = new Float32Array(m.baixo.length);
  for (let k = 0; k < 160; k++) {
    if (k < 100) f.acender(20 + Math.floor(k / 5), 30);
    else f.apagar();
    c.passo(f, plantasDe(0.4), 1 / 10);
    m.encher(c, solo, []);
    const [x0, z0, x1, z1] = m.mudou;
    for (let z = z0; z < z1; z++) gpu.set(m.baixo.subarray((z * m.largura + x0) * 4, (z * m.largura + x1) * 4), (z * m.largura + x0) * 4);
    expect(gpu).toEqual(m.baixo);
  }
  expect(maior(m.baixo, 2)).toBe(0);
});

describe('a árvore no mapa do fogo', () => {
  /** Um tronco de 4 m e uma copa de folhas soltas em volta do alto dele. */
  const malha = (() => {
    const madeira: number[] = [], folhas: number[] = [], rng = new Rng(9);
    for (let y = 0; y < 4; y += 0.25) for (const [a, b] of [[0.1, 0], [-0.1, 0], [0, 0.1]]) madeira.push(a, y, b, a, y + 0.25, b, -b, y, a);
    for (let i = 0; i < 900; i++) { const g = rng.range(0, 6.28), r = 1.5 * Math.sqrt(rng.next()), x = r * Math.cos(g), z = r * Math.sin(g), y = rng.range(2.6, 4.6); folhas.push(x, y, z, x + 0.2, y, z, x, y, z + 0.2); }
    return { madeira, folhas };
  })();
  const arvore = (x: number, z: number): ArvoreDesenhada => ({ x, z, y: 0, giro: 0.7, largura: 1, altura: 1, curva: null, ...malha });
  const posta = (f: FolhagemEmChamas, x: number, z: number): number => { let n = 0; while (!f.por(x, z, plano, () => arvore(x, z))) n++; return n; };
  const em = (f: FolhagemEmChamas, origem: readonly number[], x: number, y: number, z: number, canal: 0 | 1): number => f.dados[((Math.floor(y * VOXEIS_POR_METRO) * f.H + Math.floor((z - origem[1]) * VOXEIS_POR_METRO)) * f.W + Math.floor((x - origem[0]) * VOXEIS_POR_METRO)) * 2 + canal];

  it('entra aos poucos, uma por vez, e diz o pedaço que mudou', () => {
    const f = new FolhagemEmChamas(80, 80, [0, 0]), chao = plano;
    expect(f.dados).toHaveLength(0);
    expect(f.por(40.5, 40.5, chao, () => null), 'a malha ainda não chegou').toBeUndefined();
    expect(posta(f, 40.5, 40.5)).toBeGreaterThan(6);
    expect(f.por(40.5, 40.5, chao, () => null)).toMatchObject({ raio: expect.any(Number) });
    expect(f.mudou).toHaveLength(1);
    const [x0, z0, w, h] = f.mudou[0];
    expect(w * h * CAMADAS * 2).toBeLessThan(0.03 * f.dados.length);
    for (let i = 0; i < f.dados.length; i += 2) if (f.dados[i] || f.dados[i + 1]) { const a = (i / 2) % f.W, b = Math.floor(i / 2 / f.W) % f.H; expect(a >= x0 && a < x0 + w && b >= z0 && b < z0 + h).toBe(true); }
  });
  it('a que apaga antes de entrar não segura a vez das outras', () => {
    const f = new FolhagemEmChamas(80, 80, [0, 0]);
    f.volta();
    f.por(20.5, 20.5, plano, () => arvore(20.5, 20.5));
    for (let i = 0; i < 200; i++) { f.volta(); f.por(40.5, 40.5, plano, () => arvore(40.5, 40.5)); }
    expect(f.mudou).toHaveLength(1);
    expect(f.por(40.5, 40.5, plano, () => null)).toBeTruthy();
  });
  it('a madeira arde no tronco, e a folha só em tufos: a copa segue copa', () => {
    const o = [0, 0] as const, f = new FolhagemEmChamas(80, 80, o);
    let cheios = 0, todos = 0;
    for (const [x, z] of [[20.5, 20.5], [40.3, 60.9], [60, 31.2], [50.5, 12.5]]) {
      posta(f, x, z);
      expect(em(f, o, x, 1, z, 1)).toBeGreaterThan(120);
      expect(em(f, o, x, 1, z, 0)).toBe(0);
      for (let a = -1.2; a <= 1.2; a += 0.4) for (let b = -1.2; b <= 1.2; b += 0.4) for (const y of [3, 3.6, 4.2]) { todos++; cheios += Number(em(f, o, x + a, y, z + b, 0) > 150); }
    }
    expect(cheios / todos).toBeGreaterThan(0.1);
    expect(cheios / todos).toBeLessThan(0.6);
  });
  it.each([[16, 0], [-16, 0], [0, 16], [0, -16], [16, -32], [-32, 16]])('a janela que anda (%i, %i) leva as árvores no mesmo lugar do mundo; a que sai da borda sai', (dx, dz) => {
    const nova = [dx, dz] as const, f = new FolhagemEmChamas(80, 80, [0, 0]), limpa = new FolhagemEmChamas(80, 80, nova);
    posta(f, 41, 39);
    posta(f, 46.2, 44.6);
    f.inteiro = false;
    f.mudar(nova);
    expect(f.inteiro).toBe(true);
    posta(limpa, 41, 39);
    posta(limpa, 46.2, 44.6);
    expect(f.dados).toEqual(limpa.dados);
    expect(f.por(41, 39, plano, () => null), 'não se refaz').toBeTruthy();
    f.mudar([dx + 400, dz]);
    expect(f.dados.every((v) => v === 0)).toBe(true);
    expect(f.por(41, 39, plano, () => null)).toBeUndefined();
  });
  it('na cratera, a árvore que estava ali desce com o chão, e a de longe não se refaz', () => {
    const f = new FolhagemEmChamas(80, 80, [0, 0]), novo = new FolhagemEmChamas(80, 80, [0, 0]), cova = (x: number): number => (x < 30 ? -2 : 0);
    posta(f, 20.5, 20.5); posta(f, 60.5, 60.5);
    f.mudou.length = 0;
    f.relevo((x) => cova(x));
    expect(f.mudou).toHaveLength(1);
    expect(f.por(60.5, 60.5, cova, () => null)).toBeTruthy();
    expect(f.por(20.5, 20.5, cova, () => null)).toBeUndefined();
    for (const g of [f, novo]) for (const [x, z] of g === f ? [[20.5, 20.5]] : [[20.5, 20.5], [60.5, 60.5]]) while (!g.por(x, z, cova, () => arvore(x, z)));
    expect(f.dados).toEqual(novo.dados);
  });
  it('duas crateras seguidas, com a vizinha ainda por voltar, não deixam folha do chão de antes', () => {
    for (const meio of [0, 5]) {
      const f = new FolhagemEmChamas(80, 80, [0, 0]), novo = new FolhagemEmChamas(80, 80, [0, 0]), uma = (x: number): number => (x < 36 ? -2 : 0), duas = (x: number): number => (x < 36 ? -2 : x > 44 ? 1.5 : 0), A = 39.5, B = 43.5;
      posta(f, A, 40.5); posta(f, B, 40.5);
      f.relevo(uma);
      for (let i = 0; i < meio; i++) f.por(A, 40.5, uma, () => arvore(A, 40.5));
      f.relevo(duas);
      for (const g of [f, novo]) for (const x of [A, B]) while (!g.por(x, 40.5, duas, () => arvore(x, 40.5)));
      expect(f.dados, `${meio} passos`).toEqual(novo.dados);
    }
  });
  it('a que ficou para trás, fora da janela, não leva junto o fogo das que ardem', () => {
    const f = new FolhagemEmChamas(40, 40, [0, 0]), posta = (x: number, z: number): void => { while (!f.por(x, z, plano, () => arvore(x, z))); };
    // Entrou só em parte, junto da borda norte, e a janela andou para longe dela.
    for (let i = 0; i < 3; i++) f.por(8.5, 2.5, plano, () => arvore(8.5, 2.5));
    f.mudar([24, 0]);
    posta(44.5, 20.5);
    const antes = f.dados.slice();
    f.mudou.length = 0;
    f.relevo(plano);
    expect(antes.some((v) => v > 0)).toBe(true);
    expect(f.dados).toEqual(antes);
    expect(f.mudou).toEqual([]);
  });
  it('a que a borda cortou se limpa na cratera, e entra de novo no chão novo', () => {
    const f = new FolhagemEmChamas(40, 40, [0, 0]), novo = new FolhagemEmChamas(40, 40, [16, 0]), cova = (): number => -1.5;
    while (!f.por(18.5, 20.5, plano, () => arvore(18.5, 20.5)));
    f.mudar([16, 0]);
    f.relevo(cova);
    for (const g of [f, novo]) while (!g.por(18.5, 20.5, cova, () => arvore(18.5, 20.5)));
    expect(f.dados).toEqual(novo.dados);
  });
  it('a que a borda cortava entra inteira quando a janela anda até ela', () => {
    const f = new FolhagemEmChamas(40, 40, [0, 0]), novo = new FolhagemEmChamas(40, 40, [-16, 0]);
    while (!f.por(1.5, 20.5, plano, () => arvore(1.5, 20.5)));
    f.mudar([-16, 0]);
    for (const g of [f, novo]) while (!g.por(1.5, 20.5, plano, () => arvore(1.5, 20.5)));
    expect(f.dados).toEqual(novo.dados);
  });
  it('andar e abrir crateras com árvores ardendo: o mapa e o chão ficam iguais aos refeitos do zero', () => {
    for (let semente = 1; semente <= 30; semente++) {
      const s = new Rng(semente), f = new FolhagemEmChamas(40, 40, [0, 0]), pes = Array.from({ length: 9 }, () => [s.int(-12, 52) + 0.5, s.int(-12, 52) + 0.5] as const), covas: number[][] = [];
      let origem: [number, number] = [0, 0], solo = new ChaoDaChama(40, 40, origem, () => 0);
      const altura = (x: number, z: number): number => covas.reduce((h, [a, b, r]) => (Math.hypot(x - a, z - b) < r ? h - 1.5 : h), Math.sin(x * 0.7) + Math.cos(z * 0.9));
      const em = (x: number, z: number): number => solo.em(x - origem[0], z - origem[1]);
      const dentro = (): (readonly [number, number])[] => pes.filter(([x, z]) => x > origem[0] && z > origem[1] && x < origem[0] + 40 && z < origem[1] + 40);
      solo = new ChaoDaChama(40, 40, origem, altura);
      for (let p = 0; p < 12; p++) {
        const que = s.int(0, 2);
        if (que === 0) { origem = [origem[0] + 8 * s.int(-1, 1), origem[1] + 8 * s.int(-1, 1)]; solo = new ChaoDaChama(40, 40, origem, altura); f.mudar(origem); }
        else if (que === 1) { covas.push([s.int(-5, 45), s.int(-5, 45), s.int(1, 5)]); solo.esquecer(); f.relevo(em); }
        // Algumas árvores entram inteiras, e uma fica no meio do caminho.
        else for (const [x, z] of dentro()) { const n = s.int(0, 40); for (let i = 0; i < n && !f.por(x, z, em, () => arvore(x, z)); i++); f.volta(); f.volta(); }
      }
      const novo = new FolhagemEmChamas(40, 40, origem), limpo = new ChaoDaChama(40, 40, origem, altura), ali = dentro();
      if (!ali.length) continue;
      for (const g of [f, novo]) for (const [x, z] of ali) { g.volta(); g.volta(); while (!g.por(x, z, em, () => arvore(x, z))); }
      for (let z = 0; z <= 40; z++) for (let x = 0; x <= 40; x++) expect(Math.fround(solo.canto(x, z))).toBe(Math.fround(limpo.canto(x, z)));
      // Perto da que ficou fora da janela pode sobrar a beirada da copa dela; no resto, ponto a ponto.
      const fora = pes.filter((p) => !ali.includes(p)), V = VOXEIS_POR_METRO;
      let falta = 0, sobra = 0;
      for (let i = 0; i < novo.dados.length; i++) {
        if (f.dados[i] < novo.dados[i]) falta++;
        const c = (i >> 1) % (f.W * f.H), x = origem[0] + (c % f.W) / V, z = origem[1] + Math.floor(c / f.W) / V;
        if (f.dados[i] > novo.dados[i] && !fora.some(([a, b]) => Math.abs(a - x) < 16 / V && Math.abs(b - z) < 16 / V)) sobra++;
      }
      expect([falta, sobra], `semente ${semente}: pontos que faltam e que sobram`).toEqual([0, 0]);
    }
  });
  it('a copa larga sobe inteira à placa, com o chão dela, e se limpa quando apaga', () => {
    const f = fogoFalso(), larga = (x: number, z: number): ArvoreDesenhada => ({ ...arvore(x, z), largura: 3.4 }), c = new CampoDaChama(80, 80, [0, 0]), m = new MapaDoVolume(80, 80, [0, 0], 0), solo = new ChaoDaChama(80, 80, [0, 0], () => 3), gpu = new Float32Array(m.copa.length), chaoGpu = new Float32Array(m.copa.length);
    f.acender(40, 40, 0);
    f.carga.arvore[40 * 80 + 40] = f.resta.arvore[40 * 80 + 40] = 1;
    for (let k = 0; k < 120; k++) {
      if (k === 90) f.apagar();
      c.passo(f, plantasDe(0.3), 1 / 20);
      m.encher(c, solo, k < 90 ? [corpo(40.5, 40.5, { arvore: true, sobe: 4, copa: 1 })] : [], larga);
      const [x0, z0, x1, z1] = m.mudou;
      for (let z = z0; z < z1; z++) for (const [de, para] of [[m.copa, gpu], [m.baixo, chaoGpu]]) para.set(de.subarray((z * m.largura + x0) * 4, (z * m.largura + x1) * 4), (z * m.largura + x0) * 4);
      expect(gpu).toEqual(m.copa);
      if (k === 89) { expect(maior(m.copa, 2)).toBeGreaterThan(0.5); for (let p = 0; p < gpu.length; p += 4) if (gpu[p + 2] > 0) expect(chaoGpu[p]).toBe(3); }
    }
    expect(maior(m.copa, 2)).toBe(0);
  });
  it('a caixa dela vai do pé ao alto da folha mais a chama, e sem malha não há caixa', () => {
    const f = fogoFalso();
    f.acender(40, 40, 0);
    f.carga.arvore[40 * 80 + 40] = f.resta.arvore[40 * 80 + 40] = 1;
    const c = corpo(40.5, 40.5, { arvore: true, alto: 4.6, raio: 1.5, sobe: 3, copa: 1 }), m = mapaDe(f, { h: 0.01, corpos: [c], desenhada: arvore, vezes: 60 });
    expect(m.temCopa).toBe(true);
    for (const y of [0.1, 2, 4.6, 5.4]) expect(cobre(m, 41.5, y, 40.5), `${y} m`).toBe(true);
    expect(mapaDe(f, { h: 0.01, corpos: [c], vezes: 60 }).temCopa).toBe(false);
  });
});

it('nenhum smoothstep da chama tem as bordas invertidas: o GLSL não define o resultado, e em certas placas ela não nasceria', () => {
  for (const arquivo of ['chama_volume', 'chama_view', 'queima_chao']) {
    const trocadas = [...readFileSync(new URL(`../src/${arquivo}.ts`, import.meta.url), 'utf8').matchAll(/smoothstep\((-?[\d.]+), (-?[\d.]+),/g)].filter(([, a, b]) => Number(a) >= Number(b));
    expect(trocadas.map((m) => m[0]), arquivo).toEqual([]);
  }
});
