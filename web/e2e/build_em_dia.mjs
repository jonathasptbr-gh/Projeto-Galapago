import { fileURLToPath } from 'node:url';
import { conferirBuild } from '../build/impressao.ts';

/** Antes do primeiro teste (`globalSetup`): os e2e só valem sobre o build do código de agora. */
export default () => {
  const { erro, aviso } = conferirBuild(fileURLToPath(new URL('..', import.meta.url)));
  if (erro) throw new Error(erro);
  if (aviso) console.warn(`AVISO: ${aviso}`);
};
