import acoesJson from '../../../dados/acoes.json';
import gestosJson from '../../../dados/gestos.json';
import terrenosJson from '../../../dados/terrenos.json';
import { criarCaminho, type LeituraDoCaminho, type Segurar } from '../../src/sim/caminho';
import { criarComandos, type Comandos } from '../../src/sim/comandos';
import { Corpo, type Defs } from '../../src/sim/corpo';
import { type ObjetoMapa, type Terrenos, Mundo } from '../../src/sim/mundo';
import { Rng } from '../../src/sim/rng';
import { ControleTeclado } from '../../src/sim/teclado';
import { type Vec2, v2 } from '../../src/sim/vec';

export const DT = 1 / 60;
/** Nada por perto: segurar é só correr. */
export const SEM_ICONE: Segurar = { baixou: () => {}, segurar: () => false, soltar: () => {} };

/** O corpo e as três entradas dele (dedo, tecla e pedido direto) na ordem do quadro do jogo, sem tela: 1 px de tela é 1 px de chão. */
export class Mesa {
  readonly corpo = new Corpo(structuredClone(acoesJson) as unknown as Defs);
  readonly mundo: Mundo;
  /** O nome de cada ação pedida, na ordem. */
  readonly pedidos: string[] = [];
  readonly eventos: string[] = [];
  readonly comandos: Comandos;
  readonly caminho;
  readonly teclado = new ControleTeclado();
  readonly le: LeituraDoCaminho;
  /** Quantas vezes o elemento dela mudou. */
  trocas = 0;
  readonly elemento = { alternar: (): void => void this.trocas++ };
  tracosNovos = 0;
  ms = 0;
  dedo: Vec2 = v2(0, 0);

  readonly dt: number;
  /** Passos do corpo por quadro: mais de um é o quadro atrasado do aparelho lento. */
  passosPorQuadro = 1;

  constructor(opcoes: { objetos?: ObjetoMapa[]; le?: Partial<LeituraDoCaminho>; dt?: number } = {}) {
    this.dt = opcoes.dt ?? DT;
    this.mundo = Mundo.criar({ celula_px: 32, celulas: Array.from({ length: 40 }, () => ','.repeat(60)), objetos: opcoes.objetos ?? [] }, terrenosJson as unknown as Terrenos);
    this.corpo.rng = new Rng(5);
    this.corpo.pos = v2(200, 640);
    this.corpo.olhar = v2(1, 0);
    const reais = criarComandos(() => ({ corpo: this.corpo, mundo: this.mundo, alvos: [], naCena: (p) => ({ x: p.x / 32, z: p.y / 32 }), elemento: this.elemento }));
    this.comandos = new Proxy(reais, {
      get: (alvo, nome: keyof Comandos) => (...a: never[]) => {
        if (nome !== 'corpo') this.pedidos.push(nome);
        return (alvo[nome] as (...x: never[]) => unknown)(...a);
      },
    });
    this.le = {
      chao: (p) => ({ ...p }), animal: () => null, nela: () => false, sensibilidade: () => 1, agora: () => this.ms,
      tracoNovo: () => void this.tracosNovos++, mundo: SEM_ICONE, ...opcoes.le,
    };
    this.caminho = criarCaminho(this.comandos, gestosJson, this.le);
  }

  quadro(n = 1): void {
    for (let k = 0; k < n; k++) {
      this.ms += this.dt * 1000 * this.passosPorQuadro;
      this.caminho.decidir(this.ms);
      this.teclado.aplicar(this.comandos, 0, this.le.mundo);
      for (let p = 0; p < this.passosPorQuadro; p++) this.corpo.passo(this.dt, this.mundo, []);
      this.eventos.push(...this.corpo.drenarEventos());
      this.caminho.desenhar();
    }
  }
  rodar(s: number): void {
    this.quadro(Math.ceil(s / this.dt - 1e-9));
  }

  descer(p: Vec2 = v2(200, 400)): void {
    this.dedo = p;
    this.caminho.baixar(1, p, this.ms);
  }
  /** Arrasta o dedo em passos, com um quadro do jogo depois de cada um. */
  arrastar(dx: number, dy = 0, passos = 8): void {
    const de = this.dedo;
    for (let k = 1; k <= passos; k++) {
      this.dedo = v2(de.x + (dx * k) / passos, de.y + (dy * k) / passos);
      this.caminho.mover(1, this.dedo, this.ms);
      this.quadro();
    }
  }
  /** `sob`: o ponto da tela de agora, quando ela girou com o dedo nela. */
  soltar(sob = this.dedo): void {
    this.caminho.soltar(1, this.dedo, sob, this.ms);
  }
  tocar(p?: Vec2): void {
    this.descer(p);
    this.quadro(3);
    this.soltar();
  }
  tracoComum(dx: number, dy = 0): void {
    this.descer();
    this.arrastar(dx, dy);
    this.soltar();
  }
  /** O dedo parado até o segurar valer. */
  segurar(): void {
    this.descer();
    this.rodar(gestosJson.limiares.segurar_min_ms / 1000 + 2 * this.dt);
  }
}

/** Com o tiro ligado em ⚙: o toque atira em vez de golpear. */
export class MesaDoTiro extends Mesa {
  constructor(...a: ConstructorParameters<typeof Mesa>) {
    super(...a);
    this.corpo.tiroNoToque = true;
  }
}
