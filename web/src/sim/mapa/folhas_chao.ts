/**
 * FOLHAS NO CHÃO (R32): no outono, a folha das árvores que a perdem cobre o
 * chão e a grama sob a copa e bem além dela, rareando em manchas, com a cor da
 * espécie, e se amontoa contra o tronco e a moita. Cada peça é uma folha ou um
 * grupinho de poucas. Puro: a célula de mundo sorteia as suas, então a
 * mesma célula dá as mesmas folhas em qualquer chunk ou janela. Só desenho: a
 * grama continua inteira embaixo.
 *
 * O lote de um chunk viaja dentro do lote da grama (`LoteGrama.folhas`). Os
 * cartões estão na ordem em que caem: a vista desenha só os que já caíram, e
 * fora da época não desenha nenhum.
 */
import type { AosPoucos } from '../aos_poucos';
import type { CampoNiveis } from '../niveis';
import { GRUPINHOS, MEIA_NA_CELULA, PUNHADOS } from '../folha_cartao';
import { FOLHAGENS, folhaQueCai, folhagemDaArvore, type FolhagemDaEspecie } from '../folhas_especie';
import { QUEDA_DO_ANO } from '../folhagem';
import { clamp01, naFaixa } from '../rng';
import { alturaChao } from './altura_jogo';
import { TAMANHO_CHUNK } from './campo';
import { matrizDeitada } from './cartao_deitado';
import { fundoDeCratera, type EdicaoRelevo } from './edicao_relevo';
import { COPA_NO_AR } from '../cobertura_copa';
import { campoGramaAlta } from './grama_alta';
import { aguaComBordaEm, aguaPodeTocarArea } from './relevo';
import { hash2, ruidoValor, smoothstep } from './ruido';
import type { ArvoreMapa } from './vegetacao';

/** Trechos do chunk (faixas de 8 u em x): a câmera descarta os que estão fora da tela. */
export const TRECHOS_FOLHAS = 2;
export const LADO_TRECHO_FOLHAS = TAMANHO_CHUNK / TRECHOS_FOLHAS;

/** As folhas de um chunk. */
export interface LoteFolhas {
  /** Matriz 4×4 por cartão, deitada na encosta. */
  matrizes: Float32Array;
  /** Por cartão: a espécie (`FOLHAGENS`) × `PUNHADOS` + o desenho, quando cai (fração do ano) e a altura sobre o chão (u). */
  dados: Float32Array;
  /** Onde começa cada trecho (`TRECHOS_FOLHAS` + 1); dentro dele, na ordem da queda. */
  cortes: Uint32Array;
  /** Menor e maior altura do chão com folha, por trecho. */
  alturas: Float32Array;
}

/** Peças por célula onde a folha cobre tudo, em `COLUNAS`² vagas, e as vagas a mais dos montes. */
const COLUNAS = 6;
const DO_MONTE = 26;
/** Comprimento (u) da folha: muitas miúdas e poucas grandes. */
const COMPRIDA: readonly [number, number] = [0.13, 0.3];
/** Quanto (u) a peça fica sobre o chão: rente à terra, no meio da grama ou na ponta dela. */
const SOBRE: readonly [number, number] = [0.05, 0.27];
/** Na grama alta (R27) ela para mais em cima: × (1 + isto por vez que ela cresce). */
const SOBRE_ALTA = 1.2;
/** Cheia até esta parte do raio da copa; daí rareia até o alcance (em raios, e no máximo tantas unidades além da copa). */
const CHEIA = 0.55;
const ALCANCE = { raios: 2.8, alem: 4.4 } as const;
/** A cobertura em manchas: o que o ruído deixa no vão e no monte de folha. */
const MANCHA: readonly [number, number] = [0.35, 1.6];
/** O monte: raio (u) dele em volta do tronco (a partir da casca) e da moita, e quanto (u) empilha. */
const MONTE = { tronco: 0.55, moita: 0.75, empilha: 0.12 } as const;
/** O maior alcance (u): as árvores até aqui fora do chunk entram na conta. */
export const ALCANCE_FOLHAS = 10;
/** Quanto (gradiente) a peça se inclina ao acaso. */
const TOMBA_FOLHA = 0.45;
/** Encosta (gradiente) em que a folha já não para. */
const ESCORRE: readonly [number, number] = [0.8, 1.4];
/** Longe assim (na medida de `borda`) da beira, a meia unidade inteira está em terra. */
const PERTO_DA_BEIRA = 1;
/** Folga (u) em volta da cova da árvore caída: na beira dela a folha ficaria no ar. */
const FORA_DA_COVA = 0.31;
const S_FOLHA = 73019;

