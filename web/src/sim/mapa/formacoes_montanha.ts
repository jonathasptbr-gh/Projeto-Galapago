/**
 * MA4: as formações grandes e raras da montanha — os pináculos em volta de
 * cada cume e os arcos nos patamares. Cada uma sai de uma regra (candidatos
 * sorteados pela semente, os que cabem no chão e o melhor deles), sem
 * coordenada escolhida, e a lista é uma só para a montanha: qualquer janela
 * lê as mesmas. A laje e a saliência, que são muitas, saem por célula
 * (`pedras_montanha`). Puro; vazio com a opção desligada.
 */
import { ARCO, TOPO_PINACULO } from '../pedra_malha';
import { TAU } from '../vec';
import { alturaJogoEm, inclinacaoJogoEm } from './altura_jogo';
import { ALTURA_JANELA, LARGURA_JANELA, sal } from './campo';
import { clareirasPerto } from './clareiras';
import { MONTANHA, RAIO_MACICO, chaveDoMundo, primeiraMontanha, somaDaMontanha } from './montanha';
import { receberPlano, type Plano } from './paredoes';
import { PAREDOES_NOVOS } from './relevo_opcao';
import { NA_TRILHA, caminhoEm, chaoDoMiolo, quedaDoMiolo } from './montanha_pedra';
import { LONGE_DO_RELEVO, distanciaDaAguaDoRelevo, granitoDoRelevo, planoDoRelevo, rampaDoRelevo, rampasDoRelevo } from './relevo';
import { hash2, smoothstep } from './ruido';

export interface Formacao {
  tipo: 'pinaculo' | 'arco';
  x: number;
  z: number;
  /** Escala no chão e altura (× a escala), como em `PedraDaMontanha`. */
  escala: number;
  alto: number;
  giro: number;
  /** Quanto (u) ela entra no chão do centro. */
  afunda: number;
  /** De granito; se não, de rocha em camadas. */
  granito: boolean;
  /** Os círculos que barram: centro e raio (u). */
  pes: ReadonlyArray<{ x: number; z: number; raio: number }>;
}

/** Raio (u) que a pedra fecha por unidade de escala, e a folga do corpo que passa ao lado. */
export const FECHA = 0.85;
const PASSAGEM = 1.1;

/**
 * A pedra fecharia uma passagem? Em volta dela o chão andável forma mais de um
 * trecho, separados por parede ou queda: era por ali que se ia de um ao outro.
 */
export function fechaPassagem(x: number, z: number, escala: number, chao: (x: number, z: number) => number, folga = PASSAGEM, passo = 0.4, n = 16): boolean {
  const r = FECHA * escala + folga;
  const anda = (i: number): boolean => {
    const a = (i / n) * Math.PI * 2, px = x + r * Math.cos(a), pz = z + r * Math.sin(a);
    return Math.hypot(chao(px + passo, pz) - chao(px - passo, pz), chao(px, pz + passo) - chao(px, pz - passo)) < 2 * passo;
  };
  let trechos = 0, antes = anda(n - 1);
  for (let i = 0; i < n; i++) {
    const agora = anda(i);
    if (agora && !antes) trechos++;
    antes = agora;
  }
  return trechos > 1;
}

/** As folgas das voltas rente à pedra: nelas aparece o canto de chão que sobra entre ela e a parede ou a queda. */
const RENTE = [0.3, 0.55, 0.85] as const;
/** Passo (u) e pontos das voltas rentes: cabe num triângulo do chão, e nenhum canto fica entre dois pontos. */
const PASSO_FINO = 0.02;
const PONTOS_FINOS = 28;
/** `fechaPassagem` rente à pedra, no chão exato. */
export function fechaCanto(x: number, z: number, escala: number, chao: (x: number, z: number) => number): boolean {
  return RENTE.some((f) => fechaPassagem(x, z, escala, chao, f, PASSO_FINO, PONTOS_FINOS));
}

