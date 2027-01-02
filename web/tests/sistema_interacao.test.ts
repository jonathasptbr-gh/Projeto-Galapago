import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import gestosJson from '../../dados/gestos.json';
import { atualizarFrutos, comidaAoAlcance, criarCamadasFruto, devolverComidos } from '../src/frutos_view';
import { colisoresDe } from '../src/sim/contato';
import { fenologiaDe, pontosDoFruto } from '../src/sim/frutos';
import { FAZER, INTERAGIR } from '../src/sim/interagir';
import { criarJoystick } from '../src/sim/joystick';
import { v2 } from '../src/sim/vec';
import { criarInteracao } from '../src/sistemas/interacao';
import type { Jogo } from '../src/sistemas/tipos';
import { DT, Mesa } from './apoio/mesa';
import { abrirPagina } from './apoio/pagina';

const COGUMELO = 'boleto', PX = 32, BOCADA_S = FAZER.lobo.comer.dura_s, maca = fenologiaDe('macieira')!, MADURO = maca.maduro + 0.06;
afterEach(() => {
  devolverComidos();
  vi.unstubAllGlobals();
});

/** Ela num chão raso, com uma moita de frutos baixos à direita, em outro lugar do mundo e com o chunk deslocado. */
function montar({ fruta = true, cogumelo = false, longe = false, solo = (_dx: number): number => 0, arvore = false, joystick = false, alta = 0, fundura = (_dx: number): number => 0 } = {}) {
  abrirPagina();
  const m = new Mesa();
  if (joystick) Object.assign(m, { caminho: criarJoystick(m.comandos, gestosJson, Object.assign(m.le, { yaw: () => 0, emPe: () => false })) });
  const origem = { x: 160, y: -320 }, chunk = new THREE.Group(), base = m.corpo.pos.x / PX;
  const pontos: number[] = [];
  const ancoras = Array.from({ length: 16 }, (_, i) => [Math.cos(i * 2.4) * 0.5, alta + 0.5 + (i % 3) * 0.2, Math.sin(i * 2.4) * 0.5]);
  pontosDoFruto({ especie: 'macieira', ancoras, x: 4, z: 6, y: 0, giro: 0, escala: [1, 1, 1] }, () => 0, null, pontos);
  // Um pé baixo à esquerda dela, mais longe que os do alto.
  if (alta && cogumelo) pontosDoFruto({ especie: 'macieira', ancoras: [[0, 0.6, 0]], x: 2.5, z: 6, y: 0, giro: 0, escala: [1, 1, 1] }, () => 0, null, pontos);
  if (longe) pontosDoFruto({ especie: 'macieira', ancoras, x: 6, z: 6, y: 0, giro: 0, escala: [1, 1, 1] }, () => 0, null, pontos);
  if (cogumelo && !alta) pontosDoFruto({ especie: COGUMELO, ancoras: ancoras.map(([x, , z]) => [x, 0.1, z]), x: 4, z: 6, y: 0, giro: 0, escala: [1, 1, 1] }, () => 0, null, pontos);
  chunk.position.set(origem.x + base + 0.9 - 4, 0, origem.y + m.corpo.pos.y / PX - 6);
  if (arvore) { const p = v2(m.corpo.pos.x + 0.65 * PX, m.corpo.pos.y); colisoresDe(m.mundo).definir('flora', [{ tipo: 'arvore', a: p, b: p, raio: 0.35 * PX, altura: 5 }]); }
  const camadas = fruta ? criarCamadasFruto(new Float32Array(pontos), new THREE.MeshBasicMaterial(), new THREE.MeshBasicMaterial()) : [];
  for (const c of camadas) chunk.add(c.malha);
  chunk.updateMatrixWorld(true);
  atualizarFrutos(MADURO);
  const camera = new THREE.OrthographicCamera(-4, 4, 8, -8, 0.1, 100);
  const jogo = {
    criatura: { corpo: m.corpo, comandos: m.comandos, nado: () => 1 }, caminho: { gesto: () => m.caminho }, camera: { rig: { camera } },
    chao: {
      cena: (p: { x: number; y: number }) => ({ x: origem.x + p.x / PX, z: origem.y + p.y / PX }), px: (x: number, z: number) => v2((x - origem.x) * PX, (z - origem.y) * PX),
      funduraSentida: (x: number) => fundura(x - origem.x - m.corpo.pos.x / PX), doCorpo: (x: number) => solo(x - origem.x - m.corpo.pos.x / PX),
    },
  } as unknown as Jogo;
  const interacao = criarInteracao(jogo);
  interacao.tela({ modo: 'natural', largura: 400, altura: 800, toque: true } as never);
  Object.assign(m.le, { mundo: interacao });
  const mirar = (): void => {
    const { x, z } = jogo.chao.cena(m.corpo.pos);
    camera.position.set(x, 20, z);
    camera.lookAt(x, 0, z);
    camera.updateMatrixWorld();
  };
  /** Um quadro do jogo, com o sistema no lugar dele. */
  function quadro(n = 1): void {
    for (let k = 0; k < n; k++) {
      const antes = m.eventos.length;
      m.quadro();
      // O golpe do toque corre até o fim, sem ninguém para pegar.
      m.corpo.golpes.passo(DT, m.corpo.animal, { x: 0, z: 0, rx: 1, rz: 0, adiante: 0.6, alto: 0, parado: true, corre: false, bote: false, pousou: false, boca: { x: 0, z: 0, alto: 0 }, alcanca: () => false }, () => {});
      mirar();
      interacao.passo({ real: DT, dt: DT, tempo: m.ms / 1000, calendario: 0, agora: m.ms }, { corpo: m.corpo, eventos: m.eventos.slice(antes), impactos: [], crateras: [] });
    }
  }
  const rodar = (s: number): void => quadro(Math.ceil(s / DT));
  const perto = () => { const { x, z } = jogo.chao.cena(m.corpo.pos); return comidaAoAlcance(x, 0, z, FAZER.lobo.comer); };
  /** Tudo o que se come em volta, também o que ela não alcança dali. */
  const emVolta = () => { const { x, z } = jogo.chao.cena(m.corpo.pos); return comidaAoAlcance(x, 0, z, { alcance_m: 12, alto_m: 4, baixo_m: 4 }); };
  const comido = (f: { semente: number; x: number }): boolean => !emVolta().some((i) => i.semente === f.semente && Math.abs(i.x - f.x) < 0.01);
  const bocadas = (): number => m.eventos.filter((e) => e === 'fez:comer').length;
  /** Até a `n`-ésima bocada: antes de cada uma ela anda o que falta. */
  const ateComer = (n = 1): void => { for (let k = 0; k < 180 * n && bocadas() < n; k++) quadro(); expect(bocadas()).toBe(n); };
  const naTela = (i: { onde: { x: number; y: number; z: number } }) => { const p = new THREE.Vector3(i.onde.x, i.onde.y, i.onde.z).project(camera); return v2(((p.x + 1) / 2) * 400, ((1 - p.y) / 2) * 800); };
  const acesos = (): number => camadas.reduce((n, c) => n + (c.malha.geometry.getAttribute('aDestaque').array as Float32Array).subarray(0, c.visiveis).filter((d) => d > 0).length, 0);
  const desenhados = (): number => camadas.reduce((n, c) => n + c.visiveis, 0);
  mirar();
  quadro(8);
  return { m, desenhados, interacao, quadro, rodar, perto, emVolta, comido, bocadas, ateComer, naTela, acesos, soltar: () => { for (const c of camadas) c.descartar(); } };
}

