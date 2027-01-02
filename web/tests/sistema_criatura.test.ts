import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as clonarEsqueleto } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import terrenosJson from '../../dados/terrenos.json';
import { ligarVoltaDoContexto } from '../src/contexto_gl';
import { CorpoView, nadoDe } from '../src/corpo_view';
import { AtorLobo } from '../src/corpos/ator_lobo';
import { criarLeitorPatas, ritmoDoLobo, toqueDoLeitor } from '../src/patas_lobo';
import { fatorVau } from '../src/sim/agua';
import { InclinacaoDoCorpo } from '../src/sim/inclina_corpo';
import { ANIMAIS, medidasDe, type Animal } from '../src/sim/animal';
import type { Laje } from '../src/sim/mapa/lajes_montanha';
import { type Terrenos, Mundo } from '../src/sim/mundo';
import { MARCHA_LOBO_GALOPE, MARCHA_LOBO_PASSO, type Pegada } from '../src/sim/pegadas';
import { Rng } from '../src/sim/rng';
import { type Vec2, v2 } from '../src/sim/vec';
import { criarCriatura } from '../src/sistemas/criatura';
import { criarPegadas } from '../src/sistemas/pegadas';
import type { Jogo, Quadro, VistaDela } from '../src/sistemas/tipos';
import { colisoresDe } from '../src/sim/contato';
import type { WolfActor } from '../src/world';
import { montarLobo } from '../src/world_gen';
import { armazenamentoFalso } from './apoio/navegador';

const desenhos = vi.hoisted(() => [] as { aquecer: ReturnType<typeof vi.fn>; repintar: ReturnType<typeof vi.fn>; atualizar: ReturnType<typeof vi.fn> }[]);
vi.mock('../src/pegadas_view', () => ({
  criarPegadasView: () => {
    const d = { aquecer: vi.fn(), repintar: vi.fn(), atualizar: vi.fn() };
    desenhos.push(d);
    return d;
  },
}));

const PX = 32, LADO = 80, QUADRO = 1 / 60;
let gltf: { scene: THREE.Group; animations: THREE.AnimationClip[] };
beforeAll(async () => {
  const b = readFileSync(new URL('../public/models/Lobo.glb', import.meta.url));
  gltf = await new GLTFLoader().parseAsync(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), '') as never;
});
afterEach(() => {
  vi.unstubAllGlobals();
  desenhos.length = 0;
});

/** A criatura e as pegadas de verdade, com o corpo e o modelo de verdade, num chão que o teste desenha. */
function montar() {
  armazenamentoFalso();
  const mundo = Mundo.criar({ celula_px: PX, celulas: Array.from({ length: LADO }, () => ','.repeat(LADO)) }, terrenosJson as unknown as Terrenos);
  const wolf = montarLobo(new THREE.Scene(), { scene: clonarEsqueleto(gltf.scene) as THREE.Group, animations: gltf.animations }, 0, 0, 0).wolf;
  const marchas: number[] = [], clipes: string[] = [];
  const { setMarcha, setClip } = wolf;
  wolf.setMarcha = (f) => { marchas.push(f); setMarcha(f); };
  wolf.setClip = (c) => { clipes.push(c); setClip(c); };
  /** O chão, a água e o que o jogo faz dele agora. */
  const lugar = {
    chao: (_x: number, _z: number) => 0, semApoio: null as null | ((x: number, z: number) => number), fundura: 0, lamina: -Infinity, ponte: null as number | null,
    laje: null as Laje | null, topo: -Infinity, topoEm: null as null | ((x: number, z: number) => number), passo: 1, neve: 1, lama: 0, chuva: 0, queima: false,
  };
  const janela = { origem: { x: 160, y: -320 }, mundo, superficie: { fatorVelocidade: () => lugar.neve, amostrar: () => ({ umidade: lugar.lama, neve: 0 }) } };
  const renderer = { domElement: new EventTarget() } as unknown as THREE.WebGLRenderer;
  ligarVoltaDoContexto(renderer);
  let metros = 0;
  const jogo = {
    pipeline: { renderer }, medicao: { andou: (m: number) => { metros += m; } }, janela, cena: { wolf, group: wolf.root.parent, conteudoAtual: null }, alvos: [],
    montanha: { fatorPasso: () => lugar.passo }, elemento: { ativo: () => true, tomba: () => 0, alternar: () => {} },
    troncos: { empurrar: (_q: unknown, _de: unknown, ate: unknown) => ate, solto: () => false, versaoDosSoltos: () => 0 }, pedras: { empurrar: (_q: unknown, _de: unknown, ate: unknown) => ate, solta: () => false, versaoDasSoltas: () => 0 }, corte: { tronco: () => null },
    fogo: { queimando: () => lugar.queima }, clima: { get chuva() { return lugar.chuva; } },
    chao: {
      leito: () => 0, doCorpo: (x: number, z: number) => lugar.chao(x, z), doCorpoSemApoio: (x: number, z: number) => (lugar.semApoio ?? lugar.chao)(x, z),
      neve: () => 0.2, funduraSentida: () => lugar.fundura, lamina: () => lugar.lamina, apoioAlto: () => lugar.ponte,
      lajes: { topo: (x: number, z: number) => lugar.topoEm?.(x, z) ?? lugar.topo, sob: () => lugar.laje },
      local: (p: Vec2) => ({ x: janela.origem.x + p.x / PX, y: janela.origem.y + p.y / PX }),
      cena: (p: Vec2) => ({ x: janela.origem.x + p.x / PX, z: janela.origem.y + p.y / PX }),
      px: (x: number, z: number) => v2((x - janela.origem.x) * PX, (z - janela.origem.y) * PX),
    },
  };
  const criatura = criarCriatura(jogo as unknown as Jogo);
  Object.assign(jogo, { criatura });
  const pegadas = criarPegadas(jogo as unknown as Jogo);
  /** Ela nasce no meio da janela, sem passear sozinha. */
  function nascer() {
    const corpo = criatura.nascer(v2(40 * PX, 40 * PX));
    Object.assign(corpo, { rng: new Rng(5), olhar: v2(0, -1) });
    return corpo;
  }
  function quadro(dt = QUADRO, calendario = dt): VistaDela {
    const q: Quadro = { real: dt, dt, tempo: 0, calendario, agora: 0 };
    criatura.passo(q);
    const dela = criatura.vista(q);
    pegadas.passo(q, dela);
    return dela;
  }
  const quadros = (n: number, dt?: number): VistaDela[] => Array.from({ length: n }, () => quadro(dt));
  return { criatura, pegadas, jogo, janela, lugar, wolf, marchas, clipes, nascer, quadro, quadros, renderer, metros: () => metros };
}
/** A rota reta para o norte, de `m` metros. */
const rota = (m: number): Vec2[] => Array.from({ length: m * 2 + 1 }, (_, k) => v2(40 * PX, 40 * PX - k * PX / 2));
/** As marcas que estão no chão. */
const noChao = (): readonly Pegada[] => desenhos[0].atualizar.mock.lastCall![1];

/** O botão ANIMAL, até chegar a este. */
const virar = (c: ReturnType<typeof montar>['criatura'], nome: string): string => { for (let k = 0; k < 9; k++) if (c.testes.trocarAnimal() === nome) return nome; return ''; };

/** O ponto mais baixo e o mais alto da pele à vista, acima do chão em 0 (m). */
function alturas(root: THREE.Object3D): [number, number] {
  let baixo = Infinity, alto = -Infinity;
  const v = new THREE.Vector3();
  root.updateMatrixWorld(true);
  root.traverseVisible((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    for (let i = 0; i < o.geometry.attributes.position.count; i++) {
      const { y } = o.localToWorld(o.getVertexPosition(i, v));
      baixo = Math.min(baixo, y);
      alto = Math.max(alto, y);
    }
  });
  return [baixo, alto];
}

it.each(ANIMAIS)('%s: a sacudida do elemento tomba o corpo de lado, e acaba com ela', (animal) => {
  const { criatura, jogo, nascer, quadro, quadros } = montar();
  nascer();
  criatura.escolher(animal);
  quadros(5);
  const { root } = criatura.ator(), reto = root.rotation.z;
  jogo.elemento.tomba = () => 0.3;
  quadro();
  expect(root.rotation.z - reto).toBeCloseTo(0.3, 3);
  jogo.elemento.tomba = () => 0;
  quadro();
  expect(root.rotation.z).toBeCloseTo(reto, 3);
});

