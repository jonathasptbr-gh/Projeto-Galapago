/** O FOGO na v2: a cola que hoje está solta no main.ts. A grade mora na janela, e só este arquivo a muda. */
import { type AmbienteFogo, type Fogo, AMBIENTE_NEUTRO, crescimentoDaEstacao, securaDoTempo } from '@web/sim/fogo';
import {
  CopasDoFogo, abrigoDePlantasDePe, aplicarSeloAoFogo, fogoDaJanela, juncoDePe, plantaQueimada, raioDaTempestade,
} from '@web/sim/fogo_janela';
import { fogoMaisPerto } from '@web/sim/som';
import { type FogoView, criarFogoView } from '@web/fogo_view';
import { Rng } from '@web/sim/rng';
import type { MapaGerado } from '@web/sim/mapa/janela';
import type { CopaParticula, EstaticoJanela } from '@web/sim/mapa/estatico_janela';
import type { VegetacaoMapa } from '@web/sim/mapa/vegetacao';
import type { EdicaoRelevo } from '@web/sim/mapa/edicao_relevo';
import { TAMANHO_CHUNK } from '@web/sim/mapa/campo';
import fogoJson from '@dados/fogo.json';
import type { FaceDoFogo, Impacto, Jogo, Quadro, Sistema } from '../tipos';

type Le = Pick<Jogo, 'palco' | 'cena' | 'janela' | 'mudancas' | 'clima' | 'tempo' | 'vento' | 'camera' | 'chao' | 'fauna' | 'avisar'>;
type Celula = { x: number; y: number };

const DESLOCAMENTOS = [[TAMANHO_CHUNK, 0], [0, TAMANHO_CHUNK], [-TAMANHO_CHUNK, -TAMANHO_CHUNK]] as const;

