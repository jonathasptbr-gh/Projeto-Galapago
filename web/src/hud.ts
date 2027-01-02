import { GIRO_MAX } from './sim/camera3d';
import { gravarPreferencia, lerEscolhaDoJogador } from './armazenamento';
import { CHAVE_FPS_NA_TELA, FpsNaTela } from './fps_na_tela';
import { PainelOpcoes } from './painel_opcoes';
import { rotuloVelocidade, sliderDaVelocidade, velocidadeDoSlider } from './sim/tempo';

export interface HudCallbacks {
  onPuloAuto(): void;
  onCameraAuto(): void;
  onControle(): void;
  onInverterGiro(): void;
  onVelocidade(v: number): void;
  /** SENSIBILIDADE do controle em uso (0,5× a 3×). */
  onSensTraco(v: number): void;
  /** GIRO AUTOMÁTICO: quantas vezes a velocidade de fábrica (`GIRO_MIN` a `GIRO_MAX`). */
  onGiroAuto(v: number): void;
  onClimaForcado(): void;
  /** BAIXAR REGISTRO. */
  onRecord(): void;
  /** Apaga as crateras e aterros guardados (recarrega o jogo). */
  onApagarRelevo(): void;
  /** Ao menu, num mundo sorteado. */
  onTrocarSemente(): void;
  /** Ao menu, neste mundo. */
  onVoltarAoMenu(): void;
  /** MODO: NATURAL ↔ ARTÍSTICO (EM CONSTRUÇÃO). */
  onModo(): void;
}

/** HUD mínima: versão + FPS no topo, opções escondidas. */
export class Hud {
  private readonly fpsEl = document.getElementById('fps')!;
  private readonly fpsPotencialEl = document.getElementById('fpsPotencial');
  private readonly puloBtn = document.getElementById('puloAuto') as HTMLButtonElement;
  private readonly controleBtn = document.getElementById('controleModo') as HTMLButtonElement;
  private readonly cameraBtn = document.getElementById('cameraAuto') as HTMLButtonElement;
  private readonly giroBtn = document.getElementById('inverterGiro') as HTMLButtonElement;
  private readonly velocidadeEl = document.getElementById('velocidade') as HTMLInputElement;
  private readonly velocidadeValorEl = document.getElementById('velocidadeValor')!;
  private readonly sensTracoEl = document.getElementById('sensTraco') as HTMLInputElement | null;
  private readonly sensTracoValorEl = document.getElementById('sensTracoValor');
  private readonly giroAutoEl = document.getElementById('giroAuto') as HTMLInputElement;
  private readonly giroAutoValorEl = document.getElementById('giroAutoValor')!;
  private readonly climaForcadoBtn = document.getElementById('climaForcado') as HTMLButtonElement;
  private readonly relogioEl = document.getElementById('relogio')!;
  private readonly luaEl = document.getElementById('lua')!;
  private readonly dataEl = document.getElementById('data');
  private readonly climaEl = document.getElementById('clima')!;
  private readonly configBtn = document.getElementById('config') as HTMLButtonElement;
  private readonly configPanel = document.getElementById('configPanel')!;
  private readonly recordBtn = document.getElementById('record') as HTMLButtonElement;
  private readonly relevoInfoEl = document.getElementById('relevoInfo');
  private readonly sementeInfoEl = document.getElementById('sementeInfo');
  private readonly modoBtn = document.getElementById('modo') as HTMLButtonElement | null;
  /** Nos testes do ensaio vale o padrão (desligado): a medida é a mesma com a opção ligada ou não. */
  readonly fpsNaTela = new FpsNaTela(document.getElementById('fpsTela')!, document.getElementById('fpsNaTela')!,
    lerEscolhaDoJogador(CHAVE_FPS_NA_TELA), (v) => gravarPreferencia(CHAVE_FPS_NA_TELA, v));
  /** Painel ⚙: categorias recolhíveis, toque fora fecha ([painel_opcoes](./painel_opcoes.ts)). */
  readonly opcoes: PainelOpcoes;

  constructor(cb: HudCallbacks) {
    document.getElementById('relevoLimpar')?.addEventListener('click', cb.onApagarRelevo);
    document.getElementById('sementeTrocar')?.addEventListener('click', cb.onTrocarSemente);
    document.getElementById('voltarAoMenu')?.addEventListener('click', cb.onVoltarAoMenu);
    this.modoBtn?.addEventListener('click', cb.onModo);
    this.puloBtn.addEventListener('click', cb.onPuloAuto);
    this.cameraBtn.addEventListener('click', cb.onCameraAuto);
    this.controleBtn.addEventListener('click', cb.onControle);
    this.giroBtn.addEventListener('click', cb.onInverterGiro);
    this.climaForcadoBtn.addEventListener('click', cb.onClimaForcado);
    this.velocidadeEl.addEventListener('input', () => {
      const v = velocidadeDoSlider(Number(this.velocidadeEl.value));
      this.setVelocidade(v);
      cb.onVelocidade(v);
    });
    this.sensTracoEl?.addEventListener('input', () => {
      const v = Number(this.sensTracoEl!.value);
      this.setSensTraco(v);
      cb.onSensTraco(v);
    });
    this.giroAutoEl.addEventListener('input', () => {
      // O padrão no meio: a cada passo, a velocidade cresce na mesma proporção.
      const v = GIRO_MAX ** Number(this.giroAutoEl.value);
      this.setGiroAuto(v);
      cb.onGiroAuto(v);
    });
    this.recordBtn.addEventListener('click', cb.onRecord);
    this.opcoes = new PainelOpcoes(
      this.configPanel,
      document.getElementById('configFundo'),
      this.configBtn,
      document.getElementById('configFechar'),
    );
  }

