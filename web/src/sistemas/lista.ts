/**
 * A LISTA (`docs/guias/sistema.md`): os sistemas, na ordem em que nascem, e o quadro, na ordem em que anda. Cria e chama, mais
 * nada. Sistema novo entra aqui; `r` são as linhas que ainda moram no `main.ts`.
 */
import { E, F } from '../registro_desempenho';
import type { Marcas, Nascimento } from '../nucleo';
import { criarCaminho } from './caminho';
import { criarCamera } from './camera';
import { criarCamuflagem } from './camuflagem';
import { criarCascos } from './cascos';
import { criarChama } from './chama';
import { criarChao } from './chao';
import { criarCorte } from './corte';
import { criarCriatura } from './criatura';
import { criarElemento } from './elemento';
import { criarEntrada } from './entrada';
import { criarFogo } from './fogo';
import { criarGolpes } from './golpes';
import { criarTroncos } from './troncos';
import { criarInteracao } from './interacao';
import { criarNoAr } from './no_ar';
import { criarPedras } from './pedras';
import { criarPegadas } from './pegadas';
import { criarSilhueta } from './silhueta';
import { criarTerraSolta } from './terra_solta';
import { criarVento } from './vento';
import type { Jogo, Nascidos, Quadro, Restos, Sistema } from './tipos';

export function nascer(jogo: Jogo, r: Restos, { fase, etapa }: Marcas): Nascimento {
  const chao = criarChao(jogo);
  const criatura = criarCriatura(jogo);
  const elemento = criarElemento(jogo);
  const camera = criarCamera(jogo);
  const caminho = criarCaminho(jogo);
  const entrada = criarEntrada(jogo);
  const interacao = criarInteracao(jogo);
  const silhueta = criarSilhueta(jogo);
  const pegadas = criarPegadas(jogo);
  const vento = criarVento(jogo);
  const fogo = criarFogo(jogo);
  const corte = criarCorte(jogo);
  const troncos = criarTroncos(jogo);
  const pedras = criarPedras(jogo);
  const golpes = criarGolpes(jogo);
  const camuflagem = criarCamuflagem(jogo);
  const noAr = criarNoAr(jogo);
  const terraSolta = criarTerraSolta(jogo);
  const cascos = criarCascos(jogo);
  const chama = criarChama(jogo);
  const faces: Nascidos = { chao, criatura, elemento, camera, caminho, entrada, interacao, silhueta, pegadas, vento, fogo, corte, troncos, pedras, camuflagem, noAr, terraSolta, cascos };
  /** A ordem de ouvir os avisos e de preparar. */
  const sistemas: readonly Sistema[] = [chao, criatura, elemento, camera, caminho, entrada, interacao, silhueta, pegadas, vento, fogo, corte, troncos, pedras, golpes, camuflagem, noAr, terraSolta, cascos, chama];

  function quadro(q: Quadro): void {
    chao.passo(q);
    criatura.passo(q);
    fase(F.corpo);
    // Depois do passo (o corpo já se moveu) e antes dos efeitos dele: depósitos, marcas e tiros nascem na janela nova.
    r.streaming.trocar(q);
    fase(F.janela);
    r.streaming.descartar(q);
    fase(F.descarte);
    r.streaming.refazer(q);
    fase(F.refeitos);
    r.streaming.preparar(q);
    fase(F.preparo);
    r.streaming.refazerDeNovo(q);
    fase(F.refeitos);
    r.streaming.descartarDeNovo(q);
    fase(F.descarte);
    const fatos = criatura.fatos();
    const soprou = vento.bote(fatos);
    const batida = r.flora.batida(fatos);
    r.frutos.passo(q, batida, soprou);
    interacao.passo(q, fatos);
    // Antes dos bichos: quem ela derruba já cai neste quadro, e o que leva na boca vai com ela.
    golpes.passo(q, fatos);
    troncos.passo(q);
    pedras.passo(q);
    // Antes dos bichos: eles já a percebem como está.
    camuflagem.passo(q, fatos);
    etapa(E.vida_eventos);
    r.fauna.micro(q, fatos);
    etapa(E.vida_micro);
    // O último leitor dos abalos: os daqui para baixo chegam aos bichos no quadro seguinte.
    r.fauna.cenario(q);
    etapa(E.vida_cenario);
    fase(F.vida);
    r.relevo.cratera(q, fatos);
    fogo.impactos(fatos);
    corte.bote(fatos);
    const caiu = corte.passo(q);
    r.copas.cortadas(caiu);
    fase(F.acoes);
    r.agua.corrida(q);
    r.agua.passo(q);
    etapa(E.agua_passo);
    r.agua.pocas(q);
    etapa(E.agua_pocas);
    fase(F.agua);
    // O fogo lê a água deste quadro, e o clima, o vento, a neve e a câmera do anterior.
    fogo.passo(q);
    const comCopa = fogo.copas(q);
    r.copas.queimadas(q, comCopa);
    fase(F.fogo);
    caminho.passo(q);
    fase(F.caminho);
    const dela = criatura.vista(q);
    fase(F.lobo);
    camera.passo(q, dela);
    interacao.icone();
    r.flora.clareira(q, dela);
    silhueta.passo(q, dela);
    r.tela.sombra();
    fase(F.camera);
    const hora = r.tempo.passo(q);
    r.clima.passo(q, hora);
    r.ceu.passo(q, hora);
    r.flora.folhagem(q, hora);
    fase(F.ceu);
    r.superficie.passo(q, hora);
    fase(F.superficie);
    r.flora.grama(q, hora);
    caminho.marcas(q, dela);
    const ar = vento.passo(q);
    const gotas = elemento.sinal(q);
    noAr.passo(q, hora, ar, gotas);
    fase(F.vento);
    r.flora.passagem(q);
    r.montanha.pedras(q, dela);
    r.flora.folhasDoChao(q);
    terraSolta.passo(q, dela, ar);
    pegadas.passo(q, dela);
    cascos.passo(q, dela);
    fase(F.pegadas);
    r.clima.particulas(q, hora);
    noAr.desenho();
    chama.passo(q);
    fase(F.particulas);
    r.ceu.nuvens(q);
    r.agua.luz(q);
    etapa(E.agua_luz);
    r.agua.fluidez(q, fatos);
    etapa(E.agua_fluidez);
    fase(F.luz_agua);
    r.tela.estilo(q);
    r.som.passo(q, fatos);
    fase(F.estilo);
  }
  return { faces, sistemas, quadro };
}
