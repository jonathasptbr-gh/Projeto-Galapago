/**
 * NASCE GRAMA AQUI, E COM QUE ALTURA? A regra do lugar numa casa só, para o semeio (a região inteira, `regraDaRegiao`)
 * e para quem pergunta por ponto. Parte nova em `alturaDaGrama` vale para todos; em `celulasDaGramaAosPoucos` ou `fatorDaGrama`,
 * para o semeio e o som do passo: a microfauna e o cenário vivo (`crescerDaGramaNaArea`) só leem a altura e a margem da água.
 *
 * O que os dois lados respondem diferente, de propósito: na urze o semeio tira só a cerda sob a copa que a flora plantou, e o passo
 * conta a urze como grama; o fio nasce até `PASSA_DA_CELULA` fora da célula, e o passo olha em volta dela. Os fios soltos da margem
 * soam como grama (`nasceSolto`); o painel por perto e o ralo do bebedouro, que o semeio ainda cobra deles, o passo não confere. A parede de terra (`encosta`, em `grama_lote`) e as tiradas (`tiradas_grama`) ficam fora daqui.
 * Puro: sem `three`, DOM ou `Math.random`; roda no Worker.
 */
import { deUmaVez, type AosPoucos } from '../aos_poucos';
import { GRAMA_SOME, gramaNaBorda, type OpcoesInstanciar } from '../grama_lote';
import { SOB_A_COPA, sobUrzeDaSerra } from '../urze';
import { CARTAO_ARBUSTO, CARTAO_ARBUSTO_FLOR, type CartaoBeira } from './beira_plantas';
import { clareirasPerto } from './clareiras';
import { coberturaDaMontanha, coberturaVazia, porteDaGrama } from './cobertura_montanha';
import { campoGramaAlta } from './grama_alta';
import type { MapaGerado } from './janela';
import { naLajeDaMontanha } from './lajes_montanha';
import { gradeDaMargem, LONGE_DA_BEIRA, type MargemDaGrama } from './margem_grama';
import { MATA_ZONAS, florNaMata, gramaNaTrilha, porteNaMata, tomboNaTrilha, trilhaLimpa } from './mata_zonas';
import { MONTANHA, encostaSemPlanta, pesoDaMontanha } from './montanha';
import { aguaComBordaEm, aguaPodeTocarArea, margemVivaDoRelevo } from './relevo';
import { RELEVO_NOVO } from './relevo_opcao';
import { ruidoValor, smoothstep } from './ruido';
import { celulasComCapimDaSerra, gramaNaSerra, serraVazia } from './serra';
import type { Covas } from './tiradas_grama';
import { porteDaSerra } from './zonas_serra';

type Ponto = (x: number, z: number) => number;

/** O chão do plantio: o da planta (grampeado no campo) e o que vale também fora dele (a inclinação e a cobertura na borda). Os dois, sempre. */
export interface ChaoDaGrama { planta: Ponto; exato: Ponto }

/** Receita mínima do gramado para a célula d'água rasa receber grama. */
const GRAMADO_CELULA = 0.35;

/**
 * Gramado até a água (R1): a célula d'água (`~`) rasa, rente à beira de um
 * lado de rio com receita de gramado — e, desde a N1, a de toda beira comum
 * (sem lama com causa, cascalho ou barranco) com o centro a menos de 0,6 u da
 * linha d'água —, vira célula de grama (`,`) para o
 * semeio: a parte seca dela recebe o tapete cheio até a beira; a distância
 * real à linha d'água (`margemDaGramaNaArea`) tira tudo o que cai na água. Só a cópia para a grama:
 * o mapa e a travessia não mudam.
 */
export function celulasComGramaNaAgua(
  celulas: string[],
  origem: readonly [number, number],
  semente: number,
): string[] {
  const altura = celulas.length;
  const largura = celulas[0]?.length ?? 0;
  if (!aguaPodeTocarArea(origem[0], origem[1], largura, altura, semente)) return celulas;
  let saida: string[] | null = null;
  for (let z = 0; z < altura; z++) {
    const linha = celulas[z];
    let nova: string[] | null = null;
    for (let x = 0; x < linha.length; x++) {
      if (linha[x] !== '~') continue;
      const wx = origem[0] + x + 0.5, wz = origem[1] + z + 0.5;
      const b = aguaComBordaEm(wx, wz, semente).borda;
      if (!(b > 0 && b < 1.2)) continue;
      const v = margemVivaDoRelevo(wx, wz, semente);
      // N1: a beira comum é vegetada até a água — a célula d'água rente à
      // beira (centro a menos de 0,6 u dela) também entra no semeio, senão a
      // densidade da máscara rareava a grama na última célula de terra; a
      // distância real à água (`margemDaGramaNaArea`) tira os fios da água.
      const vegetada = b < 0.6 && v.lama < 0.45 && v.cascalho < 0.3 && v.barranco < 0.5;
      if (v.gramado < GRAMADO_CELULA && !vegetada) continue;
      nova ??= linha.split('');
      nova[x] = ',';
    }
    if (nova) {
      saida ??= celulas.slice();
      saida[z] = nova.join('');
    }
  }
  return saida ?? celulas;
}

