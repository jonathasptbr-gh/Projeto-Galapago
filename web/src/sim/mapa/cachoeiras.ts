/**
 * MA4b: a rocha das cachoeiras da montanha. Toda queda de `cachoeirasDoRio`
 * tem o que a justifica: a soleira — lajes de lado a lado, na borda de onde a
 * água cai —, pedras que furam a cortina larga, ombros que a emolduram, blocos
 * caídos no poço e a rocha à vista no chão em volta. O quanto de cada um sai da
 * altura e da largura da queda. Uma lista por rio, igual em qualquer janela.
 * Puro; vazio com a opção desligada.
 */
import { SOLEIRA, TOPO_DAGUA, TOPO_OMBRO, type FormaPedra } from '../pedra_malha';
import { distAoSegmento } from '../rng';
import { alturaJogoEm, inclinacaoJogoEm } from './altura_jogo';
import { sal } from './campo';
import { FECHA, VAO_DA_FORMACAO, fechaCanto, fechaPassagem, noPeDaFormacao } from './formacoes_montanha';
import { desenhoLivre } from './grupo_pedras';
import { AGUA_NO_RAIO, MENOR_CACHOEIRA, baciasDescritasNaArea, type Rio } from './hidrografia';
import { MONTANHA, RAIO_MACICO, chaveDoMundo, primeiraMontanha } from './montanha';
import { aguaFixaEm, baseJogo, rampaDoRelevo } from './relevo';
import { PAREDOES_NOVOS } from './relevo_opcao';
import { clamp01, hash2, ruidoValor, smoothstep } from './ruido';
import { LONGE_DO_PASSO, travessiasNaArea } from './travessias_montanha';

/** Uma queda: a linha do rio da borda ao pé, com a meia largura (u) da água em cada ponto. */
export interface Cachoeira {
  /** (x, z) da borda, de cada quebra e do pé. */
  linha: ReadonlyArray<readonly [number, number]>;
  meia: readonly number[];
  /** Quanto (u) a água cai. */
  alto: number;
  rio: Rio;
}

/** Uma pedra da queda; `topo` é a altura (u, no mundo) do alto dela. */
export interface PedraDaQueda {
  forma: FormaPedra;
  x: number;
  z: number;
  escala: number;
  alto: number;
  giro: number;
  topo: number;
  inclina?: [number, number, number];
  barra: boolean;
  /** PT1b: qual dos desenhos da forma (0 a 3). */
  desenho?: number;
}

/** Altura (u) da queda a partir da qual ela ganha ombros, e a da média: contrafortes ao longo da cortina. */
export const COM_OMBROS = 2.2;
export const MEDIA = 6;
/** Largura (u) da cortina que uma pedra divide, e a que pede duas. */
const FURA = 3;
const FURA_DUAS = 4.3;
/** Largura (u) que cada laje da soleira cobre. */
const POR_LAJE = 0.95;
const TOPO_DO_BLOCO = TOPO_DAGUA;
/** Altura (u) do topo de cada forma na escala 1. */
export const TOPO_DA_QUEDA: Partial<Record<FormaPedra, number>> = { soleira: 0, lavada: TOPO_DO_BLOCO, calhau: TOPO_DO_BLOCO, ombro: TOPO_OMBRO };
/** Folga (u) entre duas pedras que barram: por ela se passa. */
const VAO = 1.3;
/** Inclinação (graus) em que o chão já é parede: a pedra ali não barra. */
const NAO_ANDA = 45;
/** Até onde (u) da água vai a rocha do chão: na queda de 1 u, o que cada unidade soma e o teto. */
const ROCHA_ATE: readonly [number, number, number] = [1.5, 0.3, 4.2];
/** Quanto (u) da rocha passa da borda, rio acima, e do pé, rio abaixo. */
const ALEM = 1.2;
const S_QUEDA = 62011;
/** Lado (u) da célula da memória, e a folga que cobre o alcance da rocha e das pedras. */
const CELULA = 16;
const FOLGA = 7;

const doRio = new WeakMap<Rio, Cachoeira[]>();
/** As quedas do rio: segmentos seguidos em que a água cai mais que a da laje. */
function quedasDe(r: Rio): Cachoeira[] {
  let lista = doRio.get(r);
  if (lista) return lista;
  doRio.set(r, lista = []);
  const n = r.niveis.length - 1;
  for (let i = 0; r.lago && i < n; i++) {
    if (r.queda[i] <= MENOR_CACHOEIRA) continue;
    let e = i;
    while (e < n && r.queda[e] > MENOR_CACHOEIRA) e++;
    const linha: Array<[number, number]> = [], meia: number[] = [];
    for (let k = i; k <= e; k++) {
      linha.push([r.pontos[k * 2], r.pontos[k * 2 + 1]]);
      meia.push(r.raios[k] * AGUA_NO_RAIO);
    }
    lista.push({ linha, meia, alto: r.niveis[i] - r.niveis[e], rio: r });
    i = e;
  }
  return lista;
}

