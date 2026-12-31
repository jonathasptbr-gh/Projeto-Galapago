/**
 * O FOGO: a grade da janela (`sim/fogo`), o raio da tempestade seca, as copas que ele leva e o desenho (`fogo_view`). A grade
 * é só daqui: os outros perguntam e pedem em metros de mundo.
 */
import fogoJson from '../../../dados/fogo.json';
import { DESLOCAMENTOS } from '../aquecer_troca';
import { criarFogoView } from '../fogo_view';
import { type AmbienteFogo, type Fogo, AMBIENTE_NEUTRO, crescimentoDaEstacao, securaDoTempo } from '../sim/fogo';
import { CopasDoFogo, abrigoDePlantasDePe, aplicarSeloAoFogo, fogoDaJanela, juncoDePe, plantaQueimada, raioDaTempestade } from '../sim/fogo_janela';
import type { CopaParticula } from '../sim/mapa/estatico_janela';
import type { MapaGerado } from '../sim/mapa/janela';
import { Rng } from '../sim/rng';
import { fogoMaisPerto } from '../sim/som';
import type { FaceDoFogo, FatosDoCorpo, Jogo, Preparo, Quadro, Sistema, Tela } from './tipos';

/** O ensaio reacende o fogo em volta dela quando sobram menos células queimando que isto. */
const FOGO_DO_ENSAIO = 24;

/** A grade de um mapa em preparo, com quantos selos ela já viu e o que a refaz se vier outro. */
interface Pronta extends Omit<Preparo, 'mapa' | 'estatico'> {
  readonly serra: Uint8Array | undefined;
  readonly selos: number;
  readonly fogo: Fogo;
}