  setPuloAuto(on: boolean): void {
    this.puloBtn.textContent = `PULO AUTO: ${on ? 'ON' : 'OFF'}`;
    this.puloBtn.classList.toggle('on', on);
  }

  /** Rótulo do MODO (`ROTULO_MODO`), inteiro. */
  setModo(rotulo: string): void {
    if (this.modoBtn) this.modoBtn.textContent = rotulo;
  }

  setControle(joystick: boolean): void {
    this.controleBtn.textContent = `CONTROLE: ${joystick ? 'JOYSTICK INVISÍVEL' : 'CAMINHO'}`;
  }

  setCameraAuto(on: boolean): void {
    this.cameraBtn.textContent = `CÂMERA AUTO: ${on ? 'ON' : 'OFF'}`;
    this.cameraBtn.classList.toggle('on', on);
    this.giroAutoEl.disabled = !on;
  }

  setInverterGiro(on: boolean): void {
    this.giroBtn.textContent = `INVERTER GIRO: ${on ? 'ON' : 'OFF'}`;
    this.giroBtn.classList.toggle('on', on);
  }

  setVelocidade(v: number): void {
    this.velocidadeValorEl.textContent = rotuloVelocidade(v);
    const pos = Number(this.velocidadeEl.value);
    // No meio do arrasto a bolinha fica sob o dedo: só anda se a posição dela diz outra velocidade.
    if (velocidadeDoSlider(pos) !== v) this.velocidadeEl.value = String(sliderDaVelocidade(v));
  }

  setSensTraco(v: number): void {
    if (this.sensTracoValorEl) this.sensTracoValorEl.textContent = `${v.toFixed(1).replace('.', ',')}×`;
    if (this.sensTracoEl && this.sensTracoEl.value !== v.toFixed(1)) this.sensTracoEl.value = v.toFixed(1);
  }

  setGiroAuto(v: number): void {
    this.giroAutoValorEl.textContent = `${v.toFixed(v < 0.995 ? 2 : 1).replace('.', ',')}×`;
    const pos = (Math.log(v) / Math.log(GIRO_MAX)).toFixed(1);
    if (Number(this.giroAutoEl.value) !== Number(pos)) this.giroAutoEl.value = pos;
  }

  /** Item 5: `data` é "dia 10 · sem. 2" (contagem a partir de 1), embaixo da hora e da estação. */
  setRelogio(texto: string, lua: string, data = ''): void {
    this.relogioEl.textContent = texto;
    this.luaEl.textContent = lua;
    if (this.dataEl) {
      this.dataEl.textContent = data;
      this.dataEl.style.display = data ? '' : 'none';
    }
  }

  setClimaForcado(rotulo: string | null): void {
    this.climaForcadoBtn.textContent = rotulo ? `CLIMA: ${rotulo}` : 'CLIMA: AUTO';
    this.climaForcadoBtn.classList.toggle('on', rotulo !== null);
  }

  /** O animal que ela é, no botão que o troca para testar. */
  setAnimal(nome: string): void {
    const b = document.getElementById('testeAnimal');
    if (b) b.textContent = `ANIMAL: ${nome} (TESTE)`;
  }

  /** A semente do mundo em jogo (S1), nas opções. */
  setSemente(semente: number): void {
    if (this.sementeInfoEl) this.sementeInfoEl.textContent = `SEMENTE ${semente}`;
  }

  /** Quantas edições do relevo existem e o resultado da última tentativa. */
  setRelevo(texto: string): void {
    if (this.relevoInfoEl) this.relevoInfoEl.textContent = texto;
  }

  setClima(texto: string): void {
    this.climaEl.textContent = texto;
  }

  setFps(v: number): void {
    this.fpsEl.textContent = `${v.toFixed(0)} fps`;
    this.fpsNaTela.medir(v);
  }

  /** Fps potencial: quadros que caberiam por segundo sem o teto da tela. */
  setFpsPotencial(v: number | null): void {
    if (this.fpsPotencialEl) this.fpsPotencialEl.textContent = `potencial ${v === null ? '—' : Math.round(v)} fps`;
  }
}
