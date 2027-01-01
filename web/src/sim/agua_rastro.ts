/**
 * O V DO ANIMAL NA ÁGUA — regras puras.
 *
 * O V do animal sai dos epicentros do rastro (`sim/agua_fluidez`). Cada um abre um
 * círculo; a borda comum desses círculos (a envoltória) são dois braços. Aqui
 * se acha, por epicentro, o ponto em que o círculo toca cada braço; o shader
 * liga os pontos vizinhos e desenha neles a crista e a espuma. Por isso o
 * braço é uma linha só, curva junto com o caminho, e não uma fila de arcos.
 */
import {
  ANDOU_RASTRO, MAX_EPICENTROS_AGUA, PASSO_EPICENTRO, VIDA_EPICENTRO, velocidadeOndaRastro, type EpicentroAgua,
} from './agua_fluidez';
import { clamp01, smoothstep } from './rng';

/** Meia largura do corpo na água, no porte 1: onde os braços nascem (u). */
export const BRACO_NASCE = 0.13;
/** Dois epicentros além disto (u) ou deste intervalo (s) não são o mesmo braço. */
const BRACO_VAO = 3 * PASSO_EPICENTRO;
const BRACO_INTERVALO = 2.5;

/** O que o shader lê: por entrada, `pontos` (vec4) e `info` (vec2). */
export interface RastroNaTela {
  /** Anel (`info.x` < 0): x, z. Braço (`info.x` ≥ 0): o ponto do braço esquerdo (x, z) e o do direito. */
  readonly pontos: Float32Array;
  /** Força (negativa no anel; 0 no braço: não se liga ao anterior) e idade (s). */
  readonly info: Float32Array;
  /** O quanto cada braço vai para o lado com quem nada (x, z, em m); no anel, 0. */
  readonly balanco: Float32Array;
  /** Entradas em uso: primeiro os anéis, depois os braços, do mais velho ao mais novo. */
  n: number;
  /** Círculo (x, z, raio) que cobre os braços com a folga do desenho; raio < 0: nenhum. */
  readonly caixa: [number, number, number];
}

export function criarRastroNaTela(): RastroNaTela {
  return { pontos: new Float32Array(MAX_EPICENTROS_AGUA * 4), info: new Float32Array(MAX_EPICENTROS_AGUA * 2), balanco: new Float32Array(MAX_EPICENTROS_AGUA * 2), n: 0, caixa: [0, 0, -1] };
}

/** Faixa (u) em volta da linha do braço em que ainda há crista ou espuma. */
export const BRACO_FOLGA = 0.75;

/** O ponto do braço de cada lado do epicentro `e` na idade dada: [xE, zE, xD, zD]. */
export function pontosDoBraco(e: EpicentroAgua, idade: number): [number, number, number, number] {
  const v = Math.hypot(e.dx, e.dz), ux = e.dx / v, uz = e.dz / v;
  const c = velocidadeOndaRastro(v), cos = Math.min(1, c / v), sen = Math.sqrt(1 - cos * cos);
  const raio = BRACO_NASCE * (e.porte ?? 1) + c * idade;
  // A água leva o rastro com a corrente do lugar em que ele nasceu.
  const x = e.x + (e.correnteX ?? 0) * idade + ux * cos * raio, z = e.z + (e.correnteZ ?? 0) * idade + uz * cos * raio;
  return [x - uz * sen * raio, z + ux * sen * raio, x + uz * sen * raio, z - ux * sen * raio];
}

/** Tira as quinas dos braços: cada ponto do meio vai à média dele com os vizinhos, duas vezes. As pontas ficam. */
export function suavizarBracos(r: RastroNaTela): void {
  for (let vez = 0; vez < 2; vez++) {
    const antes = [0, 0, 0, 0];
    for (let i = 0; i < r.n; i++) {
      // Ligado ao anterior e com o seguinte ligado a ele.
      const meio = r.info[i * 2] > 0 && i + 1 < r.n && r.info[i * 2 + 2] > 0;
      for (let c = 0; c < 4; c++) {
        const k = i * 4 + c, v = r.pontos[k];
        if (meio) r.pontos[k] = 0.25 * antes[c] + 0.5 * v + 0.25 * r.pontos[k + 4];
        antes[c] = v;
      }
    }
  }
}

/** Os braços vão para o lado com a cabeça de quem nada ondulando. Depois de alisar: a onda tem só uns três pontos, e alisada sumiria. */
export function balancarBracos(r: RastroNaTela): void {
  let maior = 0;
  for (let i = 0; i < r.n; i++) {
    const x = r.balanco[i * 2], z = r.balanco[i * 2 + 1];
    if (!x && !z) continue;
    for (const c of [0, 2]) { r.pontos[i * 4 + c] += x; r.pontos[i * 4 + c + 1] += z; }
    maior = Math.max(maior, Math.hypot(x, z));
  }
  if (r.caixa[2] >= 0) r.caixa[2] += maior;
}

/** O nado dela para o desenho: o rumo na água (x, z) e quanto ela nada (0..1). Um só por quadro, e muda aos poucos. */
export interface Nado { x: number; z: number; quanto: number; tempo: number }
export const criarNado = (): Nado => ({ x: 0, z: 1, quanto: 0, tempo: 0 });
/** Em quanto tempo (s) o nado chega perto do de agora. */
const NADO_MUDA = 0.07;
/**
 * Leva `n` ao nado do instante `tempo`. Sem ponta ela parou: `quanto` baixa e o rumo fica, que a espuma ainda está atrás.
 * Com a força da ponta, e não a do último epicentro, frear não a faz nadar de novo. Fora da água (`molhada`), no meio do
 * pulo, ele espera: o contorno não pisca no pouso.
 */
