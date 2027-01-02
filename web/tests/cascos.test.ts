/** OS CASCOS NO CHÃO: que chão guarda a marca, a fundura pelo peso e pelo chão, como elas somem e o capim que cede em volta. */
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import dados from '../../dados/cascos.json';
import { CascosView } from '../src/cascos_view';
import { GramaPisada } from '../src/grama_pisada';
import { medidasDe } from '../src/sim/animal';
import { LADO_CASCO, atlasDoCasco } from '../src/sim/casco_relevo';
import { Rng } from '../src/sim/rng';
import { Cascos, chaoDoCasco, fundoDoSulco, fundura, pisadasDe, type JeitoDePisar, type SobOCasco } from '../src/sim/cascos';

const { casco, kg } = medidasDe('bisao'), bisao = casco!, peso = kg!;
const sob = (m: Partial<SobOCasco>): SobOCasco => ({ lama: 0, laje: false, rocha: 0, solta: 0, areia: 0, capim: false, ...m });
const onde = { x: 0, y: 0, z: 0, rumo: 0, sobe: [0, 0] as const, cor: [0.3, 0.2, 0.1] as const };

describe('o chão que guarda a marca', () => {
  it('nenhum na pedra nem na rocha, com o que for por cima', () => {
    for (const por of [{}, { lama: 1 }, { solta: 1 }, { areia: 1 }, { capim: true }]) {
      expect(chaoDoCasco(sob({ laje: true, ...por }))).toBeNull();
      expect(chaoDoCasco(sob({ rocha: 1, ...por }))).toBeNull();
    }
  });
  it('mais fundo na lama que na terra, e mais na terra que no cascalho', () => {
    const f = (m: Partial<SobOCasco>): number => fundura(bisao, peso, chaoDoCasco(sob(m))!, 'corre').fundo;
    expect(f({ lama: 1 })).toBeGreaterThan(f({}));
    expect(f({})).toBeGreaterThan(f({ solta: 1 }));
  });
  it('leve andando, mais fundo correndo e mais ainda empurrando, e o mais pesado afunda mais', () => {
    const f = (jeito: JeitoDePisar, kg = peso): number => fundura(bisao, kg, 'terra', jeito).fundo;
    expect(f('anda')).toBeLessThan(f('corre'));
    expect(f('corre')).toBeLessThan(f('empurra'));
    expect(f('corre', peso * 2)).toBeGreaterThan(f('corre'));
  });
  it('só o bisão tem casco que marca', () => {
    expect(medidasDe('lobo').casco).toBeUndefined();
  });
});

describe('a vida da marca', () => {
  it('nunca passa do limite: sai a mais velha', () => {
    const c = new Cascos(4);
    for (let i = 0; i < 9; i++) c.marcar(bisao, peso, 'terra', 'corre', { ...onde, x: i });
    expect(c.lista.map((m) => m.x)).toEqual([5, 6, 7, 8]);
  });
  it('a de quem anda conta à parte: a caminhada longa não apaga as fundas, nem elas a apagam', () => {
    const c = new Cascos(), pisa = (jeito: JeitoDePisar, vezes: number): void => { for (let i = 0; i < vezes; i++) c.marcar(bisao, peso, 'terra', jeito, onde); }, leves = (): number => c.lista.filter((m) => m.leve).length;
    for (const jeito of ['corre', 'anda', 'empurra'] as const) pisa(jeito, 1000);
    expect([c.lista.length, leves()]).toEqual([c.max, dados.leves]);
    expect(c.max).toBe(dados.max + dados.leves);
  });
  it('a de quem anda some antes', () => {
    const c = new Cascos();
    c.marcar(bisao, peso, 'terra', 'anda', onde);
    c.marcar(bisao, peso, 'terra', 'corre', onde);
    while (c.lista.length > 1) c.passo(360, 0);
    expect(c.lista[0].leve).toBe(false);
  });
  it('cai à metade na hora dela, e some bem antes na chuva', () => {
    const horas = (chuva: number): number => {
      const c = new Cascos();
      c.marcar(bisao, peso, 'terra', 'corre', onde);
      let h = 0;
      while (c.lista.length && h < 999) { c.passo(360, chuva); h += 0.1; }
      return h;
    };
    const c = new Cascos();
    c.marcar(bisao, peso, 'terra', 'corre', onde);
    c.passo(dados.chao.terra.dura_h * 3600, 0);
    expect(c.lista[0].forca).toBeCloseTo(0.5, 5);
    expect(horas(1)).toBeLessThan(horas(0) / 5);
  });
});

