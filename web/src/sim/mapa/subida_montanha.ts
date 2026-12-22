/**
 * M0: a subida da montanha — de onde se começa a andar para chegar ao cume. É
 * o caminho que o teste anda; o lugar MONTANHA do TELEPORTE para na encosta, no cume e no pé dele.
 */
import { LINHA_ARVORE_MONTANHA, RAIO_MACICO, primeiraMontanha } from './montanha';
import { REGRA_RELEVO } from '../mundo';
import { alturaJogoEm, inclinacaoJogoEm } from './altura_jogo';
import { aguaFixaEm } from './relevo';

/** Quantos rumos em volta do cume são comparados. */
const RUMOS = 32;
/** Passo (u) da medida ao longo de cada rumo. */
const PASSO_SUBIDA = 2;
/** Passo (u) da conferência do rumo escolhido: menor que um triângulo do chão. */
const PASSO_FINO = 0.25;
/** Quanto (u) o chão tem de subir em `A_FRENTE` u (o que a tela mostra) para ler como encosta. */
const SOBE_NA_TELA = 3;
const A_FRENTE = 12;

export interface Subida {
  /** O pé: na borda do maciço, no seco. */
  x: number;
  z: number;
  /** O cume principal. */
  cume: { x: number; z: number };
  /** A maior inclinação (graus) na reta do pé ao cume. */
  graus: number;
  /** Metros da reta dentro d'água. */
  molhado: number;
}

/** Inclinação máxima e metros na água da reta de `r` u até o cume, no rumo `(c, s)`, medida a cada `passo` u. */
function medirReta(x: number, z: number, c: number, s: number, r: number, passo: number, semente: number): { graus: number; molhado: number } {
  let graus = 0, molhado = 0;
  for (let d = r; d > 0; d -= passo) {
    const px = x + d * c, pz = z + d * s;
    if (aguaFixaEm(px, pz, semente)) molhado += passo;
    graus = Math.max(graus, inclinacaoJogoEm(px, pz, semente));
  }
  return { graus, molhado };
}

/**
 * A reta mais fácil da borda da montanha ao cume: a menos íngreme e com menos
 * água. Os rumos são comparados com passo largo; do melhor para o pior, vale o
 * primeiro que, medido fino, não cruza chão que barra a criatura.
 */
export function subidaDaMontanha(semente: number): Subida {
  const { x, z } = primeiraMontanha(semente);
  const rumos = Array.from({ length: RUMOS }, (_, i) => {
    const a = (i / RUMOS) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
    // O pé anda para dentro até o primeiro ponto seco.
    let r = RAIO_MACICO - 10;
    while (r > RAIO_MACICO / 2 && aguaFixaEm(x + r * c, z + r * s, semente)) r -= PASSO_SUBIDA;
    const { graus, molhado } = medirReta(x, z, c, s, r, PASSO_SUBIDA, semente);
    return { c, s, r, custo: graus + molhado };
  }).sort((a, b) => a.custo - b.custo);
  let melhor: Subida | null = null;
  for (const { c, s, r } of rumos) {
    const fina = medirReta(x, z, c, s, r, PASSO_FINO, semente);
    if (!melhor || fina.graus < melhor.graus) melhor = { x: x + r * c, z: z + r * s, cume: { x, z }, ...fina };
    if (melhor.graus < REGRA_RELEVO.andarMaxGraus - 1) break;
  }
  return melhor!;
}

/**
 * B54: onde a subida já lê como montanha na tela — o sopé tem centenas de
 * metros quase planos, e a câmera só mostra uns 12 à frente. O primeiro ponto
 * seco da reta do pé ao cume acima da linha das árvores (rocha, nenhum tronco)
 * em que o chão à frente sobe `SOBE_NA_TELA`; sem nenhum, o que mais sobe.
 */
export function encostaDaSubida(s: Subida, semente: number): { x: number; z: number } {
  const r = Math.hypot(s.x - s.cume.x, s.z - s.cume.z), c = (s.x - s.cume.x) / r, k = (s.z - s.cume.z) / r;
  const altura = (d: number): number => alturaJogoEm(s.cume.x + c * d, s.cume.z + k * d, semente);
  let melhor = { x: s.cume.x, z: s.cume.z }, sobeMais = -Infinity;
  for (let d = r; d >= A_FRENTE; d -= PASSO_SUBIDA) {
    const x = s.cume.x + c * d, z = s.cume.z + k * d, h = altura(d);
    if (h < LINHA_ARVORE_MONTANHA + 1 || aguaFixaEm(x, z, semente)) continue;
    const sobe = altura(d - A_FRENTE) - h;
    if (sobe >= SOBE_NA_TELA) return { x, z };
    if (sobe > sobeMais) { sobeMais = sobe; melhor = { x, z }; }
  }
  return melhor;
}
