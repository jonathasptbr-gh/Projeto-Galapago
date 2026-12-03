/**
 * PRÉVIA DA T1 — relevo contínuo (`relevo.html`, fora do build de produção).
 *
 * Desenha a janela 5×5 chunks com `gerarChunkRelevo` (sim pura), na malha de
 * triângulos NW–SE que `sim/niveis.ts` consulta. Serve para ver a forma do
 * relevo, os rios e lagos regionais, as emendas e os números da calibração. Não
 * é o material final da T2 nem toca o jogo: nenhuma regra mora aqui.
 *
 * URL: `?semente=N&x=X&z=Z&perfil=jogo|referencia|morros&modo=biomas|altura|inclinacao`.
 * `jogo` é o relevo do jogo (T2); os pesos dele vêm das células da regra.
 */

import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { CHUNKS_JANELA, LARGURA_JANELA, TAMANHO_CHUNK } from './sim/mapa/campo';
import { inicioDoMundo } from './sim/mapa/inicio';
import { origemDaBusca, sementeDaBusca } from './sim/mapa/semente';
import { NIVEL_MAR_RELEVO, PERFIS_RELEVO, type PerfilRelevo } from './sim/mapa/relevo';
import { geometriaAguaInterior } from './terreno_relevo_view';
import { materialAguaRasa } from './agua_relevo_view';
import { gerarChunkRelevo, medirRelevo, type ChunkRelevo } from './sim/mapa/relevo_chunk';
import { geometriaRelevo, type ModoRelevo } from './relevo_diagnostico_view';

function exigir<T>(valor: T | null, nome: string): T {
  if (!valor) throw new Error(`relevo-debug: ${nome} ausente`);
  return valor;
}

const canvas = exigir(document.querySelector<HTMLCanvasElement>('#relevo'), 'canvas #relevo');
const hud = exigir(document.querySelector<HTMLElement>('#hud'), 'hud #hud');
const busca = new URLSearchParams(location.search);
const semente = sementeDaBusca(location.search);
const perfilUrl = busca.get('perfil') as PerfilRelevo | null;
let perfil: PerfilRelevo = perfilUrl && PERFIS_RELEVO.includes(perfilUrl) ? perfilUrl : 'jogo';
const modoUrl = busca.get('modo');
let modo: ModoRelevo = modoUrl === 'altura' || modoUrl === 'inclinacao' ? modoUrl : 'biomas';

function cantoDoSelo(): [number, number] {
  const [x, z] = inicioDoMundo(semente);
  return [
    Math.floor((x - LARGURA_JANELA / 2) / TAMANHO_CHUNK) * TAMANHO_CHUNK,
    Math.floor((z - LARGURA_JANELA / 2) / TAMANHO_CHUNK) * TAMANHO_CHUNK,
  ];
}
let origem: [number, number] = origemDaBusca(location.search) ?? cantoDoSelo();

// --- cena --------------------------------------------------------------------
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x9fd3e6);
scene.fog = new THREE.Fog(0x9fd3e6, 90, 170);
const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 400);
const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
scene.add(new THREE.HemisphereLight(0xb8dcc8, 0x3a2a1a, 1.1));
const sol = new THREE.DirectionalLight(0xfff0cf, 2.2);
sol.position.set(-40, 60, 25);
scene.add(sol);
const material = new THREE.MeshLambertMaterial({ vertexColors: true });
const materialAgua = materialAguaRasa();
const grupo = new THREE.Group();
scene.add(grupo);

let chunks: ChunkRelevo[] = [];
let msGeracao = 0;

function montarMalhas(): void {
  for (const filho of [...grupo.children]) {
    (filho as THREE.Mesh).geometry.dispose();
    grupo.remove(filho);
  }
  for (const c of chunks) {
    const malha = new THREE.Mesh(geometriaRelevo(c, modo), material);
    malha.position.set(c.campo.origem[0], 0, c.campo.origem[1]);
    grupo.add(malha);
    if (perfil === 'jogo') {
      const geo = geometriaAguaInterior(c);
      if (geo) {
        const agua = new THREE.Mesh(geo, materialAgua);
        agua.renderOrder = 1;
        grupo.add(agua);
      }
    }
  }
}

