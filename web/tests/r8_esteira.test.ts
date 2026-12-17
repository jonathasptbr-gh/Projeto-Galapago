import { describe, expect, it } from 'vitest';
import {
  FRENTE_ESTEIRA, PERIODO_ANEIS, anelAnimal, avancarEsteira, correntezaNoObstaculo, criarEsteira, esteiraEm,
  forcaEsteira, forcaVAnimal, pedraNoRio, pontosPertoDaPedra, aberturaEsteira, type AmostraEsteira, type Capsula,
  type Correnteza, type EstadoEsteira,
} from '../src/sim/agua_esteira';
import { capsulaDoItem, obstaculosNaAgua, velocidadeCorrenteza } from '../src/sim/agua_fluidez';
import { ESTILO_RASTRO_AGUA, atualizarFluidezAgua, materialAguaRasa } from '../src/agua_relevo_view';
import {
  INTENSIDADES_RASTRO, TESTES_LIGA_DESLIGA, intensidadeRastroInicial, modoRastroInicial, proximaIntensidadeRastro,
  proximoModoRastro, rotuloIntensidadeRastro, rotuloModoRastro, rotuloRioPedra,
} from '../src/testes_versao';

const pedra: Capsula = { ax: -0.1, az: 0, bx: 0.1, bz: 0, r: 0.4 };
const corr = (ang: number, v: number): Correnteza => ({ fx: Math.cos(ang), fz: Math.sin(ang), v });
/** Ponto no braço do V: `s` rio abaixo da traseira, no lado `lado`. */
function noBraco(c: Capsula, f: Correnteza, k: number, s: number, lado: 1 | -1): [number, number] {
  const mx = (c.ax + c.bx) / 2, mz = (c.az + c.bz) / 2;
  const nx = -f.fz, nz = f.fx;
  const meia = Math.abs((c.ax - mx) * nx + (c.az - mz) * nz) + c.r;
  const traseira = Math.abs((c.ax - mx) * f.fx + (c.az - mz) * f.fz) + c.r * 0.5;
  const L = meia * 0.85 + s * aberturaEsteira(k);
  return [mx + f.fx * (traseira + s) + nx * L * lado, mz + f.fz * (traseira + s) + nz * L * lado];
}

