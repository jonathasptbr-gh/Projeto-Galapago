import type * as THREE from 'three';

/**
 * AC8 — ORDEM DOS OPACOS (`OTIM.ordemOpacos`).
 *
 * Na Adreno, `discard` (e alpha-to-coverage) desliga o early-Z e a ESCRITA do
 * LRZ naquela chamada; o teste do LRZ continua. Desenhar primeiro os opacos
 * que gravam profundidade sem `discard` deixa o LRZ e o early-Z cortarem o
 * fragmento escondido dos recortados que vêm depois.
 *
 * A ordem do three fica (`painterSortStable`: grupo, `renderOrder`, material,
 * variante, distância de perto para longe, id) e, DEPOIS dela, cada trecho da
 * lista de opacos é partido de forma estável: os da classe 0 (gravam e testam
 * profundidade, sem `discard`) na frente dos da classe 1 (gravam, com
 * `discard`, `alphaTest` ou alpha-to-coverage). O trecho termina onde muda o
 * `renderOrder` (ou o grupo) e em cada item da classe 2, que não sai do lugar:
 * quem não grava profundidade (a cor dos pré-passes em `EqualDepth`, a gêmea
 * do pré-passe sem cor), quem não a testa. A classe 2 é uma barreira porque,
 * num empate exato de profundidade, a ordem decide o pixel: medido no
 * SwiftShader, a cor dos cartões em `EqualDepth` empata com os tufos e a da
 * copa com os troncos, e qualquer lugar fixo para ela trocava um dos dois.
 *
 * O que já depende de ordem fica onde está: os pré-passes (−2) antes das
 * cores, a reserva da grama (−1), o chão (0,5), a água (2, 3) e o céu (1e6) por
 * `renderOrder`; os transparentes têm lista própria e não passam por aqui; o
 * passe de sombra não ordena. O sentido da profundidade não muda.
 *
 * A partição entra no `sort` da lista da cena (`renderer.renderLists`): o
 * `setOpaqueSort` só troca o comparador, e um comparador não sabe onde estão
 * as barreiras sem ver a lista. Custo: um passe linear depois do `sort` do
 * three, com a classe lida uma vez por quadro por material.
 *
 * A classe sai do fragmento COMPILADO (`gl.getShaderSource`, com os `#if`
 * resolvidos pelos `#define` do próprio texto: `temDiscard`): o `discard`
 * entra por `alphaTest`, por `ShaderMaterial` e pelos `onBeforeCompile`
 * (oclusão dos troncos e rochas, casca do relevo, copa T3), e só o programa
 * final sabe. Um `discard` atrás de uniforme (a oclusão desligada) conta: o
 * compilador do driver não sabe que ele não roda. Antes do 1º programa vale o
 * que o material declara (`alphaTest`, `alphaToCoverage`, `fragmentShader`).
 * O fragmento é lido uma vez por programa; o estado, uma vez por quadro.
 */

/** O que o ordenador lê de cada item da lista de opacos do three. */
export interface ItemOrdem {
  id: number;
  groupOrder: number;
  renderOrder: number;
  material: THREE.Material;
  materialVariant?: number;
  z: number;
}

/**
 * 0 = grava e testa profundidade, sem `discard` (vai na frente no trecho);
 * 1 = grava, com `discard`; 2 = não grava ou não testa (barreira: fica no lugar).
 */
export type ClasseOpaco = 0 | 1 | 2;

/** A classe pelo estado do material (lido a cada quadro) e pelo `discard` do programa. */
function classePeloEstado(material: THREE.Material, discard: boolean): ClasseOpaco {
  if (!material.depthWrite || !material.depthTest || !material.colorWrite) return 2;
  if (material.alphaTest > 0 || material.alphaToCoverage) return 1;
  return discard ? 1 : 0;
}

/**
 * O fragmento tem `discard` no código que o pré-processador deixa? O texto do
 * programa traz os trechos do three inteiros (`alphatest_fragment`,
 * `clipping_planes_fragment`, `alphahash_fragment`…) atrás de `#ifdef`; só os
 * `#define` do próprio texto decidem. Comentários não contam. Uma condição que
 * este leitor não entende conta como verdadeira (na dúvida, recortado).
 */
