/**
 * CÂMERA PRÓXIMA (CP1): ao aproximar, a câmera chega perto de verdade, com perspectiva leve.
 * Aqui, só as contas; a câmera é a `CameraRig` (`controls.ts`) e a projeção, a `CameraVista`.
 *
 * `olho` é a distância da câmera a ELA: `Infinity` é a ortográfica. No plano dela a tela mostra sempre as
 * mesmas unidades que a ortográfica, então o zoom, os limites e o adianto valem iguais nas duas.
 */
import type { Vec3 } from './vec3';
import { clamp, clamp01, smoothstep } from './rng';

/** `ligada` só se desliga nas etapas da GPU e nos testes, para comparar. `cabe`: o quadro de agora aceita a perspectiva (o Artístico e o Pixel são presos à grade da ortográfica). */
export const CAMERA_PROXIMA = { ligada: true, cabe: true };

export function cameraProxima(): boolean {
  return CAMERA_PROXIMA.ligada && CAMERA_PROXIMA.cabe;
}

/** Quanto a vista abre de cima a baixo (graus) no fim da pinça, em pé. */
export const ABERTURA_GRAUS = 25;
/** Mais longe que isto (unidades) a perspectiva já é a ortográfica: menos de 1 px na borda da tela. */
const OLHO_MAX = 4000;

/** A distância da câmera a ela, pela aproximação (0 na partida, 1 na mínima): a abertura cresce macia, do zero. */
export function olhoDaVista(aprox: number, alturaMinima: number): number {
  if (!cameraProxima()) return Infinity;
  const inverso = (smoothstep(0, 1, aprox) * 2 * Math.tan((ABERTURA_GRAUS * Math.PI) / 360)) / alturaMinima;
  return inverso > 1 / OLHO_MAX ? 1 / inverso : Infinity;
}

/** Até onde (unidades além dela, na direção da vista) o mundo é desenhado; `VEU` antes disso ele some no véu. */
export const ALCANCE = 34;
export const VEU = 10;
/** Quanto (unidades) o véu recua da borda da janela do mapa. */
const FOLGA_BORDA = 0.5;
/** A distância da borda (células) em que a janela do mapa anda: a tela alcança ~24 no plano. */
export const MARGEM_PROXIMA = 28;

/** A neblina do clima em que as serras além do véu começam a sumir e em que somem. */
const SERRAS_NA_NEBLINA = [0.1, 0.45] as const;

/** A força das serras pintadas além do véu: entram com a pinça, porque a ortográfica não as tem, e somem na neblina do clima. */
export function forcaDasSerras(aprox: number, neblina: number): number {
  return cameraProxima() ? smoothstep(0, 0.4, aprox) * (1 - smoothstep(...SERRAS_NA_NEBLINA, neblina)) : 0;
}

/** A vista em perspectiva para as contas do chão. */
export interface VistaProxima {
  /** Do foco à câmera. */
  distancia: number;
  olho: number;
  yaw: number;
  pitch: number;
  /** Meia tela (unidades no plano dela): para cima do foco e para o lado. */
  cima: number;
  lado: number;
}

/**
 * A profundidade (da câmera) em que o mundo acaba no véu: o `ALCANCE`, ou a borda da janela do mapa (o quadrado de
 * `largura` a partir da `origem`), se o alto da tela a alcança antes.
 */
export function fimDoVeu(foco: Vec3, origem: { x: number; y: number }, largura: number, v: VistaProxima): number {
  const sen = Math.sin(v.yaw), cos = Math.cos(v.yaw);
  const deita = Math.cos(v.pitch), desce = Math.sin(v.pitch);
  const cx = foco.x + sen * deita * v.distancia, cz = foco.z + cos * deita * v.distancia;
  let fim = v.distancia + ALCANCE;
  // O avanço no chão por unidade de profundidade, no meio e nos dois cantos do alto da tela (e nos de baixo).
  for (const s of [v.cima, -v.cima]) {
    const frente = deita - (desce * s) / v.olho;
    for (const lado of [-v.lado, 0, v.lado]) {
      const dx = -sen * frente + (cos * lado) / v.olho, dz = -cos * frente - (sen * lado) / v.olho;
      const ate = (c: number, d: number): number =>
        Math.abs(d) < 1e-9 ? Infinity : ((d > 0 ? largura - FOLGA_BORDA : FOLGA_BORDA) - c) / d;
      fim = Math.min(fim, ate(cx - origem.x, dx), ate(cz - origem.y, dz));
    }
  }
  // O véu nunca chega nela, nem com o mapa acabando ali.
  return Math.max(fim, v.distancia + VEU + 1);
}

/** O rumo (yaw e pitch) dela até a câmera, com o eixo da vista em `v.pitch`: fora do centro da tela, não é o do eixo. */
export function linhaDaVista(ela: Vec3, foco: Vec3, v: VistaProxima): { yaw: number; pitch: number } {
  const sen = Math.sin(v.yaw), cos = Math.cos(v.yaw), sobe = -Math.sin(v.pitch), deita = Math.cos(v.pitch);
  const dx = ela.x - foco.x, dz = ela.z - foco.z;
  // Dela ao foco: para trás (o lado da câmera) e para a direita.
  const tras = dx * sen + dz * cos, lado = dx * cos - dz * sen;
  const recua = v.olho * deita - tras * sobe * sobe;
  const alto = v.olho * sobe + tras * sobe * deita + foco.y - ela.y;
  return { yaw: v.yaw + Math.atan2(-lado, recua), pitch: -Math.atan2(alto, Math.hypot(recua, lado)) };
}

