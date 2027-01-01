import * as THREE from 'three';
import { GLSL_COR_DO_PISO, UNIFORMES_COR_MEDIA } from './cor_grama';
import { GLSL_ESTILO_CHAO, NOMES_ESTILO_CHAO, uniformsEstiloChao } from './estilo_chao';
import { GLSL_COR_SEM_LUA, LUZ_DOS_ELEMENTOS } from './luz_dos_elementos';
import { SOMBRA_UMA_AMOSTRA } from './sombra_amostras';
import type { Grama } from './grama_view';
import type { WindUniforms } from './world';
import { criarUniformesPassagem, ligarVentoPorte, type UniformesPassagem } from './flora_vento';
import { instancias, pixelsCartaoFlor, texturaDeDados } from './malhas_cena';
import type { UniformesVentoPorte } from './pendulo_view';
import { DEFS_CENA, maxPlantasCena, type CenarioVivo, type Planta } from './sim/cenario_vivo';
import type { ChaoLembrado, LeituraDoChao } from './sim/chao_lembrado';
import { GLSL_FLOR_VENTO } from './sim/flor_vento';
import { estiloCampo } from './sim/grama_estilo';
import { GRAMA_SOME } from './sim/grama_lote';
import type { JogadorMicro } from './sim/microfauna';
import { GLSL_PASSAGEM } from './sim/passagem';
import { ORCAMENTO } from './sim/ritmo_quadros';
import { sorteDoLugar } from './sim/rng';
import { GLSL_VENTO_PORTE, GLSL_VENTO_TOPO } from './sim/vento_porte';
import { pertoNaVista } from './sim/vista_larga';
import { subirAte } from './subir_atributo';

/**
 * A RASTEIRA do cenário vivo: a flor e a folhagem baixa, numa malha de instâncias (roseta + cartão + caule, `geometriaRasteira`).
 * De perto, a flor (R17: cartão deitado com pétalas e miolo) e a roseta da folhagem; de longe, a flor vira um ponto, que sai por
 * `porPonto`. Ela se refaz só quando a lista, o lado perto/longe ou o que o fogo deixou muda, e quem muda o chão pede por `refazer`, dizendo a pressa.
 * R10: o topo fica DENTRO da grama local (`flores_na_grama`), meio escondido às vezes; o ponto de longe acompanha.
 * Mora aqui tudo o que põe o pé e o topo da planta: a conta, a malha e o shader.
 */

/**
 * AC19: o preparo do chão das plantas novas, por quadro. O cenário vivo lê o
 * chão (altura, grama, cratera) das plantas que entram na lista aos poucos —
 * no máximo `orcamentoMs` por quadro (pelo menos uma planta) — e só redesenha a rasteira quando todas estão prontas; até lá fica
 * o desenho anterior. `relogio` é o de `performance.now()` (o teste troca).
 */
export const PREPARO_PLANTAS = {
  orcamentoMs: 2,
  /** Além de `flor_perto_m`, quanto a folhagem já entra preparada (m; > a diagonal da célula de 5 m). */
  folga_m: 8,
};
export interface OpcoesCenarioView {
  orcamentoMs?: number;
  relogio?: () => number;
}

/**
 * Altura do topo da planta acima do chão (m). Na grama (R10): `fracao` (de
 * `h`, 0–1, fixo por planta) da grama local, nunca abaixo de `min_m`.
 */
export function topoDaPlanta(crescer: number, h: number): number {
  const g = DEFS_CENA.desenho.flores_na_grama;
  const grama = crescer < GRAMA_SOME ? 0 : g.grama_m * crescer;
  return Math.max(g.min_m, grama * (g.fracao[0] + (g.fracao[1] - g.fracao[0]) * h));
}

/** As folhas da roseta: as de fora deitadas, as de dentro de pé (rumo em voltas, comprimento, altura do meio e da ponta). */
const FOLHAS_ROSETA: readonly (readonly [number, number, number, number])[] = [
  [0.0, 1.0, 0.15, -0.55], [0.21, 0.86, 0.3, -0.3], [0.4, 0.98, 0.1, -0.6], [0.61, 0.84, 0.35, -0.2], [0.8, 0.94, 0.2, -0.45],
  [0.1, 0.5, 0.55, 1.0], [0.45, 0.56, 0.45, 0.85], [0.74, 0.46, 0.5, 0.95],
];

