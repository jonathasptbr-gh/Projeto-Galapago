import * as THREE from 'three';
import { ALTURA_CAMERA_MAX, ALTURA_CAMERA_MIN, pitchDaAltura } from './controls';

/**
 * CAIXA DA SOMBRA PELA CÂMERA E PELA TELA (lote 12, `OTIM.caixaSombraPelaTela`).
 *
 * A câmera da sombra do sol é ortográfica, dimensionada em volta do foco (e
 * anda dele o que `passoDaCaixa` mandar). Um ponto da vista
 * que recebe sombra está em (x, y) no plano da luz; quem o sombreia está no
 * MESMO (x, y), mais perto do sol. Então a caixa só precisa conter, no plano
 * da luz, os pontos que a vista pode ler: o retângulo da tela entre o chão mais
 * baixo e o topo de quem projeta (o `near` da luz cuida de quem está fora da
 * vista e faz sombra para dentro dela).
 *
 * Antes: ±34 × ±46 u fixos, mapa 4096², pensados para a altura 25 no celular em
 * pé. Agora a caixa sai da pegada da vista para o aspecto real da tela, em toda
 * a faixa de zoom (6 a 18,75, cada altura com o pitch dela: a vista íntima é
 * mais deitada e enxerga mais longe as copas altas), com giro livre e qualquer
 * ângulo do sol:
 *
 * - na altura `y` (relativa ao foco) a vista lê um retângulo de meia largura
 *   `w = h/2 · aspecto` e meio comprimento `L = h/2 / sen|pitch|`, deslocado
 *   `y · cot|pitch|` no rumo da câmera; o raio dele em volta do foco é
 *   `r(y) = √(w² + (L + |y|·cot|pitch|)²)`. Com o giro livre, a caixa cobre
 *   esse raio: `meiaX = max r(y)`;
 * - no plano da luz, `ly = −sen(elev)·h_rumo + cos(elev)·y`; no pior sol,
 *   `|ly| ≤ √(r(y)² + y²)`: `meiaY = max √(r(y)² + y²)`.
 *
 * O mapa mantém a densidade de texel do perfil (ALTA: 68/4096 u em x e 92/4096
 * u em y, a de antes): o tamanho é arredondado para cima em múltiplos de
 * `PASSO_MAPA` e a caixa cresce até caber exatamente nele. Assim o desfoque
 * (`shadow.radius`, em texels) e o encaixe na grade de texel ficam iguais em
 * unidades de mundo.
 */

/** A caixa e o mapa de antes (e com a chave desligada). */
export const CAIXA_ANTIGA = { meiaX: 34, meiaY: 46 } as const;
/**
 * Faixa de altura (u, relativa ao foco) dos pontos que leem a sombra: o topo
 * de quem projeta + a margem do corte (3 u) acima, o chão mais baixo à vista
 * abaixo. Medido (SwiftShader, semente 42, mata e campo): o topo de quem
 * projeta fica até ~20 u acima do foco (`faixaY` do registro, que soma a
 * margem de 3 u); o chão visto, ~1,5 u abaixo no plano (12 cobre vales). Na
 * vista íntima (6, −23°) a copa de 20 u na borda de baixo da tela fica a
 * ~55 u do foco: é ela, e não a altura máxima, que dimensiona a caixa.
 */
export const ALTURA_ACIMA = 20;
export const ALTURA_ABAIXO = 12;
/** Folga em volta (u): filtro PCF (raio + 3 texels), `normalBias` e o encaixe de 1 texel. */
export const FOLGA_CAIXA_U = 0.6;
/** O mapa cresce em degraus deste tamanho (texels). */
export const PASSO_MAPA = 64;

/** DS42: folga (u) entre o que a vista lê e a borda do mapa que a caixa procura deixar: é o que se anda antes de ele acabar. */
export const FOLGA_BORDA_U = 6;

/**
 * DS42: quantos texels a caixa anda num eixo do mapa, de `lado` texels, para
 * caber nele o que a vista lê, `[de, ate]`, com `folga` de cada lado (ou a que
 * houver, igual dos dois). 0 quando já cabe. Vista maior que o mapa: anda só
 * se de um lado sobra mapa sem nada lido.
 */
export function passoDaCaixa(de: number, ate: number, lado: number, folga: number): number {
  const sobra = lado - (ate - de), f = sobra > 0 ? Math.min(folga, Math.floor(sobra / 2)) : 0;
  const a = ate + f - lado, b = de - f;
  return Math.min(Math.max(0, Math.min(a, b)), Math.max(a, b));
}

export interface CaixaSombra {
  meiaX: number;
  meiaY: number;
  mapaX: number;
  mapaY: number;
}

