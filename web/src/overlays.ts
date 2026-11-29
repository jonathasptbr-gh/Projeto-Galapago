import * as THREE from 'three';
import type { Adversario, Perigo } from './sim/adversario';
import type { Alvo } from './sim/alvos';
import { porId } from './sim/alvos';
import type { Corpo } from './sim/corpo';
import type { Vec2 } from './sim/vec';

type Local = (q: Vec2) => { x: number; z: number };
type Ground = (q: Vec2) => number;

const GOLD = 0xffe066;
const RED = 0xff5a44;
const BLUE = 0x59cfe0;

function hazardMaterial(): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({
    color: RED,
    transparent: true,
    opacity: 0.18,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
}

export class Overlays {
  private readonly charge: THREE.Mesh;
  private readonly hit: THREE.Mesh;
  private readonly attack: THREE.Group;
  private readonly marks: THREE.Group[] = [];
  private readonly shots: THREE.Mesh[] = [];
  private readonly hazards: THREE.Mesh[] = [];
  private readonly advShots: THREE.Mesh[] = [];

  constructor(scene: THREE.Scene) {
    this.charge = new THREE.Mesh(
      new THREE.RingGeometry(0.56, 0.7, 32),
      new THREE.MeshBasicMaterial({ color: GOLD, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending })
    );
    this.charge.rotation.x = -Math.PI / 2;
    this.charge.visible = false;
    this.charge.renderOrder = 4;
    scene.add(this.charge);

    this.hit = new THREE.Mesh(
      new THREE.RingGeometry(0.34, 0.55, 24),
      new THREE.MeshBasicMaterial({ color: 0xff5a44, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending })
    );
    this.hit.rotation.x = -Math.PI / 2;
    this.hit.visible = false;
    this.hit.renderOrder = 5;
    scene.add(this.hit);

    this.attack = new THREE.Group();
    const arc = new THREE.Mesh(
      new THREE.RingGeometry(0.72, 0.9, 32, 1, -0.55, 1.1),
      new THREE.MeshBasicMaterial({ color: GOLD, transparent: true, opacity: 0.5, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending })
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
        new THREE.MeshBasicMaterial({ color: GOLD, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending })
      );
      ring.rotation.x = -Math.PI / 2;
      g.add(ring);
      const barMat = new THREE.MeshBasicMaterial({ color: GOLD, transparent: true, opacity: 0.9, depthWrite: false });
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
        new THREE.MeshBasicMaterial({ color: BLUE, transparent: true, opacity: 0.9 })
      );
      m.visible = false;
      m.renderOrder = 5;
      scene.add(m);
      this.shots.push(m);
    }

    for (let i = 0; i < 8; i++) {
      const circle = new THREE.CircleGeometry(1, 28);
      const plane = new THREE.PlaneGeometry(1, 1);
      const m = new THREE.Mesh(circle, hazardMaterial());
      m.userData.circle = circle;
      m.userData.plane = plane;
      m.rotation.x = -Math.PI / 2;
      m.visible = false;
      m.renderOrder = 2;
      scene.add(m);
      this.hazards.push(m);
    }

    for (let i = 0; i < 8; i++) {
      const m = new THREE.Mesh(
        new THREE.SphereGeometry(0.14, 10, 8),
        new THREE.MeshBasicMaterial({ color: 0xe8c26a, transparent: true, opacity: 0.95 })
      );
      m.visible = false;
      m.renderOrder = 5;
      scene.add(m);
      this.advShots.push(m);
    }
  }

  update(corpo: Corpo, adv: Adversario, alvos: Alvo[], time: number, local: Local, ground: Ground): void {
    const cl = local(corpo.pos);
    const cy = ground(corpo.pos) + 0.06;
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
    while (mi < this.marks.length) this.marks[mi++].visible = false;

    let si = 0;
    for (const e of corpo.efeitos) {
      if (si >= this.shots.length) break;
      const m = this.shots[si++];
      const l = local(e.pos);
      m.visible = true;
      m.position.set(l.x, ground(e.pos) + 0.45 + Math.sin(time * 12) * 0.06, l.z);
      m.scale.setScalar(Math.max(0.2, e.raio / 32));
      (m.material as THREE.MeshBasicMaterial).color.setHex(e.elemento === 'agua' ? BLUE : GOLD);
    }
    while (si < this.shots.length) this.shots[si++].visible = false;

    let hi = 0;
    for (const p of adv.perigos) {
      if (hi >= this.hazards.length) break;
      const m = this.hazards[hi++];
      m.visible = true;
      (m.material as THREE.MeshBasicMaterial).opacity = p.ativo ? 0.34 : 0.15 + 0.1 * (p.t / Math.max(0.001, p.preparo));
      this.placeHazard(m, p, local, ground);
    }
    while (hi < this.hazards.length) this.hazards[hi++].visible = false;

    let ai = 0;
    for (const e of adv.efeitos) {
      if (ai >= this.advShots.length) break;
      const m = this.advShots[ai++];
      const l = local(e.pos);
      m.visible = true;
      m.position.set(l.x, ground(e.pos) + 0.6, l.z);
      m.scale.setScalar(Math.max(0.25, e.raio / 32));
    }
    while (ai < this.advShots.length) this.advShots[ai++].visible = false;
  }

  private placeHazard(m: THREE.Mesh, p: Perigo, local: Local, ground: Ground): void {
    const l = local(p.pos);
    const y = ground(p.pos) + 0.055;
    if (p.forma === 'circulo') {
      m.geometry = m.userData.circle as THREE.BufferGeometry;
      m.rotation.set(-Math.PI / 2, 0, 0);
      m.position.set(l.x, y, l.z);
      m.scale.setScalar(Math.max(0.1, p.raio / 32));
      return;
    }
    m.geometry = m.userData.plane as THREE.BufferGeometry;
    m.rotation.set(-Math.PI / 2, 0, 0);
    const len = p.forma === 'linha' ? p.alcance : p.alcance;
    const wid = p.forma === 'linha' ? Math.max(0.3, p.largura / 32) : Math.max(0.3, p.largura / 32);
    const dir = p.dir;
    const cx = l.x + (dir.x * len) / 64;
    const cz = l.z + (dir.y * len) / 64;
    m.position.set(cx, y, cz);
    m.rotation.y = -Math.atan2(dir.y, dir.x);
    m.scale.set(Math.max(0.1, len / 32), Math.max(0.1, wid), 1);
  }
}