describe('dormir e escolher o animal', () => {
  it.each(ANIMAIS)('%s: deita-se baixo, sem entrar no chão nem marcar nele, amassa o mato em volta e se levanta como era', (animal) => {
    const { criatura, nascer, quadros } = montar(), corpo = nascer(), de = { ...corpo.pos };
    criatura.escolher(animal);
    criatura.aquecer();
    quadros(30);
    const dePe = alturas(criatura.ator().root), abre = criatura.noMato()[0];
    criatura.dormir(true);
    quadros(1);
    const surgiu = alturas(criatura.ator().root)[1];
    expect(quadros(120).flatMap((d) => d.pousos)).toEqual([]);
    const deitado = alturas(criatura.ator().root);
    // O peso afunda a barriga e a coxa um pouco, sob o capim.
    expect(deitado[0]).toBeGreaterThan(-0.12);
    // A cobra já vive no chão, e a bola só assenta: quem tem pernas é que desce.
    expect(deitado[1]).toBeLessThan((animal === 'cobra' || animal === 'bola' ? 1.02 : 0.7) * dePe[1]);
    // Já no primeiro quadro: o menu abre com ele dormindo, e não se deitando.
    expect(Math.abs(surgiu - deitado[1])).toBeLessThan(0.04);
    const [largura, onde] = criatura.noMato();
    expect(largura).toBeGreaterThan(abre);
    expect(onde!.length).toBeGreaterThan(1);
    expect(corpo.pos).toEqual(de);
    criatura.dormir(false);
    quadros(150);
    expect(Math.abs(alturas(criatura.ator().root)[1] - dePe[1])).toBeLessThan(0.06);
    expect(criatura.noMato()[0]).toBe(abre);
  });

  it('o bisão sobe na pedra baixa, e a que está no fundo não o tira da água em que nada', () => {
    const { criatura, janela, lugar, nascer, quadros } = montar(), corpo = nascer(), pe = { ...corpo.pos };
    criatura.escolher('bisao');
    colisoresDe(janela.mundo).definir('flora', [{ tipo: 'pedra', a: pe, b: pe, raio: 0.6 * PX, altura: 0.4 }]);
    quadros(60);
    expect(criatura.ator().root.position.y).toBeCloseTo(0.4, 1);
    // A água sobe: o chão em que ele se apoia passa a ser a lâmina, a 1,5 m do fundo.
    lugar.chao = () => 1.5;
    lugar.semApoio = () => 1.5;
    quadros(60);
    expect(criatura.ator().root.position.y).toBeCloseTo(1.5, 1);
  });

  it('nasce com o animal pedido, e sem pedido com o lobo, também depois de outro ter sido escolhido', () => {
    const { criatura } = montar(), meio = v2(40 * PX, 40 * PX);
    expect(criatura.nascer(meio, 'garca').animal).toBe('garca');
    criatura.escolher('cobra');
    expect(criatura.nascer(meio).animal).toBe('lobo');
  });
});

