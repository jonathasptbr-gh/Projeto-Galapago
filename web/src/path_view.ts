import * as THREE from 'three';
import type { Vec2 } from './sim/vec';
import { mostrarSeTem } from './malhas_vazias';

const STEP = 9; // px de sim entre pontinhos
const MAX_DOTS = 420;
const GOLD = 0xffe066;

export function pontoEm(traco: Vec2[], s: number): Vec2 | null {
  if (!traco.length) return null;
  if (s <= 0) return { ...traco[0] };
  let acc = 0;
  for (let i = 0; i < traco.length - 1; i++) {
    const a = traco[i];
    const b = traco[i + 1];
    const d = Math.hypot(b.x - a.x, b.y - a.y);
    if (acc + d >= s) {
      const t = d < 1e-6 ? 0 : (s - acc) / d;
      return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
    }
    acc += d;
  }
  return { ...traco[traco.length - 1] };
}

export function comprimentoTraco(traco: Vec2[]): number {
  let total = 0;
  for (let i = 0; i < traco.length - 1; i++) total += Math.hypot(traco[i + 1].x - traco[i].x, traco[i + 1].y - traco[i].y);
  return total;
}

/**
 * Caminho pontilhado, apagando o trecho já andado, com marca no destino.
 *
 * O Y não é fixo: `update` recebe `alturaEm` (o `main` passa a neve do splat) e
 * soma esse acréscimo aos pontos e ao marcador. Sem isso o caminho fica ABAIXO
 * da casca de neve do chão (que levanta até 0,22) e some no branco.
 */
export class PathView {
  readonly dots: THREE.InstancedMesh;
  readonly marker: THREE.Group;
  private readonly dummy = new THREE.Object3D();
  /** Ponto reaproveitado da amostragem (o `local` só lê x/y). */
  private readonly ponto: Vec2 = { x: 0, y: 0 };
  private readonly last: THREE.Vector3 = new THREE.Vector3();

  constructor(scene: THREE.Scene) {
    const geo = new THREE.CircleGeometry(0.055, 10);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({
      color: GOLD,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    this.dots = new THREE.InstancedMesh(geo, mat, MAX_DOTS);
    this.dots.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.dots.count = 0;
    mostrarSeTem(this.dots);
    // Sem rota fica fora da lista; compila no desenho de aquecimento do boot.
    this.dots.userData.aquecer = true;
    this.dots.frustumCulled = false;
    this.dots.renderOrder = 3;
    this.dots.name = 'caminho-pontos';
    scene.add(this.dots);

    this.marker = new THREE.Group();
    this.marker.name = 'caminho-destino';
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.16, 0.23, 24),
      new THREE.MeshBasicMaterial({ color: GOLD, transparent: true, opacity: 0.95, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending })
    );
    ring.rotation.x = -Math.PI / 2;
    this.marker.add(ring);
    const diamond = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.1, 0),
      new THREE.MeshBasicMaterial({ color: GOLD, transparent: true, opacity: 0.9 })
    );
    diamond.position.y = 0.22;
    this.marker.add(diamond);
    this.marker.visible = false;
    this.marker.renderOrder = 4;
    scene.add(this.marker);
  }

  /**
   * `local` converte o ponto da sim em mundo; `alturaEm` (opcional) devolve o
   * acréscimo de Y naquele ponto de mundo — o chão sobe com a neve, o caminho
   * sobe junto.
   */
  update(
    traco: Vec2[],
    tracoT: number,
    local: (q: Vec2) => { x: number; z: number },
    alturaEm?: (l: { x: number; z: number }) => number
  ): void {
    const emAltura = (l: { x: number; z: number }): number => {
      const h = alturaEm?.(l);
      return typeof h === 'number' && Number.isFinite(h) ? h : 0;
    };
    const total = comprimentoTraco(traco);
    if (!traco.length || total < 1) {
      this.dots.count = 0;
      mostrarSeTem(this.dots);
      this.marker.visible = false;
      return;
    }
    let n = 0;
    // Amostra SEMPRE a partir do início do traço, em passos fixos. O trecho
    // andado é escondido, mas os pontos restantes NÃO mudam de lugar: se a
    // amostragem começasse em `tracoT`, todos deslizariam como uma cobra.
    // Percorre o traço UMA vez, com o segmento avançando junto com `s` (antes
    // cada ponto refazia a soma desde o começo: pontos × segmentos por quadro).
    // Mesma conta do `pontoEm` acima (mesmo acúmulo, mesma ordem): o
    // resultado é idêntico, só não recomeça do zero a cada ponto.
    let i = 0;
    let acc = 0;
    for (let s = 0; s <= total && n < MAX_DOTS; s += STEP) {
      if (s < tracoT - 0.001) continue;
      let q: Vec2 = traco[traco.length - 1];
      if (s <= 0) q = traco[0];
      else {
        for (; i < traco.length - 1; i++) {
          const a = traco[i];
          const b = traco[i + 1];
          const d = Math.hypot(b.x - a.x, b.y - a.y);
          if (acc + d >= s) {
            const t = d < 1e-6 ? 0 : (s - acc) / d;
            this.ponto.x = a.x + (b.x - a.x) * t;
            this.ponto.y = a.y + (b.y - a.y) * t;
            q = this.ponto;
            break;
          }
          acc += d;
        }
      }
      const l = local(q);
      this.dummy.position.set(l.x, 0.09 + emAltura(l), l.z);
      this.dummy.rotation.set(0, 0, 0);
      this.dummy.scale.setScalar(1);
      this.dummy.updateMatrix();
      this.dots.setMatrixAt(n++, this.dummy.matrix);
    }
    // último ponto sempre aparece, mesmo se o passo não cair nele
    const fim = pontoEm(traco, total);
    // A altura do fim serve ao último pontinho e ao marcador: uma conta só.
    let hFim = Number.NaN;
    if (fim && n < MAX_DOTS) {
      const l = local(fim);
      hFim = emAltura(l);
      this.dummy.position.set(l.x, 0.09 + hFim, l.z);
      this.dummy.updateMatrix();
      this.dots.setMatrixAt(n++, this.dummy.matrix);
    }
    this.dots.count = n;
    mostrarSeTem(this.dots);
    this.dots.instanceMatrix.needsUpdate = true;

    if (fim) {
      const l = local(fim);
      this.last.set(l.x, 0, l.z);
      this.marker.position.copy(this.last);
      // `emAltura` nunca dá NaN (o não finito vira 0): NaN aqui é "não calculada".
      this.marker.position.y = 0.1 + (Number.isNaN(hFim) ? emAltura(l) : hFim);
      this.marker.visible = true;
    } else {
      this.marker.visible = false;
    }
  }

  rotateMarker(t: number): void {
    this.marker.rotation.y = t * 1.4;
  }
}
