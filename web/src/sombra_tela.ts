import * as THREE from 'three';
import type { CronometroGpu } from './cronometro_gpu';
import { aoVoltarContexto, envolverPasseDeSombra } from './contexto_gl';
import { OTIM } from './otim';
import { novoTipo, percorrerTipo } from './percurso_cena';
import { GradeDoChao, alturaDaMalha, comecarAlturas, quedaDaCaixa } from './sombra_altura';
import { podeFazerSombra } from './sombra_chao';
import {
  type Contorno, FOLGA_CONTORNO_U, LADOS, QUADROS_DO_SOL, cabeNoContorno, contornoDosPontos, cortarInstancias, fecharDepoisDaVista, foraDoContorno, levarContornoAoVertice, novoContorno,
} from './sombra_contorno';
import { tirarFolhaCaida } from './folha_caida';
import { FOLGA_BORDA_U, passoDaCaixa } from './caixa_sombra';
import { encaixarSombraNoTexel, passosDaSombra } from './sombra_encaixe';
import { cortarPorDentro } from './sombra_faixa';
import { ativosDoMaterial, estadoSombraIndexada, gemeaDeSombra, restaurarGemeasDaTela } from './sombra_indexada';
import { estadoSombraSimples, geometriaDaSombraSimples } from './copa_sombra_simples';
import {
  ATRASO_MAX_PX,
  Assinatura,
  FAIXA_MAX_PARTE,
  FOLGA_CACHE,
  FOLGA_CAIXA_TEXELS,
  FOLGA_MUNDO_U,
  FOLGA_RETANGULO,
  RESERVA,
  SOL_BAIXO,
  SONDA_SOL,
  type Remendo,
  type Ret,
  alturaSobreOChao,
  andarDaSombra,
  area,
  caixaDosDinamicos,
  contarMotivo,
  contido,
  estadoCacheSombra,
  faixasNovas,
  guardarVigiados,
  intersecao,
  pedidosSombra,
  pxPorUnidade,
  retanguloDosPontos,
  repartirReserva,
  retanguloNoMapa,
  sombraSempreRefeita,
  tesouraDosPontos,
  verticesDaVista,
  vigiadosAndaram,
  vigiadosMudaram,
} from './sombra_cache';
import { limparAlvo, novoMapaDaSombra, parDoMapa, tirarCorDoAlvo } from './sombra_alvo';
import { LE_OS_DOIS_MAPAS } from './sombra_amostras';
import { FOLGA_MISTURA_U, INTERVALO_MISTURA_MS, SALTO_MAX_PX, TOLERANCIA_ANTES_U, TOLERANCIA_BORDA_U, luzSaltou, pesoDoNovo, porMistura } from './sombra_mistura';

/**
 * SOMBRA SÓ DO QUE PODE APARECER NA TELA (otimização, 2026-12-12).
 *
 * O mapa de sombra do sol cobre um retângulo largo em volta do foco (68 × 92 u),
 * bem maior que o que a câmera mostra; o three desenha nele todo objeto que
 * projeta sombra dentro desse retângulo — medido: ~360 desenhos por quadro, mais
 * que a cena inteira. Metade deles faz sombra num chão que a câmera não vê.
 *
 * Aqui, antes de o three montar o mapa, cada objeto é varrido no sentido da luz
 * (a sombra cai do objeto para longe do sol, até o chão que a vista enxerga
 * — L3.1, abaixo — ou, sem ele, até o fundo da câmera da sombra):
 * se nem o objeto nem esse rastro tocam o volume da câmera, a sombra dele não
 * pode cair em nenhum pixel desenhado — nem no chão, nem na água, nem no ar
 * dos feixes, que reconstroem pontos de dentro do mesmo volume. Ele fica fora
 * deste quadro e volta no seguinte. O teste é conservador (plano a plano), então
 * a imagem é a mesma; só some trabalho invisível.
 *
 * Fora do corte: malha com esqueleto (a pose sai da caixa de repouso) e o que
 * tem `frustumCulled = false` (deformação no shader, caixa não confiável).
 */

/**
 * Folga em volta de cada objeto (u): o filtro da sombra (PCF) lê texels vizinhos
 * e o `normalBias` desloca o ponto lido, e os feixes (meia resolução)
 * leem o ar um pouco além da borda: uma sombra que cai rente à tela ainda pinta
 * pixels de dentro. Medido: 2 u já dão o quadro idêntico byte a byte; 3 u
 * deixam folga.
 */
const MARGEM = 3;

const _frustum = new THREE.Frustum();
const _pv = new THREE.Matrix4();
const _pvInv = new THREE.Matrix4();
const _esfera = new THREE.Sphere();
const _dir = new THREE.Vector3();
const _alvo = new THREE.Vector3();
const _canto = new THREE.Vector3();
/** Os 4 cantos da vista no plano de perto e os 4 no de longe (x, y, z em sequência). */
const _cantos = new Float64Array(24);
/** Chave de conferência (capturas comparam o quadro com e sem o corte). */
let corteLigado = true;
export function definirSombraSoDaTela(ligado: boolean): void {
  corteLigado = ligado;
}

/**
 * Pode a sombra de uma esfera (centro, raio) varrida `comprimento` unidades em
 * `dir` (unitário, sentido em que a sombra cai) tocar o interior de `frustum`?
 * Falso só quando a esfera inteira e todo o rastro ficam além de um mesmo plano.
 */
export function sombraPodeAparecer(
  frustum: THREE.Frustum,
  centro: THREE.Vector3,
  raio: number,
  dir: THREE.Vector3,
  comprimento: number
): boolean {
  // O plano 5 (o de perto) fica de fora: os feixes marcham do ponto
  // desenhado em direção à câmera e leem a sombra no ar antes dele. Com a
  // câmera ortográfica, a marcha fica dentro dos quatro planos laterais.
  const planos = frustum.planes;
  for (let i = 0; i < 5; i++) {
    const plano = planos[i];
    const d0 = plano.distanceToPoint(centro);
    const d1 = d0 + comprimento * plano.normal.dot(dir);
    if (Math.max(d0, d1) < -raio) return false;
  }
  return true;
}

/*
 * RASTRO SÓ ATÉ O CHÃO (L3.1, 2026-12-15).
 *
 * O rastro de cada objeto ia até o fundo da câmera da sombra (179 u). Só que
 * nenhum ponto em que a sombra é lida fica abaixo do chão que a vista enxerga:
 * se todo raio da vista atravessa a faixa de alturas do chão montado por cima
 * de chão (a malha de altura é contínua), ele bate no chão antes de descer
 * abaixo do menor y desse chão — o que se desenha ali (chão, água, grama,
 * flora) e o ar dos feixes (marcha do ponto desenhado para a câmera, que
 * sobe) ficam acima. Então o rastro para quando o objeto, com a folga, passa
 * abaixo desse y. Quando a vista não fica toda sobre o chão (a borda da janela
 * na tela: os feixes leem o ar do vazio até 40 u abaixo do foco) ou o sol é
 * rasante, volta o rastro inteiro.
 */

/**
 * O chão montado da cena, dado pela cena (`mundo_chunks`): caixa de mundo de
 * cada malha de chão, `[x0, z0, x1, z1, y0, y1]` em sequência. Todo chão que
 * pode aparecer na tela entra (um anel fora da janela, se vier, também).
 */
export interface ChaoDaSombra {
  readonly caixas: ArrayLike<number>;
  /** DO1: o chão em células (`sombra_altura`), para a altura da sombra; sem ela, vale a caixa. */
  readonly grade?: GradeDoChao;
}

/** Abaixo disto (−dir.y), o sol é rasante: o rastro fica inteiro (far − near). */
export const DIR_Y_RASANTE = 0.02;

let fonteChao: (() => ChaoDaSombra | null) | null = null;
/** Liga (ou solta, com `null`) quem dá o chão montado. Sem ele, o rastro fica inteiro. */
export function definirChaoDaSombra(fonte: (() => ChaoDaSombra | null) | null): void {
  fonteChao = fonte;
}

/** O que o último passe usou (captura e testes): o y do chão (`NaN` = rastro inteiro) e quantos saíram. */
export const ultimoCorteSombra = { yChao: Number.NaN, desligados: 0, pelaTesoura: 0 };

/**
 * AC6b (conferência do mapa guardado, `sombra_conferencia`): o mapa (na
 * mistura, o novo ou, com `deAntes`, o que ainda pesa), a pose do
 * redesenho (luz e alvo, antes do encaixe) e a região do mapa que ele
 * desenhou (`[x0, y0, x1, y1]`, texels), ou `null` sem cache válido. Com o
 * contorno (DS19), só vale o texel (u, v) com `a·u + b·v + c ≥ 0` em cada trio dele,
 * e nele pode faltar quem está depois da vista: a profundidade p com
 * `a·u + b·v + c·p + d < 0` nalgum quarteto de `depois`.
 */
export const sombraGuardada = {
  estado: (_deAntes = false): { mapa: THREE.RenderTarget; luz: THREE.Vector3; alvo: THREE.Vector3; passo: [number, number]; regiao: [number, number, number, number]; contorno: number[] | null; depois: number[] } | null => null,
  /** DS42: os texels que a caixa anda no próximo redesenho, no lugar da conta (a prova repete a pose do mapa com outra vista, ou fotografa sem o passo); `null`, a conta. */
  passo: null as readonly [number, number] | null,
};

const _xs: number[] = [];
const _zs: number[] = [];

/** O retângulo xz fechado [x0, x1] × [z0, z1] fica inteiro dentro da união das caixas? */
export function retanguloCoberto(caixas: ArrayLike<number>, x0: number, z0: number, x1: number, z1: number): boolean {
  if (!(x1 >= x0 && z1 >= z0)) return false;
  // Grade comprimida: as bordas das caixas cortam o retângulo em células;
  // cada célula fica inteira dentro de uma caixa ou de nenhuma.
  _xs.length = 0;
  _zs.length = 0;
  _xs.push(x0, x1);
  _zs.push(z0, z1);
  for (let i = 0; i + 5 < caixas.length; i += 6) {
    const bx0 = caixas[i], bz0 = caixas[i + 1], bx1 = caixas[i + 2], bz1 = caixas[i + 3];
    if (bx0 > x1 || bx1 < x0 || bz0 > z1 || bz1 < z0) continue;
    if (bx0 > x0 && bx0 < x1) _xs.push(bx0);
    if (bx1 > x0 && bx1 < x1) _xs.push(bx1);
    if (bz0 > z0 && bz0 < z1) _zs.push(bz0);
    if (bz1 > z0 && bz1 < z1) _zs.push(bz1);
  }
  _xs.sort((a, b) => a - b);
  _zs.sort((a, b) => a - b);
  for (let a = 0; a + 1 < _xs.length; a++) {
    if (_xs[a + 1] === _xs[a] && _xs.length > 2) continue;
    const mx = (_xs[a] + _xs[a + 1]) / 2;
    for (let b = 0; b + 1 < _zs.length; b++) {
      if (_zs[b + 1] === _zs[b] && _zs.length > 2) continue;
      const mz = (_zs[b] + _zs[b + 1]) / 2;
      let dentro = false;
      for (let i = 0; i + 5 < caixas.length && !dentro; i += 6) {
        dentro = caixas[i] <= mx && mx <= caixas[i + 2] && caixas[i + 1] <= mz && mz <= caixas[i + 3];
      }
      if (!dentro) return false;
    }
  }
  return true;
}

/**
 * Menor y de chão que a vista pode enxergar, ou `NaN` se algum raio da vista
 * pode passar sem bater no chão montado. `cantos`: os 4 cantos da vista no
 * plano de perto e depois os 4 no de longe (mundo, x y z em sequência; o
 * canto k de perto e o k de longe estão no mesmo raio).
 *
 * Os quatro raios dos cantos cruzam a faixa [menor y, maior y] do chão; o
 * pedaço da vista dentro da faixa fica no fecho desses 8 pontos. Se a caixa xz
 * dele está coberta pelo chão e o plano de perto fica acima da faixa e o de
 * longe abaixo, todo raio desce sobre a malha contínua e a cruza dentro da
 * faixa. O y devolvido é o menor das caixas que tocam esse pedaço (só elas
 * têm chão sob a vista).
 */
export function chaoMinimoSobAVista(cantos: ArrayLike<number>, caixas: ArrayLike<number>): number {
  let yMin = Infinity;
  let yMax = -Infinity;
  for (let i = 0; i + 5 < caixas.length; i += 6) {
    yMin = Math.min(yMin, caixas[i + 4]);
    yMax = Math.max(yMax, caixas[i + 5]);
  }
  if (!(yMin <= yMax)) return Number.NaN;
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (let k = 0; k < 4; k++) {
    const px = cantos[k * 3], py = cantos[k * 3 + 1], pz = cantos[k * 3 + 2];
    const lx = cantos[12 + k * 3], ly = cantos[12 + k * 3 + 1], lz = cantos[12 + k * 3 + 2];
    if (!(py > yMax && ly < yMin)) return Number.NaN;
    for (let j = 0; j < 2; j++) {
      const y = j === 0 ? yMax : yMin;
      const t = (py - y) / (py - ly);
      const x = px + (lx - px) * t;
      const z = pz + (lz - pz) * t;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (z < z0) z0 = z;
      if (z > z1) z1 = z;
    }
  }
  if (!retanguloCoberto(caixas, x0, z0, x1, z1)) return Number.NaN;
  let yVisto = Infinity;
  for (let i = 0; i + 5 < caixas.length; i += 6) {
    if (caixas[i] > x1 || caixas[i + 2] < x0 || caixas[i + 1] > z1 || caixas[i + 3] < z0) continue;
    yVisto = Math.min(yVisto, caixas[i + 4]);
  }
  return yVisto;
}

/**
 * Comprimento do rastro de uma esfera (centro em `centroY`, `raio` já com a
 * folga) no sentido da luz (`dirY` < 0 de dia): até a esfera inteira passar
 * abaixo de `yChao`. Sem chão (`NaN`) ou com o sol rasante, `maximo`.
 */
export function rastroAteOChao(centroY: number, raio: number, dirY: number, yChao: number, maximo: number): number {
  if (!Number.isFinite(yChao) || -dirY <= DIR_Y_RASANTE) return maximo;
  return Math.min(maximo, Math.max(0, (centroY + raio - yChao) / -dirY));
}

/**
 * O y do chão sob a vista da câmera (`pv` = projeção × vista) para o rastro,
 * ou `NaN` (rastro inteiro).
 */
function chaoDaVista(pv: THREE.Matrix4, camera: THREE.Camera): number {
  const chao = fonteChao?.() ?? null;
  if (!chao || chao.caixas.length < 6) return Number.NaN;
  cantosDaVista(pv, camera);
  return chaoMinimoSobAVista(_cantos, chao.caixas);
}

const emPerspectiva = (camera: THREE.Camera): boolean => (camera as THREE.PerspectiveCamera).isPerspectiveCamera === true;

/** Os 8 cantos da vista (`pv` = projeção × vista) em `_cantos`: 4 de perto, depois 4 de longe. */
function cantosDaVista(pv: THREE.Matrix4, camera: THREE.Camera): void {
  const reversa = (camera as { reversedDepth?: boolean }).reversedDepth === true;
  const zPerto = reversa ? 1 : camera.coordinateSystem === THREE.WebGPUCoordinateSystem ? 0 : -1;
  const zLonge = reversa ? 0 : 1;
  _pvInv.copy(pv).invert();
  for (let k = 0; k < 4; k++) {
    const nx = k & 1 ? 1 : -1;
    const ny = k & 2 ? 1 : -1;
    _canto.set(nx, ny, zPerto).applyMatrix4(_pvInv);
    _cantos[k * 3] = _canto.x;
    _cantos[k * 3 + 1] = _canto.y;
    _cantos[k * 3 + 2] = _canto.z;
    _canto.set(nx, ny, zLonge).applyMatrix4(_pvInv);
    _cantos[12 + k * 3] = _canto.x;
    _cantos[12 + k * 3 + 1] = _canto.y;
    _cantos[12 + k * 3 + 2] = _canto.z;
  }
}

/** Menor y das caixas de chão montado (`NaN` sem chão): o chão mais baixo que pode aparecer. */
function chaoMaisBaixo(): number {
  const chao = fonteChao?.() ?? null;
  if (!chao || chao.caixas.length < 6) return Number.NaN;
  let y = Infinity;
  for (let i = 4; i < chao.caixas.length; i += 6) y = Math.min(y, chao.caixas[i]);
  return y;
}

