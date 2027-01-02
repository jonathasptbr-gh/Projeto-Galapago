/**
 * O FORMATO dos sistemas (`docs/guias/sistema.md`): o quadro, os avisos, o que cada sistema deixa os outros perguntarem e
 * pedirem, e o `jogo` que todos recebem. As faces são escritas à mão: `ReturnType` da fábrica fecha em círculo quando dois
 * sistemas se leem.
 */
import type * as THREE from 'three';
import type { Ceu } from '../ceu_view';
import type { CameraRig } from '../controls';
import type { QuadroDoMenu } from '../enquadrar';
import type { Ator } from '../corpos/ator';
import type { Caixa } from '../coordenador_fila';
import type { Baque, Vao } from '../sim/baque';
import type { CenaJanela } from '../mundo_chunks';
import type { PathView } from '../path_view';
import type { NomeModo } from '../qualidade';
import type { Pipeline } from '../render';
import type { TipoAbalo, VentoMicro } from '../sim/abalo';
import type { Agua } from '../sim/agua';
import type { Alvo, AlvoDeGolpe } from '../sim/alvos';
import type { VooNaVista } from '../sim/altura_na_vista';
import type { Barreira } from '../sim/tronco_levado';
import type { Animal, Medidas } from '../sim/animal';
import type { FormaCaida } from '../sim/caidas';
import type { AlturasSeparadas } from '../sim/camera3d';
import type { Paleta, PeloTingido } from '../sim/camuflagem';
import type { Gesto, Segurar } from '../sim/caminho';
import type { EstadoClima } from '../sim/clima';
import type { Comandos } from '../sim/comandos';
import type { Corpo } from '../sim/corpo';
import type { CaidaDoPlano, Golpe, LugarDaLevada } from '../sim/corte';
import type { DadosDoEmpurrao } from '../sim/empurrao';
import type { ItemFlora } from '../sim/flora_plano';
import type { Barra, VisitaCaido } from '../sim/golpeado';
import type { CorteNoDesenho } from '../fogo_view';
import type { Fogo } from '../sim/fogo';
import type { Combustivel } from '../sim/fogo_mostra';
import type { Fazer } from '../sim/interagir';
import type { CorpoNoFogo } from '../sim/queimadura';
import type { PontoPerto } from '../sim/som';
import type { EdicaoRelevo } from '../sim/mapa/edicao_relevo';
import type { AguaFixa } from '../sim/mapa/relevo';
import type { CopaParticula, EstaticoJanela } from '../sim/mapa/estatico_janela';
import type { MapaGerado } from '../sim/mapa/janela';
import type { Circulo, Laje } from '../sim/mapa/lajes_montanha';
import type { PlantaChao } from '../sim/mapa/mancha_contato';
import type { VegetacaoMapa } from '../sim/mapa/vegetacao';
import type { Mundo } from '../sim/mundo';
import type { PataNoChao } from '../sim/pegadas';
import type { SoproDoBote } from '../sim/sopro';
import type { Superficie } from '../sim/superficie';
import type { Estalo } from '../sim/terra_solta_mov';
import type { QuadroSoltas } from '../sim/ar_vento';
import type { EstadoTempo, Tempo } from '../sim/tempo';
import type { Vec2 } from '../sim/vec';
import type { Casco, ChaoDoCasco, Deslize, SobOCasco } from '../sim/cascos';
import type { MateriaDoChao } from '../sim/vento_visivel';

// ------------------------------------------------------------------ o quadro
/** Um objeto só, reescrito pelo laço a cada quadro: ninguém o guarda. */
export interface Quadro {
  /** Segundos reais. */
  readonly real: number;
  /** Segundos com a câmera lenta: o que o mundo anda. */
  readonly dt: number;
  /** A soma de `dt`. */
  readonly tempo: number;
  /** Segundos do calendário neste quadro, sem sinal. */
  readonly calendario: number;
  /** O relógio do navegador (ms, o do quadro). */
  readonly agora: number;
}

// ------------------------------------------------------------------ a janela
/** O que troca junto quando a janela do mundo anda. Cada parte só é mudada pelo dono dela. */
export interface Janela {
  /** O canto dela no mundo (m). */
  readonly origem: Vec2;
  readonly mapa: MapaGerado;
  readonly mundo: Mundo;
  readonly superficie: Superficie;
  readonly agua: Agua;
}
/** A janela seguinte, com o mapa e a vegetação prontos: cada sistema faz a sua parte fora do quadro da troca. */
export interface Preparo {
  readonly mapa: MapaGerado;
  readonly vegetacao: VegetacaoMapa;
  readonly estatico: EstaticoJanela | undefined;
}

