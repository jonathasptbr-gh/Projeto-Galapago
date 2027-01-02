/** O voo, o desenho dela e a câmera de verdade, sem imagem, num relevo dado: onde e de que tamanho ela aparece na tela a cada quadro. */
import * as THREE from 'three';
import ACOES from '../../../dados/acoes.json';
import DADOS from '../../../dados/corpos.json';
import { CorpoView } from '../../src/corpo_view';
import { AtorDeForma } from '../../src/corpos/ator_forma';
import { GARCA } from '../../src/corpos/garca';
import { medidasDe } from '../../src/sim/animal';
import { criarComandos } from '../../src/sim/comandos';
import { Corpo, type Defs } from '../../src/sim/corpo';
import { criarCampoNiveis } from '../../src/sim/niveis';
import { Rng } from '../../src/sim/rng';
import type { Vec2 } from '../../src/sim/vec';
import { criarCamera } from '../../src/sistemas/camera';
import type { Jogo, VistaDela } from '../../src/sistemas/tipos';
import { pedaco, PX } from './subida_barranco';

const DT = 1 / 60, LARGO = 240, FUNDO = 80;
/** De onde ela sai (m). */
export const SAIDA = { x: 30, z: FUNDO / 2 };

export class VooNaCamera {
  readonly corpo = new Corpo(structuredClone(ACOES) as unknown as Defs);
  readonly ator = new AtorDeForma('garca', GARCA, DADOS.garca);
  readonly desenho = new CorpoView();
  readonly mundo;
  readonly camera;
  readonly comandos;
  vista!: VistaDela;
  t = 0;

  constructor({ relevo = () => 5, zoom = 18.75, joystick = true, tela = { largura: 390, altura: 844 } }: { relevo?: (x: number, z: number) => number; zoom?: number; joystick?: boolean; tela?: { largura: number; altura: number } } = {}) {
    const { corpo, ator } = this, mundo = (this.mundo = pedaco(criarCampoNiveis([0, 0], LARGO, FUNDO, 4, relevo))), origem = { x: 0, y: 0 };
    const chaoEm = (x: number, z: number): number => mundo.alturaEm({ x: x * PX, y: z * PX });
    const chao = {
      local: (p: Vec2) => ({ x: p.x / PX, y: p.y / PX }), cena: (p: Vec2) => ({ x: p.x / PX, z: p.y / PX }), leito: chaoEm, visivel: chaoEm, lamina: () => -Infinity, neve: () => 0, funduraSentida: () => 0,
      doCorpo: chaoEm, doCorpoSemApoio: chaoEm, apoioAlto: () => null, lajes: { sob: () => null, topo: () => -Infinity }, raio: { chao: chaoEm, nivel: () => null, teto: () => -Infinity },
    };
    corpo.rng = new Rng(5);
    corpo.vestir('garca');
    corpo.pos = { x: SAIDA.x * PX, y: SAIDA.z * PX };
    corpo.olhar = { x: 1, y: 0 };
    this.comandos = criarComandos(() => ({ corpo, mundo, alvos: [] }));
    const jogo = {
      janela: { get origem() { return Object.assign(origem, { x: corpo.pos.x / PX - 40, y: corpo.pos.y / PX - 40 }); }, mundo, mapa: { relevo: { edicoes: 0 } } },
      chao, criatura: { corpo, ator: () => ator, medidas: () => medidasDe('garca'), crescer: (k: number) => { ator.crescer!(k); return k; } },
      caminho: { vale: () => corpo.emRota(), desenhando: () => false, fim: () => null, noJoystick: () => joystick, gesto: () => null },
    };
    this.chao = chao;
    this.camera = criarCamera(jogo as unknown as Jogo);
    this.camera.tela({ modo: 'natural', ...tela, toque: true } as never);
    this.camera.zoom(zoom);
    this.camera.olharPara(-Math.PI / 2);
    this.camera.focar(SAIDA.x, chaoEm(SAIDA.x, SAIDA.z) + 0.6, SAIDA.z);
  }
  private readonly chao;

  /** `s` segundos: levada por `dir`, com a corrida segurada ou não. */
  rodar(s: number, { dir = { x: 1, y: 0 }, corre = false }: { dir?: Vec2 | null; corre?: boolean } = {}, olha?: (v: VooNaCamera) => void): this {
    for (let k = Math.round(s / DT); k > 0; k--) {
      const { corpo, mundo } = this;
      if (dir) this.comandos.dirigir(dir, 'livre');
      corpo.comandar({ acao: corre ? 'segurar' : 'soltar_segurar' }, mundo);
      corpo.passo(DT, mundo, []);
      this.vista = this.desenho.quadro({ dt: DT, corpo, ator: this.ator, chao: this.chao as never, fracao: 1, naLamina: corpo.voando(), folga: () => 1 });
      this.camera.passo({ real: DT, dt: DT, tempo: 0, calendario: 0, agora: this.t * 1000 }, this.vista);
      this.t += DT;
      olha?.(this);
    }
    return this;
  }
  rasante(): this { this.corpo.comandar({ acao: 'pular' }, this.mundo); return this; }

  /** Onde o meio do corpo aparece (NDC). */
  ndc(): THREE.Vector3 {
    const { camera } = this.camera.rig, p = this.ator.root.position;
    camera.updateMatrixWorld();
    return new THREE.Vector3(p.x, p.y + medidasDe('garca').toque_m, p.z).project(camera);
  }
  /** Quanto da altura da tela 1 m do corpo dela toma, como ela aparece. */
  tamanho(): number {
    const { camera } = this.camera.rig, p = this.ator.root.position, y = p.y + medidasDe('garca').toque_m;
    const de = new THREE.Vector3(p.x, y, p.z), ate = de.clone().add(new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion));
    return (Math.abs(ate.project(camera).x - de.project(camera).x) / 2) * this.camera.rig.aspect * this.ator.corpo.cresce!.uCresce.value;
  }
}
