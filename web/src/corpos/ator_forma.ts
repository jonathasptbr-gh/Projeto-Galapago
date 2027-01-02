/**
 * QUEM TEM A FORMA SIMPLES: a pose e a fase de cada quadro saem do que o corpo fez, e uma passa à outra aos poucos. A fase da
 * marcha é a distância andada, então o que toca o chão não desliza. O que há de um animal só está na forma e nos dados dele.
 */
import * as THREE from 'three';
import type { PeloTingido } from '../sim/camuflagem';
import { clamp, smoothstep } from '../sim/rng';
import type { PontoXZ } from '../sim/passagem';
import { CORPO_INTEIRO, type PataNoChao } from '../sim/pegadas';
import { PX_CELULA as PX } from '../streaming_comum';
import { GOLPE_NO_ALTO } from '../sim/voo';
import { DESCE } from './asa';
import type { Ator, Movimento, PassoQueSoa } from './ator';
import { CorpoAnimal, type DadosDaForma } from './corpo_animal';
import type { Forma, NoVoo, Pisa } from './forma';
import { Passos, type Posto } from './passos';
import { RESPIRA_S, desvirada, misturarPoses, type Junta, type Marcha, type NomePose, type Pose } from './pose';

/** Uma pose passa à outra neste tempo (s); deitar-se e levantar-se levam mais. */
const TROCA_S = 0.16, DEITA_S = 0.9;
/** Devagar, o passo encurta até esta fração dele. */
const PASSO_CURTO = 0.15;
/** O mais que uma pata sobe ou desce para achar o chão dela (m do molde). */
const PATA_ALCANCA = 0.3;
/** Em cima do tronco, quanto do afastamento de lado as patas perdem. */
const NO_TRONCO = 0.6;
/** Largada a corrida, o embalo dela dura enquanto ele vai acima de tantas vezes o trote dele. */
const AINDA_EMBALADO = 1.15;
/** A cabeça e o corpo entram na curva e saem dela neste tempo (s), até isto (rad). */
const CURVA_S = 0.16, CURVA_MAX = 0.9;
/** Parado, ele olha para onde vai estar virado daqui a isto (s). */
const OLHA_S = 0.15;
/** A bocada: a boca chega na metade do ciclo, e daí ele volta ao chão. Passada esta fase, quem parou já comeu. */
const NA_BOCA = 0.5, QUASE_NA_BOCA = 0.4;

type Andar = 'andar' | 'correr';
type Nome = NomePose | 'voar';
type NoTempo = 'parado' | 'pousar' | 'nadar' | 'comer';
export interface DadosDoAtor extends DadosDaForma {
  /** `ciclo_s`: o ciclo mais longo da marcha; devagar, o passo encurta em vez de flutuar. `so_na_corrida`: no trote ele ainda anda. */
  readonly marchas: Readonly<Record<Andar, { readonly passada_m: number; readonly apoio: number; readonly alto_m: number; readonly ciclo_s?: number; readonly so_na_corrida?: boolean }>>;
  /** De que a que velocidade (m/s) o passo vira galope, cada pata mudando de vez aos poucos; sem ela, uma pose troca pela outra. */
  readonly passagem_m_s?: readonly number[];
  /** Os segundos de um ciclo das poses que não dependem do passo nem do pulo. */
  readonly tempos: Readonly<Record<NoTempo, number>>;
  /** Quem rema com os pés: quanto anda em cada volta deles, além da do tempo (m), e a que velocidade rema com toda a força (m/s). */
  readonly remo?: { readonly volta_m: number; readonly forte_m_s: number };
  /** E os da batida das asas: no caminho, correndo (e subindo) e no pouso. */
  readonly voo?: Readonly<Record<'bate' | 'corre' | 'freia', number>>;
  /** O som do passo ao lado do dos outros: abaixo de 1, mais grave; e quantas vezes mais alto. */
  readonly passo?: { readonly taxa: number; readonly ganho: number };
  /** A marca na lama: o tamanho dela, e de quantos em quantos metros quem não deixa o chão marca. */
  readonly marca: { readonly tamanho_m: number; readonly cada_m: number };
}

