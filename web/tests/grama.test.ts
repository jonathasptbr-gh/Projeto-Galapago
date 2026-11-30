import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { criarChao } from '../src/chao_view';
import { criarGrama } from '../src/grama_view';
import { CARTAO_LADO, texturaCartao } from '../src/grama_textura';
import { criarNuvens } from '../src/nuvens';
import superficieJson from '../src/data/superficie.json';
import { X0 } from '../src/sim/natureza';
import { criarOclusao } from '../src/oclusao_view';

/**
 * SOMBRA E SOMBREAMENTO DA GRAMA (2026-11-30).
 *
 * Dois pedidos do operador: (1) nenhuma sombra incidia sobre a grama — nem sol,
 * nem árvore, nem nuvem; (2) a grama em si não tinha sombreamento entre as
 * lâminas. O que este arquivo prova sem GPU:
 *
 * - `receiveShadow` nos DOIS meshes do carpete/cerda (e `castShadow` continua
 *   desligado: grama fina não paga o passe de sombra);
 * - o patch de nuvem (`comSombraDeNuvens`) ficou ENCADEADO nos dois materiais,
 *   com os MESMOS uniforms do chão, e as âncoras continuam únicas;
 * - a textura do cartão ficou escura na base e clara na ponta (gradiente
 *   gravado na arte), com o alfa binário e vazio nos cantos;
 * - o AO por instância (hash da posição) está no shader das duas camadas;
 * - o chão escurece 10% onde a máscara de grama diz que há grama.
 *
 * O shader é compilado sobre o fonte REAL do three (`THREE.ShaderLib.lambert`),
 * sem executar GLSL; a compilação de verdade fica na prova de WebGL2.
 */

interface ShaderFalso {
  uniforms: Record<string, THREE.IUniform>;
  vertexShader: string;
  fragmentShader: string;
}

/** Roda o `onBeforeCompile` do material sobre o fonte do Lambert. */
function compilar(mat: THREE.Material): ShaderFalso {
  const shader: ShaderFalso = {
    uniforms: {},
    vertexShader: THREE.ShaderLib.lambert.vertexShader,
    fragmentShader: THREE.ShaderLib.lambert.fragmentShader,
  };
  mat.onBeforeCompile(
    shader as unknown as THREE.WebGLProgramParametersWithUniforms,
    null as unknown as THREE.WebGLRenderer
  );
  return shader;
}

function contar(texto: string, agulha: string): number {
  return texto.split(agulha).length - 1;
}

/** Mapa 12×8 todo de grama (símbolo `,`): há cartões e cerdas de sobra. */
function mapaDeGrama(largura = 12, altura = 8): string[] {
  return Array.from({ length: altura }, () => ','.repeat(largura));
}

/** A grama com o chão de verdade (os uniforms são os mesmos objetos). */
function gramaDaCena(nuvens?: ReturnType<typeof criarNuvens>) {
  const chaoMat = new THREE.MeshLambertMaterial({ vertexColors: true });
  const chao = criarChao(chaoMat, superficieJson);
  const grama = criarGrama(mapaDeGrama(), chao.uniforms, superficieJson, nuvens);
  const malhaCartoes = grama.mesh.children[0] as THREE.InstancedMesh;
  const malhaTufos = grama.mesh.children[1] as THREE.InstancedMesh;
  return { chao, chaoMat, grama, malhaCartoes, malhaTufos };
}

