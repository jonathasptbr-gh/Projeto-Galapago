import { PainelOpcoes } from './painel_opcoes';
import { GESTO_DA_HABILIDADE, HABILIDADES_GESTO, type Habilidade, type Seletor } from './sim/marca';

/** E2b: botão e nome de cada habilidade do seletor. */
const BOTAO_HABILIDADE: Record<Habilidade, { id: string; nome: string }> = {
  fogo: { id: 'habFogo', nome: 'FOGO' },
  cratera: { id: 'habCratera', nome: 'CRATERA' },
  agua: { id: 'habAgua', nome: 'ÁGUA' },
  vento: { id: 'habVento', nome: 'VENTO' },
};

export interface HudCallbacks {
  onPuloAuto(): void;
  onCameraAuto(): void;
  onVelocidade(v: number): void;
  /** Sensibilidade do traço do dedo (0,5× a 3×). */
  onSensTraco(v: number): void;
  /** E2b: liga/desliga uma habilidade do seletor (fogo, cratera, água, vento). */
  onHabilidade(h: Habilidade): void;
  onClimaForcado(): void;
  onRecord(): void;
  onCopy(): void;
  /** Apaga as crateras e aterros guardados (recarrega o jogo). */
  onApagarRelevo(): void;
  /** Volta à tela de abertura para escolher outra semente (S1). */
  onTrocarSemente(): void;
  /** MODO: NATURAL ↔ ARTÍSTICO (EM CONSTRUÇÃO). */
  onModo(): void;
  /** Abre/fecha o painel de debug (o mesmo do `?debug=1`). */
  onPainelDebug(): void;
  /** Liga/desliga a espera da GPU na medição (só vale com o painel aberto). */
  onDebugGpu(): void;
  /** Teste do operador (L3.4, P2): câmera da sombra presa à grade de texels. */
  onSombraGrade(): void;
  /** Teste do operador (L3.5, P1): mapa de sombra guardado — OFF → 0,5 px → 1 px. */
  onSombraGuardada(): void;
  /** Teste do operador (AC6b): teto da sombra guardada — SEM → 8 → 32 quadros. */
  onTetoSombra?(): void;
}

/** HUD mínima: versão + FPS no topo, energia na base, opções escondidas. */
export class Hud {
  private readonly fpsEl = document.getElementById('fps')!;
  private readonly fpsPotencialEl = document.getElementById('fpsPotencial');
  private readonly debugPainelBtn = document.getElementById('debugPainel') as HTMLButtonElement | null;
  private readonly debugGpuBtn = document.getElementById('debugGpu') as HTMLButtonElement | null;
  private readonly sombraGradeBtn = document.getElementById('sombraGrade') as HTMLButtonElement | null;
  private readonly sombraGuardadaBtn = document.getElementById('sombraGuardada') as HTMLButtonElement | null;
  private readonly tetoSombraBtn = document.getElementById('tetoSombra') as HTMLButtonElement | null;
  private readonly energyEl = document.getElementById('energy')!;
  private readonly puloBtn = document.getElementById('puloAuto') as HTMLButtonElement;
  private readonly cameraBtn = document.getElementById('cameraAuto') as HTMLButtonElement;
  private readonly velocidadeEl = document.getElementById('velocidade') as HTMLInputElement;
  private readonly velocidadeValorEl = document.getElementById('velocidadeValor')!;
  private readonly sensTracoEl = document.getElementById('sensTraco') as HTMLInputElement | null;
  private readonly sensTracoValorEl = document.getElementById('sensTracoValor');
  private readonly habilidadeBtns = HABILIDADES_GESTO.map((h) => ({ h, b: document.getElementById(BOTAO_HABILIDADE[h].id) as HTMLButtonElement | null }));
  private readonly climaForcadoBtn = document.getElementById('climaForcado') as HTMLButtonElement;
  private readonly relogioEl = document.getElementById('relogio')!;
  private readonly luaEl = document.getElementById('lua')!;
  private readonly dataEl = document.getElementById('data');
  private readonly climaEl = document.getElementById('clima')!;
  private readonly configBtn = document.getElementById('config') as HTMLButtonElement;
  private readonly configPanel = document.getElementById('configPanel')!;
  private readonly recordBtn = document.getElementById('record') as HTMLButtonElement;
  private readonly copyBtn = document.getElementById('copy') as HTMLButtonElement;
  private readonly relevoInfoEl = document.getElementById('relevoInfo');
  private readonly sementeInfoEl = document.getElementById('sementeInfo');
  private readonly modoBtn = document.getElementById('modo') as HTMLButtonElement | null;
  /** Painel ⚙: categorias recolhíveis, toque fora fecha ([painel_opcoes](./painel_opcoes.ts)). */
  readonly opcoes: PainelOpcoes;

