/**
 * Mini-roteiro em Node do núcleo da v2, com sistemas de mentira. Compilar e rodar: node --expose-gc ../roda_v2/compila_e_roda.mjs
 * Cada prova tem o seu contraexemplo: o jeito errado, que tem de dar outro resultado.
 */
import { criarAvisador, criarPreparador, trocarJanela } from './nucleo.ts';
import type { Avisar, CopasMudaram, RelevoMudou, Janela, Jogo, Mudou, Preparo, Quadro, QuadroDoLaco, Sistema } from './tipos.ts';

const nada = { janela: 'não o afeta', salto: 'não o afeta', relevo: 'não o afeta', queimada: 'não o afeta', copas: 'não o afeta', lajes: 'não o afeta' } as const satisfies Mudou;
/** Só os campos que a prova usa. */
const parte = <T>(o: Partial<T>): T => o as T;
const placar = { ok: 0, falhas: [] as string[] };
function confere(nome: string, veio: unknown, espera: unknown): void {
  const a = JSON.stringify(veio), b = JSON.stringify(espera);
  if (a === b) { placar.ok++; console.log('ok   ', nome, a); } else { placar.falhas.push(nome); console.log('FALHA', nome, '\n   veio  ', a, '\n   espera', b); }
}
const janelaEm = (x: number): Janela => parte<Janela>({ origem: { x, y: 0 } });
const selo = parte<RelevoMudou['selo']>({ x: 1, z: 2, raio: 3 });
const copas: CopasMudaram = { todas: [], peloRelevo: true };

// 1. O aviso chega a todos, na ordem de nascer; o que nasce dentro de outro espera; a resposta que quebra não cala os seguintes.
{
  const ouviu: string[] = [];
  const s = { quebra: false };
  const avisar: Avisar = criarAvisador(() => sistemas);
  const conta = (nome: string): Sistema => ({ mudou: { ...nada, relevo: () => { ouviu.push(nome + ':relevo'); }, copas: () => { ouviu.push(nome + ':copas'); }, queimada: () => { ouviu.push(nome + ':queimada'); } } });
  const fogo: Sistema = { mudou: { ...nada,
    relevo: () => { ouviu.push('fogo:relevo'); if (s.quebra) throw new Error('de propósito'); },
    copas: () => { ouviu.push('fogo:copas'); avisar.queimada({ comCopa: [], refazerChao: true }); } } };
  const sistemas: readonly Sistema[] = [conta('a'), fogo, { mudou: nada }, conta('b')];
  avisar.relevo({ selo, emPreparo: [] });
  confere('1a relevo a todos, na ordem de nascer', ouviu.splice(0), ['a:relevo', 'fogo:relevo', 'b:relevo']);
  avisar.copas(copas);
  confere('1b aviso dentro de aviso espera o último', ouviu.splice(0), ['a:copas', 'fogo:copas', 'b:copas', 'a:queimada', 'b:queimada']);
  s.quebra = true;
  try { avisar.relevo({ selo, emPreparo: [] }); } catch { ouviu.push('erro subiu'); }
  s.quebra = false;
  avisar.relevo({ selo, emPreparo: [] });
  confere('1c depois de uma resposta que quebra, o próximo aviso chega', ouviu, ['a:relevo', 'fogo:relevo', 'erro subiu', 'a:relevo', 'fogo:relevo', 'b:relevo']);
}

// 2. A fila do dono: esvaziada depois do último leitor, o pedido feito mais tarde no quadro vale no seguinte.
function abalos(esvazia: 'depois do último leitor' | 'fim do quadro' | 'antes de ler'): string[] {
  const fila: string[] = [], viu: string[] = [];
  const fauna = {
    mudou: nada, abalar: (t: string) => { fila.push(t); },
    micro(n: number) { if (esvazia === 'antes de ler') fila.length = 0; for (const t of fila) viu.push(`q${n} micro ${t}`); },
    cenario(n: number) { for (const t of fila) viu.push(`q${n} cenário ${t}`); if (esvazia === 'depois do último leitor') fila.length = 0; },
  } satisfies Sistema & Record<string, unknown>;
  for (let n = 1; n <= 3; n++) {
    if (n === 1) fauna.abalar('vento');   // antes dos leitores (main 4306)
    fauna.micro(n);
    fauna.cenario(n);
    if (n === 1) fauna.abalar('cratera'); // depois deles (main 4341)
    if (esvazia === 'fim do quadro') fila.length = 0;
  }
  return viu;
}
confere('2a esvaziada depois do último leitor', abalos('depois do último leitor'), ['q1 micro vento', 'q1 cenário vento', 'q2 micro cratera', 'q2 cenário cratera']);
confere('2b contraexemplo: no fim do quadro a cratera some', abalos('fim do quadro'), ['q1 micro vento', 'q1 cenário vento']);
confere('2c contraexemplo: no começo do momento some tudo', abalos('antes de ler'), []);
{ // Fila que só o dono lê: esvazia no começo do momento dele, e o pedido de antes vale no mesmo quadro (a corrida e a água).
  const fila: number[] = [], agua = { nivel: 0, passo() { for (const v of fila.splice(0)) this.nivel += v; } };
  const medido: number[] = [];
  for (let n = 1; n <= 2; n++) { if (n === 1) fila.push(5); medido.push(agua.nivel); agua.passo(); medido.push(agua.nivel); }
  confere('2d fila lida só pelo dono: ao pedir ainda não se vê; depois do passo dele, sim', medido, [0, 5, 5, 5]);
}

