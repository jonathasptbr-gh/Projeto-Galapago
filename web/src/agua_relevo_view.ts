/** Lâmina temporária da água da simulação (chuva, emissão do corpo, escorrimento) sobre o
 * relevo do jogo, e o material de borda orgânica que ela divide com os lagos.
 *
 * - A malha usa a MESMA treliça do terreno (2 vértices por célula, diagonal
 *   NW–SE) e os vértices são compartilhados entre células;
 * - a profundidade e o nível são interpolados entre os CENTROS das células
 *   (bilinear), então a água varia de vértice em vértice, não de célula em
 *   célula;
 * - a altura de cada vértice é `max(chão + película, min(nível, chão +
 *   profundidade))`: a água parada fica plana no nível dela e a que escorre
 *   acompanha a encosta logo acima do chão — nada flutua além da própria
 *   profundidade, nada é cortado em degrau;
 * - a borda sai da distância à margem (`margemAgua`, ver `sim/agua_margem`),
 *   que o fragmento recorta por pixel; a cobertura do vértice (0..1) é só a
 *   mistura com a lâmina fixa de rio e lago ao lado.
 *
 * O mar continua com a sua malha/textura por chunk.
 */
import * as THREE from 'three';
import type { Agua } from './sim/agua';
import { alturaChao } from './sim/mapa/altura_jogo';
import type { MapaGerado } from './sim/mapa/janela';
import { RESOLUCAO_RELEVO, aguaComBordaEm, aguaFixaEm, turbidezDoRelevo, type AguaFixa } from './sim/mapa/relevo';
import { pesoAguaEditavel, type CampoEditavel } from './sim/mapa/edicao_relevo';
import { raioDoCanto } from './camera_vista';
import { ESTILO_PADRAO, type EstiloAgua } from './estilo';
import type { FluidezAgua, ModoReflexo } from './qualidade';
import { MARGEM_MAX } from './sim/agua_margem';
import {
  AVANCO_MAX_GLSL, BEIRA_VIVA_GLSL, atualizarBeiraViva, definirCheiaDaBeira, definirOndaDoPerfil, uniformsBeira,
} from './beira_viva_view';
import { pesoCheia } from './sim/chuva_agua';
import { FOLGA_LAMA_AGUA, FOLGA_LAMINA } from './sim/relevo';
import { fracao } from './sim/cfg';
import { clamp01 } from './sim/rng';
import { R48 } from './sim/mapa/hidrografia';
import { R48_ONDA_GLSL, r48Agua } from './r48_ensaio';
import { texturaDaCaustica } from './agua_caustica';
import type { Pipeline } from './render';
import { desenharEspelho, GLSL_ESPELHO, recomecarEspelho, uniformsDoEspelho } from './agua_espelho';
import { corpoRefletido, desenharCorpoNaAgua, GLSL_CORPO_REFLETIDO } from './agua_reflexo_corpo';
import { algumaComRaio, desenharRaioDaAgua, GLSL_GUARDAR_RAIO, GLSL_LER_RAIO, raioDaAgua, VERTICE_DO_RAIO } from './agua_raio_passe';
import { GLSL_CORRENTEZA, LACO_OBSTACULOS, LACO_RASTRO, MAX_OBSTACULOS_AGUA, PEDRAS_DO_VERTICE } from './agua_correnteza';
import { criarRastroNaTela, rastroNaTela } from './sim/agua_rastro';
import { BEIRA_CHEIA, LIMIAR_MARGEM_POCA, celulaDaCheia, fluxoVisualGrade, profundidadeCheia, zonaDaCheia, coberturaNaCheia, obraMargemDaGrade, misturarFluxos, pesoEmpocada, profundidadePlana,
  relaxarProfundidade,
  suavizarProfundidade } from './sim/agua_poca';
import { fluxoVisual, MAX_EPICENTROS_AGUA, type BocaPluma, type EpicentroAgua, type ObstaculoNoCorte } from './sim/agua_fluidez';

/** Os 8 vizinhos de um vértice da treliça (em passos da treliça). */
const VIZINHOS_TRELICA: ReadonlyArray<readonly [number, number]> = [
  [1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1],
];
/** Profundidade abaixo da qual a célula conta como seca para o desenho. */
export const LIMIAR_POCA = 0.005;
/** Folga da película acima do chão (evita disputa de profundidade com a malha). */
export const PELICULA = 0.012;
/**
 * A7b: intervalo (s) entre conferir se a malha das poças se refaz. A profundidade desenhada
 * relaxa para a da simulação (`relaxarProfundidade`), então cada refazer
 * muda pouco e a borda não salta.
 */
export const INTERVALO_POCAS = 0.15;
/** DO1: o quanto a lâmina anda (u) antes de a malha se refazer, e a idade (s) em que ela se refaz de todo modo. */
export const MUDANCA_POCAS = 0.003;
export const IDADE_POCAS = 1;

/** Alguma célula da região andou mais que `MUDANCA_POCAS` entre a lâmina da malha e a de agora? A película que cruza o limiar com menos que isso espera a idade. */
export function mudouPocas(daMalha: ArrayLike<number>, agora: ArrayLike<number>, largura: number, regiao?: RegiaoPocas): boolean {
  const altura = agora.length / largura;
  // Os cantos da malha leem uma célula além da região.
  const x0 = Math.max(0, (regiao?.x0 ?? 0) - 1), x1 = Math.min(largura, (regiao?.x1 ?? largura) + 1);
  const z0 = Math.max(0, (regiao?.z0 ?? 0) - 1), z1 = Math.min(altura, (regiao?.z1 ?? altura) + 1);
  for (let z = z0; z < z1; z++) {
    for (let i = z * largura + x0; i < z * largura + x1; i++) if (Math.abs(daMalha[i] - agora[i]) > MUDANCA_POCAS) return true;
  }
  return false;
}

const RASA = new THREE.Color('#4f9bc0');
const FUNDA = new THREE.Color('#245f86');
/** Destaque discreto da crista e espuma; não muda forma, vida nem teto da normal. */
const DESTAQUE_RASTRO = 1.15;
/** B45c: quanto a cor da espuma e a luz que a acende vão para o neutro (0 = a 0.1.106). */
export const ESPUMA_BRANCA = 0.7;
/**
 * B45d (TG1: a espuma parecia transparente/sutil demais): o quanto a
 * cor dela sobe (× a luz que a acende), sem mudar forma, cobertura nem movimento.
 */
export const ESPUMA_BRILHO = 1.18;
/**
 * B45d: os riscos orgânicos da correnteza (as linhas que mudam o tempo todo)
 * vão este tanto da cor da espuma para a da água no pixel — o meio-termo, um
 * pouco mais suave. Só onde o risco é a espuma do pixel (a da beira, das
 * pedras e da corredeira fica inteira).
 */
export const RISCOS_SUAVE = 0.35;
/** Desvio da refração (fração da tela) por unidade de `refracao` e de inclinação da onda. */
const FORCA_REFRACAO = 0.12;

/**
 * Reflexo por tela (A3), por modo: passos do raio na cena, passos de refino por
 * bisseção no acerto e alcance (unidades de mundo ao longo do raio refletido; as
 * árvores mais altas ficam a ~10 u acima da água). `ceu` = só o céu pintado.
 */
const MODOS_REFLEXO: Readonly<Record<ModoReflexo, { passos: number; refino: number; alcance: number }>> = {
  cheio: { passos: 16, refino: 6, alcance: 14 },
  reduzido: { passos: 12, refino: 3, alcance: 10 },
  ceu: { passos: 0, refino: 0, alcance: 0 },
};

/**
 * DO1: ao refinar, a sobra de profundidade que o trecho que falta ainda desfaz, por unidade
 * de raio. Acima disso é a borda de um objeto, não um acerto, e o refino para ali.
 */
const SUBIDA_DO_ACERTO = 8;

/** O nome do material das lâminas que se veem. */
const NOME_LAMINA = 'agua_contorno';

/** O quanto da onda sobra no reflexo com a nitidez no máximo. */
const CALMA_NITIDA = 0.35;

// Os dois materiais (rio fixo por chunk e grade editável) dividem estes
// uniformes. A animação corre na GPU, sem reconstruir malha a cada quadro.
export const luzAgua = {
  uAguaTempo: { value: 0 },
  uAguaLuz: { value: new THREE.Color(1, 1, 1) },
  uAguaCeu: { value: new THREE.Color('#8eabc1') },
  // A cor do vértice codifica a profundidade na reta rasa→funda da malha;
  // cada material informa os extremos próprios (poça ≠ lago).
  uAguaRasa: { value: new THREE.Color(ESTILO_PADRAO.agua.rasa) },
  uAguaFunda: { value: new THREE.Color(ESTILO_PADRAO.agua.funda) },
  uAguaEspuma: { value: new THREE.Color(ESTILO_PADRAO.agua.espuma) },
  uAguaEspumaForca: { value: ESTILO_PADRAO.agua.espumaForca },
  uAguaReflexo: { value: ESTILO_PADRAO.agua.reflexo },
  // Transparência e profundidade (A2): a cena opaca copiada antes da primeira
  // lâmina (`copiarFundoAgua`), o tamanho dela em pixels e a absorção por
  // unidade de caminho na água (r, g, b).
  tAguaFundo: { value: null as THREE.Texture | null },
  uAguaTela: { value: new THREE.Vector2(1, 1) },
  uAguaRefracao: { value: 0 },
  uAguaRefracaoForca: { value: ESTILO_PADRAO.agua.refracao * FORCA_REFRACAO },
  uAguaAbsorcao: { value: new THREE.Vector3(...ESTILO_PADRAO.agua.absorcao) },
  uAguaCausticas: { value: ESTILO_PADRAO.agua.causticas },
  // A rede da cáustica (`agua_caustica`), posta na 1ª compilação da lâmina.
  tAguaCaustica: { value: null as THREE.Texture | null },
  // A6: água parada e turva do pântano (cor do corpo e absorção), pela turbidez do vértice.
  uAguaTurva: { value: new THREE.Color(ESTILO_PADRAO.agua.turva) },
  uAguaAbsorcaoTurva: { value: new THREE.Vector3(...ESTILO_PADRAO.agua.absorcaoTurva) },
  // Reflexo por tela (A3). `tAguaProf` é a profundidade da cena copiada junto do
  // fundo (a água não pode ler a do alvo em uso). A câmera ortográfica do quadro
  // (posição, base, meia tela, near/far) leva o ponto do mundo ao pixel e de volta;
  // o raio refletido tem `uAguaRefPassos` passos (0 = só o céu pintado), refino,
  // alcance e nitidez. `uAguaZenite` e `uAguaCeu` (horizonte) pintam o céu.
  tAguaProf: { value: null as THREE.Texture | null },
  ...raioDaAgua,
  // DS7: o animal do jogador na poça e na cheia, que não andam o raio.
  ...corpoRefletido,
  ...uniformsDoEspelho,
  uAguaCamPos: { value: new THREE.Vector3(0, 20, 10) },
  uAguaCamDir: { value: new THREE.Vector3(0, -0.78, -0.62) },
  uAguaCamDireita: { value: new THREE.Vector3(1, 0, 0) },
  uAguaCamCima: { value: new THREE.Vector3(0, 0.62, -0.78) },
  uAguaMeiaTela: { value: new THREE.Vector2(1, 1) },
  uAguaOlho: { value: 0 },
  uAguaPlano: { value: new THREE.Vector2(1, 200) },
  uAguaRefPassos: { value: 0 },
  uAguaRefRefino: { value: 0 },
  uAguaRefAlcance: { value: MODOS_REFLEXO.cheio.alcance },
  uAguaRefNitidez: { value: ESTILO_PADRAO.agua.reflexoNitidez },
  uAguaZenite: { value: new THREE.Color('#78b4cf') },
  // B2: direções reais e radiâncias separadas, nunca a luz ambiente misturada.
  uAguaAstroSol: { value: new THREE.Vector3(0, 1, 0) },
  uAguaAstroLua: { value: new THREE.Vector3(0, 1, 0) },
  uAguaBrilhoSol: { value: new THREE.Color(0, 0, 0) },
  uAguaBrilhoLua: { value: new THREE.Color(0, 0, 0) },
  uAguaBrilho: { value: ESTILO_PADRAO.agua.brilho },
  uAguaRaioSol: { value: 0.0133 },
  uAguaRaioLua: { value: 0.0107 },
  // Fluidez (A5): densidade dos anéis de chuva (0 = sem chuva) e camadas pelo
  // perfil; marolas do lago (0/1); criatura (x, z, anéis; w sem uso) e a direção
  // do movimento; rochas/troncos da margem (x, z, raio), os N mais perto.
  uAguaChuva: { value: 0 },
  // A7c: a casca de lama do chão (relevo_view) levanta `(1 − smoothstep(N))·G·lama`
  // sobre o terreno; a lâmina com contorno sobe o MESMO tanto (mais uma folga),
  // senão a poça rasa some sob a lama e a funda corta a casca em polígonos
  // retos (a casca é deslocada por vértice, 1 por célula). O splat é o do
  // chão, copiado por `atualizarLuzDaAgua` (ver `ligarSplatAgua`).
  tAguaSplat: { value: null as THREE.Texture | null },
  uAguaSplatOrigem: { value: new THREE.Vector2(0, 0) },
  uAguaSplatTam: { value: new THREE.Vector2(1, 1) },
  uAguaLama: { value: 0 },
  uAguaSplatNeve: { value: new THREE.Vector2(0.18, 0.55) },
  uAguaChuvaCamadas: { value: 2 },
  uAguaMarolas: { value: 1 },
  uAguaCriatura: { value: new THREE.Vector4(0, 0, 0, 0) },
  uAguaCriaturaDir: { value: new THREE.Vector2(0, 1) },
  uAguaEpicentros: { value: Array.from({ length: MAX_EPICENTROS_AGUA }, () => new THREE.Vector4()) },
  uAguaEpicentrosN: { value: 0 },
  // (força, idade em s) de cada ponto; força negativa: o anel de uma ação.
  uAguaEpicentrosDir: { value: Array.from({ length: MAX_EPICENTROS_AGUA }, () => new THREE.Vector2()) },
  // Os dois de cima levam a lista de `rastroNaTela`, e este o círculo em volta dos braços.
  uAguaBracosCaixa: { value: new THREE.Vector3(0, 0, -1) },
  // Patas (x, z) da criatura, duas por vec4: o contato parado tem a forma delas.
  uAguaPatas: { value: [new THREE.Vector4(), new THREE.Vector4()] },
  uAguaObstN: { value: 0 },
  // O círculo em volta da seção (centro e raio): por ele, o vértice e o pixel descartam a pedra longe.
  uAguaObstCirculo: { value: Array.from({ length: MAX_OBSTACULOS_AGUA }, () => new THREE.Vector3()) },
  // A cápsula do corte e a correnteza de cada obstáculo.
  uAguaObstSeg: { value: Array.from({ length: MAX_OBSTACULOS_AGUA }, () => new THREE.Vector4()) },
  uAguaObstFlu: { value: Array.from({ length: MAX_OBSTACULOS_AGUA }, () => new THREE.Vector4()) },
  // O raio na ponta b e a marca das pontas a e b.
  uAguaObstPonta: { value: Array.from({ length: MAX_OBSTACULOS_AGUA }, () => new THREE.Vector3(0, 1, 1)) },
};

