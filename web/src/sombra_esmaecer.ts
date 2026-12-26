import * as THREE from 'three';
import { herdarQueda } from './folha_caida';
import { invalidarSombra } from './sombra_cache';
import { aceitaProfundidadeComum, chaveProfundidade, profundidadeSemCor } from './sombra_tela';
import { clamp01 } from './sim/rng';
import { CAMADA_SO_SOMBRA } from './mancha_contato_view';

/*
 * AC13 — SOMBRA QUE ENTRA E SAI NO TEMPO (operador, 2026-12-17; a antiga
 * DECISÃO 16).
 *
 * No nascer e no pôr do sol, as árvores de uma faixa que acabou de carregar
 * faziam uma sombra longa que surgia do nada no meio da tela (e a da faixa que
 * saía sumia de uma vez). Decisão do operador: ESMAECER, sem carregar mais
 * longe. Na troca de janela (`mundo_chunks.aplicar`):
 *
 * - ENTRADA: os lançadores da faixa nova (a flora do chunk e a malha de sombra
 *   das moitas da beira, R14b) vão ao passe de sombra com uma VARIANTE do
 *   material de profundidade que descarta parte dos texels por uma grade de
 *   Bayer 4×4 no mapa (`uEsmaecer` de 0 a 1 em `ESMAECER.duracaoS`); o filtro
 *   da sombra no chão junta os texels e a sombra aparece aos poucos. Até o
 *   primeiro nível nenhum texel passa, e eles ficam fora do passe (DS23);
 * - SAÍDA: a flora e as moitas da faixa que sai não somem na troca: vão a um
 *   grupo de FANTASMAS na camada só de sombra (`CAMADA_SO_SOMBRA`: a câmera
 *   principal e a da água não as veem; a cor some na troca, como antes) e se
 *   apagam no mesmo tempo; no fim voltam ao grupo do chunk (guardado no cache,
 *   fora da cena).
 *
 * A cor, a grama, a água e a barra não mudam. Fora da transição nada muda: os
 * materiais de sempre, sem `discard` a mais (um `discard` no programa tira o
 * teste de profundidade adiantado na GPU de ladrilhos), e o mapa guardado (P1)
 * fica como está. A grade tem `NIVEIS_ESMAECER` limiares: o mapa só muda quando
 * o valor passa de um nível ao outro. Só aí os lançadores avisam o cache
 * (`invalidarSombra` com o objeto), e só redesenha se algum cai na região dele.
 *
 * As variantes dividem o programa do material de origem + o trecho do
 * esmaecer (uma por material de origem, compiladas na primeira troca); cada
 * VAGA (uma transição em curso) tem o seu `uEsmaecer` e as suas variantes. Os
 * blocos de sombra (L3.3) conferem o material de profundidade: com a variante,
 * o chunk vai com os originais até o fim.
 */

/** Ajuste do esmaecer (o teste e a captura mudam a duração). */
export const ESMAECER = { duracaoS: 1 };

/** Os limiares da grade de Bayer 4×4 do shader: (k + 0,5) / 16. */
export const NIVEIS_ESMAECER = 16;
/** O nível de `f` (0–1): quantos dos limiares ele passa. Dois valores do mesmo nível descartam os mesmos texels. */
export const nivelDoEsmaecer = (f: number): number => Math.floor(clamp01(f) * NIVEIS_ESMAECER + 0.5);

/** Para a captura e o painel (`__GALAPAGO__.esmaecerSombra.estado`): em curso, começadas e lançadores trocados. */
export const ESTADO_ESMAECER = { ativas: 0, comecadas: 0, malhas: 0, fantasmas: 0 };

/** Transições ao mesmo tempo (a troca, a entrada e a saída, os chunks que terminam depois). */
export const VAGAS_ESMAECER = 4;

/** `userData` dos objetos do chunk cuja sombra esmaece (a flora e a sombra das moitas). */
export const MARCA_ESMAECER = 'esmaecerSombra';

/** Marca um objeto do chunk como lançador esmaecível (o grupo da flora, a sombra das moitas). */
export function marcarEsmaecivel(o: THREE.Object3D): void {
  o.userData[MARCA_ESMAECER] = true;
}