// 3. A troca: rebase de todos, janela nova no lugar, `janela`, e por fim `salto`; ninguém fica com a velha.
function trocas(jeito: 'lê de jogo' | 'desestrutura na fábrica' | 'guarda o aviso') {
  const passos: string[] = [];
  let janela = janelaEm(0);
  const jogo: Pick<Jogo, 'janela'> = { get janela() { return janela; } };
  const criar = (j: Pick<Jogo, 'janela'>) => {
    const presa = jeito === 'desestrutura na fábrica' ? j.janela : null;
    const s = { px: 100, aviso: null as unknown };
    return {
      mudou: { ...nada, janela: (a) => { passos.push(`janela px=${s.px} jogo=${j.janela.origem.x}`); if (jeito === 'guarda o aviso') s.aviso = a; }, salto: () => { passos.push('salto'); } },
      rebase(dx) { s.px -= dx; passos.push(`rebase jogo=${j.janela.origem.x}`); },
      origem: () => (presa ?? j.janela).origem.x,
      preso: () => s.aviso !== null,
    } satisfies Sistema & Record<string, unknown>;
  };
  const a = criar(jogo), b = criar(jogo), sistemas: readonly Sistema[] = [a, b], avisar = criarAvisador(() => sistemas);
  const velha = new WeakRef(janela);
  trocarJanela({ sistemas, avisar, antes: janela, agora: janelaEm(32), salto: { de: { x: 0, z: 0 }, para: { x: 90, z: 0 } }, por: (j) => { janela = j; } });
  return { passos, le: [a.origem(), b.origem()], velha, vivos: [a, b, avisar] };
}
const certo = trocas('lê de jogo'), preso = trocas('desestrutura na fábrica'), guardado = trocas('guarda o aviso');
confere('3a a ordem da troca', certo.passos, ['rebase jogo=0', 'rebase jogo=0', 'janela px=68 jogo=32', 'janela px=68 jogo=32', 'salto', 'salto']);
confere('3b quem lê de `jogo` vê a nova', certo.le, [32, 32]);
confere('3c contraexemplo: quem desestrutura na fábrica fica na velha', preso.le, [0, 0]);

// 4. O preparo: uma etapa por quadro; a parte invalidada no meio (um selo) se refaz antes da troca.
{
  const feitos: string[] = [];
  const passo = <K extends 'mundo' | 'superficie' | 'agua' | 'fogo'>(k: K, novo: () => Preparo[K]): Sistema => ({ mudou: nada, preparar(em) { if (!em[k]) { em[k] = novo(); feitos.push(k); } } });
  const em = parte<Preparo>({ mapa: parte<Preparo['mapa']>({ origem: [32, 0] }), mundo: null, superficie: null, agua: null, fogo: null });
  const p = criarPreparador(() => [passo('mundo', () => parte({})), passo('superficie', () => parte({})), passo('agua', () => parte({})), { mudou: nada }, passo('fogo', () => parte({}))], em);
  const prontaEm: boolean[] = [];
  for (let n = 1; n <= 10; n++) { p.passo(); if (n === 4) em.fogo = null; prontaEm.push(p.pronta() !== null); }
  confere('4 o fogo invalidado se refaz antes de a janela ficar pronta', [feitos, prontaEm.indexOf(true) + 1], [['mundo', 'superficie', 'agua', 'fogo', 'fogo'], 8]);
}

// 5. `jogo` de um objeto só: leitura viva, e a fábrica que lê cedo quebra no boot.
{
  let climaAgora: { chuva: number } | null = null;
  const jogo = { clima: { get chuva() { return climaAgora?.chuva ?? 0; } }, get fogo() { return mundo.fogo; } };
  const nascer = (cedo: boolean) => ({ fogo: { quantas: () => 7 }, le: cedo ? jogo.fogo.quantas() : 0 });
  let erro = '';
  const tentar = (): { fogo: { quantas(): number }; le: number } => { try { return nascer(true); } catch (e) { erro = e instanceof Error ? e.name : '?'; return nascer(false); } };
  const mundo: ReturnType<typeof tentar> = tentar();
  confere('5a fábrica que lê o irmão cedo quebra no boot', erro, 'ReferenceError');
  const espalhado = { ...jogo.clima };
  climaAgora = { chuva: 0.5 };
  confere('5b a leitura é viva; `{ ...jogo }` congela', [jogo.clima.chuva, espalhado.chuva, jogo.fogo.quantas()], [0.5, 0, 7]);
}

// 6. O quadro é um objeto só: quem o guarda vê o seguinte.
{
  const q: QuadroDoLaco = { real: 0, dt: 0, tempo: 0, calendario: 0, agora: 0 }, guardados: Quadro[] = [], numeros: number[] = [];
  for (let n = 1; n <= 2; n++) { q.tempo = n; guardados.push(q); numeros.push(q.tempo); }
  confere('6 contraexemplo: guardar `q` guarda o quadro seguinte', [guardados.map((x) => x.tempo), numeros], [[2, 2], [1, 2]]);
}

// 3d. A velha é solta (precisa de `--expose-gc`): `WeakRef` vazio depois da coleta, com os sistemas vivos.
const { gc } = globalThis as { gc?: () => void };
if (!gc) throw new Error('rodar com --expose-gc');
await new Promise((r) => setTimeout(r, 0));
gc();
confere('3d a janela velha é solta; contraexemplos a prendem', [certo, preso, guardado].map((t) => t.velha.deref() !== undefined), [false, true, true]);
confere('(os sistemas seguem vivos na coleta)', [certo, preso, guardado].map((t) => t.vivos.length), [3, 3, 3]);

console.log(`\n${placar.ok} ok, ${placar.falhas.length} falhas`);
if (placar.falhas.length) throw new Error(placar.falhas.join('; '));
