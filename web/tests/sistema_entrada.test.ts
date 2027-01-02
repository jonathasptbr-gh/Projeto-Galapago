import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import acoesJson from '../../dados/acoes.json';
import gestosJson from '../../dados/gestos.json';
import terrenosJson from '../../dados/terrenos.json';
import { medidasDe, type Animal } from '../src/sim/animal';
import { criarComandos } from '../src/sim/comandos';
import { Corpo, type Defs } from '../src/sim/corpo';
import { type Terrenos, Mundo } from '../src/sim/mundo';
import { PX_POR_MM, SENSIBILIDADE_TRACO_MAX, TREMOR_PX } from '../src/sim/gestos';
import { Rng } from '../src/sim/rng';
import { FOLGA_TOQUE_PX } from '../src/sim/toque';
import { type Vec2, v2 } from '../src/sim/vec';
import { criarCamera } from '../src/sistemas/camera';
import { criarCaminho } from '../src/sistemas/caminho';
import { criarEntrada } from '../src/sistemas/entrada';
import type { Jogo, Quadro, VistaDela } from '../src/sistemas/tipos';
import { SEM_ICONE } from './apoio/mesa';
import { abrirPagina } from './apoio/pagina';

const PX = 32, LADO = 80, CORPO_PX = 40, PASSO = 1 / 60, SEGURAR_MS = gestosJson.limiares.segurar_min_ms;
/** Os métodos que o corpo ouve de quem manda nele. */
const OUVE = ['comandar', 'dirigir', 'tracar', 'finalizarRota', 'cancelarRota', 'cancelarSegurar'] as const;
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** O jogo sem desenho: a página, a câmera, o caminho, a entrada e o corpo de verdade num chão raso. */
function montar({ cena = true, neve = 0, alto = 0, ator = {}, animal = 'lobo' as Animal, crescida = 1 }: { crescida?: number; cena?: boolean; neve?: number; alto?: number; ator?: object; animal?: Animal } = {}) {
  const pagina = abrirPagina(), tela = pagina.elemento('game'), barra = pagina.elemento('bar');
  const mundo = Mundo.criar({ celula_px: PX, celulas: Array.from({ length: LADO }, () => ','.repeat(LADO)) }, terrenosJson as unknown as Terrenos);
  const corpo = new Corpo(structuredClone(acoesJson) as unknown as Defs);
  Object.assign(corpo, { tiroNoToque: true, rng: new Rng(5), pos: v2(40 * PX, 40 * PX), olhar: v2(0, -1) });
  const pedidos: string[] = [];
  /** Os bichos em volta (m). */
  const bichos: { x: number; z: number; y?: number; miudo?: boolean }[] = [];
  /** Onde a rota leu o chão. */
  const lidos: { x: number; z: number }[] = [];
  let naRota = false, tempo = 0, chao = alto;
  for (const m of OUVE) {
    const o = (corpo[m] as (...a: never[]) => unknown).bind(corpo);
    let dentro = false;
    (corpo as unknown as Record<string, unknown>)[m] = (...a: never[]) => {
      if (!dentro) pedidos.push(m === 'comandar' ? (a[0] as { acao: string }).acao : m);
      const fora = dentro;
      dentro = true;
      try { return o(...a); } finally { dentro = fora; }
    };
  }
  const janela = {
    origem: { x: 160, y: -320 }, mundo, superficie: { neveEm: () => neve },
    mapa: { origem: [160, -320] as [number, number], largura: LADO, altura: LADO, semente: 1, relevo: { edicoes: 0 } },
  };
  const cenaDe = (p: Vec2, em = { x: 0, z: 0 }): { x: number; z: number } => Object.assign(em, { x: janela.origem.x + p.x / PX, z: janela.origem.y + p.y / PX });
  const jogo = {
    palco: new THREE.Scene(), pipeline: { renderer: { domElement: tela }, cenaPorCima: new THREE.Scene() }, janela, alvos: [],
    chao: {
      visivel: (x: number, z: number) => (naRota && lidos.push({ x, z }), chao), dentro: () => true, doCorpo: () => chao, comLaje: () => chao, cena: cenaDe,
      local: (p: Vec2) => ({ x: janela.origem.x + p.x / PX, y: janela.origem.y + p.y / PX }),
      px: (x: number, z: number) => ({ x: (x - janela.origem.x) * PX, y: (z - janela.origem.y) * PX }),
      lajes: { topo: () => -Infinity, versao: () => 0, desde: () => [] },
      raio: { chao: () => 0, nivel: () => null, teto: () => -Infinity },
    },
    fauna: { alvos: (_x: number, _z: number, _r: number, _b: unknown, visita: (a: unknown) => void) => bichos.forEach((p) => visita({ pos: { x: p.x, y: p.z }, y: p.y, raio: 0.16, alto: 0, miudo: p.miudo ?? false })) },
    criatura: { corpo, comandos: criarComandos(() => ({ corpo, mundo, alvos: [], elemento: { alternar: () => void pedidos.push('elemento') } })), nado: () => 1, ator: () => ({ root: { position: new THREE.Vector3(cenaDe(corpo.pos).x, corpo.altitude(1) ?? chao, cenaDe(corpo.pos).z) }, foot: 0, comprimento: () => CORPO_PX / 32, espinha: () => CORPO_PX / 32, adiante: () => CORPO_PX / 64, ...ator }), medidas: () => medidasDe(animal), crescer: () => 1, crescida: () => crescida },
  } as unknown as Record<string, unknown>;
  const camera = criarCamera(jogo as unknown as Jogo);
  // Como em `ligar`: todos no mesmo objeto, que os sistemas leem quando precisam.
  const doIcone: string[] = [];
  Object.assign(jogo, { camera, interacao: { ...SEM_ICONE, segurar: (quem: string) => (doIcone.push(quem), false), soltar: (quem: string) => void doIcone.push(`soltou ${quem}`) } });
  const caminho = criarCaminho(jogo as unknown as Jogo);
  Object.assign(jogo, { caminho });
  const entrada = criarEntrada(jogo as unknown as Jogo);
  const caber = (largura: number, altura: number): void => { for (const s of [camera, caminho]) s.tela({ modo: 'natural', largura, altura, toque: true } as never); };
  caber(400, 800);
  if (cena) caminho.aquecer();
  camera.ligarAutomatica(false);
  camera.focar(cenaDe(corpo.pos).x, alto + 0.55, cenaDe(corpo.pos).z);

  /** `intervalo`: ms desde o quadro anterior. Devolve o ritmo do mundo. */
  function quadro(intervalo = 1000 / 60): number {
    pagina.relogio.ms += intervalo;
    entrada.decidir(pagina.relogio.ms, intervalo);
    tempo += PASSO;
    const ritmo = entrada.ritmo(), { x, z } = cenaDe(corpo.pos), q: Quadro = { real: PASSO, dt: PASSO, tempo, calendario: 0, agora: pagina.relogio.ms };
    corpo.passo(PASSO, mundo, []);
    naRota = true;
    caminho.passo(q);
    naRota = false;
    const dela: VistaDela = { corpo, ponto: corpo.pos, x, z, chao, acima: 0, meio: chao + 0.55, voo: null, andou: null, pousos: [] };
    camera.passo(q, dela);
    caminho.marcas(q, dela);
    return ritmo;
  }
  /** O que está à mostra na cena, por altura. */
  const aMostra = (): number[] => (jogo.palco as THREE.Scene).children.filter((o) => o.visible).map((o) => o.position.y);
  const quadros = (n: number): void => { for (let k = 0; k < n; k++) quadro(); };
  /** Desce o dedo e o arrasta, um quadro por passo; ele fica na tela. */
  function arrastar(id: number, x: number, y: number, dx: number, dy: number, passos = 10): void {
    pagina.dedo(tela, 'down', id, x, y);
    for (let k = 1; k <= passos; k++) {
      pagina.dedo(tela, 'move', id, x + (dx * k) / passos, y + (dy * k) / passos);
      quadro();
    }
  }
  /** Os pedidos desde a última leitura, sem repetir os seguidos. */
  const lerPedidos = (): string[] => pedidos.splice(0).filter((p, i, l) => p !== l[i - 1]);
  const noMundo = (p: Vec2): Vec2 => ({ x: janela.origem.x + p.x / PX, y: janela.origem.y + p.y / PX });
  return { bichos, pagina, tela, barra, corpo, janela, camera, caminho, entrada, caber, quadro, quadros, arrastar, lerPedidos, noMundo, doIcone, lidos, aMostra, subirOChao: (y: number) => { chao = y; } };
}

