import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { atributoFronde, criarUniformesPassagem, type MalhaComFrondes } from '../src/flora_vento';
import { comFrondes, f2DoEstilo, FORMAS_F2, lerEstilo } from '../src/flora_detalhada';
import { criarCamadasFruto, criarMaterialFruto, recortarFrutos } from '../src/frutos_view';
import { raioDeRecorte } from '../src/recorte_flora';
import estiloJson from '../public/data/flora_estilo.json';
import { novosBuffersFruto, PASSO_FRUTO, pontosDoFruto, preencherFrutos } from '../src/sim/frutos';
import { ESPECIES_F2, malhaDaEspecieF2 } from '../src/sim/flora_f2';
import { Passagem } from '../src/sim/passagem';
import { codigoDaPlanta } from '../src/sim/tomba_planta';
import { Glsl } from './apoio/glsl';
import { comVento, declaracoes, dist, noMundo, planta, SEM_VENTO, type Empurra, type Instancia, type V3 } from './apoio/planta';
import { compilar } from './apoio/shader';

/** R53 — amora, framboesa e rosa-mosqueta: cada vara dobra inteira, com as folhas e o fruto dela. */

const F2 = f2DoEstilo(lerEstilo(estiloJson));
type Malha = MalhaComFrondes & { v: number[]; c: string[]; fr: number[]; frondes: number[][] };
const MOITAS = ESPECIES_F2.filter((e) => e.forma === 'arbusto').map((e) => {
  const nome = malhaDaEspecieF2(e);
  return { chave: e.chave, nome, m: F2.meshes[nome] as unknown as Malha, ancoras: F2.ancoras[nome] };
});
const VARAS: Record<string, number> = { amora: 7, framboesa: 8, rosa_mosqueta: 6 };
const PE: V3 = [3.2, 1.7, -2.4];
const INSTANCIAS: Instancia[] = [{ pe: PE, giro: 0.7, lado: 1, alto: 1 }, { pe: PE, giro: 3.9, lado: 0.85, alto: 1.1 }];
const moita = planta('f2-arbusto', FORMAS_F2.arbusto);

function animal(dx: number, dz: number): Passagem {
  const p = new Passagem();
  p.atualizar(1, PE[0] + dx, PE[2] + dz, true);
  return p;
}
/** Um sopro de força `f` ao lado da moita (fora das varas), no pico da dobra. */
const sopro = (f: number): number[] => [PE[0] - 1.6, PE[2] - 0.1, PE[0] - 1.6, PE[2] + 0.1, 0.3, f, 6, 0];
const EMPURROES: [string, Empurra][] = [
  ['o corpo ao lado', { passada: animal(0.5, 0.2) }], ['o corpo no pé', { passada: animal(0.03, 0.01) }],
  ['o vento do pulo', { sopro: sopro(1.5) }], ['a tempestade', { forca: 2.4 }],
  ['tudo junto', { passada: animal(-0.4, 0.3), sopro: sopro(3), forca: 2.4 }],
];

/** As varas de uma malha: os pontos de cada uma e o `aFronde` dela. */
function varas(m: Malha): { pontos: V3[]; fronde: number[] }[] {
  const a = atributoFronde(m);
  const out = m.frondes.map(() => ({ pontos: [] as V3[], fronde: [] as number[] }));
  for (let i = 0; i < m.c.length; i++) {
    const g = out[m.fr[Math.floor(i / 3)]];
    g.pontos.push([m.v[i * 3], m.v[i * 3 + 1], m.v[i * 3 + 2]]);
    g.fronde = [a.getX(i), a.getY(i), a.getZ(i), a.getW(i)];
  }
  return out;
}

