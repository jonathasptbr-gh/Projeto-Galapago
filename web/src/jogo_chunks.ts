/**
 * FATIA JOGÁVEL DO MUNDO EM CHUNKS (F5) — o mundo procedural com o lobo.
 *
 * A cena vem de `mapa_view` (malha, textura de bioma, mar, vegetação); a regra
 * de andar é a `Mundo` (mesma colisão de água/falésia do jogo) e a janela anda
 * pelo `GerenciadorJanela`, rebaseando o ator quando o chunk muda.
 *
 * É uma página separada: na época (F5) o jogo ainda era a cena exportada +
 * clima + gestos. O que esta fatia prova é o laço mundo -> colisão -> ator ->
 * câmera -> streaming; a integração no `main` veio na F6, e a cena exportada
 * (`?mundo=antigo`) foi removida em 2026-12-02.
 */

import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import terrenosJson from './data/terrenos.json';
import { ALTURA_JANELA, LARGURA_JANELA } from './sim/mapa/campo';
import { inicioDoMundo } from './sim/mapa/inicio';
import { andarNoMapa } from './sim/mapa/andarilho';
import { GerenciadorJanela } from './sim/mapa/gerenciador';
import { origemDaBusca, sementeDaBusca } from './sim/mapa/semente';
import { Mundo, type MapaDados, type Terrenos } from './sim/mundo';
import { criarCenaTerreno, type CenaTerreno } from './mapa_view';

const TERRENOS = terrenosJson as unknown as Terrenos;
const UNIDADE_POR_NIVEL = 0.4;
const VELOCIDADE = 4.2;
const PASSO_CHUNK = 16;

interface Lobo {
  root: THREE.Group;
  mixer: THREE.AnimationMixer | null;
  clips: string[];
  foot: number;
  setClip: (nome: string) => void;
}

function exigir<T>(v: T | null, nome: string): T {
  if (!v) throw new Error(`jogo-chunks: ${nome} ausente`);
  return v;
}

const canvas = exigir(document.querySelector<HTMLCanvasElement>('#jogo'), 'canvas #jogo');
const hud = exigir(document.querySelector<HTMLElement>('#hud'), 'hud #hud');
const seedHud = document.querySelector<HTMLElement>('#semente');

const semente = sementeDaBusca(location.search);
const origemUrl = origemDaBusca(location.search);

function cantoDoSelo(): [number, number] {
  const [x, z] = inicioDoMundo(semente);
  return [
    Math.floor((x - LARGURA_JANELA / 2) / PASSO_CHUNK) * PASSO_CHUNK,
    Math.floor((z - ALTURA_JANELA / 2) / PASSO_CHUNK) * PASSO_CHUNK,
  ];
}

const gerente = new GerenciadorJanela(...(origemUrl ?? cantoDoSelo()), semente);
let mundo = Mundo.criar(gerente.mapa as MapaDados, TERRENOS);
const cena: CenaTerreno = criarCenaTerreno(canvas, gerente.mapa, { orbit: false });

/** Início no selo mundial, se ele caiu nesta janela; senão, o início local. */
function posicaoInicial(): { x: number; z: number } {
  const [ox, oz] = gerente.origem;
  const [sx, sz] = inicioDoMundo(semente);
  const lx = sx - ox;
  const lz = sz - oz;
  if (lx >= 0 && lx < LARGURA_JANELA && lz >= 0 && lz < ALTURA_JANELA) {
    return { x: lx + 0.5, z: lz + 0.5 };
  }
  return { x: gerente.mapa.inicio[0] + 0.5, z: gerente.mapa.inicio[1] + 0.5 };
}

const posicao = posicaoInicial();
let direcao = { x: 0, z: 0 };
let anguloOlhar = 0;
let ultimoQuadro = performance.now();
let fps = 60;
let hudAcumulado = 0;

// --- lobo ------------------------------------------------------------------

async function carregarLobo(): Promise<Lobo> {
  try {
    const gltf = await new GLTFLoader().loadAsync(`${import.meta.env.BASE_URL}models/Lobo.glb`);
    const root = gltf.scene;
    root.scale.setScalar(0.25);
    root.rotation.y = Math.PI;
    root.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(root);
    const foot = Number.isFinite(box.min.y) ? box.min.y : 0;
    root.position.y = -foot;
    root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (mesh.isMesh) {
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.frustumCulled = false;
      }
    });
    cena.scene.add(root);
    const mixer = new THREE.AnimationMixer(root);
    const acoes = new Map<string, THREE.AnimationAction>();
    for (const clip of gltf.animations) acoes.set(clip.name, mixer.clipAction(clip));
    const clips = [...acoes.keys()];
    let atual: THREE.AnimationAction | null = null;
    const setClip = (nome: string): void => {
      const proximo = acoes.get(nome) ?? acoes.get('Idle') ?? acoes.values().next().value;
      if (!proximo || proximo === atual) return;
      proximo.reset().setEffectiveWeight(1).play();
      if (atual) atual.crossFadeTo(proximo, 0.18, false);
      atual = proximo;
    };
    setClip('Idle');
    return { root, mixer, clips, foot, setClip };
  } catch {
    // Fallback geométrico: a página continua jogável sem o GLB.
    const root = new THREE.Group();
    const corpo = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.35, 0.7, 4, 8),
      new THREE.MeshLambertMaterial({ color: 0x9a8f7a }),
    );
    corpo.position.y = 0.7;
    root.add(corpo);
    cena.scene.add(root);
    return {
      root,
      mixer: null,
      clips: [],
      foot: 0,
      setClip: () => undefined,
    };
  }
}

