/**
 * CENÁRIO VIVO (E3e do esqueleto, conceito "Comida mínima e microfauna", parte
 * "Só cenário", operador 2026-12-17). Regra pura, sem DOM, `three` nem
 * `Math.random`: **vida só visual, nada disto alimenta**. Posições em
 * coordenada de MUNDO (m), as mesmas da microfauna (E3d), cujo habitat
 * (`habitatEm`) e grade de células esta regra reaproveita. Desenho em
 * `cenario_vivo_view.ts`; números em `dados/cenario_vivo.json`.
 *
 * - **Vagalumes** à noite na beira (perto de lago e rio) e no raso, em enxame
 *   sobre o capim e os arbustos; de dia não existem.
 * - **Borboletas** de dia no campo e na beira, só onde há mancha de flor
 *   perto (o campo florido); **libélulas** de dia sobre a água rasa e a beira.
 * - **Esquilos** de dia na mata, ao pé de um tronco. Fogem quando ela chega
 *   andando ou quando um bicho da microfauna foge perto: correm ao tronco e
 *   sobem; descem quando é seguro. Ninguém os pega (quase cenário).
 * - **Manchas** de flor e folhagem rasteira: por bioma e estação, uma ou duas
 *   espécies por mancha, mais na primavera; na virada (AC10) cada célula passa
 *   de uma estação à outra no seu ponto da rampa.
 */

import { VISTA_LARGA, tetoNaVista } from './vista_larga';
import cenaJson from '../../../dados/cenario_vivo.json';
import { hash2 } from './mapa/ruido';
import { clamp01 } from './rng';
import { MOLHADO, desenhoDaAgua } from './agua_editada';
import { DEFS_MICRO, HoraDasCelulas, celulaDoId, celulasDoAnel, celulasLegiveis, entornoPronto, entre, habitatDaTerra, habitatEm, sorteioDoBicho, type Habitat, type JogadorMicro, type MundoMicro } from './microfauna';
import { leituraContinua, type TrocaDeJanela } from './continuidade';
import { misturaDeEstacao } from './tempo';
import { DEFS_REACAO, FogoPerto, SEM_VENTO, empurrarDeriva, novaDeriva, passoDaDeriva, raioDoAbalo, type Abalo, type Deriva, type VentoMicro } from './abalo';
import { MIUDO, sairDeLado, type Vao } from './baque';
import { PresencaClima, abrigadoNoClima, limiarDoBicho, type Condicoes } from './clima_fauna';
import { ORCAMENTO } from './ritmo_quadros';
import type { AlvoDeGolpe } from './alvos';
import { AlvoBicho, camaDe, passoDoGolpeado, passagem, type Barra, type Golpeado, type VisitaCaido } from './golpeado';
import { RASTEIRA_EXTRA, camadasExtras } from './chao_mata';
import { percebeA } from './percepcao';

/**
 * FL1: o teto da rasteira em volta dela — `max_plantas` × o fator do chão da
 * mata (a camada a mais soma plantas nas células de mata).
 */
export function maxPlantasCena(defs: DefsCena = DEFS_CENA): number {
  return defs.manchas.max_plantas * (1 + camadasExtras());
}

/** R18: os abalos do quadro e o vento que leva os voadores (os mesmos da microfauna). */
export interface ExtraCena {
  abalos?: readonly Abalo[];
  vento?: VentoMicro;
  /** DS20: o quadro já leva uma troca de janela: a leitura do entorno fica para o seguinte. */
  adiar?: boolean;
  /** Quanto (0–1) da planta miúda do ponto o fogo deixou; sem ela, tudo. */
  miuda?: (x: number, z: number) => number;
}

export type EspecieCena = 'vagalume' | 'borboleta' | 'libelula' | 'esquilo';
export const ESPECIES_CENA: readonly EspecieCena[] = ['vagalume', 'borboleta', 'libelula', 'esquilo'];

export interface DefSer {
  habitat: Habitat[];
  densidade: number;
  /** [primavera, verão, outono, inverno]. */
  estacao: [number, number, number, number];
  dia: number;
  noite: number;
  enxame: [number, number];
  alto: [number, number];
  florido?: boolean;
  /**
   * R25: vive em grupos — a fração (0–1) das células dela que tem o grupo (o
   * `enxame` inteiro); as outras ficam vazias. Quem tem `florido` e `grupo`
   * mora nas flores da mancha mais florida por perto.
   */
  grupo?: number;
}

export interface FaseManchas { plantas_x: number; flor: number }
export interface TipoMancha { flores: string[]; densidade: number }

export interface DefsCena {
  especies: Record<EspecieCena, DefSer>;
  populacao: { celula_m: number; raio_m: number; max: number; refaz_s: number };
  esquilo: {
    tronco_m: number; susto_m: number; susto_micro_m: number; fuga_ms: number; sobe_ms: number; longe_m: number; seguro_s: number;
    /** R18c: o tronco quando o mundo não diz (m) e a descida e a volta aos poucos. R18e: o 1º galho quando o mundo não diz (m). */
    raio_tronco_m: number; galho_m: number;
    /**
     * R18e: o buraco logo abaixo do 1º galho (m abaixo dele) e os tempos (s) de entrar, sair, aparecer e sumir. R25: a
     * árvore serve se o buraco fica a `alto_min_m` do chão ao menos e o tronco ali tem `meia_largura_min_m`.
     */
    buraco: { abaixo_m: number; alto_min_m: number; meia_largura_min_m: number; entra_s: number; sai_s: number; aparece_s: number; some_s: number };
    desce: { passo_m: [number, number]; ms: number; pausa_s: [number, number] };
    volta: { passo_m: [number, number]; ms: number; pausa_s: [number, number] };
  };
  flores: Record<string, number>;
  /** LC8: a flor certa para o lugar (sol, sombra de mata e rocha). */
  lugar: { de_sol: string[]; na_sombra: string[]; sombra_max: number; grama_min: number; na_rocha: number[]; rocha_x: number };
  folhagem: { verde: number[]; outono: number; inverno: number };
  manchas: {
    celula_m: number;
    raio_m: number;
    max_plantas: number;
    /** Por quanto tempo (ms), num quadro, se leem células novas: passou, o resto fica para o seguinte. */
    ms_por_quadro: number;
    raio_mancha: [number, number];
    plantas: [number, number];
    /** [primavera, verão, outono, inverno]. */
    estacao: FaseManchas[];
    /** Por bioma, as 4 estações. */
    bioma: Record<string, TipoMancha[]>;
  };
  /**
   * R10: os vagalume, borboleta e libélula (cor e brilho, quase sem crescer)
   * e as flores dentro da grama.
   */
  desenho: {
    perto_m: number; ponto_m: number; flor_perto_m: number;
    vagalume_novo: { px: number; textura_px: number; miolo: number; halo: number; brilho: [number, number] };
    borboleta_nova: { x: number; cores: number[]; brilho: number };
    libelula_nova: { x: number; corpo: number; asa: number; brilho: number };
    flores_na_grama: { grama_m: number; fracao: [number, number]; min_m: number };
    /** R17: o desenho nas asas, a batida da libélula e o miolo das flores. */
    detalhe: {
      textura_px: number; borboleta_perto_m: number; tinta: number; cores2_borboleta: number[];
      libelula_bate: { amplitude: number; rad_s: [number, number]; fase_tras: number; tremor: number };
      cartao_flor: number; miolos: Record<string, number>;
    };
  };
}

export const DEFS_CENA: Readonly<DefsCena> = cenaJson as unknown as DefsCena;

/** R18e: o tronco do esquilo (m, mundo): o centro, o raio em pé e a altura do 1º galho, quando se sabe. */
export interface TroncoCena {
  x: number;
  z: number;
  raio?: number;
  galho?: number;
  /** B62: a casca desenhada (`flora_plano.cascaDaArvore`): o ponto dela, a partir do centro, à altura `h` do lado `ang`. */
  casca?: ((h: number, ang: number) => readonly [number, number]) | null;
}