/** As células em que a grama nasce: a água rasa do gramado (R1) e o capim da serra. Em pedaços. */
export function* celulasDaGramaAosPoucos(celulas: string[], origem: readonly [number, number], semente: number): AosPoucos<string[]> {
  const naAgua = celulasComGramaNaAgua(celulas, origem, semente);
  yield;
  return celulasComCapimDaSerra(naAgua, origem, semente);
}

/** O fator 0..1 da grama pela cobertura da montanha e da serra e pela margem da água, sem a trilha de bicho. */
const semATrilha = (monte: Ponto | undefined, perto: Ponto | undefined): Ponto | undefined =>
  // RT8: com o relevo novo a regra da parede de terra (`instanciarGramaAosPoucos`) vale também longe da água.
  monte && perto ? (x, z) => monte(x, z) * perto(x, z) : monte ?? perto ?? (RELEVO_NOVO.ligada ? () => 1 : undefined);

/**
 * O fator 0..1 da grama no ponto: a cobertura da montanha e da serra (`gramaPelaCobertura`), a margem da água e, LC5, a trilha de
 * bicho da mata, onde não nasce fio. `undefined`: nada o muda na área.
 */
function fatorDaGrama(monte: Ponto | undefined, perto: Ponto | undefined, semente: number): Ponto | undefined {
  const doLugar = semATrilha(monte, perto);
  return MATA_ZONAS.ligada ? (x, z) => (doLugar ? doLugar(x, z) : 1) * gramaNaTrilha(x, z, semente) : doLugar;
}

/** R27: o fator da margem com o da grama alta: onde a margem encurta a grama (orla, trilho do bebedouro), vale o dela. */
function comGramaAlta(margem: number, alta: (x: number, z: number) => number, x: number, z: number): number {
  return margem < 1 ? margem : Math.max(margem, alta(x, z));
}

/**
 * R27 e MA3: quantas vezes a grama cresce no ponto, dado o fator da margem: com as manchas altas, e na montanha mais curta morro acima.
 * Abaixo de `GRAMA_SOME` não há grama (margem aberta): quem lê a altura conta com isso, e o capim do alto não passa dele.
 */
function alturaDaGrama(alta: (x: number, z: number) => number, semente: number): (margem: number, x: number, z: number) => number {
  if (MATA_ZONAS.ligada) return (margem, x, z) => {
    const k = comGramaAlta(margem, alta, x, z);
    if (k <= GRAMA_SOME) return k;
    // O capim alto da beira e o dos montes têm o porte deles também na mata.
    const daMata = 1 + (porteNaMata(x, z, semente) - 1) * (1 - smoothstep(1, 1.3, k));
    return Math.max(GRAMA_SOME, k * porteDaGrama(x, z, semente) * porteDaSerra(x, z, semente) * daMata);
  };
  return (margem, x, z) => {
    const k = comGramaAlta(margem, alta, x, z);
    return k <= GRAMA_SOME ? k : Math.max(GRAMA_SOME, k * porteDaGrama(x, z, semente) * porteDaSerra(x, z, semente));
  };
}

/** Cobertura de grama em que os fios começam a sumir e em que o tapete é cheio, e quanto o ruído miúdo (u) a parte em tufos soltos. */
const COBERTURA_CHEIA: readonly [number, number] = [0.12, 0.8];
const TUFO_SOLTO = 0.75;
const TUFO_LADO = 1.3;
const S_TUFO_SOLTO = 71123;

/**
 * MA3: o fator 0..1 da grama pela cobertura da montanha e da serra,
 * lida numa grade de 0,5 u só onde se pergunta (`undefined` fora delas): a orla
 * encolhe os fios e o limiar da beira (`GRAMA_SOME`) os corta, sem degrau de
 * célula. No pé da urze da serra não nasce fio.
 */