const GLSL_ESMAECER = `
uniform float uEsmaecer;
float esmaecerLimiar(vec2 p) {
  vec2 q = mod(floor(p), 4.0);
  vec2 a = mod(q, 2.0);
  vec2 b = floor(q * 0.5);
  return (4.0 * mod(2.0 * a.x + 3.0 * a.y, 4.0) + mod(2.0 * b.x + 3.0 * b.y, 4.0) + 0.5) / ${NIVEIS_ESMAECER}.0;
}
`;

/** Põe o descarte do esmaecer no começo do `main` do fragmento (também no fragmento vazio). */
export function injetarEsmaecer(fragmento: string): string {
  const i = fragmento.indexOf('void main()');
  if (i < 0) return fragmento;
  const j = fragmento.indexOf('{', i);
  if (j < 0) return fragmento;
  return `${fragmento.slice(0, i)}${GLSL_ESMAECER}${fragmento.slice(i, j + 1)}
  if (esmaecerLimiar(gl_FragCoord.xy) > uEsmaecer) discard;
${fragmento.slice(j + 1)}`;
}

/** Uma transição em curso: o seu uniforme e as variantes dos materiais. */
interface Vaga {
  readonly u: { value: number };
  /** Pelo material de origem; sem ele (o de profundidade padrão), pelo programa da malha (`semOrigem`). */
  readonly variantes: Map<THREE.Material | string, THREE.MeshDepthMaterial>;
  livre: boolean;
}

const vagas: Vaga[] = [];
/** A vaga do teste de GPU (fixa, fora das transições). */
let vagaTeste: Vaga | null = null;

function novaVaga(): Vaga {
  return { u: { value: 1 }, variantes: new Map(), livre: true };
}

/** O material de profundidade de origem que vira variante (null: o de profundidade padrão). */
function origemDe(m: THREE.Material | undefined): THREE.MeshDepthMaterial | null {
  const d = m as THREE.MeshDepthMaterial | undefined;
  if (!d || !d.isMeshDepthMaterial || d.name.startsWith('sombra-variante-')) return null;
  return d;
}

/** DS23: um material por programa: dividido entre a laje solta e a pedra instanciada, o three o procurava de novo a cada troca, no passe inteiro. */
const semOrigem = (malha: THREE.Mesh): string => `${chaveProfundidade(malha)}${aceitaProfundidadeComum(malha.material) ? '' : ' recorte'}`;

function variante(vaga: Vaga, base: THREE.MeshDepthMaterial | null, malha: THREE.Mesh): THREE.MeshDepthMaterial {
  const chave = base ?? semOrigem(malha);
  let v = vaga.variantes.get(chave);
  if (v) return v;
  v = new THREE.MeshDepthMaterial();
  const novo = v;
  if (base) {
    herdarQueda(base, novo);
    novo.depthPacking = base.depthPacking;
    novo.side = base.side;
    if (base.defines) novo.defines = { ...base.defines };
    novo.name = `${base.name || 'profundidade'}+esmaecer`;
    novo.onBeforeCompile = (shader, renderer): void => {
      base.onBeforeCompile.call(base, shader, renderer);
      shader.uniforms.uEsmaecer = vaga.u;
      shader.fragmentShader = injetarEsmaecer(shader.fragmentShader);
    };
    novo.customProgramCacheKey = (): string => `${base.customProgramCacheKey.call(base)}|esmaecer`;
    base.addEventListener('dispose', () => {
      vaga.variantes.delete(base);
      novo.dispose();
    });
  } else {
    // O de profundidade padrão (a sombra das moitas): sem o fragmento vazio,
    // o recorte por alfa que o three copia da malha continua valendo.
    novo.name = 'profundidade+esmaecer';
    novo.onBeforeCompile = (shader): void => {
      shader.uniforms.uEsmaecer = vaga.u;
      shader.fragmentShader = injetarEsmaecer(shader.fragmentShader);
    };
    novo.customProgramCacheKey = (): string => 'profundidade|esmaecer';
  }
  profundidadeSemCor(novo);
  vaga.variantes.set(chave, novo);
  return novo;
}

/** Os lançadores esmaecíveis debaixo de `raiz` (os objetos marcados e os seus filhos). */
export function lancadoresEsmaeciveis(raiz: THREE.Object3D, saida: THREE.Mesh[] = []): THREE.Mesh[] {
  raiz.traverse((o) => {
    if (o.userData[MARCA_ESMAECER] !== true) return;
    o.traverse((f) => {
      const m = f as THREE.Mesh;
      if (!m.isMesh || !m.castShadow || (m as THREE.SkinnedMesh).isSkinnedMesh) return;
      if (!saida.includes(m)) saida.push(m);
    });
  });
  return saida;
}