describe('a interação', () => {
  it('a fruta atrás do tronco não se come nem com o dedo em cima dela; sem o tronco, sim', () => {
    for (const arvore of [false, true]) {
      const j = montar({ arvore }), longe = j.perto().sort((a, b) => b.d - a.d)[0];
      expect(longe.d).toBeGreaterThan(1);
      j.m.descer(j.naTela(longe));
      j.rodar(1.2);
      expect(j.comido(longe), `${arvore}`).toBe(!arvore);
      j.soltar();
    }
  });

  it('na ladeira, a fruta alta demais para a boca não tem ícone: conta o chão embaixo dela e o de onde ela vem', () => {
    const oferta = (solo: (dx: number) => number): string | null => { const j = montar({ solo }), o = j.interacao.oferta(); expect(j.perto().length).toBeGreaterThan(3); j.soltar(); return o; };
    expect(oferta(() => 0)).toBe('comer');
    // `dx`: metros dela para o lado da moita; as frutas começam a 0,16.
    expect(oferta((dx) => (dx > 0.1 ? -1.6 : 0))).toBeNull();
    expect(oferta((dx) => (dx < 0.2 ? -1.6 : 0))).toBeNull();
    expect(oferta((dx) => (dx > 0.1 ? 2 : 0))).toBeNull();
  });

  it('as frutas pouco acima da boca têm ícone, e ela se ergue até elas; muito acima, e em água funda, não', () => {
    for (const [alta, fundura, come] of [[0.75, 0, true], [0.75, 0.4, true], [0.75, 1, false], [1.6, 0, false]] as const) {
      const j = montar({ alta, fundura: () => fundura }), de = { ...j.m.corpo.pos };
      expect(j.interacao.oferta(), `${alta} ${fundura}`).toBe(come ? 'comer' : null);
      j.m.descer(v2(5, 5));
      let ergueu = 0;
      for (let k = 0; k < 400 && j.bocadas() < 2; k++) { j.quadro(); ergueu = Math.max(ergueu, j.m.corpo.erguida); }
      expect([ergueu, j.bocadas()], `${alta} ${fundura}`).toEqual(come ? [1, 2] : [0, 0]);
      if (!come) expect(j.m.corpo.pos).toEqual(de);
      j.m.soltar();
      j.rodar(0.5);
      expect([j.m.corpo.erguida, j.bocadas()]).toEqual([0, come ? 2 : 0]);
      j.soltar();
    }
  });

  it('conta o chão e a água de onde ficam os pés dela, e não os da fruta', () => {
    const oferta = (o: Parameters<typeof montar>[0]): string | null => { const j = montar(o), r = j.interacao.oferta(); j.soltar(); return r; };
    // As frutas, de 1,1 a 1,7 m: do degrau de 0,5 em que os pés ficam ela as alcança; sem ele, com 0,35 m a mais, não.
    const alta = 1.15;
    expect(oferta({ alta })).toBeNull();
    expect(oferta({ alta, solo: (dx) => (dx < 0.15 ? 0.5 : 0) })).toBe('comer');
    // Ela sai do fundo para o raso e come; com a fruta no raso e os pés ainda no fundo, não.
    expect(oferta({ alta: 0.85, fundura: (dx) => (dx < 0.1 ? 2 : 0) })).toBe('comer');
    expect(oferta({ alta: 0.85, fundura: (dx) => (dx < 0.6 ? 2 : 0) })).toBeNull();
  });

  it('o animal sem jeito de chegar ao alto só tem ícone no que a boca alcança do chão', () => {
    const { comer } = FAZER.lobo, { no_alto } = comer;
    comer.no_alto = undefined;
    try {
      for (const [alta, tem] of [[0.85, null], [0, 'comer']] as const) { const j = montar({ alta }), tinha = j.interacao.oferta(); j.soltar(); expect(tinha).toBe(tem); }
    } finally { comer.no_alto = no_alto; }
  });

  it('o que a boca alcança do chão vem antes do que está no alto, mesmo mais longe; acabou, ela se ergue', () => {
    const j = montar({ alta: 0.8, cogumelo: true }), baixas = j.emVolta().filter((i) => i.onde.y <= FAZER.lobo.comer.alto_m && i.onde.x < 160 + j.m.corpo.pos.x / PX);
    expect(baixas.length).toBeGreaterThan(0);
    j.m.descer(v2(5, 5));
    for (let n = 1; n <= baixas.length; n++) { while (j.bocadas() < n) { j.quadro(); expect(j.m.corpo.erguida).toBe(0); } }
    expect(baixas.every(j.comido)).toBe(true);
    j.ateComer(baixas.length + 1);
    expect(j.m.corpo.erguida).toBe(1);
    j.soltar();
  });

  it('perto da fruta, o ícone é comer e só o alvo acende; andando a passo inteiro, apaga', () => {
    const j = montar();
    expect(j.interacao.oferta()).toBe('comer');
    expect(j.acesos()).toBe(1);
    j.m.comandos.dirigir(v2(0, 1), 'livre');
    j.quadro(8);
    expect(j.interacao.oferta()).toBeNull();
    expect(j.acesos()).toBe(0);
    j.soltar();
  });

  it('segurar come uma, continuar segurando come outra, e soltar para', () => {
    const j = montar(), havia = j.emVolta().length, [perto] = j.perto().sort((a, b) => a.d - b.d), vistos = j.desenhados();
    expect(havia).toBeGreaterThan(3);
    // O dedo longe de todos fica com o do ícone, e o comido some do desenho.
    j.m.descer(v2(5, 5));
    j.ateComer();
    expect(j.emVolta()).toHaveLength(havia - 1);
    expect(j.comido(perto)).toBe(true);
    expect(j.desenhados()).toBe(vistos - 1);
    j.ateComer(2);
    expect(j.emVolta()).toHaveLength(havia - 2);
    j.m.soltar();
    j.rodar(2);
    expect(j.emVolta()).toHaveLength(havia - 2);
    j.soltar();
  });

  it('no joystick, o dedo parado junto da fruta a faz chegar e comer; arrastado, ela larga e anda, sem ícone', () => {
    const j = montar({ joystick: true });
    expect(j.interacao.oferta()).toBe('comer');
    j.m.descer();
    j.ateComer(2);
    j.m.arrastar(-60);
    j.quadro(8);
    expect([j.m.corpo.fazendo(), j.m.corpo.dirigindo(), j.interacao.oferta()]).toEqual([null, true, null]);
    j.rodar(1);
    expect(j.bocadas()).toBe(2);
    j.soltar();
  });

  it('com o dedo desenhando não há ícone; parado, ele volta', () => {
    const j = montar();
    j.m.descer(v2(200, 400));
    for (let k = 1; k <= 24; k++) {
      j.m.dedo = v2(200, 400 - k * 1.6);
      j.m.caminho.mover(1, j.m.dedo, j.m.ms);
      j.quadro();
    }
    expect([j.m.corpo.quaseNoFim(), j.m.caminho.planejando(), j.interacao.oferta()]).toEqual([true, true, null]);
    j.rodar(0.32);
    expect(j.interacao.oferta()).toBe('comer');
    j.soltar();
  });

  it('um toque não come', () => {
    const j = montar(), havia = j.perto().length;
    j.m.descer(v2(5, 5));
    j.rodar(0.15);
    j.m.soltar();
    j.rodar(2);
    expect(j.perto()).toHaveLength(havia);
    j.soltar();
  });

  it('segurar em cima de um item escolhe aquele, e não o mais perto', () => {
    const j = montar(), longe = j.perto().sort((a, b) => b.d - a.d)[0];
    j.m.descer(j.naTela(longe));
    j.ateComer();
    j.m.soltar();
    expect(j.comido(longe)).toBe(true);
    j.soltar();
  });

  it('o dedo em cima de um item antes de ela chegar vale quando ela o alcança; ao soltar, a escolha acaba', () => {
    const j = montar(), longe = j.perto().sort((a, b) => b.d - a.d)[0], { x, y } = j.m.corpo.pos, havia = j.emVolta().length;
    j.m.corpo.pos = v2(x - 70, y);
    j.quadro(8);
    expect(j.interacao.oferta()).toBeNull();
    const dedo = j.naTela(longe);
    j.interacao.baixou(dedo);
    j.m.corpo.pos = v2(x, y);
    j.quadro(8);
    expect(j.interacao.segurar('dedo')).toBe(true);
    j.ateComer();
    j.interacao.soltar('dedo');
    expect(j.emVolta()).toHaveLength(havia - 1);
    expect(j.comido(longe)).toBe(true);
    // Solta em cima de outro, a tecla come o mais perto.
    const [perto, ...outros] = j.perto().sort((a, b) => a.d - b.d);
    j.interacao.baixou(j.naTela(outros.at(-1)!));
    j.interacao.soltar('dedo');
    j.quadro(8);
    j.interacao.segurar('tecla');
    j.ateComer(2);
    expect(j.comido(perto)).toBe(true);
    j.soltar();
  });

  it.each([0.6, 0.8, 1, 1.2])('chegando a trote com o dedo em cima de um, ela não para por outro (dedo a %f m do fim)', (alem) => {
    const j = montar(), { x, y } = j.m.corpo.pos, longe = j.perto().sort((a, b) => b.d - a.d)[0], fim = v2(x + 30, y);
    j.m.corpo.pos = v2(x, y - 300);
    j.m.comandos.seguir([v2(x, y - 300), v2(x, y - 60), fim]);
    while (j.m.corpo.emRota() && Math.hypot(j.m.corpo.pos.x - fim.x, j.m.corpo.pos.y - fim.y) > (alem + 1.5) * PX) j.quadro();
    j.m.descer(j.naTela(longe));
    for (let k = 0; k < 200 && !j.m.eventos.includes('fez:comer'); k++) j.quadro();
    j.m.soltar();
    j.m.corpo.porEm(v2(x, y));
    expect(j.perto().some((i) => i.semente === longe.semente && Math.abs(i.x - longe.x) < 0.01)).toBe(false);
    j.soltar();
  });

  it('o dedo em cima de um item a que o caminho não leva não apaga o ícone', () => {
    const j = montar({ longe: true }), { x, y } = j.m.corpo.pos, fim = v2(x, y);
    const la = comidaAoAlcance(160 + x / PX, 0, -320 + y / PX, { ...FAZER.lobo.comer, alcance_m: 4 }).sort((a, b) => b.d - a.d)[0];
    expect(la.d).toBeGreaterThan(FAZER.lobo.comer.alcance_m + INTERAGIR.folga_m);
    j.m.corpo.pos = v2(x, y - 300);
    j.quadro(8);
    j.m.comandos.seguir([v2(x, y - 300), fim]);
    while (j.interacao.oferta() !== 'comer') j.quadro();
    expect(j.m.corpo.emRota()).toBe(true);
    j.interacao.baixou(j.naTela(la));
    expect(j.interacao.oferta()).toBe('comer');
    expect(j.interacao.segurar('dedo')).toBe(true);
    j.interacao.soltar('dedo');
    j.soltar();
  });

  it('E com as teclas a levando não dá tranco: espera ela parar', () => {
    const j = montar();
    j.m.teclado.pressionar('KeyE');
    j.m.teclado.pressionar('KeyW');
    for (let k = 0; k < 6; k++) { j.quadro(); expect(j.m.corpo.fazendo()).toBeNull(); }
    j.m.teclado.soltar('KeyW');
    j.rodar(1.5);
    expect(j.m.eventos).toContain('fez:comer');
    j.soltar();
  });

  it('o que não se repete sai uma vez por segurar, de cada um', () => {
    const comer = FAZER.lobo.comer, vezes = (j: ReturnType<typeof montar>): number => j.m.eventos.filter((e) => e === 'fez:comer').length;
    comer.repete = false;
    try {
      const j = montar();
      j.interacao.segurar('dedo');
      for (let k = 0; k < 90; k++) { j.interacao.segurar('dedo'); j.quadro(); }
      expect(vezes(j)).toBe(1);
      j.interacao.segurar('tecla');
      j.interacao.soltar('dedo');
      for (let k = 0; k < 90; k++) { j.interacao.segurar('tecla'); j.quadro(); }
      expect(vezes(j)).toBe(2);
      j.interacao.soltar('tecla');
      for (let k = 0; k < 90; k++) { j.interacao.segurar('tecla'); j.quadro(); }
      expect(vezes(j)).toBe(3);
      j.soltar();
    } finally { comer.repete = true; }
  });

  it('o calendário que anda devolve o comido, mesmo com o chunk fora da cena', () => {
    const j = montar(), havia = j.emVolta().length;
    j.m.teclado.pressionar('KeyE');
    j.ateComer();
    j.m.teclado.soltar('KeyE');
    expect(j.emVolta().length).toBeLessThan(havia);
    j.soltar();
    for (let t = 0; t < 1; t += 0.01) atualizarFrutos((MADURO + t) % 1);
    expect(devolverComidos()).toBe(0);
  });

  it('o dedo fora de um item fica com o que o ícone mostrava, mesmo que ela ande um pouco', () => {
    const j = montar(), [alvo] = j.perto().sort((a, b) => a.d - b.d), { x, y } = j.m.corpo.pos;
    j.interacao.baixou(v2(5, 5));
    j.m.corpo.pos = v2(x - (FAZER.lobo.comer.alcance_m + INTERAGIR.folga_m * 0.6 - alvo.d) * PX, y);
    expect(j.perto()).toEqual([]);
    expect(j.interacao.segurar('dedo')).toBe(true);
    j.interacao.soltar('dedo');
    j.soltar();
  });

  it('chegou correndo com o dedo ainda ali: parada junto da fruta, come', () => {
    const j = montar(), { x, y } = j.m.corpo.pos;
    j.m.corpo.pos = v2(x, y - 400);
    j.m.comandos.seguir([v2(x, y - 400), v2(x, y)]);
    j.rodar(0.5);
    j.m.descer(v2(5, 5));
    j.rodar(0.5);
    expect(j.m.corpo.correndo()).toBe(true);
    while (j.m.corpo.emRota()) { expect(j.m.corpo.fazendo()).toBeNull(); j.quadro(); }
    j.rodar(1.5);
    expect(j.m.eventos).toContain('fez:comer');
    j.m.soltar();
    j.soltar();
  });

  it('E segurada: interrompida por um passo, volta a comer quando para', () => {
    const j = montar();
    j.m.teclado.pressionar('KeyE');
    j.quadro(5);
    expect(j.m.corpo.fazendo()).not.toBeNull();
    j.m.teclado.pressionar('KeyW');
    j.quadro(3);
    expect(j.m.corpo.fazendo()).toBeNull();
    expect(j.m.eventos).not.toContain('fez:comer');
    j.m.teclado.soltar('KeyW');
    j.rodar(1.5);
    expect(j.m.eventos).toContain('fez:comer');
    j.soltar();
  });

  it('dedo e E juntos: um que sai não derruba o outro', () => {
    const j = montar(), vezes = j.bocadas;
    j.m.teclado.pressionar('KeyE');
    while (!j.m.corpo.fazendo()?.quanto) j.quadro();
    j.rodar(BOCADA_S / 3);
    j.m.tocar();
    j.quadro(3);
    expect(j.m.corpo.fazendo()!.quanto).toBeGreaterThan(0.4);
    j.ateComer();
    // O toque de antes morde o ar entre duas bocadas.
    while (j.m.corpo.golpes.pose) j.quadro();
    j.m.descer(v2(5, 5));
    j.rodar(1.2);
    const antes = vezes();
    j.m.teclado.soltar('KeyE');
    j.rodar(1);
    expect(vezes()).toBeGreaterThan(antes + 1);
    j.m.soltar();
    const fim = vezes();
    j.rodar(1);
    expect(vezes()).toBe(fim);
    j.soltar();
  });

  it('posta noutro lugar no meio da bocada, não come o que ficou para trás', () => {
    const j = montar(), havia = j.perto().length, { x, y } = j.m.corpo.pos;
    j.m.teclado.pressionar('KeyE');
    j.quadro(8);
    j.m.corpo.porEm(v2(x - 300, y));
    j.rodar(1);
    expect(j.m.eventos).not.toContain('fez:comer');
    j.m.teclado.soltar('KeyE');
    j.m.corpo.porEm(v2(x, y));
    expect(j.perto()).toHaveLength(havia);
    j.soltar();
  });

  it('com o cogumelo no mesmo chunk, cada um aparece uma vez', () => {
    const j = montar({ cogumelo: true }), vistos = j.perto();
    expect(new Set(vistos.map((i) => i.especie)).size).toBe(2);
    expect(new Set(vistos.map((i) => `${i.semente} ${i.x} ${i.z}`)).size).toBe(vistos.length);
    j.soltar();
  });

  it('o ícone fica por cima do alvo, o anel enche, e some quando ela se afasta', () => {
    const j = montar(), estilo = new Map<string, string>();
    const no = { hidden: true, dataset: {}, innerHTML: '', style: { transform: '', setProperty: (k: string, v: string) => void estilo.set(k, v) } };
    Object.assign(document, { createElement: () => no });
    Object.assign(document.getElementById('hud')!, { append: () => {} });
    j.interacao.icone();
    expect(no.hidden).toBe(false);
    j.m.teclado.pressionar('KeyE');
    // Só enche com a fruta na boca.
    while (!j.m.corpo.fazendo()?.quanto) { j.interacao.icone(); expect(parseInt(estilo.get('--cheio')!)).toBe(0); j.quadro(); }
    j.rodar(BOCADA_S / 2);
    j.interacao.icone();
    expect(parseInt(estilo.get('--cheio')!)).toBeGreaterThan(20);
    j.m.teclado.soltar('KeyE');
    j.m.corpo.porEm(v2(j.m.corpo.pos.x - 300, j.m.corpo.pos.y));
    j.quadro(8);
    j.interacao.icone();
    expect(no.hidden).toBe(true);
    j.soltar();
  });

  it('o item que o dedo escolheu segue valendo um pouco além do alcance', () => {
    const j = montar(), longe = j.perto().sort((a, b) => b.d - a.d)[0], { x, y } = j.m.corpo.pos;
    j.interacao.baixou(j.naTela(longe));
    j.m.corpo.pos = v2(x - (FAZER.lobo.comer.alcance_m + INTERAGIR.folga_m * 0.7 - longe.d) * PX, y);
    expect(j.perto().some((i) => i.semente === longe.semente && Math.abs(i.x - longe.x) < 0.01)).toBe(false);
    expect(j.interacao.segurar('dedo')).toBe(true);
    j.ateComer();
    j.interacao.soltar('dedo');
    expect(j.comido(longe)).toBe(true);
    j.soltar();
  });

  it('acabou a comida com o dedo ainda segurando: ela para, e nada mais começa', () => {
    const j = montar();
    j.m.descer(v2(5, 5));
    for (let k = 0; k < 4000 && j.perto().length; k++) j.quadro();
    expect(j.perto()).toEqual([]);
    j.rodar(3);
    expect(j.m.corpo.fazendo()).toBeNull();
    j.soltar();
  });

  it('sem nada por perto não há ícone, e segurar parada não faz nada', () => {
    const c = montar({ fruta: false });
    c.rodar(3);
    expect(c.interacao.oferta()).toBeNull();
    c.m.segurar();
    c.quadro(30);
    expect([c.m.corpo.fazendo(), c.m.corpo.correndo(), c.m.eventos]).toEqual([null, false, []]);
    c.soltar();
  });

  it.each([[70, 35], [200, 100]])('desenhado o caminho de %i px até a fruta, com o dedo parado no fim: o ícone aparece e ela come, sem levantar o dedo', (longe, dedo) => {
    const j = montar(), { x, y } = j.m.corpo.pos;
    j.m.corpo.pos = v2(x - longe, y);
    j.quadro(8);
    expect(j.interacao.oferta()).toBeNull();
    j.m.descer(v2(5, 5));
    j.m.arrastar(dedo);
    let viu = false;
    for (let k = 0; k < 240 && !j.m.eventos.includes('fez:comer'); k++) { j.quadro(); viu ||= j.interacao.oferta() === 'comer'; }
    expect([viu, j.m.eventos.includes('fez:comer')]).toEqual([true, true]);
    j.m.soltar();
    expect(j.m.pedidos).not.toContain('correr');
    j.soltar();
  });

  it('na chegada de um caminho, segurar para e come, sem correr', () => {
    const j = montar(), havia = j.perto().length, { x, y } = j.m.corpo.pos;
    j.m.corpo.pos = v2(x - 200, y);
    j.quadro(8);
    expect(j.interacao.oferta()).toBeNull();
    j.m.comandos.seguir([v2(x - 200, y), v2(x, y)]);
    while (j.interacao.oferta() !== 'comer') j.quadro();
    expect(j.m.corpo.emRota()).toBe(true);
    j.m.descer(v2(5, 5));
    j.ateComer();
    j.m.soltar();
    expect(j.m.pedidos).not.toContain('correr');
    expect(j.m.eventos).toContain('fez:comer');
    expect(havia).toBeGreaterThan(0);
    j.soltar();
  });
});
