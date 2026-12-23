import fs from 'fs';
import path from 'path';

/**
 * Le layout racine fournit déjà <main id="main-content">.
 * Une page ou un composant qui ajoute son propre <main> crée deux zones
 * principales imbriquées : les lecteurs d'écran l'annoncent deux fois.
 */
const ROOT = path.resolve(__dirname, '..');
const ALLOWED = new Set([path.join('app', 'layout.tsx')]);

function stripComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
}

function walk(dir: string, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (['node_modules', '.next', '__tests__'].includes(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (/\.tsx$/.test(entry.name) && !/\.(test|stories)\.tsx$/.test(entry.name)) out.push(full);
  }
  return out;
}

describe('un seul <main> par page', () => {
  it("aucune page ni composant n'ajoute de <main> sous le layout racine", () => {
    const offenders = ['app', 'components']
      .flatMap((d) => walk(path.join(ROOT, d)))
      .filter((file) => !ALLOWED.has(path.relative(ROOT, file)))
      .filter((file) => /<main[\s>]/.test(stripComments(fs.readFileSync(file, 'utf8'))))
      .map((file) => path.relative(ROOT, file));
    expect(offenders).toEqual([]);
  });
});
