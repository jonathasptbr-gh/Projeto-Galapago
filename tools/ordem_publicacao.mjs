// O run do CI pode publicar este commit? Runs paralelos terminam fora de
// ordem: não pode se já foi ao ar um commit que descende dele. Roda no job
// `publicar` (web.yml), dentro da fila `pages`, e escreve `publicar=sim|nao`
// em GITHUB_OUTPUT.
//
// A lista de deploys da API é a fonte: o version.json do site passa pelo CDN,
// que atrasa minutos. O run que não publica também deixa um deploy "success"
// com o seu SHA; não atrapalha, porque ele só pula se um descendente já foi.
// API que não responde derruba o job: vermelho se vê e se repete, e publicar
// no escuro pode voltar o site a uma versão anterior.
import { appendFileSync } from 'node:fs';

const { GITHUB_API_URL: API = 'https://api.github.com', GITHUB_REPOSITORY: REPO, GITHUB_SHA: SHA, GH_TOKEN, GITHUB_OUTPUT } = process.env;
const ESPERA_MS = Number(process.env.ORDEM_ESPERA_MS ?? 3000);
/** Quantos deploys para trás se olham: bem mais que os runs que cabem em voo. */
const DEPLOYS = 30;

/** A resposta em JSON, ou `null` se não existe (404); insiste três vezes no resto. */
async function api(caminho) {
  for (let i = 1; ; i++) {
    try {
      const r = await fetch(`${API}/repos/${REPO}/${caminho}`, {
        headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'ordem-publicacao', ...(GH_TOKEN ? { Authorization: `Bearer ${GH_TOKEN}` } : {}) },
      });
      if (r.status === 404) return null;
      if (!r.ok) throw new Error(`HTTP ${r.status} em ${caminho}`);
      return await r.json();
    } catch (erro) {
      if (i >= 3) throw erro;
      await new Promise((ok) => setTimeout(ok, ESPERA_MS));
    }
  }
}

async function maisNovoNoAr() {
  const deploys = await api(`deployments?environment=github-pages&per_page=${DEPLOYS}`);
  if (!deploys) throw new Error('a lista de deploys não existe');
  const vistos = new Map();
  for (const d of deploys) {
    if (d.sha === SHA) continue;
    // Commit que saiu do histórico responde 404: não descende deste.
    if (!vistos.has(d.sha)) vistos.set(d.sha, (await api(`compare/${SHA}...${d.sha}?per_page=1`))?.status === 'ahead');
    if (!vistos.get(d.sha)) continue;
    const estados = await api(`deployments/${d.id}/statuses?per_page=100`);
    if (estados?.some((e) => e.state === 'success')) return d.sha;
  }
  return null;
}

if (!REPO || !SHA) throw new Error('faltam GITHUB_REPOSITORY e GITHUB_SHA');
const novo = await maisNovoNoAr();
if (novo) console.log(`::notice::${novo}, mais novo que ${SHA}, já foi ao ar; não publico`);
else console.log(`nenhum commit mais novo que ${SHA} foi ao ar; publico`);
if (GITHUB_OUTPUT) appendFileSync(GITHUB_OUTPUT, `publicar=${novo ? 'nao' : 'sim'}\n`);
