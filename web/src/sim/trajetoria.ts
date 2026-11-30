import { type Vec2, distance, dot, lerp, same, sub } from './vec';

/** Distância mínima entre pontos amostrados; o ponto final é sempre preservado. */
export function amostrar(pontos: Vec2[], distMin: number): Vec2[] {
  const out: Vec2[] = [];
  for (const p of pontos) {
    if (!out.length || distance(out[out.length - 1], p) >= distMin) out.push(p);
  }
  if (pontos.length && !same(out[out.length - 1], pontos[pontos.length - 1])) {
    out.push(pontos[pontos.length - 1]);
  }
  return out;
}

export function simplificar(pontos: Vec2[], tolerancia: number): Vec2[] {
  if (pontos.length < 3 || tolerancia <= 0) return pontos;
  return rdp(pontos, 0, pontos.length - 1, tolerancia);
}

function rdp(pontos: Vec2[], ini: number, fim: number, tolerancia: number): Vec2[] {
  const a = pontos[ini];
  const b = pontos[fim];
  let maior = 0;
  let corte = -1;
  for (let i = ini + 1; i < fim; i++) {
    const d = distanciaReta(pontos[i], a, b);
    if (d > maior) {
      maior = d;
      corte = i;
    }
  }
  if (corte === -1 || maior <= tolerancia) return [a, b];
  const esq = rdp(pontos, ini, corte, tolerancia);
  const dir = rdp(pontos, corte, fim, tolerancia);
  const out = [...esq];
  for (let i = 1; i < dir.length; i++) out.push(dir[i]);
  return out;
}

function distanciaReta(p: Vec2, a: Vec2, b: Vec2): number {
  const ab = sub(b, a);
  const l2 = dot(ab, ab);
  if (l2 < 0.000001) return distance(p, a);
  const t = Math.min(1, Math.max(0, dot(sub(p, a), ab) / l2));
  return distance(p, lerp(a, b, t));
}

/**
 * O PASSO do traço de um gesto: cada ponto novo de TELA entra como DELTA de
 * mundo a partir do último ponto, e não como posição absoluta — é isso que deixa
 * o desenho parado no chão enquanto a câmera acompanha o animal.
 *
 * Devolve `ultimo + (b - a) * ganho`, ou `null` quando algum valor não é finito
 * ou quando o passo pedido passa de `limitePx`. A segunda regra é a blindagem
 * contra o "vai e vem": quando a projeção tela→chão falha (o raio não corta o
 * plano), o ponto devolvido vira o corpo e o delta entre dois eventos pode ser
 * uma tela inteira; esse salto não pode entrar no traço.
 */
export function passoTraco(
  ultimo: Vec2,
  a: Vec2,
  b: Vec2,
  ganho: number,
  limitePx: number
): Vec2 | null {
  if (
    !Number.isFinite(ultimo.x) ||
    !Number.isFinite(ultimo.y) ||
    !Number.isFinite(a.x) ||
    !Number.isFinite(a.y) ||
    !Number.isFinite(b.x) ||
    !Number.isFinite(b.y) ||
    !Number.isFinite(ganho) ||
    !Number.isFinite(limitePx)
  ) {
    return null;
  }
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const passo = Math.hypot(dx, dy) * ganho;
  if (!(passo <= limitePx)) return null;
  return { x: ultimo.x + dx * ganho, y: ultimo.y + dy * ganho };
}

/** Tira o vai-e-volta de alinhamento no começo do traço. */
export function descontarInicio(pontos: Vec2[], raio: number, janela: number): Vec2[] {
  if (pontos.length < 3) return pontos;
  const p0 = pontos[0];
  let arco = 0;
  let anterior = 0;
  let ultimoPerto = -1;
  let houveVolta = false;
  for (let i = 0; i < pontos.length; i++) {
    const d = distance(p0, pontos[i]);
    if (i > 0) {
      arco += distance(pontos[i - 1], pontos[i]);
      if (arco <= janela && d < anterior - 6) houveVolta = true;
    }
    if (arco <= janela && d <= raio) ultimoPerto = i;
    anterior = d;
  }
  if (!houveVolta || ultimoPerto < 1 || ultimoPerto >= pontos.length - 1) return pontos;
  const out = [p0];
  for (let i = ultimoPerto + 1; i < pontos.length; i++) out.push(pontos[i]);
  return out;
}

/** Corta laços minúsculos/amontoados; `livre` opcional valida o atalho. */
export function limparAmontoados(
  pontos: Vec2[],
  raio: number,
  janela: number,
  livre?: (a: Vec2, b: Vec2) => boolean
): Vec2[] {
  if (pontos.length < 3 || raio <= 0 || janela <= 0) return pontos;
  const arco = arcosPontos(pontos);
  const out: Vec2[] = [pontos[0]];
  let i = 0;
  const n = pontos.length;
  while (i < n - 1) {
    let melhorJ = -1;
    let j = i + 2;
    while (j < n && arco[j] - arco[i] <= janela) {
      const d = distance(pontos[i], pontos[j]);
      const gasto = arco[j] - arco[i];
      if (d <= raio && gasto >= d * 1.8 + 12) {
        if (!livre || livre(pontos[i], pontos[j])) melhorJ = j;
      }
      j++;
    }
    if (melhorJ > i + 1) {
      let cortaAncora = out.length >= 2 && same(out[out.length - 1], pontos[i]);
      if (cortaAncora && livre) cortaAncora = livre(out[out.length - 2], pontos[melhorJ]);
      if (cortaAncora) out.pop();
      if (!out.length || !same(out[out.length - 1], pontos[melhorJ])) out.push(pontos[melhorJ]);
      i = melhorJ;
    } else {
      i++;
      if (!same(out[out.length - 1], pontos[i])) out.push(pontos[i]);
    }
  }
  return out;
}

export function arcosPontos(pontos: Vec2[]): number[] {
  if (!pontos.length) return [];
  const out = [0];
  for (let i = 1; i < pontos.length; i++) out.push(out[i - 1] + distance(pontos[i - 1], pontos[i]));
  return out;
}

export function comprimento(pontos: Vec2[]): number {
  let total = 0;
  for (let i = 1; i < pontos.length; i++) total += distance(pontos[i - 1], pontos[i]);
  return total;
}

export function pontoEm(pontos: Vec2[], d: number): Vec2 {
  if (!pontos.length) return { x: 0, y: 0 };
  if (d <= 0 || pontos.length === 1) return pontos[0];
  let resto = d;
  for (let i = 1; i < pontos.length; i++) {
    const seg = distance(pontos[i - 1], pontos[i]);
    if (resto <= seg && seg > 0) return lerp(pontos[i - 1], pontos[i], resto / seg);
    resto -= seg;
  }
  return pontos[pontos.length - 1];
}
