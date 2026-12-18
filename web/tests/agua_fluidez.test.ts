import { describe, expect, it } from 'vitest';
import {
  CORREDEIRA_CHEIA,
  CORREDEIRA_INICIO,
  CORRENTEZA_MAX,
  CORRENTEZA_MIN,
  MAX_EPICENTROS_AGUA,
  corredeira,
  densidadeAneisChuva,
  obstaculosNaAgua,
  obstaculosPerto,
  rastroCriatura,
  velocidadeCorrenteza,
} from '../src/sim/agua_fluidez';
import { CORRENTE } from '../src/sim/agua';
import { aguaFixaEm } from '../src/sim/mapa/relevo';
import { gerarChunkRelevo } from '../src/sim/mapa/relevo_chunk';
import { geometriaAguaInterior } from '../src/terreno_relevo_view';
import { MAX_OBSTACULOS_AGUA, atualizarFluidezAgua, materialAguaRasa } from '../src/agua_relevo_view';
import { PERFIS } from '../src/qualidade';

describe('água A5 — fluidez: regras puras', () => {
  it('correnteza pelo declive (Manning): lago parado, rio plano ainda corre, teto', () => {
    expect(velocidadeCorrenteza(0.05, 'lago')).toBe(0);
    expect(velocidadeCorrenteza(0)).toBe(CORRENTEZA_MIN);
    // A célula solta da grade continua contando como água corrente (como o 0,9 antigo).
    expect(CORRENTEZA_MIN).toBeGreaterThan(CORRENTE * 0.85);
    let antes = 0;
    for (const d of [0, 0.004, 0.03, 0.06, 0.11, 0.2]) {
      const v = velocidadeCorrenteza(d);
      expect(v).toBeGreaterThan(antes);
      antes = v;
    }
    expect(velocidadeCorrenteza(5)).toBe(CORRENTEZA_MAX);
    expect(velocidadeCorrenteza(Number.NaN)).toBe(0);
  });

  it('corredeira só onde o nível cai rápido', () => {
    expect(corredeira(CORREDEIRA_INICIO)).toBe(0);
    expect(corredeira(0.004)).toBe(0);
    expect(corredeira(CORREDEIRA_CHEIA)).toBe(1);
    expect(corredeira(0.5, 'lago')).toBe(0);
    const meio = corredeira((CORREDEIRA_INICIO + CORREDEIRA_CHEIA) / 2);
    expect(meio).toBeGreaterThan(0.3);
    expect(meio).toBeLessThan(0.7);
  });

  it('anéis de chuva só com precipitação > 0', () => {
    expect(densidadeAneisChuva(0)).toBe(0);
    expect(densidadeAneisChuva(-1)).toBe(0);
    expect(densidadeAneisChuva(Number.NaN)).toBe(0);
    expect(densidadeAneisChuva(0.05)).toBeGreaterThan(0);
    expect(densidadeAneisChuva(0.95)).toBeGreaterThan(densidadeAneisChuva(0.55));
    expect(densidadeAneisChuva(3)).toBe(1);
  });

  it('rastro: nada em seco; anéis parada; esteira cresce com a velocidade', () => {
    expect(rastroCriatura(0, 2)).toEqual({ aneis: 0, esteira: 0 });
    const parada = rastroCriatura(0.4, 0);
    expect(parada.aneis).toBe(1);
    expect(parada.esteira).toBe(0);
    expect(rastroCriatura(0.4, 1).esteira).toBeGreaterThan(rastroCriatura(0.4, 0.4).esteira);
    expect(rastroCriatura(0.06, 1).aneis).toBeLessThan(1);
  });

  it('obstáculos: só rocha/tronco caído que tocam a água; os N mais perto', () => {
    const agua = (x: number): unknown => (x > 10 ? {} : null);
    const itens = [
      { tipo: 'rocha', x: 10.2, z: 0, escala: [0.4, 0.4, 0.4] },
      { tipo: 'rocha', x: 5, z: 0, escala: [0.4, 0.4, 0.4] },
      { tipo: 'samambaia', x: 12, z: 0, escala: [1, 1, 1] },
      { tipo: 'tronco_caido', x: 9.6, z: 3, escala: [1, 1, 1] },
    ];
    const obs = obstaculosNaAgua(itens, agua);
    // AG1: o ponto do obstáculo é o meio da seção (o tronco sem base: a cápsula toda, da raiz a +3,7).
    expect(obs[0].x).toBe(10.2);
    expect(obs[1].x).toBeCloseTo(9.6 + 3.7 / 2, 6);
    expect(obs[0].raio).toBeCloseTo(0.22, 6);
    expect(obstaculosPerto(obs, 11.45, 3, 1)).toEqual([obs[1]]);
    // (11,45; 3) está a 11,84 da origem; (10,2; 0) a 10,2.
    expect(obstaculosPerto(obs, 0, 0, 5)).toEqual([obs[0], obs[1]]);
    expect(obstaculosPerto(obs, 0, 0, 0)).toEqual([]);
  });
});