interface Troca {
  malha: THREE.Mesh;
  antes: THREE.Material | undefined;
  agora: THREE.Material;
}

interface Fantasma {
  obj: THREE.Object3D;
  pai: THREE.Object3D;
  /** A máscara de antes por objeto de camadas (a gêmea do pré-passe divide o da copa: guardar por malha leria a já trocada). */
  camadas: Map<THREE.Layers, number>;
}

interface Transicao {
  vaga: Vaga;
  t0: number;
  /** Entrada (0 → 1) ou saída (1 → 0). */
  sobe: boolean;
  trocas: Troca[];
  fantasmas: Fantasma[];
  /** Os objetos marcados de onde saíram as malhas (menos avisos que uma malha por vez). */
  raizes: THREE.Object3D[];
  /** O nível que o mapa tem. */
  nivel: number;
  /** DS23: a entrada ainda no nível 0, em que nenhum texel passa: os lançadores ficam fora do passe até o primeiro nível. */
  fora: boolean;
}

/** O mapa muda onde estão os lançadores da transição (e só lá). */
function avisar(t: Transicao): void {
  for (const raiz of t.raizes) invalidarSombra('esmaecer', raiz);
}

function vestir(vaga: Vaga, malhas: readonly THREE.Mesh[]): Troca[] {
  const trocas: Troca[] = [];
  for (const malha of malhas) {
    const antes = malha.customDepthMaterial;
    const agora = variante(vaga, origemDe(antes), malha);
    malha.customDepthMaterial = agora;
    trocas.push({ malha, antes, agora });
  }
  // A chave do fragmento vazio pode ter mudado desde a compilação (teste). DS23: só então a variante se marca:
  // marcada a cada troca, o three refazia a chave e os uniformes de todas no quadro dela.
  for (const v of vaga.variantes.values()) {
    const chave = v.customProgramCacheKey();
    if (v.userData.chave === chave) continue;
    v.userData.chave = chave;
    v.needsUpdate = true;
  }
  return trocas;
}

function despir(trocas: readonly Troca[]): void {
  // Quem trocou o material no meio (a copa T3 que chegou) fica com o dele.
  for (const t of trocas) if (t.malha.customDepthMaterial === t.agora) t.malha.customDepthMaterial = t.antes;
}

/** O que a cena de chunks usa: a troca começa, o quadro anda, uma troca nova conclui a anterior. */
export interface Esmaecer {
  /** O grupo dos fantasmas (fica no conteúdo da cena, ao lado do grupo dos chunks). */
  readonly fantasmas: THREE.Group;
  /** Transições em curso. */
  readonly ativas: number;
  /**
   * A sombra destes grupos de chunk (que acabaram de entrar) aparece aos poucos. `jaNoPasse`: os lançadores vão ao passe
   * desde o nível 0, em que não gravam nada (o aquecimento do boot, que compila as variantes).
   */
  entrar(grupos: readonly THREE.Object3D[], agora: number, jaNoPasse?: boolean): void;
  /** A sombra destes grupos de chunk (que acabaram de sair) some aos poucos. */
  sair(grupos: readonly THREE.Object3D[], agora: number): void;
  /** Um quadro: avança as transições e avisa o cache do mapa a cada nível novo. */
  quadro(agora: number): void;
  /** Termina tudo agora (troca de janela nova, descarte). */
  concluir(): void;
}