// --- entrada ---------------------------------------------------------------

const teclas = new Set<string>();
const toque = { x: 0, z: 0 };

window.addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'w', 'a', 's', 'd', ' '].includes(k)) {
    e.preventDefault();
  }
  teclas.add(k);
});
window.addEventListener('keyup', (e) => teclas.delete(e.key.toLowerCase()));
window.addEventListener('blur', () => teclas.clear());

for (const botao of document.querySelectorAll<HTMLButtonElement>('button[data-dx], button[data-dz]')) {
  const dx = Number(botao.dataset.dx ?? 0);
  const dz = Number(botao.dataset.dz ?? 0);
  const soltar = (): void => {
    if (toque.x === dx) toque.x = 0;
    if (toque.z === dz) toque.z = 0;
  };
  botao.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    toque.x = dx;
    toque.z = dz;
    botao.setPointerCapture?.(e.pointerId);
  });
  botao.addEventListener('pointerup', soltar);
  botao.addEventListener('pointercancel', soltar);
  botao.addEventListener('lostpointercapture', soltar);
}

function lerDirecao(): { x: number; z: number } {
  let x = toque.x;
  let z = toque.z;
  if (teclas.has('a') || teclas.has('arrowleft')) x -= 1;
  if (teclas.has('d') || teclas.has('arrowright')) x += 1;
  if (teclas.has('w') || teclas.has('arrowup')) z -= 1;
  if (teclas.has('s') || teclas.has('arrowdown')) z += 1;
  const l = Math.hypot(x, z);
  return l < 1e-6 ? { x: 0, z: 0 } : { x: x / l, z: z / l };
}

// --- laço ------------------------------------------------------------------

function atualizarUrl(): void {
  const url = new URL(location.href);
  const [ox, oz] = gerente.origem;
  url.searchParams.set('semente', String(semente));
  url.searchParams.set('x', String(ox));
  url.searchParams.set('z', String(oz));
  history.replaceState(null, '', url);
}

function atualizarAtor(lobo: Lobo, andando: boolean): void {
  const cx = Math.floor(posicao.x);
  const cz = Math.floor(posicao.z);
  const ground = mundo.altura({ x: cx, y: cz }) * UNIDADE_POR_NIVEL;
  const lx = posicao.x - LARGURA_JANELA / 2;
  const lz = posicao.z - ALTURA_JANELA / 2;
  lobo.root.position.set(lx, ground - lobo.foot, lz);
  if (andando) {
    anguloOlhar = Math.PI + Math.atan2(-direcao.x, -direcao.z);
    lobo.root.rotation.y = anguloOlhar;
  }
  lobo.setClip(andando ? 'Run' : 'Idle');
  lobo.mixer?.update(1 / 60);
}

function atualizarCamera(): void {
  const lx = posicao.x - LARGURA_JANELA / 2;
  const lz = posicao.z - ALTURA_JANELA / 2;
  const cx = Math.floor(posicao.x);
  const cz = Math.floor(posicao.z);
  const ground = mundo.altura({ x: cx, y: cz }) * UNIDADE_POR_NIVEL;
  cena.camera.position.set(lx + 9, ground + 10, lz + 14);
  cena.camera.lookAt(lx, ground + 0.7, lz);
}

function atualizarHud(): void {
  const [ox, oz] = gerente.origem;
  const cx = Math.max(0, Math.min(LARGURA_JANELA - 1, Math.floor(posicao.x)));
  const cz = Math.max(0, Math.min(ALTURA_JANELA - 1, Math.floor(posicao.z)));
  const bioma = gerente.mapa.biomas[cz][cx];
  const nivel = mundo.altura({ x: cx, y: cz });
  hud.textContent =
    `origem ${ox},${oz} · semente ${semente} · ${fps.toFixed(0)} fps\n` +
    `posição ${posicao.x.toFixed(1)},${posicao.z.toFixed(1)} · ${bioma} · nível ${nivel.toFixed(2)}`;
  if (seedHud) seedHud.textContent = `semente ${semente}`;
}

function quadro(agora: number): void {
  const dt = Math.min(0.05, Math.max(0.001, (agora - ultimoQuadro) / 1000));
  ultimoQuadro = agora;
  fps = fps * 0.9 + (1 / dt) * 0.1;
  direcao = lerDirecao();

  if (direcao.x !== 0 || direcao.z !== 0) {
    const passo = andarNoMapa(mundo, posicao.x, posicao.z, direcao.x * VELOCIDADE * dt, direcao.z * VELOCIDADE * dt);
    posicao.x = passo.x;
    posicao.z = passo.z;
  }

  if (gerente.atualizar(posicao.x, posicao.z)) {
    const [dx, dz] = gerente.deslocamento;
    posicao.x -= dx;
    posicao.z -= dz;
    mundo = Mundo.criar(gerente.mapa as MapaDados, TERRENOS);
    cena.atualizar(gerente.mapa);
    atualizarUrl();
  }

  // O lobo é carregado depois do primeiro quadro; guarda em variável de módulo.
  if (loboAtual) atualizarAtor(loboAtual, direcao.x !== 0 || direcao.z !== 0);
  atualizarCamera();
  cena.render();

  hudAcumulado += dt;
  if (hudAcumulado > 0.2) {
    hudAcumulado = 0;
    atualizarHud();
  }
  requestAnimationFrame(quadro);
}

let loboAtual: Lobo | null = null;

async function iniciar(): Promise<void> {
  loboAtual = await carregarLobo();
  atualizarUrl();
  atualizarHud();
  requestAnimationFrame(quadro);
}

void iniciar();