const fruto = new Glsl(declaracoes(compilar(criarMaterialFruto(SEM_VENTO, criarUniformesPassagem())).vertexShader).replace('attribute vec3 aHaste;', ''));
const lista = (n: number, a: ArrayLike<number> = []): number[] => Array.from({ length: n }, (_, k) => a[k] ?? 0);
/** O ponto do galho de cada fruto da moita e onde o shader do fruto o põe. */
function frutos(chave: string, ancoras: number[][], i: Instancia, { passada: p, sopro: s, forca = 0, t = 1.3 }: Empurra): { antes: V3; depois: V3; haste: V3 }[] {
  const pts: number[] = [];
  pontosDoFruto({ especie: chave, ancoras, x: i.pe[0], y: i.pe[1], z: i.pe[2], giro: i.giro, escala: [i.lado, i.alto, i.lado], planta: 'arbusto' }, () => 0, null, pts);
  comVento(fruto, t, forca).por({
    uSoproBaixo: lista(40, s), uPassagem: lista(96, p?.dados), uPassagemCaixa: p ? [...p.caixa] : [0, 0, -1], uPassagemGrupos: lista(24, p?.grupos),
  });
  const f = fruto.funcao('frutoDaPlanta');
  return Array.from({ length: pts.length / PASSO_FRUTO }, (_, k) => {
    const q = pts.slice(k * PASSO_FRUTO, (k + 1) * PASSO_FRUTO), antes = q.slice(0, 3) as V3, haste = q.slice(12, 15) as V3;
    const d = f(antes, q.slice(6, 9), q[9], haste) as unknown as V3;
    return { antes, depois: [antes[0] + d[0], antes[1] + d[1], antes[2] + d[2]] as V3, haste };
  });
}

