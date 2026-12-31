import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { BRILHO_MEDIO } from '../src/copa_t3_view';
import { lerFloraT3 } from '../src/flora_t3_bin';
import { BEIRA_LADO, mipsDaBeira, texturaBeira, texturaCartaoPintada } from '../src/grama_textura';
import { pixelsCartaoFlor } from '../src/malhas_cena';
import { atlasDasFolhas } from '../src/sim/folha_cartao';
import { preencherFundo } from '../src/sim/fundo_textura';
import { CELULA_CARTAO, atlasDasPedras } from '../src/sim/pedra_cartao';

/** Uma textura de recorte: a cor que o jogo usa (`claro`, 0–255), o alfa e a célula do atlas. */
interface Recorte { largura: number; altura: number; celula: [number, number]; claro: (i: number) => number; alfa: (i: number) => number }

const rgba = (dados: Uint8Array, largura: number, celula: [number, number], claro: (k: number) => number): Recorte =>
  ({ largura, altura: dados.length / 4 / largura, celula, claro: (i) => claro(i * 4), alfa: (i) => dados[i * 4 + 3] });
const media = (d: Uint8Array) => (k: number): number => (d[k] + d[k + 1] + d[k + 2]) / 3;

/** Texels vazios colados num cheio (na mesma célula), e quantos deles são mais escuros que todo cheio a até dois texels. */
function vaosEscuros(t: Recorte): { vaos: number; escuros: number } {
  let vaos = 0, escuros = 0;
  for (let y = 0; y < t.altura; y++) for (let x = 0; x < t.largura; x++) {
    const i = y * t.largura + x;
    if (t.alfa(i) > 0) continue;
    let menor = Infinity, toca = false;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
      const X = x + dx, Y = y + dy;
      if (X < 0 || Y < 0 || Math.floor(X / t.celula[0]) !== Math.floor(x / t.celula[0]) || Math.floor(Y / t.celula[1]) !== Math.floor(y / t.celula[1]) || Y >= t.altura) continue;
      const j = Y * t.largura + X;
      if (t.alfa(j) > 0) { menor = Math.min(menor, t.claro(j)); toca ||= Math.max(Math.abs(dx), Math.abs(dy)) === 1; }
    }
    if (!toca) continue;
    vaos++;
    if (t.claro(i) < menor - 1) escuros++;
  }
  return { vaos, escuros };
}

/**
 * Quanto a beira é mais escura que o que vem logo dentro: a mediana, texel a texel, do claro de quem toca o vazio
 * sobre a média dos cheios a 3 ou 4 texels dele. Contorno pintado baixa todas; sombra e nervura, só algumas.
 */
function beiraSobreDentro(t: Recorte, x0: number, y0: number, l: number, a: number): number {
  const cheio = (x: number, y: number): boolean => x >= x0 && y >= y0 && x < x0 + l && y < y0 + a && t.alfa(y * t.largura + x) > 127;
  const razoes: number[] = [];
  for (let y = y0; y < y0 + a; y++) for (let x = x0; x < x0 + l; x++) {
    if (!cheio(x, y) || (cheio(x - 1, y) && cheio(x + 1, y) && cheio(x, y - 1) && cheio(x, y + 1))) continue;
    let s = 0, n = 0;
    for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
      const d = Math.hypot(dx, dy);
      if (d >= 3 && d <= 4 && cheio(x + dx, y + dy)) { s += t.claro((y + dy) * t.largura + x + dx); n++; }
    }
    if (n > 4) razoes.push(t.claro(y * t.largura + x) / (s / n));
  }
  expect(razoes.length).toBeGreaterThan(100);
  return razoes.sort((p, q) => p - q)[razoes.length >> 1];
}

