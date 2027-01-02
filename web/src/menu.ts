/**
 * O MENU INICIAL: o jogo já carregado é o fundo dele, com o animal dormindo num lugar bonito perto do início do mundo
 * (`sim/lugar_de_dormir.ts`). JOGAR o acorda ali mesmo; com outra semente na caixa, carrega aquele mundo. O mundo segue vivo atrás:
 * só o animal dorme, e a camada do menu pega os toques.
 */
import { avisoForaDaFaixa, urlDoMundo } from './abertura';
import { ALTURA_CAMERA_MIN, ALTURA_CAMERA_PADRAO } from './controls';
import type { Vaga } from './enquadrar';
import { ANIMAIS, medidasDe, type Animal } from './sim/animal';
import { INCLINA_MAX, inclinaNoGiro, lugarDeDormir } from './sim/lugar_de_dormir';
import { LARGURA_JANELA } from './sim/mapa/campo';
import type { CopaParticula } from './sim/mapa/estatico_janela';
import { normalizarSemente, sementeDaFracao } from './sim/mapa/semente';
import type { Jogo } from './sistemas/tipos';

/** Em quantos segundos a vista se afasta quando o jogo começa. */
const AFASTA_S = 2.2;
/** Acima disto (m) o corpo é comprido: a cauda fica longe da cabeça, e a vista olha por cima do que taparia também a ela. */
const LONGO = 3;

const pelo = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;

/** O menu está na tela: o jogo não ouve teclas nem escreve a URL. */
export const noMenu = (): boolean => document.body.classList.contains('noMenu');

type JogoDoMenu = Pick<Jogo, 'janela' | 'chao' | 'cena' | 'criatura' | 'camera' | 'entrada'>;

/** O que o menu deixa livre: em pé, entre o título e os botões; deitado, ao lado deles. */
function vagaDoMenu(): Vaga {
  const botoes = pelo('menuBotoes').getBoundingClientRect(), titulo = pelo('menuTitulo').getBoundingClientRect(), w = window.innerWidth, h = window.innerHeight, cima = titulo.bottom / h;
  return w > h ? { esquerda: botoes.right / w, direita: 1, cima, baixo: 1 } : { esquerda: 0, direita: 1, cima, baixo: botoes.top / h };
}

/** Deita o animal e põe a câmera próxima de frente para ele. Sem lugar bom, dorme onde nasceu. */
export function deitarNoMenu(jogo: JogoDoMenu, copas: readonly CopaParticula[]): void {
  const { janela, chao, cena, criatura, camera } = jogo, { corpo } = criatura, meia = LARGURA_JANELA / 2;
  // As pedras e os troncos da cena só entram no mundo no primeiro quadro, e o lugar se escolhe antes dele.
  chao.contato();
  const lugar = lugarDeDormir({
    semente: janela.mapa.semente, mundo: janela.mundo, agua: chao.fundura, plantas: cena.abrigosPlantas(), arvores: copas, altura: chao.visivel, capim: cena.grama.alturaEm,
  }, { x: janela.origem.x + meia, z: janela.origem.y + meia });
  if (lugar) corpo.porEm(chao.px(lugar.x, lugar.z));
  const giro = lugar?.giro ?? 0, rumo = lugar?.rumo ?? giro;
  corpo.olhar = { x: Math.sin(rumo), y: Math.cos(rumo) };
  criatura.dormir(true);
  camera.olharPara(giro);
  camera.zoom(ALTURA_CAMERA_MIN);
  camera.enquadrar({ vaga: vagaDoMenu, inclina: (giro) => (lugar ? inclinaNoGiro(criatura.ator().comprimento() > LONGO ? lugar.voltaDoLongo : lugar.volta, giro) : INCLINA_MAX) });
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

/** Arrastar fora dos botões gira a vista, um dedo (ou o mouse, com qualquer botão) por vez. Devolve o que solta o dedo. */
function girarNoMenu(menu: HTMLElement, girar: (px: number) => void): () => void {
  let dedo: number | null = null, x = 0;
  menu.addEventListener('pointerdown', (e) => {
    if (dedo !== null || (e.target as HTMLElement).closest('button, input, label')) return;
    (document.activeElement as HTMLElement | null)?.blur();
    ({ pointerId: dedo, clientX: x } = e);
    menu.setPointerCapture(dedo);
  });
  menu.addEventListener('contextmenu', (e) => { if (!(e.target as HTMLElement).closest('input')) e.preventDefault(); });
  menu.addEventListener('pointermove', (e) => {
    if (e.pointerId !== dedo) return;
    // O mouse foi solto fora do nosso alcance.
    if (e.buttons === 0) return void (dedo = null);
    girar(e.clientX - x);
    x = e.clientX;
  });
  const soltar = (e: PointerEvent): void => { if (e.pointerId === dedo) dedo = null; };
  for (const fim of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) menu.addEventListener(fim, soltar);
  return () => { dedo = null; };
}

/** O botão aceso é o do animal que está na tela, também quando quem o trocou foi o teste das opções. */
export function marcarAnimal(animal: Animal): void {
  for (const b of pelo('menuAnimais').children) b.setAttribute('aria-pressed', String((b as HTMLElement).dataset.animal === animal));
}

/** Mostra o menu e liga os botões dele. */
export function abrirMenu({ jogo, semente, aviso, abrirOpcoes, escolheu, comecou }: MeiosDoMenu): void {
  const menu = pelo('menu'), campo = pelo<HTMLInputElement>('sementeCampo'), diz = pelo('sementeAviso'), jogar = pelo<HTMLButtonElement>('menuJogar');
  const avisar = (texto: string): void => { diz.textContent = texto; };
  const mudouASemente = (): void => {
    const pedida = normalizarSemente(campo.value);
    avisar(pedida === null || pedida === semente ? '' : 'JOGAR carrega este mundo.');
  };

  pelo('menuAnimais').replaceChildren(...ANIMAIS.map((animal) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.dataset.animal = animal;
    b.textContent = medidasDe(animal).nome;
    b.addEventListener('click', () => {
      jogo.criatura.escolher(animal);
      marcarAnimal(animal);
      escolheu();
    });
    return b;
  }));
  marcarAnimal(jogo.criatura.corpo.animal);

  campo.value = String(semente);
  avisar(aviso);
  campo.addEventListener('input', mudouASemente);
  pelo('sementeSorteio').addEventListener('click', () => {
    campo.value = String(sementeDaFracao(Math.random()));
    mudouASemente();
  });
  const pararDeGirar = girarNoMenu(menu, jogo.entrada.girar);
  pelo('menuOpcoes').addEventListener('click', () => {
    pararDeGirar();
    abrirOpcoes();
  });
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
    jogo.camera.enquadrar(null, AFASTA_S);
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