describe('R53 — as três moitas de vara', () => {
  it('são a amora, a framboesa e a rosa-mosqueta, com um grupo por vara e a âncora do fruto presa à vara dela', () => {
    expect(MOITAS.map((x) => x.chave).sort()).toEqual(Object.keys(VARAS));
    for (const { chave, nome, m, ancoras } of MOITAS) {
      expect(comFrondes(nome)).toBe(true);
      expect(m.frondes).toHaveLength(VARAS[chave]);
      for (const { pontos, fronde } of varas(m)) {
        expect(Math.min(...pontos.map((p) => p[1])), nome).toBeLessThan(0.02);
        expect(Math.max(...pontos.map((p) => p[1])), nome).toBeGreaterThan(0.7);
        for (let e = 0; e < 3; e++) expect(pontos.reduce((s, p) => s + p[e], 0) / pontos.length).toBeCloseTo(fronde[e], 2);
      }
      for (const a of ancoras) {
        const g = m.frondes.findIndex((c) => c.every((x, e) => x === a[3 + e]));
        expect(g, nome).toBeGreaterThanOrEqual(0);
        // O fruto fica junto da vara do grupo que ele leva (na framboesa, duas varas se tocam).
        const perto = varas(m).map((v) => Math.min(...v.pontos.map((p) => dist(p, a))));
        expect(perto[g], nome).toBeLessThan(0.1);
      }
    }
  });

  it('as outras moitas não mudam: sem grupo, e o fruto delas sem vara', () => {
    for (const e of ESPECIES_F2.filter((x) => x.forma !== 'arbusto')) {
      expect(comFrondes(malhaDaEspecieF2(e)), e.chave).toBe(false);
      for (const a of F2.ancoras[malhaDaEspecieF2(e)] ?? []) expect(a, e.chave).toHaveLength(3);
    }
  });

  it.each(EMPURROES)('%s: a vara gira inteira, com a folha e o fruto, sem mudar distância nenhuma', (_n, e) => {
    const v = moita(e);
    for (const i of INSTANCIAS) for (const { chave, nome, m, ancoras } of MOITAS) {
      const todas = varas(m), postas = todas.map((g) => ({ antes: g.pontos.map((p) => noMundo(p, i)), depois: g.pontos.map((p) => v(p, g.fronde, i)) }));
      let anda = 0;
      for (const { antes, depois } of postas) for (let k = 0; k < antes.length; k++) {
        anda = Math.max(anda, dist(antes[k], depois[k]));
        for (let j = 0; j < k; j += 7) expect(Math.abs(dist(depois[k], depois[j]) - dist(antes[k], antes[j])), nome).toBeLessThan(2e-3);
      }
      expect(anda, nome).toBeGreaterThan(0.05);
      const dela = frutos(chave, ancoras, i, e);
      expect(dela.length).toBeGreaterThan(5);
      for (const f of dela) {
        const g = todas.findIndex((x) => dist(noMundo(x.fronde, i), [PE[0] + f.haste[0], PE[1] + f.haste[1], PE[2] + f.haste[2]]) < 2e-3);
        expect(g, nome).toBeGreaterThanOrEqual(0);
        const { antes, depois } = postas[g];
        for (let k = 0; k < antes.length; k += 5) expect(Math.abs(dist(depois[k], f.depois) - dist(antes[k], f.antes)), nome).toBeLessThan(3e-3);
      }
    }
  });

  it('a vara de centro mais alto inclina mais, até a ponta andar o que o vento pede', () => {
    const tomba = fruto.funcao('tombarHaste');
    // O ponto a 1 u do pé: a corda dá o ângulo.
    const angulo = (y: number): number => 2 * Math.asin(Math.hypot(...(tomba([0, 1, 0], y, [0.29, 0], 1.45, 1.45) as unknown as V3)) / 2);
    for (const [y, fator] of [[0, 0.6], [0.725, 0.8], [1.45, 1], [3, 1]]) expect(angulo(y)).toBeCloseTo(0.2 * fator, 3);
  });

  it('o fruto das outras moitas não se mexe na passagem do animal', () => {
    comVento(fruto, 1.3, 0);
    const p = animal(0.3, 0.1);
    fruto.por({ uPassagem: lista(96, p.dados), uPassagemCaixa: [...p.caixa], uPassagemGrupos: lista(24, p.grupos) });
    const f = fruto.funcao('frutoDaPlanta'), ponto = [PE[0] + 0.2, PE[1] + 0.5, PE[2]];
    for (const forma of ['perene', 'baixo', 'erva'] as const) expect(Math.hypot(...(f(ponto, PE, codigoDaPlanta(forma, 1), [0, 0, 0]) as unknown as V3)), forma).toBeLessThan(1e-9);
  });

  it('a vara foge do corpo, de qualquer lado que ele venha', () => {
    const i = INSTANCIAS[0];
    let maior = 0;
    for (let k = 0; k < 12; k++) for (const r of [0.25, 0.43, 0.7]) {
      const ax = Math.cos((k * Math.PI) / 6) * r, az = Math.sin((k * Math.PI) / 6) * r, v = moita({ passada: animal(ax, az) });
      for (const { nome, m } of MOITAS) for (const c of m.frondes) {
        const q = noMundo(c, i), d = v(c, [...c, 0], i), x = q[0] - PE[0] - ax, z = q[2] - PE[2] - az, l = Math.hypot(x, z);
        // Com o corpo no meio da vara, o lado é indiferente.
        if (l < 0.25) continue;
        const foge = ((d[0] - q[0]) * x + (d[2] - q[2]) * z) / l;
        expect(foge, `${nome}, animal a ${r} u`).toBeGreaterThan(-0.005);
        maior = Math.max(maior, foge);
      }
    }
    expect(maior).toBeGreaterThan(0.15);
  });

  it('no vento do pulo cada vara dobra para o lado dela, longe de onde o sopro sai', () => {
    // A onda chega a uma vara de cada vez: o rumo é o do instante em que cada uma mais se afasta.
    const i = INSTANCIAS[0];
    for (const { nome, m } of MOITAS) {
      const pontas = varas(m).map((g) => ({ g, topo: g.pontos.reduce((t, p) => (p[1] > t[1] ? p : t)), maior: 0, rumo: [0, 0] }));
      for (let t = 0.05; t < 1; t += 0.05) {
        const s = sopro(1.5);
        s[4] = t;
        const v = moita({ sopro: s });
        for (const p of pontas) {
          const a = noMundo(p.topo, i), d = v(p.topo, p.g.fronde, i);
          if (dist(a, d) > p.maior) { p.maior = dist(a, d); p.rumo = [d[0] - a[0], d[2] - a[2]]; }
        }
      }
      const rumos = pontas.map(({ rumo: [x, z], maior }) => {
        expect(maior, nome).toBeGreaterThan(0.05);
        expect(x, nome).toBeGreaterThan(0);
        return Math.atan2(z, x);
      });
      expect(Math.max(...rumos) - Math.min(...rumos), nome).toBeGreaterThan(0.1);
    }
  });

  it('o animal que atravessa a moita não joga a vara num quadro', () => {
    let maior = 0, anda = 0;
    const i = INSTANCIAS[0];
    for (const { m } of MOITAS) for (const lado of [0.02, 0.3, 0.7]) for (const veloz of [1.5, 4]) {
      const p = new Passagem();
      const pontas = varas(m).map((g) => ({ q: g.pontos.reduce((t, x) => (dist(x, [0, 0, 0]) > dist(t, [0, 0, 0]) ? x : t)), f: g.fronde }));
      const antes = pontas.map((x) => noMundo(x.q, i));
      let ontem = antes;
      for (let k = 0; -2 + (k * veloz) / 60 < 2; k++) {
        p.atualizar(1 + k / 60, PE[0] - 2 + (k * veloz) / 60, PE[2] + lado, true);
        const v = moita({ passada: p }), hoje = pontas.map((x) => v(x.q, x.f, i));
        hoje.forEach((h, t) => { maior = Math.max(maior, dist(h, ontem[t])); anda = Math.max(anda, dist(h, antes[t])); });
        ontem = hoje;
      }
    }
    process.stdout.write(`R53 ponta: ${maior.toFixed(2)} u no pior quadro, ${anda.toFixed(2)} u no total\n`);
    expect(anda).toBeGreaterThan(0.3);
    expect(anda).toBeLessThan(0.65);
    expect(maior).toBeLessThan(0.2);
  }, 60_000);

  it('com tudo junto, nada sai da esfera do recorte de tela', () => {
    const v = moita(EMPURROES[4][1]);
    for (const i of INSTANCIAS) for (const { nome, m } of MOITAS) {
      const todas = varas(m), alto = Math.max(...m.v.filter((_, k) => k % 3 === 1)), centro = noMundo([0, alto / 2, 0], i);
      const r = Math.max(...todas.flatMap((g) => g.pontos.map((p) => dist(noMundo(p, i), centro))));
      for (const g of todas) for (const p of g.pontos) expect(dist(v(p, g.fronde, i), centro), nome).toBeLessThan(raioDeRecorte('arbusto', r, 1));
    }
  });

  it('a vara do fruto e a passada do animal chegam ao desenho, também com o recorte da vista', () => {
    const passagem = criarUniformesPassagem(), sh = compilar(criarMaterialFruto(SEM_VENTO, passagem));
    for (const u of ['uPassagem', 'uPassagemCaixa', 'uPassagemGrupos'] as const) expect(sh.uniforms[u]).toBe(passagem[u]);
    expect(sh.vertexShader).toContain('frutoDaPlanta(frutoMundo, (modelMatrix * vec4(aBase.xyz, 1.0)).xyz, aBase.w, aHaste)');
    const { chave, ancoras } = MOITAS[0], pts: number[] = [];
    pontosDoFruto({ especie: chave, ancoras, x: 1, y: 2, z: 3, giro: 0.4, escala: [1, 1, 1], planta: 'arbusto' }, () => 0, null, pts);
    const buf = novosBuffersFruto(pts.length / PASSO_FRUTO);
    let n = 0, fracao = 0;
    for (let f = 0; f < 1 && n < pts.length / PASSO_FRUTO; f += 0.02) { n = preencherFrutos(pts, f, buf); fracao = f; }
    expect(n).toBeGreaterThan(0);
    for (let k = 0; k < n; k++) expect(Math.hypot(...buf.hastes.subarray(k * 3, k * 3 + 3))).toBeGreaterThan(0.3);
    // A segunda moita, longe da vista: o que sobra no desenho leva a vara de cada um.
    const longe: number[] = [];
    pontosDoFruto({ especie: chave, ancoras, x: -60, y: 2, z: 3, giro: 1.7, escala: [1, 1, 1], planta: 'arbusto' }, () => 0, null, longe);
    const [camada] = criarCamadasFruto(Float32Array.from([...longe, ...pts]), new THREE.MeshLambertMaterial(), null);
    (camada as unknown as { atualizar(f: number): void }).atualizar(fracao);
    const chunk = new THREE.Group(), cam = new THREE.OrthographicCamera(-8, 8, 8, -8, 0.1, 100), a = camada.malha.geometry.getAttribute('aHaste') as THREE.InstancedBufferAttribute;
    const primeira = (k: number): number[] => [a.getX(k), a.getY(k), a.getZ(k)];
    expect(camada.visiveis).toBe(2 * n);
    for (let k = 0; k < n; k++) expect(primeira(n + k)).toEqual([...buf.hastes.subarray(k * 3, k * 3 + 3)]);
    chunk.add(camada.malha);
    chunk.updateMatrixWorld(true);
    cam.position.set(1, 50, 3);
    cam.up.set(0, 0, -1);
    cam.lookAt(1, 0, 3);
    cam.updateMatrixWorld();
    const enviada = a.version;
    recortarFrutos(chunk, cam);
    expect(a.version).toBeGreaterThan(enviada);
    expect(camada.malha.count).toBe(n);
    for (let k = 0; k < n; k++) expect(primeira(k)).toEqual([...buf.hastes.subarray(k * 3, k * 3 + 3)]);
  });
});
