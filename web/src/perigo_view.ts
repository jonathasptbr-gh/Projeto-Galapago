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
  /** E2b: onde estão o predador e a presa (mundo, m), para a marca e o tiro. */
  bicho(quem: 'predador' | 'presa'): { x: number; z: number } | null;
  /** E2b: o rosnado (tiro sem elemento) a partir da criatura em (x, z). */
  rosnado(x: number, z: number): string;
  /** E2b (teste): o predador e a presa aparecem no próximo quadro (com SOBREVIVÊNCIA). */
  chamar(): void;
  /** B43 (teste): um predador novo a `perto_teste_m` dela (com SOBREVIVÊNCIA). */
  predadorPerto(): void;
  /** E2b: o esbarrão do tiro ou do bote; a presa pega repõe fome. */
  esbarrao(quem: 'predador' | 'presa', dx: number, dz: number, metros: number): string;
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
    rosnado: (x, z) => perigo.rosnado(x, z),
    chamar() {
      perigo.proxPredador = 0;
      perigo.proxPresa = 0;
    },
    predadorPerto: () => perigo.predadorPerto(),
    bicho: (quem) => {
      const b = quem === 'predador' ? perigo.predador : perigo.presa;
      return b ? { x: b.x, z: b.z } : null;
    },
    esbarrao(quem, dx, dz, metros) {
      const r = perigo.esbarrao(quem, dx, dz, metros);
      if (r === 'presa:pega') sobrevivencia.reporFome(DEFS.presa.fome);
      return r;
    },
  };
}
