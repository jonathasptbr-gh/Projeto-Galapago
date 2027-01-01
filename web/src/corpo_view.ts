/**
 * UM CORPO NA TELA: onde ele aparece no quadro, a altura em que se apoia, o clipe no ritmo do passo e as patas presas no
 * chão. O que se guarda de um quadro ao outro é deste corpo só: dois corpos são dois destes.
 */
import * as THREE from 'three';
import { PoseDoCorpo } from './pose_corpo';
import { pousosAVista, ritmoDoLobo, toqueDoLeitor } from './patas_lobo';
import { PROF_NADO } from './sim/agua';
import { AlturaDoCorpo, type Apoio } from './sim/altura_corpo';
import type { Corpo } from './sim/corpo';
import { InclinacaoDoCorpo } from './sim/inclina_corpo';
import { MARCHA_LOBO_GALOPE, MARCHA_LOBO_PASSO, Passada, patasNoChao, type AmostraPata, type PataNoChao } from './sim/pegadas';
import type { Vec2 } from './sim/vec';
import type { FaceDoChao, VistaDela } from './sistemas/tipos';
import { PX_CELULA as PX } from './streaming_comum';
import type { WolfActor } from './world';

/** Andar mais que isto (m) num quadro é aparecer em outro lugar. */
const SALTO_M = 5;
/** Em quanto tempo (s) a velocidade medida chega a ~63 %: a arrancada e o tranco não dão salto no ritmo do clipe. */
const SUAVIZA_S = 0.12;
/** O meio do corpo (m), do chão. */
const MEIO_M = 0.55;

/** A fundura (m) em que um corpo perde o pé, pelo porte. */
export const nadoDe = (porte: number): number => PROF_NADO * porte;

/** O que o quadro dá ao desenho do corpo. */
export interface QuadroDoCorpo {
  readonly dt: number;
  readonly corpo: Corpo;
  readonly ator: WolfActor;
  readonly chao: FaceDoChao;
  /** Quanto do passo seguinte já correu (0 a 1): ele aparece entre os dois últimos passos. */
  readonly fracao: number;
  /** Corre por cima da água. */
  readonly naLamina: boolean;
}

export class CorpoView {
  private readonly altura = new AlturaDoCorpo();
  private readonly inclinacao = new InclinacaoDoCorpo();
  private readonly pose = new PoseDoCorpo();
  /** A reserva sem esqueleto; com ele, o toque é o do leitor das patas (`toqueDoLeitor`). */
  private readonly passada = new Passada();
  private readonly amostras: AmostraPata[] = [];
  /** Onde ele foi desenhado no quadro anterior: a velocidade da marcha que se vê. */
  private readonly antes: Vec2 = { x: 0, y: 0 };
  /** A velocidade da marcha suavizada (px/s). */
  private marcha = 0;
  /** Os ossos já têm a matriz de mundo do quadro: o leitor das patas leu o modelo depois do mixer, e nada mais mexe nele. */
  private ossosFrescos = false;

  rebasear(dxPx: number, dyPx: number): void {
    this.antes.x -= dxPx;
    this.antes.y -= dyPx;
  }

  /** O osso em mundo, sem refazer a cadeia de cima quando ela já está em dia. */
  osso(o: THREE.Object3D, alvo: THREE.Vector3): THREE.Vector3 {
    return this.ossosFrescos ? alvo.setFromMatrixPosition(o.matrixWorld) : o.getWorldPosition(alvo);
  }