describe('trocar de animal', () => {
  it('só o desenho de agora aparece, no lugar do outro, e cada um nasce uma vez', () => {
    const { criatura, wolf, nascer, quadros } = montar();
    nascer();
    criatura.aquecer();
    quadros(2);
    const cena = wolf.root.parent!, quantos = cena.children.length, lobo = criatura.ator(), visiveis = () => cena.children.filter((o) => o.visible);
    expect(visiveis()).toEqual([wolf.root]);
    expect(virar(criatura, 'ANUAF')).toBe('ANUAF');
    const bola = criatura.ator();
    expect(bola).not.toBe(lobo);
    expect(visiveis()).toEqual([bola.root]);
    expect(bola.root.position.distanceTo(wolf.root.position)).toBeLessThan(0.01);
    expect(virar(criatura, 'LOBO')).toBe('LOBO');
    expect(criatura.ator()).toBe(lobo);
    expect(visiveis()).toEqual([wolf.root]);
    expect(cena.children).toHaveLength(quantos);
  });

  it('o tamanho em que ela aparece é do animal de agora: trocado no alto, o outro não cresce, e a garça volta ao de verdade', () => {
    const { criatura, nascer } = montar();
    nascer();
    virar(criatura, 'GARÇA');
    const garca = criatura.ator() as unknown as { corpo: { cresce: { uCresce: { value: number } } } };
    expect([criatura.crescer(1.5), criatura.crescida(), garca.corpo.cresce.uCresce.value]).toEqual([1.5, 1.5, 1.5]);
    virar(criatura, 'LOBO');
    expect([criatura.crescida(), garca.corpo.cresce.uCresce.value]).toEqual([1, 1]);
    expect([criatura.crescer(1.5), criatura.crescida()]).toEqual([1, 1]);
  });

  it('quem passa por baixo do tronco é o animal de agora, e sem corpo, ninguém', () => {
    const { criatura, nascer } = montar();
    expect(criatura.sobTronco()).toBe(false);
    nascer();
    expect(criatura.sobTronco()).toBe(false);
    virar(criatura, 'COBRA');
    expect(criatura.sobTronco()).toBe(true);
  });

  it.each(['mergulho', 'saltoDePedra'] as const)('a cobra inteira desce atrás da cabeça no fim da queda (%s), e nada dela fica no ar', (qual) => {
    const { criatura, janela, lugar, nascer, quadros } = montar(), corpo = nascer(), borda = janela.origem.y + 38, ALTO = qual === 'mergulho' ? 7 : 1.2;
    // Alto ao sul da borda; ao norte, lá embaixo.
    lugar.chao = (_x, z) => (z > borda || (qual === 'saltoDePedra' && z < borda - 2) ? ALTO : 0);
    virar(criatura, 'COBRA');
    quadros(30);
    const de = { ...corpo.pos }, ate = { x: de.x, y: de.y - 5 * PX };
    for (let u = 0; u < 1; u += 0.02) {
      corpo[qual] = () => ({ de, ate, u });
      corpo.pos = { x: de.x, y: de.y + (ate.y - de.y) * u };
      quadros(1);
    }
    corpo[qual] = () => null;
    corpo.pos = { ...ate };
    quadros(180);
    const ossos = criatura.ator().root.children[0] as THREE.SkinnedMesh;
    // Sem o pescoço, que ela ergue; a neve do lugar a levanta 0,2 m.
    for (const o of ossos.skeleton.bones.filter((b) => /^c\d/.test(b.name)).slice(4)) {
      const p = o.getWorldPosition(new THREE.Vector3());
      // Na beira o corpo dobra de um chão ao outro: ali não se mede.
      if (Math.abs(p.z - borda) > 0.4 && Math.abs(p.z - borda + 2) > 0.4) expect(Math.abs(p.y - lugar.chao(p.x, p.z)), `${o.name}`).toBeLessThan(0.35);
    }
  });

  it('andando, correndo e pulando, a vista não salta e o passo segue', () => {
    const { criatura, janela, lugar, nascer, quadro, quadros } = montar(), corpo = nascer(), plano = janela.mundo.alturaEm(corpo.pos);
    // Quem voa tira a altura do mundo: o chão desenhado é o mesmo.
    lugar.chao = () => plano;
    criatura.aquecer();
    criatura.comandos.seguir(rota(30));
    let antes = quadros(30).at(-1)!;
    // O do menor ao do maior, aos poucos: no primeiro quadro, um décimo do que falta.
    const meios = ANIMAIS.map((a) => medidasDe(a).meio_m), salto = (Math.max(...meios) - Math.min(...meios)) * 0.11;
    for (let k = 0; k < 240; k++) {
      if (k === 90) criatura.comandos.correr();
      if (k === 150) criatura.comandos.pular();
      if (k % 23 === 0) criatura.testes.trocarAnimal();
      const agora = quadro();
      expect(Math.abs(agora.meio - antes.meio)).toBeLessThan(salto);
      expect(Math.hypot(agora.x - antes.x, agora.z - antes.z)).toBeLessThan(0.35);
      antes = agora;
    }
    expect(corpo.pos.y).toBeLessThan((40 - 6) * PX);
  });

  it.each(['GARÇA', 'LOBO'])('no alto a vista sobe com a garça e a acompanha no rasante e até o chão, sem salto, e ela se desenha na altitude dela (pousa como %s)', (pousa) => {
    const { criatura, janela, lugar, nascer, quadro, quadros } = montar(), corpo = nascer(), plano = janela.mundo.alturaEm(corpo.pos);
    lugar.chao = () => plano;
    criatura.aquecer();
    virar(criatura, 'GARÇA');
    quadros(60);
    criatura.comandos.seguir(rota(35));
    let antes = quadro(), maisAlta = 0, vista = 0, y = criatura.ator().root.position.y + criatura.ator().foot;
    const comum = antes.meio;
    let mudou = [0, 0];
    for (let k = 0; k < 900; k++) {
      if (k === 0) criatura.comandos.correr();
      if (k === 145) { criatura.comandos.pararDeCorrer(); expect(criatura.comandos.pular()).toBe('ok: rasante'); }
      if (k === 190 && pousa !== 'GARÇA') virar(criatura, pousa);
      const agora = quadro(), ator = criatura.ator(), ali = ator.root.position.y + ator.foot, alt = corpo.altitude(1);
      // Trocar de animal muda o pé e o meio do corpo: ali só a vista se mede.
      if (k !== 190) expect(Math.abs(ali - y), `k ${k}`).toBeLessThan(0.14);
      // A neve do lugar (0,2 m) a ergue só rente ao chão.
      if (alt !== null && alt - plano > 1.2) expect(Math.abs(ali - alt), `k ${k}`).toBeLessThan(0.14);
      expect(Math.abs(agora.meio - antes.meio), `k ${k}`).toBeLessThan(0.14);
      // O rasante cai a uns 7 m/s, e nem ela nem a vista pegam ou perdem essa velocidade de uma vez.
      const muda = [ali - y, agora.meio - antes.meio];
      if (k > 145 && k < 190) muda.forEach((d, i) => expect(Math.abs(d - mudou[i]), `k ${k}`).toBeLessThan(0.01));
      mudou = muda;
      y = ali; antes = agora;
      maisAlta = Math.max(maisAlta, (alt ?? plano) - plano);
      vista = Math.max(vista, agora.meio - comum);
    }
    expect(maisAlta).toBeGreaterThan(5.5);
    // No alto ela volta ao meio da tela: a vista fica a menos de 1 m dela.
    expect(vista).toBeGreaterThan(maisAlta - 1);
    expect(corpo.voando()).toBe(false);
    expect(Math.abs(antes.chao - plano)).toBeLessThan(0.01);
  });

  it.each([0, 0.3, 0.7, 0.9, 1.1, 1.3, 1.5, 2, 3, 4].flatMap((b) => [[b, 0.35], [b, 0.8]]))('pousando na laje da montanha e decolando dela, a garça não salta nem afunda (a beira a %f m do fim, laje de %f m)', (beira, alta) => {
    const { criatura, janela, lugar, nascer, quadro, quadros } = montar(), corpo = nascer(), plano = janela.mundo.alturaEm(corpo.pos), fim = 40 - 16, LAJE = {} as Laje;
    lugar.chao = () => plano;
    criatura.aquecer();
    virar(criatura, 'GARÇA');
    quadros(60);
    criatura.comandos.seguir(rota(16));
    lugar.topoEm = (_x, z) => ((z - janela.origem.y) < fim + beira + 0.01 ? plano + alta : -Infinity);
    let y = NaN, pousou = false, deNovo = 0;
    for (let k = 0; k < 1000; k++) {
      // Pousada nela, torna a voar, de volta para fora.
      if (k === 600) criatura.comandos.seguir(rota(14).map((p) => v2(p.x, corpo.pos.y + 40 * PX - p.y)));
      // A simulação não a conhece: só o desenho.
      const nela = corpo.pos.y / PX < fim + beira + 0.01;
      Object.assign(lugar, nela ? { laje: LAJE } : { laje: null });
      lugar.chao = () => (nela ? plano + alta : plano);
      const voava = corpo.voando();
      quadro();
      const ator = criatura.ator(), ali = ator.root.position.y + ator.foot;
      if (k > 600 && corpo.voando()) {
        // Ao sair do chão, longe da beira, ela não desce.
        if (deNovo++ < 6 && beira > 1) expect(ali - y, `k ${k}`).toBeGreaterThan(-0.01);
      }
      if (k === 599) expect(y).toBeGreaterThan(plano + alta - 0.01);
      if (voava || k > 600) {
        if (nela) expect(ali, `k ${k}`).toBeGreaterThan(plano + alta * 0.5);
        expect(Math.abs(ali - y), `k ${k}`).toBeLessThan(0.15);
        pousou ||= !corpo.voando();
      }
      y = ali;
    }
    expect(pousou).toBe(true);
    expect(deNovo).toBeGreaterThan(60);
  });

  it('levada para longe enquanto voa alto, a vista já chega no chão dela', () => {
    const { criatura, janela, lugar, nascer, quadro, quadros } = montar(), corpo = nascer(), plano = janela.mundo.alturaEm(corpo.pos);
    lugar.chao = () => plano;
    criatura.aquecer();
    virar(criatura, 'GARÇA');
    quadros(60);
    const comum = quadro().meio;
    criatura.comandos.seguir(rota(30));
    for (let k = 0; k < 200; k++) { if (k === 10) criatura.comandos.correr(); quadro(); }
    expect(quadro().meio - comum).toBeGreaterThan(3);
    corpo.porEm(v2(60 * PX, 60 * PX));
    expect(Math.abs(quadro().meio - comum)).toBeLessThan(0.05);
  });

  it('o barranco que passa embaixo da garça não a faz pular na tela, em qualquer taxa de quadros', () => {
    const { criatura, janela, lugar, nascer, quadro, quadros } = montar(), corpo = nascer(), { mundo, origem } = janela;
    // O chão desce 4 m de uma vez e torna a subir, para a simulação e para o desenho.
    const alto = (z: number): number => (z < 32 && z > 24 ? 0 : 4);
    mundo.alturaEm = (p) => alto(p.y / PX);
    lugar.chao = (_x, z) => alto(z - origem.y);
    criatura.aquecer();
    virar(criatura, 'GARÇA');
    quadros(60);
    criatura.comandos.seguir(rota(30));
    let y = NaN, fundo = 0, vista = NaN;
    for (let k = 0; k < 600; k++) {
      const dela = quadro(1 / 100), ator = criatura.ator(), ali = ator.root.position.y + ator.foot, acima = ali - dela.chao;
      if (corpo.voando() && corpo.z / PX > 1) {
        expect(Math.abs(ali - y), `k ${k}`).toBeLessThan(0.06);
        expect(Math.abs(dela.meio - vista), `k ${k}`).toBeLessThan(0.1);
        fundo = Math.max(fundo, acima);
      }
      y = ali; vista = dela.meio;
    }
    expect(fundo).toBeGreaterThan(4.5);
  });

  it('quem passa longe como outro animal e volta a ser lobo não deixa pata presa nem marca longe dela', () => {
    const { criatura, lugar, nascer, quadro, quadros } = montar();
    nascer();
    criatura.aquecer();
    lugar.lama = 1;
    criatura.comandos.seguir(rota(30));
    quadros(60);
    virar(criatura, 'ANUAF');
    quadros(90);
    virar(criatura, 'LOBO');
    for (let k = 0; k < 60; k++) {
      const v = quadro();
      for (const p of v.pousos) expect(Math.hypot(p.x - v.x, p.z - v.z)).toBeLessThan(1.2);
    }
  });

  it('quem volta recomeça parado: a bola que saiu no ar não marca a lama, e o lobo que saiu comendo não volta de cabeça baixa', () => {
    const { criatura, lugar, nascer, quadros } = montar(), corpo = nascer();
    criatura.aquecer();
    lugar.lama = 1;
    virar(criatura, 'ANUAF');
    criatura.comandos.pular();
    quadros(12);
    expect(corpo.noAr()).toBe(true);
    virar(criatura, 'LOBO');
    quadros(90);
    const cabeca = (): number => (criatura.ator().root.updateMatrixWorld(true), criatura.ator().root.getObjectByName('Head')!.getWorldPosition(new THREE.Vector3()).y), dePe = cabeca();
    virar(criatura, 'ANUAF');
    expect(quadros(40).flatMap((v) => v.pousos)).toEqual([]);
    virar(criatura, 'LOBO');
    quadros(40);
    expect(criatura.comandos.interagir('comer', { x: corpo.pos.x, y: corpo.pos.y - 0.6 * PX, alto: 0 })).toBe('ok: comer');
    for (let k = 0; k < 120 && (corpo.fazendo()?.quanto ?? 0) < 0.8; k++) quadros(1);
    expect(cabeca()).toBeLessThan(dePe - 0.08);
    virar(criatura, 'ANUAF');
    quadros(90);
    virar(criatura, 'LOBO');
    quadros(1);
    expect(cabeca()).toBeGreaterThan(dePe);
  });

  it('a bola anda por cima de boa parte da neve, e o lobo pisa no chão', () => {
    const { criatura, nascer, quadros } = montar();
    nascer();
    quadros(60);
    const noLobo = criatura.ator().root.position.y + criatura.ator().foot;
    virar(criatura, 'ANUAF');
    quadros(60);
    expect(noLobo).toBeCloseTo(0, 5);
    expect(criatura.ator().root.position.y).toBeCloseTo(0.2 * criatura.medidas().sobre_neve, 2);
  });

  it.each(['ANUAF', 'COBRA'])('%s pula e pousa na altura da neve, sem afundar nela', (nome) => {
    const { criatura, nascer, quadro, quadros } = montar(), corpo = nascer();
    virar(criatura, nome);
    quadros(60);
    const ali = (): number => criatura.ator().root.position.y, parado = ali();
    criatura.comandos.pular();
    let alto = 0;
    for (let k = 0; k < 90; k++) {
      const antes = corpo.z / PX;
      quadro();
      alto = Math.max(alto, corpo.z / PX);
      // O desenho fica entre o passo de antes e o de agora.
      expect(ali() - Math.min(antes, corpo.z / PX), `k ${k}`).toBeGreaterThan(parado - 0.01);
    }
    expect(alto).toBeGreaterThan(0.3);
  });
});