/**
 * Fundo da água (A2/A3): a `Pipeline` guarda a textura no tamanho do alvo da
 * cena e zera `copiado` a cada quadro; a primeira lâmina de lago desenhada copia
 * ali o que já está no alvo (a cena opaca), uma vez por quadro. A3: junto vai a
 * profundidade da cena (`alvoProf` existe só para guardar essa cópia).
 */
export interface FundoAgua {
  textura: THREE.FramebufferTexture;
  profundidade?: THREE.DepthTexture | null;
  alvoProf?: THREE.WebGLRenderTarget | null;
  copiado: boolean;
}
let fundoAgua: FundoAgua | null = null;
let refracaoLigada = true;
let reflexoModo: ModoReflexo = 'cheio';

/** A profundidade já foi copiada neste quadro (zera junto com `copiado`). */
let profundidadeCopiada = false;
let causticasEstilo = ESTILO_PADRAO.agua.causticas;
let causticasLigadas = true;
let obstaculosPerfil = MAX_OBSTACULOS_AGUA;
let epicentrosPerfil = MAX_EPICENTROS_AGUA;

/** Quantos obstáculos o perfil atual desenha (main escolhe os mais perto). */
export function obstaculosDoPerfilAgua(): number {
  return obstaculosPerfil;
}

/**
 * Fluidez por quadro (A5), só uniforms: a densidade da chuva (`densidadeAneisChuva`),
 * o rastro da criatura (`rastroCriatura`) com posição/direção de mundo e os
 * obstáculos já escolhidos (`obstaculosPerto`).
 */
export interface FluidezQuadro {
  chuva: number;
  criatura: { x: number; z: number; aneis: number; dirX: number; dirZ: number } | null;
  obstaculos: readonly ObstaculoNoCorte[];
  epicentros?: readonly EpicentroAgua[];
  /** A ponta do rastro (o corpo agora) e o relógio da água. */
  ponta?: EpicentroAgua | null;
  tempo?: number;
  /** Quatro patas em mundo (x0, z0, …, x3, z3), dos ossos do modelo. */
  patas?: readonly number[];
}

const rastroV = criarRastroNaTela();
/** Os anéis das ações e os braços do V do animal, nos uniforms dos epicentros. */
function escreverRastro(f: FluidezQuadro): void {
  const { n, pontos: p, info, caixa } = rastroNaTela(f.epicentros ?? [], f.ponta ?? null, f.tempo ?? luzAgua.uAguaTempo.value, epicentrosPerfil, rastroV);
  luzAgua.uAguaEpicentrosN.value = n;
  for (let i = 0; i < n; i++) {
    luzAgua.uAguaEpicentros.value[i].fromArray(p, i * 4);
    luzAgua.uAguaEpicentrosDir.value[i].set(info[i * 2] * DESTAQUE_RASTRO, info[i * 2 + 1]);
  }
  luzAgua.uAguaBracosCaixa.value.set(caixa[0], caixa[1], caixa[2]);
}

export function atualizarFluidezAgua(f: FluidezQuadro): void {
  luzAgua.uAguaChuva.value = clamp01(f.chuva);
  const c = f.criatura;
  if (c) {
    luzAgua.uAguaCriatura.value.set(c.x, c.z, c.aneis, 0);
    const l = Math.hypot(c.dirX, c.dirZ);
    if (l > 1e-4) luzAgua.uAguaCriaturaDir.value.set(c.dirX / l, c.dirZ / l);
    // As patas só valem com anéis (o shader as lê dentro de `uAguaCriatura.z > 0`).
    if (c.aneis > 0) {
      const [p0, p1] = luzAgua.uAguaPatas.value;
      const p = f.patas;
      if (p?.length === 8) {
        p0.set(p[0], p[1], p[2], p[3]);
        p1.set(p[4], p[5], p[6], p[7]);
      } else {
        // Sem ossos: a pegada do corpo orientada pela direção (frente ±0,34, lado ±0,18).
        const d = luzAgua.uAguaCriaturaDir.value;
        const fx = d.x * 0.34, fz = d.y * 0.34, lx = -d.y * 0.18, lz = d.x * 0.18;
        p0.set(c.x + fx + lx, c.z + fz + lz, c.x + fx - lx, c.z + fz - lz);
        p1.set(c.x - fx + lx, c.z - fz + lz, c.x - fx - lx, c.z - fz - lz);
      }
    }
  } else {
    luzAgua.uAguaCriatura.value.z = 0;
  }
  escreverRastro(f);
  const n = Math.min(obstaculosPerfil, f.obstaculos.length);
  for (let i = 0; i < n; i++) {
    // A cápsula da seção na linha d'água, e a força pela parte de fora no
    // tamanho da direção (sem correnteza, (0, 1) × força).
    const { cap: c, forca, corr: r } = f.obstaculos[i];
    luzAgua.uAguaObstSeg.value[i].set(c.ax, c.az, c.bx, c.bz);
    const m = Math.max(0.02, Math.min(1, forca));
    const temCorr = !!r && Math.hypot(r.fx, r.fz) > 1e-6;
    luzAgua.uAguaObstFlu.value[i].set((temCorr ? r.fx : 0) * m, (temCorr ? r.fz : 1) * m, r?.v ?? 0, c.r);
    luzAgua.uAguaObstCirculo.value[i].set((c.ax + c.bx) / 2, (c.az + c.bz) / 2, Math.hypot(c.bx - c.ax, c.bz - c.az) / 2 + Math.max(c.r, c.rb ?? c.r));
    luzAgua.uAguaObstPonta.value[i].set(c.rb ?? c.r, c.ma ?? 1, c.mb ?? 1);
  }
  luzAgua.uAguaObstN.value = n;
}

export function ligarFundoAgua(f: FundoAgua | null): void {
  fundoAgua = f;
}

/**
 * Perfil de qualidade: a refração só no ALTA; as cáusticas cortam no BAIXA; o
 * reflexo por tela é cheio no ALTA e só céu no MÉDIA e no BAIXA. Só uniforms.
 */
export function configurarQualidadeAgua(
  refracao: boolean, causticas: boolean, reflexo: ModoReflexo = 'cheio',
  fluidez: FluidezAgua = { aneisChuva: 2, obstaculos: MAX_OBSTACULOS_AGUA, epicentros: MAX_EPICENTROS_AGUA, marolas: true },
): void {
  luzAgua.uAguaChuvaCamadas.value = Math.max(0, Math.min(2, fluidez.aneisChuva));
  luzAgua.uAguaMarolas.value = fluidez.marolas ? 1 : 0;
  // R7: a ondulação da margem anda com as marolas (ALTA e MÉDIA); no BAIXA, parada.
  definirOndaDoPerfil(fluidez.marolas);
  epicentrosPerfil = Math.max(0, Math.min(MAX_EPICENTROS_AGUA, fluidez.epicentros));
  obstaculosPerfil = Math.max(0, Math.min(MAX_OBSTACULOS_AGUA, fluidez.obstaculos));
  refracaoLigada = refracao;
  causticasLigadas = causticas;
  reflexoModo = reflexo;
  luzAgua.uAguaCausticas.value = causticas ? causticasEstilo : 0;
  if (!refracao) luzAgua.uAguaRefracao.value = 0;
  if (reflexo === 'ceu') luzAgua.uAguaRefPassos.value = 0;
}

/**
 * Câmera ortográfica do quadro para o shader: posição, base (direita, cima,
 * direção de visão), meia tela em unidades de mundo e near/far — o mesmo que o
 * passe do estilo usa para ir do pixel ao ponto do mundo (`render.ts`).
 */
function atualizarCameraAgua(camera: THREE.Camera): void {
  const m = camera.matrixWorld.elements;
  luzAgua.uAguaCamPos.value.set(m[12], m[13], m[14]);
  luzAgua.uAguaCamDireita.value.set(m[0], m[1], m[2]).normalize();
  luzAgua.uAguaCamCima.value.set(m[4], m[5], m[6]).normalize();
  luzAgua.uAguaCamDir.value.set(-m[8], -m[9], -m[10]).normalize();
  const o = camera as THREE.OrthographicCamera;
  const olho = (camera as { olho?: number }).olho ?? Infinity;
  luzAgua.uAguaOlho.value = Number.isFinite(olho) ? olho : 0;
  luzAgua.uAguaMeiaTela.value.set((o.right - o.left) / (2 * o.zoom), (o.top - o.bottom) / (2 * o.zoom));
  luzAgua.uAguaPlano.value.set(o.near, o.far);
}

/** O material do passe do raio: a vista e o relevo são os da lâmina fixa. A das poças e da cheia não anda o raio. */
let raioDaFixa: THREE.Material | null = null;
function materialDoRaio(m: THREE.Material): THREE.Material | null {
  return m.name === NOME_LAMINA && m.defines && 'BEIRA_VIVA' in m.defines ? (raioDaFixa ??= materialAguaRasa(undefined, { fixa: true, soRaio: true })) : null;
}

/** Algum rio ou lago desenhável da cena (mesmo fora da tela) anda o raio? Na cheia, nenhum: a lâmina da grade os cobre. */
export function algumRaioNaCena(cena: THREE.Object3D): boolean {
  let tem = false;
  cena.traverseVisible((o) => {
    const m = (o as THREE.Mesh).material as THREE.Material | undefined;
    tem ||= !!m?.visible && !!materialDoRaio(m);
  });
  return tem;
}

/** Ligado só pelas etapas `agua-espelho*`: a lâmina lê o espelho de plantas, sem raio, sem o passe do animal e sem a cópia da profundidade. */
let peloEspelho = false;
/** Troca o reflexo de toda a água da cena pelo espelho de plantas (`agua_espelho`); devolve o desfazer. */
export function trocarReflexoPeloEspelho(cena: THREE.Object3D, pipeline: Pick<Pipeline, 'renderer' | 'antesDaCena'>): () => void {
  const materiais = new Set<THREE.Material>();
  const laminas = (): THREE.Mesh[] => {
    const vistas: THREE.Mesh[] = [];
    cena.traverseVisible((o) => { if (((o as THREE.Mesh).material as THREE.Material | undefined)?.name === NOME_LAMINA && ((o as THREE.Mesh).material as THREE.Material).visible) vistas.push(o as THREE.Mesh); });
    return vistas;
  };
  cena.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.Material | undefined; if (m?.name === NOME_LAMINA) materiais.add(m); });
  const vestir = (sim: boolean): void => materiais.forEach((m) => {
    if (sim) (m.defines ??= {}).AGUA_ESPELHO = '';
    else delete m.defines!.AGUA_ESPELHO;
    m.needsUpdate = true;
  });
  vestir(peloEspelho = true);
  recomecarEspelho();
  pipeline.antesDaCena = (c, camera, w, h) => desenharEspelho(pipeline.renderer, c, camera, w, h, laminas, luzAgua.uAguaZenite.value);
  return () => {
    vestir(peloEspelho = false);
    pipeline.antesDaCena = null;
  };
}

/** Alguma lâmina do quadro reflete o animal pelo modelo espelhado (`agua_reflexo_corpo`)? A do raio já o acha na cena. */
function algumaSemRaio(renderer: THREE.WebGLRenderer, cena: THREE.Scene): boolean {
  return renderer.renderLists.get(cena, 0).transparent.some(({ material: m }) => m?.name === NOME_LAMINA && !materialDoRaio(m));
}
const CAMERA_DA_AGUA = {
  pos: luzAgua.uAguaCamPos.value, dir: luzAgua.uAguaCamDir.value, direita: luzAgua.uAguaCamDireita.value,
  cima: luzAgua.uAguaCamCima.value, meiaTela: luzAgua.uAguaMeiaTela.value,
  get olho() { return luzAgua.uAguaOlho.value; },
};

/**
 * `onBeforeRender` das lâminas de lago/rio: na primeira do quadro, copia o alvo
 * atual (só a cena opaca e o que veio antes) para o fundo e, para o reflexo por
 * tela, também a profundidade — as duas antes de a água desenhar, então ela as
 * lê sem laço de leitura/escrita no alvo em uso. A câmera é a do quadro (matriz
 * já atualizada), então o raio cai exatamente no pixel. Fora do alvo da cena
 * (tamanho diferente), sem câmera ortográfica ou sem a cópia, desliga a
 * refração e o raio naquele desenho; o reflexo cai no céu pintado.
 */
export function copiarFundoAgua(
  renderer: THREE.WebGLRenderer,
  cena?: THREE.Object3D,
  camera?: THREE.Camera,
): void {
  // Também no BAIXA: a direção ortográfica do céu não pode ficar presa ao
  // quadro anterior quando a câmera gira (o renderer já atualizou a matriz).
  if (camera) atualizarCameraAgua(camera);
  const f = fundoAgua;
  const alvo = renderer.getRenderTarget();
  const img = f?.textura.image as { width: number; height: number } | undefined;
  const querReflexo = reflexoModo !== 'ceu';
  if (!f || !img || !(refracaoLigada || querReflexo) || !alvo || alvo.width !== img.width || alvo.height !== img.height) {
    luzAgua.uAguaRefracao.value = 0;
    luzAgua.uAguaRefPassos.value = 0;
    corpoRefletido.uAguaCorpoCaixa.value.set(0, 0, 0, 0);
    return;
  }
  const primeira = !f.copiado;
  if (primeira) {
    renderer.copyFramebufferToTexture(f.textura);
    f.copiado = true;
    profundidadeCopiada = false;
    luzAgua.tAguaFundo.value = f.textura;
    luzAgua.uAguaTela.value.set(img.width, img.height);
    // A profundidade: blit do alvo da cena para o alvo auxiliar. A cópia solta os
    // framebuffers, então o alvo da cena é religado (a água segue desenhando nele).
    // Só sem MSAA (o alvo multiamostrado só resolve ao fim do quadro).
    // Sem rio nem lago no quadro (a cheia cobre todos), ninguém anda o raio: nem a cópia nem o passe.
    if (querReflexo && !peloEspelho && (!cena || algumaComRaio(renderer, cena as THREE.Scene, materialDoRaio)) && f.alvoProf && f.profundidade && alvo.depthTexture && alvo.samples === 0 &&
        f.profundidade !== alvo.depthTexture && f.alvoProf.depthTexture === f.profundidade &&
        f.alvoProf.width === alvo.width && f.alvoProf.height === alvo.height) {
      renderer.copyTextureToTexture(alvo.depthTexture, f.profundidade);
      luzAgua.tAguaProf.value = f.profundidade;
      profundidadeCopiada = true;
    }
  }
  luzAgua.uAguaRefracao.value = refracaoLigada ? 1 : 0;
  const modo = MODOS_REFLEXO[reflexoModo];
  const raio = querReflexo && profundidadeCopiada && !!camera;
  luzAgua.uAguaRefPassos.value = raio ? modo.passos : 0;
  luzAgua.uAguaRefRefino.value = modo.refino;
  luzAgua.uAguaRefAlcance.value = modo.alcance;
  // DS7: com a cópia e os uniforms prontos, o raio do quadro inteiro, uma vez, antes da primeira lâmina.
  if (primeira && raio && cena) {
    desenharRaioDaAgua(renderer, cena as THREE.Scene, camera, img.width, img.height, materialDoRaio);
  }
  let soltou = primeira && profundidadeCopiada;
  if (primeira) {
    corpoRefletido.uAguaCorpoCaixa.value.set(0, 0, 0, 0);
    if (querReflexo && !peloEspelho && cena && camera && algumaSemRaio(renderer, cena as THREE.Scene)) {
      soltou = desenharCorpoNaAgua(renderer, cena as THREE.Scene, camera, CAMERA_DA_AGUA, img.width, img.height) || soltou;
    }
  }
  // A cópia da profundidade e os dois passes soltam o alvo da cena.
  if (soltou) renderer.setRenderTarget(alvo);
}

