/** A5d: gotas balísticas de caminhada. Só apresentação, não altera a água.
 * Pool e memória das patas reutilizados; coordenadas sempre em MUNDO. */
import { clamp01 } from './rng';

export const MAX_RESPINGOS = 96;
export const GRAVIDADE_RESPINGO = 7;
export interface PerfilRespingos { max: number; gotas: number }
export interface ContatoRespingo {
  x: number; y: number; z: number;
  /** Nível da lâmina local; null em seco/fora da janela. */
  nivel: number | null;
  leito: number;
}
export interface QuadroRespingos {
  tempo: number; x: number; z: number;
  andando: boolean; noAr: boolean;
  dirX?: number; dirZ?: number;
  contatos: ContatoRespingo[];
  corpo?: ContatoRespingo;
}

/** Níveis já na altura desenhada das lâminas; null é ausência de água.
 * A máscara contínua dos selos, não o centro da célula, esconde a água fixa. */
export function nivelContatoRespingo(q: {
  nivelFixo: number | null; nivelVivo: number | null;
  leito: number; pesoAguaEditavel: number;
}): number | null {
  const fixa = q.nivelFixo !== null && Number.isFinite(q.nivelFixo) ? q.nivelFixo : null;
  const viva = q.nivelVivo !== null && Number.isFinite(q.nivelVivo) ? q.nivelVivo : null;
  const peso = clamp01(q.pesoAguaEditavel);
  const nivel = fixa !== null && peso < 1
    ? viva !== null ? fixa + (viva - fixa) * peso : fixa
    : viva;
  return nivel !== null && Number.isFinite(q.leito) && nivel > q.leito + 0.015 ? nivel : null;
}

function molhado(c: ContatoRespingo): boolean {
  return c.nivel !== null && Number.isFinite(c.nivel) && c.nivel - c.leito > 0.015 &&
    Number.isFinite(c.x + c.y + c.z + c.leito);
}

/** Determinístico e independente de Math.random/DOM/GPU. */
export class RespingosAgua {
  readonly origens = new Float64Array(MAX_RESPINGOS * 3);
  private readonly velocidades = new Float64Array(MAX_RESPINGOS * 3);
  private readonly nascimentos = new Float64Array(MAX_RESPINGOS);
  private readonly vidas = new Float64Array(MAX_RESPINGOS);
  private readonly raios = new Float64Array(MAX_RESPINGOS);
  private readonly ys = new Float64Array(4);
  private readonly elevacoes = new Float64Array(4);
  private readonly baixos = new Float64Array(4);
  private readonly armadas = new Uint8Array(4);
  private readonly validas = new Uint8Array(4);
  /** O quadro anterior (tempo, x, z); tempo NaN = nenhum. */
  private antT = NaN;
  private antX = 0;
  private antZ = 0;
  /** O último deslocamento real do corpo, de onde sai a velocidade; NaN = nenhum. */
  private movT = NaN;
  private movX = 0;
  private movZ = 0;
  private vx = 0;
  private vz = 0;
  private temVelocidade = false;
  private distanciaCorpo = 0;
  private cursor = 0;
  /** Contador acumulado para verificação; não controla a apresentação. */
  emitidos = 0;

  get ativos(): number {
    let n = 0;
    for (const vida of this.vidas) if (vida > 0) n++;
    return n;
  }

  private expirar(tempo: number): void {
    for (let i = 0; i < MAX_RESPINGOS; i++) {
      if (tempo - this.nascimentos[i] >= this.vidas[i]) this.vidas[i] = 0;
    }
  }