export function criarFogo(jogo: Pick<Jogo, 'palco' | 'cena' | 'janela' | 'mudancas' | 'clima' | 'tempo' | 'vento' | 'camera' | 'chao' | 'criatura' | 'fauna' | 'avisar'>) {
  let grade: Fogo | null = null;
  const prontas = new WeakMap<MapaGerado, Pronta>();
  /** Segue a chuva de agora e seca com os dias de jogo. */
  let chuvaRecente = 0;
  const sorte = new Rng(0x5eed1234);
  const copas = new CopasDoFogo<CopaParticula>();
  const vista = criarFogoView(jogo.palco);
  let ouvindo = false;

  const daqui = (): Fogo => {
    if (!grade) throw new Error('o fogo foi lido antes de haver janela');
    return grade;
  };
  const celula = (x: number, z: number): { x: number; y: number } => {
    const [ox, oz] = daqui().origem;
    return { x: Math.floor(x - ox), y: Math.floor(z - oz) };
  };
  const montar = (mapa: MapaGerado, { vegetacao, serra }: Pick<Pronta, 'vegetacao' | 'serra'>, comSelos = true): Fogo =>
    fogoDaJanela(mapa, vegetacao, comSelos ? jogo.mudancas.edicoes : [], fogoJson, serra);

  /** Os dias de rebrota deste quadro (0 com o tempo voltando). */
  function avancarChuva(calendario: number): number {
    const dias = calendario / 86400;
    chuvaRecente = Math.max(jogo.clima.chuva, chuvaRecente * Math.exp(-dias));
    return jogo.tempo.velocidade < 0 ? 0 : dias;
  }
  /** Clima, estação, vento por célula e rebrota. */
  function ambiente(calendario: number): AmbienteFogo {
    const dias = avancarChuva(calendario), { estacao, diaDaEstacao, diasDaEstacao } = jogo.tempo.estado(), { superficie } = jogo.janela, [ox, oz] = daqui().origem;
    return {
      vento: { x: 0, y: 0 },
      chuva: jogo.clima.chuva,
      neve: jogo.clima.agora?.neve ?? 0,
      neveEm: (x, z) => superficie.neveEm(ox + x + 0.5, oz + z + 0.5),
      secura: securaDoTempo(estacao, diasDaEstacao > 0 ? diaDaEstacao / diasDaEstacao : 0.5, chuvaRecente, fogoJson),
      crescimento: crescimentoDaEstacao(estacao, fogoJson),
      dias,
      ventoEm: (x, z) => jogo.vento.em(ox + x + 0.5, oz + z + 0.5),
    };
  }
  const acender = (x: number, z: number, amb = ambiente(0)): void => void daqui().acender(celula(x, z), amb, jogo.janela.agua);

  return {
    mudou: {
      /** A parte comum passa com o fogo aceso e a queimada. */
      janela: () => {
        const { mapa } = jogo.janela, pronta = prontas.get(mapa), antes = daqui();
        grade = pronta?.selos === jogo.mudancas.edicoes.length ? pronta.fogo : montar(mapa, { vegetacao: pronta?.vegetacao ?? jogo.cena.vegetacao, serra: pronta?.serra });
        grade.copiarSobreposicaoDe(antes, grade.origem[0] - antes.origem[0], grade.origem[1] - antes.origem[1]);
      },
      salto: 'não o afeta', relevo: ({ selo }) => void aplicarSeloAoFogo(daqui(), selo, jogo.mudancas.edicoes),
      // É ele quem avisa a queimada, e as copas passam por `copasDePe` antes do aviso.
      queimada: 'não o afeta', copas: 'não o afeta', lajes: 'não o afeta',
    },
    preparar({ mapa, vegetacao, estatico }: Preparo): void {
      const de = { vegetacao, serra: estatico?.serra }, fogo = montar(mapa, de);
      prontas.set(mapa, { ...de, selos: jogo.mudancas.edicoes.length, fogo });
      if (grade) return;
      grade = fogo;
      // A primeira, atrás da tela de carga: a herança roda sobre cópias, e a primeira troca do jogo não paga o código frio.
      for (const [dx, dz] of DESLOCAMENTOS) montar({ ...mapa, origem: [mapa.origem[0] + dx, mapa.origem[1] + dz] }, de, false).copiarSobreposicaoDe(fogo, dx, dz);
    },
    tela({ modo }: Tela): void {
      vista.facetada(modo === 'artistico');
    },
    aquecer(): void {
      if (ouvindo) return;
      ouvindo = true;
      // O chunk refeito ou novo entra com a flora inteira: a queima chega a ela no mesmo quadro.
      jogo.cena.grupoChunks.addEventListener('childadded', () => vista.floraMudou());
    },

    /** O tiro é de fogo: acende onde bate, e espanta e queima os bichos dali. */
    impactos({ impactos }: FatosDoCorpo): void {
      for (const { x, z } of impactos) {
        acender(x, z);
        jogo.fauna.abalar('fogo', x, z);
      }
    },
    passo({ dt, tempo, calendario }: Quadro): void {
      const fogo = daqui(), { agua } = jogo.janela, clima = jogo.clima.agora;
      const raio = raioDaTempestade(sorte, clima?.tipo ?? '', clima?.chuva ?? 0, dt, fogo.largura, fogo.altura);
      if (!raio && fogo.nAtivos === 0) {
        // Apagado, o passo não lê o ambiente: só a chuva recente anda.
        avancarChuva(calendario);
        fogo.passo(dt, AMBIENTE_NEUTRO, agua);
      } else {
        const amb = ambiente(calendario);
        if (raio) fogo.acender(raio, amb, agua);
        fogo.passo(dt, amb, agua);
      }
      vista.atualizar(fogo, tempo, dt, jogo.camera.rig.focus, jogo.chao.visivel);
    },
    /** As copas que sobram, se alguma queimou ou voltou; senão `null`. */
    copas({ dt }: Quadro): readonly CopaParticula[] | null {
      const comCopa = copas.conferir(dt, daqui());
      if (comCopa) jogo.avisar.queimada({ comCopa });
      return comCopa;
    },

    get grade() { return daqui(); },
    queimando: (x: number, z: number) => daqui().estado(celula(x, z)) === 'queimando',
    maisPerto(x: number, z: number, raio: number) {
      const f = daqui();
      return f.nAtivos > 0 ? fogoMaisPerto(f.origem, f.largura, f.calor, f.ativos(), x, z, raio) : null;
    },
    dePe: (p) => !plantaQueimada(daqui(), p),
    abrigo: (plantas, x, z) => abrigoDePlantasDePe(plantas, daqui(), x, z),
    juncoDePe: (pe) => juncoDePe(pe, daqui()) !== null,
    copasDePe(todas: readonly CopaParticula[], cortou: boolean) {
      const comCopa = copas.definir(todas, daqui(), cortou);
      return { comCopa, refazerChao: copas.refazerChao };
    },
    copasPerdidas: (janelas: number) => copas.soltar(janelas),

    testes: {
      grade: daqui,
      manterAceso(): void {
        if (daqui().queimando() >= FOGO_DO_ENSAIO) return;
        const { x, z } = jogo.chao.cena(jogo.criatura.corpo.pos), amb = ambiente(0);
        for (let k = 0; k < 24; k++) {
          // Em espiral, de 2 a 9 m: na tela em pé e deitada, sem queimar o chão dela.
          const a = k * 2.4, r = 2 + (7 * k) / 23;
          acender(x + Math.cos(a) * r, z + Math.sin(a) * r, amb);
        }
      },
    },
  } satisfies Sistema & FaceDoFogo & Record<string, unknown>;
}