/** Paleta da água (`dados/estilo.json` → `agua`), compartilhada pelas poças, rios e lagos. */
export function configurarEstiloAgua(e: EstiloAgua): void {
  luzAgua.uAguaRasa.value.set(e.rasa);
  luzAgua.uAguaFunda.value.set(e.funda);
  luzAgua.uAguaEspuma.value.set(e.espuma);
  luzAgua.uAguaEspumaForca.value = e.espumaForca;
  luzAgua.uAguaReflexo.value = e.reflexo;
  luzAgua.uAguaRefracaoForca.value = e.refracao * FORCA_REFRACAO;
  luzAgua.uAguaAbsorcao.value.set(...e.absorcao);
  luzAgua.uAguaTurva.value.set(e.turva);
  luzAgua.uAguaAbsorcaoTurva.value.set(...e.absorcaoTurva);
  luzAgua.uAguaRefNitidez.value = e.reflexoNitidez;
  luzAgua.uAguaBrilho.value = e.brilho;
  causticasEstilo = e.causticas;
  luzAgua.uAguaCausticas.value = causticasLigadas ? e.causticas : 0;
}

/** Os astros do quadro para o reflexo: rumo, cor, força e tamanho. */
export interface LuminaresAgua {
  sol: THREE.Vector3;
  lua: THREE.Vector3;
  corSol: THREE.Color;
  corLua: THREE.Color;
  forcaSol: number;
  forcaLua: number;
  /** Raio angular (rad) do disco desenhado no céu; o reflexo tem esse tamanho. */
  raioSol: number;
  raioLua: number;
}

/** A7c: os uniforms vivos do chão (splat, canto, tamanho), se ligados. */
let splatDoChao: Record<string, THREE.IUniform> | null = null;

/**
 * A7c: liga a lâmina com contorno ao splat do chão (o mesmo objeto de
 * uniforms do `chao_view`, que sobe a textura e muda canto/tamanho na troca
 * de janela). `lamaAltura` e `neveBorda` são os de `visual.volume`, os mesmos
 * da casca de relevo. Sem ligar, a lâmina não sobe (lama 0).
 */
export function ligarSplatAgua(
  chao: Record<string, THREE.IUniform>, lamaAltura: number, neveBorda: readonly [number, number],
): void {
  splatDoChao = chao;
  luzAgua.uAguaLama.value = Number.isFinite(lamaAltura) ? Math.max(0, lamaAltura) : 0;
  luzAgua.uAguaSplatNeve.value.set(neveBorda[0], neveBorda[1]);
  copiarSplatAgua();
}

function copiarSplatAgua(): void {
  if (!splatDoChao) return;
  luzAgua.tAguaSplat.value = (splatDoChao.tSplat?.value as THREE.Texture | undefined) ?? null;
  const o = splatDoChao.uChaoOrigem?.value as THREE.Vector2 | undefined;
  const t = splatDoChao.uChaoTam?.value as THREE.Vector2 | undefined;
  if (o) luzAgua.uAguaSplatOrigem.value.copy(o);
  if (t) luzAgua.uAguaSplatTam.value.copy(t);
}


/** B51: a luz da cena na água (o mesmo objeto do uniform; a silhueta e a ondulação da microfauna a leem). */
export function luzDaAgua(): THREE.Color {
  return luzAgua.uAguaLuz.value;
}

/**
 * Por quadro: tempo, luz e as cores do céu (horizonte = `ceu`, a da névoa;
 * `zenite` o alto do domo; o reflexo pinta o gradiente entre as duas). A câmera
 * é a do jogo: a lâmina relê a matriz exata do quadro (`atualizarCameraAgua`).
 * Os astros (`LuminaresAgua`) acendem o brilho do sol e da lua.
 */
export function atualizarLuzDaAgua(
  tempo: number, luz: THREE.Color,
  ceu: THREE.Color, camera: THREE.Camera, zenite?: THREE.Color,
  astros?: LuminaresAgua, corSol?: THREE.Color,
): void {
  luzAgua.uAguaTempo.value = tempo;
  atualizarBeiraViva(tempo);
  luzAgua.uAguaLuz.value.copy(luz);
  luzAgua.uAguaCeu.value.copy(ceu);
  if (zenite) luzAgua.uAguaZenite.value.copy(zenite);
  atualizarCameraAgua(camera);
  copiarSplatAgua();
  luzAgua.uAguaBrilhoSol.value.setRGB(0, 0, 0);
  luzAgua.uAguaBrilhoLua.value.setRGB(0, 0, 0);
  if (astros) {
    luzAgua.uAguaAstroSol.value.copy(astros.sol);
    luzAgua.uAguaAstroLua.value.copy(astros.lua);
    luzAgua.uAguaRaioSol.value = astros.raioSol;
    luzAgua.uAguaRaioLua.value = astros.raioLua;
    luzAgua.uAguaBrilhoSol.value.copy(corSol ?? astros.corSol).multiplyScalar(astros.forcaSol);
    // Luar prateado e mais fraco, conservando o tom frio do calendário.
    luzAgua.uAguaBrilhoLua.value.setRGB(1, 1, 1).lerp(astros.corLua, 0.3).multiplyScalar(astros.forcaLua * 0.3);
  }
}

/** A7e: lâminas fixas de rio/lago (a cheia as esconde sob a lâmina da grade). */
const materiaisFixos = new Set<THREE.Material>();
let pesoCheiaAtual = 0;
function aplicarPesoCheia(m: THREE.Material): void {
  // A opacidade multiplica a cobertura do vértice, que o shader carrega até o alfa final.
  m.opacity = 1 - pesoCheiaAtual;
  m.visible = pesoCheiaAtual < 0.999;
}

/**
 * A7e: peso (0..1) da cheia no desenho. A lâmina da grade cobre o rio/lago
 * no nível da cheia (`geometriaPocas`) e a lâmina fixa esmaece por baixo
 * dela, até sumir (sem desenho) com a cheia inteira.
 */
export function definirPesoCheia(peso: number): void {
  const p = fracao(peso, 0);
  if (p === pesoCheiaAtual) return;
  pesoCheiaAtual = p;
  definirCheiaDaBeira(p);
  for (const m of materiaisFixos) aplicarPesoCheia(m);
}

/**
 * Material da água rasa (poças, lagos e rios): Lambert com cor por vértice. O
 * fragmento recorta a beira pela distância à margem (`margemAgua`), com a
 * linha d'água nítida; o alfa do vértice é a COBERTURA 0..1, a mistura entre a
 * lâmina fixa e a de grade; o miolo tem a transparência da profundidade.
 */
