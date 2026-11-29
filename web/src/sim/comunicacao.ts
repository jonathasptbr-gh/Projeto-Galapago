import { Rng, clamp, clamp01 } from './rng';

export type SoundTone = 'chirp' | 'click' | 'calm';

export type Signal =
  | { kind: 'light'; x: number; z: number }
  | { kind: 'sound'; tone: SoundTone };

export type Mood = {
  fear: number;
  curiosity: number;
  stress: number;
};

export type Personality = {
  boldness: number;
  patience: number;
  stubbornness: number;
};

export type Bond = {
  affinity: number;
  trust: number;
};

export type Action = 'follow' | 'hesitate' | 'ignore' | 'flee' | 'approach' | 'jump' | 'calm';

export type Interpretation = {
  action: Action;
  delay: number;
  confidence: number;
  reason: string;
};

export function affinityBand(affinity: number): 'low' | 'medium' | 'high' {
  if (affinity < 35) return 'low';
  if (affinity < 70) return 'medium';
  return 'high';
}

export function signalKey(signal: Signal): string {
  return signal.kind === 'light' ? 'light' : `sound:${signal.tone}`;
}

/**
 * A criatura interpreta o sinal. Não é obediência: é tradução.
 * `repeat` é quantas vezes o MESMO sinal foi repetido em sequência.
 */
export function interpret(
  signal: Signal,
  mood: Mood,
  personality: Personality,
  bond: Bond,
  repeat: number,
  rng: Rng
): Interpretation {
  const band = affinityBand(bond.affinity);
  const stubborn = repeat >= 3 && rng.chance(personality.stubbornness * 0.55);

  if (stubborn && signal.kind !== 'sound') {
    return { action: 'hesitate', delay: 0.25, confidence: 0.2, reason: 'repetição' };
  }
  if (stubborn && signal.kind === 'sound' && signal.tone !== 'calm') {
    return { action: 'ignore', delay: 0.3, confidence: 0.15, reason: 'repetição' };
  }

  if (signal.kind === 'light') {
    if (band === 'low') {
      if (mood.fear > 0.55 || rng.chance(0.32)) {
        return { action: 'flee', delay: 0.05, confidence: 0.7, reason: 'medo' };
      }
      if (rng.chance(0.5)) {
        return { action: 'ignore', delay: 0.1, confidence: 0.35, reason: 'não entendeu' };
      }
      return { action: 'hesitate', delay: 0.4, confidence: 0.3, reason: 'incerta' };
    }
    if (band === 'medium') {
      if (mood.stress > 0.65 || rng.chance(0.12)) {
        return { action: 'hesitate', delay: 0.6, confidence: 0.45, reason: 'estresse' };
      }
      const delay = 0.35 + (1 - bond.affinity / 100) * 0.9 + (1 - personality.patience) * 0.25;
      return { action: 'follow', delay, confidence: 0.6, reason: 'condicionamento' };
    }
    return {
      action: 'follow',
      delay: 0.04 + (1 - personality.boldness) * 0.05,
      confidence: 0.95,
      reason: 'sincronia',
    };
  }

  const tone = signal.tone;
  if (tone === 'calm') {
    return { action: 'calm', delay: 0, confidence: band === 'high' ? 0.9 : 0.55, reason: 'calma' };
  }

  if (tone === 'chirp') {
    if (band === 'low') {
      if (mood.fear > 0.5 || personality.boldness < 0.35) {
        return { action: 'ignore', delay: 0.2, confidence: 0.3, reason: 'não confia' };
      }
      return { action: 'hesitate', delay: 0.35, confidence: 0.35, reason: 'curiosa e medrosa' };
    }
    if (band === 'medium') {
      if (mood.curiosity > 0.35) {
        return { action: 'approach', delay: 0.45, confidence: 0.6, reason: 'curiosidade' };
      }
      return { action: 'hesitate', delay: 0.5, confidence: 0.4, reason: 'indecisa' };
    }
    return { action: 'approach', delay: 0.08, confidence: 0.9, reason: 'confiança' };
  }

  // click
  if (band === 'low') {
    if (mood.fear > 0.7) {
      return { action: 'flee', delay: 0.05, confidence: 0.6, reason: 'susto' };
    }
    return { action: 'ignore', delay: 0.15, confidence: 0.3, reason: 'não entendeu o estalo' };
  }
  if (band === 'medium') {
    if (mood.fear < 0.45 && bond.affinity > 45) {
      return { action: 'jump', delay: 0.15, confidence: 0.6, reason: 'condicionamento' };
    }
    return { action: 'hesitate', delay: 0.4, confidence: 0.4, reason: 'estresse' };
  }
  return { action: 'jump', delay: 0.05, confidence: 0.92, reason: 'sincronia' };
}

export function moodAfterSignal(signal: Signal, mood: Mood, band: 'low' | 'medium' | 'high'): Mood {
  const next: Mood = { ...mood };
  if (signal.kind === 'light') {
    next.curiosity += 0.06;
    next.stress += 0.015;
    if (band === 'low') next.fear += 0.025;
  } else if (signal.tone === 'chirp') {
    next.curiosity += 0.1;
    next.fear -= 0.03;
    next.stress -= 0.01;
  } else if (signal.tone === 'click') {
    next.stress += 0.12;
    next.fear += 0.04;
    next.curiosity += 0.03;
  } else {
    next.fear -= 0.16;
    next.stress -= 0.12;
  }
  return {
    fear: clamp01(next.fear),
    curiosity: clamp01(next.curiosity),
    stress: clamp01(next.stress),
  };
}

export function decayMood(mood: Mood, dt: number): Mood {
  return {
    fear: clamp01(mood.fear - dt * 0.022),
    curiosity: clamp01(mood.curiosity - dt * 0.016),
    stress: clamp01(mood.stress - dt * 0.03),
  };
}

export function bondAfter(bond: Bond, interpretation: Interpretation, arrived: boolean): Bond {
  let affinity = bond.affinity;
  let trust = bond.trust;
  if ((interpretation.action === 'follow' || interpretation.action === 'approach') && arrived) {
    affinity += 1.2;
    trust += 0.05;
  } else if (interpretation.action === 'jump' || interpretation.action === 'calm') {
    affinity += 0.9;
    trust += 0.02;
  } else if (interpretation.action === 'flee' || interpretation.action === 'ignore') {
    affinity -= 0.25;
    trust -= 0.02;
  }
  return { affinity: clamp(affinity, 0, 100), trust: clamp01(trust) };
}
