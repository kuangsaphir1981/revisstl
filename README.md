# RévisBioChim

Application de révision en français pour les lycéens de **Terminale SVT & Chimie** : QCM corrigés, carnet d’erreurs automatique et carte des lacunes par chapitre.

## Démarrer

Aucune installation, aucun compte, aucun service en ligne.

```bash
python -m http.server 4173
```

Ouvrez ensuite **http://127.0.0.1:4173**.

> Le programme utilise des modules JavaScript natifs : il doit être ouvert via ce serveur local, pas en double-cliquant sur `index.html` (`file://` bloque les modules).

## Par où commencer

1. **Tableau de bord** → cliquez sur « Réviser mes faiblesses » pour une première séance de 10 questions.
2. **QCM** → filtrez par matière (SVT / Chimie), par chapitre et par nombre de questions, ou refaites uniquement vos erreurs ouvertes.
3. **Mes erreurs** → chaque réponse fausse y est enregistrée avec votre choix, la bonne réponse, l’explication et le nombre de tentatives. Marquez-la « Maîtrisée » après l’avoir retravaillée.
4. **Fiches** → 18 fiches de cours recherchables par mot-clé, marquables « À revoir » ; ces marqueurs apparaissent dans le tableau de bord.

Pendant un QCM, les touches **1 à 4** permettent de répondre au clavier.

## Contenu

- **12 chapitres** : 6 SVT (ADN, expression génétique, métabolisme, immunité, système nerveux, évolution) et 6 Chimie (structure, cinétique, équilibres, acides-bases, redox, organique).
- **36 questions à choix multiples**, toutes corrigées et expliquées, de niveau facile à difficile.
- **18 fiches de révision** avec les définitions et relations clés du programme.

## Vos données

Tout est conservé dans le `localStorage` de ce navigateur (`revisbiochim.v1`), uniquement sur cet appareil. Aucune donnée n’est envoyée ailleurs.

- **Exporter (JSON)** : télécharge `revisbiochim-progression.json` pour sauvegarder ou transférer votre progression.
- **Importer (JSON)** : restaure un fichier exporté précédemment.
- **Réinitialiser** : efface la progression après confirmation.

## Structure

| Fichier | Rôle |
|---|---|
| `index.html` | Interface et vues |
| `styles.css` | Mise en page responsive (téléphone et ordinateur) |
| `data.js` | Chapitres, questions et fiches du programme |
| `logic.js` | Fonctions pures : réponses, erreurs, maîtrise, séances, import/export |
| `app.js` | État, rendu et interactions |

## Vérification rapide

```bash
node --check app.js && node --check logic.js && node --check data.js
```