describe('água A5 — fluidez no mundo (semente 42)', () => {
  it('a água fixa traz o declive: lago 0, rio finito, com corredeiras em algum ponto', () => {
    let rios = 0, lagos = 0, brancas = 0;
    for (let z = -120; z <= 120; z += 2) for (let x = -120; x <= 200; x += 2) {
      const a = aguaFixaEm(x + 0.5, z + 0.5, 42);
      if (!a) continue;
      expect(Number.isFinite(a.declive)).toBe(true);
      expect(a.declive).toBeGreaterThanOrEqual(0);
      if (a.tipo === 'lago') { lagos++; expect(a.declive).toBe(0); }
      else { rios++; if (corredeira(a.declive) > 0.5) brancas++; }
    }
    expect(lagos).toBeGreaterThan(0);
    expect(rios).toBeGreaterThan(0);
    expect(brancas).toBeGreaterThan(0);
    expect(brancas).toBeLessThan(rios * 0.25);
  });

  it('o declive é contínuo ao longo do rio (degrau só onde dois rios se encontram)', () => {
    let pares = 0, saltos = 0;
    for (let z = -120; z <= 120; z += 1) for (let x = -120; x <= 200; x += 1) {
      const a = aguaFixaEm(x + 0.5, z + 0.5, 42);
      const b = aguaFixaEm(x + 0.75, z + 0.5, 42);
      if (a?.tipo !== 'rio' || b?.tipo !== 'rio') continue;
      pares++;
      // A 0,25 u de distância: a média da janela não deixa degrau de segmento.
      // Na confluência o ponto pode trocar de rio (outro declive): raro.
      if (Math.abs(velocidadeCorrenteza(a.declive) - velocidadeCorrenteza(b.declive)) > 0.3) saltos++;
    }
    expect(pares).toBeGreaterThan(100);
    expect(saltos).toBeLessThan(pares * 0.01);
  });

  it('a malha do lago/rio leva o fluxo, e os chunks vizinhos concordam na divisa', () => {
    // Chunks (9,-5) e (9,-6): o lago e o rio que chega nele.
    const a = gerarChunkRelevo(9, -5, 42, 'jogo');
    const b = gerarChunkRelevo(9, -6, 42, 'jogo');
    const fa = geometriaAguaInterior(a)!.getAttribute('fluxoAgua');
    const fb = geometriaAguaInterior(b)!.getAttribute('fluxoAgua');
    const lado = a.campo.largura * a.campo.resolucao + 1;
    expect(fa.itemSize).toBe(4);
    expect(fa.count).toBe(lado * lado);
    let correndo = 0, parados = 0;
    for (let i = 0; i < fa.count; i++) {
      const v = fa.getZ(i);
      if (v > 0) {
        correndo++;
        expect(Math.hypot(fa.getX(i), fa.getY(i))).toBeCloseTo(1, 3);
        // A pluma da foz (A5b) leva o fluxo, mais lento, para dentro do lago.
        expect(v).toBeLessThanOrEqual(CORRENTEZA_MAX);
      } else {
        parados++;
      }
    }
    expect(correndo + parados).toBe(fa.count);
    expect(correndo + parados).toBeGreaterThan(0);
    for (let x = 0; x < lado; x++) {
      for (let k = 0; k < 4; k++) {
        expect(fa.array[x * 4 + k]).toBeCloseTo(fb.array[((lado - 1) * lado + x) * 4 + k] as number, 5);
      }
    }
  });
});

