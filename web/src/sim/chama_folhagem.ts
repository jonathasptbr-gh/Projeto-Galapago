/**
 * ONDE HÁ FOLHA E ONDE HÁ MADEIRA NA ÁRVORE QUE ARDE. Um mapa em três dimensões da janela, a altura contada do chão de cada coluna. Cada
 * ponto da malha desenhada acende o lugar dele e o que está logo acima, cada vez menos: é dali que a chama nasce, e para cima que ela se
 * estica. R: folhagem, por tufos (uns pegam antes); G: tronco e galhos. A árvore entra aos poucos, para não travar o quadro em que pega.
 */
import chamaJson from '../../../dados/chama.json';
import { type CurvaArvore, curvarPonto } from './curva_arvore';
import { sementeDaCelula, smoothstep } from './rng';

export const VOXEIS_POR_METRO = 2.5;
export const CAMADAS = 40;
/** Quanto a chama se estica acima da folha e da madeira (m). */
const ESTICA = [chamaJson.passa_m.folha, chamaJson.passa_m.madeira] as const;
/** Pontos da malha (e colunas do mapa, que custam como `PONTOS_POR_COLUNA`) contados de cada vez. */
export const PONTOS_POR_VEZ = 2500;
const PONTOS_POR_COLUNA = 25;
/** Quanto a chama da folha passa para o lado dela: cheia, engoliria a copa. */
const LAMBE = 0.5;
/** Meio lado do quadrado do mapa que uma árvore toma. */
const R = 14, L = 2 * R + 1;

export interface ArvoreDesenhada { readonly x: number; readonly z: number; readonly y: number; readonly giro: number; readonly largura: number; readonly altura: number; readonly curva: CurvaArvore | null; readonly folhas: ArrayLike<number> | undefined; readonly madeira: ArrayLike<number> }
/** O que está posto no mapa: o raio (m), e de onde a onde a árvore vai (y do mundo). */
export interface Posta { readonly raio: number; readonly de: number; readonly ate: number; /** A altura do chão em cada coluna do quadrado dela. */ readonly chao: Float32Array }
/** O pedaço do mapa que mudou: de onde e quanto, em pontos. */
export type Pedaco = readonly [x: number, z: number, largura: number, fundo: number];

const guardados = new WeakMap<object, Float32Array>();
/** Pontos espalhados pelos triângulos da malha, um a cada `vao` unidades dela, no máximo. */
function* pontosDaMalha(v: ArrayLike<number>, vao: number): Generator<undefined, Float32Array> {
  const tem = guardados.get(v);
  if (tem) return tem;
  const l: number[] = [], lado = (a: number, b: number): number => Math.hypot(v[a] - v[b], v[a + 1] - v[b + 1], v[a + 2] - v[b + 2]);
  let feitos = 0;
  for (let t = 0; t + 8 < v.length; t += 9) {
    const n = Math.min(12, Math.max(1, Math.ceil(Math.max(lado(t, t + 3), lado(t + 3, t + 6), lado(t, t + 6)) / vao)));
    for (let i = 0; i < n; i++) for (let j = 0; j < n - i; j++) {
      const a = (i + 1 / 3) / n, b = (j + 1 / 3) / n, c = 1 - a - b;
      for (let k = 0; k < 3; k++) l.push(v[t + k] * a + v[t + 3 + k] * b + v[t + 6 + k] * c);
    }
    if (l.length - feitos > 6 * PONTOS_POR_VEZ) { feitos = l.length; yield; }
  }
  const p = Float32Array.from(l);
  guardados.set(v, p);
  return p;
}

export class FolhagemEmChamas {
  readonly W: number;
  readonly H: number;
  /** Só existe depois da primeira árvore. */
  dados = new Uint8Array(0);
  /** O que mudou desde que o desenho leu; ele esvazia. */
  readonly mudou: Pedaco[] = [];
  /** O mapa inteiro é outro: a janela andou. */
  inteiro = false;
  private readonly postas = new Map<string, Posta>();
  /** O que deixou pontos no mapa e saiu sem limpar, com o chão em que estava (`null`: entrou só em parte). */
  private readonly restos = new Map<string, Float32Array | null>();
  private obra: { readonly nome: string; readonly passos: Generator<undefined, Posta>; andou: boolean } | null = null;

  constructor(celulas: number, fileiras: number, private origem: readonly [number, number]) {
    this.W = Math.round(celulas * VOXEIS_POR_METRO);
    this.H = Math.round(fileiras * VOXEIS_POR_METRO);
  }

