/**
 * B81 — a SAÍDA de um grupo de obstáculos: seguir a parede nem sempre leva à
 * continuação do traço (o grupo que ela rodeia pode ser uma ilha dentro de
 * outro). Antes de desistir, o corpo procura uma vez o caminho mais curto numa
 * grade fina em volta dele. Regra pura (`docs/guias/criatura.md#contato-e-pulo-automático-r7`).
 */
import { type Colisor, distanciaAoEixo } from './contato';
import { type Vec2, distance } from './vec';

/** Um círculo ou cápsula que barra, com o raio já inflado pelo corpo (px). */
export type Barreira = Pick<Colisor, 'a' | 'b' | 'raio'>;

/** Passo da grade (px): 6 cm, menor que o vão mais justo que ela atravessa. */
const GRADE = 2;
/** O chão é lido uma vez por bloco deste tanto de nós (25 cm). */
const BLOCO = 4;
const BLOCO_PX = GRADE * BLOCO;
/** Até onde (px) a busca vai em volta dela, para cada lado: 12 m. */
export const ALCANCE_SAIDA = 384;
const LADO = (2 * ALCANCE_SAIDA) / GRADE;
const BLOCOS = LADO / BLOCO;
/** Folga (px) além do contato: o passo reto entre dois nós não raspa. */
const FOLGA = 0.3;
/** O maior trecho reto (nós) com que a escada da grade é cortada. */
const RETA = 32;
/** A que distância (nós) dela a busca pode começar: encostada na parede, o nó dela pode estar na folga. */
const COMECO = 5;

/**
 * O caminho mais curto de `de` ao mais perto dos `alvos` que se alcança, sem
 * `de`. Se nenhum se alcança, o caminho ao primeiro de `depois` que se alcança;
 * senão, `null`. `chao(p)` diz se o chão deixa pisar em `p` (água, falésia,
 * borda); só é perguntado aonde a busca chega. `volta`: o caminho mais comprido (px) que serve.
 */