function gramaPelaCobertura(r: MapaGerado, semente: number, chao: (x: number, z: number) => number): ((x: number, z: number) => number) | undefined {
  const [x0, z0] = r.origem;
  const monte = MONTANHA.ligada && [0, 1].some((a) => [0, 1].some((b) => pesoDaMontanha(x0 + a * r.largura, z0 + b * r.altura, semente) > 0));
  const serra = r.celulas.some((l) => l.includes('^')) ? serraVazia() : null;
  if (!monte && !serra) return undefined;
  const nx = r.largura * 2 + 3, nz = r.altura * 2 + 3, lido = new Float32Array(nx * nz).fill(NaN);
  const c = coberturaVazia(), urze = serra && sobUrzeDaSerra(semente);
  const em = (i: number, k: number): number => {
    const q = k * nx + i;
    if (Number.isNaN(lido[q])) {
      const x = x0 - 0.5 + i / 2, z = z0 - 0.5 + k / 2;
      let v = 1;
      if (monte) {
        coberturaDaMontanha(x, z, semente, chao, c);
        // Os tufos soltos ficam na orla: nem no meio do gramado nem onde já não há grama nenhuma.
        const solto = TUFO_SOLTO * (ruidoValor(x / TUFO_LADO, z / TUFO_LADO, S_TUFO_SOLTO + semente) - 0.5) * smoothstep(0.02, 0.2, c.grama);
        v = 1 - c.peso * (1 - smoothstep(COBERTURA_CHEIA[0], COBERTURA_CHEIA[1], c.grama + solto));
      }
      if (serra) {
        v *= gramaNaSerra(x, z, semente, chao, serra);
        if (v > 0 && serra.peso > 0.5 && urze!(x, z)) v = 0;
      }
      lido[q] = v;
    }
    return lido[q];
  };
  return (x, z) => {
    const u = Math.min(nx - 2, Math.max(0, (x - x0 + 0.5) * 2)), v = Math.min(nz - 2, Math.max(0, (z - z0 + 0.5) * 2));
    const i = Math.floor(u), k = Math.floor(v), fx = u - i, fz = v - k;
    return (em(i, k) * (1 - fx) + em(i + 1, k) * fx) * (1 - fz) + (em(i, k + 1) * (1 - fx) + em(i + 1, k + 1) * fx) * fz;
  };
}

/** A touceira do urzal que o plano da flora aceita: a que ele recusa (laje, parede, pedra da montanha, clareira, água, cova) não tira cerda nenhuma. */
const urzalPlantado = (semente: number, chao: (x: number, z: number) => number, covas: Covas | undefined) => ({ x, z }: { x: number; z: number }): boolean => {
  if (covas?.tira(x, z, 0) || naLajeDaMontanha(x, z, semente) || encostaSemPlanta(x, z, semente, chao) || aguaComBordaEm(x, z, semente).borda > -1) return false;
  if (clareirasPerto(x, z, x, z, semente).some((c) => Math.hypot(x - c.x, z - c.z) <= c.raio + 0.8)) return false;
  return !MONTANHA.ligada || pesoDaMontanha(x, z, semente) <= 0 || coberturaDaMontanha(x, z, semente, chao).grama >= 0.35;
};

/** Quanto da grama a trilha de bicho (`gramaNaTrilha`) e a rocha da serra (`gramaPelaCobertura`) deixam para um fio solto ainda nascer. */
const SOLTO_NA_TRILHA = 0.7, SOLTO_NA_ROCHA = 0.5;
/** O fio solto da borda nasce no ponto? A mesma resposta para o semeio, que ainda pede um painel por perto, e para o passo. `solta`: a da margem; `cobre`: a cobertura da serra. */
const nasceSolto = (solta: (x: number, z: number) => boolean, cobre: Ponto | undefined, semente: number) => (x: number, z: number): boolean =>
  solta(x, z) && (!MATA_ZONAS.ligada || gramaNaTrilha(x, z, semente) > SOLTO_NA_TRILHA) && (!cobre || cobre(x, z) > SOLTO_NA_ROCHA);

/** A regra do lugar para o semeio de uma região (`instanciarGramaAosPoucos`). `margem`: a da água, se ela toca a região. */
export function regraDaRegiao(regiao: MapaGerado, semente: number, margem: MargemDaGrama | undefined, chaoExato: Ponto, covas?: Covas): Pick<
  OpcoesInstanciar, 'pertoDaAgua' | 'linhaDaBeira' | 'acabaPerto' | 'soltaNaBeira' | 'secoNaBeira' | 'deitarNaAgua' | 'crescerNaAgua' | 'gastarNaAgua' | 'sobPlanta' | 'florir'
