import * as THREE from 'three';

/**
 * MÁSCARA DE FOLHAS DA OCLUSÃO — 128×128 R8 gerada em CÓDIGO (2026-12-01,
 * revisão do pedido do operador).
 *
 * No zoom afastado o corredor entre a câmera e o animal não pode mais APAGAR o
 * bloco de folhas: o operador pediu que a copa atenuada continue lendo como
 * folhagem — **desadensamento**, não buraco. Esta textura é o que decide quais
 * fragmentos sobrevivem lá: uma máscara de folhas (elipses sobrepostas de
 * tamanhos, ângulos e tons de vazio diferentes), **densa (~2/3 de cobertura) e
 * com falhas**.
 *
 * Regras daqui (as mesmas de `grama_textura.ts`):
 *
 * - **Sem asset e sem `Math.random`**: bytes de um LCG com semente fixa, então
 *   o padrão é idêntico em qualquer aparelho e em qualquer quadro.
 * - **R8 (1 byte por pixel)**: máscara, não imagem — `RedFormat`. 0 é vazio e
 *   255 é folha; o mipmap (linear) transforma a média numa densidade, então de
 *   longe a máscara vira um véu uniforme em vez de cintilar.
 * - **Ladrilhável** (o shader amostra `xz de mundo × folhas_escala`, que corre
 *   por todo o mundo): cada elipse é pintada também nas oito voltas em torno
 *   da textura, então a emenda do ladrilho não aparece como uma reta.
 * - **Semente fixa** e cobertura exportada: o teste prova o tamanho, a
 *   cobertura na faixa pedida, que há falhas de verdade e que é determinística.
 *
 * Quem amostra é o fragmento de `oclusao_view.ts` (`uOclusaoFolhas`), preso ao
 * MUNDO (`xz`), para o padrão não escorregar quando a copa balança no vento.
 */

/** Lado da textura em pixels (potência de dois: mipmap sem dor). */
export const FOLHAS_LADO = 128;

/** Quantas elipses a máscara pinta. Calibrado para ~0,69 de cobertura. */
export const FOLHAS_ELIPSES = 420;

/** Faixa aceita pela prova: nem um véu ralo, nem uma copa sem falhas. */
export const FOLHAS_COBERTURA_MIN = 0.5;
export const FOLHAS_COBERTURA_MAX = 0.8;

/** Semente fixa: a máscara é sempre a mesma (e a mesma em todo aparelho). */
export const SEMENTE_FOLHAS = 20261201;

/** O que `texturaFolhasOclusao` devolve: bytes R8 + a cobertura medida. */
export interface TexturaFolhas {
  /** R8, `lado · lado` bytes; 255 = folha, 0 = falha. */
  dados: Uint8Array;
  lado: number;
  /** Fração de pixels com folha (0..1), medida na geração. */
  cobertura: number;
  /** Quantas elipses foram pintadas (para o teste e para o relatório). */
  elipses: number;
}

/** LCG determinístico (o mesmo de `grama_textura.ts` e `sim/vegetacao.ts`). */
function sorteio(semente: number): () => number {
  let s = semente >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/**
 * Pinta uma elipse girada, repetida nas oito voltas em torno da textura (o
 * ladrilho fecha). A elipse é a folha: os semi-eixos e o giro variam, e é a
 * sobreposição de muitas delas que faz o miolo denso com falhas nas bordas.
 */
function pintarElipse(
  dados: Uint8Array,
  lado: number,
  cx: number,
  cy: number,
  a: number,
  b: number,
  giro: number
): void {
  const cos = Math.cos(giro);
  const sen = Math.sin(giro);
  const alcance = Math.ceil(Math.max(a, b));
  const x0 = Math.floor(cx) - alcance;
  const x1 = Math.ceil(cx) + alcance;
  const y0 = Math.floor(cy) - alcance;
  const y1 = Math.ceil(cy) + alcance;
  const invA = 1 / (a * a);
  const invB = 1 / (b * b);
  for (let oy = -1; oy <= 1; oy++) {
    for (let ox = -1; ox <= 1; ox++) {
      const deslocX = ox * lado;
      const deslocY = oy * lado;
      for (let y = y0; y <= y1; y++) {
        const py = y + deslocY;
        if (py < 0 || py >= lado) continue;
        for (let x = x0; x <= x1; x++) {
          const px = x + deslocX;
          if (px < 0 || px >= lado) continue;
          // Coordenada da folha (centro no centro da elipse, eixo girado).
          const dx = px + 0.5 - cx;
          const dy = py + 0.5 - cy;
          const u = dx * cos + dy * sen;
          const v = -dx * sen + dy * cos;
          if (u * u * invA + v * v * invB <= 1) dados[py * lado + px] = 255;
        }
      }
    }
  }
}

/**
 * A máscara: `FOLHAS_ELIPSES` elipses com semi-eixos de ~1,5 a ~7 px, giro
 * livre e centros por todo o ladrilho. A variedade de tamanhos é o que faz ler
 * como folhas de espécies diferentes, não como uma peneira.
 */
export function texturaFolhasOclusao(semente = SEMENTE_FOLHAS): TexturaFolhas {
  const r = sorteio(semente);
  const lado = FOLHAS_LADO;
  const dados = new Uint8Array(lado * lado);
  const elipses = FOLHAS_ELIPSES;
  for (let i = 0; i < elipses; i++) {
    const cx = r() * lado;
    const cy = r() * lado;
    // Folha estreita e comprida, como as da copa: 2:1 a 4:1.
    const a = 2.5 + r() * 6.5;
    const b = Math.max(0.9, a * (0.3 + r() * 0.25));
    const giro = r() * Math.PI * 2;
    pintarElipse(dados, lado, cx, cy, a, b, giro);
  }
  let cheios = 0;
  for (let i = 0; i < dados.length; i++) if (dados[i] !== 0) cheios++;
  return { dados, lado, cobertura: cheios / dados.length, elipses };
}

/**
 * A máscara como `DataTexture`: R8, `flipY = false` (não importa: o padrão é
 * simétrico em uv), `RepeatWrapping` (o mundo inteiro usa o ladrilho) e
 * **mipmap linear** — de longe a média da máscara vira a densidade do véu, sem
 * cintilar; de perto aparecem as folhas e as falhas.
 */
export function criarTexturaFolhas(semente = SEMENTE_FOLHAS): THREE.DataTexture {
  const t = texturaFolhasOclusao(semente);
  const tex = new THREE.DataTexture(
    t.dados,
    t.lado,
    t.lado,
    THREE.RedFormat,
    THREE.UnsignedByteType
  );
  tex.name = 'oclusao-folhas';
  tex.flipY = false;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.colorSpace = THREE.NoColorSpace;
  // Linha de 128 bytes é múltipla de 4: o alinhamento não desloca nada, mas o
  // 1 explícito protege se o lado mudar de novo.
  tex.unpackAlignment = 1;
  tex.needsUpdate = true;
  return tex;
}
