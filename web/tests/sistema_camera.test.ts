import * as THREE from 'three';
import { afterEach, describe, expect, it } from 'vitest';
import acoesJson from '../../dados/acoes.json';
import terrenosJson from '../../dados/terrenos.json';
import { criarCamera } from '../src/sistemas/camera';
import { criarSilhueta } from '../src/sistemas/silhueta';
import type { Jogo, Quadro, VistaDela } from '../src/sistemas/tipos';
import { medidasDe } from '../src/sim/animal';
import { type Colisor, colisoresDe, distanciaAoEixo } from '../src/sim/contato';
import { Corpo, type Defs } from '../src/sim/corpo';
import { type Terrenos, Mundo } from '../src/sim/mundo';
import { Rng } from '../src/sim/rng';
import { direcaoNoChao } from '../src/sim/teclado';
import { type Vec2, v2, wrapPi } from '../src/sim/vec';
import { VISTA_LARGA } from '../src/sim/vista_larga';

const PX = 32, LADO = 80, ORIGEM = { x: 160, y: -320 };
const DT = 1 / 60;
afterEach(() => { VISTA_LARGA.aMais = 0; });

/** A câmera num chão raso de altura `chao`, com ela no meio da janela. */
function montar(chaoEm: (x: number, z: number) => number = () => 0, dela_?: Corpo) {
  const lidos: { x: number; z: number }[] = [], lidosNoRaio: typeof lidos = [], relevo = { edicoes: 0 };
  const estado = { acima: 0, relevo: chaoEm, vale: false, desenhando: false, joystick: false, angulo: null as number | null, girado: 0 };
  const corpo = (dela_ ?? { pos: v2(40 * PX, 40 * PX), olhar: v2(0, -1), porte: 1, traco: [], tracoT: 0, totalTraco: () => 0, emTravessia: () => false }) as Pick<Corpo, 'pos' | 'olhar' | 'porte' | 'traco' | 'tracoT' | 'totalTraco' | 'emTravessia'>;
  const mundo = Mundo.criar({ celula_px: PX, celulas: Array.from({ length: LADO }, () => ','.repeat(LADO)) }, terrenosJson as unknown as Terrenos);
  const raiz = new THREE.Group().add(new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial())), ator = { root: raiz };
  const jogo = {
    janela: { origem: ORIGEM, mundo, mapa: { origem: [ORIGEM.x, ORIGEM.y], largura: LADO, altura: LADO, semente: 1, relevo, montanha: undefined as unknown } },
    chao: {
      local: (p: Vec2) => ({ x: ORIGEM.x + p.x / PX, y: ORIGEM.y + p.y / PX }),
      visivel: (x: number, z: number) => { lidos.push({ x, z }); return estado.relevo(x, z); },
      dentro: (x: number, z: number) => x >= ORIGEM.x && z >= ORIGEM.y && x <= ORIGEM.x + LADO && z <= ORIGEM.y + LADO,
      raio: { chao: (x: number, z: number) => { lidosNoRaio.push({ x, z }); return estado.relevo(x, z); }, nivel: () => null, teto: () => -Infinity },
    },
    criatura: { corpo, ator: () => ator, medidas: () => medidasDe('lobo') },
    caminho: { vale: () => estado.vale, desenhando: () => estado.desenhando, fim: () => corpo.traco.at(-1) ?? null, noJoystick: () => estado.joystick, gesto: () => ({ angulo: () => estado.angulo, sossegado: () => true, girou: (rad: number) => { estado.girado += rad; estado.angulo = estado.angulo && estado.angulo + rad; } }) },
  };
  const camera = criarCamera(jogo as unknown as Jogo);
  const silhueta = criarSilhueta({ ...jogo, camera } as unknown as Jogo);
  camera.tela({ modo: 'natural', largura: 400, altura: 800, toque: true } as never);
  const dela = (andou: VistaDela['andou'] = { x: 0, z: 0 }): VistaDela => {
    const l = jogo.chao.local(corpo.pos);
    const chao = estado.relevo(l.x, l.y);
    return { corpo: corpo as never, ponto: { ...corpo.pos }, x: l.x, z: l.y, chao, acima: estado.acima, meio: chao + 0.55 + estado.acima, voo: null, andou, pousos: [] };
  };
  const q: Quadro = { real: DT, dt: DT, tempo: 0, calendario: 0, agora: 0 };
  function quadros(n: number, andou?: VistaDela['andou']): void {
    for (let k = 0; k < n; k++) {
      const d = dela(andou);
      camera.passo(q, d);
      silhueta.passo(q, d);
    }
  }
  /** Anda `m` metros por segundo para o lado, sem rota, como no teclado. */
  function andar(n: number, m: number): void {
    for (let k = 0; k < n; k++) {
      corpo.pos = v2(corpo.pos.x + m * DT * PX, corpo.pos.y);
      quadros(1, { x: m * DT, z: 0 });
    }
  }
  /** A rota reta até `(x, y)` px. */
  function rota(x: number, y: number): void {
    corpo.traco = [{ ...corpo.pos }, v2(x, y)];
    corpo.totalTraco = () => Math.hypot(x - corpo.pos.x, y - corpo.pos.y);
    estado.vale = true;
  }
  /** O dedo do joystick posto a `graus` do "para cima" da tela, à direita (`null`, solto), por `n` quadros: o que a vista girar sozinha daí soma, como no joystick. */
  function dedo(graus: number | null, n: number): void {
    estado.joystick = true;
    if (graus === null) estado.girado = 0;
    for (let k = 0; k < n; k++) {
      estado.angulo = graus === null ? null : wrapPi((graus * Math.PI) / 180 + estado.girado);
      quadros(1);
    }
  }
  /** Cava ou levanta o chão, como a cratera. */
  function editar(f: typeof chaoEm): void {
    estado.relevo = f;
    relevo.edicoes++;
  }
  const l = dela();
  camera.focar(l.x, 0.55, l.z);
  return { estado, camera, silhueta, corpo, mapa: jogo.janela.mapa, lidos, lidosNoRaio, quadros, andar, rota, dedo, editar, mundo, l, raiz };
}

