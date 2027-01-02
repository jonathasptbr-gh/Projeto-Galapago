/** O LOBO e o que ele leva, com o modelo, o corpo e os sistemas de verdade: ergue a pedra pequena, arrasta de costas a média e o tronco, e puxa sem levar o que pesa demais. */
import * as THREE from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { golpesDe } from '../src/sim/golpes';
import { Rng } from '../src/sim/rng';
import { criarFloraDeTeste, floraDoJogo } from './apoio/flora';
import { criarPalcoDoLobo, lerLobo } from './apoio/lobo';
import { pedraDe, troncoDe } from './apoio/solta';

const SEMENTES = [1, 2, 3, 5, 8, 13], { livre_kg: LIVRE, leva_kg: LEVA, maximo_kg: MAXIMO } = golpesDe('lobo').carrega!, ALI = { x: 30, z: 20 };
/** O peso de arrastar: o tronco, mordido longe das pontas, também. */
const DE_ARRASTAR = { pedra: [LEVA + 5, MAXIMO - 5], tronco: [LEVA * 2.5, MAXIMO * 0.97] } as const;
let flora: ReturnType<typeof criarFloraDeTeste>, lobo: GLTF;
beforeAll(async () => { flora = criarFloraDeTeste(floraDoJogo()); lobo = await lerLobo(); });

/** Ele diante do que pesa `kg`, num chão ondulado, e a mordida até a boca o ter (ou o soltar). */
function morder(r: Rng, qual: 'pedra' | 'tronco', kg: number, { relevo = 0.25, arvores = 0, parede = [], parte }: { relevo?: number; arvores?: number; parede?: { x: number; z: number; raio: number; altura: number }[]; parte?: readonly [number, number] } = {}) {
  const fase = r.range(0, 6), chao = (x: number, z: number): number => relevo * (Math.sin(x * 0.6 + fase) + Math.cos(z * 0.5)), rumo = r.range(0, 6.28), d = r.range(0.8, 1.3), la = { ...ALI, y: chao(ALI.x, ALI.z) };
  const em = Array.from({ length: arvores }, () => { const b = r.range(0, 6.28), q = r.range(4, 9); return { x: ALI.x + q * Math.cos(b), z: ALI.z + q * Math.sin(b), raio: 0.2, altura: 8 }; });
  const p = criarPalcoDoLobo(flora, lobo, { ...(qual === 'pedra' ? { soltas: [pedraDe(r, kg, la)] } : { troncos: [troncoDe(r, kg, la, parte)] }), chao, rumo, arvores: [...em, ...parede], de: { x: ALI.x - Math.cos(rumo) * d, z: ALI.z - Math.sin(rumo) * d } });
  for (let i = 0; i < 20; i++) p.quadro();
  p.corpo.golpear(ALI);
  let n = 0;
  for (; n < 150 && !p.corpo.golpes.preso; n++) p.quadro();
  return { p, n, chao, em };
}
const naPega = (q: { boca: THREE.Vector3; puxada: { x: number; y: number; z: number; firme: number } | null }): number => (q.puxada && q.puxada.firme > 0.99 ? q.boca.distanceTo(new THREE.Vector3(q.puxada.x, q.puxada.y, q.puxada.z)) : 0);

