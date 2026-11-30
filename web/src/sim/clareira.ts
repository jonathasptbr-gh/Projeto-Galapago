/**
 * SELEÇÃO DE POLÍGONOS DA CLAREIRA (2026-12-01, terceiro pedido).
 *
 * A malha de `sim/malha.ts` cobre o mapa; aqui se decide QUAIS células estão
 * abertas. O critério é o mesmo do antigo corredor, mas aplicado ao PLANO: a
 * distância do centro do polígono até o segmento 2D câmera→animal. O animal
 * abre um caminho de polígonos na direção da câmera, e cada polígono entra ou
 * sai inteiro — a transparência é 100% por célula, não uma bolha suave.
 *
 * HISTERESE: um polígono costuma viver na beirada do caminho e ficaria piscando
 * a cada passo. Ele ENTRA com distância `raio` e só SAI acima de
 * `raio · (1 + histerese)`, então a transição tem folga e o caminho não oscila.
 *
 * Tudo puro: recebe a lista de polígonos (só lê `centro`) e o vetor `ativos`.
 */

/** Um polígono que só precisa do centro; evita acoplar o teste à malha toda. */
export interface CentroPoligono {
  centro: [number, number];
}

/** Distância de um ponto ao SEGMENTO 2D `a→b` (parâmetro grampeado em [0,1]). */
export function distanciaSegmento2D(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number
): number {
  const dx = bx - ax;
  const dz = bz - az;
  const l2 = dx * dx + dz * dz;
  const t = l2 > 1e-9 ? Math.min(1, Math.max(0, ((px - ax) * dx + (pz - az) * dz) / l2)) : 0;
  return Math.hypot(px - (ax + dx * t), pz - (az + dz * t));
}

/** Cria o vetor de estados (0 = opaco, 1 = clareira aberta). */
export function criarAtivos(n: number): Uint8Array {
  return new Uint8Array(Math.max(0, Math.floor(n)));
}

/**
 * Atualiza o estado de cada polígono e devolve `true` se ALGUM mudou.
 * `cam` é a posição da câmera no plano (x,z); `alvo` é o animal.
 */
export function atualizarZona(
  poligonos: readonly CentroPoligono[],
  ativos: Uint8Array,
  camX: number,
  camZ: number,
  alvoX: number,
  alvoZ: number,
  raio: number,
  histerese: number
): boolean {
  if (!(Number.isFinite(raio) && raio > 0)) return false;
  const r = raio;
  const solta = r * (1 + (Number.isFinite(histerese) && histerese > 0 ? histerese : 0));
  let mudou = false;
  for (let i = 0; i < poligonos.length; i++) {
    const c = poligonos[i].centro;
    const d = distanciaSegmento2D(c[0], c[1], camX, camZ, alvoX, alvoZ);
    const aberto = ativos[i] !== 0;
    if (aberto ? d > solta : d <= r) {
      ativos[i] = aberto ? 0 : 1;
      mudou = true;
    }
  }
  return mudou;
}

/** Quantos polígonos estão abertos (para relatório e prova). */
export function contarAtivos(ativos: Uint8Array): number {
  let n = 0;
  for (let i = 0; i < ativos.length; i++) if (ativos[i]) n++;
  return n;
}
