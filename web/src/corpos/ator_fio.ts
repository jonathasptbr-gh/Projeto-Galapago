/**
 * QUEM TEM O CORPO COMPRIDO: a cabeça vai onde o jogo a põe, e o resto passa por onde ela passou (`sim/fio.ts`). Não há pose
 * por momento: parado, o corpo fica deitado onde parou, e só a cabeça muda aos poucos de jeito.
 */
import * as THREE from 'three';
import { Fio, type Onda } from '../sim/fio';
import { CORPO_INTEIRO, type PataNoChao } from '../sim/pegadas';
import { clamp01 } from '../sim/rng';
import type { V3 } from '../sim/v3';
import type { PontoXZ } from '../sim/passagem';
import { TAU } from '../sim/vec';
import type { Ator, Movimento, PassoQueSoa } from './ator';
import { CorpoAnimal, type DadosDaForma } from './corpo_animal';
import type { Forma } from './forma';
import { onda, type Pose } from './pose';

/** O jeito da cabeça: quanto ela se ergue (m do molde), se abaixa e se vira (rad), abre a boca (rad) e põe a língua para fora (0 a 1). */
export interface Cabeca { readonly ergue: number; readonly baixa: number; readonly vira: number; readonly abre: number; readonly lingua: number }

export interface FormaDeFio extends Pick<Forma, 'juntas' | 'molde'> {
  /** Da nuca à ponta da cauda (m do molde). */
  readonly longo: number;
  /** E da nuca à ponta do focinho. */
  readonly focinho: number;
  /** A junta a dois quintos do corpo e a da barriga logo atrás da cabeça. */
  readonly meio: string;
  readonly ventre: string;
  /** O corpo deitado na linha (m do molde, da nuca à cauda, no apoio). */
  deitar(linha: readonly V3[], cabeca: Cabeca): Pose;
}

type Jeito = 'parado' | 'andar' | 'correr' | 'pular' | 'nadar';
export interface DadosDoFio extends DadosDaForma {
  /** A onda do deslizar, em metros do molde: a meia-largura e o comprimento. */
  readonly ondas: Readonly<Record<'andar' | 'correr' | 'nadar', { readonly larga_m: number; readonly longa_m: number }>>;
  /** Quanto a cabeça se ergue em cada jeito (m do molde). */
  readonly ergue_m: Readonly<Record<Jeito, number>>;
  /** Os segundos entre uma língua e outra. */
  readonly lingua_s: number;
  readonly marca: { readonly tamanho_m: number; readonly cada_m: number };
}

/** A cabeça muda de jeito neste tempo (s, ~63 %), e pousa para dormir neste. */
const JEITO_S = 0.12, DEITA_S = 0.5;
/** De quanto em quanto (m) o corpo abre o mato, e até que altura do chão (m). */
const MATO_M = 0.24, MATO_ATE_M = 0.12;
/** A cabeça e a grossura, além da linha do corpo (m). */
const BEIRA_M = 0.2;
/** Apertada, a onda não passa disto (m) além da coisa que barra. */
const ONDA_MINIMA_M = 0.02;
/** A altura da boca com a cabeça no chão, o comprimento do queixo e quanto ela se abre na bocada (m do molde, rad). */
const BOCA_M = 0.06, QUEIXO_M = 0.22, ABRE = 0.8;
/** Do meio do corpo à ponta da cauda, em partes do comprimento. */
const DO_MEIO = 0.6;
const QUIETA: Cabeca = { ergue: 0, baixa: 0, vira: 0, abre: 0, lingua: 0 };

const _inverso = new THREE.Matrix4(), _p = new THREE.Vector3();

export class AtorDeFio implements Ator {
  readonly root: THREE.Object3D;
  readonly foot = 0;
  readonly corpo: CorpoAnimal;
  readonly meio: THREE.Object3D;
  readonly fio: Fio;
  jeito: Jeito = 'parado';
  private cabeca = QUIETA;
  private tempo = 0;
  private semMarca = 0;
  /** Onde a cabeça apareceu no quadro anterior. */
  private cabecaEm: PontoXZ | null = null;
  private soa = false;
  private readonly noMato: PontoXZ[] = [];
  /** O corpo na linha dele agora, da cabeça à cauda (m, mundo). */
  private pontos: readonly V3[] = [];

  constructor(private readonly codigo: string, private readonly forma: FormaDeFio, private readonly dados: DadosDoFio) {
    this.corpo = new CorpoAnimal(codigo, forma, dados);
    this.root = this.corpo.root;
    this.meio = this.corpo.juntas[forma.meio];
    this.fio = new Fio(forma.longo * dados.escala);
    this.corpo.aplicar(forma.deitar([[0, 0, 0], [0, 0, -forma.longo]], QUIETA));
  }

  /** O de um corpo reto que vai tão longe do meio quanto este: ondulando ou enrolado, é mais curto. */
  comprimento(): number {
    this.meio.getWorldPosition(_p);
    let longe = 0;
    for (const [x, y, z] of this.pontos) longe = Math.max(longe, Math.hypot(x - _p.x, y - _p.y, z - _p.z));
    return (longe + BEIRA_M) / DO_MEIO;
  }
  espinha(): number { return this.comprimento(); }
  adiante(): number { return this.forma.focinho * this.dados.escala; }
  recomecar(): void {
    this.fio.largar();
    Object.assign(this, { jeito: 'parado', cabeca: QUIETA, semMarca: 0, cabecaEm: null });
  }
  soltar(): void {}