  /** A janela andou: o que está posto fica no mesmo lugar do mundo; a árvore que passa da borda sai. */
  mudar(origem: readonly [number, number]): void {
    const V = VOXEIS_POR_METRO, { W, H, dados, postas } = this, dx = (origem[0] - this.origem[0]) * V, dz = (origem[1] - this.origem[1]) * V;
    this.origem = origem;
    this.pararObra();
    this.mudou.length = 0;
    if (!dados.length) return;
    this.inteiro = true;
    if (dx % 1 || dz % 1 || Math.abs(dx) >= W || Math.abs(dz) >= H) { dados.fill(0); postas.clear(); this.restos.clear(); return; }
    const x0 = Math.max(0, -dx), x1 = Math.min(W, W - dx);
    for (let k = 0; k < CAMADAS; k++) for (let n = 0; n < H; n++) {
      const z = dz < 0 ? H - 1 - n : n, para = (k * H + z) * W * 2;
      if (z + dz < 0 || z + dz >= H) { dados.fill(0, para, para + W * 2); continue; }
      dados.copyWithin(para + x0 * 2, para + (dz * W + x0 + dx) * 2, para + (dz * W + x1 + dx) * 2);
      dados.fill(0, para, para + x0 * 2);
      dados.fill(0, para + x1 * 2, para + W * 2);
    }
    for (const nome of postas.keys()) {
      const [x, z] = nome.split(',').map(Number), a = (x - origem[0]) * V, b = (z - origem[1]) * V;
      // A que a borda de antes cortou também sai: entra de novo, inteira.
      if (this.cortada(a, b) || this.cortada(a + dx, b + dz)) this.tirar(nome);
    }
    // O que saiu todo da janela não deixou ponto nela.
    for (const nome of this.restos.keys()) {
      const [x, z] = nome.split(',').map(Number), [, , w, h] = this.quadrado(...this.meio(x, z));
      if (w <= 0 || h <= 0) this.restos.delete(nome);
    }
  }

  /** O chão mudou: a árvore que está nele sai e entra de novo, e com ela as que dividem o lugar. */
  relevo(chaoEm: (x: number, z: number) => number): void {
    // A que entrava sai também: o que ela já pôs foi pelo chão de antes.
    this.pararObra();
    const todas = [...this.restos, ...[...this.postas].map(([nome, p]) => [nome, p.chao] as const)].map(([nome, antes]) => { const [x, z] = nome.split(',').map(Number), [ix, iz] = this.meio(x, z); return { nome, ix, iz, muda: !antes || this.chaoDela(ix, iz, chaoEm).some((v, i) => Math.abs(v - antes[i]) > 0.05) }; });
    for (const m of todas) {
      if (!m.muda) continue;
      const q = this.quadrado(m.ix, m.iz), [x0, z0, w, h] = q;
      for (let k = 0; k < CAMADAS; k++) for (let z = z0; z < z0 + h; z++) this.dados.fill(0, ((k * this.H + z) * this.W + x0) * 2, ((k * this.H + z) * this.W + x0 + w) * 2);
      if (w > 0 && h > 0) this.mudou.push(q);
      for (const p of todas) if (Math.abs(p.ix - m.ix) < L && Math.abs(p.iz - m.iz) < L) this.tirar(p.nome);
    }
    for (const m of todas) if (m.muda) this.restos.delete(m.nome);
  }

  /** A borda da janela corta o quadrado da árvore com o pé em (a, b), em pontos. */
  private cortada(a: number, b: number): boolean { return a < R || b < R || a > this.W - R - 1 || b > this.H - R - 1; }

  private tirar(nome: string): void {
    const p = this.postas.get(nome);
    if (p) this.restos.set(nome, p.chao);
    this.postas.delete(nome);
  }

  private pararObra(): void {
    if (this.obra) this.restos.set(this.obra.nome, null);
    this.obra = null;
  }

  /** Começa uma volta pelas árvores que ardem: a que entrava e já não é pedida (apagou, caiu) deixa a vez às outras. */
  volta(): void {
    if (this.obra && !this.obra.andou) this.pararObra();
    if (this.obra) this.obra.andou = false;
  }

  /** O que está posto da árvore em (x, z); `undefined`: ainda não, e ela entra na vez dela. */
  por(x: number, z: number, chaoEm: (x: number, z: number) => number, desenhada: () => ArvoreDesenhada | null): Posta | undefined {
    const nome = `${x},${z}`, tem = this.postas.get(nome);
    if (tem !== undefined) return tem;
    if (this.obra && this.obra.nome !== nome) return undefined;
    if (!this.obra) {
      const d = desenhada();
      if (!d) return undefined;
      if (!this.dados.length) { this.dados = new Uint8Array(this.W * this.H * CAMADAS * 2); this.inteiro = true; }
      this.obra = { nome, passos: this.erguer(x, z, chaoEm, d), andou: true };
    }
    this.obra.andou = true;
    const r = this.obra.passos.next();
    if (!r.done) return undefined;
    this.obra = null;
    this.postas.set(nome, r.value);
    this.restos.delete(nome);
    return r.value;
  }

  private meio(x: number, z: number): [number, number] { return [Math.round((x - this.origem[0]) * VOXEIS_POR_METRO), Math.round((z - this.origem[1]) * VOXEIS_POR_METRO)]; }