export function materialAguaRasa(
  /** Extremos exatos das cores gravadas na malha (lagos e poças diferem). */
  paletaAntiga: readonly [THREE.Color, THREE.Color] = [RASA, FUNDA],
  /**
   * Água A1: a malha traz `margemAgua` (distância com sinal à margem, ver
   * `sim/agua_margem`) — água inteira até a beira, linha d'água nítida com
   * espuma fina e transparência pela profundidade. `fixa`: a lâmina de lagos
   * e rios (beira viva); sem ela, a das poças e da cheia (água de grade), que não anda o raio.
   * `soRaio`, só com `fixa`: a mesma lâmina no passe do raio do reflexo (`agua_raio_passe`).
   */
  opcoes: { fixa?: boolean; soRaio?: boolean } = {},
): THREE.MeshLambertMaterial {
  const material = new THREE.MeshLambertMaterial({
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    // Só a face de cima: a lâmina nunca é vista por baixo, e a dupla face
    // transparente desenhava duas passadas com ordem instável.
    side: THREE.FrontSide,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  material.name = NOME_LAMINA;
  // R7: a beira viva — micro-relevo e ondulação da margem na lâmina fixa (lagos e
  // rios); a poça e a cheia (água de grade) ficam sem ondulação, só com o
  // micro-contorno recuando a borda.
  material.defines = opcoes.fixa ? { BEIRA_VIVA: '' } : { BEIRA_POCA: '' };
  const soRaio = !!opcoes.soRaio;
  if (soRaio) {
    material.name = 'agua_raio';
    material.defines.AGUA_SO_RAIO = '';
    material.transparent = material.depthTest = material.polygonOffset = false;
    material.blending = THREE.NoBlending;
  }
  if (opcoes.fixa) {
    materiaisFixos.add(material);
    material.addEventListener('dispose', () => materiaisFixos.delete(material));
    aplicarPesoCheia(material);
  }
  const comR48 = !!R48 && !!opcoes.fixa;
  if (comR48) material.defines.R48 = '';
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, luzAgua, uniformsBeira, comR48 ? r48Agua : {}, {
      uAguaRasaAntiga: { value: paletaAntiga[0] },
      uAguaFundaAntiga: { value: paletaAntiga[1] },
    });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
varying vec2 vAguaXZ;
varying vec3 vAguaMundo;
attribute float margemAgua;
attribute float profAgua;
attribute vec4 fluxoAgua;
attribute float turvoAgua;
varying float vMargemAgua;
varying float vProfAgua;
varying vec4 vFluxoAgua;
varying float vTurvoAgua;
${PEDRAS_DO_VERTICE}uniform sampler2D tAguaSplat;
uniform vec2 uAguaSplatOrigem;
uniform vec2 uAguaSplatTam;
uniform float uAguaLama;
uniform vec2 uAguaSplatNeve;
#ifdef BEIRA_VIVA
${BEIRA_VIVA_GLSL}
attribute vec4 beiraViva;
attribute vec3 beiraOnda;
attribute float beiraAnel;
attribute float beiraRecuo;
varying vec4 vBeiraViva;
varying vec3 vBeiraOnda;
varying float vBeiraAnel;
varying float vBeiraRecuo;
#ifdef R48
uniform float uAguaTempo;
${R48_ONDA_GLSL}
#endif
#endif`)
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
  vAguaMundo = (modelMatrix * vec4(transformed, 1.0)).xyz;
  {
    // A7c: sobe com a casca de lama (mesma conta do relevo_view) e uma folga.
    vec2 aguaSplatUv = (vAguaMundo.xz - uAguaSplatOrigem) / max(uAguaSplatTam, vec2(0.001));
    vec4 aguaSplat = texture2D(tAguaSplat, aguaSplatUv);
    float aguaLama = (1.0 - smoothstep(uAguaSplatNeve.x, uAguaSplatNeve.y, aguaSplat.r)) * aguaSplat.g * uAguaLama;
    float aguaSobe = aguaLama + ${FOLGA_LAMA_AGUA.toFixed(3)} * smoothstep(0.0, 0.01, aguaLama);
    transformed.y += aguaSobe;
    vAguaMundo.y += aguaSobe;
  }
#ifdef BEIRA_VIVA
  {
    // R7: o nível desenhado sobe e desce com a ondulação da margem (a
    // lâmina inteira: o teto do avanço pelo anel seco está no fragmento).
    float beiraSobe = beiraOndulacao(vAguaMundo.xz, beiraOnda, uBeiraTempo, beiraViva.y);
    transformed.y += beiraSobe;
    vAguaMundo.y += beiraSobe;
    vBeiraViva = beiraViva;
    vBeiraOnda = beiraOnda;
    vBeiraAnel = beiraAnel;
    vBeiraRecuo = beiraRecuo;
  }
#endif
#ifdef R48
  {
    float r48B, lf = length(fluxoAgua.xy);
    float r48H = lf > 0.01 ? r48Onda(vAguaMundo.xz, fluxoAgua.xy / lf, smoothstep(0.15, 0.6, fluxoAgua.w) * smoothstep(0.05, 0.6, margemAgua), uAguaTempo, r48B) : 0.0;
    transformed.y += r48H;
    vAguaMundo.y += r48H;
  }
#endif
  vAguaXZ = vAguaMundo.xz;
  vMargemAgua = margemAgua;
  vProfAgua = profAgua;
  vFluxoAgua = fluxoAgua;
  vTurvoAgua = turvoAgua;
  vPedrasAgua = pedrasDoVertice(vAguaXZ);`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec2 vAguaXZ;
varying vec3 vAguaMundo;
uniform float uAguaTempo;
#ifdef BEIRA_VIVA
varying vec4 vBeiraViva;
varying vec3 vBeiraOnda;
varying float vBeiraAnel;
varying float vBeiraRecuo;
#endif
uniform vec3 uAguaLuz;
uniform vec3 uAguaCeu;
uniform vec3 uAguaRasaAntiga;
uniform vec3 uAguaFundaAntiga;
uniform vec3 uAguaRasa;
uniform vec3 uAguaFunda;
uniform vec3 uAguaEspuma;
uniform float uAguaEspumaForca;
uniform float uAguaReflexo;
uniform sampler2D tAguaFundo;
uniform vec2 uAguaTela;
uniform float uAguaRefracao;
uniform float uAguaRefracaoForca;
uniform vec3 uAguaAbsorcao;
uniform float uAguaCausticas;
uniform sampler2D tAguaCaustica;
uniform vec3 uAguaTurva;
uniform vec3 uAguaAbsorcaoTurva;
uniform sampler2D tAguaProf;
uniform vec3 uAguaCamPos;
uniform vec3 uAguaCamDir;
uniform vec3 uAguaCamDireita;
uniform vec3 uAguaCamCima;
uniform vec2 uAguaMeiaTela;
uniform float uAguaOlho;
uniform vec2 uAguaPlano;
uniform float uAguaRefPassos;
uniform float uAguaRefRefino;
uniform float uAguaRefAlcance;
uniform float uAguaRefNitidez;
uniform vec3 uAguaZenite;
uniform vec3 uAguaAstroSol;
uniform vec3 uAguaAstroLua;
uniform vec3 uAguaBrilhoSol;
uniform vec3 uAguaBrilhoLua;
uniform float uAguaBrilho;
uniform float uAguaRaioSol;
uniform float uAguaRaioLua;
float aguaEspumaLinha = 0.0;
// B45d: a parte da espuma que é o risco da correnteza (a cor dele é suavizada).
float aguaRiscosLinha = 0.0;
varying float vMargemAgua;
varying float vProfAgua;
varying vec4 vFluxoAgua;
varying float vTurvoAgua;
flat varying highp ivec2 vPedrasAgua;
float aguaCobertura = 1.0;
// Fluidez (A5): o quanto o fragmento é lago calmo (marolas).
float aguaLago = 0.0;
uniform float uAguaChuva;
uniform float uAguaChuvaCamadas;
uniform float uAguaMarolas;
uniform vec4 uAguaCriatura;
uniform vec2 uAguaCriaturaDir;
uniform vec4 uAguaEpicentros[${MAX_EPICENTROS_AGUA}];
uniform float uAguaEpicentrosN;
uniform vec2 uAguaEpicentrosDir[${MAX_EPICENTROS_AGUA}];
// Inclinação e presença do rastro, calculadas uma vez no laço já existente.
vec2 aguaRastroInclinacao = vec2(0.0);
float aguaRastroPresenca = 0.0;
uniform vec4 uAguaPatas[2];
uniform float uAguaObstN;
// Cada obstáculo: o segmento (ou o centro duas vezes) e a correnteza com o raio.
uniform vec3 uAguaObstCirculo[${MAX_OBSTACULOS_AGUA}];
uniform vec4 uAguaObstSeg[${MAX_OBSTACULOS_AGUA}];
uniform vec4 uAguaObstFlu[${MAX_OBSTACULOS_AGUA}];
uniform vec3 uAguaObstPonta[${MAX_OBSTACULOS_AGUA}];
${BEIRA_VIVA_GLSL}
// Fluidez (A5). Correnteza: ruído levado pelo fluxo em DUAS fases (mapa de
// fluxo): cada fase anda dir·v·t e reinicia a cada ciclo; o peso triangular
// esconde o reinício. É uma fase só desta camada — as ondas da normal e a
// capilar do B2 continuam presas ao mundo. Sem girar o domínio pela direção:
// em coordenada de mundo, um grau de diferença entre vértices deslocaria o
// ruído em metros e o esticaria em manchas.
// Duas oitavas, a segunda girada (quebra a grade do ruído de valor).
float aguaRuidoF2(vec2 p) {
  return 0.65 * aguaRuido(p) + 0.35 * aguaRuido(mat2(0.8, 0.6, -0.6, 0.8) * p * 2.3 + 3.1);
}
float aguaRiscos(vec2 p, vec2 dir, float vel, float t, float escala, float sal) {
  const float CICLO = 2.2;
  float f0 = fract(t / CICLO + sal * 0.37), f1 = fract(f0 + 0.5);
  float w0 = 1.0 - abs(2.0 * f0 - 1.0);
  float r0 = aguaRuidoF2((p - dir * (vel * CICLO * f0)) * escala + sal);
  float r1 = aguaRuidoF2((p - dir * (vel * CICLO * f1)) * escala + sal + 5.3);
  // Mistura de duas amostras independentes perde contraste no meio do ciclo.
  return 0.5 + (mix(r1, r0, w0) - 0.5) / sqrt(w0 * w0 + (1.0 - w0) * (1.0 - w0));
}
// Um anel de gota por célula (só nas células sorteadas pela densidade): nasce
// num ponto da célula, abre até ~0,26 da célula e some em ~0,9 s.
float aguaAnelChuva(vec2 p, float t, float dens, float sal) {
  vec2 c = floor(p);
  float h = aguaHash(c + sal);
  if (h >= dens) return 0.0;
  vec2 centro = vec2(0.35) + 0.3 * vec2(aguaHash(c + sal + 17.1), aguaHash(c + sal + 41.7));
  float vida = fract(t * 1.1 + h * 7.0);
  float d = length(fract(p) - centro);
  float x = (d - 0.03 - 0.3 * vida) / 0.045;
  return exp(-x * x) * (1.0 - vida) * (1.0 - vida);
}
// Anéis que saem de um contato (criatura, rocha, tronco): cristas finas
// andando para fora, que se apagam com a distância \`d\` à borda do corpo.
float aguaAneisContato(float d, float t, float ritmo, float alcance) {
  if (d < 0.0 || d > alcance) return 0.0;
  float c = 0.5 + 0.5 * cos(d * 10.0 - t * ritmo);
  c *= c; c *= c; c *= c; c *= c;
  return c * (1.0 - d / alcance) * (1.0 - d / alcance);
}
#ifdef R48
${R48_ONDA_GLSL}
vec2 r48Inclina = vec2(0.0);
float r48Margem = 0.0;
#define MARGEM_AGUA r48Margem
#else
#define MARGEM_AGUA vMargemAgua
#endif
${GLSL_CORRENTEZA}uniform vec3 uAguaBracosCaixa;
// B2 (revisão da A4): reflexo FÍSICO do disco do sol/lua. As ondulações
// capilares moram em coordenadas de mundo e só servem ao brilho: refração,
// cáusticas e o raio do R2 continuam na normalAgua. Devolve ∇h (inclinação).
vec2 aguaOnda(vec2 p, float t, vec2 dir, float k, float omega, float s, float fase) {
  // ω = sqrt(9,8·k)·0,42 (dispersão de água funda, desacelerada para não piscar).
  return s * dir * cos(k * dot(dir, p) - omega * t + fase);
}
// Derivada analítica do ruído de valor (mesma interpolação de aguaRuido).
vec2 aguaRuidoGrad(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  vec2 du = 6.0 * f * (1.0 - f);
  float a = aguaHash(i), b = aguaHash(i + vec2(1.0, 0.0));
  float c = aguaHash(i + vec2(0.0, 1.0)), d = aguaHash(i + vec2(1.0, 1.0));
  return du * (vec2(b - a, c - a) + (a - b - c + d) * u.yx);
}
// Cinco ondas direcionais (comprimentos 0,7–2,3 u, incomensuráveis) e duas
// oitavas de ruído com domínio girado e deriva lenta, que quebram a
// periodicidade. σ da inclinação ≈ 0,12 por eixo (Cox–Munk, vento fraco).
vec2 aguaCapilar(vec2 p, float t) {
  // Ritmo calmo (operador, 2026-12-11): 0,4 do tempo — lago parado, cintilar lento.
  t *= 0.4;
  vec2 g = vec2(0.0);
  g += aguaOnda(p, t, vec2(0.9563, 0.2924), 2.7318, 2.1731, 0.0875, 0.0);
  g += aguaOnda(p, t, vec2(-0.1908, 0.9816), 4.5863, 2.8157, 0.0875, 1.7);
  g += aguaOnda(p, t, vec2(-0.9272, 0.3746), 6.7561, 3.4175, 0.0813, 4.1);
  g += aguaOnda(p, t, vec2(-0.6018, -0.7986), 8.8496, 3.9113, 0.075, 2.6);
  g += aguaOnda(p, t, vec2(0.6561, -0.7547), 3.6744, 2.5203, 0.0875, 5.3);
  // q = f·R·p + deriva; ∇p = f·Rᵀ·∇q (vetor × matriz = transposta).
  mat2 r1 = mat2(0.7986, 0.6018, -0.6018, 0.7986);
  mat2 r2 = mat2(0.1908, 0.9816, -0.9816, 0.1908);
  g += 0.0625 * 1.9 * (aguaRuidoGrad(r1 * p * 1.9 + vec2(0.13, 0.09) * t) * r1);
  g += 0.0438 * 3.7 * (aguaRuidoGrad(r2 * p * 3.7 + vec2(-0.13, 0.09) * t) * r2);
  return g;
}
// Uma faceta reflete o astro no olho quando sua normal ≈ H, a meia-direção
// entre a luz e a vista ORTOGRÁFICA (igual em todo pixel). Em inclinação, H
// pede g_H = −H.xz/H.y; o disco de raio angular α vira uma elipse em torno
// dele (sec²θ ao longo do astro, secθ no lado). A direção sai da física: de
// costas para o astro, g_H fica longe da distribuição e o brilho some.
float aguaReflexoAstro(vec3 astro, float raio, vec2 g, vec3 vista) {
  if (astro.y <= 0.0) return 0.0;
  vec3 meio = normalize(astro + vista);
  float c = max(meio.y, 0.05);
  vec2 gH = -meio.xz / c;
  float lh = length(gH);
  vec2 eixo = lh > 1e-4 ? gH / lh : vec2(1.0, 0.0);
  vec2 d = g - gH;
  vec2 dl = vec2(dot(d, eixo) * c * c, dot(d, vec2(-eixo.y, eixo.x)) * c) / (0.5 * max(raio, 1e-4));
  // Antisserrilhado com energia conservada: o pixel cobre w em unidades do
  // disco; o disco é alargado até ele e a intensidade cai com a área. Ponto
  // menor que o pixel fica mais fraco, não pisca serrilhado.
  float w = 0.5 * length(fwidth(dl));
  float limbo = w + 0.2;
  float mascara = (1.0 - smoothstep(1.0 - limbo, 1.0 + limbo, length(dl))) / ((1.0 + w) * (1.0 + w));
  // Fresnel de Schlick (F0 0,02) normalizado por F0: astro baixo reflete mais.
  float x = 1.0 - clamp(dot(astro, meio), 0.0, 1.0);
  float x2 = x * x;
  return mascara * (1.0 + 49.0 * x2 * x2 * x);
}
// Distância à câmera (ao longo da visão) da superfície da cena no pixel uv.
float aguaProfCena(vec2 uv) {
  float d = textureLod(tAguaProf, uv, 0.0).x;
  if (uAguaOlho > 0.0) return uAguaPlano.x * uAguaPlano.y / (uAguaPlano.y - d * (uAguaPlano.y - uAguaPlano.x));
  return uAguaPlano.x + d * (uAguaPlano.y - uAguaPlano.x);
}
// O ponto (relativo à câmera, na base dela, já dividido pela meia tela) no pixel.
vec3 aguaNaTela(vec3 s) {
  return uAguaOlho > 0.0 ? vec3(s.xy * uAguaOlho / max(s.z, 0.01), s.z) : s;
}
// Desfoque só dentro da mesma superfície: não puxa leito/terra nem o objeto
// da frente para a silhueta refletida (o mesmo cuidado da refração da A2).
vec3 aguaCorRef(vec2 uv, float prof, vec3 centro) {
  vec4 cor = textureLod(tAguaFundo, uv, 0.0);
  float valido = step(0.5, cor.a) * (1.0 - step(0.3, abs(aguaProfCena(uv) - prof)));
  return mix(centro, cor.rgb, valido);
}
// Reflexo por tela (A3): o raio refletido, do ponto da água para a tela.
void aguaRaioNaTela(vec3 origem, vec3 dir, out vec3 s0, out vec3 ds) {
  vec3 rel = origem - uAguaCamPos;
  s0 = vec3(dot(rel, uAguaCamDireita) / uAguaMeiaTela.x,
            dot(rel, uAguaCamCima) / uAguaMeiaTela.y,
            dot(rel, uAguaCamDir));
  ds = vec3(dot(dir, uAguaCamDireita) / uAguaMeiaTela.x,
            dot(dir, uAguaCamCima) / uAguaMeiaTela.y,
            dot(dir, uAguaCamDir));
}
// O ponto \`s\` do raio está na superfície da cena (a de profundidade \`prof\`), acima da água?
bool aguaEncostou(vec3 origem, vec3 s, float prof) {
  if (abs(s.z - prof) >= 0.18) return false;
  // Reconstrói a altura do acerto: nada submerso pode virar reflexo.
  if (uAguaOlho > 0.0) s.xy *= prof / uAguaOlho;
  float altura = uAguaCamPos.y + uAguaCamDireita.y * s.x * uAguaMeiaTela.x +
                 uAguaCamCima.y * s.y * uAguaMeiaTela.y + uAguaCamDir.y * prof;
  return altura > origem.y + 0.015;
}
// A cor da cena no raio à distância \`t\`, onde a cena tem a profundidade \`prof\`. rgb = cor; a = confiança (zero usa o céu pintado).
vec4 aguaCorDoAcerto(vec3 origem, vec3 s0, vec3 ds, float t, float prof) {
  vec3 s = aguaNaTela(s0 + ds * t);
  vec2 uv = s.xy * 0.5 + 0.5;
  if (!aguaEncostou(origem, s, prof)) return vec4(0.0);
  // O que não reflete (leito, folha que boia) já ficou de fora no raio que achou o acerto. Perguntar de novo aqui
  // picotava a borda: o alfa filtrado muda com a fração do pixel.
  vec4 amostra = textureLod(tAguaFundo, uv, 0.0);
  float fracao = t / max(uAguaRefAlcance, 1e-3);
  // ALTA: desfoque pela nitidez/distância, com vizinhos de profundidade
  // compatível. MÉDIA não paga essas quatro amostras adicionais.
  float raioPx = (1.0 - uAguaRefNitidez) * (1.5 + 9.0 * fracao);
  vec3 cor = amostra.rgb;
  if (uAguaRefRefino > 3.0 && raioPx > 0.75) {
    vec2 r = raioPx / uAguaTela;
    cor = cor * 0.4 + 0.15 * (aguaCorRef(uv + vec2(r.x, 0.0), prof, amostra.rgb) +
                              aguaCorRef(uv - vec2(r.x, 0.0), prof, amostra.rgb) +
                              aguaCorRef(uv + vec2(0.0, r.y), prof, amostra.rgb) +
                              aguaCorRef(uv - vec2(0.0, r.y), prof, amostra.rgb));
  }
  float borda = smoothstep(0.0, 0.05, min(min(uv.x, 1.0 - uv.x), min(uv.y, 1.0 - uv.y)));
  float confianca = 1.0 - smoothstep(0.08, 0.18, abs(s.z - prof));
  return vec4(cor, confianca * borda * (1.0 - smoothstep(0.6, 1.0, fracao)));
}
#ifdef AGUA_SO_RAIO
${GLSL_GUARDAR_RAIO}
float aguaRaio = 0.0;
// O raio na cena: a distância do acerto, ou zero. Marcha quadrática, mais
// densa perto da água. Sem tremor por pixel: sem histórico temporal, o tremor
// virava pontilhado nas silhuetas. Primeiro encontra a mudança de sinal,
// DEPOIS refina e confere a distância à superfície. Um salto de profundidade
// na borda de um objeto não é um acerto.
float aguaRaioNaCena(vec3 origem, vec3 dir) {
  vec3 s0, ds;
  aguaRaioNaTela(origem, dir, s0, ds);
  float passos = uAguaRefPassos;
  float alcance = max(uAguaRefAlcance, 1e-3);
  float tAnt = 0.04;
  vec3 inicio = aguaNaTela(s0 + ds * tAnt);
  float dAnt = inicio.z - aguaProfCena(inicio.xy * 0.5 + 0.5);
  for (int k = 0; k < 16; k++) {
    if (float(k) >= passos) break;
    float f = (float(k) + 1.0) / passos;
    float t = alcance * f * f + 0.04;
    vec3 s = aguaNaTela(s0 + ds * t);
    vec2 uv = s.xy * 0.5 + 0.5;
    if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) break;
    if (s.z < uAguaPlano.x || s.z > uAguaPlano.y) break;
    float profAqui = aguaProfCena(uv);
    float diff = s.z - profAqui;
    // Também aceita a travessia de trás para frente: o raio sobe da água e
    // pode reencontrar a face superior visível de uma copa depois da silhueta.
    // A profundidade não contém a face inferior oculta; só aceitar a entrada
    // deixava um anel vazio no lugar da árvore. O erro final ainda valida o hit.
    bool atrasAnt = dAnt > 0.015;
    bool atras = diff > 0.015;
    if (atrasAnt != atras) {
      float lo = tAnt;
      float hi = t;
      // A profundidade da cena e o erro em hi: já lidos, servem ao fim do refino.
      float profHi = profAqui;
      float erroHi = abs(diff);
      bool soBorda = false;
      for (int m = 0; m < 6; m++) {
        if (float(m) >= uAguaRefRefino) break;
        float meio = 0.5 * (lo + hi);
        vec3 sm = aguaNaTela(s0 + ds * meio);
        float profMeio = aguaProfCena(sm.xy * 0.5 + 0.5);
        float diffMeio = sm.z - profMeio;
        if ((diffMeio > 0.015) == atrasAnt) lo = meio;
        else {
          hi = meio;
          profHi = profMeio;
          erroHi = abs(diffMeio);
        }
        // DO1: a sobra é grande demais para o trecho que falta: borda de objeto, não acerto.
        // Na perspectiva (uAguaOlho) não: ali mudaria até 4% dos pixels da água.
        if (uAguaOlho <= 0.0 && erroHi > 0.18 + ${SUBIDA_DO_ACERTO.toFixed(1)} * (hi - lo)) {
          soBorda = true;
          break;
        }
      }
      vec3 sh = aguaNaTela(s0 + ds * hi);
      if (!soBorda && aguaEncostou(origem, sh, profHi) && textureLod(tAguaFundo, sh.xy * 0.5 + 0.5, 0.0).a > 0.5) return hi;
    }
    tAnt = t;
    dAnt = diff;
  }
  return 0.0;
}
#else
${GLSL_LER_RAIO}
#endif
#ifdef BEIRA_POCA
${GLSL_CORPO_REFLETIDO}
#endif
#ifdef AGUA_ESPELHO
${GLSL_ESPELHO}
#endif`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
#ifdef R48
  // Em volta da pedra da corredeira a água encosta nela: quem corta é a própria pedra, não a linha d'água da grade.
  r48Margem = vMargemAgua;
  // Na borda a lâmina acaba reta, por baixo da folha que já é da queda.
  for (int k = 0; k < 6; k++) if (abs(vAguaMundo.y - uR48BocaF[k].x) < 0.8) {
    vec2 rel = vAguaXZ - uR48Boca[k].xy;
    if (abs(dot(rel, vec2(-uR48Boca[k].w, uR48Boca[k].z))) < uR48BocaF[k].y + 1.2 && dot(rel, uR48Boca[k].zw) > -0.45 && dot(rel, uR48Boca[k].zw) < 3.0) discard;
  }
  // Atrás da cortina a água para na parede, sem entrar no vão entre as colunas.
  for (int k = 0; k < 6; k++) if (uR48PeF[k].w > 0.0 && abs(vAguaMundo.y - uR48PeF[k].z) < 0.6) {
    vec2 rel = vAguaXZ - uR48Pe[k].xy;
    if (abs(dot(rel, vec2(-uR48Pe[k].w, uR48Pe[k].z))) < 4.0 && dot(rel, uR48Pe[k].zw) < -uR48PeF[k].w) discard;
  }
${R48 === 'C' ? `  // Na C a água só sai pelo aperto entre as pedras.
  { vec2 b = vAguaXZ - vec2(-887.7, -177.8); if (vAguaMundo.y > 38.0 && dot(b, vec2(0.859, 0.512)) > -1.25 && abs(dot(b, vec2(-0.512, 0.859))) > 0.85 && length(b) < 5.0) discard; }` : ''}
  for (int k = 0; k < 6; k++) r48Margem = max(r48Margem, 0.9 - 1.2 * smoothstep(1.3, 2.1, distance(vAguaXZ, uR48Pedra[k].xy) / uR48Pedra[k].z));
#endif
#ifdef AGUA_SO_RAIO
  if (!aguaAparece()) discard;
#endif
  {
    float cobertura = diffuseColor.a;
    // A profundidade sai da posição da cor na reta codificada na malha e
    // escolhe entre a cor rasa e a funda da paleta.
    vec3 eixoAgua = uAguaFundaAntiga - uAguaRasaAntiga;
    float profCor = clamp(dot(diffuseColor.rgb - uAguaRasaAntiga, eixoAgua) / max(1e-5, dot(eixoAgua, eixoAgua)), 0.0, 1.0);
    diffuseColor.rgb = mix(uAguaRasa, uAguaFunda, profCor);
    // A6: no pântano o corpo d'água é parado e turvo (lama em suspensão).
    diffuseColor.rgb = mix(diffuseColor.rgb, uAguaTurva, vTurvoAgua);
    // Cristalino (A1): a margem é a linha onde o plano encontra o chão; um
    // ruído largo e fraco só a ondula (A5c: o de 0,3 u em passo de ~1 u, que
    // na escada não aparecia, partia a margem lisa em dentes a cada metro).
    float nBeira = aguaRuido(vAguaXZ * 0.4);
    float dMargem = MARGEM_AGUA - (nBeira - 0.5) * 0.12;
#ifdef BEIRA_VIVA
    // R7: a linha anda (ondulação − micro-relevo) ÷ inclinação — o mesmo campo
    // do chão molhado (terreno_relevo_view). Terra adentro, o avanço tem
    // teto no anel seco (interpolado, 0 na borda de fora da malha): a borda
    // reta dos triângulos do anel nunca aparece (defeito do protótipo).
    if (MARGEM_AGUA < 1.2) {
      float bvMicro = vBeiraViva.z * beiraForma(vAguaXZ, vBeiraViva.w);
      float bvOnda = beiraOndulacao(vAguaXZ, vBeiraOnda, uBeiraTempo, vBeiraViva.y);
      float bvAnda = beiraAnda(bvOnda - bvMicro, vBeiraViva.x);
      // Água adentro, o recuo tem teto pela meia largura do fio
      // (margem_chunk.tetoDoRecuo): o gargalo da garganta não se parte.
      dMargem += min(max(bvAnda, -vBeiraRecuo), ${AVANCO_MAX_GLSL} * clamp(vBeiraAnel, 0.0, 1.0));
    }
#endif
#ifdef BEIRA_POCA
    // R7: poça e cheia sem ondulação; o micro-contorno só recorta a borda para
    // dentro (até ~12 cm), sem passar da malha.
    if (MARGEM_AGUA < 0.6) dMargem -= 0.06 * (1.0 + beiraForma(vAguaXZ, 0.5));
#endif
    float recorte = smoothstep(-0.02, 0.05, dMargem);
    // Espuma fina: uma linha nítida na beira e uma marola que vai e volta.
    float linha = 1.0 - smoothstep(0.05, 0.12 + 0.04 * nBeira, dMargem);
    float vaivem = 0.24 + 0.05 * sin(uAguaTempo * 0.9 + nBeira * 5.0);
    // B5: q*q, não pow(q, 2.0): pow de base negativa é indefinido no GLSL ES.
    float marolaQ = (dMargem - vaivem) / 0.035;
    float marolaBeira = exp(-marolaQ * marolaQ) * 0.3;
    // A8b: o friso claro da beira só onde a correnteza bate (rio rápido, em
    // trechos) ou a água vira branca; no remanso, no lago e na poça sobra
    // um brilho fraco — o friso uniforme é o que dava cara de canal.
    float manchaBeira = smoothstep(0.35, 0.7, aguaRuido(vAguaXZ * 0.21 + vec2(5.3, 1.7)));
    float frisoVivo = clamp(smoothstep(0.55, 1.15, vFluxoAgua.z) * (0.35 + 0.65 * manchaBeira) +
      vFluxoAgua.w, 0.0, 1.0);
    float friso = mix(0.1, 1.0, frisoVivo);
    aguaEspumaLinha = clamp(linha + marolaBeira, 0.0, 1.0) * friso * clamp(uAguaEspumaForca * 2.0, 0.0, 1.0);
    // Fluidez (A5): o que a água carrega ou o que bate nela vira espuma fosca,
    // como a da beira (sem reflexo nem brilho por cima).
    {
      vec2 dirF = vFluxoAgua.xy;
      float lf = length(dirF);
      float vel = vFluxoAgua.z;
      float rio = smoothstep(0.0, 0.3, vel);
      dirF = lf > 1e-3 ? dirF / lf : vec2(0.0, 1.0);
      float espumaFluxo = 0.0;
      if (rio > 0.0) {
        // Correnteza: linhas finas de espuma (as cristas do ruído) correndo
        // com a água, mais vivas quanto mais rápida.
        float r1 = aguaRiscos(vAguaXZ, dirF, vel, uAguaTempo, 1.3, 0.0);
        float riscos = smoothstep(0.93, 0.99, 1.0 - abs(2.0 * r1 - 1.0)) *
                       (0.22 + 0.3 * clamp((vel - 0.3) / 1.3, 0.0, 1.0));
        // Corredeira: água branca onde o nível cai rápido (declive na malha).
        float corr = vFluxoAgua.w;
        float branca = 0.0;
        if (corr > 0.01) {
          float r2 = aguaRiscos(vAguaXZ, dirF, vel * 1.15, uAguaTempo, 3.7, 11.0);
          branca = smoothstep(0.86 - 0.3 * corr, 0.96 - 0.22 * corr, 0.35 * r1 + 0.65 * r2) * min(corr * 0.9, 1.0);
        }
        espumaFluxo = max(riscos, branca) * rio;
        aguaRiscosLinha = riscos * rio * clamp(uAguaEspumaForca * 2.0, 0.0, 1.0);
      }
      aguaLago = 1.0 - smoothstep(0.05, 0.3, vel);
      if (uAguaChuva > 0.0 && uAguaChuvaCamadas > 0.5) {
        // Células de ~1,1 u (anel até ~0,35 u) e uma segunda grade deslocada no ALTA.
        float anel = aguaAnelChuva(vAguaXZ * 0.9, uAguaTempo, uAguaChuva * 0.6, 0.0);
        if (uAguaChuvaCamadas > 1.5)
          anel = max(anel, aguaAnelChuva(vAguaXZ * 1.25 + 0.37, uAguaTempo * 1.07, uAguaChuva * 0.6, 23.0));
        espumaFluxo = max(espumaFluxo, anel * 0.55);
      }
${LACO_RASTRO}      if (uAguaCriatura.z > 0.0) {
        // Parado: anéis curtos no formato do corpo (elipse orientada) e das
        // quatro patas (ossos do modelo); nenhum anel forte acompanha o corpo.
        vec2 rel = vAguaXZ - uAguaCriatura.xy;
        vec2 p = vec2(dot(rel, uAguaCriaturaDir), dot(rel, vec2(-uAguaCriaturaDir.y, uAguaCriaturaDir.x)));
        float borda = (length(p / vec2(0.5, 0.22)) - 1.0) * 0.22;
        float patas = min(min(length(vAguaXZ - uAguaPatas[0].xy), length(vAguaXZ - uAguaPatas[0].zw)),
                          min(length(vAguaXZ - uAguaPatas[1].xy), length(vAguaXZ - uAguaPatas[1].zw))) - 0.06;
        float curto = max(aguaAneisContato(borda, uAguaTempo, 1.0, 0.16), aguaAneisContato(patas, uAguaTempo, 1.2, 0.14));
        float largo = aguaAneisContato(length(rel) - 0.5, uAguaTempo, 0.45, 2.4);
        float contato = max(curto * 0.12, largo * 0.018) * uAguaCriatura.z;
        espumaFluxo = max(espumaFluxo, contato);
      }
#ifdef R48
      {
        float fR = smoothstep(0.15, 0.6, vFluxoAgua.w) * smoothstep(0.05, 0.6, MARGEM_AGUA);
        if (fR > 0.0) {
          float b0, b1, b2;
          float h0 = r48Onda(vAguaXZ, dirF, fR, uAguaTempo, b0), hx = r48Onda(vAguaXZ + vec2(0.07, 0.0), dirF, fR, uAguaTempo, b1), hz = r48Onda(vAguaXZ + vec2(0.0, 0.07), dirF, fR, uAguaTempo, b2);
          r48Inclina = vec2(hx - h0, hz - h0) / 0.07;
          float q = aguaRiscos(vAguaXZ, dirF, 1.7, uAguaTempo, 5.5, 3.0);
          espumaFluxo = mix(espumaFluxo, max(smoothstep(0.98 - 0.72 * b0, 1.16 - 0.72 * b0, q + 0.22), 0.45 * espumaFluxo), fR);
        }
        // O poço: a espuma nasce no pé da queda e corre para fora, abrindo em rendas.
        for (int k = 0; k < 6; k++) {
          if (abs(vAguaMundo.y - uR48PeF[k].z) > 0.6 || uR48PeF[k].y <= 0.0) continue;
          vec2 rel = vAguaXZ - uR48Pe[k].xy;
          float s = dot(rel, uR48Pe[k].zw), l = dot(rel, vec2(-uR48Pe[k].w, uR48Pe[k].z));
          float fora = max(abs(l) - uR48PeF[k].x, 0.0), d = length(vec2(fora * 1.5, s < 0.0 ? s * 0.7 : s)), alc = 1.4 + 2.9 * uR48PeF[k].y;
          if (d > alc || s < -1.3) continue;
          vec2 sai = normalize(vec2(uR48Pe[k].z, uR48Pe[k].w) * (s + 0.6) + vec2(-uR48Pe[k].w, uR48Pe[k].z) * sign(l) * (fora + 0.25));
          float f = 1.0 - d / alc, q = aguaRiscos(vAguaXZ, sai, 1.2 * f + 0.3, uAguaTempo, 2.4, 5.0), q2 = aguaRiscos(vAguaXZ, sai, 1.2 * f + 0.3, uAguaTempo, 6.5, 9.0);
          espumaFluxo = max(espumaFluxo, smoothstep(0.86 - 0.78 * f, 1.0 - 0.6 * f, 0.6 * q + 0.4 * q2 + 0.12) * min(1.0, 0.45 + f) * smoothstep(-1.0, 0.1, s));
        }
      }
#endif
      vec2 alcanceO = aguaAlcanceDaPedra(rio * clamp(vel, 0.0, 1.2));
      for (int vaga = 0; vaga < ${MAX_OBSTACULOS_AGUA}; vaga++) {
        // Só as pedras que o vértice viu ao alcance do triângulo (PEDRAS_DO_VERTICE).
        int k = (((vaga < 8 ? vPedrasAgua.x : vPedrasAgua.y) >> (4 * (vaga & 7))) & 15) - 1;
        if (k < 0) break;
        if (aguaLongeDaPedra(uAguaObstCirculo[k], dirF, alcanceO)) continue;
${LACO_OBSTACULOS}      aguaEspumaLinha = max(aguaEspumaLinha, espumaFluxo * clamp(uAguaEspumaForca * 2.0, 0.0, 1.0));
    }
    // A2: a cor do vértice segue como a luz espalhada no corpo d'água; o
    // fundo, a absorção e a espuma entram depois da luz (outgoingLight).
    aguaCobertura = recorte * cobertura;
    diffuseColor.a = aguaCobertura;
  }`,
      )
      .replace(
        'vec3 outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + totalEmissiveRadiance;',
        `vec3 outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + totalEmissiveRadiance;
  // Vista: na ortográfica a direção de visão é uma só (a do quadro).
  vec3 vistaAgua = uAguaOlho > 0.0 ? normalize(uAguaCamPos - vAguaMundo) : -uAguaCamDir;
  vec3 normalAgua = vec3(
    0.055 * sin(vAguaXZ.x * 1.7 + vAguaXZ.y * 0.8 - uAguaTempo * 1.0),
    1.0,
    0.045 * sin(vAguaXZ.x * 0.9 - vAguaXZ.y * 1.6 + uAguaTempo * 0.72)
  );
  // A4: terceira direção não comensurável quebra a repetição das duas ondas;
  // só a normal muda. Mantém a ondulação pequena da refração e do R2 nítido.
  float ondaCurta = sin(dot(vAguaXZ, vec2(-2.63, 1.17)) - uAguaTempo * 1.23);
  normalAgua.xz += vec2(-0.012, 0.006) * ondaCurta;
  // Soma limitada: capilar B2 continua no mundo, sem nova textura ou passe.
  normalAgua.xz += aguaRastroInclinacao / max(1.0, length(aguaRastroInclinacao) / 0.14);
#ifdef R48
  // A onda da corredeira se lê pela luz: a face que olha para cá e para o sol clareia, a outra escurece.
  normalAgua.xz -= r48Inclina * 0.55;
  outgoingLight *= clamp(1.0 + dot(r48Inclina, vec2(-0.75, -0.45)) * 0.9, 0.5, 1.6);
#endif
  normalAgua = normalize(normalAgua);
  float luzSuperficie = clamp(max(uAguaLuz.r, max(uAguaLuz.g, uAguaLuz.b)), 0.0, 1.0);
  // A espuma é branca e fosca: nem reflexo de céu nem brilho por cima dela.
  float semEspuma = 1.0 - aguaEspumaLinha;
  {
    // Transparência e profundidade (A2). Lei de Beer por canal: o vermelho
    // some primeiro, então o raso deixa o leito em verde-água e o fundo fica
    // azul. O caminho da luz alonga com a inclinação da vista.
    vec3 irradAgua = outgoingLight / max(diffuseColor.rgb, vec3(1e-3));
    float profAgua = max(vProfAgua, 0.0);
    // A6: a lama em suspensão do pântano absorve muito mais (e mais o azul):
    // o leito some logo abaixo da superfície e o pouco que aparece é pardo.
    float turvo = clamp(vTurvoAgua, 0.0, 1.0);
    vec3 transm = exp(-mix(uAguaAbsorcao, uAguaAbsorcaoTurva, turvo) * (profAgua / max(0.35, vistaAgua.y)));
    // Cáusticas: a rede clara no leito raso e só com luz; some no fundo.
    // Uma textura de células de 128² que repete a cada ~3,3 u, lida duas vezes
    // em escalas e derivas diferentes: o mínimo das duas dá linhas finas que se
    // cruzam e mudam devagar. A onda entorta as duas leituras.
    vec2 pn = vAguaXZ * 0.3 + normalAgua.xz * 0.18;
    float k1 = texture2D(tAguaCaustica, pn + vec2(uAguaTempo * 0.021, uAguaTempo * 0.013)).r;
    float k2 = texture2D(tAguaCaustica, pn * 1.37 + vec2(-uAguaTempo * 0.017, uAguaTempo * 0.019) + 0.37).r;
    float causticaRede = min(1.0, min(k1, k2) * 1.5);
    float caustica = causticaRede *
                     smoothstep(0.01, 0.05, profAgua) * (1.0 - 0.6 * smoothstep(0.2, 0.6, profAgua)) *
                     uAguaCausticas * luzSuperficie * (1.0 - 0.5 * clamp(aguaRastroPresenca, 0.0, 1.0)) *
                     (1.0 - turvo);
    vec3 corpoAgua = outgoingLight;
    float alfaAgua = 1.0;
    if (uAguaRefracao > 0.5) {
      // Refração: o leito (a cena opaca, copiada antes da 1ª lâmina) visto
      // através da superfície ondulada; o desvio cresce com a profundidade.
      // O alfa da cena marca o leito (ALFA_LEITO, gravado pelo chão): só o
      // leito é desviado. O que está acima do leito — o lobo, troncos, a
      // margem — fica onde está; desviar tudo puxava pixels do lobo para a
      // água ao lado, um vulto ondulando no contorno dele.
      vec2 desvio = normalAgua.xz * uAguaRefracaoForca * clamp(profAgua * 5.0, 0.0, 1.0);
      vec2 uvFundo = gl_FragCoord.xy / uAguaTela;
      vec4 fundoAqui = texture2D(tAguaFundo, uvFundo);
      vec4 fundoDesv = texture2D(tAguaFundo, uvFundo + desvio);
      vec3 fundo = mix(fundoAqui.rgb, fundoDesv.rgb, step(fundoAqui.a, 0.5) * step(fundoDesv.a, 0.5));
      fundo *= 1.0 + caustica * 0.65;
      outgoingLight = fundo * transm + corpoAgua * (1.0 - transm);
    } else {
      // MÉDIA/BAIXA: sem refração; a mistura por alfa faz a absorção
      // média e a cáustica entra como luz somada sobre o leito.
      alfaAgua = clamp(1.0 - dot(transm, vec3(0.3333)), 0.2, 1.0);
      outgoingLight = corpoAgua + irradAgua * caustica * 0.18 * (1.0 - alfaAgua) / alfaAgua;
    }
    // B45c: a espuma é a da 0.1.106, mais branca: a cor e a luz que a acende
    // puxadas para o neutro (o sol da tarde a deixava amarelada), na mesma
    // luminância (ESPUMA_BRANCA).
    vec3 cinza = vec3(dot(irradAgua, vec3(0.2126, 0.7152, 0.0722)));
    // B45d: a espuma lia transparente demais: a mesma cor, um pouco mais
    // clara (ESPUMA_BRILHO); a forma e a cobertura não mudam.
    vec3 corEspuma = mix(uAguaEspuma, vec3(dot(uAguaEspuma, vec3(0.2126, 0.7152, 0.0722))), ${ESPUMA_BRANCA.toFixed(2)})
      * mix(irradAgua, cinza, ${ESPUMA_BRANCA.toFixed(2)}) * ${ESPUMA_BRILHO.toFixed(2)};
    // B45d: o risco orgânico da correnteza (onde ele é a espuma do pixel)
    // vai para o meio-termo entre a espuma e a água (RISCOS_SUAVE).
    float soRisco = clamp(aguaRiscosLinha / max(aguaEspumaLinha, 1e-4), 0.0, 1.0);
    soRisco *= soRisco;
    corEspuma = mix(corEspuma, outgoingLight, ${RISCOS_SUAVE.toFixed(2)} * soRisco * soRisco);
    outgoingLight = mix(outgoingLight, corEspuma, aguaEspumaLinha);
    float alfaCorpo = max(alfaAgua, aguaEspumaLinha * 0.92);
    // Reflexo por tela (A3), por cima do corpo da água (leito refratado + luz
    // espalhada). O raio sai refletido na normal da onda — mais calma com a
    // nitidez alta, para a imagem não ficar entortando — e anda na cena; o que
    // a água espelha é a cor da cena no acerto, e onde o raio sai da tela ou
    // não acerta vale o céu pintado (gradiente horizonte → zênite, como o domo).
    // Fresnel estilizado: a câmera vê a água de cima, onde o Fresnel físico
    // seria ~2% e o espelho sumiria; aqui ele nunca some e cresce rasante.
    float calma = mix(1.0, ${CALMA_NITIDA}, uAguaRefNitidez);
    vec3 normalRef = normalize(vec3(normalAgua.x * calma, 1.0, normalAgua.z * calma));
    vec3 dirRef = reflect(-vistaAgua, normalRef);
    vec3 refletido = mix(uAguaCeu, uAguaZenite, smoothstep(-0.06, 0.6, dirRef.y));
#ifdef AGUA_SO_RAIO
    if (aguaCobertura <= 0.0) discard;
    aguaRaio = aguaRaioNaCena(vAguaMundo, dirRef);
#else
#if defined(AGUA_ESPELHO)
    if (aguaCobertura > 0.0) {
      vec4 cena = aguaEspelho(vAguaMundo, normalRef);
#elif defined(BEIRA_POCA)
    if (aguaCobertura > 0.0) {
      vec4 cena = aguaCorpoRefletido(vAguaMundo, dirRef);
#else
    if (uAguaRefPassos > 0.5 && aguaCobertura > 0.0) {
      vec4 cena = aguaReflexoTela(vAguaMundo, dirRef);
#endif
      // MA2: a cortina da cachoeira (corredeira acima de 1) é inclinada e não espelha a encosta.
      refletido = mix(refletido, cena.rgb, cena.a * (1.0 - smoothstep(1.0, 1.4, vFluxoAgua.w)));
    }
#endif
    float fresnelRef = 0.3 + 0.7 * pow(1.0 - clamp(dot(normalRef, vistaAgua), 0.0, 1.0), 2.0);
    // Marolas do lago (A5): cristas largas e lentas, em manchas que derivam,
    // que espelham um pouco mais o céu. Só cor do reflexo: a normal, o R2 e o
    // B2 seguem iguais.
    float marolaLago = 0.0;
    if (uAguaMarolas > 0.5 && aguaLago > 0.0) {
      float fase = dot(vAguaXZ, vec2(0.83, 0.55)) * 1.7 + aguaRuido(vAguaXZ * 0.35) * 3.0 - uAguaTempo * 0.5;
      float crista = 0.5 + 0.5 * sin(fase);
      crista *= crista; crista *= crista;
      marolaLago = crista * aguaLago * (1.0 - 0.7 * turvo) *
        smoothstep(0.35, 0.75, aguaRuido(vAguaXZ * 0.45 + vec2(uAguaTempo * 0.04, -uAguaTempo * 0.03)));
      refletido *= 1.0 + 0.12 * marolaLago;
    }
    float forcaRef = clamp(fresnelRef * uAguaReflexo * (1.0 + 0.45 * marolaLago), 0.0, 0.9) * semEspuma;
    // O reflexo é uma camada sobre o corpo: o alfa final é a união das duas.
    float alfaTotal = forcaRef + (1.0 - forcaRef) * alfaCorpo;
    outgoingLight = (refletido * forcaRef + outgoingLight * ((1.0 - forcaRef) * alfaCorpo)) / max(alfaTotal, 1e-4);
    diffuseColor.a = alfaTotal * aguaCobertura;
  }
  // B2 cobre a camada da água também sem refração (MÉDIA/BAIXA).
  // Compensa o alfa: o brilho não some nos perfis de composição por alfa.
  // A inclinação do brilho é a das ondas (normalAgua) mais a capilar de mundo.
  // 60 = radiância do disco relativa à tela; o teto 2 por pixel impede um ponto
  // estourado. As condições são uniformes: fwidth segue em fluxo uniforme.
  vec3 brilho = vec3(0.0);
  if (dot(uAguaBrilhoSol + uAguaBrilhoLua, vec3(1.0)) > 0.0) {
    vec2 gAgua = -normalAgua.xz / normalAgua.y + aguaCapilar(vAguaXZ, uAguaTempo);
    if (dot(uAguaBrilhoSol, vec3(1.0)) > 0.0)
      brilho += uAguaBrilhoSol * min(60.0 * aguaReflexoAstro(uAguaAstroSol, uAguaRaioSol, gAgua, vistaAgua), 2.0);
    if (dot(uAguaBrilhoLua, vec3(1.0)) > 0.0)
      brilho += uAguaBrilhoLua * min(60.0 * aguaReflexoAstro(uAguaAstroLua, uAguaRaioLua, gAgua, vistaAgua), 2.0);
  }
  outgoingLight += brilho * uAguaBrilho * semEspuma * aguaCobertura / max(diffuseColor.a, 0.2);`,
      );
    // DS7: o passe do raio só guarda a distância; o resto da luz da água, sem uso ali, o compilador tira.
    if (soRaio) {
      shader.vertexShader = `uniform vec2 uAguaTela;\n${shader.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>${VERTICE_DO_RAIO}`)}`;
      shader.fragmentShader = shader.fragmentShader.replace('#include <dithering_fragment>', 'gl_FragColor = aguaGuardarRaio(aguaRaio);');
    }
    luzAgua.tAguaCaustica.value ??= texturaDaCaustica();
  };
  return material;
}

/**
 * A7b: o que um vértice da treliça tem de FIXO enquanto o relevo da janela não
 * muda — chão fino, peso da faixa editável e, só perto do rio/lago, a água fixa
 * do ponto, se ela desenha algum vizinho e o fluxo dela. A malha das poças é
 * refeita várias vezes por segundo; recalcular `aguaFixaEm` em cada vértice (e
 * em 8 vizinhos) a cada vez era o grosso do custo perto de rios e lagos.
 */
interface VerticeFixo {
  chao: number;
  influencia: number;
  /** `undefined` = ainda não consultado (só se consulta perto da água fixa). */
  fixa?: AguaFixa | null;
  fixaPerto?: boolean;
  /** Distância com sinal até a beira da água fixa (positiva dentro). */
  borda?: number;
  /** O fluxo da água fixa com a pluma da foz. */
  fluxoFixo?: readonly [number, number, number, number];
  /** A turbidez do lugar (`turbidezDoRelevo`): a do pântano, também fora da água fixa. */
  turvo?: number;
}
/** As bocas de rio que um ponto pode pedir (`bocasDaChave`, com a tabela do Worker). */
export type BocasEm = (x: number, z: number) => readonly BocaPluma[];
const verticesFixos = new WeakMap<MapaGerado, { selos: number; relevo: unknown; tabela: Map<number, VerticeFixo> }>();

function tabelaVertices(mapa: MapaGerado, selos: number): Map<number, VerticeFixo> {
  const atual = verticesFixos.get(mapa);
  if (atual && atual.selos === selos && atual.relevo === mapa.relevo) return atual.tabela;
  const tabela = new Map<number, VerticeFixo>();
  verticesFixos.set(mapa, { selos, relevo: mapa.relevo, tabela });
  return tabela;
}

/**
 * A7c: retângulo de células da janela `[x0, x1) × [z0, z1)` onde a lâmina da
 * grade é desenhada. A chuva molha a janela inteira (80×80); a malha só sai
 * no que a câmera mostra.
 */
export interface RegiaoPocas {
  x0: number;
  z0: number;
  x1: number;
  z1: number;
}

/** Margem (células) e passo de arredondamento do recorte da câmera. */
export const MARGEM_REGIAO_POCAS = 3;
export const PASSO_REGIAO_POCAS = 4;

const DIR_REGIAO = new THREE.Vector3();
const PONTO_REGIAO = new THREE.Vector3();
const CANTOS_REGIAO = [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const;

/**
 * A7c: o recorte da tela (qualquer yaw/pitch) projetado no
 * plano `y = yChao`, em células da janela de canto `origem`, com
 * `MARGEM_REGIAO_POCAS` de folga (morro e vale mudam um pouco o ponto) e
 * arredondado para fora em `PASSO_REGIAO_POCAS` — andar um pouco não muda o
 * recorte, então não força refazer a malha. Limitado à grade. `giro`: o
 * quadrado que cobre a tela em qualquer giro da câmera em torno do centro dela
 * (na cheia a água toda sai daqui, e a malha nova leva quadros para ficar pronta).
 */
export function regiaoDaCamera(
  camera: THREE.OrthographicCamera, yChao: number, origem: readonly [number, number],
  largura: number, altura: number, giro = false,
): RegiaoPocas {
  camera.updateMatrixWorld();
  // N2: vetores e cantos reaproveitados (a conta é a mesma, todo quadro).
  const dir = DIR_REGIAO;
  camera.getWorldDirection(dir);
  let minX = Infinity, minZ = Infinity, maxX = -Infinity, maxZ = -Infinity;
  const p = PONTO_REGIAO;
  let raioGiro = 0, ax = 0, az = 0, bx = 0, bz = 0;
  for (const [sx, sy] of CANTOS_REGIAO) {
    p.set(sx, sy, -1).unproject(camera);
    raioDoCanto(camera, sx, sy, p, dir);
    // O horizonte quase raso fica limitado.
    const t = Math.abs(dir.y) > 0.05 ? (yChao - p.y) / dir.y : 0;
    const x = p.x + dir.x * t - origem[0];
    const z = p.z + dir.z * t - origem[1];
    minX = Math.min(minX, x); maxX = Math.max(maxX, x);
    minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z);
    // A tela no chão é um paralelogramo: o maior meio-diagonal é o raio do giro.
    if (sy < 0) { if (sx < 0) { ax = x; az = z; } else { bx = x; bz = z; } }
    else raioGiro = Math.max(raioGiro, Math.hypot(x - (sx < 0 ? bx : ax), z - (sx < 0 ? bz : az)) / 2);
  }
  if (giro) {
    const cx = (minX + maxX) / 2, cz = (minZ + maxZ) / 2;
    minX = cx - raioGiro; maxX = cx + raioGiro;
    minZ = cz - raioGiro; maxZ = cz + raioGiro;
  }
  const m = MARGEM_REGIAO_POCAS, q = PASSO_REGIAO_POCAS;
  const baixo = (v: number): number => Math.floor((v - m) / q) * q;
  const alto = (v: number): number => Math.ceil((v + m) / q) * q;
  if (![minX, minZ, maxX, maxZ].every(Number.isFinite)) return { x0: 0, z0: 0, x1: largura, z1: altura };
  return {
    x0: Math.max(0, baixo(minX)), z0: Math.max(0, baixo(minZ)),
    x1: Math.min(largura, alto(maxX)), z1: Math.min(altura, alto(maxZ)),
  };
}

/**
 * Malha contínua da água da simulação sobre a treliça do relevo. Só entram as
 * células molhadas e o anel em volta delas (onde a borda esmaece). Atributos:
 * posição, normal e cor RGBA (A = cobertura 0..1). A7b: `prof` é a
 * profundidade a desenhar por célula (a visual, suavizada no tempo por
 * `criarPocas`); sem ela, a da simulação.
 */
export function geometriaPocas(
  agua: Agua, mapa: MapaGerado, prof: ArrayLike<number> = agua.agua, regiao?: RegiaoPocas, bocasEm?: BocasEm,
): THREE.BufferGeometry {
  const obra = obraGeometriaPocas(agua, mapa, prof, regiao, bocasEm);
  for (;;) {
    const r = obra.next();
    if (r.done) return r.value;
  }
}

/** AC19: células da lâmina por pedaço da obra (`obraGeometriaPocas`). */
export const CELULAS_POR_PEDACO_POCAS = 64;
/** AC19: linhas da grade varridas por pedaço, na procura das células molhadas. */
export const LINHAS_POR_PEDACO_POCAS = 20;

/**
 * AC19: a conta de `geometriaPocas` em pedaços (`yield` entre eles): a
 * varredura em faixas de `LINHAS_POR_PEDACO_POCAS` linhas, os vértices de
 * `CELULAS_POR_PEDACO_POCAS` células por vez, a margem e a malha. O que a
 * água muda a cada passo (fluxo, chão, rios, cheia) é copiado no começo,
 * então a malha sai igual à de uma vez só, feita no instante em que a obra
 * começou. `prof` não pode mudar enquanto a obra anda (a lâmina não relaxa
 * a profundidade desenhada no meio dela).
 */
export function* obraGeometriaPocas(
  aguaViva: Agua, mapa: MapaGerado, prof: ArrayLike<number> = aguaViva.agua, regiao?: RegiaoPocas, bocasEm?: BocasEm,
): Generator<void, THREE.BufferGeometry, void> {
  const { largura, altura } = aguaViva;
  const nCel = largura * altura;
  const fluxoX = new Float64Array(nCel), fluxoZ = new Float64Array(nCel);
  for (let i = 0; i < nCel; i++) {
    fluxoX[i] = aguaViva.fluxo[i].x;
    fluxoZ[i] = aguaViva.fluxo[i].y;
  }
  const agua = {
    sobeCheia: aguaViva.sobeCheia,
    bolsao: aguaViva.bolsao,
    rios: new Map(aguaViva.rios),
    rioDeCheia: new Set(aguaViva.rioDeCheia),
    chao: aguaViva.chao.slice(),
  };
  const rx0 = regiao?.x0 ?? 0, rz0 = regiao?.z0 ?? 0;
  const rx1 = regiao?.x1 ?? largura, rz1 = regiao?.z1 ?? altura;
  const r = RESOLUCAO_RELEVO;
  const [ox, oz] = mapa.origem;
  const selos = (mapa.relevo as CampoEditavel | undefined)?.selos ?? [];
  const fixos = tabelaVertices(mapa, selos.length);
  // A7e: na cheia a lâmina da grade cobre o rio/lago fixo no nível subido
  // (`peso` 1: toma a superfície inteira; a lâmina fixa esmaece por baixo).
  const sobe = agua.sobeCheia;
  const pesoCh = pesoCheia(sobe);
  // B59: a terra molhada fora do contorno do rio fica coberta em qualquer nível
  // (`coberturaNaCheia`): a água da cheia ainda está na margem depois que ele
  // volta ao normal, e uma regra presa a `sobe` abriria o barranco de uma vez.
  const bolsao = agua.bolsao;
  // Cada vértice consulta quatro células: a resposta vale a obra inteira (0 =
  // ainda não consultada, 1 = seca, 2 = molhada).
  const consultadas = new Uint8Array(nCel);
  const molhada = (x: number, z: number): boolean => {
    if (x < 0 || z < 0 || x >= largura || z >= altura) return false;
    const i = z * largura + x;
    // A borda editável precisa amostrar também a água fixa vizinha: sem isso
    // o nível interpolado cai ao chão da última célula (retângulos/degraus).
    if (!consultadas[i]) consultadas[i] = prof[i] > LIMIAR_POCA &&
      (!agua.rios.has(i) || (pesoCh > 0 && agua.rioDeCheia.has(i)) ||
        pesoAguaEditavel(selos, ox + x + 0.5, oz + z + 0.5) > 0) ? 2 : 1;
    return consultadas[i] === 2;
  };
  // A7f: perto do rio/lago da cheia a beira segue o plano do nível (ver
  // `profundidadeCheia`); a zona sai dos rios da cheia a cada malha (barato).
  const zonaCheia = zonaDaCheia(agua.rioDeCheia, (i) => agua.chao[i] + (agua.rios.get(i) ?? 0), largura, altura);

  // Células a desenhar: as molhadas e o anel de uma célula em volta. A7b: a
  // profundidade visual ainda molhada conta mesmo se a célula saiu do conjunto
  // ativo da simulação (ela seca aos poucos, sem sumir de um quadro ao outro).
  const celulas = new Set<number>();
  yield;
  for (let i = 0; i < prof.length; i++) {
    if (i > 0 && i % (largura * LINHAS_POR_PEDACO_POCAS) === 0) yield;
    if (!(prof[i] > LIMIAR_POCA)) continue;
    const x = i % largura, z = Math.floor(i / largura);
    // A7c: só o que a câmera mostra (a chuva molha a janela inteira).
    if (x < rx0 || z < rz0 || x >= rx1 || z >= rz1) continue;
    if (!molhada(x, z)) continue;
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx, nz = z + dz;
        if (nx < 0 || nz < 0 || nx >= largura || nz >= altura) continue;
        // B59: a célula de rio vizinha entra seca: a terra dela fora do contorno
        // completa a margem (sem ela, a lâmina coberta acabava em dentes de uma célula).
        const j = nz * largura + nx;
        if (agua.rios.has(j) && !molhada(nx, nz) && !agua.rioDeCheia.has(j)) continue;
        celulas.add(j);
      }
    }
  }

  const pos: number[] = [];
  const cores: number[] = [];
  const cobertura: number[] = [];
  /** A7: profundidade visual (A2), fluxo (A5), turbidez (A6) e a profundidade da margem. */
  const profs: number[] = [];
  const fluxos: number[] = [];
  const turvos: number[] = [];
  const profMargem: number[] = [];
  const empocada: number[] = [];
  const chaves: number[] = [];
  const indices: number[] = [];
  const vertices = new Map<number, number>();
  const ladoTrelica = largura * r + 1;
  const cor = new THREE.Color();

  /** Índice do vértice da treliça local `(u, v)` (em passos de 1/r), criado na 1ª vez. */
  const vertice = (u: number, v: number): number => {
    const chave = v * ladoTrelica + u;
    const existente = vertices.get(chave);
    if (existente !== undefined) return existente;
    const lx = u / r, lz = v / r;
    // Bilinear entre os centros das células (centro da célula k = k + 0,5).
    const fx = lx - 0.5, fz = lz - 0.5;
    const x0 = Math.floor(fx), z0 = Math.floor(fz);
    const tx = fx - x0, tz = fz - z0;
    let profAqui = 0, nivel = 0, pesoNivel = 0, vazaoX = 0, vazaoZ = 0, profMax = 0;
    let amostraRio = false, vizinhoFixo = false, nivelCheia = 0, pesoNivelCheia = 0, naZona = false;
    // B1: a água guardada na microdepressão (`bolsao`, A7d) fica abaixo do
    // chão: só o que passa da borda dela levanta a lâmina. Contorno, cobertura
    // e cor seguem a profundidade inteira (a poça rasa continua à vista).
    let guardada = 0, profAcima = 0, nivelAcima = 0, profMaxAcima = 0;
    for (let k = 0; k < 4; k++) {
      const dx = k & 1, dz = k >> 1;
      const w = (dx ? tx : 1 - tx) * (dz ? tz : 1 - tz);
      if (w <= 0) continue;
      const cx = x0 + dx, cz = z0 + dz;
      if (cx >= 0 && cz >= 0 && cx < largura && cz < altura && zonaCheia[cz * largura + cx] > -Infinity) naZona = true;
      if (!molhada(cx, cz)) {
        if (cx >= 0 && cz >= 0 && cx < largura && cz < altura && agua.rios.has(cz * largura + cx)) vizinhoFixo = true;
        continue;
      }
      const i = cz * largura + cx;
      const p = prof[i];
      profAqui += w * p;
      profMax = Math.max(profMax, p);
      const acima = bolsao ? p - Math.min(p, bolsao[i]) : p;
      guardada += w * (p - acima);
      profAcima += w * acima;
      profMaxAcima = Math.max(profMaxAcima, acima);
      nivelAcima += w * (agua.chao[i] + acima);
      if (mapa.celulas?.[cz]?.[cx] === '~') amostraRio = true;
      nivel += w * (agua.chao[i] + p);
      // A7f: as células da cheia (nível até o do rio vizinho) dão o plano dela.
      if (celulaDaCheia(agua.chao[i] + p, zonaCheia[i])) {
        nivelCheia += w * (agua.chao[i] + p);
        pesoNivelCheia += w;
      }
      // A célula fixa guarda a velocidade do rio, não a vazão: o fluxo dela
      // entra pela água fixa (`fluxoFixo`).
      if (!agua.rios.has(i)) {
        vazaoX += w * fluxoX[i];
        vazaoZ += w * fluxoZ[i];
      }
      pesoNivel += w;
    }
    const wx = ox + lx, wz = oz + lz;
    let est = fixos.get(chave);
    if (!est) {
      est = { chao: alturaChao(mapa.relevo, wx, wz, mapa.semente), influencia: selos.length ? pesoAguaEditavel(selos, wx, wz) : 0 };
      fixos.set(chave, est);
    }
    const chao = est.chao;
    const influencia = est.influencia;
    // A7: a poça encostada no lago/rio fixo consulta a água fixa também, para
    // sumir por baixo dela sem desenhar linha d'água por cima do lago.
    const consulta = amostraRio || vizinhoFixo || influencia > 0;
    if (consulta && est.fixa === undefined) {
      const { agua: aguaAqui, borda } = aguaComBordaEm(wx, wz, mapa.semente);
      est.fixa = aguaAqui;
      est.borda = borda;
      // A lâmina fixa também desenha o vértice seco vizinho da água dela (herda o
      // nível): ali a cobertura da grade é a complementar, não a cheia.
      let perto = !!est.fixa;
      for (let k = 0; !perto && k < 8; k++) {
        const [dx, dz] = VIZINHOS_TRELICA[k];
        perto = !!aguaFixaEm(wx + dx / r, wz + dz / r, mapa.semente);
      }
      est.fixaPerto = perto;
    }
    const fixa = consulta ? est.fixa ?? null : null;
    const fixaPerto = consulta && !!est.fixaPerto;
    // `mistura0`: a do rio interativo (fluxo e turbidez); `mistura`, com a
    // cheia, decide nível e cobertura (A7e).
    const mistura0 = fixaPerto || amostraRio ? influencia : 1;
    const mistura = fixaPerto || amostraRio ? Math.max(influencia, pesoCh) : 1;
    // Plana no nível da água parada, mas nunca acima de chão + profundidade
    // interpolada. Na faixa compartilhada, converge para o MESMO nível da
    // malha fixa em vez de criar uma segunda lâmina em outra altura.
    // A7: água empoçada (cratera, bacia) tem a beira onde o PLANO do nível
    // encontra o chão fino, como nos lagos; a profundidade interpolada entre
    // centros de célula punha a linha d'água reta na divisa das células. A
    // película que escorre continua pela interpolação (acompanha a encosta).
    // A7f: na zona da cheia vale também o plano do nível (a água que
    // transborda é rasa na célula) e a lâmina fica `BEIRA_CHEIA` acima do chão
    // fino, por cima da casca de lama: a beira é a da margem, não a interseção.
    const pesoZona = pesoNivelCheia > 0 ? pesoCh : 0;
    const nivelMedio = pesoNivel > 0 ? nivel / pesoNivel : chao;
    const nivelPlano = pesoZona > 0 ? nivelMedio + (nivelCheia / pesoNivelCheia - nivelMedio) * pesoZona : nivelMedio;
    const plana0 = pesoNivel > 0 ? profundidadePlana(nivelMedio, chao, profAqui, profMax) : profAqui;
    const pocaPlana = pesoZona > 0 ? profundidadeCheia(nivelPlano, chao, plana0, pesoZona) : plana0;
    // O piso vale na zona inteira, também no vértice seco do anel: o triângulo
    // que atravessa a beira não mergulha sob a casca entre os vértices.
    const piso = chao + (naZona ? BEIRA_CHEIA : PELICULA);
    // B1: a altura usa só a água acima das microdepressões (sem elas, a mesma).
    let nivelAlto = nivelPlano, profAlta = Math.max(profAqui, pocaPlana);
    if (guardada > 0 && pesoNivel > 0) {
      const medioAcima = nivelAcima / pesoNivel;
      nivelAlto = nivelPlano - (nivelMedio - medioAcima);
      profAlta = Math.max(profAcima, profundidadePlana(medioAcima, chao, profAcima, profMaxAcima));
    }
    const movel = pesoNivel > 0
      ? Math.max(piso, Math.min(nivelAlto + 0.004, chao + profAlta + PELICULA))
      : piso;
    const y = fixa ? movel * mistura + (fixa.nivel + sobe + FOLGA_LAMINA) * (1 - mistura) : movel;
    const profFixa = fixa ? Math.max(0, fixa.nivel + sobe - chao) : 0;
    const profGrade = fixa ? pocaPlana * mistura + profFixa * (1 - mistura) : pocaPlana;
    const profVisual = Math.max(0, profGrade);
    // A7: a cobertura é a da lâmina fixa (cheia até a linha d'água, que sai da
    // margem); só a faixa solta esmaece, complementar à malha fixa. A cor usa a
    // mesma reta rasa→funda dos lagos (satura em 0,6 u).
    const c = coberturaNaCheia(mistura, est.borda ?? -Infinity);
    cor.copy(RASA).lerp(FUNDA, Math.min(1, profVisual / 0.6));
    // Fluxo da grade (vazão ÷ profundidade) e, na faixa, o do rio fixo.
    const grade = pesoNivel > 0
      ? fluxoVisualGrade(vazaoX / pesoNivel, vazaoZ / pesoNivel, profAqui / pesoNivel)
      : [0, 0, 0, 0] as [number, number, number, number];
    let doRio: readonly [number, number, number, number] | null = null;
    if (fixa && mistura0 < 1) {
      doRio = est.fluxoFixo ??= fluxoVisual(fixa, wx, wz, bocasEm?.(wx, wz) ?? []);
    }
    const f = doRio ? misturarFluxos(grade, doRio, mistura0) : grade;
    const n = pos.length / 3;
    pos.push(wx, y, wz);
    cores.push(cor.r, cor.g, cor.b, c);
    cobertura.push(c);
    profs.push(profVisual);
    fluxos.push(f[0], f[1], f[2], f[3]);
    turvos.push(est.turvo ??= turbidezDoRelevo(wx, wz, mapa.semente));
    // Sobre a água fixa o vértice conta como molhado: sem linha d'água ali.
    profMargem.push(Math.max(profGrade, profFixa * (1 - mistura)));
    // A7f: na zona da cheia a margem também é desfocada (a treliça de 0,5 u
    // desenhava a beira em segmentos retos; na vazante, a água que fica na
    // margem acima do rio saía no desenho das células).
    empocada.push(Math.max(fixa ? 0 : pesoEmpocada(profMax), naZona ? pesoCh : 0));
    chaves.push(u, v);
    vertices.set(chave, n);
    return n;
  };

  yield;
  let feitas = 0;
  for (const i of celulas) {
    if (feitas > 0 && feitas % CELULAS_POR_PEDACO_POCAS === 0) yield;
    feitas++;
    const x = i % largura, z = Math.floor(i / largura);
    for (let sv = 0; sv < r; sv++) {
      for (let su = 0; su < r; su++) {
        const u = x * r + su, v = z * r + sv;
        const a = vertice(u, v), b = vertice(u + 1, v);
        const s = vertice(u, v + 1), d = vertice(u + 1, v + 1);
        if (cobertura[a] + cobertura[b] + cobertura[s] + cobertura[d] <= 0) continue;
        // Os quatro cantos secos: a linha d'água não passa por este quadrado.
        if (Math.max(profMargem[a], profMargem[b], profMargem[s], profMargem[d]) <= LIMIAR_MARGEM_POCA) continue;
        // a→d→b e a→s→d: viradas para cima e na diagonal NW–SE do terreno.
        indices.push(a, d, b, a, s, d);
      }
    }
  }

  // A7: margem d'água numa treliça densa que cobre os vértices criados (os de
  // fora ficam secos: o molhado mais perto está a mais de meia célula).
  yield;
  const total = pos.length / 3;
  const margem = new Float32Array(total).fill(-MARGEM_MAX);
  if (indices.length) {
    let u0 = Infinity, v0 = Infinity, u1 = -Infinity, v1 = -Infinity;
    for (let k = 0; k < total; k++) {
      u0 = Math.min(u0, chaves[2 * k]); u1 = Math.max(u1, chaves[2 * k]);
      v0 = Math.min(v0, chaves[2 * k + 1]); v1 = Math.max(v1, chaves[2 * k + 1]);
    }
    const lado = u1 - u0 + 1, linhas = v1 - v0 + 1;
    const grade = new Float32Array(lado * linhas).fill(Number.NaN);
    const pesos = new Float32Array(lado * linhas);
    for (let k = 0; k < total; k++) {
      const j = (chaves[2 * k + 1] - v0) * lado + chaves[2 * k] - u0;
      grade[j] = profMargem[k];
      pesos[j] = empocada[k];
    }
    yield;
    const suave = suavizarProfundidade(grade, pesos, lado, linhas);
    yield;
    const d = yield* obraMargemDaGrade(suave, lado, linhas, 1 / r);
    for (let k = 0; k < total; k++) margem[k] = d[(chaves[2 * k + 1] - v0) * lado + chaves[2 * k] - u0];
  }

  yield;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(cores, 4));
  geo.setAttribute('margemAgua', new THREE.BufferAttribute(margem, 1));
  geo.setAttribute('profAgua', new THREE.Float32BufferAttribute(profs, 1));
  geo.setAttribute('fluxoAgua', new THREE.Float32BufferAttribute(fluxos, 4));
  geo.setAttribute('turvoAgua', new THREE.Float32BufferAttribute(turvos, 1));
  geo.setIndex(indices);
  yield;
  if (indices.length) geo.computeVertexNormals();
  yield;
  geo.computeBoundingSphere();
  return geo;
}

