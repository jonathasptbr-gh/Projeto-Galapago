/**
 * O CHÃO: a altura, a água e o que sustenta um corpo em cada ponto da janela de agora, com o que o jogo mudou nela
 * (crateras, poças, pontes, lajes). Também põe na `Mundo` os colisores da flora e a água que o corpo sente.
 */
import superficieJson from '../../../dados/superficie.json';
import { VAU_RASO, alturaNaAgua, fundoDoFio } from '../sim/agua';
import { ponteDeCaidas, type FormaCaida } from '../sim/caidas';
import { colisoresDe, colisoresLocais, marcarPontes, pontesMudaram, type ColisorMundo } from '../sim/contato';
import type { AlturasSeparadas } from '../sim/camera3d';
import { alturaChao } from '../sim/mapa/altura_jogo';
import { ALTURA_JANELA, LARGURA_JANELA } from '../sim/mapa/campo';
import { criarCraterasMemo, terraDeCratera, trechoSolto } from '../sim/mapa/edicao_relevo';
import { alturaVisivelPeloTeto } from '../sim/mapa/estatico_janela';
import { indicePesoJanela } from '../sim/mapa/janela';
import { alturaDaLajeEm, lajeSob, lajesMudadasDesde, versaoDasLajes } from '../sim/mapa/lajes_montanha';
import { aguaComBordaEm, aguaFixaEm, tetoAguaFixaEm, type AguaFixa } from '../sim/mapa/relevo';
import type { AguaDoCorpo } from '../sim/mundo';
import { alturaDaNeve, lerVolume, type Volume } from '../sim/relevo';
import type { Vec2 } from '../sim/vec';
import type { MateriaDoChao } from '../sim/vento_visivel';
import { PX_CELULA as PX } from '../streaming_comum';
import type { FaceDoChao, Jogo, Ponto, Quadro, Sistema } from './tipos';

const VOLUME: Readonly<Volume> = lerVolume(superficieJson.visual.volume);
/** Fundura (u) da célula abaixo da qual a água nem entra na conta de quem sustenta o corpo. */
const LAMINA_SUSTENTA = 0.1;
/** Fora do rio e do lago, a fundura (u) que leva quem corre por cima: a poça do rastro dela é mais rasa, e não a ergue do chão nem a leva parede acima. */
const LAMINA_CORRENDO = 0.2;
/** De quanto em quanto (s) a água é relida: a cheia faz ponte do tronco seco, e a vazante a desfaz. */
const RELE_PONTES_S = 1;
/** MA4: na montanha o raio da câmera passa da beira da janela, e lá não há relevo desenhado que tape (nem altura barata). */
const SEM_CHAO = -1e6;

