import * as THREE from 'three';
import type { Alvo } from './sim/alvos';
import { porId } from './sim/alvos';
import type { Corpo } from './sim/corpo';
import type { Vec2 } from './sim/vec';

type Local = (q: Vec2) => { x: number; z: number };
type Ground = (q: Vec2) => number;

const GOLD = 0xffe066;
const FOGO = 0xff7a2a;

export class Overlays {
  private readonly charge: THREE.Mesh;
  private readonly hit: THREE.Mesh;
  private readonly attack: THREE.Group;
  private readonly marks: THREE.Group[] = [];
  private readonly shots: THREE.Mesh[] = [];
  /** E2b: a MARCA do toque (trava de mira) — anel vermelho, por cima de tudo. */
  private readonly marca: THREE.Mesh;

  constructor(scene: THREE.Scene) {
    // Os anéis da carga, do atingido, do golpe e as marcas de mira também: rente ao chão, a grama e a neve os cobriam.
    // DS23: `forceSinglePass` em todos; o anel chato sai igual, e o three não desenha duas vezes nem procura o programa de novo.
    this.charge = new THREE.Mesh(
      new THREE.RingGeometry(0.56, 0.7, 32),
      new THREE.MeshBasicMaterial({ color: GOLD, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false, depthTest: false, forceSinglePass: true, blending: THREE.AdditiveBlending })
    );
    this.charge.rotation.x = -Math.PI / 2;
    this.charge.visible = false;
    this.charge.renderOrder = 4;
    scene.add(this.charge);

    this.marca = new THREE.Mesh(
      new THREE.RingGeometry(0.62, 0.78, 32),
      new THREE.MeshBasicMaterial({ color: 0xff3b30, transparent: true, opacity: 0.95, side: THREE.DoubleSide, depthWrite: false, depthTest: false, forceSinglePass: true })
    );
    this.marca.rotation.x = -Math.PI / 2;
    this.marca.visible = false;
    this.marca.renderOrder = 6;
    scene.add(this.marca);

    this.hit = new THREE.Mesh(
      new THREE.RingGeometry(0.34, 0.55, 24),
      new THREE.MeshBasicMaterial({ color: 0xff5a44, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false, depthTest: false, forceSinglePass: true, blending: THREE.AdditiveBlending })
    );
    this.hit.rotation.x = -Math.PI / 2;
    this.hit.visible = false;
    this.hit.renderOrder = 5;
    scene.add(this.hit);

    this.attack = new THREE.Group();
    const arc = new THREE.Mesh(
      new THREE.RingGeometry(0.72, 0.9, 32, 1, -0.55, 1.1),
      new THREE.MeshBasicMaterial({ color: GOLD, transparent: true, opacity: 0.5, side: THREE.DoubleSide, depthWrite: false, depthTest: false, forceSinglePass: true, blending: THREE.AdditiveBlending })
    );
    arc.rotation.x = -Math.PI / 2;
    arc.renderOrder = 3;
    this.attack.add(arc);
    this.attack.visible = false;
    scene.add(this.attack);

    for (let i = 0; i < 10; i++) {
      const g = new THREE.Group();
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(0.2, 0.28, 20),
        new THREE.MeshBasicMaterial({ color: GOLD, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false, depthTest: false, forceSinglePass: true, blending: THREE.AdditiveBlending })
      );
      ring.rotation.x = -Math.PI / 2;
      g.add(ring);
      const barMat = new THREE.MeshBasicMaterial({ color: GOLD, transparent: true, opacity: 0.9, depthWrite: false, depthTest: false });
      for (const a of [0.785, -0.785]) {
        const bar = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.025, 0.025), barMat);
        bar.rotation.y = a;
        bar.position.y = 0.02;
        g.add(bar);
      }
      g.visible = false;
      g.renderOrder = 4;
      scene.add(g);
      this.marks.push(g);
    }

    for (let i = 0; i < 16; i++) {
      const m = new THREE.Mesh(
        new THREE.SphereGeometry(0.18, 12, 8),
        new THREE.MeshBasicMaterial({ color: FOGO, transparent: true, opacity: 0.9 })
      );
      m.visible = false;
      m.renderOrder = 5;
      scene.add(m);
      this.shots.push(m);
    }
  }

  /** `visto`: onde ela é desenhada neste quadro (`Corpo.vista`). */
  update(corpo: Corpo, visto: Vec2, alvos: Alvo[], time: number, local: Local, ground: Ground, marcaExtra: Vec2 | null = null): void {
    const cl = local(visto);
    // L1.5: a altura do corpo só é lida se carga, atingido ou golpe aparecem
    // (o mesmo número, sem a conta do chão nos quadros sem nenhum deles).
    const precisa = corpo.carregando() || corpo.invencivel() || corpo.atordoado() || !!corpo.golpeAtivo();
    const cy = precisa ? ground(visto) + 0.06 : 0;
    this.charge.visible = corpo.carregando();
    if (this.charge.visible) {
      this.charge.position.set(cl.x, cy, cl.z);
      const s = 0.7 + corpo.carga() * 0.9;
      this.charge.scale.setScalar(s);
      this.charge.rotation.z = time * 1.2;
      (this.charge.material as THREE.MeshBasicMaterial).opacity = 0.55 + 0.35 * Math.sin(time * 8) ** 2;
    }

    const shadow = corpo.invencivel() || corpo.atordoado();
    this.hit.visible = shadow;
    if (shadow) {
      this.hit.position.set(cl.x, cy + 0.02, cl.z);
      const k = 1 + 0.12 * Math.sin(time * 18);
      this.hit.scale.setScalar(k);
    }

    const golpe = corpo.golpeAtivo();
    this.attack.visible = !!golpe;
    if (golpe) {
      this.attack.position.set(cl.x, cy + 0.03, cl.z);
      this.attack.rotation.y = -Math.atan2(golpe.dir.y, golpe.dir.x);
      const s = Math.max(0.4, golpe.alcance / 32);
      this.attack.scale.setScalar(s);
    }

    let mi = 0;
    const putMark = (q: Vec2) => {
      if (mi >= this.marks.length) return;
      const l = local(q);
      const g = this.marks[mi++];
      g.visible = true;
      g.position.set(l.x, ground(q) + 0.08, l.z);
      g.rotation.y = Math.sin(time * 2.4) * 0.08;
    };
    for (const m of corpo.marcas) putMark(m.ponto);
    if (corpo.miraFinalId) {
      const a = porId(alvos, corpo.miraFinalId);
      if (a) putMark(a.pos);
    }
    // E2b: a MARCA do toque (trava de mira) no alvo marcado; a comida marcada
    // vem de fora (não é alvo do corpo). Pulsa devagar para ler de longe.
    const pm = corpo.marcaId ? porId(alvos, corpo.marcaId)?.pos ?? marcaExtra : null;
    this.marca.visible = !!pm;
    if (pm) {
      const l = local(pm);
      this.marca.position.set(l.x, ground(pm) + 0.06, l.z);
      this.marca.scale.setScalar(1 + Math.sin(time * 4) * 0.08);
    }
    while (mi < this.marks.length) this.marks[mi++].visible = false;

    let si = 0;
    for (const e of corpo.efeitos) {
      if (si >= this.shots.length) break;
      const m = this.shots[si++];
      const l = local(e.pos);
      m.visible = true;
      m.position.set(l.x, ground(e.pos) + 0.45 + Math.sin(time * 12) * 0.06, l.z);
      m.scale.setScalar(Math.max(0.2, e.raio / 32));
    }
    while (si < this.shots.length) this.shots[si++].visible = false;
  }
}