describe('o passo dela', () => {
  it('o corpo anda igual em qualquer taxa de quadros, e o que sobra do quadro fica para o seguinte', () => {
    const chega = (dt: number, n: number): { pos: Vec2; sobra: number } => {
      const { criatura, nascer, quadros } = montar(), corpo = nascer();
      criatura.comandos.seguir(rota(8));
      quadros(n, dt);
      return { pos: corpo.pos, sobra: criatura.sobra() };
    };
    const a60 = chega(1 / 64, 64), a120 = chega(1 / 128, 128), a20 = chega(1 / 16, 16);
    expect(a60.pos.y).toBeLessThan(40 * PX - PX / 2);
    for (const outro of [a120, a20]) {
      expect(outro.pos).toEqual(a60.pos);
      expect(outro.sobra).toBeCloseTo(a60.sobra, 10);
    }
    expect(a60.sobra).toBeGreaterThan(0);
    expect(a60.sobra).toBeLessThan(1 / 60);
  });

  it('entre dois passos ela aparece entre os dois: anda um pouco em todo quadro', () => {
    const { criatura, nascer, quadros } = montar();
    nascer();
    criatura.comandos.seguir(rota(12));
    quadros(120);
    const andou = quadros(24, 1 / 240).map((d) => -d.andou!.z);
    expect(Math.min(...andou)).toBeGreaterThan(0.5 * Math.max(...andou));
  });

  it('o que ela fez sai uma vez só, com os tiros em metros de mundo', () => {
    const { criatura, janela, nascer, quadros } = montar(), corpo = nascer();
    criatura.comandos.seguir(rota(12));
    quadros(20);
    expect(criatura.comandos.atirar(v2(43 * PX, 40 * PX))).toMatch(/^ok/);
    const bateu: { x: number; z: number }[] = [], ouviu: string[] = [];
    for (let k = 0; k < 240; k++) {
      quadros(1);
      const f = criatura.fatos();
      expect(f.corpo).toBe(corpo);
      bateu.push(...f.impactos);
      ouviu.push(...f.eventos);
    }
    expect(ouviu.length).toBeGreaterThan(0);
    expect(bateu).toHaveLength(1);
    expect(bateu[0].x).toBeCloseTo(janela.origem.x + 43, 0);
    expect(Math.abs(bateu[0].z - (janela.origem.y + 40))).toBeLessThan(3);
  });

  it('a cratera do segundo toque sai uma vez, em metros de mundo', () => {
    const { criatura, janela, nascer, quadros } = montar(), corpo = nascer();
    corpo.cargaTiroS = 0;
    criatura.comandos.atirar(v2(43 * PX, 40 * PX));
    quadros(60);
    expect(criatura.fatos().crateras).toEqual([]);
    criatura.comandos.segundoToque();
    const [{ x, z }, ...mais] = criatura.fatos().crateras;
    expect(mais).toEqual([]);
    expect([x, z]).toEqual([expect.closeTo(janela.origem.x + 43, 0), expect.closeTo(janela.origem.y + 40, 0)]);
    expect(criatura.fatos().crateras).toEqual([]);
  });

  it('antes de ela nascer, quem pede ouve que não há corpo, e quem a lê erra', () => {
    const { criatura } = montar();
    expect(criatura.comandos.pular()).toBe('recusado: sem corpo');
    expect(() => criatura.corpo).toThrow('jogo.criatura');
    expect(criatura.correSobreAgua()).toBe(false);
    expect(criatura.nado()).toBe(nadoDe(1));
    expect(() => criatura.rebase(1, 1)).not.toThrow();
  });

  it('o passo e os comandos usam o mundo, os alvos e o rumo dela de agora', () => {
    const { criatura, jogo, janela, lugar, nascer, quadros } = montar(), corpo = nascer(), passo = vi.spyOn(corpo, 'passo'), comandar = vi.spyOn(corpo, 'comandar');
    quadros(2);
    expect(passo.mock.lastCall!.slice(1)).toEqual([janela.mundo, jogo.alvos]);
    const mundo = Mundo.criar({ celula_px: PX, celulas: Array.from({ length: LADO }, () => ','.repeat(LADO)) }, terrenosJson as unknown as Terrenos), alvos: never[] = [];
    Object.assign(janela, { mundo });
    Object.assign(jogo, { alvos });
    quadros(2);
    expect(passo.mock.lastCall![1]).toBe(mundo);
    expect(passo.mock.lastCall![2]).toBe(alvos);
    criatura.comandos.seguir(rota(4));
    expect(comandar.mock.lastCall![1]).toBe(mundo);
    expect(comandar.mock.lastCall![2]).toBe(alvos);
    const fator = vi.fn(() => lugar.neve);
    janela.superficie.fatorVelocidade = fator;
    corpo.terreno!.fatorVelocidade(0, 0);
    expect(fator).toHaveBeenCalledWith(janela.origem.x, janela.origem.y, corpo.olhar);
  });

});

describe('o que atrasa o passo dela', () => {
  const fator = (m: ReturnType<typeof montar>): number => m.criatura.corpo.terreno!.fatorVelocidade(40 * PX, 40 * PX);

  it('a encosta que escorre, a superfície e a água se multiplicam, lidas de agora', () => {
    const m = montar();
    m.nascer();
    expect(fator(m)).toBe(1);
    Object.assign(m.lugar, { passo: 0.5, neve: 0.8 });
    expect(fator(m)).toBeCloseTo(0.4, 10);
    m.lugar.fundura = 0.3;
    expect(fatorVau(0.3, 1)).toBeLessThan(1);
    expect(fator(m)).toBeCloseTo(0.4 * fatorVau(0.3, 1), 10);
    m.criatura.corpo.porte = 0.5;
    expect(fator(m)).toBeCloseTo(0.4 * fatorVau(0.3, 0.5), 10);
  });

  it('a cobra nada mais depressa do que anda, e do que qualquer outro nada; na lama e na neve ela segue a regra de todos', () => {
    const m = montar(), nadando = (animal: Animal, correndo = false): number => {
      m.nascer();
      const c = m.criatura.corpo;
      c.vestir(animal);
      if (correndo) vi.spyOn(c, 'correndo').mockReturnValue(true);
      return Math.min(fator(m), Math.max(1, medidasDe(animal).nado ?? 1)) * c.velocidade;
    };
    m.lugar.fundura = 2;
    const cobra = nadando('cobra'), ela = m.criatura.corpo;
    expect(ela._fatorTerreno()).toBeGreaterThan(1.3);
    expect(cobra).toBeGreaterThan(ela.velocidade * 1.3);
    for (const a of ANIMAIS) if (a !== 'cobra') expect(cobra, a).toBeGreaterThan(2 * nadando(a));
    expect(nadando('cobra', true)).toBeGreaterThan(1.3 * nadando('lobo', true));
    m.lugar.fundura = 0;
    expect(nadando('cobra')).toBe(nadando('lobo'));
    m.lugar.neve = 0.5;
    expect(nadando('cobra')).toBe(nadando('lobo'));
  });

  it('correndo, a água não a atrasa, e ela pisa na lâmina; andando, ou ao soltar a corrida, atrasa', () => {
    const m = montar();
    m.nascer();
    Object.assign(m.lugar, { fundura: 0.3, lamina: 0.7 });
    m.criatura.comandos.seguir(rota(20));
    m.quadros(10);
    expect(m.criatura.correSobreAgua()).toBe(false);
    expect(fator(m)).toBeLessThan(1);
    expect(m.quadro().chao).toBe(0);
    m.criatura.comandos.correr();
    m.quadros(60);
    expect(m.criatura.correSobreAgua()).toBe(true);
    expect(fator(m)).toBe(1);
    expect(m.quadro().chao).toBeCloseTo(0.7, 3);
    // Na ponte que passa por cima da lâmina, é a ponte que a leva.
    Object.assign(m.lugar, { chao: () => 1, ponte: 1 });
    m.quadros(40);
    expect(m.quadro().chao).toBeCloseTo(1, 3);
    Object.assign(m.lugar, { chao: () => 0, ponte: null });
    m.quadros(40);
    // Na lâmina ela fica a prumo, mesmo com o fundo íngreme.
    m.lugar.semApoio = (_x, z) => -0.4 * z;
    m.quadros(40);
    expect(Math.abs(m.wolf.root.rotation.x)).toBeLessThan(1e-3);
    m.criatura.comandos.pararDeCorrer();
    expect(m.criatura.correSobreAgua()).toBe(false);
    expect(fator(m)).toBeLessThan(1);
  });

  it('a superfície é lida em metros de mundo, na janela de agora', () => {
    const m = montar(), lidos: number[][] = [];
    m.nascer();
    m.janela.superficie = { ...m.janela.superficie, fatorVelocidade: ((x: number, z: number) => (lidos.push([x, z]), 1)) as never };
    m.criatura.corpo.terreno!.fatorVelocidade(3 * PX, 5 * PX);
    m.janela.origem = { x: 0, y: 8 };
    m.criatura.corpo.terreno!.fatorVelocidade(3 * PX, 5 * PX);
    expect(lidos).toEqual([[163, -315], [3, 13]]);
  });
});