export function criarChao(jogo: Pick<Jogo, 'janela' | 'cena' | 'criatura' | 'mudancas' | 'flora' | 'avisar'>) {
  /** O tempo do último quadro (s). */
  let tempo = 0;
  /** A `versaoDasLajes` que os outros já sabem; `null` antes do primeiro quadro. */
  let lajesVistas: number | null = null;
  /** R7: o que a `Mundo` do corpo já tem dos colisores da flora (lista, mundo, origem). */
  const posto = { lista: null as unknown, mundo: null as unknown, ox: NaN, oz: NaN, marcada: [] as readonly ColisorMundo[], travessias: [] as readonly ColisorMundo[], relidaS: 0 };

  function local(p: Vec2): Vec2 {
    const { origem } = jogo.janela;
    return { x: origem.x + p.x / PX, y: origem.y + p.y / PX };
  }
  function cena(p: Vec2, em = { x: 0, z: 0 }): { x: number; z: number } {
    const { origem } = jogo.janela;
    em.x = origem.x + p.x / PX;
    em.z = origem.y + p.y / PX;
    return em;
  }
  function px(x: number, z: number): Vec2 {
    const { origem } = jogo.janela;
    return { x: (x - origem.x) * PX, y: (z - origem.y) * PX };
  }

  function visivel(x: number, z: number): number {
    // L1.1: o teto do nível pula a água analítica onde ela fica sob o chão (mesmo número).
    return alturaVisivelPeloTeto(jogo.janela.mapa, x, z);
  }
  function comLaje(x: number, z: number): number {
    return Math.max(visivel(x, z), alturaDaLajeEm(x, z));
  }
  function leito(x: number, z: number): number {
    const { mapa } = jogo.janela;
    return alturaChao(mapa.relevo, x, z, mapa.semente);
  }

  function dentro(x: number, z: number): boolean {
    const [ox, oz] = jogo.janela.mapa.origem;
    return !(x < ox || z < oz || x > ox + LARGURA_JANELA || z > oz + ALTURA_JANELA);
  }
  /** L1.1: o leito (grade) primeiro, a água analítica só onde o teto do nível ainda pode subir a câmera. */
  const raio: AlturasSeparadas = {
    chao: (x, z) => (dentro(x, z) ? leito(x, z) : SEM_CHAO),
    nivel: (x, z) => aguaDoMapa(x, z)?.nivel ?? null,
    teto: (x, z) => (dentro(x, z) ? tetoAguaFixaEm(x, z, jogo.janela.mapa.semente) : SEM_CHAO),
  };

  /** Reescrita a cada leitura. */
  const daqui: MateriaDoChao = { agua: false, y: 0, terra: 0, rocha: 0, mata: 0, campo: 0, umidade: 0, neve: 0, copa: 0 };
  const craterasDe = criarCraterasMemo();
  function materia(x: number, z: number): MateriaDoChao | null {
    const { mapa, superficie } = jogo.janela, { edicoes } = jogo.mudancas;
    const lx = Math.floor(x - mapa.origem[0]), lz = Math.floor(z - mapa.origem[1]);
    if (!(lx >= 0 && lz >= 0 && lx < mapa.largura && lz < mapa.altura)) return null;
    const peso = (k: number): number => mapa.pesos[indicePesoJanela(lx, lz, k)] ?? 0, s = superficie.amostrar(x, z);
    daqui.y = visivel(x, z);
    daqui.agua = daqui.y > leito(x, z) + 0.02;
    // O fundo da cratera é terra revolvida (o chão do chunk usa a mesma conta); os pesos da janela não mudam com a edição.
    const t = edicoes.length ? terraDeCratera(craterasDe(edicoes), x, z) : 0;
    daqui.terra = Math.max(peso(0), t);
    daqui.rocha = peso(1);
    daqui.mata = peso(2) * (1 - t);
    daqui.campo = peso(3) * (1 - t);
    daqui.umidade = s.umidade;
    daqui.neve = s.neve;
    daqui.copa = jogo.flora.copa(x, z);
    return daqui;
  }

  function neve(x: number, z: number): number {
    const s = jogo.janela.superficie.amostrar(x, z);
    return alturaDaNeve(s.neve, s.pegada, VOLUME);
  }

  function celulaDaAgua(x: number, z: number): number {
    const { agua, mapa } = jogo.janela;
    const c = { x: Math.floor(x - mapa.origem[0]), y: Math.floor(z - mapa.origem[1]) };
    return agua.dentro(c) ? agua.indice(c) : -1;
  }
  const aguaDoMapa = (x: number, z: number): AguaFixa | null => aguaFixaEm(x, z, jogo.janela.mapa.semente);
  function lamina(x: number, z: number, correndo = false): number {
    const { agua } = jogo.janela, i = celulaDaAgua(x, z);
    if (i < 0 || agua.agua[i] <= (correndo && !agua.rios.has(i) ? LAMINA_CORRENDO : 0.01)) return -Infinity;
    return agua.chao[i] + agua.agua[i];
  }
  /** A da grade, mesmo debaixo da ponte. */
  function funduraCrua(x: number, z: number): number {
    const i = celulaDaAgua(x, z);
    return i < 0 ? 0 : jogo.janela.agua.agua[i];
  }

  /** Ela subiu num tronco do lago (seguindo-o, ou caindo do pulo) e ainda está nele: quem o cruza nadando segue na água. */
  let noTronco = false;
  const naPonte = (x: number, z: number, formas: readonly FormaCaida[]): number | null => (formas.length ? ponteDeCaidas(formas, x, z, leito, funduraCrua) : null);
  function verTronco(): void {
    if (jogo.criatura.subiu()) noTronco = true;
    else if (noTronco) {
      const { x, y } = local(jogo.criatura.corpo.pos);
      noTronco = naPonte(x, y, jogo.cena.pontes()) !== null;
    }
  }

  const caidas = (): readonly FormaCaida[] => jogo.cena.caidas();
  /** R6: o topo do tronco caído que é ponte em (x, z) (sobre a água ou uma vala), ou `null`. */
  function ponte(x: number, z: number): number | null {
    // Quem passa por baixo do tronco só está em cima dele se subiu.
    return naPonte(x, z, noTronco ? jogo.cena.pontes() : jogo.criatura.sobTronco() ? [] : caidas());
  }
  /** PT1: o topo da pedra de travessia em (x, z), ou `null`. */
  function topoDaPedra(x: number, z: number): number | null {
    for (const t of posto.travessias) for (const p of t.passos!) if (Math.hypot(p.x - x, p.z - z) <= t.raio) return p.topo;
    return null;
  }
  function apoioAlto(x: number, z: number): number | null {
    return ponte(x, z) ?? topoDaPedra(x, z);
  }

  /** 0 em cima da ponte (R6: o tronco sobre o rio é chão, sem nado nem vau) e da pedra da travessia. */
  function fundura(x: number, z: number): number {
    const p = funduraCrua(x, z);
    return p > 0 && apoioAlto(x, z) !== null ? 0 : p;
  }
  /** No fio d'água mais estreito que a célula de 1 u (o centro é terra, e a grade o dá por seco), a do rio ali. */
  function funduraSentida(x: number, z: number): number {
    const p = fundura(x, z), { semente } = jogo.janela.mapa;
    if (p > VAU_RASO || trechoSolto(jogo.mudancas.edicoes, x, z)) return p;
    const chao = leito(x, z);
    if (tetoAguaFixaEm(x, z, semente) - chao <= VAU_RASO) return p;
    const fio = fundoDoFio(aguaComBordaEm(x, z, semente), chao);
    return fio > p && apoioAlto(x, z) === null ? fio : p;
  }

  function doCorpoSemApoio(x: number, z: number, profNado: number): number {
    const { agua, mapa } = jogo.janela, chao = leito(x, z), i = celulaDaAgua(x, z);
    if (i < 0 || agua.agua[i] <= 0.01) {
      // L1.5: `visivel` é `max(leito, nível)`; se nem o teto do nível
      // menos a do nado chega ao leito, o resultado é o próprio leito.
      if (tetoAguaFixaEm(x, z, mapa.semente) - profNado < chao) return chao;
      return alturaNaAgua(chao, visivel(x, z), profNado);
    }
    return alturaNaAgua(chao, agua.chao[i] + agua.agua[i], profNado);
  }
  function doCorpo(x: number, z: number, profNado: number): number {
    // R6: em cima da caída que é ponte, o topo do tronco (se for mais alto que o chão de sempre); PT1: ou o da pedra.
    const apoio = apoioAlto(x, z);
    // MA4d: em cima da laje da montanha, o topo dela.
    return Math.max(apoio ?? alturaDaLajeEm(x, z), doCorpoSemApoio(x, z, profNado));
  }

  /** A água que o corpo sente ao andar e pular (`Mundo.agua`), em px da sim: nadando, vale a superfície, não o leito. */
  const aguaDoCorpo: AguaDoCorpo = {
    // O fio que escorre pela parede da cratera não leva o peso dela.
    lamina: (p) => {
      const { x, y: z } = local(p);
      if (fundura(x, z) < LAMINA_SUSTENTA) return null;
      const y = lamina(x, z, jogo.criatura.correndo());
      return y > -Infinity ? y : null;
    },
    profNado: () => (jogo.criatura.correSobreAgua() ? 0 : jogo.criatura.nado()),
  };
  /** R7 (`sim/contato.ts`): as pedras e os troncos caídos dos chunks da janela viram colisores do corpo (px locais). */
  function contato(): void {
    const { mundo, origem } = jogo.janela;
    mundo.agua = aguaDoCorpo;
    const lista = jogo.cena.colisoresCorpo();
    const igual = lista === posto.lista && mundo === posto.mundo && origem.x === posto.ox && origem.y === posto.oz;
    if (igual && Math.abs(tempo - posto.relidaS) < RELE_PONTES_S) return;
    posto.relidaS = tempo;
    // B44b: o tronco caído sobre água ou vala (a ponte do R6) vai marcado: ela sobe nele
    const marcada = marcarPontes(lista, (x, z) => naPonte(x, z, jogo.cena.pontes()) !== null);
    if (igual && !pontesMudaram(posto.marcada, marcada)) return;
    colisoresDe(mundo).definir('flora', colisoresLocais(marcada, origem, PX));
    Object.assign(posto, { lista, mundo, ox: origem.x, oz: origem.y, marcada, travessias: marcada.filter((c) => c.tipo === 'travessia' && c.ponte) });
  }

  return {
    mudou: {
      janela: 'relê a cada uso', salto: 'não o afeta', relevo: 'relê a cada uso', queimada: 'não o afeta', copas: 'não o afeta', lajes: 'relê a cada uso',
    },
    /** Antes do passo do corpo. Os chunks que o quadro anterior montou ou soltou mudaram as lajes: quem guarda altura fica sabendo. */
    passo(q: Quadro): void {
      tempo = q.tempo;
      const agora = versaoDasLajes(), antes = lajesVistas ?? agora;
      lajesVistas = agora;
      // O chunk sem laje também conta uma versão: não muda lugar nenhum.
      const onde = agora === antes ? [] : lajesMudadasDesde(antes);
      if (!onde || onde.length) jogo.avisar.lajes({ onde });
      contato();
      verTronco();
    },
    contato,
    tirarArvores(arvores: readonly Ponto[]): void {
      const { mundo, origem } = jogo.janela;
      if (arvores.length) mundo.removerArvores(arvores.map((a) => ({ x: Math.floor(a.x - origem.x), y: Math.floor(a.z - origem.y) })));
    },
    lajes: { topo: alturaDaLajeEm, sob: lajeSob, versao: versaoDasLajes, desde: lajesMudadasDesde },
    visivel, comLaje, leito, aguaDoMapa, materia, neve, dentro, raio, doCorpo, doCorpoSemApoio, ponte, apoioAlto, lamina, fundura, funduraSentida, celulaDaAgua, caidas, local, cena, px,
  } satisfies Sistema & FaceDoChao & Record<string, unknown>;
}
