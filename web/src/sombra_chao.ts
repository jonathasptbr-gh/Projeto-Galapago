import * as THREE from 'three';

/*
 * O CHÃO QUE NÃO FAZ SOMBRA FICA FORA DO PASSE (DS19).
 *
 * O material do chão é de uma face só, e o passe de sombra desenha o avesso
 * dela: o triângulo virado para o sol é descartado pela GPU depois do vértice.
 * O chunk em que todos os triângulos olham para o sol não grava nenhum texel,
 * e tirá-lo do passe deixa o mapa igual, número a número.
 *
 * Por chunk fica guardado o maior declive de um triângulo em cada um de
 * `SETORES` rumos: comparar com a altura do sol não percorre a malha. A divisa
 * não pede cuidado, porque cada triângulo é de um chunk só. Cratera e aterro
 * trazem outra geometria, e com ela outra medida.
 */

/** Rumos em que o declive é medido. */
const SETORES = 32;
const PASSO = (2 * Math.PI) / SETORES;
/**
 * Folga (seno de 2°): o chunk entra antes de o sol chegar ao declive dele. Cobre o
 * triângulo quase de perfil, que a GPU arredonda, e o sol que anda com o mapa guardado.
 */
const FOLGA_GIRO = Math.sin((2 * Math.PI) / 180);

interface Declives {
  posicao: unknown;
  versao: number;
  indice: unknown;
  /** O maior declive (tangente) que sobe em cada rumo. */
  rumos: Float64Array;
  /** O maior declive de todos; infinito com um triângulo a prumo ou virado para baixo. */
  maior: number;
}
const medidos = new WeakMap<THREE.BufferGeometry, Declives>();
const COS = Array.from({ length: SETORES }, (_, k) => Math.cos(k * PASSO));
const SEN = Array.from({ length: SETORES }, (_, k) => Math.sin(k * PASSO));

/** Mede o chunk ao montar: no quadro da troca, em que todos entram na sombra juntos, seriam 1 a 2 ms. */
export function medirDeclive(geo: THREE.BufferGeometry): void {
  if (geo.index) medir(geo, geo.attributes.position as THREE.BufferAttribute, geo.index);
}

function medir(geo: THREE.BufferGeometry, pos: THREE.BufferAttribute, idx: THREE.BufferAttribute): Declives {
  const p = pos.array, ix = idx.array, rumos = new Float64Array(SETORES).fill(-Infinity);
  // O menor dos rumos: o triângulo mais manso que ele não muda nenhum.
  let maior = 0, piso = -Infinity;
  for (let t = 0; t + 2 < ix.length; t += 3) {
    const a = ix[t] * 3, b = ix[t + 1] * 3, c = ix[t + 2] * 3;
    const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2];
    const vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    if (!(ny > 1e-9)) {
      // Sem área nenhuma, não desenha; a prumo ou virado para baixo, faz sombra.
      if (nx === 0 && ny === 0 && nz === 0) continue;
      maior = Infinity;
      break;
    }
    const gx = -nx / ny, gz = -nz / ny, declive = Math.sqrt(gx * gx + gz * gz);
    if (declive <= piso) continue;
    if (declive > maior) maior = declive;
    piso = Infinity;
    for (let k = 0; k < SETORES; k++) {
      const s = gx * COS[k] + gz * SEN[k];
      if (s > rumos[k]) rumos[k] = s;
      if (rumos[k] < piso) piso = rumos[k];
    }
  }
  const d: Declives = { posicao: pos, versao: pos.version, indice: idx, rumos, maior };
  medidos.set(geo, d);
  return d;
}

/**
 * A malha pode gravar algum texel no mapa de sombra com a luz andando no
 * sentido `dir` (unitário, y < 0)? Só o chão do mundo é medido; o resto, e o
 * chão que não dá para medir, sempre pode.
 */
export function podeFazerSombra(malha: THREE.Mesh, dir: THREE.Vector3): boolean {
  if (malha.name !== 'terreno_gerado') return true;
  const mat = malha.material as THREE.Material, e = malha.matrixWorld.elements;
  if (Array.isArray(mat) || mat.side !== THREE.FrontSide || mat.shadowSide !== null) return true;
  if (e[0] !== 1 || e[5] !== 1 || e[10] !== 1 || e[1] || e[2] || e[4] || e[6] || e[8] || e[9]) return true;
  const geo = malha.geometry, pos = geo.attributes.position as THREE.BufferAttribute | undefined, idx = geo.index;
  if (!pos?.isBufferAttribute || !idx) return true;
  let d = medidos.get(geo);
  if (!d || d.posicao !== pos || d.versao !== pos.version || d.indice !== idx) d = medir(geo, pos, idx);
  if (d.maior === Infinity) return true;
  // Para o sol: a face está de costas quando sobe, no rumo dele, mais do que ele.
  const x = -dir.x, y = -dir.y, z = -dir.z;
  const rumo = (Math.atan2(z, x) / PASSO + SETORES) % SETORES, k = Math.floor(rumo) % SETORES, f = (rumo - Math.floor(rumo)) * PASSO;
  // O rumo do sol é uma soma dos dois vizinhos, e o maior da soma não passa da soma dos maiores.
  const sobe = (Math.sin(PASSO - f) * d.rumos[k] + Math.sin(f) * d.rumos[(k + 1) % SETORES]) / Math.sin(PASSO);
  return !(y - Math.hypot(x, z) * sobe > FOLGA_GIRO * Math.hypot(1, d.maior));
}
