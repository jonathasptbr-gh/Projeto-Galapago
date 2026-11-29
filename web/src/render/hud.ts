import type { Action } from '../sim/comunicacao';

export type SoundTone = 'chirp' | 'click' | 'calm';

export interface HudCallbacks {
  onSound(tone: SoundTone): void;
  onScanner(): void;
  onMute(): void;
}

const ACTION_LABEL: Record<Action, string> = {
  follow: 'segue o laser',
  hesitate: 'hesita',
  ignore: 'ignora',
  flee: 'foge',
  approach: 'se aproxima',
  jump: 'pula',
  calm: 'se acalma',
};

export class Hud {
  private readonly affBar = document.getElementById('affBar') as HTMLElement;
  private readonly affVal = document.getElementById('affVal') as HTMLElement;
  private readonly fearBar = document.getElementById('fearBar') as HTMLElement;
  private readonly curBar = document.getElementById('curBar') as HTMLElement;
  private readonly stressBar = document.getElementById('stressBar') as HTMLElement;
  private readonly personalityEl = document.getElementById('personality') as HTMLElement;
  private readonly logEl = document.getElementById('log') as HTMLElement;
  private readonly fpsEl = document.getElementById('fps') as HTMLElement;
  private readonly hintEl = document.getElementById('hint') as HTMLElement;
  private readonly scanBadge = document.getElementById('scanBadge') as HTMLElement;
  private readonly muteBtn = document.getElementById('muteBtn') as HTMLButtonElement;

  constructor(callbacks: HudCallbacks) {
    document.querySelectorAll<HTMLButtonElement>('[data-sound]').forEach((btn) => {
      btn.addEventListener('click', () => callbacks.onSound(btn.dataset.sound as SoundTone));
    });
    document.getElementById('scanBtn')?.addEventListener('click', callbacks.onScanner);
    this.muteBtn.addEventListener('click', callbacks.onMute);
  }

  setAffinity(value: number): void {
    const v = Math.round(value);
    this.affBar.style.width = `${Math.max(0, Math.min(100, v))}%`;
    this.affVal.textContent = String(v);
    this.affBar.className = v < 35 ? 'low' : v < 70 ? 'medium' : 'high';
  }

  setMood(fear: number, curiosity: number, stress: number): void {
    this.fearBar.style.width = `${Math.round(fear * 100)}%`;
    this.curBar.style.width = `${Math.round(curiosity * 100)}%`;
    this.stressBar.style.width = `${Math.round(stress * 100)}%`;
  }

  setPersonality(text: string): void {
    this.personalityEl.textContent = text;
  }

  log(action: Action, reason: string): void {
    this.note(`${ACTION_LABEL[action]} · ${reason}`);
  }

  note(text: string): void {
    const line = document.createElement('div');
    line.className = 'logline';
    line.textContent = text;
    this.logEl.prepend(line);
    while (this.logEl.children.length > 3) this.logEl.lastElementChild?.remove();
  }

  setFps(fps: number): void {
    this.fpsEl.textContent = `${fps.toFixed(0)} fps`;
  }

  setMuted(muted: boolean): void {
    this.muteBtn.textContent = muted ? 'SOM: OFF' : 'SOM: ON';
  }

  setScanner(on: boolean): void {
    document.body.classList.toggle('scanner', on);
    this.scanBadge.textContent = on ? 'SCANNER · leitura biológica' : '';
    this.scanBadge.style.opacity = on ? '1' : '0';
  }

  hideHint(): void {
    this.hintEl.classList.add('off');
  }

  hideLoading(): void {
    document.getElementById('loading')?.classList.add('off');
  }

  showError(message: string): void {
    const el = document.getElementById('loading');
    if (!el) return;
    el.classList.remove('off');
    el.classList.add('err');
    el.textContent = `ERRO\n${message}`;
  }
}