/** O mundo da microfauna mais o tronco (m, mundo). */
export interface MundoCena extends MundoMicro {
  /**
   * O tronco (base da copa) mais perto até `raio` m, ou `null`; R18c: `raio` é o do tronco em pé (m), quando se sabe.
   * R18e: `galho` é a altura do 1º galho da árvore (m acima do chão dela), quando se sabe.
   */
  tronco(x: number, z: number, raio: number): TroncoCena | null;
  /** LC8: a sombra de mata no ponto (0–1; sem ela, a do bioma: 1 na floresta). */
  sombra?(x: number, z: number): number;
  /** LC5: o ponto é clareira da mata: a mancha de flor é a do campo, e nunca falta. */
  clareira?(x: number, z: number): boolean;
  /** LC8: quanto do chão é grama (0–1; 1 fora da montanha e sem esta consulta). */
  gramado?(x: number, z: number): number;
  /** A margem da água não deixa grama no ponto (a lama nua, o cascalho)? Ali a flor ficaria solta: nem nasce. */
  semGrama?(x: number, z: number): boolean;
  /** O relógio (ms) de quem joga; sem ele, as células novas se leem todas no mesmo quadro. */
  relogio?(): number;
}

export interface ContextoCena {
  /** A posição contínua na roda das estações (`EstadoTempo.posicaoEstacao`; inteiro = estação firme). */
  posicao: number;
  noite: boolean;
  /** R18c: as condições do clima agora (`sim/clima_fauna`); sem elas, tempo bom. */
  clima?: Condicoes;
}

/** `sem_arvore`: a árvore do esquilo saiu; ele cai, e corre para outra ou para longe. */
export type EstadoSer = 'livre' | 'fugindo' | 'no_tronco' | 'sem_arvore';

export interface Ser {
  id: string;
  esp: EspecieCena;
  casaX: number;
  casaZ: number;
  x: number;
  z: number;
  /** Altura de voo de base acima do chão (m); o desenho oscila em volta. */
  alto: number;
  /** Quanto o esquilo subiu no tronco (m) e, sem a árvore, a velocidade da queda (m/s). */
  sobe: number;
  cai: number;
  estado: EstadoSer;
  /** O tronco do esquilo (m, mundo). */
  trX: number;
  trZ: number;
  seguroS: number;
  /** Sorteio fixo (fase da animação). */
  fase: number;
  /** Posto pelo botão de teste (fora da regra do lugar). */
  teste: boolean;
  /** R25: a flor nova da borboleta quando a mancha muda: ela voa da antiga até lá; `null` já na dela. */
  flor: { x: number; z: number } | null;
  /** R18: o voador (borboleta, libélula, vagalume) levado pelo vento e pelos abalos; `null` no esquilo. */
  der: Deriva | null;
  /** R18c: o raio do tronco do esquilo (m) e o lado dele em que o esquilo sobe (rad). */
  trR: number;
  ang: number;
  /** B62: a casca desenhada do tronco; `null` (o mundo não a sabe): o círculo de raio `trR`. */
  casca: TroncoCena['casca'] | null;
  /** R18e: a altura do buraco (m, logo abaixo do 1º galho), o quanto ele entrou (0 fora, 1 dentro) e o círculo na casca (0–1). */
  trG: number;
  toca: number;
  buraco: number;
  /** R18e: saindo pelo buraco (com o círculo à vista) e há quanto tempo está dentro (s). */
  saindo: boolean;
  /** R25: assustado com a cauda ainda no buraco: recua para dentro, de costas. */
  recua: boolean;
  dentroS: number;
  /** R18c: a pausa entre um trecho e outro da descida e da volta (s), o trecho em curso e quantos sorteios já fez. */
  pausaS: number;
  alvo: { x: number; z: number; sobe: number } | null;
  n: number;
  /** A regra não o quer mais, mas ele está à vista: apaga-se aos poucos antes de sair da lista (o esquilo entra no buraco). */
  embora: boolean;
  /** R18c: abrigado do clima, o limiar fixo dele e a presença visível (0–1: some e volta aos poucos). */
  abrigo: boolean;
  limiar: number;
  alfa: number;
  /** Levou um golpe, ou está na boca de alguém (só o esquilo). */
  golpe: Golpeado | null;
}

export interface Planta {
  x: number;
  z: number;
  flor: boolean;
  /** Cor 0xRRGGBB. */
  cor: number;
  /** Tamanho (m): a cabeça da flor ou a moita rasteira. */
  tam: number;
  /** Altura da cabeça da flor acima do chão (m); 0 na folhagem. */
  alto: number;
}

const SAL = 0xe3e0;

/** A estação (0–3) da célula na posição contínua: na virada, a célula passa quando o sorteio dela fica abaixo do avanço. */
export function estacaoDaCelula(posicao: number, h: number): number {
  const m = misturaDeEstacao(posicao, 4);
  return h < m.t ? m.para : m.de;
}

/** A densidade de uma espécie agora (por célula). */
export function densidadeSer(e: EspecieCena, estacao: number, noite: boolean, defs: DefsCena = DEFS_CENA): number {
  const d = defs.especies[e];
  return d.densidade * (d.estacao[((Math.floor(estacao) % 4) + 4) % 4] ?? 1) * (noite ? d.noite : d.dia);
}

/** O sorteio da célula: a espécie (ou `null`) pelo habitat, a hora, a estação e se há flor perto. */
export function sorteioSer(h: number, hab: Habitat, estacao: number, noite: boolean, florido: boolean, defs: DefsCena = DEFS_CENA): EspecieCena | null {
  let acc = 0;
  for (const e of ESPECIES_CENA) {
    const d = defs.especies[e];
    if (!d.habitat.includes(hab) || (d.florido && !florido)) continue;
    acc += densidadeSer(e, estacao, noite, defs);
    if (h < acc) return e;
  }
  return null;
}

/** O tipo de mancha de um bioma na estação (o planalto e o resto caem na planície). */
export function tipoDeMancha(bioma: string, estacao: number, defs: DefsCena = DEFS_CENA): TipoMancha | null {
  if (bioma === 'oceano') return null;
  const lista = defs.manchas.bioma[bioma] ?? defs.manchas.bioma.planicie;
  return lista?.[((Math.floor(estacao) % 4) + 4) % 4] ?? null;
}

/** A cor da folhagem rasteira na estação. */
export function corFolhagem(estacao: number, h: number, defs: DefsCena = DEFS_CENA): number {
  const e = ((Math.floor(estacao) % 4) + 4) % 4;
  if (e === 3) return defs.folhagem.inverno;
  if (e === 2 && h < 0.5) return defs.folhagem.outono;
  const v = defs.folhagem.verde;
  return v[Math.min(v.length - 1, Math.floor(h * v.length))];
}

/** LC8: a flor sorteada, se o lugar serve; na sombra da mata a de sol vira uma da mata (`h` escolhe). */
export function florNoLugar(nome: string, sombra: number, h: number, defs: DefsCena = DEFS_CENA): string {
  const L = defs.lugar;
  return sombra > L.sombra_max && L.de_sol.includes(nome) ? L.na_sombra[Math.min(L.na_sombra.length - 1, Math.floor(h * L.na_sombra.length))] : nome;
}

/** LC8: a planta no chão dela: na rocha nua, só a almofada baixa da fenda. */
function noChao(p: Planta, m: MundoCena, h: number, defs: DefsCena): Planta {
  const L = defs.lugar;
  if (!m.gramado || m.gramado(p.x, p.z) >= L.grama_min) return p;
  return { x: p.x, z: p.z, flor: false, cor: L.na_rocha[Math.min(L.na_rocha.length - 1, Math.floor(h * L.na_rocha.length))], tam: Math.max(0.08, p.tam) * L.rocha_x, alto: 0 };
}

/** `tronco`: lido quando um esquilo o pede; `undefined` ainda não. */
interface CelulaCena {
  hab: Habitat | null;
  /** O habitat para os seres da terra (`habitatDaTerra`). */
  terra: Habitat | null;
  bioma: string; x: number; z: number; tronco: TroncoCena | null | undefined; agua: number;
}
/** DS20: a beira da janela (m) em que a árvore pode mudar de uma para a outra. */
const FOLGA_TRONCO_M = 3;
/** DS20: a troca é salto quando o meio da janela nova não está a mais que esta fração do lado para dentro da velha (andando, 0,3). */
const FOLGA_SALTO = 0.2;
/** Os seres que seguem a água. */
const DA_AGUA: ReadonlySet<EspecieCena | null> = new Set<EspecieCena | null>(['vagalume', 'libelula']);