describe('um dedo', () => {
  it('desenha o caminho ao vivo, com o mundo devagar, e ela o segue até o fim', () => {
    const { pagina, tela, corpo, caminho, quadro, quadros, arrastar, lerPedidos, noMundo } = montar();
    expect(quadro()).toBe(1);
    arrastar(1, 100, 400, 240, 0, 16);
    expect(tela.capturados).toEqual([1]);
    expect(caminho.desenhando() && caminho.vale()).toBe(true);
    expect(quadro()).toBe(gestosJson.planejamento.escala_tempo);
    expect(caminho.rota.dots.count).toBeGreaterThan(0);
    // O pontilhado começa à frente do corpo.
    const m = new THREE.Matrix4();
    caminho.rota.dots.getMatrixAt(0, m);
    expect(m.elements[12] - noMundo(corpo.pos).x).toBeGreaterThan((0.9 * CORPO_PX) / PX);
    // Com o dedo parado o mundo volta ao normal, e o gesto continua.
    quadros(Math.ceil((gestosJson.limiares.desenho_parado_ms / 1000) * 60) + 2);
    expect([quadro(), caminho.desenhando()]).toEqual([1, true]);
    pagina.dedo(tela, 'up', 1, 340, 400);
    expect(quadro()).toBe(1);
    expect(caminho.desenhando() || !caminho.vale()).toBe(false);
    const fim = corpo.traco.at(-1)!;
    expect(fim.x).toBeGreaterThan(41 * PX);
    for (let k = 0; k < 600 && corpo.emRota(); k++) quadro();
    expect(Math.abs(corpo.pos.x - fim.x)).toBeLessThan(PX);
    expect(caminho.vale()).toBe(false);
    expect(caminho.rota.dots.count).toBe(0);
    expect(lerPedidos()).toEqual(['tracar', 'finalizarRota']);
  });

  it('parado na tela depois de ela andar tudo, sem nada ao alcance, ainda é o do gesto, mas não há mais caminho', () => {
    const { caminho, arrastar, quadros, lerPedidos } = montar();
    arrastar(1, 200, 400, 150, 0);
    quadros(600);
    expect([caminho.desenhando(), caminho.vale(), caminho.rota.dots.count]).toEqual([true, false, 0]);
    expect(lerPedidos()).toEqual(['tracar']);
  });

  it('o caminho sobe com a neve, e a marca do golpe também', () => {
    const altura = (neve: number): [number, number[]] => {
      const { corpo, caminho, arrastar, quadro, aMostra } = montar({ neve }), m = new THREE.Matrix4();
      arrastar(1, 200, 400, 150, 0);
      expect(aMostra()).toEqual([]);
      corpo.levarGolpe({ x: 0, y: 1 }, 0, 1);
      quadro();
      caminho.rota.dots.getMatrixAt(0, m);
      return [m.elements[13], aMostra()];
    };
    const [semNeve, [marca]] = altura(0), [comNeve, [marcaNaNeve]] = altura(0.5);
    expect(marca).toBeCloseTo(0.1, 5);
    expect(comNeve - semNeve).toBeCloseTo(0.13, 5);
    expect(marcaNaNeve - marca).toBeCloseTo(0.13, 5);
  });

  it('a sensibilidade escolhida estica o traço, fica no limite e vale na próxima visita', () => {
    const guardado = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (k: string) => guardado.get(k) ?? null, setItem: (k: string, v: string) => void guardado.set(k, v) });
    const alcance = (escolha: number): number => {
      const { corpo, caminho, arrastar } = montar();
      caminho.mudarSensibilidade(escolha);
      arrastar(1, 200, 400, 140, 0);
      return caminho.fim()!.x - corpo.pos.x;
    };
    const { caminho } = montar(), padrao = caminho.sensibilidade();
    caminho.mudarSensibilidade(99);
    expect(caminho.sensibilidade()).toBe(SENSIBILIDADE_TRACO_MAX);
    expect(montar().caminho.sensibilidade()).toBe(SENSIBILIDADE_TRACO_MAX);
    expect(alcance(SENSIBILIDADE_TRACO_MAX)).toBeGreaterThan(alcance(padrao) * 1.2);
  });

  it('cada controle guarda a sua sensibilidade: mudar uma não mexe na outra, e as duas voltam na próxima visita', () => {
    const guardado = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (k: string) => guardado.get(k) ?? null, setItem: (k: string, v: string) => void guardado.set(k, v) });
    const { caminho } = montar();
    caminho.mudarSensibilidade(2);
    caminho.trocarControle();
    expect([caminho.noJoystick(), caminho.sensibilidade()]).toEqual([true, 1]);
    caminho.mudarSensibilidade(0.7);
    expect([guardado.get('galapago-sens-traco'), guardado.get('galapago-sens-joystick')]).toEqual(['2', '0.7']);
    caminho.trocarControle();
    expect(caminho.sensibilidade()).toBe(2);
    const volta = montar().caminho;
    expect([volta.noJoystick(), volta.sensibilidade()]).toEqual([false, 2]);
    volta.trocarControle();
    expect(volta.sensibilidade()).toBe(0.7);
    expect(montar().caminho.sensibilidade()).toBe(0.7);
  });

  it('no joystick, o slider vale no andar e no giro do segundo dedo, e andar com ele com os dedos na tela não dá salto', () => {
    vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {} });
    const { pagina, tela, corpo, camera, caminho, arrastar, quadro } = montar();
    caminho.mudarSensibilidade(3);
    caminho.trocarControle();
    arrastar(1, 100, 500, 28, 0);
    const pede = (): number[] => [corpo._direta.x, corpo._direta.y, corpo._diretaQuanto], antes = pede();
    expect(antes[2]).toBeLessThan(0.7);
    pagina.dedo(tela, 'down', 2, 300, 300);
    pagina.dedo(tela, 'move', 2, 340, 300);
    const gira = (x: number): number => { const { yaw } = camera.rig; pagina.dedo(tela, 'move', 2, x, 300); return Math.abs(camera.rig.yaw - yaw); };
    const um = gira(350), { yaw } = camera.rig;
    caminho.mudarSensibilidade(2);
    quadro();
    expect(camera.rig.yaw).toBe(yaw);
    expect(corpo._diretaQuanto).toBeCloseTo(antes[2], 9);
    expect(gira(360) / um).toBeCloseTo(2, 6);
    pagina.dedo(tela, 'move', 1, 134, 500);
    quadro();
    // Os 6 px a mais já são os do raio de agora.
    const { joystick: J, limiares: L } = gestosJson, folga = L.toque_max_px, raio = folga + (J.em_pe.raio_mm * PX_POR_MM - folga) / 2;
    expect(corpo._diretaQuanto - antes[2]).toBeCloseTo((6 * (1 - J.passo)) / (raio - folga + TREMOR_PX), 6);
  });

  it('interrompido pelo sistema, não é soltar: o caminho se desfaz', () => {
    const { pagina, tela, corpo, caminho, quadro, arrastar, lerPedidos } = montar();
    arrastar(1, 200, 400, 150, 0);
    pagina.dedo(tela, 'cancel', 1, 320, 400);
    quadro();
    expect(corpo.emRota() || caminho.vale()).toBe(false);
    expect(lerPedidos()).toEqual(['tracar', 'cancelarRota']);
    // O dedo saiu da conta: o seguinte volta a ser o do gesto.
    arrastar(1, 200, 400, 0, -150);
    expect(corpo.emRota()).toBe(true);
  });

  it('com a aba escondida, também; e o dedo que ficou não vale na volta', () => {
    const { pagina, tela, corpo, camera, caminho, quadro, arrastar, lerPedidos } = montar();
    arrastar(1, 200, 400, 150, 0);
    pagina.aba('visible');
    expect(caminho.desenhando()).toBe(true);
    pagina.aba('hidden');
    pagina.aba('visible');
    // O navegador nem sempre manda o fim dele.
    pagina.dedo(tela, 'move', 1, 340, 420);
    quadro();
    expect(corpo.emRota()).toBe(false);
    expect(lerPedidos()).toEqual(['tracar', 'cancelarRota']);
    // Sobrasse o dedo velho, este seria o segundo, e giraria.
    const { yaw } = camera.rig;
    arrastar(2, 200, 400, 150, 0);
    expect([camera.rig.yaw, corpo.emRota()]).toEqual([yaw, true]);
  });

  it('segurar corre com caminho e cava sem ele; soltar para', () => {
    const { pagina, tela, corpo, quadros, arrastar, lerPedidos } = montar();
    arrastar(1, 200, 400, 0, -200);
    pagina.dedo(tela, 'up', 1, 200, 200);
    lerPedidos();
    pagina.dedo(tela, 'down', 1, 100, 600);
    quadros(Math.ceil((SEGURAR_MS / 1000) * 60) + 2);
    expect(corpo.correndo()).toBe(true);
    pagina.dedo(tela, 'up', 1, 100, 600);
    expect(lerPedidos()).toEqual(['segurar', 'soltar_segurar']);
  });

  it('no meio do caminho, um toque atira para o fim dele, mas não se for nela', () => {
    for (const nela of [false, true]) {
      const { pagina, tela, quadros, arrastar, lerPedidos } = montar();
      arrastar(1, 200, 400, 0, -200);
      pagina.dedo(tela, 'up', 1, 200, 200);
      lerPedidos();
      const [x, y] = nela ? [200, 400] : [60, 600];
      pagina.dedo(tela, 'down', 1, x, y);
      quadros(2);
      pagina.dedo(tela, 'up', 1, x, y);
      quadros(40);
      expect(lerPedidos(), nela ? 'nela' : 'no chão').toEqual(nela ? ['elemento'] : ['tiro']);
    }
  });

  it('nela, em qualquer zoom e nos dois controles, um toque muda o elemento; no bicho colado e mais longe, golpeia', () => {
    for (const joystick of [false, true]) for (const altura of [4, 9, 16]) {
      const { pagina, tela, corpo, camera, caminho, quadros, lerPedidos, bichos, noMundo } = montar();
      corpo.tiroNoToque = false;
      corpo.golpear = () => (marcas.push('golpe'), 'ok');
      const marcas: string[] = [];
      if (joystick) caminho.trocarControle();
      camera.zoom(altura);
      quadros(90);
      const { x, y: z } = noMundo(corpo.pos);
      const naTela = (px: number, alto: number, pz: number): Vec2 => { const v = new THREE.Vector3(px, alto, pz).project(camera.rig.camera); return v2(((v.x + 1) / 2) * 400, ((1 - v.y) / 2) * 800); };
      const tocar = (p: Vec2): string => {
        marcas.length = 0;
        lerPedidos();
        pagina.dedo(tela, 'down', 1, p.x, p.y);
        quadros(2);
        pagina.dedo(tela, 'up', 1, p.x, p.y);
        quadros(40);
        return [...lerPedidos().filter((a) => a === 'elemento'), ...marcas].join();
      };
      const caso = `${joystick ? 'joystick' : 'caminho'}, câmera a ${altura}`;
      // Ela olha para o norte: a cabeça em −z, a cauda em +z.
      for (const d of [-0.5, 0, 0.5]) expect(tocar(naTela(x, 0.45, z + d)), `${caso}, a ${d} do meio`).toBe('elemento');
      const lado = naTela(x + 1.6, 0.2, z);
      expect(tocar(lado), `${caso}, longe`).toBe(Math.hypot(lado.x - naTela(x, 0.45, z).x, 0) > 60 ? 'golpe' : 'elemento');
      bichos.push({ x: x + 0.55, z });
      expect(tocar(naTela(x + 0.55, 0.16, z)), `${caso}, no rato`).toBe('golpe');
      expect(tocar(naTela(x - 0.1, 0.45, z)), `${caso}, nela com o rato ao lado`).toBe('elemento');
    }
  });

  /** Onde o toque, com o dedo no corpo de `animal` a `d` m à frente e `lado` m à direita, dá no elemento. */
  const noElemento = (animal: Animal, ator: object, [d, lado]: readonly [number, number], o: { voa?: boolean; bicho?: 'inseto' | 'rato' } = {}): boolean => {
    const { pagina, tela, corpo, camera, quadros, lerPedidos, bichos, noMundo } = montar({ ator, animal });
    corpo.tiroNoToque = false;
    corpo.golpear = () => 'ok';
    if (o.voa) corpo.voando = () => true;
    camera.zoom(4);
    quadros(90);
    const { x, y: z } = noMundo(corpo.pos), v = new THREE.Vector3(x + lado, medidasDe(animal).toque_m, z - d).project(camera.rig.camera), px = ((v.x + 1) / 2) * 400, py = ((1 - v.y) / 2) * 800;
    // Bem embaixo do dedo: o alvo é o alto dele, o raio acima do pé.
    if (o.bicho) bichos.push({ x: x + lado, z: z - d, y: medidasDe(animal).toque_m - 0.16, miudo: o.bicho === 'inseto' });
    lerPedidos();
    pagina.dedo(tela, 'down', 1, px, py);
    quadros(2);
    pagina.dedo(tela, 'up', 1, px, py);
    quadros(40);
    return lerPedidos().includes('elemento');
  };
  it('o alvo é o corpo de cada um: a garça no chão não conta a envergadura, e voando conta a asa; o bisão vai até o focinho; a cobra, por onde se curva; inseto não o rouba', () => {
    const garca = { comprimento: () => 2.3, espinha: () => 1.04, adiante: () => 0.52 };
    expect([0.4, 0, -0.4, -1.6].map((d) => noElemento('garca', garca, [d, 0]))).toEqual([true, true, true, false]);
    expect([noElemento('garca', garca, [0, 1.05]), noElemento('garca', garca, [0, 1.05], { voa: true }), noElemento('garca', garca, [0, -1.05], { voa: true })]).toEqual([false, true, true]);
    expect([1.5, -1.5].map((lado) => noElemento('garca', garca, [0, lado], { voa: true }))).toEqual([false, false]);
    const pontos = (...l: [number, number][]) => () => l.map(([d, lado]) => ({ x: 200 + lado, z: -280 - d }));
    expect(noElemento('bisao', { espinha: () => 2, adiante: () => 3, deitado: pontos([0, 0], [-0.9, 0]) }, [2.8, 0])).toBe(true);
    const cobra = { espinha: () => 1.6, adiante: () => 0.1, deitado: pontos([0, 0], [-0.3, 0.7], [-0.9, 0.7]) };
    expect([noElemento('cobra', cobra, [-0.6, 0.7]), noElemento('cobra', cobra, [-1, -0.3])]).toEqual([true, false]);
    expect([noElemento('lobo', {}, [0, 0], { bicho: 'inseto' }), noElemento('lobo', {}, [0, 0], { bicho: 'rato' })]).toEqual([true, false]);
  });

  it('voando alto, o toque nela é onde ela se vê, e no chão embaixo atira', () => {
    /** As alturas da tela (px) em que o toque é nela. */
    const nela = (voa: number | null, crescida = 1): number[] => {
      const onde: number[] = [];
      for (let y = 60; y < 500; y += 10) {
        // Um tiro por vez: o segundo esperaria a recarga.
        const { pagina, tela, corpo, quadro, arrastar, lerPedidos } = montar({ crescida });
        arrastar(1, 200, 400, 0, -300);
        pagina.dedo(tela, 'up', 1, 200, 100);
        lerPedidos();
        corpo.altitude = () => voa;
        corpo.pos = v2(40 * PX, 40 * PX);
        pagina.dedo(tela, 'down', 1, 200, y);
        pagina.dedo(tela, 'up', 1, 200, y);
        pagina.relogio.ms += 1000;
        quadro();
        if (!lerPedidos().includes('tiro')) onde.push(y);
      }
      return onde;
    };
    const baixa = nela(null), alta = nela(6), meio = (l: number[]): number => (l[0] + l.at(-1)!) / 2;
    expect(baixa).toContain(400);
    expect(alta).not.toContain(400);
    // Aparecendo maior, o dedo a acha no tamanho que se vê.
    expect(nela(6, 1.8).length).toBeGreaterThan(alta.length);
    expect(alta.length).toBeGreaterThan(2);
    expect(Math.abs(alta.length - baixa.length)).toBeLessThan(3);
    // 6 m para cima, na vista inclinada.
    expect(meio(baixa) - meio(alta)).toBeGreaterThan(80);
  });

  it('o toque nela vale a folga do dedo em volta do pé, e mais para cima, onde o corpo se vê', () => {
    /** Até quantos m do pé, para cima (−1) ou para baixo (1) na tela, o toque ainda é nela. */
    const alcance = (rumo: 1 | -1, alto: number): number => {
      const { pagina, tela, camera, corpo, quadro, arrastar, noMundo, lerPedidos } = montar({ alto });
      arrastar(1, 200, 400, 0, -300);
      pagina.dedo(tela, 'up', 1, 200, 100);
      lerPedidos();
      let ate = 0;
      for (let px = 4; px < 200; px += 2) {
        // De volta ao lugar: aqui só o toque interessa.
        corpo.pos = v2(40 * PX, 40 * PX);
        const y = 400 + rumo * px;
        pagina.dedo(tela, 'down', 1, 200, y);
        pagina.dedo(tela, 'up', 1, 200, y);
        pagina.relogio.ms += 1000;
        quadro();
        if (lerPedidos().includes('tiro')) return ate;
        ate = Math.abs(camera.rig.screenToGround(200, y, { left: 0, top: 0, width: 400, height: 800 }, alto)!.z - noMundo(v2(0, 40 * PX)).y);
      }
      throw new Error('nunca atirou');
    };
    const folga = (12 + FOLGA_TOQUE_PX) / PX;
    for (const alto of [0, 6]) {
      const cima = alcance(-1, alto), baixo = alcance(1, alto);
      expect(Math.abs(baixo - folga), `a ${alto} m`).toBeLessThan(0.1);
      expect(cima - folga, `a ${alto} m`).toBeGreaterThan(0.25);
      expect(cima - folga, `a ${alto} m`).toBeLessThan(0.55);
    }
  });

  it('na tela de carregar, sem a cena, não é gesto', () => {
    const { pagina, tela, corpo, camera, caminho, quadro, arrastar, lerPedidos } = montar({ cena: false });
    pagina.dedo(tela, 'down', 1, 200, 400);
    pagina.dedo(tela, 'move', 1, 300, 400);
    expect(tela.capturados).toEqual([]);
    caminho.aquecer();
    pagina.dedo(tela, 'move', 1, 320, 400);
    pagina.dedo(tela, 'up', 1, 320, 400);
    quadro();
    expect(lerPedidos()).toEqual([]);
    const { yaw } = camera.rig;
    arrastar(2, 200, 400, 150, 0);
    expect([camera.rig.yaw, corpo.emRota()]).toEqual([yaw, true]);
  });
});

