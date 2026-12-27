import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { geometriaDaSombraSimples, simplificarCopaDaSombra } from '../src/copa_sombra_simples';
import { lerContornosT3 } from '../src/copa_t3_view';
import { carregarFloraT3, definirFolhagemT3, reiniciarFolhagemT3ParaTeste } from '../src/flora_detalhada';
import { chunksDaJanela, prepararJanela } from '../src/sim/mapa/preparo';
import { resumoDaFlora } from '../src/sim/flora_plano';
import { ARQUIVO_T3, criarFloraDeTeste, floraDoJogo, lerT3 } from './apoio/flora';

/** O jogo sempre compacta; desligado, a flora sai em Float32, para comparar. */
const COMPACTO = vi.hoisted(() => ({ ligado: true }));
vi.mock('../src/atributos_compactos', async (importar) => {
  const m = await importar<typeof import('../src/atributos_compactos')>();
  return {
    ...m,
    compactarGeometria: (g: THREE.BufferGeometry) => (COMPACTO.ligado ? m.compactarGeometria(g) : g),
    compactarSolto: (n: string, a: THREE.BufferAttribute) => (COMPACTO.ligado ? m.compactarSolto(n, a) : a),
  };
});

/*
 * A copa T3 (em pé, deitada e a simples da sombra) segue compacta como o resto
 * da flora, com os números do Float32 dentro do erro de cada formato.
 */
// A janela 42/96,144 tem caída recente (o plano do B49b): a copa deitada T3
// entra na prova. O plano vem do preparo do Worker, com a flora do jogo.
const ASSET = floraDoJogo();
const T3 = lerT3();
const FLORAS = prepararJanela(96, 144, 42, chunksDaJanela(96, 144), [], resumoDaFlora(ASSET), { semGrama: true }).floras!;

function montar() {
  vi.stubGlobal('fetch', vi.fn(async (url: string) =>
    String(url).includes('flora_t3') ? new Response(ARQUIVO_T3, { status: 200 }) : new Response('', { status: 404 })));
  const sistema = criarFloraDeTeste(ASSET);
  const malhas = FLORAS.flatMap((f) => sistema.montarPreparada(f.flora).grupo.children as THREE.InstancedMesh[]);
  return {
    sistema,
    copas: malhas.filter((c) => c.name.startsWith('flora:Folhas_')),
    troncos: malhas.filter((c) => c.name.startsWith('flora:Troncos_')),
    // B49b: a copa deitada da caída recente (o material segue a fonte da copa: T3 aqui).
    deitadas: () => malhas.filter((c) => (c.material as THREE.Material).name === 'copa-deitada-t3'),
  };
}
/** A copa T3 pedida já chegou (ou falhou) e as malhas a vestiram. */
const esperarCarga = async () => { await carregarFloraT3(); await new Promise((r) => setTimeout(r, 20)); };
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

/** O valor que o shader lê (o `getComponent` do three devolve o f16 cru). */
const ler = (a: THREE.BufferAttribute, v: number, k: number): number => [a.getX, a.getY, a.getZ, a.getW][k].call(a, v);
/** O maior erro de cada atributo no formato compacto (a tabela de `atributos_compactos.ts`), com folga de arredondamento. */
const ERRO: Record<string, number> = { position: 0.0041, normal: 0.0041, color: 0.0021, aUvT3: 1 / 65535, aT3: 0.0041 };

describe('a copa T3 nos atributos compactos', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    reiniciarFolhagemT3ParaTeste();
    definirFolhagemT3(true);
    COMPACTO.ligado = true;
  });

  it('as três formas saem compactas, com os valores do Float32', async () => {
    COMPACTO.ligado = false;
    const m0 = montar();
    await esperarCarga();
    const antes = new Map(formas(m0));
    for (const [nome, g] of antes) for (const a of ['position', 'aUvT3', 'aT3']) expect(float32(g.getAttribute(a) as THREE.BufferAttribute), `${nome} ${a}`).toBe(true);
    COMPACTO.ligado = true;
    reiniciarFolhagemT3ParaTeste();
    const m = montar();
    await esperarCarga();
    for (const c of m.copas) expect((c.material as THREE.Material).name).toBe('copa-t3');
    const depois = new Map(formas(m));
    expect([...depois.keys()]).toEqual([...antes.keys()]);
    const pior: Record<string, number> = {};
    for (const [nome, g] of depois) {
      expect(compacto(g), nome).toBe(true);
      const g0 = antes.get(nome)!;
      for (const a of Object.keys(ERRO)) {
        const novo = g.getAttribute(a) as THREE.BufferAttribute | undefined, velho = g0.getAttribute(a) as THREE.BufferAttribute | undefined;
        expect(!!novo, `${nome} ${a}`).toBe(!!velho);
        if (!novo || !velho) continue;
        expect(novo.count).toBe(velho.count);
        for (let v = 0; v < novo.count; v++) for (let k = 0; k < novo.itemSize; k++) {
          pior[a] = Math.max(pior[a] ?? 0, Math.abs(ler(novo, v, k) - ler(velho, v, k)));
        }
      }
    }
    for (const [a, erro] of Object.entries(ERRO)) expect(pior[a], a).toBeLessThanOrEqual(erro);
    m.sistema.descartar();
    m0.sistema.descartar();
  });

  it('DS53: as três formas saem do topo para a base, e a da sombra com os ramos que a ordem do arquivo escolhe', async () => {
    const m = montar();
    await esperarCarga();
    for (const [nome, g] of formas(m)) {
      const p = g.getAttribute('position') as THREE.BufferAttribute;
      const mesmo = (i: number, j: number): boolean => p.getX(i) === p.getX(j) && p.getY(i) === p.getY(j) && p.getZ(i) === p.getZ(j);
      let antes = Infinity;
      for (let t = 0; t < p.count; ) {
        // O cartão de 6 vértices, com os vértices 1 e 2 de cada triângulo já trocados.
        const n = t + 6 <= p.count && mesmo(t, t + 3) && mesmo(t + 1, t + 5) ? 6 : 3;
        let y = 0;
        for (let i = t; i < t + n; i++) y += p.getY(i) / n;
        if (y > antes + 2 * ERRO.position) expect.fail(`${nome}: o cartão do vértice ${t} está acima do anterior`);
        antes = y;
        t += n;
      }
      if (!nome.startsWith('sombra simples')) continue;
      const doArquivo = simplificarCopaDaSombra(T3.meshes[nome.split(':')[1]], lerContornosT3(T3))!;
      const x = Float64Array.from({ length: p.count }, (_, i) => p.getX(i)).sort(), x0 = Float64Array.from(doArquivo.v.filter((_, i) => i % 3 === 0)).sort();
      expect(x.length, nome).toBe(x0.length);
      expect(x.reduce((pior, v, i) => Math.max(pior, Math.abs(v - x0[i])), 0), nome).toBeLessThanOrEqual(ERRO.position);
    }
    m.sistema.descartar();
  });
});
