/** OS CASCOS NO CHÃO: o pesado (`casco`, em corpos.json) deixa um buraco em cada pisada, e a pata que desliza, um sulco (`sim/cascos`). Cada um nasce onde a pata da marcha pousou. */
import { CascosView } from '../cascos_view';
import { criarChaoVisto } from '../chao_visto';
import { VOLUME, fundoNoPonto } from '../pegadas_lama';
import { misturarRgb } from '../sim/cor';
import { corDoFundo, coresDoChao, type FundoDaAgua, type LugarDoChao } from '../sim/cor_do_chao';
import { Cascos, chaoDoCasco, comFundo, type ChaoDoCasco, type DadosDoCasco, type Deslize, type JeitoDePisar, type LugarDoCasco, type SobOCasco } from '../sim/cascos';
import { PX_CELULA as PX } from '../streaming_comum';
import { pedraSoltaEm } from '../sim/mapa/chao_pedras';
import type { FaceDosCascos, Jogo, Quadro, Sistema, VistaDela } from './tipos';

/** A inclinação do chão se lê entre pontos a isto (m) do meio da pata. */
const EM_VOLTA_M = 0.18;
/** Se ali o chão já está a mais que isto (m) do meio, é a quina de uma pedra: o casco não crava. */
const QUINA_M = 0.16;
/** A cor da lama aberta é a de uma lama desta força (0 a 1): inteira, o buraco fica preto. */
const LAMA_ABERTA = 0.4;
/** Com tanta neve (0 a 1) por cima, a pata não chega ao chão; com tanta água (m), a marca está submersa. */
const SOB_NEVE = 0.25, SUBMERSA_M = 0.04;
/** O sulco só cresce quando a pata andou isto (m): o chão não se lê a cada quadro. */
const RISCA_A_CADA_M = 0.05;
/** O chão mudou mais que isto (m) embaixo da marca: ela se foi com ele. */
const CHAO_MUDOU_M = 0.1;
/** Sem aviso por tanto tempo (s), a pata soltou. */
const SOLTA_S = 0.1;
/** Largada a corrida, a freada ainda crava os cascos acima disto (0 a 1). */
const FREANDO = 0.3;
const LAMA_ALTA_M = (VOLUME as { lama_altura?: number }).lama_altura ?? 0;

