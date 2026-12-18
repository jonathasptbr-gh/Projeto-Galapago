import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import camera3dJson from '../src/data/camera3d.json';
import folhagemJson from '../src/data/folhagem.json';
import floraJson from '../public/data/flora.json';
import type { ChaoUniforms } from '../src/chao_view';
import { ATRIBUTOS_COMPACTOS, compactaNaCopaT3 } from '../src/atributos_compactos';
import { criarSistemaFlora, definirFolhagemT3, reiniciarFolhagemT3ParaTeste, type FloraAsset } from '../src/flora_detalhada';
import { criarFolhagem } from '../src/folhagem_view';
import { gerarJanela } from '../src/sim/mapa/janela';
import { gerarVegetacaoDaJanela, origemDoSelo } from '../src/mundo_chunks';
import { criarOclusao } from '../src/oclusao_view';

/*
 * B53 (S24, Adreno 750, 2026-12-18): árvores de várias espécies só com os
 * galhos no aparelho; com ATRIBUTOS COMPACTOS desligado o operador não achou
 * mais nenhuma. A copa T3 fica em Float32 por padrão (o resto segue
 * compacto); a chave COPA T3 COMPACTA traz o caminho de antes.
 */
const SEMENTE = 42;
const ORIGEM = origemDoSelo(SEMENTE);
const MAPA = gerarJanela(ORIGEM[0], ORIGEM[1], SEMENTE);
const VEGETACAO = gerarVegetacaoDaJanela(MAPA);
const T3_JSON = readFileSync('public/data/flora_t3.json', 'utf8');

function montar() {
  vi.stubGlobal('fetch', vi.fn(async (url: string) =>
    String(url).includes('flora_t3') ? new Response(T3_JSON, { status: 200 }) : new Response('', { status: 404 })));
  vi.spyOn(THREE.TextureLoader.prototype, 'loadAsync').mockResolvedValue(new THREE.Texture());
  const sistema = criarSistemaFlora({
    asset: floraJson as unknown as FloraAsset,
    wind: { time: { value: 0 }, dir: { value: new THREE.Vector2(1, 0) }, force: { value: 0.3 } },
    folhagem: criarFolhagem(folhagemJson),
    oclusao: criarOclusao(camera3dJson),
    chao: {} as ChaoUniforms,
  });
  const cena = sistema.montar(MAPA, VEGETACAO);
  const malhas = cena.grupo.children as THREE.InstancedMesh[];
  return { sistema, copas: malhas.filter((c) => c.name.startsWith('flora:Folhas_')), troncos: malhas.filter((c) => c.name.startsWith('flora:Troncos_')) };
}
const esperarCarga = () => new Promise((r) => setTimeout(r, 20));
const ehF16 = (a: THREE.BufferAttribute): boolean => (a as unknown as { isFloat16BufferAttribute?: boolean }).isFloat16BufferAttribute === true;
/** Float32 simples, sem normalizar (o caminho de antes do AC9). */
const float32 = (a: THREE.BufferAttribute): boolean => a.array instanceof Float32Array && !a.normalized && !ehF16(a);

describe('B53 — a copa T3 fora dos atributos compactos', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    reiniciarFolhagemT3ParaTeste();
    definirFolhagemT3(true);
    Object.assign(ATRIBUTOS_COMPACTOS, { ligado: true, copaT3: false });
  });

  it('padrão: a copa T3 lê tudo em Float32; o tronco segue compacto', async () => {
    expect(compactaNaCopaT3()).toBe(false);
    const { sistema, copas, troncos } = montar();
    await esperarCarga();
    expect(copas.length).toBeGreaterThan(0);
    for (const c of copas) {
      expect((c.material as THREE.Material).name).toBe('copa-t3');
      for (const nome of ['position', 'normal', 'color', 'aUvT3', 'aT3']) {
        const a = c.geometry.getAttribute(nome) as THREE.BufferAttribute;
        expect(a, `${c.name} ${nome}`).toBeTruthy();
        expect(float32(a), `${c.name} ${nome}`).toBe(true);
      }
    }
    expect(troncos.length).toBeGreaterThan(0);
    for (const t of troncos) expect(ehF16(t.geometry.getAttribute('position') as THREE.BufferAttribute)).toBe(true);
    sistema.descartar();
  });

  it('COPA T3 COMPACTA ligada: o caminho de antes (f16 e uint16 normalizado), com os mesmos valores', async () => {
    const { sistema: s0, copas: c0 } = montar();
    await esperarCarga();
    const antes = new Map(c0.map((c) => [c.name, c.geometry]));
    ATRIBUTOS_COMPACTOS.copaT3 = true;
    reiniciarFolhagemT3ParaTeste();
    const { sistema, copas } = montar();
    await esperarCarga();
    for (const c of copas) {
      expect(ehF16(c.geometry.getAttribute('aT3') as THREE.BufferAttribute)).toBe(true);
      const uv = c.geometry.getAttribute('aUvT3') as THREE.BufferAttribute;
      expect(uv.array instanceof Uint16Array && uv.normalized).toBe(true);
      // Os mesmos números que o shader lê, no erro do formato.
      const f = antes.get(c.name)!.getAttribute('aUvT3') as THREE.BufferAttribute;
      for (let i = 0; i < Math.min(60, uv.count); i++) expect(Math.abs(uv.getX(i) - f.getX(i))).toBeLessThan(1 / 65535);
    }
    sistema.descartar();
    s0.descartar();
  });
});