  quadro(q: QuadroDoCorpo): VistaDela {
    this.ossosFrescos = false;
    const { dt, corpo, ator, chao } = q, { inclinacao, antes, pose } = this;
    ator.patas?.soltar();
    pose.soltar(ator.root, dt, corpo);
    const visto = corpo.vista(q.fracao);
    const local = chao.local(visto);
    const chaoY = this.alturaDoApoio(q, local.x, local.y);
    ator.root.position.set(local.x, chaoY + inclinacao.sobe + visto.z / PX - ator.foot, local.y);
    ator.root.rotation.set(-inclinacao.frente, Math.PI + Math.atan2(-corpo.olhar.x, -corpo.olhar.y), -inclinacao.lado, 'YXZ');
    // Andar não é só rota: a direção direta, a inércia de chegada e a perseguição movem o corpo com `emRota()` falso.
    const andando = corpo.emDeslocamento();
    const clipe = corpo.ataque ? 'Attack' : corpo.noAr() ? 'Gallop_Jump' : andando ? (corpo.trotando() ? 'Gallop' : 'Walk') : 'Idle';
    ator.setClip(clipe);
    // O ritmo do clipe é a velocidade REAL do corpo ÷ a natural do clipe: a pata no apoio recua tão depressa quanto o corpo
    // avança. Ela sai do deslocamento do quadro, então vale para qualquer causa (neve, rampa, inércia, corrida).
    const passoPx = Math.hypot(visto.x - antes.x, visto.y - antes.y);
    const velPx = dt > 0 ? passoPx / dt : 0;
    // O teleporte não é velocidade.
    const andou = passoPx < SALTO_M * PX ? { x: (visto.x - antes.x) / PX, z: (visto.y - antes.y) / PX } : null;
    antes.x = visto.x;
    antes.y = visto.y;
    this.marcha += (velPx - this.marcha) * (1 - Math.exp(-Math.max(dt, 0) / SUAVIZA_S));
    // Recuando para pôr a boca na fruta, o clipe roda ao contrário.
    const recua = corpo.fazendo() !== null && andou !== null && andou.x * corpo.olhar.x + andou.z * corpo.olhar.y < 0;
    ator.setMarcha(andando ? ritmoDoLobo(clipe, this.marcha / PX / inclinacao.noPlano) * (recua ? -1 : 1) : 1);
    ator.mixer.update(dt);
    pose.aplicar(ator.root);
    // As patas logo depois do mixer: o pouso e a trava, com os ossos já presos para o render e para quem os ler depois.
    const pousos = this.patasQueTocaram(q);
    return { corpo, ponto: visto, x: local.x, z: local.y, chao: chaoY, meio: chaoY + MEIO_M, andou, pousos };
  }

  /** A altura em que ele se apoia, sem salto ao trocar de apoio (ponte, lâmina, chão). */
  private alturaDoApoio({ dt, corpo, chao, naLamina }: QuadroDoCorpo, x: number, z: number): number {
    const prof = nadoDe(corpo.porte), { olhar } = corpo;
    const em = (p: Vec2): number => {
      const l = chao.local(p);
      return chao.doCorpo(l.x, l.y, prof);
    };
    // No salto entre pedras, da altura de um apoio à do outro, e não a da água embaixo.
    const salto = corpo.saltoDePedra();
    // Caindo na cachoeira ele acelera da borda ao poço, por fora da pedra.
    const cai = corpo.mergulho(), ali = chao.doCorpo(x, z, prof);
    const y = salto ? em(salto.de) + (em(salto.ate) - em(salto.de)) * salto.u : cai ? Math.max(ali, em(cai.de) + (em(cai.ate) - em(cai.de)) * cai.u ** 2) : ali;
    const lamina = naLamina ? chao.lamina(x, z, true) : -Infinity;
    const laje = chao.lajes.sob(x, z);
    const apoio: Apoio = lamina > y ? 'lamina' : salto || cai || chao.apoioAlto(x, z) !== null ? 'ponte' : laje && y === chao.lajes.topo(x, z) ? laje : 'chao';
    // Na encosta o corpo se deita no chão; em cima do tronco, da pedra da travessia e da lâmina, não.
    const plano = apoio === 'ponte' || apoio === 'lamina' ? null
      : (px: number, pz: number): number => Math.max(apoio === 'chao' ? -Infinity : chao.lajes.topo(px, pz), chao.doCorpoSemApoio(px, pz, prof));
    this.inclinacao.quadro(dt, plano, x, z, olhar.x, olhar.y, corpo.porte, corpo.z / PX);
    return this.altura.quadro(dt, apoio, Math.max(y, lamina), x, z);
  }

  /** As patas que pousaram neste quadro: as do modelo, pelos ossos dos pés; sem esqueleto, as da marcha sintética. */
  private patasQueTocaram({ dt, corpo, ator, chao }: QuadroDoCorpo): PataNoChao[] {
    const c = chao.cena(corpo.pos);
    const noChao = patasNoChao(corpo.noAr(), chao.funduraSentida(c.x, c.z), corpo.porte);
    const rumo = Math.atan2(corpo.olhar.y, corpo.olhar.x);
    const leitor = ator.patas;
    if (!leitor) return this.passada.avancar(c.x, c.z, rumo, corpo.trotando() ? MARCHA_LOBO_GALOPE : MARCHA_LOBO_PASSO, noChao);
    // O toque é o do leitor de agora: a troca de porte traz outro, com o apoio na escala nova.
    const toque = toqueDoLeitor(leitor);
    const pousos = toque.amostrar(leitor.ler(this.amostras), dt, this.marcha / PX, rumo, noChao);
    // A pata no apoio fica presa na marca (a perna dobra até ela), e no chão da encosta.
    leitor.fixar(toque.desvio, this.inclinacao.chao, this.pose.maosNoAr);
    this.ossosFrescos = true;
    return pousosAVista(leitor, pousos);
  }
}