/*
 * MATERIAL DE PROFUNDIDADE POR VARIANTE (L1.3a, 2026-12-15).
 *
 * Sem `customDepthMaterial`, o three desenha TODA sombra com um único
 * `MeshDepthMaterial` interno. O programa dele depende da malha (instanciada,
 * com cor por instância, com esqueleto…): a cada alternância no passe — chão
 * do chunk, flora instanciada, lobo — o `setProgram` refaz parâmetros, chave e
 * lista de uniforms. Aqui cada variante ganha o seu material, igual ao
 * interno (mesmo shader, mesmo programa em cache: nada compila de novo), e a
 * troca some. A imagem é a mesma: o three passa ao material próprio as mesmas
 * coisas que passaria ao interno (lado, mapa, alphaTest, deslocamento).
 *
 * Fica com o interno o material que o three trataria com uma cópia própria
 * (mapa ou alphaMap com alphaTest, deslocamento, recorte por planos,
 * alphaToCoverage) e o que já tem material de sombra (árvores, copa T3).
 */

/** O material da malha pode dividir a profundidade comum (o three não faria uma cópia só dele)? */
export function aceitaProfundidadeComum(material: THREE.Material | THREE.Material[]): boolean {
  if (Array.isArray(material)) return material.every((m) => aceitaProfundidadeComum(m));
  const m = material as THREE.Material & {
    map?: THREE.Texture | null;
    alphaMap?: THREE.Texture | null;
    displacementMap?: THREE.Texture | null;
    displacementScale?: number;
  };
  if (m.alphaTest > 0 || m.alphaToCoverage) return false;
  if (m.displacementMap && m.displacementScale !== 0) return false;
  if (m.clipShadows && Array.isArray(m.clippingPlanes) && m.clippingPlanes.length !== 0) return false;
  return true;
}

/**
 * Chave do programa de profundidade de uma malha: o que o `setProgram` do
 * three compara entre um desenho e outro (esqueleto, instâncias, cor e morph
 * por instância, morph da geometria). `-1`: malha que fica com o interno.
 */
export function chaveProfundidade(malha: THREE.Mesh): number {
  if ((malha as unknown as { isBatchedMesh?: boolean }).isBatchedMesh) return -1;
  const inst = malha as THREE.InstancedMesh;
  const instanciada = inst.isInstancedMesh === true;
  const morph = malha.geometry.morphAttributes;
  const nMorph = (morph.position ?? morph.normal ?? morph.color)?.length ?? 0;
  return ((malha as THREE.SkinnedMesh).isSkinnedMesh ? 1 : 0)
    | (instanciada ? 2 : 0)
    | (instanciada && inst.instanceColor !== null ? 4 : 0)
    | (instanciada && inst.morphTexture !== null ? 8 : 0)
    | (morph.position ? 16 : 0)
    | (morph.normal ? 32 : 0)
    | (morph.color ? 64 : 0)
    | (nMorph << 7);
}

const variantes = new Map<number, THREE.MeshDepthMaterial>();
const materiaisVariante = new Set<THREE.Material>();

/**
 * Material de profundidade do jogo (o `customDepthMaterial` das árvores e da
 * copa T3, e as variantes): a sombra só usa a profundidade, a cor do alvo
 * nunca é lida (L1.10): sem `colorWrite`. Devolve o próprio material.
 */
export function profundidadeSemCor<M extends THREE.Material>(m: M): M {
  m.colorWrite = false;
  return m;
}

/*
 * FRAGMENTO VAZIO (lote 12, `OTIM.sombraFragmentoVazio`). O mapa de sombra é
 * lido só pela profundidade; o fragmento do `MeshDepthMaterial` empacota a
 * profundidade numa cor que ninguém lê (e, na GPU de ladrilhos, um fragmento
 * que não faz nada deixa o teste de profundidade correr sem sombrear). Nos
 * materiais marcados aqui, o programa compilado sem recorte por alfa (sem
 * `alphaTest`, `alphaMap` nem planos de corte: o three os copia da malha
 * antes de cada desenho e eles entram na chave do programa) troca o
 * fragmento por `void main() {}`. A profundidade vem do vértice: o mapa é o
 * mesmo. Quem recorta (copa T3, cartões) segue com o fragmento.
 */
const FRAGMENTO_VAZIO = 'void main() {}\n';
const materiaisVazios = new Set<THREE.Material>();
let vazioAplicado = true;

/** O programa deste material de profundidade pode ter o fragmento vazio? */
function semRecorte(m: THREE.MeshDepthMaterial): boolean {
  return !(m.alphaTest > 0) && !m.alphaMap && !m.alphaHash
    && !(m.clipShadows && Array.isArray(m.clippingPlanes) && m.clippingPlanes.length !== 0);
}

/**
 * Marca um material de profundidade (sem recorte próprio no fragmento) para o
 * fragmento vazio. Chamar DEPOIS dos outros remendos (`onBeforeCompile` e
 * `customProgramCacheKey` deles são encadeados aqui). Devolve o próprio material.
 */
export function comFragmentoVazio<M extends THREE.MeshDepthMaterial>(m: M): M {
  const anterior = m.onBeforeCompile;
  // A chave de antes, fixa (como os outros remendos fazem): sem o fragmento
  // vazio, o programa é o mesmo de antes (a variante divide o do interno).
  const chave = m.customProgramCacheKey.call(m);
  m.onBeforeCompile = (shader, renderer): void => {
    anterior.call(m, shader, renderer);
    if (vazioAplicado && semRecorte(m)) shader.fragmentShader = FRAGMENTO_VAZIO;
  };
  m.customProgramCacheKey = (): string => chave + (vazioAplicado && semRecorte(m) ? '|frag-vazio' : '');
  materiaisVazios.add(m);
  m.addEventListener('dispose', () => materiaisVazios.delete(m));
  return m;
}

function aplicarFragmentoVazio(ligado: boolean): void {
  if (ligado === vazioAplicado) return;
  vazioAplicado = ligado;
  for (const m of materiaisVazios) m.needsUpdate = true;
}

function varianteDe(chave: number): THREE.MeshDepthMaterial {
  let m = variantes.get(chave);
  if (!m) {
    m = comFragmentoVazio(profundidadeSemCor(new THREE.MeshDepthMaterial()));
    m.name = `sombra-variante-${chave}`;
    variantes.set(chave, m);
    materiaisVariante.add(m);
  }
  return m;
}

/** Põe a variante de profundidade da malha (ou tira, se o material deixou de aceitá-la). */
export function vestirProfundidade(malha: THREE.Mesh): void {
  const atual = malha.customDepthMaterial;
  if (atual !== undefined && !materiaisVariante.has(atual)) return;
  const chave = aceitaProfundidadeComum(malha.material) ? chaveProfundidade(malha) : -1;
  const nova = chave < 0 ? undefined : varianteDe(chave);
  if (atual !== nova) malha.customDepthMaterial = nova;
}

/*
 * L3.3: a flora de cada bloco de 2×2 chunks pode ir ao passe numa malha só
 * de sombra (`sombra_blocos`). A volta abaixo avisa ao gerente cada malha
 * instanciada que projeta sombra sob um grupo marcado com
 * `userData.blocoSombra` (o chunk), ANTES do corte; depois do corte o gerente
 * decide, por bloco, se desenha o bloco no lugar dos originais que ficaram.
 */

/** O gerente dos blocos de sombra (`sombra_blocos.criarBlocosDaSombra`). */
export interface BlocosDaSombra {
  /** Onde moram as malhas dos blocos: visível só entre `ativar` e `terminar`. */
  readonly grupo?: THREE.Object3D;
  /** Começo da volta pela cena (antes do corte). */
  comecar(): void;
  /** Malha que projeta sombra, sob o chunk do bloco `bloco` (antes do corte). */
  candidata(malha: THREE.Mesh, bloco: string): void;
  /**
   * Depois do corte: liga os blocos que valem; os originais trocados vão para `desligados`.
   * `porInstancia`: o passe tira de cada bloco as instâncias que não contam (DS19), então ele não custa triângulo a mais.
   */
  ativar(desligados: THREE.Object3D[], porInstancia?: boolean): void;
  /** Depois do passe: apaga os blocos e refaz, com orçamento, os que mudaram. */
  terminar(): void;
}

let blocosDaSombra: BlocosDaSombra | null = null;
/** Liga (ou solta, com `null`) o gerente dos blocos de sombra da flora. */
export function definirBlocosDaSombra(blocos: BlocosDaSombra | null): void {
  blocosDaSombra = blocos;
}

interface Corte {
  /** Objetos desligados neste quadro (castShadow volta a `true` depois). */
  readonly desligados: THREE.Object3D[];
  /** L3.1: o rastro para abaixo deste y (`NaN`: rastro inteiro). */
  yChao: number;
  /** L3.3: o gerente dos blocos neste passe (`null`: sem blocos). */
  blocos: BlocosDaSombra | null;
  /** L3.5: folga extra do raio (a região do cache; 0 no passe de antes). */
  folga: number;
  /** L5: medir o topo de quem projeta (a tesoura do passe precisa dele). */
  medirTopo: boolean;
  /** L5: maior topo (y) de quem projeta e está visível, como o `topoTodos` do cache. */
  topo: number;
  /** L5b: as malhas que o corte deixou no passe (com esfera), para o corte pelo retângulo; `null`: não junta. */
  mantidos: THREE.Mesh[] | null;
  /** L3.5: a assinatura do que vai ao mapa (redesenho do cache; `null` no passe de antes). */
  assinatura: Assinatura | null;
  /** L3.5: os dinâmicos saem do mapa estático e vêm para cá (`null`: ficam no passe). */
  dinamicos: THREE.Object3D[] | null;
  /** AC2: sem o corte da vista; toda malha cortável vai a `mantidos`, e o retângulo corta. */
  porRetangulo: boolean;
  /** DS19: o sentido da luz na pose do mapa; o chão que não faz sombra com ela sai (`null`: vai todo). */
  luz: THREE.Vector3 | null;
  /** DS19: o que a vista lê, com folga: a malha e a instância inteiras fora dele saem (`null`: só o retângulo corta). */
  contorno: Contorno | null;
}

/** Quem projeta sombra no passe do three (malha, linha ou pontos com `castShadow`). */
function projeta(o: THREE.Object3D): boolean {
  const x = o as THREE.Mesh & { isLine?: boolean; isPoints?: boolean };
  return (x.isMesh === true || x.isLine === true || x.isPoints === true) && o.castShadow;
}

/**
 * L3.5: o que se mexe sozinho a cada quadro (o lobo: esqueleto) vai ao mapa
 * pelo remendo, não pelo estático. A raiz inteira: malha com esqueleto ou
 * nó marcado com `userData.sombraDinamica`.
 */
export function ehDinamico(o: THREE.Object3D): boolean {
  return o.userData.sombraDinamica === true || (o as THREE.SkinnedMesh).isSkinnedMesh === true;
}

/**
 * Pode a sombra da malha alcançar o volume `frustum` (rastro em `dir` até
 * `yChao`, raio + MARGEM + `folga`)? −1: a malha fica fora do corte (vai
 * sempre ao mapa); 0: não alcança; 1: alcança. Deixa a esfera de mundo em
 * `_esfera` (−1 sem esfera). O corte do passe e a região do cache usam ESTA
 * conta: o que o redesenho cortou e o que o remendo confere são o mesmo.
 */
function alcanca(
  malha: THREE.Mesh,
  frustum: THREE.Frustum,
  dir: THREE.Vector3,
  yChao: number,
  comprimento: number,
  folga: number,
): -1 | 0 | 1 {
  if (!malha.isMesh || !malha.frustumCulled || (malha as THREE.SkinnedMesh).isSkinnedMesh) return -1;
  if (!esferaDeMundo(malha)) return -1;
  const raio = _esfera.radius + MARGEM + folga;
  const rastro = rastroAteOChao(_esfera.center.y, raio, dir.y, yChao, comprimento);
  return sombraPodeAparecer(frustum, _esfera.center, raio, dir, rastro) ? 1 : 0;
}

/** AC2: a malha entra no corte pelo retângulo (1, esfera em `_esfera`) ou fica fora dele (−1: vai sempre)? */
function cortavel(malha: THREE.Mesh): -1 | 1 {
  if (!malha.isMesh || !malha.frustumCulled || (malha as THREE.SkinnedMesh).isSkinnedMesh) return -1;
  return esferaDeMundo(malha) ? 1 : -1;
}

/** A esfera de mundo da malha (a das instâncias, ou a da geometria) em `_esfera`; falso sem esfera. */
function esferaDeMundo(malha: THREE.Mesh): boolean {
  const inst = malha as THREE.InstancedMesh;
  let esfera: THREE.Sphere | null;
  if (inst.isInstancedMesh) {
    if (inst.boundingSphere === null) inst.computeBoundingSphere();
    esfera = inst.boundingSphere;
  } else {
    const geo = malha.geometry;
    if (geo.boundingSphere === null) geo.computeBoundingSphere();
    esfera = geo.boundingSphere;
  }
  if (!esfera) return false;
  _esfera.copy(esfera).applyMatrix4(malha.matrixWorld);
  return true;
}

/**
 * L5b: folga (u) da esfera no corte pelo retângulo da tesoura. As esferas já
 * cobrem o que o vértice de profundidade abre (billboard da copa T3, curva):
 * é a mesma esfera em que o corte da vista confia.
 */
export const FOLGA_ESFERA_TESOURA = 0.5;

/** AC2: o cache fica preso ao mundo? (pede a tesoura e o corte por ela: sem o corte da vista, é o retângulo que corta.) */
function presaAoMundo(): boolean {
  return OTIM.sombraPresaAoMundo && OTIM.tesouraSombra && OTIM.corteNaTesoura;
}

/** Topo (y) de quem fica fora do corte: a esfera da geometria, ou infinito. */
function topoForaDoCorte(o: THREE.Object3D): number {
  const geo = (o as THREE.Mesh).geometry as THREE.BufferGeometry | undefined;
  if (!geo) return Infinity;
  if (geo.boundingSphere === null) geo.computeBoundingSphere();
  if (!geo.boundingSphere || !(geo.boundingSphere.radius >= 0)) return Infinity;
  _esfera.copy(geo.boundingSphere).applyMatrix4(o.matrixWorld);
  return _esfera.center.y + _esfera.radius;
}

const _caixaMalha = new THREE.Box3();
/** A posição com que a caixa de cada malha instanciada foi feita. */
const posicaoDaCaixa = new WeakMap<THREE.InstancedMesh, unknown>();
/**
 * A caixa de mundo de uma malha cortável em `_caixaMalha` (falso sem caixa).
 * O topo que conta é o dela + 2 u de folga, limitado pelo da esfera.
 */
function caixaDaMalha(malha: THREE.Mesh): boolean {
  const inst = malha as THREE.InstancedMesh;
  let bb: THREE.Box3 | null;
  if (inst.isInstancedMesh) {
    // A copa e a malha do estilo chegam depois e trocam a posição na mesma geometria: a caixa de antes não vale.
    const pos = inst.geometry.attributes.position;
    if (inst.boundingBox === null || (posicaoDaCaixa.get(inst) ?? pos) !== pos) inst.computeBoundingBox();
    if (posicaoDaCaixa.get(inst) !== pos) posicaoDaCaixa.set(inst, pos);
    bb = inst.boundingBox;
  } else {
    const geo = malha.geometry;
    if (geo.boundingBox === null) geo.computeBoundingBox();
    bb = geo.boundingBox;
  }
  if (!bb || bb.isEmpty()) return false;
  _caixaMalha.copy(bb).applyMatrix4(malha.matrixWorld);
  return true;
}

/** Quanto (u) o ponto que lê a sombra pode sair do lugar: o `normalBias` e uma sobra. */
function folgaDoBias(sol: THREE.DirectionalLight): number {
  return Math.abs(sol.shadow.normalBias) + 0.05;
}

/** A folga (texels) do filtro em volta da região lida: o PCF (`FOLGA_CAIXA_TEXELS` ou o raio da sombra + 2) e 1 do encaixe. */
function folgaDoFiltro(sol: THREE.DirectionalLight): number {
  return Math.max(FOLGA_CAIXA_TEXELS, Math.ceil(sol.shadow.radius) + 2) + 1;
}

