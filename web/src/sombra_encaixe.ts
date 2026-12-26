import type * as THREE from 'three';
import { OTIM } from './otim';

/*
 * CÂMERA DA SOMBRA ENCAIXADA NA GRADE DE TEXELS (L3.4, 2026-12-15).
 *
 * A câmera da sombra fica em `foco + dir·70`, olhando para o foco. O foco anda
 * contínuo com o lobo, então a grade de texels do mapa (4096² sobre 68 × 92 u)
 * desliza pelo mundo a cada quadro e a borda das sombras de folha muda de
 * amostra: cintila andando, mesmo sem nada se mexer na cena.
 *
 * Aqui, só no cálculo da câmera da sombra (`shadow.updateMatrices`, que o
 * three chama dentro do passe), a pose da luz é empurrada no plano da câmera
 * (direita e cima da vista da luz) até um ponto fixo do mundo perto do foco, a
 * ÂNCORA, cair num canto de texel: com ela parada, cada ponto cai sempre na
 * mesma fração de texel, ande o foco o quanto andar. O deslocamento é de no
 * máximo meio texel em cada eixo (0,008 u × 0,011 u em 4096²), mais o passo da
 * caixa (DS42), inteiro, que não muda a fração; a extensão, a
 * direção e a profundidade ao longo da luz não mudam. A luz em si volta à pose
 * do quadro logo depois: o sombreamento usa a direção de sempre, só a câmera
 * da sombra (e o `shadow.matrix`, que os materiais e os feixes leem depois do
 * passe) fica encaixada.
 *
 * A âncora é o foco arredondado a `PASSO_ANCORA` u e só pula quando o foco
 * se afasta dela mais de `FOLGA_ANCORA` u num eixo (um salto de fase de até
 * meio texel a cada ~4 a 20 u andados). Ela fica perto do foco porque o giro
 * do sol (~2,7e-4 rad por quadro a 1x) gira a grade em volta dela: a fase de
 * um ponto anda |ponto − âncora|·Δθ por quadro, da ordem do caminho de antes
 * (que gira em volta do foco). Presa à origem do mundo, a 186 u dela, a fase
 * andaria ~3 texels por quadro. Mesmo perto, a 1x esse giro já põe os pontos
 * da vista a ~0,2-0,4 texel por quadro: o encaixe só tira a parte do passo do
 * foco (medido no jogo, andando: passo médio de fase 0,17 → 0,15 texel).
 */

/** Passo (u) da grade da âncora do encaixe. */
export const PASSO_ANCORA = 16;
/** A âncora fica enquanto o foco não se afasta dela mais que isto (u) em algum eixo. */
export const FOLGA_ANCORA = 12;

/**
 * Segue a âncora `[x, y, z]` (NaN: nenhuma ainda) com o `foco`: se ele saiu
 * da folga, ela vai ao foco arredondado a `PASSO_ANCORA`. Devolve se pulou.
 */
export function seguirAncora(ancora: number[], foco: ArrayLike<number>): boolean {
  let fora = false;
  for (let e = 0; e < 3; e++) if (!(Math.abs(foco[e] - ancora[e]) <= FOLGA_ANCORA)) fora = true;
  if (!fora) return false;
  for (let e = 0; e < 3; e++) ancora[e] = Math.round(foco[e] / PASSO_ANCORA) * PASSO_ANCORA;
  return true;
}

/**
 * O que o último encaixe fez (captura): a fração de texel corrigida em x e y,
 * o deslocamento de mundo da pose da câmera da sombra, a âncora e quantas
 * vezes ela pulou.
 */
export const ultimoEncaixe = { dx: 0, dy: 0, mundo: [0, 0, 0], ancora: [0, 0, 0], saltos: 0, aplicado: false };

/**
 * Deslocamento de mundo `[x, y, z]` que, somado ao olho e ao alvo de uma
 * câmera ortográfica posta com `lookAt` (a mesma conta do three), põe a grade
 * de `largura × altura` texels da projeção `proj` (elementos da `Matrix4`,
 * coluna a coluna) presa ao mundo, com a `ancora` (ponto de mundo; omitida, a
 * origem) num canto de texel. Grava em `saida` e devolve as frações de
 * texel corrigidas `[dx, dy]` (|·| ≤ 0,5; fora delas, os texels inteiros de
 * `passo`), ou `null` quando não há encaixe
 * (projeção não ortográfica, olho no alvo, vista paralela ao `cima`).
 */