  atualizar(q: QuadroRespingos, perfil: PerfilRespingos): void {
    if (!Number.isFinite(q.tempo + q.x + q.z)) return;
    const tem = !Number.isNaN(this.antT);
    const dt = tem ? q.tempo - this.antT : 0;
    const d = tem ? Math.hypot(q.x - this.antX, q.z - this.antZ) : 0;
    const salto = tem && (dt < 0 || dt > 0.25 || d > Math.max(0.8, dt * 6));
    if (tem && dt < 0) this.vidas.fill(0);
    this.expirar(q.tempo);
    const teto = Math.max(0, Math.min(MAX_RESPINGOS, Math.floor(perfil.max)));
    this.vidas.fill(0, teto); // Trocar para BAIXA corta também o pool já vivo.
    const continua = tem && !salto && q.andando && !q.noAr;
    // A sim anda a 60 Hz, mas o desenho pode ter quadros sem passo. Só medir
    // entre deslocamentos reais: dividir pelo dt de um render duplicaria U.
    if (!continua || Number.isNaN(this.movT) || q.tempo - this.movT > 0.25) {
      this.movT = q.tempo; this.movX = q.x; this.movZ = q.z;
      this.vx = this.vz = 0;
      this.temVelocidade = false;
    } else if (d > 1e-8 && dt > 0) {
      const intervalo = q.tempo - this.movT;
      if (intervalo > 0) {
        const vx = (q.x - this.movX) / intervalo, vz = (q.z - this.movZ) / intervalo;
        // 144 Hz não divide 60 Hz: o intervalo entre passos oscila. Filtro
        // ponderado pelo intervalo real evita transformar esse alias em força.
        const peso = this.temVelocidade ? 1 - Math.exp(-intervalo / 0.08) : 1;
        this.vx += (vx - this.vx) * peso;
        this.vz += (vz - this.vz) * peso;
        this.temVelocidade = true;
        this.movT = q.tempo; this.movX = q.x; this.movZ = q.z;
      }
    }
    const vx = this.vx, vz = this.vz;
    const velocidade = Math.min(2.5, Math.hypot(vx, vz));
    const pode = continua && dt > 0 && d > 1e-8 && velocidade > 0.08;
    for (let i = 0; i < 4; i++) {
      const c = q.contatos[i];
      if (!c || !Number.isFinite(c.y - c.leito)) { this.validas[i] = 0; continue; }
      const elevacao = c.y - c.leito;
      if (!continua || !this.validas[i]) {
        this.armadas[i] = 1;
        this.baixos[i] = elevacao;
      } else {
        this.baixos[i] = Math.min(this.baixos[i], elevacao);
        // A passada sobe/desce em relação ao leito, mesmo numa encosta.
        if (elevacao - this.baixos[i] > 0.035 && elevacao > this.elevacoes[i]) this.armadas[i] = 1;
        const descendo = dt > 0 && this.elevacoes[i] - elevacao > dt * 0.025;
        const cruzou = c.nivel !== null && this.ys[i] > c.nivel && c.y <= c.nivel;
        const pisou = elevacao <= 0.10;
        if (pode && this.armadas[i] && descendo && molhado(c) && c.y <= c.nivel! + 0.015 && (cruzou || pisou)) {
          this.rajada(c, vx, vz, velocidade, perfil, teto, q.tempo);
          this.armadas[i] = 0;
          this.baixos[i] = elevacao;
        }
      }
      this.ys[i] = c.y;
      this.elevacoes[i] = elevacao;
      this.validas[i] = 1;
    }
    // Corpo: a lâmina precisa INTERCEPTAR a barriga, não só a célula central
    // ter água. Pulsos espaçados por distância; parado na corrente não emite.
    const c = q.corpo;
    if (!continua || !c || !molhado(c) || c.nivel! < c.y) this.distanciaCorpo = 0;
    // Sem passo físico neste render, conserva a distância já percorrida.
    else if (pode) {
      this.distanciaCorpo += d;
      if (this.distanciaCorpo >= 0.45) {
        this.rajada(c, vx, vz, velocidade * 0.7, perfil, teto, q.tempo);
        this.distanciaCorpo %= 0.45;
      }
    }
    this.antT = q.tempo; this.antX = q.x; this.antZ = q.z;
  }

  private rajada(c: ContatoRespingo, vx: number, vz: number, velocidade: number,
    perfil: PerfilRespingos, teto: number, tempo: number): void {
    if (!teto) return;
    const n = Math.min(8, Math.max(0, Math.floor(perfil.gotas)));
    for (let j = 0; j < n; j++) {
      const i = this.cursor++ % teto, k = i * 3;
      // Leque irregular fixo: cada perfil mantém gotas altas e baixas.
      const fase = this.emitidos * 2.399963229728653;
      const forca = 0.65 + 0.35 * ((this.emitidos * 37 % 17) / 16);
      const vy = (1.05 + velocidade * 0.48) * forca;
      this.origens[k] = c.x;
      this.origens[k + 1] = c.nivel! + 0.012;
      this.origens[k + 2] = c.z;
      this.velocidades[k] = Math.cos(fase) * (0.45 + velocidade * 0.16) + vx * 0.22;
      this.velocidades[k + 1] = vy;
      this.velocidades[k + 2] = Math.sin(fase) * (0.45 + velocidade * 0.16) + vz * 0.22;
      this.nascimentos[i] = tempo;
      this.vidas[i] = 2 * vy / GRAVIDADE_RESPINGO;
      this.raios[i] = 0.035 + 0.017 * forca;
      this.emitidos++;
    }
  }

  /** Preenche buffers do desenho sem alocar: xyz + (diâmetro, opacidade).
   * Termina ao voltar ao nível de origem; não segue patas, câmera ou janela. */
  preencher(tempo: number, posicoes: Float32Array, formas: Float32Array): void {
    this.expirar(tempo);
    for (let i = 0; i < MAX_RESPINGOS; i++) {
      const k = i * 3, f = i * 2;
      if (!this.vidas[i]) { formas[f] = 0; formas[f + 1] = 0; continue; }
      const t = Math.max(0, tempo - this.nascimentos[i]);
      posicoes[k] = this.origens[k] + this.velocidades[k] * t;
      posicoes[k + 1] = this.origens[k + 1] + this.velocidades[k + 1] * t - GRAVIDADE_RESPINGO * t * t * 0.5;
      posicoes[k + 2] = this.origens[k + 2] + this.velocidades[k + 2] * t;
      formas[f] = this.raios[i] * 2;
      formas[f + 1] = Math.min(1, (1 - t / this.vidas[i]) * 5) * 0.82;
    }
  }
}
