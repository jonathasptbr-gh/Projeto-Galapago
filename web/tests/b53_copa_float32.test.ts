import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import camera3dJson from '../../dados/camera3d.json';
import folhagemJson from '../../dados/folhagem.json';
import type { ChaoUniforms } from '../src/chao_view';
import { ATRIBUTOS_COMPACTOS, compactaNaCopaT3 } from '../src/atributos_compactos';
import { geometriaDaSombraSimples } from '../src/copa_sombra_simples';
import { comRaizes, criarSistemaFlora, definirFolhagemT3, reiniciarFolhagemT3ParaTeste, type FloraAsset } from '../src/flora_detalhada';
import { chunksDaJanela, prepararJanela } from '../src/sim/mapa/preparo';
import { resumoDaFlora } from '../src/sim/flora_plano';
import { criarFolhagem } from '../src/folhagem_view';
import { criarOclusao } from '../src/oclusao_view';

/*
 * B53 (S24, Adreno 750, 2026-12-18): árvores de várias espécies só com os
 * galhos no aparelho; com ATRIBUTOS COMPACTOS desligado o operador não achou
 * mais nenhuma. A copa T3 fica em Float32 por padrão (o resto segue
 * compacto); a chave COPA T3 COMPACTA traz o caminho de antes.
 */
// A janela 42/96,144 tem caída recente (o plano do B49b): a copa deitada T3
// entra na prova. O plano vem do preparo do Worker, com a flora F1.
const BASE = JSON.parse(readFileSync('public/data/flora.json', 'utf8')) as FloraAsset;
const F1 = JSON.parse(readFileSync('public/data/flora_f1.json', 'utf8')) as FloraAsset;
const ASSET = comRaizes({ meshes: { ...BASE.meshes, ...F1.meshes } });
const FLORAS = prepararJanela(96, 144, 42, chunksDaJanela(96, 144), [], resumoDaFlora(ASSET as never), { semGrama: true }).floras!;
const T3_JSON = readFileSync('public/data/flora_t3.json', 'utf8');

function montar() {
  vi.stubGlobal('fetch', vi.fn(async (url: string) =>
    String(url).includes('flora_t3') ? new Response(T3_JSON, { status: 200 }) : new Response('', { status: 404 })));
  vi.spyOn(THREE.TextureLoader.prototype, 'loadAsync').mockResolvedValue(new THREE.Texture());
  const sistema = criarSistemaFlora({
    asset: ASSET,
    wind: { time: { value: 0 }, dir: { value: new THREE.Vector2(1, 0) }, force: { value: 0.3 } },
    folhagem: criarFolhagem(folhagemJson),
    oclusao: criarOclusao(camera3dJson),
    chao: {} as ChaoUniforms,
  });
  const malhas = FLORAS.flatMap((f) => sistema.montarPreparada(f.flora).grupo.children as THREE.InstancedMesh[]);
  return {
    sistema,
    copas: malhas.filter((c) => c.name.startsWith('flora:Folhas_')),
    troncos: malhas.filter((c) => c.name.startsWith('flora:Troncos_')),
    // B49b: a copa deitada da caída recente (o material segue a fonte da copa: T3 aqui).
    deitadas: () => malhas.filter((c) => (c.material as THREE.Material).name === 'copa-deitada-t3'),
  };
}
const esperarCarga = () => new Promise((r) => setTimeout(r, 20));
const ehF16 = (a: THREE.BufferAttribute): boolean => (a as unknown as { isFloat16BufferAttribute?: boolean }).isFloat16BufferAttribute === true;
/** Float32 simples, sem normalizar (o caminho de antes do AC9). */
const float32 = (a: THREE.BufferAttribute): boolean => a.array instanceof Float32Array && !a.normalized && !ehF16(a);
/** O caminho compacto do AC9: posição e `aT3` em f16, `aUvT3` em uint16 normalizado. */
const compacto = (g: THREE.BufferGeometry): boolean =>
  ehF16(g.getAttribute('position') as THREE.BufferAttribute) && ehF16(g.getAttribute('aT3') as THREE.BufferAttribute)
  && (g.getAttribute('aUvT3') as THREE.BufferAttribute).array instanceof Uint16Array && (g.getAttribute('aUvT3') as THREE.BufferAttribute).normalized;
/** As três formas da copa T3: em pé, deitada da caída e a simples do mapa de sombra (AC15). */
function formas(m: ReturnType<typeof montar>): Array<[string, THREE.BufferGeometry]> {
  const out: Array<[string, THREE.BufferGeometry]> = [];
  for (const c of m.copas) out.push([`em pé ${c.name}`, c.geometry]);
  const deitadas = m.deitadas();
  expect(deitadas.length, 'copa deitada T3 na janela').toBeGreaterThan(0);
  for (const d of deitadas) out.push([`deitada ${d.name}`, d.geometry]);
  let simples = 0;
  for (const c of m.copas) {
    const s = geometriaDaSombraSimples(c.geometry);
    if (s) { out.push([`sombra simples ${c.name}`, s]); simples++; }
  }
  expect(simples, 'forma simples da sombra (AC15)').toBeGreaterThan(0);
  return out;
}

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
    const m = montar();
    const { sistema, copas, troncos } = m;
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
    // A deitada da caída e a forma simples da sombra também em Float32.
    for (const [nome, g] of formas(m)) {
      for (const a of ['position', 'aUvT3', 'aT3']) expect(float32(g.getAttribute(a) as THREE.BufferAttribute), `${nome} ${a}`).toBe(true);
    }
    sistema.descartar();
  });

  it('COPA T3 COMPACTA ligada: o caminho de antes (f16 e uint16 normalizado), com os mesmos valores', async () => {
    const { sistema: s0, copas: c0 } = montar();
    await esperarCarga();
    const antes = new Map(c0.map((c) => [c.name, c.geometry]));
    ATRIBUTOS_COMPACTOS.copaT3 = true;
    reiniciarFolhagemT3ParaTeste();
    const m = montar();
    const { sistema, copas } = m;
    await esperarCarga();
    // As três formas voltam ao caminho compacto.
    for (const [nome, g] of formas(m)) expect(compacto(g), nome).toBe(true);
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
