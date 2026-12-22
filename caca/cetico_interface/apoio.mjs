export const espera = (ms) => new Promise((r) => setTimeout(r, ms));
// toque real (CDP) no centro do elemento; diz quem estava sob o dedo
export async function tocar(j, sel, passarMs = 120) {
  const p = await j.ev((s) => { const e = document.querySelector(s); e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect(); const x = r.x + r.width / 2, y = r.y + r.height / 2; return { x, y, sob: document.elementFromPoint(x, y)?.closest('[id]')?.id }; }, sel);
  await j.toque('touchStart', [[p.x, p.y, 1]]); await espera(30); await j.toque('touchEnd', []); await espera(60);
  if (passarMs) await j.passar(passarMs);
  return p.sob;
}
export async function menu(j, grupo, ...ids) {
  const r = [await tocar(j, '#config'), await tocar(j, `#${grupo} > summary`)];
  for (const id of ids) r.push(await tocar(j, '#' + id));
  r.push(await tocar(j, '#configFechar'));
  return r.join('>');
}
