import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import superficieJson from '../../dados/superficie.json';
import { criarChao } from '../src/chao_view';
import { GLSL_ESTILO_CHAO, uniformsEstiloChao } from '../src/estilo_chao';
import { criarSistemaGrama, materialFaixaJunco } from '../src/grama_view';
import { materialDasFormas, pontoDaCabeca } from '../src/microfauna_view';
import { BANHADO, LAMA_BEIRA_GLSL, cascaPodeAparecer, criarMaterialRelevo, criarRelevo, lamaDaBeiraNaFrente, tetoDaLamaDaBeira } from '../src/relevo_view';
import { TOQUES_BOIA } from '../src/sim/boia_rastro';
import { GLSL_CURVA, curvarPonto } from '../src/sim/curva_arvore';
import { pontosBeira, pontosDaBeira } from '../src/sim/grama_caixas';
import { estiloCampo, estiloQuente, estiloRala, estiloTerra } from '../src/sim/grama_estilo';
import { aguaCobre } from '../src/sim/mapa/abrigo_junco';
import { codificaPar, planoDoPar, quadrosDoJunco, type CartaoBeira } from '../src/sim/mapa/beira_plantas';
import { banhadoDosMateriais } from '../src/sim/mapa/campo';
import { serraEm } from '../src/sim/mapa/serra';
import { zonasDaSerra } from '../src/sim/mapa/zonas_serra';
import { lamaDaBeira, lamaEntra, lamaNoGramado } from '../src/sim/pegadas';
import { cobreLama, type VolumeCfg } from '../src/sim/relevo';
import { materiaisDaGrama } from './apoio/grama';
import { geometriaTerrenoRelevo } from '../src/terreno_relevo_view';
import { SOMA_NA_MONTANHA, gerarChunkRelevo } from '../src/sim/mapa/relevo_chunk';
import { compilar } from './apoio/shader';
import { Glsl, conferir, grade, trecho } from './apoio/glsl';

/** LR2 — as contas do chão, das plantas e dos bichos repetidas em TypeScript contra o texto que o jogo manda à GPU.
 * Fora daqui a pétala do cartão (`pixelsCartaoFlor`): parece a do shader da grama, mas desenha outra flor. */

type P3 = [number, number, number];

describe('a bicada do pássaro', () => {
  it('a cabeça desce no pescoço e vira', () => {
    const vs = compilar(materialDasFormas()).vertexShader;
    const g = new Glsl(`attribute vec3 position;
      ${trecho(vs, '#include <common>', '#include <batching_pars_vertex>')}
      vec3 alvo() { vec3 microP; ${trecho(vs, 'vec3 pv =', 'objectNormal =')} return microP; }`);
    conferir(grade([[0.12, 0.19, 0], [0.3, 0.35, 0.05], [0.45, 0.3, -0.08]] as P3[], [-0.4, 0, 0.3, 0.9], [-1.2, 0, 0.7, 3]),
      (p, bica, vira) => g.por({ position: p, aCorA: [0, 0, 0, bica], aPose: [1, 0, 0, vira] }).funcao<number[]>('alvo')(), pontoDaCabeca, 1e-6);
  });
});

const sh = compilar(criarMaterialRelevo({} as never, superficieJson));

