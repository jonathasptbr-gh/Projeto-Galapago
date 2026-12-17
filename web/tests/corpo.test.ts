import { describe, expect, it } from 'vitest';
import { Boneco } from './boneco';
import { type Alvo, montar, sincronizar } from '../src/sim/alvos';
import { Corpo, type Defs, type EfeitoTiro, type RegraTerreno } from '../src/sim/corpo';
import { type ObjetoMapa, type Terrenos, Mundo, SUBSOLO, SUPERFICIE } from '../src/sim/mundo';
import { Rng } from '../src/sim/rng';
import { comprimento } from '../src/sim/trajetoria';
import { type Vec2, add, distance, dot, normalized, sub, v2, wrapPi } from '../src/sim/vec';
import acoesJson from '../src/data/acoes.json';
import terrenosJson from '../src/data/terrenos.json';

// Porte de `testes/test_corpo.gd`. O mapa de teste é pequeno e fixo, como no
// original; a semente do `Rng` é trocada logo depois do `new Corpo`.
const terrenos = terrenosJson as unknown as Terrenos;
const acoes = acoesJson as unknown as Defs;
const DT = 1 / 30;

// Mapa amplo (8×12 células = 384×256 px): cabe rota horizontal e vertical. A
// criatura começa em (48, 48) = célula (1,1). Depois da rota ela entra em
// AUTONOMIA — por isso as asserções de rota medem quando a rota acaba.
const MAPA = [
  ',,,,,,,,,,,,', ',,,,,,,,,,,,', ',,,,,,,,,,,,', ',,,,,,,,,,,,',
  ',,,,,,,,,,,,', ',,,,,,,,,,,,', ',,,,,,,,,,,,', ',,,,,,,,,,,,',
];
const AGUA = [',,,,,,,,,,,,', ',,~~,,,,,,,,', ',,,,,,,,,,,,'];
const TERRA = [',,,,,,,,,,,,', ':,,,:,,,,,,,', ',,,,,,,,,,,,'];
const TUNEL = ['', '=====,,,,,,,', ''];

const COSTA = [
  '~~~~~~~~~~~~', '~~~~~~~~~~~~',
  ',,,,,,,,,,,,', ',,,,,,,,,,,,', ',,,,,,,,,,,,', ',,,,,,,,,,,,',
  ',,,,,,,,,,,,', ',,,,,,,,,,,,',
];

const DEGRAU = [
  ',,,,,,,,,,,,',
  ',,,,^^^^^^^^',
  ',,,,,,,,,,,,',
];
// Escada de DOIS níveis (q = altura 3): o pulo automático NÃO deve disparar.
const DEGRAU_DOIS = [
  ',,,,,,,,,,,,',
  ',,,,qqqqqqqq',
  ',,,,,,,,,,,,',
];

/** Cópia profunda da configuração, como o `duplicate(true)` do Godot. */
function cloneAcoes(): Defs {
  return JSON.parse(JSON.stringify(acoes)) as Defs;
}

function checar(cond: boolean, msg: string): void {
  expect(cond, msg).toBe(true);
}

function igual<T>(veio: T, esperado: T, msg = ''): void {
  expect(veio, msg).toEqual(esperado);
}

function perto(veio: number, esperado: number, tol = 0.001, msg = ''): void {
  expect(Math.abs(veio - esperado), msg).toBeLessThanOrEqual(tol);
}

function pertoV(veio: Vec2, esperado: Vec2, tol = 0.001, msg = ''): void {
  expect(distance(veio, esperado), msg).toBeLessThanOrEqual(tol);
}

function setup(
  celulas: string[],
  subsolo: string[] = [],
  semente = 5,
  cfg: Defs | null = null
): [Mundo, Corpo] {
  const m = Mundo.criar({ celula_px: 32, celulas, subsolo }, terrenos);
  const c = new Corpo(cfg ?? acoes);
  c.rng = new Rng(semente);
  c.pos = v2(48, 48);
  return [m, c];
}

function setupObjeto(objetos: ObjetoMapa[], semente = 5): [Mundo, Corpo] {
  const m = Mundo.criar({ celula_px: 32, celulas: MAPA, subsolo: [], objetos }, terrenos);
  const c = new Corpo(acoes);
  c.rng = new Rng(semente);
  c.pos = v2(48, 48);
  return [m, c];
}

/** Avança até a ROTA ACABAR (ou o limite). Devolve os eventos. */
function seguirAteFim(c: Corpo, m: Mundo, alvos: Alvo[] = [], limiteS = 8): string[] {
  const evs: string[] = [];
  let t = 0;
  while (c.emRota() && t < limiteS) {
    c.passo(DT, m, alvos);
    evs.push(...c.drenarEventos());
    t += DT;
  }
  return evs;
}

function rodar(c: Corpo, m: Mundo, segundos: number, alvos: Alvo[] = [], dt = DT): string[] {
  const todos: string[] = [];
  let t = 0;
  while (t < segundos) {
    c.passo(dt, m, alvos);
    todos.push(...c.drenarEventos());
    t += dt;
  }
  return todos;
}

/** O ÚLTIMO projétil de tiro vivo (o mais recente, se o teste atirou duas vezes). */
function efeitoTiro(c: Corpo): EfeitoTiro | null {
  let ef: EfeitoTiro | null = null;
  for (const e of c.efeitos) if (e.tipo === 'tiro') ef = e;
  return ef;
}

/** Boneco parado (só reage ao golpe) e o alvo que a lista de alvos usa. */
function adv(lugar: Vec2): Boneco {
  const a = new Boneco();
  a.pos = { ...lugar };
  return a;
}

function alvoAdv(a: Boneco, m: Mundo): Alvo {
  // A lista de alvos vem de `Alvos.montar` (id "reativo:0", raio e dados).
  return montar([], [a], m)[0];
}

/**
 * E2b: sem alvo MARCADO não há tiro. Os testes da CARGA marcam um boneco
 * (por padrão à frente, em +x, para onde a criatura olha) e passam a lista
 * só no comando; sem a lista no passo, a direção cai no `olhar`.
 */
function marcado(c: Corpo, m: Mundo, lugar: Vec2 = v2(240, 48)): Alvo[] {
  const alvos = [alvoAdv(adv(lugar), m)];
  c.marcar(alvos[0].id);
  return alvos;
}

/** E2b: a config antiga do segurar parado (cavar), que o jogo trocou pela cratera. */
function comCavar(): Defs {
  const cfg = cloneAcoes();
  cfg.habilidade = { ...cfg.habilidade, nome: 'cavar' };
  return cfg;
}

/** E2b: o pulo sem bote (o arco antigo, que só anda com a rota). */
function semBote(): Defs {
  const cfg = cloneAcoes();
  delete cfg.pular!.bote;
  return cfg;
}

/** Avança corpo e adversário juntos, mantendo a lista de alvos sincronizada. */
function rodarCom(
  c: Corpo,
  m: Mundo,
  alvos: Alvo[],
  a: Boneco,
  segundos: number
): string[] {
  const evs: string[] = [];
  let t = 0;
  while (t < segundos) {
    a.passo(DT, m);
    if (alvos.length) sincronizar(alvos, [a]);
    c.passo(DT, m, alvos);
    evs.push(...c.drenarEventos());
    t += DT;
  }
  return evs;
}

