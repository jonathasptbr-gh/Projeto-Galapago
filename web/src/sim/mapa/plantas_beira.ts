/**
 * AS PLANTAS DA BEIRA, POR ÁREA — LÓGICA PURA.
 *
 * Fora de `relevo.ts` de propósito, como `moitas_mata`: na montanha elas leem
 * a cobertura, que lê o relevo, e o ciclo impede o Worker de abrir
 * (`tests/worker_carrega.test.ts`).
 */
import { plantasDaBeira, type PlantaBeira } from './beira_plantas';
import { SEMENTE_MUNDO, TAMANHO_CHUNK } from './campo';
import { beiraNoAlto } from './flora_montanha';
import { aguaPodeTocar } from './hidrografia';
import { trilhaLimpa } from './mata_zonas';
import { recantoLimpa } from './recanto';
import { baseJogo, guardarPorLadrilho } from './relevo';

/**
 * N3b: as plantas da beira de um chunk inteiro, guardadas. A flora (taboa,
 * nenúfar) e a grama (molhos de junco e ciperácea) pedem o mesmo chunk: a
 * consulta custa ~440 ms por janela de 80 u (é o `aguaEm` perto da água,
 * ~36 µs por ponto) e sem a memória ela rodaria duas vezes.
 */
const plantasDoLadrilho = guardarPorLadrilho((tx, tz, semente) => {
  const L = TAMANHO_CHUNK;
  const x0 = tx * L, z0 = tz * L;
  return aguaPodeTocar(x0, z0, L, L, semente, baseJogo) ? beiraNoAlto(plantasDaBeira(x0, z0, x0 + L, z0 + L, semente, baseJogo), semente) : [];
});

/**
 * N3: ciperácea, junco, taboa e nenúfar da beira com o ponto no retângulo.
 * N3b: o retângulo é partido nos ladrilhos dos chunks; o ladrilho inteiro sai
 * da memória e a sobra (a faixa da borda) é calculada na hora.
 */
export function plantasDaBeiraDoRelevo(x0: number, z0: number, x1: number, z1: number, semente = SEMENTE_MUNDO): PlantaBeira[] {
  if (!aguaPodeTocar(x0, z0, x1 - x0, z1 - z0, semente, baseJogo)) return [];
  const L = TAMANHO_CHUNK;
  // LC5: a moita inteira (folha, abrigo e sombra) sai da trilha de bicho.
  const fica = (p: PlantaBeira): boolean => p.tipo !== 'arbusto' || (!trilhaLimpa(p.x, p.z, semente) && !recantoLimpa(p.x, p.z, semente));
  const out: PlantaBeira[] = [];
  for (let tx = Math.floor(x0 / L); tx * L < x1; tx++) {
    for (let tz = Math.floor(z0 / L); tz * L < z1; tz++) {
      const ax = tx * L, az = tz * L;
      if (ax >= x0 && az >= z0 && ax + L <= x1 && az + L <= z1) {
        for (const p of plantasDoLadrilho(tx, tz, semente)) if (fica(p)) out.push(p);
        continue;
      }
      const ra = Math.max(ax, x0), rb = Math.min(ax + L, x1);
      const sa = Math.max(az, z0), sb = Math.min(az + L, z1);
      if (ra < rb && sa < sb && aguaPodeTocar(ra, sa, rb - ra, sb - sa, semente, baseJogo)) {
        for (const p of beiraNoAlto(plantasDaBeira(ra, sa, rb, sb, semente, baseJogo), semente)) if (fica(p)) out.push(p);
      }
    }
  }
  return out;
}

/** Só os juncos de `plantasDaBeiraDoRelevo`, sem a memória por chunk (para quem procura junco perto de um ponto). */
export function juncosDaBeiraDoRelevo(x0: number, z0: number, x1: number, z1: number, semente = SEMENTE_MUNDO): PlantaBeira[] {
  return aguaPodeTocar(x0, z0, x1 - x0, z1 - z0, semente, baseJogo) ? beiraNoAlto(plantasDaBeira(x0, z0, x1, z1, semente, baseJogo, true), semente) : [];
}