describe('onde ela aparece', () => {
  it('a vista diz de quem é, onde e quanto andou, e só o que ela andou conta na distância', () => {
    const { criatura, janela, nascer, quadro, quadros, metros } = montar(), corpo = nascer();
    // O primeiro quadro a acha longe do zero: apareceu, não andou.
    expect(quadro().andou).toBeNull();
    expect(metros()).toBe(0);
    criatura.comandos.seguir(rota(6));
    const vistas = quadros(150), fim = vistas.at(-1)!;
    expect(fim.corpo).toBe(corpo);
    expect(fim.x).toBeCloseTo(janela.origem.x + fim.ponto.x / PX, 10);
    expect(fim.z).toBeCloseTo(janela.origem.y + fim.ponto.y / PX, 10);
    expect(fim.meio - fim.chao).toBeCloseTo(0.55, 10);
    const andado = vistas.reduce((s, d) => s + Math.hypot(d.andou!.x, d.andou!.z), 0);
    expect(andado).toBeGreaterThan(1);
    expect(metros()).toBeCloseTo(andado, 8);
    corpo.porEm(v2(10 * PX, 10 * PX));
    expect(quadro().andou).toBeNull();
    expect(metros()).toBeCloseTo(andado, 8);
    expect(quadro().andou).toEqual({ x: 0, z: 0 });
  });

  it('a janela troca no meio da corrida e ela não dá pulo: anda, no mundo, o mesmo que sem a troca', () => {
    const corre = (troca: boolean): { vistas: VistaDela[]; ritmos: number[]; antes: Vec2; desde: Vec2 } => {
      const { criatura, janela, marchas, nascer, quadros } = montar(), corpo = nascer();
      criatura.comandos.seguir(rota(12));
      quadros(60);
      const desde = { ...corpo.pos };
      if (troca) {
        criatura.rebase(8, -4);
        janela.origem = { x: janela.origem.x + 8, y: janela.origem.y - 4 };
      }
      const antes = { x: janela.origem.x + criatura.antes.x / PX, y: janela.origem.y + criatura.antes.y / PX };
      return { vistas: quadros(30), ritmos: marchas.slice(-30), antes, desde: { x: 160 + desde.x / PX, y: -320 + desde.y / PX } };
    };
    const a = corre(false), b = corre(true);
    expect(b.antes.x).toBeCloseTo(b.desde.x, 8);
    expect(b.antes.y).toBeCloseTo(b.desde.y, 8);
    b.vistas.forEach((v, k) => {
      expect(v.z).toBeCloseTo(a.vistas[k].z, 8);
      expect(v.andou!.z).toBeCloseTo(a.vistas[k].andou!.z, 8);
      expect(b.ritmos[k]).toBeCloseTo(a.ritmos[k], 8);
    });
  });

  it('esperando a janela de lá, onde ela estava passa a ser onde ela está', () => {
    const { criatura, nascer, quadros } = montar(), corpo = nascer();
    quadros(2);
    expect(criatura.antes).toEqual(corpo.pos);
    corpo.porEm(v2(400 * PX, 12 * PX));
    expect(criatura.antes).toEqual({ x: 40 * PX, y: 40 * PX });
    criatura.chegou();
    expect(criatura.antes).toEqual({ x: 400 * PX, y: 12 * PX });
  });

  it('o modelo fica no ponto, virado para onde ela olha, e o pé no chão', () => {
    const { lugar, wolf, nascer, quadro } = montar(), corpo = nascer();
    lugar.chao = () => 3;
    corpo.olhar = v2(1, 0);
    const d = quadro();
    expect(d.chao).toBe(3);
    expect(wolf.root.position.toArray()).toEqual([d.x, 3 - wolf.foot, d.z]);
    expect(Math.sin(wolf.root.rotation.y)).toBeCloseTo(Math.sin(Math.PI / 2), 10);
    expect(Math.cos(wolf.root.rotation.y)).toBeCloseTo(0, 10);
  });

  it.each([1, -1])('correndo na curva, ele se deita para dentro dela (lado %i)', (lado) => {
    const { criatura, wolf, nascer, quadro } = montar(), corpo = nascer(), raio = 3 * PX;
    // do norte, um círculo para a direita (1) ou a esquerda (−1)
    criatura.comandos.seguir(Array.from({ length: 60 }, (_, k) => v2((40 * PX) + lado * raio * (1 - Math.cos(k * 0.08)), 40 * PX - raio * Math.sin(k * 0.08))));
    let deita = 0, n = 0;
    for (let k = 0; k < 90; k++) {
      if (!corpo.correndo()) criatura.comandos.correr();
      quadro();
      const cima = new THREE.Vector3(0, 1, 0).applyQuaternion(wolf.root.quaternion);
      if (k > 45 && corpo.emRota()) { deita += lado * (cima.x * -corpo.olhar.y + cima.z * corpo.olhar.x); n++; }
    }
    expect(n).toBeGreaterThan(20);
    expect(deita / n).toBeGreaterThan(0.03);
  });

  it('na encosta ela se deita; na ponte e na lâmina fica a prumo; na laje segue o topo dela', () => {
    const { lugar, wolf, nascer, quadros } = montar();
    nascer();
    const subida = (_x: number, z: number): number => -0.4 * z;
    const tombo = (): number => { quadros(60); return Math.abs(wolf.root.rotation.x); };
    lugar.chao = subida;
    expect(tombo()).toBeGreaterThan(0.2);
    lugar.ponte = 1;
    expect(tombo()).toBeLessThan(1e-3);
    lugar.ponte = null;
    expect(tombo()).toBeGreaterThan(0.2);
    // Em cima da laje o plano é o dela, e a encosta embaixo não a deita.
    Object.assign(lugar, { laje: {} as Laje, topo: 200, chao: () => 200, semApoio: subida });
    expect(tombo()).toBeLessThan(1e-3);
    // Laje que cobre o ponto, mas não é nela que ela pisa.
    Object.assign(lugar, { chao: subida, topo: 300 });
    expect(tombo()).toBeGreaterThan(0.2);
  });

  it('no pulo o corpo sobe do chão, e na encosta fica à altura do plano das patas', () => {
    const { lugar, wolf, nascer, quadro } = montar(), corpo = nascer(), sobre = (d: VistaDela): number => wolf.root.position.y + wolf.foot - d.chao;
    vi.spyOn(corpo, 'vista').mockReturnValue({ x: 40 * PX, y: 40 * PX, z: 2 * PX });
    expect(sobre(quadro())).toBeCloseTo(2, 10);
    vi.spyOn(corpo, 'vista').mockReturnValue({ x: 40 * PX, y: 40 * PX, z: 0 });
    // Uma crista sob o corpo: as patas ficam abaixo do meio dele.
    lugar.chao = (_x, z) => -0.6 * Math.abs(z + 280);
    corpo.pos = v2(40 * PX, 41 * PX);
    const certa = new InclinacaoDoCorpo();
    let d = quadro();
    certa.quadro(QUADRO, () => 0, 200, -280, 0, -1, 1, 0);
    certa.quadro(QUADRO, lugar.chao as never, 200, -280, 0, -1, 1, 0);
    for (let k = 0; k < 40; k++) {
      d = quadro();
      certa.quadro(QUADRO, lugar.chao as never, 200, -280, 0, -1, 1, 0);
    }
    expect(certa.sobe).toBeLessThan(-0.02);
    expect(sobre(d)).toBeCloseTo(certa.sobe, 10);
  });

  it('passar por baixo de uma laje não é trocar de apoio: o chão manda, na hora', () => {
    const { lugar, nascer, quadro, quadros } = montar();
    nascer();
    quadros(3);
    Object.assign(lugar, { laje: {} as Laje, topo: 9, chao: () => 0.3 });
    expect(quadro().chao).toBeCloseTo(0.3, 10);
    // Subir nela é.
    Object.assign(lugar, { chao: () => 9 });
    expect(quadro().chao).toBeLessThan(3);
  });

  it('trocar de apoio não dá salto na altura; no mesmo apoio, o degrau é na hora', () => {
    const { lugar, nascer, quadro, quadros } = montar();
    nascer();
    quadros(3);
    Object.assign(lugar, { ponte: 0.5, chao: () => 0.5 });
    const sobe = quadros(40).map((d) => d.chao);
    expect(sobe[0]).toBeLessThan(0.15);
    expect(sobe.at(-1)).toBeCloseTo(0.5, 2);
    lugar.chao = () => 0.9;
    expect(quadro().chao).toBeCloseTo(0.9, 2);
  });

  it('no salto entre pedras a altura vai de um apoio ao outro, e na queda d\'água acelera da borda ao poço', () => {
    const { lugar, nascer, quadro } = montar(), corpo = nascer();
    // O chão desce para o norte: 1 m de altura a cada metro andado.
    lugar.chao = (_x, z) => z + 285;
    const voo = { de: v2(40 * PX, 40 * PX), ate: v2(40 * PX, 36 * PX), u: 0.5 };
    const alto = (): number => { vi.spyOn(corpo, 'vista').mockReturnValue({ x: 40 * PX, y: 30 * PX, z: 0 }); return quadro(0).chao; };
    corpo.saltoDePedra = () => voo;
    expect(alto()).toBeCloseTo(3, 6);
    corpo.saltoDePedra = () => null;
    corpo.mergulho = () => voo;
    expect(alto()).toBeCloseTo(4, 6);
    // Nunca por dentro da pedra de baixo.
    lugar.chao = (_x, z) => (z === -290 ? 4.8 : z + 285);
    expect(alto()).toBeCloseTo(4.8, 6);
  });

  it('no salto entre pedras e na queda d\'água ela fica a prumo, por mais íngreme que seja embaixo', () => {
    const { lugar, wolf, nascer, quadros } = montar(), corpo = nascer();
    lugar.chao = (_x, z) => -0.4 * z;
    quadros(60);
    expect(Math.abs(wolf.root.rotation.x)).toBeGreaterThan(0.2);
    const voo = { de: v2(40 * PX, 40 * PX), ate: v2(40 * PX, 36 * PX), u: 0.5 };
    corpo.saltoDePedra = () => voo;
    quadros(60);
    expect(Math.abs(wolf.root.rotation.x)).toBeLessThan(1e-3);
    corpo.saltoDePedra = () => null;
    quadros(60);
    corpo.mergulho = () => voo;
    quadros(60);
    expect(Math.abs(wolf.root.rotation.x)).toBeLessThan(1e-3);
  });
});