describe('corpo', () => {
  // ---------------------------------------------------------------- comandos únicos, sem joystick/câmera

  /** Arrastar sempre produz rota; soltar finaliza sem interromper a marcha. */
  it('rota desenhada segue até soltar sem controle relativo', () => {
    const [m, c] = setup(MAPA);
    const pts = [v2(48, 48), v2(100, 48), v2(200, 48)];
    checar(c.tracar(pts, m, true, []).startsWith('ok'), 'traço aceito');
    checar(c.emRota(), 'rota ativa durante arrasto');
    c.passo(0.1, m, []);
    const antes = { ...c.pos };
    checar(antes.x > 48, 'criatura já anda durante o desenho');
    c.finalizarRota([]);
    checar(c.emRota(), 'soltar conserva rota');
    c.passo(0.1, m, []);
    checar(c.pos.x > antes.x, 'segue rumo ao destino');
  });

  /** O sprint conserva o mesmo comando e aumenta a velocidade da rota. */
  it('segurar acelera rota sem dependência de câmera', () => {
    const [m, c] = setup(MAPA);
    c.comandar({ acao: 'mover', pontos: [v2(340, 48)] }, m, []);
    rodar(c, m, 0.5);
    perto(c._fatorSprint(), 1.0, 0.0001, 'velocidade base');
    igual(c.comandar({ acao: 'segurar' }, m, []), 'ok: sprint', 'segurar corre');
    perto(c._fatorSprint(), 1.7, 0.0001, 'sprint de 1,7×');
    const p0 = { ...c.pos };
    for (let i = 0; i < 3; i++) c.passo(DT, m, []);
    checar(distance(c.pos, p0) > 15, 'andou acelerado');
    igual(c.comandar({ acao: 'soltar_segurar' }, m, []), 'ok', 'soltar encerra sprint');
    checar(c._sprintCaudaT > 0, 'mantém cauda');
  });

  // ---------------------------------------------------------------- v0.45: marcha pelo caminho

  /** Caminho curto (até ~o comprimento do corpo) = CAMINHADA. */
  it('caminho curto caminha', () => {
    const [m, c] = setup(MAPA);
    checar(
      c.comandar({ acao: 'mover', pontos: [v2(84, 48)] }, m, []).startsWith('ok'),
      'rota curta'
    );
    checar(!c.trotando(), 'caminho curto = caminhada');
    perto(c.velocidadeBase(), 28.0, 0.001, 'cruzeiro de caminhada');
    rodar(c, m, 0.35); // vence a rampa de 0,3 s
    const p0 = { ...c.pos };
    for (let i = 0; i < 6; i++) c.passo(DT, m, []); // 0,2 s exatos
    perto(distance(c.pos, p0) / 0.2, 28.0, 2.0, 'anda em velocidade de caminhada');
  });

  /** Caminho maior que o corpo = TROTE na velocidade normal (sem acelerar). */
  it('caminho longo trota', () => {
    const [m, c] = setup(MAPA);
    checar(
      c.comandar({ acao: 'mover', pontos: [v2(240, 48)] }, m, []).startsWith('ok'),
      'rota longa'
    );
    checar(c.trotando(), 'caminho longo = trote');
    perto(c.velocidadeBase(), 110.0, 0.001, 'cruzeiro de trote');
    rodar(c, m, 0.35);
    const p0 = { ...c.pos };
    for (let i = 0; i < 6; i++) c.passo(DT, m, []);
    perto(distance(c.pos, p0) / 0.2, 110.0, 3.0, 'anda em velocidade de trote');
  });

  /** O traço ao vivo só PROMOVE: nasce curto e sobe para o trote ao crescer. */
  it('traço ao vivo promove caminhada para trote', () => {
    const [m, c] = setup(MAPA);
    const o = v2(48, 48);
    checar(
      c.tracar([o, add(o, v2(30, 0))], m, true).startsWith('ok'),
      'primeiro traço'
    );
    checar(!c.trotando(), 'traço curto caminha');
    checar(
      c.tracar([o, add(o, v2(30, 0)), add(o, v2(120, 0))], m, false).startsWith('ok'),
      'traço cresce'
    );
    checar(c.trotando(), 'passou do comprimento do corpo = trote');
  });

  /** Trote travado: traço novo e curto no meio da corrida não rebaixa a marcha. */
  it('trote trava contra traço novo curto', () => {
    const [m, c] = setup(MAPA);
    c.comandar({ acao: 'mover', pontos: [v2(300, 48)] }, m, []);
    rodar(c, m, 0.5);
    checar(c.trotando(), 'começou trotando');
    checar(
      c.tracar([{ ...c.pos }, add(c.pos, v2(0, 20))], m, true).startsWith('ok'),
      'traço novo curto'
    );
    checar(c.trotando(), 'traço curto no meio da corrida NÃO rebaixa');
    perto(c.velocidadeBase(), 110.0, 0.001, 'segue em velocidade de trote');
    // e SEM rearmar a rampa: continua correndo na mesma velocidade
    const p1 = { ...c.pos };
    for (let i = 0; i < 3; i++) c.passo(DT, m, []); // 0,1 s
    checar(distance(c.pos, p1) / 0.1 > 90, 'mantém a velocidade ao adotar o traço novo');
    // até acabar e entrar na autonomia: a marcha volta a ser decidida do zero
    let t = 0;
    while ((c.emRota() || c.emInercia()) && t < 6) {
      c.passo(DT, m, []);
      t += DT;
    }
    rodar(c, m, 0.1);
    checar(!c.trotando(), 'parada/vagueando volta à caminhada');
    checar(
      c.comandar({ acao: 'mover', pontos: [add(c.pos, v2(30, 0))] }, m, []).startsWith('ok'),
      'rota curta parada'
    );
    checar(!c.trotando(), 'novo caminho curto parado = caminhada');
  });

  /** Correr acelerado (segurar) força o trote mesmo num caminho curto. */
  it('segurar força trote mesmo em caminho curto', () => {
    const [m, c] = setup(MAPA);
    c.comandar({ acao: 'mover', pontos: [v2(84, 48)] }, m, []);
    rodar(c, m, 0.1);
    checar(!c.trotando(), 'caminhava');
    igual(c.comandar({ acao: 'segurar' }, m, []), 'ok: sprint', 'segurar liga a corrida');
    checar(c.trotando(), 'corrida acelerada força o trote');
  });

  // ---------------------------------------------------------------- rota

  it('rota percorre até o fim e entra em autonomia', () => {
    const [m, c] = setup(MAPA);
    checar(
      c.comandar({ acao: 'mover', pontos: [v2(240, 48)] }, m, []).startsWith('ok'),
      'aceitou a rota'
    );
    checar(c.emRota(), 'está em rota');
    const evs = seguirAteFim(c, m);
    checar(!c.emRota(), 'rota terminou');
    checar(c.pos.x > 225, 'chegou ao fim da rota');
    checar(evs.includes('rota:fim'), 'avisou o fim');
    rodar(c, m, 3.0);
    checar(['parado', 'vagar'].includes(c.autonomia), 'depois fica parada ou vagueia');
  });

  /** A REGRA CENTRAL: ataque NÃO cancela a rota. */
  it('ataque não cancela a rota', () => {
    const [m, c] = setup(MAPA);
    c.comandar({ acao: 'mover', pontos: [v2(400, 48)] }, m, []);
    rodar(c, m, 0.3);
    const x0 = c.pos.x;
    checar(c.comandar({ acao: 'ataque' }, m, []).startsWith('ok'), 'atacou');
    checar(c.emRota(), 'a rota CONTINUA');
    rodar(c, m, 0.5);
    checar(c.pos.x > x0 + 30, 'seguiu andando durante o golpe');
  });

  it('pulo e arco sem cancelar a rota', () => {
    const [m, c] = setup(MAPA);
    c.comandar({ acao: 'mover', pontos: [v2(400, 48)] }, m, []);
    let zmax = 0;
    rodar(c, m, 0.1);
    checar(c.comandar({ acao: 'pular' }, m, []).startsWith('ok'), 'pulou');
    for (let i = 0; i < 20; i++) {
      c.passo(DT, m, []);
      zmax = Math.max(zmax, c.z);
    }
    checar(zmax > 12, 'subiu no ar');
    perto(c.z, 0.0, 0.01, 'voltou ao chão');
    checar(c.emRota(), 'rota continua depois do pulo');
  });

  it('nova rota substitui a anterior', () => {
    const [m, c] = setup(MAPA);
    c.comandar({ acao: 'mover', pontos: [v2(400, 48)] }, m, []);
    rodar(c, m, 0.2);
    c.comandar({ acao: 'mover', pontos: [v2(48, 240)] }, m, []);
    rodar(c, m, 1.0);
    checar(c.pos.y > 100, 'seguiu a rota NOVA');
    checar(c.pos.x < 120, 'e abandonou a antiga');
  });

  // ---------------------------------------------------------------- golpe

  it('ataque sem alvo usa a direção da rota', () => {
    const [m, c] = setup(MAPA);
    c.comandar({ acao: 'mover', pontos: [v2(400, 120)] }, m, []);
    rodar(c, m, 0.2);
    c.comandar({ acao: 'ataque' }, m, []);
    checar(c.ataqueDir.x > 0.5, 'golpe na direção em que segue');
  });

  // ---------------------------------------------------------------- autonomia

  it('autonomia é determinística com a mesma semente', () => {
    const [ma, a] = setup(MAPA, [], 99);
    const [mb, b] = setup(MAPA, [], 99);
    for (let i = 0; i < 150; i++) {
      a.passo(DT, ma, []);
      b.passo(DT, mb, []);
    }
    pertoV(a.pos, b.pos, 0.001, 'mesma semente, mesmo passeio');
  });

  it('autonomia não sai do mundo', () => {
    const [m, c] = setup(MAPA, [], 3);
    rodar(c, m, 20.0);
    checar(m.dentro(m.celulaDe(c.pos)), 'ficou dentro do mapa');
  });

  // ---------------------------------------------------------------- mundo

  /** A ROTA entra na água mas VOLTA à terra perto do animal: contorna. */
  it('rota atravessa água contornando quando há continuação', () => {
    const [m, c] = setup(AGUA);
    checar(
      c.comandar({ acao: 'mover', pontos: [v2(300, 48)] }, m, []).startsWith('ok'),
      'rota'
    );
    let t = 0;
    let invadiu = 0;
    while (c.emRota() && t < 12) {
      c.passo(DT, m, []);
      c.drenarEventos();
      if (m.bloqueio(m.celulaDe(c.pos), SUPERFICIE) === 'terreno') invadiu++;
      t += DT;
    }
    checar(!c.emRota(), 'atravessou/contornou a água');
    checar(!c.barrado(), 'não ficou parada na fronteira');
    checar(invadiu === 0, 'nunca tentou ENTRAR na água');
    checar(c.pos.x > 250, 'chegou ao fim depois da água');
  });

  /** Se a rota TERMINA dentro da água, não há continuação: para na fronteira. */
  it('rota que termina na água para na fronteira', () => {
    const [m, c] = setup(AGUA);
    c.comandar({ acao: 'mover', pontos: [v2(96, 48)] }, m, []);
    rodar(c, m, 3.0);
    checar(c.barrado(), 'parou na fronteira');
    checar(c.pos.x < 96, 'não entrou na água');
  });

  /** DESNÍVEL (encosta/planalto) também é barreira contornável. */
  it('rota contorna desnível quando há continuação', () => {
    const [m, c] = setup([',,,,,,,,,,,,', ',,^^,,,,,,,,', ',,,,,,,,,,,,']);
    checar(
      c.comandar({ acao: 'mover', pontos: [v2(300, 48)] }, m, []).startsWith('ok'),
      'rota'
    );
    let t = 0;
    let subiu = 0;
    while (c.emRota() && t < 12) {
      c.passo(DT, m, []);
      c.drenarEventos();
      if (m.altura(m.celulaDe(c.pos)) > 1.5) subiu++;
      t += DT;
    }
    checar(!c.emRota(), 'contornou a encosta');
    checar(!c.barrado(), 'não ficou presa na encosta');
    checar(subiu === 0, 'não subiu no planalto');
    checar(c.pos.x > 250, 'seguiu depois da encosta');
  });

  /** ROCHA é o mesmo TERRENO: com continuação em terra perto, contorna. */
  it('rota contorna rocha quando há continuação', () => {
    const [m, c] = setup([',,,,,,,,,,,,', ',,##,,,,,,,,', ',,,,,,,,,,,,']);
    c.comandar({ acao: 'mover', pontos: [v2(300, 48)] }, m, []);
    let t = 0;
    while (c.emRota() && t < 12) {
      c.passo(DT, m, []);
      c.drenarEventos();
      t += DT;
    }
    checar(!c.emRota(), 'contornou a rocha');
    checar(!c.barrado(), 'não ficou parada na pedra');
    checar(c.pos.x > 250, 'seguiu depois da rocha');
  });

  /** A linha ENTRA na água, sai na terra e continua: contorna e segue. */
  it('linha que entra na água e sai na terra é contornada', () => {
    const celulas = [
      ',,,,,,,,', ',,,~~,,,', ',,,~~,,,', ',,,,,,,,', ',,,,,,,,', ',,,,,,,,',
    ];
    const [m, c] = setup(celulas);
    c.comandar(
      { acao: 'mover', pontos: [v2(112, 48), v2(112, 140), v2(240, 140)] },
      m,
      []
    );
    let t = 0;
    while (c.emRota() && t < 12) {
      c.passo(DT, m, []);
      c.drenarEventos();
      t += DT;
    }
    checar(!c.emRota(), 'saiu do vai-e-volta na água');
    checar(!c.barrado(), 'não ficou presa no muro');
    checar(c.pos.x > 200, 'seguiu pela terra depois da água');
  });

  it('escavar desce, anda no túnel e sobe', () => {
    const [m, c] = setup(TERRA, TUNEL, 5, comCavar());
    c.pos = v2(16, 48); // célula (0,1) = terra fofa
    checar(c.comandar({ acao: 'habilidade' }, m, []).startsWith('ok'), 'escava');
    rodar(c, m, 1.2);
    igual(c.camada, SUBSOLO, 'no subsolo');
    checar(
      c.comandar({ acao: 'mover', pontos: [v2(144, 48)] }, m, []).startsWith('ok'),
      'rota no túnel'
    );
    seguirAteFim(c, m);
    igual(m.celulaDe(c.pos), { x: 4, y: 1 }, 'andou no túnel até a saída');
    checar(c.comandar({ acao: 'habilidade' }, m, []).startsWith('ok'), 'escava para subir');
    rodar(c, m, 1.2);
    igual(c.camada, SUPERFICIE, 'voltou à superfície');
  });

  // ---------------------------------------------------------------- v0.6: rota por waypoints

  /** A criatura contorna um TRONCO (desvio local) e continua a rota. */
  it('rota desvia de objeto e continua', () => {
    const [m, c] = setupObjeto([{ tipo: 'arvore', celula: [3, 1] }]);
    checar(
      c.comandar({ acao: 'mover', pontos: [v2(240, 48)] }, m, []).startsWith('ok'),
      'rota'
    );
    const evs = seguirAteFim(c, m, [], 10.0);
    checar(evs.includes('rota:fim'), 'terminou a rota');
    checar(c.pos.x > 200, 'passou do tronco');
  });

  /**
   * B34: a árvore não é alvo. A rota que passa rente e a que TERMINA nela não
   * marcam, não batem nem golpeiam: a árvore é só obstáculo.
   */
  it('árvore não é alvo: sem batida, mira nem golpe', () => {
    const objetos: ObjetoMapa[] = [{ tipo: 'arvore', celula: [3, 1] }];
    const [m, c] = setupObjeto(objetos);
    const alvos = montar(objetos, [], m);
    checar(c.comandar({ acao: 'mover', pontos: [v2(240, 48)] }, m, alvos).startsWith('ok'), 'rota rente');
    checar(c.marcas.length === 0, 'nenhuma marca de batida na árvore');
    const evs = seguirAteFim(c, m, alvos, 10.0);
    evs.push(...rodar(c, m, 1.5, alvos));
    checar(!evs.some((e) => /^(batida|acerto|golpe_final|mira_final):/.test(e)), `sem ataque (${evs.join(',')})`);
    // toque EM CIMA da árvore: vai até ela, sem mira
    const [m2, c2] = setupObjeto(objetos);
    const centro = alvos[0].pos;
    c2.comandar({ acao: 'mover', pontos: [{ ...centro }] }, m2, alvos);
    const evs2 = seguirAteFim(c2, m2, alvos, 10.0);
    evs2.push(...rodar(c2, m2, 1.5, alvos));
    checar(c2.miraFinalId === '', 'a árvore não fica mirada');
    checar(!evs2.some((e) => /^(batida|acerto|golpe_final|mira_final):/.test(e)), `sem ataque no fim (${evs2.join(',')})`);
    checar(distance(c2.pos, centro) < 60, 'chegou perto da árvore');
  });

  /** A DIREÇÃO não pisca no desvio: o giro por quadro fica limitado. */
  it('direção estável ao contornar', () => {
    const [m, c] = setupObjeto([{ tipo: 'arvore', celula: [3, 1] }]);
    c.comandar({ acao: 'mover', pontos: [v2(240, 48)] }, m, []);
    let angAntes = Math.atan2(c.olhar.y, c.olhar.x);
    let maior = 0;
    let t = 0;
    while (c.emRota() && t < 10) {
      c.passo(DT, m, []);
      c.drenarEventos();
      const agora = Math.atan2(c.olhar.y, c.olhar.x);
      const d = Math.abs(wrapPi(agora - angAntes));
      maior = Math.max(maior, d);
      angAntes = agora;
      t += DT;
    }
    const giro = acoes.rota?.giro_max_graus_s ?? 720;
    const limite = ((giro / 30 + 0.5) * Math.PI) / 180;
    checar(
      maior <= limite,
      `giro por quadro estável (${((maior * 180) / Math.PI).toFixed(1)}° ≤ ${((limite * 180) / Math.PI).toFixed(1)}°)`
    );
    checar(c.pos.x > 200, 'contornou e seguiu');
  });

  /** Água é BARREIRA: para, mas a rota fica guardada; um pulo retoma. */
  it('barreira para a rota e pulo retoma', () => {
    const [m, c] = setup([',,~,,,']);
    c.pos = v2(16, 16);
    c.comandar({ acao: 'mover', pontos: [v2(176, 16)] }, m, []);
    rodar(c, m, 2.0);
    checar(c.emRota(), 'rota continua guardada');
    checar(c.barrado(), 'parada na barreira');
    checar(c.pos.x < 96, 'antes da água');
    checar(c.comandar({ acao: 'pular' }, m, []).startsWith('ok'), 'pulou');
    rodar(c, m, 1.2);
    checar(c.pos.x > 96, 'passou da água');
  });

  /** O desconto inicial: a ida e volta do começo do traço não é obedecida. */
  it('desconto inicial não volta no começo', () => {
    const [m, c] = setup(MAPA);
    c.comandar(
      { acao: 'mover', pontos: [v2(28, 48), v2(48, 48), v2(160, 48)] },
      m,
      []
    );
    igual(c.rota.length, 2, 'cortou o vai-e-volta');
    checar(c.rota.length === 2 && c.rota[1].x > 48, 'segue para a frente');
  });

  it('rota passa pelos pontos na ordem', () => {
    const [m, c] = setup(MAPA);
    c.comandar(
      { acao: 'mover', pontos: [v2(200, 48), v2(200, 200), v2(48, 200)] },
      m,
      []
    );
    const vistos: string[] = [];
    const pares: [string, Vec2][] = [
      ['a', v2(200, 48)],
      ['b', v2(200, 200)],
      ['c', v2(48, 200)],
    ];
    let t = 0;
    while (c.emRota() && t < 10) {
      c.passo(DT, m, []);
      c.drenarEventos();
      t += DT;
      for (const par of pares) {
        if (!vistos.includes(par[0]) && distance(c.pos, par[1]) < 24) vistos.push(par[0]);
      }
    }
    igual(vistos, ['a', 'b', 'c'], 'ordem dos pontos');
  });

  /** Pulo curto não atravessa canal largo: cai na água e precisa de outro. */
  it('pulo curto cai na água e precisa de outro', () => {
    const [m, c] = setup([',,~~,,'], [], 5, semBote());
    c.pos = v2(16, 16);
    c.comandar({ acao: 'mover', pontos: [v2(176, 16)] }, m, []);
    rodar(c, m, 2.0);
    checar(c.comandar({ acao: 'pular' }, m, []).startsWith('ok'), '1º pulo');
    rodar(c, m, 0.6);
    checar(c.pos.x > 64 && c.pos.x < 128, 'caiu na água');
    checar(c.barrado(), 'parada na água');
    rodar(c, m, 0.4);
    checar(c.comandar({ acao: 'pular' }, m, []).startsWith('ok'), '2º pulo');
    rodar(c, m, 0.8);
    checar(c.pos.x > 128, 'saiu da água');
  });

  // ---------------------------------------------------------------- v0.7: traço ao vivo

  /** O traço AO VIVO: progresso NUNCA volta ao começo quando o dedo acrescenta. */
  it('traço ao vivo cresce sem voltar', () => {
    const [m, c] = setup(MAPA);
    const origem = v2(48, 48);
    checar(c.tracar([origem, v2(140, 48)], m, true).startsWith('ok'), 'a rota nasce');
    checar(c.emRota(), 'está seguindo');
    rodar(c, m, 0.3);
    const andado = c.rotaT;
    checar(andado > 1.0, 'já andou enquanto desenhava');
    pertoV(c.rota[0], origem, 0.001, 'a origem não se move');
    checar(
      c.tracar([origem, v2(140, 48), v2(280, 48)], m, false).startsWith('ok'),
      'o traço cresce'
    );
    perto(c.rotaT, andado, 0.001, 'atualizar o traço não zera o progresso');
    checar(c.rota[c.rota.length - 1].x > 200, 'o fim da rota é o dedo');
    rodar(c, m, 1.5);
    checar(c.pos.x > 200, 'seguiu até o fim');
  });

  /** Se ela se mexeu antes do traço começar, o 1º trecho a traz de volta. */
  it('traço começa onde ela estava na descida', () => {
    const [m, c] = setup(MAPA);
    const origem = v2(48, 48);
    c.pos = v2(96, 48); // ela andou 48 px antes de o traço começar
    checar(c.tracar([origem, v2(176, 48)], m, true).startsWith('ok'), 'a rota nasce');
    pertoV(c.rota[0], c.pos, 1.0, 'o 1º ponto é ONDE ELA ESTÁ');
    checar(distance(c.rota[1], origem) < 1.0, 'o 2º é o começo do traço');
    rodar(c, m, 0.2);
    checar(c.pos.x < 96, 'voltou para o começo');
  });

  // ---------------------------------------------------------------- v0.9: o desenho (travessia, bico, fim no alvo)

  /** v0.11: o BICO é ANDADO — o traço é obedecido como foi desenhado. */
  it('bico é andado', () => {
    const [m, c] = setup(MAPA);
    checar(
      c.comandar(
        {
          acao: 'mover',
          pontos: [v2(150, 48), v2(150, 120), v2(150, 48), v2(260, 48)],
        },
        m,
        []
      ).startsWith('ok'),
      'rota com T'
    );
    checar(c.rota.some((q) => q.y > 60), 'o bico está na rota');
  });

  /** TRAVESSIA: a linha passa POR CIMA do adversário; dá a batida e empurra. */
  it('travessia empurra o adversário', () => {
    const [m, c] = setup(MAPA);
    const a = adv(v2(150, 48));
    const alvos = [alvoAdv(a, m)];
    checar(
      c.comandar({ acao: 'mover', pontos: [v2(250, 48)] }, m, alvos).startsWith('ok'),
      'rota por cima'
    );
    const evs = rodarCom(c, m, alvos, a, 2.5);
    checar(evs.includes('batida:reativo:0'), 'deu a batida ao passar');
    checar(a.pos.x > 155, 'empurrou o inimigo');
  });

  /** FIM EM CIMA: o adversário fica marcado e é golpeado na chegada. */
  it('fim em cima marca o alvo e golpeia', () => {
    const [m, c] = setup(MAPA);
    const a = adv(v2(200, 200));
    const alvos = [alvoAdv(a, m)];
    checar(
      c.comandar({ acao: 'mover', pontos: [v2(200, 200)] }, m, alvos).startsWith('ok'),
      'rota até o inimigo'
    );
    checar(c.finalizarRota(alvos).startsWith('ok'), 'marcou o alvo final');
    igual(c.miraFinalId, 'reativo:0', 'marca no inimigo');
    const evs = rodarCom(c, m, alvos, a, 4.0);
    checar(evs.includes('golpe_final:reativo:0'), 'deu o golpe final');
    checar(distance(a.pos, v2(200, 200)) > 5, 'o golpe empurrou');
  });

  /** v0.10: se o alvo ANDAR, o animal VAI ATRÁS (perseguição final). */
  it('perseguição final vai atrás do alvo', () => {
    const [m, c] = setup(MAPA);
    const a = adv(v2(200, 200));
    const alvos = [alvoAdv(a, m)];
    c.comandar({ acao: 'mover', pontos: [v2(200, 200)] }, m, alvos);
    c.finalizarRota(alvos);
    igual(c.miraFinalId, 'reativo:0', 'marcou');
    // ele ANDOU para longe antes de a criatura chegar
    a.pos = v2(300, 230);
    alvos[0].pos = a.pos;
    const evs = rodarCom(c, m, alvos, a, 4.0);
    checar(evs.includes('golpe_final:reativo:0'), 'perseguiu e bateu');
    checar(distance(c.pos, v2(300, 230)) < 120, 'foi atrás do alvo');
  });

  // ---------------------------------------------------------------- v0.9.1: ajustes

  /** A ESTRADA: anda por dentro de uma faixa e o caminho não é retilíneo. */
  it('estrada orgânica não é reta', () => {
    const [m, c] = setup(MAPA);
    c.comandar({ acao: 'mover', pontos: [v2(330, 48)] }, m, []);
    let maxDesvio = 0;
    let minimo = 0;
    for (let i = 0; i < 70; i++) {
      c.passo(DT, m, []);
      c.drenarEventos();
      const d = c.pos.y - 48;
      maxDesvio = Math.max(maxDesvio, d);
      minimo = Math.min(minimo, d);
    }
    checar(maxDesvio > 1.5, 'saiu para um lado da linha');
    checar(Math.abs(minimo) > 1.5, 'saiu para o outro lado');
    checar(maxDesvio <= 17 && minimo >= -17, 'ficou na estrada');
  });

  /** v0.11.1: NÃO há freio antes do fim; a frenagem é a INÉRCIA depois. */
  it('inércia depois do fim do caminho', () => {
    const [m, c] = setup(MAPA);
    c.comandar({ acao: 'mover', pontos: [v2(240, 48)] }, m, []);
    let meio = 0;
    let fim = 0;
    let t = 0;
    while (c.emRota() && t < 5) {
      const antes = { ...c.pos };
      c.passo(DT, m, []);
      c.drenarEventos();
      const v = distance(c.pos, antes) * 30;
      const restante = c.totalRota - c.rotaT;
      if (restante > 70 && restante < 150) meio = Math.max(meio, v);
      if (restante < 6) fim = Math.max(fim, v);
      t += DT;
    }
    checar(meio > 70, 'andou no meio');
    checar(fim > 90, 'chegou no fim na velocidade normal');
    checar(!c.emRota(), 'a rota terminou');
    checar(c.emInercia(), 'entrou na inércia');
    const p0 = { ...c.pos };
    let t2 = 0;
    while (c.emInercia() && t2 < 1) {
      c.passo(DT, m, []);
      c.drenarEventos();
      t2 += DT;
    }
    checar(c.pos.x > p0.x + 6, 'passou um pouco do fim');
    checar(c.pos.x < p0.x + 32, 'não foi longe no freio');
    checar(!c.emInercia(), 'parou depois do freio');
  });

  // ---------------------------------------------------------------- v0.9.2: recarga e embalo

  /** O EMPURRÃO embala: passa mais rápido que a caminhada normal pelo alvo. */
  it('empurrão embala e desacelera', () => {
    const [m, c] = setup(MAPA);
    const a = adv(v2(150, 48));
    const alvos = [alvoAdv(a, m)];
    c.comandar({ acao: 'mover', pontos: [v2(280, 48)] }, m, alvos);
    let bateu = false;
    let t = 0;
    while (t < 3 && !bateu) {
      a.passo(DT, m);
      alvos[0].pos = a.pos;
      c.passo(DT, m, alvos);
      for (const e of c.drenarEventos()) {
        if (e.startsWith('batida:')) bateu = true;
      }
      if (bateu) break;
      t += DT;
    }
    checar(bateu, 'deu a batida');
    checar(c._turboT > 0, 'entrou no embalo');
    // mede a velocidade logo depois da batida
    const pos0 = { ...c.pos };
    rodar(c, m, 0.15, alvos);
    const v = distance(c.pos, pos0) / 0.15;
    checar(v > 135, 'passou mais rápido que a caminhada');
    // e depois volta ao normal
    rodar(c, m, 1.2, alvos);
    checar(c._turboT <= 0, 'o embalo acaba');
  });

  /** A MARCAÇÃO acelera CURTO perto do alvo final. */
  it('marcação embala curto', () => {
    const [m, c] = setup(MAPA);
    // o alvo fica 30 px ao lado do fim (sem travessia, só a marcação)
    const a = adv(v2(230, 200));
    const alvos = [alvoAdv(a, m)];
    c.comandar({ acao: 'mover', pontos: [v2(200, 200)] }, m, alvos);
    c.finalizarRota(alvos);
    let vmax = 0;
    let turbo = false;
    let t = 0;
    while (t < 4) {
      const antes = { ...c.pos };
      const restante = distance(c.pos, v2(230, 200));
      a.passo(DT, m);
      alvos[0].pos = a.pos;
      c.passo(DT, m, alvos);
      c.drenarEventos();
      if (restante < 80) vmax = Math.max(vmax, distance(c.pos, antes) * 30);
      if (c._turboT > 0) {
        turbo = true;
        checar(c._turboDur <= 0.3, 'embalo CURTO');
      }
      t += DT;
    }
    checar(turbo, 'embalou para a marcação');
    checar(vmax > 130, 'acelerou perto do alvo');
  });

  // ---------------------------------------------------------------- v0.10/v0.18/v0.19: tiro

  /** TOQUE = TIRO CARREGADO: dispara sozinho no fim do caminho. */
  it('toque carrega e dispara sozinho no fim do caminho', () => {
    const [m, c] = setup(MAPA);
    // A PEDRA mantém o alcance máximo da carga.
    c.definirTiroAgua(false);
    perto(c.cargaTiroS, 0.5, 0.001, 'o padrão da carga vem do JSON (0,5 s)');
    c.comandar({ acao: 'mover', pontos: [v2(240, 48)] }, m, []);
    const toque = add(c.pos, v2(0, 100)); // para baixo (o fim do caminho é +x)
    igual(c.comandar({ acao: 'tiro', alvo: toque }, m, marcado(c, m)), 'ok: carregando', 'toque começa a carga');
    checar(c.carregando(), 'está carregando');
    perto(c.carga(), 0.0, 0.01, 'a carga começa em zero');
    checar(c.drenarEventos().includes('carga:on'), 'avisou a carga');
    const p0 = { ...c.pos };
    let evs = rodar(c, m, 0.3);
    pertoV(c.pos, p0, 0.001, 'o animal PARA enquanto carrega');
    perto(c.carga(), 0.6, 0.02, 'a carga cresce (0,3 s de 0,5 s = 60%)');
    checar(!evs.includes('tiro:disparo'), 'ainda não disparou');
    // completa 0,5 s: o disparo sai sozinho
    evs = evs.concat(rodar(c, m, 0.21));
    checar(evs.includes('tiro:disparo'), 'disparou sozinho ao completar 0,5 s');
    checar(!c.carregando(), 'a carga acabou');
    perto(c.carga(), 0.0, 0.001, 'carga zerada depois do disparo');
    checar((c._recargas['tiro'] ?? 0) > 0.7, 'entrou em recarga');
    checar(c._pausaT > 0, 'parou para atirar');
    const ef = efeitoTiro(c);
    checar(ef !== null, 'há um projétil');
    if (!ef) return;
    const dir = ef.dir;
    const fim = c.rota[c.rota.length - 1];
    checar(dot(dir, normalized(sub(fim, c.pos))) > 0.99, 'tiro na direção do FIM do caminho');
    checar(dot(dir, normalized(sub(toque, c.pos))) < 0.5, 'e não na direção do toque');
    perto(ef.raio, 10.5, 0.01, '0,5 s de 1,5 s: raio');
    perto(ef.alcance, 336.0, 0.02, '0,5 s de 1,5 s: alcance');
    perto(ef.empurrao, 32.0, 0.01, '0,5 s de 1,5 s: empurrão');
    igual(
      c.comandar({ acao: 'tiro', alvo: toque }, m, marcado(c, m)),
      'recusado: recarga',
      'recarga segura o 2º toque'
    );
  });

  // ---------------------------------------------------------------- v0.19: tempo de carga e tamanho

  /** O TEMPO escolhido define o tamanho: 1,5 s = tiro máximo. */
  it('carga de um e meio segundo é o tiro máximo', () => {
    const [m, c] = setup(MAPA);
    c.definirTiroAgua(false);
    perto(c.tiroCargaMaxS(), 1.5, 0.001, 'o teto do slider vem do JSON (1,5 s)');
    c.cargaTiroS = 1.5;
    c.comandar({ acao: 'mover', pontos: [v2(240, 48)] }, m, []);
    igual(
      c.comandar({ acao: 'tiro', alvo: add(c.pos, v2(0, 100)) }, m, marcado(c, m)),
      'ok: carregando',
      'carrega'
    );
    let evs = rodar(c, m, 1.0);
    checar(!evs.includes('tiro:disparo'), '1 s ainda não completa 1,5 s');
    checar(c.carregando(), 'segue carregando');
    perto(c.carga(), 2 / 3, 0.07, 'a barra marca ~2/3 (1 s de 1,5 s)');
    evs = evs.concat(rodar(c, m, 0.55));
    checar(evs.includes('tiro:disparo'), 'disparou ao completar 1,5 s');
    const ef = efeitoTiro(c);
    checar(ef !== null, 'há um projétil');
    if (!ef) return;
    perto(ef.raio, 13.5, 0.01, 'tempo máximo: raio');
    perto(ef.alcance, 448.0, 0.02, 'tempo máximo: alcance');
    perto(ef.empurrao, 48.0, 0.01, 'tempo máximo: empurrão');
  });

  /** No MEIO do caminho a escala é linear: 0,75 s de 1,5 s = carga 1/2. */
  it('carga de três quartos de segundo escala no meio', () => {
    const [m, c] = setup(MAPA);
    c.definirTiroAgua(false);
    c.cargaTiroS = 0.75;
    c.comandar({ acao: 'mover', pontos: [v2(240, 48)] }, m, []);
    igual(
      c.comandar({ acao: 'tiro', alvo: add(c.pos, v2(0, 100)) }, m, marcado(c, m)),
      'ok: carregando',
      'carrega'
    );
    let evs = rodar(c, m, 0.4);
    checar(!evs.includes('tiro:disparo'), '0,4 s ainda não completa 0,75 s');
    perto(c.carga(), 0.4 / 0.75, 0.07, 'a barra marca ~o preparo');
    evs = evs.concat(rodar(c, m, 0.4));
    checar(evs.includes('tiro:disparo'), 'disparou ao completar 0,75 s');
    const ef = efeitoTiro(c);
    checar(ef !== null, 'há um projétil');
    if (!ef) return;
    perto(ef.raio, 11.25, 0.01, 'metade da carga: raio');
    perto(ef.alcance, 364.0, 0.02, 'metade da carga: alcance');
    perto(ef.empurrao, 36.0, 0.01, 'metade da carga: empurrão');
  });

  /** `cargaTiroS` = 0 é o tiro INSTANTÂNEO: dispara no comando, tiro BASE. */
  it('carga zero dispara na hora com o tiro base', () => {
    const [m, c] = setup(MAPA);
    c.definirTiroAgua(false);
    c.cargaTiroS = 0.0;
    c.comandar({ acao: 'mover', pontos: [v2(240, 48)] }, m, []);
    c.drenarEventos();
    const toque = add(c.pos, v2(0, 100)); // para baixo (o fim do caminho é +x)
    igual(
      c.comandar({ acao: 'tiro', alvo: toque }, m, marcado(c, m)),
      'ok: tiro',
      'instantâneo dispara no comando'
    );
    checar(!c.carregando(), 'não fica carregando');
    perto(c.carga(), 0.0, 0.001, 'sem barra de carga');
    const evs = c.drenarEventos();
    checar(evs.includes('tiro:disparo'), 'avisou o disparo');
    checar(!evs.includes('carga:on'), 'não avisou carga');
    const ef = efeitoTiro(c);
    checar(ef !== null, 'o projétil sai no mesmo comando');
    if (!ef) return;
    const dir = ef.dir;
    const fim = c.rota[c.rota.length - 1];
    checar(dot(dir, normalized(sub(fim, c.pos))) > 0.99, 'na direção do FIM do caminho');
    checar(dot(dir, normalized(sub(toque, c.pos))) < 0.5, 'e nunca na direção do toque');
    perto(ef.raio, 9.0, 0.01, 'tiro base: raio');
    perto(ef.alcance, 280.0, 0.02, 'tiro base: alcance');
    perto(ef.empurrao, 24.0, 0.01, 'tiro base: empurrão');
    perto(c._recargas['tiro'] ?? 0, 1.0, 0.001, 'entrou em recarga');
    checar(c._pausaT > 0, 'pausa do tiro');
    igual(
      c.comandar({ acao: 'tiro', alvo: toque }, m, marcado(c, m)),
      'recusado: recarga',
      'recarga segura um toque novo'
    );
  });

  /** O tempo vem do JSON e admite configuração própria. */
  it('carga do tiro vem do JSON', () => {
    const cfg = cloneAcoes();
    cfg.combate!.tiro_carga_s = 0.25;
    cfg.combate!.tiro_carga_max_s = 2.0;
    let c = new Corpo(cfg);
    perto(c.cargaTiroS, 0.25, 0.001, 'o tempo lê combate.tiro_carga_s');
    perto(c.tiroCargaMaxS(), 2.0, 0.001, 'o teto lê combate.tiro_carga_max_s');
    cfg.combate!.tiro_carga_max_s = 0.0;
    c = new Corpo(cfg);
    checar(c.tiroCargaMaxS() > 0, 'teto nunca é ≤ 0');
  });

  /** O slider vale para o PRÓXIMO tiro; mudar durante a carga não a quebra. */
  it('slider muda o próximo tiro sem quebrar a carga em curso', () => {
    const [m, c] = setup(MAPA);
    c.definirTiroAgua(false);
    c.comandar({ acao: 'mover', pontos: [v2(240, 48)] }, m, []);
    igual(
      c.comandar({ acao: 'tiro', alvo: add(c.pos, v2(0, 100)) }, m, marcado(c, m)),
      'ok: carregando',
      'carrega com 0,5 s'
    );
    rodar(c, m, 0.2);
    checar(c.carregando(), 'carregando');
    c.cargaTiroS = 1.5; // o jogador arrastou o slider no meio do preparo
    checar(c.carregando(), 'a carga em curso não quebra');
    perto(c.carga(), 0.4, 0.07, 'a barra segue o teto travado no começo');
    const evs = rodar(c, m, 0.35);
    checar(evs.includes('tiro:disparo'), 'disparou no teto do começo, 0,5 s');
    const ef = efeitoTiro(c);
    checar(ef !== null, 'há um projétil');
    if (!ef) return;
    perto(ef.raio, 13.5, 0.01, 'o tamanho usa o valor ATUAL (1,5 s = máximo)');
    // o PRÓXIMO tiro já sai com o tempo novo (0,75 s = 11,25 / 364 / 36)
    rodar(c, m, 0.3); // a pausa do tiro passa
    c._recargas['tiro'] = 0.0;
    c.cargaTiroS = 0.75;
    igual(
      c.comandar({ acao: 'tiro', alvo: add(c.pos, v2(0, 100)) }, m, marcado(c, m)),
      'ok: carregando',
      'carrega com 0,75 s'
    );
    const evs2 = rodar(c, m, 0.8);
    checar(evs2.includes('tiro:disparo'), 'disparou ao completar 0,75 s');
    const ef2 = efeitoTiro(c);
    checar(ef2 !== null, 'há um segundo projétil');
    if (!ef2) return;
    perto(ef2.raio, 11.25, 0.01, 'o próximo tiro usa o tempo novo: raio');
    perto(ef2.alcance, 364.0, 0.02, 'o próximo tiro usa o tempo novo: alcance');
    perto(ef2.empurrao, 36.0, 0.01, 'o próximo tiro usa o tempo novo: empurrão');
  });

  /** E2b: sem alvo MARCADO não há tiro — nem água do corpo, nem tiro no fim da rota. */
  it('sem marca o toque não atira, não solta água nem mira o fim da rota', () => {
    const [m, c] = setup(MAPA);
    c.cargaTiroS = 0;
    c.definirTiroAgua(true); // a configuração legada não ressuscita o jato
    igual(c.comandar({ acao: 'tiro', alvo: add(c.pos, v2(0, 100)) }, m, []), 'recusado: sem alvo marcado');
    c.comandar({ acao: 'mover', pontos: [add(c.pos, v2(128, 0))] }, m, []);
    igual(c.comandar({ acao: 'tiro' }, m, []), 'recusado: sem alvo marcado');
    checar(!c.carregando(), 'nenhuma carga');
    checar(c.efeitos.length === 0, 'nenhum projétil criado');
    igual(c.drenarDepositos(), [], 'sem água do corpo');
    igual(c.drenarImpactos(), [], 'sem impacto');
  });

  it('tiro com alvo marcado acende no acerto (elemento fogo) e preserva o empurrão', () => {
    const [m, c] = setup(MAPA);
    c.cargaTiroS = 0;
    const a = adv(v2(160, 48));
    const alvos = [alvoAdv(a, m)];
    c.comandar({ acao: 'mover', pontos: [v2(160, 48)] }, m, alvos);
    c.finalizarRota(alvos);
    c.marcar(alvos[0].id);
    igual(c.comandar({ acao: 'tiro' }, m, alvos), 'ok: tiro');
    for (let i = 0; i < 30 && c.efeitos.length; i++) c.passo(DT, m, alvos);
    const [impacto] = c.drenarImpactos();
    checar(!!impacto && distance(impacto, v2(160, 48)) < 20, 'impacto no alvo');
    checar(c.drenarEventos().some((evento) => evento.startsWith('acerto:')), 'acerto preservado');
    igual(c.drenarDepositos(), [], 'acerto não deposita água');
  });

  it('toque em movimento sem caminho/alvo não inventa depósito', () => {
    const [m, c] = setup(MAPA);
    c.autonomia = 'vagar';
    igual(c.comandar({ acao: 'tiro' }, m, []), 'recusado: sem alvo marcado');
    igual(c.drenarDepositos(), []);
    igual(c.drenarImpactos(), []);
  });

  /** COM ALVO MARCADO o disparo sai no ALVO VIVO e a marca NÃO sai no disparo. */
  it('toque com alvo marcado mira no alvo vivo', () => {
    const [m, c] = setup(MAPA);
    const a = adv(v2(200, 200));
    const alvos = [alvoAdv(a, m)];
    checar(
      c.comandar({ acao: 'mover', pontos: [v2(200, 200)] }, m, alvos).startsWith('ok'),
      'rota até o alvo'
    );
    c.finalizarRota(alvos);
    igual(c.miraFinalId, 'reativo:0', 'marcou');
    c.marcar('reativo:0'); // E2b: o tiro mira a MARCA do toque
    const toque = add(c.pos, v2(-150, 0)); // toque do lado OPOSTO ao alvo
    igual(
      c.comandar({ acao: 'tiro', alvo: toque }, m, alvos),
      'ok: carregando',
      'o toque carrega'
    );
    checar(c.carregando(), 'carregando');
    rodar(c, m, 0.3, alvos);
    // o alvo ANDA durante a carga: a direção segue a posição ATUAL dele
    a.pos = v2(120, 230);
    alvos[0].pos = a.pos;
    const evs = rodar(c, m, 0.21, alvos);
    checar(evs.includes('tiro:disparo'), 'disparou ao completar 0,5 s');
    igual(c.miraFinalId, 'reativo:0', 'a marca FICA após o disparo');
    const ef = efeitoTiro(c);
    checar(ef !== null, 'há um projétil');
    if (ef) {
      checar(
        dot(ef.dir, normalized(sub(a.pos, c.pos))) > 0.99,
        'tiro no alvo VIVO (não no toque)'
      );
    }
    igual(c.comandar({ acao: 'tiro' }, m, alvos), 'recusado: recarga', 'recarga segura o 2º toque');
    const evs2 = rodarCom(c, m, alvos, a, 1.2);
    checar(evs2.includes('acerto:reativo:0'), 'acertou o alvo');
  });

  /** A MARCA nasce DURANTE o caminho, quando a ponta do traço alcança o alvo. */
  it('marca nasce durante o caminho', () => {
    const [m, c] = setup(MAPA);
    const a = adv(v2(200, 200));
    const alvos = [alvoAdv(a, m)];
    checar(
      c.tracar([{ ...c.pos }, add(c.pos, v2(80, 0)), v2(200, 200)], m, true, alvos).startsWith('ok'),
      'traço'
    );
    igual(c.miraFinalId, 'reativo:0', 'marcou durante o caminho');
  });

  // ---------------------------------------------------------------- v0.11: sprint do segurar

  /** SEGURAR durante um CAMINHO = SPRINT: acelera e gasta energia. */
  it('sprint durante o caminho gasta energia', () => {
    const [m, c] = setup(MAPA);
    c.comandar({ acao: 'mover', pontos: [v2(330, 48)] }, m, []);
    rodar(c, m, 0.3);
    igual(c.comandar({ acao: 'segurar' }, m, []), 'ok: sprint', 'segurar com caminho corre');
    checar(c._sprint, 'sprint ligado');
    const e0 = c.energia;
    const antes = { ...c.pos };
    rodar(c, m, 0.2);
    const v = distance(c.pos, antes) / 0.2;
    checar(v > 150, 'acelerou');
    checar(c.energia < e0 - 0.05, 'gastou energia');
    c.comandar({ acao: 'soltar_segurar' }, m, []);
    const e1 = c.energia;
    rodar(c, m, 0.3);
    checar(c.energia > e1, 'recuperou a energia');
  });

  /** v0.11.4: a CAUDA mantém o embalo depois do soltar. */
  it('cauda do sprint mantém o embalo depois de soltar', () => {
    const [m, c] = setup(MAPA);
    c.comandar({ acao: 'mover', pontos: [v2(340, 48)] }, m, []);
    rodar(c, m, 0.2);
    c.comandar({ acao: 'segurar' }, m, []);
    rodar(c, m, 0.2);
    c.comandar({ acao: 'soltar_segurar' }, m, []);
    const p0 = { ...c.pos };
    const e0 = c.energia;
    rodar(c, m, 0.1);
    const v = distance(c.pos, p0) / 0.1;
    checar(v > 140, 'ainda acelerado logo após soltar');
    rodar(c, m, 0.8);
    const p1 = { ...c.pos };
    rodar(c, m, 0.1);
    const v2med = distance(c.pos, p1) / 0.1;
    checar(v2med < 125, 'voltou à velocidade normal depois da cauda');
    checar(c.energia > e0, 'a energia não é mais gasta ao soltar');
  });

  // ---------------------------------------------------------------- v0.18: rampa de aceleração

  /** Toda caminhada NOVA começa lenta e chega à velocidade normal. */
  it('rampa de aceleração no começo da rota', () => {
    const [m, c] = setup(MAPA);
    c.comandar({ acao: 'mover', pontos: [v2(376, 48)] }, m, []);
    const p0 = { ...c.pos };
    rodar(c, m, 0.1);
    const primeiro = distance(c.pos, p0);
    // passa a rampa (0,3 s) e mede o MESMO 0,1 s em velocidade de cruzeiro
    rodar(c, m, 0.4);
    const p1 = { ...c.pos };
    rodar(c, m, 0.1);
    const cruzeiro = distance(c.pos, p1);
    checar(primeiro < cruzeiro * 0.6, 'o começo é mais lento');
    checar(cruzeiro > 9, 'depois da rampa anda na velocidade normal');
    perto(c._rampaT, c._rampaS(), 0.001, 'a rampa já completou');
  });

  /** A rampa REARMA só numa rota NOVA: crescer o traço não reinicia o relógio. */
  it('rampa rearma só com rota nova', () => {
    const [m, c] = setup(MAPA);
    const origem = { ...c.pos };
    // v0.45: caminho CURTO = caminhada (a rampa continua valendo para ela)
    checar(c.tracar([origem, add(origem, v2(36, 0))], m, true).startsWith('ok'), 'traço');
    rodar(c, m, 0.2);
    const tAntes = c._rampaT;
    checar(tAntes > 0, 'a rampa começou');
    checar(
      c.tracar([origem, add(origem, v2(36, 0)), add(origem, v2(42, 0))], m, false).startsWith('ok'),
      'o traço cresce'
    );
    checar(c._rampaT >= tAntes, 'crescer o traço NÃO reinicia a rampa');
    c.comandar({ acao: 'mover', pontos: [add(c.pos, v2(24, 0))] }, m, []);
    perto(c._rampaT, 0.0, 0.001, 'um caminho NOVO (ainda curto) rearma a rampa');
  });

  /** Traço ao vivo que CONTINUA um SEGURAR preserva sprint e rampa. */
  it('rota nova continuando o segurar preserva sprint e rampa', () => {
    const [m, c] = setup(MAPA);
    checar(c.tracar([{ ...c.pos }, v2(376, 48)], m, true).startsWith('ok'), 'traço');
    rodar(c, m, 0.4); // a rampa já passou
    igual(c.comandar({ acao: 'segurar' }, m, []), 'ok: sprint', 'segurar com caminho corre');
    checar(c._sprint, 'sprint ligado');
    perto(c._rampaT, c._rampaS(), 0.001, 'a rampa já completou');
    const base = { ...c.pos };
    checar(
      c.tracar([base, add(base, v2(80, 0))], m, true).startsWith('ok'),
      'rota nova a partir da posição atual'
    );
    checar(c._sprint, 'o sprint CONTINUA na rota nova');
    checar(c._fatorRampa() > 0.95, 'sem rearmar a rampa');
    igual(c.comandar({ acao: 'soltar_segurar' }, m, []), 'ok', 'soltar encerra');
    checar(!c._sprint, 'sprint desligado');
    checar(c._sprintCaudaT > 0, 'a cauda mantém o embalo');
    checar(
      c.tracar([{ ...c.pos }, add(c.pos, v2(0, 80))], m, true).startsWith('ok'),
      'outro caminho'
    );
    checar(
      c._fatorRampa() > 0.95,
      'já trotando, o caminho novo mantém a velocidade (v0.45)'
    );
  });

  // ---------------------------------------------------------------- v0.18: carga cancelada

  /** Um caminho NOVO cancela a carga do tiro. */
  it('caminho novo cancela a carga', () => {
    const [m, c] = setup(MAPA);
    c.comandar({ acao: 'mover', pontos: [v2(300, 48)] }, m, []);
    igual(
      c.comandar({ acao: 'tiro', alvo: add(c.pos, v2(0, 100)) }, m, marcado(c, m)),
      'ok: carregando',
      'carrega'
    );
    checar(c.carregando(), 'carregando');
    c.comandar({ acao: 'mover', pontos: [v2(48, 240)] }, m, []);
    checar(!c.carregando(), 'a carga foi cancelada pelo caminho novo');
    perto(c.carga(), 0.0, 0.001, 'carga zerada');
    const evs = rodar(c, m, 1.1);
    checar(!evs.includes('tiro:disparo'), 'não disparou');
    checar(c.emRota(), 'segue o caminho novo');
  });

  /** Um SEGURAR cancela a carga (o jogador mudou de ideia) e CORRE. */
  it('segurar cancela a carga e corre', () => {
    const [m, c] = setup(MAPA);
    c.comandar({ acao: 'mover', pontos: [v2(330, 48)] }, m, []);
    rodar(c, m, 0.4); // a rampa já passou
    igual(
      c.comandar({ acao: 'tiro', alvo: add(c.pos, v2(0, 100)) }, m, marcado(c, m)),
      'ok: carregando',
      'carrega'
    );
    rodar(c, m, 0.2);
    checar(c.carregando(), 'carregando');
    igual(c.comandar({ acao: 'segurar' }, m, []), 'ok: sprint', 'segurar cancela a carga e corre');
    checar(!c.carregando(), 'a carga foi cancelada');
    checar(c._sprint, 'sprint ligado');
    const e0 = c.energia;
    const antes = { ...c.pos };
    rodar(c, m, 0.2);
    const v = distance(c.pos, antes) / 0.2;
    checar(v > 150, 'acelerou');
    checar(c.energia < e0 - 0.05, 'gastou energia');
    igual(c.comandar({ acao: 'soltar_segurar' }, m, []), 'ok', 'soltar não atira');
    checar(!c.carregando(), 'continua sem carga');
  });

  /** SEGURAR sem caminho nem alvo = HABILIDADE (cavar). */
  it('segurar sem caminho cava (config antiga, nome = cavar)', () => {
    const [m, c] = setup(TERRA, TUNEL, 5, comCavar());
    c.pos = v2(16, 48); // célula (0,1) = terra fofa
    checar(c.comandar({ acao: 'segurar' }, m, []).startsWith('ok'), 'segurar sem caminho cava');
    checar(c.escavando, 'cavando já');
    rodar(c, m, 1.2);
    igual(c.camada, SUBSOLO, 'desceu');
  });

  /** v0.11.3: a LINHA apaga o trecho já andado (`tracoT`, nunca volta). */
  it('traço vai apagando o trecho andado', () => {
    const [m, c] = setup(MAPA);
    c.comandar({ acao: 'mover', pontos: [v2(240, 48)] }, m, []);
    let ultimo = 0;
    let subiu = false;
    let t = 0;
    while (c.emRota() && t < 3) {
      c.passo(DT, m, []);
      c.drenarEventos();
      if (c.tracoT > 0.1) subiu = true;
      checar(c.tracoT >= ultimo - 0.01, 'o corte nunca volta');
      ultimo = c.tracoT;
      t += DT;
    }
    checar(subiu, 'o corte avançou enquanto andava');
    const total = comprimento(c.traco);
    checar(c.tracoT <= total + 0.01, 'corte dentro do traço');
  });

  // ---------------------------------------------------------------- v0.11.1: estrada que não corta

  /** O LAÇO é ANDADO: passa pelo lado direito e pelo fundo, e termina no fim. */
  it('laço é andado sem cortar a volta', () => {
    const [m, c] = setup(MAPA);
    c.comandar(
      { acao: 'mover', pontos: [v2(240, 48), v2(240, 190), v2(110, 190), v2(110, 30)] },
      m,
      []
    );
    let direita = false;
    let fundo = false;
    let barrado = 0;
    let t = 0;
    while (c.emRota() && t < 10) {
      c.passo(DT, m, []);
      c.drenarEventos();
      if (c.barrado()) barrado++;
      if (c.pos.x > 210 && c.pos.y > 150) direita = true;
      if (c.pos.y > 170 && c.pos.x < 150) fundo = true;
      t += DT;
    }
    checar(direita, 'passou pelo lado direito do laço');
    checar(fundo, 'passou pelo fundo do laço');
    checar(!c.emRota(), 'a rota terminou (não cortou para a volta)');
    checar(barrado === 0, 'não parou na barreira');
    while (c.emInercia()) c.passo(DT, m, []);
    checar(distance(c.pos, v2(110, 30)) < 40, 'terminou perto do fim do laço');
  });

  /** O BICO é andado ATÉ A PONTA e continua. */
  it('bico é andado até a ponta e continua', () => {
    const [m, c] = setup(MAPA);
    c.comandar(
      {
        acao: 'mover',
        pontos: [v2(150, 48), v2(150, 160), v2(150, 48), v2(280, 48)],
      },
      m,
      []
    );
    let fundo = false;
    let barrado = 0;
    let t = 0;
    while (c.emRota() && t < 10) {
      c.passo(DT, m, []);
      c.drenarEventos();
      if (c.barrado()) barrado++;
      if (c.pos.y > 150) fundo = true;
      t += DT;
    }
    checar(fundo, 'chegou na ponta do bico');
    checar(!c.emRota(), 'saiu do bico (não travou na ponta)');
    checar(barrado === 0, 'não parou na barreira');
    while (c.emInercia()) c.passo(DT, m, []);
    checar(c.pos.x > 260, 'continuou o caminho depois do bico');
  });

  /** BEIRA DE ÁGUA: o desvio orgânico não pode empurrar para dentro do mar. */
  it('beira de água não trava quando a rota contorna', () => {
    const [m, c] = setup(COSTA);
    c.pos = v2(48, 65); // 1 px abaixo da linha da água
    checar(
      c.comandar({ acao: 'mover', pontos: [v2(340, 65)] }, m, []).startsWith('ok'),
      'rota pela beira'
    );
    let barrado = 0;
    let t = 0;
    while (c.emRota() && t < 6) {
      c.passo(DT, m, []);
      c.drenarEventos();
      if (c.barrado()) barrado++;
      t += DT;
    }
    checar(barrado === 0, 'não travou na beira');
    checar(!c.emRota(), 'percorreu a beira toda');
    while (c.emInercia()) c.passo(DT, m, []);
    checar(c.pos.x > 320, 'chegou ao fim da beirada');
  });

  /** AMONTOADO no meio do traço: um laço de 20×22 px não é andado. */
  it('amontoado curto é cortado da rota', () => {
    const [m, c] = setup(MAPA);
    c.comandar(
      {
        acao: 'mover',
        pontos: [
          v2(120, 48),
          v2(140, 48),
          v2(140, 70),
          v2(120, 70),
          v2(120, 48),
          v2(240, 48),
        ],
      },
      m,
      []
    );
    checar(c.rota.length <= 4, 'a rota ficou curta');
    for (const p of c.rota) checar(p.y < 60, 'não sobrou o laço na rota');
    checar(c.totalRota < 220, 'comprimento sem o amontoado');
    let t = 0;
    while (c.emRota() && t < 5) {
      c.passo(DT, m, []);
      c.drenarEventos();
      t += DT;
    }
    while (c.emInercia()) c.passo(DT, m, []);
    checar(c.pos.x > 235, 'seguiu ao fim');
  });

  // ---------------------------------------------------------------- inércia no sprint

  /** Distância de frenagem fora da rota, com e sem o segurar. */
  function frenagem(sprint: boolean): number {
    const [m, c] = setup(MAPA);
    c.comandar({ acao: 'mover', pontos: [v2(340, 48)] }, m, []);
    if (sprint) c.comandar({ acao: 'segurar' }, m, []);
    let t = 0;
    while (c.emRota() && t < 8) {
      c.passo(DT, m, []);
      c.drenarEventos();
      t += DT;
    }
    const p0 = { ...c.pos };
    let t2 = 0;
    while (c.emInercia() && t2 < 2) {
      c.passo(DT, m, []);
      c.drenarEventos();
      t2 += DT;
    }
    return distance(c.pos, p0);
  }

  it('inércia do sprint é um pouco maior', () => {
    const normal = frenagem(false);
    const sprint = frenagem(true);
    checar(normal > 8 && normal < 24, 'frenagem normal curta');
    checar(sprint > normal + 3, 'frenagem do sprint um pouco maior');
    checar(sprint < normal + 20, 'não exagera no sprint');
  });

  // ---------------------------------------------------------------- v0.11.4: ajustes do operador

  /** Passar POR CIMA e SEGUIR para longe não deixa a marca. */
  it('passar por cima e seguir longe não volta para bater', () => {
    const [m, c] = setup(MAPA);
    const a = adv(v2(150, 48));
    const alvos = [alvoAdv(a, m)];
    // TRAÇO AO VIVO: a ponta chega no inimigo...
    checar(
      c.tracar([{ ...c.pos }, v2(150, 48)], m, true, alvos).startsWith('ok'),
      'traço até o inimigo'
    );
    igual(c.miraFinalId, 'reativo:0', 'marcou ao chegar nele');
    // ...e continua, sem soltar o dedo, até LONGE dele
    checar(
      c.tracar([{ ...c.pos }, v2(150, 48), v2(330, 48)], m, false, alvos).startsWith('ok'),
      'segue o traço'
    );
    igual(c.miraFinalId, '', 'a marca saiu quando a ponta se afastou');
    const evs = rodarCom(c, m, alvos, a, 5.0);
    checar(evs.includes('batida:reativo:0'), 'deu a batida ao passar');
    checar(!evs.includes('golpe_final:reativo:0'), 'NÃO voltou para o golpe final');
    checar(c.pos.x > 300, 'foi até o fim do caminho, sem voltar');
  });

  /** O pulo PEDIDO durante o ar sai no quadro em que o primeiro termina. */
  it('pulo pedido no ar sai ao terminar o primeiro', () => {
    const [m, c] = setup(MAPA);
    checar(c.comandar({ acao: 'pular' }, m, []).startsWith('ok'), '1º pulo');
    rodar(c, m, 0.1);
    igual(c.comandar({ acao: 'pular' }, m, []), 'ok: pulo na fila', 'o 2º pulo fica na fila');
    // sem NENHUM comando novo, o 2º sobe quando o 1º pousa (~0,32 s depois)
    const evs = rodar(c, m, 0.5);
    let ons = 0;
    for (const e of evs) if (e === 'pulo:on') ons++;
    igual(ons, 1, 'o 2º pulo saiu sozinho');
    checar(c.z > 6, 'está no ar no 2º pulo');
    perto(c._puloFilaT, 0.0, 0.001, 'a fila foi consumida');
  });

  /** Distância andada DURANTE um pulo, numa rota reta. */
  function puloAndado(sprint: boolean): number {
    const [m, c] = setup(MAPA);
    c.comandar({ acao: 'mover', pontos: [v2(340, 48)] }, m, []);
    rodar(c, m, 0.15);
    if (sprint) {
      c.comandar({ acao: 'segurar' }, m, []);
      rodar(c, m, 0.2);
      c.comandar({ acao: 'soltar_segurar' }, m, []);
    }
    c.comandar({ acao: 'pular' }, m, []);
    const p0 = { ...c.pos };
    let t = 0;
    while (c.noAr() && t < 1) {
      c.passo(DT, m, []);
      c.drenarEventos();
      t += DT;
    }
    return distance(c.pos, p0);
  }

  /** Depois de soltar o acelerador ainda dá para PULAR acelerado. */
  it('pulo com cauda do sprint vai mais longe', () => {
    const normal = puloAndado(false);
    const comCauda = puloAndado(true);
    checar(normal > 20, 'o pulo normal anda');
    checar(comCauda > normal * 1.2, 'o pulo com cauda vai mais longe');
  });

  // ---------------------------------------------------------------- v0.11.5: laço é só caminho

  /** Desenhar um círculo é CAMINHO — não nasce marca de área nem sai ONDA. */
  it('laço desenhado não vira mais ataque em área', () => {
    const [m, c] = setup(MAPA);
    const a = adv(v2(175, 119));
    const alvos = [alvoAdv(a, m)];
    checar(
      c.comandar(
        { acao: 'mover', pontos: [v2(240, 48), v2(240, 190), v2(110, 190), v2(110, 30)] },
        m,
        alvos
      ).startsWith('ok'),
      'rota com laço'
    );
    const lacos = c.marcas.filter((mm) => mm.tipo === 'laco').length;
    igual(lacos, 0, 'nenhuma marca de área');
    checar(c.totalRota > 200, 'a rota do laço continua valendo');
    const evs = rodarCom(c, m, alvos, a, 8.0);
    checar(!evs.includes('laco:onda'), 'nenhuma onda saiu');
    checar(!c.emRota(), 'andou o caminho até o fim');
  });

  // ---------------------------------------------------------------- v0.13: pulo automático e pulo no sprint

  it('pulo auto vem ligado por padrão (R7, 2026-12-17)', () => {
    const [, c] = setup(DEGRAU);
    checar(c.puloAuto, 'padrão ligado (R7: o automático volta a ser o padrão nos baixos)');
    const cfg = cloneAcoes();
    cfg.pular!.auto_padrao = false;
    const c2 = new Corpo(cfg);
    checar(!c2.puloAuto, 'o dado `pular.auto_padrao` desliga');
  });

  it('pulo auto sobe o degrau de um nível e segue', () => {
    const [m, c] = setup(DEGRAU);
    c.puloAuto = true;
    checar(
      c.comandar({ acao: 'mover', pontos: [v2(336, 48)] }, m, []).startsWith('ok'),
      'aceitou a rota'
    );
    const evs = rodar(c, m, 6.0);
    checar(evs.includes('pulo:auto'), 'pulou sozinho');
    checar(c.pos.x > 280, 'subiu o degrau e seguiu no planalto');
  });

  it('pulo auto desligado para no degrau', () => {
    const [m, c] = setup(DEGRAU);
    c.puloAuto = false;
    c.comandar({ acao: 'mover', pontos: [v2(336, 48)] }, m, []);
    const evs = rodar(c, m, 2.0);
    checar(!evs.includes('pulo:auto'), 'não pulou com o sistema desligado');
    checar(c.barrado(), 'parou na barreira');
    checar(c.pos.x < 140, 'ficou antes do degrau');
  });

  it('pulo auto não pula dois níveis', () => {
    const [m, c] = setup(DEGRAU_DOIS);
    c.puloAuto = true;
    c.comandar({ acao: 'mover', pontos: [v2(336, 48)] }, m, []);
    const evs = rodar(c, m, 2.0);
    checar(!evs.includes('pulo:auto'), 'degrau de 2 níveis não dispara');
    checar(c.barrado(), 'continua parado na beirada');
  });

  it('pulo auto não pula quando o caminho acaba antes do degrau', () => {
    const [m, c] = setup(DEGRAU);
    c.puloAuto = true;
    c.comandar({ acao: 'mover', pontos: [v2(120, 48)] }, m, []);
    const evs = rodar(c, m, 1.5);
    checar(!evs.includes('pulo:auto'), 'sem caminho do outro lado, não pula');
    checar(c.pos.x < 128, 'parou na ponta do caminho');
  });

  /** Distância andada DURANTE um pulo, com `pular.sprint_fator` configurável. */
  function puloAndadoCom(sprint: boolean, cfg: Defs): number {
    const [m, c] = setup(MAPA, [], 5, cfg);
    c.comandar({ acao: 'mover', pontos: [v2(340, 48)] }, m, []);
    rodar(c, m, 0.15);
    if (sprint) {
      c.comandar({ acao: 'segurar' }, m, []);
      rodar(c, m, 0.2);
      c.comandar({ acao: 'soltar_segurar' }, m, []);
    }
    c.comandar({ acao: 'pular' }, m, []);
    const p0 = { ...c.pos };
    let t = 0;
    while (c.noAr() && t < 1) {
      c.passo(DT, m, []);
      c.drenarEventos();
      t += DT;
    }
    return distance(c.pos, p0);
  }

  /** v0.13: no AR com o sprint (ou a cauda) o avanço ganha `pular.sprint_fator`. */
  it('pulo no sprint alonga o avanço do ar', () => {
    const sem = cloneAcoes();
    sem.pular!.sprint_fator = 1.0;
    const com = cloneAcoes();
    com.pular!.sprint_fator = 1.5;
    const dSem = puloAndadoCom(true, sem);
    const dCom = puloAndadoCom(true, com);
    checar(dSem > 30, 'o pulo acelerado anda');
    checar(dCom > dSem * 1.3, 'o fator alonga o pulo');
  });

  /** O fator é SÓ do ar: o pulo normal (sem sprint) não muda. */
  it('pulo normal não muda com o fator do sprint', () => {
    const sem = cloneAcoes();
    sem.pular!.sprint_fator = 1.0;
    const com = cloneAcoes();
    com.pular!.sprint_fator = 1.5;
    const dSem = puloAndadoCom(false, sem);
    const dCom = puloAndadoCom(false, com);
    checar(Math.abs(dCom - dSem) < 4, 'sem sprint o fator não vale');
  });

  /** Vão de ÁGUA curto ANTES do degrau: o automático cruza o vão e sobe. */
  it('pulo auto cruza vão curto e sobe o degrau', () => {
    const [m, c] = setup([',,,,,,,,,,,,', ',,,,~^^^^^^^', ',,,,,,,,,,,,']);
    c.puloAuto = true;
    c.comandar({ acao: 'mover', pontos: [v2(336, 48)] }, m, []);
    const evs = rodar(c, m, 6.0);
    checar(evs.includes('pulo:auto'), 'pulou o vão e subiu');
    checar(c.pos.x > 200, 'chegou ao planalto');
  });

  /** Água no MESMO nível não é obstáculo de um nível: não pula. */
  it('pulo auto não pula vão de água no mesmo nível', () => {
    // coluna de água de ponta a ponta (não dá para CONTORNAR; só pular)
    const [m, c] = setup([',,,,~,,,,,,,', ',,,,~,,,,,,,', ',,,,~,,,,,,,']);
    c.puloAuto = true;
    c.comandar({ acao: 'mover', pontos: [v2(336, 48)] }, m, []);
    const evs = rodar(c, m, 2.0);
    checar(!evs.includes('pulo:auto'), 'sem degrau de altura, não pula');
    checar(c.pos.x < 132, 'ficou na beira da água');
  });

  /** Vão de 2 células antes do degrau, sem sprint: não alcança. */
  it('pulo auto não pula vão de 2 células sem sprint', () => {
    const [m, c] = setup([',,,,,,,,,,,,', ',,,,~~^^^^^^', ',,,,,,,,,,,,']);
    c.puloAuto = true;
    c.comandar({ acao: 'mover', pontos: [v2(336, 48)] }, m, []);
    const evs = rodar(c, m, 2.0);
    checar(!evs.includes('pulo:auto'), 'pouso fora do alcance não dispara');
    checar(c.barrado(), 'para na beira do vão');
    checar(c.pos.x < 140, 'ficou antes do vão');
  });

  /** Com o SPRINT o mesmo vão de 2 células passa a ser alcançável. */
  it('pulo auto com sprint cruza vão de 2 células', () => {
    const [m, c] = setup([',,,,,,,,,,,,', ',,,,~~^^^^^^', ',,,,,,,,,,,,']);
    c.puloAuto = true;
    c.comandar({ acao: 'mover', pontos: [v2(336, 48)] }, m, []);
    c.comandar({ acao: 'segurar' }, m, []);
    const evs = rodar(c, m, 6.0);
    checar(evs.includes('pulo:auto'), 'o pulo do sprint alcança');
    checar(c.pos.x > 200, 'chegou ao planalto');
  });
});

