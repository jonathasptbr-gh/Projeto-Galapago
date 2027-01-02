/**
 * O CAMINHO: o gesto do dedo que desenha, toca e segura (`sim/caminho`), ou o do joystick invisível (`sim/joystick`), e o desenho da rota no chão, com as marcas do que o
 * corpo faz. Quem diz qual dedo é o do gesto é a `entrada`.
 */
import * as THREE from 'three';
import gestosJson from '../../../dados/gestos.json';
import { gravarPreferencia, lerPreferencia } from '../armazenamento';
import { Overlays } from '../overlays';
import { PathView } from '../path_view';
import { AlturaDaRota } from '../sim/altura_da_rota';
import { criarCaminho as criarGesto, type Gesto, type LeituraDoCaminho } from '../sim/caminho';
import { sensibilidadeTraco } from '../sim/gestos';
import { criarJoystick, type LeituraDoJoystick } from '../sim/joystick';
import { FOLGA_TOQUE_PX, pontoVisto, tocaNela, type Tocavel } from '../sim/toque';
import type { Vec2 } from '../sim/vec';
import { PX_CELULA as PX } from '../streaming_comum';
import type { FaceDoCaminho, Jogo, Ponto, Quadro, Sistema, VistaDela } from './tipos';

/** A SENSIBILIDADE de cada controle. */
const CHAVE_SENSIBILIDADE = 'galapago-sens-traco', CHAVE_SENSIBILIDADE_JOYSTICK = 'galapago-sens-joystick';
/** Com que os dedos a levam: `joystick` ou, sem nada guardado, o caminho. */
const CHAVE_CONTROLE = 'galapago-controle';
/** O raio (px da sim) do toque nela. */
const RAIO_DELA = 12;
/** A meia grossura do corpo na tela, em partes da altura em que o dedo o toca, e até onde (m) se procura o bicho que o dedo queria. */
const GROSSO = 0.8, VIZINHO_M = 4;
const semBarra = (): boolean => false;