describe('o que ela pergunta ao chão', () => {
  /** Tudo o que o quadro perguntou, por pergunta. */
  function ouvir(m: ReturnType<typeof montar>): Record<string, number[][]> {
    const feitas: Record<string, number[][]> = {}, { chao } = m.jogo, alvo = { ...chao, ...chao.lajes } as unknown as Record<string, (...a: number[]) => unknown>;
    for (const nome of ['doCorpo', 'doCorpoSemApoio', 'funduraSentida', 'lamina', 'apoioAlto', 'topo', 'sob']) {
      const o = alvo[nome], dono = (nome === 'topo' || nome === 'sob' ? chao.lajes : chao) as unknown as Record<string, unknown>;
      dono[nome] = (...a: number[]) => ((feitas[nome] ??= []).push(a), o(...a));
    }
    return feitas;
  }

  it('é no ponto em que ela aparece, e com a fundura em que o porte dela perde o pé', () => {
    const m = montar(), corpo = m.nascer();
    corpo.pos = v2(30 * PX, 50 * PX);
    corpo.porte = 0.5;
    vi.spyOn(corpo, 'correndo').mockReturnValue(true);
    vi.spyOn(corpo, 'emDeslocamento').mockReturnValue(true);
    Object.assign(m.lugar, { laje: {} as Laje, topo: 0 });
    m.quadros(2);
    const feitas = ouvir(m), { x, z } = m.quadro();
    expect([x, z]).toEqual([190, -270]);
    for (const nome of ['doCorpo', 'funduraSentida', 'lamina', 'apoioAlto', 'sob']) expect(feitas[nome][0].slice(0, 2), nome).toEqual([x, z]);
    expect(feitas.lamina[0][2]).toBe(true);
    // O plano das patas: em volta dela, menos o meio.
    for (const nome of ['topo', 'doCorpoSemApoio']) {
      const perto = feitas[nome].map(([a, b]) => Math.hypot(a - x, b - z));
      expect(Math.max(...perto), nome).toBeLessThan(0.6);
      expect(new Set(feitas[nome].map(([a, b]) => `${a} ${b}`)).size, nome).toBeGreaterThanOrEqual(5);
    }
    for (const nome of ['doCorpo', 'doCorpoSemApoio']) for (const a of feitas[nome]) expect(a[2], nome).toBe(nadoDe(0.5));
  });

  it('a pata presa segue o chão da encosta, medido no porte dela e nivelado no alto do pulo', () => {
    const recebeu = (porte: number, pulo: number): number[] => {
      const m = montar(), corpo = m.nascer(), p = m.wolf.patas!, certa = new InclinacaoDoCorpo();
      let veio: number[] = [];
      m.wolf.patas = { ...p, fixar: (d, chao) => { veio = [chao!.x, chao!.z, chao!.acima, chao!.afasta]; p.fixar(d, chao); } };
      corpo.porte = porte;
      corpo.z = pulo * PX;
      const crista = (x: number, z: number): number => -0.6 * Math.abs(z + 280) + 0.3 * x;
      m.lugar.chao = crista;
      vi.spyOn(corpo, 'vista').mockReturnValue({ x: 40 * PX, y: 40.1 * PX, z: pulo * PX });
      for (let k = 0; k < 20; k++) {
        m.criatura.vista({ real: QUADRO, dt: QUADRO, tempo: 0, calendario: 0, agora: 0 });
        certa.quadro(QUADRO, crista, 200, -320 + 40.1, 0, -1, porte, pulo);
      }
      const { rotation } = m.wolf.root;
      expect([rotation.x, rotation.z]).toEqual([expect.closeTo(-certa.frente, 9), expect.closeTo(-certa.lado, 9)]);
      expect(rotation.order).toBe('YXZ');
      [certa.chao.x, certa.chao.z, certa.chao.acima, certa.chao.afasta!].forEach((v, k) => expect(veio[k]).toBeCloseTo(v, 9));
      return veio;
    };
    const inteira = recebeu(1, 0);
    expect(Math.abs(inteira[0])).toBeGreaterThan(0.1);
    expect(recebeu(0.5, 0)).not.toEqual(inteira);
    expect(Math.abs(recebeu(1, 0.1)[0])).toBeLessThan(Math.abs(inteira[0]));
  });
});