// ---------------------------------------------------------------- regra de TERRENO (neve/trilha)
// A regra é EXTERNA e injetada pelo jogo (`Corpo.terreno`); aqui provamos que
// o corpo obedece: a neve funda atrasa, a trilha compacta devolve a velocidade
// normal e o sprint custa mais energia na neve.
describe('terreno da criatura', () => {
  /** Traça a MESMA rota reta por `segundos` e devolve a distância andada. */
  function andarCom(terreno: RegraTerreno | null, segundos: number): number {
    const [m, c] = setup(MAPA);
    c.terreno = terreno;
    checar(c.tracar([v2(48, 48), v2(300, 48)], m, true).startsWith('ok'), 'traço aceito');
    const inicio = { ...c.pos };
    rodar(c, m, segundos);
    return distance(c.pos, inicio);
  }

  it('neve funda atrasa a marcha da criatura', () => {
    // 0,65 = 1 − atraso (0,35) da superfície na neve funda sem trilha.
    const neve: RegraTerreno = { fatorVelocidade: () => 0.65, ganhoEnergia: () => 0 };
    const comNeve = andarCom(neve, 0.6);
    const semNeve = andarCom(null, 0.6);
    checar(semNeve > 10, 'andou sem terreno');
    const razao = comNeve / semNeve;
    checar(razao > 0.62 && razao < 0.68, `neve andou ~65% (${razao.toFixed(3)})`);
  });

  it('trilha compacta devolve a velocidade normal', () => {
    // A trilha pisada devolve 1 na superfície: o corpo anda como sem terreno.
    const trilha: RegraTerreno = { fatorVelocidade: () => 1, ganhoEnergia: () => 0 };
    const comTrilha = andarCom(trilha, 0.6);
    const semTerreno = andarCom(null, 0.6);
    perto(comTrilha, semTerreno, 1e-6, 'mesma distância no mesmo tempo');
  });

  it('sprint custa mais energia na neve funda', () => {
    const [m1, c1] = setup(MAPA);
    const [m2, c2] = setup(MAPA);
    c1.terreno = { fatorVelocidade: () => 1, ganhoEnergia: () => 0.3 };
    for (const [m, c] of [
      [m1, c1],
      [m2, c2],
    ] as [Mundo, Corpo][]) {
      c.comandar({ acao: 'mover', pontos: [v2(330, 48)] }, m, []);
      rodar(c, m, 0.3);
      igual(c.comandar({ acao: 'segurar' }, m, []), 'ok: sprint', 'segurar com caminho corre');
    }
    perto(c1.energia, c2.energia, 1e-9, 'mesma energia antes do sprint');
    rodar(c1, m1, 0.5);
    rodar(c2, m2, 0.5);
    checar(c1.energia < c2.energia, 'a neve gastou mais energia');
    const gastoNeve = 1 - c1.energia;
    const gastoSeco = 1 - c2.energia;
    const razao = gastoNeve / gastoSeco;
    checar(razao > 1.25 && razao < 1.35, `gasto ~30% maior (${razao.toFixed(3)})`);
  });
});