> {
  const altura1 = alturaDaGrama(campoGramaAlta(semente), semente);
  // R27: as manchas de grama alta ficam além do capim da beira; onde a grama da margem é outra, vale a da margem.
  const crescerNaAgua = (x: number, z: number): number => altura1(margem ? margem.crescer(x, z) : 1, x, z);
  const naMata = MATA_ZONAS.ligada, cobre = gramaPelaCobertura(regiao, semente, chaoExato), semTrilha = semATrilha(cobre, margem?.perto);
  return {
    pertoDaAgua: fatorDaGrama(cobre, margem?.perto, semente),
    linhaDaBeira: naMata && semTrilha ? { fator: semTrilha, trilha: (x, z) => gramaNaTrilha(x, z, semente) } : undefined,
    acabaPerto: margem?.acabaPerto,
    soltaNaBeira: margem && nasceSolto(margem.solta, cobre, semente),
    secoNaBeira: margem?.seco,
    // LC5: o fio da beira da trilha tomba sobre a terra.
    deitarNaAgua: naMata ? (x, z) => Math.max(margem ? margem.deitar(x, z) : 0, tomboNaTrilha(x, z, semente, crescerNaAgua)) : margem?.deitar,
    crescerNaAgua,
    gastarNaAgua: margem?.gastar,
    sobPlanta: regiao.celulas.some((l) => l.includes('^')) ? sobUrzeDaSerra(semente, SOB_A_COPA, urzalPlantado(semente, chaoExato, covas)) : undefined,
    florir: naMata ? (x, z) => florNaMata(x, z, semente) : undefined,
  };
}

/** Os cartões da beira sem os que caem na trilha de bicho da mata; a moita é obstáculo e fica inteira. */
export function beiraForaDaTrilha(beira: readonly CartaoBeira[] | undefined, semente: number): readonly CartaoBeira[] | undefined {
  return MATA_ZONAS.ligada ? beira?.filter((b) => b.tipo === CARTAO_ARBUSTO || b.tipo === CARTAO_ARBUSTO_FLOR || !trilhaLimpa(b.x, b.z, semente)) : beira;
}

/** O fator de crescer da grama numa área, lido do mundo ponto a ponto. */
export interface CrescerDaGrama {
  /** O mesmo número da grama desenhada: `MargemDaGrama.crescer` perto da água e a grama alta (R27) longe dela; 1 no resto. */
  crescer: (x: number, z: number) => number;
  /** SM2: `MargemDaGrama.perto`, 1 sem água na área. */
  perto: (x: number, z: number) => number;
  /** O ponto está na faixa da borda, em chão em que a margem deixa nascer fio solto? */
  solta: (x: number, z: number) => boolean;
  /** A margem da água deixa grama no ponto? Na lama nua e no cascalho, não. */
  temGrama: (x: number, z: number) => boolean;
  /** Quantos pontos da grade já foram lidos do mundo — medição. */
  lidos: () => number;
}

/**
 * O `crescer` de `margemDaGramaNaArea` para quem pede poucos pontos (a
 * microfauna e o cenário vivo): a mesma área, a mesma grade de 1 u e os mesmos
 * números, mas cada ponto da grade só é lido quando uma consulta o usa — ~50 µs
 * por ponto, 1089 numa área de 32 u.
 */
export function crescerDaGramaNaArea(
  x0: number,
  z0: number,
  largura: number,
  altura: number,
  semente: number,
): CrescerDaGrama {
  const grade = gradeDaMargem(x0, z0, largura, altura, semente);
  const alta = campoGramaAlta(semente), altura1 = alturaDaGrama(alta, semente);
  const longe = (x: number, z: number): number => altura1(1, x, z);
  if (!grade) return { crescer: longe, perto: () => 1, solta: () => false, temGrama: () => true, lidos: () => 0 };
  const daqui = {
    crescer: (x: number, z: number): number => {
      // Longe da beira só a grama alta (R27) muda o fator, com ou sem água na área.
      if (grade.distancia(x, z) >= LONGE_DA_BEIRA) return altura1(1, x, z);
      grade.alocar();
      const k = grade.margem.crescer(x, z);
      // A busca da beira (`temBeira`) pode varrer a área: só quando a resposta depende dela.
      return altura1(k === 1 || !grade.temBeira() ? 1 : k, x, z);
    },
    perto: (x: number, z: number): number => {
      if (grade.distancia(x, z) >= LONGE_DA_BEIRA) return 1;
      grade.alocar();
      const k = grade.margem.perto(x, z);
      return k === 1 || !grade.temBeira() ? 1 : k;
    },
    solta: (x: number, z: number): boolean => {
      if (grade.distancia(x, z) >= LONGE_DA_BEIRA) return false;
      grade.alocar();
      return grade.margem.acabaPerto(x, z) && grade.margem.solta(x, z) && grade.temBeira();
    },
    lidos: grade.lidos,
  };
  return { ...daqui, temGrama: (x, z) => gramaNaBorda(daqui.perto(x, z), x, z) };
}