  private chaoDela(ix: number, iz: number, chaoEm: (x: number, z: number) => number): Float32Array {
    const chao = new Float32Array(L * L);
    for (let b = 0; b < L; b++) for (let a = 0; a < L; a++) chao[b * L + a] = chaoEm(this.origem[0] + (ix + a - R + 0.5) / VOXEIS_POR_METRO, this.origem[1] + (iz + b - R + 0.5) / VOXEIS_POR_METRO);
    return chao;
  }

  private quadrado(ix: number, iz: number): Pedaco {
    const x0 = Math.max(0, ix - R), z0 = Math.max(0, iz - R);
    return [x0, z0, Math.min(this.W, ix + R + 1) - x0, Math.min(this.H, iz + R + 1) - z0];
  }

  private *erguer(x: number, z: number, chaoEm: (x: number, z: number) => number, d: ArvoreDesenhada): Generator<undefined, Posta> {
    const V = VOXEIS_POR_METRO, { W, H, dados, origem } = this, c = Math.cos(d.giro), s = Math.sin(d.giro);
    const [ix, iz] = this.meio(x, z), chao = this.chaoDela(ix, iz, chaoEm);
    let raio = 0, de = Infinity, ate = 0;
    for (const canal of [0, 1] as const) {
      const v = canal ? d.madeira : d.folhas, curva = !canal && d.curva ? { ...d.curva, comprimento: -Math.abs(d.curva.comprimento) } : d.curva;
      if (!v) continue;
      const pontos = yield* pontosDaMalha(v, 0.3 / d.largura), soma = new Float32Array(L * L * CAMADAS);
      for (let i = 0; i < pontos.length; i += 3) {
        if (i % (3 * PONTOS_POR_VEZ) === 3 * PONTOS_POR_VEZ - 3) yield;
        const p = curva ? curvarPonto([pontos[i], pontos[i + 1], pontos[i + 2]], curva) : [pontos[i], pontos[i + 1], pontos[i + 2]];
        const px = (c * p[0] + s * p[2]) * d.largura, pz = (c * p[2] - s * p[0]) * d.largura, y = d.y + p[1] * d.altura;
        const gx = (d.x + px - origem[0]) * V - 0.5 - ix + R, gz = (d.z + pz - origem[1]) * V - 0.5 - iz + R, a = Math.floor(gx), b = Math.floor(gz);
        if (a < 0 || b < 0 || a >= L - 1 || b >= L - 1) continue;
        const gy = (y - chao[b * L + a]) * V - 0.5, k = Math.floor(gy), u = gx - a, w = gz - b, t = gy - k;
        if (k < 0 || k >= CAMADAS - 1) continue;
        raio = Math.max(raio, Math.hypot(px, pz)); de = Math.min(de, y); ate = Math.max(ate, y);
        for (let e = 0; e < 8; e++) { const ea = e & 1, eb = (e >> 1) & 1, ek = e >> 2; soma[((k + ek) * L + b + eb) * L + a + ea] += (ea ? u : 1 - u) * (eb ? w : 1 - w) * (ek ? t : 1 - t); }
      }
      yield;
      let total = 0, n = 0;
      for (const q of soma) if (q > 0.05) { total += q; n++; }
      const cheia = ((canal ? 0.7 : 0.45) * total) / Math.max(1, n), desce = 1 / (ESTICA[canal] * V);
      // A chama lambe por fora da folha: cada uma acende também o que está ao lado dela, menos.
      const acesa = (a: number, b: number, k: number): number => (a < 0 || b < 0 || a >= L || b >= L ? 0 : Math.min(1, soma[(k * L + b) * L + a] / cheia));
      const emVolta = (a: number, b: number, k: number): number => Math.max(acesa(a, b, k), LAMBE * Math.max(acesa(a - 1, b, k), acesa(a + 1, b, k), acesa(a, b - 1, k), acesa(a, b + 1, k)));
      for (let b = 0, feitas = 0; b < L; b++) for (let a = 0; a < L; a++) {
        const X = ix + a - R, Z = iz + b - R;
        if (X < 0 || Z < 0 || X >= W || Z >= H) continue;
        if (++feitas % (PONTOS_POR_VEZ / PONTOS_POR_COLUNA) === 0) yield;
        let alta = 0;
        for (let k = 0; k < CAMADAS; k++) {
          let q = canal ? acesa(a, b, k) : emVolta(a, b, k);
          // Os tufos pegam um a um, e parte deles quase não arde: entre as línguas a folha se vê, e a copa segue copa.
          if (!canal && q > 0) q *= smoothstep(0.25, 0.9, sementeDaCelula(Math.floor((X + origem[0] * V) / 3), Math.floor((Z + origem[1] * V) / 3), 400 + Math.floor(k / 3)) / 4294967296);
          alta = Math.max(q, alta - desce);
          const o = ((k * H + Z) * W + X) * 2 + canal;
          dados[o] = Math.max(dados[o], alta * 255);
        }
      }
    }
    this.mudou.push(this.quadrado(ix, iz));
    return { raio, de, ate, chao };
  }
}
