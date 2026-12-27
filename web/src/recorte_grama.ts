import * as THREE from 'three';
import { GeometriaCortada, RegistroDeRecorte, SelecaoInstancias, trocarNoQuadro } from './recorte_instancias';
import { percorrerTipo } from './percurso_cena';

/*
 * RECORTE DA GRAMA POR INSTÂNCIA NA TELA (P3 do estudo de visibilidade).
 *
 * O trecho de grama cortado pela borda da vista desenha só as instâncias que a
 * tocam, NA MESMA ORDEM (os empates de profundidade ficam iguais), pelo mesmo
 * caminho da flora (`recorte_flora`, que chama este no `onBeforeRender` da
 * cena). O pré-passe e a cor do cartão usam a MESMA geometria cortada: um
 * recorte diferente em cada um deixaria buraco.
 *
 * A folga é a da caixa do trecho (`FOLGA_DINAMICA` e o sopro do pulo, em
 * `grama_view`): o que o shader soma à forma em repouso, por eixo.
 *
 * CPU: um trecho tem até ~2 mil instâncias, e copiar todas a cada quadro andado
 * custaria mais que o recorte poupa. Então a escolha leva uma margem a mais
 * (`MARGEM_RECORTE_GRAMA`) e vale enquanto a vista não come essa sobra; andando,
 * poucas malhas por quadro escolhem de novo. A conta é no espaço da malha.
 *
 * Memória: a cópia nasce do tamanho da malha no primeiro corte e fica até o
 * chunk sair (~72 B por instância, na CPU e na GPU), como a da flora.
 */

/** Sobra média da escolha além da folga (u): quanto a vista anda antes de escolher de novo. */
export const MARGEM_RECORTE_GRAMA = 1;
/**
 * A sobra de cada malha vai de 0,6 a 1,4 da média, pelo `id`: com a mesma em
 * todas, a vista que anda as venceria todas no mesmo quadro.
 */
const margemDaMalha = (id: number): number => MARGEM_RECORTE_GRAMA * (0.6 + (0.8 * (id % 11)) / 10);

/** O que a `grama_view` sabe de uma malha e o recorte lê a cada quadro. */
export interface RegraDaGrama {
  /** A gêmea do pré-passe, que desenha as mesmas instâncias. */
  gemea: THREE.InstancedMesh | null;
  /** A caixa do trecho, com a folga (espaço da malha). */
  caixa(): THREE.Box3;
  /** Quanto o shader anda com o vértice, por eixo (u), e o que sobe a mais. */
  folga(): number;
  sobe: number;
  /** A escala de estilo da forma em repouso: mudou, as esferas se refazem. */
  alto(): number;
  largo(): number;
  /** Os pontos locais da forma em repouso da instância `i` (sem a escala do estilo), em `out`; devolve quantos. */
  pontos(i: number, out: Float64Array): number;
}

/** Medição do recorte da grama (último quadro com a câmera principal). */
export const estadoRecorteGrama = {
  /** Malhas de grama visíveis examinadas e as cortadas (a gêmea não conta). */
  malhas: 0,
  cortadas: 0,
  instancias: 0,
  desenhadas: 0,
  /** Malhas que se compararam com a vista (parada, nenhuma), as que escolheram de novo e as que subiram cópias neste quadro. */
  comparadas: 0,
  testadas: 0,
  subidas: 0,
  ms: 0,
};

const _pontos = new Float64Array(64 * 3);
/** Os planos da vista no espaço da malha, já com a folga dela. */
const _p = new Float64Array(24);
const _comMargem = new Float64Array(24);

class RecorteGrama {
  private readonly sel = new SelecaoInstancias();
  private readonly cortada: GeometriaCortada;
  /** Os planos (com folga e margem) da última escolha. */
  private readonly usados = new Float64Array(24);
  private matriz: unknown = null;
  private versao = -1;
  private readonly margem: number;
  private n = -1;
  private alto = Number.NaN;
  private largo = Number.NaN;
  /** O que a última comparação com a vista viu: a geração dos planos, o lugar da malha, a caixa e a folga. */
  private geracao = Number.NaN;
  private x = 0;
  private y = 0;
  private z = 0;
  private folga = 0;
  private readonly caixa = new THREE.Box3();
  /** O que ela disse: −2 fora, −1 inteira dentro, 0 cortada. */
  private onde = 0;
  vivo = true;

  constructor(readonly malha: THREE.InstancedMesh, readonly regra: RegraDaGrama) {
    this.cortada = new GeometriaCortada(malha);
    this.margem = margemDaMalha(malha.id);
  }

  get geo(): THREE.BufferGeometry | null {
    return this.cortada.geo;
  }