describe('a lama e a casca do chão', () => {
  it('o banhado é o mesmo na casca e na pata, e o húmus debaixo da urze da serra não é banhado', () => {
    const g = new Glsl(`float banhado(vec4 p) { return ${BANHADO('p')}; }`).funcao<number>('banhado');
    conferir(grade([0, 0.1, 0.32, 0.6, 1], [0, 0.03, 0.05, 0.12], [0, 0.4, 0.9]), (terra, rocha, campo) => g([terra, rocha, 0, campo]), banhadoDosMateriais, 1e-5);
    // Nos chunks do jogo: no urzal o peso de terra vem do húmus.
    let chunks = 0, humus = 0;
    for (let cz = -40; cz < 40 && chunks < 4; cz++) for (let cx = -40; cx < 40 && chunks < 4; cx++) {
      const x = cx * 16 + 8, z = cz * 16 + 8;
      if (serraEm(x, z, 42) < 0.9 || zonasDaSerra(x, z, 42).urze < 0.9) continue;
      chunks++;
      const p = geometriaTerrenoRelevo(gerarChunkRelevo(cx, cz, 42)).getAttribute('pesosBioma');
      for (let k = 0; k < p.count; k++) {
        const q = [p.getX(k), p.getY(k), p.getZ(k), p.getW(k)], soma = q.reduce((a, b) => a + b);
        if (soma < 0.5 || q[0] / soma < 0.1) continue;
        humus++;
        expect(g(q.map((v) => v / soma))).toBeLessThan(0.05);
      }
    }
    expect(humus).toBeGreaterThan(300);
  });

  it('a lama da beira onde a pata afunda é a que a casca desenha sem ruído', () => {
    const g = new Glsl(LAMA_BEIRA_GLSL);
    conferir(grade([-1, 0, 0.0005, 0.001, 0.2, 0.6, 0.9, 1, 1.12, 1.2, 1.3], [-0.1, 0.03, 0.05, 0.08, 0.13], [0.2, 0.33, 0.45, 0.6, 1]),
      (beira, altura, causa) => g.funcao('relevoLamaBeira')(beira, altura, causa, 0.5, 0), lamaDaBeira, 1e-6);
  });

  describe('a lama do banhado e a da chuva param na beira da água', () => {
    // O G do splat depois do corte, com o ruído da mancha dado. Num ponto só não há derivada de tela.
    // Sem gramado por cima: o que ele tira é o do B99, abaixo.
    const g = new Glsl(`uniform sampler2D tDetalhe; varying vec2 vRelevoXZ; varying vec4 vRelevoPiso, vRelevoNua; varying float vRelevoSeca; uniform vec2 relevoUv, uRelevoBordaL, marca; uniform float gramado, rala;
      ${LAMA_BEIRA_GLSL} float relevoGramaEm(vec2 uv) { return gramado; } vec2 pegadaEm(vec2 xz) { return marca; } vec2 estiloTerraFaixas(vec2 xz) { return vec2(rala, rala); }
      float alvo(float umidade, float vRelevoBeira, float vRelevoCausa, vec2 relevoBA) { vec4 relevoSp = vec4(0.0, umidade, 0.0, 0.0);
        ${trecho(sh.fragmentShader, 'float relevoBeiraL =', 'float relevoGrao =').replace(/ - abs\(dFd[xy]\(relevoBA\.x\)\)/g, '').replaceAll('NO_QUADRADO', '')} return relevoSp.g; }`);
    g.por({ vRelevoXZ: [0, 0], relevoUv: [0, 0], uRelevoBordaL: [0.3, 0.6], vRelevoPiso: [0, 0, 1, 1], vRelevoNua: [0, 0, 0, 0], vRelevoSeca: 1, gramado: 0, rala: 0, marca: [0, 0] });
    const umidade = (beira: number, mancha: number, causa = 0, g0 = 1): number =>
      g.por({ tDetalhe: { em: () => [mancha, 0, 0, 0] } }).funcao<number>('alvo')(g0, beira, causa, [beira, 0]);

    it('em terra, longe e rente, ela é a de sempre; do raso ao meio do lago, o fundo é o leito', () => {
      for (const mancha of [0, 0.5, 1]) {
        for (const beira of [0, 0.0005, 0.001, 0.3, 0.9, 1, 1.01]) expect(umidade(beira, mancha), `beira ${beira}, mancha ${mancha}`).toBe(1);
        for (const beira of [1.1, 1.19, 1.2, 1.21, 1.6, 2, 40]) expect(umidade(beira, mancha), `beira ${beira}, mancha ${mancha}`).toBe(0);
      }
    });

    it('a da beira, com causa, passa inteira pela linha da água', () => {
      expect(umidade(1.02, 0.5, 1, 0)).toBeCloseTo(0.85, 6);
      expect(umidade(1.02, 0.5, 1, 1)).toBe(1);
    });

    it('a pata lê o mesmo corte', () => {
      conferir(grade([0, 0.5, 1, 1.03, 1.05, 1.08, 1.1, 1.13, 1.17, 1.19, 1.3, 2]), (beira) => umidade(beira, 0.5), lamaEntra, 1e-6);
    });

    it('a da chuva não cobre o gramado nem a terra nua, onde só a marca da pata a mostra; a da beira segue', () => {
      const em = (gramado: number, trilha: number, rala: number, marca: number, beira = 0, causa = 0): number => {
        g.por({ gramado, rala, marca: [marca, 0], vRelevoPiso: [0, 0, 1 - trilha, 1], vRelevoNua: [0, 0, 0, trilha] });
        return umidade(beira, 0.5, causa);
      };
      // Chão sem grama (areia, rocha): como sempre, com ou sem marca.
      expect(em(0, 0, 0, 0)).toBe(1);
      // O banhado tem gramado por cima e é lama mesmo assim; entre ele e a mata, aos poucos.
      for (const [seca, lama] of [[0, 1], [0.5, 0.5], [1, 0]]) {
        g.por({ vRelevoSeca: seca });
        expect(em(1, 0, 0, 0)).toBeCloseTo(lama, 6);
      }
      // No gramado nenhuma, nem com a marca; na trilha e na clareira, só a da marca.
      for (const marca of [0, 1]) expect(em(1, 0, 0, marca)).toBe(0);
      for (const [trilha, rala] of [[1, 0], [0, 1]]) { expect(em(1, trilha, rala, 0)).toBe(0); expect(em(1, trilha, rala, 1)).toBe(1); }
      // A margem do rio dentro do gramado tem a lama dela.
      expect(em(1, 0, 0, 0, 1.02, 1)).toBeCloseTo(0.85, 6);
      // A pata marca onde a casca mostra.
      conferir(grade([0, 0.5, 1], [0, 0.3, 0.6, 1]), (gramado, terra) => em(gramado, terra, 0, 1), (gramado, terra) => lamaNoGramado(gramado, terra), 1e-6);
      g.por({ gramado: 0, rala: 0, marca: [0, 0] });
    });
  });

  // Quanto a neve e a lama cobrem no fragmento, com o grão do detalhe (0..1) dado.
  const cobre = new Glsl(`uniform sampler2D tDetalhe; varying vec2 vRelevoXZ; uniform float uRelevoGrao, uRelevoBordaRuido; uniform vec2 uRelevoBordaN, uRelevoBordaL;
    vec2 alvo(vec4 relevoSp) { ${trecho(sh.fragmentShader, 'float relevoGrao =', '// Trilha compactada')} return vec2(relevoCobreN, relevoCobreL); }`);
  const v2 = (nome: string): [number, number] => (sh.uniforms[nome].value as THREE.Vector2).toArray() as [number, number];
  const RUIDO = sh.uniforms.uRelevoBordaRuido.value as number;
  cobre.por({ vRelevoXZ: [0, 0], uRelevoGrao: sh.uniforms.uRelevoGrao.value, uRelevoBordaRuido: RUIDO, uRelevoBordaN: v2('uRelevoBordaN'), uRelevoBordaL: v2('uRelevoBordaL') });
  const cobertura = (r: number, g: number, grao: number): number[] =>
    cobre.por({ tDetalhe: { em: () => [grao, 0, 0, 0] } }).funcao<number[]>('alvo')([r, g, 0, 0]);

  it('a lama que as pegadas leem é a que o fragmento cobre', () => {
    conferir(grade([0, 0.3, 0.36, 0.5, 0.7, 0.8, 1], [0, 0.17, 0.3, 0.5, 1]), (umidade, neve) => cobertura(neve, umidade, 0.5)[1],
      (umidade, neve) => cobreLama(umidade, neve, superficieJson.visual.volume as unknown as VolumeCfg), 1e-6);
  });

  it('a casca escondida é só a que o fragmento descartaria inteira', () => {
    const vistos = new Set<boolean>();
    for (const [r, g] of grade([0, 1, 5, 12, 30, 60, 200], [0, 1, 20, 40, 45, 60, 200])) {
      const aparece = cascaPodeAparecer(Uint8Array.of(0, 0, 0, 0, r, g, 0, 0), v2('uRelevoBordaN'), v2('uRelevoBordaL'), RUIDO);
      vistos.add(aparece);
      if (aparece) continue;
      for (const grao of [0, 0.5, 1]) {
        const [n, l] = cobertura(r / 255, g / 255, grao);
        expect(n + l, `r ${r}, g ${g}, grão ${grao}`).toBeLessThan(0.02);
      }
    }
    expect(vistos.size).toBe(2);
  });
});

