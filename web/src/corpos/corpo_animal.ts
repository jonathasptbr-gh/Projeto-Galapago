/**
 * O CORPO DE FORMAS SIMPLES: a forma de um animal (`bola.ts`, `cobra.ts`) mais os dados dele (`dados/corpos.json`) viram uma malha só com
 * juntas, uma chamada de desenho por corpo. A pose vem de fora.
 */
import * as THREE from 'three';
import DADOS from '../../../dados/corpos.json';
import { LUZ_DOS_ELEMENTOS } from '../luz_dos_elementos';
import { encadearRemendo } from '../remendo';
import { amaciarNormais } from '../sim/normal_macia';
import type { Forma } from './forma';
import { novoMolde, TONS, type Tom } from './molde';
import type { Pose } from './pose';

/** O que os dados trazem de quem tem a forma simples. */
export interface DadosDaForma {
  readonly escala: number;
  readonly dobra_macia: number;
  readonly peles: { readonly albino: Readonly<Partial<Record<Tom, string>> & { neve: string }> };
}

/** Quanto a cor de uma face foge da vizinha: a faceta se percebe sem virar placa. */
const FACETA = 0.035;
const ZERO = [0, 0, 0] as const, UM = [1, 1, 1] as const;

/** A geometria do corpo na cor da pele. */
function geometria(forma: Pick<Forma, 'molde'>, { peles: { albino: pele }, dobra_macia }: DadosDaForma, nomes: readonly string[]): THREE.BufferGeometry {
  const m = novoMolde();
  forma.molde(m);
  const n = m.tom.length, geo = new THREE.BufferGeometry(), cores = new Map(TONS.filter((t) => pele[t]).map((t) => [t, new THREE.Color(pele[t])]));
  const cor = new Float32Array(n * 3), juntas = new Uint16Array(n * 4), pesos = new Float32Array(n * 4);
  for (let v = 0; v < n; v++) {
    const face = Math.floor(v / 3), tom = m.tom[v], k = tom === 'olho' || tom === 'brilho' ? 1 : 1 + FACETA * (((face * 0.754877) % 1) * 2 - 1), c = cores.get(tom)!;
    cor.set([c.r * k, c.g * k, c.b * k], v * 3);
    const p = m.preso[v], [a, b, t] = typeof p === 'string' ? [p, p, 0] : p;
    juntas.set([nomes.indexOf(a), nomes.indexOf(b), 0, 0], v * 4);
    pesos.set([1 - t, t, 0, 0], v * 4);
  }
  geo.setAttribute('position', new THREE.Float32BufferAttribute(m.pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(cor, 3));
  geo.setAttribute('skinIndex', new THREE.BufferAttribute(juntas, 4));
  geo.setAttribute('skinWeight', new THREE.BufferAttribute(pesos, 4));
  geo.computeVertexNormals();
  amaciarNormais([{ posicao: geo.getAttribute('position').array, normal: geo.getAttribute('normal').array as Float32Array }], dobra_macia);
  m.normal.forEach((v, i) => { if (v) geo.getAttribute('normal').setXYZ(i, v[0], v[1], v[2]); });
  return geo;
}

export class CorpoAnimal {
  readonly root = new THREE.Group();
  readonly malha: THREE.SkinnedMesh;
  readonly juntas: Readonly<Record<string, THREE.Bone>>;
  readonly triangulos: number;
  /** Onde cada junta descansa, a partir do pai (m). */
  private readonly descanso: Readonly<Record<string, readonly [number, number, number]>>;
  /**
   * A sombra sai das faces viradas para o sol. Das de trás, que é o de sempre do three, sairia da barriga, a menos da folga do
   * mapa (`bias`) do chão: a sombra sumiria junto ao corpo e ele pareceria no ar.
   */
  private readonly material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0, shadowSide: THREE.FrontSide });
  private readonly realce = { value: DADOS.realce };
  private readonly semNeve = new THREE.Color('#ffffff');
  private readonly comNeve: THREE.Color;

  constructor(readonly codigo: string, forma: Pick<Forma, 'juntas' | 'molde'>, dados: DadosDaForma) {
    const nomes = Object.keys(forma.juntas), juntas: Record<string, THREE.Bone> = {};
    this.comNeve = new THREE.Color(dados.peles.albino.neve);
    this.descanso = Object.fromEntries(nomes.map((n) => {
      const { pai, em } = forma.juntas[n], de = pai ? forma.juntas[pai].em : ZERO;
      return [n, [em[0] - de[0], em[1] - de[1], em[2] - de[2]] as const];
    }));
    for (const n of nomes) {
      const o = (juntas[n] = new THREE.Bone()), { pai } = forma.juntas[n];
      o.name = n;
      o.rotation.order = 'YXZ';
      o.position.fromArray(this.descanso[n]);
      if (pai) juntas[pai].add(o);
    }
    this.juntas = juntas;
    // O mesmo realce do lobo: a luz do céu do quadro, recebida de novo (`criatura_estilo.ts`).
    encadearRemendo(this.material, 'corpo-animal', (s) => {
      Object.assign(s.uniforms, { uCorpoRealce: this.realce, uElCeu: LUZ_DOS_ELEMENTOS.uElCeu });
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uCorpoRealce;\nuniform vec3 uElCeu;')
        .replace('#include <color_fragment>', '#include <color_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * uElCeu * uCorpoRealce;');
    });
    const geo = geometria(forma, dados, nomes);
    this.triangulos = geo.getAttribute('position').count / 3;
    this.malha = new THREE.SkinnedMesh(geo, this.material);
    this.malha.name = `corpo-${codigo}`;
    this.malha.castShadow = this.malha.receiveShadow = true;
    this.malha.frustumCulled = false;
    this.malha.add(juntas[nomes[0]]);
    this.malha.bind(new THREE.Skeleton(nomes.map((n) => juntas[n])));
    this.root.name = `animal-${codigo}`;
    this.root.scale.setScalar(dados.escala);
    // Ele se mexe todo quadro: a sombra dele entra por cima do mapa guardado, como a do lobo. Antes de ir à cena.
    this.root.userData.sombraDinamica = true;
    this.root.add(this.malha);
  }

  aplicar(p: Pose): void {
    for (const n of Object.keys(this.juntas)) {
      const o = this.juntas[n], em = this.descanso[n], { d = ZERO, g = ZERO, e = UM } = p[n] ?? {};
      o.position.set(em[0] + d[0], em[1] + d[1], em[2] + d[2]);
      o.rotation.set(g[0], g[1], g[2]);
      o.scale.set(e[0], e[1], e[2]);
    }
  }

  /** O pelo no estado do mundo: a neve em volta e a noite, de 0 a 1, como o do lobo. */
  pelo(neve: number, noite: number): void {
    this.material.color.lerpColors(this.semNeve, this.comNeve, neve);
    this.realce.value = DADOS.realce * (1 - noite) * (1 - neve);
  }
}