describe('Corpo.levarGolpe — reação direta', () => {
  it.each([acoesJson.reacao.empurrao_velocidade, 84])(
    'normaliza a direção, desliza a %s px/s e limita o deslocamento à força',
    (velocidade) => {
      const cfg = cloneAcoes();
      cfg.reacao = { ...cfg.reacao, empurrao_velocidade: velocidade };
      const [m, c] = setup(MAPA, [], 5, cfg);
      c.pos = v2(160, 96);
      const inicio = { ...c.pos };
      expect(c.levarGolpe(v2(3, 4), 50, 1.5)).toBe(true);
      expect(c.pos).toEqual(inicio); // recebe o impulso; só passo() desloca
      expect(c.drenarEventos()).toEqual(['levou:golpe']);

      c.passo(0.05, m);
      pertoV(c.pos, add(inicio, v2(0.6 * velocidade * 0.05, 0.8 * velocidade * 0.05)));
      expect(c.atordoado()).toBe(true);
      c.passo(0.6, m);
      pertoV(c.pos, add(inicio, v2(30, 40)));
      c.passo(0.05, m);
      pertoV(c.pos, add(inicio, v2(30, 40)), 1e-6, 'o impulso acabou, mesmo ainda atordoado');
    },
  );

  it.each(['sprint', 'cauda'])('corta %s, guarda a rota e volta a andar ao sair do atordoamento', (estado) => {
    const [m, c] = setup(MAPA);
    expect(c.comandar({ acao: 'mover', pontos: [v2(340, 48)] }, m)).toMatch(/^ok/);
    expect(c.comandar({ acao: 'segurar' }, m)).toBe('ok: sprint');
    if (estado === 'cauda') {
      c.comandar({ acao: 'soltar_segurar' }, m);
      expect(c._sprintCaudaT).toBeGreaterThan(0);
    } else expect(c.correndo()).toBe(true);
    const rota = c.rota.map((p) => ({ ...p }));
    const pos = { ...c.pos };
    const rotaT = c.rotaT;

    expect(c.levarGolpe(v2(1, 0), 0, 0.25)).toBe(true);
    expect(c.correndo()).toBe(false);
    expect(c._sprintCaudaT).toBe(0);
    expect(c.emRota()).toBe(true);
    expect(c.comandar({ acao: 'mover', pontos: [v2(48, 180)] }, m)).toBe('recusado: atordoado');
    c.passo(0.125, m);
    expect(c.pos).toEqual(pos);
    expect(c.rota).toEqual(rota);
    expect(c.rotaT).toBe(rotaT);
    c.passo(0.125, m);
    expect(c.atordoado()).toBe(false);
    expect(c.invencivel()).toBe(true);
    expect(c.pos.x).toBeGreaterThan(pos.x);
    // A projeção da rota usa a posição ANTES do movimento deste passo.
    expect(c.rotaT).toBe(rotaT);
    c.passo(DT, m);
    expect(c.rotaT).toBeGreaterThan(rotaT);
  });

  it.each([acoesJson.reacao.invencivel_s, 0.35])(
    'recusa novos golpes até terminar a invencibilidade configurada de %s s',
    (invencivelS) => {
      const cfg = cloneAcoes();
      cfg.reacao = { ...cfg.reacao, invencivel_s: invencivelS };
      const [m, c] = setup(MAPA, [], 5, cfg);
      expect(c.levarGolpe(v2(1, 0), 0, 0.2)).toBe(true);
      c.drenarEventos();
      c.passo(0.2, m);
      expect(c.atordoado()).toBe(false);
      expect(c.invencivel()).toBe(true);
      perto(c._invencivelT, invencivelS - 0.2, 1e-9);
      expect(c.levarGolpe(v2(0, 1), 90, 2)).toBe(false);
      expect(c.atordoadoT).toBe(0);
      expect(c._empurraoExt).toEqual(v2(0, 0));
      perto(c._invencivelT, invencivelS - 0.2, 1e-9, 'a recusa não renova a janela');
      expect(c.drenarEventos()).toEqual([]);

      c.passo(invencivelS - 0.2 - 0.01, m);
      expect(c.invencivel()).toBe(true);
      expect(c.levarGolpe(v2(1, 0), 0, 0)).toBe(false);
      c.passo(0.011, m);
      expect(c.invencivel()).toBe(false);
      expect(c.levarGolpe(v2(0, 1), 12, 0.1)).toBe(true);
      expect(c.drenarEventos()).toEqual(['levou:golpe']);
      expect(c._empurraoExt).toEqual(v2(0, 12));
    },
  );

  it('recusa no subsolo e enquanto atordoado mesmo após vencer a invencibilidade', () => {
    const [m, c] = setup(MAPA);
    c.camada = SUBSOLO;
    expect(c.levarGolpe(v2(1, 0), 30, 1.2)).toBe(false);
    expect(c.atordoadoT).toBe(0);
    expect(c.invencivel()).toBe(false);
    expect(c._empurraoExt).toEqual(v2(0, 0));
    expect(c.drenarEventos()).toEqual([]);
    c.camada = SUPERFICIE;
    expect(c.levarGolpe(v2(1, 0), 0, 1.2)).toBe(true);
    c.drenarEventos();
    c.passo(acoesJson.reacao.invencivel_s + 0.01, m);
    expect(c.invencivel()).toBe(false);
    expect(c.atordoado()).toBe(true);
    const restante = c.atordoadoT;
    expect(c.levarGolpe(v2(1, 0), 60, 2)).toBe(false);
    expect(c.atordoadoT).toBe(restante);
    expect(c._empurraoExt).toEqual(v2(0, 0));
    expect(c.drenarEventos()).toEqual([]);
  });
});

