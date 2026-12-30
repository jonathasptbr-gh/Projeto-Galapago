import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { DEFS_CENA, type ContextoCena } from '../src/sim/cenario_vivo';
import type { JogadorMicro } from '../src/sim/microfauna';
import { criarCenarioVivoView, type MundoCenaView } from '../src/cenario_vivo_view';
import { pixelsAtlasAsas, pixelsCartaoFlor } from '../src/malhas_cena';
import { geometriaRasteira } from '../src/rasteira_view';
import { geometriaFlor } from '../src/grama_view';

/**
 * R17 (operador, 2026-12-17, sobre a 0.1.122): a borboleta com a 2ª cor e o
 * desenho preto nas asas, a flor com miolo (cartão, não 3D) e a libélula
 * batendo as asas sem parar, agitada — sem chamada a mais.
 */

/** Seco até x = 5, raso de 5 a 30 (a libélula do botão nasce no raso a até 10 m), funda além. */
const mundo = (): MundoCenaView => ({
  prof: (x) => (x < 5 ? 0 : x < 30 ? 0.2 : 2),
  bioma: () => 'planicie',
  junco: () => null,
  tronco: () => null,
  altura: () => 0,
});
const jog = (o: Partial<JogadorMicro> = {}): JogadorMicro => ({
  x: 0, z: 0, movendo: false, correndo: false, noAr: false, escondida: false, ...o,
});
const dia: ContextoCena = { posicao: 0, noite: false };
const DT = DEFS_CENA.desenho.detalhe;

describe('R17 — texturas do desenho', () => {
  const n = DT.textura_px;
  /** [r, g, b, a] do pixel (x, y) de uma textura `largura` px de largura. */
  const em = (px: Uint8Array, largura: number, x: number, y: number): number[] => Array.from(px.subarray((y * largura + x) * 4, (y * largura + x) * 4 + 4));

  it('asa da borboleta: recortada, com a 2ª cor atrás e o preto na borda e na mancha', () => {
    const px = pixelsAtlasAsas(n);
    expect(px.length).toBe(2 * n * n * 4);
    let fora = 0, segunda = 0, tinta = 0, dentro = 0;
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        const [r, g, , a] = em(px, 2 * n, x, y);
        if (a < 128) { fora++; continue; }
        dentro++;
        if (r > 128) segunda++;
        if (g > 128) tinta++;
      }
    }
    // Cantos fora (a asa é redonda), a 2ª cor e a tinta são partes visíveis.
    expect(em(px, 2 * n, 0, 0)[3]).toBe(0);
    expect(em(px, 2 * n, n - 1, 0)[3]).toBe(0);
    expect(fora).toBeGreaterThan(n * n * 0.1);
    expect(segunda / dentro).toBeGreaterThan(0.15);
    expect(tinta / dentro).toBeGreaterThan(0.15);
    expect((segunda + tinta) / dentro).toBeLessThan(0.9);
    // Perto do corpo (v = 1, a raiz) a asa fica limpa de tinta.
    const raiz = em(px, 2 * n, Math.round(n * 0.55), n - 3);
    expect(raiz[3]).toBe(255);
    expect(raiz[1]).toBeLessThan(64);
  });

  it('asa da libélula: comprida e clara, com a manchinha escura só perto da ponta', () => {
    const px = pixelsAtlasAsas(n);
    const meio = em(px, 2 * n, n + n / 2, n / 2);
    expect(meio[3]).toBe(255);
    expect(meio[1]).toBe(0);
    let tintaPonta = 0, tintaRaiz = 0;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const [, g, , a] = em(px, 2 * n, n + x, y);
      if (a < 128 || g < 160) continue;
      if (y < n * 0.3) tintaPonta++; else tintaRaiz++;
    }
    expect(tintaPonta).toBeGreaterThan(0);
    expect(tintaRaiz).toBe(0);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) expect(em(px, 2 * n, n + x, y)[0]).toBe(0);
  });

  it('cartão da flor: miolo no meio, pétalas em volta e cantos recortados', () => {
    const px = pixelsCartaoFlor(n);
    const centro = em(px, n, n / 2, n / 2);
    expect(centro[0]).toBe(255);
    expect(centro[3]).toBe(255);
    expect(em(px, n, 0, 0)[3]).toBe(0);
    // Numa volta a 70 % do raio há pétala e vão (cinco pétalas).
    let petala = 0, vao = 0;
    for (let k = 0; k < 360; k++) {
      const a = (k * Math.PI) / 180;
      const x = Math.min(n - 1, Math.floor(n / 2 + Math.cos(a) * n * 0.4)), y = Math.min(n - 1, Math.floor(n / 2 + Math.sin(a) * n * 0.4));
      const [r, , , al] = em(px, n, x, y);
      if (al > 128) { petala++; expect(r).toBeLessThan(64); } else vao++;
    }
    expect(petala).toBeGreaterThan(150);
    expect(vao).toBeGreaterThan(40);
  });
});

