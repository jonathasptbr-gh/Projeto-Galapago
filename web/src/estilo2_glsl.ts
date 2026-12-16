/**
 * ESTUDO ESTILO2 — a parte do CHÃO PINTADO que entra nos shaders da grama e do
 * chão (`docs/ESTUDO-ESTILO2.md`). Só compila com `?estilo2=` no endereço:
 * sem ele `ESTILO2_LIGADO` é falso, nenhum trecho daqui entra em shader
 * nenhum e o quadro é o de sempre (conferido pela soma dos bytes da tela).
 *
 * Com o estudo ligado, os trechos compilam sempre e um uniform escolhe o
 * estilo na hora (`uPintado.x`): a mesma página mede o Normal e o chão
 * pintado na mesma cena.
 */
import * as THREE from 'three';
import { estilo2DaUrl, raioDaUrl } from './sim/estilo2';

const BUSCA = typeof location !== 'undefined' ? location.search : '';

/** O estilo do endereço; `null` = o jogo de sempre. */
export const ESTILO2_INICIAL = estilo2DaUrl(BUSCA);
export const ESTILO2_LIGADO = ESTILO2_INICIAL !== null;
const RAIO = raioDaUrl(BUSCA);

/** Uniforms do chão pintado, os MESMOS objetos em todo material (grama e chão). */
export const UNIFORMS_PINTADO: Record<string, THREE.IUniform> = {
  /**
   * x: os cartões saem longe do lobo; y: as cerdas também; z: o chão pinta a
   * grama (0/1 cada; separados para medir as parcelas).
   */
  uPintado: { value: new THREE.Vector3(0, 1, 0) },
  /** x, z do lobo (mundo), raio e borda em que os cartões ficam. */
  uPintadoLobo: { value: new THREE.Vector4(0, 0, RAIO.raio, RAIO.borda) },
  /** Direção do vento (x, z), força e tempo (os do vento das árvores). */
  uPintadoVento: { value: new THREE.Vector4(1, 0, 0, 0) },
  /** As duas cores da grama da estação (as da grama: `uGramaA`/`uGramaB`). */
  uPintadoGramaA: { value: new THREE.Vector3(0.4, 0.55, 0.2) },
  uPintadoGramaB: { value: new THREE.Vector3(0.5, 0.6, 0.25) },
  /** Tom da base, tom da ponta (os da grama) e o brilho geral da pincelada. */
  uPintadoTom: { value: new THREE.Vector3(0.6, 1.1, 0.48) },
  /** Cor da base fria (a da grama: `uGramaBaseCor`). */
  uPintadoBaseCor: { value: new THREE.Vector3(1, 1, 1) },
};

const DECL = `uniform vec3 uPintado;
uniform vec4 uPintadoLobo;
`;

/** Junto das declarações do vértice do cartão e da cerda. */
export const PINTADO_VERTICE_DECL = DECL;

/**
 * Quanto a planta fica (GLSL), a mesma conta de `sim/estilo2.cartaoFica`: o
 * capim alto fica; perto do lobo fica, e na borda cada tufo tem o seu raio
 * (sorteado pela posição) e encolhe para o chão — a borda rareia em vez de
 * ser um círculo.
 */
const FICA = (mundo: string, alta: string, liga: string): string => `
      float pintadoSorte = fract(sin(dot(mod(floor(${mundo} * 7.0), 289.0), vec2(12.9898, 78.233))) * 43758.5453);
      float pintadoRaio = uPintadoLobo.z + (pintadoSorte - 0.5) * 2.0 * uPintadoLobo.w;
      float pintadoFica = max(${alta}, 1.0 - smoothstep(pintadoRaio - 0.6, pintadoRaio, distance(${mundo}, uPintadoLobo.xy)));
      pintadoFica = mix(1.0, pintadoFica, ${liga});
      transformed *= step(0.001, pintadoFica);
      transformed.y *= pintadoFica;`;

/**
 * Fim do vértice do cartão (`cartaoMundo`, `cartaoAlta` já calculados): longe
 * do lobo a grama baixa some (todos os vértices no pé: nenhum fragmento).
 */
export const PINTADO_CARTAO = FICA('cartaoMundo.xz', 'cartaoAlta', 'uPintado.x');

/** O mesmo para a cerda (`uPintado.y` decide se ela também sai). */
export const PINTADO_CERDA = FICA('gramaMundo.xz', 'gramaAltaK', 'uPintado.x * uPintado.y');

export const PINTADO_CHAO_DECL = `${DECL}uniform vec4 uPintadoVento;
uniform vec3 uPintadoGramaA;
uniform vec3 uPintadoGramaB;
uniform vec3 uPintadoTom;
uniform vec3 uPintadoBaseCor;
vec4 pintadoHash4(vec2 p) {
  vec4 p4 = fract(vec4(p.xyxy) * vec4(0.1031, 0.1030, 0.0973, 0.1099));
  p4 += dot(p4, p4.wzxy + 33.33);
  return fract((p4.xxyz + p4.yzzw) * p4.zywx);
}
`;

/** A última linha do fragmento do chão (`chao_view.ts`), onde a pincelada entra antes. */
export const PINTADO_CHAO_ANCORA = 'diffuseColor.rgb = clamp(cor, 0.0, 1.0) / max(vCorVertice, vec3(1e-3));';

/**
 * A pincelada no chão, no lugar dos cartões: onde a máscara diz grama, fora da
 * clareira e da neve. Traços em células de 0,33 u: cada
 * célula tem um traço afilado, com centro, ângulo e tom sorteados — escuro
 * frio da base, a cor da estação ou claro da ponta —, e cada pixel olha as
 * 2×2 células mais perto, então o traço passa da borda da célula sem corte.
 * O rumo geral muda devagar pelo chão; o vento verga os traços (um balanço
 * por célula). Na trilha (pegada `A`) o traço deita na direção do vento e o
 * claro some: penteada, um pouco mais escura.
 */