describe('o sulco da pata travada', () => {
  const em = (x: number, z = 0) => ({ ...onde, x, z, cor: [x, 0.2, 0.1] as const });
  const desliza = (c: Cascos, ate: number, pata = 0, z = 0): void => { for (let x = 0; x <= ate + 1e-9; x += 0.1) c.deslizar(bisao, peso, pata, 'lama', 1, em(x, z)); };
  it('um só cresce de onde travou até onde está, mais fundo no começo', () => {
    const c = new Cascos();
    desliza(c, 0.9);
    expect(c.lista).toHaveLength(1);
    const m = c.lista[0];
    expect(m.longo).toBeCloseTo(0.9, 5);
    expect(m.x).toBeCloseTo(0.45, 5);
    expect(m.sulco).toMatchObject({ comeca: true, termina: true });
    expect(m.sulco!.fim).toBeLessThan(0.8);
    expect(fundoDoSulco(3)).toBeLessThan(fundoDoSulco(0));
  });
  it('comprido ou torto, continua em outro trecho, sem ponta na emenda', () => {
    const c = new Cascos();
    desliza(c, 2);
    c.deslizar(bisao, peso, 0, 'lama', 1, em(2.1, 0.4));
    const l = c.lista;
    expect(l.length).toBeGreaterThan(2);
    for (const [i, m] of l.entries()) {
      expect(m.longo).toBeLessThanOrEqual(dados.sulco.trecho_m + 1e-6);
      expect(m.sulco!.comeca).toBe(i === 0);
      expect(m.sulco!.termina).toBe(i === l.length - 1);
      if (i) expect(l[i - 1].sulco!.cor).toEqual(m.cor);
      if (i) expect(l[i - 1].x + (Math.cos(l[i - 1].rumo) * l[i - 1].longo) / 2).toBeCloseTo(m.x - (Math.cos(m.rumo) * m.longo) / 2, 5);
    }
  });
  it('fecha quando solta ou chega à pedra, e cada pata tem o seu', () => {
    const c = new Cascos();
    desliza(c, 0.5, 0);
    desliza(c, 0.5, 1);
    expect(c.lista).toHaveLength(2);
    c.soltar(0);
    c.deslizar(bisao, peso, 1, null, 1, em(0.6));
    for (const pata of [0, 1]) desliza(c, 0.3, pata, pata + 1);
    expect(c.lista.map((m) => +m.longo.toFixed(2))).toEqual([0.5, 0.5, 0.3, 0.3]);
  });
  it('na ladeira, ele se deita nela', () => {
    for (const rumo of [0, 0.7, 2.4, -1.9]) {
      const c = new Cascos(), sobe = [0.3, -0.2] as const;
      for (let d = 0; d < 1; d += 0.1) { const x = Math.cos(rumo) * d, z = Math.sin(rumo) * d; c.deslizar(bisao, peso, 0, 'lama', 1, { ...onde, x, z, y: sobe[0] * x + sobe[1] * z, sobe }); }
      expect(c.lista[0].sobe[0]).toBeCloseTo(sobe[0], 5);
      expect(c.lista[0].sobe[1]).toBeCloseTo(sobe[1], 5);
    }
  });
  it('derrapando no lugar, a pata torna ao mesmo sulco, que volta a ficar novo', () => {
    const c = new Cascos();
    for (let vez = 0; vez < 50; vez++) {
      const de = 0.06 * Math.sin(vez * 2.4);
      for (let x = 0; x <= 0.4; x += 0.05) c.deslizar(bisao, peso, 0, 'terra', 1, em(de - x, 0.04 * Math.cos(vez)));
      c.soltar(0);
      c.passo(600, 0);
    }
    expect(c.lista.length).toBeLessThanOrEqual(2);
    expect(c.lista[0].longo).toBeLessThan(0.6);
    expect(c.lista[0].forca).toBeGreaterThan(0.9);
    for (let x = 3; x <= 3.4; x += 0.05) c.deslizar(bisao, peso, 0, 'terra', 1, em(-x));
    expect(c.lista.at(-1)!.x).toBeCloseTo(-3.2, 1);
  });
  it.each([1, 7, 42, 314])('no lugar, também em arco, curto ou de um chão a outro, as marcas não empilham; semente %i', (semente) => {
    const r = new Rng(semente), arco = r.range(0.05, 0.14), divisa = r.range(0.1, 0.3);
    for (const [longo, curva, chaos] of [[0.4, arco, ['terra', 'terra']], [0.4, 0, ['terra', 'grama']], [0.4, arco, ['lama', 'terra']], [0.05, 0, ['terra', 'terra']]] as const) {
      const c = new Cascos(), golpe = (): void => {
        const fora = r.range(-0.04, 0.04);
        for (let t = 0; t <= 1.001; t += 0.1) c.deslizar(bisao, peso, 0, chaos[+(longo * t > divisa)], 1, em(longo * t + fora, curva * 4 * t * (1 - t) + fora / 2));
        c.soltar(0);
      };
      for (let k = 0; k < 20; k++) golpe();
      const n = c.lista.length;
      for (let k = 0; k < 200; k++) golpe();
      expect(n).toBeLessThan(10);
      expect(c.lista.length - n).toBeLessThan(4);
    }
  });
  it.each([false, true])('recuando além do começo, o que já riscou fica, e o de trás emenda nele; soltou antes: %s', (solta) => {
    const c = new Cascos();
    desliza(c, 0.8);
    if (solta) c.soltar(0);
    for (let x = 0.8; x > -0.45; x -= 0.05) c.deslizar(bisao, peso, 0, 'lama', 1, em(x));
    for (let x = -0.4; x < 0.8; x += 0.05) c.deslizar(bisao, peso, 0, 'lama', 1, em(x));
    expect(c.lista).toHaveLength(2);
    const [ida, volta] = c.lista;
    expect([ida.x - ida.longo / 2, ida.x + ida.longo / 2].map((v) => +v.toFixed(2))).toEqual([0, 0.8]);
    expect(volta.x + volta.longo / 2).toBeCloseTo(0, 5);
    expect(volta.longo).toBeGreaterThan(0.35);
    expect([ida.sulco!.comeca, volta.sulco!.comeca]).toEqual([false, false]);
    expect(volta.fundo).toBeCloseTo(ida.fundo, 4);
  });
  it('indo e recuando entre dois chãos sem soltar, cada um fica com o seu sulco, e eles não empilham', () => {
    const c = new Cascos(), vai = (de: number, ate: number): void => { const n = Math.round(Math.abs(ate - de) / 0.05); for (let i = 1; i <= n; i++) { const x = de + ((ate - de) * i) / n; c.deslizar(bisao, peso, 0, x < 0 ? 'grama' : 'lama', 1, em(x)); } };
    for (let k = 0; k < 30; k++) { vai(0, 0.8); vai(0.8, -0.45); vai(-0.45, 0); }
    expect(c.lista.length).toBeLessThan(4);
    for (const m of c.lista) expect(m.longo).toBeLessThan(0.9);
  });
  it('a pata que aparece longe abre outro, em vez de riscar o caminho todo', () => {
    const c = new Cascos();
    desliza(c, 0.5);
    c.deslizar(bisao, peso, 0, 'lama', 1, em(60));
    c.deslizar(bisao, peso, 0, 'lama', 1, em(60.3));
    expect(c.lista.map((m) => +m.longo.toFixed(2))).toEqual([0.5, 0.3]);
  });
  it('conta no mesmo limite dos buracos', () => {
    const c = new Cascos(3, 0);
    desliza(c, 30);
    expect(c.lista).toHaveLength(3);
  });
  it('o capim cede ao longo dele, e os lugares já abertos não mudam quando ele cresce', () => {
    const c = new Cascos();
    desliza(c, 0.5);
    const antes = pisadasDe(c.lista[0]);
    for (let x = 0.6; x < 1.1; x += 0.1) c.deslizar(bisao, peso, 0, 'lama', 1, em(x));
    const depois = pisadasDe(c.lista[0]);
    expect(depois.length).toBeGreaterThan(antes.length);
    antes.forEach((p, i) => { expect(depois[i].id).toBe(p.id); expect(depois[i].x).toBeCloseTo(p.x, 5); });
  });
});

