/**
 * FORÇA DOS POLÍGONOS DA CLAREIRA (2026-12-01, quinto pedido).
 *
 * A malha de `sim/malha.ts` cobre o mapa; aqui se calcula QUANTO cada polígono
 * desaparece. O modelo é do zoom AFASTADO e fica só na parte mais próxima do
 * ANIMAL — não é um caminho até a câmera. A distância é do centro do polígono
 * ao animal; a câmera não entra.
 *
 * - Perto do animal: força 1 (100% transparente).
 * - Na borda do raio: força 0 (opaco).
 * - `1 − smoothstep(0,35·raio; raio; distância)` no meio.
 *
 * A ATIVAÇÃO É GRADUAL NO TEMPO: a força de cada polígono caminha até o alvo
 * com `1 − exp(−taxa·dt)`, então um polígono não "pisca" quando entra ou sai do
 * raio. O shader usa a força como probabilidade de dither, o que também amacia
 * a beirada.
 *
 * Tudo puro: a malha só fornece `centro`.
 */

/** Um polígono que só precisa do centro; evita acoplar o teste à malha toda. */
export interface CentroPoligono {
  centro: [number, number];
}

/** Fração do raio que é 100% transparente (miolo). */
export const NUCLEO_CLAREIRA = 0.35;

/** Velocidade da rampa de ativação, em 1/s (≈0,3 s para 90%). */
export const TAXA_ATIVACAO = 6;

function suave(t: number): number {
  const x = Math.min(1, Math.max(0, t));
  return x * x * (3 - 2 * x);
}

/** Distância 2D de um ponto ao animal. */
export function distanciaAoAlvo(px: number, pz: number, ax: number, az: number): number {
  return Math.hypot(px - ax, pz - az);
}

/**
 * Força-alvo de um polígono pela distância do centro ao animal: 1 no miolo,
 * 0 no raio. Fora do raio, 0.
 */
export function forcaAlvo(distancia: number, raio: number): number {
  if (!(Number.isFinite(raio) && raio > 0)) return 0;
  const d = Number.isFinite(distancia) ? Math.max(0, distancia) : raio;
  return 1 - suave((d - raio * NUCLEO_CLAREIRA) / Math.max(1e-6, raio * (1 - NUCLEO_CLAREIRA)));
}

/** Cria o vetor de forças (0..1). */
export function criarForcas(n: number): Float32Array {
  return new Float32Array(Math.max(0, Math.floor(n)));
}

/**
 * Caminha as forças até o alvo do quadro. Devolve `true` se alguma mudou o
 * bastante para valer um redesenho da máscara.
 */
export function atualizarForcas(
  poligonos: readonly CentroPoligono[],
  forcas: Float32Array,
  alvoX: number,
  alvoZ: number,
  raio: number,
  dt: number,
  taxa = TAXA_ATIVACAO
): boolean {
  if (!(Number.isFinite(raio) && raio > 0)) return false;
  const passo = Number.isFinite(dt) ? Math.max(0, Math.min(0.1, dt)) : 1 / 60;
  const k = 1 - Math.exp(-(Number.isFinite(taxa) && taxa > 0 ? taxa : TAXA_ATIVACAO) * passo);
  let mudou = false;
  for (let i = 0; i < poligonos.length; i++) {
    const c = poligonos[i].centro;
    const alvo = forcaAlvo(distanciaAoAlvo(c[0], c[1], alvoX, alvoZ), raio);
    const atual = forcas[i];
    const proximo = atual + (alvo - atual) * k;
    // Abaixo disso o dither não muda de forma visível; evita redesenhar à toa.
    if (Math.abs(proximo - atual) > 0.002) {
      forcas[i] = proximo;
      mudou = true;
    } else if (Math.abs(alvo - atual) > 0.002) {
      // A rampa exponencial desacelera; um passo mínimo garante que chega.
      forcas[i] = atual + Math.sign(alvo - atual) * Math.min(0.002, Math.abs(alvo - atual));
      mudou = true;
    } else {
      forcas[i] = alvo;
    }
  }
  return mudou;
}

/** Quantos polígonos estão com alguma transparência (acima de 1%). */
export function contarAtivos(forcas: Float32Array): number {
  let n = 0;
  for (let i = 0; i < forcas.length; i++) if (forcas[i] > 0.01) n++;
  return n;
}
