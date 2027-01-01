/**
 * QUEM TEM A FORMA SIMPLES: a pose e a fase de cada quadro saem do que o corpo fez, e uma passa à outra aos poucos. A fase da
 * marcha é a distância andada, então o que toca o chão não desliza. O que há de um animal só está na forma e nos dados dele.
 */
import * as THREE from 'three';
import { CORPO_INTEIRO, type PataNoChao } from '../sim/pegadas';
import { PX_CELULA as PX } from '../streaming_comum';
import type { Ator, Movimento, PassoQueSoa } from './ator';
import { CorpoAnimal, type DadosDaForma } from './corpo_animal';
import type { Forma } from './forma';
import { RESPIRA_S, desvirada, misturarPoses, type Marcha, type NomePose, type NomeVoo, type Pose } from './pose';

/** Uma pose passa à outra neste tempo (s); deitar-se e levantar-se levam mais. */
const TROCA_S = 0.16, DEITA_S = 0.9;
/** Devagar, o passo encurta até esta fração dele. */
const PASSO_CURTO = 0.15;
/** Largada a corrida, o embalo dela dura enquanto ele vai acima de tantas vezes o trote dele. */
const AINDA_EMBALADO = 1.15;
/** A bocada: a boca chega na metade do ciclo, e daí ele volta ao chão. Passada esta fase, quem parou já comeu. */
const NA_BOCA = 0.5, QUASE_NA_BOCA = 0.4;

type Andar = 'andar' | 'correr';
type NoTempo = 'parado' | 'pousar' | 'nadar' | 'comer';
export interface DadosDoAtor extends DadosDaForma {
  /** `ciclo_s`: o ciclo mais longo da marcha; devagar, o passo encurta em vez de flutuar. `so_na_corrida`: no trote ele ainda anda. */
  readonly marchas: Readonly<Record<Andar, { readonly passada_m: number; readonly apoio: number; readonly alto_m: number; readonly ciclo_s?: number; readonly so_na_corrida?: boolean }>>;
  /** Os segundos de um ciclo das poses que não dependem do passo nem do pulo. */
  readonly tempos: Readonly<Record<NoTempo, number>>;
  /** E os das poses do voo. */
  readonly voo?: Readonly<Record<NomeVoo, number>>;
  /** A marca na lama: o tamanho dela, e de quantos em quantos metros quem não deixa o chão marca. */
  readonly marca: { readonly tamanho_m: number; readonly cada_m: number };
}

/** Até aqui da altura do voo, ela ainda sobe, ou já pousa: de pé no ar. */
const NO_VOO = 0.6;
const noVoo = (n: NomePose | NomeVoo): n is NomeVoo => n === 'pairar' || n === 'voar' || n === 'rasar';
/** A parte da volta em que `f` está (0 a 1). */
const volta = (f: number): number => f - Math.floor(f);
const naMarcha = (n: NomePose | NomeVoo): n is Andar => n === 'andar' || n === 'correr';

export class AtorDeForma implements Ator {
  readonly root: THREE.Object3D;
  /** O molde pisa no zero. */
  readonly foot = 0;
  readonly corpo: CorpoAnimal;
  readonly meio: THREE.Object3D;
  nome: NomePose | NomeVoo = 'parado';
  fase = 0;
  private de: Pose;
  private agora: Pose;
  /** Quanto da troca de pose já foi (0 a 1). */
  private troca = 1;
  /** E quanto ela leva (s). */
  private leva = TROCA_S;
  /** A altura do que ele come (m do molde). */
  private alvo = 0;
  /** Quanto andou no chão desde a última marca (m). */
  private semMarca = 0;
  /** Corre, ou ainda vai no embalo da corrida. O embalo de um bote não é dela. */
  private embalado = false;
  /** Ele anda ou nada: o ciclo de agora se ouve. */
  private soa = false;
  private readonly longo: number;
  private readonly largo: number;

  constructor(private readonly codigo: string, private readonly forma: Forma, private readonly dados: DadosDoAtor) {
    this.corpo = new CorpoAnimal(codigo, forma, dados);
    this.root = this.corpo.root;
    this.meio = this.corpo.juntas.raiz;
    this.de = this.agora = forma.pose('parado', 0, {});
    this.corpo.aplicar(this.agora);
    const geo = this.corpo.malha.geometry;
    geo.computeBoundingBox();
    this.longo = (geo.boundingBox!.max.z - geo.boundingBox!.min.z) * dados.escala;
    this.largo = forma.voo ? Math.max(this.longo, (geo.boundingBox!.max.x - geo.boundingBox!.min.x) * dados.escala) : this.longo;
  }

  /** De asa aberta, a envergadura. */
  comprimento(): number { return this.largo; }
  recomecar(): void { Object.assign(this, { nome: 'parado', fase: 0, troca: 1, semMarca: 0, embalado: false, agora: this.forma.pose('parado', 0, {}) }); }
  adiante(): number { return this.longo / 2; }
  soltar(): void {}