/** O que muda no voo leva este tempo (s). */
const NO_VOO_S = 0.17;
/** Quanto as asas se recolhem no mergulho do pouso. */
const NO_MERGULHO = 0.75;
/** No rasante elas se fecham neste tempo (s), e no golpe da investida a batida ganha força neste. */
const FECHA_S = 0.08, GOLPE_S = 0.03;
/** Perto do chão elas se abrem, o corpo nivela e o pescoço se estende, nestes tempos (s). A queda que perde tanto (m/s²) as enche de ar. */
const ABRE_S = 0.035, NIVELA_S = 0.08, ESTICA_S = 0.14, FREADA = 15;
/** As pontas das asas passam a isto do chão (m), também do que há um pouco à frente (m); para isso ela se inclina até isto e as ergue até isto (rad), neste tempo (s). A regra some entre estas alturas (m): no voo comum, a curva é a dele. */
const PONTA_FOLGA = 0.1, PONTA_VE = 0.35, PONTA_INCLINA = 0.75, PONTA_ERGUE = 0.7, PONTA_S = 0.05, PONTA_ATE = [0.9, 1.25] as const;
/** A batida mais forte que há, a do golpe. */
const GOLPE = 1.5;
/** O salto da decolagem se gasta neste tempo (s), e a passada vira voo neste. */
const SALTA_S = 0.2, SALTOU_S = 0.11;
/** Parada a batida, ela recomeça deste ponto, com a asa a subir. */
const RETOMA = 0.55;
/** Como ele deixa o chão. */
const PARTE: NoVoo = { f: RETOMA, bate: 0.6, recolhe: 0, flecha: 0, segura: 0, ergue: 0, rente: 0, freia: 0, pernas: 0, salta: 1, inclina: 0, sobe: 0 };
/** A parte da volta em que `f` está (0 a 1). */
const volta = (f: number): number => f - Math.floor(f);
const _p = new THREE.Vector3();
/** A testa acompanha o chão da frente em torno deste tempo (s), e sobe e desce até isto (m do molde). */
const TESTA_S = 0.06, TESTA_SOBE = 0.2, TESTA_DESCE = 0.45;
const naMarcha = (n: Nome): n is Andar => n === 'andar' || n === 'correr';

export class AtorDeForma implements Ator {
  readonly root: THREE.Object3D;
  /** O molde pisa no zero. */
  readonly foot = 0;
  readonly corpo: CorpoAnimal;
  readonly meio: THREE.Object3D;
  nome: Nome = 'parado';
  fase = 0;
  private de: Pose;
  private agora: Pose;
  /** Quanto da troca de pose já foi (0 a 1). */
  private troca = 1;
  /** E quanto ela leva (s). */
  private leva = TROCA_S;
  /** A altura do que ele come (m do molde). */
  private alvo = 0;
  /** A de agora, com as patas no chão. */
  private posta: Pose;
  /** Quanto as patas já vão em linha, em cima do tronco (0 a 1). */
  private emLinha = 0;
  /** Quanto as patas já vão no chão de cada uma (0 a 1), e quanto cada uma sobe até ele. */
  private firmes = 1;
  private degraus: number[] = [];
  /** Quanto andou no chão desde a última marca (m). */
  private semMarca = 0;
  /** Corre, ou ainda vai no embalo da corrida. O embalo de um bote não é dela. */
  private embalado = false;
  private ar: NoVoo = PARTE;
  /** Ele anda ou nada: o ciclo de agora se ouve. */
  private soa = false;
  /** As patas presas ao chão, de quem tem quatro, e quanto a curva o leva (rad). */
  private readonly passos = new Passos();
  private curva = 0;
  private readonly recuo: number;
  private readonly mato: { x: number; z: number }[] = [];
  /** O corpo comprido mantém o mato aberto em todo o comprimento dele; quem é curto, só no ponto do jogo. */
  readonly deitado?: () => readonly PontoXZ[];
  private readonly longo: number;
  private readonly largo: number;

  /** Só de quem voa. */
  readonly crescer?: (vezes: number) => void;

