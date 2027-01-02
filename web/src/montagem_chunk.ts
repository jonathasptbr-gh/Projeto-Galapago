/**
 * UM CHUNK DA CENA (16×16 células), montado em jobs e solto em etapas.
 *
 * Dono de tudo o que um chunk põe no mundo — terreno, casca, lâmina, flora,
 * sombra das moitas e grama — e das obras a meio de cada parte. Cada parte fica
 * junta aqui dentro: o estado, os jobs que a criam e o que a solta. O que for
 * criado num job e não morrer com o chunk vaza da GPU a cada troca de janela:
 * parte nova traz o `soltar` dela ao lado.
 *
 * A ordem dos jobs é a de `NOMES_JOBS` (`registro_desempenho`), a lista única:
 * cada um lê o que o anterior deixou. O nome é a chave; o número só existe para
 * o registro. O que veio do Worker, e se ainda vale, é do `dados_chunk`.
 *
 * Quem guarda, troca e despeja o chunk é o `cache_chunks`; em que quadro cada
 * job roda, o `passo_chunks`, a janela (`mundo_chunks`) e o `chunks_refeitos`.
 */

import * as THREE from 'three';
import superficieJson from '../../dados/superficie.json';
import { copiarFundoAgua } from './agua_relevo_view';
import type { Chao } from './chao_view';
import type { EstiloChao } from './estilo';
import {
  entradaFloraDoChunk,
  vegetacaoEmVolta,
  type CenaFlora,
  type ResumoFlora,
  type SistemaFlora,
} from './flora_detalhada';
import type { MalhasGrama, SistemaGrama } from './grama_view';
import { malhaSombraMoitas } from './mancha_contato_view';
import type { FundoVivoNaCena } from './fundo_vivo_view';
import { fecharRamo } from './matrizes_fixas';
import type { NuvensUniforms } from './nuvens';
import { adiantarRamo } from './percurso_cena';
import { adiantarCaixa, recortarPelaCaixa } from './recorte_chunks';
import { adiantarRecorteFlora } from './recorte_flora';
import { adiantarRecorteGrama } from './recorte_grama';
import { NOMES_JOBS } from './registro_desempenho';
import { criarRelevo, type Relevo } from './relevo_view';
import { pintarRochas } from './rocha_montanha_view';
import type { ObstaculoAgua } from './sim/agua_fluidez';
import { andar, type AosPoucos } from './sim/aos_poucos';
import type { FormaCaida } from './sim/caidas';
import type { ColisorMundo } from './sim/contato';
import type { CaidaDoPlano } from './sim/corte';
import type { PedraDoPlano } from './sim/pedra_solta';
import { TAMANHO_CHUNK, chaveChunk } from './sim/mapa/campo';
import { criarPacoteDoChunk, type DadosAoNascer, type DadosDoChunk, type FonteChunk } from './sim/mapa/dados_chunk';
import type { EdicaoRelevo } from './sim/mapa/edicao_relevo';
import { receberFormas } from './sim/mapa/formacoes_montanha';
import { fundoVivoDoChunk } from './sim/mapa/fundo_vivo';
import { gramaDosChunksAosPoucos } from './sim/mapa/grama_chunk';
import type { MapaGerado } from './sim/mapa/janela';
import type { PlantaChao } from './sim/mapa/mancha_contato';
import { pesoSoltoDoChunk, regiaoDoChunk, relevoDoChunkComRegiao } from './sim/mapa/margem_chunk';
import { DENSIDADE_ARVORES_JOGO, DENSIDADE_SUB_BOSQUE_JOGO, floraDoChunkAosPoucos, type FloraChunk } from './sim/mapa/preparo';
import type { MemoChunks } from './sim/mapa/regiao';
import type { ChunkRelevo } from './sim/mapa/relevo_chunk';
import type { GramaChunk } from './sim/mapa/repartir_grama';
import { quedasDoChunk } from './sim/mapa/traco_queda';
import { adiantarMedida } from './sombra_altura';
import { chaveDoBloco } from './sombra_blocos';
import { podeFazerSombra } from './sombra_chao';
import { marcarEsmaecivel } from './sombra_esmaecer';
import { subidaCheia, subirDaFila } from './subida_adiantada';
import {
  geometriaAguaInterior,
  geometriaDaLamina,
  malhaTerrenoRelevo,
  margemDoChunk,
  semearMargemDoChunk,
  terrenoAosPoucos,
  tetoDoChunk,
  vivaDoChunk,
} from './terreno_relevo_view';