  mover(m: Movimento): PataNoChao[] {
    const { dados, forma } = this, antes = this.nome, faseAntes = this.fase, faz = m.corpo.fazendo();
    this.embalado = m.corpo.correndo() || (this.embalado && m.vel * PX > m.corpo.velocidade * AINDA_EMBALADO);
    const come = faz?.oque === 'comer' && faz.quanto > 0, nome = this.qual(m, come);
    const marcha = naMarcha(nome) ? this.marcha(nome, m.vel / m.noPlano) : undefined;
    // A bocada que recomeça também passa aos poucos da que acabou.
    if (nome !== antes || (nome === 'comer' && this.fase >= 1)) {
      this.de = forma.rola ? desvirada(this.agora) : this.agora;
      this.troca = 0;
      this.leva = nome === 'dormir' || antes === 'dormir' ? DEITA_S : TROCA_S;
      // Do pulo à marcha, ele entra nela pousando.
      if (!(noVoo(nome) && noVoo(antes))) this.fase = nome === 'andar' && antes === 'pular' ? 1 - marcha!.apoio / 2 : 0;
    }
    this.nome = nome;
    this.soa = !!marcha || (nome === 'nadar' && m.andando);
    if (marcha) {
      const f = this.fase + ((m.recua ? -1 : 1) * (m.andou / m.noPlano)) / (marcha.passada * dados.escala);
      this.fase = f - Math.floor(f);
    } else if (nome === 'pular') this.fase = m.salto!;
    else if (nome === 'comer') this.fase = this.faseDaBocada(m.dt, come ? faz.quanto : null);
    else if (nome === 'pousar') this.fase = Math.min(1, this.fase + m.dt / dados.tempos.pousar);
    else this.fase = (this.fase + m.dt / (nome === 'dormir' ? RESPIRA_S : noVoo(nome) ? dados.voo![nome] : dados.tempos[nome as NoTempo])) % 1;
    if (come && faz.alto !== null) this.alvo = (faz.alto - this.root.position.y) / dados.escala;
    // Quem surge dormindo já surge deitado.
    this.troca = m.surgiu && m.dorme ? 1 : Math.min(1, this.troca + m.dt / this.leva);
    this.agora = misturarPoses(this.de, noVoo(nome) ? forma.voo!(nome, this.fase) : forma.pose(nome, this.fase, { marcha, alvo: this.alvo }), this.troca);
    this.corpo.aplicar(this.agora);
    if (!m.noChao) return [];
    if (forma.pisa && marcha && antes === nome) return forma.pisa.filter(({ fase }) => volta(this.fase - fase) < volta(faseAntes - fase)).map(({ lado }) => this.marca(m, lado * dados.escala));
    return this.pousou(m, antes, faseAntes, marcha) ? [this.marca(m)] : [];
  }

  private qual(m: Movimento, come: boolean): NomePose | NomeVoo {
    if (m.dorme) return 'dormir';
    if (m.salto !== null) return 'pular';
    if (m.voo && this.forma.voo) return !m.andando || m.voo.quanto < NO_VOO || !m.voo.sobe ? 'pairar' : m.corpo.correndo() ? 'rasar' : 'voar';
    if (m.nada) return 'nadar';
    if (m.andando) return (this.dados.marchas.correr.so_na_corrida ? this.embalado : m.corpo.trotando()) ? 'correr' : 'andar';
    if (come || (this.nome === 'comer' && this.fase > QUASE_NA_BOCA && this.fase < 1)) return 'comer';
    return this.nome === 'pular' || (this.nome === 'pousar' && this.fase < 1) ? 'pousar' : 'parado';
  }

  /** A marcha a `vel` (m/s). */
  private marcha(nome: Andar, vel: number): Marcha {
    const { passada_m, apoio, alto_m, ciclo_s } = this.dados.marchas[nome];
    const k = ciclo_s ? Math.min(1, Math.max(PASSO_CURTO, (vel * ciclo_s) / (passada_m * this.dados.escala))) : 1;
    return { passada: passada_m * k, apoio, alto: alto_m * k };
  }

  /** Ele vai à boca com o que o segurar já fez, e volta ao chão no tempo dele. */
  private faseDaBocada(dt: number, quanto: number | null): number {
    if (this.fase < NA_BOCA && quanto !== null) return NA_BOCA * quanto;
    return Math.min(1, Math.max(this.fase, NA_BOCA) + dt / this.dados.tempos.comer);
  }

  /** Neste quadro ele tocou o chão: no pouso do pulo, no do passo e, para quem não sai dele, a cada tanto andado. */
  private pousou(m: Movimento, antes: NomePose | NomeVoo, faseAntes: number, marcha?: Marcha): boolean {
    if (antes === 'pular' && this.nome !== 'pular') return true;
    if (!marcha || !naMarcha(this.nome) || antes !== this.nome) return false;
    const { nome } = this;
    if (!this.forma.noChao(nome, faseAntes, marcha)) return this.forma.noChao(nome, this.fase, marcha);
    // Quem salta só marca no pouso.
    if (marcha.apoio < 1) return false;
    this.semMarca += m.andou;
    if (this.semMarca < this.dados.marca.cada_m) return false;
    this.semMarca = 0;
    return true;
  }
  /** `lado`: quanto à esquerda do meio (m). */
  private marca({ em, rumo }: Movimento, lado = 0): PataNoChao {
    const z = (this.agora.raiz?.d?.[2] ?? 0) * this.dados.escala;
    return { x: em.x + Math.cos(rumo) * z + Math.sin(rumo) * lado, z: em.z + Math.sin(rumo) * z - Math.cos(rumo) * lado, rumo, pata: CORPO_INTEIRO, tamanho: this.dados.marca.tamanho_m };
  }

  passo(): PassoQueSoa | null { return this.soa ? { clipe: `${this.codigo}.${this.nome}`, fase: this.fase } : null; }
  pes(): boolean { return false; }
  ventre(saida: THREE.Vector3): boolean {
    this.meio.getWorldPosition(saida);
    return true;
  }
  pelo(neve: number, noite: number): void { this.corpo.pelo(neve, noite); }
}