export function avancarNado(n: Nado, ponta: EpicentroAgua | null, molhada: boolean, tempo: number): void {
  const dt = tempo - n.tempo, k = dt < 0 || dt > 0.5 ? 1 : 1 - Math.exp(-dt / NADO_MUDA), v = ponta ? Math.hypot(ponta.dx, ponta.dz) : 0;
  n.tempo = tempo;
  if (!molhada) return;
  n.quanto += ((ponta ? smoothstep(0.48, 0.83, ponta.forca) : 0) - n.quanto) * k;
  if (!ponta || v < 1e-4) return;
  n.x += (ponta.dx / v - n.x) * k;
  n.z += (ponta.dz / v - n.z) * k;
}

/** Quantos passos de rastro o corte da lista leva para apagar o mais velho. */
const CORTE_PASSOS = 3;
/** Quanto do caminho até o próximo epicentro já foi andado (0..1), pelo mais novo da lista. */
export function fracaoDoPasso(novo: EpicentroAgua | undefined, tempo: number): number {
  return novo ? Math.min(1, (Math.hypot(novo.dx, novo.dz) * Math.max(0, tempo - novo.t0)) / PASSO_EPICENTRO) : 0;
}
/** O peso (0..1) do epicentro de ordem `ordem` (0: o mais novo) numa lista de `limite`: chega a 0 quando ele sai dela. */
export function pesoNoCorte(ordem: number, fracao: number, limite: number): number {
  return clamp01((limite - ordem - fracao) / Math.min(CORTE_PASSOS, Math.max(1, limite / 2)));
}

/** Vagas da lista só dos anéis (ação, peixe, sapo): fixas, para a onda que entra ou sai não encurtar os braços de uma vez. */
const vagasDoAnel = (max: number): number => Math.min(4, Math.floor(max / 3));

/** São vizinhos do mesmo rastro (e não dois rastros, antes e depois de sair da água)? */
const junto = (a: EpicentroAgua, b: EpicentroAgua): boolean =>
  Math.hypot(b.x - a.x, b.z - a.z) <= BRACO_VAO && Math.abs(b.t0 - a.t0) <= BRACO_INTERVALO;

/**
 * Enche `saida` com o rastro no instante `tempo`. `epicentros` do mais velho
 * ao mais novo; `ponta` é o corpo agora: o braço acaba nele, sem andar aos
 * saltos de um epicentro ao outro. A ação (mergulho, pouso, peixe) é anel.
 */
export function rastroNaTela(
  epicentros: readonly EpicentroAgua[], ponta: EpicentroAgua | null, tempo: number, teto: number, saida: RastroNaTela,
): RastroNaTela {
  const max = Math.max(0, Math.min(MAX_EPICENTROS_AGUA, Math.floor(teto)));
  const passos = epicentros.filter((e) => e.tipo !== 'acao'), fracao = fracaoDoPasso(passos[passos.length - 1], tempo);
  const doAnel = vagasDoAnel(max), doPasso = max - doAnel;
  const ultimos = (l: readonly EpicentroAgua[], n: number): EpicentroAgua[] => l.slice(Math.max(0, l.length - n))
    .filter((e) => tempo - e.t0 > -1e-6 && tempo - e.t0 < VIDA_EPICENTRO);
  // As ondas dos bichos vêm no fim da lista, seja qual for a idade: ficam as mais novas, e o anel do mergulho dela entre elas.
  const aneis = ultimos(epicentros.filter((e) => e.tipo === 'acao').sort((a, b) => a.t0 - b.t0), doAnel);
  // A vaga da ponta fica guardada também com ela parada: senão um passo velho voltaria.
  const doCorpo = ponta && max > 0 ? [ponta] : [], bracos = [...ultimos(passos, Math.max(0, doPasso - 1)), ...ultimos(doCorpo, 1)];
  const { pontos, info, balanco, caixa } = saida;
  // A ponta velha não se liga a ninguém (força 0): o corte acaba um epicentro antes dela.
  const limite = doPasso - 2;
  let n = 0;
  for (const e of aneis) {
    pontos.set([e.x, e.z, 0, 0], n * 4);
    info.set([-e.forca, tempo - e.t0], n * 2);
    balanco.fill(0, n * 2, n * 2 + 2);
    n++;
  }
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  let anterior: EpicentroAgua | null = null;
  for (const [i, e] of bracos.entries()) {
    const v = Math.hypot(e.dx, e.dz), lado = (e.balanco ?? 0) / v;
    if (!(v > ANDOU_RASTRO)) continue;
    balanco.set([-e.dz * lado, e.dx * lado], n * 2);
    const idade = Math.max(0, tempo - e.t0), p = pontosDoBraco(e, idade);
    pontos.set(p, n * 4);
    const forca = e.forca * (e === ponta ? 1 : pesoNoCorte(bracos.length - 1 - i - doCorpo.length, fracao, limite));
    info.set([anterior && junto(anterior, e) ? Math.max(1e-3, forca) : 0, idade], n * 2);
    n++;
    anterior = e;
    x0 = Math.min(x0, p[0], p[2]); x1 = Math.max(x1, p[0], p[2]);
    z0 = Math.min(z0, p[1], p[3]); z1 = Math.max(z1, p[1], p[3]);
  }
  saida.n = n;
  if (anterior) {
    caixa[0] = (x0 + x1) / 2;
    caixa[1] = (z0 + z1) / 2;
    caixa[2] = Math.hypot(x1 - x0, z1 - z0) / 2 + BRACO_FOLGA;
  } else caixa.fill(0, 0, 2)[2] = -1;
  return saida;
}