describe('R17 — geometria e custo', () => {
  it('rasteira: roseta da folhagem (16), cartão (2) e caule (6) da flor numa malha só', () => {
    const g = geometriaRasteira(DT.cartao_flor);
    const parte = g.getAttribute('aParte');
    expect(g.getAttribute('position').count).toBe(72);
    const quantos = [0, 0, 0];
    for (let i = 0; i < parte.count; i++) quantos[parte.getX(i)]++;
    expect(quantos).toEqual([48, 6, 18]);
    // O cartão deitado no y = 0 da instância (o topo da flor), com uv 0–1.
    for (let i = 48; i < 54; i++) expect(g.getAttribute('position').getY(i)).toBeCloseTo(0, 9);
  });

  it('a folhagem rasteira é uma roseta de folhas soltas, vistas de cima, com o pé no chão', () => {
    const p = geometriaRasteira(DT.cartao_flor).getAttribute('position');
    const v = (i: number): THREE.Vector3 => new THREE.Vector3().fromBufferAttribute(p as THREE.BufferAttribute, i);
    let area = 0;
    for (let i = 0; i < 48; i += 3) {
      const n = v(i + 1).sub(v(i)).cross(v(i + 2).sub(v(i)));
      expect(n.y, `triângulo ${i / 3} de face para cima`).toBeGreaterThan(0);
      area += n.y / 2;
    }
    // De cima há vãos entre as folhas: não é um corpo fechado.
    expect(area).toBeLessThan(Math.PI * 0.6);
    for (let f = 0; f < 48; f += 6) expect(p.getY(f)).toBeCloseTo(-1, 9);
  });

  it('a roseta sai do chão, com capim em volta ou sem', () => {
    for (const crescer of [0, 0.4, 1]) {
      const cena = new THREE.Scene(), v = criarCenarioVivoView(cena, 9, undefined, { orcamentoMs: Infinity });
      const m = { ...mundo(), altura: () => 3, grama: () => crescer };
      v.sim.refazer(-100, 0, m, dia);
      v.quadro(0.016, jog({ x: -100 }), dia, m, []);
      const ras = cena.getObjectByName('cenario-rasteira') as THREE.InstancedMesh, tipo = ras.geometry.getAttribute('aRasteira');
      expect((ras.material as THREE.Material).side, 'o avesso da folha de pé aparece').toBe(THREE.DoubleSide);
      let folhagens = 0;
      for (let i = 0; i < ras.count; i++) if (tipo.getY(i) === 0) {
        const k = ras.instanceMatrix.array;
        expect(k[i * 16 + 13] - k[i * 16 + 5]).toBeCloseTo(3, 5);
        folhagens++;
      }
      expect(folhagens).toBeGreaterThan(5);
    }
  });

  it('flor da grama: ainda 6 triângulos, agora com o cartão deitado de uv 0–1 no alto', () => {
    const g = geometriaFlor();
    expect(g.getAttribute('position').count).toBe(18);
    const p = g.getAttribute('position'), uv = g.getAttribute('uv');
    const alto = Array.from({ length: 18 }, (_, i) => i).filter((i) => p.getY(i) > 1.39);
    expect(alto).toHaveLength(6);
    expect(new Set(alto.map((i) => `${uv.getX(i)},${uv.getY(i)}`)).size).toBe(4);
  });

  it('cinco objetos e no máximo cinco chamadas, com as quatro asas da libélula e o miolo por flor', () => {
    const cena = new THREE.Scene();
    const v = criarCenarioVivoView(cena, 1);
    const m = mundo();
    v.sim.chamar(0, 0, m, false);
    // Só os do botão (o sim parado não sorteia a população do lugar).
    v.sim.passo = () => {};
    v.quadro(0.016, jog(), dia, m, []);
    expect(cena.children.filter((o) => o.name.startsWith('cenario-'))).toHaveLength(5);
    expect((v.estado().desenho as Record<string, number>).chamadas).toBeLessThanOrEqual(5);
    const asas = cena.getObjectByName('cenario-asas') as THREE.InstancedMesh;
    const info = asas.geometry.getAttribute('asaInfo') as THREE.InstancedBufferAttribute;
    const porMetade = [0, 0];
    for (let i = 0; i < asas.count; i++) porMetade[info.getW(i)]++;
    // Duas borboletas (2 asas cada) e uma libélula (4).
    expect(porMetade).toEqual([4, 4]);
    // A 2ª cor da borboleta é a da tabela (não a mesma da 1ª).
    const c1 = new THREE.Color(), c2 = new THREE.Color();
    asas.getColorAt(0, c1);
    c2.setRGB(info.getX(0), info.getY(0), info.getZ(0));
    expect(c1.equals(c2)).toBe(false);
  });

  it('o miolo de cada flor é o da espécie', () => {
    const cena = new THREE.Scene();
    // AC19: sem orçamento, o desenho sai no 1º quadro.
    const v = criarCenarioVivoView(cena, 9, undefined, { orcamentoMs: Infinity });
    const m = { ...mundo(), grama: () => 1 };
    v.sim.refazer(-100, 0, m, dia);
    v.quadro(0.016, jog({ x: -100 }), dia, m, []);
    const ras = cena.getObjectByName('cenario-rasteira') as THREE.InstancedMesh;
    const miolo = ras.geometry.getAttribute('aMiolo') as THREE.InstancedBufferAttribute;
    const tipo = ras.geometry.getAttribute('aRasteira') as THREE.InstancedBufferAttribute;
    const porCor = new Map(Object.entries(DEFS_CENA.flores).map(([nome, cor]) => [new THREE.Color(cor).getHex(), DT.miolos[nome]]));
    let flores = 0;
    const c = new THREE.Color();
    for (let i = 0; i < ras.count; i++) {
      if (tipo.getY(i) < 0.5) continue;
      ras.getColorAt(i, c);
      const esperado = porCor.get(c.getHex());
      expect(esperado).toBeDefined();
      expect(new THREE.Color(miolo.getX(i), miolo.getY(i), miolo.getZ(i)).getHex()).toBe(esperado);
      flores++;
    }
    expect(flores).toBeGreaterThan(0);
  });
});