describe('a hora do dedo', () => {
  it('o toque curto que a fila atrasou continua toque', () => {
    const { pagina, tela, quadros, lerPedidos } = montar();
    pagina.dedo(tela, 'down', 1, 100, 600);
    pagina.relogio.ms += SEGURAR_MS + 200;
    pagina.dedo(tela, 'up', 1, 100, 600, { atraso: SEGURAR_MS + 100 });
    quadros(60);
    expect(lerPedidos()).toEqual([]);
  });

  it('o dedo que desceu enquanto a fila esperava já conta o tempo dele', () => {
    const { pagina, tela, quadro, lerPedidos } = montar();
    pagina.dedo(tela, 'down', 1, 100, 600, { atraso: SEGURAR_MS });
    quadro();
    expect(lerPedidos()).toEqual(['segurar']);
  });

  it('num quadro lento, o segurar só se decide depois da fila; num comum, na hora', () => {
    for (const intervalo of [SEGURAR_MS + 50, 90]) {
      const lento = intervalo > 100;
      const { pagina, tela, quadro, lerPedidos } = montar();
      pagina.dedo(tela, 'down', 1, 100, 600);
      if (!lento) pagina.relogio.ms += SEGURAR_MS;
      quadro(intervalo);
      expect(lerPedidos()).toEqual(lento ? [] : ['segurar']);
      if (!lento) continue;
      // O dedo que já tinha saído chega antes da decisão.
      pagina.dedo(tela, 'up', 1, 100, 600, { atraso: SEGURAR_MS });
      pagina.esvaziarFila();
      expect(lerPedidos()).toEqual([]);
      pagina.dedo(tela, 'down', 1, 100, 600);
      quadro(intervalo);
      pagina.esvaziarFila();
      expect(lerPedidos()).toEqual(['segurar']);
    }
  });
});