/** DS18: por quanto tempo (s) as manchas são revistas depois de uma cratera ou aterro: a água leva um tempo para encher ou secar (até 26 s nos casos medidos, na margem de três sementes). */
export const REVER_MANCHAS_S = 45;

/**
 * Os seres e as manchas em volta da criatura. `passo` a cada quadro; `refazer`
 * monta o anel (chamado sozinho a cada `refaz_s`).
 */
export class CenarioVivo {
  readonly seres = new Map<string, Ser>();
  /** As plantas das manchas em volta (no máximo `max_plantas`, as mais perto primeiro). */
  plantas: Planta[] = [];
  /** O que o fogo deixou da planta miúda do ponto (`ExtraCena`): a flor que ele levou não chama borboleta. */
  miuda: (x: number, z: number) => number = () => 1;
  /** As manchas com flor (o centro e as flores), para o campo florido das borboletas. */
  private floridos: { x: number; z: number; flores: Planta[] }[] = [];
  /** Sobe a cada troca da lista de plantas (o desenho refaz só então). */
  versaoPlantas = 0;
  private readonly celulasSer = new Map<string, CelulaCena>();
  private readonly celulasMancha = new Map<string, CelulaCena>();
  /** Manchas prontas por célula e estação (a geração só roda quando a célula entra). */
  private readonly manchas = new Map<string, { flor: boolean; x: number; z: number; plantas: Planta[] }>();
  /** As flores de cada mancha (separadas uma vez). */
  private readonly floresDaMancha = new WeakMap<Planta[], Planta[]>();
  private refazS = 0;
  /** B62: os esquilos conferem a árvore deles: `true`, todos; uma troca, só os que ela alcança. */
  private conferirTroncos: boolean | TrocaDeJanela = false;
  private chaveRefeita = '';
  /** DS18: até quando (relógio da sessão) as manchas são revistas mesmo com ela parada. */
  private reverAte = -1;
  /** R18: o relógio da sessão (s), os queimados (id → quando voltam) e o fogo. */
  private relogio = 0;
  private readonly fora = new Map<string, number>();
  private readonly fogo = new FogoPerto();
  queimados = 0;
  /** R18c: a presença de cada espécie no clima, suavizada no tempo. */
  readonly presenca = new PresencaClima();
  private readonly horas = new HoraDasCelulas(DEFS_MICRO.populacao.virada_s);

  constructor(readonly semente: number, readonly defs: DefsCena = DEFS_CENA) {}

  private celula(mapa: Map<string, CelulaCena>, i: number, k: number, cel: number, sal: number, m: MundoCena): CelulaCena {
    const chave = `${i},${k}`;
    const antes = mapa.get(chave);
    // B63: a cratera ou o aterro mudou a água dali: o lugar é outro (e a mancha dele também).
    const x = antes?.x ?? (i + 0.15 + 0.7 * hash2(i, k, this.semente ^ (sal + 1))) * cel;
    const z = antes?.z ?? (k + 0.15 + 0.7 * hash2(i, k, this.semente ^ (sal + 2))) * cel;
    const agua = desenhoDaAgua(m, i, k, cel, DEFS_MICRO.populacao.raso_max, x, z);
    if (antes && antes.agua === agua) return antes;
    if (antes && mapa === this.celulasMancha) for (let e = 0; e < 4; e++) this.manchas.delete(`${chave},${e}`);
    const hab = habitatEm(m, x, z);
    const c: CelulaCena = { hab, terra: habitatDaTerra(antes?.terra, hab), bioma: hab ? m.bioma(x, z) : 'oceano', x, z, tronco: antes?.tronco, agua };
    if (mapa.size > 4000) mapa.clear();
    mapa.set(chave, c);
    return c;
  }

  /** A mancha da célula `(i, k)` na estação dela, ou `null`. */
  manchaDaCelula(i: number, k: number, m: MundoCena, posicao: number): { flor: boolean; x: number; z: number; plantas: Planta[] } | null {
    const M = this.defs.manchas;
    const c = this.celula(this.celulasMancha, i, k, M.celula_m, SAL + 10, m);
    if (!c.hab || c.hab === 'raso') return null;
    const est = estacaoDaCelula(posicao, hash2(i, k, this.semente ^ (SAL + 11)));
    const chave = `${i},${k},${est}`;
    const pronta = this.manchas.get(chave);
    if (pronta) return pronta.plantas.length ? pronta : null;
    const florida = m.clareira?.(c.x, c.z) ?? false;
    const tipo = tipoDeMancha(florida ? 'planicie' : c.bioma, est, this.defs);
    const fase = M.estacao[est] ?? M.estacao[0];
    const vazia = { flor: false, x: c.x, z: c.z, plantas: [] as Planta[] };
    if (this.manchas.size > 3000) this.manchas.clear();
    // FL1: na mata, a rasteira a mais espalhada pela célula inteira (com ou sem mancha).
    const sombra = m.sombra?.(c.x, c.z) ?? (c.bioma === 'floresta' ? 1 : 0);
    const extras = c.hab === 'mata' ? this.rasteiraExtra(i, k, M.celula_m, tipo, fase, est, m, sombra) : [];
    if (!tipo || (!florida && hash2(i, k, this.semente ^ (SAL + 12)) >= tipo.densidade)) {
      const soExtras = { flor: false, x: c.x, z: c.z, plantas: extras };
      this.manchas.set(chave, extras.length ? soExtras : vazia);
      return extras.length ? soExtras : null;
    }
    const h = (n: number): number => hash2(i * 31 + n, k * 17 - n, this.semente ^ (SAL + 13));
    const raio = M.raio_mancha[0] + (M.raio_mancha[1] - M.raio_mancha[0]) * h(1);
    const n = Math.max(1, Math.round((M.plantas[0] + (M.plantas[1] - M.plantas[0]) * h(2)) * fase.plantas_x * (florida ? 2.6 : 1)));
    const plantas: Planta[] = [];
    let flor = false;
    for (let j = 0; j < n; j++) {
      const a = h(10 + j) * Math.PI * 2, r = raio * Math.sqrt(h(40 + j));
      const x = c.x + Math.cos(a) * r, z = c.z + Math.sin(a) * r;
      if (m.prof(x, z) > 0.03 || m.semGrama?.(x, z)) continue;
      const ehFlor = tipo.flores.length > 0 && h(70 + j) < fase.flor;
      if (ehFlor) {
        // Uma ou duas espécies: a segunda fica com ~1/3 das flores.
        const nome = tipo.flores.length > 1 && h(100 + j) < 0.35 ? tipo.flores[1] : tipo.flores[0];
        const aqui = florNoLugar(nome, sombra, h(3), this.defs);
        const p = noChao({ x, z, flor: true, cor: this.defs.flores[aqui] ?? 0xffffff, tam: 0.07 + 0.04 * h(130 + j), alto: 0.3 + 0.2 * h(160 + j) }, m, h(190 + j), this.defs);
        plantas.push(p);
        flor ||= p.flor;
      } else {
        plantas.push(noChao({ x, z, flor: false, cor: corFolhagem(est, h(190 + j), this.defs), tam: 0.14 + 0.12 * h(220 + j), alto: 0 }, m, h(190 + j), this.defs));
      }
    }
    for (const p of extras) plantas.push(p);
    const pronta2 = { flor, x: c.x, z: c.z, plantas };
    this.manchas.set(chave, pronta2);
    return plantas.length ? pronta2 : null;
  }

