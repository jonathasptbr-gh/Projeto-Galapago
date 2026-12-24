/**
 * AS PEDRAS DO CHÃO DA MONTANHA (MA3b), geradas em código: o atlas dos cartões
 * de pedra miúda e a malha das maiores. Puro e determinístico.
 *
 * O cartão não traz a luz pintada: traz a NORMAL de cada pedra (vista da
 * câmera), e o shader (`chao_pedras_view`) a ilumina com o sol da hora. É por
 * isso que um quadrado de dois triângulos lê como pedra com volume: cada face
 * clareia e escurece com o sol, como a das pedras de malha. As pedras de cada
 * cartão são os mesmos poliedros de `pedra_malha`, desenhados aqui em pixels.
 */
import { CARTAO_PEDRA, VARIANTES_CARTAO_PEDRA, type TipoCartaoPedra } from './mapa/chao_pedras';
import { direcoes } from './pedra_malha';
import { poliedro } from './pedra_peca';
import type { Plano } from './rocha_gasta';
import { clamp01, smoothstep, sorteio } from './rng';
import { cruz, mul, ponto, soma, sub, unit, type V3 } from './v3';

/** Tamanho (px) da célula de um cartão; a largura vale 1 no espaço do cartão. */
export const CELULA_CARTAO: readonly [number, number] = [128, 96];
/** Inclinação (graus) da vista em que o cartão é desenhado: o meio da faixa da câmera (23° a 51°). */
const VISTA = (40 * Math.PI) / 180;
/** Onde (0..1 da altura da célula) fica o pé das pedras do meio do cartão. */
export const PE_CARTAO = 0.36;
/** Folga (fração da célula) em volta do desenho: o mip não traz o vizinho. */
const FOLGA = 0.05;

/** Meia largura da sombra de contato, em meias larguras da pedra. */
const SOMBRA_PE = 1.12;
/** O menor tom de uma pedra: abaixo dele é sombra de contato. */
export const TOM_MINIMO = 0.1;

export interface AtlasPedras { dados: Uint8Array; largura: number; altura: number }

/** Os planos de uma pedra de meia largura ~1: `fina` achata (a lasca). */
function planosDaPedra(fina: boolean, faces: number, r: () => number): Plano[] {
  if (faces === FACES_SEIXO) return direcoes(faces, 0.3, r).map((n) => ({ n, d: 0.86 + 0.08 * r() }));
  if (!fina) return direcoes(faces, 0.55, r).map((n) => ({ n, d: 0.7 + 0.28 * r() }));
  const out: Plano[] = [{ n: unit([(r() - 0.5) * 0.3, 1, (r() - 0.5) * 0.3]), d: 0.2 + 0.12 * r() }, { n: [0, -1, 0], d: 0.2 }];
  const lados = 5 + Math.floor(r() * 2), giro = r() * Math.PI * 2;
  for (let i = 0; i < lados; i++) {
    const a = giro + ((i + 0.6 * (r() - 0.5)) / lados) * Math.PI * 2;
    out.push({ n: unit([Math.cos(a), 0.15 + 0.5 * r(), Math.sin(a)]), d: 0.5 + 0.42 * r() });
  }
  return out;
}

/** Quantas pedras cada tipo de cartão junta, a meia largura delas (fração do cartão) e se são lascas. */
const RECEITA: Record<TipoCartaoPedra, { n: readonly [number, number]; raio: readonly [number, number]; fina: number }> = {
  miudo: { n: [20, 28], raio: [0.03, 0.078], fina: 0.15 },
  cascalho: { n: [14, 20], raio: [0.04, 0.115], fina: 0.2 },
  lasca: { n: [14, 20], raio: [0.04, 0.12], fina: 0.9 },
  avulsa: { n: [8, 12], raio: [0.03, 0.14], fina: 0.25 },
  // O seixo é redondo (`FACES_SEIXO`): a água gastou as quinas.
  seixo: { n: [15, 22], raio: [0.035, 0.09], fina: 0 },
};
const FACES_SEIXO = 26;
/** Quantas pedras tem o desenho ralo, em vezes o cheio. */
const RALO = 0.4;

/**
 * O atlas: uma linha por tipo, uma coluna por desenho. RG a normal no espaço
 * da câmera (x para a direita, y para cima), B o tom (a cor da pedra e o
 * escuro do pé dela; 0 é a sombra de contato no chão), A a cobertura.
 */
