import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { lerContornosT3, type MalhaT3 } from '../src/copa_t3_view';
import {
  ESCALA, RAMOS_POR_CARTAO, Z_DO_RAMO, geometriaDaSombraSimples, registrarSombraSimples, simplificarCopaDaSombra,
} from '../src/copa_sombra_simples';
import { lerT3 } from './apoio/flora';

/**
 * AC15: a copa T3 do mapa de sombra é uma forma mais simples (um ramo em cada
 * 3, maior e puxado para dentro; o miolo e as cortinas inteiros), trocada só
 * no passe de sombra. A cor da copa (a malha da cena) não muda.
 */
const T3 = lerT3();
const MALHAS = T3.meshes;
const GRADE = lerContornosT3(T3)!;

/** Os cartões da malha: billboards (6 vértices) e triângulos soltos. */
function contar(m: MalhaT3): { bill: number; tri: number } {
  let bill = 0, tri = 0;
  for (let t = 0; t < m.c.length; ) {
    if (m.b[t * 4 + 2] > 0) { bill++; t += 6; } else { tri++; t += 3; }
  }
  return { bill, tri };
}

function centroERaio(v: readonly number[]): { c: number[]; r: number } {
  const n = v.length / 3;
  const c = [0, 0, 0];
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) c[k] += v[i * 3 + k] / n;
  let r = 0;
  for (let i = 0; i < n; i++) r = Math.max(r, Math.hypot(v[i * 3] - c[0], v[i * 3 + 1] - c[1], v[i * 3 + 2] - c[2]));
  return { c, r };
}

describe('AC15 — a forma simplificada da copa (pura)', () => {
  it('asset sem contornos, com grade inválida ou ponto fora da célula: sem grade', () => {
    const c = T3.contornos as { celulas: Record<string, unknown> };
    expect(lerContornosT3({ meshes: {} })).toBeNull();
    expect(lerContornosT3({ contornos: { ...c, colunas: 0 } })).toBeNull();
    expect(lerContornosT3({ contornos: { ...c, celulas: { 0: [[0, 0], [1, 0], [0.5, 1.2]] } } })).toBeNull();
    expect(lerContornosT3({ contornos: c })).not.toBeNull();
  });

  it('um ramo em cada 3, o miolo inteiro: a mata, o carvalho e a tília com ~metade dos vértices', () => {
    for (const nome of ['Folhas_Mata_0', 'Folhas_Carvalho_0', 'Folhas_Tilia_0', 'Folhas_Conifera_0']) {
      const m = MALHAS[nome];
      const s = simplificarCopaDaSombra(m, GRADE)!;
      const a = contar(m), b = contar(s);
      expect(b.bill, nome).toBe(a.bill);
      expect(b.tri, nome).toBe(Math.ceil(a.tri / RAMOS_POR_CARTAO));
      expect(s.c.length / m.c.length, nome).toBeLessThan(0.55);
      expect(s.tri, nome).toBe(s.c.length / 3);
    }
  });

  it('o salgueiro guarda as cortinas (o que não é ramo fica inteiro)', () => {
    const m = MALHAS.Folhas_Salgueiro_0;
    const s = simplificarCopaDaSombra(m, GRADE)!;
    // 1708 ramos → 570; 2382 triângulos de cortina e 434 billboards ficam.
    expect(contar(s)).toEqual({ bill: 434, tri: 570 + 2382 });
    expect(s.p).toHaveLength(s.v.length);
  });

  it('o ramo que fica é o mesmo pedaço do atlas, maior, com o mesmo sorteio da queda', () => {
    const m = MALHAS.Folhas_Mata_0;
    const s = simplificarCopaDaSombra(m, GRADE)!;
    // O 1º ramo do asset (depois dos billboards que vêm antes dele) é o 1º ramo da simplificada.
    const primeiro = (x: MalhaT3): number => { let t = 0; while (x.b[t * 4 + 2] > 0) t += 6; return t; };
    const i = primeiro(m), j = primeiro(s);
    expect(s.uv.slice(j * 2, j * 2 + 6)).toEqual(m.uv.slice(i * 2, i * 2 + 6));
    for (let k = 0; k < 3; k++) expect(s.b[(j + k) * 4 + 3]).toBe(m.b[(i + k) * 4 + 3]);
    const lado = (x: MalhaT3, t: number): number =>
      Math.hypot(x.v[t * 3] - x.v[t * 3 + 3], x.v[t * 3 + 1] - x.v[t * 3 + 4], x.v[t * 3 + 2] - x.v[t * 3 + 5]);
    expect(lado(s, j) / lado(m, i)).toBeCloseTo(ESCALA, 5);
  });

  it('DS38: o ramo leva em aT3 o caminho de cada vértice ao circuncentro; billboard e cortina não mudam', () => {
    const chave = (b: readonly number[], uv: readonly number[], i: number, n: number): string => [...b.slice(i * 4, (i + n) * 4), ...uv.slice(i * 2, (i + n) * 2)].join();
    for (const nome of Object.keys(MALHAS)) {
      const m = MALHAS[nome], s = simplificarCopaDaSombra(m, GRADE);
      if (!s) continue;
      const deAntes = new Set<string>();
      for (let t = 0; t < m.c.length; ) { const n = m.b[t * 4 + 2] > 0 ? 6 : 3; deAntes.add(chave(m.b, m.uv, t, n)); t += n; }
      let ramos = 0;
      for (let t = 0; t < s.c.length; ) {
        const z = s.b[t * 4 + 2], n = z > 0 ? 6 : 3;
        if (z >= 0) expect(deAntes.has(chave(s.b, s.uv, t, n)), nome).toBe(true);
        else {
          ramos++;
          const ate = [0, 1, 2].map((k) => [s.b[(t + k) * 4], s.b[(t + k) * 4 + 1], s.b[(t + k) * 4 + 2] + Z_DO_RAMO]);
          const centros = ate.map((d, k) => d.map((x, e) => s.v[(t + k) * 3 + e] + x)), raio = Math.hypot(...ate[0]);
          for (const k of [1, 2]) {
            expect(Math.hypot(...ate[k]), nome).toBeCloseTo(raio, 4);
            for (let e = 0; e < 3; e++) expect(centros[k][e], nome).toBeCloseTo(centros[0][e], 4);
          }
          // O f16 de `aT3` guarda o caminho com erro bem menor que a folga do corte (0,05 u).
          for (const d of ate) for (const x of d) expect(Math.abs(x)).toBeLessThan(4);
        }
        t += n;
      }
      // Quase todo ramo se deixa cortar: sem isto o corte da sombra não poupa nada.
      expect(ramos / contar(s).tri, nome).toBeGreaterThan(nome.includes('Salgueiro') ? 0.1 : 0.95);
    }
  });

  it('o contorno não incha: o puxão para dentro segura a copa no raio de antes', () => {
    for (const nome of Object.keys(MALHAS)) {
      const m = MALHAS[nome];
      const s = simplificarCopaDaSombra(m, GRADE);
      if (!s) continue;
      const a = centroERaio(m.v);
      const b = centroERaio(s.v);
      // O raio a partir do centro de antes (a esfera de corte da copa não muda).
      let r = 0;
      for (let i = 0; i < s.v.length / 3; i++) r = Math.max(r, Math.hypot(s.v[i * 3] - a.c[0], s.v[i * 3 + 1] - a.c[1], s.v[i * 3 + 2] - a.c[2]));
      expect(r, nome).toBeLessThanOrEqual(a.r * 1.02);
      expect(b.r, nome).toBeGreaterThan(a.r * 0.85);
    }
  });

  it('sem a grade do atlas não simplifica (não dá para saber o que é ramo)', () => {
    expect(simplificarCopaDaSombra(MALHAS.Folhas_Mata_0, null)).toBeNull();
  });
});