export function deslocamentoDoEncaixe(
  olho: ArrayLike<number>,
  alvo: ArrayLike<number>,
  cima: ArrayLike<number>,
  proj: ArrayLike<number>,
  largura: number,
  altura: number,
  saida: number[] | Float64Array,
  ancora: ArrayLike<number> = ORIGEM,
  passo: readonly [number, number] = SEM_PASSO,
): [number, number] | null {
  if (proj[3] !== 0 || proj[7] !== 0 || proj[11] !== 0 || proj[15] !== 1) return null;
  const sx = proj[0], sy = proj[5];
  if (!(sx !== 0 && sy !== 0 && largura > 0 && altura > 0)) return null;
  // Base do `Matrix4.lookAt` do three para câmeras: z = olho − alvo,
  // x = cima × z, y = z × x (normalizados).
  let zx = olho[0] - alvo[0], zy = olho[1] - alvo[1], zz = olho[2] - alvo[2];
  const lz = Math.hypot(zx, zy, zz);
  if (!(lz > 0)) return null;
  zx /= lz; zy /= lz; zz /= lz;
  let xx = cima[1] * zz - cima[2] * zy;
  let xy = cima[2] * zx - cima[0] * zz;
  let xz = cima[0] * zy - cima[1] * zx;
  const lx = Math.hypot(xx, xy, xz);
  if (!(lx > 1e-9)) return null;
  xx /= lx; xy /= lx; xz /= lx;
  const yx = zy * xz - zz * xy;
  const yy = zz * xx - zx * xz;
  const yz = zx * xy - zy * xx;
  // Um ponto p cai no texel u = (sx·((p − a)·x − (olho − a)·x) + proj[12] + 1)·largura/2.
  // A fase da grade é a parte de u que vem do olho, medida da âncora a; ela
  // vira um inteiro (a âncora cai num canto de texel).
  const ox = olho[0] - ancora[0], oy = olho[1] - ancora[1], oz = olho[2] - ancora[2];
  const ex = ox * xx + oy * xy + oz * xz;
  const ey = ox * yx + oy * yy + oz * yz;
  const fx = ((-sx * ex + proj[12] + 1) * largura) / 2;
  const fy = ((-sy * ey + proj[13] + 1) * altura) / 2;
  const dx = fx - Math.round(fx);
  const dy = fy - Math.round(fy);
  // Mover o olho δ ao longo de x tira sx·δ·largura/2 de fx.
  const ax = ((dx + passo[0]) * 2) / (sx * largura);
  const ay = ((dy + passo[1]) * 2) / (sy * altura);
  saida[0] = ax * xx + ay * yx;
  saida[1] = ax * xy + ay * yy;
  saida[2] = ax * xz + ay * yz;
  return [dx, dy];
}

/**
 * DS42: quantos texels inteiros a caixa da sombra anda no plano da luz, além do
 * encaixe (`[x, y]`; sem nenhum, `[0, 0]`). Inteiro: a fase da grade é a mesma.
 */
const passos = new WeakMap<THREE.LightShadow, [number, number]>();
export function passosDaSombra(sombra: THREE.LightShadow): [number, number] {
  let p = passos.get(sombra);
  if (p === undefined) passos.set(sombra, (p = [0, 0]));
  return p;
}

const ORIGEM = [0, 0, 0];
const SEM_PASSO = [0, 0] as const;
const _olho = [0, 0, 0];
const _alvo = [0, 0, 0];
const _cima = [0, 1, 0];
const _desloc = [0, 0, 0];
const instaladas = new WeakSet<THREE.LightShadow>();

/**
 * Põe o encaixe no `updateMatrices` da sombra de uma luz direcional (uma vez
 * por sombra). Com a chave `encaixeTexel` desligada, o cálculo de antes.
 */
export function encaixarSombraNoTexel(sombra: THREE.LightShadow): void {
  if (instaladas.has(sombra)) return;
  instaladas.add(sombra);
  const original = sombra.updateMatrices.bind(sombra) as (luz: THREE.Light, ...resto: unknown[]) => void;
  /** A âncora desta sombra (segue o alvo da luz, o foco). */
  const ancora = [Number.NaN, Number.NaN, Number.NaN];
  (sombra as { updateMatrices: (luz: THREE.Light, ...resto: unknown[]) => void }).updateMatrices = (luz, ...resto) => {
    ultimoEncaixe.aplicado = false;
    const direcional = luz as THREE.DirectionalLight;
    if (!OTIM.encaixeTexel || !direcional.isDirectionalLight || !direcional.target) {
      original(luz, ...resto);
      return;
    }
    const mLuz = luz.matrixWorld.elements;
    const mAlvo = direcional.target.matrixWorld.elements;
    const cam = sombra.camera;
    _olho[0] = mLuz[12]; _olho[1] = mLuz[13]; _olho[2] = mLuz[14];
    _alvo[0] = mAlvo[12]; _alvo[1] = mAlvo[13]; _alvo[2] = mAlvo[14];
    _cima[0] = cam.up.x; _cima[1] = cam.up.y; _cima[2] = cam.up.z;
    const largura = sombra.map?.width ?? sombra.mapSize.x;
    const altura = sombra.map?.height ?? sombra.mapSize.y;
    if (seguirAncora(ancora, _alvo)) ultimoEncaixe.saltos++;
    const fase = cam.parent === null
      ? deslocamentoDoEncaixe(_olho, _alvo, _cima, cam.projectionMatrix.elements, largura, altura, _desloc, ancora, passosDaSombra(sombra))
      : null;
    if (fase === null) {
      original(luz, ...resto);
      return;
    }
    ultimoEncaixe.dx = fase[0];
    ultimoEncaixe.dy = fase[1];
    ultimoEncaixe.mundo[0] = _desloc[0];
    ultimoEncaixe.mundo[1] = _desloc[1];
    ultimoEncaixe.mundo[2] = _desloc[2];
    ultimoEncaixe.ancora[0] = ancora[0];
    ultimoEncaixe.ancora[1] = ancora[1];
    ultimoEncaixe.ancora[2] = ancora[2];
    ultimoEncaixe.aplicado = true;
    // A luz e o alvo andam juntos só durante a conta da câmera da sombra.
    mLuz[12] += _desloc[0]; mLuz[13] += _desloc[1]; mLuz[14] += _desloc[2];
    mAlvo[12] += _desloc[0]; mAlvo[13] += _desloc[1]; mAlvo[14] += _desloc[2];
    try {
      original(luz, ...resto);
    } finally {
      mLuz[12] = _olho[0]; mLuz[13] = _olho[1]; mLuz[14] = _olho[2];
      mAlvo[12] = _alvo[0]; mAlvo[13] = _alvo[1]; mAlvo[14] = _alvo[2];
    }
  };
}