// ------------------------------------------------------------------ os avisos
export interface Avisos {
  /** `jogo.janela` já é a nova, e o `rebase` de todos já passou; a cena ainda é a velha. Em metros de mundo. */
  janela: { readonly antes: Vec2; readonly agora: Vec2 };
  /** Ela apareceu em outro lugar (m), sem andar. Se a janela também trocou, vem depois de `janela`. */
  salto: { readonly de: Vec2; readonly para: Vec2 };
  /** Um selo novo, já em `jogo.mudancas.edicoes`. */
  relevo: { readonly selo: EdicaoRelevo };
  /** O fogo tirou ou devolveu copas: as que sobram. No quadro da troca ainda são as da janela velha; o `copas` da nova vem logo depois. */
  queimada: { readonly comCopa: readonly CopaParticula[] };
  /** As copas da janela, no começo, na troca ou porque um selo tirou ou moveu árvore: todas, e as que o fogo não tirou. */
  copas: { readonly todas: readonly CopaParticula[]; readonly comCopa: readonly CopaParticula[]; readonly peloRelevo: boolean };
  /** Onde as lajes mudaram; `null`: em mais lugares do que se guarda, releia tudo. */
  lajes: { readonly onde: readonly Circulo[] | null };
}
/** Vale para aquele tipo de aviso, não para o sistema inteiro. */
export type Motivo = 'não o afeta' | 'relê a cada uso';
export type Resposta<A> = ((aviso: A) => void) | Motivo;
export type Avisar = { readonly [T in keyof Avisos]: (aviso: Avisos[T]) => void };

// ----------------------------------------------------------------- o sistema
export interface Tela {
  readonly modo: NomeModo;
  readonly largura: number;
  readonly altura: number;
  /** A tela é de dedo. */
  readonly toque: boolean;
}
export interface Sistema {
  readonly mudou: { readonly [T in keyof Avisos]: Resposta<Avisos[T]> };
  /** A parte dele na janela seguinte: antes da troca, ou nela, se não houve tempo. */
  preparar?(em: Preparo): void;
  /** Quem guarda px locais anda com a janela (células). */
  rebase?(dx: number, dz: number): void;
  /** Quando o tamanho ou o MODO mudam, sempre antes de `aquecer`. A primeira vem antes do mundo: aqui não se lê `jogo`. */
  tela?(t: Tela): void;
  /** Compila o desenho dele em `raiz`: a cena inteira no começo e na troca de MODO, e cada chunk novo. */
  aquecer?(raiz: THREE.Object3D): void;
}

// ------------------------------------------------- o que passa de um a outro
/** Um ponto do chão, em metros de mundo. */
export interface Ponto {
  readonly x: number;
  readonly z: number;
}
/** O que o corpo fez neste quadro. Em metros: uma célula envelhece quando a janela troca. */
export interface FatosDoCorpo {
  readonly corpo: Corpo;
  readonly eventos: readonly string[];
  /** Onde os tiros bateram. */
  readonly impactos: readonly Ponto[];
  /** Onde o segundo toque abriu cratera. */
  readonly crateras: readonly Ponto[];
}

/** Onde um corpo aparece neste quadro, já entre os dois últimos passos dele. */
export interface VistaDela {
  /** De quem é. */
  readonly corpo: Corpo;
  /** px da simulação. */
  readonly ponto: Vec2;
  /** Em metros, com a altura do chão onde ela pisa. */
  readonly x: number;
  readonly z: number;
  readonly chao: number;
  /** Quanto ela voa acima do chão (m); 0, sem voar. */
  readonly acima: number;
  /** A altura do meio do corpo, a da vista. */
  readonly meio: number;
  /** O que da altura do voo a tela mostra; `null`, fora dele. */
  readonly voo: VooNaVista | null;
  /** Quanto andou desde o quadro anterior (m); `null` se apareceu em outro lugar. */
  readonly andou: Ponto | null;
  /** As patas que tocaram o chão neste quadro. */
  readonly pousos: readonly PataNoChao[];
}

