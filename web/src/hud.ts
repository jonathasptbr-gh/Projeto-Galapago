export interface HudCallbacks {
  onHostil(): void;
  onPuloAuto(): void;
  onRecord(): void;
  onCopy(): void;
}

/** HUD mínima: versão + FPS no topo, energia na base, opções escondidas. */
export class Hud {
  private readonly fpsEl = document.getElementById('fps')!;
  private readonly energyEl = document.getElementById('energy')!;
  private readonly hostilBtn = document.getElementById('hostil') as HTMLButtonElement;
  private readonly puloBtn = document.getElementById('puloAuto') as HTMLButtonElement;
  private readonly configBtn = document.getElementById('config') as HTMLButtonElement;
  private readonly configPanel = document.getElementById('configPanel')!;
  private readonly recordBtn = document.getElementById('record') as HTMLButtonElement;
  private readonly copyBtn = document.getElementById('copy') as HTMLButtonElement;

  constructor(cb: HudCallbacks) {
    this.hostilBtn.addEventListener('click', cb.onHostil);
    this.puloBtn.addEventListener('click', cb.onPuloAuto);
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

  setEnergia(v: number): void {
    this.energyEl.style.width = `${Math.max(0, Math.min(1, v)) * 100}%`;
    this.energyEl.style.background = v < 0.25 ? '#ef7c6a' : '#7ee06a';
  }

  setFps(v: number): void {
    this.fpsEl.textContent = `${v.toFixed(0)} fps`;
  }
}
