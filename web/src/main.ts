import * as THREE from 'three';
import { CameraRig } from './controls';
import { Hud } from './hud';
import { Overlays } from './overlays';
import { WaterView } from './water_view';
import { Pipeline } from './render';
import { buildWorld, type World } from './world';
import { loadCena } from './data';
import type { Cena, Mundo as MundoDados } from './types';
import { Adversario } from './sim/adversario';
import { type Alvo, montar as montarAlvos, sincronizar as sincronizarAlvos } from './sim/alvos';
import { type Comando as ComandoCorpo, Corpo, type Defs } from './sim/corpo';
import { traduzir } from './sim/comandos';
import { Gestos, type EventoGesto } from './sim/gestos';
import { Mundo, type Terrenos } from './sim/mundo';
import { aguaMapa, X0, Z0 } from './sim/natureza';
import { v2, type Vec2 } from './sim/vec';
import { Vento } from './sim/vento';
import acoesJson from './data/acoes.json';
import adversarioJson from './data/adversario.json';
import gestosJson from './data/gestos.json';
import ventoJson from './data/vento.json';
import aguaJson from './data/agua.json';
import terrenosJson from './data/terrenos.json';

const FIXED = 1 / 60;
const ALTURA_NIVEL = 0.4;
const PX = 32;

const canvas = document.getElementById('game') as HTMLCanvasElement;
const bar = document.getElementById('bar') as HTMLElement;
const pipeline = new Pipeline(canvas);
const scene = new THREE.Scene();
const rig = new CameraRig();
const hud = new Hud({
  onHostil: () => toggleHostil(),
  onPuloAuto: () => togglePuloAuto(),
  onCarga: (s) => {
    if (corpo) corpo.cargaTiroS = s;
  },
});
pipeline.setOutline(false);

let cena: Cena | null = null;
let world: World | null = null;
let mundo: Mundo | null = null;
let corpo: Corpo | null = null;
let adv: Adversario | null = null;
let alvos: Alvo[] = [];
let gestos: Gestos | null = null;
let overlays: Overlays | null = null;
let vento: Vento | null = null;
let agua: ReturnType<typeof aguaMapa> | null = null;
let aguaAcc = 0;
let waterView: WaterView | null = null;
let advView: THREE.Group | null = null;
let advMat: THREE.MeshStandardMaterial | null = null;
let last = performance.now();
let acc = 0;
let time = 0;
let fpsAcc = 0;
let fpsFrames = 0;
let tracoStarted = false;

const pointers = new Map<number, Vec2>();
let pinching = false;
let pinchStart = 0;
let pinchHeight = 25;
let barDrag = false;
let barX = 0;

function nowMs(): number {
  return performance.now();
}

function localDe(q: Vec2): Vec2 {
  return { x: X0 + q.x / PX, y: Z0 + q.y / PX };
}

function mundoDeTela(p: Vec2): Vec2 {
  const rect = canvas.getBoundingClientRect();
  const local = rig.screenToGround(p.x, p.y, rect);
  if (!local) return corpo ? { ...corpo.pos } : v2(0, 0);
  return { x: (local.x - X0) * PX, y: (local.z - Z0) * PX };
}

function pontosMundo(screen: Vec2[]): Vec2[] {
  return screen.map((p) => mundoDeTela(p));
}

function processar(evs: EventoGesto[]): void {
  if (!corpo || !mundo) return;
  for (const ev of evs) {
    if (ev.gesto === 'trajetoria') {
      const pts = pontosMundo(gestos ? gestos.pontos() : ev.pontos);
      if (pts.length >= 2) {
        corpo.tracar(pts, mundo, !tracoStarted, alvos);
        corpo.finalizarRota(alvos);
        hud.note(corpo.emRota() ? 'rota adotada' : 'traço curto');
      }
      tracoStarted = false;
      continue;
    }
    const pm = pontosMundo(ev.pontos);
    const cmd = traduzir({ ...ev, pontos_mundo: pm, alvo: pm[pm.length - 1] ?? corpo.pos }, gestosJson.mapa);
    if (!cmd) continue;
    const res = corpo.comandar(cmd as ComandoCorpo, mundo, alvos);
    hud.note(`${ev.gesto} → ${res}`);
  }
}