// ------------------------------------------------------------------ as faces
/** O chão de agora: cada pergunta tem uma resposta só. Pontos em metros de mundo, alturas em metros. */
export interface FaceDoChao {
  /** O que se vê do alto: a malha do terreno ou a lâmina fixa por cima dela. */
  visivel(x: number, z: number): number;
  /** O visível ou o topo da laje sobre ele. */
  comLaje(x: number, z: number): number;
  /** As lajes da montanha que a cena tem agora. */
  readonly lajes: {
    /** O topo da que cobre o ponto, ou `-Infinity`. */
    topo(x: number, z: number): number;
    /** A que cobre o ponto. */
    sob(x: number, z: number): Laje | null;
    /** Sobe a cada chunk de lajes que entra ou sai. */
    versao(): number;
    /** Onde mudaram depois daquela versão; `null`: em mais lugares do que se guarda, releia tudo. */
    desde(versao: number): readonly Circulo[] | null;
  };
  /** Só o terreno, sem água. */
  leito(x: number, z: number): number;
  /** Do que ele é feito no ponto, sem contar a laje; `null` fora da janela. O objeto é reescrito na próxima pergunta. */
  materia(x: number, z: number): Readonly<MateriaDoChao> | null;
  /** Quanto a neve que se vê fica acima do chão (m): a trilha muito pisada a abre. */
  neve(x: number, z: number): number;
  /** O ponto está na janela? Fora dela nada se desenha. */
  dentro(x: number, z: number): boolean;
  /** O que pode tapar a vista: o leito, o nível da água fixa e o teto dele; fora da janela, nada tapa. */
  readonly raio: AlturasSeparadas;
  /** Onde um corpo se sustenta: ponte, laje, leito no vau e a lâmina, `profNado` abaixo dela, onde não dá pé. */
  doCorpo(x: number, z: number, profNado: number): number;
  /** O mesmo, sem a ponte e sem a laje. */
  doCorpoSemApoio(x: number, z: number, profNado: number): number;
  /** O topo do tronco-ponte em cima da água ou da vala, ou `null`. */
  ponte(x: number, z: number): number | null;
  /** O que sustenta acima da água: a ponte ou a pedra de travessia, ou `null`. */
  apoioAlto(x: number, z: number): number | null;
  /** O topo da água da grade; `-Infinity` no seco. Com `correndo`, só o da que leva quem corre por cima. */
  lamina(x: number, z: number, correndo?: boolean): number;
  /** A água que nasce com o mapa, com o nível e a correnteza, sem a da grade; `null` no seco. */
  aguaDoMapa(x: number, z: number): AguaFixa | null;
  /** A fundura da água da grade: 0 em cima do que sustenta. */
  fundura(x: number, z: number): number;
  /** A mesma, com o fio d'água mais estreito que a célula. */
  funduraSentida(x: number, z: number): number;
  /** A célula da água da grade (-1 fora da janela). */
  celulaDaAgua(x: number, z: number): number;
  caidas(): readonly FormaCaida[];
  /** Põe na `Mundo` os colisores que a cena já montou, sem esperar o próximo quadro. */
  contato(): void;
  /** O tronco destas árvores não barra mais, na janela de agora. */
  tirarArvores(arvores: readonly Ponto[]): void;
  /** Ponto local da janela (px da simulação) em metros, `{ x, y }`. */
  local(p: Vec2): Vec2;
  /** O mesmo, `{ x, z }`, em `em` se vier. */
  cena(p: Vec2, em?: { x: number; z: number }): { x: number; z: number };
  /** Metros de mundo em px da simulação. */
  px(x: number, z: number): Vec2;
}
export interface FaceDaCamera {
  /** Só para ler. */
  readonly rig: Readonly<Pick<CameraRig, 'camera' | 'focus' | 'ela' | 'yaw' | 'pitch' | 'ajustePitch' | 'height' | 'aspect' | 'escala' | 'distance' | 'fimDoVeu' | 'vistaProxima' | 'rumoDoOlhar' | 'folgaDoPonto' | 'screenToGround'>>;
  /** O chão que ela vê, com folga e com a sombra que entra vinda do `sol` (rumo do chão a ele), em células de mundo; `null` se ela não olha para o chão. */
  pegada(sol: THREE.Vector3): Caixa | null;
  /** A da última `pegada`, sem a folga nem o sol. */
  readonly naTela: Caixa;
  /** O jogador girou a vista `px`. */
  girar(px: number): void;
  olharPara(yaw: number): void;
  /** A altura da vista (m), nos limites da pinça. */
  zoom(altura: number): void;
  /** Vai a essa altura em `s` segundos; a pinça a interrompe. */
  irAoZoom(altura: number, s: number): void;
  /** O MENU: fica parada no corpo dela inteiro, na vaga do menu. `null`: volta a segui-la, abrindo em `s` segundos. */
  enquadrar(quadro: QuadroDoMenu | null, s?: number): void;
  /** Vai ao ponto da cena, sem a mola. */
  focar(x: number, y: number, z: number): void;
  /** O tranco do esbarrão. */
  chacoalhar(): void;
  /** Refaz já o véu da CÂMERA PRÓXIMA (o quadro o refaz sozinho). */
  fecharNoVeu(): void;
  automatica(): boolean;
  ligarAutomatica(on: boolean): void;
  /** GIRO AUTOMÁTICO (⚙): quantas vezes a velocidade de fábrica, nos dois controles. */
  giroAutomatico(): number;
  mudarGiroAutomatico(v: number): void;
  /** A automática para até o próximo traço. */
  esperarOTraco(): void;
  /** Um dedo desceu para um gesto: a espera da automática recomeça. */
  esperar(): void;
  tracoNovo(): void;
}
export interface FaceDaSilhueta {
  /** 0 a 1: quanto está acesa. */
  acesa(): number;
}
export interface FaceDoCaminho {
  /** Há caminho para mostrar: ela segue uma rota ou o dedo ainda desenha. */
  vale(): boolean;
  desenhando(): boolean;
  /** O último ponto do traço em curso (px da simulação). */
  fim(): Vec2 | null;
  /** O gesto do dedo que desenha ou leva, toca e segura; `null` antes da cena, quando a tela ainda não é do jogo. */
  gesto(): Gesto | null;
  /** O desenho dela no chão. */
  readonly rota: PathView;
  /** Os dedos a levam pelo joystick invisível, e não pelo caminho? */
  noJoystick(): boolean;
  /** Passa ao outro. O dedo que está na tela não vai junto: o que ele fazia acaba, com o caminho dela. */
  trocarControle(): void;
  /** A SENSIBILIDADE (⚙) do controle em uso: cada um guarda a sua. */
  sensibilidade(): number;
  mudarSensibilidade(valor: number): void;
}
/** Segurar é o mundo: o dedo e a tecla pedem aqui. */
export interface FaceDaInteracao extends Segurar {
  /** O que o ícone mostra agora. */
  oferta(): Fazer | null;
}
export interface FaceDaEntrada {
  /** Antes do quadro: decide o gesto que o tempo decide e aplica as teclas. `intervalo`: ms desde o quadro anterior. */
  decidir(agora: number, intervalo: number): void;
  /** Quanto o mundo anda por segundo real: a câmera lenta de quem desenha o caminho. */
  ritmo(): number;
  /** INVERTER GIRO (⚙): troca o lado de todos os giros da mão, no caminho e no joystick. */
  giroInvertido(): boolean;
  inverterGiro(): void;
  /** A mão arrastou `px` para girar a vista: o lado e a medida são os do jogo. */
  girar(px: number): void;
  /** O aparelho vai girar, com a câmera ainda na tela de antes. */
  girou(): void;
}
export interface FaceDaCriatura {
  readonly corpo: Corpo;
  /** Ela nasce em `pos` (px da simulação). */
  nascer(pos: Vec2, animal?: Animal | null): Corpo;
  /** Onde o corpo estava no quadro anterior (px). */
  readonly antes: Readonly<Vec2>;
  /** O jogo esperou a janela de lá com ela já no ponto: o quadro que vem não a vê andar. */
  chegou(): void;
  /** Os segundos de quadro que o passo fixo ainda não andou. */
  sobra(): number;
  /** O que se pede a ela, venha do dedo, da tecla ou do ensaio. */
  readonly comandos: Comandos;
  /** Pula sozinha o que a rota encontra. */
  ligarPuloAuto(on: boolean): void;
  /** O animal que o jogador quer ser: vale já, e só nesta partida. */
  escolher(animal: Animal): void;
  /** Surge dormindo onde está, ou acorda e se levanta. */
  dormir(on: boolean): void;
  /** Como ela abre o mato: a largura, em partes da do lobo, e, se o corpo encosta em mais de um ponto, onde. */
  noMato(): readonly [number, readonly Ponto[] | undefined];
  /** O desenho dela: o nó da cena, os pés, o passo que soa e o pelo. */
  ator(): Ator;
  /** Ela aparece `vezes` maior que o de verdade, só na imagem. Devolve quantas vezes: 1, se o desenho dela não cresce. */
  crescer(vezes: number): number;
  /** Quantas vezes maior que o de verdade ela aparece agora: o que se põe em volta do corpo que se vê o conta. */
  crescida(): number;
  /** O que o animal que ela é mede. */
  medidas(): Medidas;
  /** A fundura (m) em que ela perde o pé. */
  nado(): number;
  /** A corrida está ligada, também parada no tiro ou barrada. */
  correndo(): boolean;
  /** Correndo, e andando de verdade, com o elemento ativo, ela pisa na lâmina. */
  correSobreAgua(): boolean;
  /** Está no ar, ou andando num tronco-ponte ou numa travessia? */
  subiu(): boolean;
  /** Passa por baixo do tronco caído? */
  sobTronco(): boolean;
  /** Um tronco desce: quem está embaixo sai de lado, sem se ferir. `true`: alguém no ar por cima dele, que ainda vai pousar. */
  abrirCaminho(v: Vao): boolean;
  /** Devolve o nome do animal que ela é. */
  readonly testes: { /** O animal seguinte dos dados, no lugar em que ela está. */ trocarAnimal(): string };
}
/** O elemento dela. Por ora, o que ela tem desde o começo: a água da corrida e o vento do bote. */
export interface FaceDoElemento {
  /** Está ligado? É a única pergunta: quem faz um efeito do elemento a faz a cada uso. */
  ativo(): boolean;
  /** Liga ou desliga, e guarda no aparelho. */
  alternar(): void;
  /** Quanto o corpo tomba de lado agora (rad), sacudindo-se ao desligar. */
  tomba(): number;
}
export interface FaceDasPegadas {
  /** O trecho reto (m) andado de uma vez, sem a criatura sair do lugar no jogo: quantas marcas ficaram. */
  ensaiar(x0: number, z0: number, x1: number, z1: number, galope: boolean): number;
}
export interface FaceDoVento {
  /** O vento no ponto (m): rumo × força, em x e z. */
  em(x: number, z: number): Vec2;
  /** O que leva quem voa: a rajada e o sopro do bote, sem a brisa. Pede-se a cada quadro. */
  quemVoa(): VentoMicro;
  /** O sopro do bote que ainda corre. */
  sopro(): Readonly<SoproDoBote> | null;
  /** Alguém que vinha de `de` esbarrou na árvore: só ela balança. */
  bater(de: Ponto, arvore: Ponto, vezes?: number): void;
  readonly testes: { /** Uma faixa forte logo atrás dela. */ rajada(): void; /** O sopro para a frente do olhar, sem pular. */ sopro(): void };
}
export interface FaceDoNoAr {
  /** O que está no ar agora. */
  quantos(): Readonly<Record<'fios' | 'gotas' | 'pedrinhas' | 'aneis' | 'pecasDoAnel' | 'folhas' | 'capim' | 'gravetos' | 'folhasDoBaque' | 'poeiraDoBaque', number>>;
}
export interface FaceDaFlora {
  /** A cobertura de copa por cima do ponto (0 a 1). */
  copa(x: number, z: number): number;
  /** As copas da janela e quanto cai delas agora. */
  queda(): Pick<QuadroSoltas, 'intensidade' | 'copas'>;
}
export interface FaceDoClima {
  /** `null` antes do primeiro quadro. */
  readonly agora: EstadoClima | null;
  /** 0 a 1. */
  readonly chuva: number;
}
/** Pontos em metros de mundo. */
export interface FaceDoFogo {
  /** A grade da janela, para quem a desenha: só para ler. */
  readonly grade: Pick<Fogo, 'largura' | 'altura' | 'origem' | 'calor' | 'resta' | 'carga' | 'acesas' | 'quentes' | 'temQuentes'>;
  /** Tudo o que queimou, para o save (vazio: nada). Volta por `jogo.mudancas.queimadaDoSave`. */
  guardar(): string;
  /** O fogo queima este corpo agora? A mesma conta para todos, com a exceção de quem carrega o elemento fogo. */
  fere(corpo: CorpoNoFogo): boolean;
  /** Quanta fumaça há ali (0 a 1). Os bichos ela já espanta por conta própria. */
  fumaca(x: number, z: number): number;
  /** Resta alguma na janela, com fogo ou depois dele. */
  temFumaca(): boolean;
  /** A chama mais perto e quantas há até `raio` (m). */
  maisPerto(x: number, z: number, raio: number): (PontoPerto & { n: number }) | null;
  /** O fogo não levou a planta. */
  dePe(planta: PlantaChao): boolean;
  /** Quanto (0 a 1) as `plantas` que o fogo não levou escondem quem está no ponto. */
  abrigo(plantas: readonly PlantaChao[], x: number, z: number): number;
  juncoDePe(pe: Ponto): boolean;
  /** O fogo levou a copa da árvore deste lugar? */
  semCopa(arvore: Ponto): boolean;
  /** A árvore caiu cortada: a célula dela perde o combustível da copa. */
  derrubou(arvore: Ponto): void;
  /** Quanto (0 a 1) da flor ou da folhagem rasteira do ponto o fogo deixou. */
  miuda(x: number, z: number): number;
  /** A lista nova de copas da janela sem as queimadas; `refazerChao`: a cobertura do chão não é a delas. `cortou`: um selo tirou árvore. */
  copasDePe(todas: readonly CopaParticula[], cortou: boolean): { readonly comCopa: readonly CopaParticula[]; readonly refazerChao: boolean };
  /** Tantas janelas em preparo perderam árvore depois de calcular a cobertura do chão. */
  copasPerdidas(janelas: number): void;
  readonly testes: { queimando(x: number, z: number): boolean; /** Para as capturas e os contadores. */ grade(): Fogo; /** O ensaio: reacende em volta dela quando o fogo míngua. */ manterAceso(): void; /** Acende o mato seco mais perto dela; `false` se não há. */ incendio(): boolean; /** Acende a árvore inteira mais perto dela; `false` se nenhuma pega. */ arvore(): boolean; /** Acende, perto dela, uma célula de cada combustível; devolve os que pegaram. */ cadaPlanta(): readonly Combustivel[]; /** O chão em volta dela já queimou, e `capim` (0..1) dele voltou; `false` se não há mato. */ queimada(capim: number): boolean };
}
/** Uma cortada que alguém tirou de onde caiu: como estava ali, o que se desenha dela e onde está. Quem a leva escreve o `lugar`, e o save o guarda. */
export interface ForaDoLugar { readonly de: CaidaDoPlano; readonly itens: readonly ItemFlora[]; readonly onde: { lugar: LugarDaLevada } }
/** O que foi cortado no mundo. Pontos em metros de mundo. */
export interface FaceDoCorte {
  /** A lista sem as derrubadas (pelo lugar do tronco): é a que lê todo mundo, menos o plano da flora. A mesma, enquanto nada mudar. */
  dePe<T extends Ponto>(arvores: readonly T[]): readonly T[];
  /** O mato deste ponto foi cortado? */
  rocado(x: number, z: number): boolean;
  /** Onde estavam as derrubadas, no mundo inteiro. */
  derrubadas(): readonly Ponto[];
  /** As árvores que bateram no chão neste quadro. */
  baques(): readonly Baque[];
  /** O tronco da árvore de pé na célula de `p` (m): o raio na altura do corte e a altura até o topo da copa (m). `null`, sem árvore ali. */
  tronco(p: Ponto): { readonly raio: number; readonly altura: number } | null;
  /** A árvore da célula de `p` cai inteira, de uma vez, para o rumo `(dx, dz)`: é o corpo de alguém que a leva. */
  derrubar(p: Ponto, dx: number, dz: number): void;
  /** Os troncos das cortadas que estão onde caíram, na janela. A mesma lista, enquanto nada mudar. */
  deitados(): readonly CaidaDoPlano[];
  /** Tira do lugar o tronco que caiu em `p`, com a copa: o toco fica, e quem o leva o desenha. `null`, não há nenhum ali. */
  levar(p: Ponto): ForaDoLugar | null;
  /** As que já saíram de onde caíram, no mundo inteiro, também as do save. */
  levadas(): readonly ForaDoLugar[] | null;
  /** O que a flora e a grama escondem, por célula de mundo (`x,z`). O objeto é o mesmo; a `versao` diz quando mudou. */
  desenho(): CorteNoDesenho;
  /** Tudo, para o save (vazio: nada). Volta por `jogo.mudancas.cortesDoSave`. */
  guardar(): string;
  readonly testes: {
    /** Um golpe (sem dizer qual, à frente dela): corta o mato por onde passa e acerta as árvores, que respondem nos quadros seguintes. Quantas ele toca. */
    golpe(g?: Golpe): number;
    /** A árvore de pé mais perto que, cortada, ela leva (`n` 0), arrasta (1) ou só puxa (2): onde ficar ao lado dela (m), para onde olhar dali, e quanto pesa. */
    aoLado(x: number, z: number, n: number): { x: number; z: number; olha: Vec2; kg: number; a: Ponto } | null;
  };
}
/** Os troncos caídos que saíram do lugar. */
export interface FaceDosTroncos {
  /** Os troncos caídos a até `raio` (m), como alvo de golpe. */
  alvos(x: number, z: number, raio: number, visita: (a: AlvoDeGolpe) => void): void;
  /** E os que uma árvore cortada deixou e ninguém tirou dali. */
  cortados(x: number, z: number, raio: number, visita: (a: AlvoDeGolpe) => void): void;
  /** Um passo do corpo que empurra, de `de` a `ate` (m), olhando para `rumo`: o que está solto sai da frente. Até onde ele vai. `salvo`: o pé do tronco em que ele vai subir. */
  empurrar(quem: DadosDoEmpurrao, de: Ponto, ate: Ponto, rumo: Ponto, corre: boolean, dt: number, salvo: Ponto | null): Ponto;
  /** O tronco com o pé em `p` (m) sai da frente de quem empurra? O que está preso, não. */
  solto(p: Ponto): boolean;
  /** Muda quando muda o que `solto` responde. */
  versaoDosSoltos(): number;
  /** As células de onde saíram, e se de vez (o que só cede volta já), e as das copas deles: o desenho do mapa os esconde ali. O objeto é o mesmo; a `versao` diz quando mudou. */
  levados(): { readonly versao: number; readonly celulas: ReadonlyMap<string, boolean>; readonly copas: ReadonlySet<string> };
  /** O que mudou embaixo deles: os que saíram do lugar se apoiam no que há agora. */
  reapoiar(): void;
  /** Os que andam agora, fora das listas da janela. */
  andando(): readonly Barreira[];
  readonly testes: { /** Um lugar de pé (m) ao lado do tronco mais perto que ela arrasta, e para onde olhar dali; `null` sem nenhum por perto. */ aoLado(x: number, z: number): { x: number; z: number; olha: Vec2 } | null };
}
/** As pedras soltas, e as que saíram do lugar. */
export interface FaceDasPedras {
  /** As pedras soltas a até `raio` (m), como alvo de golpe. */
  alvos(x: number, z: number, raio: number, visita: (a: AlvoDeGolpe) => void): void;
  /** Um passo do corpo que empurra, como nos troncos. */
  empurrar(quem: DadosDoEmpurrao, de: Ponto, ate: Ponto, rumo: Ponto, corre: boolean, dt: number): Ponto;
  /** A pedra com o meio em `p` (m) sai da frente de quem é dono do corpo agora? */
  solta(p: Ponto): boolean;
  versaoDasSoltas(): number;
  andando(): readonly Barreira[];
  readonly testes: { /** Um lugar de pé (m) ao lado de uma pedra por perto: a pequena, a média e a grande para a força dele, uma por vez (`n`), com o peso dela. */ aoLado(x: number, z: number, n: number): { x: number; z: number; olha: Vec2; kg: number } | null };
}
/** Quanto ela é percebida. */
export interface FaceDaCamuflagem {
  /** A notoriedade de agora: a do animal, menor camuflado. */
  notoriedade(): number;
  readonly testes: { /** Quanto ela engana (0 a 1), e o que o pelo mostra. */ forca(): number; pelo(): Readonly<PeloTingido>; /** As cores do chão em volta de `de` (m), ou dela. */ chao(de?: Ponto): Paleta | null; /** O `n`-ésimo lugar perto de `de` (m) em que o chão muda de cor à frente, e para onde olhar. */ divisa(de: Ponto, n: number): { x: number; z: number; olha: Vec2 } | null };
}
export interface FaceDaTerraSolta {
  /** Os gravetos que se partiram neste quadro, em metros de mundo. */
  estalos(): readonly Estalo[];
}
export interface FaceDosCascos {
  /**
   * Uma pata desliza, sem rolar: avise a cada quadro, antes do `passo` dos cascos. O sulco cresce até ela e se fecha 0,1 s
   * depois do último aviso; enquanto isso, os pousos da marcha não deixam buraco.
   */
  deslizar(d: Deslize): void;
  readonly testes: { /** As marcas no chão agora, da mais velha à mais nova. */ vivas(): readonly Casco[]; /** Que chão o casco encontra ali (m); `null` na água. */ chao(x: number, z: number): ChaoDoCasco | null; /** O que há sob o casco ali. */ sob(x: number, z: number): SobOCasco | null };
}
export interface FaceDaFauna {
  /** O que assusta e o que fere os bichos dali: eles leem no quadro. */
  abalar(tipo: TipoAbalo, x: number, z: number): void;
  /** Um tronco desce: o bicho do chão que está embaixo sai de lado, sem se ferir. */
  abrirCaminho(v: Vao): void;
  /** Os bichos à vista a até `raio` (m), como alvo de golpe. `barra`: sempre a mesma função, que o que cai consulta depois. */
  alvos(x: number, z: number, raio: number, barra: Barra, visita: (a: AlvoDeGolpe) => void): void;
  /** Os derrubados por um golpe: quanto cada um abre o mato onde está (em partes do que ela abre) e se bateu no chão neste quadro. */
  caidos(visita: VisitaCaido): void;
}

