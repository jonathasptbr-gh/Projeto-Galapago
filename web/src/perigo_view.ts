import * as THREE from 'three';
import perigoJson from './data/perigo.json';
import { Perigo, passoDoPerigo, type ConsultasPerigo, type DefsPerigo, type JogadorPerigo } from './sim/perigo';
import type { Sobrevivencia } from './sobrevivencia';

/**
 * PERIGO MÍNIMO (E4 do esqueleto): o predador (uma cápsula escura) e a presa
 * (uma bolinha clara) na cena, sem arte nova. A regra é `sim/perigo.ts`; aqui
 * só o desenho e a ligação com a SOBREVIVÊNCIA. Desligada, nada aparece, nada
 * morde e nada queima. Duas malhas pequenas, sem sombra: o custo por quadro é
 * desprezível.
 */
const DEFS = perigoJson as unknown as DefsPerigo;

export interface MundoDoPerigo extends ConsultasPerigo {
  /** Altura do chão (onde o corpo pisa) no ponto de mundo. */
  altura(x: number, z: number): number;
}

export interface PerigoView {
  quadro(dt: number, j: JogadorPerigo, m: MundoDoPerigo): void;
  estado(): Record<string, unknown>;
}

export function criarPerigoView(scene: THREE.Scene, sobrevivencia: Sobrevivencia, semente: number): PerigoView {
  const perigo = new Perigo(DEFS, semente);

  const predador = new THREE.Group();
  const corpoPred = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.32, 0.8, 3, 8),
    new THREE.MeshLambertMaterial({ color: 0x4a2a24 }),
  );
  corpoPred.rotation.z = Math.PI / 2; // deitada ao longo do x local
  const cabeca = new THREE.Mesh(
    new THREE.BoxGeometry(0.34, 0.3, 0.3),
    new THREE.MeshLambertMaterial({ color: 0x8a1f17 }),
  );
  cabeca.position.set(0.72, 0.12, 0);
  predador.add(corpoPred, cabeca);
  predador.visible = false;

  const presa = new THREE.Mesh(
    new THREE.SphereGeometry(0.2, 10, 8),
    new THREE.MeshLambertMaterial({ color: 0xd8c08a }),
  );
  presa.scale.set(1.3, 0.9, 1);
  presa.visible = false;
  scene.add(predador, presa);

  let tempo = 0;
  return {
    quadro(dt, j, m) {
      tempo += dt;
      const ligada = sobrevivencia.ligada() && !sobrevivencia.morta();
      const r = passoDoPerigo(ligada, perigo, dt, sobrevivencia.relogio(), j, m);
      if (r.dano > 0 && r.causa) sobrevivencia.ferir(r.dano, r.causa);
      if (r.fome > 0) sobrevivencia.reporFome(r.fome);

      const p = perigo.predador;
      predador.visible = !!p;
      if (p) {
        predador.position.set(p.x, m.altura(p.x, p.z) + 0.34, p.z);
        predador.rotation.y = -p.rumo;
      }
      const s = perigo.presa;
      presa.visible = !!s;
      if (s) {
        const pulo = s.estado === 'vagando' ? 0 : Math.abs(Math.sin(tempo * 12)) * 0.15;
        presa.position.set(s.x, m.altura(s.x, s.z) + 0.18 + pulo, s.z);
        presa.rotation.y = -s.rumo;
      }
    },
    estado: () => perigo.estado(),
  };
}
