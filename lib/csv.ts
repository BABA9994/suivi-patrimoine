/** Lecture CSV simple (RFC 4180 : guillemets, virgules et retours à la ligne dans les champs). Séparateur détecté (, ou ;). */
export function lireCsv(texte: string, separateur?: string): Record<string, string>[] {
  texte = texte.replace(/^﻿/, '');
  const sep = separateur ?? ((texte.split('\n')[0].match(/;/g)?.length ?? 0) > (texte.split('\n')[0].match(/,/g)?.length ?? 0) ? ';' : ',');
  const lignes: string[][] = [];
  let champ = '', ligne: string[] = [], guillemets = false;
  for (let i = 0; i < texte.length; i++) {
    const c = texte[i];
    if (guillemets) {
      if (c === '"') { if (texte[i + 1] === '"') { champ += '"'; i++; } else guillemets = false; }
      else champ += c;
    } else if (c === '"') guillemets = true;
    else if (c === sep) { ligne.push(champ); champ = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && texte[i + 1] === '\n') i++;
      ligne.push(champ); champ = '';
      if (ligne.some((x) => x !== '')) lignes.push(ligne);
      ligne = [];
    } else champ += c;
  }
  if (champ !== '' || ligne.length) { ligne.push(champ); if (ligne.some((x) => x !== '')) lignes.push(ligne); }
  const [entete, ...rest] = lignes;
  if (!entete) return [];
  return rest.map((l) => Object.fromEntries(entete.map((h, i) => [h.trim(), (l[i] ?? '').trim()])));
}

/** Écriture CSV (séparateur virgule, guillemets si nécessaire). */
export function ecrireCsv(lignes: Record<string, unknown>[], colonnes?: string[]) {
  const cols = colonnes ?? Object.keys(lignes[0] ?? {});
  const q = (v: unknown) => { const s = v == null ? '' : String(v); return /[",\n\r;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  return [cols.join(','), ...lignes.map((l) => cols.map((c) => q(l[c])).join(','))].join('\n') + '\n';
}