export interface FaceDaMontanha {
  /** Quanto o chão que escorre sob ela atrasa o passo (1: nada). */
  fatorPasso(): number;
}

// -------------------------------------------------------------------- o jogo
/** Quem nasce na lista e é lido pelos outros. O nome é o do sistema lá. */
export interface Nascidos {
  readonly chao: FaceDoChao;
  readonly criatura: FaceDaCriatura;
  readonly elemento: FaceDoElemento;
  readonly camera: FaceDaCamera;
  readonly caminho: FaceDoCaminho;
  readonly entrada: FaceDaEntrada;
  readonly interacao: FaceDaInteracao;
  readonly silhueta: FaceDaSilhueta;
  readonly pegadas: FaceDasPegadas;
  readonly vento: FaceDoVento;
  readonly fogo: FaceDoFogo;
  readonly corte: FaceDoCorte;
  readonly troncos: FaceDosTroncos;
  readonly pedras: FaceDasPedras;
  readonly camuflagem: FaceDaCamuflagem;
  readonly noAr: FaceDoNoAr;
  readonly terraSolta: FaceDaTerraSolta;
  readonly cascos: FaceDosCascos;
}
/** O que o central ainda guarda, já na forma que o dono vai ter: migrar tira a linha daqui e a põe em `Nascidos`. */
export interface DoCentral {
  readonly palco: THREE.Scene;
  readonly pipeline: Pipeline;
  /** Um pedaço medido por dentro de um sistema. */
  readonly medicao: { etapa(e: number, ms: number): void; /** Ela andou isto (m). */ andou(m: number): void };
  readonly avisar: Avisar;
  // Daqui para baixo, só se lê dentro das funções: antes do primeiro mundo, dá erro.
  readonly janela: Janela;
  readonly cena: CenaJanela;
  /** O que o jogo fez ao mundo: vai ao save. */
  readonly mudancas: { readonly edicoes: readonly EdicaoRelevo[]; /** A que `fogo.guardar` deu ao save, lida uma vez, no começo. */ queimadaDoSave(semente: number): string | undefined; /** O mesmo, do que `corte.guardar` deu. */ cortesDoSave(semente: number): string | undefined };
  readonly alvos: readonly Alvo[];
  readonly tempo: Tempo;
  readonly clima: FaceDoClima;
  readonly ceu: Ceu;
  readonly fauna: FaceDaFauna;
  readonly flora: FaceDaFlora;
  readonly montanha: FaceDaMontanha;
}
export type Jogo = DoCentral & Nascidos;

