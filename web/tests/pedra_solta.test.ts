/** A PEDRA SOLTA que sai do lugar (`sim/pedra_solta`, `sistemas/pedras`): o apoio no chão, arrastar ou rolar, onde para, e o que vai com ela. */
import * as THREE from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import type { Animal } from '../src/sim/animal';
import { medidasDe } from '../src/sim/animal';
import { pedrasNoChao, pesoDaPedra, type PedraDoPlano } from '../src/sim/pedra_solta';
import type { ItemFlora } from '../src/sim/flora_plano';
import { Rng } from '../src/sim/rng';
import { criarGolpes } from '../src/sistemas/golpes';
import type { FatosDoCorpo, Quadro } from '../src/sistemas/tipos';
import { criarFloraDeTeste, floraDoJogo } from './apoio/flora';
import { criarPalcoDaForca, type Arvore } from './apoio/forca';
import { DT } from './apoio/mesa';
import { pedraDe } from './apoio/solta';

const SEMENTES = [1, 2, 3, 5, 8, 13], [LEVE, PESADA] = medidasDe('bisao').empurra!.pedra_kg!, ALI = { x: 20, z: 20 };
let flora: ReturnType<typeof criarFloraDeTeste>;
beforeAll(() => { flora = criarFloraDeTeste(floraDoJogo()); });

type Chao = (x: number, z: number) => number;
/** Quem joga à esquerda da pedra, virado para ela. */
function palco(pedras: PedraDoPlano[], { chao = () => 0, agua, animal = 'bisao', longe = 1.5, arvores = [] }: { chao?: Chao; agua?: Chao; animal?: Animal; longe?: number; arvores?: Arvore[] } = {}) {
  const p = criarPalcoDaForca(flora, { soltas: pedras, chao, ...(agua ? { agua } : {}), animal, arvores, de: { x: ALI.x - longe, z: ALI.z } }), { jogo, corpo } = p;
  Object.assign(jogo.fauna, { alvos: () => {} });
  Object.assign(jogo.criatura, { sobra: () => 0, nado: () => 0.6, medidas: () => ({ meio_m: 0.5 }), ator: () => ({ adiante: () => 0.94 }) });
  const golpes = criarGolpes(jogo), v = new THREE.Vector3();
  /** A malha que se vê: o ponto mais baixo contra o chão dali, o meio e o giro. */
  const vista = (k = 0) => {
    const g = p.palco.children[k];
    if (!g) return null;
    g.updateMatrixWorld(true);
    let fura = Infinity, n = 0;
    const meio = new THREE.Vector3();
    g.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      const a = o.geometry.attributes.position;
      for (let i = 0; i < a.count; i++, n++) { v.fromBufferAttribute(a, i).applyMatrix4(o.matrixWorld); fura = Math.min(fura, v.y - chao(v.x, v.z)); meio.add(v); }
    });
    return { fura, meio: meio.divideScalar(n), giro: new THREE.Quaternion().setFromRotationMatrix(g.matrixWorld) };
  };
  const quadros = (s: number, rumo: number | null, corre = false, cada: () => void = () => {}): void => p.andar(s, rumo, corre, () => { golpes.passo({ dt: DT, tempo: 0 } as Quadro, { corpo, eventos: [] } as unknown as FatosDoCorpo); cada(); });
  return { ...p, vista, quadros };
}
const ondas = (r: Rng, alto: number): Chao => { const a = r.range(0, 6), b = r.range(0, 6); return (x, z) => alto * (Math.sin(x * 0.5 + a) + Math.cos(z * 0.45 + b)); };

