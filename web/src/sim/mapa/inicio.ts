/**
 * Início do mundo (G1 do habitat, 2026-12-03): a margem do lago da bacia que
 * contém a origem `(0, 0)`.
 *
 * Sem mar não há costa onde nascer; o estudo do ecossistema põe o início na
 * margem de um lago. A busca anda em anéis em volta do lago terminal da bacia
 * e aceita a primeira célula baixa, plana (3×3 estável), seca e a 6+ células
 * de qualquer rio. Puro e determinístico; é o selo que o `ChunkManager`
 * usa para abrir a primeira janela.
 */

import { SEMENTE_MUNDO, declive, elevacao, nivelDeJogo, pesosBioma, rotuloBioma, umidade } from './campo';
import { baciaEm } from './bacia';
import { descreverBacia } from './hidrografia';
import { aguaFixaEm, baseJogo, hidroDoRelevo } from './relevo';

const cache = new Map<number, [number, number]>();

/** Baixa, plana, campo ou mata, com os níveis 3×3 estáveis. */
function celulaPlana(x: number, z: number, semente: number, hMax: number): boolean {
  const h = elevacao(x, z, semente);
  if (h > hMax) return false;
  const grad = declive(x, z, semente);
  if (grad > 0.3) return false;
  const bioma = rotuloBioma(pesosBioma(x, z, h, umidade(x, z, h, semente), grad, undefined, undefined, semente), h);
  if (bioma !== 'planicie' && bioma !== 'floresta') return false;
  let menor = Infinity;
  let maior = -Infinity;
  for (let dz = -1; dz <= 1; dz++) {
    for (let dx = -1; dx <= 1; dx++) {
      const nivel = nivelDeJogo(elevacao(x + dx, z + dz, semente));
      menor = Math.min(menor, nivel);
      maior = Math.max(maior, nivel);
    }
  }
  return maior - menor <= 0.5;
}

/** Seca em 5×5, com o lago como água mais próxima e o rio a 6+ células. */
function margemSeca(x: number, z: number, semente: number): boolean {
  for (let dz = -2; dz <= 2; dz++) {
    for (let dx = -2; dx <= 2; dx++) {
      if (aguaFixaEm(x + dx + 0.5, z + dz + 0.5, semente)) return false;
    }
  }
  const hidro = hidroDoRelevo(x + 0.5, z + 0.5, semente);
  return hidro.distRio >= 6 && (hidro.tipoAgua === 'lago' || hidro.tipoAgua === 'pantano' || hidro.distAgua >= 6);
}

function buscar(semente: number): [number, number] {
  const { gx, gz } = baciaEm(0, 0, semente);
  const b = descreverBacia(gx, gz, semente, baseJogo);
  for (const hMax of [0.2, 0.32]) {
    for (let r = Math.ceil(b.raioLago) + 3; r <= b.raioLago + 26; r++) {
      for (let k = 0; k < 32; k++) {
        const a = (k / 32) * Math.PI * 2;
        const x = Math.round(b.lagoX + r * Math.cos(a));
        const z = Math.round(b.lagoZ + r * Math.sin(a));
        if (celulaPlana(x, z, semente, hMax) && margemSeca(x, z, semente)) return [x, z];
      }
    }
  }
  // Reserva: anel de 8 em 8 células a partir da origem, só baixa e plana.
  for (let raio = 0; raio <= 512; raio += 8) {
    for (let z = -raio; z <= raio; z += 8) {
      for (let x = -raio; x <= raio; x += 8) {
        if (Math.max(Math.abs(x), Math.abs(z)) !== raio) continue;
        if (celulaPlana(x, z, semente, 0.32) && margemSeca(x, z, semente)) return [x, z];
      }
    }
  }
  return [0, 0];
}

/** Célula de início da semente: margem do lago da bacia da origem. */
export function inicioDoMundo(semente: number = SEMENTE_MUNDO): [number, number] {
  let pos = cache.get(semente);
  if (!pos) {
    pos = buscar(semente);
    if (cache.size > 64) cache.clear();
    cache.set(semente, pos);
  }
  return [pos[0], pos[1]];
}