describe('R17 — movimento', () => {
  it('a libélula bate as quatro asas sem parar, rápido e largo; os pares fora de fase', () => {
    const cena = new THREE.Scene();
    const v = criarCenarioVivoView(cena, 1);
    const m = mundo();
    v.sim.chamar(0, 0, m, false);
    const asas = cena.getObjectByName('cenario-asas') as THREE.InstancedMesh;
    const info = asas.geometry.getAttribute('asaInfo') as THREE.InstancedBufferAttribute;
    const mt = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(0, 0, 0, 'YXZ'), p = new THREE.Vector3(), s = new THREE.Vector3();
    v.sim.passo = () => {};
    const batidas: number[][] = [[], []];
    for (let k = 0; k < 120; k++) {
      v.quadro(1 / 60, jog(), dia, m, []);
      const lib = Array.from({ length: asas.count }, (_, i) => i).filter((i) => info.getW(i) === 1);
      expect(lib).toHaveLength(4);
      for (const [par, i] of [[0, lib[0]], [1, lib[2]]]) {
        asas.getMatrixAt(i, mt);
        mt.decompose(p, q, s);
        batidas[par].push(e.setFromQuaternion(q, 'YXZ').x);
      }
    }
    for (const b of batidas) {
      // Larga (de −0,5 a +0,5 rad pelo menos) e sem parar: nenhum trecho de 10 quadros parado.
      expect(Math.max(...b)).toBeGreaterThan(0.45);
      expect(Math.min(...b)).toBeLessThan(-0.45);
      for (let k = 0; k + 10 <= b.length; k++) {
        const j = b.slice(k, k + 10);
        expect(Math.max(...j) - Math.min(...j)).toBeGreaterThan(0.3);
      }
      // Rápida: ao menos 14 trocas de sentido em 2 s (≥ 7 batidas por segundo... de ida e volta).
      let trocas = 0;
      for (let k = 2; k < b.length; k++) if ((b[k] - b[k - 1]) * (b[k - 1] - b[k - 2]) < 0) trocas++;
      expect(trocas).toBeGreaterThanOrEqual(14);
    }
    // Os dois pares não batem juntos.
    const dif = batidas[0].map((b, k) => Math.abs(b - batidas[1][k]));
    expect(Math.max(...dif)).toBeGreaterThan(0.3);
  });

  it('a borboleta segue forma (com o desenho) até `borboleta_perto_m`', () => {
    expect(DT.borboleta_perto_m).toBeGreaterThan(DEFS_CENA.desenho.perto_m);
    const cena = new THREE.Scene();
    const v = criarCenarioVivoView(cena, 1);
    const m = mundo();
    v.sim.chamar(0, 0, m, false);
    const asas = cena.getObjectByName('cenario-asas') as THREE.InstancedMesh;
    const info = asas.geometry.getAttribute('asaInfo') as THREE.InstancedBufferAttribute;
    // Ela a 17 m: a libélula (12 m) já é ponto, as borboletas ainda têm asas.
    v.sim.passo = () => {};
    v.quadro(0.016, jog({ x: -17 }), dia, m, []);
    const metades = Array.from({ length: asas.count }, (_, i) => info.getW(i));
    expect(metades.filter((w) => w === 0)).toHaveLength(4);
    expect(metades.filter((w) => w === 1)).toHaveLength(0);
  });
});

