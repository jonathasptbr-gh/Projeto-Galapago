import { jogo } from '../r2_fauna/apoio.mjs';
const j = await jogo({ semente: 3 }); for (let k = 0; k < 6; k++) { await j.passar(20000, 50); console.log(await j.ev(() => JSON.stringify(JSON.parse(__GALAPAGO__.registro()).perigo))); } await j.fechar(); process.exit(0);
