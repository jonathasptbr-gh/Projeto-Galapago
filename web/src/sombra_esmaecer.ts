import * as THREE from 'three';
import { OTIM } from './otim';
import { invalidarSombra } from './sombra_cache';
import { profundidadeSemCor } from './sombra_tela';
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
 * - ENTRADA: os lançadores da faixa nova (a flora do chunk e a casca de sombra
 *   das moitas da beira, R14b) vão ao passe de sombra com uma VARIANTE do
 *   material de profundidade que descarta parte dos texels por uma grade de
 *   Bayer 4×4 no mapa (`uEsmaecer` de 0 a 1 em `ESMAECER.duracaoS`); o filtro
 *   da sombra no chão junta os texels e a sombra aparece aos poucos;
 * - SAÍDA: a flora e a casca da faixa que sai não somem na troca: vão a um
 *   grupo de FANTASMAS na camada só de sombra (`CAMADA_SO_SOMBRA`: a câmera
 *   principal e a da água não as veem; a cor some na troca, como antes) e se
 *   apagam no mesmo tempo; no fim voltam ao grupo do chunk (guardado no cache,
 *   fora da cena).
 *
 * A cor, a grama, a água e a barra não mudam. Fora da transição nada muda: os
 * materiais de sempre, sem `discard` a mais (um `discard` no programa tira o
 * teste de profundidade adiantado na GPU de ladrilhos), e o mapa guardado (P1)
 * fica como está. Durante a transição (~1 s) o mapa é redesenhado a cada
 * quadro (`invalidarSombra('esmaecer')`), e no fim mais uma vez.
 *
 * As variantes dividem o programa do material de origem + o trecho do
 * esmaecer (uma por material de origem, compiladas na primeira troca); cada
 * VAGA (uma transição em curso) tem o seu `uEsmaecer` e as suas variantes. Os
 * blocos de sombra (L3.3) conferem o material de profundidade: com a variante,
 * o chunk vai com os originais até o fim.
 */

/** Ajuste do esmaecer (o teste e a captura mudam a duração). */
export const ESMAECER = { duracaoS: 1 };

/** Para a captura e o painel (`__GALAPAGO__.esmaecerSombra.estado`): em curso, começadas e lançadores trocados. */
export const ESTADO_ESMAECER = { ativas: 0, comecadas: 0, malhas: 0, fantasmas: 0 };

/** Transições ao mesmo tempo (a troca, a entrada e a saída, os chunks que terminam depois). */
export const VAGAS_ESMAECER = 4;

/** `userData` dos objetos do chunk cuja sombra esmaece (a flora e a casca das moitas). */
export const MARCA_ESMAECER = 'esmaecerSombra';

/** Marca um objeto do chunk como lançador esmaecível (o grupo da flora, a casca das moitas). */
export function marcarEsmaecivel(o: THREE.Object3D): void {
  o.userData[MARCA_ESMAECER] = true;
}

/** O limiar de Bayer 4×4 do texel `(x, y)` (o mesmo do shader): 16 valores de 1/32 a 31/32. */
export function limiarEsmaecer(x: number, y: number): number {
  const qx = ((Math.floor(x) % 4) + 4) % 4;
  const qy = ((Math.floor(y) % 4) + 4) % 4;
  const b2 = (a: number, b: number): number => (2 * a + 3 * b) % 4;
  return (4 * b2(qx % 2, qy % 2) + b2(Math.floor(qx / 2), Math.floor(qy / 2)) + 0.5) / 16;
}

