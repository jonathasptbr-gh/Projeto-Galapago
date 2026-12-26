/**
 * TESTE DE GPU no jogo (2026-12-15): as etapas da ALTA que dá para desligar por
 * alguns segundos, o quadro parado que mede e o botão do painel ⚙ (MEDIÇÃO).
 * A lógica (sequência, fases, restauração, cálculo) é `teste_gpu.ts`.
 *
 * AC17: cada item (etapa ou referência) só mede depois de todos os programas
 * da cena estarem prontos (`programasProntos`, `teste_gpu.ts`).
 *
 * As etapas escondem objetos (`visible`), trocam programa (`comOutroPrograma` e algumas chaves),
 * mexem em uniforms, no tamanho do mapa de sombra, no `shadowMap.autoUpdate`,
 * em chaves `OTIM` e na resolução (`pipeline.setDpr`) — o que a troca de
 * QUALIDADE e os botões de teste já fazem. Cada `aplicar` guarda o valor de
 * antes e o seu desfazer o devolve; a base (OTIM, dpr, mapa, autoUpdate) também
 * é guardada no início e conferida no fim.
 *
 * Quadro do teste: o jogo fica parado (sem passo do corpo, streaming, relógio,
 * clima nem câmera); só o estilo do quadro é refeito (`prepararQuadro`, com o
 * mesmo relógio) e a cena é desenhada. O tempo medido vai do início do
 * `pipeline.render` até a leitura de 1 pixel voltar — o caminho do ESPERAR GPU.
 * A leitura do fim deixa a GPU vazia para o quadro seguinte.
 */
import * as THREE from 'three';
import { aguaEnxuta, chaveDaAgua, comLastro } from './agua_enxuta';
import { espelho } from './agua_espelho';
import { algumRioOuLago, configurarQualidadeAgua, luzAgua } from './agua_relevo_view';
import { CargaFixa } from './carga_gpu';
import { OTIM } from './otim';
import type { CargaDoTeste } from './sim/mapa_testes';
import { cargaDe } from './sim/potencial';
import { esmaecerFixoParaTeste } from './sombra_esmaecer';
import { GUARDAR_BLOCOS } from './sombra_juntas';
import { SEM_MOITA_MATA } from './grama_view';
import { TAMANHO_CHUNK } from './sim/mapa/campo';
import type { EdicaoRelevo } from './sim/mapa/edicao_relevo';
import { craterasDoChunk } from './sim/flora_plano';
import { quadrosDaMataNoChunk } from './sim/mapa/mancha_contato';
import { etapasPintura } from './estilo_pintura';
import { categoriaDe, CATEGORIAS, type Categoria } from './visibilidade';
import { foraDaSombra } from './visibilidade_etapas';
import type { PerfilQualidade } from './qualidade';
import type { Pipeline } from './render';
import { INTERCALADO_PADRAO, OPCOES_PADRAO, RAJADA_PADRAO, TesteGpu, textoResultado, type EtapaGpu, type ItemTeste, type OpcoesTesteGpu } from './teste_gpu';

export interface ContextoTesteGpu {
  pipeline: Pipeline;
  cena: THREE.Scene;
  camera(): THREE.Camera;
  sol(): THREE.DirectionalLight | null;
  lobo(): THREE.Object3D | null;
  perfil(): PerfilQualidade;
  /** O zoom mais perto, na ortográfica ou com a CÂMERA PRÓXIMA; o desfazer devolve a vista de agora. */
  chegarPerto(perspectiva: boolean): () => void;
  /** O estilo do quadro refeito com o estado parado (`atualizarEstiloDoQuadro`). */
  prepararQuadro(): void;
  invalidarSombra(motivo: string): void;
  /** Sem streaming pendente e com o lobo parado. */
  estavel(): boolean;
  /** O jogo volta: métricas recomeçam (o tempo parado não vira quadro lento). */
  aoTerminar(): void;
  /** Para o registro: dispositivo, versão, qualidade. */
  dadosRegistro(): Record<string, unknown>;
  /** FL1c: a semente do mundo (a etapa `sub-bosque-fl1` acha as moitas de esconder de cada chunk). */
  semente?(): number;
  /** Os selos do relevo em vigor: a moita do fundo da cratera não tem sombra. */
  edicoes?(): readonly EdicaoRelevo[];
}

const PIXEL = new Uint8Array(4);

/**
 * As partes do material do chão, cada uma pelos trechos do fragmento que a escrevem na cor: sem eles o
 * compilador larga também a conta que só servia a ela. Trecho que mudou no shader do chão reprova `ds17_etapas.test.ts`.
 */
