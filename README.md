# RévisSTL — Biochimie · Biologie · Biotechnologies (Terminale STL)

Application de révision en français pour la **série STL (Sciences et Technologies de Laboratoire)**, spécialité **Biochimie-biologie-biotechnologies** : QCM corrigés, cartes mémoire, fiches issues des programmes officiels, carnet d’erreurs et carte des lacunes. Une base de connaissances locale peut être complétée **en un clic** depuis les sources autorisées, et enrichie avec vos propres notes. Licence MIT.

## Démarrer en 1 clic (Windows)

Double-cliquez sur **`一键启动.bat`**. Le serveur local démarre et le navigateur s’ouvre automatiquement sur **http://127.0.0.1:4173**. Laissez la fenêtre ouverte pendant la révision.

Sans le fichier .bat :

```bash
node server.mjs
```

> **Ne double-cliquez pas sur `index.html`** : les modules ES sont bloqués en `file://`, et le bouton « 1 clic » a besoin du serveur local.

## Par où commencer

1. **Tableau de bord** → « Réviser mes faiblesses » lance une séance ciblée sur vos modules faibles et erreurs ouvertes.
2. **QCM** → filtrez par parcours (STL · S Concepts, STL · T Labo, STL · L Projet & risques, 1re STL, Vive les SVT, Tronc commun), par module et par nombre de questions.
3. **Cartes mémoire** → définitions et notions clés ; « À revoir » marque la fiche correspondante dans le tableau de bord.
4. **Fiches & sources** → fiches recherchables, avec lien vers la source officielle ou le cours d’origine.
5. **Ma base** → bouton « ⚡ 1 clic : actualiser », ajout/suppression de notes personnelles, consultation des PDF téléchargés.

Pendant un QCM, les touches **1 à 4** permettent de répondre au clavier.

## Contenu réel (pas de coquille vide)

| Élément | Contenu |
|---|---|
| Sources | `eduscol.education.gouv.fr` (programmes officiels STL Première/Terminale, sujets specimens, glossaire) + `www.vivelessvt.com` (cours de SVT, fiches PDF) |
| Modules | 100+ modules : S1–S4, T1–T10, L1–L3 (Terminale BBB), M01–M08 (1re STL), cours SVT, tronc commun |
| QCM | 100+ questions corrigées et expliquées, alignées sur le programme officiel |
| Fiches | 300+ fiches de notions avec attribution de source |
| Cartes mémoire | 300+ cartes générées depuis les définitions et notions extraites |
| Hors ligne | Programmes PDF et cours HTML conservés dans `kb/sources/` ; l’application fonctionne sans internet une fois la base générée |

**Mise à jour automatique** : `POST /api/sync` lance `kb/sync.py`, qui télécharge/actualise uniquement les sources autorisées (allowlist), extrait les modules et notions, déduplique, puis régénère `kb/knowledge.json` et `kb/kb-data.js` sans recharger la page. Une note personnelle ajoutée dans l’onglet « Ma base » est intégrée de la même façon.

## Vos données

Progression dans le `localStorage` (`revisbiochim.v1`), notes personnelles et catalogue dans `kb/`. Aucun compte, aucun envoi vers un service tiers.

- **Exporter (JSON)** / **Importer (JSON)** : sauvegarde et restauration de la progression.
- **Réinitialiser** : efface la progression après confirmation (ne supprime pas la base de connaissances).

## Structure

| Fichier | Rôle |
|---|---|
| `index.html`, `styles.css` | Interface responsive (téléphone et ordinateur) |
| `data.js`, `logic.js` | Tronc commun SVT/Chimie + fonctions pures de score/erreurs (vérifiées par `verify/check.mjs`) |
| `kb/stl-questions.js` | QCM ciblés Terminale STL (programme officiel) |
| `kb/sync.py` | Collecte et extraction allowlist → `kb/knowledge.json` + `kb/kb-data.js` |
| `kb/kb-data.js` | Catalogue généré (modules, fiches, cartes, sources) |
| `server.mjs` | Serveur local zéro-dépendance + API `/api/sync`, `/api/personal`, `/api/status` |
| `一键启动.bat` | Lancement Windows en un double-clic |

## Vérification rapide

```bash
node --check app.js && node --check server.mjs && node verify/check.mjs
python kb/sync.py
```