describe('dois dedos', () => {
  it('juntos, anulam o gesto do primeiro e giram a vista, ou dão zoom', () => {
    const { pagina, tela, camera, corpo, quadros, lerPedidos } = montar();
    pagina.dedo(tela, 'down', 1, 100, 400);
    quadros(Math.ceil((SEGURAR_MS / 1000) * 60) + 2);
    expect(lerPedidos()).toEqual(['segurar']);
    const espera = vi.spyOn(camera, 'esperarOTraco'), { yaw, height } = camera.rig;
    pagina.dedo(tela, 'down', 2, 250, 400);
    expect(espera).toHaveBeenCalledOnce();
    expect(lerPedidos()).toEqual(['cancelarSegurar']);
    for (let k = 1; k <= 10; k++) for (const [id, x] of [[1, 100], [2, 250]]) pagina.dedo(tela, 'move', id, x + k * 6, 400);
    expect(camera.rig.yaw).not.toBe(yaw);
    expect(camera.rig.height).toBe(height);
    for (const id of [1, 2]) pagina.dedo(tela, 'up', id, 200, 400);
    const girada = camera.rig.yaw;
    pagina.dedo(tela, 'down', 1, 150, 400);
    pagina.dedo(tela, 'down', 2, 250, 400);
    for (let k = 1; k <= 10; k++) for (const [id, x, d] of [[1, 150, -8], [2, 250, 8]]) pagina.dedo(tela, 'move', id, x + k * d, 400);
    expect(camera.rig.height).toBeLessThan(height);
    expect(camera.rig.yaw).toBe(girada);
    expect(corpo.emRota()).toBe(false);
    // A pinça parte da altura de agora.
    for (const id of [1, 2]) pagina.dedo(tela, 'up', id, 200, 400);
    camera.zoom(12);
    pagina.dedo(tela, 'down', 1, 150, 400);
    pagina.dedo(tela, 'down', 2, 250, 400);
    for (let k = 1; k <= 3; k++) for (const [id, x, d] of [[1, 150, -8], [2, 250, 8]]) pagina.dedo(tela, 'move', id, x + k * d, 400);
    expect(camera.rig.height).toBeLessThan(12);
    expect(camera.rig.height).toBeGreaterThan(7);
  });

  it('com o primeiro desenhando, o segundo só gira, e o caminho segue', () => {
    const { pagina, tela, camera, caminho, arrastar, quadro } = montar();
    arrastar(1, 200, 400, 150, 0);
    const { yaw } = camera.rig, espera = vi.spyOn(camera, 'esperarOTraco');
    pagina.dedo(tela, 'down', 2, 100, 600);
    pagina.dedo(tela, 'move', 2, 160, 600);
    quadro();
    expect(espera).toHaveBeenCalledOnce();
    expect(camera.rig.yaw).not.toBe(yaw);
    expect(caminho.desenhando()).toBe(true);
    // Um terceiro não faz nada.
    const fim = { ...caminho.fim()! }, girada = camera.rig.yaw;
    pagina.dedo(tela, 'down', 3, 60, 200);
    pagina.dedo(tela, 'move', 3, 160, 260);
    quadro();
    expect([caminho.fim(), caminho.desenhando(), camera.rig.yaw]).toEqual([fim, true, girada]);
  });

  it('um dedo só não gira nem para a câmera automática até o traço: ela só espera', () => {
    const { camera, arrastar } = montar();
    const { yaw, height } = camera.rig, para = vi.spyOn(camera, 'esperarOTraco'), espera = vi.spyOn(camera, 'esperar'), novo = vi.spyOn(camera, 'tracoNovo');
    arrastar(1, 200, 400, 120, -60);
    expect([camera.rig.yaw, camera.rig.height]).toEqual([yaw, height]);
    expect([para, espera, novo].map((f) => f.mock.calls.length)).toEqual([0, 1, 1]);
  });
});