/**
 * A malha das poças antes da primeira água: sem vértice, mas com os atributos
 * de `obraGeometriaPocas`. A chave do programa sai deles (normal, alfa na
 * cor): sem eles o boot aquece outro programa, e o da poça de verdade compila
 * no meio da chuva.
 */
function geometriaPocasVazia(): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  const itens = { position: 3, color: 4, margemAgua: 1, profAgua: 1, fluxoAgua: 4, turvoAgua: 1, normal: 3 };
  for (const [nome, n] of Object.entries(itens)) geo.setAttribute(nome, new THREE.Float32BufferAttribute([], n));
  return geo;
}

/** Alguma célula com profundidade desenhada acima de `LIMIAR_POCA` (senão a malha sai vazia)? */
function temPoca(prof: ArrayLike<number>): boolean {
  for (let i = 0; i < prof.length; i++) if (prof[i] > LIMIAR_POCA) return true;
  return false;
}

/** Até quantas células do animal o reflexo dele chega: o corpo adulto, no pulo ou 1 u acima da poça, na câmera mais deitada. */
const ALCANCE_DO_CORPO = 7;

/** AC19: tempo (ms) de obra da malha das poças por quadro (pelo menos um pedaço). */
export const ORCAMENTO_POCAS_MS = 3;

/**
 * A lâmina da água de grade da janela: uma malha só, refeita aos poucos (AC19)
 * quando a profundidade desenhada anda `MUDANCA_POCAS`, quando muda o recorte da
 * câmera, a cheia ou o relevo, e o que ficou devendo sai a cada `IDADE_POCAS`.
 */
