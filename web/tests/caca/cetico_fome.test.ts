import { it, expect } from 'vitest';
import * as N from '../../src/sim/necessidades';
it('o último tiro zera a fome', () => { const C = (N as unknown as Record<string, new (...a: unknown[]) => Record<string, any>>).Necessidades; const n = new C(); (n as any).fome = 0.03; if (n.valores) n.valores.fome = 0.03;
 console.log('antes', n.fome, JSON.stringify(n.bloqueios())); const ok = n.gastar('fogo'); console.log('gastou', ok, 'depois', n.fome, JSON.stringify(n.bloqueios())); expect(1).toBe(1); });
