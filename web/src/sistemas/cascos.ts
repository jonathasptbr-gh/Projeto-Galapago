/** OS CASCOS NO CHÃO: o pesado (`casco`, em corpos.json), correndo ou empurrando, deixa um buraco em cada pisada (`sim/cascos`). Cada um nasce onde a pata da marcha pousou. */
import { CascosView } from '../cascos_view';
import { criarChaoVisto } from '../chao_visto';
import { VOLUME } from '../pegadas_lama';
import { misturarRgb } from '../sim/cor';
import { coresDoChao, type LugarDoChao } from '../sim/cor_do_chao';
import { Cascos, chaoDoCasco, type SobOCasco } from '../sim/cascos';
import { pedraSoltaEm } from '../sim/mapa/chao_pedras';
import type { FaceDosCascos, Jogo, Quadro, Sistema, VistaDela } from './tipos';

/** A inclinação do chão se lê entre pontos a isto (m) do meio da pata. */
const EM_VOLTA_M = 0.18;
/** Se ali o chão já está a mais que isto (m) do meio, é a quina de uma pedra: o casco não crava. */
const QUINA_M = 0.16;
/** Com tanta neve (0 a 1) ou tanta água (m) por cima, a pata não chega ao chão. */
const SOB_NEVE = 0.25, SOB_AGUA_M = 0.04;
/** Largada a corrida, a freada ainda crava os cascos acima disto (0 a 1). */
const FREANDO = 0.3;
const LAMA_ALTA_M = (VOLUME as { lama_altura?: number }).lama_altura ?? 0;

export function criarCascos(jogo: Pick<Jogo, 'chao' | 'janela' | 'cena' | 'corte' | 'fogo' | 'tempo' | 'criatura' | 'clima' | 'palco'>) {
  const marcas = new Cascos(), { ler, capimDeAgora } = criarChaoVisto(jogo);
  let desenho: CascosView | null = null, pisou = 0;

  const sob = (l: LugarDoChao, x: number, z: number): SobOCasco => ({ lama: l.lama, laje: l.laje, rocha: l.rocha, solta: l.laje ? 0 : pedraSoltaEm(x, z, jogo.janela.mapa.semente, jogo.chao.leito), areia: l.areia, capim: l.capim });
  const oChao = (l: LugarDoChao, x: number, z: number) => chaoDoCasco(sob(l, x, z));

  function pisar(x: number, z: number, rumo: number, empurra: boolean): void {
    const { chao } = jogo, { casco, kg = 0 } = jogo.criatura.medidas();
    if (!casco) return;
    if (chao.apoioAlto(x, z) !== null || chao.fundura(x, z) > SOB_AGUA_M) return;
    const alto = chao.comLaje, e = EM_VOLTA_M;
    // Nem encostando numa pedra.
    for (const [dx, dz] of [[-e, 0], [e, 0], [0, -e], [0, e]]) { const v = ler(x + dx, z + dz); if (v && !oChao(v, x + dx, z + dz)) return; }
    const l = ler(x, z), qual = l && oChao(l, x, z);
    if (!l || !qual || l.neve > SOB_NEVE) return;
    const y = alto(x, z), meio = [alto(x - e, z), alto(x + e, z), alto(x, z - e), alto(x, z + e)];
    if (meio.some((v) => Math.abs(v - y) > QUINA_M)) return;
    // A terra que se abre é a de baixo do capim.
    const duas = coresDoChao({ ...l, capim: false }, capimDeAgora());
    marcas.marcar(casco, kg, qual, empurra, {
      x, z, rumo, y: y + LAMA_ALTA_M * l.lama, sobe: [(meio[1] - meio[0]) / (2 * e), (meio[3] - meio[2]) / (2 * e)], cor: misturarRgb(duas[0], duas[1], 0.5),
    });
  }

  return {
    // As marcas ficam em metros de mundo; o chão que mudou embaixo delas as leva só quando é refeito inteiro.
    mudou: { janela: 'relê a cada uso', salto: 'relê a cada uso', relevo: 'relê a cada uso', queimada: 'relê a cada uso', copas: 'não o afeta', lajes: 'relê a cada uso' },
    aquecer(): void {
      desenho ??= new CascosView(jogo.palco, marcas.max, jogo.cena.nuvens);
    },
    passo({ calendario }: Quadro, { corpo, pousos }: VistaDela): void {
      if (pousos.length && jogo.criatura.medidas().casco) {
        const empurra = corpo.forca.postura()?.qual === 'empurra';
        if (empurra || (corpo.emDeslocamento() && corpo.correndo()) || (corpo.peso?.freia ?? 0) > FREANDO) for (const p of pousos) pisar(p.x, p.z, p.rumo, empurra);
      }
      marcas.passo(calendario, jogo.clima.chuva);
      desenho?.ver(marcas.lista, marcas.versao);
      if (marcas.versao !== pisou) {
        pisou = marcas.versao;
        jogo.cena.grama.pisar(marcas.lista.map((m) => ({ id: m.id, x: m.x, z: m.z, rumo: m.rumo, longo: m.longo / 2, largo: m.largo / 2, forca: m.forca })));
      }
    },
    testes: { vivas: () => marcas.lista, chao: (x, z) => { const l = ler(x, z); return l && !l.agua ? oChao(l, x, z) : null; }, sob: (x, z) => { const l = ler(x, z); return l && sob(l, x, z); } },
  } satisfies Sistema & FaceDosCascos & Record<string, unknown>;
}