  mover(m: Movimento): PataNoChao[] {
    const { dados, fio, root } = this, k = dados.escala;
    this.jeito = m.ar > 0 ? 'pular' : m.nada ? 'nadar' : !m.andando ? 'parado' : m.corpo.trotando() ? 'correr' : 'andar';
    this.tempo += m.dt;
    const o = dados.ondas[this.jeito === 'nadar' ? 'nadar' : m.corpo.trotando() ? 'correr' : 'andar'];
    const ondula: Onda = { larga: Math.min(o.larga_m * k, Math.max(ONDA_MINIMA_M, m.folga())), longa: o.longa_m * k };
    // A raiz desce o que as pernas dobrariam na ladeira: ele não as tem.
    const em = { x: root.position.x, y: root.position.y - m.ar + m.chao.acima, z: root.position.z, noAr: m.ar };
    const de = this.cabecaEm;
    if (m.surgiu || !fio.estendido) fio.estender(em, m.rumo, m.chaoEm, ondula);
    else fio.andar(em, ondula, m.recua, m.chaoEm);
    fio.cair(m.dt);
    this.cabeca = this.jeitoDaCabeca(m);
    const { pontos, noAr, em: andado } = fio.linha();
    this.pontos = pontos;
    root.updateMatrixWorld(true);
    _inverso.copy(root.matrixWorld).invert();
    this.corpo.aplicar(this.forma.deitar(pontos.map((p): V3 => _p.fromArray(p).applyMatrix4(_inverso).toArray()), this.cabeca));
    this.abrirOMato(pontos, noAr, andado);
    this.soa = m.andando && m.ar <= 0;
    this.corpo.juntas.cabeca.getWorldPosition(_p);
    const ate = (this.cabecaEm = { x: _p.x, z: _p.z });
    return m.noChao && !m.surgiu ? this.marcas(m, de ?? ate, ate) : [];
  }

  /** Para onde a cabeça vai neste quadro. */
  private jeitoDaCabeca(m: Movimento): Cabeca {
    const { dados, cabeca: de } = this, faz = m.corpo.fazendo(), come = faz?.oque === 'comer' && faz.quanto > 0 && faz.alto !== null;
    const volta = (this.tempo / dados.lingua_s) % 1, parado = this.jeito === 'parado' && !m.dorme;
    // Dormindo, a cabeça pousa no chão.
    let ergue = m.dorme ? 0 : dados.ergue_m[this.jeito], abre = 0, baixa = 0;
    if (come) {
      // Ela chega à comida com a boca aberta, e a fecha no fim da bocada.
      const alto = Math.max(0, (faz.alto! - this.root.position.y) / dados.escala - BOCA_M);
      ergue += (alto - ergue) * clamp01(faz.quanto * 2);
      abre = ABRE * Math.sin(Math.PI * clamp01(faz.quanto * 1.25));
      // Perto do chão o queixo não desce: quem abre é o crânio, para cima.
      baixa = Math.min(0, Math.atan2(alto, QUEIXO_M) - abre);
    }
    const j = m.surgiu && m.dorme ? 1 : 1 - Math.exp(-m.dt / (m.dorme ? DEITA_S : JEITO_S)), perto = (a: number, b: number): number => a + (b - a) * j;
    return {
      ergue: perto(de.ergue, ergue), abre: perto(de.abre, abre), baixa: perto(de.baixa, baixa),
      vira: perto(de.vira, parado && !come ? 0.14 * onda(volta) : 0),
      lingua: this.jeito !== 'pular' && !m.dorme && !come && volta > 0.6 && volta < 0.8 ? Math.abs(Math.sin((volta - 0.6) * 5 * TAU)) : 0,
    };
  }

  /** Os pontos do corpo que encostam no chão, da cabeça à cauda. São lugares fixos do caminho: contados da cabeça, o mato abriria e fecharia ao lado do corpo que passa. */
  private abrirOMato(pontos: readonly V3[], noAr: readonly number[], andado: readonly number[]): void {
    this.noMato.length = 0;
    for (let i = 1; i < pontos.length; i++) {
      if (Math.floor(andado[i] / MATO_M) === Math.floor(andado[i - 1] / MATO_M)) continue;
      if (noAr[i] <= MATO_ATE_M) this.noMato.push({ x: pontos[i][0], z: pontos[i][2] });
    }
  }

  /** O sulco: uma marca a cada tanto do que a cabeça andou, de `de` a `ate`. */
  private marcas(m: Movimento, de: PontoXZ, ate: PontoXZ): PataNoChao[] {
    const { tamanho_m, cada_m } = this.dados.marca, marcas: PataNoChao[] = [];
    for (let falta = cada_m - this.semMarca; falta <= m.andou; falta += cada_m) {
      const t = falta / m.andou;
      marcas.push({ x: de.x + (ate.x - de.x) * t, z: de.z + (ate.z - de.z) * t, rumo: m.rumo, pata: CORPO_INTEIRO, tamanho: tamanho_m });
    }
    this.semMarca = (this.semMarca + m.andou) % cada_m;
    return marcas;
  }

  passo(): PassoQueSoa | null { return this.soa ? { clipe: `${this.codigo}.${this.jeito}`, fase: this.fio.fase - Math.floor(this.fio.fase) } : null; }
  pes(): boolean { return false; }
  deitado(): readonly PontoXZ[] { return this.noMato; }
  /** A cabeça, que ondula com o corpo. */
  balanco(): PontoXZ {
    const { cabecaEm: c, root: { position: p } } = this;
    return c ? { x: c.x - p.x, z: c.z - p.z } : { x: 0, z: 0 };
  }
  ventre(saida: THREE.Vector3): boolean {
    this.corpo.juntas[this.forma.ventre].getWorldPosition(saida);
    return true;
  }
  pelo(neve: number, noite: number): void { this.corpo.pelo(neve, noite); }
}