  /** As esferas das formas em repouso, refeitas se a fonte ou a escala do estilo mudou. */
  private conferirFonte(): void {
    const m = this.malha, a = m.instanceMatrix;
    const alto = this.regra.alto(), largo = this.regra.largo();
    if (a === this.matriz && a.version === this.versao && m.count === this.n && alto === this.alto && largo === this.largo) return;
    this.matriz = a;
    this.versao = a.version;
    this.n = m.count;
    this.alto = alto;
    this.largo = largo;
    const s = this.sel, n = m.count;
    if (s.esferas.length < n * 4) s.esferas = new Float32Array(n * 4);
    const v = a.array as Float32Array;
    for (let i = 0; i < n; i++) {
      // A caixa local da forma; a base (0) entra: o que encolhe (neve, poça, queima) recolhe para ela.
      let x0 = 0, y0 = 0, z0 = 0, x1 = 0, y1 = 0, z1 = 0;
      const np = this.regra.pontos(i, _pontos);
      for (let k = 0; k < np; k++) {
        const x = _pontos[k * 3], y = _pontos[k * 3 + 1], z = _pontos[k * 3 + 2];
        if (x < x0) x0 = x; else if (x > x1) x1 = x;
        if (y < y0) y0 = y; else if (y > y1) y1 = y;
        if (z < z0) z0 = z; else if (z > z1) z1 = z;
      }
      const ex = ((x1 - x0) / 2) * largo, ey = ((y1 - y0) / 2) * alto, ez = ((z1 - z0) / 2) * largo;
      const cx = ((x0 + x1) / 2) * largo, cy = ((y0 + y1) / 2) * alto, cz = ((z0 + z1) / 2) * largo;
      const o = i * 16, e = i * 4;
      const ax = v[o], ay = v[o + 1], az = v[o + 2];
      const bx = v[o + 4], by = v[o + 5], bz = v[o + 6];
      const dx = v[o + 8], dy = v[o + 9], dz = v[o + 10];
      s.esferas[e] = ax * cx + bx * cy + dx * cz + v[o + 12];
      s.esferas[e + 1] = ay * cx + by * cy + dy * cz + v[o + 13];
      s.esferas[e + 2] = az * cx + bz * cy + dz * cz + v[o + 14];
      // O canto mais longe do paralelepípedo (as colunas podem não ser ortogonais: a encosta cisalha).
      s.esferas[e + 3] = Math.sqrt(
        ex * ex * (ax * ax + ay * ay + az * az) + ey * ey * (bx * bx + by * by + bz * bz) + ez * ez * (dx * dx + dy * dy + dz * dz)
        + 2 * (ex * ey * Math.abs(ax * bx + ay * by + az * bz) + ex * ez * Math.abs(ax * dx + ay * dy + az * dz) + ey * ez * Math.abs(bx * dx + by * dy + bz * dz)),
      );
    }
    s.agrupar(n);
    this.cortada.marcar();
  }

  /** A escolha guardada ainda contém a de agora (`_p`), sem sobra demais? */
  private aindaVale(c: THREE.Box3): boolean {
    const u = this.usados;
    for (let i = 0; i < 24; i += 4) {
      const nx = u[i] - _p[i], ny = u[i + 1] - _p[i + 1], nz = u[i + 2] - _p[i + 2], d = u[i + 3] - _p[i + 3];
      const menor = nx * (nx > 0 ? c.min.x : c.max.x) + ny * (ny > 0 ? c.min.y : c.max.y) + nz * (nz > 0 ? c.min.z : c.max.z) + d;
      if (menor < 0) return false;
      const maior = nx * (nx > 0 ? c.max.x : c.min.x) + ny * (ny > 0 ? c.max.y : c.min.y) + nz * (nz > 0 ? c.max.z : c.min.z) + d;
      if (maior > 2 * this.margem) return false;
    }
    return true;
  }

  /** Nada mudou desde a última comparação com a vista? */
  private mesmaVista(geracao: number, w: readonly number[], c: THREE.Box3, folga: number): boolean {
    return geracao === this.geracao && w[12] === this.x && w[13] === this.y && w[14] === this.z && folga === this.folga && c.equals(this.caixa);
  }

  /**
   * Quantas instâncias vão ao desenho com a vista `planos` (mundo): −1, todas; −2, a malha está fora da vista.
   * `geracao` é a dos planos: com a mesma, e a malha no lugar, vale o que já se viu.
   */
  preparar(planos: ArrayLike<number>, geracao: number): number {
    const w = this.malha.matrixWorld.elements;
    // A grama só anda de lugar com o chunk (matriz congelada): outra matriz, sem recorte.
    if (w[0] !== 1 || w[5] !== 1 || w[10] !== 1) return -1;
    const c = this.regra.caixa(), folga = this.regra.folga();
    if (this.mesmaVista(geracao, w, c, folga)) {
      if (this.onde < 0) return this.onde;
      this.conferirFonte();
      // Com a fonte de antes, `_p` não faz falta: a escolha é a desta vista.
      if (this.sel.valida) return this.encher();
    }
    this.geracao = geracao;
    this.x = w[12];
    this.y = w[13];
    this.z = w[14];
    this.folga = folga;
    this.caixa.copy(c);
    this.onde = this.comparar(planos, w, c, folga);
    return this.onde < 0 ? this.onde : this.escolher(c);
  }

