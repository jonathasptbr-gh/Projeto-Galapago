/**
 * OS GOLPES DO CORPO no jogo: põe no quadro onde ela está, onde a boca dela ficou e quem está perto (os bichos), e a regra
 * (`sim/golpes`) decide. O que o bicho faz depois é dele (`sim/golpeado`).
 */
import * as THREE from 'three';
import type { AlvoDeGolpe, CadaAlvo, TipoDeAlvo } from '../sim/alvos';
import { colisoresDe, cortar } from '../sim/contato';
import type { Perigo } from '../sim/desvio';
import type { QuemGolpeia } from '../sim/golpes';
import { REGRA_RELEVO, SUPERFICIE } from '../sim/mundo';
import type { Vec2 } from '../sim/vec';
import { PX_CELULA as PX } from '../streaming_comum';
import type { FatosDoCorpo, Jogo, Quadro, Sistema } from './tipos';

/** Os passos da física por segundo. */
const PASSOS_S = 60;
/** O que barra um bicho do chão é mais alto que isto (m). */
const BARRA_M = 0.25;
/** A boca passa por cima do que é mais baixo que isto (m), por um barranco até isto (m), e na ladeira não chega mais alto nem mais baixo que isto (m). */
const BOCA_PASSA_M = 0.6, DEGRAU_M = 1.2, LADEIRA_M = 1.6;
/** De quanto em quanto (m) ela sente o chão até o alvo. */
const SENTE_M = 0.1;
/** Correndo, quem se desvia vê os bichos a até isto (m); não conta o que está mais alto (m) nem o que nada mais fundo (m): ela passa por baixo ou por cima. */
const VE_M = 7, BAIXO_M = 0.9, NADA_M = 0.25;