function livePath(): void {
  if (!corpo || !mundo || !gestos || !world) return;
  if (gestos.desenhando()) {
    const pts = pontosMundo(gestos.pontos());
    if (pts.length >= 2) {
      corpo.tracar(pts, mundo, !tracoStarted, alvos);
      tracoStarted = true;
    }
  }
  if (corpo.emRota() || gestos.desenhando()) {
    const pts = corpo.traco.map((q) => {
      const l = localDe(q);
      return new THREE.Vector3(l.x, 0.07, l.y);
    });
    if (pts.length >= 2) world.path.update(pts);
    else world.path.clear();
  } else {
    world.path.clear();
  }
}

function toggleHostil(): void {
  if (!adv) return;
  adv.definirHostil(!adv.hostil);
  hud.setHostil(adv.hostil);
}

function togglePuloAuto(): void {
  if (!corpo) return;
  corpo.puloAuto = !corpo.puloAuto;
  hud.setPuloAuto(corpo.puloAuto);
}

function resize(): void {
  rig.setViewport(window.innerWidth, window.innerHeight);
  pipeline.resize(window.innerWidth, window.innerHeight);
}

function makeAdvView(): THREE.Group {
  const g = new THREE.Group();
  advMat = new THREE.MeshStandardMaterial({ color: '#b65b4a', roughness: 0.6, metalness: 0.05 });
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.24, 0.42, 6, 12), advMat);
  body.position.y = 0.55;
  body.castShadow = true;
  body.receiveShadow = true;
  g.add(body);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.2, 16, 12), advMat);
  head.position.y = 1.0;
  head.position.z = -0.08;
  head.castShadow = true;
  g.add(head);
  scene.add(g);
  return g;
}

function syncViews(dt: number): void {
  if (!world || !mundo || !corpo || !adv || !advView) return;
  const cl = mundo.celulaDe(corpo.pos);
  const clevel = mundo.altura(cl);
  const local = localDe(corpo.pos);
  const y = clevel * ALTURA_NIVEL + corpo.z / PX;
  world.wolf.root.position.set(local.x, y, local.y);
  world.wolf.root.rotation.y = Math.PI + Math.atan2(-corpo.olhar.x, -corpo.olhar.y);
  world.wolf.setClip(corpo.ataque ? 'Attack' : corpo.noAr() ? 'Gallop_Jump' : corpo.emRota() ? (corpo.trotando() ? 'Gallop' : 'Walk') : 'Idle');
  world.wolf.mixer.update(dt);

  const ac = mundo.celulaDe(adv.pos);
  const al = localDe(adv.pos);
  advView.position.set(al.x, mundo.altura(ac) * ALTURA_NIVEL, al.y);
  advView.visible = !adv.oculto();
  if (advMat) {
    advMat.color.set(adv.hostil ? '#c94f3d' : '#b65b4a');
    if (adv.piscando()) advMat.color.set('#f5e6d0');
    if (adv.preparando()) advMat.color.set('#ffd36a');
  }

  const foco = new THREE.Vector3(local.x, clevel * ALTURA_NIVEL + 0.55, local.y);
  rig.follow(foco.x, foco.y, foco.z, dt);
  world.updateSun(rig.focus);
}