describe('água A5 — fluidez no desenho e nos perfis', () => {
  it('perfis: correnteza/rastro em todos; chuva, obstáculos e marolas com corte', () => {
    expect(PERFIS.alta.fluidezAgua).toEqual({ aneisChuva: 2, obstaculos: MAX_OBSTACULOS_AGUA, epicentros: MAX_EPICENTROS_AGUA, marolas: true });
    expect(PERFIS.media.fluidezAgua.epicentros).toBe(12);
    expect(PERFIS.baixa.fluidezAgua.epicentros).toBe(6);
    expect(PERFIS.media.fluidezAgua.aneisChuva).toBe(1);
    expect(PERFIS.media.fluidezAgua.obstaculos).toBeLessThan(MAX_OBSTACULOS_AGUA);
    expect(PERFIS.baixa.fluidezAgua).toMatchObject({ aneisChuva: 1, obstaculos: 0, marolas: false });
  });

  it('A5c r3: o ruído da água usa hash INTEIRO no canto da grade (sem seno nem fract amplificado)', () => {
    // O hash de seno amplificava 1 ulp da reassociação do compilador do celular:
    // o mesmo canto valia diferente nas duas células — cortes retos na linha
    // d'água e mosaico nas cáusticas, presos ao mapa. Não prova imagem.
    for (const contorno of [true, false]) {
      const mat = materialAguaRasa(undefined, { contorno });
      const shader = {
        uniforms: {} as Record<string, unknown>,
        vertexShader: '#include <common>\n#include <begin_vertex>',
        fragmentShader: '#include <common>\n#include <color_fragment>\n' +
          'vec3 outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + totalEmissiveRadiance;',
      };
      mat.onBeforeCompile(shader as never, undefined as never);
      const f = shader.fragmentShader;
      expect(f).toContain('highp ivec2 c = ivec2(floor(p)) + ivec2(1048576);');
      expect(f).not.toMatch(/fract\(sin\(dot\(/);
      expect(f).not.toContain('43758');
      if (contorno) expect(f).toContain('float aguaHashF(vec2 p) { return aguaHash(p); }');
    }
  });

  it('o shader usa o fluxo em fase própria, sem mexer na capilar do B2', () => {
    const mat = materialAguaRasa(undefined, { contorno: true });
    const shader = {
      uniforms: {} as Record<string, unknown>,
      vertexShader: '#include <common>\n#include <begin_vertex>',
      fragmentShader: '#include <common>\n#include <color_fragment>\n' +
        'vec3 outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + totalEmissiveRadiance;',
    };
    mat.onBeforeCompile(shader as never, undefined as never);
    expect(shader.vertexShader).toContain('attribute vec4 fluxoAgua;');
    const f = shader.fragmentShader;
    expect(f).toContain(`uniform vec4 uAguaObstSeg[${MAX_OBSTACULOS_AGUA}];`);
    expect(f).toContain('float aguaRiscos(vec2 p, vec2 dir, float vel, float t');
    // A capilar do brilho continua presa ao mundo (sem o fluxo).
    expect(f).toContain('aguaCapilar(vAguaXZ, uAguaTempo)');
    expect(f).not.toMatch(/aguaCapilar\([^)]*Fluxo/);
    // A5b: anéis de rastro nascem de epicentros fixos (posição e hora), não do corpo.
    expect(f).toContain(`uniform vec4 uAguaEpicentros[${MAX_EPICENTROS_AGUA}];`);
    expect(f).toContain('float idade = uAguaTempo - e.z;');
    // Anel orientado pelo passo e espuma no caminho (A5b, revisão).
    // B45: vec4 (zw = a correnteza onde nasceu), o mesmo registro do vec2 de antes.
    expect(f).toContain(`uniform vec4 uAguaEpicentrosDir[${MAX_EPICENTROS_AGUA}];`);
    // Envelope circular: sinal positivo da tangência, sem braços retos/recortes.
    expect(f).toContain('(dot(radial, ed) - c / vRel) / abertura');
    expect(f).toContain('angular = exp(-tangencia * tangencia)');
    expect(f).toContain('(d - raio) / largura');
    expect(f).not.toContain('ql.x >= lq *');
    // R8/ANTIGO: a deriva do fragmento; B45: a do epicentro (zw).
    expect(f).toContain('vec2 deriva = rB45 ? ed4.zw : dirF * (vel * ');
    expect(f).toContain('vec2 material = vAguaXZ - deriva * idade;');
    expect(f).toContain('float vidaMax');
    expect(f).toContain('aguaRuidoF(material * 7.0)');
    const inclinacao = f.indexOf('normalAgua.xz += aguaRastroInclinacao');
    expect(inclinacao).toBeGreaterThan(0);
    expect(inclinacao).toBeLessThan(f.indexOf('vec2 pn = vAguaXZ'));
    expect(inclinacao).toBeLessThan(f.indexOf('vec3 normalRef ='));
    expect(f).toContain('length(aguaRastroInclinacao) / (uAguaR8.x > 1.5 ? 0.22 : 0.14)');
    expect(f).toContain('float espumaRastro');
    expect(mat.depthWrite).toBe(false);
    expect(f).not.toContain('step(0.01, vel)');
    // Destaque +15% só na amplitude: centros, hora e velocidade não mudam.
    atualizarFluidezAgua({ chuva: 0, criatura: null, obstaculos: [], epicentros: [
      { x: 10, z: 20, t0: 3, forca: 1, tipo: 'passo', dx: 0.6, dz: -0.8, cx: 0.3, cz: 0 },
      { x: 11, z: 21, t0: 4, forca: 1, tipo: 'acao', dx: 0, dz: 0 },
    ] });
    const e = (shader.uniforms.uAguaEpicentros as { value: { x: number; y: number; z: number; w: number }[] }).value;
    expect(e[0]).toMatchObject({ x: 10, y: 20, z: 3 });
    expect(e[0].w).toBeCloseTo(0.8 * 1.15, 10);
    expect(e[1].w).toBeCloseTo(1.15, 10);
    const direcoes = (shader.uniforms.uAguaEpicentrosDir as { value: { x: number; y: number; z: number; w: number }[] }).value;
    expect(direcoes[0]).toMatchObject({ x: 0.6, y: -0.8, z: 0.3, w: 0 });
    expect(direcoes[1]).toMatchObject({ x: 0, y: 0, z: 0, w: 0 });
    atualizarFluidezAgua({ chuva: 0, criatura: null, obstaculos: [], epicentros: [] });
    for (const u of ['uAguaChuva', 'uAguaChuvaCamadas', 'uAguaMarolas', 'uAguaCriatura', 'uAguaObstN', 'uAguaEpicentros', 'uAguaEpicentrosN']) {
      expect(shader.uniforms).toHaveProperty(u);
    }
  });
});
