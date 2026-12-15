import { afterEach, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import estiloJson from '../src/data/estilo.json';
import superficieJson from '../src/data/superficie.json';
import { lerEstilo } from '../src/estilo';
import { GLSL_ESTILO_CHAO } from '../src/estilo_chao';
import {
  PASSO_ESTILO,
  estiloQuente,
  estiloSome,
  estiloTerra,
  estilizarCamada,
  type ParamsEstiloGrama,
} from '../src/sim/grama_estilo';
import { buffersDoLote, gramaDosChunks } from '../src/sim/mapa/grama_chunk';
import { DEFINE_ESTILO_INST, criarSistemaGrama } from '../src/grama_view';
import { OTIM } from '../src/otim';

/**
 * L2.3 — estilo estático da grama por instância. Prova por leitura e conta:
 * (1) o JS de `sim/grama_estilo` é bit a bit a transcrição LITERAL do GLSL
 * de `estilo_chao` em float32; (2) quantas instâncias trocariam de `some`
 * numa GPU que contraia em FMA ou divida pelo recíproco (P3); (3) o lote
 * perde só as instâncias apagadas, na mesma ordem, com y e extensão de
 * antes (C7); (4) a vista monta o atributo e o programa pela chave.
 * A imagem não é provada aqui (captura pontual à parte).
 */

const PARAMS: ParamsEstiloGrama = lerEstilo(estiloJson).chao;
const F = Math.fround;

// --- GLSL literal em float32 ------------------------------------------------
// Cada função abaixo é a linha do `GLSL_ESTILO_CHAO` com os tipos do GLSL
// (vec2/vec3 como arrays) e arredondamento float32 em cada operação. As
// variantes `fma`/`recip` imitam um compilador que contrai `a*b + c` ou troca
// `x/y` por `x * (1/y)`.
interface Modo {
  fma: boolean;
  recip: boolean;
}
type V = number[];
function glsl(modo: Modo) {
  const mul = (a: number, b: number): number => F(a * b);
  const add = (a: number, b: number): number => F(a + b);
  const sub = (a: number, b: number): number => F(a - b);
  const div = (a: number, b: number): number => (modo.recip ? F(a * F(1 / b)) : F(a / b));
  // a*b + c (com FMA: um arredondamento só; o produto de dois float32 é exato em double).
  const mad = (a: number, b: number, c: number): number => (modo.fma ? F(a * b + c) : add(mul(a, b), c));
  const fract = (x: number): number => sub(x, Math.floor(x));
  const floor = Math.floor;
  const mod = (x: number, y: number): number => sub(x, mul(y, floor(div(x, y))));
  const mix = (a: number, b: number, t: number): number => mad(sub(b, a), t, a);
  const clamp = (x: number, a: number, b: number): number => Math.min(b, Math.max(a, x));
  const smoothstep = (e0: number, e1: number, x: number): number => {
    const t = clamp(div(sub(x, e0), sub(e1, e0)), 0, 1);
    return mul(mul(t, t), mad(-2, t, 3));
  };
  const c = (x: number): number => F(x);
  // dot(a, b) = a.x*b.x + a.y*b.y + a.z*b.z
  const dot3 = (a: V, b: V): number => mad(a[2], b[2], mad(a[1], b[1], mul(a[0], b[0])));
  // float estiloHash(vec2 p)
  const estiloHash = (p: V): number => {
    let p3: V = [p[0], p[1], p[0]].map((v) => fract(mul(v, c(0.1031)))); // fract(vec3(p.xyx) * 0.1031)
    const d = dot3(p3, [p3[1], p3[2], p3[0]].map((v) => add(v, c(33.33)))); // dot(p3, p3.yzx + 33.33)
    p3 = p3.map((v) => add(v, d)); // p3 += d
    return fract(mul(add(p3[0], p3[1]), p3[2])); // fract((p3.x + p3.y) * p3.z)
  };
  // float estiloRuido(vec2 p)
  const estiloRuido = (p: V): number => {
    const i = p.map(floor);
    let f = p.map(fract);
    f = f.map((v) => mul(mul(v, v), mad(-2, v, 3))); // f * f * (3.0 - 2.0 * f)
    const m = (v: V): V => v.map((x) => mod(x, c(289)));
    const a = estiloHash(m(i));
    const b = estiloHash(m([add(i[0], 1), i[1]]));
    const cc = estiloHash(m([i[0], add(i[1], 1)]));
    const d = estiloHash(m([add(i[0], 1), add(i[1], 1)]));
    return mix(mix(a, b, f[0]), mix(cc, d, f[0]), f[1]);
  };
  // float estiloQuente(vec2 xz)
  const quente = (xz: V, escala: number): number => {
    const p = xz.map((v) => mul(v, F(escala)));
    const n = mad(estiloRuido(p.map((v) => mad(v, c(2.3), c(7.1)))), c(0.35), mul(estiloRuido(p), c(0.65)));
    return smoothstep(c(0.3), c(0.7), n);
  };
  // float estiloTerra(vec2 xz)
  const terra = (xz: V, escala: number, limiar: number): number => {
    const p = [mad(xz[0], F(escala), c(31.7)), mad(xz[1], F(escala), c(12.3))];
    const n = mad(estiloRuido(p.map((v) => mad(v, c(2.7), c(3.3)))), c(0.3), mul(estiloRuido(p), c(0.7)));
    const l = F(limiar);
    return smoothstep(l, add(l, c(0.12)), n);
  };
  // float estiloSome = step(estiloHash(base * 1.37 + vec2(5.1, 9.7)), estiloTerraInst)
  const some = (xz: V, t: number): number => {
    const h = estiloHash([mad(xz[0], c(1.37), c(5.1)), mad(xz[1], c(1.37), c(9.7))]);
    return t < h ? 0 : 1;
  };
  return { quente, terra, some };
}

/** Pontos float32 (como saem do `instanceMatrix`): aleatórios fixos numa faixa larga. */
function amostra(n: number, raio: number, semente = 9001): Float32Array {
  let s = semente;
  const rnd = (): number => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648;
  const out = new Float32Array(n * 2);
  for (let i = 0; i < out.length; i++) out[i] = (rnd() * 2 - 1) * raio;
  return out;
}

describe('L2.3 — estilo da grama por instância', () => {
  afterEach(() => {
    OTIM.estiloPorInstancia = true;
  });

  it('o GLSL transcrito ainda é o do estilo_chao (as linhas que este teste imita)', () => {
    for (const linha of [
      'vec3 p3 = fract(vec3(p.xyx) * 0.1031);',
      'p3 += dot(p3, p3.yzx + 33.33);',
      'return fract((p3.x + p3.y) * p3.z);',
      'f = f * f * (3.0 - 2.0 * f);',
      'float a = estiloHash(mod(i, 289.0));',
      'return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);',
      'vec2 p = xz * uChaoManchaEscala;',
      'float n = estiloRuido(p) * 0.65 + estiloRuido(p * 2.3 + 7.1) * 0.35;',
      'return smoothstep(0.3, 0.7, n);',
      'vec2 p = xz * uChaoTerraEscala + vec2(31.7, 12.3);',
      'float n = estiloRuido(p) * 0.7 + estiloRuido(p * 2.7 + 3.3) * 0.3;',
      'return smoothstep(uChaoTerraLimiar, uChaoTerraLimiar + 0.12, n);',
    ]) {
      expect(GLSL_ESTILO_CHAO).toContain(linha);
    }
  });

  it('JS = GLSL literal em float32, bit a bit, numa amostra grande; FMA/recíproco: trocas de some contadas', () => {
    const literal = glsl({ fma: false, recip: false });
    const variantes = {
      fma: glsl({ fma: true, recip: false }),
      recip: glsl({ fma: false, recip: true }),
      'fma+recip': glsl({ fma: true, recip: true }),
    };
    const relato: Record<string, { trocasSome: number; dq: number; dt: number; qAcima1Nivel: number; tAcima1Nivel: number }> = {};
    for (const k of Object.keys(variantes)) relato[k] = { trocasSome: 0, dq: 0, dt: 0, qAcima1Nivel: 0, tAcima1Nivel: 0 };
    let n = 0;
    let somem = 0;
    // Perto da origem (onde o jogo anda) e longe (precisão de float32 pior).
    for (const [qtd, raio] of [[150_000, 2048], [50_000, 60_000]] as const) {
      const pts = amostra(qtd, raio, raio);
      for (let i = 0; i < qtd; i++) {
        const x = pts[i * 2];
        const z = pts[i * 2 + 1];
        const q = estiloQuente(x, z, PARAMS);
        const t = estiloTerra(x, z, PARAMS);
        const s = estiloSome(x, z, t);
        expect(Object.is(q, literal.quente([x, z], PARAMS.manchaEscala))).toBe(true);
        expect(Object.is(t, literal.terra([x, z], PARAMS.terraEscala, PARAMS.terraLimiar))).toBe(true);
        expect(s).toBe(literal.some([x, z], t));
        n++;
        somem += s;
        for (const [k, g] of Object.entries(variantes)) {
          const tg = g.terra([x, z], PARAMS.terraEscala, PARAMS.terraLimiar);
          const r = relato[k];
          if (g.some([x, z], tg) !== s) r.trocasSome++;
          const dq = Math.abs(g.quente([x, z], PARAMS.manchaEscala) - q);
          const dt = Math.abs(tg - t);
          r.dq = Math.max(r.dq, dq);
          r.dt = Math.max(r.dt, dt);
          if (dq > 1 / 255) r.qAcima1Nivel++;
          if (dt > 1 / 255) r.tAcima1Nivel++;
        }
      }
    }
    console.log('[L2.3] amostra', n, 'pontos; some=1 em', somem, JSON.stringify(relato));
    expect(somem).toBeGreaterThan(0);
    // Divisão pelo recíproco: só ±1–2 ulp, nenhuma troca. FMA: o hash de
    // Hoskins amplifica 1 ulp do `dot` em ~1e-3 e, perto de um inteiro, o
    // `fract` dá a volta (0,999 ↔ 0,000): poucas instâncias mudam de canto
    // do ruído. Guarda: a fração continua pequena (o número vai no relatório).
    expect(relato.recip.trocasSome).toBe(0);
    expect(relato.recip.dq).toBeLessThan(1 / 255);
    expect(relato.recip.dt).toBeLessThan(1 / 255);
    for (const r of Object.values(relato)) {
      expect(r.trocasSome / n).toBeLessThan(0.02);
      expect(r.qAcima1Nivel / n).toBeLessThan(0.02);
    }
  }, 120_000);

  it('o lote real perde só as instâncias apagadas, na mesma ordem, com y, extensão e cortes coerentes (C7)', () => {
    const lista: Array<[number, number]> = [];
    for (let cx = 7; cx < 10; cx++) for (let cz = 10; cz < 13; cz++) lista.push([cx, cz]);
    const crus = gramaDosChunks(lista, 42);
    const est = gramaDosChunks(lista, 42, undefined, undefined, PARAMS);
    const fma = glsl({ fma: true, recip: false });
    let antes = 0;
    let saiu = 0;
    let trocasFma = 0;
    let qFma = 0;
    let dMaxFma = 0;
    let tFmaN = 0;
    for (let k = 0; k < lista.length; k++) {
      const a = crus[k].lote;
      const b = est[k].lote;
      expect(Array.from(b.baldes.yMin)).toEqual(Array.from(a.baldes.yMin));
      expect(Array.from(b.baldes.yMax)).toEqual(Array.from(a.baldes.yMax));
      expect(Array.from(b.baldes.extensao!)).toEqual(Array.from(a.baldes.extensao!));
      expect(b.matrizesFlores).toEqual(a.matrizesFlores);
      expect(b.matrizesBeira).toEqual(a.matrizesBeira);
      expect(b.estiloDe).toEqual({ manchaEscala: PARAMS.manchaEscala, terraEscala: PARAMS.terraEscala, terraLimiar: PARAMS.terraLimiar });
      for (const [ma, na, ca, mb, nb, cb, eb] of [
        [a.matrizesCartoes, a.cartoes, a.baldes.cortesCartoes, b.matrizesCartoes, b.cartoes, b.baldes.cortesCartoes, b.estiloCartoes!],
        [a.matrizesTufos, a.tufos, a.baldes.cortesTufos, b.matrizesTufos, b.tufos, b.baldes.cortesTufos, b.estiloTufos!],
      ] as const) {
        expect(eb.length).toBe(nb * PASSO_ESTILO);
        expect(cb.length).toBe(ca.length);
        expect(cb[cb.length - 1]).toBe(nb);
        let j = 0;
        for (let i = 0; i < na; i++) {
          const x = ma[i * 16 + 12];
          const z = ma[i * 16 + 14];
          const t = estiloTerra(x, z, PARAMS);
          const s = estiloSome(x, z, t);
          const tFma = fma.terra([x, z], PARAMS.terraEscala, PARAMS.terraLimiar);
          if (fma.some([x, z], tFma) !== s) trocasFma++;
          const dq = Math.abs(fma.quente([x, z], PARAMS.manchaEscala) - estiloQuente(x, z, PARAMS));
          if (dq > 1 / 255) qFma++;
          if (Math.abs(tFma - t) > 1 / 255) tFmaN++;
          dMaxFma = Math.max(dMaxFma, dq, Math.abs(tFma - t));
          // O sub-balde da instância i continua o mesmo depois do corte.
          let sb = 0;
          while (ca[sb + 1] <= i) sb++;
          if (s) {
            saiu++;
            continue;
          }
          expect(j >= cb[sb] && j < cb[sb + 1]).toBe(true);
          expect(Array.from(mb.subarray(j * 16, j * 16 + 16))).toEqual(Array.from(ma.subarray(i * 16, i * 16 + 16)));
          expect(eb[j * 2]).toBe(estiloQuente(x, z, PARAMS));
          expect(eb[j * 2 + 1]).toBe(t);
          j++;
        }
        expect(j).toBe(nb);
        antes += na;
      }
      expect(b.estiloSumiram).toBe(a.cartoes + a.tufos - b.cartoes - b.tufos);
      // Os buffers do estilo atravessam o Worker junto.
      const bufs = buffersDoLote(b);
      expect(bufs).toContain(b.estiloCartoes!.buffer);
      expect(bufs).toContain(b.estiloTufos!.buffer);
    }
    console.log(`[L2.3] lote real (9 chunks, semente 42): ${antes} cartões+tufos, ${saiu} saem (${((saiu / antes) * 100).toFixed(2)}%), trocas de some com FMA: ${trocasFma}, quente > 1 nível: ${qFma}, terra > 1 nível: ${tFmaN}, maior |dq|,|dt|: ${dMaxFma.toFixed(4)}`);
    // Nas coordenadas do jogo o FMA mexe o quente/terra de leve (sem salto do fract).
    expect(dMaxFma).toBeLessThan(0.05);
    expect(antes).toBeGreaterThan(10_000);
    expect(saiu).toBeGreaterThan(0);
    expect(trocasFma / antes).toBeLessThan(0.01);
  }, 120_000);

  it('estilizarCamada mantém os cortes por balde com baldes vazios e tudo removido', () => {
    const p: ParamsEstiloGrama = { manchaEscala: 0.05, terraEscala: 0.09, terraLimiar: 0 };
    // Limiar 0: a terra vale 1 onde o ruído passa de 0,12 → quase tudo some.
    const m = new Float32Array(5 * 16);
    for (let i = 0; i < 5; i++) {
      m[i * 16 + 12] = 3 + i * 7.3;
      m[i * 16 + 14] = -2 - i * 5.1;
    }
    const cortes = Uint32Array.of(0, 2, 2, 5);
    const r = estilizarCamada(m, 5, cortes, p);
    expect(r.cortes.length).toBe(4);
    expect(r.cortes[0]).toBe(0);
    expect(r.cortes[3]).toBe(r.n);
    for (let b = 0; b < 3; b++) expect(r.cortes[b + 1]).toBeGreaterThanOrEqual(r.cortes[b]);
    expect(r.cortes[2]).toBe(r.cortes[1]);
    expect(r.sumiram + r.n).toBe(5);
  });

  it('a vista: geometria por malha com os MESMOS atributos de forma + aEstilo, programa pela chave, dispose sem soltar a forma', () => {
    const sis = criarSistemaGrama({}, superficieJson);
    const [{ lote }] = gramaDosChunks([[8, 11]], 42, undefined, undefined, PARAMS);
    // O uniform de reserva é o ESTILO_PADRAO; o lote foi feito com o estilo.json.
    sis.uniforms.uChaoManchaEscala.value = PARAMS.manchaEscala;
    sis.uniforms.uChaoTerraEscala.value = PARAMS.terraEscala;
    sis.uniforms.uChaoTerraLimiar.value = PARAMS.terraLimiar;
    const estiloTufos = lote.estiloTufos;
    const m = sis.malhas(lote, [8 * 16, 11 * 16]);
    // Os números batem: a vista não refaz o estilo.
    expect(lote.estiloTufos).toBe(estiloTufos);
    const malha = m.camadas.tufos[0];
    const outra = m.camadas.tufos[1];
    expect(malha.geometry).not.toBe(outra.geometry);
    expect(malha.geometry.getAttribute('position')).toBe(outra.geometry.getAttribute('position'));
    expect(malha.geometry.index).toBe(outra.geometry.index);
    const aE = malha.geometry.getAttribute('aEstilo') as THREE.InstancedBufferAttribute;
    expect(aE).toBeInstanceOf(THREE.InstancedBufferAttribute);
    expect(aE.count).toBe(malha.count);
    expect(m.camadas.flores[0]?.geometry.getAttribute('aEstilo')).toBeUndefined();
    // Programa: o define segue a chave (troca no próximo desenho).
    const mat = malha.material as THREE.Material;
    expect(mat.defines?.[DEFINE_ESTILO_INST]).toBe('');
    const versao = mat.version;
    OTIM.estiloPorInstancia = false;
    mat.onBeforeRender(null as never, null as never, null as never, malha.geometry, malha, null as never);
    expect(mat.defines && DEFINE_ESTILO_INST in mat.defines).toBe(false);
    expect(mat.version).toBeGreaterThan(versao);
    OTIM.estiloPorInstancia = true;
    mat.onBeforeRender(null as never, null as never, null as never, malha.geometry, malha, null as never);
    expect(mat.defines?.[DEFINE_ESTILO_INST]).toBe('');
    // O shader lê o atributo só com o define; sem ele, o cálculo de antes.
    const sh = { uniforms: {}, vertexShader: THREE.ShaderLib.lambert.vertexShader, fragmentShader: THREE.ShaderLib.lambert.fragmentShader };
    mat.onBeforeCompile(sh as never, null as never);
    expect(sh.vertexShader).toContain(`#ifdef ${DEFINE_ESTILO_INST}\nattribute vec2 aEstilo;`);
    expect(sh.vertexShader).toMatch(/#ifdef GRAMA_ESTILO_INST\s+\/\/[^\n]*\n[^\n]*\n\s+vQuente = aEstilo\.x;/);
    expect(sh.vertexShader).toContain('float estiloSome = step(estiloHash(gramaMundo.xz * 1.37 + vec2(5.1, 9.7)), estiloTerraInst);');
    // Dispose: a malha solta o aEstilo dela e deixa a forma compartilhada.
    const pos = malha.geometry.getAttribute('position');
    const geo = malha.geometry;
    m.dispose();
    expect(geo.getAttribute('position')).toBeUndefined();
    expect(outra.geometry.getAttribute('position')).toBeUndefined();
    // A forma do sistema segue a mesma (a próxima malha usa o mesmo atributo).
    const m2 = sis.malhas(lote, [8 * 16, 11 * 16]);
    expect(m2.camadas.tufos[0].geometry.getAttribute('position')).toBe(pos);
  });

  it('lote sem estilo (janela, testes): a vista estiliza com os números dos uniforms', () => {
    const sis = criarSistemaGrama({}, superficieJson);
    const [{ lote }] = gramaDosChunks([[8, 11]], 42);
    const n0 = lote.cartoes + lote.tufos;
    sis.malhas(lote, [8 * 16, 11 * 16]);
    expect(lote.estiloDe?.terraLimiar).toBe(sis.uniforms.uChaoTerraLimiar.value);
    expect(lote.estiloTufos!.length).toBe(lote.tufos * PASSO_ESTILO);
    expect(lote.cartoes + lote.tufos + lote.estiloSumiram!).toBe(n0);
  });
});
