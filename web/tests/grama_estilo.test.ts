import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import estiloJson from '../../dados/estilo.json';
import superficieJson from '../../dados/superficie.json';
import { lerEstilo } from '../src/estilo';
import { GLSL_ESTILO_CHAO } from '../src/estilo_chao';
import {
  PASSO_ESTILO,
  estiloCampo,
  estiloQuente,
  estiloSome,
  estiloRala,
  estiloTerra,
  type ParamsEstiloGrama,
} from '../src/sim/grama_estilo';
import { chaveDoPe } from '../src/sim/grama_borda';
import { estilizarCamada } from './apoio/de_uma_vez';
import { TOM_MAXIMO, quenteNoLugar, tomDoChunk } from '../src/sim/mapa/estilo_no_lugar';
import { TAMANHO_CHUNK } from '../src/sim/mapa/campo';
import { RESOLUCAO_RELEVO } from '../src/sim/mapa/relevo';
import { gerarChunkRelevo } from '../src/sim/mapa/relevo_chunk';
import { comBiomasRelevo, geometriaTerrenoRelevo } from '../src/terreno_relevo_view';
import { criarChao } from '../src/chao_view';
import { buffersDoLote, gramaDosChunks } from '../src/sim/mapa/grama_chunk';
import { tomDosMontes } from '../src/sim/mapa/grama_alta';
import { criarSistemaGrama } from '../src/grama_view';
import { terraDaTrilha } from '../src/sim/mapa/mata_zonas';
import { lugarDaMata } from './apoio/lugares_mata_zonas';
import { materiaisDaGrama } from './apoio/grama';
import { compilar } from './apoio/shader';

/**
 * L2.3 — estilo estático da grama por instância. Prova por leitura e conta:
 * (1) o JS de `sim/grama_estilo` é bit a bit a transcrição LITERAL do GLSL
 * de `estilo_chao` em float32; (2) quantas instâncias trocariam de `some`
 * numa GPU que contraia em FMA ou divida pelo recíproco (P3); (3) o lote
 * perde só as instâncias apagadas, na mesma ordem, com y e extensão de
 * antes (C7); (4) a vista monta o atributo e o programa o lê.
 * A imagem não é provada aqui (captura pontual à parte).
 */

const PARAMS: ParamsEstiloGrama = lerEstilo(estiloJson).chao;
const F = Math.fround;