/**
 * L5: soma o topo de quem projeta ao `corte.topo`, com a conta do
 * `conferirCena` do cache: a esfera (deixada em `_esfera` pelo `alcanca`),
 * apertada pela caixa de mundo + 2 u quando ela subiria o máximo; fora do
 * corte (`a` = −1), a esfera da geometria ou infinito.
 */
function somarTopo(corte: Corte, o: THREE.Object3D, a: -1 | 0 | 1): void {
  if (a === -1) {
    const t = topoForaDoCorte(o);
    if (t > corte.topo) corte.topo = t;
    return;
  }
  let topo = _esfera.center.y + _esfera.radius;
  if (!(topo > corte.topo)) return;
  if (caixaDaMalha(o as THREE.Mesh)) topo = Math.min(topo, _caixaMalha.max.y + 2);
  if (topo > corte.topo) corte.topo = topo;
}

/** Os dinâmicos de um ramo: a variante de profundidade e, com `corte`, fora do passe estático. */
function separarDinamico(raiz: THREE.Object3D, corte: Corte | null): void {
  raiz.traverseVisible((o) => {
    if (!projeta(o)) return;
    if ((o as THREE.Mesh).isMesh) vestirProfundidade(o as THREE.Mesh);
    if (corte) {
      o.castShadow = false;
      corte.desligados.push(o);
    }
  });
}

/** Quem pode projetar sombra, com o que só muda quando algo entra ou sai do ramo dele. */
interface Projetor {
  readonly o: THREE.Object3D;
  /** Raiz de um ramo dinâmico: entra uma vez, e quem está debaixo dela não entra. */
  readonly dinamico: boolean;
  /** O bloco (`userData.blocoSombra` do chunk). */
  bloco: string | undefined;
  /** O ancestral mais perto que também pode projetar (`null`: nenhum). */
  pai: Projetor | null;
}
const projetores = new WeakMap<THREE.Object3D, Projetor>();
/**
 * DS27: a lista guardada por ramo da cena (`percurso_cena`). `blocoSombra` e
 * `sombraDinamica` se leem quando o ramo se refaz: quem os marca, marca ANTES de pôr na cena.
 */
const tipoProjetor = novoTipo((o): Projetor | null => {
  const x = o as THREE.Mesh & { isLine?: boolean; isPoints?: boolean };
  const dinamico = ehDinamico(o);
  if (!dinamico && x.isMesh !== true && x.isLine !== true && x.isPoints !== true) return null;
  let pai: Projetor | null = null, bloco = o.userData.blocoSombra as string | undefined;
  for (let p = o.parent; p !== null; p = p.parent) {
    if (ehDinamico(p)) return null;
    pai ??= projetores.get(p) ?? null;
    bloco ??= p.userData.blocoSombra as string | undefined;
  }
  let r = projetores.get(o);
  if (r === undefined) projetores.set(o, (r = { o, dinamico, bloco, pai }));
  r.bloco = bloco;
  r.pai = pai;
  return r;
});

/** DS52: só as raízes dinâmicas, que o remendo de todo quadro procura sem passar pelos outros. */
const tipoDinamico = novoTipo((o): Projetor | null => (ehDinamico(o) ? tipoProjetor.de(o) : null));

/**
 * DO1: quem projeta sombra neste passe. Conferir, cortar, enfileirar e assinar
 * usam esta lista: a cena não muda dentro do passe (só o `castShadow`, que o
 * corte liga e desliga).
 */
const lista: Projetor[] = [];
/** A cena do passe cuja `lista` ainda não se fez (`null`: feita, ou fora de um passe). */
let cenaPorListar: THREE.Object3D | null = null;
/** A visibilidade e o `castShadow` se leem a cada passe: mudam sem nada entrar nem sair da cena. */
function porNaLista(r: Projetor): void {
  if (r.o.visible && (r.dinamico || r.o.castShadow)) lista.push(r);
}
/** DS52: a `lista` se faz na primeira volta por ela no passe. O quadro que só remenda não a pede, e nenhuma fica de um passe para outro. */
function encherLista(): void {
  if (cenaPorListar === null) return;
  const cena = cenaPorListar;
  cenaPorListar = null;
  percorrerTipo(cena, tipoProjetor, porNaLista);
}

/** A volta do corte pela `lista` deste passe. Sem `corte.dinamicos`, os ramos dinâmicos vão com os outros. */
function marcarLista(corte: Corte, comprimento: number, cortar: boolean): void {
  encherLista();
  for (const { o, dinamico, bloco } of lista) {
    if (dinamico) marcarForaDaTela(o, corte, comprimento, cortar, bloco);
    else marcarUm(o, corte, comprimento, cortar, bloco);
  }
}

/**
 * Uma volta por um ramo antes do passe: a variante de profundidade de cada malha
 * que projeta sombra e, com `cortar`, o corte do que não alcança a tela.
 */
function marcarForaDaTela(no: THREE.Object3D, corte: Corte, comprimento: number, cortar: boolean, bloco: string | undefined): void {
  if (!no.visible) return;
  if (corte.dinamicos !== null && ehDinamico(no)) {
    corte.dinamicos.push(no);
    separarDinamico(no, corte);
    return;
  }
  const b = (no.userData.blocoSombra as string | undefined) ?? bloco;
  marcarUm(no, corte, comprimento, cortar, b);
  const filhos = no.children;
  for (let i = 0; i < filhos.length; i++) marcarForaDaTela(filhos[i], corte, comprimento, cortar, b);
}

function marcarUm(no: THREE.Object3D, corte: Corte, comprimento: number, cortar: boolean, b: string | undefined): void {
  const malha = no as THREE.Mesh;
  if (malha.isMesh && malha.castShadow) {
    vestirProfundidade(malha);
    if (b !== undefined && corte.blocos !== null) corte.blocos.candidata(malha, b);
    // DS19: não grava texel nenhum, então também não conta no topo nem na assinatura.
    if (corte.luz !== null && !podeFazerSombra(malha, corte.luz)) {
      malha.castShadow = false;
      corte.desligados.push(malha);
      return;
    }
  }
  if (cortar && malha.isMesh && malha.castShadow) {
    const a = corte.porRetangulo ? cortavel(malha) : alcanca(malha, _frustum, _dir, corte.yChao, comprimento, corte.folga);
    if (corte.medirTopo) somarTopo(corte, malha, a);
    if (a === 0) {
      malha.castShadow = false;
      corte.desligados.push(malha);
    } else if (a === 1 && corte.mantidos !== null) corte.mantidos.push(malha);
  } else if (corte.medirTopo && projeta(no)) somarTopo(corte, no, -1);
  if (corte.assinatura !== null && projeta(no)) corte.assinatura.malha(malha);
}

/** O que o envoltório precisa saber de fora (o `Pipeline`). */
export interface OpcoesSombraTela {
  /**
   * Algum passe lê o mapa por fora da luz neste quadro (os feixes)?
   * Sem leitor, sol ou sombra em intensidade 0 dispensam o passe (L1.9).
   */
  leitorDoMapa?: () => boolean;
  /** Tempo de GPU por passe; `null` não mede. */
  cronometro?: () => CronometroGpu | null;
}

/**
 * Pode o passe de sombra ser pulado neste quadro sem mudar nenhum pixel? Com
 * o sol em 0 a luz direta é `0 × sombra`; com a sombra em 0 o three faz
 * `mix(1, s, 0) = 1`. O mapa precisa já existir (num boot à noite ainda não
 * existe: os materiais o amarram na primeira compilação).
 */
export function sombraDispensavel(
  intensidadeLuz: number,
  intensidadeSombra: number,
  mapaExiste: boolean,
  leitor: boolean,
): boolean {
  return mapaExiste && !leitor && (intensidadeLuz === 0 || intensidadeSombra === 0);
}

/** `gl.COLOR_ATTACHMENT0`: a cor do alvo da sombra, descartada ao sair dele. */
const COR_DO_ALVO = [0x8ce0];

/**
 * Cria (no formato do passe: D16, sem cor) e limpa o mapa do `mapSize` atual
 * do sol, sem desenhar a cena. Só com a sombra ligada (`ligarSombraSoDaTela`);
 * devolve se há mapa (com `sombraD16` desligada o three faz o dele no passe).
 */
export let alocarMapaDaSombra: (sol: THREE.DirectionalLight) => boolean = () => false;

/**
 * Envolve o `shadowMap.render` do renderer: o three o chama DEPOIS de atualizar
 * as matrizes da cena e da câmera, então o corte usa a pose do próprio quadro.
 * Só age com uma luz direcional com sombra (o sol/lua do jogo); outro caso
 * passa direto.
 */
