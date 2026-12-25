/**
 * DS21 — a janela da abertura guardada no aparelho (IndexedDB): o que o Worker
 * calcula é sempre igual para o mesmo código, a mesma semente, o mesmo canto e
 * os mesmos selos, então quem volta ao mesmo lugar lê em vez de esperar.
 *
 * Não é save nem escolha: é cálculo que se refaz. A chave traz o nome do
 * arquivo do Worker, que muda com o código e os dados dele (o hash do build);
 * qualquer falha (sem IndexedDB, cota, outra aba) é como não ter nada guardado.
 * No dev o nome não tem hash e nada se guarda (`main`).
 */
import { gravarPreferencia, lerPreferencia } from './armazenamento';
import type { GuardaDoBoot } from './preparo_boot';
import { inicioDoMundo, semearInicio } from './sim/mapa/inicio';

const BANCO = 'galapago-janelas';
const LOJA = 'partes';
/** As janelas guardadas, da mais nova à mais velha. */
const ORDEM = 'ordem';
/** Janelas que ficam (o jogo, o mundo de ensaio e mais uma). */
export const TETO_JANELAS = 3;
/** Banco que não abre neste tempo (ms) não segura a abertura; a leitura tem mais, porque divide a thread com a simulação. */
const PRAZO_ABRIR_MS = 1500;
const PRAZO_LER_MS = 5000;

const noPrazo = <T>(p: Promise<T>, ms: number): Promise<T | null> =>
  Promise.race([p, new Promise<null>((r) => { setTimeout(() => r(null), ms); })]);

const pedido = <T>(r: IDBRequest<T>): Promise<T> => new Promise((ok, falha) => {
  r.onsuccess = () => ok(r.result);
  r.onerror = () => falha(r.error ?? new Error('IndexedDB'));
});

let banco: Promise<IDBDatabase | null> | null = null;
let aberto: IDBDatabase | null = null;
function abrir(): Promise<IDBDatabase | null> {
  banco ??= (async () => {
    const r = indexedDB.open(BANCO, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(LOJA);
    aberto = await pedido(r);
    aberto.onversionchange = () => aberto?.close();
    return aberto;
  })().catch(() => null);
  return banco;
}

/** Põe a janela na frente (lida ou gravada) e apaga as que sobram. */
function usar(loja: IDBObjectStore, janela: string): void {
  const lista = loja.get(ORDEM);
  lista.onsuccess = () => {
    const { fica, sai } = novaOrdem((lista.result as string[] | undefined) ?? [], janela);
    loja.put(fica, ORDEM);
    for (const j of sai) loja.delete(IDBKeyRange.bound([j], [j, []]));
  };
}

/** A janela entra na frente; as que passam do teto saem. */
export function novaOrdem(antes: readonly string[], janela: string): { fica: string[]; sai: string[] } {
  const todas = [janela, ...antes.filter((j) => j !== janela)];
  return { fica: todas.slice(0, TETO_JANELAS), sai: todas.slice(TETO_JANELAS) };
}

/** A guarda de uma janela; `janela` identifica tudo o que muda o resultado. */
export function guardaDaJanela(janela: string): GuardaDoBoot {
  void abrir();
  return {
    async ler(parte) {
      const db = await noPrazo(abrir(), PRAZO_ABRIR_MS);
      if (!db) return null;
      const lido = await noPrazo(pedido(db.transaction(LOJA, 'readonly').objectStore(LOJA).get([janela, parte])), PRAZO_LER_MS);
      if (lido) usar(db.transaction(LOJA, 'readwrite').objectStore(LOJA), janela);
      return lido;
    },
    guardar(parte, valor) {
      // Sem o banco já aberto não há como copiar na hora: fica para a próxima visita.
      if (!aberto) return;
      try {
        const loja = aberto.transaction(LOJA, 'readwrite').objectStore(LOJA);
        loja.put(valor, [janela, parte]);
        usar(loja, janela);
      } catch (erro) {
        console.warn('GALAPAGO_JANELA_GUARDADA', erro instanceof Error ? erro.message : String(erro));
      }
    },
  };
}

const CHAVE_INICIO = 'galapago-inicio';
/** O começo do mundo desta versão do jogo, lido se já foi buscado (a busca leva ~0,6 s na thread principal). */
export function lembrarInicio(build: string, semente: number): void {
  const [b, s, x, z] = (lerPreferencia(CHAVE_INICIO) ?? '').split(' ');
  if (b === build && Number(s) === semente && Number.isInteger(Number(x || NaN)) && Number.isInteger(Number(z || NaN))) semearInicio(semente, [Number(x), Number(z)]);
  else gravarPreferencia(CHAVE_INICIO, [build, semente, ...inicioDoMundo(semente)].join(' '));
}
