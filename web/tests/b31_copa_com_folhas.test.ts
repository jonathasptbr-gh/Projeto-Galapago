import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import calendarioJson from '../src/data/calendario.json';
import camera3dJson from '../src/data/camera3d.json';
import folhagemJson from '../src/data/folhagem.json';
import floraJson from '../public/data/flora.json';
import type { ChaoUniforms } from '../src/chao_view';
import {
  criarSistemaFlora,
  definirFolhagemT3,
  falhasDaCopa,
  folhagemT3Falhou,
  instalarQuedaSeguraT3,
  reiniciarFolhagemT3ParaTeste,
  type FloraAsset,
} from '../src/flora_detalhada';
import { atualizarFolhagem, criarFolhagem } from '../src/folhagem_view';
import { gerarJanela } from '../src/sim/mapa/janela';
import { gerarVegetacaoDaJanela, origemDoSelo } from '../src/mundo_chunks';
import { criarOclusao } from '../src/oclusao_view';
import { PERFIS, type NomeQualidade } from '../src/qualidade';
import { fracaoDoAno } from '../src/sim/frutos';
import { Tempo, segundosDoJogoNovo } from '../src/sim/tempo';

/**
 * B31 (operador, 2026-12-14): "as folhas das árvores não estão aparecendo".
 * O jogo novo começava no dia 0 da primavera, ainda na brotação. Decisão do
 * operador (2026-12-14): a brotação fica no começo da primavera (0–0,08 do
 * ano) e o jogo novo começa depois dela (dia 9, 9 h). Estes testes garantem
 * copa cheia no jogo novo e depois da brotação em toda qualidade, a brotação
 * no começo da primavera e, quando a T3 não carrega ou não compila, o erro
 * visível sem copa de reserva (fim das reservas, operador, 2026-12-14).
 */

const QUALIDADES = Object.keys(PERFIS) as NomeQualidade[];

/** Folhas caídas (0 = copa cheia) que a copa da qualidade mostra nesse instante. */
function caidas(q: NomeQualidade, tempo: Tempo): number {
  const u = criarFolhagem(folhagemJson);
  const et = tempo.estado();
  atualizarFolhagem(u, et.estacao, null, 0, 0, new THREE.Vector3(0, 1, 0), new THREE.Color(1, 1, 1), fracaoDoAno(et));
  // Alta e média: cartão a cartão (`uQuedaT3`); baixa: árvore inteira pela paleta (`uQueda`).
  return PERFIS[q].folhagemT3 ? u.uQuedaT3.value : u.uQueda.value;
}