function gerar(): void {
  const t0 = performance.now();
  const cx0 = origem[0] / TAMANHO_CHUNK;
  const cz0 = origem[1] / TAMANHO_CHUNK;
  chunks = [];
  for (let cz = 0; cz < CHUNKS_JANELA; cz++) {
    for (let cx = 0; cx < CHUNKS_JANELA; cx++) chunks.push(gerarChunkRelevo(cx0 + cx, cz0 + cz, semente, perfil));
  }
  msGeracao = performance.now() - t0;
  montarMalhas();
  const meio = LARGURA_JANELA / 2;
  controls.target.set(origem[0] + meio, NIVEL_MAR_RELEVO, origem[1] + meio);
  atualizarHud();
  atualizarUrl();
}

function pct(v: number, total: number): string {
  return `${total ? Math.round((v / total) * 100) : 0}%`;
}

function atualizarHud(): void {
  const m = medirRelevo(chunks);
  const a = m.alturas;
  const i = m.inclinacoes;
  hud.textContent =
    `origem ${origem[0]},${origem[1]} · semente ${semente} · perfil ${perfil} · cor ${modo}\n` +
    `${chunks.length} chunks · ${Math.round(msGeracao)} ms (${(msGeracao / chunks.length).toFixed(1)} ms/chunk) · ` +
    `y ${m.min.toFixed(1)}..${m.max.toFixed(1)} u · terra ${pct(m.terra, m.amostras)}\n` +
    `altura: <0,28 ${pct(a[0], m.amostras)} · <1 ${pct(a[1], m.amostras)} · 1–2 ${pct(a[2], m.amostras)} · ` +
    `2–5 ${pct(a[3], m.amostras)} · 5–8 ${pct(a[4], m.amostras)} · 8–12 ${pct(a[5], m.amostras)} · ≥12 ${pct(a[6], m.amostras)}\n` +
    `encosta: <5° ${pct(i[0], m.terra)} · 5–15° ${pct(i[1], m.terra)} · 15–35° ${pct(i[2], m.terra)} · ` +
    `35–45° ${pct(i[3], m.terra)} · ≥45° ${pct(i[4], m.terra)}`;
}

function atualizarUrl(): void {
  const url = new URL(location.href);
  url.searchParams.set('semente', String(semente));
  url.searchParams.set('x', String(origem[0]));
  url.searchParams.set('z', String(origem[1]));
  url.searchParams.set('perfil', perfil);
  url.searchParams.set('modo', modo);
  history.replaceState(null, '', url);
}

function mover(dx: number, dz: number): void {
  origem = [origem[0] + dx * TAMANHO_CHUNK, origem[1] + dz * TAMANHO_CHUNK];
  const alvo = controls.target.clone();
  gerar();
  camera.position.add(controls.target.clone().sub(alvo));
}

document.querySelectorAll<HTMLButtonElement>('button[data-dx], button[data-dz]').forEach((botao) => {
  botao.addEventListener('click', () => mover(Number(botao.dataset.dx ?? 0), Number(botao.dataset.dz ?? 0)));
});
document.querySelector<HTMLButtonElement>('#perfil')?.addEventListener('click', () => {
  perfil = PERFIS_RELEVO[(PERFIS_RELEVO.indexOf(perfil) + 1) % PERFIS_RELEVO.length];
  gerar();
});
document.querySelector<HTMLButtonElement>('#modo')?.addEventListener('click', () => {
  const ordem: ModoRelevo[] = ['biomas', 'altura', 'inclinacao'];
  modo = ordem[(ordem.indexOf(modo) + 1) % ordem.length];
  montarMalhas();
  atualizarHud();
  atualizarUrl();
});
window.addEventListener('keydown', (evento) => {
  const tecla = evento.key.toLowerCase();
  if (tecla === 'arrowup' || tecla === 'w') mover(0, -1);
  else if (tecla === 'arrowdown' || tecla === 's') mover(0, 1);
  else if (tecla === 'arrowleft' || tecla === 'a') mover(-1, 0);
  else if (tecla === 'arrowright' || tecla === 'd') mover(1, 0);
  else return;
  evento.preventDefault();
});

function resize(): void {
  const w = canvas.clientWidth || 1;
  const h = canvas.clientHeight || 1;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);

gerar();
camera.position.set(origem[0] + LARGURA_JANELA / 2, 55, origem[1] + LARGURA_JANELA + 30);
resize();
renderer.setAnimationLoop(() => {
  controls.update();
  renderer.render(scene, camera);
});