/** LC5b: a folha da terra nua, que é pouca e está lá o ano todo: candidatas por célula, a chance de cada uma e quanto (u) ela fica sobre a terra. */
const DA_TERRA = { vagas: 7, chance: 0.34, sobre: [0.012, 0.035] } as const;
/** O `quando` da folha que já estava no chão. */
export const SEMPRE_NO_CHAO = -1;

/** O inverso da rampa suave de `desfolhaGradual`: em que parte da janela a fração `u` já caiu. */
const inversaDaRampa = (u: number): number => 0.5 - Math.sin(Math.asin(1 - 2 * u) / 3);

/** Quando (fração do ano) cai a parte `u` (0..1) das folhas desta espécie. */
export function quandoCai(f: FolhagemDaEspecie, u: number): number {
  const [de, ate] = f.janela ?? QUEDA_DO_ANO;
  return de + (ate - de) * inversaDaRampa(u);
}

/** O raio (u) da copa da árvore, o mesmo da chuva e da neve no ar. */
export const raioDaCopa = (a: ArvoreMapa): number => a.raio * COPA_NO_AR * (a.largura ?? 1);
/** Até onde (u) a folha de uma copa de raio `r` chega. */
export const alcanceDaFolha = (r: number): number => Math.min(r * ALCANCE.raios, r + ALCANCE.alem);

/**
 * As folhas do chunk `(cx, cz)`; `null` onde nenhuma árvore perto as perde.
 * `arvores`: as do chunk e as de até `ALCANCE_FOLHAS` u em volta. `semGrama`:
 * a cova da árvore caída, onde a peça ficaria no ar. `moitas`: onde a folha
 * se amontoa além do tronco. `terra`: quanto (0..1) do ponto é terra nua, que guarda umas folhas o ano todo.
 * B115: em pedaços; parando ou não, o resultado é o mesmo.
 */
