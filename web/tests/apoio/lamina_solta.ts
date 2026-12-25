/**
 * B107: a lâmina solta do chão. Mede na malha DESENHADA (a do chunk e a da
 * lâmina, de 0,5 u), ao longo da linha d'água em que o sombreador recorta a
 * lâmina (`margemAgua` = 0): quanto a água fica acima do chão ali.
 */
import { TAMANHO_CHUNK } from '../../src/sim/mapa/campo';
import { laminaDoCampo, margemETetoDoCampo } from '../../src/sim/mapa/margem_chunk';
import { gerarChunkRelevo } from '../../src/sim/mapa/relevo_chunk';
import { indiceNivel } from '../../src/sim/niveis';

/** Um pedaço da linha d'água: o meio, o comprimento (u) e quanto (u) a água passa do chão. */
export interface TrechoDaBeira { x: number; z: number; comprimento: number; alto: number }

/** A linha d'água desenhada no chunk, triângulo a triângulo. */
export function beiraDesenhada(cx: number, cz: number, semente: number): TrechoDaBeira[] {
  const c = gerarChunkRelevo(cx, cz, semente), l = laminaDoCampo(c), m = l && margemETetoDoCampo(c)?.margem;
  if (!l || !m) return [];
  const trelica = m.length, res: TrechoDaBeira[] = [];
  const alto = (i: number): number => l.pos[i * 3 + 1] - 0.008 - c.campo.base[indiceNivel(c.campo, i % l.lado, Math.floor(i / l.lado))];
  for (let k = 0; k < l.indices.length; k += 3) {
    const v = [l.indices[k], l.indices[k + 1], l.indices[k + 2]];
    // Os vértices a mais do corte da cachoeira não são da linha d'água.
    if (v.some((i) => i >= trelica || !l.comNivel[i])) continue;
    const p: Array<[number, number, number]> = [];
    for (let e = 0; e < 3; e++) {
      const i = v[e], j = v[(e + 1) % 3];
      if (m[i] > 0 === m[j] > 0) continue;
      const t = m[i] / (m[i] - m[j]), entre = (a: number, b: number): number => a + (b - a) * t;
      p.push([entre(l.pos[i * 3], l.pos[j * 3]), entre(l.pos[i * 3 + 2], l.pos[j * 3 + 2]), entre(alto(i), alto(j))]);
    }
    if (p.length !== 2) continue;
    const [a, b] = p;
    res.push({ x: (a[0] + b[0]) / 2, z: (a[1] + b[1]) / 2, comprimento: Math.hypot(a[0] - b[0], a[1] - b[1]), alto: (a[2] + b[2]) / 2 });
  }
  return res;
}

/** A linha d'água dos chunks que tocam o quadrado de meio lado `raio` em volta do ponto. */
export function beirasEmVolta(x: number, z: number, raio: number, semente: number): TrechoDaBeira[] {
  const res: TrechoDaBeira[] = [], n = (v: number): number => Math.floor(v / TAMANHO_CHUNK);
  for (let cz = n(z - raio); cz <= n(z + raio); cz++) for (let cx = n(x - raio); cx <= n(x + raio); cx++) res.push(...beiraDesenhada(cx, cz, semente));
  return res;
}
