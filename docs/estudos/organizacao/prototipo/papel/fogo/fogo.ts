/** O FOGO no formato da proposta: estado, cola e adaptadores que hoje estão soltos no main.ts. */
import { type AmbienteFogo, type Fogo, AMBIENTE_NEUTRO, crescimentoDaEstacao, securaDoTempo } from '@web/sim/fogo';
import {
  CopasDoFogo, abrigoDePlantasDePe, aplicarSeloAoFogo, fogoDaJanela, juncoDePe, plantaQueimada, raioDaTempestade,
} from '@web/sim/fogo_janela';
import { fogoMaisPerto } from '@web/sim/som';
import { criarFogoView } from '@web/fogo_view';
import { Rng } from '@web/sim/rng';
import type { MapaGerado } from '@web/sim/mapa/janela';
import type { PlantaChao } from '@web/sim/mapa/mancha_contato';
import type { CopaParticula } from '@web/sim/mapa/estatico_janela';
import { TAMANHO_CHUNK } from '@web/sim/mapa/campo';
import fogoJson from '@dados/fogo.json';
import type { Jogo, JanelaViva, Quadro, Sistema } from './tipos';

type Celula = { x: number; y: number };
type Le = Pick<Jogo, 'cenaThree' | 'janela' | 'clima' | 'tempo' | 'vento' | 'camera' | 'chao' | 'superficieDona' | 'particulas' | 'fatos'>;

/** O tipo público do sistema: o que os outros podem ler e pedir. */
export interface SistemaFogo extends Sistema {
  passo(q: Quadro): void;
  desenho(q: Quadro): void;
  copas(q: Quadro): void;
  impactos(q: Quadro): void;
  acender(c: Celula): void;
  queimando(x: number, z: number): boolean;
  quantas(): number;
  abrigo(plantas: readonly PlantaChao[], x: number, z: number): number;
  juncoDePe<P extends { x: number; z: number }>(p: P | null): P | null;
  dePe(p: PlantaChao): boolean;
  maisPerto(x: number, z: number, raio: number): ReturnType<typeof fogoMaisPerto>;
  /** Porta do e2e `sombra_teto` (anda a grade por fora do laço). */
  readonly grade: Fogo;
}

const DESLOCAMENTOS = [[TAMANHO_CHUNK, 0], [0, TAMANHO_CHUNK], [-TAMANHO_CHUNK, -TAMANHO_CHUNK]] as const;

