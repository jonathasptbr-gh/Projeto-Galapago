/** Lâmina temporária da água da simulação (chuva, emissão do corpo, escorrimento) sobre o
 * relevo do jogo, e o material de borda orgânica que ela divide com os lagos.
 *
 * Correção visual (2026-12-03, operador): a versão da T5 desenhava cada célula
 * molhada como um quadrado HORIZONTAL próprio, na altura média dela. Em encosta
 * as células vizinhas viravam degraus, cada plano atravessava o chão inclinado
 * e era cortado em linha reta — lâminas quadradas deslizando pelo terreno.
 *
 * Agora:
 * - a malha usa a MESMA treliça do terreno (2 vértices por célula, diagonal
 *   NW–SE) e os vértices são compartilhados entre células;
 * - a profundidade e o nível são interpolados entre os CENTROS das células
 *   (bilinear), então a água varia de vértice em vértice, não de célula em
 *   célula;
 * - a altura de cada vértice é `max(chão + película, min(nível, chão +
 *   profundidade))`: a água parada fica plana no nível dela e a que escorre
 *   acompanha a encosta logo acima do chão — nada flutua além da própria
 *   profundidade, nada é cortado em degrau;
 * - a cobertura (0..1) sai da profundidade e o fragmento recorta a borda com
 *   ruído de mundo, em vez do contorno quadrado da célula.
 *
 * O mar continua com a sua malha/textura por chunk.
 */
import * as THREE from 'three';
import type { Agua } from './sim/agua';
import { alturaChao } from './sim/mapa/altura_jogo';
import type { MapaGerado } from './sim/mapa/janela';
import { RESOLUCAO_RELEVO, aguaFixaEm, type AguaFixa } from './sim/mapa/relevo';
import { pesoAguaEditavel, type CampoEditavel } from './sim/mapa/edicao_relevo';
import { ESTILO_PADRAO, type EstiloAgua } from './estilo';
import type { FluidezAgua, ModoReflexo } from './qualidade';
import { MARGEM_MAX } from './sim/agua_margem';
import {
  AVANCO_MAX_GLSL, BEIRA_VIVA_GLSL, atualizarBeiraViva, definirCheiaDaBeira, definirOndaDoPerfil, uniformsBeira,
} from './beira_viva_view';
import { pesoCheia } from './sim/chuva_agua';
import { OTIM } from './otim';
import { comChavesDaAgua, definesDaAgua, texturaDaCaustica } from './agua_medicao';
import { comContornoNaLinha } from './agua_contorno_linha';
import { BEIRA_CHEIA, LIMIAR_MARGEM_POCA, celulaDaCheia, fluxoVisualGrade, profundidadeCheia, zonaDaCheia, obraMargemDaGrade, misturarFluxos, pesoEmpocada, profundidadePlana,
  relaxarProfundidade,
  suavizarProfundidade } from './sim/agua_poca';
import { fluxoVisual, MAX_EPICENTROS_AGUA, PASSO_EPICENTRO, RASTRO_ARRASTO, RASTRO_ONDA_MAX, RASTRO_RAZAO_ONDA,
  RASTRO_TANGENCIA, RASTRO_VIDA_CORRENTE, VIDA_EPICENTRO, selecionarEpicentros, type EpicentroAgua, type ObstaculoAgua } from './sim/agua_fluidez';
import { FRENTE_ESTEIRA, ONDA_KELVIN_MAX, PERIODO_ANEIS, RAZAO_KELVIN } from './sim/agua_esteira';

/** Os 8 vizinhos de um vértice da treliça (em passos da treliça). */
const VIZINHOS_TRELICA: ReadonlyArray<readonly [number, number]> = [
  [1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1],
];
/** Profundidade abaixo da qual a célula conta como seca para o desenho. */
export const LIMIAR_POCA = 0.005;
/** Profundidade (unidades) a partir da qual a cobertura é total. */
export const PROF_CHEIA = 0.03;
/** Folga da película acima do chão (evita disputa de profundidade com a malha). */
export const PELICULA = 0.012;
/**
 * A7b: intervalo (s) entre refazer a malha das poças. A profundidade desenhada
 * relaxa para a da simulação (`relaxarProfundidade`), então cada refazer
 * muda pouco e a borda não salta.
 */
export const INTERVALO_POCAS = 0.15;

const RASA = new THREE.Color('#4f9bc0');
const FUNDA = new THREE.Color('#245f86');
/** Destaque discreto da crista e espuma; não muda forma, vida nem teto da normal. */
const DESTAQUE_RASTRO = 1.15;
/** Teto do vetor de obstáculos (rocha/tronco) do shader; o perfil usa até isto. */
export const MAX_OBSTACULOS_AGUA = 12;
/** B45b: brilho da espuma sobre a irradiância da lâmina (a espuma espalha mais luz que a água lisa). */
export const ESPUMA_BRILHO = 1.3;
/** B45b: curva de cobertura da espuma do fluxo e do rastro, 1 − (1 − e)^c. */
export const ESPUMA_CURVA = 1.4;
/** B45c: no ANTIGO, quanto a cor da espuma e a luz que a acende vão para o neutro (0 = a 0.1.106). */
export const ESPUMA_BRANCA = 0.7;
/**
 * B45d (TG1: a espuma do ANTIGO parecia transparente/sutil demais): o quanto a
 * cor dela sobe (× a luz que a acende), sem mudar forma, cobertura nem movimento.
 */
export const ESPUMA_ANTIGO_BRILHO = 1.18;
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
  cheio: { passos: 32, refino: 6, alcance: 14 },
  reduzido: { passos: 12, refino: 3, alcance: 10 },
  ceu: { passos: 0, refino: 0, alcance: 0 },
};

// Os dois materiais (rio fixo por chunk e grade editável) dividem estes
// uniformes. A animação corre na GPU, sem reconstruir malha a cada quadro.
const luzAgua = {
  uAguaTempo: { value: 0 },
  uAguaLuz: { value: new THREE.Color(1, 1, 1) },
  uAguaSol: { value: new THREE.Vector3(0.4, 0.8, 0.3) },
  uAguaCeu: { value: new THREE.Color('#8eabc1') },
  uAguaCamera: { value: new THREE.Vector3(0, 20, 10) },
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
  // AC16: a rede da cáustica nova (`agua_medicao`), posta na 1ª compilação com ela.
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
  uAguaCamPos: { value: new THREE.Vector3(0, 20, 10) },
  uAguaCamDir: { value: new THREE.Vector3(0, -0.78, -0.62) },
  uAguaCamDireita: { value: new THREE.Vector3(1, 0, 0) },
  uAguaCamCima: { value: new THREE.Vector3(0, 0.62, -0.78) },
  uAguaMeiaTela: { value: new THREE.Vector2(1, 1) },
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
  // perfil; marolas do lago (0/1); criatura (x, z, anéis, esteira) e a direção
  // do movimento; rochas/troncos da margem (x, z, raio), os N mais perto.
  uAguaChuva: { value: 0 },
  // A7c: a casca de lama do chão (relevo_view) levanta `(1 − cobreNeve)·G·lama`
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
  // Velocidade relativa em u/s (0, 0 = ação isotrópica), não direção unitária;
  // B45: zw = a correnteza onde nasceu (o centro deriva com ela). vec4 ocupa o
  // mesmo registro que o vec2 de antes: nenhum vetor de uniform a mais.
  uAguaEpicentrosDir: { value: Array.from({ length: MAX_EPICENTROS_AGUA }, () => new THREE.Vector4()) },
  // Patas (x, z) da criatura, duas por vec4: o contato parado tem a forma delas.
  uAguaPatas: { value: [new THREE.Vector4(), new THREE.Vector4()] },
  uAguaObstN: { value: 0 },
  // R8: (modo 0 ANTIGO · 1 R8 · 2 B45, ganho), a cápsula e a correnteza de cada obstáculo, e o animal.
  uAguaR8: { value: new THREE.Vector2(0, 1) },
  uAguaObstSeg: { value: Array.from({ length: MAX_OBSTACULOS_AGUA }, () => new THREE.Vector4()) },
  uAguaObstFlu: { value: Array.from({ length: MAX_OBSTACULOS_AGUA }, () => new THREE.Vector4()) },
  // Vértice do V (x, z) e direção do passo em relação à água (x, z).
  uAguaCriaV: { value: new THREE.Vector4(0, 0, 0, 1) },
  // (força do V, velocidade relativa, força dos anéis, hora em que parou).
  uAguaCriaV2: { value: new THREE.Vector4() },
  // (correnteza no animal x, z; olhar x, z unitário).
  uAguaCriaFlu: { value: new THREE.Vector4(0, 0, 0, 1) },
};

/**
 * RASTRO NA ÁGUA, três desenhos no mesmo shader. B45d (TG1): o ANTIGO foi
 * aprovado como a referência e fica fixo — o botão saiu de ⚙ (e o
 * `?rastroAgua=`); o R8 e o B45 seguem no shader só até o estudo AC16 da água:

 * - `antigo` (padrão desde o B45c): o de antes do R8 (A5/A8c, a 0.1.106),
 *   com a lista de obstáculos de então e a espuma mais branca;
 * - `r8`: o da 0.1.107 (V preso à cápsula, anéis em volta, V no peito);
 * - `b45`: o padrão parado no obstáculo (almofada, V de Kelvin, esteira e
 *   redemoinhos rio abaixo) e o envelope dos epicentros do animal no
 *   referencial da água, com a proa (`sim/agua_esteira`, B45/B45b).
 * R8 e B45 ficam só para comparar. `ganho` é fixo (`GANHO_RASTRO_AGUA`).
 */
export type ModoRastroAgua = 'b45' | 'r8' | 'antigo';
export const MODOS_RASTRO_AGUA: readonly ModoRastroAgua[] = ['antigo', 'r8', 'b45'];
/** B45c: o ganho do rastro, fixo (o botão INTENSIDADE DO RASTRO saiu). */
export const GANHO_RASTRO_AGUA = 1;
export const ESTILO_RASTRO_AGUA = { modo: 'antigo' as ModoRastroAgua, ganho: GANHO_RASTRO_AGUA };
const CODIGO_MODO_RASTRO: Readonly<Record<ModoRastroAgua, number>> = { antigo: 0, r8: 1, b45: 2 };

/** O estado do animal para o V e os anéis do R8 (`sim/agua_esteira`); B45: a proa. */
export interface EsteiraQuadro {
  x: number; z: number; dirX: number; dirZ: number;
  forcaV: number; velRel: number; forcaAneis: number; t0Aneis: number;
  correnteX: number; correnteZ: number; olharX: number; olharZ: number;
  /** B45 (`proaAnimal`): vértice, direção relativa à água, força e |U|. */
  proa?: { x: number; z: number; dirX: number; dirZ: number; forca: number; velRel: number } | null;
}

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

/**
 * AC17 (operador, 2026-12-18): o REFLEXO da cena em ⚙ › TESTES DA VERSÃO, para
 * o operador testar. `hoje`: o raio do perfil (32 passos no ALTA, 12 no MÉDIA);
 * `ceu`: só o céu pintado, sem o raio nem a cópia da profundidade (no 2º
 * TESTE DE GPU da 0.1.169 poupou 4,3 ms; a imagem muda: as árvores somem do
 * espelho); `16`: o raio com 16 passos no lugar de 32 (só muda o ALTA; ~1,1 ms,
 * ruidoso). Só uniforms e a cópia; o programa é o mesmo.
 */
export type EscolhaReflexo = 'hoje' | 'ceu' | '16';
export const ESCOLHAS_REFLEXO: readonly EscolhaReflexo[] = ['hoje', 'ceu', '16'];
let escolhaReflexo: EscolhaReflexo = 'hoje';

export function definirEscolhaReflexo(e: EscolhaReflexo): void {
  escolhaReflexo = ESCOLHAS_REFLEXO.includes(e) ? e : 'hoje';
  if (escolhaReflexo === 'ceu') luzAgua.uAguaRefPassos.value = 0;
}

/** As grades de anéis de chuva do perfil (2 no ALTA). */
let camadasChuvaPerfil = 2;

/**
 * AC17 (chave ANÉIS DE CHUVA em TESTES DA VERSÃO, desligada): uma grade só no
 * lugar das duas do ALTA. Só o uniform; refeito a cada lâmina desenhada
 * (`copiarFundoAgua`), então vale também no quadro parado do TESTE DE GPU.
 */