/** A grama como a fauna e o cenário vivo a leem: quanto cresce no ponto, onde a margem não deixa nenhuma e o `capim` que se vê (0 onde não se `pisa` nele). `margem`: a da área do ponto. */
export const gramaDaCena = (margem: (x: number, z: number) => CrescerDaGrama, pisa: (x: number, z: number) => boolean): { grama: Ponto; semGrama: (x: number, z: number) => boolean; capim: Ponto } => ({
  capim: (x, z) => (pisa(x, z) ? margem(x, z).crescer(x, z) : 0),
  grama: (x, z) => margem(x, z).crescer(x, z), semGrama: (x, z) => !margem(x, z).temGrama(x, z),
});

/** Até onde (u) do meio dela as patas pisam: a grama ao lado também é a que se vê e se ouve. */
const PATAS = 0.4;
/** Até onde (u) o fio nasce para fora da célula de grama dele. */
const PASSA_DA_CELULA = 0.3;
/** Onde se lê em volta dela: no meio, a meio caminho e na ponta, para não pular uma faixa estreita de grama. */
const naVolta = (r: number): (readonly [number, number])[] => [0, 1, 2, 3, 4, 5, 6, 7].map((i) => [r * Math.cos((i * Math.PI) / 4), r * Math.sin((i * Math.PI) / 4)] as const);
const EM_VOLTA = [[0, 0] as const, ...naVolta(PATAS), ...naVolta(PATAS / 2)];
/** Na margem, a grama ainda é cheia até esta distância (u) da linha dela: os fios soltos (`grama_borda`). */
const NOS_SOLTOS = naVolta(0.75);

/**
 * SM2: ela pisa grama desenhada no ponto da janela? As regras do semeio
 * (célula, cobertura da montanha e da serra, margem e trilha), lidas só onde se
 * pergunta: o passo que se ouve segue o que se vê. A urze da serra conta como grama. `margem` é `crescerDaGramaNaArea`
 * na área do ponto. A cratera e a laje, que tiram a grama depois, ficam com quem chama;
 * a clareira do estilo, a cova da árvore caída e o capim queimado não contam: ali o chão nu ainda soa a grama.
 */
export function gramaDesenhada(
  janela: MapaGerado, margem: (x: number, z: number) => Pick<CrescerDaGrama, 'perto' | 'solta'>, chao: (x: number, z: number) => number,
): (x: number, z: number) => boolean {
  const { origem, semente } = janela;
  const cobre = gramaPelaCobertura(janela, semente, chao), daMargem: Ponto = (x, z) => margem(x, z).perto(x, z);
  // O fio solto segue a linha da beira, que não conta a trilha.
  const fator = fatorDaGrama(cobre, daMargem, semente)!, linha = semATrilha(cobre, daMargem)!;
  const solto = nasceSolto((x, z) => margem(x, z).solta(x, z), cobre, semente);
  const urze = sobUrzeDaSerra(semente);
  const simboloEm = (x: number, z: number): string | undefined => janela.celulas[Math.floor(z) - origem[1]]?.[Math.floor(x) - origem[0]];
  const comGrama = (x: number, z: number): boolean => {
    const simbolo = simboloEm(x, z), aqui: [number, number] = [Math.floor(x), Math.floor(z)];
    return !!simbolo && deUmaVez(celulasDaGramaAosPoucos([simbolo], aqui, semente))[0] === ',';
  };
  const p = PASSA_DA_CELULA;
  const noPonto = (k: Ponto, x: number, z: number): boolean => {
    if (!comGrama(x, z)) {
      if (!comGrama(x - p, z) && !comGrama(x + p, z) && !comGrama(x, z - p) && !comGrama(x, z + p)) return false;
    } else if (simboloEm(x, z) === '^' && urze(x, z)) return true;
    return gramaNaBorda(k(x, z), x, z);
  };
  return (x, z) => EM_VOLTA.some(([a, b]) => noPonto(fator, x + a, z + b)) || (solto(x, z) && NOS_SOLTOS.some(([a, b]) => noPonto(linha, x + a, z + b)));
}