  constructor(private readonly codigo: string, private readonly forma: Forma, private readonly dados: DadosDoAtor) {
    this.corpo = new CorpoAnimal(codigo, forma, dados);
    this.root = this.corpo.root;
    this.meio = this.corpo.juntas.raiz;
    this.recuo = dados.recuo_m ?? 0;
    if (forma.quatro) this.deitado = () => this.mato;
    const { cresce } = this.corpo;
    if (cresce) this.crescer = (vezes) => { cresce.uCresce.value = vezes; };
    this.de = this.agora = this.posta = forma.pose('parado', 0, {});
    this.corpo.aplicar(this.agora);
    const geo = this.corpo.malha.geometry;
    geo.computeBoundingBox();
    this.longo = (geo.boundingBox!.max.z - geo.boundingBox!.min.z) * dados.escala;
    this.largo = forma.voo ? Math.max(this.longo, (geo.boundingBox!.max.x - geo.boundingBox!.min.x) * dados.escala) : this.longo;
  }

  /** De asa aberta, a envergadura. */
  comprimento(): number { return this.largo; }
  espinha(): number { return this.longo; }
  recomecar(): void { Object.assign(this, { nome: 'parado', fase: 0, troca: 1, semMarca: 0, embalado: false, baixo: 0, emLinha: 0, firmes: 1, curva: 0, degraus: [], agora: this.forma.pose('parado', 0, {}) }); this.passos.largar(); }
  boca(saida: THREE.Vector3): boolean {
    const { boca } = this.forma;
    if (!boca) return false;
    const junta = this.corpo.juntas[boca.junta], { em } = this.forma.juntas[boca.junta];
    junta.updateWorldMatrix(true, false);
    junta.localToWorld(saida.set(boca.em[0] - em[0], boca.em[1] - em[1], boca.em[2] - em[2]));
    return true;
  }
  adiante(): number { return this.longo / 2 - this.recuo * this.dados.escala; }
  soltar(): void {}