function camadasDaChuva(): number {
  return OTIM.aguaChuvaUmaGrade ? Math.min(1, camadasChuvaPerfil) : camadasChuvaPerfil;
}

export function escolhaDoReflexo(): EscolhaReflexo {
  return escolhaReflexo;
}

/** A chuva que a água desenha agora (0–1, `atualizarFluidezAgua`). */
export function chuvaNaAgua(): number {
  return luzAgua.uAguaChuva.value;
}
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
  criatura: { x: number; z: number; aneis: number; esteira: number; dirX: number; dirZ: number } | null;
  obstaculos: readonly ObstaculoAgua[];
  epicentros?: readonly EpicentroAgua[];
  /** Quatro patas em mundo (x0, z0, …, x3, z3), dos ossos do modelo. */
  patas?: readonly number[];
  /** R8: o V (andando/nadando) e os anéis (parado) do animal. */
  esteira?: EsteiraQuadro | null;
}

export function atualizarFluidezAgua(f: FluidezQuadro): void {
  luzAgua.uAguaChuva.value = Math.max(0, Math.min(1, f.chuva));
  const c = f.criatura;
  if (c) {
    luzAgua.uAguaCriatura.value.set(c.x, c.z, c.aneis, c.esteira);
    const l = Math.hypot(c.dirX, c.dirZ);
    if (l > 1e-4) luzAgua.uAguaCriaturaDir.value.set(c.dirX / l, c.dirZ / l);
    const d = luzAgua.uAguaCriaturaDir.value;
    // Sem ossos: a pegada do corpo orientada pela direção (frente ±0,34, lado ±0,18).
    const pe = (frente: number, lado: number): number[] =>
      [c.x + d.x * frente - d.y * lado, c.z + d.y * frente + d.x * lado];
    const p = f.patas?.length === 8 ? f.patas
      : [...pe(0.34, 0.18), ...pe(0.34, -0.18), ...pe(-0.34, 0.18), ...pe(-0.34, -0.18)];
    luzAgua.uAguaPatas.value[0].set(p[0], p[1], p[2], p[3]);
    luzAgua.uAguaPatas.value[1].set(p[4], p[5], p[6], p[7]);
  } else {
    luzAgua.uAguaCriatura.value.z = 0;
    luzAgua.uAguaCriatura.value.w = 0;
  }
  const ondas = selecionarEpicentros(f.epicentros ?? [], epicentrosPerfil);
  luzAgua.uAguaEpicentrosN.value = ondas.length;
  for (let i = 0; i < ondas.length; i++) {
    const e = ondas[i];
    luzAgua.uAguaEpicentros.value[i].set(e.x, e.z, e.t0, e.forca * (e.tipo === 'acao' ? 1 : 0.8) * DESTAQUE_RASTRO);
    luzAgua.uAguaEpicentrosDir.value[i].set(e.dx, e.dz, e.cx ?? 0, e.cz ?? 0);
  }
  const modo = ESTILO_RASTRO_AGUA.modo;
  const n = Math.min(obstaculosPerfil, f.obstaculos.length);
  for (let i = 0; i < n; i++) {
    const o = f.obstaculos[i];
    if (modo === 'antigo' && OTIM.aguaContornoLinha) {
      // AG1b (escolha): a cápsula da seção na linha d'água e a força pela
      // parte de fora no tamanho da direção (sem correnteza, (0, 1) × força);
      // a lista já vem só com quem tem seção (`obstaculosDoModo`).
      const c = o.cap, r = o.corr;
      if (c) luzAgua.uAguaObstSeg.value[i].set(c.ax, c.az, c.bx, c.bz);
      else luzAgua.uAguaObstSeg.value[i].set(o.x, o.z, o.x, o.z);
      const m = Math.max(0.02, Math.min(1, o.forca ?? 1));
      const temCorr = !!r && Math.hypot(r.fx, r.fz) > 1e-6;
      luzAgua.uAguaObstFlu.value[i].set((temCorr ? r.fx : 0) * m, (temCorr ? r.fz : 1) * m, r?.v ?? 0, c ? c.r : o.raio);
      continue;
    }
    // R8: sem cápsula (lista antiga) ou no ANTIGO, o círculo (x, z, raio); sem correnteza, lago.
    const c = modo !== 'antigo' ? o.cap : undefined, r = o.corr;
    if (c) luzAgua.uAguaObstSeg.value[i].set(c.ax, c.az, c.bx, c.bz);
    else luzAgua.uAguaObstSeg.value[i].set(o.x, o.z, o.x, o.z);
    // B45b: no B45 o tamanho da direção leva a força (parte fora d'água) ou,
    // acima de 1,5, 2 + a fervura do objeto afundado; R8 e ANTIGO, unitária.
    const m = modo !== 'b45' ? 1 : (o.fervura ?? 0) > 0 ? 2 + (o.fervura ?? 0) : Math.max(0.02, Math.min(1, o.forca ?? 1));
    luzAgua.uAguaObstFlu.value[i].set((r?.fx ?? 0) * m, (r?.fz ?? 1) * m, r?.v ?? 0, c ? c.r : o.raio);
  }
  luzAgua.uAguaObstN.value = n;
  luzAgua.uAguaR8.value.set(CODIGO_MODO_RASTRO[modo] ?? 0, ESTILO_RASTRO_AGUA.ganho);
  const e = f.esteira;
  if (e && modo === 'b45') {
    // B45: a proa (vértice no peito, direção da água passando) e os anéis parado.
    const p = e.proa;
    if (p) luzAgua.uAguaCriaV.value.set(p.x, p.z, p.dirX, p.dirZ);
    luzAgua.uAguaCriaV2.value.set(p ? p.forca : 0, p ? p.velRel : 0, e.forcaAneis, e.t0Aneis);
    const ol = Math.hypot(e.olharX, e.olharZ) || 1;
    luzAgua.uAguaCriaFlu.value.set(e.correnteX, e.correnteZ, e.olharX / ol, e.olharZ / ol);
    luzAgua.uAguaCriatura.value.x = e.x;
    luzAgua.uAguaCriatura.value.y = e.z;
  } else if (e && modo === 'r8') {
    luzAgua.uAguaCriaV.value.set(e.x + e.dirX * FRENTE_ESTEIRA, e.z + e.dirZ * FRENTE_ESTEIRA, e.dirX, e.dirZ);
    luzAgua.uAguaCriaV2.value.set(e.forcaV, e.velRel, e.forcaAneis, e.t0Aneis);
    const ol = Math.hypot(e.olharX, e.olharZ) || 1;
    luzAgua.uAguaCriaFlu.value.set(e.correnteX, e.correnteZ, e.olharX / ol, e.olharZ / ol);
    // Os anéis nascem do corpo: o centro é o do animal (uAguaCriatura.xy).
    luzAgua.uAguaCriatura.value.x = e.x;
    luzAgua.uAguaCriatura.value.y = e.z;
  } else {
    luzAgua.uAguaCriaV2.value.set(0, 0, 0, 0);
  }
}

export function ligarFundoAgua(f: FundoAgua | null): void {
  fundoAgua = f;
}

/**
 * Perfil de qualidade: a refração só no ALTA; as cáusticas cortam no BAIXA; o
 * reflexo por tela é cheio no ALTA, reduzido no MÉDIA e só céu no BAIXA. Só uniforms.
 */