export const PINTADO_CHAO = `if (uPintado.z > 0.5) {
        float ptPeso = grama * (1.0 - terraChao) * (1.0 - neveChao) * (1.0 - 0.7 * folhaChao);
        if (ptPeso > 0.0) {
          float ptTrilha = smoothstep(0.02, 0.22, sp.a);
          float ptMancha = texture2D(tDetalhe, vChaoXZ * 0.06 + 0.43).r;
          vec3 ptCor = mix(uPintadoGramaA, uPintadoGramaB, clamp(0.5 + (ptMancha - 0.5) * 1.8, 0.0, 1.0));
          ptCor *= estiloTinta(quenteChao) * uPintadoTom.z;
          vec3 ptEscuro = ptCor * uPintadoTom.x * uPintadoBaseCor;
          vec3 ptClaro = ptCor * uPintadoTom.y;
          vec3 ptTinta = mix(ptEscuro, ptCor, 0.55);
          // O rumo dos traços segue a vista (a lâmina de pé aparece vertical na
          // tela): o eixo z da câmera no chão.
          float ptVista = atan(viewMatrix[2][2], viewMatrix[0][2]);
          // Uma camada de células de 0,33 u; cada pixel olha as 2×2 mais perto
          // (o traço passa da borda da célula sem corte). Um hash vetorial por
          // célula e o rumo lido uma vez por pixel: barato no fragmento.
          float ptRumo = ptVista + (texture2D(tDetalhe, vChaoXZ * 0.005 + 0.21).r - 0.5) * 0.8;
          float ptVaivem = uPintadoVento.z * 0.25;
          float ptTrilhaAng = atan(uPintadoVento.y, uPintadoVento.x);
          vec2 ptG = vChaoXZ / 0.33;
          vec2 ptI = floor(ptG - 0.5);
          for (int ptK = 0; ptK < 4; ptK++) {
            vec2 ptCel = ptI + vec2(float(ptK - (ptK / 2) * 2), float(ptK / 2));
            vec4 h = pintadoHash4(mod(ptCel, 289.0));
            vec2 ptC = ptCel + 0.5 + (h.xy - 0.5) * 0.7;
            float ptAng = ptRumo + (h.z - 0.5) * 0.7 + sin(uPintadoVento.w * 1.6 + h.x * 6.283) * ptVaivem;
            ptAng = mix(ptAng, ptTrilhaAng, 0.7 * ptTrilha);
            vec2 ptDir = vec2(cos(ptAng), sin(ptAng));
            vec2 ptD = ptG - ptC;
            float ptT = abs(dot(ptD, ptDir));
            float ptN = abs(dot(ptD, vec2(-ptDir.y, ptDir.x)));
            float ptL = 0.6 + 0.4 * h.w;
            float ptW = 0.2 * (1.0 - 0.7 * min(ptT / ptL, 1.0));
            float ptA = smoothstep(ptL, ptL * 0.75, ptT) * smoothstep(ptW, ptW * 0.45, ptN);
            vec3 ptTraco = h.w < 0.45 ? ptEscuro : (h.w < 0.75 ? ptCor : mix(ptClaro, ptCor, 0.6 * ptTrilha));
            ptTinta = mix(ptTinta, ptTraco, ptA * 0.9);
          }
          ptTinta *= 1.0 - 0.14 * ptTrilha;
          ptTinta = mix(ptTinta, ptTinta * uUmidadeCor, umidChao);
          ptTinta *= mix(vec3(1.0), uTinta, uTintaForca);
          cor = mix(cor, ptTinta, ptPeso);
        }
      }
      ${PINTADO_CHAO_ANCORA}`;

/** Maior escala vertical das instâncias `[inicio, fim)` (coluna y da matriz). */
export function alturaMaxima(matrizes: Float32Array, inicio: number, fim: number): number {
  let max = 0;
  for (let i = inicio; i < fim; i++) {
    const o = i * 16 + 4;
    const h = Math.hypot(matrizes[o], matrizes[o + 1], matrizes[o + 2]);
    if (h > max) max = h;
  }
  return max;
}

/**
 * O trecho de grama inteiro sai do desenho (nem o vértice roda) quando o
 * chão pintado está ligado para a camada, nenhuma planta dele é alta e a
 * caixa toda está além do maior raio em volta do lobo (raio + borda, onde o
 * último tufo já encolheu).
 */
export function pintadoEscondeTrecho(caixa: THREE.Box3, alturaMax: number, alta: number, cerda: boolean): boolean {
  const liga = UNIFORMS_PINTADO.uPintado.value as THREE.Vector3;
  if (liga.x < 0.5 || (cerda && liga.y < 0.5)) return false;
  if (alturaMax >= alta) return false;
  const l = UNIFORMS_PINTADO.uPintadoLobo.value as THREE.Vector4;
  const dx = Math.max(caixa.min.x - l.x, 0, l.x - caixa.max.x);
  const dz = Math.max(caixa.min.z - l.y, 0, l.y - caixa.max.z);
  return Math.hypot(dx, dz) > l.z + l.w;
}

/** Troca exata de uma ocorrência (o trecho do shader mudou → erro claro). */
export function trocarUma(fonte: string, antigo: string, novo: string): string {
  const i = fonte.indexOf(antigo);
  if (i < 0 || fonte.indexOf(antigo, i + 1) >= 0) throw new Error(`estilo2: trecho mudou: ${antigo.slice(0, 40)}`);
  return fonte.slice(0, i) + novo + fonte.slice(i + antigo.length);
}