  /**
   * FL1 (`sim/chao_mata`): as flores e a folhagem rasteira a mais da célula de
   * mata `(i, k)`, por igual na célula inteira (sem mancha), menores; a flor
   * na proporção da estação e nas espécies da mancha do bioma. Nada no 1×.
   */
  private rasteiraExtra(i: number, k: number, cel: number, tipo: TipoMancha | null, fase: FaseManchas, est: number, m: MundoCena, sombra: number): Planta[] {
    const camadas = camadasExtras();
    if (!camadas) return [];
    const h = (n: number): number => hash2(i * 29 + n, k * 23 - n, this.semente ^ (SAL + 14));
    const media = camadas * RASTEIRA_EXTRA.porCelula * fase.plantas_x;
    const n = Math.floor(media) + (h(0) < media - Math.floor(media) ? 1 : 0);
    const R = RASTEIRA_EXTRA;
    const out: Planta[] = [];
    for (let j = 0; j < n; j++) {
      const x = (i + h(10 + j)) * cel, z = (k + h(40 + j)) * cel;
      if (m.prof(x, z) > 0.03 || m.semGrama?.(x, z)) continue;
      const ehFlor = !!tipo && tipo.flores.length > 0 && h(70 + j) < fase.flor;
      if (ehFlor && tipo) {
        const nome = tipo.flores.length > 1 && h(100 + j) < 0.35 ? tipo.flores[1] : tipo.flores[0];
        out.push(noChao({ x, z, flor: true, cor: this.defs.flores[florNoLugar(nome, sombra, h(100 + j), this.defs)] ?? 0xffffff, tam: R.flor[0] + (R.flor[1] - R.flor[0]) * h(130 + j), alto: 0.2 + 0.25 * h(160 + j) }, m, h(190 + j), this.defs));
      } else {
        out.push(noChao({ x, z, flor: false, cor: corFolhagem(est, h(190 + j), this.defs), tam: R.folhagem[0] + (R.folhagem[1] - R.folhagem[0]) * h(220 + j), alto: 0 }, m, h(190 + j), this.defs));
      }
    }
    return out;
  }

  /** Monta as manchas e os seres do anel em volta de `(x, z)`; `false`: faltam células que não couberam em `ms`, e o próximo quadro segue. */
  refazer(x: number, z: number, m: MundoCena, ctx: ContextoCena, ms = Infinity): boolean {
    if (!this.refazerManchas(x, z, m, ctx.posicao, ms)) return false;
    this.refazerSeres(x, z, m, ctx);
    return true;
  }

  /** AC19: só as manchas (a abertura as monta atrás da tela de carregamento; o `refazer` seguinte as acha prontas). */
  prepararManchas(x: number, z: number, m: MundoCena, posicao: number): void {
    this.refazerManchas(x, z, m, posicao);
  }

  /** DS18: o relevo mudou, e a água leva um tempo para encher ou secar: as manchas são revistas até ela assentar. */
  relevoMudou(): void {
    this.reverAte = this.relogio + REVER_MANCHAS_S;
  }

  /** Lê células novas por até `ms` (sempre ao menos uma); `false`: faltam, e até lá ficam as manchas de antes. */
  private refazerManchas(x: number, z: number, m: MundoCena, posicao: number, ms = Infinity): boolean {
    const M = this.defs.manchas;
    const cel = M.celula_m, r = M.raio_m;
    // Só refaz quando muda a célula dela ou a posição na roda (a virada anda devagar).
    const anel = celulasLegiveis(m, x, z, r, cel);
    // DS23: e quando muda quantas células esperam a montanha (nenhuma, longe dela).
    const chave = `${Math.floor(x / cel)},${Math.floor(z / cel)},${Math.round(posicao * 200)},${celulasDoAnel(x, z, r, cel).length - anel.length}`;
    if (chave === this.chaveRefeita && this.relogio >= this.reverAte) return true;
    const novas = anel.filter(({ i, k }) => !this.celulasMancha.has(`${i},${k}`));
    const ate = (m.relogio?.() ?? 0) + ms;
    for (const [n, { i, k }] of novas.entries()) {
      if (n && m.relogio && m.relogio() >= ate) return false;
      this.manchaDaCelula(i, k, m, posicao);
    }
    this.chaveRefeita = chave;
    const achadas: { d: number; plantas: Planta[] }[] = [];
    const floridos: { x: number; z: number; flores: Planta[] }[] = [];
    for (const { i, k, d } of anel) {
      const mc = this.manchaDaCelula(i, k, m, posicao);
      if (!mc) continue;
      achadas.push({ d, plantas: mc.plantas });
      if (!mc.flor) continue;
      let flores = this.floresDaMancha.get(mc.plantas);
      if (!flores) this.floresDaMancha.set(mc.plantas, flores = mc.plantas.filter((p) => p.flor));
      floridos.push({ x: mc.x, z: mc.z, flores });
    }
    achadas.sort((a, b) => a.d - b.d);
    const plantas: Planta[] = [];
    for (const a of achadas) {
      if (plantas.length + a.plantas.length > maxPlantasCena(this.defs)) break;
      for (const p of a.plantas) plantas.push(p);
    }
    this.floridos = floridos;
    // A mancha pronta devolve as mesmas plantas: a mesma lista não pede desenho novo.
    if (plantas.length === this.plantas.length && plantas.every((p, n) => p === this.plantas[n])) return true;
    this.plantas = plantas;
    this.versaoPlantas++;
    return true;
  }

  /** Há mancha com flor a até `raio` m de `(x, z)`? */
  florido(x: number, z: number, raio = 6): boolean {
    return this.maisFlorida(x, z, raio) !== null;
  }

  private florDePe(p: Planta): boolean {
    return this.miuda(p.x, p.z) >= 0.5;
  }

  /** R25: as flores da mancha mais florida a até `raio` m (entre iguais, a mais perto), ou `null`. A que o fogo levou inteira não conta. */
  private maisFlorida(x: number, z: number, raio = 6): Planta[] | null {
    let melhor: Planta[] | null = null, dMin = raio;
    for (const f of this.floridos) {
      if (Math.abs(f.x - x) >= raio || Math.abs(f.z - z) >= raio) continue;
      const d = Math.hypot(f.x - x, f.z - z);
      if (d >= raio || (melhor && (f.flores.length < melhor.length || (f.flores.length === melhor.length && d >= dMin)))) continue;
      if (!f.flores.some((p) => this.florDePe(p))) continue;
      melhor = f.flores;
      dMin = d;
    }
    return melhor;
  }

  /** Os seres que a célula `(i, k)` quer agora (nenhum, um ou um enxame). */
  seresDaCelula(i: number, k: number, m: MundoCena, ctx: ContextoCena): Ser[] {
    const P = this.defs.populacao;
    const c = this.celula(this.celulasSer, i, k, P.celula_m, SAL, m);
    if (!c.hab) return [];
    const est = estacaoDaCelula(ctx.posicao, hash2(i, k, this.semente ^ (SAL + 3)));
    const h0 = hash2(i, k, this.semente ^ SAL), florido = this.florido(c.x, c.z);
    const esp = sorteioSer(h0, c.hab, est, ctx.noite, florido, this.defs);
    if (c.terra === c.hab) return this.seresDaEspecie(esp, c, i, k, m);
    // A água chegou perto de um lugar que era seco: o vagalume e a libélula seguem a água, e quem é da terra fica.
    return [
      ...this.seresDaEspecie(DA_AGUA.has(esp) ? esp : null, c, i, k, m),
      ...this.seresDaEspecie(sorteioSer(h0, c.terra!, est, ctx.noite, florido, this.defs), c, i, k, m),
    ];
  }

