import { afterEach, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { createHash } from 'node:crypto';
import { ESTILO_RASTRO_AGUA, atualizarFluidezAgua, materialAguaRasa } from '../src/agua_relevo_view';
import { LACO_ANTIGO_HOJE, LACO_ANTIGO_LINHA } from '../src/agua_contorno_linha';
import { estadoChavesDaAgua } from '../src/agua_medicao';
import { OTIM } from '../src/otim';
import { TESTES_LIGA_DESLIGA, rotuloPedraFundura } from '../src/testes_versao';
import { LUGARES_GUIADOS } from '../src/testes_guiados';
import { aguaFixaEm } from '../src/sim/mapa/relevo';
import { obstaculosDoModo, obstaculosNaAgua, type ObstaculoAgua } from '../src/sim/agua_fluidez';
import { ALTURA_PEDRA, contornoAntigoEm, encontroRioLago, pedraPorFundura, secaoPedra, type Capsula } from '../src/sim/agua_esteira';

/**
 * AG1b — o CONTORNO NA LINHA D'ÁGUA (o AG1, revertido no acf498b) como
 * escolha isolada, desligada por padrão. Desligada, o programa da água é byte
 * a byte o de hoje e os uniforms dos obstáculos também; ligada, a espuma e o
 * anel do ANTIGO nascem na seção do objeto na linha d'água.
 */

type Shader = { uniforms: Record<string, { value: unknown }>; vertexShader: string; fragmentShader: string };
function compilar(mat: THREE.Material): Shader {
  const sh: Shader = { uniforms: {}, vertexShader: THREE.ShaderLib.lambert.vertexShader, fragmentShader: THREE.ShaderLib.lambert.fragmentShader };
  mat.onBeforeCompile(sh as never, null as never);
  return sh;
}
const hash = (s: string): string => createHash('sha256').update(s).digest('hex').slice(0, 16);
type V4 = { x: number; y: number; z: number; w: number };
const lago = (nivel: number) => (): unknown => ({ nivel });

afterEach(() => { OTIM.aguaContornoLinha = false; });

describe('AG1b — chave desligada: a água de hoje', () => {
  it('padrão desligado; o programa gerado é o de hoje (hash do main 43f66c6) e a chave de programa não muda', () => {
    expect(OTIM.aguaContornoLinha).toBe(false);
    expect(estadoChavesDaAgua()).toBe('');
    expect(estadoChavesDaAgua(true)).toBe('');
    for (const op of [{}, { contorno: true }, { contorno: true, fixa: true }]) {
      const sh = compilar(materialAguaRasa(undefined, op));
      // Medido no main de 2026-12-18 (43f66c6), antes do AG1b.
      expect(hash(sh.vertexShader)).toBe('3edec656439fef81');
      expect(hash(sh.fragmentShader)).toBe('3d7d3d50d4d87281');
      expect(sh.fragmentShader).toContain(LACO_ANTIGO_HOJE);
      expect(sh.fragmentShader).not.toContain('AG1b');
    }
  });

  it('uniforms do ANTIGO desligado: o círculo (x, z, raio) do pé, direção unitária', () => {
    const sh = compilar(materialAguaRasa(undefined, { contorno: true }));
    const s = 0.5, H = ALTURA_PEDRA * s;
    const [meia] = obstaculosNaAgua([{ tipo: 'rocha', x: 3, z: -2, escala: [s, s, s], giro: 0, y: -0.75 * H }], lago(0));
    expect(ESTILO_RASTRO_AGUA.modo).toBe('antigo');
    atualizarFluidezAgua({ chuva: 0, criatura: null, epicentros: [], obstaculos: obstaculosDoModo([meia], true) });
    const seg = sh.uniforms.uAguaObstSeg.value as V4[], fl = sh.uniforms.uAguaObstFlu.value as V4[];
    expect(seg[0]).toMatchObject({ x: 3, y: -2, z: 3, w: -2 });
    expect(fl[0].w).toBe(meia.raio);
    // A direção de hoje: a correnteza como vem (lago parado: (0, 0)), sem a força.
    expect([fl[0].x, fl[0].y, fl[0].z]).toEqual([meia.corr?.fx ?? 0, meia.corr?.fz ?? 1, meia.corr?.v ?? 0]);
    // A lista do ANTIGO de hoje não muda (mesmo objeto, mesmo ponto).
    expect(obstaculosDoModo([meia], true, false)[0]).toBe(meia);
  });
});

describe('AG1b — chave ligada: o contorno na linha d\'água real', () => {
  it('liga pelo botão de TESTES DA VERSÃO; a chave de programa muda e o laço troca uma vez', () => {
    const t = TESTES_LIGA_DESLIGA.find((x) => x.botao === 'testeContornoLinha')!;
    expect(t.nome).toBe("CONTORNO NA LINHA D'ÁGUA");
    expect(t.ler(null as never)).toBe(false);
    t.escrever(null as never, true);
    expect(OTIM.aguaContornoLinha).toBe(true);
    expect(estadoChavesDaAgua()).toBe('|ag1b');
    const f = compilar(materialAguaRasa(undefined, { contorno: true, fixa: true })).fragmentShader;
    expect(f).not.toContain(LACO_ANTIGO_HOJE);
    expect(f.split(LACO_ANTIGO_LINHA).length).toBe(2);
    const laco = LACO_ANTIGO_LINHA;
    expect(laco).toContain('float forcaO = min(length(uAguaObstFlu[k].xy), 1.0);');
    expect(laco).toContain('float d0 = length(pq) - rO;');
    expect(laco).toContain('float contato = exp(-(d0 / 0.05) * (d0 / 0.05));');
    expect(laco).toContain('aguaAneisContato(d, uAguaTempo, 1.6, 0.9) * 0.45');
    expect(laco).not.toContain('vec3 o = vec3(');
  });

  it('esfera afundando: o raio da seção é √(R² − h²) e o contorno sai nele, não no raio máximo', () => {
    const R = 0.5;
    const bola: Capsula = { ax: 0, az: 0, bx: 0, bz: 0, r: R };
    for (const h of [0, 0.1, 0.25, 0.4, 0.48]) {
      const s = secaoPedra(bola, 0, R, h)!;
      const rs = Math.sqrt(R * R - h * h);
      expect(s.cap.r).toBeCloseTo(rs, 10);
      expect(contornoAntigoEm(rs, 0, s.cap, s.forca).contato).toBeCloseTo(1, 10);
      if (R - rs > 0.1) expect(contornoAntigoEm(R, 0, s.cap, s.forca).contato).toBeLessThan(0.02);
    }
    const raso = secaoPedra(bola, 0, R, 0.1)!, fundo = secaoPedra(bola, 0, R, 0.45)!;
    expect(contornoAntigoEm(raso.cap.r + 0.1, 0, raso.cap, raso.forca).aneis)
      .toBeGreaterThan(contornoAntigoEm(fundo.cap.r + 0.1, 0, fundo.cap, fundo.forca).aneis);
  });

  it('a pedra meio afundada manda a seção ao shader: círculo menor e a força no tamanho da direção', () => {
    OTIM.aguaContornoLinha = true;
    const { uniforms: u } = compilar(materialAguaRasa(undefined, { contorno: true }));
    const s = 0.5, H = ALTURA_PEDRA * s;
    const pedra = { tipo: 'rocha', x: 3, z: -2, escala: [s, s, s], giro: 0 };
    const [inteira] = obstaculosNaAgua([{ ...pedra, y: 0.01 }], lago(0));
    const [meia] = obstaculosNaAgua([{ ...pedra, y: -0.75 * H }], lago(0));
    expect(meia.cap!.r).toBeCloseTo(inteira.cap!.r * Math.sqrt(1 - 0.75 ** 2), 6);
    atualizarFluidezAgua({ chuva: 0, criatura: null, epicentros: [], obstaculos: obstaculosDoModo([inteira, meia], true, true) });
    const seg = u.uAguaObstSeg.value as V4[], fl = u.uAguaObstFlu.value as V4[];
    expect(u.uAguaObstN.value).toBe(2);
    expect(fl[1].w).toBeCloseTo(meia.cap!.r, 10);
    expect(fl[1].w).toBeLessThan(0.7 * inteira.cap!.r);
    expect(seg[1]).toMatchObject({ x: meia.cap!.ax, y: meia.cap!.az, z: meia.cap!.bx, w: meia.cap!.bz });
    expect(Math.hypot(fl[0].x, fl[0].y)).toBeCloseTo(1, 6);
    expect(Math.hypot(fl[1].x, fl[1].y)).toBeCloseTo(meia.forca!, 6);
  });

  it('submersa: sem contorno (fora da lista do ANTIGO); a de hoje ainda a desenha no pé', () => {
    const s = 0.5, H = ALTURA_PEDRA * s;
    const pedra = { tipo: 'rocha', x: 0, z: 0, escala: [s, s, s], giro: 0 };
    const raso = obstaculosNaAgua([{ ...pedra, y: -H - 0.02 }], lago(0));
    expect(raso).toHaveLength(1);
    expect(raso[0].fervura).toBeGreaterThan(0);
    expect(obstaculosDoModo(raso, true, true)).toEqual([]);
    expect(obstaculosDoModo(raso, true, false)).toHaveLength(1);
    // Funda demais (sem seção): hoje fica na lista da 0.1.106; com a chave, não.
    const fundo = obstaculosNaAgua([{ ...pedra, y: -H - 2 }], lago(0));
    expect(obstaculosDoModo(fundo, true, true)).toEqual([]);
    OTIM.aguaContornoLinha = true;
    const { uniforms: u } = compilar(materialAguaRasa(undefined, { contorno: true }));
    atualizarFluidezAgua({ chuva: 0, criatura: null, epicentros: [], obstaculos: obstaculosDoModo(raso, true, true) });
    expect(u.uAguaObstN.value).toBe(0);
    const [encosta] = obstaculosNaAgua([{ ...pedra, y: -H + 0.01 }], lago(0));
    expect(encosta.cap!.r).toBeLessThan(0.25 * encosta.raio);
    expect(encosta.forca!).toBeLessThan(0.2);
  });

  it('tronco inclinado: o contorno só no trecho que cruza a água; o ponto da escolha é o meio da seção', () => {
    const tronco = { tipo: 'tronco_caido', malha: 'Troncos_caidos', giro: 0, x: 0, z: 0, escala: [1, 1, 1], y: 0.3, inclina: [0.35, 1, 0] };
    const agua = (x: number): unknown => (x > 1 ? { nivel: 0 } : null);
    const [o] = obstaculosDoModo(obstaculosNaAgua([tronco], agua), true, true) as ObstaculoAgua[];
    const c = o.cap!;
    const tg = Math.tan(0.35);
    expect(c.ax).toBeGreaterThan(0.3 / tg);
    expect(c.bx).toBeLessThan(0.86 / tg);
    expect(o.x).toBeCloseTo((c.ax + c.bx) / 2, 10);
    expect(contornoAntigoEm(0, 0.28, c, o.forca ?? 1).contato).toBeLessThan(1e-6);
    expect(contornoAntigoEm((c.ax + c.bx) / 2, c.r, c, o.forca ?? 1).contato).toBeCloseTo(1, 10);
  });
});

describe('AG1b — lugares das pedras', () => {
  it('pedraPorFundura: a meia (força perto de 0,5) e a submersa (maior fervura); céu aberto vence', () => {
    const cap: Capsula = { ax: 0, az: 0, bx: 0, bz: 0, r: 0.3 };
    const lista = [
      { cap, pedra: true, forca: 0.95 },
      { cap, pedra: true, forca: 0.45 },
      { cap: { ...cap, ax: 9, bx: 9 }, pedra: true, forca: 0.7 },
      { cap, pedra: true, fervura: 0.3 },
      { cap, pedra: false, forca: 0.5 },
    ];
    expect(pedraPorFundura(lista, 'meia')).toBe(lista[1]);
    expect(pedraPorFundura(lista, 'meia', (x) => x > 5)).toBe(lista[2]);
    expect(pedraPorFundura(lista, 'submersa')).toBe(lista[3]);
    expect(pedraPorFundura([lista[0]], 'submersa')).toBeNull();
    expect(rotuloPedraFundura('meia', 0.36)).toBe("LEVAR À PEDRA MEIO AFUNDADA: 36% FORA D'ÁGUA");
    expect(rotuloPedraFundura('submersa', null)).toBe('LEVAR À PEDRA SUBMERSA: NADA AQUI');
    expect(LUGARES_GUIADOS['pedra-meia'].botao).toBe('testePedraMeia');
    expect(LUGARES_GUIADOS['pedra-submersa'].botao).toBe('testePedraSubmersa');
  });

  it('encontroRioLago: o lago mais perto a até 4 u de um rio; o turvo só sem claro; nenhum = null', () => {
    // Rio em x ≥ 10 (z ∈ [0, 4]); lago claro em 0 < x ≤ 7 (z ∈ [−6, 6]).
    const agua = (x: number, z: number): { tipo: 'lago' | 'rio'; turvo?: number } | null =>
      x >= 10 && z >= 0 && z <= 4 ? { tipo: 'rio' } : x <= 7 && x > 0 && z >= -6 && z <= 6 ? { tipo: 'lago' } : null;
    const r = encontroRioLago(agua, 0, 0, 20)!;
    expect(r.lago[0]).toBeGreaterThanOrEqual(6);
    expect(Math.hypot(r.rio[0] - r.lago[0], r.rio[1] - r.lago[1])).toBeLessThanOrEqual(4);
    expect(agua(...r.rio)!.tipo).toBe('rio');
    // Só turvo junto ao rio: serve.
    const turvo = (x: number, z: number) => (x >= 10 && z >= 0 && z <= 4 ? { tipo: 'rio' as const } : x <= 7 && x > 5 && Math.abs(z) < 6 ? { tipo: 'lago' as const, turvo: 1 } : null);
    expect(encontroRioLago(turvo, 0, 0, 20)?.lago[0]).toBeGreaterThan(5);
    // Rio em x ≥ 10 (z ∈ [0, 14]); turvo perto (z ∈ [0, 4], ~7 u) e claro longe (z ∈ [10, 14], ~13 u), os dois junto ao rio: vence o claro.
    const dois = (x: number, z: number): { tipo: 'lago' | 'rio'; turvo?: number } | null =>
      x >= 10 && z >= 0 && z <= 14 ? { tipo: 'rio' } : x > 5 && x <= 8 && z >= 0 && z <= 4 ? { tipo: 'lago', turvo: 1 }
        : x > 5 && x <= 8 && z >= 10 && z <= 14 ? { tipo: 'lago' } : null;
    const claro = encontroRioLago(dois, 0, 0, 20)!;
    expect(claro.lago[1]).toBeGreaterThanOrEqual(10);
    expect(dois(...claro.lago)!.turvo ?? 0).toBe(0);
    expect(encontroRioLago(() => ({ tipo: 'lago' }), 0, 0, 10)).toBeNull();
    expect(LUGARES_GUIADOS['riacho-lago'].botao).toBe('testeRiachoLago');
  });

  it('encontroRioLago no mapa real (semente do mundo 20261130): há encontro a ≤ 120 m de (10,5; −78,5)', () => {
    const r = encontroRioLago((x, z) => aguaFixaEm(x, z, 20261130), 10.5, -78.5)!;
    expect(r).not.toBeNull();
    expect(Math.hypot(r.lago[0] - 10.5, r.lago[1] + 78.5)).toBeLessThanOrEqual(120);
    expect(aguaFixaEm(...r.lago, 20261130)?.tipo).toBe('lago');
    expect(aguaFixaEm(...r.rio, 20261130)?.tipo).toBe('rio');
  });
});