type NomeDoJob = (typeof NOMES_JOBS)[number];
/** Quanto o vértice do chão, da casca de lama ou neve e da água sobe ou desce no shader, com sobra (m). */
const SOBE_NO_SHADER = 1.5;

/** Chão, casca e água de um pedaço somem da tela pela caixa dele. */
function recortarPedaco(malha: THREE.Mesh): void {
  const { geometry } = malha;
  if (!geometry.boundingBox) geometry.computeBoundingBox();
  const caixa = geometry.boundingBox!.clone();
  caixa.min.y -= SOBE_NO_SHADER;
  caixa.max.y += SOBE_NO_SHADER;
  recortarPelaCaixa(malha, caixa);
}

/** Um job da montagem; `true` = continua na chamada seguinte (DO1). */
type Job = () => boolean | void;

/** Jobs da montagem de um chunk: o progresso da janela conta por eles. */
export const JOBS_POR_CHUNK = NOMES_JOBS.length;
/** DS23: o job que manda os buffers à GPU (`subida_adiantada`). */
const JOB_SUBIDA = NOMES_JOBS.indexOf('subida');
/** B115: o job do plantio, que a cena adianta quando o Worker atrasa (`ChunkCena.plantar`). */
export const JOB_PLANTIO = NOMES_JOBS.indexOf('plantio');
/** DS23: quanto dura (ms) cada passo do job que adianta os cortes. */
const PASSO_CORTES_MS = 1;
/** DS23: e de cada passo da malha do terreno, do plantio e das malhas da grama. */
const PASSO_MALHAS_MS = 1.5;
const agoraDoPasso = (): number => performance.now();
/** A luz a pino: o declive do chão se mede uma vez e vale para qualquer sol. */
const A_PRUMO = new THREE.Vector3(0, -1, 0);

/**
 * Medidor opcional de cada job da montagem de chunk (índice em `NOMES_JOBS`, ms, chunk,
 * se tinha os dados do Worker): a simulação de corrida (`bench/corrida_cpu`)
 * o liga para achar o job que estoura o orçamento. `null` no jogo.
 */
export type MedidorJobs = (job: number, ms: number, cx: number, cz: number, comDados: boolean) => void;
let medidorJobs: MedidorJobs | null = null;
/** @soTeste o bench da corrida (`bench/corrida_cpu`) mede com ele cada job da montagem. */
export function definirMedidorJobs(m: MedidorJobs | null): void {
  medidorJobs = m;
}

/**
 * UM CHUNK DA CENA (etapa 2, 2026-12-03): terreno + casca, flora e grama
 * de 16×16 células, montado UMA vez e guardado enquanto estiver perto.
 */
