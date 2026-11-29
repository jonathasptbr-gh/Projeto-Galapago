import * as THREE from 'three';
import { CameraRig, Controls } from './controls';
import { Hud, type Action } from './hud';
import { Pipeline } from './render';
import { buildWorld, type World } from './world';
import { loadCena, trilhaX } from './data';
import type { Cena } from './types';

const canvas = document.getElementById('game') as HTMLCanvasElement;
const bar = document.getElementById('bar') as HTMLElement;

const pipeline = new Pipeline(canvas);
const scene = new THREE.Scene();
const rig = new CameraRig();
const hud = new Hud(onAction);

let world: World | null = null;
let controls: Controls | null = null;
let cena: Cena | null = null;
let last = performance.now();
let time = 0;
let frames = 0;
let acc = 0;
let fps = 0;
let ms = 0;
let gpu = 'GPU?';
let lastBench: Record<string, unknown> | null = null;
let walkPoints: THREE.Vector3[] = [];
let walkIndex = 0;
let walking = false;
let bootMs = 0;
let autoBench = false;
let benchDuration = 10;

interface BenchState {
  start: number;
  duration: number;
  frames: { t: number; ms: number }[];
  active: boolean;
}
let bench: BenchState | null = null;

const quality = {
  pixelPass: false,
  shadow: 4096,
  scale: 100,
  msaa: 0,
  dpr: 2,
};

function fromUrl(): void {
  const p = new URLSearchParams(location.search);
  if (p.get('pixel') === '1') quality.pixelPass = true;
  const shadow = Number(p.get('shadow'));
  if (Number.isFinite(shadow) && [0, 2048, 4096].includes(shadow)) quality.shadow = shadow;
  const scale = Number(p.get('scale'));
  if (Number.isFinite(scale) && [50, 75, 85, 100].includes(scale)) quality.scale = scale;
  const msaa = Number(p.get('msaa'));
  if (Number.isFinite(msaa) && [0, 4].includes(msaa)) quality.msaa = msaa;
  const dpr = Number(p.get('dpr'));
  if (Number.isFinite(dpr) && [1, 1.5, 2, 3, 3.5].includes(dpr)) quality.dpr = dpr;
  autoBench = p.get('bench') === '1';
  const dur = Number(p.get('dur'));
  if (Number.isFinite(dur) && dur >= 2 && dur <= 30) benchDuration = dur;
}

function applyQuality(): void {
  pipeline.setPixelPass(quality.pixelPass);
  pipeline.setOutline(false);
  pipeline.setScale(quality.scale);
  pipeline.setMsaa(quality.msaa);
  pipeline.setDpr(quality.dpr);
  if (world) {
    const sun = world.sun;
    sun.castShadow = quality.shadow > 0;
    sun.shadow.mapSize.set(quality.shadow || 512, quality.shadow || 512);
    if (sun.shadow.map) {
      sun.shadow.map.dispose();
      sun.shadow.map = null;
    }
  }
  hud.setButton('pixel', `PIXEL PASS: ${quality.pixelPass ? 'ON' : 'OFF'}`);
  hud.setButton('shadow', `SOMBRA: ${quality.shadow ? quality.shadow : 'OFF'}`);
  hud.setButton('res', `RES: ${quality.scale}%`);
  hud.setButton('msaa', `MSAA: ${quality.msaa ? '4×' : 'OFF'}`);
  hud.setButton('dpr', `DPR: ${quality.dpr}`);
}

function onAction(action: Action): void {
  switch (action) {
    case 'bench':
      startBench(benchDuration);
      break;
    case 'bench60':
      startBench(60);
      break;
    case 'pixel':
      quality.pixelPass = !quality.pixelPass;
      applyQuality();
      break;
    case 'shadow':
      quality.shadow = quality.shadow === 4096 ? 2048 : quality.shadow === 2048 ? 0 : 4096;
      applyQuality();
      break;
    case 'res':
      quality.scale = quality.scale === 100 ? 85 : quality.scale === 85 ? 75 : quality.scale === 75 ? 50 : 100;
      applyQuality();
      break;
    case 'msaa':
      quality.msaa = quality.msaa === 0 ? 4 : 0;
      applyQuality();
      break;
    case 'dpr':
      quality.dpr = quality.dpr === 2 ? 3.5 : quality.dpr === 3.5 ? 3 : quality.dpr === 3 ? 1.5 : 2;
      applyQuality();
      break;
    case 'copy':
      copyReport();
      break;
  }
}