/** Pináculos por cume (de 1 a este), candidatos olhados, a altura (u) e a escala, e a menor distância (u) entre dois. */
const POR_CUME = 3;
const CANDIDATOS = 70;
const PINACULO_ALTO: readonly [number, number] = [5, 10];
const PINACULO_ESCALA: readonly [number, number] = [1, 1.5];
const ENTRE_PINACULOS = 11;
/** A que distância do cume ele nasce: do afastamento (u) à fração do raio da pirâmide. */
const DO_CUME = 7;
const NO_RAIO = 0.3;
/** Arcos por montanha, candidatos, a faixa de altura (soma lisa, u), a distância (u) entre dois e a boa da rampa. */
const ARCOS = 2;
const CANDIDATOS_ARCO = 420;
const ARCO_ALTURA: readonly [number, number] = [22, 96];
const ENTRE_ARCOS = 90;
const DA_RAMPA: readonly [number, number] = [6, 45];
/** Inclinação (graus) do chão em que uma formação se firma, e o desnível (u) entre os dois pés do arco. */
const FIRME = 27;
/** Na montanha de pedra, a maior queda (u/u) do miolo num patamar. */
const NO_PATAMAR = 0.5;
const DESNIVEL_ARCO = 0.9;
/** Quanto (u) para cada lado do arco o chão do vão tem de se andar, e a inclinação (graus) até a qual vale. */
const PELO_VAO = 3;
const ANDA_NO_VAO = 38;
/** Distância (u) da água e da beira da clareira. */
const LONGE_DA_AGUA = 7;
const LONGE_DA_CLAREIRA = 5;
/** Quanto (u) o pé entra no chão. */
const ENTERRA = 0.5;
/** Folga (u) em volta do pé em que não nasce outra pedra que barre, nem árvore. */
export const VAO_DA_FORMACAO = 1.35;

const S_PINACULO = 60013;
const S_ARCO = 60029;

const memo = new Map<number, readonly Formacao[]>();
const NENHUMA: readonly Formacao[] = [];
function guardar(semente: number, f: readonly Formacao[]): readonly Formacao[] {
  if (memo.size > 8) memo.clear();
  memo.set(chaveDoMundo(semente), f);
  return f;
}

/** As formações da montanha da semente. */
export function formacoesDaMontanha(semente: number): readonly Formacao[] {
  if (!MONTANHA.ligada) return NENHUMA;
  return memo.get(chaveDoMundo(semente)) ?? guardar(semente, [...(PAREDOES_NOVOS.ligada ? arcosNaTrilha(semente) : arcos(semente)), ...pinaculos(semente)]);
}

/** O que se sabe da montanha inteira: o plano dos paredões (com a divisa das rochas) e as formações. */
export interface FormasDaMontanha { plano: Plano; formacoes: readonly Formacao[] }

/** As formas da montanha para a janela de canto `(x0, z0)`; ausente se ela não alcança a montanha. */
export function formasDaJanela(x0: number, z0: number, semente: number): FormasDaMontanha | undefined {
  if (!MONTANHA.ligada) return undefined;
  const m = primeiraMontanha(semente);
  const longe = Math.hypot(Math.max(x0 - m.x, 0, m.x - x0 - LARGURA_JANELA), Math.max(z0 - m.z, 0, m.z - z0 - ALTURA_JANELA)) >= RAIO_MACICO;
  return longe ? undefined : formasDaMontanha(semente);
}

/** As formas da montanha da semente: segundos na primeira vez de cada thread. */
export const formasDaMontanha = (semente: number): FormasDaMontanha => ({ plano: planoDoRelevo(semente), formacoes: formacoesDaMontanha(semente) });

/** Guarda as formas que outra thread já fez: aqui elas não se refazem. */
export function receberFormas(semente: number, f: FormasDaMontanha): void {
  receberPlano(semente, f.plano);
  if (!memo.has(chaveDoMundo(semente))) guardar(semente, f.formacoes);
}

/** O que cobre a vista: um cilindro de pedra, do chão (ou do vão) ao topo (u). */
export interface PedraAlta { x: number; z: number; raio: number; de: number; ate: number }

/** Quantos cilindros fazem a viga do arco e, em fração da altura, onde ela começa. */
const VIGA = 5;
const VIGA_DE = 0.5;