describe('grama — sombras de verdade', () => {
  it('cartão e cerda RECEBEM sombra e continuam sem projetar', () => {
    const { malhaCartoes, malhaTufos } = gramaDaCena();
    for (const malha of [malhaCartoes, malhaTufos]) {
      expect(malha.receiveShadow).toBe(true);
      // Grama fina não paga o passe de sombra (alfa + 500 mil triângulos).
      expect(malha.castShadow).toBe(false);
    }
  });

  it('o patch de nuvem fica encadeado nos dois materiais, com os mesmos uniforms', () => {
    const nuvens = criarNuvens();
    const { malhaCartoes, malhaTufos } = gramaDaCena(nuvens);
    const mats = [malhaCartoes.material as THREE.Material, malhaTufos.material as THREE.Material];

    for (const mat of mats) {
      const sh = compilar(mat);
      // O patch de nuvens.ts injeta o varying e a textura nos dois estágios.
      expect(sh.vertexShader).toContain('vNuvemXZ');
      expect(sh.fragmentShader).toContain('vNuvemXZ');
      expect(sh.fragmentShader).toContain('tNuvem');
      expect(sh.fragmentShader).toContain('sombraNuvem');
      // As âncoras continuam únicas: o patch da grama não duplicou include.
      expect(contar(sh.fragmentShader, '#include <color_fragment>')).toBe(1);
      expect(contar(sh.vertexShader, '#include <begin_vertex>')).toBe(1);
      // E os uniforms da nuvem são os MESMOS objetos do céu/chão: a mancha
      // anda com o vento para a grama e para o chão ao mesmo tempo.
      expect(sh.uniforms.tNuvem).toBe(nuvens.tNuvem);
      expect(sh.uniforms.uNuvemOff).toBe(nuvens.uNuvemOff);
      expect(sh.uniforms.uNuvemForca).toBe(nuvens.uNuvemForca);
      expect(sh.uniforms.uNuvemEscala).toBe(nuvens.uNuvemEscala);
      // A grama continua lá no mesmo programa.
      expect(sh.fragmentShader).toContain('uGramaA');
      expect(mat.customProgramCacheKey()).toContain('nuvem');
    }
    expect((malhaCartoes.material as THREE.Material).customProgramCacheKey()).toContain('grama-cartao');
    expect((malhaTufos.material as THREE.Material).customProgramCacheKey()).toContain('grama');
  });

  it('sem nuvens (cena gerada) o material não pede o patch de nuvem', () => {
    const { malhaCartoes } = gramaDaCena();
    const mat = malhaCartoes.material as THREE.Material;
    const sh = compilar(mat);
    expect(sh.fragmentShader).not.toContain('vNuvemXZ');
    expect(mat.customProgramCacheKey()).not.toContain('nuvem');
  });
});

describe('grama — a clareira de polígonos abre a vegetação baixa', () => {
  it('cartão, cerda e flor recebem a máscara e descartam o texel aberto', () => {
    const chaoMat = new THREE.MeshLambertMaterial({ vertexColors: true });
    const chao = criarChao(chaoMat, superficieJson);
    const oclusao = criarOclusao(
      { clareira: { lado_mascara: 256, espacamento: 1.2, atualizacao_ms: 0 } },
      { largura: 12, altura: 8, origem: [X0, -39] }
    );
    const grama = criarGrama(mapaDeGrama(), chao.uniforms, superficieJson, undefined, { oclusao });
    const mats = grama.mesh.children.map((c) => (c as THREE.Mesh).material as THREE.Material);
    expect(mats.length).toBe(3);
    for (const mat of mats) {
      const sh = compilar(mat);
      expect(sh.fragmentShader).toContain('uniform sampler2D uClareiraMascara;');
      expect(sh.fragmentShader).toContain('if (texture2D(uClareiraMascara, clareiraUv).r > 0.5) discard;');
      expect(mat.customProgramCacheKey?.()).toContain('|clareira-folha');
    }
  });
});

describe('grama — orla encolhida no desenho', () => {
  /** 12×8: pedra nas 4 primeiras colunas e grama no resto (fronteira em x=4). */
  function mapaComPedra(): string[] {
    return Array.from({ length: 8 }, () =>
      Array.from({ length: 12 }, (_, x) => (x < 4 ? '#' : ',')).join('')
    );
  }

  it('o cartão e a cerda da fronteira são MENORES que os do miolo', () => {
    const chaoMat = new THREE.MeshLambertMaterial({ vertexColors: true });
    const chao = criarChao(chaoMat, superficieJson);
    const grama = criarGrama(mapaComPedra(), chao.uniforms, superficieJson);
    const malhaCartoes = grama.mesh.children[0] as THREE.InstancedMesh;
    const malhaTufos = grama.mesh.children[1] as THREE.InstancedMesh;
    const m = new THREE.Matrix4();
    const p = new THREE.Vector3();
    const q = new THREE.Quaternion();
    const s = new THREE.Vector3();

    const medir = (malha: THREE.InstancedMesh, limiteFronteira: number, minimoMiolo: number) => {
      let fronteira = 0;
      let nF = 0;
      let miolo = 0;
      let nM = 0;
      for (let i = 0; i < malha.count; i++) {
        malha.getMatrixAt(i, m);
        m.decompose(p, q, s);
        const largura = Math.abs(s.x);
        const x = p.x - X0;
        if (x < limiteFronteira) {
          fronteira += largura;
          nF++;
        } else if (x > minimoMiolo) {
          miolo += largura;
          nM++;
        }
      }
      expect(nF).toBeGreaterThan(5);
      expect(nM).toBeGreaterThan(5);
      return { fronteira: fronteira / nF, miolo: miolo / nM };
    };

    // O cartão base tem 1,05 × escala (0,78..1,28); o miolo inclui os dois.
    const c = medir(malhaCartoes, 5, 8);
    expect(c.fronteira).toBeLessThan(c.miolo * 0.75);
    // A cerda base tem escala 0,8..1,25; a orla também multiplica a largura.
    const t = medir(malhaTufos, 5, 8);
    expect(t.fronteira).toBeLessThan(t.miolo * 0.75);
  });
});

