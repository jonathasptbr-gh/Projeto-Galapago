import { describe, expect, it } from 'vitest';
import {
  KELVIN_MEIA_ABERTURA, RAZAO_KELVIN, avancarEsteira, criarEsteira, forcasObstaculo, lambdaTransversal, localObstaculo,
  obstaculoB45Em, ondaEpicentroB45, proaAnimal, redemoinhosKarman, rotaDeNado, ruaDeKarman, tanAberturaB45, troncoNaAgua,
  type AguaNado, type Capsula, type Correnteza,
} from '../src/sim/agua_esteira';
import { avancarRastroAgua, criarRastroAgua, type AmostraRastro } from '../src/sim/agua_fluidez';
import { ESTILO_RASTRO_AGUA, atualizarFluidezAgua, materialAguaRasa } from '../src/agua_relevo_view';

const pedra: Capsula = { ax: -0.12, az: 0, bx: 0.12, bz: 0, r: 0.34 };
const rio = (v: number, ang = 0): Correnteza => ({ fx: Math.cos(ang), fz: Math.sin(ang), v });
const grau = 180 / Math.PI;

describe('B45 — obstáculo fixo na correnteza: padrão parado no objeto', () => {
  it('nenhuma crista se afasta para montante: rio acima só a almofada, igual em qualquer hora', () => {
    const f = rio(1);
    for (const t of [0, 0.37, 1.1, 2.9, 7.3]) {
      // Além da almofada, rio acima: nada (nem onda, nem espuma, nem redemoinho).
      for (let s = 0.8; s <= 4; s += 0.2) for (const lat of [-0.6, 0, 0.6]) {
        const p = obstaculoB45Em(-s, lat, pedra, f, t);
        expect(p.ondaV).toBe(0);
        expect(p.espuma).toBe(0);
        expect(p.redemoinho).toBe(0);
      }
      // A almofada não depende da hora (não é um anel andando).
      for (const d of [0.36, 0.45, 0.6]) {
        expect(obstaculoB45Em(-d, 0, pedra, f, t).almofada).toBeCloseTo(obstaculoB45Em(-d, 0, pedra, f, 0).almofada, 12);
      }
    }
    // A almofada existe no peito e some do lado de jusante.
    expect(obstaculoB45Em(-0.5, 0, pedra, f).almofada).toBeGreaterThan(0.5);
    expect(obstaculoB45Em(0.6, 0, pedra, f).almofada).toBe(0);
  });

  it('as ondas do V e as transversais são estacionárias (não dependem do tempo)', () => {
    const f = rio(1.1);
    for (const [x, z] of [[1.5, 0.75], [3, 1.1], [2.2, -0.9], [4, 0.2], [1, 0]] as const) {
      const a = obstaculoB45Em(x, z, pedra, f, 0.2), b = obstaculoB45Em(x, z, pedra, f, 5.7);
      expect(b.ondaV).toBeCloseTo(a.ondaV, 12);
      expect(b.transversal).toBeCloseTo(a.transversal, 12);
    }
  });

  it('o V está preso ao objeto: anda e gira com ele, vértice nas pontas laterais, braços abrindo rio abaixo', () => {
    const f = rio(1.2);
    const movida: Capsula = { ax: pedra.ax + 7, az: pedra.az - 3, bx: pedra.bx + 7, bz: pedra.bz - 3, r: pedra.r };
    for (const [x, z] of [[1.5, 0.7], [3, -1.2], [0.4, 0.5]] as const) {
      expect(obstaculoB45Em(x + 7, z - 3, movida, f, 1).ondaV).toBeCloseTo(obstaculoB45Em(x, z, pedra, f, 1).ondaV, 10);
    }
    // Girar a correnteza 90°: o mesmo padrão girado.
    const g = rio(1.2, Math.PI / 2);
    const girada: Capsula = { ax: 0, az: -0.12, bx: 0, bz: 0.12, r: 0.34 };
    expect(obstaculoB45Em(-0.7, 1.5, girada, g, 1).ondaV).toBeCloseTo(obstaculoB45Em(1.5, 0.7, pedra, f, 1).ondaV, 10);
    // A crista do braço: a linha |lat| = 0,8·meia + sd·tg(α), rio abaixo; fora dela, quase nada.
    const sd = 2;
    const o = localObstaculo(0, 0, pedra, f);
    const latCrista = o.meia * 0.8 + sd * tanAberturaB45(f.v);
    const sx = sd + pedra.r * 0.6;
    expect(obstaculoB45Em(sx, latCrista, pedra, f).ondaV).toBeGreaterThan(0.2);
    expect(obstaculoB45Em(sx, -latCrista, pedra, f).ondaV).toBeGreaterThan(0.2);
    expect(Math.abs(obstaculoB45Em(sx, latCrista + 0.4, pedra, f).ondaV)).toBeLessThan(0.01);
  });

  it('Kelvin no rio comum, mais fechado e forte no rápido; rio lento quase sem V, só leve esteira', () => {
    expect(Math.atan(tanAberturaB45(0.5)) * grau).toBeCloseTo(19.5, 0);
    expect(Math.atan(tanAberturaB45(1.6)) * grau).toBeLessThan(12.5);
    expect(tanAberturaB45(1.2)).toBeLessThan(tanAberturaB45(0.8));
    const lento = forcasObstaculo(0.32), rapido = forcasObstaculo(1.4);
    expect(lento.v).toBeLessThan(0.01);
    expect(lento.esteira).toBeGreaterThan(0.2);
    expect(rapido.v).toBe(1);
    let maxV = 0, maxE = 0;
    for (let x = 0; x < 5; x += 0.1) for (let z = -2; z <= 2; z += 0.1) {
      const p = obstaculoB45Em(x, z, pedra, rio(0.32), 3);
      maxV = Math.max(maxV, Math.abs(p.ondaV));
      maxE = Math.max(maxE, p.esteira);
    }
    expect(maxV).toBeLessThan(0.01);
    expect(maxE).toBeGreaterThan(0.1);
    // λ das transversais: 2πv²/g.
    expect(lambdaTransversal(1)).toBeCloseTo(2 * Math.PI / 9.8, 6);
  });

  it('a esteira deriva rio abaixo: redemoinhos alternados de von Kármán descendo a 0,85 v', () => {
    const f = rio(1);
    const D = 2 * (0.12 + 0.34);
    const { a, b, uc } = ruaDeKarman(D, f.v);
    expect(a).toBeCloseTo(4.25 * D, 6);
    expect(b).toBeCloseTo(0.28 * a, 6);
    expect(uc).toBeCloseTo(0.85, 6);
    const r0 = redemoinhosKarman(pedra, f, 3);
    const r1 = redemoinhosKarman(pedra, f, 3.4);
    expect(r0.length).toBeGreaterThan(1);
    // Os lados alternam e nenhum nasce rio acima da silhueta.
    for (let i = 1; i < r0.length; i++) expect(r0[i].lado).toBe(-r0[i - 1].lado);
    for (const r of [...r0, ...r1]) expect(r.sd).toBeGreaterThan(0);
    // O mesmo redemoinho 0,4 s depois: 0,34 u rio abaixo, do mesmo lado.
    const par = r1.find((r) => Math.abs(r.sd - r0[1].sd - 0.34) < 1e-9);
    expect(par?.lado).toBe(r0[1].lado);
    expect(par!.vive).toBeLessThan(r0[1].vive);
  });

  it('tronco deitado: a almofada corre ao longo de toda a face de montante', () => {
    // Da margem (z = 2) para dentro do rio, a 35° da correnteza (+x).
    const ang = -55 / grau;
    const tronco: Capsula = { ax: 0, az: 2, bx: Math.cos(ang) * 4, bz: 2 + Math.sin(ang) * 4, r: 0.15 };
    const f = rio(0.9);
    const ux = Math.cos(ang), uz = Math.sin(ang);
    // Normal da face que olha rio acima (−x).
    const nx = uz, nz = -ux;
    for (const t of [0.15, 0.4, 0.65, 0.9]) {
      const px = tronco.ax + (tronco.bx - tronco.ax) * t, pz = tronco.az + (tronco.bz - tronco.az) * t;
      const sinal = nx * f.fx + nz * f.fz < 0 ? 1 : -1;
      const montante = obstaculoB45Em(px + sinal * nx * 0.22, pz + sinal * nz * 0.22, tronco, f);
      const jusante = obstaculoB45Em(px - sinal * nx * 0.22, pz - sinal * nz * 0.22, tronco, f);
      expect(montante.almofada).toBeGreaterThan(0.3);
      expect(jusante.almofada).toBe(0);
    }
  });
});