export function atlasDasPedras(): AtlasPedras {
  const [cw, ch] = CELULA_CARTAO, tipos = Object.keys(CARTAO_PEDRA) as TipoCartaoPedra[];
  const largura = cw * VARIANTES_CARTAO_PEDRA, altura = ch * tipos.length;
  const dados = new Uint8Array(largura * altura * 4), fundo = new Float32Array(largura * altura).fill(-Infinity);
  const sen = Math.sin(VISTA), cos = Math.cos(VISTA);
  for (const tipo of tipos) for (let v = 0; v < VARIANTES_CARTAO_PEDRA; v++) {
    const linha = CARTAO_PEDRA[tipo], r = sorteio(0x7a31 + linha * 7919 + v * 104729), rec = RECEITA[tipo];
    // Os desenhos da segunda metade são ralos: pedras soltas e espalhadas, sem o cacho no meio.
    const ralo = v >= VARIANTES_CARTAO_PEDRA / 2, n = Math.round((rec.n[0] + r() * (rec.n[1] - rec.n[0])) * (ralo ? RALO : 1));
    const pes: Array<[V3, number]> = [];
    for (let i = 0; i < n; i++) {
      // A primeira é a maior, no meio; as outras em volta, da maior para a menor.
      const t = i / Math.max(1, n - 1), raio = rec.raio[1] + (rec.raio[0] - rec.raio[1]) * Math.min(1, t * 1.15 * (0.75 + 0.5 * r()));
      const a = r() * Math.PI * 2, d = i || ralo ? Math.sqrt(0.12 + 0.88 * r()) : 0.12;
      const centro: V3 = [Math.cos(a) * d * (0.5 - FOLGA - raio), 0, Math.sin(a) * d * (0.32 - 0.6 * raio)];
      desenhar(centro, raio, r() < rec.fina, 0.35 + 0.65 * r(), r);
      pes.push([centro, raio]);
    }
    for (const [centro, raio] of pes) assentar(centro, raio);
    /** A sombra de contato: uma elipse no chão em volta do pé, atrás de toda pedra. */
    function assentar(centro: V3, raio: number): void {
      const rx = raio * SOMBRA_PE * cw, ry = rx * sen, mx = (centro[0] + 0.5) * cw, my = ch * PE_CARTAO - centro[2] * sen * cw;
      for (let y = Math.max(2, Math.floor(my - ry)); y <= Math.min(ch - 3, my + ry); y++) for (let x = Math.max(2, Math.floor(mx - rx)); x <= Math.min(cw - 3, mx + rx); x++) {
        const k = (linha * ch + y) * largura + v * cw + x;
        if (((x + 0.5 - mx) / rx) ** 2 + ((y + 0.5 - my) / ry) ** 2 > 1 || fundo[k] > -Infinity) continue;
        dados.set([128, Math.round((cos * 0.5 + 0.5) * 255), 0, 255], k * 4);
      }
    }
    /** Uma pedra em pixels: os triângulos dela, com profundidade. */
    function desenhar(centro: V3, raio: number, fina: boolean, tom: number, rnd: () => number): void {
      const giro = rnd() * Math.PI * 2, c = Math.cos(giro), s = Math.sin(giro), fino = 0.7 + 0.3 * rnd(), alto = fina ? 1 : 0.65 + 0.3 * rnd();
      const tomba = fina ? (rnd() - 0.5) * 0.7 : 0, ct = Math.cos(tomba), st = Math.sin(tomba);
      const vira = (p: V3): V3 => { const y = p[1] * ct - p[0] * st, x = p[0] * ct + p[1] * st; return [x * c - p[2] * s, y, x * s + p[2] * c]; };
      const leva = (p: V3): V3 => { const q = vira([p[0], p[1] * alto, p[2] * fino]); return soma(centro, mul(soma(q, [0, 0.45, 0]), raio)); };
      poliedro(planosDaPedra(fina, tipo === 'seixo' ? FACES_SEIXO : 11, rnd), (pa, pb, pc) => {
        const [A, B, C] = [leva(pa), leva(pb), leva(pc)];
        let nm = unit(cruz(sub(B, A), sub(C, A)));
        if (ponto(nm, sub(mul(soma(soma(A, B), C), 1 / 3), soma(centro, [0, 0.45 * raio, 0]))) < 0) nm = mul(nm, -1);
        if (nm[1] * sen + nm[2] * cos <= 0) return;
        const face = tom * (0.9 + 0.2 * Math.abs((nm[0] * 7.3 + nm[2] * 3.1) % 1));
        const tela = (p: V3): V3 => [(p[0] + 0.5) * cw, ch * PE_CARTAO + (p[1] * cos - p[2] * sen) * cw, (p[1] * sen + p[2] * cos)];
        const [a, b, d] = [tela(A), tela(B), tela(C)], area = (b[0] - a[0]) * (d[1] - a[1]) - (b[1] - a[1]) * (d[0] - a[0]);
        if (Math.abs(area) < 1e-6) return;
        for (let y = Math.max(1, Math.floor(Math.min(a[1], b[1], d[1]))); y <= Math.min(ch - 2, Math.max(a[1], b[1], d[1])); y++) {
          for (let x = Math.max(1, Math.floor(Math.min(a[0], b[0], d[0]))); x <= Math.min(cw - 2, Math.max(a[0], b[0], d[0])); x++) {
            const px = x + 0.5, py = y + 0.5;
            const w1 = ((px - a[0]) * (d[1] - a[1]) - (py - a[1]) * (d[0] - a[0])) / area, w2 = ((b[0] - a[0]) * (py - a[1]) - (b[1] - a[1]) * (px - a[0])) / area;
            if (w1 < 0 || w2 < 0 || w1 + w2 > 1) continue;
            const z = a[2] + (b[2] - a[2]) * w1 + (d[2] - a[2]) * w2, k = (linha * ch + y) * largura + v * cw + x;
            if (z <= fundo[k]) continue;
            fundo[k] = z;
            const h = A[1] + (B[1] - A[1]) * w1 + (C[1] - A[1]) * w2;
            dados[k * 4] = Math.round((nm[0] * 0.5 + 0.5) * 255);
            dados[k * 4 + 1] = Math.round(((nm[1] * cos - nm[2] * sen) * 0.5 + 0.5) * 255);
            dados[k * 4 + 2] = Math.round(Math.max(TOM_MINIMO, clamp01(face * (0.3 + 0.7 * smoothstep(-0.1, 0.75, h / raio)))) * 255);
            dados[k * 4 + 3] = 255;
          }
        }
      });
    }
  }
  espalhar(dados, largura, altura, 6);
  return { dados, largura, altura };
}

