/**
 * UM CORPO NA TELA: onde ele aparece no quadro e a altura em que se apoia. A pose é do desenho dele (`corpos/ator.ts`). O
 * que se guarda de um quadro ao outro é deste corpo só: dois corpos são dois destes.
 */
import type { Ator } from './corpos/ator';
import { PROF_NADO } from './sim/agua';
import { AlturaDoCorpo, type Apoio } from './sim/altura_corpo';
import { medidasDe } from './sim/animal';
import type { Corpo } from './sim/corpo';
import { DeitaNaCurva, InclinacaoDoCorpo } from './sim/inclina_corpo';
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
/** Voando, a vista segue o chão embaixo dele neste tempo (s), e no chão alcança o dele neste. Mais alto que isto (m), ela sobe com ele. */
const VISTA_NO_VOO_S = 0.5, VISTA_NO_CHAO_S = 0.2, VISTA_SOBE_M = 1.85;
/** Passando disso em tanto, ela vem ao meio da tela: a vista a deixa só a tanto acima (m), aos poucos (s). */
const VISTA_ALTA_M = 1.1, VISTA_PERTO_M = 0.4, VISTA_CHEGA_S = 0.7;

/** A laje da montanha em que a altitude de quem voa entra o ergue neste tempo, e vale desde antes: o que ele anda neste outro (s). */
const LAJE_S = 0.1, LAJE_ANTES_S = 0.25;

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
  /** Quanto ele tomba de lado (rad), por cima do que a curva e a encosta pedem. */
  readonly tomba?: number;
  /** Do meio dele à coisa mais perto que o barra (m). */
  folga(): number;
  /** Quanto (m) o que é baixo o ergue neste lugar (m, cena); sem ele, nada. */
  baixo?(x: number, z: number): number;
}

export class CorpoView {
  private readonly altura = new AlturaDoCorpo();
  private naLaje: number | null = null;
  private readonly inclinacao = new InclinacaoDoCorpo();
  private readonly curva = new DeitaNaCurva();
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
  /** Voando, o chão embaixo dele, quanto a vista ainda o atrasa, e a que altura dela ele vai no alto (m). */
  private chaoDaVista: { y: number; resto: number; folga: number } = { y: 0, resto: 0, folga: VISTA_SOBE_M };

  rebasear(dxPx: number, dyPx: number): void {
    this.antes.x -= dxPx;
    this.antes.y -= dyPx;
  }

