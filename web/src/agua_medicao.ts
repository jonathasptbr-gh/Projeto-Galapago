import * as THREE from 'three';
import { OTIM } from './otim';

/**
 * AC16 — CHAVES DE MEDIÇÃO DA ÁGUA (estudo `docs/estudos/agua`).
 *
 * O shader da lâmina de lago e rio (`materialAguaRasa`, com contorno) tem três
 * trechos que o TESTE DE GPU troca para medir no aparelho, cada um atrás de um
 * `#define` posto aqui, no começo do fragmento:
 *
 * - `AGUA_R8_B45` (`OTIM.aguaCodigoR8B45`, ligada): os ramos do R8 e do B45 no
 *   laço dos obstáculos e do animal. O ANTIGO é fixo desde o B45d e os ramos
 *   nunca rodam; sem eles o programa é menor e a imagem é a mesma.
 * - `AGUA_CAUSTICA_RUIDO` (`OTIM.aguaCausticasNoShader`, ligada): a cáustica de
 *   hoje (dois ruídos de valor e a linha onde eles se cruzam).
 *   `AGUA_CAUSTICA_NOVA` (`OTIM.aguaCausticaNova`, desligada): a alternativa,
 *   uma rede de células numa textura de 128² (`pixelsCaustica`) lida duas
 *   vezes, em escalas e derivas diferentes, com o mínimo das duas. Sem nenhuma
 *   das duas, a cáustica é zero.
 * - `AGUA_REF_DESFOQUE` (`OTIM.aguaReflexoDesfoque`, ligada): as 4 amostras do
 *   desfoque do reflexo por tela no ALTA.
 * - `AGUA_SEM_RAIO` (só na lâmina das poças e da cheia, quando
 *   `OTIM.aguaPocasComRaio` desliga): a poça reflete só o céu pintado, sem o
 *   raio na cena; lagos e rios seguem com ele.
 *
 * Com as chaves no padrão, o texto do programa é o de antes (os defines
 * recolocam cada trecho) e a chave de programa não muda. Trocar recompila no
 * próximo desenho (o `needsUpdate` no `onBeforeRender`, como no AC14).
 */

/** O estado das chaves na chave do programa ('' no padrão: a chave de hoje). `poca`: a lâmina das poças. */
export function estadoChavesDaAgua(poca = false): string {
  const r8 = OTIM.aguaCodigoR8B45, c = OTIM.aguaCausticasNoShader, nova = OTIM.aguaCausticaNova, d = OTIM.aguaReflexoDesfoque;
  const raio = !poca || OTIM.aguaPocasComRaio;
  // AG1b: o contorno na linha d'água (desligado = a chave de hoje).
  const linha = OTIM.aguaContornoLinha ? '|ag1b' : '';
  if (r8 && c && !nova && d && raio) return linha;
  return `|ac16:${r8 ? 'r8' : '-'}${nova ? 'cn' : c ? 'c' : '-'}${d ? 'd' : '-'}${raio ? '' : 'p'}${linha}`;
}

/** Os `#define` do estado atual, para o começo do fragmento (`poca`: a lâmina das poças e da cheia). */
export function definesDaAgua(poca = false): string {
  const linhas: string[] = [];
  if (poca && !OTIM.aguaPocasComRaio) linhas.push('#define AGUA_SEM_RAIO');
  if (OTIM.aguaCodigoR8B45) linhas.push('#define AGUA_R8_B45');
  if (OTIM.aguaCausticaNova) linhas.push('#define AGUA_CAUSTICA_NOVA');
  else if (OTIM.aguaCausticasNoShader) linhas.push('#define AGUA_CAUSTICA_RUIDO');
  if (OTIM.aguaReflexoDesfoque) linhas.push('#define AGUA_REF_DESFOQUE');
  return linhas.join('\n') + '\n';
}

/** Recompila `mat` no próximo desenho quando as chaves mudam; a chave de programa leva o estado. */
export function comChavesDaAgua(mat: THREE.Material, poca = false): void {
  const chave = mat.customProgramCacheKey;
  mat.customProgramCacheKey = () => `${chave.call(mat)}${estadoChavesDaAgua(poca)}`;
  let aplicado = estadoChavesDaAgua(poca);
  const anterior = mat.onBeforeRender;
  mat.onBeforeRender = function (this: THREE.Material, ...args: Parameters<THREE.Material['onBeforeRender']>): void {
    const agora = estadoChavesDaAgua(poca);
    if (agora !== aplicado) {
      aplicado = agora;
      mat.needsUpdate = true;
    }
    anterior.apply(this, args);
  };
}

/** Lado da textura da cáustica nova e número de células por lado (repete sem emenda). */
export const CAUSTICA_LADO = 128;
export const CAUSTICA_CELULAS = 8;

/**
 * A rede da cáustica nova (pura, testada): para cada texel, a distância à
 * borda entre as duas células de Voronoi mais perto (F2 − F1, com pontos
 * sorteados por célula numa grade que dá a volta), virada em linha clara:
 * fina e forte na borda, apagando para dentro da célula. A grade dá a volta,
 * então a textura repete sem emenda. Valores em 0–255.
 */
export function pixelsCaustica(lado = CAUSTICA_LADO, celulas = CAUSTICA_CELULAS, semente = 7): Uint8Array {
  const sorteio = (i: number, k: number, eixo: number): number => {
    let h = Math.imul(i + 1, 374761393) ^ Math.imul(k + 1, 668265263) ^ Math.imul(eixo + 1, 1442695041) ^ Math.imul(semente, 144665);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  };
  const pontos: number[] = [];
  for (let k = 0; k < celulas; k++) {
    for (let i = 0; i < celulas; i++) pontos.push(i + 0.15 + 0.7 * sorteio(i, k, 0), k + 0.15 + 0.7 * sorteio(i, k, 1));
  }
  const px = new Uint8Array(lado * lado);
  for (let y = 0; y < lado; y++) {
    for (let x = 0; x < lado; x++) {
      const u = ((x + 0.5) / lado) * celulas, v = ((y + 0.5) / lado) * celulas;
      const ci = Math.floor(u), ck = Math.floor(v);
      let f1 = Infinity, f2 = Infinity;
      for (let dk = -1; dk <= 1; dk++) {
        for (let di = -1; di <= 1; di++) {
          const i = ci + di, k = ck + dk;
          const iw = ((i % celulas) + celulas) % celulas, kw = ((k % celulas) + celulas) % celulas;
          const p = (kw * celulas + iw) * 2;
          const pxw = pontos[p] + (i - iw), pyw = pontos[p + 1] + (k - kw);
          const d = Math.hypot(u - pxw, v - pyw);
          if (d < f1) {
            f2 = f1;
            f1 = d;
          } else if (d < f2) f2 = d;
        }
      }
      // Borda (F2 − F1 ≈ 0) clara, em ~0,12 da célula; um véu fraco dentro dela.
      const q = (f2 - f1) / 0.12;
      const borda = Math.exp(-q * q);
      const veu = 0.12 * Math.max(0, 1 - f1);
      px[y * lado + x] = Math.round(255 * Math.min(1, borda + veu));
    }
  }
  return px;
}

let texturaCaustica: THREE.DataTexture | null = null;

/** A textura da cáustica nova (feita uma vez; repete e tem mipmaps). */
export function texturaDaCaustica(): THREE.DataTexture {
  if (texturaCaustica) return texturaCaustica;
  const t = new THREE.DataTexture(pixelsCaustica(), CAUSTICA_LADO, CAUSTICA_LADO, THREE.RedFormat, THREE.UnsignedByteType);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  texturaCaustica = t;
  return t;
}