describe('a pedra solta', () => {
  it('só a solta entra: a presa no chão e a encravada, não; e o dobro do tamanho pesa oito vezes', () => {
    const a = pedraDe(new Rng(1), 50, ALI), itens = [a, { ...a, malha: 'Rocha_0' }, { ...a, solta: true }] as unknown as ItemFlora[];
    expect(pedrasNoChao(itens).map(({ malha }) => malha)).toEqual([a.malha]);
    const g = { ...a, escala: [0.8, 0.8, 0.8] as [number, number, number] };
    expect(pesoDaPedra({ ...g, escala: [1.6, 1.6, 1.6] }) / pesoDaPedra(g)).toBeCloseTo(8, 5);
  });

  it.each(SEMENTES)('empurrada e jogada em chão ondulado, nunca o fura, não salta e acaba parada nas listas; semente %i', (s) => {
    const r = new Rng(s);
    for (const kg of [20, 120, 500, 1000]) for (const modo of ['anda', 'corre', 'cabeça'] as const) {
      const chao = ondas(r, r.range(0, 0.3)), pedra = pedraDe(r, kg, { ...ALI, y: chao(ALI.x, ALI.z) }), p = palco([pedra], { chao, longe: 1.4 }), onde = `${kg} ${modo}`;
      let antes: ReturnType<typeof p.vista> = null, nasceu = NaN;
      const ver = (): void => {
        const q = p.vista();
        if (!q) return;
        // Nasce meio enterrada, e só sai do chão: nunca entra mais.
        nasceu = Number.isNaN(nasceu) ? Math.min(q.fura, 0) : nasceu;
        expect(q.fura, onde).toBeGreaterThan(nasceu - 0.04);
        if (antes) {
          expect(q.meio.distanceTo(antes.meio), onde).toBeLessThan(teto);
          expect(Math.abs(q.meio.y - antes.meio.y), onde).toBeLessThan(0.1);
        }
        antes = q;
      };
      const teto = modo === 'corre' ? 0.17 : 0.13;
      if (modo === 'cabeça') { p.corpo.golpear(ALI); p.quadros(1, null, false, ver); } else p.quadros(1.2, 0, modo === 'corre', ver);
      p.parar();
      p.quadros(4, null, false, ver);
      const fim = p.vista()!, [c] = p.cena.colisoresCorpo();
      if (Math.hypot(fim.meio.x - ALI.x, fim.meio.z - ALI.z) > 1.5) expect(fim.fura, onde).toBeGreaterThan(-0.06);
      // Parada, volta a barrar ali, do tamanho que se vê.
      if (!c) continue;
      expect(Math.hypot((c.ax + c.bx) / 2 - fim.meio.x, (c.az + c.bz) / 2 - fim.meio.z), onde).toBeLessThan(0.25);
      expect([p.cena.colisoresCorpo().length, p.cena.pedras().length], onde).toEqual([1, 0]);
    }
  });

  it.each(SEMENTES)('a mais pesada vai menos longe, e a que passa da força dele não sai; semente %i', (s) => {
    const r = new Rng(s), ate = [60, 200, 700, PESADA * 0.95].map((kg) => {
      const p = palco([pedraDe(r, kg, ALI)]);
      p.corpo.golpear(ALI);
      p.quadros(4, null);
      return p.vista()!.meio.x - ALI.x;
    });
    // (entre duas parecidas, a forma conta)
    expect(Math.min(ate[0], ate[1]), ate.join(' ')).toBeGreaterThan(Math.max(ate[2], ate[3]));
    expect(ate[0]).toBeGreaterThan(2);
    expect(ate[3]).toBeGreaterThan(0.1);
    for (const kg of [LEVE * 0.8, PESADA * 1.1]) {
      const p = palco([pedraDe(r, kg, ALI)]);
      p.quadros(1.5, 0);
      expect(p.vista(), `${kg}`).toBeNull();
    }
  });

  it.each(SEMENTES)('andando, ele arrasta a achatada e rola a redonda; na descida ela vai mais longe do que na subida; semente %i', (s) => {
    const r = new Rng(s), tomba = (q: THREE.Quaternion): number => new THREE.Vector3(0, 1, 0).applyQuaternion(q).angleTo(new THREE.Vector3(0, 1, 0));
    const jogar = (pedra: PedraDoPlano, ladeira: number | null = null): { foi: number; virou: number } => {
      const p = palco([pedra], { chao: (x) => (x - ALI.x) * (ladeira ?? 0) });
      let virou = 0;
      if (ladeira !== null) p.corpo.golpear(ALI);
      p.quadros(2, ladeira === null ? 0 : null, false, () => { virou = Math.max(virou, tomba(p.vista()?.giro ?? new THREE.Quaternion())); });
      return { foi: p.vista()!.meio.x - ALI.x, virou };
    };
    let rolou = 0;
    const base = pedraDe(r, 150, ALI);
    for (let k = 0; k < 4; k++) {
      const pedra = pedraDe(r, 150, ALI), [a] = pedra.escala;
      expect(jogar({ ...pedra, escala: [a * 1.5, a * 0.45, a * 1.5] }).virou, `${k}`).toBeLessThan(0.3);
      rolou += Number(jogar({ ...pedra, escala: [a * 0.85, a * 1.4, a * 0.85] }).virou > 0.8);
    }
    // (a de beira larga, também alta, ainda pode só arrastar)
    expect(rolou).toBeGreaterThan(0);
    expect(jogar(base, -0.2).foi).toBeGreaterThan(jogar(base, 0.2).foi);
  });

  it.each(SEMENTES)('a testa encosta na face dela, e não na roda em volta; semente %i', (s) => {
    const r = new Rng(s), { encosta_m, meia_m } = medidasDe('bisao').empurra!, a = new THREE.Vector3(), b = new THREE.Vector3();
    for (const kg of [45, 280, 800]) {
      const p = palco([pedraDe(r, kg, { ...ALI, z: ALI.z + r.range(-0.1, 0.1) })]);
      p.quadros(2, 0);
      const x0 = p.corpo.pos.x / 32 + encosta_m - meia_m, z0 = p.corpo.pos.y / 32;
      let vao = Infinity;
      p.palco.children[0].traverse((o) => {
        if (!(o instanceof THREE.Mesh)) return;
        const { index, attributes: { position } } = o.geometry as THREE.BufferGeometry, n = index?.count ?? position.count, qual = (i: number): number => index?.getX(i) ?? i;
        for (let i = 0; i < n; i++) {
          a.fromBufferAttribute(position, qual(i)).applyMatrix4(o.matrixWorld);
          b.fromBufferAttribute(position, qual(i % 3 === 2 ? i - 2 : i + 1)).applyMatrix4(o.matrixWorld);
          for (let t = 0; t <= 1; t += 0.05) { const z = a.z + (b.z - a.z) * t - z0; if (Math.abs(z) < 0.8 * meia_m) vao = Math.min(vao, a.x + (b.x - a.x) * t - x0 - Math.sqrt(meia_m ** 2 - z * z)); }
        }
      });
      expect(Math.abs(vao), `${kg}`).toBeLessThan(0.03);
    }
  });
  it.each(SEMENTES)('fora do centro da testa, ela ainda vai reto com ele, da pequena à grande; semente %i', (s) => {
    const r = new Rng(s);
    for (const kg of [45, 280, 600]) for (const lado of [-0.15, 0.15]) {
      const p = palco([pedraDe(r, kg, { ...ALI, z: ALI.z + lado })]);
      p.quadros(3, 0);
      const { meio } = p.vista()!;
      expect(meio.x - ALI.x, `${kg} ${lado}`).toBeGreaterThan(2);
      expect(Math.abs(meio.z - ALI.z), `${kg} ${lado}`).toBeLessThan(0.5);
      expect(meio.x, `${kg} ${lado}`).toBeGreaterThan(p.corpo.pos.x / 32);
    }
  });

  it.each(SEMENTES)('na água ela afunda e fica no fundo; semente %i', (s) => {
    const r = new Rng(s), fundo: Chao = (x) => (x > ALI.x + 0.8 ? -1.2 : 0), p = palco([pedraDe(r, 60, ALI)], { chao: (x) => Math.max(-1.2, Math.min(0, -(x - ALI.x - 0.6) * 0.8)), agua: () => -0.2 });
    p.corpo.golpear(ALI);
    p.quadros(5, null);
    const q = p.vista()!;
    expect(q.meio.x).toBeGreaterThan(ALI.x + 2.3);
    expect(q.meio.y).toBeLessThan(-0.7);
    expect(q.fura).toBeGreaterThan(-0.06);
    expect(fundo(q.meio.x, 0)).toBe(-1.2);
  });

  it.each(SEMENTES)('não atravessa árvore, outra pedra, a beira da janela nem quem está no caminho; semente %i', (s) => {
    const r = new Rng(s), arv: Arvore = { x: ALI.x + r.range(1.5, 2.5), z: ALI.z + r.range(-0.15, 0.15), raio: 0.3, altura: 9 };
    const p = palco([pedraDe(r, 80, ALI)], { arvores: [arv] });
    p.corpo.golpear(ALI);
    p.quadros(3, null, false, () => { const q = p.vista(); if (q) expect(Math.hypot(q.meio.x - arv.x, q.meio.z - arv.z)).toBeGreaterThan(0.3); });
    // Uma contra a outra.
    const duas = palco([pedraDe(r, 80, ALI), pedraDe(r, 900, { x: ALI.x + 2, z: ALI.z })]);
    duas.corpo.golpear(ALI);
    duas.quadros(4, null);
    const [a, b] = duas.cena.colisoresCorpo();
    expect(Math.hypot((a.ax + a.bx - b.ax - b.bx) / 2, (a.az + a.bz - b.az - b.bz) / 2)).toBeGreaterThan(Math.max(a.raio, b.raio));
    // Ladeira abaixo, para quem a soltou: ela não passa por dentro dele.
    const volta = palco([pedraDe(r, 60, ALI)], { chao: (x) => (x - ALI.x) * 0.35 });
    volta.corpo.golpear(ALI);
    volta.quadros(5, null, false, () => { const q = volta.vista(), e = volta.aqui(); if (q) expect(Math.hypot(q.meio.x - e.x, q.meio.z - e.z)).toBeGreaterThan(0.2); });
    // Até a beira.
    const beira = palco([pedraDe(r, 60, ALI)], { chao: (x) => -(x - ALI.x) * 0.4 });
    beira.corpo.golpear(ALI);
    beira.quadros(14, null);
    expect(beira.vista()!.meio.x).toBeLessThan(59.6);
  });

  it.each(SEMENTES)('parada, nada mais muda; e o chão que muda debaixo dela a leva junto; semente %i', (s) => {
    const r = new Rng(s), p = palco([pedraDe(r, 60, ALI)]);
    p.corpo.golpear(ALI);
    p.quadros(4, null);
    const ja = p.trocas();
    p.quadros(2, null);
    expect(p.trocas()).toBe(ja);
    p.pedras.mudou.relevo();
    p.quadros(1, null);
    expect(p.cena.colisoresCorpo()).toHaveLength(1);
  });

  it('quem não tem força para ela não a move: a Anuaf, a cobra e a garça', () => {
    const r = new Rng(4);
    for (const animal of ['bola', 'cobra', 'garca'] as const) {
      const p = palco([pedraDe(r, 15, ALI), pedraDe(r, 300, { x: ALI.x, z: ALI.z + 1 })], { animal, longe: 2 });
      p.corpo.golpear(ALI);
      p.quadros(2, 0, true);
      expect([p.vista(), p.cena.pedras().length], animal).toEqual([null, 2]);
    }
  });
});