function startBench(duration: number): void {
  if (!world) return;
  bench = { start: performance.now(), duration, frames: [], active: true };
  walking = false;
  if (controls) controls.enabled = false;
  hud.setBench(`BENCH ${duration}s…`);
  hud.setBenchResult('');
  hud.hideHint();
  world.wolf.setClip('Walk');
  last = performance.now();
}

function finishBench(): void {
  if (!bench || !world) return;
  const raw = bench.frames.slice();
  const times = raw.map((f) => f.ms).filter((v) => Number.isFinite(v) && v > 0).sort((a, b) => a - b);
  const mean = times.length ? times.reduce((a, b) => a + b, 0) / times.length : 0;
  const p95 = times.length ? times[Math.min(times.length - 1, Math.floor(times.length * 0.95))] : 0;
  const windows: { from_s: number; to_s: number; avg_fps: number }[] = [];
  for (let from = 0; from < bench.duration; from += 5) {
    const to = Math.min(bench.duration, from + 5);
    const slice = raw.filter((f) => f.t >= from && f.t < to);
    if (slice.length) {
      const m = slice.reduce((a, f) => a + f.ms, 0) / slice.length;
      windows.push({ from_s: from, to_s: to, avg_fps: 1000 / m });
    }
  }
  const first = windows.length ? windows[0].avg_fps : 0;
  const last = windows.length ? windows[windows.length - 1].avg_fps : 0;
  const drift = first ? ((last - first) / first) * 100 : 0;
  const result = {
    duration_s: bench.duration,
    frames: times.length,
    avg_fps: mean ? 1000 / mean : 0,
    min_fps: times.length ? 1000 / times[times.length - 1] : 0,
    one_percent_low_fps: p95 ? 1000 / p95 : 0,
    p95_ms: p95,
    mean_ms: mean,
    drift_pct: drift,
    windows,
    settings: { ...quality },
    size: pipeline.getSize(),
    stats: pipeline.getStats(),
    gpu,
    boot_ms: bootMs,
  };
  lastBench = result;
  bench = null;
  if (controls) controls.enabled = true;
  hud.setBench('BENCHMARK 10s');
  walking = false;
  world.wolf.setClip('Idle');
  rig.focusOn(world.start[0], 0.55, world.start[1]);
  world.setWolfAt(world.start[0], world.start[1]);
  const driftText = windows.length > 1 ? ` · drift ${drift.toFixed(1)}%` : '';
  hud.setBenchResult(`${result.avg_fps.toFixed(1)} fps méd · ${result.min_fps.toFixed(1)} mín · ${result.one_percent_low_fps.toFixed(1)} 1%${driftText}\n${result.stats.calls} calls · ${result.stats.triangles.toLocaleString('pt-BR')} tris · ${result.size.w}×${result.size.h}`);
  hud.setReport(JSON.stringify(result, null, 2));
  console.log('SPIKE_BENCH ' + JSON.stringify(result));
}

function reportObject(): Record<string, unknown> {
  return {
    app: 'galapago-spike-web',
    when: new Date().toISOString(),
    ua: navigator.userAgent,
    gpu,
    screen: { w: screen.width, h: screen.height, dpr: window.devicePixelRatio },
    viewport: { w: innerWidth, h: innerHeight },
    settings: { ...quality },
    size: pipeline.getSize(),
    stats: { fps, ms, ...pipeline.getStats() },
    memory: (performance as any).memory
      ? {
          used_mb: (performance as any).memory.usedJSHeapSize / 1048576,
          total_mb: (performance as any).memory.totalJSHeapSize / 1048576,
        }
      : null,
    renderer_memory: pipeline.renderer.info.memory,
    boot_ms: bootMs,
    bench: lastBench,
  };
}

function fallbackCopy(text: string): boolean {
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.left = '-9999px';
    ta.style.top = '0';
    document.body.appendChild(ta);
    ta.select();
    ta.setSelectionRange(0, text.length);
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch {
    return false;
  }
}

async function copyReport(): Promise<void> {
  const text = JSON.stringify(reportObject(), null, 2);
  hud.setReport(text);
  let ok = false;
  try {
    await navigator.clipboard.writeText(text);
    ok = true;
  } catch {
    ok = fallbackCopy(text);
  }
  hud.setButton('copy', ok ? 'COPIADO' : 'SELECIONE O TEXTO');
  setTimeout(() => hud.setButton('copy', 'COPIAR RELATÓRIO'), 1600);
  console.log('SPIKE_REPORT ' + text);
}

function updateShadow(): void {
  if (!world) return;
  world.updateSun(rig.focus);
}

function resize(): void {
  rig.setViewport(innerWidth, innerHeight);
  pipeline.resize(innerWidth, innerHeight);
}

