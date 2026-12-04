/**
 * PRÉVIA 2D DO MUNDO EM CHUNKS (F0) — só ferramenta de debug.
 *
 * Não entra no jogo: uma página separada (`debug-mapa.html`) desenha a janela
 * de 5×5 chunks colorida por bioma e permite andar de chunk em chunk. Serve
 * para ver a geração acontecer e conferir que a borda do chunk não aparece.
 *
 * O desenho lê `gerarJanela` (sim pura); nenhuma regra mora aqui.
 */

import { ALTURA_JANELA, LARGURA_JANELA, LIMITE_COORDENADA } from './sim/mapa/campo';
import { inicioDoMundo } from './sim/mapa/inicio';
import { gerarJanela, type MapaGerado } from './sim/mapa/janela';
import { origemDaBusca, sementeDaBusca } from './sim/mapa/semente';
import { gerarVegetacao } from './sim/mapa/vegetacao';

const PX = 8; // 80 células * 8 px = 640
const PASSO = 16; // anda de chunk em chunk
const TAU = Math.PI * 2;
const RAIO_ARVORE_PX = 2.5;

function exigir<T>(valor: T | null, nome: string): T {
  if (!valor) throw new Error(`debug-mapa: ${nome} ausente`);
  return valor;
}

const canvas = exigir(document.querySelector<HTMLCanvasElement>('#mapa'), 'canvas');
const hud = exigir(document.querySelector<HTMLElement>('#hud'), 'hud');
const ctx = exigir(canvas.getContext('2d'), 'contexto 2d');

const COR: Record<string, [number, number, number]> = {
  oceano: [29, 78, 107],
  praia: [232, 217, 168],
  planicie: [127, 184, 74],
  floresta: [47, 107, 58],
  montanha: [138, 138, 146],
};

let origemX = 0;
let origemZ = 0;
let semente = sementeDaBusca(location.search);
let janela: MapaGerado | null = null;
let gerando = false;

const limitar = (v: number): number => {
  const metade = LIMITE_COORDENADA;
  return Math.max(-metade, Math.min(metade - LARGURA_JANELA, v));
};

function corDaCelula(x: number, z: number): string {
  if (!janela) return '#000';
  const alturas = janela.alturas;
  if (!alturas) return '#000';
  const bioma = janela.biomas[z][x];
  const [r, g, b] = COR[bioma] ?? COR.oceano;
  const h = alturas[z][x];
  // Sombra barata pela diferença de altura entre vizinhos (relevo).
  const oeste = alturas[z][Math.max(0, x - 1)];
  const leste = alturas[z][Math.min(LARGURA_JANELA - 1, x + 1)];
  const norte = alturas[Math.max(0, z - 1)][x];
  const sul = alturas[Math.min(ALTURA_JANELA - 1, z + 1)][x];
  const luz = 1 + (oeste - leste + norte - sul) * 0.035 + (h > 0 ? (h - 1) * 0.012 : 0);
  const k = Math.max(0.55, Math.min(1.25, luz));
  return `rgb(${Math.round(r * k)}, ${Math.round(g * k)}, ${Math.round(b * k)})`;
}

function desenhar(): void {
  if (!janela) return;
  const t0 = performance.now();
  for (let z = 0; z < ALTURA_JANELA; z++) {
    for (let x = 0; x < LARGURA_JANELA; x++) {
      ctx.fillStyle = corDaCelula(x, z);
      ctx.fillRect(x * PX, z * PX, PX, PX);
    }
  }
  // Grade dos chunks: se a emenda existir, ela aparece aqui.
  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.lineWidth = 1;
  for (let i = 0; i <= LARGURA_JANELA; i += PASSO) {
    ctx.beginPath();
    ctx.moveTo(i * PX + 0.5, 0);
    ctx.lineTo(i * PX + 0.5, ALTURA_JANELA * PX);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i * PX + 0.5);
    ctx.lineTo(LARGURA_JANELA * PX, i * PX + 0.5);
    ctx.stroke();
  }
  // Vegetação e POIs (F3): a prova visual de que a janela gera as duas coisas.
  const tVegetacao = performance.now();
  const vegetacao = gerarVegetacao(janela);
  const msVegetacao = performance.now() - tVegetacao;
  const origemX = janela.origem[0];
  const origemZ = janela.origem[1];

  for (const arvore of vegetacao.arvores) {
    const px = (arvore.x - origemX) * PX;
    const pz = (arvore.z - origemZ) * PX;
    if (px < -6 || pz < -6 || px > LARGURA_JANELA * PX + 6 || pz > ALTURA_JANELA * PX + 6) continue;
    ctx.fillStyle = arvore.especie === 'palmeira' ? '#3f7a45' : '#1f4a2a';
    ctx.beginPath();
    ctx.arc(px, pz, RAIO_ARVORE_PX, 0, TAU);
    ctx.fill();
  }

  for (const poi of vegetacao.pois) {
    const px = (poi.x - origemX) * PX;
    const pz = (poi.z - origemZ) * PX;
    const raio = poi.raio * PX;
    if (px < -raio || pz < -raio || px > LARGURA_JANELA * PX + raio || pz > ALTURA_JANELA * PX + raio) {
      continue;
    }
    ctx.fillStyle = 'rgba(138,96,64,.55)';
    ctx.beginPath();
    ctx.arc(px, pz, raio, 0, TAU);
    ctx.fill();
    if (poi.tipo === 'inicio') {
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(px, pz, raio + 1.5, 0, TAU);
      ctx.stroke();
    }
  }

  const contagem = new Map<string, number>();
  for (let z = 0; z < ALTURA_JANELA; z++) {
    for (let x = 0; x < LARGURA_JANELA; x++) {
      const b = janela.biomas[z][x];
      contagem.set(b, (contagem.get(b) ?? 0) + 1);
    }
  }
  const total = LARGURA_JANELA * ALTURA_JANELA;
  const partes = ['margem', 'pantano', 'planicie', 'floresta', 'montanha']
    .map((b) => `${b} ${Math.round(((contagem.get(b) ?? 0) / total) * 100)}%`)
    .join(' · ');
  hud.textContent =
    `origem ${janela.origem[0]},${janela.origem[1]} · semente ${semente}\n` +
    `água ${Math.round(((contagem.get('oceano') ?? 0) / total) * 100)}% · ${partes}\n` +
    `chunk ${PASSO}×${PASSO} · janela ${LARGURA_JANELA}×${ALTURA_JANELA} · ${Math.round(performance.now() - t0)} ms\n` +
    `árvores ${vegetacao.arvores.length} · tufos ${vegetacao.tufos.length} · POIs ${vegetacao.pois.length} · ` +
    `veg ${Math.round(msVegetacao)} ms`;
}

