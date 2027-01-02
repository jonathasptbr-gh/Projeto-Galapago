/**
 * O CAPIM PISADO: em volta de cada buraco de casco o fio encolhe, e volta a crescer conforme a marca se desfaz. Mexe só nas
 * instâncias que já existem, subindo o trecho de cada fio; sem marca, a grama não paga nada.
 */
import type * as THREE from 'three';

/** Uma marca de casco, vista pelo capim: no mundo (m), com o meio comprimento e a meia largura do buraco, e a `forca` de 1 a 0. */
export interface Pisada { readonly id: number; readonly x: number; readonly z: number; readonly rumo: number; readonly longo: number; readonly largo: number; readonly forca: number }
type Lote = { readonly malhas: readonly THREE.InstancedMesh[] };
interface Fio { readonly m: THREE.InstancedBufferAttribute; readonly i: number; readonly era: Float32Array; readonly pisam: Map<number, number> }

/** O fio amassado guarda esta fração do tamanho (nunca zero: zerado é o arrancado, que não volta); até `BEIRA_M` do buraco, cresce até o inteiro. */
const AMASSADO = 0.03, BEIRA_M = 0.3;
/** Em quantos degraus o fio volta. */
const VOLTA_EM = 8;

export class GramaPisada {
  private readonly lotes = new Set<Lote>();
  private readonly caixas = new WeakMap<THREE.InstancedMesh, readonly [number, number, number, number]>();
  private readonly fios = new WeakMap<THREE.InstancedBufferAttribute, Map<number, Fio>>();
  private vivas = new Map<number, { p: Pisada; degrau: number; fios: Fio[] }>();

  entra(lote: Lote): void {
    this.lotes.add(lote);
    for (const v of this.vivas.values()) this.pisar(lote, v.p, v.degrau, v.fios);
  }
  sai(lote: Lote): void { this.lotes.delete(lote); }

  /** As pisadas de agora. */
  ver(pisadas: readonly Pisada[]): void {
    const ficam: typeof this.vivas = new Map();
    for (const p of pisadas) {
      const degrau = Math.ceil(Math.min(1, p.forca * 1.25) * VOLTA_EM) / VOLTA_EM, v = this.vivas.get(p.id);
      if (!v) {
        const fios: Fio[] = [];
        for (const l of this.lotes) this.pisar(l, p, degrau, fios);
        ficam.set(p.id, { p, degrau, fios });
        continue;
      }
      if (v.degrau !== degrau) for (const f of v.fios) { f.pisam.set(p.id, 1 - (1 - f.pisam.get(p.id)!) * (degrau / v.degrau)); this.por(f); }
      v.degrau = degrau;
      ficam.set(p.id, v);
    }
    for (const [id, v] of this.vivas) if (!ficam.has(id)) for (const f of v.fios) { f.pisam.delete(id); this.por(f); }
    this.vivas = ficam;
  }

  private pisar(lote: Lote, p: Pisada, degrau: number, fios: Fio[]): void {
    const alcance = p.longo + BEIRA_M, c = Math.cos(p.rumo), s = Math.sin(p.rumo);
    for (const malha of lote.malhas) {
      const [x0, z0, x1, z1] = this.caixaDe(malha);
      if (p.x < x0 - alcance || p.x > x1 + alcance || p.z < z0 - alcance || p.z > z1 + alcance) continue;
      const m = malha.instanceMatrix, a = m.array;
      for (let i = 12; i < a.length; i += 16) {
        const dx = a[i] - p.x, dz = a[i + 2] - p.z;
        if (dx > alcance || dx < -alcance || dz > alcance || dz < -alcance) continue;
        const u = Math.max(0, Math.abs(dx * c + dz * s) - p.longo), v = Math.max(0, Math.abs(dz * c - dx * s) - p.largo), fora = Math.hypot(u, v) / BEIRA_M;
        if (fora >= 1) continue;
        const f = this.fioDe(m, i - 12);
        f.pisam.set(p.id, 1 - (1 - AMASSADO) * (1 - fora * fora) * degrau);
        fios.push(f);
        this.por(f);
      }
    }
  }

  private fioDe(m: THREE.InstancedBufferAttribute, i: number): Fio {
    let deste = this.fios.get(m);
    if (!deste) this.fios.set(m, (deste = new Map()));
    let f = deste.get(i);
    if (!f) deste.set(i, (f = { m, i, era: Float32Array.from(m.array.slice(i, i + 12)), pisam: new Map() }));
    return f;
  }

  private por({ m, i, era, pisam }: Fio): void {
    const a = m.array;
    // Arrancado no meio tempo: não volta.
    if (a[i] === 0 && a[i + 2] === 0 && a[i + 5] === 0) return;
    const k = Math.min(1, ...pisam.values());
    for (let n = 0; n < 12; n++) a[i + n] = era[n] * k;
    m.addUpdateRange(i, 12);
    m.needsUpdate = true;
    if (!pisam.size) this.fios.get(m)?.delete(i);
  }

  private caixaDe(malha: THREE.InstancedMesh): readonly [number, number, number, number] {
    let c = this.caixas.get(malha);
    if (!c) {
      const a = malha.instanceMatrix.array;
      let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
      for (let i = 12; i < a.length; i += 16) { x0 = Math.min(x0, a[i]); x1 = Math.max(x1, a[i]); z0 = Math.min(z0, a[i + 2]); z1 = Math.max(z1, a[i + 2]); }
      this.caixas.set(malha, (c = [x0, z0, x1, z1]));
    }
    return c;
  }
}