describe('na tela', () => {
  it('o relevo do miolo do sulco emenda com o das pontas e com o dele mesmo', () => {
    const faz = atlasDoCasco();
    let r = faz.next();
    while (!r.done) r = faz.next();
    const { dados: px, largura } = r.value, alto = (k: number, i: number, j: number): number => px[((LADO_CASCO + j) * largura + k * LADO_CASCO + i) * 4], F = LADO_CASCO - 1;
    for (let j = 0; j < LADO_CASCO; j++) for (const k of [2, 3]) {
      // (a ponta é meia pata de um lado do meio dela, onde começa o miolo)
      expect(Math.abs(alto(k, 0, j) - alto(k, F, j))).toBeLessThan(12);
      for (const ponta of [0, 1]) expect(Math.abs(alto(ponta, LADO_CASCO / 2, j) - alto(k, 0, j))).toBeLessThan(26);
    }
  });
  it('o quadrado do sulco vai de uma ponta à outra com a pata inteira em volta, e só aparece com o relevo pronto', () => {
    const c = new Cascos(), v = new CascosView(new THREE.Group(), c.max, {} as never);
    for (let x = 0; x < 1.01; x += 0.1) c.deslizar(bisao, peso, 0, 'terra', 1, { ...onde, x: 5 + x });
    v.ver(c.lista, c.versao);
    expect(v.malha.visible).toBe(false);
    for (let n = 0; n < 2000 && !v.malha.visible; n++) v.ver(c.lista, c.versao);
    const g = (v.malha as THREE.Mesh).geometry as THREE.InstancedBufferGeometry, [x, , z] = g.getAttribute('aOnde').array, [meiaL] = g.getAttribute('aMede').array, lado = bisao.largo_m;
    expect(g.instanceCount).toBe(1);
    expect(x - meiaL).toBeCloseTo(5 - lado, 4);
    expect(x + meiaL).toBeCloseTo(6 + lado, 4);
    expect(z).toBeCloseTo(0, 5);
  });
});

