import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import type { FloraTipada, TipoFlora } from '../src/sim/flora_plano';
import { aplicarFolhaNaSombra, aplicarFolhaRecortada, atributoFolha } from '../src/folha_recortada';
import { FORMAS_DA_FOLHA, abrirLugar, lugarNaFolha } from '../src/sim/lugar_folha';
import { gemeaDeSombra } from '../src/sombra_indexada';
import { criarFloraDeTeste, floraDoJogo, lerDado } from './apoio/flora';
import { Glsl, trecho } from './apoio/glsl';
import { compilar } from './apoio/shader';

const fragmento = ((): string => {
  const mat = new THREE.MeshLambertMaterial();
  aplicarFolhaRecortada(mat);
  return compilar(mat).fragmentShader;
})();
const contorno = new Glsl(trecho(fragmento, 'float folhaContorno(', '#define LAMBERT')).funcao('folhaContorno');
const numero = (forma: (typeof FORMAS_DA_FOLHA)[number]): number => FORMAS_DA_FOLHA.indexOf(forma) + 1;

describe('o lugar na folha', () => {
  it('o que a malha escreve é o que o shader lê: o pé à ponta, o lado e a forma', () => {
    const casos = FORMAS_DA_FOLHA.flatMap((forma) => Array.from({ length: 13 }, (_, i) => [0, 0.5, 1].map((lado) => ({ forma, t: i / 12, lado }))).flat());
    const codigos = casos.map((c) => lugarNaFolha(c.forma, c.t, c.lado));
    expect(new Set(codigos).size).toBe(casos.length);
    const a = atributoFolha(codigos, casos.length);
    casos.forEach(({ forma, t, lado }, v) => {
      expect(abrirLugar(codigos[v])).toEqual({ forma: numero(forma), t, lado });
      // O shader divide os dois primeiros por 255.
      expect(Math.abs(a.getX(v) / 255 - t)).toBeLessThan(0.5 / 255 + 1e-9);
      expect(Math.abs(a.getY(v) / 255 - lado)).toBeLessThan(0.5 / 255 + 1e-9);
      expect(a.getZ(v)).toBe(numero(forma));
    });
  });

  it('o que não é folha leva zero, com código ou sem', () => {
    for (const codigos of [undefined, [0, 0, 0]]) expect([...atributoFolha(codigos, 3).array]).toEqual(Array(12).fill(0));
  });
});