  mover(m: Movimento): PataNoChao[] {
    const { dados, forma } = this, antes = this.nome, faseAntes = this.fase, faz = m.corpo.fazendo();
    this.embalado = m.corpo.correndo() || (this.embalado && m.vel * PX > m.corpo.velocidade * AINDA_EMBALADO);
    const come = faz?.oque === 'comer' && faz.quanto > 0, nome = this.qual(m, come);
    const galopa = this.galopa(m.vel / m.noPlano), marcha = naMarcha(nome) ? this.marcha(nome, m.vel / m.noPlano, galopa) : undefined;
    // A bocada que recomeça também passa aos poucos da que acabou.
    if ((nome !== antes && !(dados.passagem_m_s && marcha && naMarcha(antes))) || (nome === 'comer' && this.fase >= 1)) {
      this.de = forma.rola ? desvirada(this.agora) : this.agora;
      this.troca = 0;
      this.leva = nome === 'dormir' || antes === 'dormir' ? DEITA_S : TROCA_S;
      // Do pulo à marcha, ele entra nela pousando.
      this.fase = nome === 'andar' && antes === 'pular' ? 1 - marcha!.apoio / 2 : 0;
      this.ar = PARTE;
    }
    this.nome = nome;
    this.soa = !!marcha || (nome === 'nadar' && m.andando);
    if (marcha) {
      const f = this.fase + ((m.recua ? -1 : 1) * (m.andou / m.noPlano)) / (marcha.passada * dados.escala);
      this.fase = f - Math.floor(f);
    } else if (nome === 'pular') this.fase = m.salto!;
    else if (nome === 'comer') this.fase = this.faseDaBocada(m.dt, come ? faz.quanto : null);
    else if (nome === 'pousar') this.fase = Math.min(1, this.fase + m.dt / dados.tempos.pousar);
    else if (nome === 'voar') this.ar = this.noAr(m, m.voo!);
    else this.fase = (this.fase + m.dt / (nome === 'dormir' ? RESPIRA_S : dados.tempos[nome as NoTempo]) + (nome === 'nadar' && dados.remo ? m.andou / dados.remo.volta_m : 0)) % 1;
    if (come && faz.alto !== null) this.alvo = (faz.alto - this.root.position.y) / dados.escala;
    // Quem surge dormindo já surge deitado.
    this.troca = m.surgiu && m.dorme ? 1 : Math.min(1, this.troca + m.dt / (nome === 'voar' && antes !== 'pular' && this.ar.salta > 0.3 ? SALTOU_S : this.leva));
    const posto: Posto = { x: this.root.position.x, z: this.root.position.z, rumo: m.rumo, noPlano: m.noPlano };
    if (forma.quatro) { if (m.surgiu) this.passos.largar(); this.passos.seguir(m.dt, posto); this.curva += (clamp(marcha ? this.passos.desvia : -OLHA_S * this.passos.gira, -CURVA_MAX, CURVA_MAX) - this.curva) * (1 - Math.exp(-m.dt / CURVA_S)); }
    const pose = nome === 'voar' ? forma.voo!(this.ar) : forma.pose(nome, this.fase, { marcha, alvo: this.alvo, rema: dados.remo && Math.min(1, m.vel / dados.remo.forte_m_s), galopa, curva: this.curva, freia: m.corpo.peso?.freia });
    this.agora = misturarPoses(this.de, marcha && m.impulso && forma.impulso ? forma.impulso(pose, m.impulso) : pose, this.troca);
    const { presa, pousou } = forma.quatro ? this.presas(m, posto, marcha, galopa) : { presa: this.agora, pousou: [] };
    this.posta = this.noChaoDelas(m, presa);
    const golpe = m.corpo.golpes.pose, postura = forma.postura && m.corpo.forca.postura();
    this.baixo += ((golpe || postura ? this.baixoNaTesta(m) : 0) - this.baixo) * (1 - Math.exp(-m.dt / TESTA_S));
    if (postura) this.posta = forma.postura!(this.posta, postura.qual, postura.quanto, this.baixo);
    if (golpe && forma.golpe) this.posta = forma.golpe(this.posta, golpe.qual, golpe.quanto, golpe.indo, this.baixo);
    this.corpo.aplicar(this.posta);
    this.abrirMato(m);
    if (!m.noChao) return [];
    if (forma.quatro && marcha && naMarcha(antes)) return pousou.map((i) => this.marcaDoPe(m, forma.pisa![i]));
    if (forma.pisa && marcha && antes === nome) return forma.pisa.filter(({ fase }) => { const f = typeof fase === 'number' ? fase : fase[nome as Andar]; const [de, ate] = m.recua ? [this.fase, faseAntes] : [faseAntes, this.fase]; return volta(ate - f) < volta(de - f); }).map((p) => this.marcaDoPe(m, p));
    if (!this.pousou(m, antes, faseAntes, marcha)) return [];
    return forma.quatro ? forma.pisa!.map((p) => this.marcaDoPe(m, p)) : [this.marca(m)];
  }

  /** A pose de agora com cada pata onde pousou, e a que está no ar indo para onde o corpo vai estar. Diz quais pousaram. */
  private presas({ dt, vel, recua, ar, nada, noPlano }: Movimento, posto: Posto, marcha: Marcha | undefined, galopa: number): { presa: Pose; pousou: readonly number[] } {
    const { agora, forma, recuo, passos, nome, dados: { escala } } = this, pisa = forma.pisa!, pes = pisa.map((p) => p.pe!);
    const lugar = ([x, , z]: readonly number[]) => ({ x: x * escala, z: (z - recuo) * escala }), em = pes.map((n) => agora[n]?.d ?? [0, 0, 0]);
    let pousou: number[] = [], fora;
    if (marcha && !nada && ar <= 0) {
      const pose = pisa.map(({ fase }, i) => {
        const u = volta(this.fase - (typeof fase === 'number' ? fase : fase.andar + (fase.correr - fase.andar) * galopa)), voo = u < marcha.apoio ? null : (u - marcha.apoio) / (1 - marcha.apoio);
        return { ...lugar(em[i]), voo: voo === null ? null : recua ? 1 - voo : voo };
      });
      ({ fora, pousou } = passos.marcha(dt, posto, pose, pes.map((n) => lugar(forma.juntas[n].em)), (marcha.apoio * marcha.passada * escala * noPlano) / Math.max(vel, 0.3)));
    } else fora = nome === 'parado' && !nada && ar <= 0 ? passos.parado(dt, posto, em.map(lugar)) : passos.soltas(dt, pes.length);
    const presa = { ...agora, ...Object.fromEntries(pes.map((n, i): [string, Junta] => [n, { ...agora[n], d: [em[i][0] + fora[i].x / escala, em[i][1] + fora[i].y / escala, em[i][2] + fora[i].z / escala] }])) };
    return { presa, pousou };
  }