function loop(now: number): void {
  requestAnimationFrame(loop);
  const dt = Math.min(0.1, Math.max(0.0001, (now - last) / 1000));
  last = now;
  time += dt;
  if (!mundo || !corpo || !adv || !world) {
    pipeline.render(scene, rig.camera);
    return;
  }

  if (gestos) processar(gestos.tick(now));
  const escala = gestos?.planejando() ? 0.35 : 1;
  const dtSim = dt * escala;
  acc += dtSim;
  while (acc >= FIXED) {
    corpo.passo(FIXED, mundo, alvos);
    adv.passo(FIXED, mundo, corpo.camada === 'superficie' ? corpo : null);
    sincronizarAlvos(alvos, [adv]);
    acc -= FIXED;
  }
  for (const e of corpo.drenarEventos()) {
    if (e.startsWith('levou')) hud.note('golpe do adversário');
  }
  for (const e of adv.drenarEventos()) {
    if (e.startsWith('acerta')) hud.note(`adversário: ${e}`);
  }
  for (const d of corpo.drenarDepositos()) {
    agua?.adicionarAgua(mundo.celulaDe(d.pos), d.volume, d.raio);
  }
  aguaAcc = Math.min(aguaAcc + dt, 1 / 10);
  let passosAgua = 0;
  while (aguaAcc >= 1 / 30 && passosAgua < 3) {
    agua?.passo(1 / 30);
    aguaAcc -= 1 / 30;
    passosAgua++;
  }
  if (agua && waterView) waterView.update(agua, time);

  livePath();
  syncViews(dt);
  overlays?.update(corpo, adv, alvos, time, (q) => ({ x: X0 + q.x / PX, z: Z0 + q.y / PX }), (q) => (mundo as Mundo).altura((mundo as Mundo).celulaDe(q)) * ALTURA_NIVEL);
  vento?.avancar(dt);
  if (vento && world) {
    const u = vento.uniformizar({ x: X0 + corpo.pos.x / PX, y: Z0 + corpo.pos.y / PX });
    world.wind.dir.value.set(u.direcao.x, u.direcao.y);
    world.wind.force.value = u.forca;
    world.wind.time.value = u.tempo;
  }
  world.waterUniforms.uTime.value = time;
  pipeline.render(scene, rig.camera);

  fpsAcc += dt;
  fpsFrames++;
  if (fpsAcc >= 0.4) {
    hud.setFps(fpsFrames / fpsAcc);
    fpsAcc = 0;
    fpsFrames = 0;
    hud.setState({
      emRota: corpo.emRota(),
      barrado: corpo.barrado(),
      subsolo: corpo.camada === 'subsolo',
      trote: corpo.trotando(),
      ataque: corpo.ataque,
      carregando: corpo.carregando(),
      carga: corpo.carga(),
      cargaTiroS: corpo.cargaTiroS,
      energia: corpo.energia,
      correndo: corpo.correndo(),
      atordoado: corpo.atordoado(),
      planejando: !!gestos?.planejando(),
      miraFinal: corpo.miraFinalId,
      rotaT: corpo.rotaT,
      totalRota: corpo.totalRota,
      autonomia: corpo.autonomia,
      noAr: corpo.noAr(),
      habilidade: corpo.habilidadeAtiva(),
    }, {
      estado: adv.estadoAtual(),
      acao: adv.acaoAtual(),
      preparando: adv.preparando(),
      progresso: adv.progressoPreparo(),
      oculto: adv.oculto(),
      hostil: adv.hostil,
    });
  }
}

function onBarDown(e: PointerEvent): void {
  barDrag = true;
  barX = e.clientX;
  bar.setPointerCapture(e.pointerId);
}
function onBarMove(e: PointerEvent): void {
  if (!barDrag) return;
  rig.rotatePixels(e.clientX - barX);
  barX = e.clientX;
}
function onBarUp(): void {
  barDrag = false;
}

function onDown(e: PointerEvent): void {
  if (!gestos) return;
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  canvas.setPointerCapture(e.pointerId);
  if (pointers.size >= 2) {
    pinching = true;
    const [a, b] = [...pointers.values()];
    pinchStart = Math.hypot(a.x - b.x, a.y - b.y) || 1;
    pinchHeight = rig.height;
    gestos = new Gestos(gestosJson.limiares as never);
    tracoStarted = false;
    return;
  }
  gestos.iniciar(e.pointerId, { x: e.clientX, y: e.clientY }, nowMs(), corpo ? corpo.pos : v2(0, 0));
}

