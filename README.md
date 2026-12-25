# RévisFamille — une application, tous les niveaux, toutes les matières

[![Checks](../../actions/workflows/check.yml/badge.svg)](../../actions/workflows/check.yml) · [![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

> **Android tablette** : télécharger [`RevisSTL_v1.0.0.apk`](../../releases/latest) et le [`revisstl-bundle.json`](../../releases/latest) (mises à jour hors ligne, marque RévisSTL v1 ; la v2 RévisFamille arrive en P5). Voir « Application Android » ci-dessous.

**RévisFamille** est la plateforme de révision familiale : une seule application, un profil par enfant, un grade sélectionnable ou personnalisable, et un **niveau d'XP / badge unifié** qui récompense QCM, carnet d'erreurs, ⚖️ Le Procès et 🔬 Atelier. Les catalogues officiels de **6e (12 disciplines)**, **2nde GT (12 disciplines)** et **Terminale STL Biochimie-biologie-biotechnologies** sont chargés et filtrés automatiquement selon le profil actif (P3 ajoutera l'IA et le GameHub 10 domaines, P4 les labos 3D). Le dépôt `revisstl` et les clés `revisbiochim.v1` restent compatibles : les données existantes sont migrées automatiquement vers le profil `terminale-stl`.

## P1 — Profils, niveaux et progression unifiée

- ** Sélecteur « Élève »** en haut de page : 3 profils préinstallés (`6e`, `2nde`, `Terminale STL`) + création/édition/suppression de profils personnalisés (nom, niveau, matières, difficulté, QCM/chapitre, Labo 3D). N'importe quel niveau (5e, 4e, 3e, 1re, Tle…) peut être ajouté dans `kb/levels.json` sans toucher au code.
- ** Isolation totale** : carnet d'erreurs, réponses, fiches à revoir, cartes, filtres QCM, XP, niveau, série et badges sont stockés par `profileId`. L'ancien `revisbiochim.v1` est copié vers `terminale-stl` au premier chargement sans être supprimé.
- ** XP et badges** : `progression.js` + `achievements.json` attribuent des XP identiques pour chaque réponse QCM, chaque erreur corrigée et chaque décision du Procès ; niveaux 1–20, titres (Apprenti → Explorateur → Chercheur → Maître), badges de discipline, de série, de correction, d'exploration et quêtes du jour.
- ** Aucune régression** : tout le catalogue Terminale STL, les 444 QCM, le Procès, l'Atelier et la réparation du bouton « Recommencer » restent intacts.

## P2 — Catalogues officiels 6e / 2nde et filtrage par niveau

- ** 143 chapitres structurés** (`kb/catalogs/6e.json` : 68 chapitres / 12 disciplines ; `kb/catalogs/2nde.json` : 75 chapitres / 12 disciplines), alignés sur les programmes du Bulletin officiel (maths et français cycle 3 BO n°16 2025, langues vivantes BO n°22 2025, maths 2nde BO n°14 2026, programmes éduscol en vigueur pour les autres disciplines). EPS, arts plastiques et éducation musicale sont traités en fiches de méthode, sécurité et culture, sans inventer de cours théoriques.
- ** 6 PDF officiels** téléchargés et conservés dans `kb/sources/6e/` et `kb/sources/2nde/` ; allowlist élargie à `eduscol.education.fr` et `www.education.gouv.fr` en plus d'`eduscol.education.gouv.fr` et `www.vivelessvt.com`.
- ** Filtrage automatique par profil** : chaque chapitre, fiche, carte, QCM et filtre de discipline porte `level`, `subject`, `origin`, `sourceUrl` ; l'élève ne voit que le catalogue de son niveau, tandis que le profil `terminale-stl` conserve exactement son périmètre d'origine.
- ** 429 QCM supplémentaires** générés par le même moteur `kb/qcm-gen.mjs` (3 par chapitre, réglable 1–12), avec remédiation YouTube adaptée au niveau (`cours 6e collège`, `cours seconde lycée`, `cours Terminale STL`).

## P3 A — Assistant IA local / clé API

- **🤖 Assistant IA** : 6 tâches pédagogiques en français et adaptées au niveau de l’élève actif — ✍️ expliquer une erreur, 💬 comprendre un chapitre, 🎲 variante de QCM, 🗣️ expression écrite/orale, 📅 plan de révision, 🔎 question libre. Bouton « 🤖 Expliquer avec l’IA » directement dans la correction d’un QCM et dans le carnet d’erreurs.
- ** Configuration simple** : préréglages *Modèle local (Ollama)*, *Ollama*, *LM Studio*, *OpenAI*, *DeepSeek*, *OpenRouter*, *Personnalisé* avec adresse et exemples de modèle adaptés ; renseignez `baseURL`, `nom du modèle`, éventuellement la clé API et choisissez le « Niveau de détail » (*Fidèle aux cours* / *Équilibré* / *Plus libre*), puis cliquez « Tester la connexion » et « Enregistrer ». Compatible avec tout serveur OpenAI-compatible (`/chat/completions`).
- ** Confidentialité** : la clé est enregistrée uniquement dans `~/.revisfamille/config.json` (hors du dépôt, mode 0600) sur ordinateur, ou dans le stockage privé de l’application via le pont natif Android (`SharedPreferences` MODE_PRIVATE, hors du DOM WebView). Elle n’est **jamais** incluse dans le dépôt, l’export JSON ni le paquet de mise à jour Android, et n’est transmise qu’à l’adresse du modèle que vous avez choisie. Les adresses privées du réseau local, les identifiants dans l’URL et les paramètres de requête sont refusés.
- ** Sans modèle = jamais bloqué** : chaque tâche bascule automatiquement sur une réponse locale déterministe construite depuis la base officielle (explication, notions, source, vidéos YouTube) et indique clairement « Aucun modèle : réponses depuis les cours officiels » / « Réponse depuis la base ». Sur tablette Android (sans serveur Node), l’app appelle directement le serveur du modèle avec la clé stockée sur l’appareil.

Application de révision en français pour la **série STL (Sciences et Technologies de Laboratoire)**, spécialité **Biochimie-biologie-biotechnologies** : QCM corrigés (dont des QCM **générés automatiquement depuis la base, en quantité réglable 1 à 12 par chapitre**), **⚖️ Le Procès de la Biochimie (salle d’audience illustrée, mode « Objection ! »)**, cartes mémoire, fiches issues des programmes officiels, **vidéos YouTube de remédiation proposées après chaque erreur**, carnet d’erreurs et carte des lacunes. Une base de connaissances locale peut être complétée **en un clic** depuis les sources autorisées, enrichie avec vos propres notes (qui génèrent aussi leurs QCM), et **empaquetée en application Android installable sur tablette** avec mises à jour personnalisées. Licence MIT.

Le mode « Procès » adapte la mécanique `courtroom-reaction` du projet [Game-Anything](https://github.com/HKUDS/Game-Anything) (HKUDS, MIT) : l’accusation dépose une affirmation, l’élève la confronte à une pièce à conviction sourcée, puis valide le dossier ou crie « Objection ! » en citant le motif scientifique exact (définition, mécanisme, valeur/condition, méthode).

**🔬 Atelier scientifique** (`atelier.html`, onglet « Atelier ») : jeu d’atelier chaleureux inspiré de *Pas un atome de perdu* (`reaction`) et des deux disciplines du [README_zh.md](https://github.com/HKUDS/Game-Anything/blob/main/README_zh.md) — **🧬 Sciences du vivant & médecine** (ATP, photosynthèse, fermentation, liaison peptidique, catalase, urée) et **🧪 Chimie & science des matériaux** (MgO, H₂O, Haber, calcination, neutralisation, corrosion). Équilibrer l’équation, verser les réactifs au bon rapport, allumer le four et livrer juste la commande : chaque erreur affiche l’explication et propose 2 vidéos YouTube de la base RévisSTL. Interface en français par défaut (bascule 中文 / Français possible), utilisable hors ligne et incluse dans l’APK.

## Démarrer en 1 clic (Windows)

Double-cliquez sur **`一键启动.bat`**. Le serveur local démarre et le navigateur s’ouvre automatiquement sur **http://127.0.0.1:4173**. Laissez la fenêtre ouverte pendant la révision.

Sans le fichier .bat :

```bash
node server.mjs
```

> **Ne double-cliquez pas sur `index.html`** : les modules ES sont bloqués en `file://`, et le bouton « 1 clic » a besoin du serveur local.

## Par où commencer

1. **Tableau de bord** → « Réviser mes faiblesses » lance une séance ciblée sur vos modules faibles et erreurs ouvertes.
2. **QCM** → filtrez par parcours (STL · S Concepts, STL · T Labo, STL · L Projet & risques, 1re STL, Vive les SVT, Tronc commun), par module et par nombre de questions. Les sections officielles fines (ex. `S3.2 — Réplication`) héritent des QCM de leur module ; seules les sections ayant des questions sont listées, les autres restent consultables dans « Fiches & sources ». **À chaque erreur**, 2 vidéos YouTube ciblées + un lien de recherche sont proposés pour comprendre le point faible.
3. **⚖️ Procès** → salle d’audience illustrée (juge, accusation, défense, jury, bulles de dialogue, pièce à conviction) : choisissez parcours, cadence (Libre, Standard 25 s, Live wire 12 s), nombre de dossiers et tirage (`seed`) pour rejouer exactement la même audience. Chaque dossier montre une déposition à vérifier contre une pièce à conviction sourcée ; validez le dossier ou criez « Objection ! » avec le bon motif. Objection juste : +12 jury ; erreur : −8 jury et 1 avertissement ; objectif 60 points avant 3 avertissements. Chaque décision alimente le carnet d’erreurs et propose les vidéos de remédiation.
4. **Cartes mémoire** → définitions et notions clés ; « À revoir » marque la fiche correspondante dans le tableau de bord.
5. **Fiches & sources** → fiches recherchables, avec lien vers la source officielle ou le cours d’origine.
6. **🔬 Atelier** → jeu « Pas un atome de perdu » : choisissez 🧬 Sciences du vivant & médecine ou 🧪 Chimie & science des matériaux, équilibrez les coefficients (clic = +1, Maj+clic = −1), versez les réactifs (`1`/`2`/`3` au clavier), puis « Allumer » (`Entrée`). Français par défaut (bascule 中文 possible), vidéos de remédiation intégrées.
7. **Ma base** → **⚙️ Génération automatique des QCM** : réglez le nombre de questions par chapitre (1–12, presets rapides), le plafond total (20–2000) et les sources (Vive les SVT, notes personnelles, modules officiels uniquement), puis « Appliquer et régénérer » : les QCM sont recalculés instantanément depuis la base et le réglage est conservé. Bouton « ⚡ 1 clic : actualiser », ajout/suppression de notes personnelles (converties automatiquement en QCM), consultation des PDF téléchargés.

Pendant un QCM, les touches **1 à 4** permettent de répondre au clavier.

## Contenu réel (pas de coquille vide)

| Élément | Contenu |
|---|---|
| Sources | `eduscol.education.gouv.fr`, `eduscol.education.fr`, `www.education.gouv.fr` (BO 6e / 2nde / STL, sujets specimens, glossaire) + `www.vivelessvt.com` (cours de SVT, fiches PDF) |
| Modules | **246 chapitres** : 68 en 6e (12 disciplines), 75 en 2nde GT (12 disciplines), 103 en Terminale STL (S1–S4, T1–T10, L1–L3, M01–M08, cours SVT) |
| QCM | **873 questions** corrigées par défaut : 135 QCM ciblés + **738 QCM générés automatiquement** (1 à 12 par chapitre, jusqu’à 2000 au total, réglable dans l’interface) ; chaque chapitre dispose de QCM |
| ⚖️ Procès | 444 dossiers rejouables (tirage déterministe) dans une salle d’audience illustrée, 4 motifs d’objection, 3 cadences, pièces à conviction sourcées |
| 🔬 Atelier | 12 commandes jouables (6 🧬 Sciences du vivant & médecine + 6 🧪 Chimie & science des matériaux), équilibrage, dosage moléculaire, 6 commandes par niveau, loyer/vies, français par défaut (option 中文), remédiation vidéo |
| Vidéos | **381 vidéos YouTube francophones** indexées sur 127 chapitres + recherche ciblée adaptée au niveau, proposées automatiquement après une erreur |
| Fiches | 458 fiches de notions avec attribution de source |
| Cartes mémoire | **1070 cartes** au total (197 définitions sourcées + 873 QCM reconvertis) : 270 visibles en 6e, 295 en 2nde, 505 en Terminale STL selon le profil actif |
| Hors ligne | Programmes PDF et cours HTML conservés dans `kb/sources/` ; l’application fonctionne sans internet une fois la base générée (les liens YouTube nécessitent internet) |

**Mise à jour automatique** : `POST /api/sync` lance `kb/sync.py`, qui télécharge/actualise uniquement les sources autorisées (allowlist), extrait les modules et notions, puis appelle le générateur unique `kb/qcm-gen.mjs` (`kb/qcm-config.json` = quantité choisie) pour régénérer `kb/qcm-auto.js` et l’index vidéo (`kb/videos-data.js`, cache 14 jours, `--refresh-videos` pour forcer), sans recharger la page. Une note personnelle ajoutée dans « Ma base » est intégrée et génère aussi ses propres QCM.

**API de configuration & paquets** : `GET/POST /api/qcm-config` lit/modifie la quantité et régénère les QCM ; `GET /api/bundle` expose un paquet complet (connaissances + QCM + vidéos + réglage) consommé par l’application Android.

> Vive les SVT est un site de ressources pédagogiques (cours, fiches PDF, sujets de Bac) : il ne publie pas de banque de QCM corrigés. Les QCM automatiques sont donc construits localement à partir des **concepts extraits des programmes officiels eduscol** et de vos notes personnelles, avec source et explication sur chaque question.

## 📱 Application Android (tablette, hors ligne, personnalisable)

L’APK signé est prêt dans **`dist/RevisSTL_v1.0.0.apk`** (~265 Ko). Copiez-le sur la tablette Android (USB, WeChat, drive…), autorisez « Sources inconnues » puis ouvrez-le : l’application s’installe et fonctionne **entièrement hors ligne** (103 chapitres, 315 fiches, 309 vidéos indexées, QCM, cartes, Procès, carnet d’erreurs, réglage du nombre de QCM).

**Mises à jour personnalisées dans l’onglet « Ma base » → « 📱 RévisSTL Android · version personnalisée »** :
1. **Depuis le serveur** : renseignez l’adresse de l’ordinateur affichée par `一键启动(平板同步).bat` (ex. `http://192.168.1.10:4173`), puis « ⬇ Actualiser depuis le serveur ». Ce bat ouvre le serveur sur le réseau local (`HOST=0.0.0.0`) ; le `一键启动.bat` standard reste limité à `127.0.0.1`.
2. **Par fichier .json** : exportez le paquet `GET /api/bundle` sur l’ordinateur, transférez-le sur la tablette, puis « 📂 Importer un paquet .json » (ou utilisez le sélecteur de fichiers Android).
3. **Notes personnelles locales** : ajoutez un cours dans le panneau Android ; il est fusionné dans la base et génère immédiatement ses propres QCM (fonctionne hors ligne).
4. **Revenir à la base intégrée** : bouton « ↩ Revenir à la base intégrée ».
5. Le **nombre de QCM générés** reste réglable dans le même onglet (« ⚙️ Génération automatique des QCM »), et la progression se sauvegarde sur la tablette.

**Reconstruire une version personnalisée** :
1. Modifiez `android/config.json` : `appName` (nom affiché), `apkName` (nom du fichier), `applicationId` (identifiant Play), `versionName`/`versionCode`, `themeColor` (couleur barre d’état & icône), `defaultSyncUrl` (adresse de mise à jour par défaut).
2. Double-cliquez sur **`android/一键打包APK.bat`** (ou `node android/build.mjs`). L’APK est régénéré et signé dans `dist/` en quelques secondes, sans Gradle ni npm.
3. **Conservez `android/revisstl.keystore`** : la même clé de signature est obligatoire pour qu’une nouvelle version puisse remplacer l’ancienne sur la tablette sans conflit.
4. Prérequis de construction : Android SDK `platforms;android-35` + `build-tools;35.0.0` (par défaut `C:\Users\kawai\.android-sdk-revisstl`, surchargeable via `ANDROID_HOME`) et JDK (Android Studio `jbr`, surchargeable via `JAVA_HOME`).

## Vos données

Progression dans le `localStorage` par profil (`revisbiochim.v1.<profileId>` et `revisstl.progress.<profileId>` ; l'ancienne clé `revisbiochim.v1` est migrée automatiquement), liste des profils dans `revisstl.profiles.v1`, notes personnelles et catalogue dans `kb/`. Aucun compte, aucun envoi vers un service tiers.

- **Exporter (JSON)** / **Importer (JSON)** : sauvegarde et restauration de la progression.
- **Réinitialiser** : efface la progression après confirmation (ne supprime pas la base de connaissances).

## Structure

| Fichier | Rôle |
|---|---|
| `index.html`, `styles.css` | Interface responsive (téléphone et ordinateur), sélecteur « Élève » et barre XP |
| `kb/levels.json`, `profiles.js`, `progression.js`, `achievements.json` | Registre des niveaux, CRUD des profils et isolation du stockage, moteur XP/niveaux/badges |
| `verify/profile-check.mjs`, `verify/profile-e2e.cjs` | Propriétés de migration/isolation/progression et parcours navigateur multi-profils |
| `atelier.html`, `atelier.css`, `atelier-data.js`, `atelier.js`, `verify/atelier-check.cjs` | Atelier scientifique bilingue 🧬/🧪 (jeu « Pas un atome de perdu ») et ses vérifications |
| `data.js`, `logic.js` | Tronc commun SVT/Chimie + fonctions pures de score/erreurs (vérifiées par `verify/check.mjs`) |
| `court.js`, `app.js` | Règles pures du mode « Procès » (tirage, motifs, jury, verdict) et interface |
| `verify/court-check.mjs` | 4 propriétés du mode « Procès » (déterminisme, sources, jugement, barème) |
| `verify/chapter-check.mjs`, `verify/auto-check.mjs` | 3 propriétés de correspondance chapitre ↔ QCM + 3 propriétés du contenu généré (QCM auto + index vidéo) |
| `kb/stl-questions.js` | 135 QCM ciblés Terminale STL (programme officiel) |
| `kb/sync.py` | Collecte allowlist (eduscol + Vive les SVT) et index vidéo → `kb/knowledge.json`, `kb/kb-data.js`, `kb/videos-data.js` |
| `kb/qcm-gen.mjs`, `kb/qcm-gen-cli.mjs`, `kb/qcm-config.json` | Générateur unique de QCM piloté par la quantité configurée (partagé par le serveur, le navigateur et Android) |
| `kb/kb-data.js`, `kb/qcm-auto.js`, `kb/videos-data.js` | Catalogue, QCM générés et index vidéo (générés, ne pas éditer à la main) |
| `server.mjs` | Serveur local zéro-dépendance + API `/api/sync`, `/api/personal`, `/api/status`, `/api/qcm-config`, `/api/bundle` |
| `一键启动.bat`, `一键启动(平板同步).bat`, `导出平板更新包.bat` | Lancement Windows, mode réseau local pour tablette, export du paquet `.json` hors ligne |
| `ai-server.mjs`, `ai.js` | Assistant IA P3 A : proxy OpenAI-compatible, clé hors dépôt, 6 tâches et repli local |
| `android/` | Projet Android (activité WebView, pont natif, `config.json`, `build.mjs`, `一键打包APK.bat`, `revisstl.keystore`) |
| `dist/RevisSTL_v1.0.0.apk`, `dist/revisstl-bundle.json` | APK signé installable et paquet de mise à jour hors ligne |

## Vérification complète

Démarrez le serveur (`node server.mjs --no-open`), puis lancez d’une seule commande les 16 scripts de vérification :

```bash
NODE_PATH=<chemin-playwright> node verify/all.mjs
```

Sur cette machine : `NODE_PATH="C:/Users/kawai/AppData/Local/npm-cache/_npx/0b9ff77863cb6e9f/node_modules" node verify/all.mjs` → `16/16 verification scripts passed, 0 failed.`

**Android & CORS** : sur tablette (sans serveur Node), l’app appelle directement `${baseURL}/chat/completions`. Le serveur du modèle doit autoriser l’origine `file://` (`Access-Control-Allow-Origin: *`) : Ollama (`OLLAMA_ORIGINS=*`), LM Studio (CORS activé dans les réglages) et les API OpenAI / DeepSeek / OpenRouter le font en général par défaut. La clé est conservée dans le stockage privé de l’application via le pont natif (`SharedPreferences` MODE_PRIVATE), hors du DOM WebView, de l’export JSON et du paquet de mise à jour.

## Vérification rapide

```bash
node --check app.js && node --check court.js && node --check server.mjs && node --check ai-server.mjs && node --check ai.js
node verify/check.mjs && node verify/profile-check.mjs && node verify/kb-check.mjs && node verify/court-check.mjs && node verify/chapter-check.mjs && node verify/auto-check.mjs && node verify/qcm-config-check.mjs && NODE_PATH=<chemin-playwright> node verify/quiz-click-check.cjs && NODE_PATH=<chemin-playwright> node verify/atelier-check.cjs && NODE_PATH=<chemin-playwright> node verify/profile-e2e.cjs
node android/build.mjs && node android/export-bundle.mjs
```

## 中文速览（老板 / 女儿）
1. 双击 `一键启动.bat`，浏览器自动打开 `http://127.0.0.1:4173`（不要直接双击 `index.html`）。
2. 点顶部「⚖️ Procès」进入**卡通法庭游戏界面**：法官、证人、控辩双方与陪审团同屏，气泡显示指控证词，下方「Pièce à conviction」是官方课程证据。
3. 属实 →「✓ Confirmer le dossier」；有错 → 选「Objection : …」四项中的**正确反驳理由**（定义 / 机制 / 数值条件 / 实验方法），法官会落槌裁决。答错自动进「Mes erreurs」，首页查漏看板同步更新。
4. 可切换「Libre / 25 s / 12 s」节奏、5/8/12 份卷宗与 `seed` 编号（同 seed 可复现同一套卷宗）。
5. **QCM 或法庭答错时**会自动推送 2 条对应知识点的 YouTube 法语讲解视频 + 精准搜索链接；点「⚡ Actualiser la base」会一并刷新自动生成的 QCM 与视频索引。
6. **自定义题量**：进入「Ma base」→「⚙️ Génération automatique des QCM」，拖动滑块/点预设（1~12 题每章）、设总上限，点「Appliquer et régénérer」即时生效；同步时自动沿用该设置。
8. **🔬 科学工坊**（顶部「🔬 Atelier」或首页按钮）：复刻 Game-Anything《一个原子都不浪费》的暖色手绘工坊界面，覆盖 README_zh.md 的 🧬 生命科学与医学 / 🧪 化学与材料科学 两大学科共 12 关；点圆形系数槽配平、点「倒入」投料、点「点火」交付，答错自动推对应章节的法语 YouTube 讲解。默认法语界面（与 RévisSTL 一致，可点 FR/中文 切换中文），APK 内也自带。
9. **🤖 AI 辅助复习（P3 A）**：顶部「🤖 Assistant IA」→「⚙️ Configurer le modèle」，选择预设（本地 Ollama / LM Studio / 自定义地址 / OpenAI / DeepSeek / OpenRouter），填 `baseURL`、模型名、API Key，点「Tester la connexion」再「Enregistrer」。也可在答错 QCM 后直接点「🤖 Expliquer avec l’IA」。**Key 只存本机 `~/.revisfamille/config.json`（或安卓应用私有存储），绝不进仓库、导出文件和更新包**；没配 Key 时自动用法语知识库本地降级，不会白屏。平板上直接填 API 地址与 Key 即可联网调用。
10. **安卓平板 App**：把 `dist/RevisSTL_v1.0.0.apk` 传到平板直接安装，内置完整知识库、离线可用。更新方式三选一：① 电脑跑 `一键启动(平板同步).bat`，在 App 里填显示的地址一键更新；② 电脑跑 `导出平板更新包.bat`，把 `dist/revisstl-bundle.json` 传到平板点「📂 Importer un paquet .json」；③ 直接在 App 里加个人笔记自动生成 QCM。要改 App 名称/颜色/包名/版本号/默认服务器地址，编辑 `android/config.json` 后双击 `android/一键打包APK.bat`；**务必保留 `android/revisstl.keystore`** 才能覆盖升级。