export function temDiscard(fonte: string): boolean {
  const semComentario = fonte.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/\/\/[^\n]*/g, '');
  const defs = new Map<string, string>();
  // Pilha: [esta ramificação vale, alguma ramificação anterior já valeu, o pai vale].
  const pilha: [boolean, boolean, boolean][] = [];
  let ativo = true;
  for (const linha of semComentario.split('\n')) {
    const m = /^\s*#\s*(\w+)\s*(.*)$/.exec(linha);
    if (m) {
      const [, dir, resto] = m;
      if (dir === 'define' && ativo) {
        const d = /^(\w+)(?:\s+(.*))?$/.exec(resto.trim());
        if (d && !resto.trim().startsWith(`${d[1]}(`)) defs.set(d[1], (d[2] ?? '').trim());
      } else if (dir === 'undef' && ativo) {
        defs.delete(resto.trim());
      } else if (dir === 'ifdef' || dir === 'ifndef' || dir === 'if') {
        const v = dir === 'ifdef' ? defs.has(resto.trim()) : dir === 'ifndef' ? !defs.has(resto.trim()) : condicao(resto, defs);
        pilha.push([v, v, ativo]);
        ativo = ativo && v;
      } else if (dir === 'elif' || dir === 'else') {
        const topo = pilha[pilha.length - 1];
        if (!topo) continue;
        const v = !topo[1] && (dir === 'else' || condicao(resto, defs));
        topo[0] = v;
        topo[1] = topo[1] || v;
        ativo = topo[2] && v;
      } else if (dir === 'endif') {
        const topo = pilha.pop();
        if (topo) ativo = topo[2];
      }
      continue;
    }
    if (ativo && /\bdiscard\b/.test(linha)) return true;
  }
  return false;
}

/** Valor de um `#if`/`#elif` (inteiros, `defined`, `! && || == != < > <= >= + - * /`); sem entender, verdadeiro. */
function condicao(expr: string, defs: Map<string, string>): boolean {
  const toks = expr.match(/defined|\w+|&&|\|\||==|!=|<=|>=|[()!<>+\-*/]/g) ?? [];
  let i = 0;
  const falha = (): never => {
    throw new Error('#if');
  };
  const valorDe = (nome: string, fundo = 0): number => {
    if (/^\d+$/.test(nome)) return Number(nome);
    if (!defs.has(nome) || fundo > 8) return 0;
    const v = defs.get(nome)!;
    if (v === '') return 1;
    return /^\d+$/.test(v) ? Number(v) : /^\w+$/.test(v) ? valorDe(v, fundo + 1) : falha();
  };
  const primario = (): number => {
    const t = toks[i++];
    if (t === undefined) return falha();
    if (t === '(') {
      const v = ou();
      if (toks[i++] !== ')') falha();
      return v;
    }
    if (t === '!') return primario() ? 0 : 1;
    if (t === '-') return -primario();
    if (t === 'defined') {
      const par = toks[i] === '(';
      if (par) i++;
      const nome = toks[i++] ?? falha();
      if (par && toks[i++] !== ')') falha();
      return defs.has(nome) ? 1 : 0;
    }
    if (/^\w+$/.test(t)) return valorDe(t);
    return falha();
  };
  const binario = (ops: string[], prox: () => number) => (): number => {
    let v = prox();
    while (ops.includes(toks[i])) {
      const op = toks[i++];
      const w = prox();
      v = op === '*' ? v * w : op === '/' ? (w ? Math.trunc(v / w) : falha()) : op === '+' ? v + w : op === '-' ? v - w
        : op === '<' ? +(v < w) : op === '>' ? +(v > w) : op === '<=' ? +(v <= w) : op === '>=' ? +(v >= w)
        : op === '==' ? +(v === w) : op === '!=' ? +(v !== w) : op === '&&' ? +(!!v && !!w) : +(!!v || !!w);
    }
    return v;
  };
  const mult = binario(['*', '/'], primario);
  const soma = binario(['+', '-'], mult);
  const rel = binario(['<', '>', '<=', '>='], soma);
  const igual = binario(['==', '!='], rel);
  const e = binario(['&&'], igual);
  const ou = binario(['||'], e);
  try {
    const v = ou();
    return i === toks.length ? v !== 0 : true;
  } catch {
    return true;
  }
}

const zeros: ItemOrdem[] = [];
const uns: ItemOrdem[] = [];

/**
 * Parte cada trecho da lista JÁ ordenada pelo three: classe 0 na frente da 1,
 * cada uma na ordem de antes; a classe 2 e a troca de `renderOrder` (ou de
 * grupo) fecham o trecho. No lugar, sem alocar.
 */