  private seresDaEspecie(esp: EspecieCena | null, c: CelulaCena, i: number, k: number, m: MundoCena): Ser[] {
    if (!esp) return [];
    if (esp === 'esquilo' && c.tronco === undefined) c.tronco = m.tronco(c.x, c.z, this.defs.esquilo.tronco_m);
    if (esp === 'esquilo' && !c.tronco) return [];
    const d = this.defs.especies[esp];
    if (d.grupo !== undefined && hash2(i, k, this.semente ^ (SAL + 16)) >= d.grupo) return [];
    const flores = d.grupo !== undefined && d.florido ? this.maisFlorida(c.x, c.z) : null;
    const n = d.enxame[0] + Math.floor(hash2(i, k, this.semente ^ (SAL + 4)) * (d.enxame[1] - d.enxame[0] + 1));
    const out: Ser[] = [];
    for (let j = 0; j < n; j++) {
      const h = (s: number): number => hash2(i * 7 + j, k * 5 - j, this.semente ^ (SAL + s));
      const a = h(5) * Math.PI * 2, off = j === 0 ? 0 : 0.4 + 1.4 * h(6);
      let x = c.x + Math.cos(a) * off, z = c.z + Math.sin(a) * off;
      let trX = x, trZ = z;
      if (esp === 'esquilo' && c.tronco) {
        // Ao pé do tronco, a 1–2,5 m dele.
        trX = c.tronco.x;
        trZ = c.tronco.z;
        const r = 1 + 1.5 * h(7);
        x = trX + Math.cos(a) * r;
        z = trZ + Math.sin(a) * r;
      }
      const alto = d.alto[0] + (d.alto[1] - d.alto[0]) * h(8);
      if (flores) {
        // R25: cada uma tem a flor dela na mancha.
        const f = flores[Math.floor(h(7) * flores.length)];
        if (!this.florDePe(f)) continue;
        x = f.x + 0.3 * (h(5) - 0.5);
        z = f.z + 0.3 * (h(6) - 0.5);
      }
      const id = `${i},${k}:${esp}:${j}`;
      // R18: o queimado volta depois de `volta_queimado_s`.
      const volta = this.fora.get(id);
      if (volta !== undefined) {
        if (this.relogio < volta) continue;
        this.fora.delete(id);
      }
      const ser = novoSer(id, esp, x, z, alto, trX, trZ, h(9), false);
      if (esp === 'esquilo') {
        porNoTronco(ser, c.tronco, this.defs);
        ser.ang = Math.atan2(z - trZ, x - trX);
      }
      out.push(ser);
    }
    return out;
  }

  /**
   * B62: a lista de árvores mudou (cratera, troca de janela): cada célula relê o
   * tronco dela, e o esquilo cuja árvore saiu a deixa (`perderArvore`). Com `troca`,
   * só quem ela alcança: o miolo das duas janelas tem as mesmas árvores.
   */
  troncosMudaram(troca?: TrocaDeJanela): void {
    for (const c of this.celulasSer.values()) if (!troca || !leituraContinua(troca, c.x, c.z, this.defs.esquilo.tronco_m + FOLGA_TRONCO_M)) c.tronco = undefined;
    // Uma conferência pendente não encolhe.
    this.conferirTroncos = troca && this.conferirTroncos === false ? troca : true;
    // DS20: andando, a troca só muda o que está longe dela, e o anel relê no ritmo dele; no salto (o meio da janela nova é
    // lugar novo), tudo em volta dela muda: relê já.
    if (!troca || !leituraContinua(troca, troca.agora[0] + troca.largura / 2, troca.agora[1] + troca.altura / 2, FOLGA_SALTO * troca.largura)) this.refazS = 0;
  }

  private refazerSeres(x: number, z: number, m: MundoCena, ctx: ContextoCena): void {
    const P = this.defs.populacao;
    const aVista = (px: number, pz: number): boolean => Math.hypot(px - x, pz - z) <= DEFS_MICRO.populacao.vista_m + VISTA_LARGA.aMais;
    if (this.conferirTroncos !== false) {
      const troca = this.conferirTroncos === true ? null : this.conferirTroncos;
      this.conferirTroncos = false;
      for (const [id, s] of this.seres) {
        if (s.esp !== 'esquilo') continue;
        if (s.estado === 'sem_arvore') continue;
        if (troca && leituraContinua(troca, s.trX, s.trZ, FOLGA_TRONCO_M)) continue;
        const t = m.tronco(s.trX, s.trZ, 0.05);
        if (t) porNoTronco(s, t, this.defs);
        else if (s.toca >= 1) this.seres.delete(id);
        else perderArvore(s);
      }
    }
    const desejados: { d: number; s: Ser }[] = [];
    const outraHora: ContextoCena = { ...ctx, noite: !ctx.noite };
    const raio = P.raio_m + VISTA_LARGA.aMais, teto = tetoNaVista(P.max, P.raio_m);
    for (const { i, k } of celulasLegiveis(m, x, z, raio, P.celula_m)) {
      const naHora = this.horas.em(`${i},${k}`, hash2(i, k, this.semente ^ (SAL + 15)), ctx.noite) === ctx.noite;
      for (const s of this.seresDaCelula(i, k, m, naHora ? ctx : outraHora)) desejados.push({ d: Math.hypot(s.casaX - x, s.casaZ - z), s });
    }
    desejados.sort((a, b) => a.d - b.d);
    const ficam = new Set<string>();
    for (const { s } of desejados.slice(0, teto)) ficam.add(s.id);
    for (const [id, s] of this.seres) {
      if (s.golpe) continue;
      // Sem a árvore, ele foge até sair da vista.
      if (s.estado === 'sem_arvore' && !aVista(s.x, s.z)) {
        this.seres.delete(id);
        continue;
      }
      if (s.teste) {
        // O de teste sai longe dela ou fora da hora (vagalume de dia, voador de noite).
        const foraDaHora = s.esp === 'vagalume' ? !ctx.noite : s.esp !== 'esquilo' && ctx.noite;
        if (Math.hypot(s.x - x, s.z - z) > raio) this.seres.delete(id);
        else s.embora = foraDaHora;
        continue;
      }
      s.embora = !ficam.has(id);
      if (!s.embora) continue;
      // Fora da vista sai já; à vista, o voador se apaga aos poucos (`passo`) e o esquilo sobe, entra no buraco e só sai com ele fechado.
      if (!aVista(s.x, s.z) || (s.toca >= 1 && !s.saindo && s.buraco <= 0)) this.seres.delete(id);
      else if (s.esp === 'esquilo' && s.estado === 'livre') this.fugirAoTronco(s);
    }
    let n = this.seres.size;
    for (const { s } of desejados) {
      if (n >= teto && !this.seres.has(s.id)) continue;
      const ja = this.seres.get(s.id);
      if (ja) {
        if (s.esp === 'borboleta') ja.flor = Math.hypot(s.casaX - ja.casaX, s.casaZ - ja.casaZ) > 0.05 ? { x: s.casaX, z: s.casaZ } : null;
        continue;
      }
      // R18c: quem o clima esconde agora já nasce abrigado (o voador apagado; R18e: o esquilo dentro do buraco).
      const abrigado = abrigadoNoClima(s.limiar, this.presenca.agora(s.esp), false);
      // Numa célula que já estava à vista, quem é novo também começa apagado (o esquilo, no buraco) e aparece aos poucos.
      if (abrigado || (this.horas.conhece(celulaDoId(s.id)) && aVista(s.casaX, s.casaZ))) {
        s.abrigo = abrigado;
        s.alfa = 0;
        if (s.esp === 'esquilo') {
          s.estado = 'no_tronco';
          s.sobe = paradaNoTronco(s);
          s.toca = 1;
          s.alfa = 1;
          naCasca(s);
        }
      }
      this.seres.set(s.id, s);
      n++;
    }
    this.horas.fechar();
  }