export function criarEsmaecer(): Esmaecer {
  const fantasmas = new THREE.Group();
  fantasmas.name = 'sombra-fantasmas';
  const transicoes: Transicao[] = [];

  const vagaLivre = (): Vaga => {
    let v = vagas.find((x) => x.livre);
    if (!v && vagas.length < VAGAS_ESMAECER) {
      v = novaVaga();
      vagas.push(v);
    }
    if (!v) {
      // Sem vaga: a mais antiga termina agora.
      encerrar(transicoes[0]);
      v = vagas.find((x) => x.livre)!;
    }
    v.livre = false;
    return v;
  };

  /** Os lançadores que esperavam o primeiro nível voltam ao passe. */
  const porNoPasse = (t: Transicao): void => {
    if (!t.fora) return;
    t.fora = false;
    for (const { malha } of t.trocas) malha.castShadow = true;
  };

  const encerrar = (t: Transicao): void => {
    const i = transicoes.indexOf(t);
    if (i < 0) return;
    transicoes.splice(i, 1);
    porNoPasse(t);
    despir(t.trocas);
    for (const f of t.fantasmas) {
      for (const [camada, mascara] of f.camadas) camada.mask = mascara;
      // Descartado no meio (o chunk saiu do cache): já saiu dos fantasmas.
      if (f.obj.parent === fantasmas) f.pai.add(f.obj);
    }
    t.vaga.livre = true;
    t.vaga.u.value = 1;
    ESTADO_ESMAECER.ativas = transicoes.length;
    avisar(t);
  };

  const comecar = (sobe: boolean, raizes: THREE.Object3D[], fant: Fantasma[], agora: number, fora: boolean): void => {
    const malhas: THREE.Mesh[] = [];
    for (const r of raizes) lancadoresEsmaeciveis(r, malhas);
    if (!malhas.length && !fant.length) return;
    const vaga = vagaLivre();
    vaga.u.value = sobe ? 0 : 1;
    const t: Transicao = { vaga, t0: agora, sobe, trocas: vestir(vaga, malhas), fantasmas: fant, raizes, nivel: sobe ? 0 : NIVEIS_ESMAECER, fora };
    if (fora) for (const malha of malhas) malha.castShadow = false;
    transicoes.push(t);
    ESTADO_ESMAECER.ativas = transicoes.length;
    ESTADO_ESMAECER.comecadas++;
    ESTADO_ESMAECER.malhas += malhas.length;
    ESTADO_ESMAECER.fantasmas += fant.length;
    // DS23: no começo o mapa não muda (a que entra não grava nada, a que sai está inteira): não é por ela que o quadro da troca o refaz.
    if (!fora && sobe) avisar(t);
  };

  return {
    fantasmas,
    get ativas(): number {
      return transicoes.length;
    },
    entrar(grupos, agora, jaNoPasse = false): void {
      const raizes: THREE.Object3D[] = [];
      for (const g of grupos) g.traverse((o) => void (o.userData[MARCA_ESMAECER] === true && raizes.push(o)));
      comecar(true, raizes, [], agora, !jaNoPasse);
    },
    sair(grupos, agora): void {
      const fant: Fantasma[] = [];
      for (const g of grupos) {
        for (const obj of [...g.children]) {
          if (obj.userData[MARCA_ESMAECER] !== true) continue;
          const camadas = new Map<THREE.Layers, number>();
          obj.traverse((o) => {
            if (!camadas.has(o.layers)) camadas.set(o.layers, o.layers.mask);
            o.layers.set(CAMADA_SO_SOMBRA);
          });
          fant.push({ obj, pai: g, camadas });
          fantasmas.add(obj);
        }
      }
      comecar(false, fant.map((f) => f.obj), fant, agora, false);
    },
    quadro(agora): void {
      if (!transicoes.length) return;
      const dur = Math.max(1e-3, ESMAECER.duracaoS) * 1000;
      for (const t of [...transicoes]) {
        const f = clamp01((agora - t.t0) / dur);
        if (f >= 1) {
          encerrar(t);
          continue;
        }
        const nivel = nivelDoEsmaecer(t.sobe ? f : 1 - f);
        if (nivel === t.nivel) continue;
        t.nivel = nivel;
        porNoPasse(t);
        t.vaga.u.value = nivel / NIVEIS_ESMAECER;
        avisar(t);
      }
    },
    concluir(): void {
      while (transicoes.length) encerrar(transicoes[0]);
    },
  };
}

/**
 * TESTE DE GPU (`sombra-esmaecendo`): os lançadores destes grupos de chunk
 * ficam com a variante do esmaecer a `valor`, parados no meio da transição,
 * até o desfazer.
 */
export function esmaecerFixoParaTeste(grupos: readonly THREE.Object3D[], valor = 0.5): () => void {
  vagaTeste ??= novaVaga();
  const vaga = vagaTeste;
  vaga.u.value = valor;
  const malhas: THREE.Mesh[] = [];
  for (const g of grupos) lancadoresEsmaeciveis(g, malhas);
  const trocas = vestir(vaga, malhas);
  return () => {
    despir(trocas);
    vaga.u.value = 1;
  };
}