  /** A pose `agora` com cada pata no chão que tem embaixo: o corpo se deita no plano das quatro, e o chão não é plano. Em cima do tronco, elas vão quase em linha. */
  private noChaoDelas({ dt, chaoEm, ar, nada }: Movimento, agora: Pose): Pose {
    const { forma, recuo, root, degraus, dados: { escala } } = this;
    if (!forma.quatro) return agora;
    const pisam = !!chaoEm && !nada && ar <= 0;
    this.firmes = clamp(this.firmes + (pisam ? dt : -dt) / TROCA_S, 0, 1);
    this.emLinha = clamp(this.emLinha + (chaoEm || nada ? -dt : dt) / TROCA_S, 0, 1);
    if (!this.firmes && !this.emLinha) return agora;
    root.updateMatrixWorld(true);
    const patas = forma.pernas!.map(({ pe }, i): [string, Junta] => {
      const { d = [0, 0, 0], g } = agora[pe] ?? {}, lado = d[0] * (1 - NO_TRONCO * this.emLinha), { x, y, z } = root.localToWorld(_p.set(lado, 0, d[2] - recuo));
      // Fora do chão, o degrau que ela tinha some aos poucos; de volta, chega aos poucos.
      if (pisam) degraus[i] = clamp((chaoEm(x, z) - y) / escala, -PATA_ALCANCA, PATA_ALCANCA);
      return [pe, { g, d: [lado, d[1] + (degraus[i] ?? 0) * this.firmes, d[2]] }];
    });
    return { ...agora, ...Object.fromEntries(patas) };
  }

  /** Quanto o chão onde a testa encosta fica abaixo do plano em que o corpo se deita (m do molde). */
  private baixo = 0;
  private baixoNaTesta({ chaoEm, nada, ar }: Movimento): number {
    const { forma: { testa }, recuo, root, dados: { escala } } = this;
    if (testa === undefined || !chaoEm || nada || ar > 0) return 0;
    root.updateMatrixWorld(true);
    const { x, y, z } = root.localToWorld(_p.set(0, 0, testa - recuo));
    return clamp((y - chaoEm(x, z)) / escala, -TESTA_SOBE, TESTA_DESCE);
  }

  private abrirMato({ noChao, em, rumo }: Movimento): void {
    const { mato, recuo, dados: { escala } } = this, { noMato } = this.forma.quatro ?? {};
    if (!noMato) return;
    mato.length = 0;
    if (noChao) for (const z of noMato) { const d = (z - recuo) * escala; mato.push({ x: em.x + Math.cos(rumo) * d, z: em.z + Math.sin(rumo) * d }); }
  }

  /** O ponto da batida em que o golpe da investida a apanhou; `null`, fora dele. */
  private golpeDe: number | null = null;
  /** O ponto da batida com `u` do golpe feito: a asa vai ao alto pelo lado mais curto, e desce de uma vez. */
  private noGolpe(u: number): number {
    const de = (this.golpeDe ??= this.ar.f), alto = de < DESCE ? 0 : 1;
    return u < GOLPE_NO_ALTO ? de + (alto - de) * smoothstep(0, GOLPE_NO_ALTO, u) : (DESCE * (u - GOLPE_NO_ALTO)) / (1 - GOLPE_NO_ALTO);
  }