  /** Onde a malha está na vista (`onde`); deixa os planos no espaço dela, com a folga, em `_p`. */
  private comparar(planos: ArrayLike<number>, w: readonly number[], c: THREE.Box3, folga: number): number {
    estadoRecorteGrama.comparadas++;
    const sobe = this.regra.sobe;
    let dentro = true;
    for (let i = 0; i < 24; i += 4) {
      const nx = planos[i], ny = planos[i + 1], nz = planos[i + 2];
      const d = planos[i + 3] + nx * w[12] + ny * w[13] + nz * w[14];
      const longe = nx * (nx > 0 ? c.max.x : c.min.x) + ny * (ny > 0 ? c.max.y : c.min.y) + nz * (nz > 0 ? c.max.z : c.min.z) + d;
      if (longe < 0) return -2;
      const perto = nx * (nx > 0 ? c.min.x : c.max.x) + ny * (ny > 0 ? c.min.y : c.max.y) + nz * (nz > 0 ? c.min.z : c.max.z) + d;
      if (perto < 0) dentro = false;
      _p[i] = nx;
      _p[i + 1] = ny;
      _p[i + 2] = nz;
      _p[i + 3] = d + folga * (Math.abs(nx) + Math.abs(ny) + Math.abs(nz)) + sobe * Math.max(0, ny);
    }
    return dentro ? -1 : 0;
  }

  /** A escolha para os planos em `_p`, a guardada enquanto a vista não come a margem. */
  private escolher(c: THREE.Box3): number {
    this.conferirFonte();
    const s = this.sel;
    if (!s.valida || !this.aindaVale(c)) {
      _comMargem.set(_p);
      for (let i = 3; i < 24; i += 4) _comMargem[i] += this.margem;
      this.usados.set(_comMargem);
      estadoRecorteGrama.testadas++;
      if (s.testar(_comMargem)) this.cortada.marcar();
    }
    return this.encher();
  }

  private encher(): number {
    const s = this.sel;
    if (s.k === s.n) return -1;
    if (this.cortada.encher(this.malha.geometry, s.sel, s.k)) estadoRecorteGrama.subidas++;
    return s.k;
  }

  /** DS23: as esferas antes do primeiro desenho. */
  adiantar(): void {
    this.conferirFonte();
  }

  soltar(): void {
    this.cortada.soltar();
  }
}

const _registro = new RegistroDeRecorte<RecorteGrama>();

/** Registra uma malha de grama; ela sai sozinha no `dispose`. */
export function registrarRecorteGrama(malha: THREE.InstancedMesh, regra: RegraDaGrama): void {
  _registro.registrar(malha, () => new RecorteGrama(malha, regra));
}

/** DS23: as esferas de um trecho de chunk ainda escondido; o corte só as refaz se a fonte ou o estilo mudar. Falso: ele não tem corte. */
export function adiantarRecorteGrama(malha: THREE.Object3D): boolean {
  const r = _registro.de(malha);
  r?.adiantar();
  return r !== undefined;
}

let _planos: ArrayLike<number> = [];
let _geracao = Number.NaN;
function cortarMalha(r: RecorteGrama): void {
  const e = estadoRecorteGrama, m = r.malha;
  // O aquecimento do boot (`frustumCulled` falso), a flor fora da estação e o que não vai ao percurso: como está.
  if (!r.vivo || !m.visible || !m.frustumCulled || m.count === 0 || !(m.material as THREE.Material).visible) return;
  const k = r.preparar(_planos, _geracao);
  if (k === -2) return;
  e.malhas++;
  e.instancias += m.count;
  if (k < 0) {
    e.desenhadas += m.count;
    return;
  }
  trocarNoQuadro(m, r.geo!, k);
  if (r.regra.gemea !== null) trocarNoQuadro(r.regra.gemea, r.geo!, k);
  e.cortadas++;
  e.desenhadas += k;
}

/** Corta as malhas de grama de `cena` pelos planos da vista (6 × nx, ny, nz, d, em mundo, normais para dentro). Sem `geracao` (`PlanosDaVista`), toda malha se compara de novo. */
export function cortarGramaNaTela(cena: THREE.Object3D, planos: ArrayLike<number>, geracao = Number.NaN): void {
  const t0 = performance.now();
  const e = estadoRecorteGrama;
  e.malhas = e.cortadas = e.instancias = e.desenhadas = e.comparadas = e.testadas = e.subidas = 0;
  _planos = planos;
  _geracao = geracao;
  percorrerTipo(cena, _registro.tipo, cortarMalha);
  e.ms = performance.now() - t0;
}
