import { describe, expect, it } from 'vitest';
import { bytesDoEnvio, ContadorGl } from '../src/contador_gl';

/**
 * CONTADOR DE ENVIOS À GPU (2026-12-15): bytes por assinatura do WebGL 1/2 e
 * invólucros que repassam exatamente os mesmos argumentos.
 */

describe('bytes de cada envio', () => {
  it('buffers: dado inteiro, srcOffset/comprimento em elementos e o tamanho que só reserva', () => {
    const f = new Float32Array(100);
    expect(bytesDoEnvio('bufferData', [0, f, 0])).toBe(400);
    expect(bytesDoEnvio('bufferData', [0, 1024, 0])).toBe(1024);
    expect(bytesDoEnvio('bufferData', [0, f, 0, 10, 20])).toBe(80);
    expect(bytesDoEnvio('bufferData', [0, f, 0, 10])).toBe(360);
    expect(bytesDoEnvio('bufferSubData', [0, 64, new Uint16Array(8)])).toBe(16);
    expect(bytesDoEnvio('bufferSubData', [0, 0, f, 0, 5])).toBe(20);
    expect(bytesDoEnvio('bufferData', [0, new ArrayBuffer(12), 0])).toBe(12);
  });

  it('texturas: pixels, reserva (null), PBO e fonte de imagem', () => {
    const px = new Uint8Array(16 * 16 * 4);
    expect(bytesDoEnvio('texImage2D', [0, 0, 0, 16, 16, 0, 0, 0, px])).toBe(1024);
    expect(bytesDoEnvio('texImage2D', [0, 0, 0, 16, 16, 0, 0, 0, null])).toBe(0);
    expect(bytesDoEnvio('texImage2D', [0, 0, 0, 16, 16, 0, 0, 0, 128])).toBe(0);
    const img = { width: 32, height: 8 };
    // WebGL 1 (6 argumentos) e WebGL 2 com fonte de imagem.
    expect(bytesDoEnvio('texImage2D', [0, 0, 0, 0, 0, img])).toBe(32 * 8 * 4);
    expect(bytesDoEnvio('texImage2D', [0, 0, 0, 32, 8, 0, 0, 0, img])).toBe(32 * 8 * 4);
    expect(bytesDoEnvio('texSubImage2D', [0, 0, 0, 0, 0, 0, { videoWidth: 10, videoHeight: 10, width: 0, height: 0 }])).toBe(400);
    expect(bytesDoEnvio('texSubImage2D', [0, 0, 0, 0, 4, 4, 0, 0, new Uint8Array(64)])).toBe(64);
    expect(bytesDoEnvio('texImage3D', [0, 0, 0, 4, 4, 4, 0, 0, 0, new Float32Array(64)])).toBe(256);
    expect(bytesDoEnvio('texSubImage3D', [0, 0, 0, 0, 0, 2, 2, 2, 0, 0, new Uint8Array(32)])).toBe(32);
  });

  it('comprimidas: dado, comprimento e o tamanho do PBO', () => {
    expect(bytesDoEnvio('compressedTexImage2D', [0, 0, 0, 8, 8, 0, new Uint8Array(32)])).toBe(32);
    expect(bytesDoEnvio('compressedTexImage2D', [0, 0, 0, 8, 8, 0, 500, 0])).toBe(500);
    expect(bytesDoEnvio('compressedTexSubImage2D', [0, 0, 0, 0, 8, 8, 0, new Uint8Array(40), 0, 10])).toBe(10);
    expect(bytesDoEnvio('compressedTexImage3D', [0, 0, 0, 8, 8, 2, 0, new Uint8Array(64)])).toBe(64);
    expect(bytesDoEnvio('compressedTexSubImage3D', [0, 0, 0, 0, 0, 8, 8, 2, 0, new Uint8Array(48)])).toBe(48);
  });
});

describe('invólucros no contexto', () => {
  function contextoFalso(): Record<string, unknown> & { chamadas: Array<{ nome: string; n: number; args: unknown[] }> } {
    const chamadas: Array<{ nome: string; n: number; args: unknown[] }> = [];
    const gl: Record<string, unknown> & { chamadas: typeof chamadas } = { chamadas };
    for (const nome of ['bufferData', 'texImage2D', 'createBuffer', 'createTexture', 'linkProgram']) {
      gl[nome] = function (this: unknown, ...args: unknown[]) {
        chamadas.push({ nome, n: args.length, args });
        expect(this).toBe(gl);
        return nome === 'createBuffer' ? { buffer: true } : undefined;
      };
    }
    return gl;
  }

  it('conta chamadas, bytes, criações e programas; repassa o mesmo número de argumentos', () => {
    const gl = contextoFalso();
    const c = ContadorGl.instalar(gl);
    const f = new Float32Array(10);
    (gl.bufferData as (...a: unknown[]) => void)(1, f, 2);
    (gl.texImage2D as (...a: unknown[]) => void)(0, 0, 0, 0, 0, { width: 2, height: 2 });
    expect((gl.createBuffer as () => unknown)()).toEqual({ buffer: true });
    (gl.createTexture as () => unknown)();
    (gl.linkProgram as (p: unknown) => void)('p');
    expect(c.envios).toBe(2);
    expect(c.bytes).toBe(40 + 16);
    expect(c.buffers).toBe(1);
    expect(c.texturas).toBe(1);
    expect(c.programas).toBe(1);
    expect(gl.chamadas.map((x) => x.n)).toEqual([3, 6, 0, 0, 1]);
    expect(gl.chamadas[0].args[1]).toBe(f);
    c.zerarQuadro();
    expect(c.envios).toBe(0);
    expect(c.totalEnvios).toBe(2);
    expect(c.totalProgramas).toBe(1);
  });

  it('desligado só repassa', () => {
    const gl = contextoFalso();
    const c = ContadorGl.instalar(gl);
    c.ativo = false;
    (gl.bufferData as (...a: unknown[]) => void)(1, 64, 2);
    expect(c.envios).toBe(0);
    expect(gl.chamadas.length).toBe(1);
  });
});