describe('a casca sem neve nem chuva só desenha a lama da beira', () => {
  const g = new Glsl(LAMA_BEIRA_GLSL), RUIDOS = [0, 0.5, 1];
  /** A maior lama do GLSL no ponto, com o micro-relevo e os dois ruídos nos extremos. */
  const maior = (beira: number, altura: number, causa: number, micro: number): number => {
    let m = 0;
    for (const sobe of beira < 0.001 || beira >= 1.6 ? [0] : [-micro, 0, micro]) for (const anda of sobe ? [-0.1, 0, 0.2] : [0]) for (const mancha of RUIDOS) for (const borda of [-0.5, 0, 0.5])
      m = Math.max(m, g.funcao<number>('relevoLamaBeira')(beira + anda, altura + sobe, causa, mancha, borda));
    return m;
  };

  it('o teto nunca fica abaixo da lama do shader, e é zero longe da água', () => {
    let positivos = 0;
    for (const [beira, altura, causa, micro] of grade([0, 0.0005, 0.01, 0.5, 0.95, 1.05, 1.19, 1.3, 1.6, 2], [-0.1, 0, 0.1, 0.2, 0.25, 0.3], [0, 0.03, 0.2, 0.4, 0.7, 1], [0, 0.05])) {
      const lama = maior(beira, altura, causa, micro), teto = tetoDaLamaDaBeira(beira, beira, causa, altura, micro);
      expect(lama, `beira ${beira}, altura ${altura}, causa ${causa}, micro ${micro}`).toBeLessThanOrEqual(teto + 1e-6);
      if (lama > 0) positivos++;
    }
    expect(positivos).toBeGreaterThan(20);
    expect(tetoDaLamaDaBeira(0, 0, 1, 0, 0)).toBe(0);
    expect(tetoDaLamaDaBeira(1, 1, 1, 0.3, 0)).toBe(0);
  });

  it('chunks com água: os mesmos triângulos, os da lama na frente, e o resto não passa do limiar', () => {
    const BORDA = superficieJson.visual.volume.lama_borda as [number, number];
    let comCorte = 0;
    for (const [cx, cz, semente] of [[9, -5, 42], [2, -9, 20261130]] as const) {
      const geo = geometriaTerrenoRelevo(gerarChunkRelevo(cx, cz, semente));
      const tri = (): string[] => {
        const a = geo.index!.array, r: string[] = [];
        for (let i = 0; i < a.length; i += 3) r.push(`${a[i]},${a[i + 1]},${a[i + 2]}`);
        return r;
      };
      const antes = tri(), n = lamaDaBeiraNaFrente(geo, BORDA), depois = tri();
      expect([...depois].sort()).toEqual([...antes].sort());
      if (n > 0 && n < geo.index!.count) {
        comCorte++;
        expect(geo.index!.version, 'o índice novo sobe à GPU').toBeGreaterThan(0);
      }
      const beira = geo.getAttribute('beiraAgua'), margem = geo.getAttribute('margemAgua'), viva = geo.getAttribute('beiraViva'), idx = geo.index!;
      for (let i = n; i < idx.count; i += 61) {
        const v = idx.getX(i);
        expect(cobertura0(maior(beira.getX(v), margem.getX(v), margem.getY(v), viva.getZ(v)))).toBe(0);
      }
    }
    expect(comCorte).toBeGreaterThan(0);
  });

  /** A cobertura da lama com o ruído da borda no extremo a favor dela. */
  const cobertura0 = (lama: number): number => {
    const [a, b] = superficieJson.visual.volume.lama_borda;
    return THREE.MathUtils.smoothstep(lama, a - 0.2, b - 0.2);
  };

  it('a lama da beira junta os três vértices do triângulo, qualquer que seja o molhado', () => {
    for (let molhado = 0; molhado < 3; molhado++) {
      const geo = new THREE.BufferGeometry(), um = (v: number): number[] => [0, 1, 2].map((i) => (i === molhado ? v : 0));
      geo.setIndex([0, 1, 2]);
      geo.setAttribute('beiraAgua', new THREE.Float32BufferAttribute(um(1), 1));
      geo.setAttribute('margemAgua', new THREE.Float32BufferAttribute(um(1).flatMap((c) => [0, c]), 2));
      geo.setAttribute('beiraViva', new THREE.Float32BufferAttribute(new Array(12).fill(0), 4));
      expect(lamaDaBeiraNaFrente(geo, [0.35, 0.75]), `vértice ${molhado}`).toBe(3);
    }
  });

  it('a casca lê a lama da beira e a pegada em todo pixel em que pesam', () => {
    for (const linha of [
      'if (NO_QUADRADO(vRelevoBeira) >= 0.001 && relevoBA.x - abs(dFdx(relevoBA.x)) - abs(dFdy(relevoBA.x)) <= 1.2)',
      'if (NO_QUADRADO(relevoBeiraL) > 0.0) relevoBaixo =',
      'relevoCobreL > 0.0 ? pegadaEm(vRelevoXZ)',
    ]) expect(sh.fragmentShader).toContain(linha);
  });

  it('a malha: seca desenha só a frente, molhada desenha tudo, e o chão, que divide a geometria, sempre tudo', () => {
    const chao = { tSplat: { value: null } }, mat = criarMaterialRelevo(chao, superficieJson);
    const fonte = new THREE.Mesh(geometriaTerrenoRelevo(gerarChunkRelevo(9, -5, 42)), new THREE.MeshLambertMaterial());
    const { mesh } = criarRelevo(fonte, chao, superficieJson, undefined, mat), geo = mesh.geometry, total = geo.index!.count;
    const noDesenho = (): number => {
      mesh.onBeforeRender(null as never, null as never, null as never, null as never, null as never, null as never);
      const n = Math.min(total, geo.drawRange.count);
      mesh.onAfterRender(null as never, null as never, null as never, null as never, null as never, null as never);
      expect(geo.drawRange.count).toBe(Infinity);
      return n;
    };
    const subir = mat.userData.atualizarCasca as (t: Uint8Array) => void;
    expect(noDesenho()).toBe(total);
    subir(Uint8Array.of(0, 0, 0, 0));
    expect(noDesenho()).toBeLessThan(total);
    subir(Uint8Array.of(0, 255, 0, 0));
    expect(noDesenho()).toBe(total);
    subir(Uint8Array.of(0, 0, 0, 0));
    expect(noDesenho()).toBeLessThan(total);
    subir(Uint8Array.of(255, 0, 0, 0));
    expect(noDesenho()).toBe(total);
  });

  it('molhado longe do chunk não o faz desenhar tudo; encostado nele, dentro dele ou com a janela andando, faz', () => {
    // Janela de 5 × 5 chunks, 2 texels por unidade; o chunk (9, -5) fica no meio.
    const LADO = 160, dados = new Uint8Array(LADO * LADO * 4), origem = new THREE.Vector2(7 * 16, -7 * 16);
    const chao = { tSplat: { value: new THREE.DataTexture(dados, LADO, LADO) }, uChaoOrigem: { value: origem }, uChaoTam: { value: new THREE.Vector2(80, 80) } };
    const mat = criarMaterialRelevo(chao, superficieJson), subir = mat.userData.atualizarCasca as (t: Uint8Array) => void;
    const base = geometriaTerrenoRelevo(gerarChunkRelevo(9, -5, 42));
    base.computeBoundingBox();
    const { min, max } = base.boundingBox!;
    expect([min.x, max.x, min.z, max.z]).toEqual([144, 160, -80, -64]);
    const { mesh } = criarRelevo(new THREE.Mesh(base, new THREE.MeshLambertMaterial()), chao, superficieJson, undefined, mat), total = base.index!.count;
    const inteira = (): boolean => {
      mesh.onBeforeRender(null as never, null as never, null as never, null as never, null as never, null as never);
      const n = Math.min(total, base.drawRange.count);
      mesh.onAfterRender(null as never, null as never, null as never, null as never, null as never, null as never);
      return n === total;
    };
    // O chunk ocupa os texels 64 a 95 nos dois eixos.
    const molhar = (x: number, z: number, canal: number): boolean => {
      dados.fill(0);
      dados[(z * LADO + x) * 4 + canal] = 255;
      subir(dados);
      return inteira();
    };
    for (const canal of [0, 1]) {
      for (const [x, z] of [[0, 0], [159, 80], [80, 0], [48, 80], [80, 112]]) expect(molhar(x, z, canal), `${x},${z}`).toBe(false);
      for (const [x, z] of [[64, 64], [95, 95], [80, 80], [63, 80], [96, 80], [80, 60], [103, 80], [80, 103]]) expect(molhar(x, z, canal), `${x},${z}`).toBe(true);
    }
    // A janela anda sem o splat subir: o texel molhado passa para baixo do chunk.
    expect(molhar(16, 80, 1)).toBe(false);
    origem.x += 24;
    expect(inteira()).toBe(true);
    // Fora da janela vale a borda, como na textura.
    origem.set(144 + 40, -7 * 16);
    expect(molhar(0, 80, 1)).toBe(true);
  });
});