export function criarGolpes(jogo: Pick<Jogo, 'chao' | 'janela' | 'criatura' | 'fauna' | 'troncos' | 'pedras'>) {
  /** Reescrita a cada quadro. */
  const ela: QuemGolpeia = { x: 0, z: 0, rx: 1, rz: 0, adiante: 0, alto: 0, parado: true, corre: false, bote: false, pousou: false, boca: { x: 0, z: 0, alto: 0 }, alcanca };
  const naBoca = new THREE.Vector3();
  /** A tangente do que já é parede, e não ladeira. */
  const PAREDE = Math.tan((REGRA_RELEVO.andarMaxGraus * Math.PI) / 180);
  const dir: Vec2 = { x: 0, y: 0 }, em = { x: 0, z: 0 };
  const cada: CadaAlvo = (x: number, z: number, raio: number, atinge: readonly TipoDeAlvo[], visita: (a: AlvoDeGolpe) => void) => {
    if (atinge.includes('bicho')) jogo.fauna.alvos(x, z, raio, barra, visita);
    if (atinge.includes('tronco')) jogo.troncos.alvos(x, z, raio, visita);
    if (atinge.includes('cortado')) jogo.troncos.cortados(x, z, raio, visita);
    if (atinge.includes('pedra')) jogo.pedras.alvos(x, z, raio, visita);
  };

  /** Onde cada bicho estava no último quadro em que ela o viu: daí sai para onde ele vai. */
  const visto = new WeakMap<AlvoDeGolpe, { x: number; z: number; quando: number }>();
  /** Os bichos do chão por perto, para o desvio do passo seguinte (`sim/desvio`). */
  function quemVem({ dt, tempo }: Quadro): Perigo[] {
    const vem: Perigo[] = [], px = PX;
    jogo.fauna.alvos(ela.x, ela.z, VE_M, barra, (a) => {
      const { x, y: z } = a.pos, antes = visto.get(a), segue = !!antes && dt > 0 && tempo - antes.quando < 2 * dt;
      const vai = segue ? { x: ((x - antes.x) / dt) * px, y: ((z - antes.z) / dt) * px } : { x: 0, y: 0 };
      if (antes) Object.assign(antes, { x, z, quando: tempo });
      else visto.set(a, { x, z, quando: tempo });
      if (!a.miudo && a.alto < BAIXO_M && jogo.chao.fundura(x, z) < NADA_M) vem.push({ p: jogo.chao.px(x, z), raio: a.raio * px, vai });
    });
    return vem;
  }

  /** Algo mais alto que `alto` (m) no meio: árvore, pedra, tronco. Em px da sim. */
  function coisaNoMeio(alto: number, a: Vec2, b: Vec2): boolean {
    const perto = colisoresDe(jogo.janela.mundo).perto(a, b, PX);
    return perto.length > 0 && !!cortar(a, b, perto, (c) => (c.altura > alto ? c.raio : 0)).c;
  }
  function barra(ax: number, az: number, bx: number, bz: number): boolean {
    const { mundo } = jogo.janela, a = jogo.chao.px(ax, az), b = jogo.chao.px(bx, bz);
    if (!mundo.dentro(mundo.celulaDe(b)) || coisaNoMeio(BARRA_M, a, b)) return true;
    // A água cada espécie julga; aqui, só a parede e o degrau.
    return jogo.chao.fundura(bx, bz) <= 0 && jogo.chao.fundura(ax, az) <= 0 && !mundo.caminhoLivre(a, b, SUPERFICIE);
  }

  function alcanca(a: AlvoDeGolpe): boolean {
    const { x, z } = ela, { chao, janela: { mundo } } = jogo, dx = a.pos.x - x, dz = a.pos.y - z, d = Math.hypot(dx, dz);
    // Em cima do tronco-ponte ela está na altura dele, não na do fundo.
    const dela = Math.max(chao.comLaje(x, z), chao.apoioAlto(x, z) ?? -Infinity), dele = a.y ?? chao.comLaje(a.pos.x, a.pos.y), n = Math.ceil(d / SENTE_M) || 1;
    if (Math.abs(dele - dela) > LADEIRA_M) return false;
    let antes = dela, maior = dela, parede = false;
    for (let k = 1; k <= n; k++) {
      const px = x + (dx * k) / n, pz = z + (dz * k) / n, h = k === n ? dele : chao.comLaje(px, pz);
      // De viés a reta sobe pouco: a parede é do chão (`falesiaEm`). O salto na reta é o da ponte e o do tronco.
      parede ||= Math.abs(h - antes) > (PAREDE * d) / n || mundo.falesiaEm(chao.px(px, pz));
      maior = Math.max(maior, h);
      antes = h;
    }
    // A ladeira que se anda não barra; a parede, só se passa de um barranco, no alvo ou no meio.
    if (parede && (Math.abs(dele - dela) > DEGRAU_M || maior - dela > DEGRAU_M)) return false;
    // O tronco é ele mesmo um obstáculo, e o esquilo fica encostado no dele: conta até a beira do alvo.
    const ate = Math.max(0, d - a.raio - 0.1) / (d || 1);
    return a.tipo === 'tronco' || a.tipo === 'pedra' || ate === 0 || !coisaNoMeio(BOCA_PASSA_M + ela.alto, chao.px(x, z), chao.px(x + dx * ate, z + dz * ate));
  }

  /** A boca do último desenho, levada para onde o corpo aparece agora: o que ela segura não fica para trás. */
  function porABoca(): void {
    const { corpo } = jogo.criatura, ator = jogo.criatura.ator(), { boca } = ela;
    const visto = corpo.vista(jogo.criatura.sobra() * PASSOS_S);
    jogo.chao.cena(visto, em);
    // Arrastando, a boca fica à frente do corpo, à distância em que pegou: o que ela arrasta é que vem.
    if (corpo.golpes.arrasta) {
      boca.x = em.x + ela.rx * corpo.golpes.bracoDaBoca;
      boca.z = em.z + ela.rz * corpo.golpes.bracoDaBoca;
      boca.alto = 0;
      return;
    }
    if (ator.boca?.(naBoca)) {
      const { position: raiz, rotation: { y: giro } } = ator.root;
      const dx = naBoca.x - raiz.x, dz = naBoca.z - raiz.z;
      // A raiz olha para +z com o giro em 0.
      const s = Math.sin(giro), c = Math.cos(giro), frente = dx * s + dz * c, lado = dx * c - dz * s;
      boca.x = em.x + ela.rx * frente + ela.rz * lado;
      boca.z = em.z + ela.rz * frente - ela.rx * lado;
    } else {
      naBoca.y = NaN;
      boca.x = em.x + ela.rx * ela.adiante;
      boca.z = em.z + ela.rz * ela.adiante;
    }
    const chao = jogo.chao.comLaje(boca.x, boca.z);
    boca.alto = Math.max(0, Number.isNaN(naBoca.y) ? ela.alto + jogo.criatura.medidas().meio_m : naBoca.y - chao);
  }

  return {
    // Tudo em metros de mundo, lido a cada uso.
    mudou: { janela: 'relê a cada uso', salto: 'relê a cada uso', relevo: 'relê a cada uso', queimada: 'não o afeta', copas: 'não o afeta', lajes: 'relê a cada uso' },
    passo(q: Quadro, { corpo, eventos }: FatosDoCorpo): void {
      const { dt } = q, { golpes } = corpo;
      jogo.chao.cena(corpo.pos, em);
      ela.x = em.x;
      ela.z = em.z;
      const l = Math.hypot(corpo.olhar.x, corpo.olhar.y) || 1;
      ela.rx = corpo.olhar.x / l;
      ela.rz = corpo.olhar.y / l;
      ela.adiante = jogo.criatura.ator().adiante();
      ela.alto = corpo.z / PX;
      ela.parado = !corpo.emDeslocamento() && !corpo.noAr();
      ela.barrado = corpo.barrado() && (corpo.dirigindo() || corpo.emRota());
      ela.corre = corpo.correndo() && corpo.emDeslocamento();
      ela.bote = corpo.noBote();
      ela.pousou = eventos.includes('bote:pouso');
      // A nado, o que se arrasta no fundo fica.
      if (golpes.arrasta && jogo.chao.fundura(em.x, em.z) > jogo.criatura.nado()) golpes.largar();
      if (golpes.preso || golpes.pose) porABoca();
      golpes.passo(dt, corpo.animal, ela, cada);
      if (golpes.encara(dir)) corpo.encarar(dir, dt);
      if (jogo.criatura.medidas().desvia) corpo.desvio.perigos.set('bichos', ela.corre ? quemVem(q) : []);
    },
  } satisfies Sistema & Record<string, unknown>;
}