function onMove(e: PointerEvent): void {
  if (!gestos || !pointers.has(e.pointerId)) return;
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pinching && pointers.size >= 2) {
    const [a, b] = [...pointers.values()];
    const d = Math.hypot(a.x - b.x, a.y - b.y) || 1;
    rig.setHeight(pinchHeight * (pinchStart / d));
    return;
  }
  if (gestos.ativo() && !gestos.desenhando() && gestos.segurando()) {
    const min = gestosJson.limiares.desenho_min_px;
    const p = { x: e.clientX, y: e.clientY };
    if (Math.hypot(p.x - gestos.inicio().x, p.y - gestos.inicio().y) > min) {
      gestos.recomecar(p, nowMs());
      tracoStarted = false;
    }
  }
  gestos.mover(e.pointerId, { x: e.clientX, y: e.clientY }, nowMs());
  livePath();
}

function onUp(e: PointerEvent): void {
  pointers.delete(e.pointerId);
  if (!gestos) return;
  if (pinching) {
    if (pointers.size < 2) pinching = false;
    return;
  }
  processar(gestos.soltar(e.pointerId, { x: e.clientX, y: e.clientY }, nowMs()));
  livePath();
}

async function boot(): Promise<void> {
  resize();
  window.addEventListener('resize', resize);
  window.addEventListener('orientationchange', () => setTimeout(resize, 120));
  bar.addEventListener('pointerdown', onBarDown);
  bar.addEventListener('pointermove', onBarMove);
  bar.addEventListener('pointerup', onBarUp);
  bar.addEventListener('pointercancel', onBarUp);
  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointercancel', onUp);

  try {
    cena = await loadCena();
    world = await buildWorld(scene, cena);
    mundo = Mundo.criar(cena.mundo as unknown as MundoDados, terrenosJson as unknown as Terrenos);
    corpo = new Corpo(acoesJson as unknown as Defs);
    const inicio = mundo.centro({ x: cena.mundo.inicio[0], y: cena.mundo.inicio[1] });
    corpo.pos = { ...inicio };
    adv = new Adversario(7, { x: 0, y: 0, w: 46 * PX, h: 62 * PX }, adversarioJson as never);
    const ac = cena.mundo.adversarios?.[0]?.celula ?? [20, 20];
    adv.pos = mundo.centro({ x: ac[0], y: ac[1] });
    alvos = montarAlvos(cena.mundo.objetos ?? [], [adv], mundo);
    gestos = new Gestos(gestosJson.limiares as never);
    advView = makeAdvView();
    overlays = new Overlays(scene);
    vento = new Vento(ventoJson as never);
    agua = aguaMapa(aguaJson as never);
    waterView = new WaterView(scene, agua, X0, Z0);
    hud.setHostil(adv.hostil);
    hud.setPuloAuto(corpo.puloAuto);
    hud.setCargaTiro(corpo.cargaTiroS);
    const local = localDe(corpo.pos);
    rig.focusOn(local.x, mundo.altura(mundo.celulaDe(corpo.pos)) * ALTURA_NIVEL + 0.55, local.y);
    (window as unknown as { __GALAPAGO__: unknown }).__GALAPAGO__ = { corpo, mundo, world, rig, adv, alvos };
    document.getElementById('loading')?.classList.add('off');
    console.log('GALAPAGO_PORT_READY', { start: corpo.pos, alvos: alvos.length });
    requestAnimationFrame(loop);
  } catch (err) {
    console.error(err);
    const el = document.getElementById('loading');
    if (el) {
      el.classList.remove('off');
      el.classList.add('err');
      el.textContent = `ERRO NO PORT\n${err instanceof Error ? err.message : String(err)}`;
    }
  }
}

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(() => undefined);
  });
}

void boot();
