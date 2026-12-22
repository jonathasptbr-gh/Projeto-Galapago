import type * as THREE from 'three';
import type { SistemaGrama } from '../../src/grama_view';

type Camada = 'tufos' | 'cartoes' | 'flores' | 'beira';

/** O material de cada camada da grama, por um lote mínimo com uma instância de cada (a beira só nasce perto da água). */
export function materiaisDaGrama(sistema: Pick<SistemaGrama, 'malhas'>): Record<Camada, THREE.Material> {
  const um = (): Float32Array => new Float32Array(16);
  const corte = (): Uint32Array => Uint32Array.of(0, 1);
  const { camadas: c } = sistema.malhas({
    tufos: 1, cartoes: 1, flores: 1, beira: 1,
    matrizesTufos: um(), matrizesCartoes: um(), matrizesFlores: um(), matrizesBeira: um(), tonsBeira: new Float32Array(3),
    baldes: {
      colunas: 1, lado: 16, yMin: [0], yMax: [0],
      cortesTufos: corte(), cortesCartoes: corte(), cortesFlores: corte(), cortesBeira: corte(),
    },
  } as never, [0, 0]);
  const material = (nome: Camada): THREE.Material => c[nome][0].material as THREE.Material;
  return { tufos: material('tufos'), cartoes: material('cartoes'), flores: material('flores'), beira: material('beira') };
}
