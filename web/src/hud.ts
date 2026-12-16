import { PainelOpcoes } from './painel_opcoes';

export interface HudCallbacks {
  onPuloAuto(): void;
  onCameraAuto(): void;
  onVelocidade(v: number): void;
  /** Escala de resolução (0,5 a 1 do `dpr` do perfil); aplicada ao soltar o slider. */
  onResolucao(v: number): void;
  /** Sensibilidade do traço do dedo (0,5× a 3×). */
  onSensTraco(v: number): void;
  /** Liga/desliga as habilidades de teste (água, cratera, fogo, vento). */
  onHabilidades(): void;
  onClimaForcado(): void;
  onRecord(): void;
  onCopy(): void;
  /** Apaga as crateras e aterros guardados (recarrega o jogo). */
  onApagarRelevo(): void;
  /** Volta à tela de abertura para escolher outra semente (S1). */
  onTrocarSemente(): void;
  /** Perfil de qualidade: ALTA → MÉDIA → BAIXA. */
  onQualidade(): void;
  /** Opção de imagem: NORMAL → PIXEL 1/3 → AUTOMÁTICA. */
  onImagem(): void;
  /** Abre/fecha o painel de debug (o mesmo do `?debug=1`). */
  onPainelDebug(): void;
  /** Liga/desliga a espera da GPU na medição (só vale com o painel aberto). */
  onDebugGpu(): void;
  /** Teste do operador (L3.4, P2): câmera da sombra presa à grade de texels. */
  onSombraGrade(): void;
  /** Teste do operador (L3.5, P1): mapa de sombra guardado — OFF → 0,5 px → 1 px. */
  onSombraGuardada(): void;
}

/** HUD mínima: versão + FPS no topo, energia na base, opções escondidas. */
export class Hud {
  private readonly fpsEl = document.getElementById('fps')!;
  private readonly fpsPotencialEl = document.getElementById('fpsPotencial');
  private readonly debugPainelBtn = document.getElementById('debugPainel') as HTMLButtonElement | null;
  private readonly debugGpuBtn = document.getElementById('debugGpu') as HTMLButtonElement | null;
  private readonly sombraGradeBtn = document.getElementById('sombraGrade') as HTMLButtonElement | null;
  private readonly sombraGuardadaBtn = document.getElementById('sombraGuardada') as HTMLButtonElement | null;
  private readonly energyEl = document.getElementById('energy')!;
  private readonly puloBtn = document.getElementById('puloAuto') as HTMLButtonElement;
  private readonly cameraBtn = document.getElementById('cameraAuto') as HTMLButtonElement;
  private readonly velocidadeEl = document.getElementById('velocidade') as HTMLInputElement;
  private readonly velocidadeValorEl = document.getElementById('velocidadeValor')!;
  private readonly resolucaoEl = document.getElementById('resolucao') as HTMLInputElement | null;
  private readonly resolucaoValorEl = document.getElementById('resolucaoValor');
  private readonly sensTracoEl = document.getElementById('sensTraco') as HTMLInputElement | null;
  private readonly sensTracoValorEl = document.getElementById('sensTracoValor');
  private readonly habilidadesBtn = document.getElementById('habilidades') as HTMLButtonElement;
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
  private readonly qualidadeBtn = document.getElementById('qualidade') as HTMLButtonElement | null;
  private readonly imagemBtn = document.getElementById('imagem') as HTMLButtonElement | null;
  /** Painel ⚙: categorias recolhíveis, toque fora fecha ([painel_opcoes](./painel_opcoes.ts)). */
  readonly opcoes: PainelOpcoes;

  constructor(cb: HudCallbacks) {
    document.getElementById('relevoLimpar')?.addEventListener('click', cb.onApagarRelevo);
    document.getElementById('sementeTrocar')?.addEventListener('click', cb.onTrocarSemente);
    this.qualidadeBtn?.addEventListener('click', cb.onQualidade);
    this.imagemBtn?.addEventListener('click', cb.onImagem);
    this.debugPainelBtn?.addEventListener('click', cb.onPainelDebug);
    this.debugGpuBtn?.addEventListener('click', cb.onDebugGpu);
    this.sombraGradeBtn?.addEventListener('click', cb.onSombraGrade);
    this.sombraGuardadaBtn?.addEventListener('click', cb.onSombraGuardada);
    this.puloBtn.addEventListener('click', cb.onPuloAuto);
    this.cameraBtn.addEventListener('click', cb.onCameraAuto);
    this.habilidadesBtn.addEventListener('click', cb.onHabilidades);
    this.climaForcadoBtn.addEventListener('click', cb.onClimaForcado);
    this.velocidadeEl.addEventListener('input', () => {
      const v = velocidadeDoSlider(Number(this.velocidadeEl.value));
      this.setVelocidade(v);
      cb.onVelocidade(v);
    });
    // Arrastando, só o rótulo muda; o tamanho do desenho muda ao soltar
    // (`change`): cada troca refaz os alvos de render.
    this.resolucaoEl?.addEventListener('input', () => {
      if (this.resolucaoValorEl) this.resolucaoValorEl.textContent = `${Math.round(Number(this.resolucaoEl!.value) * 100)}%`;
    });
    this.resolucaoEl?.addEventListener('change', () => cb.onResolucao(Number(this.resolucaoEl!.value)));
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

  /** Rótulo do perfil de qualidade (`ROTULO_QUALIDADE`). */
  setQualidade(rotulo: string): void {
    if (this.qualidadeBtn) this.qualidadeBtn.textContent = `QUALIDADE: ${rotulo}`;
  }

  /** Rótulo da opção de imagem (`ModoImagem.rotulo`); acesa fora da Normal. */
  setImagem(rotulo: string, normal: boolean): void {
    if (!this.imagemBtn) return;
    this.imagemBtn.textContent = `IMAGEM: ${rotulo}`;
    this.imagemBtn.classList.toggle('on', !normal);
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

  /** `escala` 0,5–1; `dpr` o resultado no perfil atual (ex.: 75 % · 1,5×). */
  setResolucao(escala: number, dpr: number): void {
    if (this.resolucaoValorEl) {
      this.resolucaoValorEl.textContent = `${Math.round(escala * 100)}% · ${String(dpr).replace('.', ',')}×`;
    }
    const v = escala.toFixed(2);
    if (this.resolucaoEl && this.resolucaoEl.value !== v) this.resolucaoEl.value = v;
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

  setHabilidades(on: boolean): void {
    this.habilidadesBtn.textContent = `HABILIDADES DE TESTE: ${on ? 'ON' : 'OFF'}`;
    this.habilidadesBtn.classList.toggle('on', on);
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
}

/** O slider trabalha em escala logarítmica: posição 0–100 → 1× a 1000×. */
function velocidadeDoSlider(pos: number): number {
  const bruto = Math.pow(10, (Math.max(0, Math.min(100, pos)) / 100) * 3);
  const arredondado =
    bruto < 10 ? Math.round(bruto * 10) / 10 : bruto < 100 ? Math.round(bruto) : Math.round(bruto / 5) * 5;
  return Math.max(1, Math.min(1000, arredondado));
}
