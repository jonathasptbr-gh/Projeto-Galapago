import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  desfolhaGradual,
  PADRAO,
  paletaDaEstacao,
  passoMolhado,
  passoNeveCopa,
  type FolhagemCfg,
} from '../src/sim/folhagem';
import { aplicarFolhagem, atualizarFolhagem, criarFolhagem } from '../src/folhagem_view';
import folhagemJson from '../../dados/folhagem.json';
import superficieJson from '../../dados/superficie.json';
import { Glsl, trecho } from './apoio/glsl';
import { compilar, contar } from './apoio/shader';

/**
 * Folhagem: a REGRA (paleta, neve, molhado) é provada pelos números; o desenho
 * é um PATCH de shader, então as últimas provas checam a INJEÇÃO no fonte real
 * do three (`THREE.ShaderLib.lambert`), sem compilar na GPU; a conta da cor roda
 * no avaliador de GLSL (`apoio/glsl`).
 */

const BASE = folhagemJson as unknown as FolhagemCfg;

interface Tempo {
  neve: number;
  chuva: number;
  temperatura: number;
}

function clima(p: Partial<Tempo> = {}): Tempo {
  return { neve: 0, chuva: 0, temperatura: 0, ...p };
}

describe('folhagem (regra pura)', () => {
  it('a paleta das quatro estações muda a mata (outono ≠ verão, inverno marrom)', () => {
    const p = [0, 1, 2, 3].map((e) => paletaDaEstacao(BASE, e));

    // Primavera mais viva: mistura maior que a do verão (o verão já é verde).
    expect(p[0].mistura).toBeGreaterThan(p[1].mistura);
    // Outono puxa para amarelo/vermelho: o vermelho da cor A domina o verde.
    expect(p[2].cor_a[0]).toBeGreaterThan(p[2].cor_a[1]);
    expect(p[2].cor_a).not.toEqual(p[1].cor_a);
    // Primavera e verão são verdes de fato; no inverno a paleta fica marrom-acinzentada.
    for (const e of [0, 1]) for (const c of [p[e].cor_a, p[e].cor_b]) expect(c[1]).toBeGreaterThan(1.5 * Math.max(c[0], c[2]));
    for (const [r, g, b] of [p[3].cor_a, p[3].cor_b]) { expect(r).toBeGreaterThan(g); expect(g).toBeGreaterThan(b); expect(b / r).toBeGreaterThan(0.6); }
    // Estação fora da faixa cai na última; NaN cai na primavera.
    expect(paletaDaEstacao(BASE, 99)).toEqual(p[3]);
    expect(paletaDaEstacao(BASE, Number.NaN)).toEqual(p[0]);
  });

  it('na primavera e no verão a copa é mais verde e mais escura que a grama: duas massas, não uma', () => {
    const verdeSobreVermelho = (c: number[]): number => c[1] / c[0];
    for (const e of [0, 1]) {
      const p = paletaDaEstacao(BASE, e), grama = superficieJson.visual.grama.cores[e];
      for (const folha of [p.cor_a, p.cor_b]) for (const g of grama) expect(verdeSobreVermelho(folha)).toBeGreaterThan(1.3 * verdeSobreVermelho(g));
      expect((p.cor_a[1] + p.cor_b[1]) / 2).toBeLessThan((grama[0][1] + grama[1][1]) / 2);
    }
  });

  it('a reserva do código repete o JSON (sem o `_leia`)', () => {
    const bruto = folhagemJson as unknown as Record<string, unknown>;
    const semLeia = Object.fromEntries(Object.entries(bruto).filter(([chave]) => chave !== '_leia'));
    expect(semLeia).toEqual(PADRAO);
  });

  it('a neve da copa só acumula no frio e satura em 1', () => {
    const frio = clima({ neve: 1, temperatura: -2 });
    // A taxa é por SEGUNDO DE JOGO: 100 s de nevada cheia = 0,03 (a copa
    // inteira leva ~56 min de jogo ≈ 15 s reais, como diz o `_leia` do JSON).
    let n = 0;
    for (let i = 0; i < 10; i++) n = passoNeveCopa(n, 10, frio, BASE);
    expect(n).toBeCloseTo(0.03, 6);

    // Quente não acumula nada.
    let q = 0;
    for (let i = 0; i < 10; i++) q = passoNeveCopa(q, 1, clima({ neve: 1, temperatura: 10 }), BASE);
    expect(q).toBe(0);

    // Uma nevada longa satura em 1 (nunca passa).
    expect(passoNeveCopa(0, 4000, frio, BASE)).toBe(1);
    expect(passoNeveCopa(0.95, 4000, frio, BASE)).toBe(1);
  });

  it('o degelo começa acima de 3 °C e leva a neve a zero', () => {
    // 3,0 °C exatos: ainda não derrete.
    expect(passoNeveCopa(0.5, 10, clima({ temperatura: 3 }), BASE)).toBe(0.5);
    // 4 °C: 0,0000875 × (4 − 3) × 2 s = 0,000175; sem nevada, nada repõe.
    expect(passoNeveCopa(0.5, 2, clima({ temperatura: 4 }), BASE)).toBeCloseTo(0.499825, 6);
    // 5 °C por 5000 s derrete mais do que há: satura em 0.
    expect(passoNeveCopa(0.5, 5000, clima({ temperatura: 5 }), BASE)).toBe(0);
  });

  it('dt 0, negativo ou NaN não mexe em nada', () => {
    const frio = clima({ neve: 1, temperatura: -5 });
    expect(passoNeveCopa(0.4, 0, frio, BASE)).toBe(0.4);
    expect(passoNeveCopa(0.4, -3, frio, BASE)).toBe(0.4);
    expect(passoNeveCopa(0.4, Number.NaN, frio, BASE)).toBe(0.4);
    expect(passoNeveCopa(0.4, Number.POSITIVE_INFINITY, frio, BASE)).toBe(0.4);

    expect(passoMolhado(0.6, 0, 1, BASE)).toBe(0.6);
    expect(passoMolhado(0.6, -1, 1, BASE)).toBe(0.6);
    expect(passoMolhado(0.6, Number.NaN, 1, BASE)).toBe(0.6);
  });

  it('o molhado persegue a chuva com meia-vida de 1,5 s e satura', () => {
    let m = 0;
    m = passoMolhado(m, 1.5, 1, BASE);
    expect(m).toBeCloseTo(0.5, 6);
    m = passoMolhado(m, 1.5, 1, BASE);
    expect(m).toBeCloseTo(0.75, 6);

    // Chuva cheia por muito tempo: encosta em 1 sem passar.
    let cheio = 0;
    for (let i = 0; i < 200; i++) cheio = passoMolhado(cheio, 0.5, 1, BASE);
    expect(cheio).toBeLessThanOrEqual(1);
    expect(cheio).toBeGreaterThan(0.99);
  });

  it('o molhado seca quando a chuva para', () => {
    const molhadoDeChuva = passoMolhado(0, 6, 1, BASE);
    expect(molhadoDeChuva).toBeGreaterThan(0.9);

    const secando = passoMolhado(molhadoDeChuva, 1.5, 0, BASE);
    expect(secando).toBeCloseTo(molhadoDeChuva * 0.5, 6);
    expect(secando).toBeLessThan(molhadoDeChuva);

    // Sem chuva e sem molhado, continua zero.
    expect(passoMolhado(0, 5, 0, BASE)).toBe(0);
  });

  it('tudo fica em 0..1 mesmo com cfg ausente e clima absurdo', () => {
    const vazio: FolhagemCfg = {};
    const n = passoNeveCopa(0.5, 1e6, clima({ neve: Number.NaN, temperatura: 1e9 }), vazio);
    expect(Number.isFinite(n)).toBe(true);
    expect(n).toBeGreaterThanOrEqual(0);
    expect(n).toBeLessThanOrEqual(1);

    const m = passoMolhado(Number.NaN, 5, Number.NaN, vazio);
    expect(Number.isFinite(m)).toBe(true);
    expect(m).toBeGreaterThanOrEqual(0);
    expect(m).toBeLessThanOrEqual(1);

    // Sem cfg a paleta é a reserva; a estação inválida não quebra.
    for (const e of [-1, 0, 1, 2, 3, 4, Number.NaN]) {
      const p = paletaDaEstacao(vazio, e);
      expect(p.mistura).toBeGreaterThanOrEqual(0);
      expect(p.mistura).toBeLessThanOrEqual(1);
      expect(p.brilho).toBeGreaterThanOrEqual(0);
      expect(p.brilho).toBeLessThanOrEqual(1);
    }
  });

  it('é determinística: a mesma sequência dá o mesmo resultado', () => {
    const rodar = (): [number, number] => {
      let n = 0;
      let m = 0;
      for (let i = 0; i < 50; i++) {
        n = passoNeveCopa(n, 0.5, clima({ neve: 0.7, chuva: 0.3, temperatura: -1 }), BASE);
        m = passoMolhado(m, 0.25, 0.6, BASE);
      }
      return [n, m];
    };
    expect(rodar()).toEqual(rodar());
  });
});

