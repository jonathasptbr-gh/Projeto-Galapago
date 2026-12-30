/**
 * A ÁGUA QUE O SELO SOLTA — rio interativo (T6). Puro, sem DOM nem three.
 *
 * Uma pergunta só: com ESTES selos no campo, que células do rio e do lago fixos
 * viram água comum da grade, e o que sobra de fonte para o trecho? A resposta é
 * sempre da lista inteira de selos, nunca do último: a cratera ao vivo, a
 * janela nova e o save têm de chegar às mesmas nascentes, em qualquer ordem.
 */

import type { Agua } from '../agua';
import { velocidadeCorrenteza } from '../agua_fluidez';
import { refazerBolsoes } from '../chuva_agua';
import type { Vec2i } from '../vec';
import { chaoMedioDaCelula } from './altura_jogo';
import { celulasDoSelo, trechoSolto, type CampoEditavel, type EdicaoRelevo } from './edicao_relevo';
import type { MapaGerado } from './janela';
import { aguaFixaEm } from './relevo';


/** Fundura (u) que uma célula fixa precisa ter para ser fonte do trecho solto. */
const FONTE_MIN = 0.03;

/** O rio do MAPA numa célula `~`: nível, rumo e velocidade (não mudam com os selos) e a fundura sobre o chão de agora. */
interface RioDaCelula { nivel: number; dir: { x: number; y: number }; vel: number; prof: number }

/**
 * RIO INTERATIVO (2026-12-04): as células fixas (`~`) a até `raioSoltura` de
 * um selo viram água comum da grade, com a profundidade que tinham; as fixas
 * vizinhas delas viram fronteira que alimenta e sorve (o rio de fora continua
 * entrando e saindo).
 *
 * O trecho que ficaria sem nenhuma fixa de montante com água é o começo do rio:
 * solto inteiro, ele seca. A célula mais alta dele segue fixa, no nível do rio,
 * e alimenta o resto. Só em água que corre: a lagoa solta não tem de onde encher.
 *
 * Função de TODOS os selos do campo e do rio do mapa: a cratera ao vivo, a
 * janela nova e o save chegam ao mesmo trecho e às mesmas fontes, em qualquer
 * ordem de crateras. Devolve quantas células soltou.
 */
