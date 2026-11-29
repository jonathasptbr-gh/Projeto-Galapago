export interface HudCallbacks {
  onHostil(): void;
  onPuloAuto(): void;
  onCameraAuto(): void;
  onTempoAcelerado(): void;
  onRecord(): void;
  onCopy(): void;
}

/** HUD mínima: versão + FPS no topo, energia na base, opções escondidas. */
export class Hud {
  private readonly fpsEl = document.getElementById('fps')!;
  private readonly energyEl = document.getElementById('energy')!;
  private readonly hostilBtn = document.getElementById('hostil') as HTMLButtonElement;
  private readonly puloBtn = document.getElementById('puloAuto') as HTMLButtonElement;
  private readonly cameraBtn = document.getElementById('cameraAuto') as HTMLButtonElement;
  private readonly tempoBtn = document.getElementById('tempoAcelerado') as HTMLButtonElement;
  private readonly relogioEl = document.getElementById('relogio')!;
  private readonly luaEl = document.getElementById('lua')!;
  private readonly climaEl = document.getElementById('clima')!;
  private readonly configBtn = document.getElementById('config') as HTMLButtonElement;
  private readonly configPanel = document.getElementById('configPanel')!;
  private readonly recordBtn = document.getElementById('record') as HTMLButtonElement;
  private readonly copyBtn = document.getElementById('copy') as HTMLButtonElement;

  constructor(cb: HudCallbacks) {
    this.hostilBtn.addEventListener('click', cb.onHostil);
    this.puloBtn.addEventListener('click', cb.onPuloAuto);
    this.cameraBtn.addEventListener('click', cb.onCameraAuto);
    this.tempoBtn.addEventListener('click', cb.onTempoAcelerado);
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

  setTempoAcelerado(on: boolean): void {
    this.tempoBtn.textContent = `TEMPO ACELERADO: ${on ? 'ON' : 'OFF'}`;
    this.tempoBtn.classList.toggle('on', on);
  }

  setRelogio(texto: string, lua: string): void {
    this.relogioEl.textContent = texto;
    this.luaEl.textContent = lua;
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