  constructor(cb: HudCallbacks) {
    document.getElementById('relevoLimpar')?.addEventListener('click', cb.onApagarRelevo);
    document.getElementById('sementeTrocar')?.addEventListener('click', cb.onTrocarSemente);
    this.modoBtn?.addEventListener('click', cb.onModo);
    this.debugPainelBtn?.addEventListener('click', cb.onPainelDebug);
    this.debugGpuBtn?.addEventListener('click', cb.onDebugGpu);
    this.sombraGradeBtn?.addEventListener('click', cb.onSombraGrade);
    this.sombraGuardadaBtn?.addEventListener('click', cb.onSombraGuardada);
    if (cb.onTetoSombra) this.tetoSombraBtn?.addEventListener('click', cb.onTetoSombra);
    this.puloBtn.addEventListener('click', cb.onPuloAuto);
    this.cameraBtn.addEventListener('click', cb.onCameraAuto);
    for (const { h, b } of this.habilidadeBtns) b?.addEventListener('click', () => cb.onHabilidade(h));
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
    this.recordBtn.addEventListener('click', cb.onRecord);
    this.copyBtn.addEventListener('click', cb.onCopy);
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

  setSensTraco(v: number): void {
    if (this.sensTracoValorEl) this.sensTracoValorEl.textContent = `${v.toFixed(1).replace('.', ',')}×`;
    if (this.sensTracoEl && this.sensTracoEl.value !== v.toFixed(1)) this.sensTracoEl.value = v.toFixed(1);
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

  setHabilidades(s: Seletor): void {
    for (const { h, b } of this.habilidadeBtns) {
      if (!b) continue;
      b.textContent = `${BOTAO_HABILIDADE[h].nome} · ${GESTO_DA_HABILIDADE[h]}: ${s[h] ? 'ON' : 'OFF'}`;
      b.classList.toggle('on', s[h]);
    }
  }

  setClimaForcado(rotulo: string | null): void {
    this.climaForcadoBtn.textContent = rotulo ? `CLIMA: ${rotulo}` : 'CLIMA: AUTO';
    this.climaForcadoBtn.classList.toggle('on', rotulo !== null);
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

  setEnergia(v: number): void {
    this.energyEl.style.width = `${Math.max(0, Math.min(1, v)) * 100}%`;
    this.energyEl.style.background = v < 0.25 ? '#ef7c6a' : '#7ee06a';
  }

  setFps(v: number): void {
    this.fpsEl.textContent = `${v.toFixed(0)} fps`;
  }

  /** Fps potencial: quadros que caberiam por segundo sem o teto da tela. */
  setFpsPotencial(v: number | null): void {
    if (this.fpsPotencialEl) this.fpsPotencialEl.textContent = `potencial ${v === null ? '—' : Math.round(v)} fps`;
  }

  setPainelDebug(on: boolean): void {
    if (!this.debugPainelBtn) return;
    this.debugPainelBtn.textContent = `PAINEL DEBUG: ${on ? 'ON' : 'OFF'}`;
    this.debugPainelBtn.classList.toggle('on', on);
  }

  /** Espera da GPU: o botão só tem efeito com o painel aberto. */
  setDebugGpu(on: boolean, painelAberto: boolean): void {
    if (!this.debugGpuBtn) return;
    this.debugGpuBtn.textContent = `ESPERAR GPU: ${on ? 'ON' : 'OFF'}`;
    this.debugGpuBtn.classList.toggle('on', on);
    this.debugGpuBtn.disabled = !painelAberto;
  }

  setSombraGrade(on: boolean): void {
    if (!this.sombraGradeBtn) return;
    this.sombraGradeBtn.textContent = `SOMBRA NA GRADE: ${on ? 'ON' : 'OFF'}`;
    this.sombraGradeBtn.classList.toggle('on', on);
  }

  /** `null`: desligada; senão o atraso tolerado em px. */
  setSombraGuardada(atrasoPx: number | null): void {
    if (!this.sombraGuardadaBtn) return;
    const rotulo = atrasoPx === null ? 'OFF' : `${String(atrasoPx).replace('.', ',')} px`;
    this.sombraGuardadaBtn.textContent = `SOMBRA GUARDADA: ${rotulo}`;
    this.sombraGuardadaBtn.classList.toggle('on', atrasoPx !== null);
  }

  /** AC6b: o rótulo do teto da sombra guardada (`sombra_teto.rotuloTeto`). */
  setTetoSombra(rotulo: string): void {
    if (this.tetoSombraBtn) this.tetoSombraBtn.textContent = `TETO DA SOMBRA: ${rotulo}`;
  }
}

/** O slider trabalha em escala logarítmica: posição 0–100 → 1× a 1000×. */
function velocidadeDoSlider(pos: number): number {
  const bruto = Math.pow(10, (Math.max(0, Math.min(100, pos)) / 100) * 3);
  const arredondado =
    bruto < 10 ? Math.round(bruto * 10) / 10 : bruto < 100 ? Math.round(bruto) : Math.round(bruto / 5) * 5;
  return Math.max(1, Math.min(1000, arredondado));
}