const beira = texturaBeira(), L = BEIRA_LADO;
const t3 = lerFloraT3(new Uint8Array(gunzipSync(readFileSync(new URL('../public/data/flora_t3.bin', import.meta.url)))));
const CELULA_T3 = t3.atlas.largura / t3.contornos.colunas;
const copas: Recorte = { largura: t3.atlas.largura, altura: t3.atlas.altura, celula: [CELULA_T3, CELULA_T3], claro: (i) => t3.atlas.dados[i * 2], alfa: (i) => t3.atlas.dados[i * 2 + 1] };
const folhas = atlasDasFolhas(), pedras = atlasDasPedras(), grama = texturaCartaoPintada(), flor = pixelsCartaoFlor(64);
const chao = rgba(folhas.dados, folhas.largura, [64, 64], (k) => folhas.dados[k]);
const daBeira = rgba(beira.dados, beira.largura, [L, L], media(beira.dados));

describe('nenhuma planta recortada sai com contorno escuro', () => {
  it('o texel vazio ao lado do desenho tem a cor dele: o filtro não traz preto à beira', () => {
    const todas: Record<string, Recorte> = {
      grama: rgba(grama.dados, grama.lado, [grama.lado, grama.lado], media(grama.dados)),
      'junco, ciperácea, nenúfar, agrião, folhas na água e moita': daBeira,
      'copa das árvores': copas,
      'folha caída': chao,
      'flor rasteira': rgba(flor, 64, [64, 64], (k) => Math.max(flor[k], flor[k + 1])),
      pedrinhas: rgba(pedras.dados, pedras.largura, [...CELULA_CARTAO], (k) => pedras.dados[k + 2]),
    };
    beira.juncoLonge.forEach((d, i) => { todas[`junco de longe ${i}`] = rgba(d, L, [L, L], media(d)); });
    const medido: Record<string, number> = {};
    for (const [nome, t] of Object.entries(todas)) {
      const { vaos, escuros } = vaosEscuros(t);
      expect(vaos, nome).toBeGreaterThan(100);
      medido[nome] = escuros / vaos;
    }
    // O sombreado que muda de texel em texel deixa uns poucos; fundo preto deixa todos.
    for (const [nome, m] of Object.entries(medido)) expect(m, nome).toBeLessThan(0.1);
  });

  it('de longe também: nos mips da beira o vão não escurece', () => {
    for (const [k, m] of mipsDaBeira(beira).entries()) {
      if (k > 4) break;
      const claro = media(m.dados), n = m.width * m.height;
      let menor = Infinity;
      for (let i = 0; i < n; i++) menor = Math.min(menor, claro(i * 4));
      // Nada no atlas é mais escuro que o tom mais escuro pintado nele.
      expect(menor, `mip ${k}`).toBeGreaterThan(20);
    }
  });

  it('a arte não pinta a beira da folha: nem no nenúfar, na folha caída ou na copa', () => {
    const casos: Record<string, number> = {
      'nenúfar': beiraSobreDentro(daBeira, 2 * L, 0, L, L),
      'agrião': beiraSobreDentro(daBeira, 4 * L, 0, L, L),
      'folhas na água': beiraSobreDentro(daBeira, 5 * L, 0, L, L),
      'moita': beiraSobreDentro(daBeira, 6 * L, 0, L, L),
      'folha caída': beiraSobreDentro(chao, 0, 0, folhas.largura, folhas.altura),
      'copa (tufos)': beiraSobreDentro(copas, 0, 4 * CELULA_T3, 8 * CELULA_T3, copas.altura - 4 * CELULA_T3),
      'copa (ramos)': beiraSobreDentro(copas, 0, 0, 8 * CELULA_T3, 4 * CELULA_T3),
    };
    for (const [nome, r] of Object.entries(casos)) expect(r, nome).toBeGreaterThan(0.9);
  });

  it('a beira que a folha caída só cobre em parte tem a cor da folha, sem mistura com o vazio', () => {
    const razoes: number[] = [];
    for (let i = 0; i < folhas.dados.length / 4; i++) {
      if (chao.alfa(i) === 0 || chao.alfa(i) > 100) continue;
      const x = i % chao.largura, perto = [x > 0 ? i - 1 : i, x < chao.largura - 1 ? i + 1 : i, i - chao.largura, i + chao.largura].filter((j) => chao.alfa(j) > 200);
      if (perto.length) razoes.push(chao.claro(i) / Math.max(...perto.map(chao.claro)));
    }
    expect(razoes.length).toBeGreaterThan(300);
    razoes.sort((a, b) => a - b);
    expect(razoes[razoes.length >> 1]).toBeGreaterThan(0.9);
  });

  it('o vazio só leva cor da própria célula do atlas', () => {
    for (const [nome, d, largura, cl, ca] of [
      ['beira', beira.dados, beira.largura, L, L],
      ['folha caída', folhas.dados, folhas.largura, 64, 64],
      ['pedrinhas', pedras.dados, pedras.largura, ...CELULA_CARTAO],
    ] as const) {
      const cheias = new Map<number, Set<number>>(), colunas = largura / cl;
      const cor = (i: number): number => (d[i * 4] << 16) | (d[i * 4 + 1] << 8) | d[i * 4 + 2];
      const celula = (i: number): number => Math.floor(Math.floor(i / largura) / ca) * colunas + Math.floor((i % largura) / cl);
      for (let i = 0; i < d.length / 4; i++) if (d[i * 4 + 3]) cheias.set(celula(i), (cheias.get(celula(i)) ?? new Set()).add(cor(i)));
      let deFora = 0;
      for (let i = 0; i < d.length / 4; i++) if (!d[i * 4 + 3] && !cheias.get(celula(i))?.has(cor(i))) deFora++;
      expect(deFora, nome).toBe(0);
    }
  });
});

