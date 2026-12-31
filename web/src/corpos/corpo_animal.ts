/**
 * O CORPO DE UM ANIMAL: a forma dele (`bola.ts`, `cobra.ts`, `bisao.ts`, `garca.ts`) mais os dados (`dados/corpos.json`)
 * viram uma malha só com juntas, uma chamada de desenho por corpo. A pose vem de fora (nome e fase) e o pé pousa onde ela manda.
 */
import * as THREE from 'three';
import DADOS from '../../../dados/corpos.json';
import { encadearRemendo } from '../remendo';
import { LUZ_DOS_ELEMENTOS } from '../luz_dos_elementos';
import { amaciarNormais } from '../sim/normal_macia';
import { neveSobe, type Volume } from '../sim/relevo';
import type { V3 } from '../sim/v3';
import { BISAO } from './bisao';
import { BOLA } from './bola';
import { COBRA } from './cobra';
import type { Forma, Perna } from './forma';
import { GARCA } from './garca';
import { novoMolde, TONS, type Tom } from './molde';
import type { Marcha, NomePose, Pose } from './pose';

export type CodigoCorpo = Exclude<keyof typeof DADOS, '_leia' | 'realce'>;
export type NomePele = 'albino' | 'selvagem';
export type NomePonto = keyof (typeof DADOS)['bola']['pontos'];

export const FORMAS: Readonly<Record<CodigoCorpo, Forma>> = { bola: BOLA, cobra: COBRA, bisao: BISAO, garca: GARCA };

type Pele = Readonly<Record<Tom | 'neve', string>>;
interface DadosDoCorpo {
  readonly porte: number;
  readonly dobra_macia: number;
  readonly peles: { readonly albino: Pele; readonly selvagem?: Pele };
  readonly marchas: Partial<Record<NomePose, { readonly passada_m: number; readonly apoio: number; readonly alto_m: number }>>;
  readonly tempos: Partial<Record<NomePose, number>>;
  readonly pontos: Readonly<Record<NomePonto, { readonly junta: string; readonly em: readonly number[]; readonly para: readonly number[] }>>;
  readonly voo_m?: number;
  readonly chao: { readonly ate_m: number; readonly sobre_neve: number; readonly pontos: readonly Toque[]; readonly por_pose?: Partial<Record<NomePose, readonly Toque[]>> };
}
/** Um disco do corpo contra o chão. Sem `em`, no lugar da junta. */
interface Toque { readonly junta: string; readonly em?: readonly number[]; readonly raio_m: number }
/** Onde o corpo abre a grama agora, no mundo (m). */
export interface Contato { readonly x: number; readonly z: number; readonly raio: number }
export const dadosDoCorpo = (codigo: CodigoCorpo): DadosDoCorpo => DADOS[codigo];

/** Quanto o corpo sobe com a neve do lugar (m): a cobra anda por cima dela, o bisão pisa na terra. */
export const sobeNaNeve = (codigo: CodigoCorpo, neve: number, v: Volume): number => neveSobe(neve, v) * dadosDoCorpo(codigo).chao.sobre_neve;

/** Quanto a cor de uma face foge da vizinha: a faceta se percebe sem virar placa. */
const FACETA = 0.035;

export const marchaDe = (codigo: CodigoCorpo, nome: NomePose): Marcha | null => {
  const m = dadosDoCorpo(codigo).marchas[nome];
  return m ? { passada: m.passada_m, apoio: m.apoio, alto: m.alto_m } : null;
};

/** A geometria do corpo na cor da pele. */
function geometria(codigo: CodigoCorpo, pele: Pele, nomes: readonly string[]): THREE.BufferGeometry {
  const m = novoMolde();
  FORMAS[codigo].molde(m);
  const n = m.tom.length, geo = new THREE.BufferGeometry(), cores = new Map(TONS.map((t) => [t, new THREE.Color(pele[t])]));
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
  amaciarNormais([{ posicao: geo.getAttribute('position').array, normal: geo.getAttribute('normal').array as Float32Array }], dadosDoCorpo(codigo).dobra_macia);
  m.normal.forEach((v, i) => { if (v) geo.getAttribute('normal').setXYZ(i, v[0], v[1], v[2]); });
  return geo;
}

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _polo = new THREE.Vector3(), _x = new THREE.Vector3(), _y = new THREE.Vector3(), _z = new THREE.Vector3();
const _dobra = new THREE.Vector3(), _fim = new THREE.Vector3(), _m = new THREE.Matrix4(), _m2 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _pai = new THREE.Quaternion(), _e = new THREE.Euler();