/** Leva a cor da borda da pedra para os pixels vazios em volta: o filtro e o mip não trazem preto. */
function espalhar(dados: Uint8Array, largura: number, altura: number, voltas: number): void {
  const cheio = new Uint8Array(largura * altura);
  for (let i = 0; i < cheio.length; i++) cheio[i] = dados[i * 4 + 3] ? 1 : 0;
  for (let q = 0; q < voltas; q++) {
    const novos: number[] = [];
    for (let y = 1; y < altura - 1; y++) for (let x = 1; x < largura - 1; x++) {
      const k = y * largura + x;
      if (cheio[k]) continue;
      const de = [k - 1, k + 1, k - largura, k + largura].find((j) => cheio[j]);
      if (de === undefined) continue;
      for (let c = 0; c < 3; c++) dados[k * 4 + c] = dados[de * 4 + c];
      novos.push(k);
    }
    for (const k of novos) cheio[k] = 1;
  }
}

/** A pedra maior: `v` em trios, a normal da face e o tom (0..1) dela por vértice, frente anti-horária, centro na origem. */
export interface MalhaChao { v: number[]; n: number[]; tom: number[] }

/** A malha das pedras maiores, de meia largura ~1: irregular, para mostrar outra pedra em cada posição. */
export function malhaDoChao(): MalhaChao {
  const r = sorteio(0x51d3), out: MalhaChao = { v: [], n: [], tom: [] };
  poliedro(direcoes(9, 0.7, r).map((n) => ({ n, d: 0.62 + 0.36 * r() })), (a, b, c, n) => {
    const certo = ponto(cruz(sub(b, a), sub(c, a)), n) > 0, tom = 0.85 + 0.15 * Math.abs((n[0] * 7.3 + n[2] * 3.1) % 1);
    for (const p of certo ? [a, b, c] : [a, c, b]) {
      out.v.push(...p);
      out.n.push(...n);
      out.tom.push(tom);
    }
  });
  return out;
}