function gerar(): void {
  if (gerando) return;
  gerando = true;
  hud.textContent = 'gerando…';
  requestAnimationFrame(() => {
    const t0 = performance.now();
    janela = gerarJanela(origemX, origemZ, semente);
    atualizarUrl();
    const ms = Math.round(performance.now() - t0);
    gerando = false;
    desenhar();
    hud.textContent += ` · gerou ${ms} ms`;
  });
}

function mover(dx: number, dz: number): void {
  origemX = limitar(origemX + dx * PASSO);
  origemZ = limitar(origemZ + dz * PASSO);
  gerar();
}

function pontuarJanela(j: MapaGerado): number {
  const total = LARGURA_JANELA * ALTURA_JANELA;
  const contagem = new Map<string, number>();
  for (const linha of j.biomas) for (const b of linha) contagem.set(b, (contagem.get(b) ?? 0) + 1);
  const f = (b: string): number => (contagem.get(b) ?? 0) / total;
  // A prévia precisa de costa e de quatro biomas; não basta "ter terra".
  if (f('oceano') < 0.08) return -1;
  let nota = 0;
  for (const b of ['margem', 'planicie', 'floresta', 'montanha']) if (f(b) >= 0.04) nota += 2;
  if (f('pantano') >= 0.03) nota += 2;
  if (f('floresta') >= 0.1) nota += 2;
  if (f('montanha') >= 0.05 && f('montanha') <= 0.45) nota += 2;
  if (f('planicie') >= 0.1) nota += 1;
  return nota;
}

function atualizarUrl(): void {
  const url = new URL(location.href);
  url.searchParams.set('semente', String(semente));
  url.searchParams.set('x', String(origemX));
  url.searchParams.set('z', String(origemZ));
  history.replaceState(null, '', url);
}

function procurarTerra(): void {
  hud.textContent = 'procurando uma janela com costa e quatro biomas…';
  const passos = [-768, -512, -256, 0, 256, 512, 768];
  let melhor: { j: MapaGerado; nota: number; ox: number; oz: number } | null = null;
  for (const oz of passos) {
    for (const ox of passos) {
      const j = gerarJanela(limitar(ox), limitar(oz), semente);
      const nota = pontuarJanela(j);
      if (!melhor || nota > melhor.nota) melhor = { j, nota, ox, oz };
      if (nota >= 11) break;
    }
    if (melhor && melhor.nota >= 11) break;
  }
  if (melhor && melhor.nota > 0) {
    origemX = limitar(melhor.ox);
    origemZ = limitar(melhor.oz);
    janela = melhor.j;
    atualizarUrl();
    desenhar();
    return;
  }
  gerar();
}

document.querySelectorAll<HTMLButtonElement>('button[data-dx], button[data-dz]').forEach((b) => {
  b.addEventListener('click', () => mover(Number(b.dataset.dx ?? 0), Number(b.dataset.dz ?? 0)));
});
document.querySelector<HTMLButtonElement>('#terra')?.addEventListener('click', procurarTerra);
window.addEventListener('keydown', (e) => {
  const tecla = e.key.toLowerCase();
  if (tecla === 'arrowup' || tecla === 'w') mover(0, -1);
  else if (tecla === 'arrowdown' || tecla === 's') mover(0, 1);
  else if (tecla === 'arrowleft' || tecla === 'a') mover(-1, 0);
  else if (tecla === 'arrowright' || tecla === 'd') mover(1, 0);
  else return;
  e.preventDefault();
});

function irParaInicio(): void {
  const [sx, sz] = inicioDoMundo(semente);
  origemX = limitar(Math.floor((sx - 40) / PASSO) * PASSO);
  origemZ = limitar(Math.floor((sz - 40) / PASSO) * PASSO);
  gerar();
}

const origemUrl = origemDaBusca(location.search);
if (origemUrl) {
  origemX = limitar(origemUrl[0]);
  origemZ = limitar(origemUrl[1]);
  gerar();
} else {
  irParaInicio();
}
