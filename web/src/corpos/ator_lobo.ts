/** O LOBO: o modelo servido (`Lobo.glb`), com os clipes no ritmo do passo, as patas presas no chão e a pose de comer por cima. */
import * as THREE from 'three';
import { pousosAVista, ritmoDoLobo, toqueDoLeitor } from '../patas_lobo';
import { PoseDoCorpo } from '../pose_corpo';
import { PoseDeDeitar } from '../pose_deitar';
import type { Corpo } from '../sim/corpo';
import { MARCHA_LOBO_GALOPE, MARCHA_LOBO_PASSO, Passada, type AmostraPata, type PataNoChao } from '../sim/pegadas';
import type { WolfActor } from '../world';
import type { Ator, Movimento, PassoQueSoa } from './ator';
import { MordidaDoLobo } from './mordida_lobo';

/** Os pés no `Lobo.glb`, e o osso do peito. O GLTFLoader tira os pontos dos nomes (`FF.L`). */
const OSSOS_DOS_PES = ['FFL', 'FFR', 'FFBL', 'FFBR'], PEITO = 'Torso3';
/** O eixo do peito fica isto (m) acima da parte de baixo dele. */
const PEITO_ALTO = 0.14;

export class AtorLobo implements Ator {
  readonly root: THREE.Object3D;
  private readonly pose = new PoseDoCorpo();
  private readonly mordida = new MordidaDoLobo();
  private readonly sono = new PoseDeDeitar();
  /** A reserva sem esqueleto; com ele, o toque é o do leitor das patas (`toqueDoLeitor`). */
  private readonly passada = new Passada();
  private readonly amostras: AmostraPata[] = [];
  private readonly ossosDosPes: readonly THREE.Object3D[];
  private readonly peito: THREE.Object3D | null;
  /** Os ossos já têm a matriz de mundo do quadro: o leitor das patas leu o modelo depois do mixer, e nada mais mexe nele. */
  private ossosFrescos = false;

  constructor(private readonly lobo: WolfActor) {
    this.root = lobo.root;
    const pes = OSSOS_DOS_PES.flatMap((n) => lobo.root.getObjectByName(n) ?? []);
    this.ossosDosPes = pes.length === OSSOS_DOS_PES.length ? pes : [];
    this.peito = lobo.root.getObjectByName(PEITO) ?? null;
  }

  get foot(): number { return this.lobo.foot; }
  comprimento(): number {
    const { comprimento, escalaNascenca, root } = this.lobo;
    return comprimento && escalaNascenca ? comprimento * (root.scale.x / escalaNascenca) : 0;
  }

  espinha(): number { return this.comprimento(); }
  adiante(): number { return this.comprimento() / 2; }

  recomecar(): void {
    this.pose.recomecar();
    this.mordida.recomecar();
    this.sono.recomecar();
  }
  soltar(dt: number, corpo: Corpo): void {
    this.ossosFrescos = false;
    // Na ordem contrária à de `mover`: a puxada parte das patas já presas.
    this.mordida.soltar(this.root);
    this.lobo.patas?.soltar();
    this.sono.soltar(this.root);
    this.pose.soltar(this.root, dt, corpo);
  }

  mover({ dt, corpo, andando, vel, recua, noPlano, noChao, em, rumo, chao, surgiu, dorme = false }: Movimento): PataNoChao[] {
    const { lobo, pose } = this;
    const clipe = corpo.ataque ? 'Attack' : corpo.noAr() ? 'Gallop_Jump' : andando ? (corpo.trotando() ? 'Gallop' : 'Walk') : 'Idle';
    lobo.setClip(clipe);
    // O ritmo do clipe é a velocidade real do corpo sobre a natural do clipe: a pata no apoio recua tão depressa quanto o corpo avança.
    lobo.setMarcha(andando ? ritmoDoLobo(clipe, vel / noPlano) * (recua ? -1 : 1) : 1);
    lobo.mixer.update(dt);
    pose.aplicar(this.root);
    this.sono.aplicar(this.root, surgiu ? Infinity : dt, dorme, corpo.porte);
    // Deitado, as patas são da pose: não pousam nem se prendem à marca.
    if (this.sono.deitado) return [];
    this.mordida.aplicar(this.root, dt, corpo.golpes);
    // As patas logo depois do mixer: o pouso e a trava, com os ossos já presos para o render e para quem os ler depois.
    const leitor = lobo.patas;
    if (!leitor) return this.passada.avancar(em.x, em.z, rumo, corpo.trotando() ? MARCHA_LOBO_GALOPE : MARCHA_LOBO_PASSO, noChao);
    // O toque é o do leitor de agora: a troca de porte traz outro, com o apoio na escala nova.
    const toque = toqueDoLeitor(leitor), pousos = toque.amostrar(leitor.ler(this.amostras), dt, vel, rumo, noChao);
    // A pata no apoio fica presa na marca (a perna dobra até ela), e no chão da encosta.
    leitor.fixar(toque.desvio, chao, pose.maosNoAr);
    this.mordida.puxar(this.root, dt, corpo.golpes);
    this.ossosFrescos = true;
    return pousosAVista(leitor, pousos);
  }

  passo(): PassoQueSoa | null | undefined { return this.lobo.faseMarcha?.(); }

  /** O osso em mundo, sem refazer a cadeia de cima quando ela já está em dia. */
  private osso(o: THREE.Object3D, saida: THREE.Vector3): THREE.Vector3 {
    return this.ossosFrescos ? saida.setFromMatrixPosition(o.matrixWorld) : o.getWorldPosition(saida);
  }
  pes(saida: readonly THREE.Vector3[]): boolean {
    this.ossosDosPes.forEach((o, i) => this.osso(o, saida[i]));
    return this.ossosDosPes.length > 0;
  }
  ventre(saida: THREE.Vector3): boolean {
    if (!this.peito) return false;
    this.osso(this.peito, saida).y -= PEITO_ALTO;
    return true;
  }
  boca(saida: THREE.Vector3): boolean { return this.mordida.onde(saida); }
  pelo(neve: number, noite: number): void { this.lobo.pelo?.(neve, noite); }
}