describe('a câmera', () => {
  it.each([18.75, 6])('parada, fica nela; ela aparece em outro lugar e a vista vai junto, sem contar como corrida (zoom %d)', (zoom) => {
    const { camera, corpo, quadros, l } = montar();
    camera.zoom(zoom);
    quadros(60);
    expect(camera.rig.focus.x).toBeCloseTo(l.x, 3);
    expect(camera.rig.focus.z).toBeCloseTo(l.z, 3);
    corpo.pos = v2(50 * PX, 44 * PX);
    quadros(1, null);
    let longe = 0;
    for (let k = 0; k < 300; k++) {
      quadros(1);
      longe = Math.max(longe, camera.rig.focus.x);
    }
    // Contado como corrida, a vista passaria dela.
    expect(longe).toBeLessThan(ORIGEM.x + 50.02);
    expect(camera.rig.focus.x).toBeCloseTo(ORIGEM.x + 50, 2);
    expect(camera.rig.focus.z).toBeCloseTo(ORIGEM.y + 44, 2);
  });

  it('com caminho, mostra o que falta dele e vira para o fim; quem gira na mão manda até o próximo traço', () => {
    const { camera, quadros, rota, l } = montar();
    rota(48 * PX, 40 * PX);
    quadros(400);
    expect(camera.rig.focus.x).toBeGreaterThan(l.x + 1);
    const virou = camera.rig.yaw;
    expect(virou).toBeLessThan(-0.5);
    camera.girar(200);
    const naMao = camera.rig.yaw;
    expect(naMao).not.toBeCloseTo(virou, 1);
    quadros(200);
    expect(camera.rig.yaw).toBe(naMao);
    camera.tracoNovo();
    quadros(400);
    expect(camera.rig.yaw).toBeCloseTo(virou, 1);
  });

  describe('no joystick', () => {
    const GRAU = Math.PI / 180;
    it('vai para trás dela, devagar e de longe ou de perto; solto, para', () => {
      for (const zoom of [6, 18.75]) for (const graus of [-50, 30]) {
        const { camera, dedo } = montar();
        camera.zoom(zoom);
        dedo(graus, 30);
        const cedo = camera.rig.yaw / GRAU;
        expect(Math.abs(cedo), 'espera o dedo firmar').toBeLessThan(5);
        let antes = camera.rig.yaw, maior = 0;
        for (let k = 0; k < 600; k++) { dedo(graus, 1); maior = Math.max(maior, Math.abs(camera.rig.yaw - antes) / DT); antes = camera.rig.yaw; }
        expect(Math.abs(camera.rig.yaw / GRAU + graus)).toBeLessThan(1);
        expect(maior / GRAU).toBeLessThan(75.1);
        dedo(graus, 60);
        dedo(null, 120);
        expect(Math.abs(camera.rig.yaw / GRAU + graus)).toBeLessThan(1);
      }
    });
    it('o dedo parado, para todo lado e para trás, leva a vista até ela ficar atrás dela, uma vez só', () => {
      for (const graus of [90, -90, 135, 180, -170]) {
        const { camera, dedo } = montar();
        dedo(graus, 900);
        const virou = camera.rig.yaw;
        expect(Math.abs(wrapPi(virou + graus * GRAU)) / GRAU, `${graus}`).toBeLessThan(1);
        dedo(graus, 3600);
        // Tremendo no lugar, também não.
        for (let k = 0; k < 120; k++) dedo(graus + (k % 2 ? 6 : -6), 3);
        expect(camera.rig.yaw).toBe(virou);
      }
    });
    it('com o dedo parado, o giro não a põe na água ao atravessar um tronco-ponte, e volta depois dele', () => {
      let passou = 0;
      for (const comprido of [8, 12]) for (const quanto of [0.4, 0.7, 1]) for (const tela of [-90, -60, -45, 45, 60, 90]) for (const erro of [-15, 0, 15]) {
        const c = new Corpo(structuredClone(acoesJson) as unknown as Defs), { camera, mundo, dedo, estado } = montar(undefined, c), q = `${comprido} ${quanto} ${tela} ${erro}`;
        const tronco: Colisor = { tipo: 'tronco', a: v2(38 * PX, 40 * PX), b: v2((38 + comprido) * PX, 40 * PX), raio: 0.2 * PX, altura: 0.4, ponte: true };
        colisoresDe(mundo).definir('flora', [tronco]);
        const molha = (p: Vec2): boolean => p.x > tronco.a.x + 1.5 * PX && p.x < tronco.b.x - 1.5 * PX && distanciaAoEixo(p, tronco) > tronco.raio;
        mundo.agua = { profNado: () => 0.5, lamina: (p: Vec2) => (molha(p) ? 0 : null) } as never;
        c.rng = new Rng(5);
        c.pos = v2(35 * PX, 40 * PX);
        // o "para cima" da tela posto de modo que o dedo aponte o tronco, com o erro dele
        camera.olharPara((tela - 90 - erro) * GRAU);
        let molhou = false, subiu = false;
        for (let k = 0; k < 60 * 14 && c.pos.x < tronco.b.x + PX; k++) {
          const a = tela * GRAU + estado.girado, dir = direcaoNoChao(Math.sin(a), Math.cos(a), camera.rig.yaw);
          c.dirigir(v2(dir.x * quanto, dir.y * quanto), 'livre');
          c.passo(DT, mundo, []);
          dedo(tela, 1);
          molhou ||= !c.noAr() && molha(c.pos);
          subiu ||= c._naPonte !== null;
        }
        if (subiu) passou++;
        if (subiu) expect(molhou, q).toBe(false);
      }
      expect(passou).toBeGreaterThan(90);
    }, 20_000);
    it('a mão manda: girada a vista, ela espera, e só volta a virar com o dedo noutro rumo', () => {
      const { camera, dedo } = montar();
      dedo(90, 60);
      camera.girar(100);
      const posta = camera.rig.yaw;
      dedo(90, 900);
      expect(camera.rig.yaw).toBe(posta);
      // O dedo anda 40° no mundo de então: falta o que já faltava, menos isso.
      dedo(50, 600);
      const outra = camera.rig.yaw;
      expect((posta - outra) / GRAU).toBeGreaterThan(5);
      // Logo depois de girar, nem o dedo novo a vira.
      camera.girar(100);
      const ultima = camera.rig.yaw;
      dedo(50, 1);
      dedo(0, 150);
      expect(camera.rig.yaw).toBe(ultima);
      dedo(0, 600);
      expect((camera.rig.yaw - ultima) / GRAU).toBeCloseTo(50, -1);
    });
    it('desligada em ⚙, não vira', () => {
      const { camera, dedo } = montar();
      camera.ligarAutomatica(false);
      dedo(50, 600);
      expect(camera.rig.yaw).toBe(0);
    });
  });

  it('desligada em ⚙, ou com o segundo dedo na tela, não vira sozinha', () => {
    for (const para of ['ligarAutomatica', 'esperarOTraco'] as const) {
      const { camera, quadros, rota } = montar();
      if (para === 'ligarAutomatica') camera.ligarAutomatica(false);
      else camera.esperarOTraco();
      rota(48 * PX, 40 * PX);
      quadros(300);
      expect(camera.rig.yaw, para).toBe(0);
    }
  });

  it('com o caminho além da janela, lê a altura na beira dela: a de lá leria a rocha a frio', () => {
    const { lidos, quadros, rota } = montar();
    rota(200 * PX, -30 * PX);
    quadros(120);
    expect(lidos).toContainEqual({ x: ORIGEM.x + LADO, z: ORIGEM.y });
    expect(lidos.filter((p) => p.x > ORIGEM.x + LADO || p.z < ORIGEM.y)).toEqual([]);
  });

  it('o morro entre as duas a deixa mais íngreme, depressa; sem ele, ela volta devagar', () => {
    const { camera, editar, quadros, l } = montar();
    quadros(5);
    expect(camera.rig.ajustePitch).toBeCloseTo(0, 6);
    // Nem ela nem a câmera se mexeram: é a edição do relevo que manda refazer a conta.
    editar((_x, z) => (z > l.z + 1.5 ? 12 : 0));
    quadros(30);
    const subiu = camera.rig.ajustePitch;
    expect(subiu).toBeLessThan(-0.1);
    editar(() => 0);
    quadros(30);
    expect(camera.rig.ajustePitch).toBeGreaterThan(subiu);
    expect(camera.rig.ajustePitch).toBeLessThan(subiu * 0.2);
    quadros(300);
    expect(camera.rig.ajustePitch).toBeCloseTo(0, 3);
  });

  it('a tela larga abre o que os bichos usam de vista, e a mesma tela de novo não mexe em nada', () => {
    const { camera } = montar(), t = { modo: 'natural', largura: 1920, altura: 1080, toque: false } as never;
    expect(camera.rig.aspect).toBe(0.5);
    camera.tela(t);
    expect(camera.rig.aspect).toBeCloseTo(16 / 9, 6);
    expect(VISTA_LARGA.aMais).toBeGreaterThan(0);
    VISTA_LARGA.aMais = -1;
    camera.tela(t);
    expect(VISTA_LARGA.aMais).toBe(-1);
  });

  it('de perto, a vista vai à frente da corrida, com ela na tela, e abre o lado do caminho', () => {
    const { camera, corpo, quadros, andar } = montar();
    camera.zoom(6);
    quadros(30);
    andar(120, 5);
    const x = ORIGEM.x + corpo.pos.x / PX, z = ORIGEM.y + corpo.pos.y / PX;
    expect(camera.rig.focus.x - x).toBeGreaterThan(0.2);
    camera.rig.camera.updateMatrixWorld();
    expect(Math.abs(new THREE.Vector3(x, 0.55, z).project(camera.rig.camera).x)).toBeLessThan(0.7);
    expect(VISTA_LARGA.forma).toBeGreaterThan(0);
    const outra = montar();
    outra.camera.ligarAutomatica(false);
    outra.camera.zoom(6);
    outra.rota(44 * PX, 40 * PX);
    outra.quadros(120);
    expect(outra.camera.rig.focus.x - outra.l.x).toBeGreaterThan(0.4);
  });

  it('de perto, o véu fecha antes da borda, a descida baixa a vista e o chão perto dela é lido', () => {
    const desce = montar((_x, z) => Math.min(0, (z - (ORIGEM.y + 40)) * 0.6));
    desce.camera.zoom(6);
    desce.quadros(200);
    expect(Number.isFinite(desce.camera.rig.fimDoVeu)).toBe(true);
    expect(desce.camera.rig.ajustePitch).toBeLessThan(-0.02);
    const { camera, editar, quadros, l } = montar();
    camera.zoom(6);
    quadros(60);
    expect(camera.rig.ajustePitch).toBeCloseTo(0, 6);
    const plano = camera.rig.camera.chaoPerto;
    editar((_x, z) => (z > l.z + 4 ? 1.5 : 0));
    quadros(60);
    expect(camera.rig.camera.chaoPerto).toBeLessThan(plano - 0.5);
  });

  it('na tela muito larga, com ela na beira da janela, o foco recua e o vazio não aparece', () => {
    const { camera, corpo, quadros } = montar();
    camera.tela({ modo: 'natural', largura: 2560, altura: 1080, toque: false });
    corpo.pos = v2(5 * PX, 40 * PX);
    quadros(1, null);
    quadros(200);
    expect(camera.rig.focus.x).toBeGreaterThan(ORIGEM.x + 15);
  });

  it('o celular deitado mostra ela do mesmo tamanho; a janela baixa do computador, a vista de sempre', () => {
    const { camera } = montar();
    camera.tela({ modo: 'natural', largura: 800, altura: 400, toque: true });
    expect(camera.rig.escala).toBe(0.5);
    camera.tela({ modo: 'natural', largura: 800, altura: 400, toque: false });
    expect(camera.rig.escala).toBe(1);
  });

  it('no menu, fica parada no corpo inteiro; quando ele sai, abre até o zoom do jogo sem salto, e a pinça não a deixa no meio', () => {
    for (const pinca of [false, true]) {
      const montagem = montar(), { camera, corpo, quadros } = montagem, { rig } = camera, alto = (): number => 2 * rig.camera.top;
      let vaga = { esquerda: 0, direita: 1, cima: 0.1, baixo: 0.8 };
      camera.zoom(6);
      montagem.raiz.position.copy(rig.focus);
      camera.enquadrar({ vaga: () => vaga, inclina: (yaw) => 0.2 + 0.1 * Math.sin(yaw) });
      quadros(1);
      const perto = alto(), foco = rig.focus.clone();
      quadros(30);
      expect(rig.focus.distanceTo(foco)).toBeLessThan(1e-6);
      expect(alto()).toBe(perto);
      // A mão gira a vista em volta dela: o tamanho e o centro ficam, e a câmera sobe onde o lugar pede.
      for (let k = 0; k < 60; k++) {
        camera.girar(12);
        quadros(1);
        expect(alto()).toBe(perto);
        expect(rig.focus.distanceTo(foco)).toBeLessThan(0.3);
      }
      quadros(60);
      expect(rig.ajustePitch).toBeCloseTo(-0.2 - 0.1 * Math.sin(rig.yaw), 3);
      const giro = rig.yaw;
      vaga = { esquerda: 0, direita: 1, cima: 0.45, baixo: 0.55 };
      camera.tela({ modo: 'natural', largura: 400, altura: 700, toque: true } as never);
      quadros(1);
      expect(alto()).toBeGreaterThan(perto);
      camera.irAoZoom(18.75, 2.2);
      camera.enquadrar(null, 2.2);
      corpo.pos = v2(corpo.pos.x + 8, corpo.pos.y);
      for (let k = 0, antes = alto(), onde = rig.focus.clone(); k < 150; k++) {
        if (pinca && k === 40) camera.zoom(rig.height);
        quadros(1);
        expect(Math.abs(alto() / antes - 1)).toBeLessThan(0.07);
        expect(rig.focus.distanceTo(onde)).toBeLessThan(0.1);
        antes = alto();
        onde = rig.focus.clone();
      }
      expect(alto()).toBeCloseTo(rig.alturaNaTela, 6);
      if (!pinca) expect(rig.height).toBeCloseTo(18.75, 6);
      expect(rig.yaw).toBe(giro);
    }
  });

  it('o corpo comprido, de que o jogo segue a cabeça e o menu o meio: ao sair do menu nada na tela salta', () => {
    for (const [yaw, deitada] of [[0, false], [1.2, false], [-2, true], [1.2, true], [2.6, true]] as const) {
      const { camera, raiz, quadros } = montar(), { rig } = camera, corpo = raiz.children[0];
      if (deitada) camera.tela({ modo: 'natural', largura: 844, altura: 390, toque: true });
      corpo.scale.z = 5;
      corpo.position.z = -2.5;
      camera.zoom(6);
      camera.olharPara(yaw);
      quadros(1);
      raiz.position.copy(rig.focus);
      camera.enquadrar({ vaga: () => (deitada ? { esquerda: 0.4, direita: 1, cima: 0.1, baixo: 1 } : { esquerda: 0, direita: 1, cima: 0.1, baixo: 0.8 }), inclina: () => 0 });
      quadros(30);
      /** Onde a cabeça e a cauda estão na tela (-1 a 1). */
      const naTela = (): THREE.Vector3[] => [0, -5].map((z) => { rig.camera.updateMatrixWorld(); return new THREE.Vector3(0, 0, z).add(raiz.position).project(rig.camera).setZ(0); });
      let antes = naTela(), maior = 0;
      camera.irAoZoom(18.75, 2.2);
      camera.enquadrar(null, 2.2);
      for (let k = 0; k < 150; k++) {
        quadros(1);
        const agora = naTela();
        maior = Math.max(maior, ...agora.map((p, i) => p.distanceTo(antes[i])));
        antes = agora;
      }
      expect(maior, `giro ${yaw}, ${deitada ? 'deitada' : 'em pé'}`).toBeLessThan(0.03);
    }
  });

  it('faz o que lhe pedem: olhar para um lado, girar com a mão, tremer e voltar', () => {
    const { camera, quadros } = montar();
    camera.girar(100);
    expect(camera.rig.yaw).toBeCloseTo((35 * Math.PI) / 180, 6);
    camera.olharPara(1);
    expect(camera.rig.yaw).toBe(1);
    quadros(60);
    const antes = camera.rig.camera.position.clone();
    camera.chacoalhar();
    quadros(2);
    expect(camera.rig.camera.position.distanceTo(antes)).toBeGreaterThan(0.05);
    quadros(60);
    expect(camera.rig.camera.position.distanceTo(antes)).toBeLessThan(0.01);
  });

  it('o botão de ⚙ diz como ela está, e religar a devolve depois do segundo dedo', () => {
    const { camera, quadros, rota } = montar();
    expect(camera.automatica()).toBe(true);
    camera.esperarOTraco();
    camera.ligarAutomatica(false);
    expect(camera.automatica()).toBe(false);
    camera.ligarAutomatica(true);
    rota(48 * PX, 40 * PX);
    quadros(300);
    expect(camera.rig.yaw).toBeLessThan(-0.5);
  });

  it('o dedo que desce adia o giro automático', () => {
    const primeiroGiro = (toca: boolean): number => {
      const { camera, quadros, rota } = montar();
      rota(38 * PX, 32 * PX);
      camera.tracoNovo();
      let n = 0;
      for (; camera.rig.yaw === 0 && n < 400; n++) {
        quadros(1);
        if (toca && n === 20) camera.esperar();
      }
      return n;
    };
    expect(primeiroGiro(true)).toBeGreaterThan(primeiroGiro(false) + 15);
  });

  it.each([18.75, 6])('a pegada contém o que a borda de baixo mostra, do vale ao alto da copa, e o sol a estica só para o lado dele (zoom %d)', (zoom) => {
    const { camera, quadros } = montar(), tela = { left: 0, top: 0, width: 400, height: 800 };
    camera.zoom(zoom);
    camera.olharPara(0.7);
    quadros(60);
    const aPino = { ...camera.pegada(new THREE.Vector3(0, 1, 0))! }, { x0, x1, z0, z1 } = camera.naTela;
    // De perto a câmera fica abaixo dos 15 u da copa.
    for (const altura of zoom === 6 ? [0, -3] : [0, -3, 15]) for (const px of [0, 400]) {
      const p = camera.rig.screenToGround(px, 800, tela, camera.rig.focus.y + altura)!;
      expect(p.x > x0 - 1e-6 && p.x < x1 + 1e-6 && p.z > z0 - 1e-6 && p.z < z1 + 1e-6, `${px} ${altura}`).toBe(true);
    }
    const no = { ...camera.pegada(new THREE.Vector3(-3, 5, -4))! };
    expect(no.x0).toBeCloseTo(aPino.x0 - 9, 6);
    expect(no.z0).toBeCloseTo(aPino.z0 - 12, 6);
    expect([no.x1, no.z1]).toEqual([aPino.x1, aPino.z1]);
    // O sol rasante não pede chunk sem fim.
    expect(camera.pegada(new THREE.Vector3(1, 0.01, 0))!.x1).toBeCloseTo(aPino.x1 + 32, 6);
  });

  it('a pegada cobre a tela com folga e se estica para o lado do sol', () => {
    const { camera, l } = montar(), aPino = { ...camera.pegada(new THREE.Vector3(0, 1, 0))! }, tela = { ...camera.naTela };
    expect(tela.x0).toBeLessThan(l.x);
    expect(tela.x1).toBeGreaterThan(l.x);
    expect(aPino).toEqual({ x0: tela.x0 - 4, z0: tela.z0 - 4, x1: tela.x1 + 4, z1: tela.z1 + 4 });
    // A 45° a sombra da copa de 15 u alcança 15 células.
    const deLado = camera.pegada(new THREE.Vector3(1, 1, 0))!;
    expect(deLado.x1).toBeCloseTo(aPino.x1 + 15, 6);
    expect([deLado.x0, deLado.z0, deLado.z1]).toEqual([aPino.x0, aPino.z0, aPino.z1]);
  });
});

