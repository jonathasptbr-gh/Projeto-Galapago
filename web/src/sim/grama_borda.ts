/**
 * O CARTÃO DA BEIRA: na linha em que a grama acaba (água, lama, cascalho, parede), os dois planos do cartão correm com ela.
 *
 * O cartão do campo tem dois planos em cruz, de giro sorteado, com o topo deitado quase meia unidade para o lado: com o pé
 * rente à borda, metade dele passava por cima da água e da lama, e a margem lia como uma serra de cantos. Aqui cada plano
 * gira só o que falta para caber, contado da tangente da borda: rente a ela os dois quase se deitam nela, e a uma largura
 * dali já é o cartão do campo, sem emenda.
 * Puro: sem `three`, DOM ou `Math.random`; roda no Worker.
 */
import { CARTAO_INCLINA } from './grama_caixas';

/** O cartão pronto para a matriz: o pé, a largura e a direção (x, z) dos dois planos; `alto`: quanto fica da altura dele. */
export interface CartaoNaBorda { x: number; z: number; w: number; alto: number; ax: number; az: number; bx: number; bz: number }

/** Meia-largura do que o cartão pinta, na base e no topo, e quanto o topo deita (frações da largura). */
const MEIA_BASE = 0.43, MEIA_TOPO = 0.38, DEITA = Math.sin(CARTAO_INCLINA) * 0.94;
/** Até onde (frações da largura) o cartão alcança, do pé. */
export const ALCANCE_DO_CARTAO = Math.hypot(MEIA_TOPO, DEITA);
/** Quantos pontos em volta do pé dizem para que lado a grama acaba. */
const VOLTA = 12;
/** O quanto do ângulo com a borda cada tentativa deixa; na última os planos ainda se cruzam (`CRUZA`, rad para cada lado). */
const TENTATIVAS = [1, 0.75, 0.5, 0.3, 0.15, 0] as const;
const CRUZA = 0.13;
/** O que ainda não coube recua para dentro da grama, em passos (u), e por fim encolhe. */
const RECUA = [0, 0.03, 0.07, 0.12, 0.18, 0.26, 0.34] as const;
const ENCOLHE = [1, 0.75, 0.5, 0.3] as const;
/**
 * Com tanto da volta sem grama, o pé está numa ilhota (a tira estreita segue para os dois lados, e tem menos): alinhado, o
 * cartão lia como um painel em pé; ali ele é um tufo em cruz, miúdo.
 */
const ILHOTA = VOLTA - 1, TUFO = [0.55, 0.42, 0.3] as const;

/** A grama segue do pé (x, z) até (x + dx, z + dz), sem chão nu no meio? */
const segue = (grama: (x: number, z: number) => boolean, x: number, z: number, dx: number, dz: number): boolean =>
  grama(x + dx, z + dz) && grama(x + dx * 0.75, z + dz * 0.75) && grama(x + dx / 2, z + dz / 2);

/** O ângulo `a` dobrado para a reta mais perto de 0 (−π/2..π/2): um plano não tem frente. */
const naReta = (a: number): number => a - Math.PI * Math.round(a / Math.PI);

/** Os cantos do cartão estão todos na grama? `a` e `b`: as direções dos dois planos; `e`: o espelho do primeiro. */
function cabe(grama: (x: number, z: number) => boolean, x: number, z: number, w: number, a: number, b: number, e: number): boolean {
  const ax = Math.cos(a) * w, az = Math.sin(a) * w, bx = Math.cos(b) * w, bz = Math.sin(b) * w, d = DEITA * e;
  for (const s of [-1, 1]) {
    const m = s * MEIA_BASE, t = s * MEIA_TOPO;
    if (!grama(x + ax * m, z + az * m) || !grama(x + bx * m, z + bz * m)) return false;
    if (!grama(x + ax * t - bx * DEITA, z + az * t - bz * DEITA) || !grama(x + bx * t + ax * d, z + bz * t + az * d)) return false;
  }
  return true;
}

/**
 * O cartão de pé (x, z), largura `w`, giro `giro` e espelho `e` (1 ou −1), arrumado para a borda; `null` se ele já cabe como está (vale o
 * do campo). `grama`: nasce grama no ponto?
 */
