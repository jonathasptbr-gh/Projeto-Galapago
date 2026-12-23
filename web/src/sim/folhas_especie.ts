/**
 * FOLHAS POR ESPÉCIE (R35, R32) — LÓGICA PURA: o que a árvore faz com a folha
 * no outono e no inverno. A tabela é `folhagens` de `dados/flora_especies.json`,
 * uma linha por variante da malha: a perene fica verde, a semiperene perde uma
 * parte, a caducifólia fica nua, e a faia e o carvalho novos seguram parte da
 * folha seca. O desenho (`folhagem_view`), a sombra, a folha no ar, a
 * cobertura da copa e a folha no chão leem daqui.
 */
import registroFlora from '../../../dados/flora_especies.json';
import { ehRegistro, fracao, registro, triplo } from './cfg';
import { FORMAS_DE_FOLHA, type FormaDeFolha } from './folha_cartao';
import { desfolhaGradual, paletaDaEstacao, type FolhagemCfg, type PaletaFolhagem } from './folhagem';
import { hash2 } from './mapa/ruido';
import { smoothstep } from './rng';

/** Botão FOLHA NO INVERNO: a tabela, ou a regra de antes (só a conífera guarda a folha). */
export const FOLHA_POR_ESPECIE = { ligada: true };

export type TipoDeFolha = 'caduca' | 'semiperene' | 'perene';

export interface FolhagemDaEspecie {
  /** O lugar na lista `FOLHAGENS` (o número que viaja nos buffers). */
  indice: number;
  especie: string;
  variante: number;
  /** A espécie real que a malha representa. */
  nome: string;
  folha: TipoDeFolha;
  /** A fração da copa que cai (0 na perene, 1 na caduca). */
  cai: number;
  /** A parte das folhas que cairiam e a árvore NOVA segura, secas. */
  retemNova: number;
  /** Começo e fim da queda na fração do ano; `null`: a de `desfolhaGradual`. */
  janela: readonly [number, number] | null;
  /** As cores próprias por estação (linear); `null`: as de `folhagem.json`. */
  cores: readonly (Pick<PaletaFolhagem, 'cor_a' | 'cor_b'> & { mistura: number | null } | null)[];
  /** As cores da folha que cai (linear; no JSON, sRGB); vazia na perene. */
  seca: readonly (readonly [number, number, number])[];
  /** O desenho da folha no chão. */
  forma: FormaDeFolha;
}

const ESTACOES = ['primavera', 'verao', 'outono', 'inverno'] as const;

/** `#rrggbb` (sRGB) em linear. */
function corLinear(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  const canal = (v: number): number => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  return [canal(((n >> 16) & 255) / 255), canal(((n >> 8) & 255) / 255), canal((n & 255) / 255)];
}

function ler(especie: string, variante: number, indice: number, bruto: unknown): FolhagemDaEspecie {
  const r = registro(bruto) ?? {};
  const folha: TipoDeFolha = r.folha === 'perene' || r.folha === 'semiperene' ? r.folha : 'caduca';
  const janela = Array.isArray(r.janela) ? r.janela : null;
  return {
    indice, especie, variante,
    nome: String(r.nome ?? especie),
    folha,
    cai: folha === 'perene' ? 0 : folha === 'caduca' ? 1 : fracao(r.cai, 0.5),
    retemNova: fracao(r.retem_nova, 0),
    janela: janela ? [fracao(janela[0], 0.52), fracao(janela[1], 0.74)] : null,
    cores: ESTACOES.map((e) => {
      const c = r[e];
      return ehRegistro(c)
        ? { cor_a: triplo(c.cor_a, [0, 0, 0]), cor_b: triplo(c.cor_b, [0, 0, 0]), mistura: typeof c.mistura === 'number' ? c.mistura : null }
        : null;
    }),
    seca: Array.isArray(r.seca) ? r.seca.map((h) => corLinear(String(h))) : [],
    forma: FORMAS_DE_FOLHA.find((x) => x === r.forma) ?? 'oval',
  };
}

const TABELA: Record<string, FolhagemDaEspecie[]> = {};
/** Todas as linhas da tabela, na ordem do JSON. */
export const FOLHAGENS: readonly FolhagemDaEspecie[] = Object.entries(registroFlora.folhagens as Record<string, unknown[]>)
  .flatMap(([especie, linhas]) => linhas.map((bruto, variante) => ({ especie, variante, bruto })))
  .map(({ especie, variante, bruto }, i) => ler(especie, variante, i, bruto));
for (const f of FOLHAGENS) (TABELA[f.especie] ??= []).push(f);

const SAL_VARIANTE = 31013;
/** Qual das `n` variantes da malha a árvore em `(x, z)` usa (o plano da flora sorteia por aqui). */
export function varianteEm(x: number, z: number, n: number): number {
  return Math.floor(hash2(Math.floor(x), Math.floor(z), SAL_VARIANTE) * n) % n;
}

/** A linha da variante `v` de uma espécie (a linha única vale para todas). */
function linhaDe(especie: string, v: number): FolhagemDaEspecie {
  const linhas = TABELA[especie];
  return linhas ? linhas[Math.min(v, linhas.length - 1)] : FOLHAGENS[0];
}

/** A folhagem da árvore do mapa, pela espécie desenhada e pela variante que o lugar sorteia. */
export function folhagemDaArvore(a: { x: number; z: number; especie: string; especieF1?: string }): FolhagemDaEspecie {
  const especie = a.especieF1 ?? a.especie;
  const n = TABELA[especie]?.length ?? 1;
  return linhaDe(especie, varianteEm(a.x, a.z, n));
}