describe('B45 — o animal: Kelvin no referencial da água', () => {
  /** Anda (vx, vz) u/s por T s, com a correnteza (cx, cz); amostras a 30 Hz. */
  function trajeto(vx: number, vz: number, cx: number, cz: number, T = 3) {
    let h = criarRastroAgua(), e = criarEsteira();
    let x = 0, z = 0, t = 0;
    for (; t <= T + 1e-9; t += 1 / 30) {
      const ox = Math.hypot(vx, vz) > 0 ? vx : -cx || 1, oz = Math.hypot(vx, vz) > 0 ? vz : -cz;
      const a: AmostraRastro = { x, z, tempo: t, profundidade: 0.6, correnteX: cx, correnteZ: cz, dirX: ox, dirZ: oz };
      h = avancarRastroAgua(h, a);
      e = avancarEsteira(e, { x, z, tempo: t, profundidade: 0.6, correnteX: cx, correnteZ: cz, olharX: ox, olharZ: oz });
      x += vx / 30; z += vz / 30;
    }
    return { h, e, x: x - vx / 30, z: z - vz / 30, t: t - 1 / 30 };
  }
  const campo = (h: ReturnType<typeof trajeto>['h'], x: number, z: number, t: number): number =>
    Math.max(0, ...h.epicentros.map((ep) => ondaEpicentroB45(x, z, ep, t)));

  it('o envelope abre na meia-abertura de Kelvin, asin(1/3) ≈ 19,47°', () => {
    expect(RAZAO_KELVIN).toBeCloseTo(1 / 3, 12);
    expect(KELVIN_MEIA_ABERTURA * grau).toBeCloseTo(19.47, 2);
    const { h, x, z, t } = trajeto(1.5, 0, 0, 0);
    // A cada distância atrás da proa, a lateral da crista mais forte.
    const angs: number[] = [];
    for (const atras of [1.2, 1.8, 2.4]) {
      let melhor = 0, latM = 0;
      for (let lat = 0; lat <= 1.5; lat += 0.01) {
        const v = campo(h, x + 0.45 - atras, z + lat, t);
        if (v > melhor) { melhor = v; latM = lat; }
      }
      expect(melhor).toBeGreaterThan(0.1);
      angs.push(Math.atan2(latM, atras) * grau);
    }
    // Ângulo pela inclinação da crista (desconta o raio inicial de 0,18 u).
    const inclinacao = Math.atan((angs[2] - angs[0]) === 0 ? 0 : (Math.tan(angs[2] / grau) * 2.4 - Math.tan(angs[0] / grau) * 1.2) / 1.2) * grau;
    expect(inclinacao).toBeGreaterThan(16);
    expect(inclinacao).toBeLessThan(23);
  });

  it('no rio, os epicentros e o anel do animal parado descem com a correnteza', () => {
    const { h, e } = trajeto(0, 0, 0.9, 0, 2);
    // Parado no rio: a água passa por ele (relativa = −correnteza), proa rio acima.
    expect(h.epicentros.length).toBeGreaterThan(0);
    for (const ep of h.epicentros) { expect(ep.cx).toBeCloseTo(0.9, 9); expect(ep.cz).toBe(0); }
    const p = proaAnimal(e, -1, 0)!;
    expect(p.dirX).toBeCloseTo(-1, 2);
    expect(p.x).toBeLessThan(0);
    expect(p.forca).toBeGreaterThan(0.5);
    // Um epicentro isolado: o centro da crista 1 s depois está 0,9 u rio abaixo.
    const ep = { x: 0, z: 0, t0: 0, forca: 1, dx: 0, dz: 0, cx: 0.9, cz: 0 };
    const pico = (t: number, q = ep): number => {
      let m = 0, xm = 0;
      for (let x = -3; x <= 3; x += 0.01) {
        // Na lateral (z = raio do anel): o centro é o x de pico.
        const v = ondaEpicentroB45(x, 0.18 + 0.65 * t, q, t);
        if (v > m) { m = v; xm = x; }
      }
      return xm;
    };
    expect(pico(1)).toBeCloseTo(0.9, 1);
    expect(pico(2)).toBeCloseTo(1.8, 1);
    // A água parada não leva nada.
    expect(pico(1, { ...ep, cx: 0 })).toBeCloseTo(0, 1);
  });

  it('nadando rio acima: o V fica preso ao animal (vértice no peito) e a força vem da velocidade relativa à água', () => {
    const contra = trajeto(-0.6, 0, 0.9, 0);
    const aFavor = trajeto(1.4, 0, 0.9, 0);
    expect(Math.hypot(contra.e.relX, contra.e.relZ)).toBeCloseTo(1.5, 1);
    expect(Math.hypot(aFavor.e.relX, aFavor.e.relZ)).toBeLessThan(0.6);
    const pc = proaAnimal(contra.e, -1, 0)!, pf = proaAnimal(aFavor.e, 1, 0);
    expect(pc.forca).toBeGreaterThan(pf?.forca ?? 0);
    // Rio acima a crista mais forte atrás do animal está a ~19,5° do eixo dele.
    let melhor = 0, latM = 0;
    for (let lat = 0; lat <= 1.2; lat += 0.01) {
      const v = campo(contra.h, contra.x - 0.45 + 1.8, lat, contra.t);
      if (v > melhor) { melhor = v; latM = lat; }
    }
    expect(melhor).toBeGreaterThan(0.1);
    expect(Math.atan2(latM, 1.8) * grau).toBeGreaterThan(14);
    expect(Math.atan2(latM, 1.8) * grau).toBeLessThan(26);
  });

  it('seco: sem proa', () => {
    let e = criarEsteira();
    for (let t = 0; t < 1; t += 1 / 30) e = avancarEsteira(e, { x: t, z: 0, tempo: t, profundidade: 0, correnteX: 0, correnteZ: 0, olharX: 1, olharZ: 0 });
    expect(proaAnimal(e, 1, 0)).toBeNull();
  });
});