describe('a faixa do junco', () => {
  it('a água sobre o chão, do seco à lâmina cheia, com e sem a subida', () => {
    const fs = materialFaixaJunco({ value: 0 }).fragmentShader;
    const g = new Glsl(`uniform float uFaixaSobe, uFaixaPeso; varying vec3 vFaixa; float alvo() { ${trecho(fs, 'float agua =', 'float f =')} return agua; }`);
    const alturas = [-0.2, 0, 0.3, 0.7, 1.4];
    conferir(grade(alturas, [-1, 0, 0.002, 0.01, 0.02, 0.03, 0.05, 0.08, 0.3], [0, 0.04]),
      (_chao, fundo, sobe) => g.por({ vFaixa: [0, 0, fundo], uFaixaSobe: sobe, uFaixaPeso: 1 }).funcao('alvo')(), (chao, fundo, sobe) => aguaCobre(chao, chao + fundo + sobe), 2e-5);
  });
});

describe('o estilo da grama na base', () => {
  it('a mancha e a clareira são os números do shader, bit a bit', () => {
    const u = uniformsEstiloChao();
    const g = new Glsl(GLSL_ESTILO_CHAO);
    const p = { manchaEscala: u.uChaoManchaEscala.value as number, terraEscala: u.uChaoTerraEscala.value as number, terraLimiar: u.uChaoTerraLimiar.value as number };
    g.por({ uChaoManchaEscala: p.manchaEscala, uChaoTerraEscala: p.terraEscala, uChaoTerraLimiar: p.terraLimiar });
    const eixo = [-3071.25, -511.7, -40, -1, 0, 3.3, 57, 260.4, 2890.6].map(Math.fround);
    conferir(grade(eixo, eixo), (x, z) => g.funcao('estiloQuente')([x, z]), (x, z) => estiloQuente(x, z, p), 0);
    conferir(grade(eixo, eixo), (x, z) => g.funcao<number[]>('estiloTerraFaixas')([x, z])[0], (x, z) => estiloTerra(x, z, p), 0);
    // A cor da terra acaba onde a grama acaba: a mesma faixa que a rareia.
    conferir(grade(eixo, eixo), (x, z) => g.funcao<number[]>('estiloTerraFaixas')([x, z])[1], (x, z) => estiloRala(x, z, p), 0);
    conferir(grade(eixo, eixo), (x, z) => g.funcao('estiloCampo')([x, z]), estiloCampo, 0);
  });

  it('no miolo da clareira o chão é só terra, em qualquer torrão; na borda o torrão fura o verde', () => {
    const mat = new THREE.MeshLambertMaterial();
    criarChao(mat, superficieJson);
    const conta = trecho(compilar(mat).fragmentShader, 'terraRota = max(uChaoTerraForca', 'terraSolta = terraLugar.rgb *');
    const g = new Glsl(`uniform float uChaoTerraForca, terraChao, terraCor; uniform vec4 resto; float alvo() { float terraRota; ${conta} return terraRota; }`);
    const peso = (terraCor: number, torrao: number): number => g.por({ uChaoTerraForca: 0.85, terraChao: 0.85, terraCor, resto: [torrao, 0, 0, 0] }).funcao('alvo')() / 0.85;
    for (const torrao of [0, 0.3, 0.6, 1]) {
      // 0,85: o teto da clareira (`uChaoTerraForca`); 1: o da trilha de bicho.
      for (const cheia of [0.85, 1]) expect(peso(cheia, torrao)).toBeCloseTo(1, 6);
      expect(peso(0, torrao)).toBe(0);
    }
    expect(peso(0.4, 0.8)).toBeGreaterThan(peso(0.4, 0.4) + 0.2);
  });

  it('na montanha a lama leva menos verde, como o piso, e na serra ela não abre clareira', () => {
    const v = compilar(criarMaterialRelevo({} as never, superficieJson)).vertexShader;
    const g = new Glsl(`uniform float trilhaChao; uniform vec4 relevoMundo; uniform vec2 tomChao; uniform vec4 pesosBioma; vec4 alvo() { vec4 vRelevoPiso; ${trecho(v, 'vRelevoPiso = vec4(', '// A terra da trilha')} return vRelevoPiso; }`);
    const piso = (y: number, ...pesosBioma: number[]): number[] => g.por({ trilhaChao: 0, relevoMundo: [0, y, 0, 1], tomChao: [0, 0], pesosBioma: pesosBioma.map((x) => x / 255) }).funcao<number[]>('alvo')();
    expect(piso(0, 0, 0, 255, 0).slice(2)).toEqual([1, 1]);
    expect(piso(0, 0, 0, SOMA_NA_MONTANHA, 0)[2]).toBeCloseTo(0.7, 5);
    expect(piso(100, 0, 0, SOMA_NA_MONTANHA, 0)[2]).toBeCloseTo(0.4, 5);
    expect(piso(0, 0, 20, 235, 0)[3]).toBe(0);
    expect(compilar(criarMaterialRelevo({} as never, superficieJson)).fragmentShader).toContain('estiloTerraFaixas(vRelevoXZ).y * vRelevoPiso.w;');
  });
});