describe('grama — sombreamento artificial', () => {
  it('a textura do cartão é escura na base e clara na ponta, alfa binário', () => {
    const tex = texturaCartao();
    const dados = tex.dados;
    const lado = CARTAO_LADO;

    // Média de luminância ponderada pelo alfa em cada metade vertical.
    const media = (y0: number, y1: number): number => {
      let soma = 0;
      let peso = 0;
      for (let y = y0; y < y1; y++) {
        for (let x = 0; x < lado; x++) {
          const k = (y * lado + x) * 4;
          const a = dados[k + 3];
          if (a === 0) continue;
          soma += dados[k] * a;
          peso += a;
        }
      }
      return peso > 0 ? soma / peso : 0;
    };
    const baixo = media(0, lado / 2);
    const alto = media(lado / 2, lado);
    // O gradiente gravado (0,45 → 1,0) tem de aparecer na média: a metade de
    // baixo é bem mais escura que a de cima.
    expect(baixo).toBeLessThan(alto * 0.85);
    expect(alto).toBeGreaterThan(150);

    // Alfa continua BINÁRIO (0 ou 255) e os cantos continuam vazios.
    const alfa = new Set<number>();
    for (let i = 3; i < dados.length; i += 4) alfa.add(dados[i]);
    expect([...alfa].sort((a, b) => a - b)).toEqual([0, 255]);
    for (const [x, y] of [
      [0, 0],
      [lado - 1, 0],
      [0, lado - 1],
      [lado - 1, lado - 1],
    ]) {
      expect(dados[(y * lado + x) * 4 + 3]).toBe(0);
    }

    // A beira da lâmina é mais escura que o miolo (o vão sombreado).
    const l = tex.laminas[0];
    const y = Math.round(l.altura * 0.5);
    const t = y / l.altura;
    const cx = l.x + l.verga * t * t;
    const hw = (l.largura * 0.5) * Math.pow(1 - t, 0.7);
    const miolo = dados[(y * lado + Math.round(cx)) * 4];
    const beira = dados[(y * lado + Math.floor(cx + hw - 0.5)) * 4];
    expect(beira).toBeLessThan(miolo);
  });

  it('o shader tem AO vertical, AO por instância e contato no pé nas duas camadas', () => {
    const { malhaCartoes, malhaTufos } = gramaDaCena();
    const shCartao = compilar(malhaCartoes.material as THREE.Material);
    const shCerda = compilar(malhaTufos.material as THREE.Material);

    for (const sh of [shCartao, shCerda]) {
      // AO vertical e contato no pé, exatamente a conta combinada.
      expect(sh.fragmentShader).toContain('mix(0.50, 1.0, vUvY)');
      expect(sh.fragmentShader).toContain('smoothstep(0.0, 0.12, vUvY)');
      // AO por instância: hash da posição, faixa 0,86–1,0.
      expect(sh.fragmentShader).toContain('0.86 + 0.14 * hashGrama');
      expect(sh.fragmentShader).toMatch(/float [a-zA-Z]+AOInst = 0\.86 \+ 0\.14 \* hashGrama/);
    }
    // A cerda MANTÉM o gradiente de base que já existia e o reforça.
    expect(shCerda.fragmentShader).toContain('(0.6 + 0.4 * vUvY)');
  });

  it('o chão escurece 10% onde há grama (sombra de contato do gramado)', () => {
    const { chaoMat } = gramaDaCena();
    const sh = compilar(chaoMat);
    // A conta do contato entrou no patch do chão...
    expect(sh.fragmentShader).toContain('1.0 - 0.10 * grama');
    // ...sem mexer na regra de a pegada não virar terra.
    expect(sh.fragmentShader).toContain('(1.0 - grama)');
  });
});
