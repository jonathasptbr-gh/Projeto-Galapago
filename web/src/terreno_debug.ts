/**
 * Página de debug da F2 — terreno em chunks, só desenho.
 *
 * Monta uma janela de 80×80 em torno do selo de início, desenha a malha 3D com
 * a textura de bioma e deixa andar de chunk em chunk com setas/WASD ou botões.
 * Nenhuma regra de jogo mora aqui; a página serve para ver o streaming e a
 * emenda entre chunks.
 */

import { ALTURA_JANELA, LARGURA_JANELA } from './sim/mapa/campo';
import { inicioDoMundo } from './sim/mapa/inicio';
import { origemDaBusca, sementeDaBusca } from './sim/mapa/semente';
import { GerenciadorJanela } from './sim/mapa/gerenciador';
import type { MapaGerado } from './sim/mapa/janela';
import { gerarVegetacao } from './sim/mapa/vegetacao';
import { criarCenaTerreno, type CenaTerreno } from './mapa_view';

const PASSO_CHUNK = 16;
const TRIANGULOS = LARGURA_JANELA * ALTURA_JANELA * 2;

function exigir<T>(valor: T | null, nome: string): T {
  if (!valor) throw new Error(`terreno-debug: ${nome} ausente`);
  return valor;
}

const canvas = exigir(document.querySelector<HTMLCanvasElement>('#terreno'), 'canvas #terreno');
const hud = exigir(document.querySelector<HTMLElement>('#hud'), 'hud #hud');

/** Canto da janela que deixa o selo de início no centro. */
function cantoDoSelo(semente: number): [number, number] {
  const [x, z] = inicioDoMundo(semente);
  return [
    Math.floor((x - LARGURA_JANELA / 2) / PASSO_CHUNK) * PASSO_CHUNK,
    Math.floor((z - ALTURA_JANELA / 2) / PASSO_CHUNK) * PASSO_CHUNK,
  ];
}

const semente = sementeDaBusca(location.search);
const origemUrl = origemDaBusca(location.search);
let msGeracao = 0;
const t0 = performance.now();
const gerente = new GerenciadorJanela(...(origemUrl ?? cantoDoSelo(semente)), semente);
msGeracao = performance.now() - t0;
const cena: CenaTerreno = criarCenaTerreno(canvas, gerente.mapa);

function resumoBiomas(mapa: MapaGerado): string {
  const contagem = new Map<string, number>();
  for (const linha of mapa.biomas) {
    for (const bioma of linha) contagem.set(bioma, (contagem.get(bioma) ?? 0) + 1);
  }
  const total = mapa.largura * mapa.altura;
  const rotulos: Array<[string, string]> = [
    ['oceano', 'água'],
    ['margem', 'margem'],
    ['pantano', 'pântano'],
    ['planicie', 'campo'],
    ['floresta', 'floresta'],
    ['montanha', 'serra'],
  ];
  return rotulos
    .map(([chave, rotulo]) => {
      const n = contagem.get(chave) ?? 0;
      return `${rotulo} ${Math.round((n / total) * 100)}%`;
    })
    .join(' · ');
}

function atualizarUrl(): void {
  const url = new URL(location.href);
  const [ox, oz] = gerente.origem;
  url.searchParams.set('semente', String(semente));
  url.searchParams.set('x', String(ox));
  url.searchParams.set('z', String(oz));
  history.replaceState(null, '', url);
}

function atualizarHud(): void {
  const [ox, oz] = gerente.origem;
  const mapa = gerente.mapa;
  const t0 = performance.now();
  const vegetacao = gerarVegetacao(mapa);
  const msVegetacao = performance.now() - t0;
  hud.textContent =
    `origem ${ox},${oz} · semente ${gerente.semente}\n` +
    `${resumoBiomas(mapa)}\n` +
    `janela ${mapa.largura}×${mapa.altura} · ${Math.round(msGeracao)} ms · ${TRIANGULOS.toLocaleString('pt-BR')} triângulos\n` +
    `árvores ${vegetacao.arvores.length} · tufos ${vegetacao.tufos.length} · POIs ${vegetacao.pois.length} · ` +
    `veg ${Math.round(msVegetacao)} ms`;
}

/** Anda `dx`/`dz` chunks; se a janela não mudou (borda do mundo), não redesenha. */
function mover(dx: number, dz: number): void {
  const antes = gerente.origem;
  const inicio = performance.now();
  gerente.mover(dx, dz);
  const depois = gerente.origem;
  if (depois[0] === antes[0] && depois[1] === antes[1]) return;

  msGeracao = performance.now() - inicio;
  cena.atualizar(gerente.mapa);
  atualizarUrl();
  atualizarHud();
}

function irParaInicio(): void {
  const [alvoX, alvoZ] = cantoDoSelo(semente);
  const [ox, oz] = gerente.origem;
  mover((alvoX - ox) / PASSO_CHUNK, (alvoZ - oz) / PASSO_CHUNK);
}

document.querySelectorAll<HTMLButtonElement>('button[data-dx], button[data-dz]').forEach((botao) => {
  botao.addEventListener('click', () => {
    mover(Number(botao.dataset.dx ?? 0), Number(botao.dataset.dz ?? 0));
  });
});
document.querySelector<HTMLButtonElement>('#inicio')?.addEventListener('click', irParaInicio);

window.addEventListener('keydown', (evento) => {
  const tecla = evento.key.toLowerCase();
  if (tecla === 'arrowup' || tecla === 'w') mover(0, -1);
  else if (tecla === 'arrowdown' || tecla === 's') mover(0, 1);
  else if (tecla === 'arrowleft' || tecla === 'a') mover(-1, 0);
  else if (tecla === 'arrowright' || tecla === 'd') mover(1, 0);
  else return;
  evento.preventDefault();
});

window.addEventListener('resize', () => cena.resize());

function quadro(): void {
  cena.render();
  requestAnimationFrame(quadro);
}

atualizarHud();
requestAnimationFrame(quadro);