describe('toque interrompido (B2): o corpo anula o que o toque começou', () => {
  it('rota ao vivo cancelada para onde está: sem fim de rota, inércia, marca ou golpe final', () => {
    const [m, c] = setup(MAPA);
    expect(c.tracar([v2(48, 48), v2(300, 48)], m, true)).toMatch(/^ok/);
    rodar(c, m, 0.5);
    expect(c.emRota()).toBe(true);
    const parou = { ...c.pos };
    expect(c.cancelarRota()).toBe(true);
    expect(c.drenarEventos()).toEqual(['rota:cancelada']);
    expect(c.emRota()).toBe(false);
    expect(c.emInercia()).toBe(false);
    expect(c.traco).toEqual([]);
    expect(c.marcas).toEqual([]);
    expect(c.miraFinalId).toBe('');
    // Descansa a pausa de depois de um caminho: não sai andando sozinho.
    const eventos = rodar(c, m, (acoes.rota?.auto_espera_s ?? 5) - 0.2);
    expect(eventos).not.toContain('rota:fim');
    pertoV(c.pos, parou, 0.001, 'ficou onde o toque foi interrompido');
  });

  it('cancelar sem rota não inventa evento', () => {
    const [, c] = setup(MAPA);
    expect(c.cancelarRota()).toBe(false);
    expect(c.drenarEventos()).toEqual([]);
  });

  it('sprint do segurar para sem cauda; a energia volta a recuperar', () => {
    const [m, c] = setup(MAPA);
    expect(c.comandar({ acao: 'mover', pontos: [v2(340, 48)] }, m)).toMatch(/^ok/);
    expect(c.comandar({ acao: 'segurar' }, m)).toBe('ok: sprint');
    rodar(c, m, 0.3);
    c.drenarEventos();
    expect(c.cancelarSegurar()).toBe(true);
    expect(c.drenarEventos()).toEqual(['sprint:off']);
    expect(c.correndo()).toBe(false);
    expect(c._sprintCaudaT).toBe(0);
    expect(c.emRota()).toBe(true); // a rota já confirmada é de outro toque
    const energia = c.energia;
    rodar(c, m, 0.3);
    expect(c.energia).toBeGreaterThan(energia);
  });

  it('cavar iniciado pelo segurar é abortado: não muda de camada nem entra em recarga', () => {
    const [m, c] = setup(TERRA, TUNEL, 5, comCavar());
    c.pos = v2(16, 48); // terra fofa
    expect(c.comandar({ acao: 'segurar' }, m)).toMatch(/^ok/);
    expect(c.escavando).toBe(true);
    rodar(c, m, 0.3);
    c.drenarEventos();
    expect(c.cancelarSegurar()).toBe(true);
    expect(c.drenarEventos()).toEqual(['habilidade:off']);
    expect(c.escavando).toBe(false);
    rodar(c, m, 1.2);
    expect(c.camada).toBe(SUPERFICIE);
    // Nada se completou: pode cavar de novo na hora, e aí desce.
    expect(c.comandar({ acao: 'segurar' }, m)).toMatch(/^ok/);
    rodar(c, m, 1.2);
    expect(c.camada).toBe(SUBSOLO);
  });

  it('não anula o que veio de outro toque: carga de tiro em curso continua', () => {
    const [m, c] = setup(MAPA);
    expect(c.comandar({ acao: 'mover', pontos: [v2(300, 48)] }, m)).toMatch(/^ok/);
    expect(c.comandar({ acao: 'tiro', alvo: v2(300, 48) }, m, marcado(c, m))).toMatch(/^ok/);
    expect(c.carregando()).toBe(true);
    expect(c.cancelarSegurar()).toBe(false);
    expect(c.carregando()).toBe(true);
  });
});