export function configurarQualidadeAgua(
  refracao: boolean, causticas: boolean, reflexo: ModoReflexo = 'cheio',
  fluidez: FluidezAgua = { aneisChuva: 2, obstaculos: MAX_OBSTACULOS_AGUA, epicentros: MAX_EPICENTROS_AGUA, marolas: true },
): void {
  camadasChuvaPerfil = Math.max(0, Math.min(2, fluidez.aneisChuva));
  luzAgua.uAguaChuvaCamadas.value = camadasDaChuva();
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
  if (o.isOrthographicCamera) {
    luzAgua.uAguaMeiaTela.value.set((o.right - o.left) / (2 * o.zoom), (o.top - o.bottom) / (2 * o.zoom));
    luzAgua.uAguaPlano.value.set(o.near, o.far);
  }
}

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
  _cena?: THREE.Object3D,
  camera?: THREE.Camera,
): void {
  // Também no BAIXA: a direção ortográfica do céu não pode ficar presa ao
  // quadro anterior quando a câmera gira (o renderer já atualizou a matriz).
  if (camera) atualizarCameraAgua(camera);
  luzAgua.uAguaChuvaCamadas.value = camadasDaChuva();
  const f = fundoAgua;
  const alvo = renderer.getRenderTarget();
  const img = f?.textura.image as { width: number; height: number } | undefined;
  const querReflexo = reflexoModo !== 'ceu' && escolhaReflexo !== 'ceu';
  if (!f || !img || !(refracaoLigada || querReflexo) || !alvo || alvo.width !== img.width || alvo.height !== img.height) {
    luzAgua.uAguaRefracao.value = 0;
    luzAgua.uAguaRefPassos.value = 0;
    return;
  }
  if (!f.copiado) {
    renderer.copyFramebufferToTexture(f.textura);
    f.copiado = true;
    profundidadeCopiada = false;
    luzAgua.tAguaFundo.value = f.textura;
    luzAgua.uAguaTela.value.set(img.width, img.height);
    // A profundidade: blit do alvo da cena para o alvo auxiliar. A cópia solta os
    // framebuffers, então o alvo da cena é religado (a água segue desenhando nele).
    // Só sem MSAA (o alvo multiamostrado só resolve ao fim do quadro).
    if (querReflexo && f.alvoProf && f.profundidade && alvo.depthTexture && alvo.samples === 0 &&
        f.profundidade !== alvo.depthTexture && f.alvoProf.depthTexture === f.profundidade &&
        f.alvoProf.width === alvo.width && f.alvoProf.height === alvo.height) {
      renderer.copyTextureToTexture(alvo.depthTexture, f.profundidade);
      renderer.setRenderTarget(alvo);
      luzAgua.tAguaProf.value = f.profundidade;
      profundidadeCopiada = true;
    }
  }
  luzAgua.uAguaRefracao.value = refracaoLigada ? 1 : 0;
  const ortografica = !!camera && (camera as THREE.OrthographicCamera).isOrthographicCamera === true;
  const modo = MODOS_REFLEXO[reflexoModo];
  const raio = querReflexo && profundidadeCopiada && ortografica;
  // AC16: a etapa `agua-reflexo-16-passos` do TESTE DE GPU; AC17: o REFLEXO 16 PASSOS (só no cheio).
  const passos = (OTIM.aguaReflexo16Passos || escolhaReflexo === '16') && modo.passos > 16 ? 16 : modo.passos;
  luzAgua.uAguaRefPassos.value = raio ? passos : 0;
  luzAgua.uAguaRefRefino.value = modo.refino;
  luzAgua.uAguaRefAlcance.value = modo.alcance;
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

/**
 * Por quadro: tempo, luz, sol e as cores do céu (horizonte = `ceu`, a da névoa;
 * `zenite` o alto do domo; o reflexo pinta o gradiente entre as duas). A câmera
 * é a do jogo: as poças leem a posição dela; o lago relê a matriz exata do
 * quadro em `copiarFundoAgua`.
 */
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

/**
 * A7c: folga (u) da lâmina acima da casca de lama. A casca tem
 * `polygonOffset` −2 e a água −1: no empate a lama ganharia, e a beira rasa
 * piscaria. 1,5 cm some na linha d'água (6 mm de profundidade desenhada).
 */
export const FOLGA_LAMA_AGUA = 0.015;

/** B51: a luz da cena na água (o mesmo objeto do uniform; a silhueta e a ondulação da microfauna a leem). */
export function luzDaAgua(): THREE.Color {
  return luzAgua.uAguaLuz.value;
}

export function atualizarLuzDaAgua(
  tempo: number, luz: THREE.Color, sol: THREE.Vector3,
  ceu: THREE.Color, camera: THREE.Camera, zenite?: THREE.Color,
  astros?: LuminaresAgua, corSol?: THREE.Color,
): void {
  luzAgua.uAguaTempo.value = tempo;
  atualizarBeiraViva(tempo);
  luzAgua.uAguaLuz.value.copy(luz);
  luzAgua.uAguaSol.value.copy(sol);
  luzAgua.uAguaCeu.value.copy(ceu);
  if (zenite) luzAgua.uAguaZenite.value.copy(zenite);
  luzAgua.uAguaCamera.value.copy(camera.position);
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

/**
 * Material da água rasa (poças e lagos): Lambert com cor por vértice, onde o
 * alfa do vértice é a COBERTURA 0..1. O fragmento soma um ruído de mundo à
 * cobertura e recorta a borda com uma rampa curta: a margem fica irregular e
 * macia, e o miolo fica com a transparência da profundidade.
 */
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
  const p = Number.isFinite(peso) ? Math.min(1, Math.max(0, peso)) : 0;
  if (p === pesoCheiaAtual) return;
  pesoCheiaAtual = p;
  definirCheiaDaBeira(p);
  for (const m of materiaisFixos) aplicarPesoCheia(m);
}

export function materialAguaRasa(
  /** Extremos exatos das cores gravadas na malha (lagos e poças diferem). */
  paletaAntiga: readonly [THREE.Color, THREE.Color] = [RASA, FUNDA],
  /**
   * Água A1: a malha traz `margemAgua` (distância com sinal à margem, ver
   * `sim/agua_margem`) — água inteira até a beira, linha d'água nítida com
   * espuma fina e transparência pela profundidade. Sem isto (poças da
   * simulação), a borda continua saindo da cobertura.
   */
  opcoes: { contorno?: boolean; fixa?: boolean } = {},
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
  material.name = opcoes.contorno ? 'agua_contorno' : 'agua_rasa';
  // AC16: a lâmina das poças e da cheia (grade, sem a fixa) tem a chave própria do raio do reflexo.
  const poca = !!opcoes.contorno && !opcoes.fixa;
  // R7: a beira viva — micro-relevo e ondulação da margem na lâmina fixa (lagos e
  // rios); a poça e a cheia (água de grade) ficam sem ondulação, só com o
  // micro-contorno recuando a borda.
  if (opcoes.contorno) material.defines = opcoes.fixa ? { AGUA_CONTORNO: '', BEIRA_VIVA: '' } : { AGUA_CONTORNO: '', BEIRA_POCA: '' };
  if (opcoes.fixa) {
    materiaisFixos.add(material);
    material.addEventListener('dispose', () => materiaisFixos.delete(material));
    aplicarPesoCheia(material);
  }
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, luzAgua, uniformsBeira, {
      uAguaRasaAntiga: { value: paletaAntiga[0] },
      uAguaFundaAntiga: { value: paletaAntiga[1] },
    });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
varying vec2 vAguaXZ;
varying vec3 vAguaMundo;
#ifdef AGUA_CONTORNO
attribute float margemAgua;
attribute float profAgua;
attribute vec4 fluxoAgua;
attribute float turvoAgua;
varying float vMargemAgua;
varying float vProfAgua;
varying vec4 vFluxoAgua;
varying float vTurvoAgua;
uniform sampler2D tAguaSplat;
uniform vec2 uAguaSplatOrigem;
uniform vec2 uAguaSplatTam;
uniform float uAguaLama;
uniform vec2 uAguaSplatNeve;
#endif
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
#endif`)
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
  vAguaMundo = (modelMatrix * vec4(transformed, 1.0)).xyz;
#ifdef AGUA_CONTORNO
  {
    // A7c: sobe com a casca de lama (mesma conta do relevo_view) e uma folga.
    vec2 aguaSplatUv = (vAguaMundo.xz - uAguaSplatOrigem) / max(uAguaSplatTam, vec2(0.001));
    vec4 aguaSplat = texture2D(tAguaSplat, aguaSplatUv);
    float aguaLama = (1.0 - smoothstep(uAguaSplatNeve.x, uAguaSplatNeve.y, aguaSplat.r)) * aguaSplat.g * uAguaLama;
    float aguaSobe = aguaLama + ${FOLGA_LAMA_AGUA.toFixed(3)} * smoothstep(0.0, 0.01, aguaLama);
    transformed.y += aguaSobe;
    vAguaMundo.y += aguaSobe;
  }
#endif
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
  vAguaXZ = vAguaMundo.xz;
#ifdef AGUA_CONTORNO
  vMargemAgua = margemAgua;
  vProfAgua = profAgua;
  vFluxoAgua = fluxoAgua;
  vTurvoAgua = turvoAgua;
#endif`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec2 vAguaXZ;
varying vec3 vAguaMundo;
uniform float uAguaTempo;
#if defined(BEIRA_VIVA) || defined(BEIRA_POCA)
${BEIRA_VIVA_GLSL}
#endif
#ifdef BEIRA_VIVA
varying vec4 vBeiraViva;
varying vec3 vBeiraOnda;
varying float vBeiraAnel;
varying float vBeiraRecuo;
#endif
uniform vec3 uAguaLuz;
uniform vec3 uAguaSol;
uniform vec3 uAguaCeu;
uniform vec3 uAguaCamera;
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
#ifdef AGUA_CAUSTICA_NOVA
uniform sampler2D tAguaCaustica;
#endif
uniform vec3 uAguaTurva;
uniform vec3 uAguaAbsorcaoTurva;
uniform sampler2D tAguaProf;
uniform vec3 uAguaCamPos;
uniform vec3 uAguaCamDir;
uniform vec3 uAguaCamDireita;
uniform vec3 uAguaCamCima;
uniform vec2 uAguaMeiaTela;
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
#ifdef AGUA_CONTORNO
varying float vMargemAgua;
varying float vProfAgua;
varying vec4 vFluxoAgua;
varying float vTurvoAgua;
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
uniform vec4 uAguaEpicentrosDir[${MAX_EPICENTROS_AGUA}];
// Inclinação e presença do rastro, calculadas uma vez no laço já existente.
vec2 aguaRastroInclinacao = vec2(0.0);
float aguaRastroPresenca = 0.0;
uniform vec4 uAguaPatas[2];
uniform float uAguaObstN;
// R8: (novo 0/1, ganho); cápsula e correnteza de cada obstáculo; o animal.
uniform vec2 uAguaR8;
uniform vec4 uAguaObstSeg[${MAX_OBSTACULOS_AGUA}];
uniform vec4 uAguaObstFlu[${MAX_OBSTACULOS_AGUA}];
uniform vec4 uAguaCriaV;
uniform vec4 uAguaCriaV2;
uniform vec4 uAguaCriaFlu;
#endif
// Hash INTEIRO do canto da grade (A5c, rodada 3). O de seno amplificava 1 ulp:
// o compilador do celular reassocia dot(i + (1,0), k) e o mesmo canto saía com
// dois valores nas duas células vizinhas — cortes retos na linha d'água (o
// ruído da beira) e mosaico nas cáusticas, presos ao mapa e só no aparelho.
// Somar e converter inteiros é exato: o canto vale o mesmo dos dois lados.
// O deslocamento mantém o inteiro positivo (mundo × escala + deriva do tempo).
float aguaHash(vec2 p) {
  highp ivec2 c = ivec2(floor(p)) + ivec2(1048576);
  highp uvec2 q = uvec2(c);
  q = 1103515245u * ((q >> 1u) ^ q.yx);
  highp uint n = 1103515245u * (q.x ^ (q.y >> 3u));
  return float(n >> 8u) * (1.0 / 16777216.0);
}
float aguaRuido(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(aguaHash(i), aguaHash(i + vec2(1.0, 0.0)), u.x),
             mix(aguaHash(i + vec2(0.0, 1.0)), aguaHash(i + vec2(1.0, 1.0)), u.x), u.y);
}
#ifdef AGUA_CONTORNO
// Fluidez (A5). Correnteza: ruído levado pelo fluxo em DUAS fases (mapa de
// fluxo): cada fase anda dir·v·t e reinicia a cada ciclo; o peso triangular
// esconde o reinício. É uma fase só desta camada — as ondas da normal e a
// capilar do B2 continuam presas ao mundo. Sem girar o domínio pela direção:
// em coordenada de mundo, um grau de diferença entre vértices deslocaria o
// ruído em metros e o esticaria em manchas.
// Ruído de valor das camadas da fluidez: o mesmo hash inteiro (o de fract
// também saltava num canto em ~1% das reassociações).
float aguaHashF(vec2 p) { return aguaHash(p); }
float aguaRuidoF(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(aguaHashF(i), aguaHashF(i + vec2(1.0, 0.0)), u.x),
             mix(aguaHashF(i + vec2(0.0, 1.0)), aguaHashF(i + vec2(1.0, 1.0)), u.x), u.y);
}
// Duas oitavas, a segunda girada (quebra a grade do ruído de valor).
float aguaRuidoF2(vec2 p) {
  return 0.65 * aguaRuidoF(p) + 0.35 * aguaRuidoF(mat2(0.8, 0.6, -0.6, 0.8) * p * 2.3 + 3.1);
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
  float h = aguaHashF(c + sal);
  if (h >= dens) return 0.0;
  vec2 centro = vec2(0.35) + 0.3 * vec2(aguaHashF(c + sal + 17.1), aguaHashF(c + sal + 41.7));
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
// R8: distância à casca de uma cápsula (segmento a→b de raio r).
float aguaDistCapsula(vec2 p, vec2 a, vec2 b, float r) {
  vec2 sg = b - a;
  float l2 = dot(sg, sg);
  float t = l2 > 1e-9 ? clamp(dot(p - a, sg) / l2, 0.0, 1.0) : 0.0;
  return length(p - a - sg * t) - r;
}
// R8: V de esteira PRESO a uma cápsula (pedra, tronco, o peito do animal),
// alinhado pela correnteza f do OBJETO (não a do fragmento), com a faixa de
// espuma na frente (a casca olhando rio acima), os dois braços abrindo das
// pontas laterais e cristas transversais paradas dentro do V. k: força 0..1.
// deriva: para onde a espuma é levada (a água). Soma a inclinação em incl.
// Espelho em TypeScript (sem ruído): sim/agua_esteira.ts, esteiraEm.
float aguaEsteiraV(vec2 p, vec2 a, vec2 b, float r, vec2 f, float v, float k, float t, vec2 deriva, inout vec2 incl) {
  vec2 n = vec2(-f.y, f.x);
  vec2 c = 0.5 * (a + b);
  float meia = abs(dot(a - c, n)) + r;
  float traseira = abs(dot(a - c, f)) + r * 0.5;
  float s = dot(p - c, f) - traseira;
  float lat = dot(p - c, n);
  float L = meia * 0.85 + max(s, 0.0) * mix(0.42, 0.3, k);
  float len = min(8.0, (1.6 + 4.4 * k) * (1.0 + 0.6 * meia));
  float wA = 0.09 + 0.045 * max(s, 0.0);
  float wF = 0.07 + 0.22 * k;
  vec2 sg = b - a;
  float l2 = dot(sg, sg);
  vec2 pq = p - a - sg * (l2 > 1e-9 ? clamp(dot(p - a, sg) / l2, 0.0, 1.0) : 0.0);
  float dq = length(pq);
  float d = dq - r;
  // Rejeição antes das exponenciais e dos ruídos: longe da casca e fora do V.
  if (d > wF + 0.05 && (s < -meia - 0.2 || s > len || abs(lat) > L + 3.0 * wA)) return 0.0;
  float olha = dq > 1e-6 ? -dot(pq, f) / dq : 1.0;
  float faixa = d < -0.03 ? 0.0 : 1.0 - smoothstep(0.0, wF, max(d, 0.0));
  float frente = faixa * smoothstep(-0.35, 0.55, olha) * (0.35 + 0.65 * k);
  float qa = (abs(lat) - L) / wA;
  float some = 1.0 - smoothstep(0.35 * len, len, s);
  float braco = exp(-qa * qa) * smoothstep(-meia - 0.2, 0.2, s) * some;
  float bracos = braco * k / (1.0 + 0.1 * max(s, 0.0));
  incl += n * (lat >= 0.0 ? 1.0 : -1.0) * (-2.0 * qa / wA * braco * k * 0.008);
  float lambda = clamp(6.2832 * v * v / 9.8, 0.35, 1.0);
  float dentro = s > 0.0 ? (1.0 - smoothstep(L - wA, L + wA, abs(lat))) * some : 0.0;
  incl += f * cos(s / lambda * 6.2832 - t * 0.6) * dentro * k * 0.02;
  // A espuma desce com a água pelo V, que fica parado no objeto.
  vec2 m = p - deriva * t;
  float rq = aguaRuidoF(m * 3.1) * 0.6 + aguaRuidoF(m * 8.3 + 1.7) * 0.4;
  float quebraF = 0.75 + 0.25 * smoothstep(0.3, 0.7, rq);
  float quebraB = 0.6 + 0.4 * smoothstep(0.25, 0.6, rq);
  // Miolo turbulento logo atrás do objeto, entre os braços.
  float ql = lat / (meia * 0.8 + 0.15 * max(s, 0.0));
  float miolo = s > -meia ? exp(-ql * ql) * exp(-max(s, 0.0) / (0.6 + 1.2 * k)) * k * smoothstep(0.45, 0.75, rq) * 0.55 : 0.0;
  return max(max(frente * 0.95 * quebraF, bracos * 0.9 * quebraB), miolo);
}
// B45: obstáculo fixo (pedra, tronco) na correnteza f a v u/s. O padrão é
// PARADO no objeto, como a esteira de um barco vista do barco: a almofada
// (a água sobe ~v²/2g no peito e quebra em espuma na face de montante; no
// tronco, a face inteira), as ondas em V das pontas laterais (meia-abertura
// de Kelvin, tg 0,354, fechando a 0,21 no rápido), com as divergentes de
// λ ≈ 0,43 v² dentro de cada braço e as transversais de λ = 2πv²/g entre
// eles; rio abaixo, a esteira turbulenta: fios de espuma esticados na
// correnteza e levados a 0,9 v, e redemoinhos alternados de von Kármán
// (Strouhal 0,2: espaço ≈ 4,25 D, fileiras a 0,28 dele) descendo a 0,85 v e
// se desfazendo. Nada anda para montante. sal: semente do ruído por objeto.
// Espelho (sem ruído): sim/agua_esteira.ts, obstaculoB45Em.
float aguaObstaculoB45(vec2 p, vec2 a, vec2 b, float r, vec2 f, float v, float t, float sal, inout vec2 incl) {
  float kA = smoothstep(0.08, 1.0, v);
  float kV = smoothstep(0.3, 1.3, v);
  float kE = smoothstep(0.05, 0.9, v);
  vec2 n = vec2(-f.y, f.x);
  vec2 c = 0.5 * (a + b);
  float la = dot(a - c, n);
  float meia = abs(la) + r;
  float s = dot(p - c, f);
  float lat = dot(p - c, n);
  // A silhueta nesta faixa lateral: o ponto do segmento com a mesma lateral
  // (o tronco atravessado tem a face de jusante inclinada).
  float tq = abs(la) > 1e-4 ? clamp((lat - la) / (-2.0 * la), 0.0, 1.0) : 0.5;
  float sd = s - dot(mix(a, b, tq) - c, f) - r * 0.6;
  float tgA = mix(0.354, 0.21, smoothstep(0.6, 1.6, v));
  float L = meia * 0.8 + max(sd, 0.0) * tgA;
  float lenV = min(9.0, (1.5 + 6.0 * kV) * (0.8 + meia));
  float lenE = min(10.0, (2.0 + 7.0 * kE) * (0.6 + meia));
  vec2 sg = b - a;
  float l2 = dot(sg, sg);
  vec2 pq = p - a - sg * (l2 > 1e-9 ? clamp(dot(p - a, sg) / l2, 0.0, 1.0) : 0.0);
  float dq = length(pq);
  float d = dq - r;
  float wP = 0.1 + 0.3 * kA * min(1.0, 0.5 + meia);
  // Rejeição antes das exponenciais e dos ruídos: longe da casca e fora da esteira.
  if (d > 2.5 * wP && (sd < -0.3 || sd > max(lenV, lenE) || abs(lat) > L + 0.5 + 0.35 * meia)) return 0.0;
  float esp = 0.0;
  float olha = dq > 1e-6 ? -dot(pq, f) / dq : 1.0;
  float frente = smoothstep(-0.25, 0.6, olha);
  if (kA > 0.01 && d > -0.03 && d < 2.5 * wP) {
    // Almofada: lombada parada no peito; a espuma ferve no lugar (o ruído
    // desce com a água por uma faixa que não anda).
    float hq = max(d, 0.0) / wP;
    float almof = exp(-hq * hq) * frente * kA;
    incl += pq / max(dq, 1e-4) * (2.0 * hq / wP) * almof * 0.08;
    float wF = 0.06 + 0.26 * kA * min(1.0, 0.4 + meia);
    vec2 m = p * 5.3 - f * (v * t * 0.8) + sal;
    float rq = aguaRuidoF(m) * 0.6 + aguaRuidoF(m * 2.3 + 1.7) * 0.4;
    float quebra = 0.55 + 0.45 * smoothstep(0.3, 0.65, rq);
    // Cheia junto à casca, em flocos mais para fora (a borda da lombada quebrando).
    float fora = clamp(max(d, 0.0) / (1.6 * wF), 0.0, 1.0);
    float flocos = smoothstep(0.2 + 0.45 * fora, 0.5 + 0.35 * fora, rq);
    esp = max(esp, (1.0 - smoothstep(0.0, 1.6 * wF, max(d, 0.0))) * frente * (0.35 + 0.65 * kA) * mix(quebra, flocos, fora));
    // Os bigodes: a espuma da almofada escorre pelos ombros e entra nas bordas da esteira.
    float ombro = exp(-(d / (0.6 * wF + 0.02)) * (d / (0.6 * wF + 0.02))) * (1.0 - smoothstep(-0.1, 0.7, olha)) * smoothstep(-0.9, -0.3, olha);
    esp = max(esp, ombro * kA * 0.7 * quebra);
  }
  if (kV > 0.01 && sd > -meia && sd < lenV) {
    // V parado: cristas divergentes por dentro de cada braço (e = 0 na linha do braço).
    float lamD = clamp(0.43 * v * v, 0.18, 0.9);
    float e = abs(lat) - L;
    float lado = lat >= 0.0 ? 1.0 : -1.0;
    float nasce = smoothstep(-meia * 0.6, 0.3, sd);
    float some = 1.0 - smoothstep(0.4 * lenV, lenV, sd);
    float amp = kV * nasce * some / sqrt(max(1.0 + sd / (0.5 + meia), 1.0));
    float env = e > 0.0 ? exp(-(e / 0.07) * (e / 0.07)) : exp(e / (1.4 * lamD));
    float ph = 6.2832 * e / lamD;
    if (env * amp > 0.003) {
      incl += n * lado * (6.2832 / lamD) * sin(ph) * env * amp * 0.012;
      float cr = max(cos(ph), 0.0);
      cr *= cr;
      cr *= cr;
      vec2 m = p * 3.7 - f * (v * t * 0.9) + sal * 1.3;
      float rq = aguaRuidoF(m) * 0.6 + aguaRuidoF(m * 2.6 + 4.1) * 0.4;
      esp = max(esp, cr * env * amp * exp(-max(sd, 0.0) / (1.0 + 3.0 * kV)) * smoothstep(0.2, 0.55, rq));
    }
    // Transversais paradas entre os braços, λ = 2πv²/g.
    float lamT = clamp(6.2832 * v * v / 9.8, 0.3, 1.4);
    float dentro = (1.0 - smoothstep(L * 0.55, L * 0.9, abs(lat))) * smoothstep(0.2, 0.2 + lamT, sd);
    float trans = dentro * kV * exp(-max(sd, 0.0) / (2.5 * lamT + meia));
    incl += f * (6.2832 / lamT) * sin(6.2832 * sd / lamT) * trans * 0.006;
  }
  if (kE > 0.01 && sd > -0.3 && sd < lenE) {
    // Esteira turbulenta: o corpo (abre ~√sd) e as linhas de cisalhamento
    // das bordas; fios de ruído esticados na correnteza, levados a 0,9 v.
    float wk = meia * (0.85 + 0.3 * sqrt(max(sd, 0.0)));
    float ql = lat / wk;
    float corpo = exp(-ql * ql * 1.2);
    float cis = exp(-(abs(ql) - 0.9) * (abs(ql) - 0.9) * 10.0) * exp(-max(sd, 0.0) / (1.0 + 2.5 * kE));
    float some = (1.0 - smoothstep(0.35 * lenE, lenE, sd)) * smoothstep(-0.3, 0.25, sd);
    float q = clamp(sd / lenE, 0.0, 1.0);
    float sm = sd - 0.9 * v * t;
    float fio = aguaRuidoF(vec2(sm * 0.8, lat * 3.6) + sal) * 0.65 + aguaRuidoF(vec2(sm * 2.1, lat * 7.0) + sal + 3.1) * 0.35;
    float quebra = smoothstep(0.4 + 0.3 * q, 0.66 + 0.22 * q, fio);
    // Largo (tronco atravessado): o miolo fica abrigado, a espuma mora nas bordas.
    float abrigo = 1.0 / (1.0 + max(meia - 0.5, 0.0));
    esp = max(esp, max(corpo * 0.55 * abrigo, cis * 0.9) * quebra * some * (0.3 + 0.7 * kE));
    // Von Kármán: os dois redemoinhos vizinhos deste ponto, lados alternados.
    float D = 2.0 * meia;
    float aK = clamp(4.25 * D, 1.6, 5.0);
    float uc = 0.85 * v;
    float j0 = floor((sd - uc * t) / (0.5 * aK));
    for (int i = 0; i < 2; i++) {
      float j = j0 + float(i);
      float sj = j * 0.5 * aK + uc * t;
      float ladoK = mod(j, 2.0) < 0.5 ? 1.0 : -1.0;
      vec2 w = vec2(sd - sj, lat - ladoK * 0.14 * aK);
      float rv = 0.3 * min(D, 1.4) + 0.06 * max(sj, 0.0);
      float rho = length(w);
      if (rho > 1.6 * rv || sj < 0.4 * D) continue;
      float vive = exp(-sj / (0.6 * lenE)) * smoothstep(0.4 * D, 0.4 * D + 0.6, sj) * kE;
      // O de +n gira num sentido, o de −n no outro (o cisalhamento de cada borda).
      float ang = atan(w.y, w.x);
      float espiral = 0.5 + 0.5 * cos(2.0 * ang + ladoK * (4.0 * rho / rv + t * 2.2));
      float qa = (rho - 0.55 * rv) / (0.4 * rv);
      // A espiral quebrada pelo mesmo ruído dos fios: espuma enrolada, não um desenho.
      esp = max(esp, smoothstep(0.45, 0.95, espiral * (0.55 + 0.6 * fio)) * exp(-qa * qa) * vive * 0.65);
      // A superfície afunda no miolo.
      float h = exp(-(rho / rv) * (rho / rv)) * vive;
      vec2 gw = -(2.0 / (rv * rv)) * w * h;
      incl += (f * gw.x + n * gw.y) * 0.04;
    }
  }
  return esp;
}
// B45b: o objeto inteiro abaixo da água — só o "boil": a superfície sobe numa
// lombada larga e lisa um pouco rio abaixo dele (0,3–0,8 r), com manchas
// claras que sobem e se abrem levadas pela água; sem anel nem V. Só na água
// que corre. Espelho (sem ruído): sim/agua_esteira.ts, fervuraEm.
float aguaFervuraB45(vec2 p, vec2 a, vec2 b, float r, vec2 f, float v, float ferve, float t, float sal, inout vec2 incl) {
  float kv = smoothstep(0.05, 0.5, v) * ferve;
  if (kv < 0.003) return 0.0;
  vec2 sh = f * r * (0.3 + 0.5 * smoothstep(0.2, 1.2, v));
  vec2 sg = b - a;
  float l2 = dot(sg, sg);
  vec2 q = p - sh - a;
  vec2 pq = q - sg * (l2 > 1e-9 ? clamp(dot(q, sg) / l2, 0.0, 1.0) : 0.0);
  float rb = 1.3 * r + 0.15;
  float dq = length(pq) / rb;
  if (dq > 2.2) return 0.0;
  float h = exp(-dq * dq) * kv;
  incl -= pq / (rb * rb) * 2.0 * h * 0.08;
  // Manchas que sobem e se espalham: o ruído anda com a água e pulsa devagar.
  vec2 m = (p - f * v * t) * 4.2 + sal;
  float rq = aguaRuidoF(m + vec2(0.0, t * 0.35)) * 0.6 + aguaRuidoF(m * 2.1 + 2.3) * 0.4;
  return smoothstep(0.5, 0.82, rq) * h * 0.6;
}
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
  return uAguaPlano.x + textureLod(tAguaProf, uv, 0.0).x * (uAguaPlano.y - uAguaPlano.x);
}
// Desfoque só dentro da mesma superfície: não puxa leito/terra nem o objeto
// da frente para a silhueta refletida (o mesmo cuidado da refração da A2).
vec3 aguaCorRef(vec2 uv, float prof, vec3 centro) {
  vec4 cor = textureLod(tAguaFundo, uv, 0.0);
  float valido = step(0.5, cor.a) * (1.0 - step(0.3, abs(aguaProfCena(uv) - prof)));
  return mix(centro, cor.rgb, valido);
}
// Reflexo por tela (A3): marcha quadrática, mais densa perto da água. Sem
// tremor por pixel: sem histórico temporal, o tremor virava pontilhado nas
// silhuetas. Primeiro encontra a mudança de sinal, DEPOIS refina e confere a
// distância à superfície. Um salto de profundidade na borda de um objeto não
// é um acerto. rgb = cor; a = confiança (zero usa o céu pintado).
vec4 aguaReflexoTela(vec3 origem, vec3 dir) {
  vec3 rel = origem - uAguaCamPos;
  vec3 s0 = vec3(dot(rel, uAguaCamDireita) / uAguaMeiaTela.x,
                 dot(rel, uAguaCamCima) / uAguaMeiaTela.y,
                 dot(rel, uAguaCamDir));
  vec3 ds = vec3(dot(dir, uAguaCamDireita) / uAguaMeiaTela.x,
                 dot(dir, uAguaCamCima) / uAguaMeiaTela.y,
                 dot(dir, uAguaCamDir));
  float passos = uAguaRefPassos;
  float alcance = max(uAguaRefAlcance, 1e-3);
  float tAnt = 0.04;
  vec3 inicio = s0 + ds * tAnt;
  float dAnt = inicio.z - aguaProfCena(inicio.xy * 0.5 + 0.5);
  for (int k = 0; k < 32; k++) {
    if (float(k) >= passos) break;
    float f = (float(k) + 1.0) / passos;
    float t = alcance * f * f + 0.04;
    vec3 s = s0 + ds * t;
    vec2 uv = s.xy * 0.5 + 0.5;
    if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) break;
    if (s.z < uAguaPlano.x || s.z > uAguaPlano.y) break;
    float diff = s.z - aguaProfCena(uv);
    // Também aceita a travessia de trás para frente: o raio sobe da água e
    // pode reencontrar a face superior visível de uma copa depois da silhueta.
    // A profundidade não contém a face inferior oculta; só aceitar a entrada
    // deixava um anel vazio no lugar da árvore. O erro final ainda valida o hit.
    bool atrasAnt = dAnt > 0.015;
    bool atras = diff > 0.015;
    if (atrasAnt != atras) {
      float lo = tAnt;
      float hi = t;
      for (int m = 0; m < 6; m++) {
        if (float(m) >= uAguaRefRefino) break;
        float meio = 0.5 * (lo + hi);
        vec3 sm = s0 + ds * meio;
        bool atrasMeio = sm.z - aguaProfCena(sm.xy * 0.5 + 0.5) > 0.015;
        if (atrasMeio == atrasAnt) lo = meio; else hi = meio;
      }
      vec3 sh = s0 + ds * hi;
      vec2 uvh = sh.xy * 0.5 + 0.5;
      float prof = aguaProfCena(uvh);
      float erro = abs(sh.z - prof);
      // Reconstrói a altura do acerto: nada submerso pode virar reflexo.
      float altura = uAguaCamPos.y + uAguaCamDireita.y * sh.x * uAguaMeiaTela.x +
                     uAguaCamCima.y * sh.y * uAguaMeiaTela.y + uAguaCamDir.y * prof;
      vec4 amostra = textureLod(tAguaFundo, uvh, 0.0);
      if (erro < 0.18 && altura > origem.y + 0.015 && amostra.a > 0.5) {
        float fracao = hi / alcance;
        // ALTA: desfoque pela nitidez/distância, com vizinhos de profundidade
        // compatível. MÉDIA não paga essas quatro amostras adicionais.
        float raioPx = (1.0 - uAguaRefNitidez) * (1.5 + 9.0 * fracao);
        vec3 cor = amostra.rgb;
#ifdef AGUA_REF_DESFOQUE
        if (uAguaRefRefino > 3.0 && raioPx > 0.75) {
#else
        if (false) {
#endif
          vec2 r = raioPx / uAguaTela;
          cor = cor * 0.4 + 0.15 * (aguaCorRef(uvh + vec2(r.x, 0.0), prof, amostra.rgb) +
                                    aguaCorRef(uvh - vec2(r.x, 0.0), prof, amostra.rgb) +
                                    aguaCorRef(uvh + vec2(0.0, r.y), prof, amostra.rgb) +
                                    aguaCorRef(uvh - vec2(0.0, r.y), prof, amostra.rgb));
        }
        float borda = smoothstep(0.0, 0.05, min(min(uvh.x, 1.0 - uvh.x), min(uvh.y, 1.0 - uvh.y)));
        float confianca = 1.0 - smoothstep(0.08, 0.18, erro);
        return vec4(cor, confianca * borda * (1.0 - smoothstep(0.6, 1.0, fracao)));
      }
    }
    tAnt = t;
    dAnt = diff;
  }
  return vec4(0.0);
}
#endif`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
  {
    float cobertura = diffuseColor.a;
    // A profundidade sai da posição da cor na reta codificada na malha e
    // escolhe entre a cor rasa e a funda da paleta.
    vec3 eixoAgua = uAguaFundaAntiga - uAguaRasaAntiga;
    float profCor = clamp(dot(diffuseColor.rgb - uAguaRasaAntiga, eixoAgua) / max(1e-5, dot(eixoAgua, eixoAgua)), 0.0, 1.0);
    diffuseColor.rgb = mix(uAguaRasa, uAguaFunda, profCor);
    float n = aguaRuido(vAguaXZ * 1.1) * 0.7 + aguaRuido(vAguaXZ * 2.9) * 0.3;
#ifdef AGUA_CONTORNO
    // A6: no pântano o corpo d'água é parado e turvo (lama em suspensão).
    diffuseColor.rgb = mix(diffuseColor.rgb, uAguaTurva, vTurvoAgua);
    // Cristalino (A1): a margem é a linha onde o plano encontra o chão; um
    // ruído largo e fraco só a ondula (A5c: o de 0,3 u em passo de ~1 u, que
    // na escada não aparecia, partia a margem lisa em dentes a cada metro).
    float nBeira = aguaRuido(vAguaXZ * 0.4);
    float dMargem = vMargemAgua - (nBeira - 0.5) * 0.12;
#ifdef BEIRA_VIVA
    // R7: a linha anda (ondulação − micro-relevo) ÷ inclinação — o mesmo campo
    // do chão molhado (terreno_relevo_view). Terra adentro, o avanço tem
    // teto no anel seco (interpolado, 0 na borda de fora da malha): a borda
    // reta dos triângulos do anel nunca aparece (defeito do protótipo).
    if (vMargemAgua < 1.2) {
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
    if (vMargemAgua < 0.6) dMargem -= 0.06 * (1.0 + beiraForma(vAguaXZ, 0.5));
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
          branca = smoothstep(0.86 - 0.3 * corr, 0.96 - 0.22 * corr, 0.35 * r1 + 0.65 * r2) * corr * 0.9;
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
      // A5b: família de ondas CIRCULARES; a tangência ao movimento relativo
      // concentra a energia (radial·Uhat = c/|U|). Sem seta/recorte lateral.
      // Centros/hora/direção do histórico fazem a curva abrir fora e comprimir dentro.
      // B45 (uAguaR8.x = 2): c = |U|/3 — o envelope abre na meia-abertura de
      // Kelvin, asin(1/3) = 19,47° — e o centro deriva com a correnteza de
      // onde nasceu (zw), não com a do fragmento (que zera na beira); uma
      // segunda crista por dentro (as divergentes, λ ≈ 0,43 U²) e o ganho.
#ifdef AGUA_R8_B45
      bool rB45 = uAguaR8.x > 1.5;
#else
      // AC16: sem os ramos do R8 e do B45, o ANTIGO fixo (o B45d) é o único caminho.
      const bool rB45 = false;
#endif
      for (int k = 0; k < ${MAX_EPICENTROS_AGUA}; k++) {
        if (float(k) >= uAguaEpicentrosN) break;
        vec4 e = uAguaEpicentros[k];
        vec4 ed4 = uAguaEpicentrosDir[k];
        float idade = uAguaTempo - e.z;
        // B45b: no rio a onda vive um pouco mais e ganha até 1,9× (ganhoRioEpicentro, sim/agua_esteira).
        float cvE = length(ed4.zw);
        float vidaMax = rB45 ? ${VIDA_EPICENTRO.toFixed(1)} / (1.0 + 0.3 * cvE)
          : ${VIDA_EPICENTRO.toFixed(1)} / (1.0 + ${RASTRO_VIDA_CORRENTE.toFixed(2)} * vel);
        if (idade < 0.0 || idade >= vidaMax) continue;
        float vida = 1.0 - idade / vidaMax;
        vec2 deriva = rB45 ? ed4.zw : dirF * (vel * ${RASTRO_ARRASTO.toFixed(2)});
        vec2 material = vAguaXZ - deriva * idade;
        vec2 rel = material - e.xy;
        float d = length(rel);
        vec2 radial = rel / max(d, 1e-3);
        vec2 ed = ed4.xy;
        float vRel = length(ed);
        bool andou = vRel > 0.1;
        float c = andou ? (rB45 ? min(${ONDA_KELVIN_MAX.toFixed(2)}, vRel * ${RAZAO_KELVIN.toFixed(4)})
          : min(${RASTRO_ONDA_MAX.toFixed(2)}, vRel * ${RASTRO_RAZAO_ONDA.toFixed(2)})) : 0.65;
        float raio = (andou && !rB45 ? 0.22 : 0.18) + c * idade;
        float largura = rB45 ? 0.07 + 0.03 * idade : 0.085 + 0.025 * idade;
        // Rejeição conservadora antes das exponenciais e dos dois ruídos:
        // longe tanto da crista (3 larguras) quanto da cápsula não há rastro.
        float alcanceEspuma = ${PASSO_EPICENTRO.toFixed(2)} + 0.2 + idade * 0.06;
        if (d > max(raio + 3.0 * largura, alcanceEspuma)) continue;
        float faixa = (d - raio) / largura;
        float angular = 1.0;
        if (andou) {
          ed /= vRel;
          // Um pouco mais largo ao nascer conecta frente/ombros, sem gola circular.
          float abertura = (rB45 ? 0.34 : ${RASTRO_TANGENCIA.toFixed(2)}) + 0.2 * exp(-idade / 0.22);
          float tangencia = (dot(radial, ed) - c / vRel) / abertura;
          angular = exp(-tangencia * tangencia);
        }
        float g1 = exp(-faixa * faixa);
        float perfil = g1, dPerfil = 2.0 * faixa * g1;
        if (rB45 && andou) {
          float q2 = faixa + clamp(0.43 * vRel * vRel, 0.12, 0.45) / largura;
          float g2 = 0.45 * exp(-q2 * q2);
          perfil += g2;
          dPerfil += 2.0 * q2 * g2;
        }
        float amp = rB45 ? angular * vida * sqrt(max(vida, 0.0)) * e.w * 1.7 * uAguaR8.y * (1.0 + 0.9 * smoothstep(0.1, 0.8, cvE)) / (1.0 + raio * 0.35)
          : angular * vida * vida * e.w / (1.0 + raio * 0.6);
        float onda = perfil * amp;
        // Derivada radial da crista: deforma refração, reflexo e cáusticas,
        // não só a cor. Limite global abaixo evita brilho grosseiro na sobreposição.
        aguaRastroInclinacao += radial * (dPerfil / largura) * amp * (rB45 ? 0.045 : 0.028);
        aguaRastroPresenca = max(aguaRastroPresenca, onda);
        // Espuma fraca, fosca e transportada no mesmo referencial da emissão.
        // Limiar cresce com a idade, sem ferver num ruído fixo enquanto deriva.
        float r = aguaRuidoF(material * 7.0) * 0.6 + aguaRuidoF(material * 17.0 + 3.7) * 0.4;
        float quebra = rB45 ? smoothstep(0.22 + 0.35 * (1.0 - vida), 0.55 + 0.3 * (1.0 - vida), r)
          : smoothstep(0.3 + 0.35 * (1.0 - vida), 0.64 + 0.25 * (1.0 - vida), r);
        float espumaRastro = onda * (rB45 ? 0.75 : (andou ? 0.48 : 0.55)) * quebra;
        if (andou) {
          float s = clamp(-dot(rel, ed), 0.0, ${PASSO_EPICENTRO.toFixed(2)});
          float dl = length(rel + ed * s);
          espumaRastro = max(espumaRastro, (1.0 - smoothstep(0.08, 0.2 + idade * 0.06, dl)) *
            e.w * vida * vida * quebra * (rB45 ? 0.45 * uAguaR8.y : 0.32));
        }
        espumaFluxo = max(espumaFluxo, espumaRastro);
      }
      if (uAguaCriatura.z > 0.0) {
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
#ifdef AGUA_R8_B45
      if (rB45) {
        // B45: a proa no peito, na direção da água que passa pelo animal
        // (nadando, andando ou parado no rio): a ferradura da onda de proa
        // com espuma, abrindo para trás no ângulo de Kelvin (os braços seguem
        // no envelope dos epicentros), e as transversais de λ = 2πU²/g atrás.
        if (uAguaCriaV2.x > 0.01) {
          vec2 dv = uAguaCriaV.zw;
          vec2 nv = vec2(-dv.y, dv.x);
          vec2 rp = vAguaXZ - uAguaCriaV.xy;
          float pu = dot(rp, dv), pl = dot(rp, nv);
          float U = uAguaCriaV2.y, kb = uAguaCriaV2.x * uAguaR8.y;
          float lamT = clamp(6.2832 * U * U / 9.8, 0.3, 1.4);
          if (pu < 0.6 && pu > -0.35 - 4.0 * lamT && abs(pl) < 0.5 + 1.6 * lamT) {
            float rb = 0.16 + 0.06 * min(U, 2.0);
            float dc = pu > 0.0 ? length(vec2(pu, pl)) - rb : abs(pl) - (rb - pu * 0.3536);
            vec2 gd = pu > 0.0 ? vec2(pu, pl) / max(length(vec2(pu, pl)), 1e-4)
              : vec2(0.3536, pl >= 0.0 ? 1.0 : -1.0) * 0.9428;
            float wb = 0.05 + 0.03 * min(U, 2.0);
            float qb = dc / wb;
            float proa = exp(-qb * qb) * smoothstep(-1.4, -0.2, pu) * kb * smoothstep(0.1, 0.8, U);
            aguaRastroInclinacao += (dv * gd.x + nv * gd.y) * (2.0 * qb / wb) * proa * 0.03;
            aguaRastroPresenca = max(aguaRastroPresenca, proa);
            // Espuma da proa: água, então o ruído anda com a correnteza.
            vec2 mp = (vAguaXZ - uAguaCriaFlu.xy * uAguaTempo) * 6.0;
            float rq = aguaRuidoF(mp) * 0.6 + aguaRuidoF(mp * 2.4 + 5.1) * 0.4;
            float peito = 0.45 + 0.55 * smoothstep(-0.7, 0.1, pu);
            espumaFluxo = max(espumaFluxo, proa * peito * (0.5 + 0.5 * smoothstep(0.3, 0.65, rq)) * 0.9);
            float st = -pu - 0.15;
            if (st > 0.0) {
              float dentro = 1.0 - smoothstep(0.15 + st * 0.177, 0.2 + st * 0.3, abs(pl));
              float tr = dentro * kb * exp(-st / (2.2 * lamT)) * smoothstep(0.0, 0.3 * lamT, st) * smoothstep(0.2, 0.9, U);
              aguaRastroInclinacao -= dv * (6.2832 / lamT) * sin(6.2832 * st / lamT) * tr * 0.008;
            }
          }
        }
        // Parado: os anéis do R8, que descem com a correnteza (1·v).
        if (uAguaCriaV2.z > 0.01) {
          float tt = uAguaTempo - uAguaCriaV2.w;
          float fase = mod(max(tt, 0.0), ${PERIODO_ANEIS.toFixed(2)});
          for (int i = 0; i < 3; i++) {
            float idade = fase + float(i) * ${PERIODO_ANEIS.toFixed(2)};
            if (idade > tt) break;
            vec2 rel = vAguaXZ - uAguaCriatura.xy - uAguaCriaFlu.xy * idade;
            float sb = clamp(dot(rel, uAguaCriaFlu.zw), -0.28, 0.28);
            vec2 radial = rel - uAguaCriaFlu.zw * sb;
            float dd = length(radial);
            float w = 0.06 + 0.03 * idade;
            float q = (dd - 0.35 - 0.55 * idade) / w;
            if (abs(q) > 3.0) continue;
            float vida = 1.0 - idade / ${(3 * PERIODO_ANEIS).toFixed(2)};
            float anel = exp(-q * q) * vida * vida * uAguaCriaV2.z;
            espumaFluxo = max(espumaFluxo, anel * 0.75 * uAguaR8.y);
            aguaRastroInclinacao += radial / max(dd, 1e-3) * (-2.0 * q / w) * anel * 0.007 * uAguaR8.y;
            aguaRastroPresenca = max(aguaRastroPresenca, anel);
          }
        }
        // Pedra e tronco: o padrão parado no objeto (aguaObstaculoB45). Os
        // anéis que se abrem só na água parada (lago, remanso).
        for (int k = 0; k < ${MAX_OBSTACULOS_AGUA}; k++) {
          if (float(k) >= uAguaObstN) break;
          vec4 sg = uAguaObstSeg[k];
          vec4 fl = uAguaObstFlu[k];
          // B45b: |fl.xy| leva a força pela parte fora d'água (0..1); acima de
          // 1,5, o objeto está inteiro abaixo dela e o resto (− 2) é a fervura.
          float fm = length(fl.xy);
          vec2 fd = fl.xy / max(fm, 1e-4);
          bool afundado = fm > 1.5;
          float forca = afundado ? 0.0 : min(fm, 1.0);
          float esp = 0.0;
          vec2 inc = vec2(0.0);
          if (afundado) {
            esp = aguaFervuraB45(vAguaXZ, sg.xy, sg.zw, fl.w, fd, fl.z, fm - 2.0, uAguaTempo, float(k) * 7.31, inc) * uAguaR8.y;
          } else {
            float d0 = aguaDistCapsula(vAguaXZ, sg.xy, sg.zw, fl.w);
            float parada = 1.0 - smoothstep(0.03, 0.12, fl.z);
            if (d0 < 0.9) {
              float contato = exp(-(d0 / 0.05) * (d0 / 0.05));
              float aneis = parada > 0.0 ? aguaAneisContato(d0, uAguaTempo, 1.6, 0.9) * 0.45 * parada * forca : 0.0;
              esp = max(contato * 0.75, aneis);
            }
            if (fl.z > 0.05) {
              esp = max(esp, aguaObstaculoB45(vAguaXZ, sg.xy, sg.zw, fl.w, fd, fl.z, uAguaTempo, float(k) * 7.31, inc) * uAguaR8.y * forca);
              inc *= forca;
            }
          }
          aguaRastroInclinacao += inc * uAguaR8.y;
          espumaFluxo = max(espumaFluxo, esp);
        }
      } else if (uAguaR8.x > 0.5) {
        // R8 (NOVO): o animal andando ou nadando deixa um V preso ao peito,
        // na direção do passo em relação à água; a espuma fica na água.
        if (uAguaCriaV2.x > 0.01) {
          vec2 inc = vec2(0.0);
          float ev = aguaEsteiraV(vAguaXZ, uAguaCriaV.xy, uAguaCriaV.xy, 0.16, -uAguaCriaV.zw, uAguaCriaV2.y,
            uAguaCriaV2.x, uAguaTempo, uAguaCriaFlu.xy, inc);
          espumaFluxo = max(espumaFluxo, ev * uAguaR8.y);
          aguaRastroInclinacao += inc * uAguaR8.y;
          aguaRastroPresenca = max(aguaRastroPresenca, ev);
        }
        // Parado: anéis que se abrem do corpo (alongado pelo olhar), um a
        // cada ${PERIODO_ANEIS.toFixed(2)} s, levados pela correnteza.
        if (uAguaCriaV2.z > 0.01) {
          float tt = uAguaTempo - uAguaCriaV2.w;
          float fase = mod(max(tt, 0.0), ${PERIODO_ANEIS.toFixed(2)});
          for (int i = 0; i < 3; i++) {
            float idade = fase + float(i) * ${PERIODO_ANEIS.toFixed(2)};
            if (idade > tt) break;
            vec2 rel = vAguaXZ - uAguaCriatura.xy - uAguaCriaFlu.xy * idade * 0.9;
            float sb = clamp(dot(rel, uAguaCriaFlu.zw), -0.28, 0.28);
            vec2 radial = rel - uAguaCriaFlu.zw * sb;
            float dd = length(radial);
            float w = 0.06 + 0.03 * idade;
            float q = (dd - 0.35 - 0.55 * idade) / w;
            if (abs(q) > 3.0) continue;
            float vida = 1.0 - idade / ${(3 * PERIODO_ANEIS).toFixed(2)};
            float anel = exp(-q * q) * vida * vida * uAguaCriaV2.z;
            espumaFluxo = max(espumaFluxo, anel * 0.6 * uAguaR8.y);
            aguaRastroInclinacao += radial / max(dd, 1e-3) * (-2.0 * q / w) * anel * 0.004 * uAguaR8.y;
            aguaRastroPresenca = max(aguaRastroPresenca, anel);
          }
        }
        // Pedra e tronco: cápsula, correnteza do objeto, V e espuma na frente;
        // no lago e no remanso, a linha de contato e os anéis lentos.
        for (int k = 0; k < ${MAX_OBSTACULOS_AGUA}; k++) {
          if (float(k) >= uAguaObstN) break;
          vec4 sg = uAguaObstSeg[k];
          vec4 fl = uAguaObstFlu[k];
          float kk = sqrt(max(smoothstep(0.05, 1.2, fl.z), 0.0));
          float d0 = aguaDistCapsula(vAguaXZ, sg.xy, sg.zw, fl.w);
          float esp = 0.0;
          if (d0 < 0.9) {
            float contato = exp(-(d0 / 0.05) * (d0 / 0.05));
            float aneis = aguaAneisContato(d0, uAguaTempo, 1.6, 0.9) * 0.45 * (1.0 - kk);
            esp = max(contato * 0.75, aneis);
          }
          if (kk > 0.01) {
            vec2 inc = vec2(0.0);
            esp = max(esp, aguaEsteiraV(vAguaXZ, sg.xy, sg.zw, fl.w, fl.xy, fl.z, kk, uAguaTempo,
              fl.xy * fl.z * 0.9, inc) * uAguaR8.y);
            aguaRastroInclinacao += inc * uAguaR8.y;
          }
          espumaFluxo = max(espumaFluxo, esp);
        }
      } else
#endif
      for (int k = 0; k < ${MAX_OBSTACULOS_AGUA}; k++) {
        if (float(k) >= uAguaObstN) break;
        // ANTIGO: o círculo (x, z, raio) vem nos mesmos uniforms do R8.
        vec3 o = vec3(uAguaObstSeg[k].xy, uAguaObstFlu[k].w);
        vec2 rel0 = vAguaXZ - o.xy;
        // A8c: no rio o obstáculo deixa rastro levado pela corrente. aoLongo
        // > 0 é rio abaixo; o rastro cresce com a velocidade.
        float corre = rio * clamp(vel, 0.0, 1.2);
        float aoLongo = dot(rel0, dirF);
        float atravessa = dot(rel0, vec2(-dirF.y, dirF.x));
        float compRastro = o.z * (1.5 + 4.0 * corre);
        float d0 = length(rel0) - o.z;
        // Rejeição antes das exponenciais: fora do anel (0,9 u) e fora da
        // faixa do rastro não há nada a desenhar.
        bool noRastro = corre > 0.05 && aoLongo > 0.0 && aoLongo < compRastro + 0.4 && abs(atravessa) < o.z * 2.2 + 0.3;
        if (d0 > 0.9 && !noRastro) continue;
        // Anéis (lago e remanso), achatados corrente abaixo no rio.
        vec2 rel = rel0 - dirF * max(aoLongo, 0.0) * 0.65 * corre;
        float d = length(rel) - o.z;
        float contato = exp(-(d0 / 0.05) * (d0 / 0.05));
        float aneis = aguaAneisContato(d, uAguaTempo, 1.6, 0.9) * 0.45 * (1.0 - 0.6 * clamp(corre, 0.0, 1.0));
        // Almofada rio acima: a água sobe contra a pedra (mais larga com a correnteza).
        float larg = 0.05 + 0.12 * corre;
        float almofada = exp(-(d0 / larg) * (d0 / larg)) * smoothstep(0.0, -o.z, aoLongo) * corre;
        float esp = max(contato * 0.75, max(aneis, almofada * 0.7));
        if (noRastro) {
          float q = aoLongo / compRastro;
          // Abre rio abaixo e as duas linhas de cisalhamento (bordas) espumam mais.
          float meia = o.z * (0.75 + 0.6 * q);
          float lateral = abs(atravessa) / meia;
          float corpoRastro = exp(-lateral * lateral * 1.6);
          float cisalha = exp(-(lateral - 1.0) * (lateral - 1.0) * 9.0);
          // Espuma levada: o ruído corre com a água (material = ponto − v·t).
          vec2 material = vAguaXZ - dirF * vel * uAguaTempo * 0.9;
          float r = aguaRuidoF(material * vec2(3.5) + o.xy) * 0.6 + aguaRuidoF(material * 9.0 + o.xy * 1.7) * 0.4;
          float quebra = smoothstep(0.38 + 0.3 * q, 0.7 + 0.2 * q, r);
          float some = (1.0 - smoothstep(0.55, 1.0, q)) * smoothstep(-0.1, 0.25, aoLongo);
          float rastro = max(corpoRastro * 0.45, cisalha * 0.7) * quebra * some * clamp(corre * 1.6, 0.0, 1.0);
          esp = max(esp, rastro);
          // Ondulação na superfície: cristas em V que descem com a água.
          float crista = sin((aoLongo - vel * uAguaTempo * 0.9) * 9.0 + lateral * 2.0);
          aguaRastroInclinacao += dirF * crista * cisalha * some * corre * 0.03;
        }
        espumaFluxo = max(espumaFluxo, esp);
      }
      // B45b: no B45 a espuma do rastro e dos objetos cobre um pouco mais
      // (curva 1 − (1 − e)^1,4); B45c: ANTIGO e R8 como eram (0.1.106/0.1.107).
      aguaEspumaLinha = max(aguaEspumaLinha, rB45
        ? (1.0 - pow(1.0 - clamp(espumaFluxo, 0.0, 1.0), ${ESPUMA_CURVA.toFixed(2)})) * clamp(uAguaEspumaForca * 2.2, 0.0, 1.0)
        : espumaFluxo * clamp(uAguaEspumaForca * 2.0, 0.0, 1.0));
    }
    // A2: a cor do vértice segue como a luz espalhada no corpo d'água; o
    // fundo, a absorção e a espuma entram depois da luz (outgoingLight).
    aguaCobertura = recorte * cobertura;
    diffuseColor.a = aguaCobertura;
#else
    float borda = smoothstep(0.06, 0.36, cobertura + (n - 0.5) * 0.24);
    // Brilho de contato com terra/pedra: acompanha o recorte, nunca vira
    // uma fita reta. Duas oscilações lentas custam menos que outra textura.
    float contato = smoothstep(0.12, 0.42, cobertura) *
                    (1.0 - smoothstep(0.64, 0.95, cobertura));
    float marola = 0.5 + 0.5 * sin(vAguaXZ.x * 2.1 + vAguaXZ.y * 1.4 - uAguaTempo * 0.8 + n * 2.0);
    diffuseColor.rgb = mix(diffuseColor.rgb, uAguaEspuma, contato * marola * uAguaEspumaForca);
    diffuseColor.a = borda * (0.40 + 0.50 * cobertura);
#endif
  }`,
      )
      .replace(
        'vec3 outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + totalEmissiveRadiance;',
        `vec3 outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + totalEmissiveRadiance;
  // Vista: a câmera é ortográfica, então no lago a direção de visão é uma só (a
  // do quadro). As poças (material antigo) aproximam o reflexo do céu pela
  // posição da câmera, sem tela extra nem deslocar a altura (a linha segue o chão).
#ifdef AGUA_CONTORNO
  vec3 vistaAgua = -uAguaCamDir;
#else
  vec3 vistaAgua = normalize(uAguaCamera - vAguaMundo);
#endif
  vec3 normalAgua = vec3(
    0.055 * sin(vAguaXZ.x * 1.7 + vAguaXZ.y * 0.8 - uAguaTempo * 1.0),
    1.0,
    0.045 * sin(vAguaXZ.x * 0.9 - vAguaXZ.y * 1.6 + uAguaTempo * 0.72)
  );
#ifdef AGUA_CONTORNO
  // A4: terceira direção não comensurável quebra a repetição das duas ondas;
  // só a normal muda. Mantém a ondulação pequena da refração e do R2 nítido.
  float ondaCurta = sin(dot(vAguaXZ, vec2(-2.63, 1.17)) - uAguaTempo * 1.23);
  normalAgua.xz += vec2(-0.012, 0.006) * ondaCurta;
  // Soma limitada: capilar B2 continua no mundo, sem nova textura ou passe.
  // B45: teto 0,22 (as cristas do V e a proa precisam pegar luz no celular).
  normalAgua.xz += aguaRastroInclinacao / max(1.0, length(aguaRastroInclinacao) / (uAguaR8.x > 1.5 ? 0.22 : 0.14));
#endif
  normalAgua = normalize(normalAgua);
  float luzSuperficie = clamp(max(uAguaLuz.r, max(uAguaLuz.g, uAguaLuz.b)), 0.0, 1.0);
  float fresnelAgua = pow(1.0 - clamp(dot(normalAgua, vistaAgua), 0.0, 1.0), 3.0);
  // A espuma é branca e fosca: nem reflexo de céu nem brilho por cima dela.
  float semEspuma = 1.0 - aguaEspumaLinha;
#ifdef AGUA_CONTORNO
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
    // Cáusticas: a rede clara onde dois ruídos em deriva se cruzam, no leito
    // raso e só com luz; somem no fundo.
#if defined(AGUA_CAUSTICA_NOVA)
    // AC16 (escolha, desligada): a rede de células numa textura de 128² que
    // repete a cada ~3,3 u, lida duas vezes em escalas e derivas diferentes; o
    // mínimo das duas dá linhas finas que se cruzam e mudam devagar (a forma
    // clássica da cáustica). A onda entorta as duas leituras, como na de hoje.
    vec2 pn = vAguaXZ * 0.3 + normalAgua.xz * 0.18;
    float k1 = texture2D(tAguaCaustica, pn + vec2(uAguaTempo * 0.021, uAguaTempo * 0.013)).r;
    float k2 = texture2D(tAguaCaustica, pn * 1.37 + vec2(-uAguaTempo * 0.017, uAguaTempo * 0.019) + 0.37).r;
    float causticaRede = min(1.0, min(k1, k2) * 1.5);
#elif defined(AGUA_CAUSTICA_RUIDO)
    vec2 pc = vAguaXZ * 3.2 + normalAgua.xz * 2.0;
    float c1 = aguaRuido(pc + vec2(uAguaTempo * 0.21, uAguaTempo * 0.13));
    float c2 = aguaRuido(pc * 1.37 + vec2(-uAguaTempo * 0.17, uAguaTempo * 0.19) + 7.3);
    float causticaRede = 1.0 - smoothstep(0.0, 0.1, abs(c1 - c2));
#else
    // AC16 (medição): sem cáustica nenhuma.
    float causticaRede = 0.0;
#endif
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
    // B45b: a espuma lia bege e translúcida (p98 1,33× a luminância da água a
    // 720p): ela devolve mais luz que a superfície lisa (espalha em todas as
    // direções), então a cor sobe 1,3× a irradiância.
    // B45c: só no B45. No ANTIGO a espuma é a da 0.1.106, mais branca: a cor
    // e a luz que a acende puxadas para o neutro (o sol da tarde a deixava
    // amarelada), na mesma luminância (ESPUMA_BRANCA).
    vec3 corEspuma = uAguaEspuma * irradAgua;
    if (uAguaR8.x > 1.5) corEspuma *= ${ESPUMA_BRILHO.toFixed(2)};
    else if (uAguaR8.x < 0.5) {
      vec3 cinza = vec3(dot(irradAgua, vec3(0.2126, 0.7152, 0.0722)));
      // B45d: a espuma lia transparente demais: a mesma cor, um pouco mais
      // clara (ESPUMA_ANTIGO_BRILHO); a forma e a cobertura não mudam.
      corEspuma = mix(uAguaEspuma, vec3(dot(uAguaEspuma, vec3(0.2126, 0.7152, 0.0722))), ${ESPUMA_BRANCA.toFixed(2)})
        * mix(irradAgua, cinza, ${ESPUMA_BRANCA.toFixed(2)}) * ${ESPUMA_ANTIGO_BRILHO.toFixed(2)};
      // B45d: o risco orgânico da correnteza (onde ele é a espuma do pixel)
      // vai para o meio-termo entre a espuma e a água (RISCOS_SUAVE).
      float soRisco = clamp(aguaRiscosLinha / max(aguaEspumaLinha, 1e-4), 0.0, 1.0);
      soRisco *= soRisco;
      corEspuma = mix(corEspuma, outgoingLight, ${RISCOS_SUAVE.toFixed(2)} * soRisco * soRisco);
    }
    outgoingLight = mix(outgoingLight, corEspuma, aguaEspumaLinha);
    float alfaCorpo = max(alfaAgua, aguaEspumaLinha * 0.92);
    // Reflexo por tela (A3), por cima do corpo da água (leito refratado + luz
    // espalhada). O raio sai refletido na normal da onda — mais calma com a
    // nitidez alta, para a imagem não ficar entortando — e anda na cena; o que
    // a água espelha é a cor da cena no acerto, e onde o raio sai da tela ou
    // não acerta vale o céu pintado (gradiente horizonte → zênite, como o domo).
    // Fresnel estilizado: a câmera vê a água de cima, onde o Fresnel físico
    // seria ~2% e o espelho sumiria; aqui ele nunca some e cresce rasante.
    float calma = mix(1.0, 0.35, uAguaRefNitidez);
    vec3 normalRef = normalize(vec3(normalAgua.x * calma, 1.0, normalAgua.z * calma));
    vec3 dirRef = reflect(uAguaCamDir, normalRef);
    vec3 refletido = mix(uAguaCeu, uAguaZenite, smoothstep(-0.06, 0.6, dirRef.y));
#ifdef AGUA_SEM_RAIO
    if (false) {
#else
    if (uAguaRefPassos > 0.5) {
#endif
      vec4 cena = aguaReflexoTela(vAguaMundo, dirRef);
      refletido = mix(refletido, cena.rgb, cena.a);
    }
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
  outgoingLight += brilho * uAguaBrilho * semEspuma * aguaCobertura / max(diffuseColor.a, 0.2);
#else
  outgoingLight = mix(outgoingLight, uAguaCeu * luzSuperficie,
                      (0.08 + fresnelAgua * 0.38) * uAguaReflexo * diffuseColor.a * semEspuma);
  // Poças: material anterior, sem a trilha de lago/rio.
  float reflexoSol = pow(max(0.0, dot(reflect(-normalize(uAguaSol), normalAgua), vistaAgua)), 42.0);
  float faisca = aguaRuido(vAguaXZ * 3.1 + vec2(uAguaTempo * 0.35, -uAguaTempo * 0.22)) *
                 aguaRuido(vAguaXZ * 4.7 + vec2(-uAguaTempo * 0.27, uAguaTempo * 0.31) + 17.3);
  float cintilacao = smoothstep(0.5, 0.8, faisca);
  outgoingLight += uAguaLuz * (0.18 * reflexoSol + 0.04 * cintilacao)
                   * diffuseColor.a * semEspuma;
#endif`,
      );
    // AC16: as chaves de medição (`agua_medicao`) entram como #define no começo.
    shader.fragmentShader = definesDaAgua(poca) + shader.fragmentShader;
    // AG1b: o contorno na linha d'água (escolha, desligada: o mesmo texto).
    shader.fragmentShader = comContornoNaLinha(shader.fragmentShader);
    if (OTIM.aguaCausticaNova) luzAgua.tAguaCaustica.value ??= texturaDaCaustica();
  };
  comChavesDaAgua(material, poca);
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
  fluxoFixo?: readonly [number, number, number, number];
}
const verticesFixos = new WeakMap<MapaGerado, { selos: number; relevo: unknown; tabela: Map<number, VerticeFixo> }>();

