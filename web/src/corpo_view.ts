/**
 * UM CORPO NA TELA: onde ele aparece no quadro e a altura em que se apoia. A pose é do desenho dele (`corpos/ator.ts`). O
 * que se guarda de um quadro ao outro é deste corpo só: dois corpos são dois destes.
 */
import type { Ator } from './corpos/ator';
import { PROF_NADO } from './sim/agua';
import { AlturaDoCorpo, type Apoio } from './sim/altura_corpo';
import { medidasDe } from './sim/animal';
import type { Corpo } from './sim/corpo';
import { InclinacaoDoCorpo } from './sim/inclina_corpo';
import { patasNoChao } from './sim/pegadas';
import type { Vec2 } from './sim/vec';
import type { FaceDoChao, VistaDela } from './sistemas/tipos';
import { PX_CELULA as PX } from './streaming_comum';

/** Andar mais que isto (m) num quadro é aparecer em outro lugar. */
const SALTO_M = 5;
/** Em quanto tempo (s) a velocidade medida chega a ~63 %: a arrancada e o tranco não dão salto no ritmo do passo. */
const SUAVIZA_S = 0.12;

/** Em quanto tempo (s) a neve o ergue ou o larga, e a vista sobe ou desce até o meio de outro animal (~63 %). */
const NEVE_S = 0.12, MEIO_S = 0.15;

/** A fundura (m) em que um corpo perde o pé, pelo porte. */
export const nadoDe = (porte: number): number => PROF_NADO * porte;

/** O que o quadro dá ao desenho do corpo. */
export interface QuadroDoCorpo {
  readonly dt: number;
  readonly corpo: Corpo;
  readonly ator: Ator;
  readonly chao: FaceDoChao;
  /** Quanto do passo seguinte já correu (0 a 1): ele aparece entre os dois últimos passos. */
  readonly fracao: number;
  /** Corre ou voa por cima da água. */
  readonly naLamina: boolean;
  readonly dorme?: boolean;
  /** Ela surge dormindo neste quadro, sem se deitar aos poucos. */
  readonly surge?: boolean;
  /** Do meio dele à coisa mais perto que o barra (m). */
  folga(): number;
}

export class CorpoView {
  private readonly altura = new AlturaDoCorpo();
  private readonly inclinacao = new InclinacaoDoCorpo();
  /** Onde ele foi desenhado no quadro anterior: a velocidade da marcha que se vê. */
  private readonly antes: Vec2 = { x: 0, y: 0 };
  /** A velocidade da marcha suavizada (px/s). */
  private marcha = 0;
  /** O chão onde ele se deita, e quanto ele está acima do apoio sem ser pelo pulo: na queda da cachoeira e no salto entre pedras (m). */
  private plano: ((x: number, z: number) => number) | null = null;
  private solto = 0;
  /** Quanto a neve o ergue, e a altura do meio dele, que a câmera segue (m). */
  private naNeve = 0;
  private meio: number | null = null;

  rebasear(dxPx: number, dyPx: number): void {
    this.antes.x -= dxPx;
    this.antes.y -= dyPx;
  }

