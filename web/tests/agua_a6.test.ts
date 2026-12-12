import { afterEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { descreverBacia, turbidezPantano } from '../src/sim/mapa/hidrografia';
import { baciaEm } from '../src/sim/mapa/bacia';
import { aguaFixaEm, baseJogo } from '../src/sim/mapa/relevo';
import { gerarChunkRelevo } from '../src/sim/mapa/relevo_chunk';
import { laminaDoCampo } from '../src/sim/mapa/margem_chunk';
import { geometriaAguaInterior } from '../src/terreno_relevo_view';
import { configurarEstiloAgua, materialAguaRasa } from '../src/agua_relevo_view';
import { Ceu } from '../src/ceu_view';
import { criarNuvens } from '../src/nuvens';
import { ESTILO_PADRAO, lerEstilo } from '../src/estilo';
import { Tempo } from '../src/sim/tempo';
import type { EstadoClima } from '../src/sim/clima';
import type { World } from '../src/world';
import calendario from '../src/data/calendario.json';
import estiloJson from '../src/data/estilo.json';

// Semente 42: a bacia (-1, 0) termina em pântano (lago de raio 5 em ~(-223, 217)).
const SEMENTE = 42;
const pantano = descreverBacia(-1, 0, SEMENTE, baseJogo);
const lagoComum = descreverBacia(baciaEm(0, 0, SEMENTE).gx, baciaEm(0, 0, SEMENTE).gz, SEMENTE, baseJogo);

afterEach(() => {
  vi.unstubAllGlobals();
  configurarEstiloAgua(ESTILO_PADRAO.agua);
});

describe('água A6 — pântano parado e turvo (só desenho)', () => {
  it('turbidez: 1 no lago, cai em S até 0 no alcance do banhado', () => {
    expect(turbidezPantano(0, 5)).toBe(1);
    expect(turbidezPantano(5, 5)).toBe(1);
    expect(turbidezPantano(18, 5)).toBe(0);
    expect(turbidezPantano(40, 5)).toBe(0);
    let antes = 1;
    for (let r = 5; r <= 18; r += 0.5) {
      const t = turbidezPantano(r, 5);
      expect(t).toBeLessThanOrEqual(antes);
      antes = t;
    }
  });

  it('a água fixa do pântano é turva; o lago comum segue cristalino; nível e tipo iguais', () => {
    expect(pantano.pantano).toBe(true);
    expect(lagoComum.pantano).toBe(false);
    const p = aguaFixaEm(pantano.lagoX, pantano.lagoZ, SEMENTE)!;
    expect(p.tipo).toBe('lago');
    expect(p.turvo).toBe(1);
    expect(p.nivel).toBeCloseTo(pantano.nivelLago, 6);
    const c = aguaFixaEm(lagoComum.lagoX, lagoComum.lagoZ, SEMENTE)!;
    expect(c.tipo).toBe('lago');
    expect(c.turvo ?? 0).toBe(0);
  });

  it('o rio que chega ao pântano turva aos poucos, sem fronteira', () => {
    const rio = pantano.rios[0];
    const vistos: Array<{ d: number; t: number }> = [];
    for (let i = 0; i < rio.pontos.length / 2; i++) {
      const x = rio.pontos[i * 2], z = rio.pontos[i * 2 + 1];
      const d = Math.hypot(x - pantano.lagoX, z - pantano.lagoZ);
      if (d > 22) continue;
      const a = aguaFixaEm(x, z, SEMENTE);
      if (a) vistos.push({ d, t: a.turvo ?? 0 });
    }
    expect(vistos.some((v) => v.t > 0 && v.t < 1)).toBe(true);
    for (const v of vistos) expect(v.t).toBeCloseTo(turbidezPantano(v.d, pantano.raioLago), 6);
  });

  it('a lâmina leva a turbidez por vértice e os chunks vizinhos concordam na divisa', () => {
    const cx = Math.floor(pantano.lagoX / 16), cz = Math.floor(pantano.lagoZ / 16);
    const a = gerarChunkRelevo(cx, cz, SEMENTE, 'jogo');
    const b = gerarChunkRelevo(cx - 1, cz, SEMENTE, 'jogo');
    const ta = geometriaAguaInterior(a)!.getAttribute('turvoAgua');
    const tb = geometriaAguaInterior(b)!.getAttribute('turvoAgua');
    const lado = a.campo.largura * a.campo.resolucao + 1;
    expect(ta.itemSize).toBe(1);
    expect(ta.count).toBe(lado * lado);
    expect(Math.max(...(ta.array as Float32Array))).toBe(1);
    for (let z = 0; z < lado; z++) {
      expect(ta.array[z * lado]).toBeCloseTo(tb.array[z * lado + lado - 1] as number, 6);
    }
    // Lago comum: lâmina inteira com turbidez zero.
    const lx = Math.floor(lagoComum.lagoX / 16), lz = Math.floor(lagoComum.lagoZ / 16);
    const comum = laminaDoCampo(gerarChunkRelevo(lx, lz, SEMENTE, 'jogo'))!;
    expect(comum.turvo.every((t) => t === 0)).toBe(true);
  });

  it('shader: absorção e cor turvas pela turbidez, sem cáusticas e com menos marolas; poças sem mudança', () => {
    const compilar = (contorno: boolean) => {
      const mat = materialAguaRasa(undefined, { contorno });
      const shader = {
        uniforms: {} as Record<string, unknown>,
        vertexShader: '#include <common>\n#include <begin_vertex>',
        fragmentShader: '#include <common>\n#include <color_fragment>\n' +
          'vec3 outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + totalEmissiveRadiance;',
      };
      mat.onBeforeCompile(shader as never, undefined as never);
      return shader;
    };
    const s = compilar(true);
    expect(s.vertexShader).toContain('attribute float turvoAgua;');
    const f = s.fragmentShader;
    expect(f).toContain('diffuseColor.rgb = mix(diffuseColor.rgb, uAguaTurva, vTurvoAgua);');
    expect(f).toContain('exp(-mix(uAguaAbsorcao, uAguaAbsorcaoTurva, turvo)');
    expect(f).toMatch(/caustica = [^;]*\(1\.0 - turvo\);/);
    expect(f).toContain('(1.0 - 0.7 * turvo)');
    // O contorno da poça (agua_rasa) é declarado, mas não usa a turbidez.
    const p = compilar(false);
    expect(p.vertexShader).toContain('#ifdef AGUA_CONTORNO\nattribute float margemAgua;');
  });

  it('estilo: cor e absorção turvas vêm dos dados e chegam aos uniforms', () => {
    const e = lerEstilo(estiloJson);
    expect(e.agua.turva).toBe(estiloJson.agua.turva);
    expect(e.agua.absorcaoTurva).toEqual(estiloJson.agua.absorcao_turva);
    expect(ESTILO_PADRAO.agua.turva).toBe(estiloJson.agua.turva);
    expect(ESTILO_PADRAO.agua.absorcaoTurva).toEqual(estiloJson.agua.absorcao_turva);
    // Turva absorve mais que a cristalina em todo canal.
    for (let i = 0; i < 3; i++) expect(e.agua.absorcaoTurva[i]).toBeGreaterThan(e.agua.absorcao[i]);
    configurarEstiloAgua({ ...e.agua, turva: '#102030', absorcaoTurva: [1, 2, 3] });
    const shader = { uniforms: {} as Record<string, { value: unknown }>, vertexShader: '#include <common>\n#include <begin_vertex>',
      fragmentShader: '#include <common>\n#include <color_fragment>\nvec3 outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + totalEmissiveRadiance;' };
    materialAguaRasa(undefined, { contorno: true }).onBeforeCompile(shader as never, undefined as never);
    expect((shader.uniforms.uAguaTurva.value as THREE.Color).getHexString()).toBe('102030');
    expect((shader.uniforms.uAguaAbsorcaoTurva.value as THREE.Vector3).toArray()).toEqual([1, 2, 3]);
  });
});

describe('água A6 — gotas acompanham a luz real (respingos A5d)', () => {
  function preparar() {
    vi.stubGlobal('document', { createElement: () => ({ getContext: () => null }) });
    const world = {
      sun: new THREE.DirectionalLight(), hemi: new THREE.HemisphereLight(),
      sunDir: new THREE.Vector3(), waterUniforms: { uLuz: { value: new THREE.Color() } },
    } as unknown as World;
    const ceu = new Ceu(new THREE.Scene(), world, calendario, criarNuvens(), ESTILO_PADRAO.luz, ESTILO_PADRAO.ceu);
    const tempo = new Tempo(calendario);
    const clima: EstadoClima = {
      nuvens: 0, precipitacao: 0, vento: 0.5, neblina: 0, temperatura: 18,
      tipo: 'limpo', rotulo: 'limpo', chuva: 0, neve: 0,
    };
    return (dia: number, hora: number) => {
      tempo.pularPara({ estacao: 1, diaDaEstacao: dia, hora });
      ceu.atualizar(tempo.estado(), clima, new THREE.Vector3());
      return { gotas: ceu.luzGotas.clone(), cena: ceu.luzCena.clone() };
    };
  }
  const lum = (c: THREE.Color) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;

  it('ao meio-dia a gota fica perto de luzCena; à noite cai bem abaixo do piso de 25%', () => {
    const atualizar = preparar();
    const dia = atualizar(14, 12);
    expect(lum(dia.gotas) / lum(dia.cena)).toBeGreaterThan(0.8);
    expect(lum(dia.gotas) / lum(dia.cena)).toBeLessThan(1.3);
    // Lua cheia às 23 h e lua nova às 23 h: a gota nunca acende como a partícula.
    for (const d of [14, 0]) {
      const noite = atualizar(d, 23);
      expect(lum(noite.gotas)).toBeLessThan(lum(noite.cena) * 0.6);
      expect(lum(noite.gotas)).toBeLessThan(lum(dia.gotas) * 0.15);
    }
  });
});