export function criarFogo(jogo: Le) {
  const s = { chuvaRecente: 0, emPreparo: 0, trocaQuente: false };
  const pedidos: { x: number; z: number }[] = [];
  const rngRaio = new Rng(0x5eed1234);
  const copasDoFogo = new CopasDoFogo<CopaParticula>();
  let vista: FogoView | null = null;

  const montar = (mapa: MapaGerado, vegetacao: VegetacaoMapa, edicoes: readonly EdicaoRelevo[], estatico: EstaticoJanela | undefined): Fogo =>
    fogoDaJanela(mapa, vegetacao, edicoes, fogoJson, estatico?.serra);
  const altura = (x: number, z: number): number => jogo.chao.visivel(x, z);
  const celulaDe = (x: number, z: number): Celula => {
    const [ox, oz] = jogo.janela.fogo.origem;
    return { x: Math.floor(x - ox), y: Math.floor(z - oz) };
  };

  /** Devolve os dias de rebrota: 0 com o tempo voltando. */
  function avancarChuva(calendario: number): number {
    const dias = calendario / 86400;
    s.chuvaRecente = Math.max(jogo.clima.chuva, s.chuvaRecente * Math.exp(-dias));
    return jogo.tempo.velocidade < 0 ? 0 : dias;
  }
  function ambiente(calendario: number): AmbienteFogo {
    const et = jogo.tempo.estado(), clima = jogo.clima.agora, dias = avancarChuva(calendario);
    const fracao = et.diasDaEstacao > 0 ? et.diaDaEstacao / et.diasDaEstacao : 0.5;
    const v = jogo.vento, { fogo: f, superficie } = jogo.janela;
    return {
      vento: { x: 0, y: 0 },
      chuva: clima?.chuva ?? 0,
      neve: clima?.neve ?? 0,
      neveEm: (x, z) => superficie.neveEm(f.origem[0] + x + 0.5, f.origem[1] + z + 0.5),
      secura: securaDoTempo(et.estacao, fracao, s.chuvaRecente, fogoJson),
      crescimento: crescimentoDaEstacao(et.estacao, fogoJson),
      dias,
      ventoEm: (x, z) => v.vetor({ x: f.origem[0] + x + 0.5, y: f.origem[1] + z + 0.5 }),
    };
  }
  function acenderJa(x: number, z: number): void {
    jogo.janela.fogo.acender(celulaDe(x, z), ambiente(0), jogo.janela.agua);
  }

  return {
    mudou: {
      janela: ({ antes, agora }) => {
        const a = antes.fogo, n = agora.fogo;
        n.copiarSobreposicaoDe(a, n.origem[0] - a.origem[0], n.origem[1] - a.origem[1]);
      },
      salto: 'relê a cada uso',
      relevo: ({ selo, emPreparo }) => {
        aplicarSeloAoFogo(jogo.janela.fogo, selo, jogo.mudancas.edicoes);
        for (const em of emPreparo) em.fogo = null; // refeita com todos os selos, como `extrasValidos` faz hoje
        copasDoFogo.soltar((s.emPreparo = emPreparo.length));
      },
      queimada: 'não o afeta', // é ele quem avisa
      copas: ({ todas, peloRelevo }) => {
        const comCopa = copasDoFogo.definir(todas, jogo.janela.fogo, peloRelevo);
        const refazerChao = copasDoFogo.refazerChao;
        if (peloRelevo) copasDoFogo.soltar(s.emPreparo); // hoje `soltar` vem depois das copas do mesmo selo (main 3026)
        jogo.avisar.queimada({ comCopa, refazerChao });
      },
      lajes: 'não o afeta',
    },
    preparar(em) {
      em.fogo ??= montar(em.mapa, em.vegetacao, jogo.mudancas.edicoes, em.estatico);
      if (s.trocaQuente) return;
      s.trocaQuente = true; // a primeira janela, atrás da tela de carga: `aquecer` não vê a vegetação nem o estático
      for (const [dx, dz] of DESLOCAMENTOS) {
        const mapa: MapaGerado = { ...em.mapa, origem: [em.mapa.origem[0] + dx, em.mapa.origem[1] + dz] };
        montar(mapa, em.vegetacao, [], em.estatico).copiarSobreposicaoDe(em.fogo, dx, dz);
      }
    },
    aquecer() {
      if (vista) return; // também roda por chunk e por MODO
      const v = (vista = criarFogoView(jogo.palco));
      jogo.cena.grupoChunks.addEventListener('childadded', () => v.floraMudou());
    },

    // --- momentos, na ordem do quadro ---
    impactos(lista: readonly Impacto[]): void {
      for (const p of lista) {
        acenderJa(p.x, p.z);
        if (p.comElemento) jogo.fauna.abalar('fogo', p.x, p.z);
      }
    },
    passo(q: Quadro): void {
      for (const p of pedidos) acenderJa(p.x, p.z);
      pedidos.length = 0;
      const { fogo, agua } = jogo.janela, clima = jogo.clima.agora, apagado = fogo.nAtivos === 0;
      const raio = raioDaTempestade(rngRaio, clima?.tipo ?? '', clima?.chuva ?? 0, q.dt, fogo.largura, fogo.altura);
      if (apagado && !raio) {
        avancarChuva(q.calendario);
        fogo.passo(q.dt, AMBIENTE_NEUTRO, agua);
        return;
      }
      const amb = ambiente(q.calendario);
      if (raio) fogo.acender(raio, amb, agua);
      fogo.passo(q.dt, amb, agua);
    },
    desenho(q: Quadro): void {
      vista?.atualizar(jogo.janela.fogo, q.tempo, q.dt, jogo.camera.focus, altura);
    },
    copas(q: Quadro): void {
      const comCopa = copasDoFogo.conferir(q.dt, jogo.janela.fogo);
      if (comCopa) jogo.avisar.queimada({ comCopa, refazerChao: true });
    },

    // --- perguntas e pedidos ---
    queimando: (x, z) => jogo.janela.fogo.estado(celulaDe(x, z)) === 'queimando',
    quantas: () => jogo.janela.fogo.queimando(),
    abrigo: (plantas, x, z) => abrigoDePlantasDePe(plantas, jogo.janela.fogo, x, z),
    juncoDePe: (p) => juncoDePe(p, jogo.janela.fogo),
    dePe: (p) => !plantaQueimada(jogo.janela.fogo, p),
    maisPerto: (x, z, raio) => {
      const f = jogo.janela.fogo;
      return f.nAtivos > 0 ? fogoMaisPerto(f.origem, f.largura, f.calor, f.ativos(), x, z, raio) : null;
    },
    acender: (x, z) => { pedidos.push({ x, z }); },
  } satisfies Sistema & FaceDoFogo & Record<string, unknown>;
}
