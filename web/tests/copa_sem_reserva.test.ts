import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  carregarCopasDaQualidade,
  definirFolhagemT3,
  falhasDaCopa,
  reiniciarFolhagemT3ParaTeste,
  type FloraAsset,
} from '../src/flora_detalhada';
import { gerarVegetacaoDaJanela, origemDoSelo } from '../src/mundo_chunks';
import { gerarJanela } from '../src/sim/mapa/janela';
import { planejarFlora, resumoDaFlora } from '../src/sim/flora_plano';
import { ancoraNaCasca } from '../src/sim/frutos';
import { criarFloraDeTeste, floraDoJogo, lerDado } from './apoio/flora';
import { COPAS_CLASSICAS, lerComCopas } from './copas_classicas';

/**
 * Fim das copas de reserva (operador, 2026-12-14): a alta e a média baixam só
 * a copa T3; a baixa, só a do estilo; a copa clássica vai como resumo. Nada
 * visível muda: o plano da flora (posição, escala, curva da beira, pé do
 * tronco, frutos e flores) é o MESMO de antes, bit a bit.
 */

const oficina = await import(/* @vite-ignore */ new URL('../../tools/flora/copa_resumo.mjs', import.meta.url).href);

// Só as árvores F0 e F1: a copa clássica não passa pelo estilo.
const NOVO = floraDoJogo({ estilo: false });
const ANTIGO = floraDoJogo({ estilo: false, ler: lerComCopas });

describe('fim das copas de reserva — nada visível muda', () => {
  it('a âncora na casca da oficina é a mesma conta do jogo (ancoraNaCasca)', () => {
    const cruas = (lerComCopas('flora_f1.json').meta.ancoras ?? {}) as Record<string, number[][]>;
    expect(Object.keys(cruas).length).toBeGreaterThan(5);
    for (const [nome, pontos] of Object.entries(cruas)) {
      const folhas = COPAS_CLASSICAS[`Folhas_${nome}`].v;
      expect(oficina.ancoraNaCasca(pontos, folhas), nome).toEqual(ancoraNaCasca(pontos, folhas));
    }
  });

  it('o resumo do asset (o que vai ao Worker) é igual ao de antes, copa por copa', () => {
    expect(resumoDaFlora(NOVO)).toEqual(resumoDaFlora(ANTIGO));
    expect(NOVO.ancoras).toEqual(ANTIGO.ancoras);
    // Os troncos engrossados pela altura da copa saem iguais (e engrossam: o da F1 não é o do arquivo).
    expect(NOVO.meshes.Troncos_Castanheiro_0.v).not.toEqual(lerDado('flora_f1.json').meshes.Troncos_Castanheiro_0.v);
    for (const nome of Object.keys(NOVO.meshes).filter((n) => /^Troncos_(?!caidos)/.test(n))) {
      expect(NOVO.meshes[nome].v, nome).toEqual(ANTIGO.meshes[nome].v);
    }
  });

  it.each([[42], [7]])('o plano da flora da janela da semente %i é idêntico', (semente) => {
    const origem = origemDoSelo(semente);
    const mapa = gerarJanela(origem[0], origem[1], semente);
    const veg = gerarVegetacaoDaJanela(mapa);
    const a = planejarFlora(mapa, veg, NOVO, {});
    const b = planejarFlora(mapa, veg, ANTIGO, {});
    expect(a.itens.length).toBeGreaterThan(100);
    expect(a).toEqual(b);
  });

  it('os arquivos do jogo: copa clássica só como resumo, copas em cartões à parte', () => {
    for (const f of ['flora.json', 'flora_f1.json']) {
      for (const [nome, m] of Object.entries(lerDado(f).meshes as Record<string, { v: number[] }>)) {
        if (nome.startsWith('Folhas_')) expect(m.v, `${f} ${nome}`).toEqual([]);
      }
    }
    expect(Object.keys(lerDado('flora_estilo.json').meshes).some((n) => n.startsWith('Folhas_'))).toBe(false);
    expect(Object.keys(lerDado('flora_estilo_copas.json').meshes).sort()).toEqual(Object.keys(lerDado('flora_t3.json').meshes).sort());
  });
});

const T3 = readFileSync('public/data/flora_t3.json', 'utf8');
const COPAS = readFileSync('public/data/flora_estilo_copas.json', 'utf8');
let pedidos: string[] = [];
let liberarCopas: () => void = () => {};
function servir(opcoes: { segurarCopas?: boolean } = {}) {
  pedidos = [];
  const segura = new Promise<void>((r) => { liberarCopas = r; });
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    const u = String(url);
    pedidos.push(u.replace(/^.*data\//, ''));
    if (u.includes('flora_t3')) return new Response(T3);
    if (u.includes('flora_estilo_copas')) {
      if (opcoes.segurarCopas) await segura;
      return new Response(COPAS);
    }
    return new Response('', { status: 404 });
  }));
  vi.spyOn(THREE.TextureLoader.prototype, 'loadAsync').mockImplementation(async (url: string) => {
    pedidos.push(String(url).replace(/^.*data\//, ''));
    return new THREE.Texture();
  });
}
const esperar = () => new Promise((r) => setTimeout(r, 20));

describe('fim das copas de reserva — cada qualidade baixa só a sua copa', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    reiniciarFolhagemT3ParaTeste();
    definirFolhagemT3(true);
  });

  it('alta e média: só a T3 e o atlas', async () => {
    servir();
    definirFolhagemT3(true);
    await carregarCopasDaQualidade();
    expect(pedidos.sort()).toEqual(['flora_t3.json', 'flora_t3_atlas.png']);
  });

  it('baixa: só as copas em cartões', async () => {
    servir();
    definirFolhagemT3(false);
    await carregarCopasDaQualidade();
    expect(pedidos).toEqual(['flora_estilo_copas.json']);
  });

  it('a troca de qualidade não deixa árvore sem copa: a T3 fica até a do estilo chegar, e volta', async () => {
    servir({ segurarCopas: true });
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const sistema = criarFloraDeTeste(lerDado('flora.json') as FloraAsset);
    const origem = origemDoSelo(42);
    const mapa = gerarJanela(origem[0], origem[1], 42);
    const cena = sistema.montar(mapa, gerarVegetacaoDaJanela(mapa));
    const copas = cena.grupo.children.filter((c) => c.name.startsWith('flora:Folhas_')) as THREE.InstancedMesh[];
    const fonte = () => [...new Set(copas.map((c) => ((c.material as THREE.Material).name === 'copa-t3' ? 't3' : 'estilo')
      + (c.geometry.getAttribute('position').count > 0 ? '' : ':vazia')))];
    await esperar();
    expect(fonte()).toEqual(['t3']);
    definirFolhagemT3(false);
    await esperar();
    expect(fonte()).toEqual(['t3']); // as copas do estilo ainda estão chegando
    liberarCopas();
    await esperar();
    expect(fonte()).toEqual(['estilo']);
    definirFolhagemT3(true);
    expect(fonte()).toEqual(['t3']);
    expect(falhasDaCopa()).toEqual([]);
    // A esfera de corte das instâncias acompanha a copa que chegou.
    for (const c of copas) expect(c.boundingSphere!.radius).toBeGreaterThan(0);
    sistema.descartar();
  });
});
