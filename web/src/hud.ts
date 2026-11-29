export interface CorpoHud {
  emRota: boolean;
  barrado: boolean;
  subsolo: boolean;
  trote: boolean;
  ataque: string;
  carregando: boolean;
  carga: number;
  cargaTiroS: number;
  energia: number;
  correndo: boolean;
  atordoado: boolean;
}

export interface HudCallbacks {
  onHostil(): void;
  onPuloAuto(): void;
  onCarga(segundos: number): void;
}

export class Hud {
  private readonly stateEl = document.getElementById('state')!;
  private readonly layerEl = document.getElementById('layer')!;
  private readonly noteEl = document.getElementById('note')!;
  private readonly energyEl = document.getElementById('energy')!;
  private readonly chargeEl = document.getElementById('charge')!;
  private readonly fpsEl = document.getElementById('fps')!;
  private readonly hostilBtn = document.getElementById('hostil') as HTMLButtonElement;
  private readonly puloBtn = document.getElementById('puloAuto') as HTMLButtonElement;
  private readonly configBtn = document.getElementById('config') as HTMLButtonElement;
  private readonly configPanel = document.getElementById('configPanel')!;
  private readonly slider = document.getElementById('chargeSlider') as HTMLInputElement;
  private readonly chargeVal = document.getElementById('chargeVal')!;

  constructor(cb: HudCallbacks) {
    this.hostilBtn.addEventListener('click', cb.onHostil);
    this.puloBtn.addEventListener('click', cb.onPuloAuto);
    this.configBtn.addEventListener('click', () => this.configPanel.classList.toggle('on'));
    this.slider.addEventListener('input', () => {
      const v = Number(this.slider.value);
      this.chargeVal.textContent = `${v.toFixed(2).replace('.', ',')} s`;
      cb.onCarga(v);
    });
  }

  setHostil(on: boolean): void {
    this.hostilBtn.textContent = `HOSTIL: ${on ? 'ON' : 'OFF'}`;
    this.hostilBtn.classList.toggle('on', on);
  }

  setPuloAuto(on: boolean): void {
    this.puloBtn.textContent = `PULO AUTO: ${on ? 'ON' : 'OFF'}`;
    this.puloBtn.classList.toggle('on', on);
  }

  setCargaTiro(s: number): void {
    this.slider.value = String(s);
    this.chargeVal.textContent = `${s.toFixed(2).replace('.', ',')} s`;
  }

  setState(c: CorpoHud): void {
    const modo = c.subsolo ? 'SUBSOLO' : c.atordoado ? 'ATORDOADA' : c.ataque ? `GOLPE: ${c.ataque}` : c.carregando ? 'CARREGANDO' : c.barrado ? 'BARREIRA' : c.emRota ? (c.trote ? 'TROTE' : 'CAMINHADA') : 'PARADA';
    this.stateEl.textContent = modo;
    this.layerEl.textContent = `${c.correndo ? 'SPRINT' : c.trote ? 'TROTE' : 'PASSO'} · energia ${(c.energia * 100) | 0}%`;
    this.energyEl.style.width = `${Math.max(0, Math.min(1, c.energia)) * 100}%`;
    this.chargeEl.style.width = `${Math.max(0, Math.min(1, c.carga)) * 100}%`;
  }

  note(text: string): void {
    this.noteEl.textContent = text;
  }

  setFps(v: number): void {
    this.fpsEl.textContent = `${v.toFixed(0)} fps`;
  }
}