  /**
   * Um quadro. `fugindo`: onde há bicho da microfauna em fuga agora (m, mundo)
   * — o esquilo perto foge junto.
   */
  passo(dt: number, j: JogadorMicro, ctx: ContextoCena, m: MundoCena, fugindo: readonly { x: number; z: number }[] = [], extra: ExtraCena = {}): void {
    this.relogio += Math.max(0, dt);
    if (extra.miuda) this.miuda = extra.miuda;
    this.horas.avancar(dt);
    if ((this.refazS -= dt) <= 0 && !extra.adiar && entornoPronto(m, j, Math.max(this.defs.manchas.raio_m, this.defs.populacao.raio_m + VISTA_LARGA.aMais))) {
      // Uma célula na rocha da montanha custa ms: o anel novo inteiro, num quadro só, travava a chegada.
      let completo = false;
      const agora = m.relogio ?? ((): number => 0), ler = (): void => { completo = this.refazer(j.x, j.z, m, ctx, this.defs.manchas.ms_por_quadro); };
      const custou = ORCAMENTO.volta(agora, ler);
      if (!completo) ORCAMENTO.outra(agora, ler, custou);
      this.refazS = completo ? this.defs.populacao.refaz_s : 0;
    }
    if (extra.abalos) for (const a of extra.abalos) this.abalo(a);
    this.passoDoFogo(dt, m);
    const E = this.defs.esquilo;
    // R18c: a presença de cada espécie no clima (uma vez por quadro, suavizada).
    this.presenca.avancar(ESPECIES_CENA, ctx.clima, dt);
    for (const s of this.seres.values()) {
      // R18c: o clima esconde e deixa sair (o voador some aos poucos; o esquilo entra no buraco do tronco).
      const abr = abrigadoNoClima(s.limiar, this.presenca.agora(s.esp), s.abrigo);
      if (abr !== s.abrigo) {
        s.abrigo = abr;
        if (abr && s.esp === 'esquilo' && s.estado === 'livre') this.fugirAoTronco(s);
      }
      if (s.golpe) {
        // (no tombo ele é o sem árvore que cai: de pé, corre para a mais perto)
        passoDoGolpeado(s, dt, m.capim);
        s.sobe = (s.golpe as Golpeado | null)?.alto ?? 0;
        continue;
      }
      if (s.der) {
        s.alfa = s.abrigo || s.embora ? Math.max(0, s.alfa - dt / 2.5) : Math.min(1, s.alfa + dt / 2.5);
        if (s.embora && s.alfa <= 0) {
          this.seres.delete(s.id);
          continue;
        }
        // R18: o vento leva o voador; sem vento, ele volta para o lugar dele (R18c: devagar, depois de desconfiar).
        if (s.flor) {
          const ax = s.flor.x - s.casaX, az = s.flor.z - s.casaZ, l = Math.hypot(ax, az), u = Math.min(1, (TROCA_FLOR_MS * dt) / Math.max(l, 1e-6));
          s.casaX += ax * u;
          s.casaZ += az * u;
          if (u >= 1) s.flor = null;
        }
        passoDaDeriva(s.der, extra.vento ? extra.vento(s.casaX + s.der.ox, s.casaZ + s.der.oz) : SEM_VENTO, dt);
        s.x = s.casaX + s.der.ox;
        s.z = s.casaZ + s.der.oz;
        continue;
      }
      if (s.esp !== 'esquilo') continue;
      if (s.estado === 'sem_arvore') {
        this.passoSemArvore(s, dt, j, m);
        continue;
      }
      const dist = Math.hypot(s.x - j.x, s.z - j.z);
      if (s.estado === 'livre') {
        const susto = (dist < percebeA(j, E.susto_m) && j.movendo) || dist < percebeA(j, 1.5) || fugindo.some((f) => Math.hypot(f.x - s.x, f.z - s.z) < percebeA(j, E.susto_micro_m));
        if (susto) {
          this.fugirAoTronco(s);
          continue;
        }
        // R18c: desce aos poucos (trechos com pausa, olhando) e volta para o lugar dele em arrancadas.
        // R18e: o círculo do buraco some depois que ele se afasta dele.
        if (paradaNoTronco(s) - s.sobe > 0.3 || s.sobe <= 0) s.buraco = Math.max(0, s.buraco - dt / E.buraco.some_s);
        this.voltaDoEsquilo(s, dt);
        continue;
      }
      if (s.estado === 'fugindo') {
        // R18c: corre até a casca do tronco, do lado em que vem (não ao centro dele).
        const casca = pontoNaCasca(s, s.sobe, CASCA_M);
        if (andar(s, casca.x, casca.z, E.fuga_ms * dt)) {
          s.estado = 'no_tronco';
          s.seguroS = 0;
        }
        continue;
      }
      // R18e: no tronco sobe até o buraco (logo abaixo do 1º galho), entra, espera dentro e sai pelo mesmo buraco.
      this.passoNoTronco(s, dt, dist, j);
    }
  }

  /**
   * R18e: o esquilo no tronco. Sobe colado na casca até a beira do buraco
   * (`paradaNoTronco`); no último trecho o círculo escuro aparece na casca, do
   * lado dele, e ele entra de cabeça (R25: `toca` 0 → 1, o quanto do corpo já
   * passou da boca); dentro, o círculo some
   * depois. Espera ela ir longe (correr ou pular perto zera a espera; no clima
   * ruim, espera o clima deixar); então o círculo aparece de novo e ele sai
   * pelo mesmo buraco (`toca` 1 → 0) e desce de cabeça para baixo (livre).
   */
  private passoNoTronco(s: Ser, dt: number, dist: number, j: JogadorMicro): void {
    const E = this.defs.esquilo, B = E.buraco;
    if (s.saindo) {
      s.buraco = Math.min(1, s.buraco + dt / B.aparece_s);
      if (s.buraco >= 1) s.toca = Math.max(0, s.toca - dt / B.sai_s);
      if (s.toca <= 0) {
        s.saindo = false;
        s.estado = 'livre';
        s.alvo = null;
        s.pausaS = 0;
        s.seguroS = 0;
        // O clima piorou enquanto ele saía: volta para dentro.
        if (s.abrigo) this.fugirAoTronco(s);
      }
      return;
    }
    if (s.recua) {
      s.buraco = Math.min(1, s.buraco + dt / B.aparece_s);
      s.toca = Math.min(1, s.toca + dt / B.sai_s);
      s.dentroS = 0;
      s.seguroS = 0;
      if (s.toca >= 1) {
        s.recua = false;
        s.sobe = paradaNoTronco(s);
        naCasca(s);
      }
      return;
    }
    if (s.toca < 1) {
      const para = paradaNoTronco(s);
      s.sobe = Math.min(para, s.sobe + E.sobe_ms * dt);
      naCasca(s);
      // O círculo aparece só na hora: no último trecho da subida (o que ele sobe em `aparece_s`).
      if (s.sobe >= para - E.sobe_ms * B.aparece_s) s.buraco = Math.min(1, s.buraco + dt / B.aparece_s);
      if (s.sobe >= para && s.buraco >= 1) s.toca = Math.min(1, s.toca + dt / B.entra_s);
      s.dentroS = 0;
      s.seguroS = 0;
      return;
    }
    s.dentroS += dt;
    if (s.dentroS > B.some_s * 0.5) s.buraco = Math.max(0, s.buraco - dt / B.some_s);
    const seguro = dist > percebeA(j, E.longe_m) && !j.correndo && !j.noAr && !s.abrigo;
    s.seguroS = seguro ? s.seguroS + dt : 0;
    if (s.seguroS >= E.seguro_s) s.saindo = true;
  }

  /**
   * O esquilo sem árvore: cai até o chão e corre, pelo seco, para a mais perto
   * em que cabe (e passa a morar nela); sem nenhuma, para longe dela, trecho a
   * trecho, até sair da vista (`refazerSeres` o tira).
   */
  private passoSemArvore(s: Ser, dt: number, j: JogadorMicro, m: MundoCena): void {
    if (s.sobe > 0) {
      s.cai += GRAVIDADE_MS2 * dt;
      s.sobe = Math.max(0, s.sobe - s.cai * dt);
      return;
    }
    if (!s.alvo) {
      const t = m.tronco(s.x, s.z, OUTRA_ARVORE_M);
      if (t && caminhoSeco(m, s, t)) {
        s.trX = t.x;
        s.trZ = t.z;
        porNoTronco(s, t, this.defs);
        this.fugirAoTronco(s);
        const casa = pontoNaCasca(s, 0, 1);
        s.casaX = casa.x;
        s.casaZ = casa.z;
        return;
      }
      s.alvo = trechoParaLonge(m, s, j);
    }
    if (andar(s, s.alvo.x, s.alvo.z, this.defs.esquilo.fuga_ms * dt)) s.alvo = null;
  }

  /** Os que um golpe derrubou, como em `Microfauna.caidos`. */
  caidos(visita: VisitaCaido): void {
    for (const s of this.seres.values()) if (s.golpe) visita(s.x, s.z, camaDe(s.golpe), s.golpe.bateu);
  }