describe('B45 — shader, uniforms e botões', () => {
  it('o B45 usa os mesmos uniforms (modo 2), a proa no lugar do V do peito e os anéis só na água parada', () => {
    const mat = materialAguaRasa(undefined, { contorno: true });
    const shader = {
      uniforms: {} as Record<string, unknown>,
      vertexShader: '#include <common>\n#include <begin_vertex>',
      fragmentShader: '#include <common>\n#include <color_fragment>\n' +
        'vec3 outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + totalEmissiveRadiance;',
    };
    mat.onBeforeCompile(shader as never, undefined as never);
    const f = shader.fragmentShader;
    expect(f).toContain('float aguaObstaculoB45(vec2 p, vec2 a, vec2 b, float r, vec2 f, float v, float t, float sal, inout vec2 incl)');
    expect(f).toContain('if (rB45) {');
    expect(f).toContain('} else if (uAguaR8.x > 0.5) {');
    // No rio, nenhum anel de contato que se abre (só onde a água para).
    expect(f).toContain('aguaAneisContato(d0, uAguaTempo, 1.6, 0.9) * 0.45 * parada');
    // O epicentro do B45 deriva com a correnteza onde nasceu e abre a 1/3 de |U|.
    expect(f).toContain('vec2 deriva = rB45 ? ed4.zw');
    expect(f).toContain(`vRel * ${RAZAO_KELVIN.toFixed(4)}`);
    // Anéis do animal parado descem com a água (1·v).
    expect(f).toContain('uAguaCriatura.xy - uAguaCriaFlu.xy * idade;');
    // Nenhum smoothstep invertido (indefinido no GLSL ES) na função nova.
    const fn = f.slice(f.indexOf('float aguaObstaculoB45('), f.indexOf('// B2 (revisão da A4)'));
    for (const m of fn.matchAll(/smoothstep\(\s*(-?[\d.]+)\s*,\s*(-?[\d.]+)\s*,/g)) expect(Number(m[1])).toBeLessThan(Number(m[2]));
    // Sem uniform nova: as mesmas do R8.
    const u = shader.uniforms as Record<string, { value: unknown }>;
    ESTILO_RASTRO_AGUA.modo = 'b45';
    atualizarFluidezAgua({ chuva: 0, criatura: null, obstaculos: [], epicentros: [
      { x: 1, z: 2, t0: 3, forca: 1, tipo: 'passo', dx: 1, dz: 0, cx: 0.5, cz: -0.2 }],
    esteira: { x: 10, z: 10, dirX: 1, dirZ: 0, forcaV: 0, velRel: 0, forcaAneis: 0.4, t0Aneis: 2,
      correnteX: 0.5, correnteZ: 0, olharX: 1, olharZ: 0, proa: { x: 9.6, z: 10, dirX: -1, dirZ: 0, forca: 0.7, velRel: 0.5 } } });
    expect(u.uAguaR8.value).toMatchObject({ x: 2 });
    expect(u.uAguaCriaV.value).toMatchObject({ x: 9.6, y: 10, z: -1, w: 0 });
    expect(u.uAguaCriaV2.value).toMatchObject({ x: 0.7, y: 0.5, z: 0.4, w: 2 });
    expect((u.uAguaEpicentrosDir.value as { z: number; w: number }[])[0]).toMatchObject({ z: 0.5, w: -0.2 });
    ESTILO_RASTRO_AGUA.modo = 'r8';
    atualizarFluidezAgua({ chuva: 0, criatura: null, obstaculos: [], epicentros: [] });
    expect(u.uAguaR8.value).toMatchObject({ x: 1 });
    ESTILO_RASTRO_AGUA.modo = 'b45';
  });

  it('LOBO NO TRONCO NA ÁGUA e o trecho de nado (rio acima no rio; água parada no lago)', () => {
    const cap = { ax: 0, az: 0, bx: 3, bz: 0, r: 0.15 };
    const lista = [
      { cap, corr: { fx: 0, fz: 1, v: 0.4 }, pedra: false },
      { cap, corr: { fx: 0, fz: 1, v: 1.2 }, pedra: true },
      { cap, corr: { fx: 0, fz: 1, v: 0.9 }, pedra: false },
    ];
    expect(troncoNaAgua(lista)).toBe(lista[2]);
    expect(troncoNaAgua([lista[1]])).toBeNull();
    // Mais tronco dentro d'água vence o rio mais rápido; menos de um terço na água não conta.
    const longe = { cap: { ax: 10, az: 0, bx: 13, bz: 0, r: 0.15 }, corr: { fx: 0, fz: 1, v: 0.5 }, pedra: false };
    const molhado = (x: number): boolean => x >= 10 || x < 0.7;
    expect(troncoNaAgua([...lista, longe], molhado)).toBe(longe);
    expect(troncoNaAgua(lista, molhado)).toBe(lista[2]);
    expect(troncoNaAgua(lista, () => false)).toBeNull();
    // Rio de 6 u de largura em x ∈ [0, 6], correndo para +z a 0,8 u/s; lago em x ∈ [20, 30].
    const agua = (x: number, z: number): AguaNado | null => {
      if (x >= 0 && x <= 6 && Math.abs(z) < 30) return { prof: 0.6, v: 0.8, fx: 0, fz: 1 };
      if (x >= 20 && x <= 30 && Math.abs(z) < 5) return { prof: 0.6, v: 0, fx: 0, fz: 0 };
      return null;
    };
    const r = rotaDeNado(agua, 3, 0, true)!;
    expect(r.v).toBeCloseTo(0.8, 6);
    // Rio acima: −z.
    expect(r.para[1] - r.de[1]).toBeLessThan(-2.5);
    const l = rotaDeNado(agua, 12, 0, false)!;
    expect(l.de[0]).toBeGreaterThanOrEqual(20);
    expect(Math.hypot(l.para[0] - l.de[0], l.para[1] - l.de[1])).toBeGreaterThanOrEqual(3);
    expect(rotaDeNado(() => null, 0, 0, true, 5)).toBeNull();
  });
});