describe('a sombra da folha', () => {
  it('recorta antes de gravar a profundidade, e deixa passar luz entre os folíolos', () => {
    const mat = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
    aplicarFolhaNaSombra(mat);
    const f = compilar(mat).fragmentShader, corte = f.indexOf('folhaContorno(frT, 3.0, 0.0)');
    expect(corte).toBeGreaterThan(0);
    expect(f.indexOf('discard', corte)).toBeLessThan(f.indexOf('#include <logdepthbuf_fragment>'));
    expect(f.slice(corte)).toMatch(/frFronde && .*fract\(/);
  });
});

describe('o contorno da folha', () => {
  it('cada número do shader é a forma de mesmo nome', () => {
    /** Os dentes da beira: quantas vezes ela volta a crescer depois de ter encolhido. */
    const dentes = (forma: (typeof FORMAS_DA_FOLHA)[number]): number => {
      let n = 0, caiu = false;
      for (let i = 1; i < 400; i++) {
        const d = contorno(i / 400, numero(forma), 1) - contorno((i - 1) / 400, numero(forma), 1);
        if (d > 0 && caiu) n++;
        caiu = d < 0;
      }
      return n;
    };
    expect(Object.fromEntries(FORMAS_DA_FOLHA.map((f) => [f, dentes(f)]))).toEqual({ oval: 0, serrilha: 6, lanca: 0, fronde: 0, espinho: 3, larga: 4, fita: 0 });
    // A fronde e a folha larga têm desenho próprio, escolhido pelo número.
    const faixa = /frForma > ([\d.]+) && frForma < ([\d.]+)/.exec(fragmento)!, larga = /if \(frForma > ([\d.]+) && frForma < ([\d.]+)\) \{\s*\/\/ A folha larga/.exec(fragmento)!;
    expect(FORMAS_DA_FOLHA.filter((f) => numero(f) > Number(faixa[1]) && numero(f) < Number(faixa[2]))).toEqual(['fronde']);
    expect(FORMAS_DA_FOLHA.filter((f) => numero(f) > Number(larga[1]) && numero(f) < Number(larga[2]))).toEqual(['larga']);
  });

  it('nasce no pé, fecha na ponta e cabe no cartão', () => {
    for (const f of FORMAS_DA_FOLHA) {
      const w = Array.from({ length: 101 }, (_, i) => contorno(i / 100, numero(f), 1));
      expect(w[0], f).toBe(0);
      expect(w[100], f).toBe(0);
      expect(Math.max(...w), f).toBeGreaterThan(0.75);
      expect(Math.max(...w), f).toBeLessThanOrEqual(1);
    }
  });

  it('de longe os dentes somem e a folha fica do mesmo tamanho', () => {
    for (const f of FORMAS_DA_FOLHA) {
      const area = (fino: number): number => Array.from({ length: 200 }, (_, i) => contorno((i + 0.5) / 200, numero(f), fino)).reduce((a, b) => a + b) / 200;
      expect(Math.abs(area(0) / area(1) - 1), f).toBeLessThan(0.03);
    }
  });
});

describe('as plantas do jogo', () => {
  // O sub-bosque e a samambaia do estilo entram no lugar dos do `flora.json` com o jogo aberto.
  const doJogo = floraDoJogo(), estilo = lerDado('flora_estilo.json').meshes as typeof doJogo.meshes;
  const asset = { ...doJogo, meshes: { ...doJogo.meshes, ...estilo } }, nomes = Object.keys(asset.meshes).filter((n) => /^(Sub_bosque_|Samambaias_|F2_)/.test(n));

  it('toda planta baixa tem folha recortada, e a haste fica fora', () => {
    expect(nomes).toContain('F2_Zimbro_0');
    for (const nome of nomes) {
      const { fo, c } = asset.meshes[nome];
      expect(fo?.length, nome).toBe(c.length);
      const folhas = Array.from({ length: fo!.length / 3 }, (_, t) => fo!.slice(t * 3, t * 3 + 3)).filter((q) => q.some(Boolean));
      // O triângulo é folha inteiro ou não é: sem canto de haste no meio, o recorte não atravessa.
      for (const q of folhas) expect(new Set(q.map((x) => abrirLugar(x).forma)).size, nome).toBe(1);
      expect(folhas.length * 3 / fo!.length, nome).toBeGreaterThan(0.5);
    }
  });

  it('na tela, cada vértice leva o lugar que a malha deu a ele', () => {
    const sistema = criarFloraDeTeste(asset), lista = nomes, n = lista.length;
    const tipo = (m: string): TipoFlora => (m.startsWith('Sub') ? 'sub_bosque' : m.startsWith('Sam') ? 'samambaia' : 'arbusto');
    const cena = sistema.montarPreparada({
      grupos: lista.map((malha, inicio) => ({ malha, tipo: tipo(malha), sombra: true, inicio, quantidade: 1 })),
      matrizes: new Float32Array(n * 16), cores: new Float32Array(n * 3), curvas: new Float32Array(n * 4), frutos: new Float32Array(0),
      arvores: 0, subBosque: 0, contagens: {} as FloraTipada['contagens'], malhas: lista, triangulos: 0,
    });
    for (const m of cena.grupo.children as THREE.InstancedMesh[]) {
      const nome = m.name.replace('flora:', ''), malha = asset.meshes[nome], p = m.geometry.getAttribute('position'), a = m.geometry.getAttribute('aFolha');
      expect(a.count, nome).toBe(malha.c.length);
      // A gêmea com índice segue valendo na tela: sem ela a planta baixa desenha quase o dobro de vértices. O zimbro não repete vértice.
      if (nome !== 'F2_Zimbro_0') {
        const gemea = gemeaDeSombra(m.geometry, ['position', 'normal', 'color', 'aFolha'])?.getAttribute('aFolha');
        expect(gemea?.count ?? Infinity, nome).toBeLessThan(0.8 * malha.c.length);
        expect(gemea!.normalized, nome).toBe(false);
      }
      if (!nome.startsWith('F2_')) {
        // A folha grande faz sombra de folha, não de cartão.
        const sombra = m.customDepthMaterial as THREE.MeshDepthMaterial;
        expect(sombra, nome).toBe(sistema.materiais.sombraFolha);
        expect(compilar(sombra).fragmentShader, nome).toContain('frFronde');
      }
      const certo = atributoFolha(malha.fo, malha.c.length);
      for (let v = 0; v < p.count; v++) {
        // O jogo vira o triângulo; o vértice é o do mesmo lugar, no mesmo triângulo.
        const t = v - (v % 3), perto = [t, t + 1, t + 2].map((k) => Math.hypot(malha.v[k * 3] - p.getX(v), malha.v[k * 3 + 1] - p.getY(v), malha.v[k * 3 + 2] - p.getZ(v)));
        const k = t + perto.indexOf(Math.min(...perto));
        if (a.getX(v) !== certo.getX(k) || a.getY(v) !== certo.getY(k) || a.getZ(v) !== certo.getZ(k)) expect.fail(`${nome}: vértice ${v}`);
      }
    }
    sistema.descartar();
  });
});
