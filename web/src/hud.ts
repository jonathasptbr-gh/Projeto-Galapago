export interface HudStats {
  fps: number;
  ms: number;
  calls: number;
  triangles: number;
  width: number;
  height: number;
  cssW: number;
  cssH: number;
  dpr: number;
  gpu: string;
}

export type Action =
  | 'bench'
  | 'bench60'
  | 'pixel'
  | 'shadow'
  | 'res'
  | 'msaa'
  | 'dpr'
  | 'copy';

export class Hud {
  private readonly fpsEl = document.getElementById('fps')!;
  private readonly msEl = document.getElementById('ms')!;
  private readonly resEl = document.getElementById('res')!;
  private readonly callsEl = document.getElementById('calls')!;
  private readonly gpuEl = document.getElementById('gpu')!;
  private readonly reportEl = document.getElementById('report')!;
  private readonly benchResultEl = document.getElementById('benchResult')!;
  private readonly buttons = new Map<Action, HTMLButtonElement>();
  private readonly hint = document.getElementById('hint')!;

  constructor(onAction: (action: Action) => void) {
    document.querySelectorAll<HTMLButtonElement>('#panel button').forEach((btn) => {
      const act = btn.dataset.act as Action;
      this.buttons.set(act, btn);
      btn.addEventListener('click', () => onAction(act));
    });
  }

  setStats(s: HudStats): void {
    this.fpsEl.textContent = s.fps.toFixed(1);
    this.msEl.textContent = s.ms.toFixed(1);
    this.resEl.textContent = `${s.width}×${s.height} · canvas ${s.cssW}×${s.cssH} · dpr ${s.dpr}`;
    this.callsEl.textContent = `${s.calls} calls · ${s.triangles.toLocaleString('pt-BR')} tris`;
    this.gpuEl.textContent = s.gpu;
  }

  setButton(action: Action, label: string): void {
    const btn = this.buttons.get(action);
    if (btn) btn.textContent = label;
  }

  setBench(label: string): void {
    this.setButton('bench', label);
  }

  setBenchResult(text: string): void {
    this.benchResultEl.textContent = text;
  }

  setReport(text: string, show = true): void {
    this.reportEl.textContent = text;
    this.reportEl.classList.toggle('on', show);
  }

  toggleReport(): boolean {
    this.reportEl.classList.toggle('on');
    return this.reportEl.classList.contains('on');
  }

  hideHint(): void {
    this.hint.classList.add('off');
  }

  showError(message: string): void {
    const el = document.getElementById('loading');
    if (!el) return;
    el.classList.remove('off');
    el.classList.add('err');
    el.textContent = message;
  }

  hideLoading(): void {
    document.getElementById('loading')?.classList.add('off');
  }
}
