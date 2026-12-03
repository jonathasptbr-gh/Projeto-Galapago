/** Lâmina temporária da água da simulação sobre o relevo do jogo.
 * A profundidade e o fluxo vêm de Agua; o terreno triangular oculta a parte
 * submersa da lâmina, formando a borda sem recorte por símbolo de célula.
 * O mar continua com a sua malha/textura próprias por chunk.
 */
import * as THREE from 'three';
import type { Agua } from './sim/agua';
import { alturaChao } from './sim/mapa/altura_jogo';
import type { MapaGerado } from './sim/mapa/janela';

const LIMIAR = 0.004;
const COR = new THREE.Color('#3689b2');

/** Malha indexada de leques: centro opaco, borda suavizada por vizinhos. */
export function geometriaPocas(agua: Agua, mapa: MapaGerado): THREE.BufferGeometry {
  const pos: number[] = [];
  const cores: number[] = [];
  const indices: number[] = [];
  const { largura, altura } = agua;
  const molhada = (x: number, z: number): boolean =>
    x >= 0 && z >= 0 && x < largura && z < altura &&
    !agua.rios.has(z * largura + x) && agua.agua[z * largura + x] > LIMIAR;
  for (const i of agua.ativos()) {
    if (agua.rios.has(i) || agua.agua[i] <= LIMIAR) continue;
    const x = i % largura, z = Math.floor(i / largura);
    const wx = mapa.origem[0] + x, wz = mapa.origem[1] + z;
    const superficie = agua.chao[i] + agua.agua[i] + 0.012;
    // Se a célula inteira está acima da lâmina média, ela não aparece.
    // O teste de profundidade do terreno recorta o resto pela superfície real.
    if (alturaChao(mapa.relevo, wx + 0.5, wz + 0.5, mapa.semente) > superficie) continue;
    const n = pos.length / 3;
    const colocar = (px: number, pz: number, alfa: number): void => {
      pos.push(px, superficie, pz);
      cores.push(COR.r, COR.g, COR.b, alfa);
    };
    colocar(wx + 0.5, wz + 0.5, Math.min(0.86, 0.46 + agua.agua[i] * 1.4));
    for (const [dx, dz] of [[0, 0], [1, 0], [1, 1], [0, 1]]) {
      const nx = x + dx * 2 - 1, nz = z + dz * 2 - 1;
      const vizinhos = Number(molhada(nx, z)) + Number(molhada(x, nz)) + Number(molhada(nx, nz));
      colocar(wx + dx, wz + dz, vizinhos / 3 * 0.68);
    }
    indices.push(n, n + 1, n + 2, n, n + 2, n + 3, n, n + 3, n + 4, n, n + 4, n + 1);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(cores, 4));
  geo.setIndex(indices);
  geo.computeBoundingSphere();
  return geo;
}

/** Uma lâmina da janela, reescrita só quando a simulação muda de versão. */
export function criarPocas(grupo: THREE.Object3D): {
  atualizar(agua: Agua, mapa: MapaGerado, dt: number): void;
  dispose(): void;
} {
  const material = new THREE.MeshLambertMaterial({
    vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(new THREE.BufferGeometry(), material);
  mesh.name = 'pocas_relevo';
  mesh.renderOrder = 2;
  mesh.frustumCulled = false;
  grupo.add(mesh);
  let ultimaAgua: Agua | null = null;
  let ultimaVersao = -1;
  let acumulado = 0;
  return {
    atualizar(agua, mapa, dt): void {
      acumulado += Math.max(0, dt);
      if (ultimaAgua === agua && (ultimaVersao === agua.versao || acumulado < 0.1)) return;
      acumulado = 0;
      mesh.geometry.dispose();
      mesh.geometry = geometriaPocas(agua, mapa);
      ultimaAgua = agua;
      ultimaVersao = agua.versao;
    },
    dispose(): void {
      grupo.remove(mesh);
      mesh.geometry.dispose();
      material.dispose();
    },
  };
}
