// Vídeo: quadros soltos em $GALAPAGO_QUADROS (ou /tmp/quadros), a 15 por segundo; o ffmpeg junta depois.
const D = process.env.GALAPAGO_QUADROS ?? '/tmp/quadros';
await h.efeitos(); await h.cena({ x: -142, z: 186, yaw: 4.712, rumo: undefined, mes: 1, dia: 14, hora: 10, foco: [0.5, -2], alt: 18.75, pitch: -60 * Math.PI / 180 }); await h.anda(1);
await p.evaluate(() => { const v = VF1; v.matoSeco(true); v.incendio([[-147, 180], [-147, 181], [-146, 182], [-146, 183], [-146, 184], [-146, 185], [-145, 186]], 3); v.ligar('faixas'); });
await h.anda(2.6); await h.perto(8.5, [1.5, -4]);
for (let k = 0; k < 60; k++) { await h.anda(1 / 15, 1 / 30); await h.foto(`${D}/q${String(k).padStart(3, '0')}.jpg`); }
return 'ok';
