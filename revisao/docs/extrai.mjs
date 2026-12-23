#!/usr/bin/env node
// Uso: ALVO=<cópia> node extrai.mjs — confere nomes em crase, links, chaves, parâmetros e botões dos .md contra o código.
import fs from 'node:fs'; import path from 'node:path'; import { execFileSync } from 'node:child_process';
const A = process.env.ALVO; const ls = execFileSync('git', ['ls-files'], { cwd: A, encoding: 'utf8' }).trim().split('\n');
const le = f => fs.readFileSync(path.join(A, f), 'utf8');
const md = ls.filter(f => f.endsWith('.md'));
const cod = ls.filter(f => /\.(ts|mjs|js|json|sh|yml|html|css|c|py|txt)$/.test(f) && !/public\/data|pnpm-lock/.test(f));
const semComent = t => t.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:"'`])\/\/[^\n]*/g, '$1 ');
// jogo = src+dados+html+build+tools sem comentário; teste à parte
const jogo = cod.filter(f => !/^web\/(tests|e2e|bench)\//.test(f)).map(f => /\.(ts|mjs|js)$/.test(f) ? semComent(le(f)) : le(f)).join('\n');
const tudo = cod.map(le).join('\n');
const pal = t => new Set(t.split(/[^\w$À-ÿ-]+/).flatMap(p => [p, ...p.split('-')])); const pj = pal(jogo), pt = pal(tudo);
const caminhos = new Set(ls);
const slug = t => t.toLowerCase().replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/<[^>]*>/g, '').replace(/[^\p{L}\p{N}\p{M}_\s-]/gu, '').replace(/\s/g, '-');
const anc = new Map(md.map(f => [f, new Set([...le(f).matchAll(/^#{1,6} +(.+?) *$/gm)].map(m => slug(m[1])))]));
const out = (tipo, f, l, x) => console.log(`${tipo}\t${f}:${l}\t${x}`);
const tela = ' ' + (le('web/index.html') + '\n' + cod.filter(f => f.startsWith('web/src/')).map(f => semComent(le(f))).join('\n')).replace(/&amp;/g, '&').replace(/\s+/g, ' ');
for (const f of md) {
  let bloco = false;
  le(f).split('\n').forEach((linha, i) => {
    const l = i + 1; if (/^\s*```/.test(linha)) { bloco = !bloco; return; }
    for (const m of linha.matchAll(/\]\(([^)\s]+)\)/g)) {
      if (/^https?:/.test(m[1])) { out('URL', f, l, m[1]); continue; }
      const [a, h] = m[1].split('#'); const alvo = a ? path.posix.normalize(path.posix.join(path.posix.dirname(f), decodeURIComponent(a))).replace(/\/$/, '') : f;
      if (!caminhos.has(alvo) && !fs.existsSync(path.join(A, alvo))) out('LINK', f, l, m[1]); else if (h && anc.has(alvo) && !anc.get(alvo).has(decodeURIComponent(h))) out('ANCORA', f, l, m[1]);
    }
    if (bloco) return;
    for (const m of linha.matchAll(/`([^`]+)`/g)) {
      const t = m[1];
      if (/\.(ts|mjs|json|sh|glb|bin|jpg|png|md|c|py|yml|html|test)$/.test(t) && !/[*<{ ]/.test(t)) { if (![...caminhos].some(c => c === t || c.endsWith('/' + t))) out('ARQ', f, l, t); continue; }
      for (const p of t.split(/[^\w$À-ÿ-]+/).filter(p => p.length > 2 && !/^\d/.test(p))) {
        if (!pt.has(p) && !p.split('-').every(q => pt.has(q))) out('NOME', f, l, `${p}   <- ${t}`);
        else if (!pj.has(p) && !p.split('-').every(q => pj.has(q))) out('SO_TESTE', f, l, `${p}   <- ${t}`);
      }
      for (const k of t.matchAll(/[?&](\w+)=/g)) if (!new RegExp(`['"\`]${k[1]}['"\`]`).test(jogo) && !new RegExp(`[?&]${k[1]}=`).test(jogo)) out('PARAM', f, l, k[1]);
    }
    for (const m of linha.replace(/`[^`]*`/g, '').matchAll(/[A-ZÀ-Ý][A-ZÀ-Ý0-9'’/-]+(?:[ :,]+(?:[A-ZÀ-Ý0-9][A-ZÀ-Ý0-9'’/%-]*|[AEO]))*/g)) {
      const n = m[0].replace(/[ :,]+$/, ''); if (n.length < 5 || /^[A-Z]+\d+[a-z]?$/.test(n)) continue;
      if (!tela.includes(n)) out('BOTAO', f, l, n);
    }
  });
}
