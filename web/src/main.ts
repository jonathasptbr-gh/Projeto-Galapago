import * as THREE from 'three';
import { OrbitCamera } from './render/camera';
import { OrbitInput } from './render/input';
import { buildWorld } from './render/world';
import { buildSlime } from './render/slime';
import { buildDrone } from './render/drone';
import { buildLaser } from './render/laser';
import { Hud, type SoundTone } from './render/hud';
import { Criatura } from './sim/criatura';
import { dryPoint, heightAt } from './sim/world';
import type { Signal } from './sim/comunicacao';

const FIXED = 1 / 60;

class AudioBox {
  private ctx: AudioContext | null = null;
  muted = false;

  ensure(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      return;
    }
    const Ctor =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    this.ctx = new Ctor();
  }

  play(tone: SoundTone): void {
    if (this.muted) return;
    this.ensure();
    const ctx = this.ctx;
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    gain.gain.setValueAtTime(0.0001, now);

    if (tone === 'chirp') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(760, now);
      osc.frequency.exponentialRampToValueAtTime(1320, now + 0.1);
      gain.gain.exponentialRampToValueAtTime(0.1, now + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.14);
      osc.start(now);
      osc.stop(now + 0.16);
    } else if (tone === 'click') {
      osc.type = 'square';
      osc.frequency.setValueAtTime(250, now);
      osc.frequency.exponentialRampToValueAtTime(170, now + 0.05);
      gain.gain.exponentialRampToValueAtTime(0.055, now + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.07);
      osc.start(now);
      osc.stop(now + 0.08);
    } else {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(190, now);
      osc.frequency.exponentialRampToValueAtTime(128, now + 0.45);
      gain.gain.exponentialRampToValueAtTime(0.07, now + 0.05);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.6);
      osc.start(now);
      osc.stop(now + 0.62);
    }
  }
}

function start(): void {
  const canvas = document.getElementById('game') as HTMLCanvasElement;
  const bar = document.getElementById('bar') as HTMLElement;
  const audio = new AudioBox();
  let scanner = false;

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping;

  const scene = new THREE.Scene();
  const camera = new OrbitCamera();
  const world = buildWorld(scene);
  const slime = buildSlime(scene);
  const drone = buildDrone(scene);
  const laser = buildLaser(scene);
  const creature = new Criatura(20261129);
  const hud = new Hud({
    onSound: (tone) => sendSound(tone),
    onScanner: () => toggleScanner(),
    onMute: () => toggleMute(),
  });

  function resize(): void {
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
    renderer.setSize(window.innerWidth, window.innerHeight, false);
    camera.setViewport(window.innerWidth, window.innerHeight);
  }

  function playerPoint(): { x: number; z: number } {
    return { x: drone.position.x, z: drone.position.z };
  }

  function send(signal: Signal): void {
    const it = creature.receive(signal, playerPoint());
    hud.log(it.action, it.reason);
    hud.hideHint();
  }

  let lastLight = 0;
  function onLaser(point: THREE.Vector3 | null, phase: 'start' | 'move' | 'end'): void {
    if (!point) return;
    const dry = dryPoint(point.x, point.z);
    const y = heightAt(dry.x, dry.z) + 0.05;
    laser.setTarget(new THREE.Vector3(dry.x, y, dry.z));
    const now = performance.now() / 1000;
    if (phase === 'start' || now - lastLight > 0.45) {
      lastLight = now;
      send({ kind: 'light', x: dry.x, z: dry.z });
    }
  }

  function sendSound(tone: SoundTone): void {
    audio.ensure();
    audio.play(tone);
    send({ kind: 'sound', tone });
  }

  function toggleMute(): void {
    audio.muted = !audio.muted;
    hud.setMuted(audio.muted);
  }

  function toggleScanner(): void {
    scanner = !scanner;
    camera.setDistance(scanner ? 7.2 : 19);
    camera.pitch = scanner ? -22 * (Math.PI / 180) : -38 * (Math.PI / 180);
    camera.update();
    hud.setScanner(scanner);
  }

  const input = new OrbitInput(canvas, bar, camera, {
    onLaser,
    onFirstPointer: () => {
      audio.ensure();
      hud.hideHint();
    },
  });

  resize();
  window.addEventListener('resize', resize);
  window.addEventListener('orientationchange', () => setTimeout(resize, 120));

  const startGround = heightAt(creature.x, creature.z);
  camera.focusOn(creature.x, startGround + 0.65, creature.z);
  slime.update(creature.state, startGround, 0);

  const p = creature.state.personality;
  const bold = p.boldness > 0.62 ? 'curiosa' : p.boldness < 0.35 ? 'medrosa' : 'equilibrada';
  const stubborn = p.stubbornness > 0.65 ? ' e teimosa' : '';
  hud.setPersonality(bold + stubborn);
  hud.setAffinity(creature.state.bond.affinity);
  hud.setMood(creature.state.mood.fear, creature.state.mood.curiosity, creature.state.mood.stress);
  hud.hideLoading();

  let last = performance.now();
  let acc = 0;
  let fpsAcc = 0;
  let fpsFrames = 0;
  let fps = 0;

  function loop(now: number): void {
    requestAnimationFrame(loop);
    const dt = Math.min(0.1, Math.max(0.0001, (now - last) / 1000));
    last = now;
    acc += dt;

    let arrived = false;
    while (acc >= FIXED) {
      arrived = creature.update(FIXED).arrived || arrived;
      acc -= FIXED;
    }
    if (arrived) hud.note('chegou ao laser · vínculo subiu');

    const ground = heightAt(creature.x, creature.z);
    const slimePos = new THREE.Vector3(creature.x, ground + 0.55 + creature.state.vertical, creature.z);
    slime.update(creature.state, ground, now / 1000);
    camera.follow(creature.x, ground + 0.65, creature.z, dt);
    drone.update(slimePos, camera.yaw, now / 1000);
    laser.update(drone.position, now / 1000);

    renderer.render(scene, camera.camera);

    fpsAcc += dt;
    fpsFrames += 1;
    if (fpsAcc >= 0.5) {
      fps = fpsFrames / fpsAcc;
      fpsAcc = 0;
      fpsFrames = 0;
      hud.setFps(fps);
      hud.setAffinity(creature.state.bond.affinity);
      hud.setMood(creature.state.mood.fear, creature.state.mood.curiosity, creature.state.mood.stress);
    }
  }

  input.enabled = true;
  requestAnimationFrame(loop);
  console.log('GALAPAGO_READY', { trees: world.trees, affinity: creature.state.bond.affinity, personality: creature.state.personality });
}

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(() => undefined);
  });
}

try {
  start();
} catch (err) {
  const el = document.getElementById('loading');
  if (el) {
    el.classList.remove('off');
    el.classList.add('err');
    el.textContent = `ERRO NO JOGO\n${err instanceof Error ? err.message : String(err)}`;
  }
  console.error(err);
}