describe('R8 — V de esteira preso à pedra e ao tronco', () => {
  it('o V fica alinhado à correnteza do objeto (gira junto com ela)', () => {
    for (const ang of [0, 0.7, 2, -2.6]) {
      const f = corr(ang, 1.1), k = forcaEsteira(f.v);
      for (const lado of [1, -1] as const) {
        const [x, z] = noBraco(pedra, f, k, 1.5, lado);
        expect(esteiraEm(x, z, pedra, f, k).bracos).toBeGreaterThan(0.3);
      }
      // Rio acima, à mesma distância, não há braço.
      const [x, z] = noBraco(pedra, f, k, 1.5, 1);
      expect(esteiraEm(-x, -z, pedra, f, k).bracos).toBe(0);
      // O mesmo ponto girado 90° (fora do V) quase não marca.
      expect(esteiraEm(-z, x, pedra, f, k).bracos).toBeLessThan(0.02);
    }
  });

  it('a espuma fica do lado de onde vem a água', () => {
    const f = corr(0.4, 1);
    const k = forcaEsteira(f.v);
    const d = pedra.r + 0.04;
    const redonda = { ax: 0, az: 0, bx: 0, bz: 0, r: pedra.r };
    const acima = esteiraEm(-f.fx * d, -f.fz * d, redonda, f, k).frente;
    const abaixo = esteiraEm(f.fx * d, f.fz * d, redonda, f, k).frente;
    expect(acima).toBeGreaterThan(0.6);
    expect(abaixo).toBeLessThan(0.05);
    // Longe da casca, nada de faixa.
    expect(esteiraEm(-f.fx * 1.5, -f.fz * 1.5, pedra, f, k).frente).toBe(0);
  });

  it('a intensidade cresce com a velocidade do rio (lago: nenhum V)', () => {
    expect(forcaEsteira(0)).toBe(0);
    let antes = -1;
    for (const v of [0.3, 0.6, 0.9, 1.15]) {
      const f = corr(0, v), k = forcaEsteira(v);
      expect(k).toBeGreaterThan(antes);
      antes = k;
      const [x, z] = noBraco(pedra, f, k, 1, 1);
      const e = esteiraEm(x, z, pedra, f, k);
      expect(e.espuma).toBeGreaterThan(0);
    }
    const lento = esteiraEm(...noBraco(pedra, corr(0, 0.35), forcaEsteira(0.35), 1, 1), pedra, corr(0, 0.35), forcaEsteira(0.35));
    const rapido = esteiraEm(...noBraco(pedra, corr(0, 1.5), forcaEsteira(1.5), 1, 1), pedra, corr(0, 1.5), forcaEsteira(1.5));
    expect(rapido.espuma).toBeGreaterThan(lento.espuma * 2);
  });

  it('a correnteza é a do OBJETO: pedra da beira (centro parado) pega o lado do rio', () => {
    // Beira em x < 0 (N2: velocidade zero), rio correndo para +Z em x > 0.
    const fluxo = (x: number): number[] | null => (x > 0.3 ? [0, 1, 1.2, 0] : x > -1 ? [0, 0, 0, 0] : null);
    const c = correntezaNoObstaculo(pedra, fluxo);
    expect(c.v).toBeCloseTo(1.2, 6);
    expect(c.fx).toBeCloseTo(0, 6);
    expect(c.fz).toBeCloseTo(1, 6);
    // Sem água corrente em volta: lago (v 0), sem direção inventada.
    expect(correntezaNoObstaculo(pedra, () => [0, 0, 0, 0])).toEqual({ fx: 0, fz: 0, v: 0 });
  });

  it('obstaculosNaAgua: tronco vira cápsula da raiz à ponta e leva a correnteza', () => {
    // Rio em x > 2 correndo para −Z; a raiz do tronco fica na beira seca (x = 0).
    const agua = (x: number): unknown => (x > 2 ? { direcao: { x: 0, y: -1 }, declive: 0.06, tipo: 'rio' } : null);
    const tronco = { tipo: 'tronco_caido', malha: 'Troncos_caidos', x: 0, z: 5, giro: 0, escala: [0.62, 0.62, 0.62] };
    const [o] = obstaculosNaAgua([tronco], agua);
    expect(o.cap).toBeDefined();
    expect(o.cap!.ax).toBeCloseTo(0, 6);
    expect(o.cap!.bx).toBeCloseTo(3.7 * 0.62, 6);
    expect(o.cap!.bz).toBeCloseTo(5, 6);
    expect(o.corr!.v).toBeCloseTo(velocidadeCorrenteza(0.06), 6);
    expect(o.corr!.fz).toBeCloseTo(-1, 6);
    expect(o.pedra).toBe(false);
    // O giro manda o +X local: giro π/2 → o tronco aponta para −Z.
    const c = capsulaDoItem({ ...tronco, giro: Math.PI / 2 });
    expect(c.bx).toBeCloseTo(0, 6);
    expect(c.bz).toBeCloseTo(5 - 3.7 * 0.62, 6);
  });

  it('o shader desenha o V pela cápsula e pela correnteza do objeto (uniforms)', () => {
    const mat = materialAguaRasa(undefined, { contorno: true });
    const shader = {
      uniforms: {} as Record<string, unknown>,
      vertexShader: '#include <common>\n#include <begin_vertex>',
      fragmentShader: '#include <common>\n#include <color_fragment>\n' +
        'vec3 outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + totalEmissiveRadiance;',
    };
    mat.onBeforeCompile(shader as never, undefined as never);
    const f = shader.fragmentShader;
    expect(f).toContain('float aguaEsteiraV(vec2 p, vec2 a, vec2 b, float r, vec2 f, float v, float k');
    // O V do obstáculo usa a correnteza do uniform (fl.xy), não a do fragmento (dirF).
    expect(f).toContain('aguaEsteiraV(vAguaXZ, sg.xy, sg.zw, fl.w, fl.xy, fl.z, kk');
    expect(f).toContain('if (uAguaR8.x > 0.5)');
    // Nenhum smoothstep invertido (indefinido no GLSL ES) na função nova.
    const fn = f.slice(f.indexOf('float aguaEsteiraV('), f.indexOf('// B2 (revisão da A4)'));
    expect(fn).not.toMatch(/smoothstep\(L \+ wA/);
    ESTILO_RASTRO_AGUA.modo = 'r8';
    ESTILO_RASTRO_AGUA.ganho = 1.5;
    atualizarFluidezAgua({ chuva: 0, criatura: null, epicentros: [], obstaculos: [
      { x: 1, z: 2, raio: 0.5, cap: { ax: 1, az: 2, bx: 3, bz: 2, r: 0.2 }, corr: { fx: 0, fz: 1, v: 1.1 } },
      { x: 5, z: 6, raio: 0.4 },
    ], esteira: { x: 10, z: 10, dirX: 1, dirZ: 0, forcaV: 0.8, velRel: 1, forcaAneis: 0, t0Aneis: 3,
      correnteX: 0, correnteZ: 0.5, olharX: 2, olharZ: 0 } });
    const u = shader.uniforms as Record<string, { value: unknown }>;
    const seg = u.uAguaObstSeg.value as { x: number; y: number; z: number; w: number }[];
    const flu = u.uAguaObstFlu.value as { x: number; y: number; z: number; w: number }[];
    expect(seg[0]).toMatchObject({ x: 1, y: 2, z: 3, w: 2 });
    expect(flu[0]).toMatchObject({ x: 0, y: 1, z: 1.1, w: 0.2 });
    // Sem cápsula: o círculo, parado.
    expect(seg[1]).toMatchObject({ x: 5, y: 6, z: 5, w: 6 });
    expect(flu[1].z).toBe(0);
    expect(u.uAguaR8.value).toMatchObject({ x: 1, y: 1.5 });
    expect(u.uAguaCriaV.value).toMatchObject({ x: 10 + FRENTE_ESTEIRA, y: 10, z: 1, w: 0 });
    expect(u.uAguaCriaFlu.value).toMatchObject({ x: 0, y: 0.5, z: 1, w: 0 });
    ESTILO_RASTRO_AGUA.modo = 'antigo';
    atualizarFluidezAgua({ chuva: 0, criatura: null, obstaculos: [], epicentros: [] });
    expect(u.uAguaR8.value).toMatchObject({ x: 0 });
    expect((u.uAguaCriaV2.value as { x: number }).x).toBe(0);
    ESTILO_RASTRO_AGUA.modo = 'b45';
    ESTILO_RASTRO_AGUA.ganho = 1;
  });
});

describe('R8 — o animal: V andando ou nadando, anéis parado', () => {
  const passo = (e: EstadoEsteira, a: Partial<AmostraEsteira> & { x: number; z: number; tempo: number }): EstadoEsteira =>
    avancarEsteira(e, { profundidade: 0.3, correnteX: 0, correnteZ: 0, olharX: 0, olharZ: 1, ...a });

  it('andando na água: V aceso, na direção do passo, sem anéis', () => {
    let e = criarEsteira();
    for (let i = 0; i <= 60; i++) e = passo(e, { x: i * 0.02, z: 0, tempo: i / 60, olharX: 1, olharZ: 0 });
    expect(forcaVAnimal(e)).toBeGreaterThan(0.6);
    expect(e.forcaAneis).toBeLessThan(0.05);
    expect(e.dirX).toBeCloseTo(1, 2);
    expect(e.velRel).toBeCloseTo(1.2, 1);
    // O V do animal fica atrás dele: braços em −X do peito, nada à frente.
    const f = { fx: -e.dirX, fz: -e.dirZ, v: e.velRel };
    const peito = { ax: e.x + FRENTE_ESTEIRA, az: 0, bx: e.x + FRENTE_ESTEIRA, bz: 0, r: 0.16 };
    const k = forcaVAnimal(e);
    expect(esteiraEm(...noBraco(peito, f, k, 1.2, 1), peito, f, k).bracos).toBeGreaterThan(0.3);
    expect(esteiraEm(e.x + 2, 0.6, peito, f, k).bracos).toBe(0);
  });

  it('nadando contra a corrente: o V segue a água que passa por ele', () => {
    let e = criarEsteira();
    // Anda para +Z devagar, a água desce para −Z: o V aponta para +Z.
    for (let i = 0; i <= 60; i++) e = passo(e, { x: 0, z: i * 0.005, tempo: i / 60, correnteX: 0, correnteZ: -1 });
    expect(e.dirZ).toBeGreaterThan(0.95);
    expect(e.velRel).toBeGreaterThan(1);
  });

  it('parado: os anéis acendem e abrem, o V apaga', () => {
    let e = criarEsteira();
    for (let i = 0; i <= 30; i++) e = passo(e, { x: i * 0.02, z: 0, tempo: i / 60 });
    const tParou = 31 / 60;
    for (let i = 31; i <= 150; i++) e = passo(e, { x: 0.6, z: 0, tempo: i / 60 });
    expect(e.forcaAneis).toBeGreaterThan(0.95);
    expect(forcaVAnimal(e)).toBeLessThan(0.05);
    // Parou quando a velocidade filtrada caiu abaixo de ANDA_ESTEIRA (~0,25 s depois).
    expect(e.t0Aneis).toBeGreaterThanOrEqual(tParou);
    expect(e.t0Aneis).toBeLessThan(tParou + 0.35);
    // O anel abre: a crista mais nova está mais longe com o tempo.
    const t0 = e.t0Aneis;
    const crista = (t: number): number => {
      let melhor = 0, dm = 0;
      for (let d = 0.3; d < 1.3; d += 0.01) { const a = anelAnimal(d, t, t0); if (a > melhor) { melhor = a; dm = d; } }
      return dm;
    };
    expect(crista(t0 + 0.6)).toBeGreaterThan(crista(t0 + 0.2) + 0.15);
    expect(anelAnimal(0.35 + 0.55 * 0.3, t0 + 0.3, t0)).toBeGreaterThan(0.6);
    // Antes de parar não há anel.
    expect(anelAnimal(0.4, t0 - 0.5, t0)).toBe(0);
    // Novo anel a cada período.
    expect(anelAnimal(0.35, t0 + PERIODO_ANEIS, t0)).toBeGreaterThan(0.6);
  });

  it('seco, no ar ou teleporte: nada; o vau raso marca menos que o fundo', () => {
    let e = criarEsteira();
    for (let i = 0; i <= 60; i++) e = passo(e, { x: i * 0.02, z: 0, tempo: i / 60, profundidade: 0 });
    expect(forcaVAnimal(e)).toBe(0);
    expect(e.forcaAneis).toBe(0);
    let n = criarEsteira();
    for (let i = 0; i <= 60; i++) n = passo(n, { x: i * 0.02, z: 0, tempo: i / 60, noAr: true });
    expect(forcaVAnimal(n)).toBe(0);
    const pulo = passo(n, { x: 50, z: 0, tempo: 61 / 60 });
    expect(pulo.forcaV).toBe(0);
    const ate = (prof: number): number => {
      let s = criarEsteira();
      for (let i = 0; i <= 60; i++) s = passo(s, { x: i * 0.02, z: 0, tempo: i / 60, profundidade: prof });
      return forcaVAnimal(s);
    };
    expect(ate(0.04)).toBeLessThan(ate(0.3));
    expect(ate(0.04)).toBeGreaterThan(0.35);
  });
});

describe('R8 — botões de teste', () => {
  it('RASTRO NA ÁGUA: B45/R8/ANTIGO e INTENSIDADE em 3 degraus', () => {
    // B45: o botão saiu do liga/desliga e virou três degraus (testes_versao).
    expect(TESTES_LIGA_DESLIGA.find((x) => x.botao === 'testeRastroAgua')).toBeUndefined();
    expect(proximoModoRastro('b45')).toBe('r8');
    expect(proximoModoRastro('r8')).toBe('antigo');
    expect(proximoModoRastro('antigo')).toBe('b45');
    expect(rotuloModoRastro('b45')).toBe('RASTRO NA ÁGUA: B45');
    expect(modoRastroInicial('', null)).toBe('b45');
    expect(modoRastroInicial('?rastroAgua=R8', 'antigo')).toBe('r8');
    expect(modoRastroInicial('', 'antigo')).toBe('antigo');
    expect(modoRastroInicial('?rastroAgua=1', null)).toBe('r8');
    expect(modoRastroInicial('?rastroAgua=0', null)).toBe('antigo');
    expect(INTENSIDADES_RASTRO.map((i) => i.nome)).toEqual(['SUAVE', 'MÉDIO', 'FORTE']);
    expect(proximaIntensidadeRastro(1)).toBe(1.5);
    expect(proximaIntensidadeRastro(1.5)).toBe(0.6);
    expect(proximaIntensidadeRastro(7)).toBe(1);
    expect(rotuloIntensidadeRastro(0.6)).toBe('INTENSIDADE DO RASTRO: SUAVE');
    expect(intensidadeRastroInicial('?intensidadeRastro=forte', '0.6')).toBe(1.5);
    expect(intensidadeRastroInicial('', 'medio')).toBe(1);
    expect(intensidadeRastroInicial('', '0.6')).toBe(0.6);
    expect(intensidadeRastroInicial('', null)).toBe(1);
  });

  it('LOBO NO RIO COM PEDRA: a pedra do rio mais rápido; o lobo ao lado dela', () => {
    const cap = { ax: 0, az: 0, bx: 0, bz: 0, r: 0.4 };
    const lista = [
      { x: 0, z: 0, raio: 0.4, cap, corr: { fx: 0, fz: 1, v: 0.2 }, pedra: true },
      { x: 9, z: 0, raio: 0.4, cap: { ...cap, ax: 9, bx: 9 }, corr: { fx: 0, fz: 1, v: 1.4 }, pedra: false },
      { x: 5, z: 0, raio: 0.4, cap: { ...cap, ax: 5, bx: 5 }, corr: { fx: 0, fz: 1, v: 0.9 }, pedra: true },
    ];
    expect(pedraNoRio(lista)).toBe(lista[2]);
    expect(pedraNoRio([lista[1]])).toBe(lista[1]);
    expect(pedraNoRio([lista[0]])).toBeNull();
    const [p] = pontosPertoDaPedra(lista[2]);
    // Ao lado (x), um pouco rio acima (−Z).
    expect(Math.abs(p[0] - 5)).toBeCloseTo(1.6, 6);
    expect(p[1]).toBeLessThan(0);
    expect(rotuloRioPedra()).toBe('LOBO NO RIO COM PEDRA');
    expect(rotuloRioPedra(null)).toBe('LOBO NO RIO COM PEDRA: NADA AQUI');
    expect(rotuloRioPedra(1.26, true)).toBe('LOBO NO RIO COM PEDRA: PEDRA · 1,3 U/S');
  });
});