describe('o lobo arrasta de costas', () => {
  it.each(SEMENTES.flatMap((s) => (['pedra', 'tronco'] as const).map((q) => [q, s] as const)))('%s média: a boca não sai da casca, ele fica de costas para onde vai e as patas pisam; semente %i', (qual, s) => {
    const r = new Rng(s), { p } = morder(r, qual, r.range(...DE_ARRASTAR[qual]));
    expect(p.corpo.golpes.arrasta).toBe(true);
    const de = p.quadro(), veio = { x: de.puxada!.x, z: de.puxada!.z };
    let antes = de, desliza = 0, andou = 0;
    const rumo = r.range(0, 6.28);
    for (let i = 0; i < 240 && p.corpo.golpes.preso; i++) {
      const q = p.quadro(rumo);
      expect(naPega(q), `${i}`).toBeLessThan(0.02);
      // Nem salto do que vem, nem da boca.
      if (q.puxada && antes.puxada) expect(Math.hypot(q.puxada.x - antes.puxada.x, q.puxada.y - antes.puxada.y, q.puxada.z - antes.puxada.z), `${i}`).toBeLessThan(0.06);
      if (i > 120) {
        // Contra o tronco pego pela ponta ele dá a volta nele, e demora mais a ficar de costas.
        if (qual === 'pedra' || i > 200) expect(q.olhar.x * Math.cos(rumo) + q.olhar.y * Math.sin(rumo), `${i}`).toBeLessThan(qual === 'pedra' ? -0.95 : -0.9);
        desliza += Math.min(...q.pes.map((v, k) => Math.hypot(v.x - antes.pes[k].x, v.z - antes.pes[k].z)));
        andou += Math.hypot(q.em.x - antes.em.x, q.em.z - antes.em.z);
      }
      antes = q;
    }
    expect(p.corpo.golpes.arrasta).toBe(true);
    // Devagar: de 0,6 a 1,7 m/s, e sempre há pata no chão (andando sem nada, a melhor desliza até 0,19 do passo).
    expect(andou / 2).toBeGreaterThan(0.6);
    expect(andou / 2).toBeLessThan(1.7);
    expect(desliza / andou).toBeLessThan(0.2);
    expect(Math.hypot(antes.puxada!.x - veio.x, antes.puxada!.z - veio.z)).toBeGreaterThan(1);
  });

  it.each(SEMENTES)('pela ponta, para qualquer rumo ele se vira de uma vez, sem ir e voltar, e o tronco vem; semente %i', (s) => {
    for (const graus of [60, 120, 145, 160, 180, -60, -120, -145, -160]) {
      const r = new Rng(s), { p } = morder(r, 'tronco', r.range(LEVA * 1.9, MAXIMO * 0.9), { relevo: 0, parte: [0.02, 0.06] }), { corpo } = p;
      for (let i = 0; i < 25; i++) p.quadro();
      expect(corpo.golpes.arrasta).toBe(true);
      // Contado do rumo em que o tronco sai reto atrás dele.
      const rumo = Math.atan2(-corpo.golpes.reboque!.y, -corpo.golpes.reboque!.x) + (graus * Math.PI) / 180, de = { ...corpo.golpes.puxada! };
      let girou = 0, ao = 0, era = corpo.olhar;
      for (let i = 0; i < 300; i++) {
        p.quadro(rumo);
        const d = Math.atan2(era.x * corpo.olhar.y - era.y * corpo.olhar.x, era.x * corpo.olhar.x + era.y * corpo.olhar.y);
        girou += Math.abs(d);
        ao += d;
        era = corpo.olhar;
      }
      expect(girou - Math.abs(ao), `${graus}: vai e volta (rad)`).toBeLessThan(0.15);
      expect(Math.hypot(corpo.golpes.puxada!.x - de.x, corpo.golpes.puxada!.z - de.z), `${graus}`).toBeGreaterThan(2.5);
    }
  });

  it.each(SEMENTES)('pego em qualquer parte, no fim ele está de costas para onde vai, também pelo caminho tocado; semente %i', (s) => {
    const girou = (era: { x: number; y: number }, e: { x: number; y: number }): number => Math.abs(Math.atan2(era.x * e.y - era.y * e.x, era.x * e.x + era.y * e.y));
    for (const graus of [120, 150, 180, -135]) for (const [parte, tocado] of [[[0.02, 0.06], true], [[0.2, 0.3], false]] as const) {
      const r = new Rng(s), { p } = morder(r, 'tronco', r.range(LEVA * 1.9, MAXIMO * 0.9), { relevo: 0, parte }), { corpo } = p, como = `${graus} ${parte[0]} ${tocado}`;
      for (let i = 0; i < 25; i++) p.quadro();
      if (!corpo.golpes.arrasta) continue;
      const rumo = Math.atan2(-corpo.golpes.reboque!.y, -corpo.golpes.reboque!.x) + (graus * Math.PI) / 180, de = { ...corpo.pos }, para = { x: Math.cos(rumo), y: Math.sin(rumo) };
      if (tocado) p.m.comandos.seguir([de, { x: de.x + para.x * 32 * 6, y: de.y + para.y * 32 * 6 }]);
      let volta = 0, era = corpo.olhar, n = 0;
      for (; n < 480 && (!tocado || corpo.emRota()); n++) { p.quadro(tocado ? null : rumo); volta += girou(era, corpo.olhar); era = corpo.olhar; }
      // O giro de uma vez só, com o que o caminho tocado corrige no fim.
      expect(volta, como).toBeLessThan(tocado ? 6 : 4.2);
      if (tocado) expect(Math.hypot(corpo.pos.x - de.x - para.x * 192, corpo.pos.y - de.y - para.y * 192) / 32, como).toBeLessThan(0.3);
      else expect(girou(corpo.olhar, { x: -para.x, y: -para.y }), como).toBeLessThan(0.1);
    }
  });
  it.each(SEMENTES)('com uma parede de troncos atrás, ele não fica andando parado; semente %i', (s) => {
    const agarrar = (parede: { x: number; z: number; raio: number; altura: number }[]) => { const r = new Rng(s), { p } = morder(r, 'tronco', r.range(LEVA * 1.9, MAXIMO * 0.9), { relevo: 0, parte: [0.02, 0.06], parede }); for (let i = 0; i < 25; i++) p.quadro(); return p; };
    const livre = agarrar([]), o = livre.corpo.olhar, em = livre.aqui(), parede = Array.from({ length: 9 }, (_, k) => ({ x: em.x - o.x * 1.2 - o.y * (k - 4) * 0.5, z: em.z - o.y * 1.2 + o.x * (k - 4) * 0.5, raio: 0.3, altura: 8 }));
    for (const graus of [140, 150, 180, -140, -150]) {
      const { corpo, quadro } = agarrar(parede);
      if (!corpo.golpes.arrasta) continue;
      const rumo = Math.atan2(-corpo.golpes.reboque!.y, -corpo.golpes.reboque!.x) + (graus * Math.PI) / 180;
      let parado = 0, era = { ...corpo.pos };
      for (let i = 0; i < 400 && corpo.golpes.preso; i++) {
        quadro(rumo);
        parado = Math.hypot(corpo.pos.x - era.x, corpo.pos.y - era.y) < 0.02 ? parado + 1 : 0;
        era = { ...corpo.pos };
        expect(parado, `${graus}`).toBeLessThan(90);
      }
    }
  });

  it.each([17, 23, 29, 41, 52, 61, 73, 88])('com a parede perto, não treme, e ao longo dela não solta; semente %i', (s) => {
    const agarrar = (parede: { x: number; z: number; raio: number; altura: number }[]) => { const r = new Rng(s), { p } = morder(r, 'tronco', r.range(LEVA * 1.9, MAXIMO * 0.9), { relevo: 0, parte: [0.02, 0.06], parede }); for (let i = 0; i < 25; i++) p.quadro(); return p; };
    const livre = agarrar([]), o = livre.corpo.olhar, em = livre.aqui();
    for (const longe of [1, 1.5]) {
      const parede = Array.from({ length: 11 }, (_, k) => ({ x: em.x - o.x * longe - o.y * (k - 5) * 0.5, z: em.z - o.y * longe + o.x * (k - 5) * 0.5, raio: 0.3, altura: 8 }));
      for (const graus of [110, 150, 180, -130, -110]) {
        const { corpo, quadro } = agarrar(parede), como = `${longe} ${graus}`;
        if (!corpo.golpes.arrasta) continue;
        const rumo = Math.atan2(-corpo.golpes.reboque!.y, -corpo.golpes.reboque!.x) + (graus * Math.PI) / 180;
        let era = corpo.olhar, sinal = 0, trocas = 0;
        for (let i = 0; i < 480 && corpo.golpes.preso; i++) {
          quadro(rumo);
          const g = Math.atan2(era.x * corpo.olhar.y - era.y * corpo.olhar.x, era.x * corpo.olhar.x + era.y * corpo.olhar.y);
          if (Math.abs(g) > 0.003) { if (sinal && Math.sign(g) !== sinal) trocas++; sinal = Math.sign(g); }
          era = corpo.olhar;
        }
        expect(trocas, `${como}: vai e vem`).toBeLessThan(20);
        if (graus === 180) expect(!!corpo.golpes.preso, `${como}: soltou`).toBe(true);
      }
    }
  });

  it.each([23, 41, 61, 73])('pelo caminho que faz a volta, ele chega ao fim, sem ir e voltar; semente %i', (s) => {
    for (const graus of [120, 150, 180]) {
      const r = new Rng(s), { p } = morder(r, 'tronco', r.range(LEVA * 1.9, MAXIMO * 0.9), { relevo: 0, parte: [0.02, 0.06] }), { corpo } = p;
      for (let i = 0; i < 25; i++) p.quadro();
      expect(corpo.golpes.arrasta).toBe(true);
      const atras = (): number => Math.atan2(-corpo.golpes.reboque!.y, -corpo.golpes.reboque!.x);
      for (let i = 0; i < 30; i++) p.quadro(atras());
      const g = atras() + (graus * Math.PI) / 180, de = { ...corpo.pos }, u = [[0, 0], [3, 0], [3.7, 0.4], [4, 1], [3.7, 1.6], [3, 2], [0, 2]].map(([a, b]) => ({ x: de.x + 32 * (a * Math.cos(g) - b * Math.sin(g)), y: de.y + 32 * (a * Math.sin(g) + b * Math.cos(g)) }));
      p.m.comandos.seguir(u);
      let era = corpo.olhar, sinal = 0, trocas = 0;
      for (let i = 0; i < 1500 && corpo.emRota(); i++) {
        p.quadro(null);
        const d = Math.atan2(era.x * corpo.olhar.y - era.y * corpo.olhar.x, era.x * corpo.olhar.x + era.y * corpo.olhar.y);
        if (Math.abs(d) > 0.003) { if (sinal && Math.sign(d) !== sinal) trocas++; sinal = Math.sign(d); }
        era = corpo.olhar;
      }
      expect(!!corpo.golpes.preso, `${graus}`).toBe(true);
      expect(trocas, `${graus}: vai e vem`).toBeLessThan(12);
      expect(Math.hypot(corpo.pos.x - u[6].x, corpo.pos.y - u[6].y) / 32, `${graus}: falta (m)`).toBeLessThan(0.35);
    }
  });

  it('pela ponta, arrasta o que pelo meio só puxaria: ela sobe com a boca, sem salto nem vão', () => {
    let pelaPonta = 0;
    for (let s = 1; s <= 14; s++) {
      const r = new Rng(s), { p } = morder(r, 'tronco', MAXIMO * r.range(1.3, 1.5), { relevo: 0, parte: [0.01, 0.05] });
      // De onde ele veio, o ponto mais perto pode ser o meio.
      if (!p.corpo.golpes.arrasta) continue;
      const rumo = r.range(0, 6.28), de = p.corpo.golpes.puxada!.y;
      let antes: { x: number; y: number; z: number } = { ...p.corpo.golpes.puxada! }, subiu = 0;
      for (let i = 0; i < 180 && p.corpo.golpes.preso; i++) {
        const q = p.quadro(i < 60 ? undefined : rumo);
        expect(naPega(q), `${s}:${i}`).toBeLessThan(0.02);
        if (q.puxada) { expect(Math.hypot(q.puxada.x - antes.x, q.puxada.y - antes.y, q.puxada.z - antes.z), `${s}:${i}`).toBeLessThan(0.06); antes = { ...q.puxada }; }
        if (i < 60) subiu = antes.y - de;
      }
      expect(subiu, `${s}`).toBeGreaterThan(0.1);
      pelaPonta++;
    }
    expect(pelaPonta).toBeGreaterThan(3);
  });

  it.each(SEMENTES)('o tronco não gira sozinho na boca, e a ponta dele varre devagar; semente %i', (s) => {
    const r = new Rng(s), { p } = morder(r, 'tronco', r.range(...DE_ARRASTAR.tronco)), grupo = p.palco.children[0], rumo = r.range(0, 6.28);
    const giro = (): THREE.Quaternion => grupo.getWorldQuaternion(new THREE.Quaternion());
    for (let i = 0; i < 60; i++) p.quadro();
    const parado = giro();
    for (let i = 0; i < 60; i++) p.quadro();
    expect(giro().angleTo(parado)).toBeLessThan(0.05);
    let antes = giro();
    for (let i = 0; i < 200 && p.corpo.golpes.preso; i++) {
      p.quadro(rumo);
      const q = giro();
      expect(q.angleTo(antes), `${i}`).toBeLessThan(0.04);
      antes = q;
    }
  });

  it.each(SEMENTES)('com uma árvore logo atrás, ele insiste, larga e sai dali, para qualquer lado; semente %i', (s) => {
    const r = new Rng(s);
    for (const qual of ['pedra', 'tronco'] as const) {
      const kg = r.range(...DE_ARRASTAR[qual]), rumo = r.range(0, 6.28), q = { x: ALI.x - Math.cos(rumo) * 2.2, z: ALI.z - Math.sin(rumo) * 2.2 };
      const p = criarPalcoDoLobo(flora, lobo, { ...(qual === 'pedra' ? { soltas: [pedraDe(r, kg, ALI)] } : { troncos: [troncoDe(r, kg, ALI)] }), rumo, arvores: [{ ...q, raio: 0.2, altura: 8 }], de: { x: ALI.x - Math.cos(rumo) * 1.1, z: ALI.z - Math.sin(rumo) * 1.1 } });
      for (let i = 0; i < 20; i++) p.quadro();
      p.corpo.golpear(ALI);
      for (let i = 0; i < 150 && !p.corpo.golpes.preso; i++) p.quadro();
      for (let i = 0; i < 180; i++) p.quadro(rumo + Math.PI);
      const de = p.quadro(rumo + Math.PI).em, lado = rumo + Math.PI + (r.next() < 0.5 ? 1.6 : -1.6);
      let longe = 0;
      // De um lado pode estar o que ele largou, e do outro a árvore: nos outros rumos das teclas, não.
      for (const para of [lado, lado + Math.PI, lado - 0.8, lado + 0.8, lado + Math.PI - 0.8, lado + Math.PI + 0.8]) for (let i = 0; i < 150; i++) { const { em } = p.quadro(para); longe = Math.max(longe, Math.hypot(em.x - de.x, em.z - de.z)); }
      expect(longe, qual).toBeGreaterThan(0.8);
    }
  });

  it.each(SEMENTES)('posto noutro lugar, olha para onde o puseram; semente %i', (s) => {
    const r = new Rng(s), { p } = morder(r, 'pedra', r.range(LEVA + 5, MAXIMO - 5)), para = r.range(0, 6.28);
    for (let i = 0; i < 60; i++) p.quadro(para + 2);
    p.parar();
    for (let i = 0; i < 30; i++) p.quadro();
    expect(p.corpo.golpes.arrasta).toBe(true);
    p.corpo.porEm({ x: 320, y: 320 });
    p.corpo.olhar = { x: Math.cos(para), y: Math.sin(para) };
    const { olhar } = p.quadro();
    expect(olhar.x * Math.cos(para) + olhar.y * Math.sin(para)).toBeGreaterThan(0.99);
  });

  it.each(SEMENTES)('encurralado entre árvores, ele larga e segue: nunca fica preso ao que arrasta; semente %i', (s) => {
    const r = new Rng(s), { p, em } = morder(r, 'tronco', r.range(...DE_ARRASTAR.tronco), { arvores: 7 });
    for (let k = 0; k < 6; k++) {
      const rumo = r.range(0, 6.28), de = p.quadro(rumo).em;
      let andou = 0, antes = de;
      for (let i = 0; i < 150; i++) {
        const q = p.quadro(rumo).em;
        andou += Math.hypot(q.x - antes.x, q.z - antes.z);
        antes = q;
      }
      // Ou anda com ele, ou já o largou.
      expect(andou > 0.25 || !p.corpo.golpes.preso, `${k}`).toBe(true);
    }
    p.corpo.golpes.largar();
    for (let i = 0; i < 40; i++) p.quadro();
    // E nada ficou dentro de árvore nenhuma.
    for (const c of p.cena.colisoresCorpo()) for (const a of em) {
      const ux = c.bx - c.ax, uz = c.bz - c.az, t = Math.max(0, Math.min(1, ((a.x - c.ax) * ux + (a.z - c.az) * uz) / (ux * ux + uz * uz || 1)));
      if (c.tipo === 'tronco') expect(Math.hypot(c.ax + ux * t - a.x, c.az + uz * t - a.z)).toBeGreaterThan(c.raio + 0.1);
    }
  });
});

