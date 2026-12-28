// Manda um roteiro à sessão: node ensaio-ae2/fotos.mjs PORTA roteiro.js
import { readFileSync } from 'node:fs';
const [porta, arq] = process.argv.slice(2);
console.log(await (await fetch(`http://127.0.0.1:${porta}/`, { method: 'POST', body: readFileSync(arq, 'utf8') })).text());