  /** Os seres à vista a até `raio` (m), como alvo de golpe. */
  alvos(x: number, z: number, raio: number, m: MundoCena, barra: Barra, visita: (a: AlvoDeGolpe) => void): void {
    for (const s of this.seres.values()) {
      if (s.alfa < 0.3 || s.toca > 0 || s.golpe?.fase === 'preso' || Math.hypot(s.x - x, s.z - z) > raio) continue;
      let a = this.comoAlvo.get(s);
      if (!a) this.comoAlvo.set(s, (a = new AlvoBicho(s.id, s.esp, s, {
        passa: passagem(s.esp, m, barra),
        largar: () => perderArvore(s),
        soprar: (de) => s.der && empurrarDeriva(s.der, de, s.x, s.z, s.fase, DEFS_REACAO.empurrao, DEFS_REACAO.empurrao_s),
        soprado: () => (s.der?.es ?? 0) > 0,
        ha: () => this.seres.get(s.id) === s,
      })));
      visita(a.aqui(s.golpe?.alto ?? (s.der ? s.alto : s.sobe)));
    }
  }
  private readonly comoAlvo = new WeakMap<Ser, AlvoBicho>();

  /** VF1e: um tronco desce: o esquilo que está no chão embaixo dele sai de lado, e a casa também. */
  abrirCaminho(v: Vao): void {
    for (const s of this.seres.values()) {
      if (s.der || s.sobe > 0 || s.estado === 'no_tronco') continue;
      const ate = sairDeLado(v, { ...MIUDO, x: s.x, z: s.z }), casa = sairDeLado(v, { ...MIUDO, x: s.casaX, z: s.casaZ });
      if (ate) Object.assign(s, ate);
      if (casa) Object.assign(s, { casaX: casa.x, casaZ: casa.z });
    }
  }

  /** R18c: o esquilo foge para o tronco: o lado da casca de onde ele está. */
  private fugirAoTronco(s: Ser): void {
    s.alvo = null;
    // R25: mal saiu do buraco (a cauda ainda está nele): recua para dentro, em vez de dar a volta no corpo.
    if (s.sobe > 0 && s.buraco > 0 && paradaNoTronco(s) - s.sobe < RECUA_M) {
      s.estado = 'no_tronco';
      s.recua = true;
      return;
    }
    s.estado = 'fugindo';
    // Já no tronco, segue do lado em que está.
    if (s.sobe <= 0 && Math.hypot(s.x - s.trX, s.z - s.trZ) > s.trR + 0.05) s.ang = Math.atan2(s.z - s.trZ, s.x - s.trX);
  }

  /**
   * R18c: o esquilo livre fora do lugar: desce o tronco em trechos de
   * `desce.passo_m` com pausas (olhando), depois volta para casa em
   * arrancadas de `volta.passo_m` com pausas — devagar, aos poucos.
   */
  private voltaDoEsquilo(s: Ser, dt: number): void {
    const E = this.defs.esquilo;
    if (s.alvo) {
      if (s.sobe > 0 || s.alvo.sobe > 0) {
        s.sobe = Math.max(s.alvo.sobe, s.sobe - E.desce.ms * dt);
        naCasca(s);
        if (s.sobe > s.alvo.sobe) return;
        s.alvo = null;
        s.pausaS = entre(E.desce.pausa_s, sorteioDoBicho(s.fase, s.n++));
        return;
      }
      if (!andar(s, s.alvo.x, s.alvo.z, E.volta.ms * dt)) return;
      s.alvo = null;
      s.pausaS = entre(E.volta.pausa_s, sorteioDoBicho(s.fase, s.n++));
      return;
    }
    if ((s.pausaS -= dt) > 0) return;
    if (s.sobe > 0) {
      s.alvo = { x: s.x, z: s.z, sobe: Math.max(0, s.sobe - entre(E.desce.passo_m, sorteioDoBicho(s.fase, s.n++))) };
      return;
    }
    const dc = Math.hypot(s.casaX - s.x, s.casaZ - s.z);
    if (dc < 0.05) return;
    const l = Math.min(dc, entre(E.volta.passo_m, sorteioDoBicho(s.fase, s.n++)));
    s.alvo = { x: s.x + ((s.casaX - s.x) / dc) * l, z: s.z + ((s.casaZ - s.z) / dc) * l, sobe: 0 };
  }

  /**
   * R18: um abalo (m, mundo): no raio, o voador é empurrado para fora (o
   * vento da habilidade como rajada forte) e o esquilo corre para o tronco.
   */
  abalo(a: Abalo): void {
    const R = DEFS_REACAO;
    const raio = raioDoAbalo(a, R);
    for (const s of this.seres.values()) {
      if (Math.hypot(s.x - a.x, s.z - a.z) > raio) continue;
      if (s.der) {
        const vento = a.tipo === 'vento';
        empurrarDeriva(s.der, a, s.x, s.z, s.fase, vento ? R.vento_forca : R.empurrao, vento ? R.vento_s : R.empurrao_s);
      } else if (s.estado === 'livre') this.fugirAoTronco(s);
    }
  }

  /** O que o fogo queima volta em `volta_queimado_s` s; o esquilo no alto do tronco escapa. */
  private passoDoFogo(dt: number, m: MundoCena): void {
    if (!this.fogo.passo(dt, m)) return;
    for (const [id, s] of this.seres) {
      if (!m.queimado!({ x: s.x, z: s.z, alto: s.esp === 'esquilo' ? s.sobe : 0 })) continue;
      this.seres.delete(id);
      if (!s.teste) this.fora.set(id, this.relogio + DEFS_REACAO.volta_queimado_s);
      this.queimados++;
    }
    if (this.fora.size > 2000) for (const [id, t] of this.fora) if (t <= this.relogio) this.fora.delete(id);
  }

  /**
   * Botão de teste: à noite um enxame de vagalumes; de dia duas borboletas, um
   * esquilo no tronco mais perto e uma libélula (com água rasa a até 10 m), em
   * volta dela e fora da regra do lugar. Devolve quantos pôs.
   */
  chamar(x: number, z: number, m: MundoCena, noite: boolean): number {
    const novos: Ser[] = [];
    for (let j = 0; j < (noite ? 6 : 0); j++) {
      const a = j * 1.1;
      novos.push(novoSer(`teste:vagalume:${j}`, 'vagalume', x + Math.cos(a) * (2 + j * 0.3), z + Math.sin(a) * (2 + j * 0.3), 0.4 + 0.15 * j, x, z, 0.13 * j, true));
    }
    if (!noite) this.chamarDeDia(x, z, m, novos);
    for (const s of novos) this.seres.set(s.id, s);
    return novos.length;
  }

  private chamarDeDia(x: number, z: number, m: MundoCena, novos: Ser[]): void {
    for (let j = 0; j < 2; j++) novos.push(novoSer(`teste:borboleta:${j}`, 'borboleta', x + 2.5 - j, z - 2 + j, 0.6, x, z, 0.4 + j * 0.3, true));
    const tr = m.tronco(x, z, 15);
    if (tr) {
      const e = novoSer('teste:esquilo', 'esquilo', tr.x + 1.5, tr.z + 1.5, 0, tr.x, tr.z, 0.7, true);
      porNoTronco(e, tr, this.defs);
      novos.push(e);
    }
    for (let r = 1; r <= 10; r++) {
      if (habitatEm(m, x + r, z) === 'raso') {
        novos.push(novoSer('teste:libelula', 'libelula', x + r, z, 0.5, x, z, 0.9, true));
        break;
      }
    }
  }

  /** Medição (registro). */
  estado(): Record<string, unknown> {
    const porEsp: Record<string, number> = {};
    for (const s of this.seres.values()) porEsp[s.esp] = (porEsp[s.esp] ?? 0) + 1;
    const flores = this.plantas.reduce((n, p) => n + (p.flor ? 1 : 0), 0);
    return { seres: this.seres.size, porEsp, plantas: this.plantas.length, flores, manchasFloridas: this.floridos.length, queimados: this.queimados };
  }
}