describe('o que ele ergue e o que não sai do lugar', () => {
  it.each(SEMENTES)('na pedra larga, ele morde a quina: a cabeça não entra nela; semente %i', (s) => {
    const r = new Rng(s), cima = new THREE.Raycaster(undefined, undefined, 0, 5);
    for (const kg of [60, 180, 400, 750]) {
      const { p } = morder(r, 'pedra', kg, { relevo: 0 });
      let presa = 0;
      for (let i = 0; i < 90; i++) {
        const q = p.quadro();
        if (!q.puxada || q.puxada.firme < 0.99) continue;
        presa++;
        // Nem no pé dela, e nada da pedra por cima da base da cabeça.
        cima.set(q.testa.clone().setY(q.testa.y + 5), new THREE.Vector3(0, -1, 0));
        p.palco.updateMatrixWorld(true);
        const em = cima.intersectObjects(p.palco.children, true)[0], { min, max } = new THREE.Box3().setFromObject(p.palco, true);
        expect(q.puxada.y, `${kg} ${i}`).toBeGreaterThan(Math.max(min.y, 0) + (max.y - Math.max(min.y, 0)) / 4);
        expect(em ? em.point.y - q.testa.y : 0, `${kg} ${i}`).toBeLessThan(0.02);
      }
      if (kg < MAXIMO) expect(presa).toBeGreaterThan(20);
    }
  });
  it.each(SEMENTES)('a pedra pequena sai do chão com a boca, sem salto, vai com ele e fica onde ele a solta; semente %i', (s) => {
    const r = new Rng(s), { p, chao } = morder(r, 'pedra', r.range(5, LEVA - 2));
    const { golpes } = p.corpo, rumo = r.range(0, 6.28), grupo = p.palco.children[0], antes = grupo.position.clone();
    expect([golpes.arrasta, golpes.preso?.tipo]).toEqual([false, 'pedra']);
    for (let i = 0; i < 180; i++) {
      p.quadro(i > 40 ? rumo : null);
      expect(grupo.position.distanceTo(antes), `${i}`).toBeLessThan(0.2);
      antes.copy(grupo.position);
    }
    const levou = p.aqui();
    p.corpo.golpear(null);
    p.parar();
    for (let i = 0; i < 90; i++) p.quadro();
    const [c] = p.cena.colisoresCorpo();
    expect(Math.hypot(levou.x - ALI.x, levou.z - ALI.z)).toBeGreaterThan(2);
    expect(Math.hypot((c.ax + c.bx) / 2 - levou.x, (c.az + c.bz) / 2 - levou.z)).toBeLessThan(2.5);
    expect(new THREE.Box3().setFromObject(grupo, true).min.y).toBeGreaterThan(Math.min(chao(c.ax, c.az), chao(c.bx, c.bz)) - 0.1);
  });
  it.each(SEMENTES.flatMap((s) => [[s, 30.9], [s + 12, 30.9], [s, 31.3]]))('diante do paredão, a pedra na boca não sobe para o alto dele; semente %i, até %f', (s, ate) => {
    const r = new Rng(s), chao = (x: number): number => (x > 32 ? 3 : 0), p = criarPalcoDoLobo(flora, lobo, { soltas: [pedraDe(r, r.range(10, LEVA - 2), ALI)], chao, rumo: 0, de: { x: ALI.x - 1, z: ALI.z } });
    for (let i = 0; i < 20; i++) p.quadro();
    p.corpo.golpear(ALI);
    for (let i = 0; i < 150 && !p.corpo.golpes.preso; i++) p.quadro();
    for (let i = 0; i < 200 && p.aqui().x < ate; i++) p.quadro(0);
    p.parar();
    for (let i = 0; i < 20; i++) p.quadro();
    expect(p.corpo.golpes.preso).not.toBeNull();
    const grupo = p.palco.children[0], alto = (): number => new THREE.Box3().setFromObject(grupo, true).max.y;
    expect(alto(), `parou em ${p.aqui().x}`).toBeLessThan(1.6);
    p.corpo.golpear(null);
    for (let i = 0; i < 90; i++) p.quadro();
    expect(alto()).toBeLessThan(1);
  });
  it.each(SEMENTES)('largada na ladeira que se anda, a pedra não salta de lado; semente %i', (s) => {
    for (const graus of [40, 50, 60]) for (const kg of [15, 60, 110]) {
      const r = new Rng(s), sobe = Math.tan((graus * Math.PI) / 180), chao = (x: number): number => (x - ALI.x) * sobe, p = criarPalcoDoLobo(flora, lobo, { soltas: [pedraDe(r, kg, ALI)], chao, rumo: 0, de: { x: ALI.x - 1, z: ALI.z } });
      for (let i = 0; i < 20; i++) p.quadro();
      p.corpo.golpear(ALI);
      for (let i = 0; i < 200 && !p.corpo.golpes.preso; i++) p.quadro();
      if (!p.corpo.golpes.preso) continue;
      for (let i = 0; i < 20; i++) p.quadro();
      const grupo = p.palco.children[0], onde = (): THREE.Vector3 => new THREE.Box3().setFromObject(grupo, true).getCenter(new THREE.Vector3()), de = onde();
      p.corpo.golpear(null);
      p.quadro();
      expect(Math.hypot(onde().x - de.x, onde().z - de.z), `${graus} graus, ${kg} kg`).toBeLessThan(0.05);
    }
  });
  it.each(SEMENTES)('pula com a pedrinha, e ela não sai da boca; semente %i', (s) => {
    const { p } = morder(new Rng(s), 'pedra', LIVRE * 0.95), caixa = new THREE.Box3();
    for (let i = 0; i < 40; i++) p.quadro(0);
    p.corpo.comandar({ acao: 'pular' } as never, p.mundo, []);
    let alto = 0;
    for (let i = 0; i < 90; i++) {
      const { boca } = p.quadro(0);
      alto = Math.max(alto, p.corpo.z / 32);
      expect(caixa.setFromObject(p.palco.children[0], true).distanceToPoint(boca), `${i}`).toBeLessThan(0.15);
    }
    expect(alto).toBeGreaterThan(0.5);
  });
  it.each(SEMENTES)('acima do dobro do peso dele, puxa e nada vem; semente %i', (s) => {
    const r = new Rng(s);
    for (const qual of ['pedra', 'tronco'] as const) {
      const { p } = morder(r, qual, MAXIMO * r.range(1.7, 3)), antes = JSON.stringify(p.cena.colisoresCorpo().map(({ ax, az }) => [ax, az]));
      for (let i = 0; i < 120; i++) p.quadro(0);
      expect([p.corpo.golpes.preso, p.eventos.includes('golpe:pesado'), JSON.stringify(p.cena.colisoresCorpo().map(({ ax, az }) => [ax, az]))], qual).toEqual([null, true, antes]);
    }
  });
});
