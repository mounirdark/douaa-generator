# Corrections SEO du 31 octobre 2026

Périmètre : premier lot validé après l’audit local. Aucune publication effectuée.

## Corrections appliquées

| Anomalie confirmée | Correction | Fichiers principaux |
| --- | --- | --- |
| H1 « Invocation » sur 23 fiches | Réutilisation des intitulés déjà présents dans les titres des pages ; schémas Article et fil d’Ariane régénérés | `douaa.js`, `douaas/*/index.html` |
| Métadonnées des thèmes non synchronisées | Autoriser leur calcul pendant le build quand un titre éditorial explicite existe dans `data/themes.json`, puis sauvegarder les champs SEO du DOM | `theme/theme.js`, `scripts/prerender.cjs`, thèmes mariage et protection |
| Compteurs initiaux périmés sur les 25 thèmes de la bibliothèque | Pré-rendre la grille et le compteur avec le même moteur que le navigateur | `bibliotheque/index.html`, `scripts/prerender.cjs` |
| Liens vers des variantes `index.html` | Utiliser les chemins canoniques terminés par `/` dans les liens et les actions des formulaires | Accueil et pages de navigation |
| Contrôles insuffisants | Vérifier H1, schémas, canonical, métadonnées sociales, données embarquées, compteurs et absence de liens vers `index.html` | `scripts/test-seo.cjs`, `scripts/check-site.py` |

La correspondance des 23 intitulés est explicite dans `existingDuaTitles`, dans
`douaa.js`. Le JSON religieux n’est pas modifié. Les autres titres éditoriaux
statiques sont conservés lorsqu’aucun remplacement explicite n’est fourni.

Le pré-rendu attend désormais un signal de fin du rendu des données : la présence
d’un ancien HTML déjà pré-rendu ne suffit plus à considérer le chargement terminé.

## Vérification locale

- `node scripts/build.cjs` : ressources minifiées à jour.
- `node scripts/prerender.cjs --skip-pdf` : 61 fiches, 25 thèmes et bibliothèque.
- `python3 scripts/check-site.py` : 99 fichiers HTML et 93 URL du sitemap.
- `node scripts/test-seo.cjs` avec serveur local : lecture sans JavaScript des
  86 fiches et thèmes, métadonnées, schémas, compteurs, langues, favoris, FAQ,
  anciennes routes et PDF.
- `node scripts/test-browser.cjs` avec serveur local : génération, validation,
  recherche et consentement analytique.
- Deux pré-rendus consécutifs : mêmes octets pour les 87 pages produites.

L’option `--skip-pdf` évite de régénérer le PDF sans changement de son contenu.
Le build normal conserve sa génération habituelle du PDF.

## Éléments conservés et limites

Les données religieuses, les feuilles de style, le moteur du générateur,
les URL canoniques, le sitemap, robots.txt et le guide Istikhara sont inchangés.
Aucune page n’est supprimée ou créée pour une invocation.

Les 14 entrées sans fiche statique, les deux références à la catégorie absente
`voyage` et la politique d’indexation de la recherche restent hors de ce lot.

Les réponses HTTP publiques, les redirections GitHub Pages et les décisions
d’indexation Google ne sont pas validées par les tests locaux. Après déploiement,
comparer le HTML publié avec le dépôt et inspecter les URL dans Search Console.
Ces corrections ne garantissent pas une indexation.