export function criarFogo(jogo: Le, serraDoBoot: Uint8Array | undefined): SistemaFogo {
  const serraDoMapa = new WeakMap<MapaGerado, Uint8Array>();
  const prontas = new WeakMap<MapaGerado, { selos: number; grade: Fogo }>();
  const montar = (j: Pick<JanelaViva, 'mapa' | 'vegetacao' | 'edicoes'>, serra = serraDoMapa.get(j.mapa)): Fogo =>
    fogoDaJanela(j.mapa, j.vegetacao, j.edicoes, fogoJson, serra);
  if (serraDoBoot) serraDoMapa.set(jogo.janela.mapa, serraDoBoot);

  let grade = montar(jogo.janela);
  let vista: ReturnType<typeof criarFogoView> | null = null;
  let chuvaRecente = 0;
  const rngRaio = new Rng(0x5eed1234);
  const copasDoFogo = new CopasDoFogo<CopaParticula>();
  const altura = (x: number, z: number): number => jogo.chao.altura(x, z);

  function avancarChuva(sim: number): number {
    const dias = jogo.tempo ? jogo.tempo.segundosDeJogo(sim) / 86400 : 0;
    chuvaRecente = Math.max(jogo.clima.agora?.chuva ?? 0, chuvaRecente * Math.exp(-dias));
    return jogo.tempo && jogo.tempo.velocidade < 0 ? 0 : dias;
  }
  function ambiente(sim: number): AmbienteFogo {
    const et = jogo.tempo?.estado(), clima = jogo.clima.agora;
    const dias = avancarChuva(sim);
    const estacao = et?.estacao ?? 1;
    const fracao = et && et.diasDaEstacao > 0 ? et.diaDaEstacao / et.diasDaEstacao : 0.5;
    const v = jogo.vento, f = grade, s = jogo.janela.superficie;
    return {
      vento: { x: 0, y: 0 },
      chuva: clima?.chuva ?? 0,
      neve: clima?.neve ?? 0,
      neveEm: (x, z) => s.neveEm(f.origem[0] + x + 0.5, f.origem[1] + z + 0.5),
      secura: securaDoTempo(estacao, fracao, chuvaRecente, fogoJson),
      crescimento: crescimentoDaEstacao(estacao, fogoJson),
      dias,
      ventoEm: v ? (x, z) => v.vetor({ x: f.origem[0] + x + 0.5, y: f.origem[1] + z + 0.5 }) : undefined,
    };
  }
  const acender = (c: Celula): void => { grade.acender(c, ambiente(0), jogo.janela.agua); };
  const entregarCopas = (lista: readonly CopaParticula[], chao: boolean): void => {
    jogo.particulas?.definirCopas(lista);
    if (chao) jogo.superficieDona.definirCopas(lista);
  };

  return {
    nome: 'fogo',
    // --- ganchos ---
    aquecer: () => {
      const j = jogo.janela;
      for (const [dx, dz] of DESLOCAMENTOS) {
        const mapa: MapaGerado = { ...j.mapa, origem: [j.mapa.origem[0] + dx, j.mapa.origem[1] + dz] };
        montar({ mapa, vegetacao: j.vegetacao, edicoes: [] }, serraDoMapa.get(j.mapa)).copiarSobreposicaoDe(grade, dx, dz);
      }
    },
    cena: ({ grupoChunks }) => {
      const v = (vista = criarFogoView(jogo.cenaThree));
      grupoChunks.addEventListener('childadded', () => v.floraMudou());
    },
    rebase: 'a grade guarda a própria origem, em célula de mundo',
    preparar: ({ mapa, vegetacao, estatico }) => {
      if (estatico?.serra) serraDoMapa.set(mapa, estatico.serra);
      const edicoes = jogo.janela.edicoes;
      prontas.set(mapa, { selos: edicoes.length, grade: montar({ mapa, vegetacao, edicoes }, estatico?.serra) });
    },
    troca: ({ agora }) => {
      // `agora.mapa` já é o novo e `grade` ainda a velha: o estado misto de hoje vira dois nomes.
      const p = prontas.get(agora.mapa);
      const nova = p && p.selos === agora.edicoes.length ? p.grade : montar(agora);
      nova.copiarSobreposicaoDe(grade, nova.origem[0] - grade.origem[0], nova.origem[1] - grade.origem[1]);
      grade = nova;
    },
    mudou: (m) => {
      if (m.que === 'relevo') aplicarSeloAoFogo(grade, m.selo, m.edicoes);
      else if (m.que === 'relevo_fim') copasDoFogo.soltar(m.emPreparo);
      else {
        const inteiras = copasDoFogo.definir(m.todas, grade, m.cortou);
        entregarCopas(inteiras, copasDoFogo.refazerChao);
      }
    },
    tela: 'o desenho não depende do tamanho nem do modo',
    gravar: 'nada do fogo vai ao save',
    // --- momentos ---
    impactos: () => {
      for (const p of jogo.fatos.impactos) {
        acender(p.celula);
        if (p.comElemento) jogo.fatos.abalar('fogo', p.x, p.z);
      }
    },
    passo: (q) => {
      const clima = jogo.clima.agora, agua = jogo.janela.agua;
      const sortear = (): Celula | null => raioDaTempestade(rngRaio, clima?.tipo ?? '', clima?.chuva ?? 0, q.sim, grade.largura, grade.altura);
      if (grade.nAtivos === 0) {
        const raio = sortear();
        if (!raio) {
          avancarChuva(q.sim);
          grade.passo(q.sim, AMBIENTE_NEUTRO, agua);
          return;
        }
        const amb = ambiente(q.sim);
        grade.acender(raio, amb, agua);
        grade.passo(q.sim, amb, agua);
        return;
      }
      const amb = ambiente(q.sim), raio = sortear();
      if (raio) grade.acender(raio, amb, agua);
      grade.passo(q.sim, amb, agua);
    },
    desenho: (q) => vista?.atualizar(grade, q.tempo, q.dt, jogo.camera.foco, altura),
    copas: (q) => {
      const c = copasDoFogo.conferir(q.dt, grade);
      if (c) entregarCopas(c, true);
    },
    // --- pedidos e consultas ---
    acender,
    queimando: (x, z) => grade.estado({ x: Math.floor(x - grade.origem[0]), y: Math.floor(z - grade.origem[1]) }) === 'queimando',
    quantas: () => grade.queimando(),
    abrigo: (plantas, x, z) => abrigoDePlantasDePe(plantas, grade, x, z),
    juncoDePe: (p) => juncoDePe(p, grade),
    dePe: (p) => !plantaQueimada(grade, p),
    maisPerto: (x, z, raio) => (grade.nAtivos > 0 ? fogoMaisPerto(grade.origem, grade.largura, grade.calor, grade.ativos(), x, z, raio) : null),
    get grade() { return grade; },
  };
}