describe('AC15 — a troca só no passe de sombra', () => {

  function copa(): { geo: THREE.BufferGeometry; curva: THREE.InstancedBufferAttribute } {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3));
    const curva = new THREE.InstancedBufferAttribute(new Float32Array(8), 4);
    geo.setAttribute('aCurva', curva);
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(1, 2, 3), 4);
    return { geo, curva };
  }
  const modelo = () => ({
    position: new THREE.BufferAttribute(new Float32Array(3), 3),
    aUvT3: new THREE.BufferAttribute(new Float32Array(2), 2),
    aT3: new THREE.BufferAttribute(new Float32Array(4), 4),
  });

  it('a copa registrada troca pela simplificada, com a instância e a esfera da original', () => {
    const { geo, curva } = copa();
    const mod = modelo();
    registrarSombraSimples(geo.attributes.position, mod);
    const s = geometriaDaSombraSimples(geo)!;
    expect(s).not.toBeNull();
    expect(s.attributes.position).toBe(mod.position);
    expect(s.attributes.aUvT3).toBe(mod.aUvT3);
    expect(s.attributes.aT3).toBe(mod.aT3);
    expect(s.attributes.aCurva).toBe(curva);
    expect(s.boundingSphere).toBe(geo.boundingSphere);
    // A mesma geometria nas próximas (a gêmea indexada lembra por geometria).
    expect(geometriaDaSombraSimples(geo)).toBe(s);
    // O bloco de sombra (outra geometria, a mesma posição) também troca, com a instância dele.
    const bloco = new THREE.BufferGeometry();
    bloco.setAttribute('position', geo.attributes.position);
    const curvaBloco = new THREE.InstancedBufferAttribute(new Float32Array(16), 4);
    bloco.setAttribute('aCurva', curvaBloco);
    const sb = geometriaDaSombraSimples(bloco)!;
    expect(sb).not.toBe(s);
    expect(sb.attributes.aCurva).toBe(curvaBloco);
    // A instância trocada na original vai junto.
    const nova = new THREE.InstancedBufferAttribute(new Float32Array(8), 4);
    geo.setAttribute('aCurva', nova);
    expect(geometriaDaSombraSimples(geo)!.attributes.aCurva).toBe(nova);
  });

  it('copa não registrada ou já indexada: a original fica', () => {
    const { geo } = copa();
    expect(geometriaDaSombraSimples(geo)).toBeNull();
    registrarSombraSimples(geo.attributes.position, modelo());
    geo.setIndex([0, 1, 2]);
    expect(geometriaDaSombraSimples(geo)).toBeNull();
  });

  it('soltar a original solta a simplificada sem apagar os buffers divididos', () => {
    const { geo } = copa();
    const mod = modelo();
    registrarSombraSimples(geo.attributes.position, mod);
    const s = geometriaDaSombraSimples(geo)!;
    let soltou = false;
    s.addEventListener('dispose', () => { soltou = true; });
    geo.dispose();
    expect(soltou).toBe(true);
    expect(Object.keys(s.attributes)).toEqual([]);
  });

  it('RT2: fixa — a chave e o botão COPA NA SOMBRA saíram', async () => {
    const { OTIM: padrao } = await import('../src/otim');
    expect('copaSombraSimplificada' in padrao).toBe(false);
  });
});