describe('quem voa alto', () => {
  it.each([0, -5, 3])('no caminho, a vista sobe com ele e não desce com o chão de lá (a %i m)', (la) => {
    const { estado, camera, corpo, quadros, rota, l } = montar((_x, z) => (z < ORIGEM.y + 38 ? la : 0));
    camera.zoom(14);
    estado.acima = 6;
    rota(corpo.pos.x, corpo.pos.y - 20 * PX);
    quadros(240);
    expect(camera.rig.focus.y).toBeGreaterThan(l.meio + 6 - 0.3);
    expect(camera.rig.focus.y).toBeLessThan(l.meio + 6 + 0.3);
  });

  it('a silhueta olha onde ele está, não o chão embaixo', () => {
    const { estado, silhueta, editar, quadros, l } = montar();
    // Um muro de 3 m do lado da câmera o taparia no chão.
    editar((_x, z) => (z > l.z + 1 && z < l.z + 6 ? 3 : 0));
    estado.acima = 6;
    quadros(120);
    expect(silhueta.acesa()).toBe(0);
  });
});

describe('a silhueta', () => {
  it('acende com a pedra alta entre ela e a câmera, e com a baixa não', () => {
    for (const [altura, acende] of [[3, true], [0.7, false]] as const) {
      const { silhueta, corpo, quadros, mundo } = montar();
      quadros(30);
      expect(silhueta.acesa()).toBe(0);
      const p = v2(corpo.pos.x, corpo.pos.y + 1.4 * PX);
      colisoresDe(mundo).definir('flora', [{ tipo: 'pedra', a: p, b: p, raio: PX, altura }]);
      quadros(30);
      expect(silhueta.acesa() > 0.9, String(altura)).toBe(acende);
    }
  });

  it('acende com o morro na frente', () => {
    const { silhueta, editar, quadros, l } = montar();
    quadros(10);
    editar((_x, z) => (z > l.z + 1 ? 12 : 0));
    quadros(20);
    expect(silhueta.acesa()).toBe(1);
  });

  it('acende com a formação da montanha; a de fora da janela nem é lida, e a janela nova traz as dela', () => {
    const { silhueta, mapa, lidosNoRaio, quadros, l } = montar();
    const pinaculo = (x: number, z: number) => ({ formacoes: [{ tipo: 'pinaculo', x, z, escala: 1, alto: 1, giro: 0, afunda: 0, granito: true, pes: [{ x, z, raio: 1 }] }] });
    mapa.montanha = pinaculo(5000, 5000);
    quadros(20);
    expect(lidosNoRaio.some((p) => p.x === 5000)).toBe(false);
    expect(silhueta.acesa()).toBe(0);
    mapa.montanha = pinaculo(l.x, l.z + 1.4);
    quadros(20);
    expect(silhueta.acesa()).toBe(1);
  });
});