// ------------------------------------------------- as linhas ainda do central
type P = (q: Quadro) => void;
type ComFatos = (q: Quadro, fatos: FatosDoCorpo) => void;
type ComHora = (q: Quadro, hora: Readonly<EstadoTempo>) => void;
type ComEla = (q: Quadro, dela: VistaDela) => void;
/** O que ainda não migrou, pelo dono que vai ter. Migrar troca `r.x.y` pela chamada do sistema e tira daqui. */
export interface Restos {
  readonly streaming: { trocar: P; descartar: P; refazer: P; preparar: P; refazerDeNovo: P; descartarDeNovo: P };
  readonly frutos: { passo(q: Quadro, batida: Ponto | null, soprou: { readonly de: Ponto; readonly ate: Ponto } | null): void };
  readonly fauna: { micro: ComFatos; cenario: P };
  readonly relevo: { cratera: ComFatos };
  readonly copas: { queimadas(q: Quadro, comCopa: readonly CopaParticula[] | null): void; /** Caiu árvore cortada neste quadro? */ cortadas(caiu: boolean): void };
  readonly agua: { corrida: P; passo: P; pocas: P; luz: P; fluidez: ComFatos };
  readonly tempo: { passo(q: Quadro): Readonly<EstadoTempo> };
  readonly clima: { passo: ComHora; particulas: ComHora };
  readonly ceu: { passo: ComHora; nuvens: P };
  readonly superficie: { passo: ComHora };
  readonly flora: { batida(fatos: FatosDoCorpo): Ponto | null; folhagem: ComHora; grama: ComHora; passagem: P; folhasDoChao: P; clareira: ComEla };
  readonly montanha: { pedras: ComEla };
  readonly tela: { sombra(): void; estilo: P };
  readonly som: { passo: ComFatos };
}