describe('B31 — copa com folhas em cada estação de folha e qualidade', () => {
  it.each(QUALIDADES)('jogo novo (dia 9 da primavera, 9 h): copa cheia — %s', (q) => {
    const tempo = new Tempo(calendarioJson as never, { segundos: segundosDoJogoNovo(calendarioJson as never) });
    const e = tempo.estado();
    expect(e.estacao).toBe(0);
    expect(e.diaDaEstacao).toBe(9);
    expect(e.hora).toBeCloseTo(9, 6);
    // Alta e média: nenhum cartão da T3 caído; baixa: a paleta da primavera (queda 0,04).
    if (PERFIS[q].folhagemT3) expect(caidas(q, tempo)).toBe(0);
    else expect(caidas(q, tempo)).toBeLessThan(0.1);
  });

  it('o dia 9 é o primeiro da primavera com a copa T3 cheia o dia inteiro', () => {
    const tempo = new Tempo(calendarioJson as never);
    tempo.pularPara({ estacao: 0, diaDaEstacao: 9, hora: 0 });
    expect(caidas('alta', tempo)).toBe(0);
    tempo.pularPara({ estacao: 0, diaDaEstacao: 8, hora: 9 });
    expect(caidas('alta', tempo)).toBeGreaterThan(0);
  });

  it('a brotação é no começo da primavera: nua no dia 0, meio caminho no dia ~4', () => {
    const tempo = new Tempo(calendarioJson as never);
    tempo.pularPara({ estacao: 0, diaDaEstacao: 0, hora: 0 });
    expect(caidas('alta', tempo)).toBeGreaterThan(0.95);
    tempo.pularPara({ estacao: 0, diaDaEstacao: 4, hora: 12 });
    expect(caidas('alta', tempo)).toBeGreaterThan(0.3);
    expect(caidas('alta', tempo)).toBeLessThan(0.7);
    // E o fim do inverno segue nu (a brotação não está mais lá).
    tempo.pularPara({ estacao: 3, diaDaEstacao: 27, hora: 12 });
    expect(caidas('alta', tempo)).toBe(1);
  });

  it.each(QUALIDADES)('primavera depois da brotação, verão e começo do outono, hora a hora — %s', (q) => {
    const tempo = new Tempo(calendarioJson as never, { segundos: 0 });
    const diasMes = tempo.diasPorAno / 4;
    let pior = 0;
    // Da brotação feita (dia 9) até o fim do verão: copa cheia (o outono de
    // baixa ainda tira árvores inteiras, mas não antes dele).
    for (let h = 9 * 24; h < 2 * diasMes * 24; h++) {
      tempo.pularPara({ estacao: 0, diaDaEstacao: 0, hora: h });
      pior = Math.max(pior, caidas(q, tempo));
    }
    expect(pior).toBeLessThan(0.1);
    // Começo do outono (a primeira semana): a maior parte da copa ainda está lá.
    for (let d = 0; d < 7; d++) {
      tempo.pularPara({ estacao: 2, diaDaEstacao: d, hora: 12 });
      expect(caidas(q, tempo)).toBeLessThan(0.5);
    }
  });
});

const SEMENTE = 42;
const ORIGEM = origemDoSelo(SEMENTE);
const MAPA = gerarJanela(ORIGEM[0], ORIGEM[1], SEMENTE);
const VEGETACAO = gerarVegetacaoDaJanela(MAPA);

function montarCopas() {
  const sistema = criarSistemaFlora({
    asset: floraJson as unknown as FloraAsset,
    wind: { time: { value: 0 }, dir: { value: new THREE.Vector2(1, 0) }, force: { value: 0.3 } },
    folhagem: criarFolhagem(folhagemJson),
    oclusao: criarOclusao(camera3dJson),
    chao: {} as ChaoUniforms,
  });
  const cena = sistema.montar(MAPA, VEGETACAO);
  const copas = cena.grupo.children.filter((c) => c.name.startsWith('flora:Folhas_')) as THREE.InstancedMesh[];
  expect(copas.length).toBeGreaterThan(0);
  return { sistema, copas };
}
/**
 * Estado das copas vivas: material e atributos T3 sempre juntos; `vazia` é a
 * copa sem geometria (a T3 falhou e não há reserva).
 */
function estado(copas: THREE.InstancedMesh[]): 't3' | 'vazia' | 'misto' {
  const t3 = copas.map((c) => (c.material as THREE.Material).name === 'copa-t3');
  for (const c of copas) {
    const temT3 = Boolean(c.geometry.getAttribute('aT3'));
    expect(temT3).toBe((c.material as THREE.Material).name === 'copa-t3');
    expect(c.geometry.getAttribute('position').count > 0).toBe(temT3);
    expect(c.count).toBeGreaterThan(0);
  }
  return t3.every(Boolean) ? 't3' : t3.some(Boolean) ? 'misto' : 'vazia';
}
const esperarCarga = () => new Promise((r) => setTimeout(r, 20));
const T3_JSON = readFileSync('public/data/flora_t3.json', 'utf8');
let pedidos: string[] = [];
function servirT3(ok: boolean) {
  pedidos = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    pedidos.push(String(url));
    return ok && String(url).includes('flora_t3') ? new Response(T3_JSON, { status: 200 }) : new Response('', { status: 404 });
  }));
}
/** Nenhuma copa de reserva foi pedida (nem a do estilo, nem outra). */
const semReserva = () => expect(pedidos.filter((u) => u.includes('copas') || u.includes('flora_estilo'))).toEqual(
  pedidos.filter((u) => u.includes('flora_estilo.json')),
);

