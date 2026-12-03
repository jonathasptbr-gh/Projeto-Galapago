/** Gerador T1 opt-in. Não substitui campo.ts nem a versão dos saves do jogo.
 * Datum único: h=0 cruza y=nivelMar. Perfis de diagnóstico, sem degraus.
 */
import cfg from '../../data/relevo.json';
import { MUNDO_CELULAS, SEMENTE_MUNDO, elevacao, umidade } from './campo';
import { fbm, smoothstep } from './ruido';

export type PerfilRelevo = keyof typeof cfg.perfis;
export const RESOLUCAO_RELEVO = cfg.resolucao;
export const NIVEL_MAR_RELEVO = cfg.nivelMar;
export const VERSAO_RELEVO = cfg.versao;

/** Hermite monótona (média harmônica das secantes). Não cria máximos extras
 * nem achata cada nó, ao contrário de smoothstep separado em cada faixa.
 */
export function alturaDoPerfil(h: number, perfil: PerfilRelevo): number {
  if (!Number.isFinite(h)) throw new Error('elevação não finita');
  const pontos = cfg.perfis[perfil];
  if (!pontos) throw new Error('perfil desconhecido');
  const ultimo = pontos.length - 1;
  if (h <= pontos[0][0]) return pontos[0][1];
  if (h >= pontos[ultimo][0]) return pontos[ultimo][1];
  let i = 0;
  while (h > pontos[i + 1][0]) i++;
  const secante = (k: number): number =>
    (pontos[k + 1][1] - pontos[k][1]) / (pontos[k + 1][0] - pontos[k][0]);
  const tangente = (k: number): number => {
    if (k === 0) return secante(0);
    if (k === ultimo) return secante(ultimo - 1);
    const a = secante(k - 1), b = secante(k);
    return a * b <= 0 ? 0 : 2 * a * b / (a + b);
  };
  const [x0, y0] = pontos[i], [x1, y1] = pontos[i + 1];
  const d = x1 - x0, t = (h - x0) / d, t2 = t * t, t3 = t2 * t;
  return (2 * t3 - 3 * t2 + 1) * y0 + (t3 - 2 * t2 + t) * d * tangente(i) +
    (-2 * t3 + 3 * t2) * y1 + (t3 - t2) * d * tangente(i + 1);
}

/** Coordenadas reais, inclusive negativas. A faixa externa amortece o campo
 * antes do limite legado de elevacao(): warp limitado à faixa útil para não
 * atravessar aquele corte. Fora: fundo oceânico, não parede na borda.
 */
export function elevacaoRelevo(x: number, z: number, semente = SEMENTE_MUNDO): number {
  if (![x, z].every(Number.isFinite) || !Number.isInteger(semente)) throw new Error('coordenada/semente inválida');
  const borda = MUNDO_CELULAS / 2 - 1 - Math.max(Math.abs(x), Math.abs(z));
  if (borda <= 0) return -1;
  const mistura = smoothstep(0, cfg.bordaOceano, borda);
  const amp = Math.min(cfg.warp.amplitude, borda * 0.5);
  const dx = (fbm(x / cfg.warp.escala, z / cfg.warp.escala, (semente + 8101) | 0, 2) - 0.5) * 2 * amp;
  const dz = (fbm(x / cfg.warp.escala, z / cfg.warp.escala, (semente + 9103) | 0, 2) - 0.5) * 2 * amp;
  return -1 + (elevacao(x + dx, z + dz, semente) + 1) * mistura;
}

export function alturaProcedural(x: number, z: number, semente = SEMENTE_MUNDO, perfil: PerfilRelevo = 'referencia'): number {
  return alturaDoPerfil(elevacaoRelevo(x, z, semente), perfil);
}

/** Materiais da prévia: praia, montanha, floresta, planície (ordem legada).
 * Sem rótulo dominante nem teste binário de drenagem. A areia sob o mar
 * mantém a interpolação da costa bem definida; oceano não é um material.
 * Ecologia/drenagem e material por declive definitivo ficam para T2/T4/T5.
 */
export function pesosRelevo(x: number, z: number, h: number, semente = SEMENTE_MUNDO): number[] {
  const praia = 1 - smoothstep(0.02, 0.14, h);
  const montanha = smoothstep(0.48, 0.64, h) * (1 - praia);
  const floresta = (1 - praia - montanha) * smoothstep(0.42, 0.58, umidade(x, z, h, semente)) *
    (1 - smoothstep(0.52, 0.70, h));
  return [praia, montanha, floresta, Math.max(0, 1 - praia - montanha - floresta)];
}

/** RGBA8 com soma EXATA 255 (restos maiores recebem os bytes restantes). */
export function pesosEmBytes(pesos: readonly number[]): number[] {
  const soma = pesos.reduce((a, b) => a + b, 0);
  if (pesos.length !== 4 || !pesos.every((v) => Number.isFinite(v) && v >= 0) || !Number.isFinite(soma) || soma <= 0) {
    throw new Error('pesos inválidos');
  }
  const exatos = pesos.map((p) => p / soma * 255), bytes = exatos.map(Math.floor);
  const ordem = [0, 1, 2, 3].sort((a, b) => (exatos[b] - bytes[b]) - (exatos[a] - bytes[a]) || a - b);
  const falta = 255 - bytes.reduce((a, b) => a + b, 0);
  for (let i = 0; i < falta; i++) bytes[ordem[i]]++;
  return bytes;
}
