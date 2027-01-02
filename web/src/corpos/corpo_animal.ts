/**
 * O CORPO DE FORMAS SIMPLES: a forma de um animal (`bola.ts`, `cobra.ts`) mais os dados dele (`dados/corpos.json`) viram uma malha só com
 * juntas, uma chamada de desenho por corpo. A pose vem de fora.
 */
import * as THREE from 'three';
import DADOS from '../../../dados/corpos.json';
import { LUZ_DOS_ELEMENTOS } from '../luz_dos_elementos';
import { encadearRemendo } from '../remendo';
import type { PeloTingido } from '../sim/camuflagem';
import { amaciarNormais } from '../sim/normal_macia';
import type { V3 } from '../sim/v3';
import { crescerNaTela, MALHA_QUE_CRESCE, type Crescer } from './crescer';
import type { Forma, Perna } from './forma';
import { novoMolde, TONS, type Tom } from './molde';
import { LUZ_DO_CHAO, porATinta, tinge, TINTA_FRAGMENTO, TINTA_VERTICE, uniformsDaTinta, type UniformsDaTinta } from './pelo_tingido';
import type { Pose } from './pose';

/** O que os dados trazem de quem tem a forma simples. */
export interface DadosDaForma {
  readonly escala: number;
  /** Quanto o molde recua do ponto do jogo (m do molde): o pesado gira em volta do peito, e a cabeça dele não entra no que o barra. */
  readonly recuo_m?: number;
  readonly dobra_macia: number;
  readonly medidas?: { readonly nome: string; readonly camuflagem?: object; readonly voo?: object; readonly toque_m?: number };
  readonly peles: { readonly albino: Readonly<Partial<Record<Tom, string>> & { neve: string }> };
}

/** Quanto a cor de uma face foge da vizinha: a faceta se percebe sem virar placa. */
const FACETA = 0.035;
const ZERO = [0, 0, 0] as const, UM = [1, 1, 1] as const;