export function criarPocas(grupo: THREE.Object3D, opcoes: { orcamentoMs?: number; relogio?: () => number } = {}): {
  atualizar(agua: Agua, mapa: MapaGerado, dt: number, regiao?: RegiaoPocas, bocasEm?: BocasEm): void;
  dispose(): void;
  /** AC19: pedaços de obra feitos, quadros com obra e o maior número de pedaços num quadro. */
  readonly estado: { pedacos: number; quadros: number; maiorPorQuadro: number; recomecos: number };
  /** AC19: a profundidade desenhada (a que a obra lê), por célula; a grama a lê (`poca_grama`). */
  profundidadeDesenhada(): Float32Array;
  /** Sobe quando a profundidade desenhada muda. */
  versaoDesenhada(): number;
  /** Há poça ou cheia ao alcance do reflexo de um corpo no ponto de mundo? O rio e o lago também contam: podem ter cratera. */
  aoPeDe(x: number, z: number): boolean;
} {
  const orcamentoMs = opcoes.orcamentoMs ?? ORCAMENTO_POCAS_MS;
  const relogio = opcoes.relogio ?? ((): number => performance.now());
  const estado = { pedacos: 0, quadros: 0, maiorPorQuadro: 0, recomecos: 0 };
  // A7: o mesmo material com contorno dos lagos e rios (linha d'água, A2, R2,
  // B2, fluidez), o mesmo programa: os perfis só trocam uniforms.
  const material = materialAguaRasa([RASA, FUNDA]);
  const mesh = new THREE.Mesh(geometriaPocasVazia(), material);
  mesh.name = 'pocas_relevo';
  // Ordem fixa: lagos/rios (2) e depois esta lâmina (3), que cobre a faixa
  // compartilhada do rio interativo; sem empate decidido pela distância.
  mesh.renderOrder = 3;
  // Sem lago no quadro, a poça é a primeira lâmina: ela copia o fundo (a
  // refração). Com lago antes, a cópia do quadro já existe.
  mesh.onBeforeRender = copiarFundoAgua;
  mesh.frustumCulled = false;
  // L1.7: sem triângulo a lâmina fica fora da lista — não copia o fundo (a
  // cópia só serve a uma lâmina desenhada) e não troca de programa. Compila
  // no desenho de aquecimento do boot (`malhas_vazias.ts`).
  const mostrarSeTem = (): void => {
    mesh.visible = (mesh.geometry.index?.count ?? 0) > 0;
  };
  mostrarSeTem();
  grupo.add(mesh);
  let ultimaAgua: Agua | null = null;
  let ultimoMapa: MapaGerado | null = null;
  let ultimaVersao = -1;
  let bocas: BocasEm | undefined;
  let acumulado = 0;
  /** A7b: profundidade desenhada, que segue a da simulação com atraso curto. */
  let visual = new Float32Array(0);
  let versaoVisual = 0;
  /** A7c: o recorte da câmera da última malha (`undefined` = janela inteira). */
  let ultimaRegiao: RegiaoPocas | undefined;
  /** DO1: a lâmina, a cheia e o relevo com que a última malha foi feita, e a idade dela (s). */
  let daMalha = new Float32Array(0), cheiaDaMalha = 0, selosDaMalha: unknown = null, idade = 0;
  /** DO1: a lâmina andou e a malha ainda não: ela se refaz na idade, mesmo com a água já parada. */
  let devendo = false;
  const mesmaRegiao = (a?: RegiaoPocas, b?: RegiaoPocas): boolean =>
    a === b || (!!a && !!b && a.x0 === b.x0 && a.z0 === b.z0 && a.x1 === b.x1 && a.z1 === b.z1);
  /**
   * AC19: a malha nova em obra (`obraGeometriaPocas`), uns pedaços por
   * quadro até `orcamentoMs`; a lâmina de antes fica à vista até ela acabar.
   */
  let obra: Generator<void, THREE.BufferGeometry, void> | null = null;
  /** AC19: os selos do relevo quando a obra começou (cada edição troca o array). */
  let obraSelos: unknown = null;
  /** AC19: a obra já foi recomeçada por uma região nova da câmera (só uma vez por obra). */
  let obraRecomecada = false;
  const selosDe = (mapa: MapaGerado): unknown => (mapa.relevo as CampoEditavel | undefined)?.selos ?? null;
  const largarObra = (): void => {
    obra?.return(undefined as unknown as THREE.BufferGeometry);
    obra = null;
  };
  const trocar =(geo: THREE.BufferGeometry): void => {
    mesh.geometry.dispose();
    mesh.geometry = geo;
    mostrarSeTem();
  };
  const anotar = (agua: Agua, mapa: MapaGerado, regiao?: RegiaoPocas): void => {
    ultimaAgua = agua;
    ultimoMapa = mapa;
    ultimaVersao = agua.versao;
    ultimaRegiao = regiao && { ...regiao };
    if (daMalha.length !== visual.length) daMalha = new Float32Array(visual.length);
    daMalha.set(visual);
    cheiaDaMalha = agua.sobeCheia;
    selosDaMalha = selosDe(mapa);
    idade = 0;
    devendo = false;
  };
  const avancar = (): void => {
    if (!obra) return;
    const prazo = relogio() + orcamentoMs;
    let pedacos = 0;
    do {
      const r = obra.next();
      pedacos++;
      if (r.done) {
        obra = null;
        trocar(r.value);
        break;
      }
    } while (relogio() < prazo);
    estado.pedacos += pedacos;
    estado.quadros++;
    estado.maiorPorQuadro = Math.max(estado.maiorPorQuadro, pedacos);
  };
  const refazer = (agua: Agua, mapa: MapaGerado, regiao?: RegiaoPocas): void => {
    obra?.return(undefined as unknown as THREE.BufferGeometry);
    obra = null;
    trocar(geometriaPocas(agua, mapa, visual, regiao, bocas));
    anotar(agua, mapa, regiao);
  };
  return {
    estado,
    profundidadeDesenhada: () => visual,
    versaoDesenhada: () => versaoVisual,
    aoPeDe(x, z) {
      if (!ultimaAgua || !ultimoMapa) return false;
      // A cheia cobre terra que a simulação deixa seca.
      if (ultimaAgua.sobeCheia > 0) return true;
      const { largura: L, altura: A } = ultimaAgua;
      const i = Math.floor(x - ultimoMapa.origem[0]), j = Math.floor(z - ultimoMapa.origem[1]);
      for (let b = Math.max(0, j - ALCANCE_DO_CORPO); b <= Math.min(A - 1, j + ALCANCE_DO_CORPO); b++) {
        for (let a = Math.max(0, i - ALCANCE_DO_CORPO); a <= Math.min(L - 1, i + ALCANCE_DO_CORPO); a++) if (visual[b * L + a] > LIMIAR_POCA) return true;
      }
      return false;
    },
    atualizar(agua, mapa, dt, regiao, bocasEm): void {
      bocas = bocasEm;
      acumulado += Math.max(0, dt);
      idade += Math.max(0, dt);
      if (ultimaAgua !== agua || ultimoMapa !== mapa || visual.length !== agua.agua.length) {
        // Janela nova: parte da água que ela já tem (sem encher do zero).
        // A malha velha é da janela antiga: a nova sai inteira, já.
        visual = Float32Array.from(agua.agua);
        versaoVisual++;
        acumulado = 0;
        refazer(agua, mapa, regiao);
        return;
      }
      // AC19: com obra andando, a profundidade desenhada não relaxa (a obra a lê).
      if (obra) {
        if (selosDe(mapa) !== obraSelos) {
          // Relevo editado no meio: a obra leria o chão novo com a cópia
          // velha da água (lâmina misturada). Larga e começa outra já.
          largarObra();
          estado.recomecos++;
          obra = obraGeometriaPocas(agua, mapa, visual, regiao, bocas);
          obraSelos = selosDe(mapa);
          obraRecomecada = false;
          anotar(agua, mapa, regiao);
        } else if (!obraRecomecada && !mesmaRegiao(regiao, ultimaRegiao)) {
          // A câmera mostrou células novas: recomeça com o recorte novo (a
          // lâmina anterior fica até ela acabar). Uma vez por obra, para um
          // giro contínuo não a recomeçar para sempre; a região que mudar
          // depois entra na obra seguinte, logo que esta acabar.
          largarObra();
          estado.recomecos++;
          obra = obraGeometriaPocas(agua, mapa, visual, regiao, bocas);
          obraRecomecada = true;
          anotar(agua, mapa, regiao);
        }
        avancar();
        return;
      }
      // A câmera mostrou células novas: a malha acompanha já.
      const novaRegiao = !mesmaRegiao(regiao, ultimaRegiao);
      if (acumulado < INTERVALO_POCAS && !novaRegiao) return;
      const mudou = relaxarProfundidade(visual, agua.agua, acumulado, agua.rios);
      if (mudou > 0) versaoVisual++;
      acumulado = 0;
      if (mudou === 0 && ultimaVersao === agua.versao && !novaRegiao && !devendo) return;
      if (!novaRegiao && idade < IDADE_POCAS && agua.sobeCheia === cheiaDaMalha
        && selosDe(mapa) === selosDaMalha && !mudouPocas(daMalha, visual, agua.largura, regiao)) {
        devendo = true;
        return;
      }
      // N2: janela seca (nenhuma profundidade desenhada passa do limiar) e a
      // malha já vazia: a nova também sairia vazia. Só a memória anda.
      if ((mesh.geometry.getAttribute('position')?.count ?? 0) === 0 && !temPoca(visual)) {
        ultimaAgua = agua;
        ultimoMapa = mapa;
        ultimaVersao = agua.versao;
        ultimaRegiao = regiao && { ...regiao };
        return;
      }
      // AC19: em pedaços (antes, a malha inteira neste quadro: até ~27 ms no S24 na tempestade).
      obra = obraGeometriaPocas(agua, mapa, visual, regiao, bocas);
      obraSelos = selosDe(mapa);
      obraRecomecada = false;
      anotar(agua, mapa, regiao);
      avancar();
    },
    dispose(): void {
      obra?.return(undefined as unknown as THREE.BufferGeometry);
      obra = null;
      grupo.remove(mesh);
      mesh.geometry.dispose();
      material.dispose();
    },
  };
}
