/**
 * Papel de web/src/sistemas/lista.ts (§2): cria e chama, mais nada. O laço inteiro de hoje, na ordem de hoje; o número é a linha de main.ts.
 * `r` são os RESTOS: o que ainda não migrou, recebido do central. Migrar um sistema troca `r.x` pela linha em que ele nasce.
 */
import type { HudCallbacks } from '@web/hud';
import { E, F } from '@web/registro_desempenho';
import type { AlvoReativo } from '@web/sim/alvos';
import { criarAgua } from './agua/agua';
import { criarContatoDaAgua } from './agua/agua_contato';
import { criarVistaDaAgua } from './agua/agua_vista';
import { criarCorpoNaAgua, criarGramaNaAgua } from './agua/vizinhos';
import { criarCamera, criarHud, criarMedicao, criarPalco } from './casca';
import { criarFauna } from './fauna/fauna';
import { criarFogo } from './fogo/fogo';
import type { Marcas } from './nucleo';
import type { FatosDoCorpo, Jogo, Quadro, Sistema } from './tipos';

export function nascerCasca(canvas: HTMLCanvasElement, botoes: HudCallbacks) {
  const palco = criarPalco(canvas);
  const camera = criarCamera();
  const hud = criarHud(botoes);
  const medicao = criarMedicao();
  const sistemas: readonly Sistema[] = [palco, camera, hud, medicao];
  return { sistemas, palco, camera, hud, medicao };
}
export type Casca = ReturnType<typeof nascerCasca>;

type P = (q: Quadro) => void;
type ComFatos = (q: Quadro, fatos: FatosDoCorpo) => void;
/** O que a batida numa árvore passa aos frutos, no mesmo quadro (m). */
export interface Batida { readonly x: number; readonly z: number }
/** Onde ela foi desenhada, que a câmera segue. */
export interface Vista { readonly x: number; readonly z: number; readonly chaoY: number }
export interface Restos {
  /** O que o central ainda guarda também responde a `mudou`: herança da `Mundo` e da superfície, partículas na queimada. */
  readonly sistema: Sistema;
  readonly corpo: { contato: P; passo: P; blocos: P; marca(miras: readonly AlvoReativo[]): void; fatos(): FatosDoCorpo };
  readonly sobrevivencia: { passo: P; gastos(f: FatosDoCorpo): void; tiro(f: FatosDoCorpo): void }; readonly barra: { passo: P };
  readonly streaming: { trocar: P; descartar: P; refazer: P; preparar: P; refazerDeNovo: P; descartarDeNovo: P };
  readonly arvores: { batida(f: FatosDoCorpo): Batida | null }; readonly frutos: { passo(q: Quadro, b: Batida | null): void };
  readonly relevo: { cratera: ComFatos }; readonly caminho: { passo: P };
  readonly animal: { passo(q: Quadro): Vista }; readonly camera: { passo(q: Quadro, v: Vista): void }; readonly oclusao: { passo(q: Quadro, v: Vista): void };
  readonly tempo: { passo: P }; readonly clima: { passo: P }; readonly ceu: { passo: P }; readonly folhagem: { passo: P }; readonly superficie: { passo: P };
  readonly grama: { estacao: P; passagem: P }; readonly caminhoNaTela: { passo: P };
  readonly vento: { bote: ComFatos; passo: P; desenho: P }; readonly pedras: { passo: P }; readonly folhasDoChao: { passo: P }; readonly pegadas: { passo: P };
  readonly particulas: { passo: P }; readonly nuvens: { passo: P }; readonly nuvemDaCratera: { passo: P };
  readonly estilo: { passo: P }; readonly som: { passo: ComFatos };
}

