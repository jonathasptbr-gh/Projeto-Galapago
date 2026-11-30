import * as THREE from 'three';

/**
 * MÁSCARA DE FOLHAS DA OCLUSÃO — 128×128 R8 gerada em CÓDIGO (revisão de
 * 2026-12-01, segundo pedido do operador).
 *
 * No zoom afastado o corredor entre a câmera e o animal não pode mais APAGAR o
 * bloco de folhas nem virar um chuvisco de dither: o operador pediu **furos
 * grandes, com a forma de folhas**, e a área restante **densa como uma copa**.
 * Esta textura é o que decide quais fragmentos sobrevivem lá: uma máscara de
 * folhas GRANDES (elipses de 6 a 18 px de semi-eixo, 84 delas), com **borda
 * suave** — valores de 0 a 255, não um binário recortado.
 *
 * Regras daqui (as mesmas de `grama_textura.ts`):
 *
 * - **Sem asset e sem `Math.random`**: bytes de um LCG com semente fixa, então
 *   o padrão é idêntico em qualquer aparelho e em qualquer quadro.
 * - **R8 (1 byte por pixel)**: máscara, não imagem — `RedFormat`. O piso
 *   (`FOLHAS_VALOR_MIN`, 20) é o vazio e 255 é folha; o mipmap (linear)
 *   transforma a média numa densidade, então de longe a máscara vira um véu
 *   uniforme em vez de cintilar.
 * - **Borda suave**: o miolo da elipse é 255 e a borda cai por `smoothstep`
 *   até 0. É essa rampa que o shader lê como máscara contínua e o filtro
 *   linear (e o mipmap) aproveita — um binário faria a folha serrilhada.
 * - **Poucas e grandes**: eram 420 elipses pequenas; agora são 84 grandes, o
 *   que dá furos do tamanho de folha em vez de pontinhos de dither. A
 *   cobertura (fração de pixels com valor ≥ 128) fica na faixa ~0,70–0,78,
 *   exportada para a prova.
 * - **Ladrilhável** (o shader amostra `xz de mundo × folhas_escala`, que corre
 *   por todo o mundo): cada elipse é pintada também nas oito voltas em torno
 *   da textura, então a emenda do ladrilho não aparece como uma reta.
 *
 * Quem amostra é o fragmento de `oclusao_view.ts` (`uOclusaoFolhas`), preso ao
 * MUNDO (`xz`), para o padrão não escorregar quando a copa balança no vento.
 */

/** Lado da textura em pixels (potência de dois: mipmap sem dor). */
export const FOLHAS_LADO = 128;

/** Quantas elipses a máscara pinta: poucas e grandes (antes eram 420). */
export const FOLHAS_ELIPSES = 90;

/** Semi-eixos da elipse, em pixels: a folha tem 12 a 36 px de comprimento. */
export const FOLHAS_RAIO_MIN = 6;
export const FOLHAS_RAIO_MAX = 18;

/** Faixa aceita pela prova: nem um véu ralo, nem uma copa sem falhas. */
export const FOLHAS_COBERTURA_MIN = 0.65;
export const FOLHAS_COBERTURA_MAX = 0.8;

/** Valor a partir do qual o pixel conta como folha na cobertura exportada. */
export const FOLHAS_LIMIAR_COBERTURA = 128;

/**
 * Piso da máscara (20/255 ≈ 0,078), inclusive no vazio. O dither do shader
 * soma no máximo 0,06, então um texel de 0,078 NUNCA é descartado com
 * intensidade 0 — é o que faz `m = 0` deixar a copa inteira, ao mesmo tempo em
 * que o vazio (o furo) começa a aparecer suavemente assim que a intensidade
 * cresce. Sem o piso, metade dos pixels de vazio cairia já no primeiro fio de
 * máscara, e a transição do zoom teria um degrau.
 */
export const FOLHAS_VALOR_MIN = 20;

/** Semente fixa: a máscara é sempre a mesma (e a mesma em todo aparelho). */
export const SEMENTE_FOLHAS = 20261201;

