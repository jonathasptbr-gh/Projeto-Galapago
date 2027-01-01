/**
 * O MENU INICIAL: o jogo já carregado é o fundo dele, com o animal dormindo num lugar bonito perto do início do mundo
 * (`sim/lugar_de_dormir.ts`). JOGAR o acorda ali mesmo; com outra semente na caixa, carrega aquele mundo. O mundo segue vivo atrás:
 * só o animal dorme, e a camada do menu pega os toques.
 */
import { avisoForaDaFaixa, urlDoMundo } from './abertura';
import { ALTURA_CAMERA_MIN, ALTURA_CAMERA_PADRAO } from './controls';
import { ANIMAIS, medidasDe } from './sim/animal';
import { lugarDeDormir } from './sim/lugar_de_dormir';
import { LARGURA_JANELA } from './sim/mapa/campo';
import type { CopaParticula } from './sim/mapa/estatico_janela';
import { normalizarSemente, sementeDaFracao } from './sim/mapa/semente';
import type { Jogo } from './sistemas/tipos';

/** Quanto (rad) o focinho dele sai do rumo da câmera: de três quartos. */
const TRES_QUARTOS = 0.9;
/** Em quantos segundos a vista se afasta quando o jogo começa. */
const AFASTA_S = 2.2;

const pelo = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;

/** O menu está na tela: o jogo não ouve teclas nem escreve a URL. */
export const noMenu = (): boolean => document.body.classList.contains('noMenu');

type JogoDoMenu = Pick<Jogo, 'janela' | 'chao' | 'cena' | 'criatura' | 'camera'>;

/** Deita o animal e põe a câmera próxima de frente para ele. Sem lugar bom, dorme onde nasceu. */
export function deitarNoMenu(jogo: JogoDoMenu, copas: readonly CopaParticula[]): void {
  const { janela, chao, cena, criatura, camera } = jogo, { corpo } = criatura, meia = LARGURA_JANELA / 2;
  const lugar = lugarDeDormir({
    mundo: janela.mundo, animal: corpo.animal, agua: chao.fundura, plantas: cena.abrigosPlantas(), arvores: copas, altura: chao.visivel, capim: cena.grama.alturaEm,
  }, { x: janela.origem.x + meia, z: janela.origem.y + meia });
  if (lugar) corpo.porEm(chao.px(lugar.x, lugar.z));
  const giro = lugar?.giro ?? 0;
  corpo.olhar = { x: Math.sin(giro + TRES_QUARTOS), y: Math.cos(giro + TRES_QUARTOS) };
  criatura.dormir(true);
  camera.olharPara(giro);
  camera.zoom(ALTURA_CAMERA_MIN);
}

export interface MeiosDoMenu {
  readonly jogo: JogoDoMenu;
  /** A do mundo que está atrás. */
  readonly semente: number;
  readonly aviso: string;
  abrirOpcoes(): void;
  /** O animal escolhido mudou. */
  escolheu(): void;
  /** O menu saiu: o jogo começa neste mundo. */
  comecou(): void;
}

/** Mostra o menu e liga os botões dele. */
export function abrirMenu({ jogo, semente, aviso, abrirOpcoes, escolheu, comecou }: MeiosDoMenu): void {
  const menu = pelo('menu'), campo = pelo<HTMLInputElement>('sementeCampo'), diz = pelo('sementeAviso'), jogar = pelo<HTMLButtonElement>('menuJogar');
  const avisar = (texto: string): void => { diz.textContent = texto; };
  const mudouASemente = (): void => {
    const pedida = normalizarSemente(campo.value);
    avisar(pedida === null || pedida === semente ? '' : 'JOGAR carrega este mundo.');
  };

  const botoes = ANIMAIS.map((animal) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = medidasDe(animal).nome;
    b.addEventListener('click', () => {
      jogo.criatura.escolher(animal);
      pintar();
      escolheu();
    });
    return { animal, b };
  });
  const pintar = (): void => botoes.forEach(({ animal, b }) => b.setAttribute('aria-pressed', String(animal === jogo.criatura.corpo.animal)));
  pelo('menuAnimais').replaceChildren(...botoes.map(({ b }) => b));
  pintar();

  campo.value = String(semente);
  avisar(aviso);
  campo.addEventListener('input', mudouASemente);
  pelo('sementeSorteio').addEventListener('click', () => {
    campo.value = String(sementeDaFracao(Math.random()));
    mudouASemente();
  });
  pelo('menuOpcoes').addEventListener('click', abrirOpcoes);
  pelo<HTMLFormElement>('menuForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const pedida = normalizarSemente(campo.value);
    campo.blur();
    if (pedida === null) return avisar(avisoForaDaFaixa(campo.value));
    if (pedida !== semente) {
      jogar.disabled = true;
      jogar.textContent = 'CARREGANDO…';
      return location.assign(urlDoMundo(location.href, pedida, jogo.criatura.corpo.animal));
    }
    menu.hidden = true;
    document.body.classList.remove('noMenu');
    jogo.criatura.dormir(false);
    jogo.camera.irAoZoom(ALTURA_CAMERA_PADRAO, AFASTA_S);
    comecou();
  });
  // A página que volta do histórico (o botão de voltar do celular) traz o JOGAR de novo.
  window.addEventListener('pageshow', () => {
    jogar.disabled = false;
    jogar.textContent = 'JOGAR';
  });

  document.body.classList.add('noMenu');
  menu.hidden = false;
  if (document.body.classList.contains('teclado')) jogar.focus({ preventScroll: true });
}