export class CorpoAnimal {
  readonly root = new THREE.Group();
  readonly malha: THREE.SkinnedMesh;
  readonly juntas: Readonly<Record<string, THREE.Bone>>;
  /** Onde um adereço se prende: filhos da junta, com o z deles para fora do corpo. */
  readonly pontos: Readonly<Record<NomePonto, THREE.Object3D>>;
  readonly triangulos: number;
  private readonly forma: Forma;
  private readonly tamanhos: Readonly<Record<string, readonly [number, number]>>;
  private readonly material: THREE.MeshStandardMaterial;
  private readonly realce = { value: DADOS.realce };
  private readonly semNeve = new THREE.Color('#ffffff');
  private readonly comNeve: THREE.Color;

  constructor(readonly codigo: CodigoCorpo, pele: NomePele = 'albino') {
    const d = dadosDoCorpo(codigo), forma = (this.forma = FORMAS[codigo]), nomes = Object.keys(forma.juntas), cores = d.peles[pele] ?? d.peles.albino;
    this.comNeve = new THREE.Color(cores.neve);
    const juntas: Record<string, THREE.Bone> = {};
    for (const n of nomes) {
      const { pai, em } = forma.juntas[n], o = (juntas[n] = new THREE.Bone()), de = pai ? forma.juntas[pai].em : [0, 0, 0];
      o.name = n;
      o.rotation.order = 'YXZ';
      o.position.set(em[0] - de[0], em[1] - de[1], em[2] - de[2]);
      if (pai) juntas[pai].add(o);
    }
    this.juntas = juntas;
    this.material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0 });
    // O mesmo realce do lobo: a luz do céu do quadro, recebida de novo (`criatura_estilo.ts`).
    encadearRemendo(this.material, 'corpo-animal', (s) => {
      Object.assign(s.uniforms, { uCorpoRealce: this.realce, uElCeu: LUZ_DOS_ELEMENTOS.uElCeu });
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uCorpoRealce;\nuniform vec3 uElCeu;')
        .replace('#include <color_fragment>', '#include <color_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * uElCeu * uCorpoRealce;');
    });
    const geo = geometria(codigo, cores, nomes);
    this.triangulos = geo.getAttribute('position').count / 3;
    this.malha = new THREE.SkinnedMesh(geo, this.material);
    this.malha.name = `corpo-${codigo}`;
    this.malha.castShadow = this.malha.receiveShadow = true;
    this.malha.frustumCulled = false;
    this.malha.add(juntas[nomes[0]]);
    this.malha.bind(new THREE.Skeleton(nomes.map((n) => juntas[n])));
    this.tamanhos = Object.fromEntries(Object.entries(forma.pernas ?? {}).map(([n, p]) => [n, [juntas[p.canela].position.length(), juntas[p.pe].position.length()]]));
    this.pontos = Object.fromEntries(Object.entries(d.pontos).map(([n, p]) => {
      const o = new THREE.Object3D(), em = forma.juntas[p.junta].em;
      o.name = `ponto-${n}`;
      o.position.set(p.em[0] - em[0], p.em[1] - em[1], p.em[2] - em[2]);
      o.quaternion.setFromUnitVectors(_z.set(0, 0, 1), _a.fromArray(p.para).normalize());
      juntas[p.junta].add(o);
      return [n, o];
    })) as unknown as Record<NomePonto, THREE.Object3D>;
    this.root.name = `animal-${codigo}`;
    this.root.scale.setScalar(d.porte);
    // Ele se mexe todo quadro: a sombra dele entra por cima do mapa guardado, como a do lobo. Antes de ir à cena.
    this.root.userData.sombraDinamica = true;
    this.root.add(this.malha);
    this.posar('parado', 0);
  }

  /** A pose de agora pelo nome e pela fase (0 a 1). */
  posar(nome: NomePose, fase: number): void {
    this.aplicar(poseDe(this.codigo, nome, fase));
  }

  /**
   * Onde o corpo toca o chão na pose de agora, e com que largura, para a passagem na grama cair sob ele. `nome` é a pose
   * que manda (a do `por_pose`). No ar, nenhum.
   */
  contatos(nome: NomePose): Contato[] {
    const { chao, porte } = dadosDoCorpo(this.codigo), saida: Contato[] = [];
    this.root.updateMatrixWorld(true);
    for (const { junta, em, raio_m } of chao.por_pose?.[nome] ?? chao.pontos) {
      const o = this.juntas[junta], de = this.forma.juntas[junta].em;
      _a.set(0, 0, 0);
      if (em) _a.set(em[0] - de[0], em[1] - de[1], em[2] - de[2]);
      _a.applyMatrix4(o.matrixWorld);
      if (_a.y - this.root.position.y > chao.ate_m * porte) continue;
      // O corpo que se achata alarga o que toca.
      saida.push({ x: _a.x, z: _a.z, raio: raio_m * _b.setFromMatrixScale(o.matrixWorld).x });
    }
    return saida;
  }

  /** Uma pose pronta (a mistura de duas, na troca). */
  aplicar(p: Pose): void {
    for (const n of Object.keys(this.juntas)) {
      const o = this.juntas[n], { pai, em } = this.forma.juntas[n], de: V3 = pai ? this.forma.juntas[pai].em : [0, 0, 0], j = p.juntas[n], d = j?.d ?? [0, 0, 0], g = j?.g ?? [0, 0, 0], e = j?.e ?? [1, 1, 1];
      o.position.set(em[0] - de[0] + d[0], em[1] - de[1] + d[1], em[2] - de[2] + d[2]);
      o.rotation.set(g[0], g[1], g[2]);
      o.scale.set(e[0], e[1], e[2]);
    }
    if (!this.forma.pernas || !p.pes) return;
    this.root.updateMatrixWorld(true);
    for (const n of Object.keys(this.forma.pernas)) if (p.pes[n]) this.pisar(this.forma.pernas[n], this.tamanhos[n], p.pes[n].em, p.pes[n].giro ?? 0);
  }

  /** O pelo no estado do mundo: a neve em volta e a noite, de 0 a 1, como o do lobo. */
  pelo(neve: number, noite: number): void {
    this.material.color.lerpColors(this.semNeve, this.comNeve, neve);
    this.realce.value = DADOS.realce * (1 - noite) * (1 - neve);
  }

  /** A coxa e a canela dobram até o pé chegar a `em` (espaço do corpo). Longe demais, a perna estica e aponta para lá. */
  private pisar({ coxa, canela, pe, joelho }: Perna, [cima, baixo]: readonly [number, number], em: V3, giro: number): void {
    const c = this.juntas[coxa], pai = c.parent!, base = this.malha.matrixWorld;
    // Tudo no espaço da malha, onde a pose manda.
    _m.copy(base).invert().multiply(pai.matrixWorld);
    _a.copy(c.position).applyMatrix4(_m);
    _b.fromArray(em).sub(_a);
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

  /** A junta leva a seguinte, que no descanso está em `filha`, para o rumo `dir` (espaço da malha), com o z o mais à frente que der. */
  private apontar(o: THREE.Object3D, pai: THREE.Quaternion, dir: THREE.Vector3, filha: THREE.Vector3): void {
    _y.copy(dir).negate();
    _z.set(0, 0, 1).addScaledVector(_y, -_y.z).normalize();
    _x.crossVectors(_y, _z);
    _q.setFromRotationMatrix(_m2.makeBasis(_x, _y, _z));
    // Num molde já dobrado (o jarrete), a filha não está a prumo da junta.
    o.quaternion.copy(pai).invert().multiply(_q).multiply(_q.setFromUnitVectors(_x.copy(filha).normalize(), _y.set(0, -1, 0)));
  }
}

/** A pose de um animal, sem corpo: para misturar na troca. */
export const poseDe = (codigo: CodigoCorpo, nome: NomePose, fase: number): Pose => {
  const d = dadosDoCorpo(codigo), p = FORMAS[codigo].pose(nome, fase - Math.floor(fase), marchaDe(codigo, nome));
  // Quem voa vai pela altura dos dados, por cima da pose.
  const voa = d.voo_m !== undefined && (nome === 'voar' || nome === 'correr') ? d.voo_m : 0;
  if (!voa) return p;
  const r = p.juntas.raiz?.d ?? [0, 0, 0];
  // As pernas vão com ele: o pé da pose é dito como se o corpo estivesse no chão.
  const pes = p.pes && Object.fromEntries(Object.entries(p.pes).map(([n, pe]) => [n, { ...pe, em: [pe.em[0], pe.em[1] + r[1] + voa, pe.em[2]] as V3 }]));
  return { juntas: { ...p.juntas, raiz: { ...p.juntas.raiz, d: [r[0], r[1] + voa, r[2]] } }, ...(pes && { pes }) };
};