export function criarCascos(jogo: Pick<Jogo, 'chao' | 'janela' | 'cena' | 'corte' | 'fogo' | 'tempo' | 'criatura' | 'clima' | 'palco'>) {
  const marcas = new Cascos(), { ler, capimDeAgora } = criarChaoVisto(jogo);
  let desenho: CascosView | null = null;
  /** As patas que avisaram desde o último quadro, de quem é o sulco, e onde cada uma foi lida por último. */
  let deslizes: Deslize[] = [], dono: DadosDoCasco | undefined;
  const lida = new Map<number, { x: number; z: number; sem: number }>();

  const fundoEm = (x: number, z: number): FundoDaAgua => fundoNoPonto(jogo.cena.conteudoAtual?.chunks, x, z);
  const sob = (l: LugarDoChao, x: number, z: number, fundo = fundoEm(x, z)): SobOCasco => {
    // A laje submersa também: a que `ler` vê é a que passa da água.
    const laje = jogo.chao.lajes.topo(x, z) > jogo.chao.leito(x, z);
    return comFundo({ lama: l.lama, laje, rocha: l.rocha, solta: laje ? 0 : pedraSoltaEm(x, z, jogo.janela.mapa.semente, jogo.chao.leito), areia: l.areia, capim: l.capim }, fundo);
  };
  const oChao = (l: LugarDoChao, x: number, z: number, fundo?: FundoDaAgua) => chaoDoCasco(sob(l, x, z, fundo));
  /** Onde a pata se apoia: o leito ou a laje, mesmo debaixo d'água. */
  const piso = (x: number, z: number): number => Math.max(jogo.chao.leito(x, z), jogo.chao.lajes.topo(x, z));
  /** Pela grade: também embaixo do tronco que faz ponte. */
  const submersa = ({ x, z }: { x: number; z: number }): boolean => { const i = jogo.chao.celulaDaAgua(x, z); return i >= 0 && jogo.janela.agua.agua[i] > SUBMERSA_M; };

  /** O chão que o casco abre ali; `null`: nenhum. */
  function lugar(x: number, z: number): { qual: ChaoDoCasco; onde: LugarDoCasco } | null {
    const { chao } = jogo;
    if (chao.apoioAlto(x, z) !== null) return null;
    const e = EM_VOLTA_M;
    // Nem encostando numa pedra.
    for (const [dx, dz] of [[-e, 0], [e, 0], [0, -e], [0, e]]) { const v = ler(x + dx, z + dz); if (v && !oChao(v, x + dx, z + dz)) return null; }
    const l = ler(x, z), fundo = fundoEm(x, z), qual = l && oChao(l, x, z, fundo);
    if (!l || !qual || (l.neve > SOB_NEVE && !submersa({ x, z }))) return null;
    const y = piso(x, z), meio = [piso(x - e, z), piso(x + e, z), piso(x, z - e), piso(x, z + e)];
    if (meio.some((v) => Math.abs(v - y) > QUINA_M)) return null;
    // A terra que se abre é a de baixo do capim, e a lama revolvida a mostra em parte.
    const duas = coresDoChao({ ...l, agua: false, capim: false, lama: Math.min(l.lama, LAMA_ABERTA) }, capimDeAgora());
    return { qual, onde: {
      x, z, y: y + LAMA_ALTA_M * l.lama, sobe: [(meio[1] - meio[0]) / (2 * e), (meio[3] - meio[2]) / (2 * e)], cor: misturarRgb(misturarRgb(duas[0], duas[1], 0.5), corDoFundo(fundo), fundo.quanto),
    } };
  }
  function pisar(x: number, z: number, rumo: number, jeito: JeitoDePisar): void {
    const { casco, kg = 0 } = jogo.criatura.medidas(), em = casco && lugar(x, z);
    if (casco && em) marcas.marcar(casco, kg, em.qual, jeito, { ...em.onde, rumo });
  }
  function riscar({ pata, x, z, forca }: Deslize): void {
    const { casco, kg = 0 } = jogo.criatura.medidas(), la = lida.get(pata);
    if (la) la.sem = 0;
    if (!casco || (la && Math.hypot(x - la.x, z - la.z) < RISCA_A_CADA_M)) return;
    lida.set(pata, { x, z, sem: 0 });
    const em = lugar(x, z);
    if (em) marcas.deslizar(casco, kg, pata, em.qual, forca, em.onde);
    else marcas.soltar(pata);
  }

  function largarTodas(): void {
    for (const pata of lida.keys()) marcas.soltar(pata);
    lida.clear();
  }
  /** A laje que mudou leva as marcas de lá. */
  function lajeNova(): void {
    const { chao } = jogo;
    marcas.peneirar(({ x, z, y }) => !chao.dentro(x, z) || Math.abs(piso(x, z) - y) < CHAO_MUDOU_M + LAMA_ALTA_M);
  }

  return {
    // As marcas ficam em metros de mundo, na altura do chão em que nasceram.
    mudou: { janela: 'relê a cada uso', salto: largarTodas, relevo: ({ selo }) => marcas.peneirar(({ x, z, longo }) => Math.hypot(x - selo.x, z - selo.z) > selo.raio + longo / 2), queimada: 'relê a cada uso', copas: 'não o afeta', lajes: lajeNova },
    aquecer(): void {
      desenho ??= new CascosView(jogo.palco, marcas.max, jogo.cena.nuvens);
    },
    deslizar(d: Deslize): void { deslizes.push(d); },
    passo({ dt, calendario }: Quadro, { corpo, ponto, pousos }: VistaDela): void {
      const { casco } = jogo.criatura.medidas();
      if (casco !== dono) largarTodas();
      dono = casco;
      for (const d of deslizes) riscar(d);
      for (const [pata, la] of lida) if ((la.sem += dt) > SOLTA_S) { lida.delete(pata); marcas.soltar(pata); }
      deslizes = [];
      if (pousos.length && !lida.size && casco) {
        const jeito = corpo.forca.postura()?.qual === 'empurra' ? 'empurra' : corpo.correndo() || (corpo.peso?.freia ?? 0) > FREANDO ? 'corre' : 'anda';
        // O pouso conta do passo já dado; a pata se vê onde o corpo é desenhado, um pouco atrás.
        const atrasX = (ponto.x - corpo.pos.x) / PX, atrasZ = (ponto.y - corpo.pos.y) / PX;
        for (const { x, z, rumo } of pousos) pisar(x + atrasX, z + atrasZ, rumo, jeito);
      }
      marcas.passo(calendario, jogo.clima.chuva, submersa);
      desenho?.ver(marcas.lista, marcas.versao);
    },
    testes: { vivas: () => marcas.lista, chao: (x, z) => { const l = ler(x, z); return l && oChao(l, x, z); }, sob: (x, z) => { const l = ler(x, z); return l && sob(l, x, z); } },
  } satisfies Sistema & FaceDosCascos & Record<string, unknown>;
}