describe('B31 — falha da T3: erro visível e nenhuma copa de reserva (decisão do operador, 2026-12-14)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    reiniciarFolhagemT3ParaTeste();
    definirFolhagemT3(true);
  });

  it('com o asset e o atlas, a copa vira T3', async () => {
    servirT3(true);
    vi.spyOn(THREE.TextureLoader.prototype, 'loadAsync').mockResolvedValue(new THREE.Texture());
    const { sistema, copas } = montarCopas();
    await esperarCarga();
    expect(estado(copas)).toBe('t3');
    expect(falhasDaCopa()).toEqual([]);
    semReserva();
    sistema.descartar();
  });

  it('flora_t3.json falha (404): erro no console e no painel, copa vazia, nada baixado no lugar', async () => {
    servirT3(false);
    vi.spyOn(THREE.TextureLoader.prototype, 'loadAsync').mockResolvedValue(new THREE.Texture());
    const erro = vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { sistema, copas } = montarCopas();
    await esperarCarga();
    expect(estado(copas)).toBe('vazia');
    expect(folhagemT3Falhou()).toBe(true);
    expect(falhasDaCopa().join('\n')).toContain('flora_t3.json');
    expect(erro.mock.calls.some((c) => String(c[0]).includes('sem copa de reserva'))).toBe(true);
    semReserva();
    sistema.descartar();
  });

  it('atlas falha: erro registrado, copa vazia', async () => {
    servirT3(true);
    vi.spyOn(THREE.TextureLoader.prototype, 'loadAsync').mockRejectedValue(new Error('sem rede'));
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { sistema, copas } = montarCopas();
    await esperarCarga();
    expect(estado(copas)).toBe('vazia');
    expect(falhasDaCopa().join('\n')).toContain('atlas');
    semReserva();
    sistema.descartar();
  });

  it('shader T3 não compila: a T3 desliga sem trocar de copa; erro de outro shader não mexe na copa', async () => {
    servirT3(true);
    vi.spyOn(THREE.TextureLoader.prototype, 'loadAsync').mockResolvedValue(new THREE.Texture());
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { sistema, copas } = montarCopas();
    await esperarCarga();
    expect(estado(copas)).toBe('t3');
    const renderer = { debug: { checkShaderErrors: true, onShaderError: null } } as unknown as THREE.WebGLRenderer;
    instalarQuedaSeguraT3(renderer);
    const fonte = new Map<object, string>();
    const vs = {}, fsT3 = {}, fsOutro = {};
    fonte.set(vs, 'void main(){}');
    fonte.set(fsT3, 'uniform sampler2D uAtlasT3;');
    fonte.set(fsOutro, 'uniform sampler2D tScene;');
    const gl = {
      getError: () => 0,
      getShaderSource: (s: object) => fonte.get(s) ?? '',
      getShaderInfoLog: () => 'ERROR: 0:1: textureSize',
      getProgramInfoLog: () => '',
    } as unknown as WebGLRenderingContext;
    renderer.debug.onShaderError!(gl, {} as never, vs as WebGLShader, fsOutro as WebGLShader);
    expect(estado(copas)).toBe('t3');
    renderer.debug.onShaderError!(gl, {} as never, vs as WebGLShader, fsT3 as WebGLShader);
    expect(estado(copas)).toBe('vazia');
    expect(falhasDaCopa().join('\n')).toContain('shader não compilou');
    // A qualidade voltando para alta/média não religa a T3 quebrada.
    definirFolhagemT3(false);
    definirFolhagemT3(true);
    await esperarCarga();
    expect(estado(copas)).toBe('vazia');
    sistema.descartar();
  });
});
