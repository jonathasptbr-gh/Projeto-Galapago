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
  planejando: boolean;
  miraFinal: string;
  rotaT: number;
  totalRota: number;
  autonomia: string;
  noAr: boolean;
  habilidade: boolean;
}

export interface InimigoHud {
  estado: string;
  acao: string;
  preparando: boolean;
  progresso: number;
  oculto: boolean;
  hostil: boolean;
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
  private readonly enemyEl = document.getElementById('enemy')!;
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

  setState(c: CorpoHud, inimigo?: InimigoHud): void {
    const pct = Math.round((100 * Math.min(c.rotaT, c.totalRota)) / Math.max(c.totalRota, 0.001));
    const modo = c.subsolo
      ? 'SUBSOLO'
      : c.atordoado
        ? 'ATORDOADA'
        : c.ataque
          ? `GOLPE: ${c.ataque}`
          : c.carregando
            ? `CARREGANDO ${(c.carga * 100) | 0}%`
            : c.barrado
              ? `BARREIRA (${pct}%)`
              : c.emRota
                ? `${c.trote ? 'TROTE' : 'CAMINHADA'} (${pct}%)`
                : `AUTONOMIA: ${c.autonomia}`;
    this.stateEl.textContent = modo + (c.planejando ? ' · DESENHANDO' : '');
    const alvo = c.miraFinal ? ` · alvo ${c.miraFinal}` : '';
    const ar = c.noAr ? ' · no ar' : '';
    const hab = c.habilidade ? ' · habilidade' : '';
    this.layerEl.textContent = `${c.correndo ? 'SPRINT' : c.trote ? 'TROTE' : 'PASSO'} · energia ${(c.energia * 100) | 0}%${alvo}${ar}${hab}`;
    this.energyEl.style.width = `${Math.max(0, Math.min(1, c.energia)) * 100}%`;
    this.energyEl.style.background = c.energia < 0.25 ? '#ef7c6a' : '#7ee06a';
    this.chargeEl.style.width = `${Math.max(0, Math.min(1, c.carga)) * 100}%`;
    if (inimigo) {
      this.enemyEl.textContent = inimigo.preparando
        ? `inimigo: PREPARANDO ${inimigo.acao.toUpperCase()} (${Math.round(inimigo.progresso * 100)}%)`
        : inimigo.oculto
          ? 'inimigo: ESCONDIDO'
          : inimigo.hostil
            ? `inimigo: HOSTIL · ${inimigo.estado}`
            : `inimigo: ${inimigo.estado}`;
    } else {
      this.enemyEl.textContent = '';
    }
  }

  note(text: string): void {
    this.noteEl.textContent = text;
  }

  setFps(v: number): void {
    this.fpsEl.textContent = `${v.toFixed(0)} fps`;
  }
}