const GLSL_ESMAECER = `
uniform float uEsmaecer;
float esmaecerLimiar(vec2 p) {
  vec2 q = mod(floor(p), 4.0);
  vec2 a = mod(q, 2.0);
  vec2 b = floor(q * 0.5);
  return (4.0 * mod(2.0 * a.x + 3.0 * a.y, 4.0) + mod(2.0 * b.x + 3.0 * b.y, 4.0) + 0.5) / 16.0;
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
  readonly variantes: Map<THREE.Material | null, THREE.MeshDepthMaterial>;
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

function variante(vaga: Vaga, base: THREE.MeshDepthMaterial | null): THREE.MeshDepthMaterial {
  let v = vaga.variantes.get(base);
  if (v) return v;
  v = new THREE.MeshDepthMaterial();
  const novo = v;
  if (base) {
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
    // O de profundidade padrão (a casca das moitas): sem o fragmento vazio,
    // o recorte por alfa que o three copia da malha continua valendo.
    novo.name = 'profundidade+esmaecer';
    novo.onBeforeCompile = (shader): void => {
      shader.uniforms.uEsmaecer = vaga.u;
      shader.fragmentShader = injetarEsmaecer(shader.fragmentShader);
    };
    novo.customProgramCacheKey = (): string => 'profundidade|esmaecer';
  }
  profundidadeSemCor(novo);
  vaga.variantes.set(base, novo);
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
  camadas: Array<[THREE.Object3D, number]>;
}

interface Transicao {
  vaga: Vaga;
  t0: number;
  /** Entrada (0 → 1) ou saída (1 → 0). */
  sobe: boolean;
  trocas: Troca[];
  fantasmas: Fantasma[];
}

function vestir(vaga: Vaga, malhas: readonly THREE.Mesh[]): Troca[] {
  const trocas: Troca[] = [];
  for (const malha of malhas) {
    const antes = malha.customDepthMaterial;
    const agora = variante(vaga, origemDe(antes));
    malha.customDepthMaterial = agora;
    trocas.push({ malha, antes, agora });
  }
  // A chave do fragmento vazio pode ter mudado desde a compilação (teste).
  for (const v of vaga.variantes.values()) v.needsUpdate = true;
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
  /** A sombra destes grupos de chunk (que acabaram de entrar) aparece aos poucos. */
  entrar(grupos: readonly THREE.Object3D[], agora: number): void;
  /** A sombra destes grupos de chunk (que acabaram de sair) some aos poucos. */
  sair(grupos: readonly THREE.Object3D[], agora: number): void;
  /** Um quadro: avança as transições e pede o redesenho do mapa enquanto houver. */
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

  const encerrar = (t: Transicao): void => {
    const i = transicoes.indexOf(t);
    if (i < 0) return;
    transicoes.splice(i, 1);
    despir(t.trocas);
    for (const f of t.fantasmas) {
      for (const [o, mascara] of f.camadas) o.layers.mask = mascara;
      // Descartado no meio (o chunk saiu do cache): já saiu dos fantasmas.
      if (f.obj.parent === fantasmas) f.pai.add(f.obj);
    }
    t.vaga.livre = true;
    t.vaga.u.value = 1;
    ESTADO_ESMAECER.ativas = transicoes.length;
    invalidarSombra('esmaecer');
  };

  const comecar = (sobe: boolean, malhas: THREE.Mesh[], fant: Fantasma[], agora: number): void => {
    if (!malhas.length && !fant.length) return;
    const vaga = vagaLivre();
    vaga.u.value = sobe ? 0 : 1;
    transicoes.push({ vaga, t0: agora, sobe, trocas: vestir(vaga, malhas), fantasmas: fant });
    ESTADO_ESMAECER.ativas = transicoes.length;
    ESTADO_ESMAECER.comecadas++;
    ESTADO_ESMAECER.malhas += malhas.length;
    ESTADO_ESMAECER.fantasmas += fant.length;
    invalidarSombra('esmaecer');
  };

  return {
    fantasmas,
    get ativas(): number {
      return transicoes.length;
    },
    entrar(grupos, agora): void {
      if (!OTIM.esmaecerSombra) return;
      const malhas: THREE.Mesh[] = [];
      for (const g of grupos) lancadoresEsmaeciveis(g, malhas);
      comecar(true, malhas, [], agora);
    },
    sair(grupos, agora): void {
      if (!OTIM.esmaecerSombra) return;
      const fant: Fantasma[] = [];
      const malhas: THREE.Mesh[] = [];
      for (const g of grupos) {
        for (const obj of [...g.children]) {
          if (obj.userData[MARCA_ESMAECER] !== true) continue;
          const camadas: Array<[THREE.Object3D, number]> = [];
          obj.traverse((o) => {
            camadas.push([o, o.layers.mask]);
            o.layers.set(CAMADA_SO_SOMBRA);
          });
          fant.push({ obj, pai: g, camadas });
          fantasmas.add(obj);
          lancadoresEsmaeciveis(obj, malhas);
        }
      }
      comecar(false, malhas, fant, agora);
    },
    quadro(agora): void {
      if (!transicoes.length) return;
      const dur = Math.max(1e-3, ESMAECER.duracaoS) * 1000;
      for (const t of [...transicoes]) {
        const f = Math.min(1, Math.max(0, (agora - t.t0) / dur));
        t.vaga.u.value = t.sobe ? f : 1 - f;
        if (f >= 1) encerrar(t);
      }
      if (transicoes.length) invalidarSombra('esmaecer');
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