export interface ChunkCena {
  readonly chave: string;
  readonly cx: number;
  readonly cz: number;
  /** Grupo do chunk: só entra na cena (`chunks`) quando a janela dele vale. */
  readonly grupo: THREE.Group;
  /** Quantas janelas (a atual e as em preparo) usam este chunk. */
  usos: number;
  readonly pronto: boolean;
  /**
   * L4: o chunk tem os dados do Worker (nasceu com o lote da grama ou os
   * recebeu em `receberDados`). Sem eles, a fila por chunk não o monta: só o
   * último recurso (`montarChunkJa`), que calcula tudo no quadro.
   */
  readonly temDados: boolean;
  /** L4: algum job já rodou (os dados não mudam mais). */
  readonly iniciado: boolean;
  /** B115: o lote da grama está feito (do Worker ou daqui). */
  readonly plantado: boolean;
  /** B115: planta a grama antes dos outros jobs, até o relógio passar de `fim`; o que o Worker mandar no meio ainda vale. Devolve `plantado`. */
  plantar(fim: number): boolean;
  /** L7: o índice do próximo job (0 até `JOBS_POR_CHUNK`). */
  readonly proximoJob: number;
  readonly medicao: {
    terrenoMs: number;
    relevoMs: number;
    floraMs: number;
    gramaMs: number;
    /** Mar do chunk (T2: o mar é por chunk, só onde há chão submerso). */
    marMs: number;
    triangulosTerreno: number;
    triangulosGrama: number;
  };
  readonly grama: MalhasGrama | null;
  readonly relevo: Relevo | null;
  readonly flora: CenaFlora | null;
  /** A5: rochas e troncos caídos da flora deste chunk que tocam a água fixa. */
  readonly obstaculosAgua: readonly ObstaculoAgua[];
  /** R7: pedras e troncos caídos deste chunk como colisores do corpo (m). */
  readonly colisoresCorpo: readonly ColisorMundo[];
  /** R6: as árvores caídas deste chunk (`sim/caidas`). */
  readonly caidas: readonly FormaCaida[];
  /** VF1e: os mesmos troncos, como o plano os põe (a árvore cortada pousa neles). */
  readonly troncos: readonly CaidaDoPlano[];
  readonly pedras: readonly PedraDoPlano[];
  /** R14: os arbustos e as moitas deste chunk (abrigo). */
  readonly abrigos: readonly PlantaChao[];
  /** Um job da montagem (terreno, flora, grama). `true` = pronto. */
  passoJob(): boolean;
  /** DS23: o próximo job é a subida, e a GPU já levou o que cabe neste quadro. */
  esperaQuadro(): boolean;
  /** Etapas do descarte, independentes e idempotentes (como as da janela). */
  passosDescarte(): Array<() => void>;
  /**
   * M-L6: dados do Worker que chegaram depois da criação (chunk refeito por
   * uma cratera). Só valem antes do primeiro job; `baseSelos` é quantos selos
   * o Worker viu.
   */
  receberDados(d: DadosDoChunk): boolean;
  /**
   * L4: um selo depois dos dados do Worker alcança o chunk e nenhum job rodou:
   * solta os dados (o chunk volta a "sem dados" e a fila pede de novo ao
   * Worker, em vez de calcular margem, lâmina e flora no quadro). Devolve se
   * soltou.
   */
  soltarDadosVelhos(): boolean;
}

/** O que todos os chunks de uma cena dividem: materiais, sistemas e leituras vivas. */
export interface PecasDaCena {
  chao: Chao;
  chaoMat: THREE.Material;
  nuvens: NuvensUniforms;
  materialRelevo: THREE.Material;
  /** A8c: o do chunk com beira d'água (lama de beira sem neve nem chuva). */
  materialRelevoBeira: THREE.Material;
  matAguaInterior: THREE.Material;
  fundoVivo: FundoVivoNaCena;
  sistemaGrama: SistemaGrama;
  sistemaFlora: SistemaFlora | null;
  estiloChao: EstiloChao;
  /** T6: os selos até agora, a lista VIVA: cada job lê a sua hora. */
  edicoes: () => readonly EdicaoRelevo[];
  /** O resumo do asset da flora (`null` sem asset), lido a cada job. */
  resumoFlora: () => ResumoFlora | null;
}

/** Cria um chunk vazio, por montar. `memo`: os chunks do mapa já gerados, que ele retém enquanto vive. */
export type CriarChunk = (cx: number, cz: number, fonte: FonteChunk, memo: MemoChunks, dados?: DadosAoNascer) => ChunkCena;

const congelarMatrizes = (raiz: THREE.Object3D): void => {
  raiz.traverse((o) => {
    if (!o.matrixAutoUpdate) return;
    o.updateMatrix();
    o.matrixAutoUpdate = false;
  });
};

/** As malhas do chunk que projetam sombra. */
const malhasComSombra = (raiz: THREE.Object3D): THREE.Mesh[] => {
  const saida: THREE.Mesh[] = [];
  raiz.traverse((o) => {
    if ((o as THREE.Mesh).isMesh && o.castShadow) saida.push(o as THREE.Mesh);
  });
  return saida;
};

/** As malhas que o desenho do chunk visita (o que está escondido sobe quando aparecer). */
const malhasVisiveis = (raiz: THREE.Object3D): THREE.Mesh[] => {
  const saida: THREE.Mesh[] = [];
  raiz.traverseVisible((o) => {
    if ((o as THREE.Mesh).isMesh) saida.push(o as THREE.Mesh);
  });
  return saida;
};