export function ligarSombraSoDaTela(renderer: THREE.WebGLRenderer, opcoes: OpcoesSombraTela = {}): void {
  /** O passe do three (outro objeto depois que o contexto volta: `envolverPasseDeSombra`). */
  let original: THREE.WebGLShadowMap['render'];
  const corte: Corte = {
    desligados: [], yChao: Number.NaN, blocos: null, folga: 0, medirTopo: false, topo: -Infinity, mantidos: null,
    assinatura: null, dinamicos: null, porRetangulo: false, luz: null, contorno: null,
  };
  const gl = renderer.getContext() as WebGL2RenderingContext;
  // L1.10: a cor do mapa de sombra nunca é lida (luz e feixes leem o
  // `depthTexture`). O de 16 bits não tem cor (`sombra_alvo`); no do three
  // (`sombraD16` desligada), o descarte ao sair do alvo avisa a GPU de
  // ladrilhos (Adreno) que não precisa gravá-la na memória.
  let sombraEmCurso: THREE.LightShadow | null = null;
  const trocarAlvo = renderer.setRenderTarget.bind(renderer);
  renderer.setRenderTarget = (alvo, face, nivel): void => {
    const s = sombraEmCurso;
    if (s !== null && s.map !== null && alvo !== s.map && renderer.getRenderTarget() === s.map) {
      gl.invalidateFramebuffer(gl.FRAMEBUFFER, COR_DO_ALVO);
    }
    trocarAlvo(alvo, face, nivel);
  };

  /** O cronômetro do trecho aberto (`null`: não mede). */
  let medindo: CronometroGpu | null = null;
  /** Abre o trecho do passe de sombra: tempo de GPU e cor desligada. Todo `abrirPasse` termina no `fecharPasse`, num `finally`. */
  const abrirPasse = (sol: THREE.DirectionalLight): void => {
    const c = opcoes.cronometro?.() ?? null;
    medindo = c !== null && c.medindo ? c : null;
    medindo?.trocar('sombra');
    aplicarFragmentoVazio(OTIM.sombraFragmentoVazio);
    // O clear do mapa continua limpando a cor, se houver (nada a carregar da memória).
    renderer.state.buffers.color.setMask(true);
    sombraEmCurso = sol.shadow;
  };
  const fecharPasse = (): void => {
    sombraEmCurso = null;
    // C13: os materiais de profundidade desligam a máscara de cor; o próximo
    // clear (o fundo da cena) precisa dela ligada.
    renderer.state.buffers.color.setMask(true);
    medindo?.trocar('cena');
    medindo = null;
  };
  /** Os atributos que os programas de um material de profundidade leem (a união, se há mais de um). */
  const ativosDe = (mat: THREE.Material): string[] | null => ativosDoMaterial(renderer, mat);
  const _trocadas: THREE.Mesh[] = [];
  const _originais: THREE.BufferGeometry[] = [];
  /** DS19: as malhas que desenham só parte das instâncias neste passe, e quantas elas têm. */
  const _cortadas: THREE.InstancedMesh[] = [];
  const _contagens: number[] = [];
  let simples = 0;
  /** Põe em `o` a geometria do passe; falso se nada dele alcança o contorno ou se a folha dele caiu toda. */
  const trocarGemea = (o: THREE.Object3D): boolean => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || !m.castShadow || (m as THREE.SkinnedMesh).isSkinnedMesh) return true;
    const parte = corte.contorno === null ? null : cortarPorDentro(m, corte.contorno);
    if (parte !== null) {
      _trocadas.push(m);
      _originais.push(m.geometry);
      m.geometry = parte.geo;
      return parte.n > 0;
    }
    if (!m.customDepthMaterial) return true;
    const s = geometriaDaSombraSimples(m.geometry);
    const base = s ?? m.geometry;
    const ativos = OTIM.sombraIndexada ? ativosDe(m.customDepthMaterial) : null;
    const gemea = ativos === null ? null : gemeaDeSombra(base, ativos);
    const comFolha = gemea === null || tirarFolhaCaida(gemea, m, m.customDepthMaterial);
    let g = gemea ?? s;
    const inst = m as THREE.InstancedMesh;
    const c = corte.contorno !== null && inst.isInstancedMesh ? cortarInstancias(inst, g ?? m.geometry, corte.contorno) : null;
    if (c !== null) {
      g = c.geo;
      _cortadas.push(inst);
      _contagens.push(inst.count);
      inst.count = c.n;
    }
    if (g === null) return true;
    if (s !== null) simples++;
    _trocadas.push(m);
    _originais.push(m.geometry);
    m.geometry = g;
    return comFolha && (c === null || c.n > 0);
  };
  /** Alguém debaixo de `o` projeta sombra? (quem não desenha nada só entra na fila por eles) */
  const temProjetor = (o: THREE.Object3D): boolean => o.children.some((f) => projeta(f) || temProjetor(f));
  /**
   * DO1: o passe recebe quem projeta numa lista só, em ordem de material de
   * profundidade. Na ordem da cena (chunk a chunk) quase toda chamada trocava
   * de material; o mapa guarda a menor profundidade e não depende da ordem.
   */
  const _fila: THREE.Object3D[] = [];
  const cenaDaFila = { visible: true, layers: new THREE.Layers(), isMesh: false, children: _fila } as unknown as THREE.Scene;
  const materialNoPasse = (o: THREE.Object3D): number => {
    const m = o as THREE.Mesh, mat = m.customDepthMaterial ?? m.material;
    return Array.isArray(mat) ? -1 : mat.id;
  };
  const enfileirar = (o: THREE.Object3D, dentro: boolean): void => {
    if (!o.visible) return;
    const desenha = trocarGemea(o);
    // O three desce nos filhos de quem está na lista: o ramo entra uma vez, pela raiz.
    const entra = !dentro && projeta(o) && (desenha || temProjetor(o));
    if (entra) _fila.push(o);
    const filhos = o.children;
    for (let i = 0; i < filhos.length; i++) enfileirar(filhos[i], dentro || entra);
  };
  /**
   * O desenho do three com as gêmeas. Lote 6 (`OTIM.sombraIndexada`): cada
   * malha que vai ao passe com material de profundidade já compilado desenha a
   * gêmea indexada da geometria dela (`sombra_indexada`); depois a original volta.
   * AC15 (fixa desde o RT2): a copa T3 desenha antes a forma simplificada
   * (`copa_sombra_simples`), e a gêmea indexada sai dela.
   */
  const originalComGemeas = (luzes: THREE.Light[], cena: THREE.Scene, camera: THREE.Camera): void => {
    simples = 0;
    _fila.length = 0;
    // DS38: `_ex`, `_ey` e `_pLuz` ainda são os da vista que fez o contorno.
    levarContornoAoVertice(corte.contorno, _ex, _ey, _pLuz);
    // Dentro do `try` desde a primeira troca: um erro no meio não deixa malha com a contagem cortada.
    try {
      for (const { o, dinamico, pai } of lista) {
        let p = pai;
        while (p !== null && !p.o.castShadow) p = p.pai;
        if (dinamico) enfileirar(o, p !== null);
        else if (o.castShadow) {
          const desenha = trocarGemea(o);
          if (p === null && (desenha || temProjetor(o))) _fila.push(o);
        }
      }
      // Os blocos só ficam visíveis agora, depois da volta pela cena.
      if (corte.blocos?.grupo) enfileirar(corte.blocos.grupo, false);
      _fila.sort((a, b) => materialNoPasse(a) - materialNoPasse(b));
      cenaDaFila.layers.mask = cena.layers.mask;
      estadoSombraSimples.trocadas = simples;
      estadoSombraIndexada.trocadas = _trocadas.length;
      original(luzes, cenaDaFila, camera);
    } finally {
      _fila.length = 0;
      for (let i = 0; i < _trocadas.length; i++) _trocadas[i].geometry = _originais[i];
      _trocadas.length = 0;
      _originais.length = 0;
      for (let i = 0; i < _cortadas.length; i++) _cortadas[i].count = _contagens[i];
      _cortadas.length = 0;
      _contagens.length = 0;
    }
  };

  /** Copia o retângulo `de` para o array fixo `para`. */
  const copiarRet = (para: Ret, de: readonly number[]): Ret => {
    para[0] = de[0]; para[1] = de[1]; para[2] = de[2]; para[3] = de[3];
    return para;
  };
  const _tesEstado: Ret = [0, 0, 0, 0];
  let limparDoRenderer: THREE.WebGLRenderer['clear'] = renderer.clear;
  /** O clear do mapa inteiro com a tesoura ligada (no lugar do `renderer.clear` durante o desenho). */
  const limparSemTesoura = (cor?: boolean, prof?: boolean, est?: boolean): void => {
    renderer.state.setScissorTest(false);
    limparDoRenderer.call(renderer, cor, prof, est);
    renderer.state.setScissorTest(true);
  };

  /**
   * L5: o passe desenha só no retângulo `tesoura` do mapa (`null`: o mapa
   * inteiro). O clear de entrada do three continua no mapa inteiro (fora do
   * retângulo fica "longe" = aceso, nunca um resto velho).
   */
  const desenhar = (
    luzes: THREE.Light[], cena: THREE.Scene, camera: THREE.Camera, sol: THREE.DirectionalLight,
    tesoura: readonly number[] | null = null,
  ): void => {
    const alvo = sol.shadow.map;
    if (tesoura === null || alvo === null) {
      abrirPasse(sol);
      try {
        originalComGemeas(luzes, cena, camera);
      } finally {
        fecharPasse();
      }
      return;
    }
    abrirPasse(sol);
    limparDoRenderer = renderer.clear;
    renderer.clear = limparSemTesoura;
    alvo.scissor.set(tesoura[0], tesoura[1], tesoura[2], tesoura[3]);
    alvo.scissorTest = true;
    try {
      originalComGemeas(luzes, cena, camera);
    } finally {
      renderer.clear = limparDoRenderer;
      alvo.scissorTest = false;
      alvo.scissor.set(0, 0, alvo.width, alvo.height);
      fecharPasse();
    }
    estadoCacheSombra.tesoura = copiarRet(_tesEstado, tesoura);
  };

  /**
   * L5b (`OTIM.corteNaTesoura`): tira do passe as malhas de `mantidos` cuja
   * esfera de mundo (+ `FOLGA_ESFERA_TESOURA`), vista pela base da luz que o
   * `tesouraDaVista` acabou de montar, fica inteira fora do retângulo
   * `tesoura`: nenhum fragmento delas passaria da tesoura. Usa `_pLuz`/`_ex`/
   * `_ey` daquela chamada. Com `corte.contorno`, sai também a que fica inteira
   * fora dele. Devolve quantas saíram.
   */
  const cortarPelaTesoura = (sol: THREE.DirectionalLight, tesoura: readonly number[], mantidos: THREE.Mesh[]): number => {
    const alvo = sol.shadow.map;
    if (alvo === null) return 0;
    const p = sol.shadow.camera.projectionMatrix.elements;
    const sx = (Math.abs(p[0]) * alvo.width) / 2, sy = (Math.abs(p[5]) * alvo.height) / 2;
    const x0 = tesoura[0], x1 = tesoura[0] + tesoura[2], y0 = tesoura[1], y1 = tesoura[1] + tesoura[3];
    let n = 0;
    for (const malha of mantidos) {
      if (!esferaDeMundo(malha)) continue;
      const cx = _esfera.center.x - _pLuz.x, cy = _esfera.center.y - _pLuz.y, cz = _esfera.center.z - _pLuz.z;
      const tx = ((p[0] * (cx * _ex.x + cy * _ex.y + cz * _ex.z) + p[12] + 1) / 2) * alvo.width;
      const ty = ((p[5] * (cx * _ey.x + cy * _ey.y + cz * _ey.z) + p[13] + 1) / 2) * alvo.height;
      const r = _esfera.radius + FOLGA_ESFERA_TESOURA;
      if (tx + r * sx < x0 || tx - r * sx > x1 || ty + r * sy < y0 || ty - r * sy > y1
        || (corte.contorno !== null && foraDoContorno(corte.contorno, _esfera.center, r))) {
        malha.castShadow = false;
        corte.desligados.push(malha);
        n++;
      }
    }
    return n;
  };

  /**
   * A base da câmera da sombra de agora em `_ex`/`_ey`/`_ez` e `_pLuz` (a do
   * `lookAt`, sem o encaixe: ≤ meio texel), com o alvo em `_pAlvo`. Falso com
   * a luz no eixo do `up`.
   */
  const baseDaLuz = (sol: THREE.DirectionalLight): boolean => {
    _pLuz.setFromMatrixPosition(sol.matrixWorld);
    _pAlvo.setFromMatrixPosition(sol.target.matrixWorld);
    _ez.subVectors(_pLuz, _pAlvo).normalize();
    _ex.crossVectors(sol.shadow.camera.up, _ez);
    if (_ex.lengthSq() < 1e-12) return false;
    _ex.normalize();
    _ey.crossVectors(_ez, _ex);
    return true;
  };
  /** AC2: a mesma base, a da câmera que desenhou o mapa guardado. */
  const baseDoMapaGuardado = (): void => {
    const m = cache.camMundo.elements;
    _ex.set(m[0], m[1], m[2]);
    _ey.set(m[4], m[5], m[6]);
    _ez.set(m[8], m[9], m[10]);
    _pLuz.set(m[12], m[13], m[14]);
  };

  /** DS42: a caixa da sombra pode sair do foco? Só presa à grade (o encaixe é quem a anda) e com o mapa preso ao mundo. */
  const caixaAnda = (sol: THREE.DirectionalLight): boolean => OTIM.encaixeTexel && presaAoMundo() && sol.shadow.camera.parent === null;
  const folgaDaBorda = (escala: number, lado: number): number => Math.ceil((FOLGA_BORDA_U * Math.abs(escala) * lado) / 2);
  const _lido: Ret = [0, 0, 0, 0];
  const _tes: [number, number, number, number] = [0, 0, 0, 0];
  const _vertsTes: number[] = [];
  const _extremos: number[] = [0, 0, 0, 0];
  /**
   * Lote 12: a folga (u) entre a região lida (`_extremos`, com as margens) e a
   * borda da caixa, descontado o filtro (`folga` texels), e a faixa de altura
   * dela em volta do foco. Só mede: o registro e a captura leem.
   */
  const medirFolgaCaixa = (
    p: ArrayLike<number>, largura: number, altura: number, folga: number, yBaixo: number, yAlto: number,
  ): void => {
    const ax = Math.abs(p[0]), ay = Math.abs(p[5]);
    const fx = Math.min(1 - _extremos[1], _extremos[0] + 1) / ax - (2 * folga) / (ax * largura);
    const fy = Math.min(1 - _extremos[3], _extremos[2] + 1) / ay - (2 * folga) / (ay * altura);
    const f = Math.min(fx, fy);
    const e = estadoCacheSombra;
    e.folgaCaixa = f;
    if (f < e.folgaCaixaMin) e.folgaCaixaMin = f;
    e.faixaY[0] = yBaixo;
    e.faixaY[1] = yAlto;
    if (yBaixo < e.faixaYMax[0]) e.faixaYMax[0] = yBaixo;
    if (yAlto > e.faixaYMax[1]) e.faixaYMax[1] = yAlto;
  };
  /**
   * L5 (`OTIM.tesouraSombra`): o retângulo do mapa que pode ser lido neste
   * quadro, em `_tes` — os vértices da caixa da vista entre o chão visto
   * (`yBaixo`) e o topo de quem projeta + MARGEM (`yAlto`), a mesma caixa que
   * o cache usa para saber se a vista cabe na região dele, com a folga do
   * filtro (PCF: `FOLGA_CAIXA_TEXELS` ou o raio da sombra + 2), do
   * `normalBias`, de 1 texel do encaixe e de `folgaU` unidades. Acima do topo
   * nada faz sombra (o sol vem de cima) e fora do retângulo o mapa fica
   * limpo (aceso): o mesmo resultado. `null`: o mapa inteiro.
   */
  const tesouraDaVista = (
    camera: THREE.Camera, sol: THREE.DirectionalLight, yBaixo: number, yAlto: number, folgaU: number,
  ): [number, number, number, number] | null => {
    const alvo = sol.shadow.map;
    if (!OTIM.tesouraSombra || alvo === null || !Number.isFinite(yAlto)) return null;
    cantosDaVista(_pv, camera);
    const n = verticesDaVista(_cantos, Number.isFinite(yBaixo) ? yBaixo : -Infinity, yAlto, _vertsTes, emPerspectiva(camera));
    if (n <= 0 || !baseDaLuz(sol)) return null;
    const p = sol.shadow.camera.projectionMatrix.elements;
    const extra = folgaDoBias(sol) + folgaU;
    const folga = folgaDoFiltro(sol);
    const mx = extra * Math.abs(p[0]), my = extra * Math.abs(p[5]);
    if (caixaAnda(sol) && retanguloDosPontos(_vertsTes, n, _pLuz, _ex, _ey, p, alvo.width, alvo.height, mx, my, folga, _lido) !== null) {
      // DS42: a caixa anda até caber o que a vista lê; daqui em diante, `_pLuz` é a dela.
      const k = passosDaSombra(sol.shadow);
      const fixo = sombraGuardada.passo;
      k[0] = fixo !== null ? fixo[0] : passoDaCaixa(_lido[0], _lido[2], alvo.width, folgaDaBorda(p[0], alvo.width));
      k[1] = fixo !== null ? fixo[1] : passoDaCaixa(_lido[1], _lido[3], alvo.height, folgaDaBorda(p[5], alvo.height));
      _pLuz.addScaledVector(_ex, (2 * k[0]) / (p[0] * alvo.width)).addScaledVector(_ey, (2 * k[1]) / (p[5] * alvo.height));
    }
    const t = tesouraDosPontos(_vertsTes, n, _pLuz, _ex, _ey, p, alvo.width, alvo.height, mx, my, folga, _tes, _extremos);
    if (t !== null) medirFolgaCaixa(p, alvo.width, alvo.height, folga, yBaixo - _pAlvo.y, yAlto - _pAlvo.y);
    return t;
  };

  /**
   * DS19 (`OTIM.contornoSombra`): o contorno do que a vista lê, com `folga` u a
   * mais, dos vértices e da base da luz que o `tesouraDaVista` acabou de usar,
   * fechado pelos lados da vista que a luz atravessa para fora.
   */
  const contornoDaVista = (sol: THREE.DirectionalLight, folga: number, saida: Contorno): Contorno | null => {
    const alvo = sol.shadow.map!, p = sol.shadow.camera.projectionMatrix.elements, bias = folgaDoBias(sol), t = 2 * folgaDoFiltro(sol);
    const lidoX = bias + t / Math.abs(p[0] * alvo.width), lidoY = bias + t / Math.abs(p[5] * alvo.height);
    if (!contornoDosPontos(_vertsTes, _vertsTes.length / 3, _ex, _ey, lidoX, lidoY, folga, saida)) return null;
    fecharDepoisDaVista(saida, _frustum.planes.slice(0, 4), corte.yChao, _dir, _ex, _ey, lidoX, lidoY, folga);
    return saida;
  };
  const _contornoDoQuadro = novoContorno();

  // --- L3.5: cache do mapa estático + remendo dos dinâmicos -----------------
  /** Um mapa guardado: em que pose, região e hora ele foi desenhado. */
  const novoRegistro = () => ({
    valido: false,
    /** Por que o cache caiu (o próximo passe redesenha com este motivo). */
    motivo: 'inicio',
    alvo: null as THREE.RenderTarget | null,
    luz: null as THREE.DirectionalLight | null,
    /** Pose da luz e do alvo no redesenho (antes do encaixe, que a refaz igual). */
    posLuz: new THREE.Vector3(),
    posAlvo: new THREE.Vector3(),
    /** DS42: os texels que a caixa andou no redesenho. */
    passo: [0, 0] as [number, number],
    dir: new THREE.Vector3(),
    /** A região do cache: a vista do redesenho (o corte usou raio + MARGEM + folga). */
    frustum: new THREE.Frustum(),
    yChao: Number.NaN,
    comprimento: 0,
    matriz: new THREE.Matrix4(),
    vista: new THREE.Matrix4(),
    parametros: [] as number[],
    assinatura: new Assinatura(),
    /** Onde os dinâmicos estão desenhados no mapa (a reserva guarda o estático dali), e quantos destes valem. */
    remendos: [] as Remendo[],
    nRemendos: 0,
    reserva: null as THREE.WebGLRenderTarget | null,
    /** L5: o retângulo desenhado no redesenho (`null`: o mapa inteiro); a vista tem de caber nele. */
    tesoura: null as [number, number, number, number] | null,
    /** AC2: o mapa está preso ao mundo (a região é `regiao`, não a vista do redesenho). */
    mundo: false,
    /** AC2: a região desenhada (texels, `[x0, y0, x1, y1]`): a vista levada à pose do mapa tem de caber nela. */
    regiao: [0, 0, 0, 0] as Ret,
    /** DS19: o contorno que o redesenho usou (`null`: a região inteira vale). A vista tem de caber nele. */
    contorno: null as Contorno | null,
    /** AC2: a câmera da sombra no redesenho (a base: colunas x, y, z e a posição). */
    camMundo: new THREE.Matrix4(),
    /** Mistura: quando nasceu (ms), e até que altura a região dele cobre o que a vista lê. */
    nasceu: -Infinity,
    yAlto: Number.NaN,
    /** Mistura: o chão visto já passava do fundo do mapa quando ele nasceu, e refazê-lo não ajuda. */
    fundoDemais: false,
    /** Os arrays fixos (os campos apontam para eles ou são `null`). */
    tesFixa: [0, 0, 0, 0] as Ret,
    contornoFixo: novoContorno(),
  });
  /** O mapa que os materiais leem pelo three (`shadow.map`); na mistura, o novo. */
  let cache = novoRegistro();
  /** Mistura: o mapa de antes (`valido`: ainda pesa). Troca de lugar com o `cache` a cada mapa que nasce. */
  let antes = novoRegistro();
  /** AC2: as faixas a desenhar neste quadro (4 números cada) e a região que elas completam. */
  const _faixas: number[] = [];
  const _cobre: Ret = [0, 0, 0, 0];
  const _rMundo: Ret = [0, 0, 0, 0];
  const _nMundo: Ret = [0, 0, 0, 0];
  const _mapaAgora: Ret = [0, 0, 0, 0];
  /** Do último `planoDoMundo`: a vista é maior que o mapa, mesmo com ele no foco de agora; e quanto (u) do que ele cobriria falta no guardado. */
  let vistaMaior = false, faltaNoMapa = 0;
  const _parametros: number[] = [];
  const _dinamicos: THREE.Object3D[] = [];
  /** L5b: as malhas que o corte deixou no passe sem cache (o corte pelo retângulo as confere). */
  const _mantidos: THREE.Mesh[] = [];
  const _caixaDin = new THREE.Box3();
  const _regiaoEstado: Ret = [0, 0, 0, 0];
  const _caixaDeUm = new THREE.Box3(), _deUm: THREE.Object3D[] = [];
  const _ret: [number, number, number, number] = [0, 0, 0, 0];
  /** Os pedaços dos dinâmicos no mapa deste passe, e o lado da reserva que os guarda. */
  const _remendos: Remendo[] = [];
  let ladoDosRemendos = RESERVA;
  const _verts: number[] = [];
  const _q = new THREE.Vector3();
  const _ex = new THREE.Vector3();
  const _ey = new THREE.Vector3();
  const _ez = new THREE.Vector3();
  const _pLuz = new THREE.Vector3();
  const _pAlvo = new THREE.Vector3();
  sombraGuardada.estado = (deAntes = false) => {
    if (deAntes) {
      const novo = cache;
      cache = antes;
      try {
        return sombraGuardada.estado();
      } finally {
        cache = novo;
      }
    }
    const alvo = cache.alvo;
    if (!cache.valido || alvo === null) return null;
    const t = cache.tesoura;
    const regiao: [number, number, number, number] = cache.mundo
      ? [cache.regiao[0], cache.regiao[1], cache.regiao[2], cache.regiao[3]]
      : t !== null ? [t[0], t[1], t[0] + t[2], t[1] + t[3]] : [0, 0, alvo.width, alvo.height];
    return { mapa: alvo, luz: cache.posLuz.clone(), alvo: cache.posAlvo.clone(), passo: [cache.passo[0], cache.passo[1]], regiao, ...contornoEmTexels(alvo) };
  };
  /** O contorno do mapa guardado em texels dele: `a·u + b·v + c` por lado e, por lado da vista, também a profundidade. */
  const contornoEmTexels = (alvo: THREE.RenderTarget): { contorno: number[] | null; depois: number[] } => {
    if (!cache.mundo || cache.contorno === null) return { contorno: null, depois: [] };
    baseDoMapaGuardado();
    const p = cache.luz!.shadow.camera.projectionMatrix.elements, contorno: number[] = [], depois: number[] = [];
    for (let i = 0; i < cache.contorno.planos.length; i += 4) {
      _q.fromArray(cache.contorno.planos, i);
      const x = _q.dot(_ex) / p[0], y = _q.dot(_ey) / p[5];
      const u = (2 * x) / alvo.width, v = (2 * y) / alvo.height, d = _q.dot(_pLuz) + cache.contorno.planos[i + 3] - x * (1 + p[12]) - y * (1 + p[13]);
      if (i < LADOS * 4) contorno.push(u, v, d);
      else {
        const z = _q.dot(_ez) / p[10];
        depois.push(u, v, 2 * z, d - z * (1 + p[14]));
      }
    }
    return { contorno, depois };
  };
  const conf = {
    dinamicos: _dinamicos,
    /** Maior topo de quem projeta (a região lida vai até ele + MARGEM). */
    topoTodos: -Infinity,
    /** Maior altura de quem está no mapa sobre o chão onde a sombra dele cai (o atraso do sol). */
    hMapa: -Infinity,
    /** Chão mais baixo que a vista enxerga e as caixas de chão (para `hMapa`). */
    yRef: Number.NaN,
    chao: null as ArrayLike<number> | null,
    grade: null as GradeDoChao | null,
  };
  // Cena de mentira para o passe dos dinâmicos: o three só lê visível, camadas e filhos.
  const cenaDinamica = { visible: true, layers: new THREE.Layers(), isMesh: false, children: _dinamicos } as unknown as THREE.Scene;

  const soltarCache = (motivo: string): void => {
    cache.valido = false;
    cache.motivo = motivo;
    cache.nRemendos = 0;
    cache.mundo = false;
    estadoCacheSombra.mundo = false;
  };
  /** Nenhum dos dois mapas serve mais. */
  const soltarOsDois = (motivo: string): void => {
    soltarCache(motivo);
    antes.valido = false;
  };

  /** O que, se mudar, muda o mapa sem passar pela cena: projeção, tamanho, encaixe, camadas, tipo. */
  const parametrosDaSombra = (sol: THREE.DirectionalLight, camera: THREE.Camera, saida: number[]): void => {
    saida.length = 0;
    const cam = sol.shadow.camera;
    const p = cam.projectionMatrix.elements;
    for (let i = 0; i < 16; i++) saida.push(p[i]);
    const m = sol.shadow.map;
    saida.push(
      m?.width ?? -1, m?.height ?? -1, m?.depthTexture?.type ?? -1, OTIM.encaixeTexel ? 1 : 0,
      presaAoMundo() ? 1 : 0,
      cam.up.x, cam.up.y, cam.up.z, cam.layers.mask, camera.layers.mask, renderer.shadowMap.type,
      renderer.state.buffers.depth.getReversed() ? 1 : 0,
    );
  };

  /** Os dois mapas: presos ao mundo, em 16 bits (o par é feito aqui) e com a leitura deles nos materiais. */
  const podeMisturar = (sol: THREE.DirectionalLight): boolean =>
    OTIM.sombraMisturada && presaAoMundo() && LE_OS_DOIS_MAPAS && sol.shadow.map!.depthTexture!.type === THREE.UnsignedShortType;

  /** O mapa e a câmera dão cache? (alvo 2D com profundidade, a câmera do jogo, sem acelerador.) */
  const podeCachear = (sol: THREE.DirectionalLight, camera: THREE.Camera): boolean => {
    const m = sol.shadow.map;
    return (
      m !== null &&
      m.depthTexture !== null &&
      !(m as unknown as { isWebGLCubeRenderTarget?: boolean }).isWebGLCubeRenderTarget &&
      m.samples === 0 &&
      renderer.shadowMap.type !== THREE.VSMShadowMap &&
      Number.isFinite(pxPorUnidade(camera, 1, 1)) &&
      typeof renderer.initRenderTarget === 'function' &&
      !sombraSempreRefeita()
    );
  };

  /**
   * A volta do remendo pela cena: a mesma ordem e a mesma conta do corte do
   * redesenho (`alcanca` na região do cache), escrevendo na assinatura quem vai
   * ao mapa; junta os dinâmicos e os topos. Com `soAssinar`, sem topos nem alturas.
   */
  const conferirCena = (soAssinar = false): void => {
    encherLista();
    for (const { o: no, dinamico } of lista) {
      if (dinamico) {
        _dinamicos.push(no);
        separarDinamico(no, null);
        continue;
      }
      const malha = no as THREE.Mesh;
      if (malha.isMesh) vestirProfundidade(malha);
      // DS19: com a luz do redesenho, a mesma conta de quem entrou no mapa.
      if (malha.isMesh && !podeFazerSombra(malha, cache.dir)) continue;
      const a = naRegiao(malha);
      if (soAssinar) {
        if (a !== 0) cache.assinatura.malha(malha);
        continue;
      }
      let topo = a === -1 ? topoForaDoCorte(no) : _esfera.center.y + _esfera.radius;
      // A esfera de um chão largo fica muito acima dele: a caixa aperta o topo
      // (a região lida e a altura do atraso), só quando ela pode mudar algo.
      const comCaixa = a !== -1 && (a === 1 || topo > conf.topoTodos) && caixaDaMalha(malha);
      if (comCaixa) topo = Math.min(topo, _caixaMalha.max.y + 2);
      if (topo > conf.topoTodos) conf.topoTodos = topo;
      if (a === 0) continue;
      cache.assinatura.malha(malha);
      let h = comCaixa ? alturaSobreOChao(_caixaMalha, topo, cache.dir, conf.yRef, conf.chao) : topo - conf.yRef;
      // DO1: a caixa do chunk na encosta mede a encosta inteira; só quem passaria do maior de agora é medido por pedaço.
      if (comCaixa && conf.grade !== null && h > conf.hMapa) h = alturaDaMalha(malha, conf.grade, cache.dir, h);
      if (!(h <= conf.hMapa)) conf.hMapa = h;
    }
  };

  /** C4: algum objeto avisado pelos produtores cai na região do cache? */
  const produtorNaRegiao = (): boolean => {
    let achou = false;
    for (const o of pedidosSombra.objetos) {
      o.traverse((x) => {
        if (achou || !projeta(x) || ehDinamico(x)) return;
        if ((x as THREE.Mesh).isMesh && !podeFazerSombra(x as THREE.Mesh, cache.dir)) return;
        if (naRegiao(x as THREE.Mesh) !== 0) achou = true;
      });
      if (achou) return true;
    }
    return false;
  };

  /**
   * A vista de agora fica dentro da região do cache? Os vértices do pedaço
   * que pode ler a sombra (a caixa da vista entre o chão visto e o topo de
   * quem projeta + MARGEM) ficam a até `FOLGA_CACHE` dentro dos planos do
   * redesenho e, com folga do filtro, dentro da caixa do mapa do cache E da
   * caixa que o mapa teria agora (a borda do mapa fica onde ficaria).
   */
  const vistaNaRegiao = (camera: THREE.Camera, sol: THREE.DirectionalLight, yBaixo: number, yAlto: number): boolean => {
    if (!Number.isFinite(yAlto)) return false;
    cantosDaVista(_pv, camera);
    const n = verticesDaVista(_cantos, Number.isFinite(yBaixo) ? yBaixo : -Infinity, yAlto, _verts, emPerspectiva(camera));
    if (n <= 0) return false;
    const p = sol.shadow.camera.projectionMatrix.elements;
    const larg = sol.shadow.map?.width ?? sol.shadow.mapSize.x;
    const alt = sol.shadow.map?.height ?? sol.shadow.mapSize.y;
    const extra = folgaDoBias(sol);
    const mx = (2 * FOLGA_CAIXA_TEXELS) / larg + extra * Math.abs(p[0]);
    const my = (2 * FOLGA_CAIXA_TEXELS) / alt + extra * Math.abs(p[5]);
    if (!baseDaLuz(sol)) return false;
    const fora = (x: number, y: number, z: number): boolean => {
      const nx = p[0] * x + p[12], ny = p[5] * y + p[13], nz = p[10] * z + p[14];
      return !(Math.abs(nx) <= 1 - mx && Math.abs(ny) <= 1 - my && nz > -1 + 1e-3 && nz < 1 - 1e-3);
    };
    const planos = cache.frustum.planes;
    const fT = folgaDoFiltro(sol);
    const fx = extra * Math.abs(p[0]) * larg / 2 + fT, fy = extra * Math.abs(p[5]) * alt / 2 + fT;
    for (let i = 0; i < n; i++) {
      _q.set(_verts[i * 3], _verts[i * 3 + 1], _verts[i * 3 + 2]);
      for (let k = 0; k < 5; k++) if (planos[k].distanceToPoint(_q) < -FOLGA_CACHE + 1e-6) return false;
      const x = _q.x - _pLuz.x, y = _q.y - _pLuz.y, z = _q.z - _pLuz.z;
      if (fora(x * _ex.x + y * _ex.y + z * _ex.z, x * _ey.x + y * _ey.y + z * _ey.z, x * _ez.x + y * _ez.y + z * _ez.z)) return false;
      _q.applyMatrix4(cache.vista);
      if (fora(_q.x, _q.y, _q.z)) return false;
      // L5: e dentro do retângulo que o redesenho desenhou, com a mesma folga.
      const t = cache.tesoura;
      if (t !== null) {
        const tx = ((p[0] * _q.x + p[12] + 1) / 2) * larg, ty = ((p[5] * _q.y + p[13] + 1) / 2) * alt;
        if (tx - fx < t[0] || tx + fx > t[0] + t[2] || ty - fy < t[1] || ty + fy > t[1] + t[3]) return false;
      }
    }
    return true;
  };

  /**
   * Os pedaços dos dinâmicos no mapa do cache (em `_remendos`), um por raiz: o lobo que corre para longe da árvore que tomba não
   * estica o dela. `false`: não servem. Deixa em `_caixaDin` a caixa de todos.
   */
  const acharRemendos = (sol: THREE.DirectionalLight): boolean => {
    const alvo = sol.shadow.map!;
    _caixaDin.makeEmpty();
    _remendos.length = 0;
    for (const o of _dinamicos) {
      _deUm[0] = o;
      if (!caixaDosDinamicos(_deUm, _caixaDeUm)) return false;
      if (_caixaDeUm.isEmpty()) continue;
      _caixaDin.union(_caixaDeUm);
      const r = remendoDe(sol, alvo);
      if (r === null) return false;
      _remendos.push([r[0], r[1], r[2], r[3], 0, 0]);
    }
    ladoDosRemendos = repartirReserva(_remendos);
    return ladoDosRemendos > 0;
  };
  const remendoDe = (sol: THREE.DirectionalLight, alvo: THREE.RenderTarget): Ret | null =>
    retanguloNoMapa(_caixaDeUm, cache.vista, sol.shadow.camera.projectionMatrix, alvo.width, alvo.height, FOLGA_RETANGULO, _ret, cache.contorno !== null ? cache.regiao : undefined);

  /** Por que redesenhar o mapa neste quadro (`''`: o remendo basta). Junta os dinâmicos. */
  const motivoParaRedesenhar = (sol: THREE.DirectionalLight, camera: THREE.Camera): string => {
    _dinamicos.length = 0;
    _faixas.length = 0;
    if (pedidosSombra.tudo !== '') return pedidosSombra.tudo;
    if (!cache.valido) return cache.motivo;
    if (sol.shadow.map !== cache.alvo) return 'mapa';
    if (sol !== cache.luz) return 'luz';
    // A pose da câmera da sombra segue o foco (com ou sem o encaixe do L3.4,
    // que não deixa o mapa servir com o foco andando): o foco andou, o mapa é
    // outro. Comparação exata: 1e-4 u de foco já muda a profundidade gravada ao
    // longo da luz e algum px da tela (medido). A mola da câmera assenta no
    // mesmo float alguns segundos depois do animal parar. O giro do sol fica
    // com a tolerância do atraso, abaixo.
    _pAlvo.setFromMatrixPosition(sol.target.matrixWorld);
    // AC2: preso ao mundo, o mapa não segue o foco (a região desenhada confere a vista, abaixo).
    if (!cache.mundo && !_pAlvo.equals(cache.posAlvo)) return 'pose';
    parametrosDaSombra(sol, camera, _parametros);
    if (_parametros.length !== cache.parametros.length) return 'parametros';
    for (let i = 0; i < _parametros.length; i++) if (_parametros[i] !== cache.parametros[i]) return 'parametros';
    if (vigiadosMudaram()) return 'uniforme';
    // O sol baixo já sai antes, em `semCache` ('solBaixo').
    if (pedidosSombra.objetos.length !== 0 && produtorNaRegiao()) return 'produtor';
    // O rastro do redesenho parou no chão dele: a vista não pode descer abaixo.
    if (!cache.mundo && Number.isFinite(cache.yChao) && !(corte.yChao >= cache.yChao)) return 'chao';
    // DS33: na altura da última conferência a sombra já passou do atraso: o redesenho viria no fim desta também, e a
    // região dele se confere de novo depois do desenho. Altura velha só erra no custo (`semCache`); a sonda mede.
    if (!sondando && estadoCacheSombra.hSol > 0) {
      if (andarDaSombra(cache.dir, _dir, estadoCacheSombra.hSol) * pxDaCena(camera) > ATRASO_MAX_PX) return 'sol';
    }
    conf.topoTodos = -Infinity;
    conf.hMapa = -Infinity;
    // P1: o chão mais baixo visto (o atraso do sol mede a sombra caindo até ele).
    conf.yRef = Number.isFinite(corte.yChao) ? corte.yChao : chaoMaisBaixo();
    conf.chao = fonteChao?.()?.caixas ?? null;
    conf.grade = fonteChao?.()?.grade ?? null;
    comecarAlturas();
    cache.assinatura.comecar();
    conferirCena();
    if (cache.assinatura.terminar()) return 'cena';
    let topoDin = -Infinity;
    if (_dinamicos.length !== 0) {
      if (!acharRemendos(sol)) return 'dinamico';
      topoDin = _caixaDin.max.y;
    }
    // P1: quanto a sombra mais alta do mapa andaria sobre o chão onde cai, em
    // px do buffer da cena.
    let hDin = topoDin - conf.yRef;
    if (conf.grade !== null && hDin > conf.hMapa) hDin = Math.min(hDin, quedaDaCaixa(conf.grade, _caixaDin, cache.dir));
    const h = Math.max(conf.hMapa, hDin);
    if (Number.isNaN(h)) return 'sol';
    const pxU = pxDaCena(camera);
    estadoCacheSombra.hSol = h;
    estadoCacheSombra.pxPorU = pxU;
    const atraso = h > 0 ? andarDaSombra(cache.dir, _dir, h) * pxU : 0;
    if (!(atraso <= ATRASO_MAX_PX)) return 'sol';
    const yAlto = Math.max(conf.topoTodos, topoDin) + MARGEM;
    if (cache.mundo) {
      const m = planoDoMundo(camera, sol, corte.yChao, yAlto);
      if (m !== '') return m;
    } else if (!vistaNaRegiao(camera, sol, corte.yChao, yAlto)) return 'vista';
    estadoCacheSombra.atrasoPx = atraso;
    return '';
  };
  let cenaAtual: THREE.Object3D | null = null;

  /** Px do buffer da cena por unidade de mundo (`pxPorUnidade`). */
  const pxDaCena = (camera: THREE.Camera): number => {
    const alvoCena = renderer.getRenderTarget();
    const w = alvoCena ? alvoCena.width : gl.drawingBufferWidth;
    const ht = alvoCena ? alvoCena.height : gl.drawingBufferHeight;
    return pxPorUnidade(camera, w, ht);
  };

  /**
   * O cache não seguraria o próximo quadro: o foco andou desde o quadro
   * anterior ('pose': a câmera da sombra é outra), um uniforme vigiado andou
   * ('uniforme'), o sol está baixo ('solBaixo') ou o passo do sol de UM
   * quadro, na altura da última conferência, já passa do atraso tolerado
   * ('sol'). Então o caminho de antes, sem a volta da conferência, a cópia e o
   * passe à parte do lobo. Redesenhar é sempre seguro (o mapa sai como o de
   * antes); a altura velha só erra no custo, e a cada `SONDA_SOL` quadros o
   * cache confere de novo. `''`: tenta o cache.
   */
  const solAnterior = new THREE.Vector3();
  const alvoAnterior = new THREE.Vector3(Number.NaN, 0, 0);
  let rapidosSeguidos = 0;
  /** DS19: quanto a sombra andou (px) no último quadro em que o sol andou; 0 enquanto ele não andou. Com ele congelado (etapas da GPU) fica o último: a sombra medida é a do jogo. */
  let passoDoSol = 0;
  /** Quadros de sonda que ainda vão ao cache: o redesenho e a conferência que mede a altura de novo. */
  let sonda = 0;
  /** Este quadro é de sonda: o cache confere a cena mesmo com o sol pedindo o redesenho. */
  let sondando = false;
  /** Chamado em todo passe com o corte, com ou sem cache. */
  const semCache = (camera: THREE.Camera, sol: THREE.DirectionalLight): string => {
    let motivo = '';
    _pAlvo.setFromMatrixPosition(sol.target.matrixWorld);
    if (!_pAlvo.equals(alvoAnterior) && !presaAoMundo()) motivo = 'pose';
    alvoAnterior.copy(_pAlvo);
    if (vigiadosAndaram() && motivo === '') motivo = 'uniforme';
    if (-_dir.y < SOL_BAIXO && motivo === '') motivo = 'solBaixo';
    let rapido = false;
    if (solAnterior.lengthSq() > 0 && estadoCacheSombra.hSol > 0) {
      const passo = andarDaSombra(solAnterior, _dir, estadoCacheSombra.hSol) * pxDaCena(camera);
      estadoCacheSombra.passoSolPx = passo;
      if (passo > 0) passoDoSol = passo;
      rapido = passo > ATRASO_MAX_PX;
    }
    solAnterior.copy(_dir);
    sondando = sonda > 0;
    if (sondando) {
      sonda--;
      rapido = false;
    } else if (rapido && ++rapidosSeguidos >= SONDA_SOL) {
      rapidosSeguidos = 0;
      sonda = 1;
      rapido = false;
    }
    if (!rapido) rapidosSeguidos = 0;
    if (motivo === '' && rapido) motivo = 'sol';
    return motivo;
  };

  /** Cópia de profundidade de um retângulo entre dois alvos (sem tesoura). */
  const copiar = (
    de: THREE.RenderTarget, para: THREE.RenderTarget,
    x: number, y: number, w: number, h: number, dx: number, dy: number,
  ): void => {
    const props = renderer.properties;
    const fbDe = (props.get(de) as { __webglFramebuffer?: WebGLFramebuffer }).__webglFramebuffer ?? null;
    const fbPara = (props.get(para) as { __webglFramebuffer?: WebGLFramebuffer }).__webglFramebuffer ?? null;
    if (fbDe === null || fbPara === null) throw new Error('sombra: alvo sem framebuffer');
    renderer.state.setScissorTest(false);
    renderer.state.bindFramebuffer(gl.READ_FRAMEBUFFER, fbDe);
    renderer.state.bindFramebuffer(gl.DRAW_FRAMEBUFFER, fbPara);
    gl.blitFramebuffer(x, y, x + w, y + h, dx, dy, dx + w, dy + h, gl.DEPTH_BUFFER_BIT, gl.NEAREST);
    // O READ volta a null, como o three faz depois de cada uso dele: o
    // `bindFramebuffer(FRAMEBUFFER, x)` do three troca o READ de verdade sem
    // anotar, e um registro de READ parado em `fbDe` faria a próxima cópia
    // pular o bind e ler do alvo que estiver ligado (o da cena).
    renderer.state.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
    estadoCacheSombra.copiados += w * h;
  };

  /** A reserva de profundidade do remendo, no formato do mapa (a cópia exige o mesmo). `lado`: o que vai entrar nela pede ao menos este (texels). */
  const reservaPara = (alvo: THREE.RenderTarget, lado = 0): THREE.WebGLRenderTarget => {
    const dt = alvo.depthTexture!;
    const r = cache.reserva;
    if (r && r.width >= lado && r.depthTexture!.type === dt.type && r.depthTexture!.format === dt.format) return r;
    r?.dispose();
    const l = Math.max(lado, RESERVA), prof = new THREE.DepthTexture(l, l, dt.type);
    prof.format = dt.format;
    const nova = new THREE.WebGLRenderTarget(l, l, { depthTexture: prof });
    tirarCorDoAlvo(renderer, nova);
    cache.reserva = nova;
    return nova;
  };

  /** O three limpa ao entrar no alvo: no remendo ele fica; só a cor, se houver (o mapa do three), é descartada. */
  const soDescartarCor = (): void => {
    gl.invalidateFramebuffer(gl.FRAMEBUFFER, COR_DO_ALVO);
  };

  /** O estático volta ao mapa, em todo pedaço onde há dinâmico. */
  const devolverEstatico = (alvo: THREE.RenderTarget): void => {
    for (let i = 0; i < cache.nRemendos; i++) {
      const [x, y, w, h, rx, ry] = cache.remendos[i];
      copiar(reservaPara(alvo), alvo, rx, ry, w, h, x, y);
    }
    cache.nRemendos = 0;
  };

  /**
   * Os dinâmicos no mapa, na pose do cache: guarda na reserva o estático dos
   * pedaços deles (`_remendos`) e os desenha só ali (tesoura, sem limpar; a cor, se
   * houver, é descartada ao entrar, nada a carregar). Sem eles (`cabem` falso, só no
   * redesenho): o mapa inteiro, sem limpar, e o próximo quadro redesenha.
   */
  const desenharDinamicos = (luzes: THREE.Light[], camera: THREE.Camera, sol: THREE.DirectionalLight, cabem: boolean): void => {
    const alvo = sol.shadow.map!;
    // Nenhum cai no que o mapa desenhou.
    if (cabem && !_remendos.length) return;
    cenaDinamica.layers.mask = cenaAtual!.layers.mask;
    // O contorno no vértice é o do último mapa inteiro, que pode não ser este.
    levarContornoAoVertice(null, _ex, _ey, _pLuz);
    if (cabem) {
      let x0 = Infinity, y0 = Infinity, x1 = 0, y1 = 0;
      const reserva = reservaPara(alvo, ladoDosRemendos);
      for (const [x, y, w, h, rx, ry] of _remendos) {
        copiar(alvo, reserva, x, y, w, h, rx, ry);
        x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x + w); y1 = Math.max(y1, y + h);
      }
      _ret[0] = x0; _ret[1] = y0; _ret[2] = x1 - x0; _ret[3] = y1 - y0;
      // A tesoura junta os pedaços: cada um só pinta o dele.
      alvo.scissor.set(x0, y0, x1 - x0, y1 - y0);
      alvo.scissorTest = true;
    }
    const limpar = renderer.clear;
    renderer.clear = soDescartarCor;
    try {
      naPoseDoCache(sol, () => original(luzes, cenaDinamica, camera));
    } finally {
      renderer.clear = limpar;
      alvo.scissorTest = false;
      alvo.scissor.set(0, 0, alvo.width, alvo.height);
    }
    if (cabem) {
      for (const [i, r] of _remendos.entries()) cache.remendos[i] = r;
      cache.nRemendos = _remendos.length;
      copiarRet(estadoCacheSombra.retangulo, _ret);
    } else soltarCache('dinamico');
  };

  /** Redesenho: o estático inteiro, cortado pela região do cache, e os dinâmicos por cima. */
  const redesenhar = (
    motivo: string, luzes: THREE.Light[], cena: THREE.Scene, camera: THREE.Camera,
    sol: THREE.DirectionalLight, comprimento: number, blocos: BlocosDaSombra | null, misturar: boolean,
  ): void => {
    contarMotivo(motivo);
    estadoCacheSombra.redesenhos++;
    estadoCacheSombra.ultimo = 'redesenho';
    estadoCacheSombra.seguidos = 0;
    estadoCacheSombra.atrasoPx = 0;
    // C1: o corte deste redesenho vale para os quadros seguintes: raio + MARGEM + folga.
    // AC2: preso ao mundo, sem o corte da vista (a vista vai andar): só o
    // retângulo da região, que a assinatura confere depois do desenho.
    const mundo = presaAoMundo();
    // O topo dos dinâmicos se mede antes do corte: ele os tira do passe, e fora dele não teriam caixa.
    juntarDinamicos();
    const topoDin = caixaDosDinamicos(_dinamicos, _caixaDin) && !_caixaDin.isEmpty() ? _caixaDin.max.y : -Infinity;
    _dinamicos.length = 0;
    corte.folga = FOLGA_CACHE;
    corte.porRetangulo = mundo;
    corte.assinatura = mundo ? null : cache.assinatura;
    corte.dinamicos = _dinamicos;
    cache.assinatura.comecar();
    soltarCache(motivo);
    corte.blocos = blocos;
    blocos?.comecar();
    corte.medirTopo = OTIM.tesouraSombra;
    corte.topo = -Infinity;
    corte.mantidos = corte.medirTopo && OTIM.corteNaTesoura ? _mantidos : null;
    _mantidos.length = 0;
    marcarLista(corte, comprimento, true);
    cache.assinatura.terminar();
    // L5: o retângulo vale para os quadros do cache: a folga da região dele.
    // Os dinâmicos (o lobo) entram depois, no mesmo mapa: o topo conta com eles.
    if (corte.medirTopo) corte.topo = Math.max(corte.topo, topoDin);
    let tesoura = corte.medirTopo ? tesouraDaVista(camera, sol, corte.yChao, corte.topo + MARGEM, mundo ? 0 : FOLGA_CACHE) : null;
    // DS19: com o sol pedindo outro redesenho logo, só o que a vista lê; sem pressa, o retângulo, que cresce por faixas.
    // A vista que acabou de sair do contorno (a câmera gira ou corre) também leva o retângulo: sairia de novo em poucos quadros.
    // Na mistura o seguinte vem logo de qualquer jeito: sempre o contorno, com o dobro da folga enquanto a vista o deixa no meio do caminho.
    const logo = misturar || (passoDoSol * QUADROS_DO_SOL >= ATRASO_MAX_PX && motivo !== 'contorno');
    const folga = !misturar ? FOLGA_CONTORNO_U : saiuDaVista ? 2 * FOLGA_MISTURA_U : FOLGA_MISTURA_U;
    cache.yAlto = corte.topo + MARGEM;
    corte.contorno = OTIM.contornoSombra && mundo && tesoura !== null && logo ? contornoDaVista(sol, folga, cache.contornoFixo) : null;
    if (mundo && tesoura !== null) tesoura = alargarTesoura(sol, tesoura, corte.contorno === null ? FOLGA_MUNDO_U : folga);
    // L5b: o corte pelo retângulo. A assinatura já anotou essas malhas (o
    // remendo confere a cena sem o retângulo): só sai do mapa o que não pinta
    // nada dentro dele, e a vista do remendo não sai dele (`vistaNaRegiao`).
    ultimoCorteSombra.pelaTesoura = tesoura !== null && corte.mantidos !== null ? cortarPelaTesoura(sol, tesoura, _mantidos) : 0;
    ultimoCorteSombra.yChao = corte.yChao;
    ultimoCorteSombra.desligados = corte.desligados.length;
    corte.medirTopo = false;
    corte.mantidos = null;
    _mantidos.length = 0;
    estadoCacheSombra.tesoura = null;
    cache.contorno = corte.contorno;
    try {
      blocos?.ativar(corte.desligados, corte.contorno !== null);
      desenhar(luzes, cena, camera, sol, tesoura);
    } finally {
      for (const o of corte.desligados) o.castShadow = true;
      corte.desligados.length = 0;
      corte.contorno = null;
      corte.blocos = null;
      corte.folga = 0;
      corte.assinatura = null;
      corte.dinamicos = null;
      corte.porRetangulo = false;
      blocos?.terminar();
    }
    cache.valido = true;
    cache.motivo = '';
    cache.alvo = sol.shadow.map;
    cache.luz = sol;
    cache.posLuz.setFromMatrixPosition(sol.matrixWorld);
    cache.posAlvo.setFromMatrixPosition(sol.target.matrixWorld);
    const andou = passosDaSombra(sol.shadow);
    cache.passo[0] = andou[0]; cache.passo[1] = andou[1];
    cache.dir.copy(_dir);
    for (let i = 0; i < 6; i++) cache.frustum.planes[i].copy(_frustum.planes[i]);
    cache.yChao = corte.yChao;
    cache.comprimento = comprimento;
    cache.matriz.copy(sol.shadow.matrix);
    cache.vista.copy(sol.shadow.camera.matrixWorldInverse);
    cache.tesoura = tesoura === null ? null : copiarRet(cache.tesFixa, tesoura);
    parametrosDaSombra(sol, camera, cache.parametros);
    guardarVigiados();
    cache.mundo = mundo;
    estadoCacheSombra.mundo = mundo;
    if (mundo) {
      const alvo = sol.shadow.map!;
      const g = cache.regiao;
      if (tesoura === null) {
        g[0] = 0; g[1] = 0; g[2] = alvo.width; g[3] = alvo.height;
      } else {
        g[0] = tesoura[0]; g[1] = tesoura[1]; g[2] = tesoura[0] + tesoura[2]; g[3] = tesoura[1] + tesoura[3];
      }
      estadoCacheSombra.regiao = copiarRet(_regiaoEstado, g);
      cache.camMundo.copy(sol.shadow.camera.matrixWorld);
      assinarRegiao();
    }
    estadoCacheSombra.dinamicos = _dinamicos.length;
    if (_dinamicos.length !== 0) {
      abrirPasse(sol);
      try {
        desenharDinamicos(luzes, camera, sol, acharRemendos(sol));
      } finally {
        fecharPasse();
      }
      sol.shadow.matrix.copy(cache.matriz);
    }
  };

  /**
   * AC2: a malha cai na região desenhada (o mesmo teste da esfera que o corte
   * pelo retângulo usa, na pose do mapa)? −1: fora do corte (vai sempre); 0:
   * não; 1: sim. Deixa `_esfera`. Fora do modo preso ao mundo, a região é a
   * vista do redesenho (`alcanca`).
   */
  const naRegiao = (malha: THREE.Mesh): -1 | 0 | 1 => {
    if (!cache.mundo) return alcanca(malha, cache.frustum, cache.dir, cache.yChao, cache.comprimento, FOLGA_CACHE);
    if (cortavel(malha) === -1) return -1;
    const alvo = cache.alvo;
    const luz = cache.luz;
    if (alvo === null || luz === null) return 1;
    const p = luz.shadow.camera.projectionMatrix.elements;
    const v = cache.vista.elements;
    const cx = _esfera.center.x, cy = _esfera.center.y, cz = _esfera.center.z;
    const lx = v[0] * cx + v[4] * cy + v[8] * cz + v[12];
    const ly = v[1] * cx + v[5] * cy + v[9] * cz + v[13];
    const tx = ((p[0] * lx + p[12] + 1) / 2) * alvo.width;
    const ty = ((p[5] * ly + p[13] + 1) / 2) * alvo.height;
    const r = _esfera.radius + FOLGA_ESFERA_TESOURA;
    if (cache.contorno !== null && foraDoContorno(cache.contorno, _esfera.center, r)) return 0;
    const rx = (r * Math.abs(p[0]) * alvo.width) / 2, ry = (r * Math.abs(p[5]) * alvo.height) / 2;
    const g = cache.regiao;
    return tx + rx < g[0] || tx - rx > g[2] || ty + ry < g[1] || ty - ry > g[3] ? 0 : 1;
  };

  /**
   * AC2: a vista de agora cabe no mapa preso ao mundo? A região que o passe de
   * antes desenharia (a caixa da vista entre o chão visto e o topo + MARGEM,
   * com a folga do filtro, cortada pelo mapa onde a caixa iria agora) é
   * levada à pose do mapa: tem de caber nele ('borda') e na profundidade dele
   * ('profundidade'). Fora da região desenhada menos meia folga, as faixas que
   * a levam à região + `FOLGA_MUNDO_U` vão para `_faixas` (e a região nova
   * para `_cobre`); faixas demais: 'faixa' (redesenhar sai mais barato).
   * Com o contorno (DS19), a vista tem de caber nele: se não ('contorno'), redesenha.
   */
  const planoDoMundo = (camera: THREE.Camera, sol: THREE.DirectionalLight, yBaixo: number, yAlto: number): string => {
    const alvo = sol.shadow.map;
    if (alvo === null || !Number.isFinite(yAlto)) return 'vista';
    cantosDaVista(_pv, camera);
    const n = verticesDaVista(_cantos, Number.isFinite(yBaixo) ? yBaixo : -Infinity, yAlto, _verts, emPerspectiva(camera));
    if (n <= 0) return 'vista';
    const W = alvo.width, H = alvo.height;
    const p = sol.shadow.camera.projectionMatrix.elements;
    baseDoMapaGuardado();
    for (let i = 0; i < n; i++) {
      const x = _verts[i * 3] - _pLuz.x, y = _verts[i * 3 + 1] - _pLuz.y, z = _verts[i * 3 + 2] - _pLuz.z;
      const nz = p[10] * (x * _ez.x + y * _ez.y + z * _ez.z) + p[14];
      if (!(nz > -1 + 1e-3 && nz < 1 - 1e-3)) return 'profundidade';
    }
    const extra = folgaDoBias(sol);
    if (retanguloDosPontos(_verts, n, _pLuz, _ex, _ey, p, W, H, extra * Math.abs(p[0]), extra * Math.abs(p[5]), folgaDoFiltro(sol), _rMundo) === null) return 'vista';
    // O mapa que o passe de antes usaria (no foco de agora, mais o passo da caixa), em texels do mapa guardado. Pelo foco e não
    // pela luz: ela gira em volta dele e anda ~1 texel por quadro, e a vista maior que o mapa (montanha) acusaria 'borda' parada.
    _q.setFromMatrixPosition(sol.target.matrixWorld).sub(cache.posAlvo);
    let dx = Math.round((_q.dot(_ex) * p[0] * W) / 2) - cache.passo[0], dy = Math.round((_q.dot(_ey) * p[5] * H) / 2) - cache.passo[1];
    if (caixaAnda(sol)) {
      // A caixa que iria a até 2 texels daqui é esta: o encaixe e o arredondamento mudam isso parado, e a folga do filtro os cobre.
      const mesma = (d: number): number => (Math.abs(d) <= 2 ? 0 : d);
      dx += passoDaCaixa(_rMundo[0] - dx, _rMundo[2] - dx, W, folgaDaBorda(p[0], W));
      dy += passoDaCaixa(_rMundo[1] - dy, _rMundo[3] - dy, H, folgaDaBorda(p[5], H));
      dx = mesma(dx);
      dy = mesma(dy);
    }
    _mapaAgora[0] = dx;
    _mapaAgora[1] = dy;
    _mapaAgora[2] = dx + W;
    _mapaAgora[3] = dy + H;
    vistaMaior = !contido(_rMundo, _mapaAgora);
    if (intersecao(_rMundo, _mapaAgora, _rMundo) === null) return 'vista';
    if (_rMundo[0] < 0 || _rMundo[1] < 0 || _rMundo[2] > W || _rMundo[3] > H) {
      faltaNoMapa = Math.max((2 * Math.max(-_rMundo[0], _rMundo[2] - W)) / Math.abs(p[0] * W), (2 * Math.max(-_rMundo[1], _rMundo[3] - H)) / Math.abs(p[5] * H));
      return 'borda';
    }
    if (cache.contorno !== null) return contido(_rMundo, cache.regiao) && cabeNoContorno(cache.contorno, _verts, n) ? '' : 'contorno';
    const lx = Math.ceil((FOLGA_MUNDO_U * Math.abs(p[0]) * W) / 2), ly = Math.ceil((FOLGA_MUNDO_U * Math.abs(p[5]) * H) / 2);
    alargar(_rMundo, lx >> 1, ly >> 1, W, H, _nMundo);
    if (contido(_nMundo, cache.regiao)) return '';
    alargar(_rMundo, lx, ly, W, H, _nMundo);
    const soma = faixasNovas(cache.regiao, _nMundo, _cobre, _faixas);
    if (soma > FAIXA_MAX_PARTE * area(_nMundo)) {
      _faixas.length = 0;
      return 'faixa';
    }
    return '';
  };

  /** AC2: a tesoura do redesenho (`[x, y, w, h]`) alargada `folga` u e cortada no mapa. */
  const alargarTesoura = (sol: THREE.DirectionalLight, t: [number, number, number, number], folga: number): [number, number, number, number] => {
    const alvo = sol.shadow.map!;
    const p = sol.shadow.camera.projectionMatrix.elements;
    const lx = Math.ceil((folga * Math.abs(p[0]) * alvo.width) / 2), ly = Math.ceil((folga * Math.abs(p[5]) * alvo.height) / 2);
    const x0 = Math.max(0, t[0] - lx), y0 = Math.max(0, t[1] - ly);
    const x1 = Math.min(alvo.width, t[0] + t[2] + lx), y1 = Math.min(alvo.height, t[1] + t[3] + ly);
    t[0] = x0; t[1] = y0; t[2] = x1 - x0; t[3] = y1 - y0;
    return t;
  };

  /** `r` alargado `lx`/`ly` texels e cortado no mapa `W × H`, em `saida`. */
  const alargar = (r: Readonly<Ret>, lx: number, ly: number, W: number, H: number, saida: Ret): Ret => {
    saida[0] = Math.max(0, r[0] - lx);
    saida[1] = Math.max(0, r[1] - ly);
    saida[2] = Math.min(W, r[2] + lx);
    saida[3] = Math.min(H, r[3] + ly);
    return saida;
  };

  /**
   * AC2: escreve na assinatura do cache quem cai na região desenhada (a mesma
   * volta da conferência), sem comparar: depois do redesenho e das faixas.
   * Os dinâmicos e os topos da conferência deste quadro ficam como estavam: a altura de quem
   * chegou agora se mede na conferência do quadro seguinte (DS37).
   */
  const assinarRegiao = (): void => {
    const nd = _dinamicos.length;
    cache.assinatura.comecar();
    conferirCena(true);
    cache.assinatura.terminar();
    _dinamicos.length = nd;
  };

  /** Desenha `f` com a luz e o alvo na pose do cache (o encaixe a refaz igual); a pose de agora volta depois. */
  const naPoseDoCache = (sol: THREE.DirectionalLight, f: () => void): void => {
    const mL = sol.matrixWorld.elements, mA = sol.target.matrixWorld.elements;
    const l0 = mL[12], l1 = mL[13], l2 = mL[14], a0 = mA[12], a1 = mA[13], a2 = mA[14];
    mL[12] = cache.posLuz.x; mL[13] = cache.posLuz.y; mL[14] = cache.posLuz.z;
    mA[12] = cache.posAlvo.x; mA[13] = cache.posAlvo.y; mA[14] = cache.posAlvo.z;
    const k = passosDaSombra(sol.shadow), k0 = k[0], k1 = k[1];
    k[0] = cache.passo[0]; k[1] = cache.passo[1];
    try {
      f();
    } finally {
      k[0] = k0; k[1] = k1;
      mL[12] = l0; mL[13] = l1; mL[14] = l2;
      mA[12] = a0; mA[13] = a1; mA[14] = a2;
    }
  };

  const _tesFaixa: [number, number, number, number] = [0, 0, 0, 0];
  const _dinFaixas: THREE.Object3D[] = [];
  /**
   * AC2: as `_faixas` no mapa guardado, na pose do cache: cada uma limpa e
   * desenha só ali (tesoura), com o corte pelo retângulo dela; os dinâmicos
   * ficam de fora (o remendo os põe depois).
   */
  const desenharFaixas = (luzes: THREE.Light[], cena: THREE.Scene, camera: THREE.Camera, sol: THREE.DirectionalLight): void => {
    const alvo = sol.shadow.map!;
    corte.porRetangulo = true;
    corte.dinamicos = _dinFaixas;
    corte.mantidos = _mantidos;
    corte.medirTopo = false;
    corte.blocos = null;
    corte.assinatura = null;
    _mantidos.length = 0;
    _dinFaixas.length = 0;
    try {
      corte.luz = cache.dir;
      marcarLista(corte, 0, true);
      const base = corte.desligados.length;
      baseDoMapaGuardado();
      naPoseDoCache(sol, () => {
        for (let i = 0; i + 3 < _faixas.length; i += 4) {
          const t = _tesFaixa;
          t[0] = _faixas[i];
          t[1] = _faixas[i + 1];
          t[2] = _faixas[i + 2] - _faixas[i];
          t[3] = _faixas[i + 3] - _faixas[i + 1];
          cortarPelaTesoura(sol, t, _mantidos);
          abrirPasse(sol);
          // A tesoura também corta o clear de entrada do three: só a faixa é limpa.
          alvo.scissor.set(t[0], t[1], t[2], t[3]);
          alvo.scissorTest = true;
          try {
            originalComGemeas(luzes, cena, camera);
          } finally {
            alvo.scissorTest = false;
            alvo.scissor.set(0, 0, alvo.width, alvo.height);
            fecharPasse();
            for (let j = base; j < corte.desligados.length; j++) corte.desligados[j].castShadow = true;
            corte.desligados.length = base;
          }
          estadoCacheSombra.faixas++;
          estadoCacheSombra.texelsFaixas += t[2] * t[3];
        }
      });
    } finally {
      for (const o of corte.desligados) o.castShadow = true;
      corte.desligados.length = 0;
      corte.porRetangulo = false;
      corte.dinamicos = null;
      corte.mantidos = null;
      _mantidos.length = 0;
      _dinFaixas.length = 0;
    }
  };

  /** Remendo: o mapa fica; o lugar velho dos dinâmicos volta ao estático e eles entram no novo. */
  const remendar = (luzes: THREE.Light[], cena: THREE.Scene, camera: THREE.Camera, sol: THREE.DirectionalLight): void => {
    estadoCacheSombra.remendos++;
    estadoCacheSombra.seguidos++;
    estadoCacheSombra.ultimo = 'remendo';
    estadoCacheSombra.dinamicos = _dinamicos.length;
    if (estadoCacheSombra.atrasoPx > estadoCacheSombra.atrasoMaxPx) estadoCacheSombra.atrasoMaxPx = estadoCacheSombra.atrasoPx;
    if (cache.mundo && _faixas.length !== 0) {
      // AC2: o estático volta ao lugar velho do lobo antes das faixas (que limpam e redesenham o delas).
      if (cache.nRemendos !== 0) {
        abrirPasse(sol);
        try {
          devolverEstatico(sol.shadow.map!);
        } finally {
          fecharPasse();
        }
      }
      desenharFaixas(luzes, cena, camera, sol);
      const g = cache.regiao;
      g[0] = _cobre[0]; g[1] = _cobre[1]; g[2] = _cobre[2]; g[3] = _cobre[3];
      estadoCacheSombra.regiao = copiarRet(_regiaoEstado, g);
      assinarRegiao();
      _faixas.length = 0;
    }
    // `_remendos` veio da conferência deste quadro.
    andarDinamicos(luzes, camera, sol);
    // Receptores e feixes leem o mapa com a matriz da pose do cache.
    sol.shadow.matrix.copy(cache.matriz);
  };

  /** O estático volta ao lugar velho dos dinâmicos, e eles entram nos `_remendos`. */
  const andarDinamicos = (luzes: THREE.Light[], camera: THREE.Camera, sol: THREE.DirectionalLight): void => {
    const alvoCena = renderer.getRenderTarget(), face = renderer.getActiveCubeFace(), nivel = renderer.getActiveMipmapLevel();
    abrirPasse(sol);
    try {
      devolverEstatico(sol.shadow.map!);
      if (_dinamicos.length !== 0 && _remendos.length !== 0) desenharDinamicos(luzes, camera, sol, true);
      else trocarAlvo(alvoCena, face, nivel);
    } finally {
      fecharPasse();
    }
  };

  // --- A mistura de dois mapas (`sombra_mistura`) ----------------------------

  /** O mapa deste passe entra de uma vez: nenhum dos dois guardados serve à vista ou à luz de agora. */
  let seco = true;
  /** O que mudou na cena e espera o próximo mapa. */
  let pendente = '';
  /** Quando (ms) se decide o próximo mapa, e se a cena já se conferiu para essa decisão. */
  let decisao = -Infinity, conferida = false;
  let nascidos = 0, porSol = false;
  /** O mapa que nasce, ou o anterior a ele, veio porque a vista saiu do guardado: ela está girando ou correndo. */
  let saiuDaVista = false;
  /** Motivos `seco` em que a luz é a mesma: falta mapa para a vista, ou o corte trocou a árvore de pé pela que tomba. */
  const DA_VISTA = new Set(['contorno', 'borda', 'vista', 'profundidade', 'faixa', 'dinamico', 'corte']);
  const _dirDaTela = new THREE.Vector3(), _dirDeAgora = new THREE.Vector3();
  /** Com o sol pedindo mapa atrás de mapa, um em cada tantos confere a cena e mede de novo a altura da sombra. */
  const MAPAS_POR_MEDIDA = 4;

  /** Os dinâmicos da cena, vestidos, sem passar pelo resto dela. */
  const juntarDinamicos = (): void => {
    _dinamicos.length = 0;
    percorrerTipo(cenaAtual!, tipoDinamico, porNosDinamicos);
  };
  const porNosDinamicos = ({ o }: Projetor): void => {
    if (!o.visible) return;
    _dinamicos.push(o);
    separarDinamico(o, null);
  };

  /** A conferência de um mapa só, com a cena inteira e a altura da sombra. */
  const conferirTudo = (sol: THREE.DirectionalLight, camera: THREE.Camera): string => {
    sondando = true;
    const motivo = motivoParaRedesenhar(sol, camera);
    sondando = false;
    _faixas.length = 0;
    return motivo;
  };

  /**
   * Por que desenhar um mapa agora (`''`: os dois guardados bastam). O que não
   * deixa a vista ler o mapa novo é `seco` e vem na hora; o resto (o sol, a
   * folha caindo, quem mudou na cena, a vista perto da borda) espera o relógio e
   * entra pela mistura. Deixa os dinâmicos e o retângulo deles no mapa novo.
   */
  const motivoNaMistura = (camera: THREE.Camera, sol: THREE.DirectionalLight, agora: number): string => {
    seco = true;
    _dinamicos.length = 0;
    _faixas.length = 0;
    if (pedidosSombra.tudo !== '') return pedidosSombra.tudo;
    if (!cache.valido) return cache.motivo;
    if (sol.shadow.map !== cache.alvo) return 'mapa';
    if (sol !== cache.luz) return 'luz';
    if (!cache.mundo) return 'pose';
    parametrosDaSombra(sol, camera, _parametros);
    if (_parametros.length !== cache.parametros.length) return 'parametros';
    for (let i = 0; i < _parametros.length; i++) if (_parametros[i] !== cache.parametros[i]) return 'parametros';
    if (luzSaltou(cache.dir, _dir)) return 'salto';
    if (pendente === '' && pedidosSombra.objetos.length !== 0 && produtorNaRegiao()) pendente = 'produtor';
    pedidosSombra.objetos.length = 0;
    // A conferência inteira custa quase um mapa: fica no meio do caminho, longe do quadro que desenha, e só vai quando o sol
    // não pediria o mapa sozinho.
    const soOSol = porSol && agora - cache.nasceu < 1.2 * INTERVALO_MISTURA_MS && estadoCacheSombra.hSol > 0 && nascidos % MAPAS_POR_MEDIDA !== 0;
    if (!conferida && pendente === '' && !soOSol && agora >= decisao - INTERVALO_MISTURA_MS / 2) {
      conferida = true;
      pendente = conferirTudo(sol, camera);
      // A borda se confere abaixo, todo quadro.
      if (pendente === 'borda' || (cache.fundoDemais && pendente === 'profundidade')) pendente = '';
    }
    juntarDinamicos();
    if (_dinamicos.length !== 0 && !acharRemendos(sol)) return 'dinamico';
    const topo = _dinamicos.length !== 0 ? Math.max(cache.yAlto, _caixaDin.max.y + MARGEM) : cache.yAlto;
    let fora = planoDoMundo(camera, sol, corte.yChao, topo);
    // Os vértices da vista são os que o `planoDoMundo` acabou de deixar.
    const n = _verts.length / 3;
    // A vista maior que o mapa nunca cabe nele: o foco que andou pouco espera o relógio, e o contorno a confere.
    const ficouPraTras = fora === 'borda' && vistaMaior && faltaNoMapa <= TOLERANCIA_BORDA_U;
    if (ficouPraTras || (fora === 'profundidade' && cache.fundoDemais)) fora = cache.contorno !== null && cabeNoContorno(cache.contorno, _verts, n) ? '' : 'contorno';
    if (fora !== '') return fora;
    if (_faixas.length !== 0) return 'faixa';
    if (antes.valido && antes.contorno !== null && !cabeNoContorno(antes.contorno, _verts, n, -TOLERANCIA_ANTES_U)) {
      const salto = (1 - pesoDoNovo(agora - cache.nasceu)) * andarDaSombra(antes.dir, cache.dir, estadoCacheSombra.hSol) * pxDaCena(camera);
      if (salto > SALTO_MAX_PX) return 'contorno';
      antes.valido = false;
    }
    seco = false;
    if (ficouPraTras && agora - cache.nasceu >= INTERVALO_MISTURA_MS) return 'borda';
    // Perto da borda o mapa nasce assim que a mistura de antes acaba, sem esperar a vista sair e ele entrar de uma vez.
    if (agora - cache.nasceu >= INTERVALO_MISTURA_MS && cache.contorno !== null && !cabeNoContorno(cache.contorno, _verts, n, FOLGA_MISTURA_U / 2)) return 'contorno';
    if (agora < decisao) return '';
    decisao = agora + INTERVALO_MISTURA_MS;
    conferida = false;
    if (pendente !== '') return pendente;
    if (vigiadosMudaram()) return 'uniforme';
    if (andarDaSombra(cache.dir, _dir, estadoCacheSombra.hSol) * pxDaCena(camera) > ATRASO_MAX_PX) return 'sol';
    return '';
  };

  /** O novo passa a ser o de antes, e o par dele vira o alvo do mapa que nasce. */
  const trocarPar = (sol: THREE.DirectionalLight): void => {
    const deAntes = antes;
    antes = cache;
    cache = deAntes;
    sol.shadow.map = parDoMapa(renderer, antes.alvo as THREE.WebGLRenderTarget);
  };

  /**
   * `f` com a luz na direção em que a sombra aparece agora, entre os dois mapas.
   * O mapa que entra de uma vez sem a luz ter saltado nasce assim: com o sol de
   * agora ela saltaria o atraso da mistura num quadro. O seguinte a alcança; se a
   * vista sai de novo antes dele, este anda o que ela ficou parada, e o atraso não cresce.
   */
  const naLuzDaTela = (sol: THREE.DirectionalLight, agora: number, f: () => void): void => {
    const idade = agora - cache.nasceu;
    if (antes.valido) _dirDaTela.copy(antes.dir).lerp(cache.dir, pesoDoNovo(idade)).normalize();
    else _dirDaTela.copy(cache.dir).lerp(_dir, pesoDoNovo(idade / 2)).normalize();
    const m = sol.matrixWorld.elements, a = sol.target.matrixWorld.elements, x = m[12], y = m[13], z = m[14];
    const longe = Math.hypot(x - a[12], y - a[13], z - a[14]);
    _dirDeAgora.copy(_dir);
    _dir.copy(_dirDaTela);
    m[12] = a[12] - _dir.x * longe; m[13] = a[13] - _dir.y * longe; m[14] = a[14] - _dir.z * longe;
    try {
      f();
    } finally {
      _dir.copy(_dirDeAgora);
      m[12] = x; m[13] = y; m[14] = z;
    }
  };

  /** `f` com o mapa de antes no lugar do novo. */
  const noDeAntes = (sol: THREE.DirectionalLight, f: () => void): void => {
    const novo = cache, mapa = sol.shadow.map;
    cache = antes;
    sol.shadow.map = antes.alvo as THREE.WebGLRenderTarget;
    try {
      f();
    } finally {
      cache = novo;
      sol.shadow.map = mapa;
    }
  };

  /** O passe com dois mapas: no máximo um se desenha, e os dinâmicos andam nos que pesam. */
  const passeMisturado = (
    luzes: THREE.Light[], cena: THREE.Scene, camera: THREE.Camera, sol: THREE.DirectionalLight, comprimento: number, blocos: BlocosDaSombra | null,
  ): void => {
    const agora = performance.now();
    const motivo = motivoNaMistura(camera, sol, agora);
    estadoCacheSombra.msConferir = performance.now() - agora;
    pedidosSombra.tudo = '';
    pedidosSombra.objetos.length = 0;
    if (motivo === '') remendar(luzes, cena, camera, sol);
    else {
      const saiu = seco && !luzSaltou(cache.dir, _dir) && DA_VISTA.has(motivo);
      saiuDaVista = saiuDaVista || saiu;
      const desenha = (): void => redesenhar(motivo, luzes, cena, camera, sol, comprimento, blocos, true);
      if (!seco) trocarPar(sol);
      if (saiu) naLuzDaTela(sol, agora, desenha);
      else desenha();
      if (seco) antes.valido = false;
      cache.fundoDemais = cache.valido && cache.mundo && planoDoMundo(camera, sol, corte.yChao, cache.yAlto) === 'profundidade';
      _faixas.length = 0;
      cache.nasceu = agora;
      // O que nasceu com a luz da tela não adia o seguinte, que traz a de agora; a cena ele acabou de ler.
      if (!saiu) decisao = agora + INTERVALO_MISTURA_MS;
      conferida = saiu;
      saiuDaVista = saiu;
      pendente = '';
      nascidos++;
      porSol = motivo === 'sol';
      if (seco) estadoCacheSombra.secos++;
    }
    const peso = 1 - pesoDoNovo(agora - cache.nasceu);
    if (peso <= 0) antes.valido = false;
    if (antes.valido) {
      noDeAntes(sol, () => {
        if (_dinamicos.length !== 0 && !acharRemendos(sol)) soltarCache('dinamico');
        else andarDinamicos(luzes, camera, sol);
      });
      // A matriz e a câmera da sombra ficam na pose do novo, como sem a mistura.
      sol.shadow.matrix.copy(cache.matriz);
      sol.shadow.camera.matrixWorld.copy(cache.camMundo);
      sol.shadow.camera.matrixWorldInverse.copy(cache.vista);
      estadoCacheSombra.mundo = cache.mundo;
    }
    porMistura(antes.valido ? { mapa: antes.alvo!.depthTexture!, matriz: antes.matriz } : null, cache.matriz, peso);
  };

  /**
   * Lote 12 (`OTIM.sombraD16`): o three faz o mapa do PCF com profundidade
   * `UnsignedIntType` (24 bits, 32 na memória) e reaproveita um mapa que já
   * exista. Aqui o mapa nasce igual ao dele (mesmo alvo, formato, filtro e
   * comparação), só que em `UnsignedShortType` (DEPTH_COMPONENT16): metade da
   * banda e da memória da profundidade, e sem a cor, que ninguém lê
   * (`sombra_alvo`). Com a chave desligada, um mapa de 16 bits é solto e o
   * three faz o dele, com cor.
   */
  const prepararMapa = (sol: THREE.DirectionalLight): void => {
    if (renderer.shadowMap.type !== THREE.PCFShadowMap) return;
    const sombra = sol.shadow;
    const tipo = OTIM.sombraD16 ? THREE.UnsignedShortType : THREE.UnsignedIntType;
    const atual = sombra.map;
    if (atual !== null) {
      if (atual.depthTexture === null || atual.depthTexture.type === tipo) {
        // Todo quadro: na volta do contexto o three monta o framebuffer de novo, com a cor.
        if (OTIM.sombraD16 && atual.depthTexture !== null) tirarCorDoAlvo(renderer, atual as THREE.WebGLRenderTarget);
        return;
      }
      atual.depthTexture.dispose();
      atual.dispose();
      sombra.map = null;
    }
    if (!OTIM.sombraD16) return;
    const teto = renderer.capabilities?.maxTextureSize ?? Infinity;
    const w = Math.min(sombra.mapSize.x, teto), h = Math.min(sombra.mapSize.y, teto);
    sombra.map = novoMapaDaSombra(w, h, sol.name + '.shadowMap', renderer.state.buffers.depth.getReversed());
    tirarCorDoAlvo(renderer, sombra.map as THREE.WebGLRenderTarget);
    if (OTIM.sombraMisturada) parDoMapa(renderer, sombra.map as THREE.WebGLRenderTarget);
    sombra.camera.updateProjectionMatrix();
  };

  // B (2026-12-16): o mapa da outra faixa de zoom nasce e é tocado no boot,
  // atrás da tela de carregamento (`caixa_sombra` o guarda na troca): limpar
  // faz o driver alocar agora, não na primeira pinça.
  alocarMapaDaSombra = (sol: THREE.DirectionalLight): boolean => {
    prepararMapa(sol);
    const alvo = sol.shadow.map;
    if (alvo === null) return false;
    limparAlvo(renderer, alvo as THREE.WebGLRenderTarget);
    return true;
  };

  const passe = (luzes: THREE.Light[], cena: THREE.Scene, camera: THREE.Camera): void => {
    const mapa = renderer.shadowMap;
    // Lote 6: o passe de sombra (corte, cache, blocos) vê as geometrias originais, não as gêmeas da tela.
    restaurarGemeasDaTela();
    const sol = luzes.length === 1 ? (luzes[0] as THREE.DirectionalLight) : null;
    if (!mapa.enabled || !sol || !sol.isDirectionalLight || !sol.castShadow || (!mapa.autoUpdate && !mapa.needsUpdate)) {
      original(luzes, cena, camera);
      return;
    }
    // L1.9: noite sem lua ou céu fechado, e os feixes sem ler o mapa — o mapa
    // antigo fica, multiplicado por zero.
    const leitor = opcoes.leitorDoMapa ? opcoes.leitorDoMapa() : true;
    if (sombraDispensavel(sol.intensity, sol.shadow.intensity, sol.shadow.map !== null, leitor)) {
      // C12: o mapa fica velho; quando a luz volta, ele é redesenhado.
      soltarOsDois('noite');
      porMistura(null, sol.shadow.matrix, 0);
      estadoCacheSombra.ultimo = 'pulo';
      pedidosSombra.tudo = '';
      pedidosSombra.objetos.length = 0;
      return;
    }
    // Lote 12: o mapa em 16 bits (chave `sombraD16`), feito antes do three.
    prepararMapa(sol);
    cenaPorListar = cena;
    // L3.4: a câmera da sombra presa à grade de texels (chave `encaixeTexel`).
    encaixarSombraNoTexel(sol.shadow);
    // DS42: a caixa no foco, até a tesoura deste passe dizer para onde ela anda.
    passosDaSombra(sol.shadow).fill(0);
    let cortar = corteLigado;
    let comprimento = 0;
    if (cortar) {
      _pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      _frustum.setFromProjectionMatrix(_pv, camera.coordinateSystem, (camera as { reversedDepth?: boolean }).reversedDepth);
      _dir.setFromMatrixPosition(sol.matrixWorld);
      _alvo.setFromMatrixPosition(sol.target.matrixWorld);
      _dir.subVectors(_alvo, _dir);
      if (_dir.lengthSq() < 1e-12) cortar = false;
      else {
        _dir.normalize();
        // A sombra não vai além do fundo da câmera da sombra.
        const cam = sol.shadow.camera;
        comprimento = Math.max(0, cam.far - cam.near);
      }
    }
    // L3.1: o rastro só até o chão que a vista enxerga (sol rasante: inteiro).
    corte.luz = cortar ? _dir : null;
    corte.yChao = cortar && -_dir.y > DIR_Y_RASANTE ? chaoDaVista(_pv, camera) : Number.NaN;
    // L3.3: os blocos de sombra da flora (chave desligada: os originais, como antes).
    const blocos = OTIM.blocosSombra ? blocosDaSombra : null;
    // L3.5: o mapa estático guardado e o remendo dos dinâmicos.
    const cachear = OTIM.cacheSombra && cortar && podeCachear(sol, camera);
    const misturar = cachear && podeMisturar(sol);
    if (!misturar) {
      antes.valido = false;
      porMistura(null, sol.shadow.matrix, 0);
    }
    const anda = cortar && !misturar ? semCache(camera, sol) : '';
    const previsto = cachear ? anda : '';
    if (previsto !== '') estadoCacheSombra.rapidos++;
    if (cachear && previsto === '') {
      estadoCacheSombra.quadros++;
      cenaAtual = cena;
      estadoCacheSombra.copiados = 0;
      try {
        if (misturar) passeMisturado(luzes, cena, camera, sol, comprimento, blocos);
        else {
          const t0 = performance.now();
          const motivo = motivoParaRedesenhar(sol, camera);
          estadoCacheSombra.msConferir = performance.now() - t0;
          pedidosSombra.tudo = '';
          pedidosSombra.objetos.length = 0;
          if (motivo === '') remendar(luzes, cena, camera, sol);
          else redesenhar(motivo, luzes, cena, camera, sol, comprimento, blocos, false);
        }
      } catch (e) {
        soltarOsDois('erro');
        porMistura(null, sol.shadow.matrix, 0);
        throw e;
      } finally {
        cenaAtual = null;
      }
      return;
    }
    // O caminho de antes: o mapa inteiro, todo quadro. Desenhar no alvo do
    // cache o deixa velho (o de outra faixa de zoom é um alvo à parte).
    if (sol.shadow.map === cache.alvo && sol.shadow.map !== null) soltarCache(previsto !== '' ? previsto : 'inteiro');
    estadoCacheSombra.inteiros++;
    estadoCacheSombra.ultimo = 'inteiro';
    estadoCacheSombra.ultimoMotivo = previsto;
    pedidosSombra.tudo = '';
    pedidosSombra.objetos.length = 0;
    corte.blocos = blocos;
    blocos?.comecar();
    // L5: a tesoura só com o corte (a vista do quadro).
    corte.medirTopo = OTIM.tesouraSombra && cortar;
    corte.topo = -Infinity;
    corte.mantidos = corte.medirTopo && OTIM.corteNaTesoura ? _mantidos : null;
    _mantidos.length = 0;
    marcarLista(corte, comprimento, cortar);
    const tesoura = corte.medirTopo ? tesouraDaVista(camera, sol, corte.yChao, corte.topo + MARGEM, 0) : null;
    // DS19: o mapa só serve a este quadro: o contorno vai sem folga.
    corte.contorno = OTIM.contornoSombra && OTIM.corteNaTesoura && tesoura !== null ? contornoDaVista(sol, 0, _contornoDoQuadro) : null;
    // L5b: o que fica inteiro fora do retângulo sai do passe (antes dos blocos, que contam os cortados).
    ultimoCorteSombra.pelaTesoura = tesoura !== null && corte.mantidos !== null ? cortarPelaTesoura(sol, tesoura, _mantidos) : 0;
    ultimoCorteSombra.yChao = corte.yChao;
    ultimoCorteSombra.desligados = corte.desligados.length;
    corte.medirTopo = false;
    corte.mantidos = null;
    _mantidos.length = 0;
    estadoCacheSombra.tesoura = null;
    try {
      blocos?.ativar(corte.desligados, corte.contorno !== null);
      desenhar(luzes, cena, camera, sol, tesoura);
    } finally {
      for (const o of corte.desligados) o.castShadow = true;
      corte.desligados.length = 0;
      corte.contorno = null;
      corte.blocos = null;
      blocos?.terminar();
    }
  };
  envolverPasseDeSombra(renderer, (doThree) => {
    original = doThree;
    return (luzes: THREE.Light[], cena: THREE.Scene, camera: THREE.Camera): void => {
      try {
        passe(luzes, cena, camera);
      } finally {
        lista.length = 0;
        cenaPorListar = null;
      }
    };
  });
  // O mapa guardado e a reserva do remendo voltam vazios (e a reserva, sem `initRenderTarget`).
  aoVoltarContexto(renderer, () => {
    soltarOsDois('contexto');
    for (const r of [cache, antes]) {
      r.reserva?.depthTexture?.dispose();
      r.reserva?.dispose();
      r.reserva = null;
    }
  });
}
