/**
 * Papel do main.ts MEIO MIGRADO (§9): água, fogo e fauna já são sistemas; o resto é `let` daqui, e `jogo` é um objeto só.
 * O campo já tem a forma que o dono vai ter (`clima.chuva`): migrar o clima troca a linha dele, e quem lê não muda.
 */
import type { EstadoClima } from '@web/sim/clima';
import { F } from '@web/registro_desempenho';
import { nascerMundo, type Casca, type Restos } from './lista';
import { criarAvisador, criarMarcas, criarPreparador, janelaPronta, trocarJanela } from './nucleo';
import type { CopasMudaram, Janela, Jogo, Mutavel, Preparo, QuadroDoLaco, Salto, Sistema, Tela } from './tipos';

/** O que o central ainda guarda (no jogo, `let` do topo; aqui vem de fora). */
export type Velho = Mutavel<Pick<Jogo, 'cena' | 'toque' | 'mudancas' | 'chao' | 'streaming' | 'tempo' | 'vento' | 'sopro' | 'ceu' | 'corpo' | 'alvos'
  | 'sobrevivencia' | 'habilidades' | 'frutos'>>;
/** As linhas que ainda são funções do central, menos as duas que mexem nos `let` abaixo. */
export type Linhas = Omit<Restos, 'clima' | 'streaming'> & { readonly streaming: Omit<Restos['streaming'], 'trocar' | 'preparar'> };
export interface Laco {
  emSalto(): boolean;
  /** Gestos e teclado; devolve a escala do tempo: a câmera lenta depende do dedo DESTE quadro (main 4248), então a entrada roda antes de haver `q`. */
  entrada(agora: number): number;
  climaDe(j: Jogo): EstadoClima;
  /** A janela que o corpo pediu, se já pode trocar, e o salto, se ele saiu dela. */
  pedida(): Preparo | null; saltou(): Salto | null; cabeTrocar(): boolean;
  fechar(): void;
}

export function ligarCentral(casca: Casca, velho: Velho, linhas: Linhas, laco: Laco) {
  // --- ainda do central ---
  let climaAgora: EstadoClima | null = null;
  let janela: Janela | null = null;
  let preparador: ReturnType<typeof criarPreparador> | null = null;
  let last = 0;
  const restos: Restos = {
    ...linhas,
    clima: { passo: () => { climaAgora = laco.climaDe(jogo); } },
    streaming: { ...linhas.streaming, trocar: () => trocar(), preparar: () => preparar() },
  };

  // --- `jogo`: um objeto só, getter para o que troca. Nunca `{ ...jogo }`: o espalhar lê os getters uma vez e congela tudo ---
  const jogo: Jogo = {
    palco: casca.palco.cena, pipeline: casca.palco.pipeline, camera: casca.camera.rig, medicao: casca.medicao.registro,
    get janela() { if (!janela) throw new Error('jogo.janela lida antes da primeira janela'); return janela; },
    clima: { get agora() { return climaAgora; }, get chuva() { return climaAgora?.chuva ?? 0; } },
    get cena() { return velho.cena; }, get toque() { return velho.toque; }, get mudancas() { return velho.mudancas; }, get chao() { return velho.chao; },
    get streaming() { return velho.streaming; }, get tempo() { return velho.tempo; }, get vento() { return velho.vento; }, get sopro() { return velho.sopro; },
    get ceu() { return velho.ceu; }, get corpo() { return velho.corpo; }, get alvos() { return velho.alvos; }, get frutos() { return velho.frutos; },
    get sobrevivencia() { return velho.sobrevivencia; }, get habilidades() { return velho.habilidades; },
    avisar: criarAvisador(() => todos),
    // migrados: lidos do `const` abaixo. Fábrica que os leia na hora quebra no boot (`mundo` ainda não existe), em vez de guardar `undefined`.
    get agua() { return mundo.agua; }, get fogo() { return mundo.fogo; }, get fauna() { return mundo.fauna; },
  };
  const mundo = nascerMundo(jogo, restos, criarMarcas(casca.medicao.registro, () => performance.now()));
  const todos: readonly Sistema[] = [...casca.sistemas, ...mundo.sistemas];

  /** O boot, na ordem que os papéis pedem: save, primeira janela, tela, copas, aquecer. */
  function abrir(em: Preparo, guardado: Readonly<Record<string, unknown>>, tela: Tela, copas: CopasMudaram): void {
    for (const { save } of todos) if (save && save.chave in guardado) save.ler(guardado[save.chave]);
    for (const x of todos) x.preparar?.(em);
    janela = janelaPronta(em);
    for (const x of todos) x.tela?.(tela);
    jogo.avisar.copas(copas); // não há aviso de `janela` no nascimento (não há `antes`), mas a lista de copas só chega por aqui
    for (const x of todos) x.aquecer?.(casca.palco.cena);
  }
  function preparar(): void {
    const em = laco.pedida();
    if (!em) preparador = null;
    else if (preparador?.em !== em) preparador = criarPreparador(() => todos, em);
    preparador?.passo();
  }
  function trocar(): void {
    const agora = preparador?.pronta();
    if (!agora || !janela || !laco.cabeTrocar()) return;
    trocarJanela({ sistemas: todos, avisar: jogo.avisar, antes: janela, agora, salto: laco.saltou(), por: (j) => { janela = j; } });
    preparador = null;
  }

  const q: QuadroDoLaco = { real: 0, dt: 0, tempo: 0, calendario: 0, agora: 0 };
  function quadro(agora: number): void {
    q.real = Math.min(0.1, Math.max(0.0001, (agora - last) / 1000));
    q.agora = last = agora;
    if (laco.emSalto()) { trocar(); linhas.streaming.descartar(q); preparar(); return; } // main 4169: atrás da tela, só a janela anda
    q.dt = q.real * laco.entrada(agora);
    q.tempo += q.dt;
    q.calendario = velho.tempo.segundosDeJogo(q.dt);
    casca.medicao.registro.marca(F.entrada);
    mundo.quadro(q);
    casca.palco.pipeline.render(casca.palco.cena, casca.camera.rig.camera);
    casca.medicao.registro.marca(F.render);
    laco.fechar();
  }
  return { jogo, mundo, abrir, quadro };
}