function novoSer(id: string, esp: EspecieCena, x: number, z: number, alto: number, trX: number, trZ: number, fase: number, teste: boolean): Ser {
  return {
    id, esp, casaX: x, casaZ: z, x, z, alto, sobe: 0, cai: 0, estado: 'livre', trX, trZ, seguroS: 0, fase, teste, der: esp === 'esquilo' ? null : novaDeriva(),
    trR: DEFS_CENA.esquilo.raio_tronco_m, casca: null, ang: Math.atan2(z - trZ, x - trX) || fase * Math.PI * 2, pausaS: 0, alvo: null, n: 0,
    trG: alturaDoBuraco(DEFS_CENA.esquilo.galho_m), toca: 0, buraco: 0, saindo: false, recua: false, flor: null, dentroS: 0,
    embora: false, abrigo: false, limiar: limiarDoBicho(fase), alfa: 1, golpe: null,
  };
}

/** R18c: o raio do tronco (m) a `h` m do chão: afina ~25 % até 3 m (o pé engrossado do R7 embaixo). */
export function raioDoTroncoEm(raioBase: number, h: number): number {
  return raioBase * (1 - 0.25 * clamp01(h / 3));
}

/**
 * R18e: a altura do buraco do esquilo (m acima do chão): `abaixo_m` abaixo do
 * 1º galho, sempre abaixo dele (no mínimo a 60 % dele, na árvore baixa).
 */
export function alturaDoBuraco(galho: number, defs: DefsCena = DEFS_CENA): number {
  const g = Math.max(0, galho);
  return Math.max(g * 0.6, g - defs.esquilo.buraco.abaixo_m);
}

const GRAVIDADE_MS2 = 9.8;
/** O esquilo sem árvore procura outra até esta distância (m) e, sem ela, foge em trechos deste tamanho (m). */
const OUTRA_ARVORE_M = 10, TRECHO_LONGE_M = 5;

/** A árvore do esquilo saiu: ele a larga onde está (e o buraco vai com ela). */
function perderArvore(s: Ser): void {
  s.estado = 'sem_arvore';
  s.cai = s.toca = s.buraco = 0;
  s.saindo = s.recua = false;
  s.alvo = null;
}

/** Só há seco de `p` a `q`? */
function caminhoSeco(m: MundoCena, p: { x: number; z: number }, q: { x: number; z: number }): boolean {
  const n = Math.ceil(Math.hypot(q.x - p.x, q.z - p.z));
  for (let k = 1; k <= n; k++) if (m.prof(p.x + ((q.x - p.x) * k) / n, p.z + ((q.z - p.z) * k) / n) > MOLHADO) return false;
  return true;
}

/** O fim do próximo trecho da fuga: em 16 rumos, o mais longe dela por terra (ilhado, o mais longe). */
function trechoParaLonge(m: MundoCena, s: Ser, ela: { x: number; z: number }): { x: number; z: number; sobe: number } {
  let melhor = { x: s.x, z: s.z, sobe: 0 }, nota = -Infinity;
  for (let k = 0; k < 16; k++) {
    const a = (k / 16) * Math.PI * 2, p = { x: s.x + Math.cos(a) * TRECHO_LONGE_M, z: s.z + Math.sin(a) * TRECHO_LONGE_M, sobe: 0 };
    const n = Math.hypot(p.x - ela.x, p.z - ela.z) - (caminhoSeco(m, s, p) ? 0 : 100);
    if (n <= nota) continue;
    nota = n;
    melhor = p;
  }
  return melhor;
}

/** R25: a que velocidade (m/s) a borboleta voa para a flor nova. */
const TROCA_FLOR_MS = 0.7;

/** R18c: o corpo do esquilo fica a esta distância (m) da casca. */
export const CASCA_M = 0.07;

/** R25: os pés do esquilo param a esta distância (m) abaixo do meio do buraco: a cabeça já está na beira dele. */
const ABAIXO_DA_BOCA = 0.3;
/** R25: até isto (m) abaixo da parada, descendo, a cauda do esquilo ainda está no buraco. */
const RECUA_M = 0.3;
/** R25: a altura (m) em que o esquilo para para entrar no buraco, e aonde chega ao sair dele. */
export const paradaNoTronco = (s: Pick<Ser, 'trG'>): number => Math.max(0, s.trG - ABAIXO_DA_BOCA);

/** Meia largura (m) do tronco à altura `h`, visto do lado `ang`. */
function meiaLarguraDo(casca: TroncoCena['casca'], raio: number, h: number, ang: number): number {
  if (!casca) return raioDoTroncoEm(raio, h);
  const a = casca(h, ang + Math.PI / 2), b = casca(h, ang - Math.PI / 2);
  return Math.hypot(a[0] - b[0], a[1] - b[1]) / 2;
}

/** R25: o esquilo cabe nesta árvore? O buraco fica alto o bastante para ele chegar de cabeça, e o tronco ali é mais grosso que ele. */
export function cabeOEsquilo(t: TroncoCena, defs: DefsCena = DEFS_CENA): boolean {
  const { alto_min_m, meia_largura_min_m } = defs.esquilo.buraco;
  const g = alturaDoBuraco(t.galho ?? defs.esquilo.galho_m, defs), raio = t.raio ?? defs.esquilo.raio_tronco_m;
  return g >= alto_min_m && [0, Math.PI / 2].every((a) => meiaLarguraDo(t.casca, raio, g, a) >= meia_largura_min_m);
}

/** R25: a árvore do esquilo — das `copas` a até `raio` m, a mais perto em que ele cabe; `detalhar` dá o tronco da copa `i`. */
export function troncoDoEsquilo<T extends { x: number; z: number }>(
  copas: readonly T[], x: number, z: number, raio: number, detalhar: (c: T, i: number) => TroncoCena, defs: DefsCena = DEFS_CENA,
): TroncoCena | null {
  const perto: { i: number; d: number }[] = [];
  for (let i = 0; i < copas.length; i++) {
    const c = copas[i];
    if (Math.abs(c.x - x) > raio || Math.abs(c.z - z) > raio) continue;
    const d = Math.hypot(c.x - x, c.z - z);
    if (d <= raio) perto.push({ i, d });
  }
  for (const { i } of perto.sort((a, b) => a.d - b.d)) {
    const t = detalhar(copas[i], i);
    if (cabeOEsquilo(t, defs)) return t;
  }
  return null;
}

/** O tronco do esquilo: o raio, a casca e a altura do buraco (o que o mundo não sabe vem dos dados). */
function porNoTronco(s: Ser, t: TroncoCena | null | undefined, defs: DefsCena): void {
  s.trR = t?.raio ?? defs.esquilo.raio_tronco_m;
  s.trG = alturaDoBuraco(t?.galho ?? defs.esquilo.galho_m, defs);
  s.casca = t?.casca ?? null;
}

/** O ponto (m, mundo) do lado do esquilo no tronco dele, à altura `h` e a `folga` m da casca. */
export function pontoNaCasca(s: Ser, h: number, folga: number): { x: number; z: number } {
  const c = Math.cos(s.ang), sn = Math.sin(s.ang);
  if (s.casca) {
    const [px, pz] = s.casca(h, s.ang);
    return { x: s.trX + px + c * folga, z: s.trZ + pz + sn * folga };
  }
  const r = raioDoTroncoEm(s.trR, h) + folga;
  return { x: s.trX + c * r, z: s.trZ + sn * r };
}

/** B62: meia largura (m) do tronco à altura `h`, vista do lado do esquilo: o buraco cabe nela. */
export function meiaLarguraNaCasca(s: Ser, h: number): number {
  return meiaLarguraDo(s.casca, s.trR, h, s.ang);
}

/** R18c: o esquilo no tronco fica colado na casca, do lado `ang`, à altura em que está (o corpo a ~7 cm da casca). */
export function naCasca(s: Ser): void {
  const p = pontoNaCasca(s, s.sobe, CASCA_M);
  s.x = p.x;
  s.z = p.z;
}

/** Anda até `(tx, tz)`; `true` quando chegou. */
function andar(s: Ser, tx: number, tz: number, passo: number): boolean {
  const ax = tx - s.x, az = tz - s.z, l = Math.hypot(ax, az);
  if (l <= passo || l < 0.05) {
    s.x = tx;
    s.z = tz;
    return true;
  }
  s.x += (ax / l) * passo;
  s.z += (az / l) * passo;
  return false;
}
