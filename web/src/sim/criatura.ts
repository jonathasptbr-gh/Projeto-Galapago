import { Rng } from './rng';
import {
  type Bond,
  type Interpretation,
  type Mood,
  type Personality,
  type Signal,
  bondAfter,
  decayMood,
  interpret,
  moodAfterSignal,
  signalKey,
} from './comunicacao';
import { dryPoint, startPoint } from './world';

export type CreatureMode = 'idle' | 'follow' | 'flee' | 'approach' | 'jump' | 'calm' | 'hesitate';

export interface CreatureState {
  x: number;
  z: number;
  targetX: number;
  targetZ: number;
  mode: CreatureMode;
  delay: number;
  vertical: number;
  jumpT: number;
  fleeT: number;
  speed: number;
  mood: Mood;
  bond: Bond;
  personality: Personality;
  lastSignal: string;
  repeat: number;
  lastInterpretation: Interpretation | null;
  arrived: number;
}

export interface PlayerPoint {
  x: number;
  z: number;
}

export class Criatura {
  readonly state: CreatureState;
  private readonly rng: Rng;

  constructor(seed = 7) {
    this.rng = new Rng(seed);
    const p = startPoint(seed);
    this.state = {
      x: p.x,
      z: p.z,
      targetX: p.x,
      targetZ: p.z,
      mode: 'idle',
      delay: 0,
      vertical: 0,
      jumpT: 0,
      fleeT: 0,
      speed: 1.6,
      mood: { fear: 0.32, curiosity: 0.55, stress: 0.08 },
      bond: { affinity: 30, trust: 0.2 },
      personality: {
        boldness: this.rng.range(0.2, 0.9),
        patience: this.rng.range(0.2, 0.9),
        stubbornness: this.rng.range(0.1, 0.9),
      },
      lastSignal: '',
      repeat: 0,
      lastInterpretation: null,
      arrived: 0,
    };
  }

  receive(signal: Signal, player: PlayerPoint): Interpretation {
    const key = signalKey(signal);
    this.state.repeat = key === this.state.lastSignal ? this.state.repeat + 1 : 1;
    this.state.lastSignal = key;

    const band = this.state.bond.affinity < 35 ? 'low' : this.state.bond.affinity < 70 ? 'medium' : 'high';
    const it = interpret(signal, this.state.mood, this.state.personality, this.state.bond, this.state.repeat, this.rng);
    this.state.mood = moodAfterSignal(signal, this.state.mood, band);
    this.state.lastInterpretation = it;
    this.state.delay = it.delay;

    if (it.action === 'flee') {
      const dx = signal.kind === 'light' ? this.state.x - signal.x : this.state.x - player.x;
      const dz = signal.kind === 'light' ? this.state.z - signal.z : this.state.z - player.z;
      const len = Math.hypot(dx, dz) || 1;
      const flee = dryPoint(this.state.x + (dx / len) * 5, this.state.z + (dz / len) * 5);
      this.state.targetX = flee.x;
      this.state.targetZ = flee.z;
      this.state.mode = 'flee';
      this.state.speed = 2.8;
      this.state.fleeT = 0;
      this.state.bond = bondAfter(this.state.bond, it, false);
    } else if (it.action === 'ignore') {
      this.state.mode = 'idle';
      this.state.bond = bondAfter(this.state.bond, it, false);
    } else if (it.action === 'hesitate') {
      this.state.mode = 'hesitate';
    } else if (it.action === 'follow') {
      if (signal.kind === 'light') {
        const p = dryPoint(signal.x, signal.z);
        this.state.targetX = p.x;
        this.state.targetZ = p.z;
      }
      this.state.mode = 'follow';
      this.state.speed = 1.7;
    } else if (it.action === 'approach') {
      const p = dryPoint(player.x, player.z);
      this.state.targetX = p.x;
      this.state.targetZ = p.z;
      this.state.mode = 'approach';
      this.state.speed = 1.3;
    } else if (it.action === 'jump') {
      this.state.mode = 'jump';
      this.state.jumpT = 0;
      this.state.bond = bondAfter(this.state.bond, it, false);
    } else {
      this.state.mode = 'calm';
      this.state.bond = bondAfter(this.state.bond, it, false);
    }
    return it;
  }

  update(dt: number): { arrived: boolean } {
    const s = this.state;
    s.mood = decayMood(s.mood, dt);

    if (s.mode === 'jump') {
      s.jumpT += dt;
      s.vertical = Math.sin((s.jumpT / 0.6) * Math.PI) * 0.55;
      if (s.jumpT >= 0.6) {
        s.mode = 'idle';
        s.vertical = 0;
      }
      return { arrived: false };
    }

    if (s.mode === 'calm' || s.mode === 'idle') {
      s.vertical = 0;
      return { arrived: false };
    }

    if (s.delay > 0) {
      s.delay = Math.max(0, s.delay - dt);
      return { arrived: false };
    }

    if (s.mode === 'hesitate') {
      s.mode = 'idle';
      return { arrived: false };
    }

    if (s.mode === 'flee') {
      s.fleeT += dt;
      if (s.fleeT > 1.2) {
        s.mode = 'idle';
        return { arrived: false };
      }
    }

    const dx = s.targetX - s.x;
    const dz = s.targetZ - s.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 0.32) {
      s.mode = 'idle';
      if (s.lastInterpretation) {
        s.bond = bondAfter(s.bond, s.lastInterpretation, true);
        s.arrived += 1;
      }
      return { arrived: true };
    }

    const step = Math.min(s.speed * dt, dist);
    s.x += (dx / dist) * step;
    s.z += (dz / dist) * step;
    return { arrived: false };
  }

  get x(): number {
    return this.state.x;
  }

  get z(): number {
    return this.state.z;
  }
}
