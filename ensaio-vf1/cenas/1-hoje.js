const I = 'ensaio-vf1/imagens/', o = {}; await h.efeitos(); await h.cena({ x: -142, z: 186, yaw: 4.712, rumo: undefined, mes: 1, dia: 14, hora: 10, foco: [0.5, -2], alt: 18.75, pitch: -60 * Math.PI / 180 }); await h.anda(1);
await p.evaluate(() => document.getElementById('testeRajada').click());
// Espera a névoa cheia: os fios nascem e somem, e um quadro qualquer pode ter um só.
await h.anda(1.6); for (let k = 0; k < 14; k++) { await h.anda(0.3); o.hoje = await h.conta(); if (o.hoje.tri >= 330) break; }
await h.foto(I + '1-hoje.jpg');
return o;