function tabelaVertices(mapa: MapaGerado, selos: number): Map<number, VerticeFixo> {
  const atual = verticesFixos.get(mapa);
  if (atual && atual.selos === selos && atual.relevo === mapa.relevo) return atual.tabela;
  const tabela = new Map<number, VerticeFixo>();
  verticesFixos.set(mapa, { selos, relevo: mapa.relevo, tabela });
  return tabela;
}

/**
 * Malha contínua da água da simulação sobre a treliça do relevo. Só entram as
 * células molhadas e o anel em volta delas (onde a borda esmaece). Atributos:
 * posição, normal e cor RGBA (A = cobertura 0..1). A7b: `prof` é a
 * profundidade a desenhar por célula (a visual, suavizada no tempo por
 * `criarPocas`); sem ela, a da simulação.
 */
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

/**
 * A7c: o recorte da tela (câmera ortográfica, qualquer yaw/pitch) projetado no
 * plano `y = yChao`, em células da janela de canto `origem`, com
 * `MARGEM_REGIAO_POCAS` de folga (morro e vale mudam um pouco o ponto) e
 * arredondado para fora em `PASSO_REGIAO_POCAS` — andar um pouco não muda o
 * recorte, então não força refazer a malha. Limitado à grade.
 */
const DIR_REGIAO = new THREE.Vector3();
const PONTO_REGIAO = new THREE.Vector3();
const CANTOS_REGIAO = [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const;

export function regiaoDaCamera(
  camera: THREE.OrthographicCamera, yChao: number, origem: readonly [number, number],
  largura: number, altura: number,
): RegiaoPocas {
  camera.updateMatrixWorld();
  // N2: vetores e cantos reaproveitados (a conta é a mesma, todo quadro).
  const dir = DIR_REGIAO;
  camera.getWorldDirection(dir);
  let minX = Infinity, minZ = Infinity, maxX = -Infinity, maxZ = -Infinity;
  const p = PONTO_REGIAO;
  for (const [sx, sy] of CANTOS_REGIAO) {
    p.set(sx, sy, -1).unproject(camera);
    // Raios paralelos (ortográfica); o horizonte quase raso fica limitado.
    const t = Math.abs(dir.y) > 0.05 ? (yChao - p.y) / dir.y : 0;
    const x = p.x + dir.x * t - origem[0];
    const z = p.z + dir.z * t - origem[1];
    minX = Math.min(minX, x); maxX = Math.max(maxX, x);
    minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z);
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

export function geometriaPocas(
  agua: Agua, mapa: MapaGerado, prof: ArrayLike<number> = agua.agua, regiao?: RegiaoPocas,
): THREE.BufferGeometry {
  const obra = obraGeometriaPocas(agua, mapa, prof, regiao);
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
  aguaViva: Agua, mapa: MapaGerado, prof: ArrayLike<number> = aguaViva.agua, regiao?: RegiaoPocas,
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
  const bolsao = agua.bolsao;
  const molhada = (x: number, z: number): boolean => {
    if (x < 0 || z < 0 || x >= largura || z >= altura) return false;
    const i = z * largura + x;
    // A borda editável precisa amostrar também a água fixa vizinha: sem isso
    // o nível interpolado cai ao chão da última célula (retângulos/degraus).
    return prof[i] > LIMIAR_POCA &&
      (!agua.rios.has(i) || (pesoCh > 0 && agua.rioDeCheia.has(i)) ||
        pesoAguaEditavel(selos, ox + x + 0.5, oz + z + 0.5) > 0);
  };
  // A7f: perto do rio/lago da cheia a beira segue o plano do nível (ver
  // `profundidadeCheia`); a zona sai dos rios da cheia a cada malha (barato).
  const zonaCheia = pesoCh > 0
    ? zonaDaCheia(agua.rioDeCheia, (i) => agua.chao[i] + (agua.rios.get(i) ?? 0), largura, altura)
    : null;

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
        if (agua.rios.has(nz * largura + nx) && !molhada(nx, nz)) continue;
        celulas.add(nz * largura + nx);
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
    for (const [dx, dz, w] of [
      [0, 0, (1 - tx) * (1 - tz)], [1, 0, tx * (1 - tz)],
      [0, 1, (1 - tx) * tz], [1, 1, tx * tz],
    ] as const) {
      if (w <= 0) continue;
      const cx = x0 + dx, cz = z0 + dz;
      if (zonaCheia && cx >= 0 && cz >= 0 && cx < largura && cz < altura && zonaCheia[cz * largura + cx] > -Infinity) naZona = true;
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
      if (zonaCheia && celulaDaCheia(agua.chao[i] + p, zonaCheia[i])) {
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
      est.fixa = aguaFixaEm(wx, wz, mapa.semente);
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
    const pesoBeira = naZona ? pesoCh : 0;
    const piso = chao + PELICULA + (BEIRA_CHEIA - PELICULA) * pesoBeira;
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
    const y = fixa ? movel * mistura + (fixa.nivel + sobe + 0.008) * (1 - mistura) : movel;
    const profFixa = fixa ? Math.max(0, fixa.nivel + sobe - chao) : 0;
    const profGrade = fixa ? pocaPlana * mistura + profFixa * (1 - mistura) : pocaPlana;
    const profVisual = Math.max(0, profGrade);
    // A7: a cobertura é a da lâmina fixa (cheia até a linha d'água, que sai da
    // margem); só a faixa solta esmaece, complementar à malha fixa. A cor usa a
    // mesma reta rasa→funda dos lagos (satura em 0,6 u).
    const c = mistura;
    cor.copy(RASA).lerp(FUNDA, Math.min(1, profVisual / 0.6));
    // Fluxo da grade (vazão ÷ profundidade) e, na faixa, o do rio fixo.
    const grade = pesoNivel > 0
      ? fluxoVisualGrade(vazaoX / pesoNivel, vazaoZ / pesoNivel, profAqui / pesoNivel)
      : [0, 0, 0, 0] as [number, number, number, number];
    if (fixa && mistura0 < 1 && !est.fluxoFixo) est.fluxoFixo = fluxoVisual(fixa, wx, wz, []);
    const f = fixa && mistura0 < 1 ? misturarFluxos(grade, est.fluxoFixo!, mistura0) : grade;
    const n = pos.length / 3;
    pos.push(wx, y, wz);
    cores.push(cor.r, cor.g, cor.b, c);
    cobertura.push(c);
    profs.push(profVisual);
    fluxos.push(f[0], f[1], f[2], f[3]);
    turvos.push(fixa ? (fixa.turvo ?? 0) * (1 - mistura0) : 0);
    // Sobre a água fixa o vértice conta como molhado: sem linha d'água ali.
    profMargem.push(Math.max(profGrade, profFixa * (1 - mistura)));
    // A7f: na zona da cheia a margem também é desfocada (a treliça de 0,5 u
    // desenhava a beira em segmentos retos; na vazante, a água que fica na
    // margem acima do rio saía no desenho das células).
    empocada.push(Math.max(fixa ? 0 : pesoEmpocada(profMax), pesoBeira));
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

/** Alguma célula com profundidade desenhada acima de `LIMIAR_POCA` (senão a malha sai vazia)? */
function temPoca(prof: ArrayLike<number>): boolean {
  for (let i = 0; i < prof.length; i++) if (prof[i] > LIMIAR_POCA) return true;
  return false;
}

/** Uma lâmina da janela, reescrita só quando a simulação muda de versão. */
/** AC19: tempo (ms) de obra da malha das poças por quadro (pelo menos um pedaço). */
export const ORCAMENTO_POCAS_MS = 3;

export function criarPocas(grupo: THREE.Object3D, opcoes: { orcamentoMs?: number; relogio?: () => number } = {}): {
  atualizar(agua: Agua, mapa: MapaGerado, dt: number, regiao?: RegiaoPocas): void;
  dispose(): void;
  /** AC19: pedaços de obra feitos, quadros com obra e o maior número de pedaços num quadro. */
  readonly estado: { pedacos: number; quadros: number; maiorPorQuadro: number; recomecos: number };
  /** AC19: a profundidade desenhada (a que a obra lê); para os testes. */
  profundidadeDesenhada(): Float32Array;
} {
  const orcamentoMs = opcoes.orcamentoMs ?? ORCAMENTO_POCAS_MS;
  const relogio = opcoes.relogio ?? ((): number => performance.now());
  const estado = { pedacos: 0, quadros: 0, maiorPorQuadro: 0, recomecos: 0 };
  // A7: o mesmo material com contorno dos lagos e rios (linha d'água, A2, R2,
  // B2, fluidez), o mesmo programa: os perfis só trocam uniforms.
  const material = materialAguaRasa([RASA, FUNDA], { contorno: true });
  const mesh = new THREE.Mesh(new THREE.BufferGeometry(), material);
  mesh.name = 'pocas_relevo';
  // Ordem fixa: lagos/rios (2) e depois esta lâmina (3), que cobre a faixa
  // compartilhada do rio interativo; sem empate decidido pela distância.
  mesh.renderOrder = 3;
  // Sem lago no quadro, a poça é a primeira lâmina: ela copia o fundo e a
  // profundidade (refração e R2). Com lago antes, a cópia do quadro já existe.
  mesh.onBeforeRender = copiarFundoAgua;
  mesh.frustumCulled = false;
  // L1.7: sem triângulo a lâmina fica fora da lista — não copia o fundo (a
  // cópia só serve a uma lâmina desenhada) e não troca de programa. Compila
  // no desenho de aquecimento do boot (`malhas_vazias.ts`).
  const mostrarSeTem = (): void => {
    mesh.visible = (mesh.geometry.index?.count ?? 0) > 0 || !OTIM.pocasVaziasInvisiveis;
  };
  mostrarSeTem();
  mesh.userData.aquecer = true;
  grupo.add(mesh);
  let ultimaAgua: Agua | null = null;
  let ultimoMapa: MapaGerado | null = null;
  let ultimaVersao = -1;
  let acumulado = 0;
  /** A7b: profundidade desenhada, que segue a da simulação com atraso curto. */
  let visual = new Float32Array(0);
  /** A7c: o recorte da câmera da última malha (`undefined` = janela inteira). */
  let ultimaRegiao: RegiaoPocas | undefined;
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
    trocar(geometriaPocas(agua, mapa, visual, regiao));
    anotar(agua, mapa, regiao);
  };
  return {
    estado,
    profundidadeDesenhada: () => visual,
    atualizar(agua, mapa, dt, regiao): void {
      acumulado += Math.max(0, dt);
      if (ultimaAgua !== agua || ultimoMapa !== mapa || visual.length !== agua.agua.length) {
        // Janela nova: parte da água que ela já tem (sem encher do zero).
        // A malha velha é da janela antiga: a nova sai inteira, já.
        visual = Float32Array.from(agua.agua);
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
          obra = obraGeometriaPocas(agua, mapa, visual, regiao);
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
          obra = obraGeometriaPocas(agua, mapa, visual, regiao);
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
      acumulado = 0;
      if (mudou === 0 && ultimaVersao === agua.versao && !novaRegiao) return;
      // N2: janela seca (nenhuma profundidade desenhada passa do limiar) e a
      // malha já vazia: a nova também sairia vazia. Só a memória anda.
      if (OTIM.pocasSecas && (mesh.geometry.getAttribute('position')?.count ?? 0) === 0 && !temPoca(visual)) {
        ultimaAgua = agua;
        ultimoMapa = mapa;
        ultimaVersao = agua.versao;
        ultimaRegiao = regiao && { ...regiao };
        return;
      }
      // AC19: em pedaços (antes, a malha inteira neste quadro: até ~27 ms no S24 na tempestade).
      obra = obraGeometriaPocas(agua, mapa, visual, regiao);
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