describe('preencherFundo', () => {
  it('leva a cor do mais perto, não mexe no alfa e não passa de uma célula à outra', () => {
    // Duas células de 4 × 2 lado a lado: um texel vermelho na primeira, nada na segunda.
    const d = new Uint8Array(8 * 2 * 4);
    d.set([200, 10, 30, 255], 0);
    preencherFundo(d, 8, 4, 2);
    for (let i = 0; i < 16; i++) expect([...d.subarray(i * 4, i * 4 + 4)]).toEqual(i % 8 < 4 ? [200, 10, 30, i ? 0 : 255] : [0, 0, 0, 0]);
    // Sem célula, a textura inteira; dois desenhos repartem o vão pelo meio.
    const e = new Uint8Array(6 * 4);
    e.set([100, 0, 0, 255], 0);
    e.set([0, 100, 0, 9], 5 * 4);
    preencherFundo(e, 6);
    expect([...e].filter((_, i) => i % 4 === 0)).toEqual([100, 100, 100, 0, 0, 0]);
    expect([...e].filter((_, i) => i % 4 === 3)).toEqual([255, 0, 0, 0, 0, 9]);
  });
});

describe('plantas em massa: menos contraste, o mesmo tom', () => {
  it('no junco a haste se destaca pouco da vizinha, de perto e de longe', () => {
    for (const [d, w] of [[beira.dados, beira.largura], ...beira.juncoLonge.map((j) => [j, L] as const)] as const) {
      let desvio = 0, linhas = 0;
      for (let y = 4; y < 100; y++) {
        const v: number[] = [];
        for (let x = 0; x < L; x++) { const k = (y * w + x) * 4; if (d[k + 3] > 127) v.push((d[k] + d[k + 1] + d[k + 2]) / 3); }
        if (v.length < 8) continue;
        const m = v.reduce((a, b) => a + b) / v.length;
        desvio += Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / v.length) / m;
        linhas++;
      }
      expect(linhas).toBeGreaterThan(50);
      expect(desvio / linhas).toBeLessThan(0.1);
    }
  });

  it('na copa o brilho puxa para a média do atlas: o tom não muda', () => {
    const { dados } = t3.atlas, passo = dados.length / (t3.atlas.largura * t3.atlas.altura);
    let s = 0, n = 0;
    for (let k = 0; k < dados.length; k += passo) if (dados[k + 1] > 127) { s += dados[k]; n++; }
    expect(Math.abs(s / n / 255 - BRILHO_MEDIO)).toBeLessThan(0.03);
  });
});