export function criarCaminho(jogo: Pick<Jogo, 'palco' | 'pipeline' | 'janela' | 'chao' | 'camera' | 'criatura' | 'interacao' | 'alvos' | 'fauna'>) {
  /** Nasce com a cena: o dedo na tela de carregar não é gesto. */
  let gesto: Gesto | null = null;
  let joystick = lerPreferencia(CHAVE_CONTROLE) === 'joystick';
  let doCaminho = sensibilidadeTraco(lerPreferencia(CHAVE_SENSIBILIDADE)), doJoystick = sensibilidadeTraco(lerPreferencia(CHAVE_SENSIBILIDADE_JOYSTICK));
  const sensibilidade = (): number => (joystick ? doJoystick : doCaminho);
  /** A tela da câmera (px de CSS): no giro do aparelho, a nova só vale quando a câmera a recebe. */
  const tela = { left: 0, top: 0, width: 0, height: 0 };
  // B33: o pontilhado vai à cena desenhada depois do passe final (por cima de tudo).
  const marcas = new Overlays(jogo.palco), rota = new PathView(jogo.pipeline.cenaPorCima);
  /**
   * L1.4: os pontinhos da rota ficam nos mesmos (x, z) de um quadro ao outro (amostragem fixa desde o início do traço), e a
   * altura do chão é pura em (x, z) para a mesma janela e as mesmas edições do relevo: só a neve (viva) se lê de novo.
   */
  const alturaDaRota = new AlturaDaRota((x, z) => jogo.chao.visivel(x, z), (x, z) => jogo.chao.lajes.topo(x, z), (versao) => jogo.chao.lajes.desde(versao));
  const rumo = new THREE.Vector3();

  /** O chão que ela vê sob os pés: o plano em que o dedo é lido. */
  function planoDela(): number {
    const { x, z } = jogo.chao.cena(jogo.criatura.corpo.pos);
    return jogo.chao.visivel(x, z);
  }
  /**
   * Um ponto da tela em px da simulação. `null` quando o raio da câmera não corta o plano do chão (dedo acima do horizonte):
   * quem chama decide o que fazer com o buraco, e o traço PULA o ponto. Devolver a posição dela fabricava um salto do tamanho da tela.
   */
  function mundoDeTela(p: Vec2): Vec2 | null {
    const local = jogo.camera.rig.screenToGround(p.x, p.y, tela, planoDela());
    return local && jogo.chao.px(local.x, local.z);
  }
  /** O pé (px da sim), onde o meio do corpo aparece no plano em que o dedo é lido, e o raio do toque, que na CÂMERA PRÓXIMA cresce para o que está longe. */
  function vistoEm(pos: Vec2, raio: number): Tocavel {
    const { rig } = jogo.camera, { x, z } = jogo.chao.cena(pos), chao = planoDela();
    const voa = jogo.criatura.corpo.altitude(1), meio = (voa ?? jogo.chao.doCorpo(x, z, jogo.criatura.nado())) + jogo.criatura.medidas().toque_m;
    rig.rumoDoOlhar(x, meio, z, rumo);
    // A folga do dedo, fixa no chão, vale `k` vezes mais.
    const k = rig.folgaDoPonto(x, meio, z);
    const visto = pontoVisto(pos, meio - chao, rumo, PX), r = (raio + FOLGA_TOQUE_PX) * k - FOLGA_TOQUE_PX;
    // Voando, o pé não está no chão: só vale onde ela se vê.
    return voa === null ? { pos, visto, raio: r } : { pos: visto, raio: r };
  }
  const naTela = new THREE.Vector3();
  function projetar(x: number, y: number, z: number): Vec2 {
    naTela.set(x, y, z).project(jogo.camera.rig.camera);
    return { x: ((naTela.x + 1) / 2) * tela.width, y: ((1 - naTela.y) / 2) * tela.height };
  }
  /** Quantos px de tela vale 1 m ali. */
  function escala(x: number, y: number, z: number): number {
    const { yaw } = jogo.camera.rig, a = projetar(x, y, z), b = projetar(x + Math.cos(yaw), y, z - Math.sin(yaw));
    return Math.hypot(b.x - a.x, b.y - a.y);
  }
  /** O dedo está em cima dela, como o último quadro a mostrou? */
  function nela(dedo: Vec2): boolean {
    const ator = jogo.criatura.ator(), { corpo } = jogo.criatura, { x, y: raiz, z } = ator.root.position, { toque_m } = jogo.criatura.medidas(), y = raiz + ator.foot + toque_m;
    // Do tamanho em que ela aparece.
    const k = jogo.criatura.crescida(), ate = ator.adiante() * k, l = Math.hypot(corpo.olhar.x, corpo.olhar.y) || 1, deita = ator.deitado?.() ?? [], grosso = toque_m * GROSSO * k;
    /** O ponto a `d` m à frente dela e `lado` m ao lado. */
    const em = (d: number, lado = 0): Ponto => ({ x: x + (corpo.olhar.x * d - corpo.olhar.y * lado) / l, z: z + (corpo.olhar.y * d + corpo.olhar.x * lado) / l });
    // Da cabeça à cauda, menos a grossura, que já arredonda as pontas; o corpo comprido, por onde ele se curva; voando, também de asa a asa.
    const linha = [em(Math.max(0, ate - grosso)), ...(deita.length > 1 ? deita : [em(Math.min(0, ate - ator.espinha() * k + grosso))])];
    if (corpo.voando()) for (const lado of [0, 1, -1]) linha.push(em(0, lado * Math.max(0, (ator.comprimento() / 2) * k - grosso)));
    let vizinho = Infinity;
    jogo.fauna.alvos(x, z, VIZINHO_M, semBarra, (a) => {
      if (a.miudo) return;
      const alto = (a.y ?? jogo.chao.comLaje(a.pos.x, a.pos.y)) + a.alto + a.raio, visto = projetar(a.pos.x, alto, a.pos.y);
      vizinho = Math.min(vizinho, Math.hypot(visto.x - dedo.x, visto.y - dedo.y) - a.raio * escala(a.pos.x, alto, a.pos.y));
    });
    return tocaNela(dedo, { linha: linha.map((p) => projetar(p.x, y, p.z)), meia: grosso * escala(x, y, z) }, vizinho);
  }
  const le: LeituraDoCaminho & LeituraDoJoystick = {
    chao: mundoDeTela,
    // O toque nela não atira, mesmo com caminho.
    animal: () => vistoEm({ ...jogo.criatura.corpo.pos }, RAIO_DELA),
    nela,
    sensibilidade,
    agora: () => performance.now(),
    tracoNovo: () => jogo.camera.tracoNovo(),
    yaw: () => jogo.camera.rig.yaw,
    emPe: () => tela.height >= tela.width,
    mundo: { baixou: (dedo) => jogo.interacao.baixou(dedo), segurar: (quem) => jogo.interacao.segurar(quem), soltar: (quem) => jogo.interacao.soltar(quem) },
  };
  const nascido = (): Gesto => (gesto ??= (joystick ? criarJoystick : criarGesto)(jogo.criatura.comandos, gestosJson, le));

  /** Já andado até o fim, não. */
  function vale(): boolean {
    const { corpo } = jogo.criatura;
    return corpo.emRota() || (!!gesto?.desenhando() && !corpo.tracoFeito());
  }
  /**
   * Altura do caminho sobre o chão no ponto: 0,02 fixo mais a neve do splat. A casca de relevo levanta até 0,22 (e a vala só
   * afunda onde a trilha é repetida), então o pontilhado e o marcador têm de subir com ela para não sumir embaixo do branco.
   */
  function altura({ x, z }: { x: number; z: number }): number {
    const { mapa, superficie } = jogo.janela;
    const base = alturaDaRota.em(x, z, mapa, (mapa.relevo as { edicoes?: number } | undefined)?.edicoes ?? 0, jogo.chao.lajes.versao());
    return base + 0.02 + 0.26 * superficie.neveEm(x, z);
  }
  const alturaDaSim = (p: Vec2): number => altura(jogo.chao.cena(p));

  return {
    mudou: {
      janela: 'relê a cada uso', salto: 'não o afeta', relevo: 'relê a cada uso', queimada: 'não o afeta', copas: 'não o afeta', lajes: 'relê a cada uso',
    },
    rebase: (dx, dz) => gesto?.rebasear(dx * PX, dz * PX),
    tela({ largura, altura: alta }) {
      tela.width = largura;
      tela.height = alta;
    },
    aquecer: () => void nascido(),
    /** O traço ao vivo vira caminho, e a rota, ou a mira do tiro, se desenha. */
    passo(_q: Quadro): void {
      const { corpo } = jogo.criatura, { cena } = jogo.chao, mira = corpo.mira();
      nascido().desenhar();
      if (mira) rota.marcar(mira, cena, altura);
      else if (vale()) rota.update(corpo.traco, corpo.tracoT, cena, altura, 2 * jogo.criatura.ator().adiante() * PX, corpo.totalTraco());
      else rota.update([], 0, cena, altura);
    },
    marcas({ tempo }: Quadro, dela: VistaDela): void {
      rota.rotateMarker(tempo);
      marcas.update(jogo.criatura.corpo, dela.ponto, jogo.alvos, tempo, jogo.chao.cena, alturaDaSim);
    },
    rota,

    vale,
    desenhando: () => !!gesto?.desenhando(),
    fim: () => gesto?.fim() ?? null,
    gesto: () => gesto,
    noJoystick: () => joystick,
    trocarControle(): void {
      joystick = !joystick;
      gravarPreferencia(CHAVE_CONTROLE, joystick ? 'joystick' : 'caminho');
      if (!gesto) return;
      gesto.cancelar();
      jogo.criatura.comandos.desfazerCaminho();
      gesto = null;
      nascido();
    },
    sensibilidade,
    mudarSensibilidade(valor: number): void {
      if (joystick) doJoystick = sensibilidadeTraco(valor);
      else doCaminho = sensibilidadeTraco(valor);
      gravarPreferencia(joystick ? CHAVE_SENSIBILIDADE_JOYSTICK : CHAVE_SENSIBILIDADE, String(sensibilidade()));
    },
  } satisfies Sistema & FaceDoCaminho & Record<string, unknown>;
}