export function nascerMundo(jogo: Jogo, r: Restos, { fase, etapa }: Marcas) {
  const corpoNaAgua = criarCorpoNaAgua(jogo);
  const agua = criarAgua(jogo);
  const fogo = criarFogo(jogo);
  const fauna = criarFauna(jogo);
  const gramaNaAgua = criarGramaNaAgua(jogo);
  const contatoDaAgua = criarContatoDaAgua(jogo);
  const vistaDaAgua = criarVistaDaAgua(jogo);
  /** A ordem de nascer é a de `preparar` e a de ouvir: os restos primeiro (a `Mundo` põe os selos no mapa que os outros leem). */
  const sistemas: readonly Sistema[] = [r.sistema, corpoNaAgua, agua, fogo, fauna, gramaNaAgua, contatoDaAgua, vistaDaAgua];

  function quadro(q: Quadro): void {
    corpoNaAgua.sustenta();            // 4256
    r.corpo.contato(q);                // 4256
    r.corpo.passo(q);                  // 4257
    r.sobrevivencia.passo(q);          // 4262
    r.barra.passo(q);                  // 4267
    r.corpo.blocos(q);                 // 4269
    fauna.passoDoPerigo(q);            // 4271
    const miras = fauna.miras();       // 4272
    r.corpo.marca(miras);              // 4272
    fase(F.corpo);
    r.streaming.trocar(q);             // 4277; daqui para baixo, `jogo.janela` é a nova
    fase(F.janela);
    r.streaming.descartar(q);          // 4284
    fase(F.descarte);
    r.streaming.refazer(q);            // 4287
    fase(F.refeitos);
    r.streaming.preparar(q);           // 4289
    fase(F.preparo);
    r.streaming.refazerDeNovo(q);      // 4292
    fase(F.refeitos);
    r.streaming.descartarDeNovo(q);    // 4294
    fase(F.descarte);
    const fatos = r.corpo.fatos();     // 4299 e 4345: em metros, já na janela nova
    r.sobrevivencia.gastos(fatos);     // 4303
    r.vento.bote(q, fatos);            // 4306
    const batida = r.arvores.batida(fatos); // 4309
    r.frutos.passo(q, batida);         // 4318
    etapa(E.vida_eventos);
    fauna.passoDaMicro(q, fatos);      // 4321
    etapa(E.vida_micro);
    fauna.passoDoCenario(q);           // 4325; esvazia a fila de abalos: o último leitor
    etapa(E.vida_cenario);
    fase(F.vida);
    fauna.golpes(fatos);               // 4328
    r.relevo.cratera(q, fatos);        // 4341; o abalo daqui para baixo vale no quadro seguinte
    r.sobrevivencia.tiro(fatos);       // 4344
    fogo.impactos(fatos.impactos);     // 4345
    fase(F.acoes);
    contatoDaAgua.corrida(q);          // 4355
    agua.passo(q);                     // 4356
    etapa(E.agua_passo);
    vistaDaAgua.pocas(q);              // 4371
    gramaNaAgua.beira();               // 4386
    etapa(E.agua_pocas);
    fase(F.agua);
    fogo.passo(q);                     // 4390
    fogo.desenho(q);
    fogo.copas(q);                     // 4391
    fase(F.fogo);
    r.caminho.passo(q);                // 4398
    fase(F.caminho);
    const vista = r.animal.passo(q);   // syncViews, 3875 a 3925
    fase(F.lobo);
    r.camera.passo(q, vista);          // 3927 a 3999
    r.oclusao.passo(q, vista);         // 4000 a 4024
    fase(F.camera);
    r.tempo.passo(q);                  // 4405
    r.clima.passo(q);                  // 4408
    r.ceu.passo(q);                    // 4409 a 4428
    r.folhagem.passo(q);               // 4434 a 4450
    fase(F.ceu);
    r.superficie.passo(q);             // 4452 a 4488
    fase(F.superficie);
    r.grama.estacao(q);                // 4493
    r.caminhoNaTela.passo(q);          // 4495
    r.vento.passo(q);                  // 4498 a 4570
    fase(F.vento);
    r.grama.passagem(q);               // 4573
    r.pedras.passo(q);                 // 4581
    r.folhasDoChao.passo(q);           // 4586
    r.pegadas.passo(q);                // 4587
    fase(F.pegadas);
    r.particulas.passo(q);             // 4589
    r.vento.desenho(q);                // 4602
    fase(F.particulas);
    r.nuvens.passo(q);                 // 4608
    vistaDaAgua.luz(q);                // 4619
    etapa(E.agua_luz);
    const rastro = contatoDaAgua.passo(q, fatos); // 1524 a 1565
    gramaNaAgua.boia(q, rastro);       // 1568
    vistaDaAgua.fluidez(q, rastro);    // 1577
    contatoDaAgua.desenho(q);          // 1579
    r.nuvemDaCratera.passo(q);         // 1581
    etapa(E.agua_fluidez);
    fase(F.luz_agua);
    r.estilo.passo(q);
    r.som.passo(q, fatos);
    fase(F.estilo);
  }
  return { sistemas, agua, fogo, fauna, quadro };
}