/** Quantos triângulos as malhas instanciadas de um grupo desenham. */
function triangulosDoGrupo(grupo: THREE.Object3D): number {
  let total = 0;
  grupo.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || !m.geometry?.index) return;
    // A gêmea do pré-passe (L2.2, `…:pre`) repete os triângulos do cartão.
    if (m.name.endsWith(':pre')) return;
    total += (m.geometry.index.count / 3) * ((m as THREE.InstancedMesh).count ?? 1);
  });
  return total;
}

export function criarMontagemDeChunk(p: PecasDaCena): CriarChunk {
  const { sistemaGrama, sistemaFlora } = p;

  return (cx, cz, { mapa: mapaJanela, vegetacao: vegetacaoJanela }, memo, dadosAoNascer = { temDados: false }) => {
    if (mapaJanela.montanha) {
      receberFormas(mapaJanela.semente, mapaJanela.montanha);
      pintarRochas(mapaJanela.montanha.plano.divisa);
    }
    const x0 = cx * TAMANHO_CHUNK;
    const z0 = cz * TAMANHO_CHUNK;
    const doWorker = criarPacoteDoChunk(cx, cz, mapaJanela, p.edicoes, dadosAoNascer);
    const grupoChunk = new THREE.Group();
    grupoChunk.name = `chunk:${cx},${cz}`;
    fecharRamo(grupoChunk);
    // L3.3: o bloco de sombra da flora deste chunk (`sombra_blocos`).
    grupoChunk.userData.blocoSombra = chaveDoBloco(cx, cz);
    const medicao = {
      terrenoMs: 0,
      relevoMs: 0,
      floraMs: 0,
      gramaMs: 0,
      marMs: 0,
      triangulosTerreno: 0,
      triangulosGrama: 0,
    };
    // Os dados da janela que o chunk precisa (árvores e POIs DELE) são
    // copiados agora. O mapa e a memória de chunks da janela de origem, não: os
    // jobs leem `mapaJanela` e `memo`, e o chunk os retém enquanto está no cache.
    // O recorte é o mesmo do Worker (`entradaFloraDoChunk`): árvores com
    // tronco no chunk e os POIs cuja clareira alcança a beira dele.
    const vegetacaoFlora = entradaFloraDoChunk(cx, cz, TAMANHO_CHUNK, vegetacaoJanela).vegetacao;
    const floraDaGrama = { vegetacao: vegetacaoEmVolta(cx, cz, TAMANHO_CHUNK, vegetacaoJanela), densidadeSub: DENSIDADE_SUB_BOSQUE_JOGO, densidadeArvores: DENSIDADE_ARVORES_JOGO };

    // --- terreno, casca e lâmina ----------------------------------------------
    //
    // A malha de altura do relevo contínuo (T2), com as alturas copiadas do
    // campo da janela (a mesma treliça global, então a divisa com o vizinho é
    // idêntica) e os pesos das células da regra, lidos de UMA célula de
    // vizinhança (os vizinhos são puros). Cada etapa num quadro, com os mesmos
    // selos, lidos uma vez na primeira.
    let terreno: THREE.Mesh | null = null;
    let relevo: Relevo | null = null;
    let aguaInterior: THREE.Mesh | null = null;
    let soltarFundo: (() => void) | null = null;
    let regiao: MapaGerado | null = null;
    /** Um objeto só do job do relevo à lâmina: a margem é memorizada por ele. */
    let relevoChunk: ChunkRelevo | null = null;
    let selosDoRelevo: readonly EdicaoRelevo[] = [];
    let obraTerreno: AosPoucos<THREE.BufferGeometry> | null = null;

    const jobRegiao: Job = () => {
      const t = performance.now();
      selosDoRelevo = p.edicoes();
      // A mesma chamada do Worker (`sim/mapa/margem_chunk`); a memória já
      // traz os chunks do mapa que ele gerou. L7: a região aqui e o relevo
      // sobre ela no job seguinte (as mesmas contas).
      regiao = regiaoDoChunk(cx, cz, mapaJanela, memo);
      medicao.terrenoMs += performance.now() - t;
    };
    const jobRelevo: Job = () => {
      if (!regiao) return;
      const t = performance.now();
      relevoChunk = relevoDoChunkComRegiao(cx, cz, mapaJanela, regiao, selosDoRelevo, doWorker.pesos(selosDoRelevo), doWorker.trilha, doWorker.tom);
      if (doWorker.blocos !== undefined) relevoChunk.blocos = doWorker.blocos;
      medicao.terrenoMs += performance.now() - t;
    };
    // Distância à margem da água (um `aguaComBordaEm` por vértice do halo + o
    // campo de distância): memorizada por chunk, a malha do terreno e a lâmina
    // leem esta mesma.
    const jobMargem: Job = () => {
      if (!relevoChunk) return;
      const t = performance.now();
      const agua = doWorker.decidirAgua(selosDoRelevo);
      if (agua) semearMargemDoChunk(relevoChunk, agua.margem, agua.viva, agua.teto);
      else margemDoChunk(relevoChunk);
      medicao.terrenoMs += performance.now() - t;
    };
    const jobMalha: Job = () => {
      if (!relevoChunk) return;
      const t = performance.now(), r = andar((obraTerreno ??= terrenoAosPoucos(relevoChunk)), agoraDoPasso, t + PASSO_MALHAS_MS);
      if (!r.done) {
        medicao.terrenoMs += performance.now() - t;
        return true;
      }
      obraTerreno = null;
      terreno = malhaTerrenoRelevo(relevoChunk, p.chaoMat, r.value);
      recortarPedaco(terreno);
      grupoChunk.add(terreno);
      medicao.triangulosTerreno = (terreno.geometry.index?.count ?? 0) / 3;
      medicao.terrenoMs += performance.now() - t;
    };
    /** A casca do relevo sobre a malha do terreno (neve, lama). */
    const jobCasca: Job = () => {
      if (!terreno) return;
      const tr = performance.now();
      const beira = terreno.geometry.getAttribute('beiraAgua')?.array as ArrayLike<number> | undefined;
      let temBeira = false;
      if (beira) for (let i = 0; i < beira.length && !temBeira; i++) temBeira = beira[i] > 0 && beira[i] <= 1;
      relevo = criarRelevo(terreno, p.chao.uniforms, superficieJson, p.nuvens, temBeira ? p.materialRelevoBeira : p.materialRelevo);
      recortarPedaco(relevo.mesh);
      grupoChunk.add(relevo.mesh);
      medicao.relevoMs += performance.now() - tr;
    };
    const jobLamina: Job = () => {
      if (!relevoChunk) return;
      const t = performance.now();
      // A lâmina do Worker (mesmo relevo e mesmos selos) só vira malha aqui;
      // sem ela, a conta inteira (`aguaFixaEm` e fluxo por vértice). Rio
      // interativo: o trecho em volta dos selos é desenhado pela lâmina da
      // água de grade.
      const agua = doWorker.agua;
      const geoAgua = agua
        ? agua.lamina && geometriaDaLamina(agua.lamina, margemDoChunk(relevoChunk), vivaDoChunk(relevoChunk), tetoDoChunk(relevoChunk))
        : geometriaAguaInterior(relevoChunk, pesoSoltoDoChunk(selosDoRelevo, cx, cz));
      if (geoAgua) {
        aguaInterior = new THREE.Mesh(geoAgua, p.matAguaInterior);
        aguaInterior.name = 'lago_rio';
        // Ordem fixa da lâmina: depois do opaco, antes das poças (3).
        aguaInterior.renderOrder = 2;
        // A2: a primeira lâmina do quadro copia a cena opaca (refração).
        aguaInterior.onBeforeRender = copiarFundoAgua;
        recortarPedaco(aguaInterior);
        grupoChunk.add(aguaInterior);
      }
      const fundo = agua ? agua.fundo : geoAgua && fundoVivoDoChunk(cx, cz, mapaJanela.semente, pesoSoltoDoChunk(selosDoRelevo, cx, cz));
      if (fundo) soltarFundo = p.fundoVivo.por(grupoChunk, fundo, cx, cz);
      // R48: as cachoeiras do chunk; quem as desenha é `quedas_view`, todas juntas.
      grupoChunk.userData.quedas = doWorker.quedas ?? quedasDoChunk(x0, z0, TAMANHO_CHUNK, mapaJanela.semente);
      medicao.marMs += performance.now() - t;
    };
    const soltarTerreno = (): void => {
      grupoChunk.removeFromParent();
      terreno?.geometry.dispose();
      terreno = null;
      relevo = null;
      relevoChunk = null;
      aguaInterior?.geometry.dispose();
      aguaInterior = null;
      soltarFundo?.();
      soltarFundo = null;
    };

    // --- flora ------------------------------------------------------------------
    //
    // As árvores do chunk e o sub-bosque das células dele (a região tem 1 célula
    // de margem, que o plano pula).
    let flora: CenaFlora | null = null;
    let obstaculos: ObstaculoAgua[] = [];
    let colisoresCorpo: ColisorMundo[] = [];
    let caidas: FormaCaida[] = [], troncos: readonly CaidaDoPlano[] = [], pedras: readonly PedraDoPlano[] = [];
    let abrigos: PlantaChao[] = [];
    // R14b: a sombra do sol das moitas da beira (só no passe de sombra).
    let sombraMoitas: THREE.Mesh | null = null;
    /** B115: a flora planejada aqui, sem a do Worker (a obra e o resultado), e quantos selos ela viu. */
    let obraFlora: AosPoucos<FloraChunk> | null = null;
    let floraDaqui: FloraChunk | null = null;
    let selosDaFlora = 0;

    const jobFlora: Job = () => {
      const resumo = p.resumoFlora();
      if (!sistemaFlora || !resumo || !regiao || !relevoChunk) return;
      const t = performance.now();
      const selos = p.edicoes();
      // Sem o plano do Worker, planeja aqui (B115: uma parte do plano por
      // passo, e as malhas depois).
      const dados = doWorker.flora(selos) ?? (floraDaqui && !doWorker.envelheceu(selosDaFlora) ? floraDaqui : null);
      if (!dados) {
        if (!obraFlora || doWorker.envelheceu(selosDaFlora)) {
          selosDaFlora = selos.length;
          obraFlora = floraDoChunkAosPoucos(cx, cz, mapaJanela, regiao, relevoChunk, vegetacaoFlora, floraDaGrama, resumo, [...selos], memo);
        }
        const r = andar(obraFlora, agoraDoPasso, t + PASSO_MALHAS_MS);
        if (r.done) {
          floraDaqui = r.value;
          obraFlora = null;
        }
        medicao.floraMs += performance.now() - t;
        return true;
      }
      // DO1: a árvore caída de espécie nova é feita antes, uma malha por vez.
      if (sistemaFlora.prepararMalha(dados.flora)) {
        medicao.floraMs += performance.now() - t;
        return true;
      }
      flora = sistemaFlora.montarPreparada(dados.flora);
      floraDaqui = null;
      obstaculos = dados.obstaculos;
      colisoresCorpo = dados.colisores ?? [];
      caidas = dados.caidas ?? [];
      troncos = dados.troncos ?? [];
      pedras = dados.pedras ?? [];
      abrigos = dados.abrigos ?? [];
      sombraMoitas = malhaSombraMoitas(dados.sombraMoitas);
      // AC13: a sombra da flora e das moitas da beira entra e sai aos poucos (`sombra_esmaecer`).
      marcarEsmaecivel(flora.grupo);
      grupoChunk.add(flora.grupo);
      if (sombraMoitas) {
        // As da mata que ficaram, para as etapas da GPU saberem quanto da malha é delas.
        sombraMoitas.userData.moitasMata = abrigos.filter((a) => a.mata);
        marcarEsmaecivel(sombraMoitas);
        grupoChunk.add(sombraMoitas);
      }
      medicao.floraMs += performance.now() - t;
    };
    const soltarFlora = (): void => {
      obraFlora = floraDaqui = null;
      if (!flora) return;
      flora.descartar();
      flora = null;
      obstaculos = [];
      colisoresCorpo = [];
      caidas = [];
      troncos = pedras = [];
      abrigos = [];
      if (sombraMoitas) {
        sombraMoitas.removeFromParent();
        sombraMoitas.geometry.dispose();
        sombraMoitas = null;
      }
    };

    // --- grama --------------------------------------------------------------------
    //
    // O lote vem do Worker; sem ele (corrida rara, ou chunk refeito por um
    // selo), planta aqui, num job só do plantio (M-L9: o plantio e as malhas
    // juntos chegavam a ~100 ms num quadro).
    let grama: MalhasGrama | null = null;
    /** B115: o plantio desta thread, a meio, e quantos selos havia quando começou. */
    let obraPlantio: AosPoucos<GramaChunk[]> | null = null;
    let selosDoPlantio = 0;
    let plantioFalhou = false;
    let obraGrama: AosPoucos<MalhasGrama> | null = null;

    const largarPlantio = (): void => {
      obraPlantio?.return([]);
      obraPlantio = null;
    };
    /** Anda com o plantio até o relógio passar de `fim`; `true` com o lote feito. Um selo que alcança o chunk no meio recomeça a conta: o chão mudou. */
    const plantarAte = (fim: number): boolean => {
      if (doWorker.lote) return true;
      if (obraPlantio && doWorker.envelheceu(selosDoPlantio)) largarPlantio();
      if (!obraPlantio) {
        selosDoPlantio = p.edicoes().length;
        obraPlantio = gramaDosChunksAosPoucos([[cx, cz]], mapaJanela.semente, memo, mapaJanela.relevo, p.estiloChao, floraDaGrama);
      }
      // Guardada só depois de andar: a conta que falha não fica para o quadro seguinte.
      const obra = obraPlantio;
      obraPlantio = null;
      const r = andar(obra, agoraDoPasso, fim);
      if (!r.done) {
        obraPlantio = obra;
        return false;
      }
      doWorker.plantou(r.value[0].lote, selosDoPlantio);
      return true;
    };
    const jobPlantio: Job = () => {
      const t = performance.now();
      doWorker.conferirLote();
      const feito = plantarAte(t + PASSO_MALHAS_MS);
      medicao.gramaMs += performance.now() - t;
      return !feito;
    };
    const jobGrama: Job = () => {
      const t = performance.now();
      const lote = doWorker.lote;
      if (!lote) return;
      const r = andar((obraGrama ??= sistemaGrama.malhasAosPoucos(lote, [x0, z0])), agoraDoPasso, t + PASSO_MALHAS_MS);
      if (!r.done) {
        medicao.gramaMs += performance.now() - t;
        return true;
      }
      obraGrama = null;
      grama = r.value;
      grupoChunk.add(grama.grupo);
      if (grama.pedras) {
        marcarEsmaecivel(grama.pedras);
        grupoChunk.add(grama.pedras);
      }
      medicao.gramaMs += performance.now() - t;
      medicao.triangulosGrama = triangulosDoGrupo(grama.grupo);
      doWorker.gastarLote();
    };
    const soltarGrama = (): void => {
      largarPlantio();
      obraGrama?.return(undefined as never);
      obraGrama = null;
      if (!grama) return;
      grama.dispose();
      grama = null;
    };

    // --- preparo do primeiro desenho (só listas: nada a soltar) --------------------
    let aMedir: THREE.Mesh[] | null = null;
    let aCortar: THREE.Mesh[] | null = null;
    let comRamo = false;
    const aSubir: THREE.Mesh[] = [];
    const comCorte = new Set<THREE.InstancedBufferAttribute>();

    // DS37: as alturas que a sombra mede de cada malha, uma malha por vez: no quadro da troca, vinham todas juntas.
    const jobMedidas: Job = () => {
      aMedir ??= malhasComSombra(grupoChunk);
      const m = aMedir.pop();
      if (m) {
        adiantarMedida(m);
        podeFazerSombra(m, A_PRUMO);
      }
      return aMedir.length > 0;
    };
    // DS23: o que o primeiro desenho faria de cada malha (caixas, listas e esferas dos cortes), aos poucos: na
    // troca, os chunks que caem na vista juntos o faziam num quadro só.
    const jobCortes: Job = () => {
      if (!aCortar) {
        grupoChunk.updateMatrixWorld(true);
        // Na ordem da cena: a dona antes da gêmea dela.
        aCortar = malhasVisiveis(grupoChunk).reverse();
        return true;
      }
      for (const t = performance.now(); aCortar.length && performance.now() - t < PASSO_CORTES_MS;) {
        const m = aCortar.pop()!;
        const inst = m as THREE.InstancedMesh;
        if (inst.isInstancedMesh ? inst.boundingSphere === null : m.geometry.boundingSphere === null) (inst.isInstancedMesh ? inst : m.geometry).computeBoundingSphere();
        // A gêmea do pré-passe não sobe: divide tudo com a dona (e o material dela não se troca).
        if (adiantarRecorteFlora(m) || adiantarRecorteGrama(m)) comCorte.add(inst.instanceMatrix);
        else if (inst.isInstancedMesh && comCorte.has(inst.instanceMatrix)) continue;
        aSubir.push(m);
      }
      if (aCortar.length) return true;
      if (!comRamo) {
        comRamo = true;
        adiantarRamo(grupoChunk);
        return true;
      }
      adiantarCaixa(grupoChunk);
      return false;
    };
    // DS23: os buffers das malhas à GPU, o que cabe em cada quadro.
    const jobSubida: Job = () => {
      subirDaFila(aSubir);
      return aSubir.length > 0;
    };

    const porNome: Record<NomeDoJob, Job> = {
      regiao: jobRegiao,
      relevo: jobRelevo,
      margem: jobMargem,
      malha: jobMalha,
      casca: jobCasca,
      lamina: jobLamina,
      flora: jobFlora,
      plantio: jobPlantio,
      grama: jobGrama,
      medidas: jobMedidas,
      cortes: jobCortes,
      subida: jobSubida,
    };
    let feitos = 0;

    return {
      chave: chaveChunk(cx, cz),
      cx,
      cz,
      grupo: grupoChunk,
      usos: 0,
      medicao,
      get pronto(): boolean {
        return feitos >= JOBS_POR_CHUNK;
      },
      get temDados(): boolean {
        return doWorker.temDados;
      },
      get iniciado(): boolean {
        return feitos > 0;
      },
      get plantado(): boolean {
        return feitos > JOB_PLANTIO || doWorker.lote !== null || plantioFalhou;
      },
      plantar(fim: number): boolean {
        if (feitos > JOB_PLANTIO) return true;
        const t = performance.now();
        let feito = true;
        try {
          feito = plantarAte(fim);
          plantioFalhou = false;
        } catch (e) {
          // Uma vez só: o chunk segue, e o job do plantio tenta de novo e passa adiante (`passoJob`).
          plantioFalhou = true;
          throw e;
        } finally {
          medicao.gramaMs += performance.now() - t;
        }
        return feito;
      },
      get proximoJob(): number {
        return feitos;
      },
      get grama(): MalhasGrama | null {
        return grama;
      },
      get relevo(): Relevo | null {
        return relevo;
      },
      get flora(): CenaFlora | null {
        return flora;
      },
      get colisoresCorpo(): readonly ColisorMundo[] {
        return colisoresCorpo;
      },
      get obstaculosAgua(): readonly ObstaculoAgua[] {
        return obstaculos;
      },
      get abrigos(): readonly PlantaChao[] {
        return abrigos;
      },
      get troncos(): readonly CaidaDoPlano[] {
        return troncos;
      },
      get pedras(): readonly PedraDoPlano[] {
        return pedras;
      },
      get caidas(): readonly FormaCaida[] {
        return caidas;
      },
      esperaQuadro: () => feitos === JOB_SUBIDA && subidaCheia(),
      passoJob(): boolean {
        if (feitos >= JOBS_POR_CHUNK) return true;
        const k = feitos;
        const tj = medidorJobs ? performance.now() : 0;
        let continua: boolean | void = false;
        try {
          continua = porNome[NOMES_JOBS[k]]();
        } finally {
          // Também no erro: o job que falha não se repete todo quadro.
          if (!continua) feitos++;
        }
        medidorJobs?.(k, performance.now() - tj, cx, cz, doWorker.temDados);
        // Nada dentro de um chunk se move depois de montado (vento, neve, fogo
        // e oclusão mexem em shader/instâncias, não no objeto): a matriz é
        // feita uma vez e o three deixa de recompor centenas delas por quadro.
        congelarMatrizes(grupoChunk);
        return feitos >= JOBS_POR_CHUNK;
      },
      receberDados(d: DadosDoChunk): boolean {
        if (feitos > 0) return false;
        largarPlantio();
        doWorker.receber(d);
        return true;
      },
      soltarDadosVelhos: () => feitos === 0 && doWorker.soltarVelhos(),
      passosDescarte: () => [soltarTerreno, soltarFlora, soltarGrama],
    };
  };
}