describe('o clipe e as patas dela', () => {
  it('o clipe é o do que ela faz: parada, no trote, ao passo, no pulo e no golpe', () => {
    const { criatura, clipes, nascer, quadros } = montar(), corpo = nascer();
    quadros(1);
    expect(clipes.at(-1)).toBe('Idle');
    criatura.comandos.seguir(rota(20));
    quadros(30);
    expect(clipes.at(-1)).toBe('Gallop');
    const trote = vi.spyOn(corpo, 'trotando').mockReturnValue(false);
    quadros(1);
    expect(clipes.at(-1)).toBe('Walk');
    trote.mockRestore();
    criatura.comandos.pular();
    quadros(4);
    expect(clipes.at(-1)).toBe('Gallop_Jump');
    corpo.ataque = {} as never;
    criatura.vista({ real: 0, dt: 0, tempo: 0, calendario: 0, agora: 0 });
    expect(clipes.at(-1)).toBe('Attack');
  });

  it('o ritmo do clipe é o da velocidade que se vê, seja qual for a causa; parada, o normal', () => {
    const { criatura, lugar, marchas, nascer, quadros } = montar();
    nascer();
    quadros(1);
    expect(marchas.at(-1)).toBe(1);
    criatura.comandos.seguir(rota(30));
    const ritmo = (): { medido: number; certo: number } => {
      const d = quadros(90).at(-1)!;
      return { medido: marchas.at(-1)!, certo: ritmoDoLobo('Gallop', Math.hypot(d.andou!.x, d.andou!.z) / QUADRO) };
    };
    const solta = ritmo();
    expect(solta.medido).toBeCloseTo(solta.certo, 2);
    lugar.passo = 0.5;
    // A freada não dá salto no ritmo.
    quadros(2);
    expect(marchas.at(-1)).toBeGreaterThan(0.75 * solta.medido);
    const presa = ritmo();
    expect(presa.medido).toBeCloseTo(presa.certo, 2);
    expect(presa.medido).toBeLessThan(0.7 * solta.medido);
  });

  it('recuando para pôr a boca na fruta, o clipe de andar roda ao contrário; indo até ela, para a frente', () => {
    for (const [d, sinal] of [[0.1, -1], [1.3, 1]]) {
      const { criatura, marchas, nascer, quadros } = montar(), corpo = nascer(), { pos, olhar } = corpo;
      quadros(1);
      const de = marchas.length;
      criatura.comandos.interagir('comer', { x: pos.x + olhar.x * d * PX, y: pos.y + olhar.y * d * PX, alto: 0.3 });
      quadros(8);
      expect(corpo.fazendo()?.quanto).toBe(0);
      expect(marchas.slice(de + 2).map(Math.sign), `${d}`).toEqual(marchas.slice(de + 2).map(() => sinal));
    }
  });

  it('a velocidade medida chega a 63 % em 0,12 s', () => {
    const { criatura, marchas, nascer } = montar(), corpo = nascer(), q: Quadro = { real: 0.12, dt: 0.12, tempo: 0, calendario: 0, agora: 0 };
    let y = 40 * PX;
    vi.spyOn(corpo, 'vista').mockImplementation(() => ({ x: 40 * PX, y, z: 0 }));
    vi.spyOn(corpo, 'emDeslocamento').mockReturnValue(true);
    vi.spyOn(corpo, 'trotando').mockReturnValue(true);
    criatura.vista({ ...q, dt: 0 });
    y -= 3 * 0.12 * PX;
    criatura.vista(q);
    expect(marchas.at(-1)).toBeCloseTo(ritmoDoLobo('Gallop', 3 * (1 - Math.exp(-1))), 6);
  });

  it('até 5 m num quadro ela andou; mais que isso, apareceu', () => {
    const { criatura, nascer, metros } = montar(), corpo = nascer(), q: Quadro = { real: 0, dt: 0, tempo: 0, calendario: 0, agora: 0 };
    let x = 0;
    vi.spyOn(corpo, 'vista').mockImplementation(() => ({ x: x * PX, y: 0, z: 0 }));
    criatura.vista(q);
    x += 4.9;
    expect(criatura.vista(q).andou!.x).toBeCloseTo(4.9, 9);
    x += 5.1;
    expect(criatura.vista(q).andou).toBeNull();
    expect(metros()).toBeCloseTo(4.9, 9);
  });

  it('a marca aponta para onde ela olha, com e sem esqueleto', () => {
    for (const comPatas of [true, false]) {
      const { criatura, wolf, nascer, quadros } = montar(), corpo = nascer();
      if (!comPatas) wolf.patas = null;
      criatura.comandos.seguir(rota(12));
      quadros(40);
      const pousos = quadros(120).flatMap((d) => d.pousos), rumo = Math.atan2(corpo.olhar.y, corpo.olhar.x);
      expect(pousos.length).toBeGreaterThan(4);
      for (const p of pousos) expect(Math.abs(p.rumo - rumo)).toBeLessThan(0.6);
    }
  });

  it('na encosta o clipe corre mais: o corpo anda também na altura', () => {
    const ritmo = (rampa: number): number => {
      const { criatura, lugar, marchas, nascer, quadros } = montar();
      nascer();
      lugar.chao = (_x, z) => -rampa * z;
      criatura.comandos.seguir(rota(30));
      quadros(120);
      return marchas.at(-1)!;
    };
    expect(ritmo(0.5) / ritmo(0)).toBeCloseTo(Math.hypot(1, 0.5), 2);
  });

  it('um quadro sem tempo não estraga o ritmo dos seguintes', () => {
    const { criatura, marchas, nascer, quadro, quadros } = montar();
    nascer();
    quadro(0);
    criatura.comandos.seguir(rota(12));
    quadros(60);
    expect(marchas.at(-1)).toBeGreaterThan(0.5);
  });

  it('cada pata que pousa sai na vista daquele quadro, e só nele', () => {
    const { criatura, nascer, quadros } = montar();
    nascer();
    criatura.comandos.seguir(rota(12));
    const por = quadros(240).map((d) => d.pousos.map((p) => p.pata));
    const n = [0, 1, 2, 3].map((i) => por.flat().filter((p) => p === i).length);
    expect(Math.min(...n)).toBeGreaterThan(2);
    expect(Math.max(...n) - Math.min(...n)).toBeLessThanOrEqual(1);
    expect(por.filter((p) => p.length > 0).length).toBeLessThan(120);
  });

  it('as patas se soltam antes do clipe andar, e só depois dele se leem e se prendem', () => {
    const { wolf, nascer, quadro } = montar(), ordem: string[] = [];
    nascer();
    const p = wolf.patas!, anda = wolf.mixer.update.bind(wolf.mixer);
    wolf.patas = { ...p, soltar: () => (ordem.push('soltar'), p.soltar()), ler: (a) => (ordem.push('ler'), p.ler(a)), fixar: (...a) => (ordem.push('fixar'), p.fixar(...a)) };
    wolf.mixer.update = (dt) => (ordem.push('clipe'), anda(dt));
    quadro();
    expect(ordem.slice(0, 4)).toEqual(['soltar', 'clipe', 'ler', 'fixar']);
  });

  it('na troca de porte o toque é o do leitor novo, e é nele que a pata fica presa', () => {
    const { criatura, wolf, nascer, quadros } = montar();
    nascer();
    criatura.comandos.seguir(rota(20));
    quadros(30);
    const velho = wolf.patas!, prendeu: string[] = [];
    const espiar = (p: NonNullable<WolfActor['patas']>, nome: string) => ({ ...p, fixar: (...a: Parameters<typeof p.fixar>) => (prendeu.push(nome), p.fixar(...a)) });
    wolf.patas = espiar(velho, 'velho');
    quadros(1);
    wolf.root.scale.multiplyScalar(0.5);
    wolf.foot *= 0.5;
    wolf.patas = espiar({ ...criarLeitorPatas(wolf.root, wolf.foot)!, apoio: velho.apoio.map((h) => h * 0.5) as never }, 'novo');
    const pousos = quadros(150).flatMap((d) => d.pousos);
    expect(new Set(prendeu)).toEqual(new Set(['velho', 'novo']));
    expect(prendeu.filter((p) => p === 'velho')).toHaveLength(1);
    expect(new Set(pousos.map((p) => p.pata)).size).toBe(4);
    // No corpo que encolhe os pousos não acusam o apoio velho: confere-se o toque usado.
    const usado = toqueDoLeitor(wolf.patas).cfg.apoio, amostrar = vi.spyOn(toqueDoLeitor(wolf.patas), 'amostrar');
    quadros(3);
    expect(usado).toEqual(wolf.patas.apoio);
    expect(amostrar).toHaveBeenCalledTimes(3);
  });

  it('o pouso sai onde a pata ficou à vista, depois de presa', () => {
    const { criatura, lugar, wolf, nascer, quadro } = montar();
    nascer();
    lugar.chao = (_x, z) => -0.5 * z;
    criatura.comandos.seguir(rota(12));
    let vistos = 0;
    for (let k = 0; k < 120; k++) {
      const { pousos } = quadro(), agora = wolf.patas!.ler();
      for (const p of pousos) {
        expect([p.x, p.z]).toEqual([agora[p.pata].x, agora[p.pata].z]);
        vistos++;
      }
    }
    expect(vistos).toBeGreaterThan(8);
  });

  it.each([false, true])('o bisão pousa onde o pé dele se desenha, contado o atraso do desenho; correndo: %s', (correndo) => {
    const { criatura, nascer, quadro } = montar(), corpo = nascer(), longe: number[] = [];
    criatura.escolher('bisao');
    criatura.comandos.seguir(rota(30));
    if (correndo) criatura.comandos.correr();
    for (let k = 0; k < 400; k++) {
      const { pousos, ponto } = quadro(), ator = criatura.ator(), pes = [0, 1, 2, 3].map(() => new THREE.Vector3());
      ator.root.updateMatrixWorld(true);
      ator.pes(pes);
      // (parando, as quatro se assentam de uma vez, fora da passada)
      if (pousos.length <= 2) for (const { x, z } of pousos) longe.push(Math.min(...pes.map((p) => Math.hypot(p.x - x - (ponto.x - corpo.pos.x) / PX, p.z - z - (ponto.y - corpo.pos.y) / PX))));
    }
    expect(longe.length).toBeGreaterThan(20);
    expect(Math.max(...longe)).toBeLessThan(0.05);
  });

  it('sem esqueleto as patas são as da marcha, no trote e ao passo', () => {
    const { criatura, wolf, nascer, quadros } = montar(), corpo = nascer();
    wolf.patas = null;
    criatura.comandos.seguir(rota(30));
    quadros(60);
    /** Pousos por metro. */
    const porMetro = (): number => {
      const vistas = quadros(120), pousos = vistas.flatMap((d) => d.pousos);
      expect(new Set(pousos.map((p) => p.pata)).size).toBe(4);
      return pousos.length / vistas.reduce((s, d) => s + Math.hypot(d.andou!.x, d.andou!.z), 0);
    };
    const trote = porMetro();
    vi.spyOn(corpo, 'trotando').mockReturnValue(false);
    // A passada do passo é curta: quatro patas a cada uma.
    expect(trote).toBeCloseTo(4 / MARCHA_LOBO_GALOPE.passada, 0);
    expect(porMetro()).toBeCloseTo(4 / MARCHA_LOBO_PASSO.passada, 0);
  });

  it('no ar e na água funda nenhuma pata toca', () => {
    const { criatura, lugar, nascer, quadros } = montar(), corpo = nascer();
    criatura.comandos.seguir(rota(30));
    quadros(30);
    const noAr = vi.spyOn(corpo, 'noAr').mockReturnValue(true);
    expect(quadros(60).flatMap((d) => d.pousos)).toEqual([]);
    noAr.mockRestore();
    quadros(20);
    lugar.fundura = 2;
    expect(quadros(120).flatMap((d) => d.pousos)).toEqual([]);
    lugar.fundura = 0;
    expect(quadros(120).flatMap((d) => d.pousos).length).toBeGreaterThan(0);
  });

  it('o peito e os pés lidos depois do quadro estão onde o modelo os põe, com ou sem o atalho das matrizes', () => {
    const { criatura, wolf, nascer, quadro, quadros } = montar();
    nascer();
    criatura.comandos.seguir(rota(12));
    quadros(20);
    const peito = wolf.root.getObjectByName('Torso3')!, certo = new THREE.Vector3(), lido = new THREE.Vector3(), ator = criatura.ator();
    const embaixo = (): THREE.Vector3 => peito.getWorldPosition(certo).sub(new THREE.Vector3(0, 0.14, 0));
    // As matrizes já estão em dia: ler não refaz a cadeia de cima.
    const refaz = vi.spyOn(peito, 'getWorldPosition');
    expect(ator.ventre(lido)).toBe(true);
    expect(refaz).not.toHaveBeenCalled();
    expect(lido.distanceTo(embaixo())).toBeLessThan(1e-9);
    const pes = Array.from({ length: 4 }, () => new THREE.Vector3());
    expect(ator.pes(pes)).toBe(true);
    ['FFL', 'FFR', 'FFBL', 'FFBR'].forEach((n, i) => expect(pes[i].distanceTo(wolf.root.getObjectByName(n)!.getWorldPosition(certo))).toBeLessThan(1e-9));
    wolf.patas = null;
    quadro();
    ator.ventre(lido);
    expect(lido.distanceTo(embaixo())).toBeLessThan(1e-9);
  });
});