describe('a árvore curvada para a água', () => {
  it('o ponto do tronco, acima do encaixe e na copa', () => {
    const g = new Glsl(GLSL_CURVA);
    const pontos: P3[] = [[0, -0.2, 0], [0.2, 0, -0.1], [0.15, 0.9, 0.1], [-0.1, 1.7, 0.2], [0.1, 3, 0], [1.4, 4.2, -0.8]];
    conferir(grade(pontos, [[1, 0], [-0.6, 0.8]], [-0.1, 0, 1e-5, 0.06, 0.25], [3, 1.6, -3]),
      (p, d, angulo, comprimento) => g.funcao<number[]>('curvarPonto')(p, [...d, angulo, comprimento]),
      (p, [dx, dz], angulo, comprimento) => curvarPonto(p, { dx, dz, angulo, comprimento }), 1e-5);
  });
});

describe('a forma do cartão da beira', () => {
  // O vértice inteiro da beira, sem vento, sopro nem animal: sobra a forma em repouso.
  const vs = compilar(materiaisDaGrama(criarSistemaGrama({}, {})).beira).vertexShader;
  const g = new Glsl(`uniform mat4 modelMatrix, viewMatrix; uniform vec3 cameraPosition; attribute vec3 position, instanceColor; attribute vec2 uv; attribute mat4 instanceMatrix;
    ${vs.slice(0, vs.indexOf('#include <batching_pars_vertex>'))}
    vec3 alvo() { vec3 transformed = position; ${trecho(vs, 'float beiraCol = 0.0;', 'vNormalCima =')} return (instanceMatrix * vec4(transformed, 1.0)).xyz; }`,
  ['USE_INSTANCING', 'USE_INSTANCING_COLOR']);
  const I = new THREE.Matrix4();
  g.por({
    modelMatrix: I.elements, cameraPosition: [0, 5, 9], uVentoTime: 0, uVentoDir: [1, 0], uVentoBase: 0, uBeiraCheia: 0, uSemMoitaMata: 0, uQueimaCaixa: [0, 0, 0, 0],
    uRajadas: Array(16).fill(0), uSoproBaixo: Array(40).fill(0), uPassagemCaixa: [0, 0, -1], uBoiaCaixa: [0, 0, 0], uBoiaToques: Array(4 * (TOQUES_BOIA + 1)).fill(0),
  });
  g.por({ uBrisas: Array(numeros(vs, 'uBrisas')).fill(0) });
  const cartao = pontosBeira();
  /** Os 8 vértices que o shader monta; o quadrado colapsado num ponto (que a GPU descarta) sai. */
  const montado = (col: number, b: number, m = I): P3[] => {
    const v = Array.from({ length: 8 }, (_, i) => {
      const position = cartao.slice(i * 3, i * 3 + 3);
      return g.por({ position, uv: [0, position[1]], instanceColor: [col, 0.5, b], instanceMatrix: m.elements }).funcao<P3>('alvo')();
    });
    return [v.slice(0, 4), v.slice(4)].filter((q) => q.some((p) => String(p) !== String(q[0]))).flat();
  };
  const PARES = [null, { lx: 0.1, lz: -0.2, ang: 0.7, alt: 0.8 }, { lx: -1, lz: 1, ang: 0, alt: 0 }, { lx: 1, lz: -1, ang: 6.2, alt: 9 }].map(codificaPar);
  /** Em ordem, para comparar os pontos sem depender de qual vértice vem antes. */
  const emOrdem = (ps: P3[]): number[] => ps.map((p) => p.map((x) => Math.round(x * 1e4) / 1e4 + 0)).sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2]).flat();

  it('os pontos medidos no alcance são os que o shader desenha', () => {
    for (const [col, b] of [...PARES.map((p) => [0, p]), [1, 0], [2, 0], [5, 0]]) {
      const out = new Float64Array(24), n = pontosDaBeira(col, b, 1, out);
      const ts = Array.from({ length: n }, (_, i) => [...out.slice(i * 3, i * 3 + 3)] as P3);
      const [a, c] = [emOrdem(montado(col, b)), emOrdem(ts)];
      expect(a.length, `coluna ${col}, b ${b}`).toBe(c.length);
      a.forEach((x, k) => expect(x, `coluna ${col}, b ${b}`).toBeCloseTo(c[k], 3));
    }
  });

  it('o segundo plano do junco e o pé de cada quadrado no mundo', () => {
    const c = { x: 12.5, z: -7.25, giro: 0.9, largura: 1.3 };
    const m = new THREE.Matrix4().makeRotationY(c.giro).scale(new THREE.Vector3(c.largura, 1, c.largura)).setPosition(c.x, 0, c.z);
    for (const par of [undefined, ...PARES]) {
      const v = montado(par === undefined ? 1 : 0, par ?? 0, m);
      const quadros = quadrosDoJunco({ ...c, par } as CartaoBeira);
      expect(v.length).toBe(quadros.length * 4);
      quadros.forEach((q, k) => q.forEach(([x, z], i) => {
        expect(v[k * 4 + i][0]).toBeCloseTo(x, 4);
        expect(v[k * 4 + i][2]).toBeCloseTo(z, 4);
      }));
      if (par !== undefined && quadros.length > 1) expect(v[6][1]).toBeCloseTo(planoDoPar(par).alt, 5);
    }
  });
});

/** Quantos números cabem num `uniform vec4 nome[N]` do texto. */
function numeros(texto: string, nome: string): number {
  return 4 * Number(new RegExp(`uniform vec4 ${nome}\\[(\\d+)\\]`).exec(texto)![1]);
}