describe('o capim em volta', () => {
  const lote = () => {
    const m = new THREE.InstancedMesh(new THREE.BufferGeometry(), new THREE.Material(), 3), t = new THREE.Matrix4();
    [0, 0.25, 2].forEach((x, i) => m.setMatrixAt(i, t.makeTranslation(x, 0, 0)));
    return { m, tamanho: (i: number): number => m.instanceMatrix.array[i * 16], malhas: [m] };
  };
  const marca = { id: 1, x: 0, z: 0, rumo: 0, longo: 0.11, largo: 0.1, forca: 1 };
  it('encolhe perto, não longe, e volta inteiro quando a marca sai', () => {
    const l = lote(), g = new GramaPisada();
    g.entra(l);
    g.ver([marca]);
    expect(l.tamanho(0)).toBeLessThan(0.1);
    expect(l.tamanho(1)).toBeGreaterThan(l.tamanho(0));
    expect(l.tamanho(1)).toBeLessThan(1);
    expect(l.tamanho(2)).toBe(1);
    g.ver([{ ...marca, forca: 0.3 }]);
    expect(l.tamanho(0)).toBeGreaterThan(0.4);
    g.ver([]);
    expect([0, 1, 2].map(l.tamanho)).toEqual([1, 1, 1]);
  });
  it('o fio arrancado com o torrão não volta', () => {
    const l = lote(), g = new GramaPisada();
    g.entra(l);
    g.ver([marca]);
    l.m.instanceMatrix.array.fill(0, 0, 12);
    g.ver([]);
    expect(l.tamanho(0)).toBe(0);
  });
  it('o pedaço de mundo que chega depois já vem pisado', () => {
    const l = lote(), g = new GramaPisada();
    g.ver([marca]);
    g.entra(l);
    expect(l.tamanho(0)).toBeLessThan(0.1);
  });
});