function loop(now: number): void {
  requestAnimationFrame(loop);
  const dt = Math.min(0.1, Math.max(0.0001, (now - last) / 1000));
  last = now;
  time += dt;

  if (!world) {
    pipeline.render(scene, rig.camera);
    return;
  }

  if (bench) {
    const elapsed = (now - bench.start) / 1000;
    const u = (elapsed % 10) / 10;
    const z = -30 + u * 44;
    const x = trilhaX(z);
    rig.focusOn(x, 0.5, z);
    rig.yaw = -0.35 + Math.sin(u * Math.PI * 2) * 0.9;
    rig.updatePosition();
    world.setWolfAt(x, z);
    world.wolf.root.rotation.y = Math.PI + Math.sin(u * Math.PI * 4) * 0.4;
    if (elapsed > 0.8 && dt < 0.2) bench.frames.push({ t: elapsed, ms: dt * 1000 });
    if (elapsed >= bench.duration) finishBench();
  }

  if (!bench && walking && world) {
    const target = walkPoints[walkIndex];
    const p = world.wolf.root.position;
    const dx = target.x - p.x;
    const dz = target.z - p.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 0.08) {
      walkIndex += 1;
      if (walkIndex >= walkPoints.length) {
        walking = false;
        world.wolf.setClip('Idle');
      }
    } else {
      const step = Math.min(2.6 * dt, dist);
      p.x += (dx / dist) * step;
      p.z += (dz / dist) * step;
      world.wolf.root.rotation.y = Math.PI + Math.atan2(-dx, -dz);
      world.wolf.setClip('Walk');
      rig.focus.lerp(new THREE.Vector3(p.x, 0.55, p.z), 1 - Math.exp(-6 * dt));
      rig.updatePosition();
    }
  }

  world.wind.time.value = time;
  world.waterUniforms.uTime.value = time;
  world.wolf.mixer.update(dt);
  updateShadow();
  rig.updatePosition();
  pipeline.render(scene, rig.camera);

  frames += 1;
  acc += dt;
  if (acc >= 0.25) {
    fps = frames / acc;
    ms = 1000 / Math.max(0.0001, fps);
    frames = 0;
    acc = 0;
    const size = pipeline.getSize();
    const stats = pipeline.getStats();
    hud.setStats({
      fps,
      ms,
      calls: stats.calls,
      triangles: stats.triangles,
      width: size.w,
      height: size.h,
      cssW: size.cssW,
      cssH: size.cssH,
      dpr: size.dpr,
      gpu,
    });
  }
}

async function boot(): Promise<void> {
  const t0 = performance.now();
  fromUrl();
  resize();
  window.addEventListener('resize', resize);
  window.addEventListener('orientationchange', () => setTimeout(resize, 120));

  try {
    if (new URLSearchParams(location.search).get('empty') === '1') {
      hud.hideLoading();
      requestAnimationFrame(loop);
      return;
    }
    cena = await loadCena();
    world = await buildWorld(scene, cena);
    rig.focusOn(world.start[0], 0.55, world.start[1]);
    world.setWolfAt(world.start[0], world.start[1]);

    controls = new Controls({
      canvas,
      bar,
      rig,
      onPath: (points) => {
        world?.path.update(points);
        if (bench || points.length < 2) return;
        const wasWalking = walking;
        walkPoints = points.slice();
        if (!wasWalking) {
          walkIndex = 0;
          walking = true;
        }
        if (walkIndex >= walkPoints.length) walkIndex = Math.max(0, walkPoints.length - 2);
      },
      onFirstPointer: () => hud.hideHint(),
    });

    const gl = pipeline.renderer.getContext();
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    gpu = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : 'GPU não exposta';
    applyQuality();
    bootMs = performance.now() - t0;
    hud.hideLoading();
    console.log('SPIKE_READY', { gpu, world: cena.meta, wolfClips: world.wolf.clips });
    requestAnimationFrame(loop);

    if (autoBench) {
      setTimeout(() => startBench(benchDuration), 600);
    }
  } catch (err) {
    console.error(err);
    hud.showError(`Falha no spike:\n${err instanceof Error ? err.message : String(err)}`);
  }
}

declare global {
  interface Window {
    __spike?: {
      rig: CameraRig;
      pipeline: Pipeline;
      world: World | null;
      startBench: (duration: number) => void;
      quality: typeof quality;
      applyQuality: () => void;
    };
  }
}

window.__spike = {
  rig,
  pipeline,
  get world() {
    return world;
  },
  startBench,
  quality,
  applyQuality,
};

boot();