export function cartaoNaBorda(grama: (x: number, z: number) => boolean, x: number, z: number, w: number, giro: number, e: number): CartaoNaBorda | null {
  // Os dois planos do campo: o x local aponta para (cos, −sen) do giro, e o z local, para (sen, cos).
  if (cabe(grama, x, z, w, -giro, Math.PI / 2 - giro, e)) return null;
  // Para que lado ela acaba: a soma dos ângulos em dobro vale também com a borda dos dois lados e na ponta de terra.
  let c2 = 0, s2 = 0, fx = 0, fz = 0, soltos = 0;
  const r = ALCANCE_DO_CARTAO * w;
  for (let i = 0; i < VOLTA; i++) {
    const t = (i * 2 * Math.PI) / VOLTA, c = Math.cos(t), s = Math.sin(t);
    if (!segue(grama, x, z, c * r, s * r)) soltos++;
    if (grama(x + c * r, z + s * r)) continue;
    c2 += c * c - s * s; s2 += 2 * c * s; fx += c; fz += s;
  }
  const borda = Math.atan2(s2, c2) / 2 + Math.PI / 2, l = Math.hypot(fx, fz) || 1;
  const a0 = naReta(-giro - borda), b0 = naReta(Math.PI / 2 - giro - borda), lado = a0 >= b0 ? 1 : -1;
  // O topo de cada plano deita na direção do outro: a frente de cada um é a que o deita para dentro da grama.
  const frente = (t: number, s: number): number => ((Math.cos(t) * fx + Math.sin(t) * fz) * s >= 0 ? t : t + Math.PI);
  let a = 0, b = 0;
  const monta = (x: number, z: number, k: number, alto = 1): CartaoNaBorda => ({ x, z, w: w * k, alto, ax: Math.cos(a), az: Math.sin(a), bx: Math.cos(b), bz: Math.sin(b) });
  if (soltos >= ILHOTA) {
    a = -giro; b = Math.PI / 2 - giro;
    for (const k of TUFO) for (const d of RECUA) {
      const px = x - (fx / l) * d, pz = z - (fz / l) * d;
      if (cabe(grama, px, pz, w * k, a, b, e)) return monta(px, pz, k, k);
    }
  }
  for (const g of TENTATIVAS) {
    a = frente(borda + a0 * g + lado * CRUZA * (1 - g), -e);
    b = frente(borda + b0 * g - lado * CRUZA * (1 - g), 1);
    if (cabe(grama, x, z, w, a, b, e)) return monta(x, z, 1);
  }
  // Estreito e da altura de antes, ele lia como um painel em pé: baixa metade do que estreita.
  for (const k of ENCOLHE) for (const d of RECUA) {
    const px = x - (fx / l) * d, pz = z - (fz / l) * d;
    if (cabe(grama, px, pz, w * k, a, b, e)) return monta(px, pz, k, (1 + k) / 2);
  }
  // O pé que o sorteio da borda deixou passar fora da linha: um tufinho.
  return monta(x, z, ENCOLHE[ENCOLHE.length - 1], ENCOLHE[ENCOLHE.length - 1]);
}

/** O fio solto fica a este tanto (u) da borda, onde os cartões já o cercam: na linha, ele lia como um "V" perdido na lama. */
const LONGE_DA_BORDA = 0.16;
/** A volta (u) em que o fio procura o resto da grama: sem ela, é de ilhota. */
const VOLTA_DO_FIO = 0.6;

/** O pé do fio (x, z) puxado para dentro da grama, e quanto fica do tamanho dele (`k`: na ilhota, miúdo); `null` se ele já está longe da borda. */
export function fioNaBorda(grama: (x: number, z: number) => boolean, x: number, z: number): { x: number; z: number; k: number } | null {
  let fx = 0, fz = 0, fora = 0, longe = 0;
  for (let i = 0; i < VOLTA; i++) {
    const t = (i * 2 * Math.PI) / VOLTA, c = Math.cos(t), s = Math.sin(t);
    if (!segue(grama, x, z, c * VOLTA_DO_FIO, s * VOLTA_DO_FIO)) longe++;
    if (grama(x + c * LONGE_DA_BORDA, z + s * LONGE_DA_BORDA)) continue;
    fx += c; fz += s; fora++;
  }
  const l = Math.hypot(fx, fz);
  if (!fora) return null;
  const k = longe >= ILHOTA ? TUFO[0] : 1;
  // Meia volta fora: ele está na linha, e anda a distância toda; uma ponta só: anda pouco.
  const d = LONGE_DA_BORDA * Math.min(1, (2 * fora) / VOLTA), px = x - (fx / (l || 1)) * d, pz = z - (fz / (l || 1)) * d;
  return l > 1e-6 && grama(px, pz) ? { x: px, z: pz, k } : { x, z, k };
}