/** A geometria do corpo na cor da pele. */
function geometria(forma: Pick<Forma, 'molde'>, { peles: { albino: pele }, dobra_macia, medidas }: DadosDaForma, nomes: readonly string[]): THREE.BufferGeometry {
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
  if (medidas?.camuflagem) geo.setAttribute('aTinge', new THREE.Float32BufferAttribute(m.tom.map(tinge), 1));
  geo.setAttribute('skinIndex', new THREE.BufferAttribute(juntas, 4));
  geo.setAttribute('skinWeight', new THREE.BufferAttribute(pesos, 4));
  geo.computeVertexNormals();
  amaciarNormais([{ posicao: geo.getAttribute('position').array, normal: geo.getAttribute('normal').array as Float32Array }], dobra_macia);
  m.normal.forEach((v, i) => { if (v) geo.getAttribute('normal').setXYZ(i, v[0], v[1], v[2]); });
  return geo;
}

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _polo = new THREE.Vector3(), _x = new THREE.Vector3(), _y = new THREE.Vector3(), _z = new THREE.Vector3();
const _dobra = new THREE.Vector3(), _fim = new THREE.Vector3(), _m = new THREE.Matrix4(), _m2 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _pai = new THREE.Quaternion(), _e = new THREE.Euler();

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
  /** As cores copiadas, de quem se camufla. */
  private tinta: UniformsDaTinta | null = null;
  /** De quem voa: quanto ele aparece maior na tela. */
  readonly cresce: Crescer | null = null;
  private readonly pernas: readonly Perna[];
  private readonly quatro: boolean;
  private readonly semNeve = new THREE.Color('#ffffff');
  private readonly comNeve: THREE.Color;

  constructor(readonly codigo: string, forma: Pick<Forma, 'juntas' | 'molde' | 'pernas' | 'quatro'>, dados: DadosDaForma) {
    this.pernas = forma.pernas ?? [];
    this.quatro = !!forma.quatro;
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
    const { voo, toque_m = 0 } = dados.medidas ?? {}, recuo = dados.recuo_m ?? 0;
    if (voo) {
      this.cresce = { uCresce: { value: 1 }, uCresceEm: { value: new THREE.Vector3(0, toque_m / dados.escala, recuo) } };
      crescerNaTela(this.material, this.cresce);
    }
    const geo = geometria(forma, dados, nomes);
    if (geo.hasAttribute('aTinge')) this.camuflavel(geo);
    this.triangulos = geo.getAttribute('position').count / 3;
    this.malha = new THREE.SkinnedMesh(geo, this.material);
    this.malha.name = `corpo-${codigo}`;
    this.malha.castShadow = this.malha.receiveShadow = true;
    this.malha.frustumCulled = false;
    this.malha.add(juntas[nomes[0]]);
    this.malha.position.z = -recuo;
    if (this.cresce) this.malha.userData[MALHA_QUE_CRESCE] = this.cresce;
    this.malha.bind(new THREE.Skeleton(nomes.map((n) => juntas[n])));
    this.root.name = `animal-${codigo}`;
    this.root.scale.setScalar(dados.escala);
    // Ele se mexe todo quadro: a sombra dele entra por cima do mapa guardado, como a do lobo. Antes de ir à cena.
    this.root.userData.sombraDinamica = true;
    this.root.add(this.malha);
  }

  /** As cores copiadas entram por cima da cor da pele, e a luz do céu não as realça: o chão que elas imitam não a recebe de novo. */
  private camuflavel(geo: THREE.BufferGeometry): void {
    geo.computeBoundingBox();
    const tinta = (this.tinta = uniformsDaTinta(geo.boundingBox!.max.y));
    encadearRemendo(this.material, 'pelo-tingido', (s) => {
      Object.assign(s.uniforms, tinta);
      s.vertexShader = s.vertexShader.replace('#include <common>', TINTA_VERTICE[0]).replace('#include <begin_vertex>', TINTA_VERTICE[1]);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${TINTA_FRAGMENTO}`)
        .replace('#include <color_fragment>', '#include <color_fragment>\nvec4 tintaAqui = tintaDoPelo(diffuseColor.rgb, 0.82 + 0.18 * vColor.g);\ndiffuseColor.rgb = tintaAqui.rgb;')
        .replace('* uCorpoRealce;', '* uCorpoRealce * (1.0 - tintaAqui.w);')
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${LUZ_DO_CHAO}`);
    });
  }
  tingir(pelo: Readonly<PeloTingido>): void { if (this.tinta) porATinta(this.tinta, pelo); }

  aplicar(p: Pose): void {
    for (const n of Object.keys(this.juntas)) {
      const o = this.juntas[n], em = this.descanso[n], { d = ZERO, g = ZERO, e = UM } = p[n] ?? {};
      o.position.set(em[0] + d[0], em[1] + d[1], em[2] + d[2]);
      o.rotation.set(g[0], g[1], g[2]);
      o.scale.set(e[0], e[1], e[2]);
    }
    if (!this.pernas.length) return;
    this.root.updateMatrixWorld(true);
    for (const perna of this.pernas) this.pisar(perna, p[perna.pe]?.d ?? ZERO, p[perna.pe]?.g?.[0] ?? 0);
  }

  /** A coxa e a canela dobram até o pé chegar a `em` (espaço do corpo). Longe demais, a perna estica e aponta para lá. */
  private pisar({ coxa, canela, pe, joelho }: Perna, em: V3 | typeof ZERO, giro: number): void {
    const { descanso } = this, c = this.juntas[coxa], pai = c.parent!, base = this.malha.matrixWorld;
    const cima = Math.hypot(...descanso[canela]), baixo = Math.hypot(...descanso[pe]);
    this.juntas[canela].position.fromArray(descanso[canela]);
    this.juntas[pe].position.fromArray(descanso[pe]);
    // Tudo no espaço da malha, onde a pose manda.
    _m.copy(base).invert().multiply(pai.matrixWorld);
    _a.copy(c.position).applyMatrix4(_m);
    _b.set(em[0], em[1], em[2]).sub(_a);
    const longe = Math.min(_b.length(), (cima + baixo) * 0.999), eixo = _b.normalize();
    const cosseno = THREE.MathUtils.clamp((cima * cima + longe * longe - baixo * baixo) / (2 * cima * longe), -1, 1), seno = Math.sqrt(1 - cosseno * cosseno);
    // O joelho sai para a frente ou para trás do eixo da perna, sem abrir para o lado.
    _polo.set(0, 0, joelho).addScaledVector(eixo, -eixo.z * joelho).normalize();
    const dobra = _dobra.copy(eixo).multiplyScalar(cosseno * cima).addScaledVector(_polo, seno * cima);
    const fim = _fim.copy(eixo).multiplyScalar(longe).sub(dobra).normalize();
    _pai.setFromRotationMatrix(_m2.extractRotation(_m));
    this.apontar(c, _pai, dobra.normalize(), this.juntas[canela].position);
    _pai.multiply(c.quaternion);
    this.apontar(this.juntas[canela], _pai, fim, this.juntas[pe].position);
    _pai.multiply(this.juntas[canela].quaternion);
    // O pé fica no plano do chão, mais o giro da pose.
    this.juntas[pe].quaternion.copy(_pai.invert()).multiply(_q.setFromEuler(_e.set(giro, 0, 0)));
  }

  /** A junta leva a seguinte, que no descanso está em `filha`, para o rumo `dir` (espaço da malha), com o z o mais à frente que der; nas quatro patas, com o x o mais de lado: a perna que passa deitada não gira sobre si. */
  private apontar(o: THREE.Object3D, pai: THREE.Quaternion, dir: THREE.Vector3, filha: THREE.Vector3): void {
    _y.copy(dir).negate();
    if (this.quatro) _z.crossVectors(_x.set(1, 0, 0).addScaledVector(_y, -_y.x).normalize(), _y);
    else _x.crossVectors(_y, _z.set(0, 0, 1).addScaledVector(_y, -_y.z).normalize());
    _q.setFromRotationMatrix(_m2.makeBasis(_x, _y, _z));
    // Num molde já dobrado (o jarrete), a filha não está a prumo da junta.
    o.quaternion.copy(pai).invert().multiply(_q).multiply(_q.setFromUnitVectors(_x.copy(filha).normalize(), _y.set(0, -1, 0)));
  }

  /** O pelo no estado do mundo: a neve em volta e a noite, de 0 a 1, como o do lobo. */
  pelo(neve: number, noite: number): void {
    this.material.color.lerpColors(this.semNeve, this.comNeve, neve);
    this.realce.value = DADOS.realce * (1 - noite) * (1 - neve);
  }
}