describe('INVERTER GIRO', () => {
  const guardar = (): Map<string, string> => {
    const g = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (k: string) => g.get(k) ?? null, setItem: (k: string, v: string) => void g.set(k, v), removeItem: (k: string) => void g.delete(k) });
    return g;
  };
  type Cena = ReturnType<typeof montar>;
  /** Quanto cada jeito de girar vira a vista com 60 px para a direita. */
  const jeitos: Record<string, (c: Cena) => void> = {
    barra: ({ pagina, barra }) => { pagina.dedo(barra, 'down', 7, 100, 20); pagina.dedo(barra, 'move', 7, 160, 20); },
    mouse: ({ pagina, tela }) => { for (const [tipo, x] of [['down', 100], ['move', 160]] as const) pagina.dedo(tela, tipo, 9, x, 400, { pointerType: 'mouse', button: 2, buttons: 2 }); },
    'segundo dedo': ({ pagina, tela, arrastar, caminho, corpo }) => { arrastar(1, 200, 400, 60, 0); expect([caminho.desenhando(), corpo.dirigindo()]).toEqual(caminho.noJoystick() ? [false, true] : [true, false]); pagina.dedo(tela, 'down', 2, 100, 600); pagina.dedo(tela, 'move', 2, 160, 600); },
    'dois juntos': ({ pagina, tela }) => { for (const [id, x] of [[1, 100], [2, 250]]) pagina.dedo(tela, 'down', id, x, 400); for (let k = 1; k <= 10; k++) for (const [id, x] of [[1, 100], [2, 250]]) pagina.dedo(tela, 'move', id, x + k * 6, 400); },
  };
  const gira = (jeito: string, joystick: boolean, inverte: boolean, deitado = false): number => {
    guardar();
    const c = montar();
    if (deitado) c.caber(800, 400);
    if (joystick) c.caminho.trocarControle();
    if (inverte) c.entrada.inverterGiro();
    const { yaw } = c.camera.rig;
    jeitos[jeito](c);
    return ((c.camera.rig.yaw - yaw) * 180) / Math.PI;
  };
  for (const jeito of Object.keys(jeitos)) {
    it(`${jeito}: no caminho a vista acompanha o arraste, no joystick vai ao contrário, e a opção troca os dois`, () => {
      for (const deitado of [false, true]) {
        const lados = [[false, false], [false, true], [true, false], [true, true]].map(([joystick, inverte]) => Math.round(gira(jeito, joystick, inverte, deitado) * 1e5) / 1e5);
        // O segundo dedo do joystick, em pé, rende mais; o caminho, a barra e o mouse, nunca.
        const no = jeito === 'segundo dedo' && !deitado ? 31.5 : 21;
        expect(lados, deitado ? 'deitado' : 'em pé').toEqual([21, -21, -no, no]);
      }
    });
  }
  it('trocar a opção ou o controle vale na hora, também com o dedo na barra', () => {
    guardar();
    const { pagina, barra, camera, entrada, caminho } = montar();
    let x = 100;
    /** Para que lado a vista vai com mais 20 px para a direita. */
    const lado = (): number => { const { yaw } = camera.rig; pagina.dedo(barra, 'move', 7, (x += 20), 20); return Math.sign(camera.rig.yaw - yaw); };
    pagina.dedo(barra, 'down', 7, x, 20);
    const lados = [lado()];
    for (const trocar of [entrada.inverterGiro, caminho.trocarControle, entrada.inverterGiro, caminho.trocarControle]) { trocar(); lados.push(lado()); }
    expect(lados).toEqual([1, -1, 1, -1, 1]);
  });
  it('a escolha fica guardada', () => {
    const g = guardar(), a = montar().entrada;
    expect(a.giroInvertido()).toBe(false);
    a.inverterGiro();
    expect([a.giroInvertido(), g.get('galapago-inverter-giro'), montar().entrada.giroInvertido()]).toEqual([true, '1', true]);
    a.inverterGiro();
    expect(montar().entrada.giroInvertido()).toBe(false);
  });
});

describe('no joystick, a câmera automática', () => {
  it('segue a direção do dedo; o segundo dedo que toca ou corre não a para, e o que gira, sim', () => {
    const { pagina, tela, camera, caminho, corpo, arrastar, quadros } = montar();
    caminho.trocarControle();
    camera.ligarAutomatica(true);
    arrastar(1, 200, 400, 60, -60);
    quadros(20);
    pagina.dedo(tela, 'down', 2, 100, 600);
    quadros(Math.ceil((SEGURAR_MS / 1000) * 60) + 2);
    expect(corpo.correndo()).toBe(true);
    quadros(400);
    expect(Math.abs((camera.rig.yaw * 180) / Math.PI + 45)).toBeLessThan(1.1);
    pagina.dedo(tela, 'up', 2, 100, 600);
    quadros(60);
    pagina.dedo(tela, 'down', 3, 100, 600);
    pagina.dedo(tela, 'move', 3, 140, 600);
    const posta = camera.rig.yaw;
    quadros(400);
    expect(camera.rig.yaw).toBeCloseTo(posta, 6);
    pagina.dedo(tela, 'up', 1, 260, 340);
    quadros(60);
    expect(camera.rig.yaw).toBeCloseTo(posta, 6);
  });
});