describe('R17 (d) — flores na cratera', () => {
  it('o chão muda: a flor desce ao chão novo; no fundo da cratera ela sai', () => {
    const cena = new THREE.Scene();
    // AC19: sem orçamento, o chão relido sai no mesmo quadro (no jogo, aos poucos: ac19_picos_cpu).
    const v = criarCenarioVivoView(cena, 9, undefined, { orcamentoMs: Infinity });
    let fundo = 0;
    let cratera = false;
    const m: MundoCenaView = {
      ...mundo(), grama: () => 1,
      altura: (x, z) => (cratera && Math.hypot(x + 100, z) < 6 ? fundo : 0),
      semPlanta: (x, z) => cratera && Math.hypot(x + 100, z) < 3,
    };
    v.sim.refazer(-100, 0, m, dia);
    const ras = cena.getObjectByName('cenario-rasteira') as THREE.InstancedMesh;
    const ys = (): number[] => {
      const mt = new THREE.Matrix4(), p = new THREE.Vector3();
      return Array.from({ length: ras.count }, (_, i) => { ras.getMatrixAt(i, mt); return p.setFromMatrixPosition(mt).y; });
    };
    v.quadro(0.016, jog({ x: -100 }), dia, m, []);
    const antes = ras.count;
    expect(antes).toBeGreaterThan(0);
    expect(Math.min(...ys())).toBeGreaterThan(0);
    // A cratera de 1 m: sem o aviso, a planta guardada fica onde estava (no ar).
    cratera = true;
    fundo = -1;
    v.quadro(0.016, jog({ x: -100 }), dia, m, []);
    expect(Math.min(...ys())).toBeGreaterThan(0);
    // Com o aviso: as da borda descem ao chão novo e as do fundo saem.
    v.chaoMudou({ x: -100, z: 0, raio: 7 });
    v.quadro(0.016, jog({ x: -100 }), dia, m, []);
    const plantas = v.sim.plantas.filter((p) => Math.hypot(p.x + 100, p.z) <= DEFS_CENA.desenho.flor_perto_m);
    const noFundo = plantas.filter((p) => Math.hypot(p.x + 100, p.z) < 3).length;
    const naBorda = plantas.filter((p) => { const d = Math.hypot(p.x + 100, p.z); return d >= 3 && d < 6; }).length;
    expect(noFundo + naBorda).toBeGreaterThan(0);
    expect(ras.count).toBe(antes - noFundo);
    expect(ys().filter((y) => y < 0)).toHaveLength(naBorda);
  });
});