export function* folhasDoChunkAosPoucos(
  cx: number, cz: number, semente: number, campo: CampoNiveis | null | undefined,
  arvores: readonly ArvoreMapa[], crateras: readonly EdicaoRelevo[] = [],
  semGrama?: (x: number, z: number, folga: number) => boolean, moitas: ReadonlyArray<{ x: number; z: number }> = [], terra?: (x: number, z: number) => number,
): AosPoucos<LoteFolhas | null> {
  const x0 = cx * TAMANHO_CHUNK, z0 = cz * TAMANHO_CHUNK;
  const fontes = arvores
    .map((a) => {
      const f = folhagemDaArvore(a);
      const r = raioDaCopa(a);
      return { x: a.x, z: a.z, r, longe: alcanceDaFolha(r), f, cai: folhaQueCai(f, a.porte) };
    })
    .filter((a) => a.cai > 0 && Math.hypot(Math.max(x0 - a.x, 0, a.x - x0 - TAMANHO_CHUNK), Math.max(z0 - a.z, 0, a.z - z0 - TAMANHO_CHUNK)) < a.longe);
  if (!fontes.length) return null;
  const temAgua = aguaPodeTocarArea(x0, z0, TAMANHO_CHUNK, TAMANHO_CHUNK, semente);
  const chao = (x: number, z: number): number => alturaChao(campo, x, z, semente);
  // A encosta é lida uma vez por meia unidade: as peças são muitas e miúdas.
  const encostas = new Map<number, [number, number]>();
  const encosta = (x: number, z: number): [number, number] => {
    const i = Math.floor((x - x0) * 2), j = Math.floor((z - z0) * 2), k = j * TAMANHO_CHUNK * 2 + i, ja = encostas.get(k);
    if (ja) return ja;
    const e = 0.3, mx = x0 + (i + 0.5) / 2, mz = z0 + (j + 0.5) / 2;
    const g: [number, number] = [(chao(mx + e, mz) - chao(mx - e, mz)) / (2 * e), (chao(mx, mz + e) - chao(mx, mz - e)) / (2 * e)];
    encostas.set(k, g);
    return g;
  };
  // A consulta da água é a parte cara: só perto da beira ela é feita peça por peça.
  const bordas = new Map<number, number>();
  const naAgua = (x: number, z: number): boolean => {
    const i = Math.floor((x - x0) * 2), j = Math.floor((z - z0) * 2), k = j * TAMANHO_CHUNK * 2 + i;
    let b = bordas.get(k);
    if (b === undefined) bordas.set(k, (b = aguaComBordaEm(x0 + (i + 0.5) / 2, z0 + (j + 0.5) / 2, semente).borda));
    return b > -0.15 - PERTO_DA_BEIRA && aguaComBordaEm(x, z, semente).borda > -0.15;
  };
  const alta = campoGramaAlta(semente);
  const matrizes: number[] = [], dados: number[] = [];
  const cortes = new Uint32Array(TRECHOS_FOLHAS + 1), alturas = new Float32Array(TRECHOS_FOLHAS * 2);
  for (let t = 0; t < TRECHOS_FOLHAS; t++) {
    const tx = x0 + t * LADO_TRECHO_FOLHAS;
    const daqui: { quando: number; matriz: number[]; desenho: number; sobre: number }[] = [];
    let baixo = Infinity, alto = -Infinity;
    for (let z = z0; z < z0 + TAMANHO_CHUNK; z++) for (let x = tx; x < tx + LADO_TRECHO_FOLHAS; x++) {
      if (x === tx) yield;
      const perto = fontes.filter((a) => Math.hypot(a.x - x - 0.5, a.z - z - 0.5) < a.longe + 1);
      if (!perto.length) continue;
      const montes = [
        // O tronco da perene também segura a folha da vizinha.
        ...arvores.filter((a) => Math.hypot(a.x - x - 0.5, a.z - z - 0.5) < 2).map((a) => ({ x: a.x, z: a.z, r: 0.1 * raioDaCopa(a), ate: MONTE.tronco })),
        ...moitas.filter((a) => Math.hypot(a.x - x - 0.5, a.z - z - 0.5) < 2).map((a) => ({ x: a.x, z: a.z, r: 0.2, ate: MONTE.moita })),
      ];
      const vagas = COLUNAS * COLUNAS;
      for (let q = 0; q < vagas + (montes.length ? DO_MONTE : 0); q++) {
        const h = (s: number): number => hash2(x, z, S_FOLHA + q * 23 + s);
        const px = q < vagas ? x + (q % COLUNAS + h(0)) / COLUNAS : x + h(0), pz = q < vagas ? z + (Math.floor(q / COLUNAS) + h(1)) / COLUNAS : z + h(1);
        const monte = montes.reduce((m, a) => Math.max(m, noMonte(a, px, pz)), 0);
        if (q >= vagas && h(12) >= monte) continue;
        const dona = arvoreDaFolha(perto, px, pz, h(2), h(3), monte);
        if (!dona) continue;
        if (temAgua && naAgua(px, pz)) continue;
        if (crateras.length && fundoDeCratera(crateras, px, pz)) continue;
        const [gx, gz] = encosta(px, pz);
        if (h(4) < smoothstep(ESCORRE[0], ESCORRE[1], Math.hypot(gx, gz))) continue;
        const qual = Math.floor(h(11) * PUNHADOS), lado = naFaixa(COMPRIDA, h(5) ** 1.6) / (2 * MEIA_NA_CELULA[GRUPINHOS[qual]]);
        const sobre = (naFaixa(SOBRE, h(6)) + MONTE.empilha * monte * h(13)) * (1 + SOBRE_ALTA * (alta(px, pz) - 1)), y = chao(px, pz);
        if (semGrama?.(px, pz, Math.max(FORA_DA_COVA, lado / 2))) continue;
        const matriz: number[] = [];
        matrizDeitada(matriz, px, y + sobre, pz, h(7) * Math.PI * 2, lado, 1, lado, gx + (h(8) - 0.5) * 2 * TOMBA_FOLHA, gz + (h(9) - 0.5) * 2 * TOMBA_FOLHA);
        daqui.push({ quando: quandoCai(dona, h(10)), matriz, desenho: dona.indice * PUNHADOS + qual, sobre });
        baixo = Math.min(baixo, y);
        alto = Math.max(alto, y);
      }
      if (!terra) continue;
      for (let q = 0; q < DA_TERRA.vagas; q++) {
        const h = (s: number): number => hash2(x, z, S_FOLHA + 2003 + q * 23 + s), px = x + h(0), pz = z + h(1);
        if (h(2) >= DA_TERRA.chance * smoothstep(0.3, 0.7, terra(px, pz))) continue;
        const dona = arvoreDaFolha(perto, px, pz, 0.15 * h(3), h(4), 1);
        if (!dona || (temAgua && naAgua(px, pz)) || (crateras.length && fundoDeCratera(crateras, px, pz))) continue;
        const qual = Math.floor(h(11) * PUNHADOS), lado = naFaixa(COMPRIDA, h(5) ** 1.6) / (2 * MEIA_NA_CELULA[GRUPINHOS[qual]]), [gx, gz] = encosta(px, pz);
        if (semGrama?.(px, pz, Math.max(FORA_DA_COVA, lado / 2))) continue;
        const sobre = naFaixa(DA_TERRA.sobre, h(6)), y = chao(px, pz), matriz: number[] = [];
        matrizDeitada(matriz, px, y + sobre, pz, h(7) * Math.PI * 2, lado, 1, lado, gx + (h(8) - 0.5) * 0.3, gz + (h(9) - 0.5) * 0.3);
        daqui.push({ quando: SEMPRE_NO_CHAO, matriz, desenho: dona.indice * PUNHADOS + qual, sobre });
        baixo = Math.min(baixo, y);
        alto = Math.max(alto, y);
      }
    }
    daqui.sort((a, b) => a.quando - b.quando);
    for (const c of daqui) {
      matrizes.push(...c.matriz);
      dados.push(c.desenho, c.quando, c.sobre);
    }
    cortes[t + 1] = dados.length / 3;
    alturas[t * 2] = baixo;
    alturas[t * 2 + 1] = alto;
  }
  return dados.length ? { matrizes: Float32Array.from(matrizes), dados: Float32Array.from(dados), cortes, alturas } : null;
}