export function soltarTrechos(agua: Agua, mapa: MapaGerado, selos: readonly EdicaoRelevo[]): number {
  if (!selos.length) return 0;
  const L = mapa.largura, [ox, oz] = mapa.origem;
  const ehAgua = (x: number, z: number): boolean => mapa.celulas[z]?.[x] === '~';
  const cavadas = new Set(selos.flatMap((e) => celulasDoSelo(e))
    .filter(([x, z]) => x >= ox && x < ox + L && z >= oz && z < oz + mapa.altura).map(([x, z]) => (z - oz) * L + x - ox));
  const chaoDe = (i: number): number =>
    cavadas.has(i) && mapa.relevo ? chaoMedioDaCelula(mapa.relevo, ox + (i % L), oz + Math.floor(i / L)) : agua.chao[i];
  const rios = new Map<number, RioDaCelula>();
  const rio = (i: number): RioDaCelula => {
    let r = rios.get(i);
    if (!r) {
      const a = aguaFixaEm(ox + (i % L) + 0.5, oz + Math.floor(i / L) + 0.5, mapa.semente);
      r = a
        ? { nivel: a.nivel, dir: a.direcao, vel: velocidadeCorrenteza(a.declive, a.tipo), prof: a.nivel - chaoDe(i) }
        : { nivel: -Infinity, dir: { x: 0, y: 1 }, vel: 0, prof: 0 };
      rios.set(i, r);
    }
    return r;
  };
  const solto = new Set<number>();
  for (let z = 0; z < mapa.altura; z++) for (let x = 0; x < L; x++) {
    if (ehAgua(x, z) && trechoSolto(selos, ox + x + 0.5, oz + z + 0.5)) solto.add(z * L + x);
  }
  // A fixa sem água não dá nem passa água.
  const molhada = (x: number, z: number): boolean => ehAgua(x, z) && (solto.has(z * L + x) || rio(z * L + x).prof >= FONTE_MIN);
  // As vizinhas de onde a água passa: pelos lados e, no riacho estreito em
  // diagonal, pela quina (a célula seguinte dele só encosta por ela).
  const vizinhas = (i: number): Array<{ j: number; quina: boolean }> => {
    const x = i % L, z = (i - x) / L, v: Array<{ j: number; quina: boolean }> = [];
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      if ((!dx && !dz) || !molhada(x + dx, z + dz)) continue;
      const quina = dx !== 0 && dz !== 0;
      if (!quina || (!molhada(x + dx, z) && !molhada(x, z + dz))) v.push({ j: (z + dz) * L + x + dx, quina });
    }
    return v;
  };
  // As nascentes, trecho a trecho.
  const nascentes: number[] = [], visto = new Set<number>();
  for (const i0 of solto) {
    if (visto.has(i0)) continue;
    visto.add(i0);
    const fila = [i0];
    let fonteAlta = -Infinity, alta = -1;
    for (let k = 0; k < fila.length; k++) {
      const i = fila[k], r = rio(i);
      if (r.vel > 0 && r.prof >= FONTE_MIN && (alta < 0 || r.nivel > rio(alta).nivel)) alta = i;
      for (const { j } of vizinhas(i)) {
        if (!solto.has(j)) {
          if (rio(j).nivel >= r.nivel - 1e-4) fonteAlta = Math.max(fonteAlta, rio(j).nivel);
        } else if (!visto.has(j)) {
          visto.add(j);
          fila.push(j);
        }
      }
    }
    // A fixa mais baixa que o topo do trecho está rio abaixo: não o enche.
    if (alta >= 0 && fonteAlta < rio(alta).nivel - FONTE_MIN) nascentes.push(alta);
  }
  let n = 0;
  const cel = (i: number): Vec2i => ({ x: i % L, y: Math.floor(i / L) });
  for (const i of solto) if (!nascentes.includes(i) && agua.soltar(cel(i))) n++;
  for (const i of nascentes) {
    // Um selo anterior pode tê-la soltado, ou este ter cavado o chão dela.
    const r = rio(i);
    if (!agua.rios.has(i) || agua.chao[i] !== Math.fround(chaoDe(i))) {
      agua.soltar(cel(i));
      agua.alterarChao(cel(i), chaoDe(i));
    }
    // No trecho solto o rastro e o desenho leem VAZÃO (velocidade × fundura), como na grade.
    agua.rio(cel(i), r.prof, r.dir, r.vel * r.prof, true);
  }
  // Fronteira: só a fixa de MONTANTE (ou do mesmo nível, como o lago) alimenta;
  // a de jusante só sorve. Assim um aterro no leito corta a água abaixo dele.
  for (const i of solto) {
    if (agua.rios.has(i)) continue;
    for (const { j, quina } of vizinhas(i)) {
      if (agua.rios.has(j) && rio(j).nivel >= rio(i).nivel - 1e-4) agua.alimentar(cel(j));
      if (quina) agua.ligarQuina(cel(i), cel(j));
    }
  }
  return n;
}

/**
 * T6: depois que um selo entrou no campo da janela, o chão da água de grade nas
 * células que ele alcança passa a ser o novo chão médio, e a água dali volta a
 * escorrer (a cratera junta, o aterro represa). O rio/lago fixo a até
 * `raioSoltura` do selo vira água comum antes (rio interativo), então a
 * cratera ao lado do rio enche e o aterro no leito represa. Devolve quantas
 * células de chão mudaram.
 */
export function aguaSobreSelo(agua: Agua, mapa: MapaGerado, selo: EdicaoRelevo): number {
  const relevo = mapa.relevo;
  if (!relevo) return 0;
  // Rio interativo: o trecho em volta do selo solta antes, para o chão novo
  // valer também sob a água que era fixa.
  soltarTrechos(agua, mapa, (relevo as CampoEditavel).selos ?? [selo]);
  let n = 0;
  const mudadas: Vec2i[] = [];
  for (const [wx, wz] of celulasDoSelo(selo)) {
    const c: Vec2i = { x: wx - mapa.origem[0], y: wz - mapa.origem[1] };
    if (!agua.dentro(c) || agua.rios.has(agua.indice(c))) continue;
    const antes = agua.chao[agua.indice(c)];
    agua.alterarChao(c, chaoMedioDaCelula(relevo, wx, wz));
    if (agua.chao[agua.indice(c)] !== antes) n++;
    mudadas.push(c);
  }
  refazerBolsoes(agua, { x: mapa.origem[0], y: mapa.origem[1] }, mapa.semente, mudadas, (x, z) => mapa.celulas[z]?.[x] === '~');
  return n;
}