  /** O voo deste quadro: bate, plana ou freia, e passa de um a outro aos poucos. */
  private noAr(m: Movimento, { quanto, jeito, golpe = null, fecha = 0, inclina, sobe }: NonNullable<Movimento['voo']>): NoVoo {
    const { dt, corpo } = m, v = this.ar, { voo } = this.dados, em = (s: number) => (de: number, a: number): number => de + (a - de) * (1 - Math.exp(-dt / s)), vai = em(NO_VOO_S);
    const pousa = jeito === 'pousa', freia = pousa ? smoothstep(0.8, 0.25, quanto) : 0, rente = jeito === 'rente', forte = jeito === 'empina' || corpo.correndo();
    const bate = jeito === 'plana' || jeito === 'mergulha' || jeito === 'rasante' || rente ? 0 : pousa ? 0.75 * freia : forte ? 1.25 : 1;
    const ciclo = pousa ? voo!.freia : forte || quanto < 1 ? voo!.corre : voo!.bate;
    const f = golpe !== null ? this.noGolpe(golpe) : v.bate < 0.04 ? RETOMA : (v.f + dt / ciclo) % 1, flecha = jeito === 'rasante' || rente ? fecha : 0, nele = flecha > 0 || rente, [esq, dir, ergue] = this.pontasLivres(m), livre = v.inclina > esq - 1e-3 && v.inclina < dir + 1e-3;
    if (golpe === null) this.golpeDe = null;
    return {
      f, bate: golpe !== null ? em(GOLPE_S)(v.bate, GOLPE) : vai(v.bate, bate), recolhe: vai(v.recolhe, jeito === 'mergulha' ? NO_MERGULHO : 0), flecha: em(flecha > v.flecha ? FECHA_S : ABRE_S)(v.flecha, flecha),
      segura: em(NIVELA_S)(v.segura, nele ? clamp((sobe - v.sobe) / (FREADA * NIVELA_S), 0, 1) : 0), ergue: em(PONTA_S)(v.ergue, ergue), rente: em(rente ? ESTICA_S : NO_VOO_S)(v.rente, rente ? 1 : 0), freia: vai(v.freia, freia),
      pernas: vai(v.pernas, pousa ? smoothstep(0.3, 0.85, quanto) : 1), salta: v.salta * Math.exp(-dt / SALTA_S), inclina: em(livre ? NO_VOO_S : PONTA_S)(v.inclina, clamp(inclina, esq, dir)), sobe: em(nele ? NIVELA_S : NO_VOO_S)(v.sobe, sobe),
    };
  }

  /** Entre que inclinações (rad) as pontas não entram no chão nem na ladeira ao lado, e quanto as asas se erguem onde nenhuma basta. */
  private pontasLivres({ embaixo, rumo, ar }: Movimento): [number, number, number] {
    const { ponta } = this.forma, { escala } = this.dados, { x, y, z } = this.root.position;
    if (!ponta || !embaixo || ar >= PONTA_ATE[1]) return [-Infinity, Infinity, 0];
    const solta = 2 * smoothstep(...PONTA_ATE, ar), c = Math.cos(rumo), s = Math.sin(rumo), longe = ponta.lado * escala;
    /** O mais que ela baixa a asa desse lado (1, a direita). */
    const baixa = (lado: 1 | -1): number => Math.min(...[0.6, 1].flatMap((k) => [0, PONTA_VE].map((f) => (y + ponta.alto * escala - PONTA_FOLGA - embaixo(x + c * f - s * lado * k * longe, z + s * f + c * lado * k * longe)) / (k * longe))));
    const ate = (lado: 1 | -1): number => Math.asin(clamp(baixa(lado), -Math.sin(PONTA_ERGUE), Math.sin(PONTA_INCLINA))) + solta, d = ate(1), e = -ate(-1), meio = (e + d) / 2;
    return e > d ? [meio, meio, (e - d) / 2] : [e, d, 0];
  }