describe('no joystick, a mira do tiro', () => {
  /** Ela andando com o dedo 1; o 2 tocou, o tiro carrega, e o 2 volta e arrasta. */
  const mirando = () => {
    const c = montar(), { pagina, tela, caminho, arrastar, quadros, corpo, lerPedidos } = c;
    caminho.trocarControle();
    arrastar(1, 200, 500, 60, 0);
    pagina.dedo(tela, 'down', 2, 100, 600);
    pagina.dedo(tela, 'up', 2, 100, 600);
    quadros(25);
    expect(corpo.carregando()).toBe(true);
    lerPedidos();
    arrastar(2, 100, 600, 0, -60);
    return { ...c, marca: () => ({ x: caminho.rota.marker.position.x, y: caminho.rota.marker.position.z }) };
  };
  it('o segundo dedo não gira: leva o marcador, desenhado onde o tiro vai cair, e ele some com o tiro', () => {
    const { pagina, tela, camera, corpo, caminho, quadro, quadros, noMundo, marca } = mirando(), { marker, dots } = caminho.rota;
    expect(camera.rig.yaw).toBe(0);
    expect([marker.visible, dots.count]).toEqual([true, 0]);
    const la = noMundo(corpo.mira()!), dela = noMundo(corpo.pos);
    expect([marca().x, marca().y]).toEqual([expect.closeTo(la.x, 5), expect.closeTo(la.y, 5)]);
    // Para cima na tela é para longe dela, e reto.
    expect(la.y).toBeLessThan(dela.y - 1);
    expect(la.x).toBeCloseTo(dela.x, 1);
    pagina.dedo(tela, 'up', 2, 100, 540);
    quadro();
    expect(marker.visible).toBe(false);
    for (let k = 0; k < 90 && !corpo.impactos.length; k++) quadros(1);
    const caiu = noMundo(corpo.impactos[0]);
    expect([caiu.x, caiu.y]).toEqual([expect.closeTo(la.x, 3), expect.closeTo(la.y, 3)]);
  });
  it('a câmera que gira, sozinha ou na barra, não tira o marcador do chão; daí o dedo o leva pelo rumo da tela de agora', () => {
    const { pagina, tela, barra, camera, quadros, marca } = mirando(), la = marca();
    camera.ligarAutomatica(true);
    quadros(200);
    expect(camera.rig.yaw).not.toBeCloseTo(0, 1);
    expect(marca()).toEqual(la);
    camera.ligarAutomatica(false);
    pagina.dedo(barra, 'down', 7, 100, 20);
    pagina.dedo(barra, 'move', 7, 160, 20);
    quadros(2);
    expect(marca()).toEqual(la);
    camera.olharPara(Math.PI / 2);
    quadros(200);
    expect(marca()).toEqual(la);
    for (let k = 1; k <= 5; k++) pagina.dedo(tela, 'move', 2, 100, 540 - k * 6);
    quadros(1);
    expect(la.x - marca().x).toBeGreaterThan(0.3);
    expect(Math.abs(marca().y - la.y)).toBeLessThan(0.1);
  });
  it('a janela anda no meio: o marcador fica no mesmo lugar do mundo, e o dedo segue dali', () => {
    const { pagina, tela, corpo, janela, caminho, quadro, marca } = mirando(), la = marca();
    corpo.rebasear(16 * PX, -8 * PX);
    caminho.rebase(16, -8);
    janela.origem = { x: janela.origem.x + 16, y: janela.origem.y - 8 };
    quadro();
    expect([marca().x, marca().y]).toEqual([expect.closeTo(la.x, 5), expect.closeTo(la.y, 5)]);
    pagina.dedo(tela, 'move', 2, 100, 534);
    quadro();
    expect(Math.hypot(marca().x - la.x, marca().y - la.y)).toBeLessThan(0.6);
  });
  it('o toque que o sistema tira, a aba escondida e a troca de CONTROLE desfazem a mira, e o tiro não sai', () => {
    const sai: Record<string, (c: ReturnType<typeof mirando>) => void> = {
      cancelado: ({ pagina, tela }) => pagina.dedo(tela, 'cancel', 2, 100, 540),
      aba: ({ pagina }) => { pagina.aba('hidden'); pagina.aba('visible'); },
      controle: ({ caminho }) => caminho.trocarControle(),
    };
    for (const [nome, desfaz] of Object.entries(sai)) {
      const c = mirando();
      desfaz(c);
      c.pagina.dedo(c.tela, 'move', 2, 100, 500);
      c.pagina.dedo(c.tela, 'up', 2, 100, 500);
      c.quadros(90);
      expect([c.corpo.mira(), c.corpo.carregando(), c.corpo._recargas.tiro ?? 0, c.caminho.rota.marker.visible], nome).toEqual([null, false, 0, false]);
    }
  });
  it('dois dedos juntos na carga giram ou dão zoom, sem mira, e o tiro sai para a frente', () => {
    const { pagina, tela, camera, caminho, corpo, quadros } = montar(), { height } = camera.rig;
    caminho.trocarControle();
    pagina.dedo(tela, 'down', 1, 100, 600);
    pagina.dedo(tela, 'up', 1, 100, 600);
    quadros(25);
    expect(corpo.carregando()).toBe(true);
    pagina.dedo(tela, 'down', 1, 150, 400);
    pagina.dedo(tela, 'down', 2, 250, 400);
    for (let k = 1; k <= 10; k++) for (const [id, x, d] of [[1, 150, -8], [2, 250, 8]]) pagina.dedo(tela, 'move', id, x + k * d, 400);
    expect(camera.rig.height).toBeLessThan(height);
    expect(corpo.mira()).toBeNull();
    for (let k = 0; k < 60 && !corpo.efeitos.length; k++) quadros(1);
    expect(corpo.efeitos[0].dir).toEqual({ x: 0, y: -1 });
  });
});

describe('a barra, o mouse e as teclas', () => {
  it('o dedo na barra gira e não desenha; ao sair, ou se o sistema o tira, para', () => {
    for (const fim of ['up', 'cancel'] as const) {
      const { pagina, barra, camera, corpo, quadro } = montar();
      const { yaw } = camera.rig;
      pagina.dedo(barra, 'down', 7, 100, 20);
      expect(barra.capturados).toEqual([7]);
      pagina.dedo(barra, 'move', 7, 160, 20);
      quadro();
      const girada = camera.rig.yaw;
      expect(girada).not.toBe(yaw);
      expect(corpo.emRota()).toBe(false);
      pagina.dedo(barra, fim, 7, 160, 20);
      pagina.dedo(barra, 'move', 7, 260, 20);
      expect(camera.rig.yaw).toBe(girada);
      // Com a aba escondida o fim pode não chegar: o dedo que sobrou não divide o giro com o seguinte.
      pagina.dedo(barra, 'down', 7, 100, 20);
      pagina.aba('hidden');
      pagina.aba('visible');
      pagina.dedo(barra, 'down', 8, 100, 20);
      pagina.dedo(barra, 'move', 8, 160, 20);
      expect(camera.rig.yaw - girada).toBeCloseTo(girada - yaw, 9);
    }
  });

  it('o mouse não desenha: o direito gira, e a roda dá zoom a partir da altura de agora', () => {
    const { pagina, tela, camera, corpo, quadro } = montar();
    const mouse = (tipo: 'down' | 'move' | 'up', x: number, botao: number): void => pagina.dedo(tela, tipo, 9, x, 400, { pointerType: 'mouse', button: botao, buttons: botao === 2 ? 2 : 1 });
    const { yaw } = camera.rig;
    mouse('down', 100, 0); mouse('move', 200, 0); mouse('up', 200, 0);
    quadro();
    expect([corpo.emRota(), camera.rig.yaw]).toEqual([false, yaw]);
    mouse('down', 100, 2); mouse('move', 160, 2);
    expect(camera.rig.yaw).not.toBe(yaw);
    camera.zoom(12);
    pagina.mandar(tela, 'wheel', { deltaY: -100, deltaMode: 0 });
    expect(camera.rig.height).toBeCloseTo(12 * Math.exp(-0.15), 6);
  });

  it('E segurada pede o do ícone, e solta larga', () => {
    const { pagina, quadros, doIcone } = montar();
    pagina.tecla('down', 'KeyE');
    quadros(2);
    pagina.tecla('up', 'KeyE');
    quadros(2);
    expect(doIcone.filter((q) => q.endsWith('tecla'))).toEqual(['tecla', 'tecla', 'soltou tecla']);
  });

  it('as teclas andam no rumo da câmera, e não com o menu na frente', () => {
    const { pagina, corpo, camera, quadros } = montar();
    document.body.classList.toggle('noMenu', true);
    pagina.tecla('down', 'KeyW');
    quadros(20);
    expect(corpo.pos).toEqual(v2(40 * PX, 40 * PX));
    document.body.classList.toggle('noMenu', false);
    camera.olharPara(Math.PI / 2);
    pagina.tecla('down', 'KeyW');
    // Primeiro ela faz a curva; depois o rumo é o da câmera.
    quadros(60);
    const { x, y } = corpo.pos;
    quadros(30);
    pagina.tecla('up', 'KeyW');
    expect(Math.abs(corpo.pos.x - x)).toBeGreaterThan(PX);
    expect(Math.abs(corpo.pos.y - y)).toBeLessThan(0.5);
  });
});