const memo = new Map<number, readonly Cachoeira[]>();
let mundoDoMemo = Number.NaN;
const NENHUMA: readonly Cachoeira[] = [];

/** As quedas que alcançam a célula de `CELULA` u. */
function naCelula(i: number, k: number, semente: number): readonly Cachoeira[] {
  const mundo = chaveDoMundo(semente), chave = i * 1048576 + k;
  if (mundo !== mundoDoMemo || memo.size > 4000) {
    memo.clear();
    mundoDoMemo = mundo;
  }
  let v = memo.get(chave);
  if (v) return v;
  const x0 = i * CELULA, z0 = k * CELULA, out: Cachoeira[] = [], m = primeiraMontanha(semente);
  if (Math.hypot(Math.max(x0 - m.x, 0, m.x - x0 - CELULA), Math.max(z0 - m.z, 0, m.z - z0 - CELULA)) < RAIO_MACICO) {
    const perto = ([x, z]: readonly [number, number]): boolean => x > x0 - FOLGA && x < x0 + CELULA + FOLGA && z > z0 - FOLGA && z < z0 + CELULA + FOLGA;
    for (const b of baciasDescritasNaArea(x0 - FOLGA, z0 - FOLGA, x0 + CELULA + FOLGA, z0 + CELULA + FOLGA, semente, baseJogo)) {
      for (const r of b.rios) out.push(...quedasDe(r).filter((q) => q.linha.some(perto)));
    }
  }
  memo.set(chave, v = out.length ? out : NENHUMA);
  return v;
}

/** As quedas com alguma parte a menos de `FOLGA` u do retângulo. */
export function cachoeirasNaArea(x0: number, z0: number, x1: number, z1: number, semente: number): Cachoeira[] {
  if (!MONTANHA.ligada) return [];
  // Pela borda, não pelo objeto: a bacia que saiu da memória e voltou traz outro rio igual.
  const out = new Map<string, Cachoeira>();
  for (let k = Math.floor(z0 / CELULA); k * CELULA < z1; k++) for (let i = Math.floor(x0 / CELULA); i * CELULA < x1; i++) for (const q of naCelula(i, k, semente)) {
    const chave = q.linha[0].join();
    if (!out.has(chave)) out.set(chave, q);
  }
  return [...out.values()];
}

/** Distância (u) do ponto à água da queda, da borda ao pé (negativa dentro). */
function daQueda(q: Cachoeira, x: number, z: number): number {
  let d = Infinity;
  for (let i = 1; i < q.linha.length; i++) {
    const [ax, az] = q.linha[i - 1], [bx, bz] = q.linha[i];
    d = Math.min(d, distAoSegmento(x, z, ax, az, bx, bz) - Math.max(q.meia[i - 1], q.meia[i]));
  }
  return d;
}

/** 0..1: quanto o chão no ponto é a rocha à vista em volta de uma queda. */
export function rochaDaCachoeira(x: number, z: number, semente: number): number {
  if (!MONTANHA.ligada) return 0;
  let v = 0;
  for (const q of naCelula(Math.floor(x / CELULA), Math.floor(z / CELULA), semente)) {
    const ate = Math.min(ROCHA_ATE[2], ROCHA_ATE[0] + ROCHA_ATE[1] * q.alto), d = daQueda(q, x, z) - ALEM * 0.5;
    if (d >= ate + 0.8) continue;
    // A borda se desfaz em dedos e ilhas, sem contorno.
    const torto = 1.6 * (ruidoValor(x / 1.9, z / 1.9, sal(S_QUEDA, semente)) - 0.5);
    v = Math.max(v, 1 - smoothstep(0.3 * ate, ate, d + torto));
  }
  return clamp01(v);
}

/** Quantos lugares cada bloco do poço experimenta. */
const TENTA = 6;

const pedras = new WeakMap<Cachoeira, readonly PedraDaQueda[]>();

/** As pedras de uma queda: as que barram deixam passagem entre si, à parede e à travessia. */
export function pedrasDaCachoeira(q: Cachoeira, semente: number): readonly PedraDaQueda[] {
  let v = pedras.get(q);
  if (!v) pedras.set(q, v = montar(q, semente));
  return v;
}