  quadro(q: QuadroDoCorpo): VistaDela {
    const { dt, corpo, ator, chao } = q, { inclinacao, antes } = this;
    ator.soltar(dt, corpo);
    const visto = corpo.vista(q.fracao);
    const local = chao.local(visto);
    const altitude = corpo.altitude(q.fracao), chaoY = this.alturaDoApoio(q, local.x, local.y, visto.z / PX, altitude);
    const { meio_m, desvia } = medidasDe(corpo.animal);
    // Só quem se desvia correndo: dos outros, a curva é a da forma deles.
    const naCurva = this.curva.quadro(dt, Math.atan2(corpo.olhar.y, corpo.olhar.x), this.marcha / PX, desvia && corpo.correndo() && !corpo.noAr() ? desvia.deita : 0, desvia?.deita_ate ?? 0);
    this.meio = (this.meio ?? meio_m) + (meio_m - (this.meio ?? meio_m)) * (1 - Math.exp(-Math.max(dt, 0) / MEIO_S));
    ator.root.position.set(local.x, chaoY + this.naNeve + inclinacao.sobe + visto.z / PX - ator.foot, local.y);
    ator.root.rotation.set(-inclinacao.frente, Math.PI + Math.atan2(-corpo.olhar.x, -corpo.olhar.y), naCurva - inclinacao.lado + (q.tomba ?? 0), 'YXZ');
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
      recua: (corpo.fazendo() !== null || corpo.golpes.arrasta || corpo.golpes.reboque !== null) && andou !== null && andou.x * corpo.olhar.x + andou.z * corpo.olhar.y < 0,
      noPlano: inclinacao.noPlano, noChao, nada: !noChao && !corpo.foraDoChao() && !q.naLamina, dorme: q.dorme, salto: corpo.pulo(), voo: corpo.voo(), impulso: corpo.impulso(), ar: visto.z / PX + this.solto, chaoEm: this.plano, embaixo: (x, z) => chao.doCorpo(x, z, 0), surgiu: andou === null || !!q.surge, folga: q.folga,
      em, rumo: Math.atan2(corpo.olhar.y, corpo.olhar.x), chao: inclinacao.chao,
    });
    return { corpo, ponto: visto, x: local.x, z: local.y, chao: chaoY, acima: altitude === null ? 0 : visto.z / PX, meio: this.chaoParaAVista(dt, chaoY, altitude, andou === null) + this.meio, voo: corpo.vooNaVista(q.fracao), andou, pousos };
  }

  /** De onde a câmera conta o meio dele: o chão; no voo, o de baixo aos poucos, sem o perder no alto nem descer com o vale. */
  private chaoParaAVista(dt: number, chaoY: number, altitude: number | null, surgiu: boolean): number {
    if (surgiu) this.chaoDaVista = { y: chaoY, resto: 0, folga: VISTA_SOBE_M };
    const v = this.chaoDaVista, alto = altitude !== null && altitude - chaoY > VISTA_SOBE_M + VISTA_ALTA_M;
    v.folga += ((alto ? VISTA_PERTO_M : VISTA_SOBE_M) - v.folga) * (1 - Math.exp(-Math.max(dt, 0) / VISTA_CHEGA_S));
    if (altitude === null) v.resto *= Math.exp(-Math.max(dt, 0) / VISTA_NO_CHAO_S);
    else v.resto = Math.max((v.resto + v.y - chaoY) * Math.exp(-Math.max(dt, 0) / VISTA_NO_VOO_S), altitude - v.folga - chaoY);
    if (Math.abs(v.resto) < 1e-3) v.resto = 0;
    v.y = chaoY;
    return chaoY + v.resto;
  }

  /** Quanto a laje ergue quem voa a `altitude` (m): a simulação não a conhece. Quem decola de cima dela já sai erguido. */
  private lajeNoVoo({ dt, corpo, chao }: QuadroDoCorpo, x: number, z: number, altitude: number | null): number {
    if (altitude === null) { this.naLaje = null; return 0; }
    const d = (this.marcha / PX) * LAJE_ANTES_S, { topo } = chao.lajes;
    const ergue = Math.max(0, topo(x, z) - altitude, topo(x + corpo.olhar.x * d, z + corpo.olhar.y * d) - altitude);
    return (this.naLaje = ergue + ((this.naLaje ?? ergue) - ergue) * Math.exp(-Math.max(dt, 0) / LAJE_S));
  }

  /** A altura em que ele se apoia, sem salto ao trocar de apoio (ponte, lâmina, chão). `altitude`: a de quem voa, que não depende do chão. */
  private alturaDoApoio(q: QuadroDoCorpo, x: number, z: number, acima: number, altitude: number | null): number {
    const { dt, corpo, chao, naLamina } = q, prof = nadoDe(corpo.porte), { olhar } = corpo, erguido = this.lajeNoVoo(q, x, z, altitude);
    const em = (p: Vec2): number => {
      const l = chao.local(p);
      return chao.doCorpo(l.x, l.y, prof);
    };
    // No salto entre pedras, da altura de um apoio à do outro, e não a da água embaixo.
    const salto = corpo.saltoDePedra();
    // Caindo na cachoeira ele acelera da borda ao poço, por fora da pedra.
    const { baixo } = q, sobre = (h: number, px: number, pz: number): number => {
      const sobe = corpo.foraDoChao() ? 0 : baixo?.(px, pz) ?? 0;
      // A pedra se conta do leito: quem nada por cima dela não sai da água.
      return sobe > 0 ? Math.max(h, chao.leito(px, pz) + sobe) : h;
    };
    const cai = corpo.mergulho(), voa = corpo.voando(), ali = altitude !== null ? altitude + erguido - acima : sobre(chao.doCorpo(x, z, prof), x, z);
    const y = salto ? em(salto.de) + (em(salto.ate) - em(salto.de)) * salto.u : cai ? Math.max(ali, em(cai.de) + (em(cai.ate) - em(cai.de)) * cai.u ** 2) : ali;
    this.solto = salto || cai ? Math.max(0, y - ali) : 0;
    const lamina = naLamina && !voa ? chao.lamina(x, z, true) : -Infinity;
    const laje = chao.lajes.sob(x, z);
    const apoio: Apoio = voa ? 'voo' : lamina > y ? 'lamina' : salto || cai || chao.apoioAlto(x, z) !== null ? 'ponte' : laje && y === chao.lajes.topo(x, z) ? laje : 'chao';
    // Na encosta o corpo se deita no chão; em cima do tronco, da pedra da travessia e da lâmina, não.
    const plano = this.plano = apoio === 'ponte' || apoio === 'lamina' || voa ? null
      : (px: number, pz: number): number => Math.max(apoio === 'chao' ? -Infinity : chao.lajes.topo(px, pz), sobre(chao.doCorpoSemApoio(px, pz, prof), px, pz));
    // Quem é leve anda por cima da neve, e pula da altura dela; quem voa a deixa embaixo. No que fica acima do chão e na água, não há neve sob ele.
    const { sobre_neve, apoios_m } = medidasDe(corpo.animal), neve = sobre_neve && (apoio === 'chao' || voa) ? sobre_neve * chao.neve(x, z) * (voa ? Math.max(0, 1 - acima) : 1) : 0;
    this.naNeve += (neve - this.naNeve) * (1 - Math.exp(-Math.max(dt, 0) / NEVE_S));
    this.inclinacao.quadro(dt, plano, x, z, olhar.x, olhar.y, corpo.porte, corpo.z / PX, apoios_m);
    return this.altura.quadro(dt, apoio, Math.max(y, lamina), x, z, acima);
  }
}