  quadro(q: QuadroDoCorpo): VistaDela {
    const { dt, corpo, ator, chao } = q, { inclinacao, antes } = this;
    ator.soltar(dt, corpo);
    const visto = corpo.vista(q.fracao);
    const local = chao.local(visto);
    const chaoY = this.alturaDoApoio(q, local.x, local.y, visto.z / PX);
    const { meio_m } = medidasDe(corpo.animal);
    this.meio = (this.meio ?? meio_m) + (meio_m - (this.meio ?? meio_m)) * (1 - Math.exp(-Math.max(dt, 0) / MEIO_S));
    ator.root.position.set(local.x, chaoY + this.naNeve + inclinacao.sobe + visto.z / PX - ator.foot, local.y);
    ator.root.rotation.set(-inclinacao.frente, Math.PI + Math.atan2(-corpo.olhar.x, -corpo.olhar.y), -inclinacao.lado, 'YXZ');
    // A velocidade sai do deslocamento do quadro: vale para qualquer causa (neve, rampa, inércia, corrida).
    const passoPx = Math.hypot(visto.x - antes.x, visto.y - antes.y);
    const velPx = dt > 0 ? passoPx / dt : 0;
    // O teleporte não é velocidade.
    const andou = passoPx < SALTO_M * PX ? { x: (visto.x - antes.x) / PX, z: (visto.y - antes.y) / PX } : null;
    antes.x = visto.x;
    antes.y = visto.y;
    this.marcha += (velPx - this.marcha) * (1 - Math.exp(-Math.max(dt, 0) / SUAVIZA_S));
    const em = chao.cena(corpo.pos), fundura = chao.funduraSentida(em.x, em.z), noChao = patasNoChao(corpo.foraDoChao(), fundura, corpo.porte);
    const pousos = ator.mover({
      dt, corpo,
      // Andar não é só rota: a direção direta, a inércia de chegada e a perseguição movem o corpo com `emRota()` falso.
      andando: corpo.emDeslocamento(),
      andou: andou ? passoPx / PX : 0, vel: this.marcha / PX,
      // Recuando para pôr a boca na fruta, ele anda de costas.
      recua: corpo.fazendo() !== null && andou !== null && andou.x * corpo.olhar.x + andou.z * corpo.olhar.y < 0,
      noPlano: inclinacao.noPlano, noChao, nada: !noChao && !corpo.foraDoChao() && !q.naLamina, dorme: q.dorme, salto: corpo.pulo(), voo: corpo.voo(), impulso: corpo.impulso(), ar: visto.z / PX + this.solto, chaoEm: this.plano, surgiu: andou === null || !!q.surge, folga: q.folga,
      em, rumo: Math.atan2(corpo.olhar.y, corpo.olhar.x), chao: inclinacao.chao,
    });
    return { corpo, ponto: visto, x: local.x, z: local.y, chao: chaoY, meio: chaoY + this.meio, andou, pousos };
  }

  /** A altura em que ele se apoia, sem salto ao trocar de apoio (ponte, lâmina, chão). */
  private alturaDoApoio({ dt, corpo, chao, naLamina }: QuadroDoCorpo, x: number, z: number, acima: number): number {
    const prof = nadoDe(corpo.porte), { olhar } = corpo;
    const em = (p: Vec2): number => {
      const l = chao.local(p);
      return chao.doCorpo(l.x, l.y, prof);
    };
    // No salto entre pedras, da altura de um apoio à do outro, e não a da água embaixo.
    const salto = corpo.saltoDePedra();
    // Caindo na cachoeira ele acelera da borda ao poço, por fora da pedra.
    const cai = corpo.mergulho(), voa = corpo.voando(), ali = voa ? Math.max(chao.lajes.topo(x, z), chao.doCorpoSemApoio(x, z, prof)) : chao.doCorpo(x, z, prof);
    const y = salto ? em(salto.de) + (em(salto.ate) - em(salto.de)) * salto.u : cai ? Math.max(ali, em(cai.de) + (em(cai.ate) - em(cai.de)) * cai.u ** 2) : ali;
    this.solto = salto || cai ? Math.max(0, y - ali) : 0;
    const lamina = naLamina ? chao.lamina(x, z, true) : -Infinity;
    const laje = chao.lajes.sob(x, z);
    const apoio: Apoio = voa ? 'voo' : lamina > y ? 'lamina' : salto || cai || chao.apoioAlto(x, z) !== null ? 'ponte' : laje && y === chao.lajes.topo(x, z) ? laje : 'chao';
    // Na encosta o corpo se deita no chão; em cima do tronco, da pedra da travessia e da lâmina, não.
    const plano = this.plano = apoio === 'ponte' || apoio === 'lamina' || voa ? null
      : (px: number, pz: number): number => Math.max(apoio === 'chao' ? -Infinity : chao.lajes.topo(px, pz), chao.doCorpoSemApoio(px, pz, prof));
    // Quem é leve anda por cima da neve; no que fica acima do chão e na água, não há neve sob ele.
    const { sobre_neve, apoios_m } = medidasDe(corpo.animal), neve = sobre_neve && (apoio === 'chao' || voa) ? sobre_neve * chao.neve(x, z) : 0;
    this.naNeve += (neve - this.naNeve) * (1 - Math.exp(-Math.max(dt, 0) / NEVE_S));
    this.inclinacao.quadro(dt, plano, x, z, olhar.x, olhar.y, corpo.porte, corpo.z / PX, apoios_m);
    return this.altura.quadro(dt, apoio, Math.max(y, lamina), x, z, acima);
  }
}
