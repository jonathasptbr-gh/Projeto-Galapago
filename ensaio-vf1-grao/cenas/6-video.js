// Vídeo: parada, andando e girando. Quadros soltos em $GALAPAGO_QUADROS, 30 por segundo; o ffmpeg junta depois.
const D = process.env.GALAPAGO_QUADROS ?? '/tmp/quadros', perto = /* PERTO */ true, N = 165;
await h.efeitos(); await h.cena({ x: -142, z: 186, yaw: 4.712, rumo: undefined, mes: 1, dia: 14, hora: 10, foco: [0.5, -2], alt: 18.75, pitch: -60 * Math.PI / 180 }); await h.anda(1);
await p.evaluate(() => { const v = VF1; v.matoSeco(true); v.fogo.luz = 1; v.incendio([[-147, 180], [-147, 181], [-146, 182], [-146, 183], [-146, 184], [-146, 185], [-145, 186]], 3); v.ligar(); v.ligarLuz(); });
await h.anda(2.4); const alt = perto ? 8.5 : 18.75, f0 = perto ? [1, -4] : [0.5, -2]; await h.perto(alt, f0);
for (let k = 0; k < N; k++) {
  const a = Math.min(1, Math.max(0, (k - 45) / 60)), g = Math.min(1, Math.max(0, (k - 105) / 60)), s = (t) => t * t * (3 - 2 * t);
  await h.js(([x, z, yaw]) => { window.__c.foco = [x, z]; window.__c.yaw = yaw; }, [f0[0] + 1 * s(a), f0[1] + (perto ? 3 : 4) * s(a), 4.712 + 0.9 * s(g)]);
  await h.anda(1 / 30, 1 / 30); await h.foto(`${D}/q${String(k).padStart(3, '0')}.jpg`);
}
return h.erros;
