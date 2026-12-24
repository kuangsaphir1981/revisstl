# RévisSTL — Biochimie · Biologie · Biotechnologies (Terminale STL)

Application de révision en français pour la **série STL (Sciences et Technologies de Laboratoire)**, spécialité **Biochimie-biologie-biotechnologies** : QCM corrigés, **⚖️ Le Procès de la Biochimie (mode « Objection ! »)**, cartes mémoire, fiches issues des programmes officiels, carnet d’erreurs et carte des lacunes. Une base de connaissances locale peut être complétée **en un clic** depuis les sources autorisées, et enrichie avec vos propres notes. Licence MIT.

Le mode « Procès » adapte la mécanique `courtroom-reaction` du projet [Game-Anything](https://github.com/HKUDS/Game-Anything) (HKUDS, MIT) : l’accusation dépose une affirmation, l’élève la confronte à une pièce à conviction sourcée, puis valide le dossier ou crie « Objection ! » en citant le motif scientifique exact (définition, mécanisme, valeur/condition, méthode).

## Démarrer en 1 clic (Windows)

Double-cliquez sur **`一键启动.bat`**. Le serveur local démarre et le navigateur s’ouvre automatiquement sur **http://127.0.0.1:4173**. Laissez la fenêtre ouverte pendant la révision.

Sans le fichier .bat :

```bash
node server.mjs
```

> **Ne double-cliquez pas sur `index.html`** : les modules ES sont bloqués en `file://`, et le bouton « 1 clic » a besoin du serveur local.

## Par où commencer

1. **Tableau de bord** → « Réviser mes faiblesses » lance une séance ciblée sur vos modules faibles et erreurs ouvertes.
2. **QCM** → filtrez par parcours (STL · S Concepts, STL · T Labo, STL · L Projet & risques, 1re STL, Vive les SVT, Tronc commun), par module et par nombre de questions. Les sections officielles fines (ex. `S3.2 — Réplication`) héritent des QCM de leur module ; seules les sections ayant des questions sont listées, les autres restent consultables dans « Fiches & sources ».
3. **⚖️ Procès** → mode « preuve → objection » : choisissez parcours, cadence (Libre, Standard 25 s, Live wire 12 s), nombre de dossiers et tirage (`seed`) pour rejouer exactement la même audience. Chaque dossier montre une déposition à vérifier contre une pièce à conviction sourcée ; validez le dossier ou objectez avec le bon motif. Objection juste : +12 jury ; erreur : −8 jury et 1 avertissement ; objectif 60 points avant 3 avertissements. Chaque décision alimente le carnet d’erreurs.
4. **Cartes mémoire** → définitions et notions clés ; « À revoir » marque la fiche correspondante dans le tableau de bord.
5. **Fiches & sources** → fiches recherchables, avec lien vers la source officielle ou le cours d’origine.
6. **Ma base** → bouton « ⚡ 1 clic : actualiser », ajout/suppression de notes personnelles, consultation des PDF téléchargés.

Pendant un QCM, les touches **1 à 4** permettent de répondre au clavier.

## Contenu réel (pas de coquille vide)

| Élément | Contenu |
|---|---|
| Sources | `eduscol.education.gouv.fr` (programmes officiels STL Première/Terminale, sujets specimens, glossaire) + `www.vivelessvt.com` (cours de SVT, fiches PDF) |
| Modules | 100+ modules : S1–S4, T1–T10, L1–L3 (Terminale BBB), M01–M08 (1re STL), cours SVT, tronc commun |
| QCM | 135 questions corrigées et expliquées, alignées sur le programme officiel ; chaque section S/T/L (S3.2, T9.2, L4.1…) dispose de QCM |
| ⚖️ Procès | 135 dossiers rejouables (tirage déterministe), 4 motifs d’objection, 3 cadences, pièces à conviction sourcées |
| Fiches | 315 fiches de notions avec attribution de source |
| Cartes mémoire | 194 cartes (définitions sourcées + QCM reconvertis) |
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
| `court.js`, `app.js` | Règles pures du mode « Procès » (tirage, motifs, jury, verdict) et interface |
| `verify/court-check.mjs` | 4 propriétés du mode « Procès » (déterminisme, sources, jugement, barème) |
| `kb/stl-questions.js` | QCM ciblés Terminale STL (programme officiel) |
| `kb/sync.py` | Collecte et extraction allowlist → `kb/knowledge.json` + `kb/kb-data.js` |
| `kb/kb-data.js` | Catalogue généré (modules, fiches, cartes, sources) |
| `server.mjs` | Serveur local zéro-dépendance + API `/api/sync`, `/api/personal`, `/api/status` |
| `一键启动.bat` | Lancement Windows en un double-clic |

## Vérification rapide

```bash
node --check app.js && node --check court.js && node --check server.mjs
node verify/check.mjs && node verify/kb-check.mjs && node verify/court-check.mjs
python kb/sync.py
```

## 中文速览（老板 / 女儿）
1. 双击 `一键启动.bat`，浏览器自动打开 `http://127.0.0.1:4173`（不要直接双击 `index.html`）。
2. 点顶部「⚖️ Procès」进入法庭模式：先读左侧「Pièce à conviction」（官方课程证据），再判断右侧「Déposition de l’accusation」是否属实。
3. 属实 →「✓ Confirmer le dossier」；有错 → 选「Objection : …」四项中的**正确反驳理由**（定义 / 机制 / 数值条件 / 实验方法）。答错自动进「Mes erreurs」，首页查漏看板同步更新。
4. 可切换「Libre / 25 s / 12 s」节奏、5/8/12 份卷宗与 `seed` 编号（同 seed 可复现同一套卷宗）。