/** Os cilindros da formação, com o chão que está debaixo dela. */
export function pedrasAltasDa(f: Formacao, chao: (x: number, z: number) => number): PedraAlta[] {
  const pe = chao(f.x, f.z) - f.afunda, alto = (f.tipo === 'arco' ? ARCO.alto : TOPO_PINACULO) * f.alto * f.escala;
  const out = f.pes.map((p) => ({ ...p, de: pe, ate: pe + alto }));
  if (f.tipo === 'pinaculo') return out;
  const [a, b] = f.pes;
  for (let i = 1; i < VIGA; i++) {
    const t = i / VIGA;
    out.push({ x: a.x + t * (b.x - a.x), z: a.z + t * (b.z - a.z), raio: a.raio, de: pe + VIGA_DE * alto, ate: pe + alto });
  }
  return out;
}

/** O ponto está no pé de uma formação, com `folga` u em volta? */
export function noPeDaFormacao(x: number, z: number, semente: number, folga = VAO_DA_FORMACAO): boolean {
  if (!MONTANHA.ligada) return false;
  // Longe da montanha, a lista nem se monta.
  const m = primeiraMontanha(semente);
  return Math.hypot(x - m.x, z - m.z) < RAIO_MACICO && formacoesDaMontanha(semente).some((f) => Math.hypot(x - f.x, z - f.z) < 9 && f.pes.some((p) => Math.hypot(x - p.x, z - p.z) < p.raio + folga));
}

/** Na montanha de pedra, quanto (u) o pé entra no chão do centro dele para tocar o miolo em toda a volta: entre os blocos nada fica à mostra. */
function fincado(x: number, z: number, escala: number, semente: number): number {
  let fundo = Infinity;
  for (let k = 0; k < 8; k++) fundo = Math.min(fundo, chaoDoMiolo(x + FECHA * escala * Math.cos((k * Math.PI) / 4), z + FECHA * escala * Math.sin((k * Math.PI) / 4), semente, LONGE_DO_RELEVO));
  return Math.max(0, alturaJogoEm(x, z, semente) - fundo) + ENTERRA / 2;
}

/** O lugar serve para um pé de escala `escala`: firme, seco, fora da rampa e da clareira, e sem fechar passagem. */
function firma(x: number, z: number, escala: number, semente: number, chao: (x: number, z: number) => number): boolean {
  return rampaDoRelevo(x, z, semente) <= 0 && distanciaDaAguaDoRelevo(x, z, LONGE_DA_AGUA, semente) >= LONGE_DA_AGUA
    && clareirasPerto(x, z, x, z, semente, LONGE_DA_CLAREIRA).every((c) => Math.hypot(c.x - x, c.z - z) > c.raio + LONGE_DA_CLAREIRA)
    // Na montanha de pedra ele é mais um bloco no patamar, fincado no miolo (`fincado`): basta não tocar a trilha.
    && (PAREDOES_NOVOS.ligada ? quedaDoMiolo(x, z, semente, LONGE_DO_RELEVO) < NO_PATAMAR && caminhoEm(x, z, semente, LONGE_DO_RELEVO).beira > FECHA * escala + NA_TRILHA
      : inclinacaoJogoEm(x, z, semente) < FIRME && !fechaPassagem(x, z, escala, chao) && !fechaCanto(x, z, escala, chao));
}