/** A folhagem da malha `Folhas_<Especie>_<n>` (e da copa caída feita dela), ou do tronco `Troncos_<Especie>_<n>` do mesmo par. */
export function folhagemDaMalha(nome: string): FolhagemDaEspecie {
  const m = /(?:Folhas|Troncos)_([A-Za-z]+)_(\d+)/.exec(nome);
  return linhaDe(m ? m[1].toLowerCase() : '', m ? Number(m[2]) : 0);
}

/** O que cai desta folhagem agora: com o botão desligado, tudo menos a perene de antes (a conífera). */
function caiDe(f: FolhagemDaEspecie): number {
  return FOLHA_POR_ESPECIE.ligada ? f.cai : f.especie === 'conifera' ? 0 : 1;
}

/** O porte (altura da árvore ÷ a da espécie) em que ela segura toda a sua parte e em que já não segura nada. */
export const PORTE_NOVA: readonly [number, number] = [0.7, 1.05];
/** O que a árvore deste porte solta por ano na regra por espécie, com o botão de ⚙ como estiver (o lote do chão vem do Worker). */
export function caiNoChao(f: FolhagemDaEspecie, porte = 1): number {
  return f.cai * (1 - f.retemNova * (1 - smoothstep(PORTE_NOVA[0], PORTE_NOVA[1], porte)));
}

/** A parte que a árvore deste porte segura no galho (0 na adulta). */
export function retidaNoPorte(f: FolhagemDaEspecie, porte: number): number {
  return FOLHA_POR_ESPECIE.ligada ? f.retemNova * (1 - smoothstep(PORTE_NOVA[0], PORTE_NOVA[1], porte)) : 0;
}

/** A fração da copa que já caiu na fração do ano `f`, sem contar o que a árvore nova segura. */
export function folhaCaida(folhagem: FolhagemDaEspecie, f: number): number {
  return caiDe(folhagem) * desfolhaGradual(f, (FOLHA_POR_ESPECIE.ligada && folhagem.janela) || undefined);
}

/** Quanta folha esta árvore ainda tem (0–1) na fração do ano `f`. */
export function folhaNaCopa(folhagem: FolhagemDaEspecie, porte: number, f: number): number {
  return 1 - folhaCaida(folhagem, f) * (1 - retidaNoPorte(folhagem, porte));
}

/** Quanta folha a árvore solta por ano (0–1): o peso dela na folha do ar. */
export function folhaQueCai(folhagem: FolhagemDaEspecie, porte = 1): number {
  return caiDe(folhagem) * (1 - retidaNoPorte(folhagem, porte));
}

/** O que os galhos nus ainda tapam (a chuva e a neve no ar, o sono e a vista de quem caça). */
export const ABRIGO_DOS_GALHOS = 0.5;
/** Quanto a copa desta árvore tapa agora, de `ABRIGO_DOS_GALHOS` (nua) a 1 (cheia; com o botão desligado, sempre). */
export function coberturaDaFolha(folhagem: FolhagemDaEspecie, porte: number, f: number): number {
  return !FOLHA_POR_ESPECIE.ligada ? 1 : ABRIGO_DOS_GALHOS + (1 - ABRIGO_DOS_GALHOS) * folhaNaCopa(folhagem, porte, f);
}

/**
 * A paleta da copa desta espécie: `paletaDe` a lê da folhagem dela na data. A
 * `queda` (a copa rígida, sem cartões) é a árvore inteira ou nada: a semiperene
 * fica com a copa, senão metade das árvores ficaria nua e a outra, cheia.
 */
export function paletaDaEspecie(cfg: FolhagemCfg, f: FolhagemDaEspecie, ano: number, paletaDe: (c: FolhagemCfg) => PaletaFolhagem): PaletaFolhagem {
  const p = paletaDe(cfgDaEspecie(cfg, f));
  if (FOLHA_POR_ESPECIE.ligada) return { ...p, queda: f.folha === 'semiperene' ? 0 : folhaCaida(f, ano) };
  return caiDe(f) > 0 ? p : { ...p, queda: 0, mistura: 0 };
}

const CFGS = new WeakMap<FolhagemCfg, FolhagemCfg[]>();
/**
 * A folhagem de `folhagem.json` com as cores da espécie por cima. Guardada: o
 * desenho pede a cada quadro. Com o botão desligado, só a bétula (R21) tem as dela.
 */
function cfgDaEspecie(cfg: FolhagemCfg, f: FolhagemDaEspecie): FolhagemCfg {
  let feitos = CFGS.get(cfg);
  if (!feitos) {
    feitos = FOLHAGENS.map((e) => ({
      ...cfg,
      estacoes: e.cores.map((c, i) => {
        const geral = paletaDaEstacao(cfg, i);
        // Na estação sem cor própria a perene é a da malha: guarda a cor da outra, com mistura 0, para a virada não passar pela do outono.
        if (!c) return e.folha === 'perene' ? { ...geral, ...e.cores.find((d) => d), mistura: 0 } : geral;
        return { ...geral, cor_a: c.cor_a, cor_b: c.cor_b, mistura: c.mistura ?? geral.mistura };
      }),
    }));
    CFGS.set(cfg, feitos);
  }
  if (FOLHA_POR_ESPECIE.ligada || f.especie === 'betula') return feitos[f.indice];
  return cfg;
}