function montar(q: Cachoeira, semente: number): PedraDaQueda[] {
  // Na montanha de pedra, as dela são blocos (`blocos_queda`).
  if (PAREDOES_NOVOS.ligada) return [];
  const out: PedraDaQueda[] = [], n = q.linha.length - 1, s = sal(S_QUEDA, semente);
  const [bx, bz] = q.linha[0], [px, pz] = q.linha[n];
  let sorteios = 0;
  const h = (): number => hash2(Math.floor(bx * 8) + 131 * sorteios++, Math.floor(bz * 8), s);
  const chao = (x: number, z: number): number => alturaJogoEm(x, z, semente);
  const passos = travessiasNaArea(Math.min(bx, px) - FOLGA, Math.min(bz, pz) - FOLGA, Math.max(bx, px) + FOLGA, Math.max(bz, pz) + FOLGA, semente);
  /** O ponto a `u` segmentos da borda (além do pé, segue reto) e o rumo da água ali. */
  const eixo = (u: number): { x: number; z: number; c: number; s: number } => {
    const i = Math.max(0, Math.min(n - 1, Math.floor(u))), [ax, az] = q.linha[i], [cx, cz] = q.linha[i + 1], l = Math.hypot(cx - ax, cz - az) || 1;
    return { x: ax + (cx - ax) * (u - i), z: az + (cz - az) * (u - i), c: (cx - ax) / l, s: (cz - az) / l };
  };
  /** Meia largura (u) da água de verdade do lado `e` do eixo em `u`; onde ela abre em lago, a do rio. */
  const beira = (u: number, e: number): number => {
    const a = eixo(u), ate = 1.35 * q.meia[Math.max(0, Math.min(n, Math.round(u)))] + 0.5;
    let d = 0;
    while (d < ate && aguaFixaEm(a.x - a.s * e * d, a.z + a.c * e * d, semente)) d += 0.1;
    return d;
  };
  const em = (u: number, lado: number): { x: number; z: number; c: number; s: number } => {
    const a = eixo(u);
    return { ...a, x: a.x - a.s * lado, z: a.z + a.c * lado };
  };
  /** Cabe ali uma pedra que barra? */
  const cabe = (x: number, z: number, escala: number): boolean => rampaDoRelevo(x, z, semente) <= 0
    && out.every((o) => !o.barra || Math.hypot(o.x - x, o.z - z) > FECHA * (o.escala + escala) + VAO)
    && !noPeDaFormacao(x, z, semente, FECHA * escala + VAO_DA_FORMACAO)
    && !fechaPassagem(x, z, escala, chao) && !fechaCanto(x, z, escala, chao);
  const naTravessia = (x: number, z: number, escala: number): boolean => passos.some((t) => distAoSegmento(x, z, ...t.margens[0], ...t.margens[1]) < LONGE_DO_PASSO + FECHA * escala);
  const nivelEm = (x: number, z: number): number => aguaFixaEm(x, z, semente)?.nivel ?? chao(x, z);

  // A soleira: lajes desiguais e desencontradas sob a água rasa, que passa por cima; uma ou outra mais funda, por onde ela escorre, ou fora d'água.
  const a = beira(0, -1), b = beira(0, 1), largura = a + b, lajes = Math.max(2, Math.round((largura + 0.5) / POR_LAJE)), nivel = nivelEm(eixo(-0.15).x, eixo(-0.15).z);
  const cortes = [0], cobre = largura + 0.5;
  for (let k = 0; k < lajes; k++) cortes.push(cortes[k] + 0.45 + h());
  for (let k = 0; k < lajes; k++) {
    const de = (cortes[k] / cortes[lajes]) * cobre, ate = (cortes[k + 1] / cortes[lajes]) * cobre, sorte = h();
    const p = em(-0.04 + 0.2 * h(), -a - 0.25 + (de + ate) / 2), escala = Math.max(0.3, ((ate - de) / (2 * SOLEIRA.largo)) * (1.15 + 0.2 * h()));
    if (naTravessia(p.x, p.z, escala)) continue;
    out.push({
      forma: 'soleira', x: p.x, z: p.z, escala, alto: (0.8 + 0.25 * h()) / escala, giro: Math.atan2(p.c, p.s) + 0.5 * (h() - 0.5),
      topo: nivel + (sorte < 0.3 ? -0.2 : sorte > 0.8 ? 0.1 : -0.03 - 0.05 * h()), barra: false,
    });
  }
  /** Uma pedra na água, com o alto `fora` u acima dela, se couber. */
  const naAgua = (u: number, lado: number, escala: number, fora: number): boolean => {
    const p = em(u, lado), agua = aguaFixaEm(p.x, p.z, semente);
    if (!agua || naTravessia(p.x, p.z, escala) || !cabe(p.x, p.z, escala)) return false;
    const topo = agua.nivel + fora, alto = Math.max(0.75, Math.min(1.7, (topo - chao(p.x, p.z) + 0.35 * escala) / (TOPO_DO_BLOCO * escala))), rumo = h() * Math.PI * 2;
    out.push({ forma: 'lavada', desenho: desenhoLivre(p.x, p.z, out, out.length % 4), x: p.x, z: p.z, escala, alto, giro: h() * Math.PI * 2, topo, inclina: [0.1 + 0.2 * h(), Math.cos(rumo), Math.sin(rumo)], barra: true });
    return true;
  };
  // As que furam a cortina larga.
  if (largura >= FURA) {
    const duas = largura >= FURA_DUAS, lado = h() < 0.5 ? -1 : 1, meio = (b - a) / 2;
    naAgua(0.3 + 0.15 * h(), meio + lado * largura * (duas ? 0.22 : 0.1), 0.5 + 0.2 * h(), 0.35);
    if (duas) naAgua(Math.min(n - 0.4, 0.55 + 0.5 * h()), meio - lado * largura * 0.24, 0.42 + 0.2 * h(), 0.35);
    for (let u = 1.6; u < n - 0.4; u += 1.1) naAgua(u, meio + (h() - 0.5) * 0.6 * largura, 0.45 + 0.25 * h(), 0.4);
  }
  /** Uma pedra fora da água: na parede, encravada; no chão, só onde se passa ao lado. */
  const doLado = (u: number, e: number, tamanho: number): void => {
    const agua = beira(u, e);
    for (let escala = tamanho; escala > 0.42; escala *= 0.72) {
      const p = em(u, e * (agua + 0.5 * escala)), parede = inclinacaoJogoEm(p.x, p.z, semente) > NAO_ANDA;
      if (naTravessia(p.x, p.z, escala)) return;
      if (!parede && !cabe(p.x, p.z, escala)) continue;
      const alto = 0.85 + 0.35 * h();
      out.push({
        forma: 'ombro', x: p.x, z: p.z, escala, alto, giro: Math.atan2(p.c, p.s) + 0.7 * (h() - 0.5),
        topo: chao(p.x, p.z) + escala * (TOPO_OMBRO * alto - (parede ? 0.55 : 0.25)), barra: !parede,
      });
      return;
    }
  };
  if (q.alto >= COM_OMBROS) {
    const tamanho = Math.min(1.7, 0.6 + 0.13 * q.alto);
    for (const e of [-1, 1]) {
      doLado(-0.05, e, tamanho * (0.85 + 0.3 * h()));
      for (let u = 0.55; u < n - 0.1; u += 0.62) doLado(u + 0.15 * h(), e, Math.min(1.35, tamanho) * (0.65 + 0.45 * h()));
    }
  }
  // Os blocos caídos no poço, do maior ao menor: os primeiros encostam na beira, ao pé dos ombros; os outros rolaram para dentro.
  const blocos = q.alto >= MEDIA ? 6 : q.alto >= COM_OMBROS ? 4 : 2, maior = Math.min(1.15, 0.38 + 0.1 * q.alto);
  for (let k = 0; k < blocos; k++) {
    // O lugar que não serve cede a outro, para uma pedra menor.
    for (let q = 0, tamanho = maior * (1 - 0.13 * k) * (0.75 + 0.35 * h()); q < TENTA; q++, tamanho *= 0.82) {
      const u = n - 0.1 + (0.9 + 0.25 * q) * h(), e = (k + q) % 2 ? 1 : -1;
      if (naAgua(u, e * beira(u, e) * (k < 3 ? 0.8 + 0.25 * h() : 0.35 + 0.6 * h()), Math.max(0.3, tamanho), 0.15 + 0.18 * h())) break;
    }
  }
  // O entulho na junção: pedra miúda, meio enterrada, na linha da água do pé e junto do que já caiu. Pisa-se por cima.
  const miudas = q.alto >= COM_OMBROS ? 8 : 3;
  for (let k = 0; k < miudas; k++) {
    const u = n - 0.5 + 1.5 * h(), e = k % 2 ? 1 : -1, escala = 0.16 + 0.16 * h(), p = em(u, e * (beira(u, e) + 0.45 * (h() - 0.35)));
    if (naTravessia(p.x, p.z, 0) || rampaDoRelevo(p.x, p.z, semente) > 0) continue;
    const alto = 0.8 + 0.3 * h();
    out.push({ forma: 'calhau', desenho: desenhoLivre(p.x, p.z, out.filter((o) => o.forma === 'calhau'), k % 4), x: p.x, z: p.z, escala, alto, giro: h() * Math.PI * 2, topo: chao(p.x, p.z) + escala * alto * 0.6, barra: false });
  }
  return out;
}

/** O ponto, com `folga` u, está sobre a queda ou encosta numa pedra dela que barra? Ali não nasce outra pedra. */
export function naCachoeira(x: number, z: number, escala: number, barra: boolean, quedas: readonly Cachoeira[], semente: number): boolean {
  return quedas.some((q) => daQueda(q, x, z) < FECHA * escala || pedrasDaCachoeira(q, semente).some((p) => p.barra
    && Math.hypot(p.x - x, p.z - z) < FECHA * (p.escala + escala) + (barra ? VAO : -0.2)));
}