function pinaculos(semente: number): Formacao[] {
  const m = primeiraMontanha(semente), s = sal(S_PINACULO, semente), out: Formacao[] = [];
  // Na montanha de pedra a nota lê o morro liso, sem água nem blocos, que custam a fazer; quem ganha ainda tem de ser firme no chão de verdade.
  const chao = (x: number, z: number): number => alturaJogoEm(x, z, semente), morro = PAREDOES_NOVOS.ligada ? (x: number, z: number): number => somaDaMontanha(x, z, semente) : chao;
  m.cumes.forEach((c, i) => {
    const quer = 1 + Math.floor(POR_CUME * hash2(i, 0, s)), achados: Array<Formacao & { nota: number }> = [];
    for (let k = 1; k <= CANDIDATOS; k++) {
      const h = (q: number): number => hash2(i * 1000 + k, q, s), a = TAU * h(1), d = DO_CUME + (NO_RAIO * c.raio - DO_CUME) * Math.sqrt(h(2));
      const x = c.x + d * Math.cos(a), z = c.z + d * Math.sin(a), escala = PINACULO_ESCALA[0] + (PINACULO_ESCALA[1] - PINACULO_ESCALA[0]) * h(3);
      if (!PAREDOES_NOVOS.ligada && inclinacaoJogoEm(x, z, semente) >= FIRME) continue;
      // Na crista e na quina ele se recorta contra o vale: ganha quem está mais acima do chão em volta.
      const y = morro(x, z);
      let volta = 0;
      for (let q = 0; q < 8; q++) volta += morro(x + 6 * Math.cos((q * Math.PI) / 4), z + 6 * Math.sin((q * Math.PI) / 4)) / 8;
      const alto = PINACULO_ALTO[0] + (PINACULO_ALTO[1] - PINACULO_ALTO[0]) * h(4) ** 1.3;
      achados.push({
        tipo: 'pinaculo', x, z, escala, alto: (alto + ENTERRA) / (TOPO_PINACULO * escala), giro: TAU * h(5), afunda: ENTERRA,
        granito: granitoDoRelevo(x, z, semente) > 0.5, pes: [{ x, z, raio: FECHA * escala }], nota: Math.min(6, y - volta),
      });
    }
    achados.sort((p, q) => q.nota - p.nota);
    let postos = 0;
    for (const { nota: _nota, ...f } of achados) {
      if (postos >= quer) break;
      if (out.some((o) => Math.hypot(o.x - f.x, o.z - f.z) < ENTRE_PINACULOS) || !firma(f.x, f.z, f.escala, semente, chao)) continue;
      if (PAREDOES_NOVOS.ligada) {
        // O que ele se finca a mais, cresce: de fora tem a mesma altura.
        const afunda = fincado(f.x, f.z, f.escala, semente);
        out.push({ ...f, afunda, alto: f.alto + (afunda - f.afunda) / (TOPO_PINACULO * f.escala) });
      } else out.push(f);
      postos++;
    }
  });
  return out;
}

/** Na montanha de pedra o arco é um portão da trilha: candidatos, a menor e a maior escala, a maior meia largura (u) do caminho ali e quanto (u) um pé pode ficar mais alto que ela. */
const PORTAO = { candidatos: 160, escala: [1.3, 1.55], meia: 2.7, sobe: 2 } as const;

function arcosNaTrilha(semente: number): Formacao[] {
  const s = sal(S_ARCO, semente), eixos = rampasDoRelevo(semente), out: Formacao[] = [];
  const chao = (x: number, z: number): number => alturaJogoEm(x, z, semente);
  for (let k = 0; k < PORTAO.candidatos && out.length < ARCOS; k++) {
    const h = (q: number): number => hash2(k, q, s), eixo = eixos[Math.floor(h(0) * eixos.length)], i = 2 + Math.floor(h(1) * (eixo.length - 4)), [x, z] = eixo[i], lisa = somaDaMontanha(x, z, semente);
    if (lisa < ARCO_ALTURA[0] || lisa > ARCO_ALTURA[1] || out.some((o) => Math.hypot(o.x - x, o.z - z) < ENTRE_ARCOS)) continue;
    if (caminhoEm(x, z, semente, LONGE_DO_RELEVO).beira < -PORTAO.meia || distanciaDaAguaDoRelevo(x, z, LONGE_DA_AGUA, semente) < LONGE_DA_AGUA) continue;
    // De través na trilha, um pé de cada lado, fora do meio dela.
    const dx = eixo[i + 1][0] - eixo[i - 1][0], dz = eixo[i + 1][1] - eixo[i - 1][1], giro = Math.atan2(dx, dz), ux = Math.cos(giro), uz = -Math.sin(giro), escala = PORTAO.escala[0] + (PORTAO.escala[1] - PORTAO.escala[0]) * h(2);
    const pes = [1, -1].map((e) => ({ x: x + e * ux * ARCO.pe * escala, z: z + e * uz * ARCO.pe * escala, raio: ARCO.raio * escala })), h0 = chao(x, z), altos = pes.map((p) => chao(p.x, p.z)), baixo = Math.min(...altos);
    if (Math.max(...altos) > h0 + PORTAO.sobe || baixo < h0 - DESNIVEL_ARCO || pes.some((p) => caminhoEm(p.x, p.z, semente, LONGE_DO_RELEVO).meio < p.raio + NA_TRILHA)) continue;
    let anda = true;
    for (let u = -PELO_VAO; u <= PELO_VAO && anda; u += 0.5) anda = inclinacaoJogoEm(x - uz * u, z + ux * u, semente) < ANDA_NO_VAO;
    if (anda) out.push({ tipo: 'arco', x, z, escala, alto: 0.95 + 0.25 * h(4), giro, afunda: Math.max(0, h0 - baixo) + 0.3, granito: granitoDoRelevo(x, z, semente) > 0.5, pes });
  }
  return out;
}