/** Meia caixa (u) que cobre a vista no aspecto e na `escalaDaTela` dados, em toda a faixa de zoom, com giro e sol livres. */
export function meiaCaixaDaVista(
  aspecto: number,
  acima = ALTURA_ACIMA,
  abaixo = ALTURA_ABAIXO,
  alturas: readonly [number, number] = [ALTURA_CAMERA_MIN, ALTURA_CAMERA_MAX],
  escala = 1,
): { meiaX: number; meiaY: number } {
  let mx = 0, my = 0;
  const passos = 64;
  for (let i = 0; i <= passos; i++) {
    const h = alturas[0] + ((alturas[1] - alturas[0]) * i) / passos;
    const p = Math.abs(pitchDaAltura(h));
    const meia = (h * escala) / 2;
    const w = meia * Math.max(0.1, aspecto);
    const L = meia / Math.sin(p);
    const cot = Math.cos(p) / Math.sin(p);
    for (const y of [acima, abaixo]) {
      const r = Math.hypot(w, L + y * cot);
      if (r > mx) mx = r;
      const ry = Math.hypot(r, y);
      if (ry > my) my = ry;
    }
  }
  return { meiaX: mx + FOLGA_CAIXA_U, meiaY: my + FOLGA_CAIXA_U };
}

/**
 * DUAS FAIXAS DE ZOOM (2026-12-16). A vista íntima deitada (−23° na altura 6,
 * `controls`) pede um mapa de ~35,7 M texels; a ponta longe da pinça, ~15 M.
 * Uma caixa só para a faixa toda faria todo zoom pagar a íntima. Então a caixa
 * é a da faixa em uso: `longe` cobre as alturas de 14 a 18,75 (a de partida),
 * `perto` de 6 a 15. A troca aponta o mapa para o guardado da outra faixa
 * (`aplicarCaixaSombra`) e o redesenha; a folga entre 14 e 15 evita trocar de
 * novo a cada vaivém da pinça perto de 14.
 */
export type FaixaSombra = 'perto' | 'longe';
export const FAIXAS_SOMBRA: Readonly<Record<FaixaSombra, readonly [number, number]>> = {
  perto: [ALTURA_CAMERA_MIN, 15],
  longe: [14, ALTURA_CAMERA_MAX],
};

/** A faixa para esta altura, partindo da em uso (troca só fora dela). */
export function faixaDaSombra(altura: number, atual: FaixaSombra): FaixaSombra {
  if (atual === 'longe') return altura < FAIXAS_SOMBRA.longe[0] ? 'perto' : 'longe';
  return altura > FAIXAS_SOMBRA.perto[1] ? 'longe' : 'perto';
}

/**
 * A caixa e o mapa para o aspecto da tela e o lado do mapa do perfil
 * (`lado` é o de antes, para a caixa de 68 × 92 u: define a densidade).
 * `maxTex`: o maior lado que a GPU aceita (a densidade cai só se passar dele).
 */
export function caixaDaSombra(
  aspecto: number,
  lado: number,
  maxTex = 16384,
  alturas: readonly [number, number] = [ALTURA_CAMERA_MIN, ALTURA_CAMERA_MAX],
  escala = 1,
): CaixaSombra {
  const { meiaX, meiaY } = meiaCaixaDaVista(aspecto, ALTURA_ACIMA, ALTURA_ABAIXO, alturas, escala);
  const texX = (2 * CAIXA_ANTIGA.meiaX) / lado;
  const texY = (2 * CAIXA_ANTIGA.meiaY) / lado;
  const teto = Math.max(PASSO_MAPA, Math.floor(maxTex / PASSO_MAPA) * PASSO_MAPA);
  const mapaX = Math.min(teto, Math.ceil((2 * meiaX) / texX / PASSO_MAPA) * PASSO_MAPA);
  const mapaY = Math.min(teto, Math.ceil((2 * meiaY) / texY / PASSO_MAPA) * PASSO_MAPA);
  // A caixa cresce até o mapa arredondado: o texel continua o de antes. Só no
  // teto da GPU ela fica a pedida (e o texel cresce).
  const cx = mapaX * texX >= 2 * meiaX ? (mapaX * texX) / 2 : meiaX;
  const cy = mapaY * texY >= 2 * meiaY ? (mapaY * texY) / 2 : meiaY;
  return { meiaX: cx, meiaY: cy, mapaX, mapaY };
}

/**
 * Os mapas parados de cada sombra (B, 2026-12-16): o da outra faixa de zoom
 * fica vivo, e a troca de faixa só aponta `shadow.map` para ele. Antes a
 * troca soltava o mapa e o passe seguinte alocava ~71 MB por mapa (perto, retrato) no
 * meio da pinça — a GPU parava 150–230 ms no S24 Ultra.
 */
const guardados = new WeakMap<THREE.LightShadow, THREE.RenderTarget[]>();

/** Os mapas parados desta sombra (teste e registro). */
export function mapasGuardados(sombra: THREE.LightShadow): readonly THREE.RenderTarget[] {
  return guardados.get(sombra) ?? [];
}

