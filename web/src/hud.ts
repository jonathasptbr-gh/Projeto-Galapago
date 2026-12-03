export interface HudCallbacks {
  onHostil(): void;
  onPuloAuto(): void;
  onCameraAuto(): void;
  onVelocidade(v: number): void;
  onParticulas(): void;
  onClimaForcado(): void;
  onRecord(): void;
  onCopy(): void;
  /** T6 (teste): cratera ou aterro à frente da criatura; apagar todas. */
  onRelevo(acao: 'cratera' | 'aterro' | 'limpar'): void;
}

/** HUD mínima: versão + FPS no topo, energia na base, opções escondidas. */
export class Hud {
  private readonly fpsEl = document.getElementById('fps')!;
  private readonly energyEl = document.getElementById('energy')!;
  private readonly hostilBtn = document.getElementById('hostil') as HTMLButtonElement;
  private readonly puloBtn = document.getElementById('puloAuto') as HTMLButtonElement;
  private readonly cameraBtn = document.getElementById('cameraAuto') as HTMLButtonElement;
  private readonly velocidadeEl = document.getElementById('velocidade') as HTMLInputElement;
  private readonly velocidadeValorEl = document.getElementById('velocidadeValor')!;
  private readonly particulasBtn = document.getElementById('particulas') as HTMLButtonElement;
  private readonly climaForcadoBtn = document.getElementById('climaForcado') as HTMLButtonElement;
  private readonly relogioEl = document.getElementById('relogio')!;
  private readonly luaEl = document.getElementById('lua')!;
  private readonly climaEl = document.getElementById('clima')!;
  private readonly configBtn = document.getElementById('config') as HTMLButtonElement;
  private readonly configPanel = document.getElementById('configPanel')!;
  private readonly recordBtn = document.getElementById('record') as HTMLButtonElement;
  private readonly copyBtn = document.getElementById('copy') as HTMLButtonElement;
  private readonly relevoInfoEl = document.getElementById('relevoInfo');

  constructor(cb: HudCallbacks) {
    document.getElementById('relevoCratera')?.addEventListener('click', () => cb.onRelevo('cratera'));
    document.getElementById('relevoAterro')?.addEventListener('click', () => cb.onRelevo('aterro'));
    document.getElementById('relevoLimpar')?.addEventListener('click', () => cb.onRelevo('limpar'));
    this.hostilBtn.addEventListener('click', cb.onHostil);
    this.puloBtn.addEventListener('click', cb.onPuloAuto);
    this.cameraBtn.addEventListener('click', cb.onCameraAuto);
    this.particulasBtn.addEventListener('click', cb.onParticulas);
    this.climaForcadoBtn.addEventListener('click', cb.onClimaForcado);
    this.velocidadeEl.addEventListener('input', () => {
      const v = velocidadeDoSlider(Number(this.velocidadeEl.value));
      this.setVelocidade(v);
      cb.onVelocidade(v);
    });
    this.recordBtn.addEventListener('click', cb.onRecord);
    this.copyBtn.addEventListener('click', cb.onCopy);
    this.configBtn.addEventListener('click', () => this.configPanel.classList.toggle('on'));
  }

  setHostil(on: boolean): void {
    this.hostilBtn.textContent = `HOSTIL: ${on ? 'ON' : 'OFF'}`;
    this.hostilBtn.classList.toggle('on', on);
  }

  setPuloAuto(on: boolean): void {
    this.puloBtn.textContent = `PULO AUTO: ${on ? 'ON' : 'OFF'}`;
    this.puloBtn.classList.toggle('on', on);
  }

  setCameraAuto(on: boolean): void {
    this.cameraBtn.textContent = `CÂMERA AUTO: ${on ? 'ON' : 'OFF'}`;
    this.cameraBtn.classList.toggle('on', on);
  }

  setVelocidade(v: number): void {
    const valor = Math.max(1, Math.min(1000, v));
    this.velocidadeValorEl.textContent = `${valor % 1 === 0 ? valor : valor.toFixed(1)}×`;
    const pos = Math.round((100 * Math.log10(valor)) / 3);
    if (this.velocidadeEl.value !== String(pos)) this.velocidadeEl.value = String(pos);
  }

  setRelogio(texto: string, lua: string): void {
    this.relogioEl.textContent = texto;
    this.luaEl.textContent = lua;
  }

  setParticulas(modo: 'auto' | 'ligado' | 'desligado'): void {
    const rotulo = modo === 'ligado' ? 'ON' : modo === 'desligado' ? 'OFF' : 'AUTO';
    this.particulasBtn.textContent = `PARTÍCULAS: ${rotulo}`;
    this.particulasBtn.classList.toggle('on', modo !== 'desligado');
  }

  setClimaForcado(rotulo: string | null): void {
    this.climaForcadoBtn.textContent = rotulo ? `CLIMA: ${rotulo}` : 'CLIMA: AUTO';
    this.climaForcadoBtn.classList.toggle('on', rotulo !== null);
  }

  /** T6: quantas edições do relevo existem e o resultado da última tentativa. */
  setRelevo(texto: string): void {
    if (this.relevoInfoEl) this.relevoInfoEl.textContent = texto;
  }

  setClima(texto: string): void {
    this.climaEl.textContent = texto;
  }

  setEnergia(v: number): void {
    this.energyEl.style.width = `${Math.max(0, Math.min(1, v)) * 100}%`;
    this.energyEl.style.background = v < 0.25 ? '#ef7c6a' : '#7ee06a';
  }

  setFps(v: number): void {
    this.fpsEl.textContent = `${v.toFixed(0)} fps`;
  }
}

/** O slider trabalha em escala logarítmica: posição 0–100 → 1× a 1000×. */
function velocidadeDoSlider(pos: number): number {
  const bruto = Math.pow(10, (Math.max(0, Math.min(100, pos)) / 100) * 3);
  const arredondado =
    bruto < 10 ? Math.round(bruto * 10) / 10 : bruto < 100 ? Math.round(bruto) : Math.round(bruto / 5) * 5;
  return Math.max(1, Math.min(1000, arredondado));
}