/** O pitch do eixo que põe a linha dela à câmera em `linha` (radianos), nunca mais deitado que `v.pitch`. */
export function eixoDaLinha(linha: number, ela: Vec3, foco: Vec3, v: VistaProxima): number {
  let p = v.pitch;
  for (let i = 0; i < 8; i++) p = clamp(p + linha - linhaDaVista(ela, foco, { ...v, pitch: p }).pitch, EIXO_LIMITE, v.pitch);
  return p;
}
const EIXO_LIMITE = (-82 * Math.PI) / 180;

/** Quanto (radianos) a vista desce a mais para o alto da tela achar chão, e de quanto em quanto se procura. */
export const DESCE_MAX = (14 * Math.PI) / 180;
const DESCE_PASSO = Math.PI / 180;
/** De quanto em quanto (unidades) o chão à frente é lido, e até onde. */
const CHAO_PASSO = 1.5;
const CHAO_ATE = ALCANCE - VEU;
const alturas = new Float64Array(Math.ceil(CHAO_ATE / CHAO_PASSO) + 1);

/**
 * O pitch (≤ `v.pitch`) em que o meio do alto da tela ainda bate no chão antes do véu: na descida e no barranco a
 * vista baixa um pouco, no máximo `DESCE_MAX`. O paredão fundo demais fica com o véu.
 */
export function pitchComChao(chaoEm: (x: number, z: number) => number, foco: Vec3, v: VistaProxima): number {
  const sen = Math.sin(v.yaw), cos = Math.cos(v.yaw);
  const n = alturas.length;
  for (let i = 0; i < n; i++) alturas[i] = chaoEm(foco.x - sen * i * CHAO_PASSO, foco.z - cos * i * CHAO_PASSO);
  const meia = Math.atan(v.cima / v.olho);
  for (let desce = 0; desce < DESCE_MAX; desce += DESCE_PASSO) {
    const p = v.pitch - desce;
    const y = foco.y - Math.sin(p) * v.distancia, atras = Math.cos(p) * v.distancia;
    const cai = Math.tan(p + meia);
    for (let i = 0; i < n; i++) if (y + cai * (atras + i * CHAO_PASSO) <= alturas[i]) return p;
  }
  return v.pitch - DESCE_MAX;
}

/**
 * A profundidade do chão mais perto que a tela mostra: onde os raios da beira de baixo (o meio e os cantos) batem no
 * relevo. Tudo o que é visível está acima deles, logo nada do chão fica mais perto. No plano, `plano`.
 */
export function chaoMaisPerto(chaoEm: (x: number, z: number) => number, foco: Vec3, v: VistaProxima, baixo: number, plano: number): number {
  const sen = Math.sin(v.yaw), cos = Math.cos(v.yaw), deita = Math.cos(v.pitch), desce = Math.sin(v.pitch);
  const cx = foco.x + sen * deita * v.distancia, cy = foco.y - desce * v.distancia, cz = foco.z + cos * deita * v.distancia;
  const sobe = baixo / v.olho;
  const frente = deita - desce * sobe, dy = desce + deita * sobe;
  let perto = plano;
  for (const lado of [0, -v.lado, v.lado]) {
    const dx = -sen * frente + (cos * lado) / v.olho, dz = -cos * frente - (sen * lado) / v.olho;
    for (let p = Math.max(PASSO_NA_LINHA, plano - MORRO_PERTO); p < perto + PASSO_NA_LINHA; p += PASSO_NA_LINHA)
      if (chaoEm(cx + dx * p, cz + dz * p) >= cy + dy * p) perto = Math.max(PASSO_NA_LINHA, Math.min(perto, p - PASSO_NA_LINHA));
  }
  return perto;
}
const PASSO_NA_LINHA = 0.5;
/** De quanto (unidades) antes do chão plano se procura: no começo da pinça a câmera está a milhares de unidades. */
const MORRO_PERTO = 12;

/**
 * De que profundidade à frente dela (unidades, no rumo da câmera) copa e tronco começam a sumir, e onde já sumiram: o
 * pé deles saiu por baixo da tela. Entra na primeira metade da pinça; longe, fica atrás da câmera e nada some.
 * `pitch`: o da pinça. Erguida além dele, a vista já passa por cima das copas, e a do lado dela fica mais perto da
 * câmera pela altura: a faixa recua junto.
 */
export function faixaDoSumico(aprox: number, v: VistaProxima | null, pitch: number): [number, number] {
  if (!v) return [1e6, 2e6];
  // Nunca até a câmera: a copa encostada nela some sempre inteira.
  const pe = Math.min(0.78 * v.olho, v.cima / Math.tan(-pitch) + COPA_ALTA * Math.max(0, Math.sin(pitch) - Math.sin(v.pitch)));
  const longe = (1 - smoothstep(0, 0.5, aprox)) * 60;
  return [pe * 0.75 + longe, pe * 1.15 + longe];
}

/** A altura (unidades) da árvore mais alta. */
const COPA_ALTA = 12.4;

/** Além do alcance da vista de longe, quanto (unidades) a de perto mostra o bicho e a flor com forma. */
const FORMA_A_MAIS = 10;
export function formaAMais(aprox: number): number {
  return cameraProxima() ? FORMA_A_MAIS * clamp01(2 * aprox) : 0;
}

/** Quanto o que está na profundidade `prof` encolhe na tela, de 1 (nela ou mais perto) para cima: a folga do dedo cresce igual. */
export function folgaDoLonge(prof: number, olho: number): number {
  return Number.isFinite(olho) ? clamp(prof / olho, 1, 3) : 1;
}