describe('fim de rota: trote e pausa', () => {
  /** Roda até acabar a rota E a inércia de chegada. */
  function ateParar(c: Corpo, m: Mundo, limiteS = 12): void {
    let t = 0;
    while ((c.emRota() || c.emInercia()) && t < limiteS) {
      c.passo(DT, m, []);
      t += DT;
    }
  }

  it('a inércia de chegada continua sendo marcha (animação de trote)', () => {
    const [m, c] = setup(MAPA);
    checar(c.comandar({ acao: 'mover', pontos: [v2(300, 48)] }, m, []).startsWith('ok'), 'rota');
    let t = 0;
    while (c.emRota() && t < 8) {
      c.passo(DT, m, []);
      t += DT;
    }
    // Acabou a rota e AINDA desliza: é a inércia que a animação deve continuar
    // como Gallop/Walk (main.ts), senão o lobo trava em Idle escorregando.
    checar(!c.emRota(), 'rota acabou');
    checar(c.emInercia(), 'está na inércia de chegada');
    checar(c.trotando(), 'ainda em trote');
  });

  it('descansa 5 s depois do caminho antes da autonomia agir', () => {
    const [m, c] = setup(MAPA);
    checar(c.comandar({ acao: 'mover', pontos: [v2(220, 48)] }, m, []).startsWith('ok'), 'rota');
    ateParar(c, m);
    checar(c.emAutonomia(), 'parou de andar');
    const p0 = { ...c.pos };
    // 4,5 s: a autonomia ainda NÃO se mexeu (nem sorteou destino).
    rodar(c, m, 4.5);
    pertoV(c.pos, p0, 0.001, 'parado durante a pausa');
    igual(c.autonomia, 'parado', 'autonomia em espera');
    // Passados os 5 s, a decisão acontece (o relógio da autonomia zera).
    rodar(c, m, 0.9);
    checar(c._autoT < 1, 'decidiu depois da pausa');
  });

  it('emDeslocamento cobre rota, inércia e vaguear da autonomia', () => {
    const [m, c] = setup(MAPA);
    checar(!c.emDeslocamento(), 'parado no começo');
    checar(c.tracar([v2(48, 48), v2(300, 48)], m, true).startsWith('ok'), 'traço');
    checar(c.emDeslocamento(), 'andando na rota');
    c.finalizarRota([]);
    let t = 0;
    while ((c.emRota() || c.emInercia()) && t < 10) {
      c.passo(DT, m, []);
      t += DT;
    }
    checar(!c.emDeslocamento(), 'parado na pausa depois do caminho');
    // O VAGAR da autonomia move o corpo com emRota() falso: é marcha também.
    c.autonomia = 'vagar';
    checar(c.emDeslocamento(), 'vagueando conta como deslocamento');
    c.autonomia = 'parado';
    checar(!c.emDeslocamento(), 'parado não conta');
  });
});
