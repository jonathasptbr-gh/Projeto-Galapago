import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  DEFS_MICRO, LAMA_SAPO_FOLGA, Microfauna, lamaDoSapo, margemAberta, sapoNaLama, type ContextoMicro, type MundoMicro,
} from '../src/sim/microfauna';
import {
  AVES, COMPRIMENTO_MALHA, ONDA_MICRO, PISO_LEITURA, aveDe, criarMicrofaunaView, geometriaDasFormas,
  grupoDeAves, poseDoPassaro, tamanhoDeLeitura, type MundoMicroView,
} from '../src/microfauna_view';
import { facesDoIcosaedro } from '../src/bichos_forma';
import { TRIANGULOS_DESENHO } from './triangulos_bichos';

/**
 * B51b: um lago de mentira — água visível para x ≥ 21 (`borda` = x − 21),
 * seco para x < 20; a margem ABERTA (sem grama) é a faixa 17 ≤ x < 20,
 * só para z ≥ 0; o resto do seco é tapete. Sem junco.
 */
const mundo: MundoMicro = {
  prof: (x) => (x < 20 ? 0 : x < 40 ? 0.25 : 2),
  borda: (x) => (x < 15 ? -Infinity : x - 21),
  bioma: () => 'planicie',
  junco: () => null,
  lama: (x, z) => (x >= 17 && x < 20 && z >= 0 ? 0.9 : 0),
};
const ctx: ContextoMicro = { estacao: 0, noite: false, dias: 0, come: () => true, comFome: true };

describe('o corpo mínimo do bicho miúdo', () => {
  it('fecha uma casca de raio 1: 20 faces viradas para fora, e cada aresta é de duas', () => {
    const faces = facesDoIcosaedro();
    expect(faces).toHaveLength(20);
    const nome = (p: readonly number[]): string => p.map((n) => (Math.round(n * 1e4) / 1e4 + 0).toString()).join(' ');
    const arestas = new Map<string, number>();
    for (const f of faces) {
      const [a, b, c] = f.map((p) => new THREE.Vector3(...p));
      for (const p of [a, b, c]) expect(p.length()).toBeCloseTo(1, 5);
      expect(b.clone().sub(a).cross(c.clone().sub(a)).dot(a)).toBeGreaterThan(0);
      for (const [i, j] of [[0, 1], [1, 2], [2, 0]]) {
        const k = [nome(f[i]), nome(f[j])].sort().join('|');
        arestas.set(k, (arestas.get(k) ?? 0) + 1);
      }
    }
    expect([...arestas.values()]).toEqual(Array(30).fill(2));
  });
});

describe('B51b — o sapo na margem aberta', () => {
  it('margem aberta: chão sem grama no ponto e em volta (folga); na borda do tapete, não', () => {
    expect(margemAberta(mundo, 18.5, 5)).toBe(true);
    expect(margemAberta(mundo, 17 + LAMA_SAPO_FOLGA / 2, 5)).toBe(false);
    expect(margemAberta(mundo, 18.5, LAMA_SAPO_FOLGA / 2)).toBe(false);
    expect(margemAberta(mundo, 18.5, -5)).toBe(false);
    const { lama: _l, ...semLama } = mundo;
    expect(margemAberta(semLama, 18.5, 5)).toBe(false);
  });

  it('o lugar do sapo é a margem aberta mais perto, com o refúgio na água visível', () => {
    const l = lamaDoSapo(mundo, 18, 6)!;
    expect(l).not.toBeNull();
    expect(margemAberta(mundo, l.x, l.z)).toBe(true);
    expect(mundo.borda!(l.refX, l.refZ)).toBeGreaterThanOrEqual(0.3);
    expect(Math.hypot(l.refX - l.x, l.refZ - l.z)).toBeLessThanOrEqual(3 + 1e-9);
    // Longe da faixa aberta (só tapete em 4 m), nenhum.
    expect(lamaDoSapo(mundo, 18, -10)).toBeNull();
  });

  it('no anel, todo sapo da margem fica na margem aberta e foge para a água', () => {
    const mf = new Microfauna(42);
    let n = 0;
    for (let z = 5; z <= 400; z += 15) {
      mf.refazer(18, z, mundo, ctx);
      for (const b of mf.bichos.values()) {
        if (b.esp !== 'sapo') continue;
        n++;
        // (quem chega à vista nasce no refúgio e sai para este lugar)
        expect(margemAberta(mundo, b.casaX, b.casaZ)).toBe(true);
        expect(mundo.borda!(b.refX, b.refZ)).toBeGreaterThanOrEqual(0.3);
      }
    }
    expect(n).toBeGreaterThan(3);
  });

  it('LEVAR AO SAPO NA LAMA: ela fica no seco, a ~3 m, do lado oposto à água', () => {
    const mf = new Microfauna(7);
    const r = sapoNaLama(mf, 10, 60, mundo, ctx)!;
    expect(r).not.toBeNull();
    expect(margemAberta(mundo, r.sapo.x, r.sapo.z)).toBe(true);
    expect(mundo.prof(r.lobo.x, r.lobo.z)).toBe(0);
    expect(Math.hypot(r.lobo.x - r.sapo.x, r.lobo.z - r.sapo.z)).toBeCloseTo(3.2, 5);
    expect(r.lobo.x).toBeLessThan(r.sapo.x);
  });
});