/** O que `texturaFolhasOclusao` devolve: bytes R8 + a cobertura medida. */
export interface TexturaFolhas {
  /** R8, `lado · lado` bytes; 255 = folha, piso = falha (com rampa na borda). */
  dados: Uint8Array;
  lado: number;
  /** Fração de pixels com folha cheia (≥ 128), medida na geração. */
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

/** `smoothstep` local (o arquivo não importa o da view para não criar ciclo). */
function suave(edge0: number, edge1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Pinta uma elipse girada e SUAVE, com as coordenadas de destino que caem
 * fora do ladrilho DANDO A VOLTA (`módulo`), como um toro: assim as elipses
 * cruzadas pela borda continuam do outro lado e a textura repete sem emenda.
 * (A versão anterior deslocava o pixel de ±128 e amostrava a elipse nele, o
 * que deixava as folhas do canto sem a volta.)
 *
 * O valor é máximo entre as elipses que passam pelo pixel: o miolo fica 255 e
 * só a borda cai — nunca um binário. O fundo NÃO é zero: fica no
 * `FOLHAS_VALOR_MIN`, o piso que impede o dither de apagar o vazio à toa.
 *
 * A rampa começa a 72% do raio: dentro é folha cheia, de 72% a 100% o valor
 * cai até 0. Com semi-eixos de 6 a 18 px, a borda tem 1,7 a 5 px de largura,
 * o suficiente para o filtro linear e o dither de 12% amaciarem o recorte.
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
  const alcance = Math.ceil(Math.max(a, b)) + 1;
  const x0 = Math.floor(cx) - alcance;
  const x1 = Math.ceil(cx) + alcance;
  const y0 = Math.floor(cy) - alcance;
  const y1 = Math.ceil(cy) + alcance;
  const invA = 1 / (a * a);
  const invB = 1 / (b * b);
  for (let y = y0; y <= y1; y++) {
    // O módulo duplo cobre centro fora do ladrilho (ou perto da borda).
    const wy = ((y % lado) + lado) % lado;
    for (let x = x0; x <= x1; x++) {
      // Coordenada da folha (centro no centro da elipse, eixo girado).
      const dx = x + 0.5 - cx;
      const dy = y + 0.5 - cy;
      const u = dx * cos + dy * sen;
      const v = -dx * sen + dy * cos;
      const q = Math.sqrt(u * u * invA + v * v * invB);
      if (q >= 1) continue;
      const valor = Math.round(255 * (1 - suave(0.72, 1, q)));
      const wx = ((x % lado) + lado) % lado;
      const i = wy * lado + wx;
      // Máximo, não soma: a sobreposição de folhas fica densa e opaca.
      if (valor > dados[i]) dados[i] = valor;
    }
  }
}

/**
 * A máscara: `FOLHAS_ELIPSES` elipses grandes com semi-eixos de 6 a 18 px,
 * proporção de 0,40 a 0,75 (folha alongada, mas não um fio), giro livre e
 * centros por todo o ladrilho. A variedade de tamanhos e a sobreposição é o
 * que faz ler como copa, não como peneira.
 */
export function texturaFolhasOclusao(semente = SEMENTE_FOLHAS): TexturaFolhas {
  const r = sorteio(semente);
  const lado = FOLHAS_LADO;
  const dados = new Uint8Array(lado * lado).fill(FOLHAS_VALOR_MIN);
  const elipses = FOLHAS_ELIPSES;
  for (let i = 0; i < elipses; i++) {
    const cx = r() * lado;
    const cy = r() * lado;
    // Folha grande: semi-eixo maior de 6 a 18 px; o menor é 45% a 80% dele.
    const a = FOLHAS_RAIO_MIN + r() * (FOLHAS_RAIO_MAX - FOLHAS_RAIO_MIN);
    const b = a * (0.45 + r() * 0.35);
    const giro = r() * Math.PI * 2;
    pintarElipse(dados, lado, cx, cy, a, b, giro);
  }
  let cheios = 0;
  for (let i = 0; i < dados.length; i++) {
    if (dados[i] >= FOLHAS_LIMIAR_COBERTURA) cheios++;
  }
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