function arcos(semente: number): Formacao[] {
  const m = primeiraMontanha(semente), s = sal(S_ARCO, semente), achados: Array<Formacao & { nota: number }> = [];
  const chao = (x: number, z: number): number => alturaJogoEm(x, z, semente), eixos = rampasDoRelevo(semente).flat();
  for (let k = 0; k < CANDIDATOS_ARCO; k++) {
    const h = (q: number): number => hash2(k, q, s), a = TAU * h(0), d = 30 + 190 * h(1), x = m.x + d * Math.cos(a), z = m.z + d * Math.sin(a);
    const lisa = somaDaMontanha(x, z, semente);
    if (lisa < ARCO_ALTURA[0] || lisa > ARCO_ALTURA[1] || inclinacaoJogoEm(x, z, semente) >= FIRME) continue;
    const escala = 0.95 + 0.35 * h(2);
    // Os dois pés na mesma curva de nível: passa-se por baixo dele morro acima e morro abaixo.
    const gx = chao(x + 1.5, z) - chao(x - 1.5, z), gz = chao(x, z + 1.5) - chao(x, z - 1.5), g = Math.hypot(gx, gz);
    const giro = g > 0.05 ? Math.atan2(-gx, -gz) : TAU * h(3), ux = Math.cos(giro), uz = -Math.sin(giro);
    const pes = [1, -1].map((e) => ({ x: x + e * ux * ARCO.pe * escala, z: z + e * uz * ARCO.pe * escala, raio: ARCO.raio * escala }));
    const [ha, hb] = pes.map((p) => chao(p.x, p.z)), h0 = chao(x, z);
    if (Math.abs(ha - hb) > DESNIVEL_ARCO || Math.abs(h0 - (ha + hb) / 2) > DESNIVEL_ARCO) continue;
    // Pelo meio do vão anda-se, de um lado ao outro.
    let anda = true;
    for (let u = -PELO_VAO; u <= PELO_VAO && anda; u += 0.5) anda = inclinacaoJogoEm(x - uz * u, z + ux * u, semente) < ANDA_NO_VAO;
    if (!anda) continue;

    let daRampa = Infinity;
    for (const [ex, ez] of eixos) daRampa = Math.min(daRampa, Math.hypot(ex - x, ez - z));
    achados.push({
      tipo: 'arco', x, z, escala, alto: 0.95 + 0.25 * h(4), giro, afunda: h0 - Math.min(ha, hb) + 0.15,
      granito: granitoDoRelevo(x, z, semente) > 0.5, pes, nota: h(5) * 0.4 - smoothstep(DA_RAMPA[0], DA_RAMPA[1], daRampa),
    });
  }
  achados.sort((p, q) => q.nota - p.nota);
  const out: Formacao[] = [];
  for (const { nota: _nota, ...f } of achados) {
    if (out.length >= ARCOS) break;
    if (out.some((o) => Math.hypot(o.x - f.x, o.z - f.z) < ENTRE_ARCOS)) continue;
    // Os pés firmes e, com o vão contado como fechado, o arco inteiro sem cortar caminho.
    if (f.pes.every((p) => firma(p.x, p.z, p.raio / FECHA, semente, chao)) && !fechaPassagem(f.x, f.z, ((ARCO.pe + ARCO.raio) * f.escala) / FECHA, chao)) out.push(f);
  }
  return out;
}