/** Quanto (0..1) a folha se amontoa no ponto: rente ao pé, mais de um lado do que do outro. */
function noMonte(a: { x: number; z: number; r: number; ate: number }, x: number, z: number): number {
  const dx = x - a.x, dz = z - a.z, d = Math.hypot(dx, dz) - a.r;
  if (d < 0 || d >= a.ate) return 0;
  const vira = hash2(Math.floor(a.x * 8), Math.floor(a.z * 8), S_FOLHA + 3) * Math.PI * 2;
  return (1 - smoothstep(0.25 * a.ate, a.ate, d)) * (0.6 + 0.4 * Math.cos(Math.atan2(dz, dx) - vira));
}

/** A cobertura em manchas: grandes, com miúdas por dentro. */
const manchaEm = (x: number, z: number): number =>
  naFaixa(MANCHA, smoothstep(0.25, 0.7, 0.55 * ruidoValor(x * 0.45, z * 0.45, S_FOLHA + 1) + 0.45 * ruidoValor(x * 1.7, z * 1.7, S_FOLHA + 2)));

/** De que árvore é a folha neste ponto (a mais perto e mais farta tem mais chance); `null` onde ela não cobre. */
function arvoreDaFolha(perto: readonly { x: number; z: number; r: number; longe: number; f: FolhagemDaEspecie; cai: number }[], x: number, z: number, cobre: number, qual: number, monte: number): FolhagemDaEspecie | null {
  let soma = 0, livre = 1;
  const pesos = perto.map((a) => {
    const t = clamp01((Math.hypot(a.x - x, a.z - z) - CHEIA * a.r) / (a.longe - CHEIA * a.r)), p = a.cai * (1 - t) ** 1.7;
    soma += p;
    livre *= 1 - p;
    return p;
  });
  // O ruído custa: só é lido onde a mancha mais cheia ainda daria folha.
  if (cobre >= (1 - livre) * MANCHA[1] || cobre >= (1 - livre) * Math.max(monte, manchaEm(x, z))) return null;
  let v = qual * soma;
  for (let i = 0; i < perto.length; i++) if ((v -= pesos[i]) < 0) return perto[i].f;
  return perto[perto.length - 1].f;
}

/** Começo e fim (fração do ano; o fim já no ano seguinte) em que a folha apodrece e some do chão. */
const SOME: readonly [number, number] = [0.88, 1.1];
/** Começo e fim em que ela escurece e encharca. */
const APODRECE: readonly [number, number] = [0.7, 0.98];

/**
 * A folha no chão na fração do ano `f`: `ate` = já caíram (e ainda estão ali)
 * as de `quando` menor que isto, 0 sem nenhuma; `podre` = quanto escureceram.
 */
export function folhasNoChao(f: number): { ate: number; podre: number } {
  const [de] = QUEDA_DO_ANO;
  const x = f - Math.floor(f);
  if (x > SOME[1] - 1 && x < de) return { ate: 0, podre: 0 };
  const ano = x < de ? x + 1 : x;
  const ate = ano < SOME[0] ? ano : de + (SOME[0] - de) * (1 - (ano - SOME[0]) / (SOME[1] - SOME[0]));
  return { ate, podre: smoothstep(APODRECE[0], APODRECE[1], ano) };
}

/** As duas cores (linear) da folha seca de cada espécie, na ordem de `FOLHAGENS` (a perene não tem). */
export function coresDasFolhas(): number[] {
  return FOLHAGENS.flatMap((f) => [...(f.seca[0] ?? [0, 0, 0]), ...(f.seca[1] ?? f.seca[0] ?? [0, 0, 0])]);
}

/** Os buffers que atravessam o Worker sem cópia. */
export function buffersDasFolhas(l: LoteFolhas): ArrayBuffer[] {
  return [l.matrizes, l.dados, l.cortes, l.alturas].map((a) => a.buffer as ArrayBuffer);
}