describe('folhagem (patch de shader)', () => {
  it('injeta as âncoras no Lambert sem tocar no patch de vento', () => {
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
    // Finge o patch de vento de `world.ts` (que também ancora em begin_vertex).
    mat.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\n      float ventoSway = 1.0;'
      );
    };
    mat.customProgramCacheKey = () => 'leaf-teste';

    const u = criarFolhagem(BASE);
    aplicarFolhagem(mat, u, true);
    const sh = compilar(mat);

    // O vento continua lá e nenhum include foi duplicado.
    expect(sh.vertexShader).toContain('float ventoSway = 1.0;');
    expect(contar(sh.vertexShader, '#include <begin_vertex>')).toBe(1);
    expect(contar(sh.vertexShader, '#include <project_vertex>')).toBe(1);
    expect(contar(sh.fragmentShader, '#include <color_fragment>')).toBe(1);
    expect(contar(sh.fragmentShader, '#include <opaque_fragment>')).toBe(1);

    // Vértice: normal/posição de mundo, ALTURA sobre a base da instância e a
    // queda da copa rígida.
    expect(sh.vertexShader).toContain('varying vec3 vFolhaNormal');
    expect(sh.vertexShader).toContain('varying vec2 vFolhaOnda');
    expect(sh.vertexShader).toContain('varying float vFolhaY');
    expect(sh.vertexShader).toContain('varying float vFolhaBaseY');
    expect(sh.vertexShader).toContain('vFolhaNormal = normalize(mat3(modelMatrix * instanceMatrix)');
    expect(sh.vertexShader).toContain('vec4 folhaMundo = modelMatrix * instanceMatrix * vec4(transformed, 1.0)');
    expect(sh.vertexShader).toContain('vFolhaBaseY = (modelMatrix * instanceMatrix[3]).y + min(0.0, instanceMatrix[0].y * transformed.x);');
    // As duas cores e a neve variam em ondas, sem sorteio por pixel.
    expect(sh.vertexShader).toContain('vFolhaOnda = vec2(');
    expect(sh.fragmentShader).not.toContain('hashFolha');
    expect(sh.vertexShader).toContain('vFolhaY = folhaMundo.y');
    expect(sh.vertexShader).toContain('transformed = vec3(0.0)');

    // Fragmento: paleta, chuva, neve (com a ALTURA da folha) e o especular.
    expect(sh.fragmentShader).toContain('varying vec3 vFolhaNormal');
    expect(sh.fragmentShader).toContain('varying float vFolhaY');
    expect(sh.fragmentShader).toContain('varying float vFolhaBaseY');
    expect(sh.fragmentShader).toContain('smoothstep(-0.25, 0.85, (vFolhaY - vFolhaBaseY) / 1.2)');
    expect(sh.fragmentShader).toContain('uCopaB');
    expect(sh.fragmentShader).toContain('uNeveCopa');
    expect(sh.fragmentShader).toContain('uSolDir');
    expect(sh.fragmentShader).toContain('vViewPosition');
    expect(sh.fragmentShader).toContain('gl_FragColor.rgb += uLuz * folhaEsp * 0.8');

    // Todos os uniforms do contrato chegaram ao shader (mesma referência).
    for (const nome of [
      'uCopaA',
      'uCopaB',
      'uMistura',
      'uQuedaT3',
      'uBrilho',
      'uNeveCopa',
      'uMolhado',
      'uSolDir',
      'uLuz',
    ]) {
      expect(sh.uniforms[nome]).toBe(u[nome as keyof typeof u]);
    }

    // Programa próprio, mas com a chave do vento preservada.
    expect(mat.customProgramCacheKey()).toBe('leaf-teste|folhagem-r-t3');
  });

  it('a copa flexível não esconde instância e usa metade da paleta', () => {
    const mat = new THREE.MeshLambertMaterial();
    aplicarFolhagem(mat, criarFolhagem(BASE), false);
    const sh = compilar(mat);

    expect(sh.vertexShader).not.toContain('transformed = vec3(0.0)');
    expect(sh.fragmentShader).toContain('uMistura * 0.50');
    // Sem chave anterior própria, o three devolve o fonte do `onBeforeCompile`
    // (default do Material); o que importa é o sufixo da folhagem.
    expect(mat.customProgramCacheKey().endsWith('|folhagem-f')).toBe(true);
  });

  it('a planta baixa muda de cor sem perder o claro-escuro da folha, e o galho e a flor ficam como são', () => {
    const mat = new THREE.MeshLambertMaterial();
    aplicarFolhagem(mat, criarFolhagem(BASE), false);
    const fs = compilar(mat).fragmentShader, cor = trecho(fs, '#include <color_fragment>', '#include <alphamap_fragment>').replace('#include <color_fragment>', '');
    const g = new Glsl(`${fs.slice(0, fs.indexOf('#define LAMBERT'))}\nvec3 pinta(vec3 c) { vec4 diffuseColor = vec4(c, 1.0); ${cor}\n return diffuseColor.rgb; }`);
    const ferrugem = [0.5, 0.18, 0.05], em = (perda: number) => {
      g.por({ uCopaA: ferrugem, uCopaB: ferrugem, uMistura: 1, uNeveCopa: 0, uMolhado: 0, uPerdaMedia: perda, vFolhaOnda: [0.5, 0.5], vFolhaNormal: [0, 1, 0], vFolhaY: 1, vFolhaBaseY: 0 });
      return (c: number[]): number[] => g.funcao<number[]>('pinta')(c);
    };
    const luz = (c: number[]): number => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
    const pe = em(1)([0.03, 0.09, 0.02]), ponta = em(1)([0.08, 0.2, 0.05]);
    for (const c of [pe, ponta]) expect(c[0]).toBeGreaterThan(c[1]);
    expect(luz(ponta) / luz(pe)).toBeGreaterThan(1.5);
    for (const c of [[0.3, 0.2, 0.12], [0.8, 0.7, 0.75]]) em(1)(c).forEach((x, i) => expect(x).toBeCloseTo(c[i], 5));
    // Na noite sem luar a cor do vértice e a da estação já vêm mais escuras: a folha escurece uma vez só.
    g.por({ uPerdaMedia: 0.5, uCopaA: ferrugem.map((x) => x * 0.5), uCopaB: ferrugem.map((x) => x * 0.5) });
    const noite = g.funcao<number[]>('pinta')([0.04, 0.1, 0.025]);
    noite.forEach((x, i) => expect(x).toBeCloseTo(ponta[i] * 0.5, 2));
  });

  it('atualizarFolhagem escreve a paleta, a neve e o molhado sem recriar o material', () => {
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
    const u = criarFolhagem(BASE);
    aplicarFolhagem(mat, u, true);
    const programa = mat.onBeforeCompile;

    atualizarFolhagem(
      u,
      2,
      clima({ neve: 1, chuva: 1, temperatura: -2 }),
      250,
      1.5,
      new THREE.Vector3(0, -1, 0),
      new THREE.Color(0.5, 0.5, 0.5)
    );

    const outono = PADRAO.estacoes[2];
    expect(u.uCopaA.value.toArray()).toEqual(outono.cor_a);
    expect(u.uCopaB.value.toArray()).toEqual(outono.cor_b);
    expect(u.uMistura.value).toBe(outono.mistura);
    expect(u.uQuedaT3.value).toBe(desfolhaGradual(2.5 / 4));
    expect(u.uBrilho.value).toBe(outono.brilho);
    expect(u.uNeveCopa.value).toBeCloseTo(0.075, 6); // 0,0003 × 1 × 250 s de jogo
    expect(u.uMolhado.value).toBeCloseTo(0.5, 6); // meia-vida de 1,5 s
    expect(u.uSolDir.value.toArray()).toEqual([0, -1, 0]);
    expect(u.uLuz.value.getHex()).toBe(new THREE.Color(0.5, 0.5, 0.5).getHex());
    // Nada de material/programa novo: o `onBeforeCompile` é o mesmo.
    expect(mat.onBeforeCompile).toBe(programa);

    // Sem clima, o que estava na folha não muda (dt zero) e a Estação muda.
    atualizarFolhagem(u, 3, null, 0, 0, new THREE.Vector3(0, 1, 0), new THREE.Color(1, 1, 1));
    expect(u.uQuedaT3.value).toBe(1);
    expect(u.uNeveCopa.value).toBeCloseTo(0.075, 6);
  });
});
