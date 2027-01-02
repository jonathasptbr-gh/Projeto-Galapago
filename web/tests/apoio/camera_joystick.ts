/** O joystick, o corpo e a câmera de verdade, sem desenho: a ordem do quadro do jogo, num chão raso sem fim. */
import * as THREE from 'three';
import acoesJson from '../../../dados/acoes.json';
import gestosJson from '../../../dados/gestos.json';
import terrenosJson from '../../../dados/terrenos.json';
import { criarCamera } from '../../src/sistemas/camera';
import type { Jogo } from '../../src/sistemas/tipos';
import { medidasDe, type Animal } from '../../src/sim/animal';
import { criarComandos } from '../../src/sim/comandos';
import { Corpo, type Defs } from '../../src/sim/corpo';
import { criarJoystick } from '../../src/sim/joystick';
import { type Terrenos, Mundo } from '../../src/sim/mundo';
import { Rng } from '../../src/sim/rng';
import { v2, wrapPi } from '../../src/sim/vec';

const PX = 32, LADO = 400, DT = 1 / 60;
export const GRAU = Math.PI / 180;
const mundo = Mundo.criar({ celula_px: PX, celulas: Array.from({ length: LADO }, () => ','.repeat(LADO)) }, terrenosJson as unknown as Terrenos);

export class NaMao {
  readonly corpo = new Corpo(structuredClone(acoesJson) as unknown as Defs);
  readonly comandos;
  readonly camera;
  readonly joystick;
  ms = 0;
  /** Quanto o mundo anda num quadro (s). */
  dt = DT;
  dedo = v2(200, 600);
  private antes = { x: 0, z: 0 };

  constructor(animal: Animal = 'lobo', altura = 18.75, tela = { largura: 390, altura: 844 }) {
    const { corpo } = this;
    corpo.rng = new Rng(5);
    corpo.animal = animal;
    corpo.pos = v2((LADO / 2) * PX, (LADO / 2) * PX);
    corpo.olhar = v2(0, -1);
    const origem = { x: 0, y: 0 }, emPe = tela.altura > tela.largura;
    const comandos = this.comandos = criarComandos(() => ({ corpo, mundo, alvos: [], naCena: (p) => ({ x: p.x / PX, z: p.y / PX }) }));
    const jogo = {
      // A janela anda com ela, como no jogo.
      janela: { get origem() { return Object.assign(origem, { x: corpo.pos.x / PX - 40, y: corpo.pos.y / PX - 40 }); }, mundo, mapa: { relevo: { edicoes: 0 } } },
      chao: { local: (p: { x: number; y: number }) => ({ x: p.x / PX, y: p.y / PX }), visivel: () => 0, raio: { chao: () => 0, nivel: () => null, teto: () => -Infinity } },
      criatura: { corpo, medidas: () => medidasDe(animal) },
      caminho: { vale: () => corpo.emRota(), desenhando: () => false, fim: () => null, noJoystick: () => true, gesto: () => this.joystick },
    };
    this.camera = criarCamera(jogo as unknown as Jogo);
    this.camera.tela({ modo: 'natural', ...tela, toque: true } as never);
    this.camera.zoom(altura);
    this.joystick = criarJoystick(comandos, gestosJson, {
      chao: (p) => ({ ...p }), animal: () => null, nela: () => false, sensibilidade: () => 1, agora: () => this.ms, yaw: () => this.camera.rig.yaw, emPe: () => emPe,
      mundo: { baixou: () => {}, segurar: () => false, soltar: () => {} },
    });
    this.antes = this.onde();
    this.camera.focar(this.antes.x, 0.55, this.antes.z);
    this.quadros(2);
  }
  onde(): { x: number; z: number } {
    return { x: this.corpo.pos.x / PX, z: this.corpo.pos.y / PX };
  }
  quadros(n: number, olha?: (k: number) => void): this {
    for (let k = 0; k < n; k++) {
      this.ms += this.dt * 1000;
      this.joystick.decidir(this.ms);
      for (let t = this.dt; t > 1e-6; t -= DT) this.corpo.passo(Math.min(t, DT), mundo, []);
      const { x, z } = this.onde(), acima = this.corpo.altitude(1) ?? 0;
      this.camera.passo({ real: this.dt, dt: this.dt, tempo: 0, calendario: 0, agora: this.ms }, {
        corpo: this.corpo, ponto: { ...this.corpo.pos }, x, z, chao: 0, acima, meio: 0.55, voo: null, andou: { x: x - this.antes.x, z: z - this.antes.z }, pousos: [],
      });
      this.antes = { x, z };
      olha?.(k);
    }
    return this;
  }
  rodar(s: number, olha?: (k: number) => void): this { return this.quadros(Math.round(s / this.dt), olha); }
  descer(p = v2(200, 600)): this {
    this.dedo = p;
    this.joystick.baixar(1, p, this.ms);
    return this;
  }
  /** O dedo anda `px` a `graus` do "para cima" da tela, à direita positivo. */
  arrastar(graus: number, px = 70, passos = 6): this {
    const de = this.dedo;
    for (let k = 1; k <= passos; k++) {
      this.dedo = v2(de.x + (Math.sin(graus * GRAU) * px * k) / passos, de.y - (Math.cos(graus * GRAU) * px * k) / passos);
      this.joystick.mover(1, this.dedo, this.ms);
      this.quadros(1);
    }
    return this;
  }
  soltar(): this { this.joystick.soltar(1, this.dedo, this.dedo, this.ms); return this; }
  correr(): this { this.joystick.segundo!.baixar(2, v2(320, 700), this.ms); return this; }
  pararDeCorrer(): this { this.joystick.segundo!.soltar(2, v2(320, 700), v2(320, 700), this.ms); return this; }
  pular(): this { this.comandos.pular(); return this; }
  /** O rumo que o dedo pede no mundo, medido como o yaw: 0 é para −z (graus). */
  pede(): number { return Math.atan2(-this.corpo._direta.x, -this.corpo._direta.y) / GRAU; }
  yaw(): number { return this.camera.rig.yaw / GRAU; }
  /** De quanto (graus) o rumo dela está do "para cima" da tela. */
  naTela(): number { return wrapPi(this.pede() * GRAU - this.camera.rig.yaw) / GRAU; }
  /** Onde ela está na tela (-1 a 1). */
  ndc(): { x: number; y: number } {
    const { x, z } = this.onde(), { camera } = this.camera.rig;
    camera.updateMatrixWorld();
    const p = new THREE.Vector3(x, 0.55, z).project(camera);
    return { x: p.x, y: p.y };
  }
  /** Quanto ela está para trás do meio da tela, no rumo em que anda na tela: 0 no meio, positivo com mapa à frente. */
  atras(): number { const { x, y } = this.ndc(), a = this.naTela() * GRAU; return x * Math.sin(a) - y * Math.cos(a); }
}