export const PARTES_DO_CHAO: Readonly<Record<string, { rotulo: string; cortes: readonly (readonly [RegExp, string])[] }>> = {
  musgo: { rotulo: 'o musgo da nascente', cortes: [[/corBioma = mix\(corBioma, uMusgo [^;]+;/, '']] },
  folhas: { rotulo: 'as folhas secas', cortes: [[/terraSolta = mix\(terraSolta, uSerapilheiraCor, [^;]+;/, ''], [/cor = mix\(cor, uSerapilheiraCor [^;]+;/, '']] },
  neve: {
    rotulo: 'a neve e a trilha nela',
    cortes: [[/float neveChao = [^;]+;/, 'float neveChao = 0.0;'], [/float trilhaNeve = [^;]+;/, 'float trilhaNeve = 0.0;'],
      [/cor = mix\(cor, corNeve, [^;]+;/, ''], [/cor = mix\(cor, corNeveTrilha, [^;]+;/, '']],
  },
  lama: { rotulo: 'o molhado da chuva e a lama da beira', cortes: [[/cor = mix\(cor, cor \* uUmidadeCor, [^;]+;/, ''], [/corBioma = mix\(corBioma, corMolhada, [^;]+;/, '']] },
  pedra: { rotulo: 'a pedra e o cascalho da montanha', cortes: [[/if \(NO_QUADRADO\(max\(noMonte, mtRocha\)\) > [\d.]+\)/, 'if (false)']] },
  beira: {
    rotulo: 'a beira inteira (lama, praia, musgo e leito)',
    // O leito sai sem que a terra entre no lugar dele: senão a etapa mediria a troca de um pelo outro.
    cortes: [[/bool haBeira = [^;]+;/, 'bool haBeira = false;'], [/float terraAqui = [^+;]+/, 'float terraAqui = 1.0 - smoothstep(1.02, 1.22, vBeiraAgua)']],
  },
};

/** O fragmento do chão sem a parte. */
export const semParteDoChao = (fragmento: string, parte: string): string =>
  PARTES_DO_CHAO[parte].cortes.reduce((f, [re, por]) => f.replace(re, por), fragmento);

/** Os materiais das malhas que `filtro` aceita, cada um uma vez. */
function materiaisDe(cena: THREE.Object3D, filtro: (o: THREE.Object3D) => boolean): Set<THREE.Material> {
  const materiais = new Set<THREE.Material>();
  cena.traverse((o) => {
    if (filtro(o)) for (const m of [(o as THREE.Mesh).material].flat()) if (m) materiais.add(m);
  });
  return materiais;
}

type ShaderDoMaterial = Parameters<THREE.Material['onBeforeCompile']>[0];
/** Marca, na chave de cache, o programa que uma etapa do teste compilou: por ela se sabe qual não ligou. */
const MARCA_DA_ETAPA = '|teste:';
/**
 * Outro programa para os materiais, com o texto que `mexer` devolve; o three o guarda ao lado do de sempre.
 * `variante`: o que muda o texto de um lugar para outro. O desfazer devolve o de antes.
 */
function comOutroPrograma(materiais: Iterable<THREE.Material>, etapa: string, mexer: (shader: ShaderDoMaterial) => void, variante = (): string => ''): () => void {
  const volta = [...materiais].map((m) => {
    const compilar = m.onBeforeCompile, chave = m.customProgramCacheKey;
    // Lida antes da troca: a chave padrão do three é o texto do `onBeforeCompile`, que passa a ser igual em todos.
    const deAntes = chave.call(m);
    m.onBeforeCompile = (shader, renderer) => {
      compilar.call(m, shader, renderer);
      mexer(shader);
    };
    m.customProgramCacheKey = () => `${deAntes}${MARCA_DA_ETAPA}${etapa}|${variante()}`;
    m.needsUpdate = true;
    return () => {
      m.onBeforeCompile = compilar;
      m.customProgramCacheKey = chave;
      m.needsUpdate = true;
    };
  });
  return () => volta.forEach((f) => f());
}

/** O material do chão sem a parte. */
const chaoSem = (cena: THREE.Object3D, parte: string): (() => void) =>
  comOutroPrograma(materiaisDe(cena, (o) => categoriaDe(o) === 'chao'), `chao-sem-${parte}`, (s) => { s.fragmentShader = semParteDoChao(s.fragmentShader, parte); });

/** A lâmina dos rios e lagos e a das poças e da cheia; as cachoeiras têm outro material. */
const ehLamina = (o: THREE.Object3D): boolean => o.name === 'lago_rio' || o.name === 'pocas_relevo';

/** A água sem os pontos de contato e só com o que está ligado aqui; com `lastro`, engordada até passar do tamanho da inteira. */
function aguaMenor(cena: THREE.Object3D, lastro: boolean): Pick<EtapaGpu, 'aplicar' | 'porQuadro'> {
  const contato = zerarNaAgua(CONTATO_DA_AGUA);
  return {
    ...contato,
    aplicar: () => {
      const volta = contato.aplicar();
      const programa = comOutroPrograma(materiaisDe(cena, ehLamina), lastro ? 'agua-lastro' : 'agua-enxuta', (s) => {
        s.uniforms.uLastro = { value: 0 };
        s.fragmentShader = aguaEnxuta(s.fragmentShader, s.uniforms);
        if (lastro) s.fragmentShader = comLastro(s.fragmentShader);
      }, () => chaveDaAgua(luzAgua));
      return () => {
        programa();
        volta();
      };
    },
  };
}

/** A conta do furo e a do sumiço de perto (`oclusao_view`), do eixo até o último descarte. */
const FURO_DA_COPA = /vec3 oclusaoEixo = [\s\S]*?oclusaoSome \* [\d.]+\)\) discard;/;
/** O fragmento do recorte da copa sem a conta do furo. */
export function semFuro(fragmento: string): string {
  if (!FURO_DA_COPA.test(fragmento)) throw new Error('copa sem furo: não achei a conta');
  return fragmento.replace(FURO_DA_COPA, '');
}
/** Os materiais do recorte das copas (as gêmeas do pré-passe); onde não há pré-passe, nenhum. */
const recorteDasCopas = (cena: THREE.Object3D): Set<THREE.Material> =>
  materiaisDe(cena, (o) => o.visible && o.name.startsWith('prepasse:flora:Folhas_'));

/** O que o teste lê de cada programa do three (`renderer.info.programs`). */
interface ProgramaThree {
  program?: unknown;
  name?: string;
  cacheKey?: string;
  isReady?: () => boolean;
  diagnostics?: { runnable?: boolean } | null;
}

/**
 * AC17: todos os programas da cena terminaram de compilar? Com o
 * KHR_parallel_shader_compile o three pergunta ao driver sem esperar
 * (`isReady`); sem a extensão a compilação para o próprio desenho e o
 * programa já sai pronto. Lido depois da leitura do pixel, fora do tempo medido.
 */
export function programasProntos(renderer: THREE.WebGLRenderer): boolean {
  const progs = (renderer.info.programs ?? []) as unknown as ProgramaThree[];
  for (const p of progs) if (p.isReady && !p.isReady()) return false;
  return true;
}

/** O nome do material de um programa do GL, para o registro. */
export function nomeDoPrograma(renderer: THREE.WebGLRenderer, programa: unknown): string | undefined {
  const p = ((renderer.info.programs ?? []) as unknown as ProgramaThree[]).find((x) => x.program === programa);
  return p && (p.name || 'sem nome');
}

/** AC17: os programas que não ligaram (a malha some do desenho): nome, para o registro. */
export function programasQuebrados(renderer: THREE.WebGLRenderer): string[] {
  const progs = (renderer.info.programs ?? []) as unknown as ProgramaThree[];
  return progs.filter((p) => p.diagnostics?.runnable === false).map((p) => p.name ?? '?');
}
/** As etapas cujo programa o aparelho não ligou: a malha some, e a medida é a de não desenhar nada. */
export function etapasQuebradas(renderer: Pick<THREE.WebGLRenderer, 'info'>): string[] {
  const progs = (renderer.info.programs ?? []) as unknown as ProgramaThree[];
  return [...new Set(progs.flatMap((p) => (p.diagnostics?.runnable === false && p.cacheKey?.split(MARCA_DA_ETAPA)[1]?.split('|')[0]) || []))];
}
/** Chaves OTIM que alguma etapa troca (a base guardada as confere no fim). */
const CHAVES_OTIM = [
  'blocosSombra', 'cacheSombra', 'encaixeTexel', 'tesouraSombra', 'corteNaTesoura', 'contornoSombra', 'sombraIndexada', 'recorteFloraTela',
  'caixaSombraPelaTela', 'sombraD16', 'sombraFragmentoVazio', 'prepasseCartoes',
  'prepasseCopasT3', 'sombraPresaAoMundo', 'laminaMinima', 'cartaoAjustado', 'ordemOpacos', 'nitidezFinal',
  'mediumpFragmento', 'sombraJunco', 'copaVentoNoVertice', 'campoVentoArvores',
] as const;

/** Esconde os objetos da cena que `filtro` aceita; o desfazer devolve o `visible` de cada um. */
function esconder(cena: THREE.Object3D, filtro: (o: THREE.Object3D) => boolean): () => void {
  const achados: [THREE.Object3D, boolean][] = [];
  cena.traverse((o) => {
    if (filtro(o)) achados.push([o, o.visible]);
  });
  for (const [o] of achados) o.visible = false;
  return () => {
    for (const [o, v] of achados) o.visible = v;
  };
}

/** Nada da cena se desenha. O material também se apaga (o domo do céu religa o próprio `visible` a cada quadro), e a faixa do junco sai pela chave dela, a única que a esconde. */
function esconderTudo(cena: THREE.Object3D): () => void {
  const desenha = (o: THREE.Object3D): o is THREE.Mesh => 'material' in o;
  const mats = new Set<THREE.Material>();
  cena.traverse((o) => {
    if (desenha(o)) for (const m of [o.material].flat()) if (m.visible) mats.add(m);
  });
  const volta = esconder(cena, desenha), junco = trocarOtim({ sombraJunco: false });
  for (const m of mats) m.visible = false;
  return () => {
    for (const m of mats) m.visible = true;
    junco();
    volta();
  };
}

/** `esconder` pela categoria do censo de visibilidade (`categoriaDe`: a mesma tabela de nomes). */
function esconderCategoria(cena: THREE.Object3D, cat: Categoria): () => void {
  return esconder(cena, (o) => categoriaDe(o) === cat);
}

/** AC13: os grupos dos chunks da fileira do meio da janela (`chunk:cx,cz` com o cz do meio). */
function faixaDoMeio(cena: THREE.Object3D): THREE.Object3D[] {
  const chunks = cena.getObjectByName('chunks')?.children ?? [];
  const cz = (o: THREE.Object3D): number => Number(/^chunk:-?\d+,(-?\d+)$/.exec(o.name)?.[1] ?? Number.NaN);
  const linhas = [...new Set(chunks.map(cz).filter(Number.isFinite))].sort((a, b) => a - b);
  if (!linhas.length) return [];
  const meio = linhas[Math.floor(linhas.length / 2)];
  return chunks.filter((o) => cz(o) === meio);
}

/** Troca chaves OTIM; o desfazer devolve os valores de antes. */
function trocarOtim(valores: Partial<Record<(typeof CHAVES_OTIM)[number], boolean>>): () => void {
  const antes: [keyof typeof OTIM, boolean][] = [];
  for (const [k, v] of Object.entries(valores) as [keyof typeof OTIM, boolean][]) {
    antes.push([k, OTIM[k]]);
    OTIM[k] = v;
  }
  return () => {
    for (const [k, v] of antes) OTIM[k] = v;
  };
}

/** `f` sem os blocos de sombra: eles juntam a flora, e sem eles a sombra usa as malhas que a etapa mexeu. */
function semBlocos(f: () => () => void): () => () => void {
  return () => {
    const otim = trocarOtim({ blocosSombra: false });
    const d = f();
    return () => {
      d();
      otim();
    };
  };
}

/**
 * Os mapas de sombra guardados pelo teste, por tamanho e profundidade (lote 6;
 * lote 12: retangulares e em 16 ou 24 bits): as etapas do mapa trocam a cada
 * bloco do modo intercalado, e refazer o mapa (dezenas de MB) a cada troca
 * media a alocação, não o mapa (no aparelho saía −30 ms). Ficam vivos até o
 * fim do teste.
 */
const mapasGuardados = new Map<string, THREE.WebGLRenderTarget>();

const chaveMapa = (x: number, y: number, d16: boolean): string => `${x}x${y}:${d16 ? 16 : 24}`;

/**
 * Tamanho e profundidade do mapa de sombra: o mapa de agora fica guardado e o
 * pedido volta (ou é refeito no próximo passe, pelo three ou pelo
 * `prepararMapa` da `sombra_tela`, conforme `OTIM.sombraD16`).
 */
function trocarMapa(sol: THREE.DirectionalLight | null, x: number, y: number, d16: boolean): void {
  const s = sol?.shadow;
  if (!s) return;
  const m = s.map;
  if (m) mapasGuardados.set(chaveMapa(m.width, m.height, m.depthTexture?.type === THREE.UnsignedShortType), m as THREE.WebGLRenderTarget);
  s.mapSize.set(x, y);
  const k = chaveMapa(x, y, d16);
  s.map = mapasGuardados.get(k) ?? null;
  mapasGuardados.delete(k);
}

/** Fim do teste: solta os mapas guardados que não estão no sol. */
function soltarMapasGuardados(): void {
  for (const m of mapasGuardados.values()) {
    m.depthTexture?.dispose();
    m.dispose();
  }
  mapasGuardados.clear();
}

/**
 * AC16 (guia em `docs/guias/agua.md#opções-de-medição`): as partes da luz da água que ainda valem
 * medir, logo depois de `agua-luz` (que tira as três juntas).
 *
 * As das poças só entram com poças na tela (em céu limpo não mediam nada); as da
 * cena copiada, onde o perfil a usa; as do espelho, com rio ou lago (na cheia, nenhum).
 */
function etapasDaAgua(ctx: ContextoTesteGpu): EtapaGpu[] {
  /** O perfil com uma troca; o desfazer devolve o perfil inteiro. */
  const perfilCom = (troca: (p: PerfilQualidade) => Parameters<typeof configurarQualidadeAgua>): (() => () => void) => () => {
    const p = ctx.perfil();
    configurarQualidadeAgua(...troca(p));
    return () => configurarQualidadeAgua(p.refracaoAgua, p.causticas, p.reflexoAgua, p.fluidezAgua);
  };
  const p = ctx.perfil();
  let pocas = false;
  ctx.cena.traverse((o) => {
    if (o.name === 'pocas_relevo' && o.visible) pocas = true;
  });
  // Só o que o perfil desenha (no MÉDIA e no BAIXA o reflexo já é o céu).
  const laminas = materiaisDe(ctx.cena, ehLamina).size > 0;
  const reflexo = p.reflexoAgua !== 'ceu', espelha = reflexo && algumRioOuLago(ctx.cena);
  const vale: Record<string, boolean> = {
    'agua-enxuta': laminas,
    'agua-lastro': laminas,
    'agua-sem-pocas': pocas,
    'agua-reflexo-ceu': espelha,
    'agua-sem-refracao': p.refracaoAgua,
    'agua-copia': reflexo || p.refracaoAgua,
    'agua-espelho': espelha,
  };
  const todas: EtapaGpu[] = [
    // As duas se comparam com `agua-contato`, que zera o mesmo no programa inteiro: a imagem é igual nas três.
    { id: 'agua-enxuta', rotulo: 'água: sem o contato e em programa enxuto', ...aguaMenor(ctx.cena, false) },
    { id: 'agua-lastro', rotulo: 'água: a enxuta com lastro (o tamanho da inteira)', ...aguaMenor(ctx.cena, true) },
    {
      // As poças e a cheia (a lâmina da chuva, que cobre o chão) somem; lagos e rios ficam.
      id: 'agua-sem-pocas',
      rotulo: 'água: sem as poças da chuva (lagos e rios ficam, AC16)',
      aplicar: () => esconder(ctx.cena, (o) => o.name === 'pocas_relevo'),
    },
    {
      // O espelho, a leitura dele e o animal refletido saem; fica o céu
      // pintado, a refração e a cáustica.
      id: 'agua-reflexo-ceu',
      rotulo: 'água: reflexo só do céu (sem o espelho de plantas nem o animal)',
      aplicar: perfilCom((p) => [p.refracaoAgua, p.causticas, 'ceu', p.fluidezAgua]),
    },
    {
      // O leito deixa de se ver através da onda, e a cópia da cena sai junto: só a refração a lê.
      id: 'agua-sem-refracao',
      rotulo: 'água: sem a refração nem a cópia da cena',
      aplicar: perfilCom((p) => [false, p.causticas, p.reflexoAgua, p.fluidezAgua]),
    },
    {
      // A lâmina lê a cópia do quadro anterior, igual com o jogo parado: a imagem é a mesma, sem a parada
      // no meio do passe, a cópia da cor (com cachoeira à vista, a da profundidade) e o passe do animal refletido.
      id: 'agua-copia',
      rotulo: 'água: cópia da cena e passe do animal refletido (a mesma imagem)',
      aplicar: () => {
        const f = ctx.pipeline.fundoAgua, textura = f.textura;
        let copiado = f.copiado;
        // Girou a tela: a textura é outra, vazia, e a cópia volta a se fazer.
        Object.defineProperty(f, 'copiado', { configurable: true, enumerable: true, get: () => copiado || f.textura === textura, set: (v: boolean) => { copiado = v; } });
        return () => { Object.defineProperty(f, 'copiado', { configurable: true, enumerable: true, writable: true, value: copiado }); };
      },
    },
    {
      // A lâmina segue lendo o alvo do desenho anterior. Na referência o espelho se refaz em todo desenho, como
      // a sombra (`iniciar`): a diferença é um redesenho inteiro, o quadro de quem gira. Andando ele sai um sim, um não.
      id: 'agua-espelho',
      rotulo: 'água: o desenho do espelho de plantas, um redesenho (a mesma imagem)',
      aplicar: () => {
        const antes = espelho.cada;
        espelho.cada = { girando: Infinity, andando: Infinity, parado: Infinity };
        return () => { espelho.cada = antes; };
      },
    },
  ];
  return todas.filter((e) => vale[e.id] ?? true);
}

/**
 * As etapas da qualidade atual, na ordem do teste. A primeira metade é a
 * sombra e o que está no chão; a segunda, céu, pós e resolução.
 */
export function etapasDoJogo(ctx: ContextoTesteGpu): EtapaGpu[] {
  const { pipeline, cena } = ctx;
  const perfil = ctx.perfil();
  const sombraMapa = perfil.sombraMapa;
  /** O mapa de sombra fica o do último quadro: nem o passe, nem o remendo do lobo. */
  const semPasseDeSombra = (): (() => void) => {
    const mapa = pipeline.renderer.shadowMap;
    const auto = mapa.autoUpdate;
    mapa.autoUpdate = false;
    mapa.needsUpdate = false;
    return () => {
      mapa.autoUpdate = auto;
      mapa.needsUpdate = true;
      ctx.invalidarSombra('teste_gpu');
    };
  };
  const etapas: EtapaGpu[] = [
    {
      // Nenhum desenho na cena nem na sombra. O `ms` dela é o que não tem dono: a espera da medida, a troca de alvos e os passes de tela inteira.
      id: 'quadro-vazio',
      rotulo: 'a cena inteira (sobram os passes de tela e a espera)',
      aplicar: () => {
        const sombra = semPasseDeSombra();
        const volta = esconderTudo(cena);
        return () => {
          volta();
          sombra();
        };
      },
    },
    {
      id: 'sombra',
      rotulo: 'sombra do sol (passe inteiro)',
      aplicar: semPasseDeSombra,
    },
    {
      // O mapa ainda se limpa, se grava e recebe o lobo: `sombra` menos esta é o custo fixo do mapa.
      id: 'sombra-objetos',
      rotulo: 'sombra: tudo o que projeta, menos o lobo (o mapa continua)',
      aplicar: semBlocos(() => foraDaSombra(cena, CATEGORIAS.filter((c) => c !== 'lobo'))),
    },
    {
      // O custo das copas no mapa (a cor fica). Ficam os blocos de sombra: o bloco sem originais que projetem não entra no passe,
      // e o resto da flora segue junto como na referência.
      id: 'sombra-copas',
      rotulo: 'sombra: as copas, salgueiro também (tronco, sub-bosque, beira e lobo continuam)',
      aplicar: () => foraDaSombra(cena, ['copas']),
    },
    {
      id: 'sombra-lobo',
      rotulo: 'sombra: o remendo do lobo no mapa guardado',
      aplicar: () => foraDaSombra(cena, ['lobo']),
    },
  ];
  /** Troca o mapa (tamanho e profundidade) pelo bloco; o desfazer devolve o de antes. */
  const comMapa = (x: (mx: number) => number, y: (my: number) => number, d16: boolean): (() => void) => {
    const s = ctx.sol()?.shadow;
    if (!s) return () => undefined;
    const mx = s.mapSize.x, my = s.mapSize.y, antes = OTIM.sombraD16;
    OTIM.sombraD16 = d16;
    trocarMapa(ctx.sol(), x(mx), y(my), d16);
    ctx.invalidarSombra('teste_gpu');
    return () => {
      OTIM.sombraD16 = antes;
      trocarMapa(ctx.sol(), mx, my, antes);
      ctx.invalidarSombra('teste_gpu');
    };
  };
  etapas.push(
    {
      // Lote 12: a caixa de antes (68 × 92 u, mapa quadrado do perfil); negativo = a caixa nova custa mais.
      id: 'sombra-caixa',
      rotulo: `sombra na caixa de antes (68×92 u, ${sombraMapa}²)`,
      aplicar: () => {
        const cam = ctx.sol()?.shadow.camera;
        if (!cam) return () => undefined;
        const lim = [cam.left, cam.right, cam.top, cam.bottom];
        const otim = trocarOtim({ caixaSombraPelaTela: false });
        cam.left = -34;
        cam.right = 34;
        cam.top = 46;
        cam.bottom = -46;
        cam.updateProjectionMatrix();
        const mapa = comMapa(() => sombraMapa, () => sombraMapa, OTIM.sombraD16);
        return () => {
          mapa();
          otim();
          [cam.left, cam.right, cam.top, cam.bottom] = lim;
          cam.updateProjectionMatrix();
        };
      },
    },
    {
      // Lote 12: a profundidade de 24 bits de antes (o mapa de 16 fica guardado).
      id: 'sombra-d24',
      rotulo: 'sombra em 24 bits (sem D16)',
      aplicar: () => comMapa((x) => x, (y) => y, false),
    },
    {
      // Lote 12: o fragmento do three (empacota a cor) nos lançadores sem recorte.
      id: 'sombra-frag',
      rotulo: 'sombra sem o fragmento vazio',
      aplicar: () => trocarOtim({ sombraFragmentoVazio: false }),
    },
    {
      // AC13: a transição da troca de faixa parada no meio — a flora e a sombra
      // das moitas da fileira de chunks do meio (5 de 25) com a variante do
      // esmaecer a 0,5 (o descarte pela grade de Bayer). O mapa é redesenhado
      // todo quadro, como na transição. Positivo = quanto o quadro custa a
      // mais durante o ~1 s de cada troca (fora dela, nada muda).
      id: 'sombra-esmaecendo',
      rotulo: 'sombra de uma faixa esmaecendo (AC13, só no ~1 s da troca)',
      aplicar: () => esmaecerFixoParaTeste(faixaDoMeio(cena), 0.5),
    },
  );
  etapas.push(
    {
      id: 'sombra-p1',
      rotulo: 'sombra guardada (P1, parado)',
      sombraGuardada: true,
      aplicar: () => () => ctx.invalidarSombra('teste_gpu'),
    },
    {
      // AC2: andando (a câmera e a sombra num vaivém fixo, também nas referências
      // dela), o mapa preso ao mundo × o de antes, redesenhado a cada passo.
      // Negativo = quanto o preso ao mundo poupa andando.
      id: 'sombra-andando',
      rotulo: 'sombra andando sem a presa ao mundo (AC2)',
      sombraGuardada: true,
      andando: true,
      aplicar: () => trocarOtim({ sombraPresaAoMundo: false }),
    },
    {
      id: 'sombra-p0',
      rotulo: 'sombra sem P1/P2 (passe de antes)',
      aplicar: () => trocarOtim({ cacheSombra: false, encaixeTexel: false }),
    },
    {
      // Lote 6: o que a tesoura, o corte pelo retângulo e o índice tiram (negativo = a sombra sem eles custa mais).
      id: 'sombra-l5',
      rotulo: 'sombra sem o lote 6 (mapa inteiro, sem índice)',
      aplicar: () => trocarOtim({ tesouraSombra: false, corteNaTesoura: false, sombraIndexada: false }),
    },
    {
      id: 'grama',
      rotulo: 'grama',
      aplicar: () => esconder(cena, (o) => o.name === 'grama'),
    },
    {
      // L2.2 ligado por padrão desde 2026-12-16 (aparelho, 0.1.38: −14,9 ms, os 8
      // blocos de 3 a 21 ms). O bloco DESLIGA o pré-passe: negativo = quanto ele poupa.
      id: 'grama-sem-prepasse',
      rotulo: 'grama sem o pré-passe dos cartões (L2.2)',
      aplicar: () => trocarOtim({ prepasseCartoes: false }),
    },
    {
      // AC3: o bloco DESLIGA a espessura mínima da cerda (o programa de antes
      // compila no 1º bloco, descartado). Negativo = quanto ela custa.
      id: 'grama-sem-lamina-minima',
      rotulo: 'grama sem a espessura mínima da lâmina (AC3)',
      aplicar: () => trocarOtim({ laminaMinima: false }),
    },
    {
      // AC7: o bloco DESLIGA o cartão ajustado (volta o quadrado inteiro; só a
      // faixa do índice muda, nenhum programa novo). Negativo = quanto o contorno poupa.
      id: 'grama-sem-cartao-ajustado',
      rotulo: 'grama com o cartão quadrado (sem o contorno, AC7)',
      aplicar: () => trocarOtim({ cartaoAjustado: false }),
    },
    {
      // R5: o bloco DESLIGA a mancha de sombra sob o facho de junco (uma
      // chamada por chunk com junco, depois da água). Negativo = quanto ela custa.
      id: 'grama-sem-sombra-junco',
      rotulo: 'grama sem a faixa do junco na água (B40)',
      aplicar: () => trocarOtim({ sombraJunco: false }),
    },
    {
      id: 'copas',
      rotulo: 'copas (folhas das árvores)',
      aplicar: semBlocos(() => esconderCategoria(cena, 'copas')),
    },
    ...(recorteDasCopas(cena).size ? [{
      id: 'copa-sem-furo',
      rotulo: 'copas: o recorte das folhas sem a conta do furo em volta dela',
      aplicar: () => comOutroPrograma(recorteDasCopas(cena), 'copa-sem-furo', (s) => { s.fragmentShader = semFuro(s.fragmentShader); }),
    }] : []),
    {
      // AC1: o bloco DESLIGA o pré-passe das copas T3 (a gêmea some, a copa volta a
      // LessEqual sem invariant; o programa de antes compila no 1º bloco, descartado).
      // Negativo = quanto o pré-passe poupa.
      id: 'copas-sem-prepasse',
      rotulo: 'copas sem o pré-passe de profundidade (AC1)',
      aplicar: () => trocarOtim({ prepasseCopasT3: false }),
    },
    {
      // AC14: o bloco DESLIGA o balanço do vento por árvore no vértice da copa
      // T3 (cor e pré-passe; o programa sem ele compila no 1º bloco, descartado).
      // Negativo = o teto do que o vento calculado uma vez por árvore pouparia.
      id: 'copas-sem-vento',
      rotulo: 'copas sem o vento por árvore no vértice (teto, AC14)',
      aplicar: () => trocarOtim({ copaVentoNoVertice: false }),
    },
    {
      // B50c: o campo de vento das árvores (AC14 nº 1) para de avançar no bloco:
      // nem a conta por célula na CPU nem a subida da textura. As árvores ficam
      // paradas no último quadro. Negativo = o custo do campo.
      id: 'arvores-campo-parado',
      rotulo: 'vento das árvores parado (sem o campo na CPU, B50c)',
      aplicar: () => trocarOtim({ campoVentoArvores: false }),
    },
    {
      // AC8: o bloco DESLIGA a ordem dos opacos (volta a ordem do three:
      // material e distância). Nenhum programa novo. Negativo = quanto a ordem poupa.
      id: 'opacos-sem-ordem',
      rotulo: 'opacos sem a ordem (sem discard primeiro, AC8)',
      aplicar: () => trocarOtim({ ordemOpacos: false }),
    },
    {
      // AC5: o bloco DESLIGA o mediump no fragmento da grama, da copa e do chão
      // (o programa todo highp compila no 1º bloco, descartado). Negativo =
      // quanto o mediump poupa.
      id: 'sem-mediump',
      rotulo: 'grama, copa e chão sem o mediump no fragmento (AC5)',
      aplicar: () => trocarOtim({ mediumpFragmento: false }),
    },
    {
      id: 'flora',
      rotulo: 'flora inteira (árvores, plantas, rochas)',
      aplicar: semBlocos(() => esconder(cena, (o) => o.name === 'flora_detalhada')),
    },
    {
      // FL1: só as plantas da camada a mais do chão da mata (as últimas de cada
      // grupo, `userData.fl1`): o grupo desenha as de antes (`count`); o grupo
      // só de camada a mais some. Mede o custo do fator em uso (no 1×, nada).
      // FL1c: e a moita de esconder da mata — os cartões (o shader da beira os
      // colapsa com `SEM_MOITA_MATA`) e a sombra delas (as últimas da
      // malha `sombra-moita-beira` do chunk). A moita da beira a mais (FL1) e a
      // rasteira a mais ficam.
      id: 'sub-bosque-fl1',
      rotulo: 'sub-bosque a mais do FL1 e moita de esconder longe da água (fator em uso)',
      aplicar: semBlocos(() => {
        const achados: [THREE.InstancedMesh, number, boolean][] = [];
        const cascas: [THREE.Mesh, number, boolean][] = [];
        const semente = ctx.semente?.();
        cena.traverse((o) => {
          const m = o as THREE.InstancedMesh;
          const fl1 = Number(m.userData?.fl1 ?? 0);
          if (m.isInstancedMesh && m.name.startsWith('flora:') && fl1 > 0) achados.push([m, m.count, m.visible]);
          if (semente !== undefined && (o as THREE.Mesh).isMesh && o.name === 'sombra-moita-beira') {
            const c = /^chunk:(-?\d+),(-?\d+)$/.exec(o.parent?.name ?? '');
            if (c) {
              const casca = o as THREE.Mesh;
              const total = casca.geometry.index!.count;
              const resto = Math.max(0, total - quadrosDaMataNoChunk(Number(c[1]), Number(c[2]), semente, craterasDoChunk(Number(c[1]), Number(c[2]), TAMANHO_CHUNK, ctx.edicoes?.() ?? []), casca.userData.moitasMata) * 6);
              cascas.push([casca, resto, casca.visible]);
            }
          }
        });
        for (const [m, n] of achados) {
          const resto = Math.max(0, n - Number(m.userData.fl1));
          m.count = resto;
          if (!resto) m.visible = false;
        }
        for (const [c, resto] of cascas) {
          c.geometry.setDrawRange(0, resto);
          if (!resto) c.visible = false;
        }
        SEM_MOITA_MATA.value = 1;
        return () => {
          for (const [m, n, v] of achados) {
            m.count = n;
            m.visible = v;
          }
          for (const [c, , v] of cascas) {
            c.geometry.setDrawRange(0, Infinity);
            c.visible = v;
          }
          SEM_MOITA_MATA.value = 0;
        };
      }),
    },
    {
      // Lote 9b: o que o recorte por instância tira (negativo = sem ele a flora custa mais).
      id: 'flora-recorte',
      rotulo: 'flora e grama sem o recorte por instância (lote 9b, P3)',
      aplicar: () => trocarOtim({ recorteFloraTela: false }),
    },
    {
      // AC14: troncos e galhos das árvores (cor e sombra): o teto de um LOD do
      // tronco pelo zoom. Só os das árvores em pé: a categoria `troncos` do
      // censo soma os caídos.
      id: 'troncos',
      rotulo: 'troncos e galhos das árvores (AC14)',
      aplicar: semBlocos(() => esconder(cena, (o) => o.name.startsWith('flora:') && o.userData.tipo === 'tronco')),
    },
    {
      // MA3b: os cartões e as pedras soltas do chão da montanha (cor e sombra); longe dela, nada.
      id: 'chao-pedras',
      rotulo: 'chão de pedras da montanha (MA3b)',
      aplicar: () => esconderCategoria(cena, 'chao-pedras'),
    },
    {
      // As lajes assentadas da serra e do pé da montanha (cor e sombra).
      id: 'lajes',
      rotulo: 'lajes assentadas no chão',
      aplicar: () => esconder(cena, (o) => o.name.startsWith('lajes:')),
    },
    {
      // As rochas todas, soltas e da montanha (cor e sombra).
      id: 'rochas',
      rotulo: 'rochas e formações da montanha',
      aplicar: semBlocos(() => esconderCategoria(cena, 'rochas')),
    },
    {
      id: 'formacoes',
      rotulo: 'só as formações (lajes, pináculos, arcos)',
      aplicar: semBlocos(() => esconder(cena, (o) => FORMACOES.test(o.name.slice(o.name.indexOf('|') + 1)))),
    },
    {
      // Samambaia, sub-bosque, moita, urze e raiz: o verde baixo que é malha.
      id: 'plantas',
      rotulo: 'plantas baixas (samambaia, moita, sub-bosque)',
      aplicar: semBlocos(() => esconderCategoria(cena, 'plantas')),
    },
    {
      id: 'moitas',
      rotulo: 'beira da água: moita, junco, ciperácea e nenúfar',
      aplicar: () => esconderCategoria(cena, 'moitas'),
    },
    {
      // Os pontos de contato entram no shader da água por contagem; o quadro parado os refaz.
      id: 'agua-contato',
      rotulo: 'água: contato com pedra, tronco e com ela (linha, anéis, rastro)',
      ...zerarNaAgua(CONTATO_DA_AGUA),
    },
    {
      id: 'agua-movimento',
      rotulo: 'água: marolas, espuma e pingos da chuva',
      ...zerarNaAgua(['uAguaMarolas', 'uAguaEspumaForca', 'uAguaChuvaCamadas']),
    },
    {
      id: 'agua',
      rotulo: 'água (lagos, rios e poças)',
      aplicar: () => esconderCategoria(cena, 'agua'),
    },
    {
      id: 'agua-luz',
      rotulo: 'luz da água (refração, reflexo, cáusticas)',
      aplicar: () => {
        const p = ctx.perfil();
        configurarQualidadeAgua(false, false, 'ceu', p.fluidezAgua);
        return () => configurarQualidadeAgua(p.refracaoAgua, p.causticas, p.reflexoAgua, p.fluidezAgua);
      },
    },
    ...etapasDaAgua(ctx),
    {
      id: 'chao',
      rotulo: 'chão e relevo',
      aplicar: () => esconderCategoria(cena, 'chao'),
    },
    {
      // Só a casca por cima do chão: neve, trilha nela e lama da beira.
      id: 'relevo',
      rotulo: 'casca do relevo (lama da beira e neve)',
      aplicar: () => esconder(cena, (o) => o.name === 'relevo'),
    },
    ...Object.entries(PARTES_DO_CHAO).map(([parte, { rotulo }]): EtapaGpu => ({ id: `chao-sem-${parte}`, rotulo: `chão: sem ${rotulo}`, aplicar: () => chaoSem(cena, parte) })),
    {
      id: 'ceu',
      rotulo: 'céu',
      aplicar: () => esconderCategoria(cena, 'ceu'),
    },
    {
      id: 'feixes',
      rotulo: 'feixes e tilt-shift (passe em meia resolução)',
      aplicar: () => {
        const p = ctx.perfil();
        pipeline.setQualidade(false, false, p.fxaa);
        return () => pipeline.setQualidade(p.feixes, p.tiltShift, p.fxaa);
      },
    },
    {
      id: 'nevoa',
      rotulo: 'névoa e bruma (passe final)',
      aplicar: () => {
        const u = pipeline.uniforms;
        const bruma = u.uBrumaForca.value as number;
        u.uBrumaForca.value = 0;
        return () => {
          u.uBrumaForca.value = bruma;
        };
      },
      // A névoa baixa é refeita a cada quadro pelo estilo: zerada depois dele.
      porQuadro: () => {
        pipeline.uniforms.uNevoaForca.value = 0;
        pipeline.uniforms.uBrumaForca.value = 0;
      },
    },
    {
      // A cena vai crua para a tela: o que o passe final inteiro custa além de copiar.
      id: 'passe-final',
      rotulo: 'passe final (antisserrilhado, nitidez, névoa e cor)',
      aplicar: () => pipeline.passeFinalCru(),
    },
    {
      id: 'fxaa',
      rotulo: 'antisserrilhado do passe final (FXAA)',
      aplicar: () => {
        const p = ctx.perfil();
        pipeline.setQualidade(p.feixes, p.tiltShift, false);
        return () => pipeline.setQualidade(p.feixes, p.tiltShift, p.fxaa);
      },
    },
    {
      // AC4: a nitidez (RCAS) do passe final; só uniform, o programa é o mesmo.
      id: 'nitidez',
      rotulo: 'nitidez do passe final (AC4, RCAS)',
      aplicar: () => trocarOtim({ nitidezFinal: false }),
    },
    {
      id: 'particulas',
      rotulo: 'partículas e respingos',
      aplicar: () => esconderCategoria(cena, 'particulas'),
    },
    {
      // B51c: a microfauna (4 chamadas: pontos, formas com pássaro e sapo 3D, tocas e a da água com o peixe 3D).
      id: 'microfauna',
      rotulo: 'microfauna, com peixe e sapo 3D (B51c)',
      aplicar: () => esconder(cena, (o) => o.name.startsWith('microfauna-')),
    },
    {
      // E3e: o cenário vivo (até 5 chamadas: pontos, vagalumes, formas, asas, rasteira).
      id: 'cenario-vivo',
      rotulo: 'cenário vivo (E3e)',
      aplicar: () => esconder(cena, (o) => o.name.startsWith('cenario-')),
    },
    {
      // R14b: a mancha de ponto dos cogumelos (uma chamada por camada de
      // cogumelo). R14c: a das plantas, dos bichos e da rasteira saiu.
      id: 'mancha-pontos',
      rotulo: 'mancha dos cogumelos (R14b)',
      aplicar: () => esconder(cena, (o) => o.name === 'mancha-cogumelo'),
    },
    {
      // R14b: a sombra do sol das moitas da beira (malha à parte, só no passe de sombra).
      id: 'sombra-moitas-beira',
      rotulo: 'sombra do sol das moitas da beira (R14b)',
      aplicar: () => foraDaSombra(cena, ['moitas']),
    },
    {
      id: 'lobo',
      rotulo: 'lobo (com o pelo pintado do contraste)',
      aplicar: () => {
        const lobo = ctx.lobo();
        return lobo ? esconder(lobo, (o) => o === lobo) : () => {};
      },
    },
  );
  etapas.push(
    { id: 'zoom-perto', rotulo: 'zoom mais perto (ortográfica)', aplicar: () => ctx.chegarPerto(false) },
    { id: 'camera-proxima', rotulo: 'CÂMERA PRÓXIMA (zoom mais perto, perspectiva)', aplicar: () => ctx.chegarPerto(true) },
  );
  etapas.push(...etapasPintura(pipeline));
  for (const dpr of [1.5, 1]) {
    if (pipeline.dpr <= dpr) continue;
    etapas.push({
      id: `dpr-${dpr}`,
      rotulo: `resolução ${String(dpr).replace('.', ',')}× (de ${String(pipeline.dpr).replace('.', ',')}×)`,
      resolucao: true,
      aplicar: () => {
        const antes = pipeline.dpr;
        pipeline.setDpr(dpr);
        return () => {
          if (pipeline.dpr !== antes) pipeline.setDpr(antes);
        };
      },
    });
  }
  return etapas;
}

/** As malhas de flora que são formação da montanha (`rocha_montanha_view`), pelo nome. */
const FORMACOES = /^(flora:)?(Lajes|Pinaculos|Arcos|Rochedos)_/;

/** Uma etapa que zera números do shader da água: na hora e a cada quadro, porque o estilo do quadro os refaz. */
function zerarNaAgua(nomes: readonly NumeroDaAgua[]): Pick<EtapaGpu, 'aplicar' | 'porQuadro'> {
  const zerar = (): void => { for (const n of nomes) luzAgua[n].value = 0; };
  return {
    aplicar: () => {
      const antes = nomes.map((n) => luzAgua[n].value);
      zerar();
      return () => nomes.forEach((n, i) => { luzAgua[n].value = antes[i]; });
    },
    porQuadro: zerar,
  };
}
const CONTATO_DA_AGUA = ['uAguaObstN', 'uAguaEpicentrosN'] as const;
type NumeroDaAgua = 'uAguaObstN' | 'uAguaEpicentrosN' | 'uAguaMarolas' | 'uAguaEspumaForca' | 'uAguaChuvaCamadas';

/** O que o teste guarda no começo e confere no fim (além do desfazer de cada etapa). */
interface Base {
  otim: Record<string, boolean>;
  dpr: number;
  mapa: [number, number, boolean] | null;
  /** Lote 12: os limites da câmera da sombra (a etapa da caixa de antes os troca). */
  caixa: [number, number, number, number] | null;
  autoUpdate: boolean;
  bruma: number;
  espelho: typeof espelho.cada;
}

/**
 * O teste no jogo: o laço chama `quadro(agora)` no começo de cada quadro e,
 * se ele devolver `true`, não faz mais nada (o quadro foi do teste).
 */
export class TesteGpuJogo {
  readonly teste: TesteGpu;
  private base: Base | null = null;
  private registro: Record<string, unknown> | null = null;
  /** O tamanho da tela (px de CSS) no começo do teste. */
  private tela = [0, 0];
  private readonly botao: HTMLButtonElement | null;
  private readonly saida: HTMLElement | null;
  private readonly painel: HTMLElement | null;
  /** Gancho de prova (e2e): chamado uma vez no fim (ou na interrupção), com tudo já restaurado. */
  aoFim: (() => void) | null = null;
  /** AC21: o MAPA DE TESTES roda as etapas com o painel fechado (fechar o painel não cancela). */
  exigirPainel = true;
  /** A carga fixa (o relógio da GPU), que o MAPA DE TESTES mede também nas estações. */
  readonly carga: CargaFixa;
  private cargaMs: CargaDoTeste | null = null;
  private primeiro: ItemTeste | null = null;

  constructor(
    private readonly ctx: ContextoTesteGpu,
    opcoes: OpcoesTesteGpu = OPCOES_PADRAO,
  ) {
    this.carga = new CargaFixa(() => ctx.pipeline.renderer);
    this.teste = new TesteGpu(opcoes);
    this.teste.aoRestaurar = () => this.restaurarBase();
    this.teste.aoMudar = () => this.mostrar();
    this.botao = document.getElementById('testeGpu') as HTMLButtonElement | null;
    this.saida = document.getElementById('testeGpuResultado');
    this.painel = document.getElementById('configPanel');
    this.botao?.addEventListener('click', () => (this.teste.ativo ? this.interromper('cancelado') : this.iniciar()));
    // Outra opção tocada durante o teste: restaura ANTES de a opção agir (fase
    // de captura). Abrir ou fechar uma categoria (`summary`) não mexe em nada.
    this.painel?.addEventListener(
      'click',
      (e) => {
        if (!this.teste.ativo || !(e.target instanceof Element)) return;
        const alvo = e.target.closest('button, input, select');
        if (!alvo || alvo.id === 'testeGpu') return;
        this.interromper(alvo.id === 'configFechar' ? 'painel fechado' : 'outra opção');
      },
      true,
    );
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState !== 'visible') this.interromper('app em segundo plano');
    });
    window.addEventListener('pagehide', () => this.interromper('app fechado'));
    // A tela girou: a base guardada é da orientação antiga. Volta antes de o jogo se ajustar à nova (este ouvinte é o primeiro).
    for (const ev of ['resize', 'orientationchange']) window.addEventListener(ev, () => {
      if (window.innerWidth !== this.tela[0] || window.innerHeight !== this.tela[1]) this.interromper('a tela girou ou mudou de tamanho');
    });
    ctx.pipeline.renderer.domElement.addEventListener('webglcontextlost', () => this.interromper('contexto perdido'));
  }

  get ativo(): boolean {
    return this.teste.ativo;
  }

  /**
   * Começa (o laço parte do próximo quadro). `opcoes` só para a prova no
   * navegador; `soEtapas` (MAPA DE TESTES) escolhe as etapas, na ordem dela.
   */
  iniciar(opcoes?: Partial<OpcoesTesteGpu>, soEtapas?: readonly string[]): void {
    if (this.teste.ativo) return;
    // Lote 6: blocos intercalados; a prova no navegador pode pedir outro tamanho
    // (e o roteiro curto do MAPA DE TESTES, a sequência sem blocos: `null`).
    this.teste.opcoes.intercalado = { ...INTERCALADO_PADRAO };
    this.teste.opcoes.rajada = RAJADA_PADRAO;
    this.teste.opcoes.cargas = 0;
    if (opcoes) Object.assign(this.teste.opcoes, opcoes);
    const sol = this.ctx.sol();
    const u = this.ctx.pipeline.uniforms;
    this.base = {
      otim: Object.fromEntries(CHAVES_OTIM.map((k) => [k, OTIM[k]])),
      dpr: this.ctx.pipeline.dpr,
      mapa: sol ? [sol.shadow.mapSize.x, sol.shadow.mapSize.y, OTIM.sombraD16] : null,
      caixa: sol ? [sol.shadow.camera.left, sol.shadow.camera.right, sol.shadow.camera.top, sol.shadow.camera.bottom] : null,
      autoUpdate: this.ctx.pipeline.renderer.shadowMap.autoUpdate,
      bruma: u.uBrumaForca.value as number,
      espelho: espelho.cada,
    };
    // Como a sombra: o espelho de plantas refeito em todo desenho, com a conta de quem gira.
    espelho.cada = { girando: 1, andando: 1, parado: 1 };
    espelho.comoGirando = true;
    GUARDAR_BLOCOS.value = true;
    this.registro = null;
    this.cargaMs = this.primeiro = null;
    const todas = this.etapas(), etapas = soEtapas ? soEtapas.flatMap((id) => todas.filter((e) => e.id === id)) : todas;
    this.andantes = new Set(etapas.filter((e) => e.andando).map((e) => e.id));
    this.passo = 0;
    this.tela = [window.innerWidth, window.innerHeight];
    this.teste.iniciar(etapas, performance.now());
  }

  interromper(motivo: string): void {
    this.teste.interromper(motivo, performance.now());
  }

  /** Começo do quadro do jogo. `true`: o quadro foi do teste (o jogo não anda). */
  quadro(agora: number): boolean {
    if (!this.teste.ativo) return false;
    const ctx = this.ctx;
    if (this.exigirPainel && this.painel && !this.painel.classList.contains('on')) {
      this.interromper('painel fechado');
      return false;
    }
    try {
      const item = this.teste.quadro(agora, ctx.estavel()), cargas = this.teste.opcoes.cargas ?? 0;
      if (!item) {
        if (!this.cargaMs || this.teste.estado !== 'fim') return false;
        this.cargaMs.fim = cargaDe(this.carga.serie(cargas));
        return true;
      }
      this.primeiro ??= item;
      // Logo depois da referência longa: a carga do começo pega o relógio em que ela foi medida, não o de antes de ele subir.
      if (cargas && !this.cargaMs && item !== this.primeiro) this.cargaMs = { inicio: cargaDe(this.carga.serie(cargas)), fim: null };
      ctx.prepararQuadro();
      item.etapa?.porQuadro?.();
      const anda = item.etapa ? item.etapa.andando === true : item.par !== undefined && this.andantes.has(item.par);
      const gl = ctx.pipeline.renderer.getContext(), rajada = Math.max(1, this.teste.opcoes.rajada ?? 1);
      const t0 = performance.now();
      for (let k = 0; k < rajada; k++) {
        if (!item.etapa?.sombraGuardada && !anda) ctx.invalidarSombra('teste_gpu');
        const volta = anda ? this.darPasso() : null;
        try {
          ctx.pipeline.render(ctx.cena, ctx.camera());
        } finally {
          volta?.();
        }
      }
      const t1 = performance.now();
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, PIXEL);
      const t2 = performance.now();
      // AC17: o aquecimento do item só fecha com os programas prontos.
      this.teste.registrar((t1 - t0) / rajada, (t2 - t0) / rajada, programasProntos(ctx.pipeline.renderer));
      this.mostrarProgresso(agora);
      return true;
    } catch (e) {
      console.error('TESTE DE GPU: erro, estado restaurado', e);
      this.teste.falhou(e, performance.now());
      return false;
    }
  }

  /** AC2: as etapas `andando` (as referências delas também andam) e o passo do vaivém. */
  private andantes = new Set<string>();
  private passo = 0;

  /**
   * AC2: a câmera e a sombra (luz e alvo) andam juntas no vaivém fixo do
   * quadro `passo` — 0,1 u por quadro (~6 u/s, o lobo correndo) até 6 u e de
   * volta, na diagonal do chão —; devolve o desfazer (a pose parada volta).
   */
  private darPasso(): () => void {
    const k = this.passo++ % 120;
    const d = (k < 60 ? k : 120 - k) * 0.1 * Math.SQRT1_2;
    const cam = this.ctx.camera();
    const sol = this.ctx.sol();
    const mover = (s: number): void => {
      cam.position.x += d * s;
      cam.position.z += d * s;
      cam.updateMatrixWorld();
      if (sol) {
        sol.position.x += d * s;
        sol.position.z += d * s;
        sol.target.position.x += d * s;
        sol.target.position.z += d * s;
        sol.updateMatrixWorld();
        sol.target.updateMatrixWorld();
      }
    };
    mover(1);
    return () => mover(-1);
  }

  /** As etapas que valem agora, na ordem do teste (também a prova de que cada uma tira algo do quadro). */
  etapas(): EtapaGpu[] {
    return etapasDoJogo(this.ctx);
  }

  /** Quadro parado avulso (prova no navegador): o estilo refeito e a cena desenhada, sem medir. */
  desenharParado(): void {
    this.ctx.prepararQuadro();
    this.ctx.pipeline.render(this.ctx.cena, this.ctx.camera());
  }

  /** `teste_gpu` do COPIAR REGISTRO (null se o teste nunca rodou). */
  paraRegistro(): Record<string, unknown> | null {
    if (this.teste.estado === 'parado') return null;
    return { ...(this.registro ?? {}), ...this.teste.paraRegistro(), ...(this.cargaMs ? { carga_ms: this.cargaMs } : {}) };
  }

  private restaurarBase(): void {
    const b = this.base;
    const ctx = this.ctx;
    if (b) {
      for (const k of CHAVES_OTIM) if (OTIM[k] !== b.otim[k]) OTIM[k] = b.otim[k];
      if (ctx.pipeline.dpr !== b.dpr) ctx.pipeline.setDpr(b.dpr);
      if (b.mapa !== null) trocarMapa(ctx.sol(), b.mapa[0], b.mapa[1], b.mapa[2]);
      const cam = ctx.sol()?.shadow.camera;
      if (cam && b.caixa !== null) {
        [cam.left, cam.right, cam.top, cam.bottom] = b.caixa;
        cam.updateProjectionMatrix();
      }
      soltarMapasGuardados();
      espelho.cada = b.espelho;
      espelho.comoGirando = false;
      GUARDAR_BLOCOS.value = false;
      ctx.pipeline.renderer.shadowMap.autoUpdate = b.autoUpdate;
      ctx.pipeline.uniforms.uBrumaForca.value = b.bruma;
      this.base = null;
    }
    ctx.invalidarSombra('teste_gpu');
    const quebrados = programasQuebrados(ctx.pipeline.renderer), etapas = etapasQuebradas(ctx.pipeline.renderer);
    this.registro = { ...ctx.dadosRegistro(), ...(quebrados.length ? { programas_quebrados: quebrados } : {}), ...(etapas.length ? { etapas_quebradas: etapas } : {}) };
    ctx.aoTerminar();
  }

  private ultimoProgresso = 0;
  private mostrarProgresso(agora: number): void {
    if (agora - this.ultimoProgresso < 250) return;
    this.ultimoProgresso = agora;
    this.mostrar();
  }

  /** Botão e área do resultado: progresso durante, tabela e texto no fim. */
  private mostrar(): void {
    const t = this.teste;
    if (this.botao) {
      const p = t.progresso;
      this.botao.textContent = t.ativo ? `CANCELAR TESTE (${Math.min(p.feito + 1, p.total)}/${p.total})` : 'TESTE DE GPU';
      this.botao.classList.toggle('on', t.ativo);
    }
    const s = this.saida;
    if (!s) return;
    s.hidden = false;
    s.replaceChildren();
    if (t.ativo) {
      const p = t.progresso;
      linha(s, `medindo ${p.rotulo}… (alguns minutos; fechar o painel cancela)`);
      return;
    }
    if (!t.ativo && t.estado !== 'parado') {
      const fim = t.estado === 'fim';
      if (!fim) linha(s, `interrompido (${t.motivo ?? '—'}); o jogo foi restaurado.`);
      const r = t.resultado;
      if (r) {
        const tab = document.createElement('table');
        const cab = tab.insertRow();
        const comFaixa = r.etapas.some((e) => e.faixa_ms);
        for (const c of ['desligado', 'ms', 'dif', '% quadro', ...(comFaixa ? ['faixa'] : [])]) {
          const th = document.createElement('th');
          th.textContent = c;
          cab.appendChild(th);
        }
        const ref = tab.insertRow();
        for (const c of ['referência', fmt(r.ref_ms), '', '100', ...(comFaixa ? [''] : [])]) ref.insertCell().textContent = c;
        for (const e of r.etapas) {
          const row = tab.insertRow();
          const faixa = e.faixa_ms ? [`${fmt(-e.faixa_ms[1], true)} a ${fmt(-e.faixa_ms[0], true)}`] : comFaixa ? [''] : [];
          for (const c of [e.rotulo, fmt(e.ms), fmt(-e.dif_ms, true), fmt(e.pct), ...faixa]) row.insertCell().textContent = c;
        }
        s.appendChild(tab);
        for (const l of textoResultado(r)) linha(s, l);
        linha(s, 'O resultado vai em teste_gpu no COPIAR REGISTRO.');
      }
      const aoFim = this.aoFim;
      this.aoFim = null;
      aoFim?.();
    }
  }
}

function fmt(v: number, sinal = false): string {
  if (!Number.isFinite(v)) return '—';
  const t = v.toFixed(1).replace('.', ',');
  return sinal && v > 0 ? `+${t}` : t;
}

function linha(pai: HTMLElement, texto: string): void {
  const d = document.createElement('div');
  d.textContent = texto;
  pai.appendChild(d);
}
