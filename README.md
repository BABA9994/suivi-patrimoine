# suivi-patrimoine

Site personnel de suivi de patrimoine : comptes courants, épargne réglementée, bourse (PEA, CTO), assurance vie,
épargne salariale. Les cours sont relevés automatiquement, les comptes valorisés chaque jour, et l'évolution
se lit depuis l'ouverture de chaque compte.

> **Ce dépôt ne contient aucune donnée personnelle.** Relevés, fichiers importés, configuration (`.env`) et base de
> données restent sur la machine qui fait tourner le site. Les captures ci-dessous utilisent les données **fictives**
> du dossier [`exemple/`](exemple).

![Accueil : patrimoine, évolution, répartition avec détail au survol](docs/captures/accueil.jpg)

## Sommaire

1. [Ce que fait le site](#ce-que-fait-le-site)
2. [Stack technique](#stack-technique)
3. [Démarrer sur son ordinateur](#démarrer-sur-son-ordinateur)
4. [Configuration](#configuration)
5. [Format des données](#format-des-données)
6. [Installer sur un serveur](#installer-sur-un-serveur)
7. [Sécurité](#sécurité)
8. [Versions](#versions)

## Ce que fait le site

| Page | Contenu |
|---|---|
| **Accueil** | Patrimoine net, variations (veille, 30 jours, 1 an), courbe d'évolution par type de compte ou par compte, plus-value au survol, répartition avec le détail de chaque type. |
| **Comptes** | Chaque compte : solde, titres, courbe depuis l'ouverture, dernières opérations. |
| **Placements** | Titres détenus : quantité, prix de revient (frais compris), cours, plus-value. |
| **Entrées et sorties** | Par mois : revenus, dépenses, épargne du mois et taux d'épargne ; dépenses par catégorie. |
| **Transactions** | Toutes les opérations, filtrables par compte, type, catégorie, mois, texte ou période. |
| **Actions à faire** | Opérations sur titres détectées (augmentations de capital, divisions…) à traiter. |
| **Documents** | Relevés attendus et ceux en retard. |
| **Saisie** | Ajout manuel d'une transaction ou d'un revenu régulier. |
| **Journal** | Visites, connexions et refus, avec drapeau du pays (en rouge hors du pays autorisé) et adresses bannies. |
| **Journal des versions** | Toutes les versions ; la version en ligne et les 3 derniers changements sont rappelés en bas de chaque page. |

**Analyser une période** : glisser sur la courbe sélectionne un intervalle. Le site affiche alors la variation,
l'argent entré et sorti, l'effet des marchés par titre et les plus gros mouvements. Les pages Transactions et
Entrées/sorties reprennent le même filtre, ce qui permet de comprendre d'où vient une hausse ou une baisse.

![Analyse d'une période sélectionnée sur la courbe](docs/captures/analyse-periode.jpg)

**Épargne salariale** : vos versements depuis le salaire sont séparés de ce que verse l'employeur (abondement,
participation, intéressement). Au survol de la courbe, la plus-value est calculée par rapport à vos seuls versements.

![Épargne salariale : versements, abondement et plus-value au survol](docs/captures/epargne-salariale.jpg)

| Entrées et sorties | Placements |
|---|---|
| ![Entrées et sorties par mois](docs/captures/entrees-sorties.jpg) | ![Placements et pied de page avec la version](docs/captures/placements.jpg) |

**Collecte automatique** (conteneur `collecte`) :

- toutes les 30 minutes, du lundi au vendredi de 3 h à 17 h (heure de l'Est) : cours des titres et taux de change,
  valeur actuelle des comptes ;
- chaque nuit vers 3 h 30 : cours de clôture, valorisations, rétention, veille des opérations sur titres,
  nettoyage du journal (plus de 2 ans), mise à jour mensuelle de la base de localisation des adresses IP.

## Stack technique

| Élément | Choix |
|---|---|
| Site | [Next.js](https://nextjs.org) 16 (App Router, composants serveur, server actions), React 19, TypeScript |
| Graphiques | SVG écrit à la main (aucune bibliothèque, aucun script externe) |
| Base de données | PostgreSQL 17 sur le serveur ; [PGlite](https://pglite.dev) (PostgreSQL embarqué) sur l'ordinateur |
| Accès aux données | [Drizzle ORM](https://orm.drizzle.team), migrations SQL dans `lib/db/migrations` |
| Connexion | mot de passe haché en argon2id ([@node-rs/argon2](https://github.com/napi-rs/node-rs)), session en cookie signé ([jose](https://github.com/panva/jose)) |
| Localisation des IP | [maxmind](https://github.com/runk/node-maxmind) + base libre DB-IP City Lite |
| Cours | Yahoo Finance (titres cotés), valeurs de part fournies (fonds non cotés), taux BCE |
| Scripts | [tsx](https://tsx.is) (import, collecte, migrations, outils) |
| Mise en ligne | Docker Compose (3 conteneurs), proxy HTTPS Caddy, minuteurs systemd |

Organisation du code :

```
app/            pages (app/(prive)/ : pages protégées) et routes API (connexion, déconnexion, santé)
components/     courbe, tableaux, analyse de période
lib/            calculs (valorisation.ts), lecture, collecte, sécurité, géolocalisation, base (db/)
scripts/        import, collecte, tâches de nuit, migrations, mot de passe, déblocage
proxy.ts        porte d'entrée de toutes les requêtes (bannis, zone géographique, session)
deploy/         mise à jour nocturne, sauvegarde, commandes et minuteurs du serveur
exemple/        données fictives au format d'import
```

## Démarrer sur son ordinateur

Prérequis : Node.js 24. Aucune base à installer.

```sh
npm install
cp .env.example .env
npm run mdp                    # tapez un mot de passe : copiez l'empreinte affichée dans ADMIN_MOT_DE_PASSE_HASH
openssl rand -hex 32           # à copier dans SESSION_SECRET
npm run migrer                 # crée la base dans .data/pglite
npm run importer -- exemple    # ou le dossier de vos fichiers CSV
npm run dev                    # http://localhost:3100
```

En local, sans base de localisation, l'accès n'est pas filtré par pays. PGlite n'accepte qu'un programme à la fois :
arrêtez `npm run dev` avant `npm run importer`.

Autres commandes : `npm run collecte` (boucle de collecte), `npm run taches` (tâches de nuit immédiates),
`npm run geo` (télécharge la base de localisation), `npm run typecheck`.

## Configuration

Tout se règle dans le fichier `.env` (modèle : [`.env.example`](.env.example)), jamais commité.

| Variable | Défaut | Rôle |
|---|---|---|
| `ADMIN_UTILISATEUR` | — | Identifiant de connexion (un seul compte). |
| `ADMIN_MOT_DE_PASSE_HASH` | — | Empreinte argon2id du mot de passe, en base64 (`npm run mdp`). |
| `SESSION_SECRET` | — | Clé de signature des sessions, 32 caractères minimum. Obligatoire en production. |
| `SESSION_JOURS` | `30` | Durée d'une session. |
| `ECHECS_MAX` | `5` | Échecs de connexion avant bannissement définitif de l'adresse. |
| `GEO_AUTORISE` | `CA:Quebec` | Zones autorisées, séparées par des virgules : `PAYS` (code ISO) ou `PAYS:Région` ; `*` = tout le monde. |
| `GEO_BASE` | `.data/geo/dbip-city-lite.mmdb` | Fichier de localisation. En production, **sans ce fichier tout le monde est refusé**. |
| `CONFIANCE_PROXY` | non | `1` : l'adresse du visiteur est lue dans `X-Forwarded-For` (uniquement derrière un proxy de confiance). |
| `DEBUT_SUIVI` | aucun | Date `AAAA-MM-JJ` avant laquelle Transactions et Entrées/sorties n'affichent rien (relevés absents). Les courbes partent toujours de l'ouverture des comptes. |
| `DOSSIER_DONNEES` | `exemple` | Dossier lu par `npm run importer` sans argument. |
| `DATABASE_URL` | — | PostgreSQL. Absent : PGlite. Fixé par `docker-compose.yml` sur le serveur. |
| `PGLITE_DIR` | `.data/pglite` | Dossier de la base embarquée. |
| `POSTGRES_PASSWORD` | — | Serveur : mot de passe de la base (lettres et chiffres). |
| `PROXY_RESEAU` | `caddy-partage` | Serveur : réseau Docker partagé avec le proxy HTTPS. |

## Format des données

### Fichiers d'import (CSV)

Un dossier de fichiers CSV en UTF-8, séparateur `,` ou `;`, première ligne = noms de colonnes. Dates `AAAA-MM-JJ`,
nombres avec un point décimal, booléens `1`/`0`. L'import **remplace** les données importées précédemment ; les
saisies faites sur le site sont conservées. Il recalcule ensuite tout l'historique (cours et valorisations).
Exemple complet : [`exemple/`](exemple).

| Fichier | Colonnes | Remarques |
|---|---|---|
| `comptes.csv` *(obligatoire)* | `id, nom, institution, type, devise, date_ouverture, date_cloture, dans_patrimoine, notes` | `type` : `courant`, `livret`, `pea`, `pea_pme`, `cto`, `assurance_vie`, `pee`, `percol`, `carte_credit`, `externe`. La courbe d'un compte part de `date_ouverture`. |
| `transactions*.csv` | `id, compte_id, date, date_valeur, montant, devise, montant_eur, taux_eur, type, categorie, libelle, libelle_brut, contrepartie_compte_id, groupe_transfert, isin, source, source_ligne, estime` | Tous les fichiers commençant par `transactions` sont lus. Montant signé (négatif = sortie). Voir les types ci-dessous. |
| `operations_titres.csv` | `id, compte_id, date, type, isin, nom, quantite, prix_unitaire, devise_prix, montant_brut_eur, frais_eur, montant_net_eur, taux_eur, source, notes` | `type` : `achat`, `vente`, `souscription`, `rachat`, `reinvestissement`, `transfert_entrant`, `ost`, `split`, `frais_parts`. |
| `instruments.csv` | `isin, nom, type, devise, ticker_yahoo, place, proxy_ticker, notes` | `ticker_yahoo` : symbole des cours (ex. `IWDA.AS`). `proxy_ticker` : titre coté servant à estimer un fonds sans cours public. |
| `valeurs_parts.csv` | `isin_ou_code, nom, date, valeur, source` | Valeurs de part connues des fonds non cotés (FCPE, fonds euros). |
| `documents_attendus.csv` | `id, compte_id, libelle, frequence, regle, conseil, dernier_recu, actif, ordre` | `frequence` : `mensuel`, `trimestriel`, `semestriel`, `annuel`, `evenement`. `regle` : `fin+3` (3 jours après la fin de période), `jour:5+2`, `31/01`. |
| `revenus_reguliers.csv` | `libelle, compte_id, montant, devise, jour_du_mois, type, actif, depuis, notes` | Revenus attendus (salaire…), aussi saisissables sur le site. |
| `taux_bce.csv` | `date, devise, taux` | Taux de change de référence (1 EUR = taux devise) ; complétés automatiquement ensuite. |

**Types de transactions** : `salaire`, `revenu_autre`, `interets`, `dividende`, `depense`, `frais`, `impots`,
`remboursement`, `virement_interne`, `remboursement_carte`, `retrait_especes`, `depot_especes`, `achat_titres`,
`vente_titres`, `apport_initial`, `autre` ; pour l'épargne salariale : `versement_epargne` (depuis le salaire),
`abondement`, `participation`, `interessement`, `rachat_epargne`.
Un virement entre deux de vos comptes = deux lignes `virement_interne` (une par compte) avec le même
`groupe_transfert` : il ne compte ni comme entrée ni comme sortie.

### Base de données

| Table | Contenu |
|---|---|
| `comptes`, `instruments` | Référentiel importé. |
| `transactions`, `operations_titres`, `valeurs_parts` | Mouvements importés ou saisis (`saisie_manuelle`). |
| `cours` | Cours et taux relevés (`symbole`, `instant`, `valeur`, `resolution`). |
| `valorisations` | Valeur de chaque compte dans le temps : valeur, montant investi en titres, versements personnels et versements totaux (épargne salariale). |
| `revenus_reguliers`, `documents_attendus`, `actions` | Suivi : revenus attendus, relevés, opérations sur titres à traiter. |
| `journal`, `echecs`, `bannis` | Sécurité : visites et refus (adresse, pays, région, ville), échecs de connexion, adresses bannies. |
| `reglages` | État interne (dernières tâches de nuit…). |

Rétention progressive des cours et valorisations : un point toutes les 30 minutes pendant 7 jours, puis un par heure
jusqu'à 3 mois, un par jour jusqu'à 1 an, un par semaine jusqu'à 5 ans, un par mois au-delà.

## Installer sur un serveur

Trois conteneurs ([`docker-compose.yml`](docker-compose.yml)) :

- `web` : le site, sans port publié, joint par le proxy HTTPS via le réseau externe `PROXY_RESEAU` ;
- `collecte` : relevés et tâches de nuit ;
- `base` : PostgreSQL, joignable seulement par les deux autres.

```sh
sudo git clone https://github.com/BABA9994/suivi-patrimoine /opt/patrimoine
cd /opt/patrimoine
sudo cp .env.example .env && sudo nano .env
sudo docker compose up -d --build
sudo docker compose exec collecte npx tsx scripts/geo-maj.ts     # base de localisation : obligatoire
sudo docker compose run --rm -v /chemin/des/csv:/donnees:ro collecte npx tsx scripts/importer.ts /donnees
sudo deploy/installer.sh                                         # commandes + minuteurs
```

Proxy HTTPS : modèle de bloc Caddy dans [`deploy/patrimoine.caddy.exemple`](deploy/patrimoine.caddy.exemple)
(fonctionne avec un nom de domaine ou directement avec l'adresse IP du serveur).

| Commande serveur | Rôle |
|---|---|
| `patrimoine-etat` | version en ligne, conteneurs, dernières mises à jour et sauvegardes |
| `patrimoine-debloquer [ip\|--tout]` | liste ou débloque les adresses bannies |
| `patrimoine-mdp` | change le mot de passe de connexion |
| `patrimoine-sauvegarde` | sauvegarde immédiate de la base |
| `patrimoine-maj [--forcer]` | mise à jour immédiate |

Chaque nuit, `patrimoine-maj.timer` regarde la branche `main`. S'il y a du nouveau : sauvegarde de la base,
reconstruction de l'image, redémarrage, vérification que le site répond, sinon retour à la version précédente.
La base est aussi sauvegardée chaque jour dans `/opt/patrimoine-sauvegardes` (30 dernières gardées).

## Sécurité

- Un seul compte ; mot de passe jamais stocké en clair.
- Après `ECHECS_MAX` échecs, l'adresse est **bannie à vie** ; seule la commande serveur `patrimoine-debloquer` la libère.
- Hors des zones `GEO_AUTORISE`, ou adresse bannie : réponse 404 vide, rien n'indique qu'un site existe.
- Toutes les pages vues, connexions et refus sont journalisés (page Journal).
- Aucune ressource externe chargée par les pages ; en-têtes stricts (CSP, `noindex`, pas de cache).
- Dépôt public : un crochet Git (`.githooks/pre-commit`, activé par `git config core.hooksPath .githooks`) refuse
  tout commit contenant des fichiers de données, IBAN, numéros longs, clés, ou les motifs personnels listés dans
  `.githooks/motifs-interdits.local` (fichier non commité).

## Versions

Numérotation `x.y.z` : refonte, nouvelle fonction, correctif. Chaque version est décrite dans
[CHANGELOG.md](CHANGELOG.md) et porte un tag Git `vx.y.z` ; la version de `package.json` s'affiche en bas du site.

## Crédits et licence

Localisation des adresses IP : base « IP to City Lite » de [DB-IP](https://db-ip.com), licence CC BY 4.0.
Code sous licence [MIT](LICENSE).