export function acharSaida(
  de: Vec2, alvos: readonly Vec2[], barreiras: readonly Barreira[], chao: (p: Vec2) => boolean,
  depois: readonly Vec2[] = [], volta = Infinity,
): Vec2[] | null {
  // a grade se alinha às células, para o bloco cair inteiro numa delas
  const x0 = Math.floor(de.x / BLOCO_PX) * BLOCO_PX - ALCANCE_SAIDA + GRADE / 2, y0 = Math.floor(de.y / BLOCO_PX) * BLOCO_PX - ALCANCE_SAIDA + GRADE / 2;
  const ocupado = new Uint8Array(LADO * LADO);
  const ponto = (i: number): Vec2 => ({ x: x0 + (i % LADO) * GRADE, y: y0 + Math.floor(i / LADO) * GRADE });
  const no = (v: number): number => Math.min(LADO - 1, Math.max(0, v));
  const perto: Barreira[] = [];
  for (const c of barreiras) {
    const { a, b } = c, r = c.raio + FOLGA, fim = LADO * GRADE;
    const ax = Math.min(a.x, b.x) - r - x0, bx = Math.max(a.x, b.x) + r - x0, ay = Math.min(a.y, b.y) - r - y0, by = Math.max(a.y, b.y) + r - y0;
    if (bx < 0 || by < 0 || ax > fim || ay > fim) continue;
    perto.push(c);
    for (let j = no(Math.ceil(ay / GRADE)); j <= no(Math.floor(by / GRADE)); j++) {
      for (let i = no(Math.ceil(ax / GRADE)); i <= no(Math.floor(bx / GRADE)); i++) {
        if (distanciaAoEixo({ x: x0 + i * GRADE, y: y0 + j * GRADE }, c) < r) ocupado[j * LADO + i] = 1;
      }
    }
  }
  const blocos = new Uint8Array(BLOCOS * BLOCOS);
  const livre = (i: number): boolean => {
    if (ocupado[i]) return false;
    const bx = Math.floor((i % LADO) / BLOCO), by = Math.floor(i / LADO / BLOCO), k = by * BLOCOS + bx;
    if (!blocos[k]) blocos[k] = chao({ x: x0 + bx * BLOCO_PX + BLOCO_PX / 2 - GRADE / 2, y: y0 + by * BLOCO_PX + BLOCO_PX / 2 - GRADE / 2 }) ? 1 : 2;
    return blocos[k] === 1;
  };
  const livresDe = (ps: readonly Vec2[]): number[] => ps.flatMap((p) => {
    const i = Math.round((p.x - x0) / GRADE), j = Math.round((p.y - y0) / GRADE);
    return i < 0 || j < 0 || i >= LADO || j >= LADO || !livre(j * LADO + i) ? [] : [j * LADO + i];
  });
  const chegada = new Set(livresDe(alvos)), reserva = livresDe(depois);
  if (!chegada.size && !reserva.length) return null;
  // sem alvo livre a caixa é a grade toda: a busca abre por igual em volta dela
  let cx0 = 0, cx1 = LADO, cy0 = 0, cy1 = LADO;
  if (chegada.size) {
    const xs = [...chegada].map((n) => n % LADO), ys = [...chegada].map((n) => Math.floor(n / LADO));
    [cx0, cx1, cy0, cy1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  }
  const di = Math.round((de.x - x0) / GRADE), dj = Math.round((de.y - y0) / GRADE);
  const comecos: number[] = [];
  for (let j = dj - COMECO; j <= dj + COMECO; j++) for (let i = di - COMECO; i <= di + COMECO; i++) comecos.push(j * LADO + i);
  comecos.sort((p, q) => distance(ponto(p), de) - distance(ponto(q), de) || p - q);
  // A*: a conta do que falta (até a caixa dos alvos) muda de 1 em 1, e o total
  // de um vizinho é o mesmo ou 2 a mais. Duas pilhas bastam no lugar do monte.
  const falta = (x: number, y: number): number => Math.max(0, cx0 - x, x - cx1) + Math.max(0, cy0 - y, y - cy1);
  // em nós, pela escada da grade: a diagonal nela mede 1,42 da reta
  const longe = (volta * Math.SQRT2) / GRADE;
  const veioDe = new Int32Array(LADO * LADO).fill(-1), custo = new Int32Array(LADO * LADO).fill(0x7fffffff), feito = new Uint8Array(LADO * LADO);
  const caminhoAte = (i: number): Vec2[] => {
    const volta: Vec2[] = [];
    for (let n = i; n >= 0; n = veioDe[n]) volta.push(ponto(n));
    return cortarEscada(volta.reverse(), perto, chao);
  };
  // o nó livre mais perto pode ser um bolso de um nó só na quina: aí começa do seguinte
  for (const comeco of comecos) {
    if (feito[comeco] || !livre(comeco)) continue;
    let agora = [comeco], seguintes: number[] = [];
    custo[comeco] = 0;
    veioDe[comeco] = -1;
    while (agora.length) {
      const i = agora.pop()!;
      if (!feito[i]) {
        feito[i] = 1;
        if (chegada.has(i) || (!chegada.size && i === reserva[0])) return caminhoAte(i);
        const x = i % LADO, y = (i - x) / LADO, h = falta(x, y);
        for (let k = 0; k < 4; k++) {
          const vx = x + (k === 0 ? 1 : k === 1 ? -1 : 0), vy = y + (k === 2 ? 1 : k === 3 ? -1 : 0), v = vy * LADO + vx;
          if (vx < 0 || vy < 0 || vx >= LADO || vy >= LADO || feito[v] || custo[v] <= custo[i] + 1 || custo[i] + 1 + falta(vx, vy) > longe || !livre(v)) continue;
          custo[v] = custo[i] + 1;
          veioDe[v] = i;
          (falta(vx, vy) < h ? agora : seguintes).push(v);
        }
      }
      if (!agora.length) [agora, seguintes] = [seguintes, agora];
    }
  }
  const alcancado = reserva.find((i) => feito[i]);
  return alcancado === undefined ? null : caminhoAte(alcancado);
}

/** Troca a escada da grade por trechos retos que não encostam em nada (amostra de 1 px, com meia folga). */
function cortarEscada(nos: Vec2[], barreiras: readonly Barreira[], chao: (p: Vec2) => boolean): Vec2[] {
  const reto = (a: Vec2, b: Vec2, perto: readonly Barreira[]): boolean => {
    const n = Math.ceil(distance(a, b));
    for (let i = 1; i < n; i++) {
      const p = { x: a.x + ((b.x - a.x) * i) / n, y: a.y + ((b.y - a.y) * i) / n };
      if (perto.some((c) => distanciaAoEixo(p, c) < c.raio + FOLGA / 2) || !chao(p)) return false;
    }
    return true;
  };
  const out = [nos[0]];
  for (let i = 0; i < nos.length - 1;) {
    const perto = barreiras.filter((c) => distanciaAoEixo(nos[i], c) < c.raio + FOLGA + RETA * GRADE);
    let j = i + 1;
    for (let k = Math.min(i + RETA, nos.length - 1); k > j; k = Math.floor((k + i) / 2)) if (reto(nos[i], nos[k], perto)) j = k;
    out.push(nos[j]);
    i = j;
  }
  return out;
}