/** A meia largura da folha desenhada sobre a do losango: o fragmento recorta nele a folha de lados curvos. */
const FOLHA_CHEIA = 0.62;

/**
 * A folhagem rasteira: uma roseta de folhas soltas, do raio 1, com o pé em
 * y = -1 (2 triângulos por folha, um losango dobrado no meio). `uv`: x de borda a borda,
 * y do pé à ponta. No chão nu ela aparece inteira: tem de ler como planta.
 */
function geometriaRoseta(): THREE.BufferGeometry {
  const pos: number[] = [], uv: number[] = [];
  for (const [volta, comp, meio, ponta] of FOLHAS_ROSETA) {
    const a = volta * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), larg = (0.17 + 0.09 * comp) / FOLHA_CHEIA;
    const v = (r: number, lado: number, y: number, t: number): readonly [number[], number[]] =>
      [[c * r - s * lado * larg, y, s * r + c * lado * larg], [0.5 + 0.5 * lado, t]];
    const pe = v(0.04, 0, -1, 0), esq = v(comp * 0.55, -1, meio, 0.5), dir = v(comp * 0.55, 1, meio, 0.5), fim = v(comp, 0, ponta, 1);
    for (const [p, t] of [pe, dir, esq, esq, dir, fim]) { pos.push(...p); uv.push(...t); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}

/**
 * R17 — a rasteira numa malha só (uma chamada): a roseta da folhagem (16
 * triângulos, `aParte` 0), o cartão deitado da flor (2 triângulos, `aParte`
 * 1, `cartao` de lado em unidades do tamanho) e o caule dela (R39: um prisma
 * de 3 lados, 6 triângulos, `aParte` 2; `y` vai de 0 no chão a 1 na flor e o
 * vértice o estica até o chão). O vértice fecha num ponto a parte que não é a
 * da instância (a folhagem sem cartão nem caule; a flor sem roseta).
 */
export function geometriaRasteira(cartao: number): THREE.BufferGeometry {
  const plano = new THREE.PlaneGeometry(cartao, cartao).rotateX(-Math.PI / 2).toNonIndexed();
  const caule = new THREE.CylinderGeometry(1, 1, 1, 3, 1, true).translate(0, 0.5, 0).toNonIndexed();
  const partes = [geometriaRoseta(), plano, caule];
  const g = new THREE.BufferGeometry();
  for (const nome of ['position', 'normal', 'uv']) {
    const tam = partes[0].getAttribute(nome).itemSize;
    const juntos = partes.flatMap((p) => Array.from(p.getAttribute(nome).array as Float32Array));
    g.setAttribute(nome, new THREE.Float32BufferAttribute(juntos, tam));
  }
  g.setAttribute('aParte', new THREE.Float32BufferAttribute(partes.flatMap((p, i) => new Array<number>(p.getAttribute('position').count).fill(i)), 1));
  return g;
}

/** Em quantos passos a planta miúda some e volta com a queimada, e de quantos em quantos quadros isso se confere. */
const DEGRAUS = 8, CONFERE_QUEIMA = 12;

/** R17: o miolo de uma flor sem espécie conhecida (amarelo-ouro). */
const MIOLO_PADRAO = 0xf2c21a;

/** R11: o vento e a cor que a rasteira lê (os MESMOS uniforms da grama e das árvores). */
export interface VentoDaRasteira {
  wind: WindUniforms;
  porte: UniformesVentoPorte;
  /** A grama em volta: a folha e o caule levam a cor dela no lugar. */
  grama?: Pick<Grama, 'uniforms' | 'quenteEm'>;
}
/** Os uniforms da cor do gramado, da umidade e da clareira: os da grama, por referência; sem ela, a cor de um gramado parado. */
function uniformesDoGramado(grama: VentoDaRasteira['grama']): Record<string, THREE.IUniform> {
  const reserva: Record<string, THREE.IUniform> = {
    ...uniformsEstiloChao(), tSplat: { value: null }, uChaoOrigem: { value: new THREE.Vector2() }, uChaoTam: { value: new THREE.Vector2(1, 1) }, uGramaMolhado: { value: 0 },
    uGramaA: { value: new THREE.Vector3(0.55, 0.64, 0.2) }, uGramaB: { value: new THREE.Vector3(0.64, 0.71, 0.24) }, uGramaVariacao: { value: 0 }, uGramaMatiz: { value: 0 },
    uGramaBaseTom: { value: 0.6 }, uGramaBaseCor: { value: new THREE.Vector3(1, 1, 1) }, uGramaPontaTom: { value: 1 },
  };
  const nomes = [...NOMES_ESTILO_CHAO, ...UNIFORMES_COR_MEDIA, 'tSplat', 'uChaoOrigem', 'uChaoTam', 'uGramaMolhado'];
  return Object.fromEntries(nomes.map((n) => [n, grama?.uniforms[n] ?? reserva[n]]));
}
/** A mancha do gramado (`aEstilo.x`) onde não há fio de grama perto. */
const QUENTE_SEM_GRAMA = 0.4;
/** A almofada da rocha guarda a cor dela: não há gramado em volta. */
const DA_ROCHA: ReadonlySet<number> = new Set(DEFS_CENA.lugar.na_rocha);

/** R39: o raio do caule (m): mais grosso que o de verdade, para dar um pixel e meio na câmera de jogo. */
const CAULE_RAIO = 0.012;

/**
 * R11 (`sim/flor_vento`): a rasteira balança como o capim da mesma altura no
 * mesmo ponto — brisa, rajada e o sopro do bote pela mola rápida do B41. A
 * cabeça da flor anda inteira com a ponta e o caule vai do chão até ela; a
 * moita de folhagem dobra pelo alto e o pé fica. A instância só gira em Y e escala:
 * o empurrão do mundo vai ao local pelas colunas. `aRasteira` = (altura do
 * topo em m, 1 = cabeça rígida / 0 = moita, a mancha do gramado, o campo dele ou −1 na rocha).
 */
export const GLSL_RASTEIRA_VENTO = `#include <begin_vertex>
      #ifdef USE_INSTANCING
        vec3 rasteiraBase = (modelMatrix * vec4(instanceMatrix[3].xyz, 1.0)).xyz;
        mat3 rasteiraRot = mat3(instanceMatrix[0].xyz, instanceMatrix[1].xyz, instanceMatrix[2].xyz);
        float rasteiraH = max(aRasteira.x, 0.05);
        // R39: o caule, da flor (a origem da instância) ao chão, rasteiraH abaixo.
        if (aParte > 1.5) {
          transformed.xz = position.xz * ${CAULE_RAIO.toFixed(4)} / max(length(rasteiraRot[0]), 1e-4);
          transformed.y = (position.y - 1.0) * rasteiraH / max(length(rasteiraRot[1]), 1e-4);
        }
        float rasteiraPeso = aParte > 1.5 ? position.y : aRasteira.y > 0.5 ? 1.0 : clamp(0.5 + 0.5 * position.y, 0.0, 1.0);
        vec2 rasteiraEmpurra = florEmpurra(rasteiraBase.xz, rasteiraH) * rasteiraPeso;
        // FL1: só a flor acena para a criatura que passa; a moita fica.
        if (aRasteira.y > 0.5) rasteiraEmpurra += florAceno(rasteiraBase.xz, rasteiraH) * rasteiraPeso;
        // A haste não estica: a ponta desce o que a inclinação pede.
        float rasteiraK = min(0.95, length(rasteiraEmpurra) / rasteiraH);
        vec3 rasteiraM = vec3(rasteiraEmpurra.x, -rasteiraH * (1.0 - sqrt(max(1.0 - rasteiraK * rasteiraK, 0.0))), rasteiraEmpurra.y);
        transformed += vec3(
          dot(rasteiraRot[0], rasteiraM) / max(dot(rasteiraRot[0], rasteiraRot[0]), 1e-6),
          dot(rasteiraRot[1], rasteiraM) / max(dot(rasteiraRot[1], rasteiraRot[1]), 1e-6),
          dot(rasteiraRot[2], rasteiraM) / max(dot(rasteiraRot[2], rasteiraRot[2]), 1e-6));
      #endif`;

/**
 * R17: a parte que não é da instância fecha num ponto (triângulos
 * degenerados, nem rasterizam); o cartão da flor leva o miolo e as pétalas.
 */
const GLSL_RASTEIRA_PARTE = `
      vRasteiraParte = aParte;
      vRasteiraUv = uv;
      vMiolo = aMiolo;
      // A cor do gramado no lugar, do pé (mais funda) ao alto, e o quanto há dele.
      float rasteiraUmido = texture2D(tSplat, (rasteiraBase.xz - uChaoOrigem) / max(uChaoTam, vec2(0.001))).g;
      vGramado = vec4(corMediaDaGrama(aRasteira.z, 0.5, mix(0.05, 0.45, aParte > 1.5 ? position.y : aParte > 0.5 ? 1.0 : uv.y)) * corDoCampo(max(aRasteira.w, 0.0))
        * (1.0 - uGramaMolhado * rasteiraUmido), step(0.0, aRasteira.w));
      transformed *= 1.0 - abs(min(aParte, 1.0) - step(0.5, aRasteira.y));`;

const GLSL_GRAMADO_TOPO = `uniform sampler2D tSplat;
uniform vec2 uChaoOrigem;
uniform vec2 uChaoTam;
uniform float uGramaMolhado;
${GLSL_ESTILO_CHAO}${GLSL_COR_DO_PISO}`;

const GLSL_FLOR_CARTAO = `#include <color_fragment>
      if (vRasteiraParte > 1.5) {
        diffuseColor.rgb = vGramado.rgb;
      } else if (vRasteiraParte < 0.5) {
        // A folha: um pouco mais clara na ponta e na nervura; o pé e a beira são da cor do gramado.
        float folhaBeira = abs(2.0 * vRasteiraUv.x - 1.0) / max(${FOLHA_CHEIA.toFixed(2)} * sin(3.1416 * vRasteiraUv.y), 0.001);
        if (folhaBeira > 1.0) discard;
        diffuseColor.rgb *= mix(0.85, 1.1, vRasteiraUv.y) * mix(1.0, 1.6, vGramado.a) * (1.0 + 0.25 * (1.0 - smoothstep(0.0, 0.3, folhaBeira)));
        float folhaFunde = max(mix(0.9, 0.35, smoothstep(0.0, 0.5, vRasteiraUv.y)), 0.8 * smoothstep(0.35, 1.0, folhaBeira));
        diffuseColor.rgb = mix(diffuseColor.rgb, vGramado.rgb, folhaFunde * mix(0.15, 1.0, vGramado.a));
      } else {
        vec4 florDesenho = texture2D(uFlorCartao, vRasteiraUv);
        if (florDesenho.a < 0.35) discard;
        diffuseColor.rgb = mix(diffuseColor.rgb, vMiolo, florDesenho.r) * florDesenho.g;
        // A beira da pétala puxa de leve para o gramado: macia, sem apagar a flor.
        diffuseColor.rgb = mix(diffuseColor.rgb, vGramado.rgb, 0.3 * (1.0 - smoothstep(0.35, 0.9, florDesenho.a)));
        ${GLSL_COR_SEM_LUA}
      }`;
/** A folha e o caule recebem a luz quase como a lâmina da grama: a normal vai para cima, também no avesso. */
const GLSL_RASTEIRA_NORMAL = `#include <normal_fragment_maps>
      if (vRasteiraParte < 0.5 || vRasteiraParte > 1.5) normal = normalize(mix(normal, viewMatrix[1].xyz, 0.85));`;

/** R11: liga o vento da flor no material da rasteira (só uniforms; nenhuma chamada a mais). R17: e o cartão da flor. */
function comVentoDaFlor(mat: THREE.MeshLambertMaterial, vento: VentoDaRasteira, cartao: THREE.Texture): void {
  mat.onBeforeCompile = (sh) => {
    ligarVentoPorte(sh.uniforms, vento.wind, vento.porte);
    // FL1: a passada da criatura, os mesmos buffers da grama.
    const { uPassagem, uPassagemCaixa, uPassagemGrupos } = vento.porte as UniformesPassagem;
    Object.assign(sh.uniforms, { uPassagem, uPassagemCaixa, uPassagemGrupos });
    Object.assign(sh.uniforms, uniformesDoGramado(vento.grama), { uFlorCartao: { value: cartao }, uElSemLua: LUZ_DOS_ELEMENTOS.uElSemLua });
    sh.vertexShader =
      `${GLSL_VENTO_TOPO}attribute vec4 aRasteira;\nattribute float aParte;\nattribute vec3 aMiolo;\nvarying float vRasteiraParte;\nvarying vec2 vRasteiraUv;\nvarying vec3 vMiolo;\nvarying vec4 vGramado;\n${GLSL_GRAMADO_TOPO}${GLSL_VENTO_PORTE}${GLSL_PASSAGEM}${GLSL_FLOR_VENTO}` +
      sh.vertexShader.replace('#include <begin_vertex>', GLSL_RASTEIRA_VENTO + GLSL_RASTEIRA_PARTE);
    sh.fragmentShader = `uniform sampler2D uFlorCartao;\nuniform float uElSemLua;\nvarying float vRasteiraParte;\nvarying vec2 vRasteiraUv;\nvarying vec3 vMiolo;\nvarying vec4 vGramado;\n` +
      sh.fragmentShader.replace('#include <color_fragment>', GLSL_FLOR_CARTAO).replace('#include <normal_fragment_maps>', GLSL_RASTEIRA_NORMAL)
        .replace('#include <shadowmap_pars_fragment>', SOMBRA_UMA_AMOSTRA);
  };
  mat.customProgramCacheKey = () => 'cenario-rasteira-gramado';
}

/** Uma flor de longe: o ponto `i` do quadro. */
export type PorPonto = (i: number, x: number, y: number, z: number, cor: THREE.Color) => void;

export interface Rasteira {
  readonly malha: THREE.InstancedMesh;
  /** Uma vez por quadro, SEMPRE: com `adiar` não desenha, mas o pedido de reler já se gasta do mesmo jeito. */
  quadro(j: JogadorMicro, m: LeituraDoChao, adiar: boolean, porPonto: PorPonto): void;
  /** AC19: a lista inteira de uma vez, sem orçamento (a abertura, atrás da tela de carregamento). */
  deUmaVez(j: JogadorMicro, m: LeituraDoChao, porPonto: PorPonto): void;
  /**
   * O chão mudou: desenha de novo. `ja` (a cratera): as poucas plantas dali são relidas no próximo quadro, sem repartir (antes ficavam
   * no ar); com a lista inteira ainda por reler, segue repartido. `aosPoucos` (a janela andou): repartido, também a cratera à espera.
   */
  refazer(pressa: 'ja' | 'aosPoucos'): void;
  /** Quantas flores de longe viraram ponto no último desenho. */
  pontos(): number;
  /** Os ms do último quadro. */
  ms(): number;
  readonly preparo: Readonly<{ quadros: number; plantas: number; maiorPorQuadro: number }>;
}

export function criarRasteira(
  sim: Pick<CenarioVivo, 'plantas' | 'versaoPlantas' | 'miuda'>, chao: Pick<ChaoLembrado, 'vale' | 'daPlanta'>, vento: VentoDaRasteira | undefined, opcoes: OpcoesCenarioView,
): Rasteira {
  const relogio = opcoes.relogio ?? ((): number => performance.now());
  // FL1: o teto cresce com o fator do chão da mata (lido ao criar, depois do `main` fixá-lo).
  const MAX_PLANTAS = maxPlantasCena();
  const D = DEFS_CENA.desenho, DT = D.detalhe;
  // Dos dois lados: a folha de dentro da roseta que se inclina para a câmera mostra o avesso.
  const malha = instancias(geometriaRasteira(DT.cartao_flor), MAX_PLANTAS, 'cenario-rasteira', THREE.DoubleSide);
  malha.instanceMatrix.setUsage(THREE.StaticDrawUsage);
  // Sob a árvore ela escurece com a grama, de dia e de noite.
  malha.receiveShadow = true;
  // R11: a altura do topo e o tipo (cabeça/moita) por instância, para o vento; e a mancha do gramado no lugar.
  const aRasteira = new THREE.InstancedBufferAttribute(new Float32Array(MAX_PLANTAS * 4), 4);
  malha.geometry.setAttribute('aRasteira', aRasteira);
  // R17: a cor do miolo de cada flor (a da espécie; a moita não usa).
  const aMiolo = new THREE.InstancedBufferAttribute(new Float32Array(MAX_PLANTAS * 3), 3);
  malha.geometry.setAttribute('aMiolo', aMiolo);
  const mioloDaCor = new Map<number, number>();
  for (const [nome, cor] of Object.entries(DEFS_CENA.flores)) if (DT.miolos[nome] !== undefined) mioloDaCor.set(cor, DT.miolos[nome]);
  comVentoDaFlor(malha.material as THREE.MeshLambertMaterial, vento ?? {
    wind: { time: { value: 0 }, dir: { value: new THREE.Vector2(1, 0) }, force: { value: 0 } },
    porte: criarUniformesPassagem(),
  }, texturaDeDados(pixelsCartaoFlor(DT.textura_px), DT.textura_px, DT.textura_px));
  const o = new THREE.Object3D();
  o.rotation.order = 'YXZ';
  const c = new THREE.Color(), c2 = new THREE.Color();

  /** As plantas de longe (pontos) ficam no começo do buffer de pontos, refeitas com a rasteira. */
  let pontosPlantas = 0;
  let versaoDesenhada = -1;
  let refX = Infinity, refZ = Infinity;

  /**
   * AC19: o chão das plantas da lista nova, aos poucos (`PREPARO_PLANTAS`).
   * O cache do chão não é mais zerado a cada lista: a planta da mancha é o
   * mesmo objeto (guardado em `sim.manchas`) e o chão dela só muda com o
   * relevo (`ChaoLembrado`). `true` quando a lista inteira está pronta.
   */
  let versaoPreparo = -1, iPreparo = 0, msPlantas = 0;
  let relerJa = false;
  const preparo = { quadros: 0, plantas: 0, maiorPorQuadro: 0 };
  const prepararPlantas = (j: JogadorMicro, m: LeituraDoChao, orcamentoMs: number): boolean => {
    if (versaoPreparo !== sim.versaoPlantas) {
      versaoPreparo = sim.versaoPlantas;
      iPreparo = 0;
    }
    const lista = sim.plantas;
    const prazo = relogio() + orcamentoMs * ORCAMENTO.vezes;
    const alcance = pertoNaVista(D.flor_perto_m) + PREPARO_PLANTAS.folga_m;
    let feitas = 0;
    let pronta = true;
    for (; iPreparo < lista.length; iPreparo++) {
      const p = lista[iPreparo];
      if (chao.vale(p) || (!p.flor && Math.hypot(p.x - j.x, p.z - j.z) > alcance)) continue;
      if (feitas > 0 && relogio() >= prazo) { pronta = false; break; }
      chao.daPlanta(p, m);
      feitas++;
    }
    if (feitas > 0) {
      preparo.quadros++;
      preparo.plantas += feitas;
      preparo.maiorPorQuadro = Math.max(preparo.maiorPorQuadro, feitas);
    }
    return pronta;
  };

  /** O que o fogo deixou de cada planta da lista no último desenho, em `DEGRAUS`: a malha se refaz quando um muda. */
  const dePe = new Uint8Array(MAX_PLANTAS).fill(DEGRAUS);
  let ateConferir = 0;
  const oQueSobra = (p: Planta): number => Math.round(sim.miuda(p.x, p.z) * DEGRAUS);
  const queimou = (): boolean => {
    if (sim.versaoPlantas !== versaoDesenhada || --ateConferir > 0) return false;
    ateConferir = CONFERE_QUEIMA;
    return sim.plantas.some((p, n) => dePe[n] !== oQueSobra(p));
  };

  /** A rasteira de perto e as flores de longe (pontos): só quando a lista muda, ela anda 1,5 m ou o fogo leva ou devolve uma planta. */
  const refazerPlantas = (j: JogadorMicro, m: LeituraDoChao, orcamentoMs: number, porPonto: PorPonto): void => {
    if (sim.versaoPlantas === versaoDesenhada && Math.hypot(j.x - refX, j.z - refZ) < 1.5 && !queimou()) return;
    // AC19: lista nova — o desenho anterior fica até o chão de todas estar lido.
    if (sim.versaoPlantas !== versaoDesenhada && !prepararPlantas(j, m, orcamentoMs)) return;
    versaoDesenhada = sim.versaoPlantas;
    refX = j.x;
    refZ = j.z;
    let nr = 0, np = 0;
    for (const [n, p] of sim.plantas.entries()) {
      const de = (dePe[n] = oQueSobra(p)) / DEGRAUS;
      const longe = Math.hypot(p.x - j.x, p.z - j.z) > pertoNaVista(D.flor_perto_m);
      if (longe ? !p.flor || de < 0.5 : de <= 0) continue;
      const { chao: pe, crescer, fora } = chao.daPlanta(p, m);
      if (fora) continue;
      // Fração fixa por planta (o lugar dela): umas mais escondidas que outras.
      const topo = topoDaPlanta(crescer, sorteDoLugar(p.x, p.z)) * de;
      c.setHex(p.cor);
      if (longe) {
        porPonto(np++, p.x, pe + topo, p.z, c);
        continue;
      }
      // A flor: o cartão deitado com o miolo (R17) no topo; a folhagem: uma
      // roseta do chão ao topo (o crescer não diz se há capim: na serra nua ela ficaria no ar).
      const tam = p.tam * de;
      if (p.flor) {
        o.position.set(p.x, pe + topo, p.z);
        o.scale.set(tam, tam * 0.5, tam);
      } else {
        const meia = Math.max(tam * 0.36, topo * 0.5);
        o.position.set(p.x, pe + meia, p.z);
        o.scale.set(tam, meia, tam * 0.8);
      }
      o.rotation.set(0, (p.x * 7.3 + p.z * 3.1) % 6.28, 0);
      o.updateMatrix();
      malha.setMatrixAt(nr, o.matrix);
      malha.setColorAt(nr, c);
      aRasteira.setXYZW(nr, topo, p.flor ? 1 : 0, vento?.grama?.quenteEm(p.x, p.z) ?? QUENTE_SEM_GRAMA, DA_ROCHA.has(p.cor) ? -1 : estiloCampo(p.x, p.z));
      c2.setHex(mioloDaCor.get(p.cor) ?? MIOLO_PADRAO);
      aMiolo.setXYZ(nr, c2.r, c2.g, c2.b);
      nr++;
    }
    malha.count = nr;
    subirAte(malha.instanceMatrix, nr);
    subirAte(aRasteira, nr);
    subirAte(aMiolo, nr);
    subirAte(malha.instanceColor, nr);
    pontosPlantas = np;
  };

  return {
    malha,
    quadro(j, m, adiar, porPonto) {
      const inicio = relogio();
      if (!adiar) refazerPlantas(j, m, relerJa ? Infinity : opcoes.orcamentoMs ?? PREPARO_PLANTAS.orcamentoMs, porPonto);
      relerJa = false;
      msPlantas = relogio() - inicio;
      malha.visible = malha.count > 0;
    },
    deUmaVez: (j, m, porPonto) => refazerPlantas(j, m, Infinity, porPonto),
    refazer(pressa) {
      // (o segundo selo do quadro acha a versão já em -1 e não cancela o primeiro)
      relerJa = pressa === 'ja' && (relerJa || versaoDesenhada === sim.versaoPlantas);
      versaoDesenhada = -1;
      versaoPreparo = -1;
    },
    pontos: () => pontosPlantas,
    ms: () => msPlantas,
    preparo,
  };
}