describe('B51b/R18d — tamanho real com piso de leitura', () => {
  it('o real ou o piso, o maior (R18d: o piso não depende mais da câmera)', () => {
    expect(tamanhoDeLeitura(0.11, PISO_LEITURA.sapo)).toBeCloseTo(PISO_LEITURA.sapo, 9);
    expect(tamanhoDeLeitura(0.6, PISO_LEITURA.sapo)).toBe(0.6);
  });
});

describe('R18b — o pássaro com forma', () => {
  it('2 ou 3 espécies por bioma, 12–25 cm, ventre mais claro que a asa', () => {
    const lum = (hex: number): number => new THREE.Color(hex).getHSL({ h: 0, s: 0, l: 0 }).l;
    for (const g of Object.values(AVES)) {
      expect(g.length).toBeGreaterThanOrEqual(2);
      expect(g.length).toBeLessThanOrEqual(3);
      for (const a of g) {
        expect(a.tam).toBeGreaterThanOrEqual(0.12);
        expect(a.tam).toBeLessThanOrEqual(0.25);
        expect(lum(a.ventre)).toBeGreaterThan(lum(a.asa));
      }
    }
    expect(grupoDeAves('floresta')).toBe('mata');
    expect(grupoDeAves('pantano')).toBe('beira');
    expect(grupoDeAves('planicie')).toBe('campo');
    const nomes = new Set<string>();
    for (let f = 0; f < 1; f += 0.01) nomes.add(aveDe('floresta', f).nome);
    expect(nomes.size).toBe(AVES.mata.length);
  });

  it('em voo as asas abrem e batem; descendo, planam; pousado, fecham, a cabeça vira e, no chão, bica', () => {
    const batidas = new Set<number>();
    for (let t = 0; t < 1; t += 0.01) {
      const p = poseDoPassaro(t, 0.3, true, 1, false);
      expect(p.asa).toBe(1);
      batidas.add(Math.round(p.batida * 10));
    }
    expect(batidas.size).toBeGreaterThan(8);
    let viradas = new Set<number>(), bicadas = 0, bicadasCopa = 0;
    for (let t = 0; t < 30; t += 0.05) {
      const p = poseDoPassaro(t, 0.4, false, 0, true);
      expect(p.asa).toBe(0);
      viradas.add(Math.round(p.cabeca * 5));
      if (p.bica > 0.5) bicadas++;
      if (poseDoPassaro(t, 0.4, false, 0, false).bica > 0) bicadasCopa++;
    }
    expect(viradas.size).toBeGreaterThan(3);
    expect(bicadas).toBeGreaterThan(5);
    expect(bicadasCopa).toBe(0);
    // Descendo para pousar (livre, voo > 0): asa aberta, planando a maior parte do tempo.
    let planando = 0;
    for (let t = 0; t < 10; t += 0.05) if (Math.abs(poseDoPassaro(t, 0.2, false, 1, false).batida - 0.12) < 0.05) planando++;
    expect(planando).toBeGreaterThan(100);
    viradas = new Set();
  });

  it('uma malha só com os três desenhos, em poucos triângulos', () => {
    const g = geometriaDasFormas();
    const n = g.getAttribute('position').count / 3;
    expect(n).toBe(TRIANGULOS_DESENHO.ico + TRIANGULOS_DESENHO.passaro + TRIANGULOS_DESENHO.sapo + TRIANGULOS_DESENHO.rato);
    const parte = g.getAttribute('aParte');
    const pos = g.getAttribute('position');
    let xmin = Infinity, xmax = -Infinity;
    for (let i = 0; i < pos.count; i++) {
      const p = parte.getX(i);
      if (p >= 1 && p <= 4) {
        xmin = Math.min(xmin, pos.getX(i));
        xmax = Math.max(xmax, pos.getX(i));
      }
    }
    // O comprimento do pássaro (bico à cauda) é o da escala real.
    expect(xmax - xmin).toBeCloseTo(COMPRIMENTO_MALHA.passaro, 2);
  });
});