/**
 * Aplica a caixa ao sol: limites da câmera da sombra e `mapSize`. Se o tamanho
 * mudou, o mapa em uso fica guardado quando é o de uma das `outras` faixas
 * (alturas) neste aspecto, e um guardado do tamanho novo volta a ser o mapa;
 * sem guardado, o passe seguinte faz o novo. Guardado de outro tamanho (giro
 * do aparelho, outro perfil) é solto. Com `ligada` falso: a caixa e o mapa
 * quadrado de antes, sem guardar. Devolve se algo mudou.
 */
export function aplicarCaixaSombra(
  sombra: THREE.LightShadow,
  aspecto: number,
  lado: number,
  ligada: boolean,
  maxTex = 16384,
  alturas: readonly [number, number] = [ALTURA_CAMERA_MIN, ALTURA_CAMERA_MAX],
  outras: readonly (readonly [number, number])[] = [],
  escala = 1,
): boolean {
  const c: CaixaSombra = ligada
    ? caixaDaSombra(aspecto, lado, maxTex, alturas, escala)
    : { meiaX: CAIXA_ANTIGA.meiaX, meiaY: CAIXA_ANTIGA.meiaY, mapaX: lado, mapaY: lado };
  const manter = ligada ? outras.map((a) => caixaDaSombra(aspecto, lado, maxTex, a, escala)) : [];
  const vale = (m: THREE.RenderTarget): boolean => manter.some((k) => k.mapaX === m.width && k.mapaY === m.height);
  const cam = sombra.camera as THREE.OrthographicCamera;
  const mudouCaixa = cam.left !== -c.meiaX || cam.right !== c.meiaX || cam.top !== c.meiaY || cam.bottom !== -c.meiaY;
  const mudouMapa = sombra.mapSize.x !== c.mapaX || sombra.mapSize.y !== c.mapaY;
  if (mudouCaixa) {
    cam.left = -c.meiaX;
    cam.right = c.meiaX;
    cam.top = c.meiaY;
    cam.bottom = -c.meiaY;
    cam.updateProjectionMatrix();
  }
  const parados = guardados.get(sombra) ?? [];
  if (mudouMapa) {
    sombra.mapSize.set(c.mapaX, c.mapaY);
    const velho = sombra.map;
    if (velho !== null && vale(velho)) {
      parados.push(velho);
      sombra.map = null;
    } else soltarMapa(sombra);
    const i = parados.findIndex((m) => m.width === c.mapaX && m.height === c.mapaY);
    if (i >= 0) sombra.map = parados.splice(i, 1)[0] as THREE.WebGLRenderTarget;
  }
  // O que não serve a nenhuma faixa deste aspecto e perfil sai da memória.
  for (let i = parados.length - 1; i >= 0; i--) {
    const m = parados[i];
    if (vale(m) && !(m.width === c.mapaX && m.height === c.mapaY)) continue;
    m.depthTexture?.dispose();
    m.dispose();
    parados.splice(i, 1);
  }
  if (parados.length !== 0) guardados.set(sombra, parados);
  else guardados.delete(sombra);
  ultimaCaixa.meiaX = c.meiaX;
  ultimaCaixa.meiaY = c.meiaY;
  ultimaCaixa.mapaX = c.mapaX;
  ultimaCaixa.mapaY = c.mapaY;
  ultimaCaixa.aspecto = aspecto;
  return mudouCaixa || mudouMapa;
}

/**
 * Ir para a faixa de `alturas` criaria um mapa agora (a travada da pinça)?
 * Não, se o tamanho dela é o do mapa em uso ou de um guardado.
 */
export function faltaMapaDaFaixa(
  sombra: THREE.LightShadow,
  aspecto: number,
  lado: number,
  maxTex: number,
  alturas: readonly [number, number],
  escala = 1,
): boolean {
  const c = caixaDaSombra(aspecto, lado, maxTex, alturas, escala);
  if (sombra.mapSize.x === c.mapaX && sombra.mapSize.y === c.mapaY) return false;
  return !mapasGuardados(sombra).some((m) => m.width === c.mapaX && m.height === c.mapaY);
}

/**
 * `f` uma vez só, `ms` depois do último pedido: arrastar a janela do PC manda
 * dezenas de `resize` por segundo, e refazer um mapa de dezenas de MB a cada
 * um seria pior que a travada que se quer evitar.
 */
export function aposAssentar(f: () => void, ms: number): () => void {
  let espera: ReturnType<typeof setTimeout> | undefined;
  return () => {
    clearTimeout(espera);
    espera = setTimeout(f, ms);
  };
}

/** Solta o mapa (e a profundidade dele): o passe seguinte faz um novo. */
export function soltarMapa(sombra: THREE.LightShadow): void {
  const m = sombra.map;
  if (m === null) return;
  m.depthTexture?.dispose();
  m.dispose();
  sombra.map = null;
}

/** A caixa em uso (registro e captura). */
export const ultimaCaixa = { meiaX: 34 as number, meiaY: 46 as number, mapaX: 0, mapaY: 0, aspecto: 0 };