describe('o mundo e a tela mudam com o dedo no meio do traço', () => {
  it('a janela anda: o caminho fica no mesmo lugar do mundo', () => {
    const { pagina, tela, corpo, janela, camera, caminho, quadro, arrastar, noMundo } = montar();
    arrastar(1, 200, 400, 150, 0);
    const antes = noMundo(caminho.fim()!), nela = noMundo(corpo.pos), { x, z } = camera.rig.focus;
    corpo.rebasear(16 * PX, -8 * PX);
    caminho.rebase(16, -8);
    janela.origem = { x: janela.origem.x + 16, y: janela.origem.y - 8 };
    janela.mapa = { ...janela.mapa, origem: [janela.origem.x, janela.origem.y] };
    expect(noMundo(corpo.pos)).toEqual(nela);
    expect(noMundo(caminho.fim()!)).toEqual(antes);
    expect([camera.rig.focus.x, camera.rig.focus.z]).toEqual([x, z]);
    pagina.dedo(tela, 'move', 1, 356, 400);
    quadro();
    const depois = noMundo(corpo.traco.at(-1)!);
    expect(Math.hypot(depois.x - antes.x, depois.y - antes.y)).toBeLessThan(1);
    expect(depois.x).toBeGreaterThan(antes.x);
  });

  it('o relevo editado leva o caminho junto, e o anel do destino roda', () => {
    const { janela, caminho, arrastar, quadro, subirOChao } = montar(), m = new THREE.Matrix4(), { marker } = caminho.rota;
    arrastar(1, 200, 400, 150, 0);
    const altura = (): number => (caminho.rota.dots.getMatrixAt(0, m), m.elements[13]);
    const antes = altura(), giro = marker.rotation.y;
    subirOChao(3);
    quadro();
    // Guardada: só a edição a refaz.
    expect(altura()).toBe(antes);
    janela.mapa.relevo.edicoes++;
    quadro();
    expect(altura() - antes).toBeCloseTo(3, 4);
    expect(marker.rotation.y).toBeGreaterThan(giro);
  });

  it('o caminho que sai da janela não pergunta o chão de fora dela, nem depois de ela andar', () => {
    const { corpo, janela, caminho, arrastar, quadro, lidos } = montar();
    corpo.pos = v2(76 * PX, 40 * PX);
    arrastar(1, 200, 400, 190, 0);
    expect(caminho.fim()!.x).toBeGreaterThan(LADO * PX);
    const naBorda = (): number => {
      const { x, y } = janela.origem;
      expect(lidos.filter((p) => p.x < x || p.x > x + LADO || p.z < y || p.z > y + LADO)).toEqual([]);
      return lidos.splice(0).filter((p) => p.x === x + LADO).length;
    };
    expect(naBorda()).toBeGreaterThan(0);
    corpo.rebasear(-2 * PX, 0);
    caminho.rebase(-2, 0);
    janela.origem = { ...janela.origem, x: 162 };
    janela.mapa = { ...janela.mapa, origem: [162, -320] };
    quadro();
    expect(naBorda()).toBeGreaterThan(0);
  });

  it('o aparelho gira: o traço já feito fica onde foi desenhado, e o dedo segue sem salto', () => {
    const { pagina, tela, caminho, entrada, caber, quadro, arrastar, noMundo } = montar();
    arrastar(1, 100, 400, 190, 0);
    // Este ponto só vira chão no próximo quadro: a tela gira antes dele.
    pagina.dedo(tela, 'move', 1, 350, 400);
    const antes = noMundo(caminho.fim()!);
    entradaGira();
    const fixado = noMundo(caminho.fim()!);
    expect(fixado.x).toBeGreaterThan(antes.x + 1);
    // O mesmo dedo, parado, tem outras coordenadas na tela nova.
    pagina.dedo(tela, 'move', 1, 400, 80);
    quadro();
    const parado = noMundo(caminho.fim()!);
    expect(Math.hypot(parado.x - fixado.x, parado.y - fixado.y)).toBeLessThan(0.05);
    // Outro dedo toca o jogo: o desenho não anda com ele.
    pagina.dedo(tela, 'down', 2, 300, 200);
    pagina.dedo(tela, 'move', 1, 400, 80);
    quadro();
    const comOutro = noMundo(caminho.fim()!);
    expect(Math.hypot(comOutro.x - fixado.x, comOutro.y - fixado.y)).toBeLessThan(0.05);

    function entradaGira(): void {
      entrada.girou();
      caber(800, 400);
    }
  });

  it('o aparelho gira: o dedo da barra não vira a vista com o salto, nem quando outro começa um gesto', () => {
    const { pagina, tela, barra, camera, entrada, caber } = montar(), { yaw } = camera.rig;
    pagina.dedo(barra, 'down', 7, 100, 20);
    entrada.girou();
    caber(800, 400);
    pagina.dedo(barra, 'move', 7, 500, 20);
    expect(camera.rig.yaw).toBe(yaw);
    pagina.dedo(tela, 'down', 1, 300, 200);
    pagina.dedo(barra, 'move', 7, 500, 20);
    expect(camera.rig.yaw).toBe(yaw);
    pagina.dedo(barra, 'move', 7, 520, 20);
    expect(camera.rig.yaw).not.toBe(yaw);
  });

  it('o aparelho gira: os dois dedos que giravam param, até um sair e outro descer', () => {
    const { pagina, tela, camera, entrada, caber } = montar();
    const par = (dx: number): void => { for (const [id, x] of [[1, 100], [2, 250]]) pagina.dedo(tela, 'move', id, x + dx, 300); };
    pagina.dedo(tela, 'down', 1, 100, 300);
    pagina.dedo(tela, 'down', 2, 250, 300);
    for (let k = 1; k <= 10; k++) par(k * 6);
    const { yaw } = camera.rig;
    entrada.girou();
    caber(800, 400);
    for (let k = 11; k <= 20; k++) par(k * 6);
    expect(camera.rig.yaw).toBe(yaw);
  });
});