describe('dois corpos', () => {
  it('cada um guarda o próprio quadro anterior: um parado não muda a marcha do que anda', () => {
    const sozinho = montar(), junto = montar(), outro = montar();
    const corpos = [sozinho, junto, outro].map((m) => m.nascer());
    const views = { sozinho: new CorpoView(), junto: new CorpoView(), outro: new CorpoView() }, atores = new Map([sozinho, junto, outro].map((m) => [m, new AtorLobo(m.wolf)]));
    for (const m of [sozinho, junto]) m.criatura.comandos.seguir(rota(12));
    const ver = (v: CorpoView, m: typeof sozinho, k: number): VistaDela => {
      corpos[k].passo(QUADRO, m.janela.mundo as never, []);
      return v.quadro({ dt: QUADRO, corpo: corpos[k], ator: atores.get(m)!, chao: m.jogo.chao as never, fracao: 0, naLamina: false, folga: () => 1 });
    };
    for (let n = 0; n < 90; n++) {
      const a = ver(views.sozinho, sozinho, 0), b = ver(views.junto, junto, 1), c = ver(views.outro, outro, 2);
      expect(b.andou).toEqual(a.andou);
      expect(b.pousos).toEqual(a.pousos);
      expect(c.corpo).toBe(corpos[2]);
    }
    expect(junto.marchas).toEqual(sozinho.marchas);
    expect(outro.marchas.at(-1)).toBe(1);
  });
});

describe('o que os outros perguntam dela', () => {
  it('o PULO AUTO nasce como o jogador deixou e guarda a escolha', () => {
    const m = montar(), padrao = m.nascer().puloAuto;
    m.criatura.ligarPuloAuto(!padrao);
    expect(m.criatura.corpo.puloAuto).toBe(!padrao);
    expect(localStorage.getItem('galapago-pulo-auto')).toBe(padrao ? '0' : '1');
    expect(m.criatura.nascer(v2(0, 0)).puloAuto).toBe(!padrao);
    m.criatura.ligarPuloAuto(padrao);
    expect(m.criatura.nascer(v2(0, 0)).puloAuto).toBe(padrao);
  });

  it('o comprimento segue a escala de agora, e o nado o porte', () => {
    const { criatura, wolf, nascer } = montar(), corpo = nascer();
    const ator = criatura.ator();
    expect(ator.root).toBe(wolf.root);
    const inteiro = ator.comprimento();
    expect(inteiro).toBeCloseTo(wolf.comprimento!, 8);
    wolf.root.scale.multiplyScalar(0.5);
    expect(ator.comprimento()).toBeCloseTo(inteiro / 2, 8);
    wolf.comprimento = undefined;
    expect(ator.comprimento()).toBe(0);
    corpo.porte = 0.5;
    expect(criatura.nado()).toBeCloseTo(nadoDe(1) / 2, 10);
  });

  it('onde ela nasce é só dela: mexer no ponto dado não a move', () => {
    const { criatura } = montar(), onde = v2(5, 6);
    criatura.nascer(onde);
    onde.x = 99;
    expect(criatura.corpo.pos).toEqual({ x: 5, y: 6 });
  });
});

describe('as pegadas', () => {
  it('a pata marca a lama e não o chão seco; o desenho recebe as marcas em volta dela', () => {
    const { criatura, pegadas, janela, lugar, renderer, nascer, quadros } = montar(), corpo = nascer();
    pegadas.aquecer();
    criatura.comandos.seguir(rota(20));
    quadros(120);
    expect(noChao()).toHaveLength(0);
    lugar.lama = 1;
    quadros(120);
    expect(noChao().length).toBeGreaterThan(4);
    const [r, , , x, z, dt] = desenhos[0].atualizar.mock.lastCall!;
    expect([r, dt]).toEqual([renderer, QUADRO]);
    expect(x).toBeCloseTo(janela.origem.x + corpo.pos.x / PX, 10);
    expect(z).toBeCloseTo(janela.origem.y + corpo.pos.y / PX, 10);
  });

  it('a marca nova já perde força no quadro em que nasce', () => {
    const { criatura, pegadas, lugar, nascer, quadros } = montar();
    nascer();
    pegadas.aquecer();
    lugar.lama = 1;
    criatura.comandos.seguir(rota(8));
    let n = 0;
    for (let k = 0; k < 90; k++) {
      quadros(1);
      for (const p of noChao().slice(n)) expect(p.forca).toBeLessThan(p.funda);
      n = noChao().length;
    }
    expect(n).toBeGreaterThan(4);
  });

  it('a beira d\'água também é lama: a que a malha do chunk de agora diz', () => {
    const { criatura, jogo, pegadas, nascer, quadros } = montar();
    nascer();
    pegadas.aquecer();
    criatura.comandos.seguir(rota(20));
    // Um chunk raso só de beira, com o corpo no meio.
    const geometria = new THREE.PlaneGeometry(64, 64, 4, 4).rotateX(-Math.PI / 2).translate(200, 0, -280);
    geometria.computeBoundingBox();
    const cheio = (...v: number[]): THREE.BufferAttribute => new THREE.BufferAttribute(Float32Array.from({ length: 25 * v.length }, (_, k) => v[k % v.length]), v.length);
    geometria.setAttribute('beiraAgua', cheio(0.99));
    geometria.setAttribute('margemAgua', cheio(0, 1));
    jogo.cena.conteudoAtual = { chunks: [{ relevo: { mesh: { geometry: geometria } } }] } as never;
    quadros(120);
    expect(noChao().length).toBeGreaterThan(4);
  });

  it('somem com o tempo do calendário, e mais depressa na chuva', () => {
    const sobram = (chuva: number, calendario: number): number => {
      const { criatura, pegadas, lugar, nascer, quadro, quadros } = montar();
      desenhos.length = 0;
      nascer();
      pegadas.aquecer();
      lugar.lama = 1;
      criatura.comandos.seguir(rota(6));
      quadros(120);
      Object.assign(lugar, { chuva, lama: 0 });
      let n = 0;
      while (noChao().length && n < 5000) { quadro(QUADRO, calendario); n++; }
      return n;
    };
    const seca = sobram(0, 60), chuva = sobram(1, 60);
    expect(seca).toBeLessThan(5000);
    expect(chuva).toBeLessThan(0.7 * seca);
    expect(sobram(0, 120)).toBeLessThan(0.7 * seca);
  });

  it('o trecho ensaiado marca a lama sem o corpo sair do lugar, com e sem esqueleto', () => {
    const { clipes, pegadas, lugar, wolf, nascer, quadro } = montar(), corpo = nascer();
    pegadas.aquecer();
    expect(pegadas.ensaiar(200, -280, 206, -280, false)).toBe(0);
    lugar.lama = 1;
    /** Anda 6 m na diagonal a partir de (200, z) e devolve as marcas novas, que têm de estar todas no trecho. */
    let ja = 0;
    function trecho(z: number, galope: boolean): number {
      const marcou = pegadas.ensaiar(200, z, 203.6, z - 4.8, galope);
      quadro();
      const novas = noChao().slice(ja);
      ja = noChao().length;
      expect(novas).toHaveLength(marcou);
      const ao = novas.map((p) => (p.x - 200) * 0.6 - (p.z - z) * 0.8), fora = novas.map((p) => Math.abs((p.x - 200) * 0.8 + (p.z - z) * 0.6));
      expect(Math.max(...fora)).toBeLessThan(0.2);
      expect(Math.min(...ao)).toBeGreaterThan(-0.6);
      expect(Math.min(...ao)).toBeLessThan(0.7);
      expect(Math.max(...ao)).toBeGreaterThan(5.3);
      expect(Math.max(...ao)).toBeLessThan(6.6);
      return marcou;
    }
    const passo = trecho(-280, false);
    expect(clipes).toContain('Walk');
    expect(clipes).not.toContain('Gallop');
    const galope = trecho(-270, true);
    expect(clipes).toContain('Gallop');
    expect(passo / galope).toBeCloseTo(MARCHA_LOBO_GALOPE.passada / MARCHA_LOBO_PASSO.passada, 0);
    wolf.patas = null;
    // Sem esqueleto, quase as mesmas.
    expect(Math.abs(trecho(-260, false) - passo)).toBeLessThan(0.25 * passo);
    expect(Math.abs(trecho(-250, true) - galope)).toBeLessThan(0.35 * galope);
    // De um ponto a ele mesmo também se ensaia.
    expect(() => pegadas.ensaiar(200, -240, 200, -240, false)).not.toThrow();
    expect(corpo.pos).toEqual({ x: 40 * PX, y: 40 * PX });
  });

  it('o desenho nasce no aquecimento, compila uma vez só e se refaz quando o contexto da GPU volta', () => {
    const { pegadas, renderer } = montar();
    const voltar = (): boolean => renderer.domElement.dispatchEvent(new Event('webglcontextrestored'));
    expect(voltar).not.toThrow();
    expect(desenhos).toHaveLength(0);
    pegadas.aquecer();
    pegadas.aquecer();
    expect(desenhos).toHaveLength(1);
    expect(desenhos[0].aquecer).toHaveBeenCalledExactlyOnceWith(renderer);
    voltar();
    expect(desenhos[0].repintar).toHaveBeenCalledTimes(1);
  });
});
