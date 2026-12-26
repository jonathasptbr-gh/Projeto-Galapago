import type * as THREE from 'three';

/*
 * LISTA PLANA DO QUE OS CORTES DA TELA E A SOMBRA OLHAM (DS27).
 *
 * A gêmea indexada, o recorte da flora, o da grama, o dos frutos e o passe de
 * sombra precisam, a cada quadro, das malhas DELES que o three vai visitar. Percorrer a cena (ou a
 * lista de todas as malhas vivas, subindo pelos pais de cada uma) custa mais
 * que os próprios cortes. Aqui cada chunk é um RAMO com a lista das suas
 * malhas, por tipo, e dos grupos entre ela e a raiz; o resto da cena é outro
 * ramo. A visibilidade se lê na hora; a lista só se refaz quando algo entra ou
 * sai do ramo (os eventos do three em todo nó dele).
 *
 * Quem registra uma malha a registra ANTES de a pôr na cena; a que se descarta
 * sem sair dela, o tipo ignora (`RecorteMalha.vivo`).
 */

/** Um tipo de malha: o que o corte guarda dela, ou `null` se não é dele. */
export interface TipoDeMalha<T> {
  readonly id: number;
  readonly de: (o: THREE.Object3D) => T | null;
}

const tipos: (TipoDeMalha<unknown> | null)[] = [];
/** Sobe quando nasce ou sai um tipo: a lista feita antes disso não vale mais. */
let geracao = 0;

export function novoTipo<T>(de: (o: THREE.Object3D) => T | null): TipoDeMalha<T> {
  const livre = tipos.indexOf(null), t = { id: livre < 0 ? tipos.length : livre, de };
  tipos[t.id] = t;
  geracao++;
  return t;
}

/** O tipo que só serve por um tempo sai: as listas se refazem sem ele, no próximo percurso, e o lugar dele fica livre. */
export function tirarTipo(t: TipoDeMalha<unknown>): void {
  if (tipos[t.id] !== t) return;
  tipos[t.id] = null;
  geracao++;
}

interface Item {
  valor: unknown;
  /** Os grupos entre a malha e a raiz do ramo (as duas fora). */
  pais: THREE.Object3D[];
}

interface Ramo {
  sujo: boolean;
  geracao: number;
  /** Por tipo. */
  itens: Item[][];
  /** Os grupos cujos filhos são ramos próprios. */
  divididos: Item[];
  ouvidos: THREE.Object3D[];
  marcar: () => void;
}

const ramos = new WeakMap<THREE.Object3D, Ramo>();
const divisores = new WeakSet<THREE.Object3D>();

/** Cada filho de `grupo` passa a ter a sua lista (os chunks): um que entra não refaz a dos outros. */
export function dividirEmRamos(grupo: THREE.Object3D): void {
  divisores.add(grupo);
}

export const estadoPercurso = {
  /** Listas refeitas desde o começo. */
  refeitas: 0,
  /**
   * Compara cada lista com o percurso inteiro da cena; `divergencias` tem de ser 0.
   * @soTeste prova que nenhuma malha fica de fora; no jogo só se liga pelo console.
   */
  conferir: false,
  conferidas: 0,
  divergencias: 0,
};

const SEM_PAIS: THREE.Object3D[] = [];

function visitar(r: Ramo, o: THREE.Object3D, pais: THREE.Object3D[], raiz: boolean): void {
  if (!raiz && divisores.has(o)) {
    r.divididos.push({ valor: o, pais });
    return;
  }
  o.addEventListener('childadded', r.marcar);
  o.addEventListener('childremoved', r.marcar);
  r.ouvidos.push(o);
  for (let t = 0; t < tipos.length; t++) {
    const valor = tipos[t]?.de(o) ?? null;
    if (valor !== null) (r.itens[t] ??= []).push({ valor, pais });
  }
  if (o.children.length === 0) return;
  const dentro = raiz ? SEM_PAIS : [...pais, o];
  for (const filho of o.children) visitar(r, filho, dentro, false);
}

function ramoDe(raiz: THREE.Object3D): Ramo {
  let r = ramos.get(raiz);
  if (r === undefined) {
    const novo: Ramo = { sujo: true, geracao, itens: [], divididos: [], ouvidos: [], marcar: () => { novo.sujo = true; } };
    ramos.set(raiz, (r = novo));
  }
  if (!r.sujo && r.geracao === geracao) return r;
  for (const o of r.ouvidos) {
    o.removeEventListener('childadded', r.marcar);
    o.removeEventListener('childremoved', r.marcar);
  }
  r.ouvidos.length = r.itens.length = r.divididos.length = 0;
  r.sujo = false;
  r.geracao = geracao;
  visitar(r, raiz, SEM_PAIS, true);
  estadoPercurso.refeitas++;
  return r;
}

/** DS23: a lista de um chunk ainda escondido, antes de ele entrar na cena; entrar nela não a refaz. */
export function adiantarRamo(raiz: THREE.Object3D): void {
  ramoDe(raiz);
}

function todosVisiveis(pais: readonly THREE.Object3D[]): boolean {
  for (let i = 0; i < pais.length; i++) if (!pais[i].visible) return false;
  return true;
}

function noRamo<T>(raiz: THREE.Object3D, tipo: TipoDeMalha<T>, f: (valor: T) => void): void {
  if (!raiz.visible) {
    const v = tipo.de(raiz);
    if (v !== null) f(v);
    return;
  }
  const r = ramoDe(raiz), itens = r.itens[tipo.id];
  if (itens !== undefined) {
    for (let i = 0; i < itens.length; i++) if (todosVisiveis(itens[i].pais)) f(itens[i].valor as T);
  }
  for (const d of r.divididos) {
    const grupo = d.valor as THREE.Object3D;
    if (!todosVisiveis(d.pais)) continue;
    if (!grupo.visible) {
      const v = tipo.de(grupo);
      if (v !== null) f(v);
      continue;
    }
    for (let i = 0; i < grupo.children.length; i++) noRamo(grupo.children[i], tipo, f);
  }
}

/** Chama `f` para cada malha do tipo sob `cena` com todos os pais visíveis (a própria pode estar escondida). */
export function percorrerTipo<T>(cena: THREE.Object3D, tipo: TipoDeMalha<T>, f: (valor: T) => void): void {
  if (estadoPercurso.conferir) conferirTipo(cena, tipo);
  noRamo(cena, tipo, f);
}

function conferirTipo<T>(cena: THREE.Object3D, tipo: TipoDeMalha<T>): void {
  const faltam = new Set<T>();
  const descer = (o: THREE.Object3D): void => {
    const v = tipo.de(o);
    if (v !== null) faltam.add(v);
    if (o.visible) for (const filho of o.children) descer(filho);
  };
  descer(cena);
  noRamo(cena, tipo, (v) => {
    if (!faltam.delete(v)) estadoPercurso.divergencias++;
  });
  estadoPercurso.divergencias += faltam.size;
  estadoPercurso.conferidas++;
}