// --- GLSL literal em float32 ------------------------------------------------
// Cada função abaixo é a linha do `GLSL_ESTILO_CHAO` com os tipos do GLSL
// (vec2/vec3 componente a componente) e arredondamento float32 em cada operação. As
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
  // float estiloHash(vec2 p)
  const estiloHash = (px: number, py: number): number => {
    // vec3 p3 = fract(vec3(p.xyx) * 0.1031)
    const x = fract(mul(px, c(0.1031)));
    const y = fract(mul(py, c(0.1031)));
    const z = x;
    // dot(p3, p3.yzx + 33.33), com dot(a, b) = a.x*b.x + a.y*b.y + a.z*b.z
    const d = mad(z, add(x, c(33.33)), mad(y, add(z, c(33.33)), mul(x, add(y, c(33.33)))));
    // p3 += d; fract((p3.x + p3.y) * p3.z)
    return fract(mul(add(add(x, d), add(y, d)), add(z, d)));
  };
  // float estiloRuido(vec2 p)
  const estiloRuido = (px: number, py: number): number => {
    const ix = floor(px), iy = floor(py);
    // f * f * (3.0 - 2.0 * f)
    const curva = (v: number): number => mul(mul(v, v), mad(-2, v, 3));
    const fx = curva(fract(px)), fy = curva(fract(py));
    // Os quatro cantos em mod(·, 289.0).
    const x0 = mod(ix, c(289)), x1 = mod(add(ix, 1), c(289));
    const y0 = mod(iy, c(289)), y1 = mod(add(iy, 1), c(289));
    const a = estiloHash(x0, y0);
    const b = estiloHash(x1, y0);
    const cc = estiloHash(x0, y1);
    const d = estiloHash(x1, y1);
    return mix(mix(a, b, fx), mix(cc, d, fx), fy);
  };
  // float estiloQuente(vec2 xz)
  const quente = (xz: V, escala: number): number => {
    const px = mul(xz[0], F(escala)), py = mul(xz[1], F(escala));
    const n = mad(estiloRuido(mad(px, c(2.3), c(7.1)), mad(py, c(2.3), c(7.1))), c(0.35), mul(estiloRuido(px, py), c(0.65)));
    return smoothstep(c(0.3), c(0.7), n);
  };
  // float estiloTerra(vec2 xz)
  const terra = (xz: V, escala: number, limiar: number): number => {
    const px = mad(xz[0], F(escala), c(31.7)), py = mad(xz[1], F(escala), c(12.3));
    const n = mad(estiloRuido(mad(px, c(2.7), c(3.3)), mad(py, c(2.7), c(3.3))), c(0.3), mul(estiloRuido(px, py), c(0.7)));
    const l = F(limiar);
    return smoothstep(l, add(l, c(0.12)), n);
  };
  // A regra da clareira, no GLSL: step(estiloHash(base * 1.37 + vec2(5.1, 9.7)), terra)
  const some = (xz: V, t: number): number => {
    const h = estiloHash(mad(xz[0], c(1.37), c(5.1)), mad(xz[1], c(1.37), c(9.7)));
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

describe('estilo da grama por instância', () => {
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
      // A segunda parcela só falta onde nem o máximo dela (0,3) chega ao limiar: a conta é a mesma.
      'float n = estiloRuido(p) * 0.7;',
      'if (n + 0.3 <= uChaoTerraLimiar) return vec2(0.0);',
      'n += estiloRuido(p * 2.7 + 3.3) * 0.3;',
      'return vec2(smoothstep(uChaoTerraLimiar, uChaoTerraLimiar + 0.12, n), smoothstep(uChaoTerraLimiar, uChaoTerraLimiar + 0.155, n));',
      // A mancha do campo: o chão a faz no pixel, com os números do preparo do fio.
      'float estiloCampo(vec2 xz) { return smoothstep(0.25, 0.75, estiloRuido(xz * vec2(0.55, 0.8) + 7.3) * 0.65 + estiloRuido(xz * vec2(1.7, 2.3) + 31.0) * 0.35); }',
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
    let divergencias = 0;
    let primeira = '';
    // Perto da origem (onde o jogo anda) e longe (precisão de float32 pior).
    for (const [qtd, raio] of [[150_000, 2048], [50_000, 60_000]] as const) {
      const pts = amostra(qtd, raio, raio);
      for (let i = 0; i < qtd; i++) {
        const x = pts[i * 2];
        const z = pts[i * 2 + 1];
        const q = estiloQuente(x, z, PARAMS);
        const t = estiloTerra(x, z, PARAMS);
        const s = estiloSome(x, z, t);
        if (!Object.is(q, literal.quente([x, z], PARAMS.manchaEscala))
          || !Object.is(t, literal.terra([x, z], PARAMS.terraEscala, PARAMS.terraLimiar))
          || !Object.is(s, literal.some([x, z], t))) {
          divergencias++;
          primeira ||= `${x}, ${z}: quente ${q}, terra ${t}, some ${s}`;
        }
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
    expect(divergencias, primeira).toBe(0);
    expect(n).toBe(200_000);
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
  });

  it('o lote real perde só as instâncias apagadas, na mesma ordem, com y, extensão e cortes coerentes', () => {
    const lista: Array<[number, number]> = [];
    for (let cx = 7; cx < 10; cx++) for (let cz = 10; cz < 13; cz++) lista.push([cx, cz]);
    const crus = gramaDosChunks(lista, 42);
    const est = gramaDosChunks(lista, 42, undefined, undefined, PARAMS);
    const fma = glsl({ fma: true, recip: false });
    const noLugar = quenteNoLugar(42); // B87: o monte alto puxa o tom
    let antes = 0;
    let saiu = 0;
    let trocasFma = 0;
    let qFma = 0;
    let dMaxFma = 0;
    let tFmaN = 0;
    let erradas = 0;
    let primeira = '';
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
          // LC10: quem some é decidido pela faixa rala, que nunca passa da do chão.
          const r = estiloRala(x, z, PARAMS);
          expect(r).toBeLessThanOrEqual(t);
          // LC5b: a planta da borda, que avança pela terra, fica.
          const daBorda = a.peNaLama?.get(chaveDoPe(x, z)), s = t > 0 && daBorda === undefined ? estiloSome(x, z, r) : 0;
          const tFma = fma.terra([x, z], PARAMS.terraEscala, PARAMS.terraLimiar);
          if (fma.some([x, z], tFma) !== estiloSome(x, z, t)) trocasFma++;
          const q = estiloQuente(x, z, PARAMS);
          const dq = Math.abs(fma.quente([x, z], PARAMS.manchaEscala) - q);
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
          let certa = j >= cb[sb] && j < cb[sb + 1] && Object.is(eb[j * PASSO_ESTILO], Math.fround(noLugar(q, x, z))) && Object.is(eb[j * PASSO_ESTILO + 2], Math.fround(estiloCampo(x, z)));
          // Na beira da trilha e na da água a terra vai negativa: o pé leva a cor dela, e o fio não encurta.
          const terra = eb[j * PASSO_ESTILO + 1];
          const naLama = daBorda ?? 0;
          certa &&= daBorda !== undefined || terra < 0 ? -terra >= naLama - 1e-6 && (terraDaTrilha(x, z, 42) > 0.1 || Math.abs(naLama + terra) < 1e-6) : Object.is(terra, t);
          for (let e = 0; e < 16; e++) certa &&= Object.is(mb[j * 16 + e], ma[i * 16 + e]);
          if (!certa) {
            erradas++;
            primeira ||= `chunk ${lista[k]}, instância ${i} → ${j}`;
          }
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
    expect(erradas, primeira).toBe(0);
    // Nas coordenadas do jogo o FMA mexe o quente/terra de leve (sem salto do fract).
    expect(dMaxFma).toBeLessThan(0.05);
    expect(antes).toBeGreaterThan(10_000);
    expect(saiu).toBeGreaterThan(0);
    expect(trocasFma / antes).toBeLessThan(0.01);
  });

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

  it('a sombra do bosque só escurece a grama, sempre mais verde que vermelha e que azul', () => {
    const { cartoes, tufos } = materiaisDaGrama(criarSistemaGrama({}, superficieJson));
    for (const m of [cartoes, tufos]) {
      const [, r, g, b] = compilar(m).fragmentShader.match(/mix\(vec3\(1\.0\), vec3\(([\d.]+), ([\d.]+), ([\d.]+)\), clamp\(-vQuente, 0\.0, 1\.0\)\)/)!.map(Number);
      expect(g).toBeLessThan(1);
      expect(g).toBeGreaterThan(Math.max(r, b));
    }
  });

  it('a vista: geometria por malha com os MESMOS atributos de forma + aEstilo, o programa o lê, dispose sem soltar a forma', () => {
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
    // O shader lê o estilo do atributo (sem os hashes por vértice).
    const sh = compilar(malha.material as THREE.Material);
    expect(sh.vertexShader).toContain('attribute vec3 aEstilo;');
    expect(sh.vertexShader).toMatch(/vQuente = aEstilo\.x;\s+vCampo = corDoCampo\(aEstilo\.z\);\s+\/\/.*\s+float estiloTerraInst = max\(aEstilo\.y, 0\.0\);\s+vNaTerra = smoothstep\(0\.0, 0\.5, abs\(aEstilo\.y\)\) \+ max\(0\.0, -0\.5 - aEstilo\.y\);/);
    expect(sh.vertexShader).not.toContain('estiloQuente(gramaMundo.xz)');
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

  it('a vista estiliza igual ao preparo, com o tom do monte alto', () => {
    const sis = criarSistemaGrama({}, superficieJson), u = sis.uniforms;
    const p = { manchaEscala: u.uChaoManchaEscala.value as number, terraEscala: u.uChaoTerraEscala.value as number, terraLimiar: u.uChaoTerraLimiar.value as number };
    for (const semente of [42, 7, 1234]) {
      const chunks: Array<[number, number]> = [[4, 8], [5, 8], [4, 9], [5, 9]], tom = tomDosMontes(semente);
      const daVista = gramaDosChunks(chunks, semente), doPreparo = gramaDosChunks(chunks, semente, undefined, undefined, p);
      let noMonte = 0;
      daVista.forEach(({ cx, cz, lote }, k) => {
        sis.malhas(lote, [cx * 16, cz * 16]);
        expect(lote.estiloTufos).toEqual(doPreparo[k].lote.estiloTufos);
        expect(lote.estiloCartoes).toEqual(doPreparo[k].lote.estiloCartoes);
        for (let o = 0; o < lote.tufos * 16; o += 16) if (tom(lote.matrizesTufos[o + 12], lote.matrizesTufos[o + 14]) > 0.5) noMonte++;
      });
      expect(noMonte, `semente ${semente}`).toBeGreaterThan(20);
    }
  });
});

describe('o tom do lugar no piso', () => {
  /** O tom que o piso do chunk desenha no vértice, como o shader o refaz. */
  const doPiso = (t: Int8Array | null, i: number, quente: number): number =>
    (t ? quente * (1 + t[i * 2] / 127) + (t[i * 2 + 1] / 127) * TOM_MAXIMO : quente);
  const n = TAMANHO_CHUNK * RESOLUCAO_RELEVO + 1;

  it('é o da grama de cima, na mata, na serra e no campo, em várias sementes', () => {
    let mudam = 0, longe = 0, conta = 0;
    for (const s of [42, 7, 2026]) {
      const tom = quenteNoLugar(s);
      for (const [cx, cz] of [[-9, -3], [-8, -3], [1, 2], [9, -4], [-14, 13], [3, 3], [-42, -2]]) {
        const x0 = cx * TAMANHO_CHUNK, z0 = cz * TAMANHO_CHUNK, t = tomDoChunk(x0, z0, TAMANHO_CHUNK, RESOLUCAO_RELEVO, s);
        if (t) mudam++;
        for (let k = 0; k < n; k += 3) for (let i = 0; i < n; i += 3) for (const q of [0, 1]) {
          const certo = tom(q, x0 + i / RESOLUCAO_RELEVO, z0 + k / RESOLUCAO_RELEVO);
          conta++;
          if (Math.abs(doPiso(t, k * n + i, q) - certo) > 0.3) longe++;
        }
      }
    }
    expect(mudam).toBeGreaterThan(5);
    expect(longe / conta).toBeLessThan(0.01);
  });

  it('não tem emenda: os vizinhos concordam no vértice que dividem', () => {
    const chunk = (cx: number, cz: number): Int8Array | null => tomDoChunk(cx * TAMANHO_CHUNK, cz * TAMANHO_CHUNK, TAMANHO_CHUNK, RESOLUCAO_RELEVO, 42);
    let vistos = 0;
    for (let cx = -12; cx < -4; cx++) {
      const a = chunk(cx, -3), b = chunk(cx + 1, -3), c = chunk(cx, -2);
      for (let k = 0; k < n; k++) for (const q of [0, 1]) {
        expect(doPiso(a, k * n + n - 1, q)).toBeCloseTo(doPiso(b, k * n, q), 1);
        expect(doPiso(a, (n - 1) * n + k, q)).toBeCloseTo(doPiso(c, k, q), 1);
        if (a && b) vistos++;
      }
    }
    expect(vistos).toBeGreaterThan(100);
  });

  it('o pé do fio leva a cor da terra na beira da trilha, sem encurtar, e só ali', () => {
    let naBeira = 0, longe = 0;
    for (const s of [42, 7]) {
      const p = lugarDaMata('trilha', s, { x: 0, z: 0 })!;
      const [{ lote: l }] = gramaDosChunks([[Math.floor(p.x / TAMANHO_CHUNK), Math.floor(p.z / TAMANHO_CHUNK)]], s, undefined, undefined, PARAMS);
      for (const [m, e] of [[l.matrizesCartoes, l.estiloCartoes!], [l.matrizesTufos, l.estiloTufos!]]) for (let i = 0; i * PASSO_ESTILO < e.length; i++) {
        const terra = terraDaTrilha(m[16 * i + 12], m[16 * i + 14], s), pe = e[i * PASSO_ESTILO + 1];
        if (terra < 0.1 && !l.peNaLama?.has(chaveDoPe(m[16 * i + 12], m[16 * i + 14]))) { longe++; expect(pe).toBeGreaterThanOrEqual(0); }
        else if (terra > 0.3 && pe < -0.2) naBeira++;
      }
    }
    expect(naBeira).toBeGreaterThan(20);
    expect(longe).toBeGreaterThan(1000);
  });

  it('chega ao chão desenhado: o vértice e o material', () => {
    const geo = geometriaTerrenoRelevo(gerarChunkRelevo(-9, -3, 42)), atr = geo.getAttribute('tomChao');
    expect(atr.count).toBe(geo.getAttribute('position').count);
    let maior = 0;
    for (let i = 0; i < atr.count; i++) maior = Math.max(maior, Math.abs(atr.getY(i)));
    expect(maior).toBeGreaterThan(0.2);
    const mat = new THREE.MeshLambertMaterial();
    criarChao(mat, superficieJson);
    comBiomasRelevo(mat);
    const { vertexShader: v, fragmentShader: f } = compilar(mat);
    expect(v).toContain('vTomChao = tomChao;');
    expect(f).toContain('float quenteGrama = quenteChao * (1.0 + vTomChao.x) + vTomChao.y * 2.0;');
    // Declarado uma vez, antes do bioma que o desconta e do piso que o lê.
    expect(f.split('float pisoVerde').length - 1).toBe(1);
    for (const w of ['btOnde', 'laje * naLaje', 'dentroAgua', 'ondePraia', 'ondeBarranco']) expect(f).toContain(`pisoVerde *= 1.0 - ${w};`);
    expect(f).toContain('pisoVerde *= (1.0 - bvRecem) * (1.0 - musgo * naBeira);');
    // O piso nasce antes de qualquer desconto: o da montanha entra cedo, no lugar da linha da luz.
    expect(f.indexOf('pisoVerde = pesoFino.z + pesoFino.w;')).toBeLessThan(f.indexOf('pisoVerde *='));
    expect(f).toContain('pisoVerde *= 1.0 - noMonte * max(max(mtRocha, mtQueda), 0.3 + 0.3 * mtNoAlto);');
  });
});
