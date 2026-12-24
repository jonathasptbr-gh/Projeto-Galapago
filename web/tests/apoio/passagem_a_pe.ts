import { alturaProcedural, aguaFixaEm } from '../../src/sim/mapa/relevo';

/**
 * RT8: a praça de `lado` u a partir de `(x0, z0)` vista por quem anda: em cada
 * célula de 0,5 u, se o chão passa de 45° (mais rígido que a falésia do jogo: a passagem é mansa). `presas` são as células
 * de onde não se chega ao maior trecho a pé, nem andando nem saltando uma
 * parede para baixo; `ilhadas`, as que só se alcançam subindo parede. As duas
 * em fração do chão que se anda. A água sustenta: atravessa-se nadando.
 */
export function passagemAPe(x0: number, z0: number, lado: number, semente: number): { presas: number; ilhadas: number; falesia: number; onde: Array<[number, number]> } {
  const n = lado * 2, h = new Float32Array((n + 1) * (n + 1));
  for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) h[j * (n + 1) + i] = alturaProcedural(x0 + i / 2, z0 + j / 2, semente);
  const alto = (i: number, j: number): number => h[j * (n + 1) + i];
  const livre = new Uint8Array(n * n);
  let falesia = 0;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const a = alto(i, j), b = alto(i + 1, j), c = alto(i, j + 1), d = alto(i + 1, j + 1);
    const g = Math.max(Math.hypot(b - a, d - b), Math.hypot(d - c, c - a)) * 2;
    livre[j * n + i] = g <= 1 || aguaFixaEm(x0 + i / 2 + 0.25, z0 + j / 2 + 0.25, semente) ? 1 : 0;
    if (!livre[j * n + i]) falesia++;
  }
  // Os trechos que se andam, por vizinhança.
  const trecho = new Int32Array(n * n).fill(-1), tamanho: number[] = [];
  for (let k = 0; k < n * n; k++) {
    if (!livre[k] || trecho[k] >= 0) continue;
    const t = tamanho.length, fila = [k];
    trecho[k] = t;
    for (let q = 0; q < fila.length; q++) {
      const i = fila[q] % n, j = (fila[q] - i) / n;
      for (const [a, b] of [[i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]]) {
        if (a < 0 || b < 0 || a >= n || b >= n || !livre[b * n + a] || trecho[b * n + a] >= 0) continue;
        trecho[b * n + a] = t;
        fila.push(b * n + a);
      }
    }
    tamanho.push(fila.length);
  }
  const maior = tamanho.indexOf(Math.max(...tamanho));
  // Saltos de um trecho a outro: até 3 u, por cima da falésia, subindo no máximo `pulo_sobe`.
  const sai = tamanho.map(() => new Set<number>()), chega = tamanho.map(() => new Set<number>());
  const borda = new Uint8Array(tamanho.length);
  const meio = (i: number, j: number): number => (alto(i, j) + alto(i + 1, j + 1)) / 2;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const t = trecho[j * n + i];
    if (t < 0) continue;
    // O trecho cortado pela beira da praça continua fora dela.
    if (i === 0 || j === 0 || i === n - 1 || j === n - 1) borda[t] = 1;
    if (t === maior) continue;
    for (let b = Math.max(0, j - 6); b <= Math.min(n - 1, j + 6); b++) for (let a = Math.max(0, i - 6); a <= Math.min(n - 1, i + 6); a++) {
      const u = trecho[b * n + a];
      if (u < 0 || u === t) continue;
      const sobe = meio(a, b) - meio(i, j);
      if (sobe <= 0.8) { sai[t].add(u); chega[u].add(t); }
      if (-sobe <= 0.8) { sai[u].add(t); chega[t].add(u); }
    }
  }
  const alcance = (de: Array<Set<number>>): Uint8Array => {
    const visto = new Uint8Array(tamanho.length), fila = [maior];
    visto[maior] = 1;
    for (const t of fila) for (const u of de[t]) if (!visto[u]) { visto[u] = 1; fila.push(u); }
    return visto;
  };
  const volta = alcance(chega), vai = alcance(sai);
  let presas = 0, ilhadas = 0, chao = 0;
  const onde: Array<[number, number]> = [], ditos = new Set<number>();
  for (let k = 0; k < n * n; k++) {
    const t = trecho[k];
    if (t < 0) continue;
    chao++;
    if (borda[t]) continue;
    if (!volta[t]) { presas++; if (!ditos.has(t)) { ditos.add(t); onde.push([x0 + (k % n) / 2, z0 + Math.floor(k / n) / 2]); } }
    if (!vai[t]) ilhadas++;
  }
  return { presas: presas / chao, ilhadas: ilhadas / chao, falesia: falesia / (n * n), onde };
}