export function reordenarOpacos(itens: ItemOrdem[], classe: (m: THREE.Material) => ClasseOpaco): void {
  let ini = 0;
  const n = itens.length;
  const fechar = (fim: number): void => {
    if (zeros.length && uns.length) {
      let k = ini;
      for (const it of zeros) itens[k++] = it;
      for (const it of uns) itens[k++] = it;
    }
    zeros.length = 0;
    uns.length = 0;
    ini = fim;
  };
  for (let i = 0; i < n; i++) {
    const it = itens[i];
    if (i > ini) {
      const ant = itens[i - 1];
      if (it.renderOrder !== ant.renderOrder || it.groupOrder !== ant.groupOrder) fechar(i);
    }
    const c = classe(it.material);
    if (c === 2) {
      fechar(i);
      ini = i + 1;
    } else if (c === 0) {
      zeros.push(it);
    } else {
      uns.push(it);
    }
  }
  fechar(n);
}

interface Memoria {
  programa: unknown;
  discard: boolean;
  quadro: number;
  classe: ClasseOpaco;
}

/** A memória da classe mora no próprio material (símbolo privado; também marca a lista preparada). */
const MEMORIA = Symbol('ordemOpacos');
type ComMemoria = THREE.Material & { [MEMORIA]?: Memoria };

/** A lista de desenho do three (`WebGLRenderLists.get`), no que este módulo usa. */
interface ListaDoThree {
  opaque: ItemOrdem[];
  sort(opaco?: unknown, transparente?: unknown): void;
}

/**
 * A classe de cada material ligada ao `renderer`: refeita uma vez por quadro
 * pelo estado dele (profundidade, `alphaTest`: as chaves dos pré-passes os
 * trocam); o fragmento só é lido quando o programa muda (`renderer.properties`).
 */
export function classeDoRenderer(renderer: THREE.WebGLRenderer): (m: THREE.Material) => ClasseOpaco {
  const gl = renderer.getContext();
  return (material) => {
    const m = material as ComMemoria;
    const quadro = renderer.info.render.frame;
    let mem = m[MEMORIA];
    if (mem && mem.quadro === quadro) return mem.classe;
    const prog = (renderer.properties.get(m) as { currentProgram?: { fragmentShader?: WebGLShader } }).currentProgram;
    if (!mem || mem.programa !== prog || prog === undefined) {
      const fs = prog?.fragmentShader;
      const fonte = fs ? gl.getShaderSource(fs) : null;
      mem = { programa: prog, discard: temDiscard(fonte ?? (m as unknown as THREE.ShaderMaterial).fragmentShader ?? ''), quadro, classe: 0 };
      m[MEMORIA] = mem;
    }
    mem.quadro = quadro;
    mem.classe = classePeloEstado(m, mem.discard);
    return mem.classe;
  };
}

/**
 * Faz o `sort` de uma lista do three partir os trechos depois de ordenar,
 * enquanto `ligada()`. Devolve `false` se a lista já estava preparada.
 */
export function prepararLista(lista: ListaDoThree, classe: (m: THREE.Material) => ClasseOpaco, ligada: () => boolean): boolean {
  const l = lista as ListaDoThree & { [MEMORIA]?: true };
  if (l[MEMORIA]) return false;
  l[MEMORIA] = true;
  const sortDoThree = lista.sort;
  lista.sort = function (opaco?: unknown, transparente?: unknown): void {
    sortDoThree.call(this, opaco, transparente);
    if (ligada() && lista.opaque.length > 1) reordenarOpacos(lista.opaque, classe);
  };
  return true;
}

/**
 * O gancho do quadro (`Pipeline.render`): prepara a lista da cena principal e garante que ela é a do nível 0, a que
 * todos leem no meio do desenho (`renderLists.get(cena, 0)`: a água em 1/3, o animal refletido, a névoa da queda).
 * Um erro no meio de um desenho não desfaz a pilha do three, e ele passaria a usar o nível 1 para sempre: os níveis
 * se contam a partir de onde a pilha está no primeiro desenho do quadro. Na volta do contexto o `renderLists` é
 * outro, e depois do `dispose` a lista é outra: os dois se refazem no quadro seguinte.
 */
export function criarOrdemOpacos(renderer: THREE.WebGLRenderer, ligada: () => boolean): (cena: THREE.Scene) => void {
  const classe = classeDoRenderer(renderer);
  let base = 0, comecou = false;
  return (cena) => {
    const listas = renderer.renderLists as THREE.WebGLRenderLists & { [MEMORIA]?: true };
    if (!listas[MEMORIA]) {
      listas[MEMORIA] = true;
      const getDoThree = listas.get;
      listas.get = (c, nivel) => {
        if (comecou) {
          base = nivel;
          comecou = false;
        }
        return getDoThree.call(listas, c, Math.max(0, nivel - base));
      };
    }
    comecou = false;
    prepararLista(listas.get(cena, 0) as unknown as ListaDoThree, classe, ligada);
    comecou = true;
  };
}