  private qual(m: Movimento, come: boolean): Nome {
    if (m.dorme) return 'dormir';
    if (m.salto !== null) return 'pular';
    if (m.voo && this.forma.voo) return 'voar';
    if (m.nada) return 'nadar';
    if (m.andando && this.dados.passagem_m_s) return this.galopa(m.vel / m.noPlano) > 0.5 ? 'correr' : 'andar';
    if (m.andando) return (this.dados.marchas.correr.so_na_corrida ? this.embalado : m.corpo.trotando()) ? 'correr' : 'andar';
    if (come || (this.nome === 'comer' && this.fase > QUASE_NA_BOCA && this.fase < 1)) return 'comer';
    return this.nome === 'pular' || (this.nome === 'pousar' && this.fase < 1) ? 'pousar' : 'parado';
  }

  /** Quanto ele já galopa a `vel` (m/s), de quem passa de uma marcha à outra aos poucos. */
  private galopa(vel: number): number {
    const p = this.dados.passagem_m_s;
    return p ? smoothstep(p[0], p[1], vel) : 0;
  }

  /** A marcha a `vel` (m/s). */
  private marcha(nome: Andar, vel: number, galopa: number): Marcha {
    if (this.dados.passagem_m_s && galopa > 0) {
      const { andar: a, correr: c } = this.dados.marchas, em = (x: number, y: number): number => x + (y - x) * galopa;
      return { passada: em(a.passada_m, c.passada_m), apoio: em(a.apoio, c.apoio), alto: em(a.alto_m, c.alto_m) };
    }
    const { passada_m, apoio, alto_m, ciclo_s } = this.dados.marchas[this.dados.passagem_m_s ? 'andar' : nome];
    const k = ciclo_s ? Math.min(1, Math.max(PASSO_CURTO, (vel * ciclo_s) / (passada_m * this.dados.escala))) : 1;
    return { passada: passada_m * k, apoio, alto: alto_m * k };
  }

  /** Ele vai à boca com o que o segurar já fez, e volta ao chão no tempo dele. */
  private faseDaBocada(dt: number, quanto: number | null): number {
    if (this.fase < NA_BOCA && quanto !== null) return NA_BOCA * quanto;
    return Math.min(1, Math.max(this.fase, NA_BOCA) + dt / this.dados.tempos.comer);
  }

  /** Neste quadro ele tocou o chão: no pouso do pulo, no do passo e, para quem não sai dele, a cada tanto andado. */
  private pousou(m: Movimento, antes: Nome, faseAntes: number, marcha?: Marcha): boolean {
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
  private marcaDoPe(m: Movimento, p: Pisa): PataNoChao {
    const { escala } = this.dados;
    if (p.pe === undefined) return this.marca(m, p.lado * escala);
    const [x, , z] = this.posta[p.pe]!.d!;
    return this.marca(m, x * escala, (z - this.recuo) * escala);
  }
  /** `lado`: quanto à esquerda do meio; `z`: quanto à frente do ponto do jogo (m). */
  private marca({ em, rumo }: Movimento, lado = 0, z = (this.agora.raiz?.d?.[2] ?? 0) * this.dados.escala): PataNoChao {
    return { x: em.x + Math.cos(rumo) * z + Math.sin(rumo) * lado, z: em.z + Math.sin(rumo) * z - Math.cos(rumo) * lado, rumo, pata: CORPO_INTEIRO, tamanho: this.dados.marca.tamanho_m };
  }

  passo(): PassoQueSoa | null { return this.soa ? { clipe: `${this.codigo}.${this.nome}`, fase: this.fase, ...this.dados.passo } : null; }
  pes(saida: readonly THREE.Vector3[]): boolean {
    const { forma: { quatro, pernas }, corpo: { juntas } } = this;
    if (!quatro) return false;
    pernas!.forEach(({ pe }, i) => juntas[pe].localToWorld(saida[i].set(0, -quatro.sola, 0)));
    return true;
  }
  ventre(saida: THREE.Vector3): boolean {
    const { quatro } = this.forma;
    if (quatro) this.corpo.juntas[quatro.barriga[0]].localToWorld(saida.set(0, -quatro.barriga[1], 0));
    else this.meio.getWorldPosition(saida);
    return true;
  }
  pelo(neve: number, noite: number): void { this.corpo.pelo(neve, noite); }
  tingir(pelo: Readonly<PeloTingido>): void { this.corpo.tingir(pelo); }
}