describe('o joystick invisível', () => {
  const andando = () => { const j = montar(); j.caminho.trocarControle(); j.arrastar(1, 100, 500, 60, 0); return j; };
  it('o primeiro dedo leva; o segundo que desliza gira, e o que segura corre até sair', () => {
    const { pagina, tela, corpo, camera, quadros } = andando(), { yaw } = camera.rig;
    expect([corpo.dirigindo(), corpo.emRota()]).toEqual([true, false]);
    pagina.dedo(tela, 'down', 2, 300, 300);
    pagina.dedo(tela, 'move', 2, 340, 300);
    expect(camera.rig.yaw).not.toBe(yaw);
    pagina.dedo(tela, 'up', 2, 340, 300);
    pagina.dedo(tela, 'down', 3, 300, 300);
    quadros(Math.ceil(SEGURAR_MS / 16) + 2);
    expect(corpo.correndo()).toBe(true);
    const girado = camera.rig.yaw;
    pagina.dedo(tela, 'move', 3, 360, 300);
    expect(camera.rig.yaw).toBe(girado);
    pagina.dedo(tela, 'up', 3, 360, 300);
    quadros(2);
    expect([corpo.correndo(), corpo.dirigindo()]).toEqual([false, true]);
  });
  it('a virada rápida vale pela hora em que o dedo se mexeu, mesmo com os eventos chegando juntos', () => {
    for (const [ms, vira] of [[10, true], [100, false]] as const) {
      const { pagina, tela, corpo, quadro, quadros } = andando();
      pagina.dedo(tela, 'move', 1, 300, 500);
      quadros(40);
      for (let k = 1; k <= 6; k++) pagina.dedo(tela, 'move', 1, 300 - k * 5, 500, { atraso: (6 - k) * ms });
      quadro();
      expect([corpo.dirigindo(), Math.round(corpo._direta.x)], `um evento a cada ${ms} ms`).toEqual([true, vira ? -1 : 1]);
    }
  });
  it('a tela quadrada conta como em pé', () => {
    const { corpo, caminho, caber, arrastar } = montar();
    caber(600, 600);
    caminho.trocarControle();
    arrastar(1, 100, 300, gestosJson.joystick.em_pe.raio_mm * PX_POR_MM + 1, 0);
    expect(corpo._diretaQuanto).toBeCloseTo(1, 6);
  });
  it('o aparelho gira com o dedo na tela: ela segue no rumo e no passo em que ia, e dali valem as medidas da tela nova', () => {
    for (const deEmPe of [true, false]) {
      const { pagina, tela, corpo, caminho, entrada, caber, quadro, arrastar } = montar();
      const girar = (emPe: boolean): void => { entrada.girou(); caber(emPe ? 400 : 800, emPe ? 800 : 400); };
      caber(deEmPe ? 400 : 800, deEmPe ? 800 : 400);
      caminho.trocarControle();
      arrastar(1, 100, 300, 30, 0);
      const pede = (): number[] => [corpo._direta.x, corpo._direta.y, corpo._diretaQuanto], antes = pede();
      expect(antes[2]).toBeLessThan(0.7);
      girar(!deEmPe);
      quadro();
      expect(pede()).toEqual(antes.map((v) => expect.closeTo(v, 9)));
      // O mesmo dedo, parado, tem outras coordenadas na tela nova.
      pagina.dedo(tela, 'move', 1, 300, 130);
      quadro();
      expect(pede()).toEqual(antes.map((v) => expect.closeTo(v, 9)));
      pagina.dedo(tela, 'move', 1, 306, 130);
      quadro();
      const { passo, em_pe, deitado } = gestosJson.joystick, raio = (deEmPe ? deitado : em_pe).raio_mm * PX_POR_MM, beira = gestosJson.limiares.toque_max_px - TREMOR_PX;
      expect(pede()[2] - antes[2]).toBeCloseTo((6 * (1 - passo)) / (raio - beira), 6);
    }
  });
  it('o sistema tira o segundo dedo: a corrida acaba, e o primeiro segue', () => {
    const { pagina, tela, corpo, quadros } = andando();
    pagina.dedo(tela, 'down', 2, 300, 300);
    quadros(Math.ceil(SEGURAR_MS / 16) + 2);
    expect(corpo.correndo()).toBe(true);
    pagina.dedo(tela, 'cancel', 2, 300, 300);
    quadros(2);
    expect([corpo.correndo(), corpo.dirigindo()]).toEqual([false, true]);
  });
  describe('o primeiro sai e o segundo segura a corrida', () => {
    /** Ela corre para a direita com o dedo 2, que assumiu; o 1 já saiu. */
    const assumiu = () => {
      const j = andando();
      j.pagina.dedo(j.tela, 'down', 2, 300, 300);
      j.quadros(Math.ceil(SEGURAR_MS / 16) + 2);
      j.pagina.dedo(j.tela, 'up', 1, 160, 500);
      j.quadros(5);
      const estado = (): (number | boolean)[] => [j.corpo.correndo(), j.corpo.dirigindo(), Math.round(j.corpo._direta.x * 100) / 100, Math.round(j.corpo._direta.y * 100) / 100];
      expect(estado()).toEqual([true, true, 1, 0]);
      return { ...j, estado };
    };
    it('ele dirige sem parar de correr; o primeiro de volta só gira a câmera, e fica nela até sair', () => {
      const { pagina, tela, camera, quadros, estado, corpo } = assumiu(), { yaw } = camera.rig;
      for (let k = 1; k <= 10; k++) { pagina.dedo(tela, 'move', 2, 300 - k * 5, 300 + k * 12); quadros(1); }
      quadros(20);
      expect(camera.rig.yaw).toBe(yaw);
      const [corre, , x, y] = estado();
      expect(corre).toBe(true);
      expect(y).toBeGreaterThan(0.9);
      pagina.dedo(tela, 'down', 1, 100, 600);
      quadros(Math.ceil(SEGURAR_MS / 16) + 2);
      pagina.dedo(tela, 'move', 1, 140, 600);
      const girou = camera.rig.yaw - yaw;
      expect(girou).not.toBe(0);
      quadros(1);
      // A direção é a da tela: só virou com a vista.
      expect(Math.atan2(corpo._direta.y, corpo._direta.x)).toBeCloseTo(Math.atan2(y as number, x as number) - girou, 1);
      expect(corpo.correndo()).toBe(true);
      pagina.dedo(tela, 'up', 2, 250, 420);
      quadros(2);
      expect(estado().slice(0, 2)).toEqual([false, false]);
      const posta = camera.rig.yaw;
      quadros(60);
      pagina.dedo(tela, 'move', 1, 180, 600);
      quadros(5);
      expect(camera.rig.yaw - posta).toBeCloseTo(girou, 6);
      expect(estado().slice(0, 2)).toEqual([false, false]);
      pagina.dedo(tela, 'up', 1, 180, 600);
      // A tela vazia volta a um dedo.
      pagina.dedo(tela, 'down', 4, 100, 500);
      for (let k = 1; k <= 6; k++) { pagina.dedo(tela, 'move', 4, 100, 500 - k * 10); quadros(1); }
      expect(estado().slice(0, 2)).toEqual([false, true]);
    });
    it('o terceiro dedo, que não fazia nada, segue sem fazer', () => {
      const { pagina, tela, camera, quadros, corpo } = andando();
      pagina.dedo(tela, 'down', 2, 300, 300);
      quadros(Math.ceil(SEGURAR_MS / 16) + 2);
      pagina.dedo(tela, 'down', 3, 200, 200);
      pagina.dedo(tela, 'up', 1, 160, 500);
      quadros(5);
      const { yaw } = camera.rig;
      pagina.dedo(tela, 'move', 3, 260, 260);
      quadros(2);
      expect([corpo.correndo(), camera.rig.yaw, Math.round(corpo._direta.x)]).toEqual([true, yaw, 1]);
    });
    it('o aparelho gira no meio: ela segue no rumo, e o dedo dirige dali sem salto', () => {
      const { pagina, tela, entrada, caber, quadros, estado } = assumiu();
      entrada.girou();
      caber(800, 400);
      quadros(2);
      // O mesmo dedo, parado, tem outras coordenadas na tela nova.
      pagina.dedo(tela, 'move', 2, 500, 120);
      quadros(2);
      expect(estado()).toEqual([true, true, 1, 0]);
      for (let k = 1; k <= 10; k++) { pagina.dedo(tela, 'move', 2, 500, 120 + k * 25); quadros(1); }
      expect(estado()[3]).toBeGreaterThan(0.9);
    });
    it('tirado pelo sistema, com a aba escondida ou com o CONTROLE trocado, acaba, e o dedo que ficou não vale mais', () => {
      const casos: Record<string, (j: ReturnType<typeof assumiu>) => void> = {
        sistema: ({ pagina, tela }) => pagina.dedo(tela, 'cancel', 2, 300, 300),
        aba: ({ pagina }) => pagina.aba('hidden'),
        controle: ({ caminho }) => caminho.trocarControle(),
      };
      for (const [nome, acaba] of Object.entries(casos)) {
        const j = assumiu();
        acaba(j);
        j.quadros(2);
        j.pagina.dedo(j.tela, 'move', 2, 200, 300);
        j.quadros(Math.ceil(SEGURAR_MS / 16) + 2);
        expect([j.corpo.correndo(), j.corpo.dirigindo(), j.corpo.emRota()], nome).toEqual([false, false, false]);
      }
    });
    it('no modo caminho, o primeiro que sai não passa nada ao da câmera', () => {
      const { pagina, tela, camera, corpo, arrastar, quadros } = montar();
      arrastar(1, 100, 500, 200, 0);
      pagina.dedo(tela, 'down', 2, 300, 300);
      quadros(Math.ceil(SEGURAR_MS / 16) + 2);
      pagina.dedo(tela, 'up', 1, 300, 500);
      const { yaw } = camera.rig;
      pagina.dedo(tela, 'move', 2, 340, 300);
      expect(camera.rig.yaw).not.toBe(yaw);
      expect([corpo.correndo(), corpo.dirigindo(), corpo.emRota()]).toEqual([false, false, true]);
    });
  });
  it('trocado com os dedos na tela, ela para e eles não fazem mais nada', () => {
    const { pagina, tela, corpo, caminho, quadros } = andando();
    pagina.dedo(tela, 'down', 2, 300, 300);
    caminho.trocarControle();
    pagina.dedo(tela, 'move', 1, 200, 500);
    quadros(Math.ceil(SEGURAR_MS / 16) + 2);
    expect([corpo.dirigindo(), corpo.correndo(), corpo.emRota()]).toEqual([false, false, false]);
  });
});