describe('o relevo que muda (cratera, aterro)', () => {
  it('os bichos parados e os buracos dos ratos descem com o chão', () => {
    const longe = { x: 0, z: 0, movendo: false, correndo: false, noAr: false, nadando: false, escondida: true };
    let ratos = 0;
    for (const s of [42, 7, 3]) {
      /** Meio segundo com o chão em `antes` e meio com ele em `depois` (o pássaro desce a 8 m/s); a altura de cada desenho no fim. */
      const correr = (antes: number, depois: number): { formas: number[]; buracos: number[] } => {
        let chao = antes;
        const m: MundoMicroView = { ...mundo, prof: () => 0, borda: () => -Infinity, altura: () => chao };
        const cena = new THREE.Scene();
        const v = criarMicrofaunaView(cena, s);
        v.sim.refazer(0, 0, m, ctx);
        for (let q = 0; q < 30; q++) v.quadro(1 / 60, longe, ctx, m, null);
        chao = depois;
        v.chaoMudou();
        for (let q = 0; q < 30; q++) v.quadro(1 / 60, longe, ctx, m, null);
        const alturas = (nome: string): number[] => {
          const malha = cena.getObjectByName(nome) as THREE.InstancedMesh;
          return Array.from({ length: malha.count }, (_, i) => malha.instanceMatrix.array[i * 16 + 13]);
        };
        return { formas: alturas('microfauna-formas'), buracos: alturas('microfauna-buracos') };
      };
      const mudou = correr(0, -1.5), sempre = correr(-1.5, -1.5);
      expect(mudou.formas.length).toBeGreaterThan(0);
      ratos += mudou.buracos.length;
      expect(mudou.formas.length).toBe(sempre.formas.length);
      expect(mudou.buracos.length).toBe(sempre.buracos.length);
      mudou.formas.forEach((y, i) => expect(y).toBeCloseTo(sempre.formas[i], 4));
      mudou.buracos.forEach((y, i) => expect(y).toBeCloseTo(sempre.buracos[i], 4));
    }
    expect(ratos).toBeGreaterThan(0);
  });

  it('o main avisa a microfauna na edição do relevo e, havendo edição no mundo, na troca de janela', () => {
    const main = readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8');
    const editar = main.slice(main.indexOf('function editarRelevo('), main.indexOf('function criarCoordenador('));
    expect(editar).toMatch(/\n  microfauna\?\.chaoMudou\(\);/);
    const coordenador = main.slice(main.indexOf('function criarCoordenador('));
    expect(coordenador).toMatch(/if \(edicoesRelevo\.length\) microfauna\?\.chaoMudou\(\);/);
  });
});

describe('B51b — o anel vira onda da água (ondulação ANTIGA)', () => {
  it('a fuga do peixe solta uma onda isotrópica no relógio da água; ela some depois da vida do epicentro', () => {
    const m: MundoMicroView = { ...mundo, lama: undefined, altura: () => 0 };
    const v = criarMicrofaunaView(new THREE.Scene(), 42);
    const ctxV = { ...ctx };
    const parada = { x: 26, z: 0, movendo: false, correndo: false, noAr: false, nadando: false, escondida: false };
    v.sim.refazer(26, 0, m, ctxV);
    v.quadro(0.016, parada, ctxV, m, null);
    const peixe = [...v.sim.bichos.values()].find((b) => b.esp === 'peixe');
    expect(peixe).toBeDefined();
    // Ela anda até o peixe: ele foge e abre uma onda.
    const perto = { ...parada, x: peixe!.x + 1, z: peixe!.z, movendo: true };
    v.quadro(0.016, perto, ctxV, m, null);
    const ondas = v.ondas(100);
    expect(ondas.length).toBeGreaterThan(0);
    expect(ondas.length).toBeLessThanOrEqual(ONDA_MICRO.max);
    for (const o of ondas) {
      expect(o.tipo).toBe('acao');
      expect(o.dx).toBe(0);
      expect(o.t0).toBeLessThanOrEqual(100);
    }
    expect(ondas.some((o) => o.forca === ONDA_MICRO.fuga)).toBe(true);
    for (let k = 0; k < 300; k++) v.quadro(0.016, { ...parada, x: 0, z: 0 }, ctxV, m, null);
    expect(v.ondas(200).some((o) => o.forca === ONDA_MICRO.fuga)).toBe(false);
    expect(DEFS_MICRO.populacao.max).toBeGreaterThan(0);
  });
});
