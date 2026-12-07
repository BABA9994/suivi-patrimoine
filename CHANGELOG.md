# Journal des versions

Toutes les évolutions notables du site sont listées ici, de la plus récente à la plus ancienne.
Format : une section par version (`## [x.y.z] — AAAA-MM-JJ`), une ligne par changement.
Numérotation : x = refonte, y = nouvelle fonction, z = correctif ou ajustement.

## [0.1.2] — 2026-12-07

- Changement du mot de passe (commande serveur `patrimoine-mdp`) : saisie en double, message clair en cas d'erreur, redémarrage forcé et vérification que le site utilise bien le nouveau mot de passe.

## [0.1.1] — 2026-12-07

- Version affichée en bas de chaque page, avec les 3 derniers changements et un lien vers ce journal.
- Page « Journal des versions » dans le site.
- Mise en ligne : conteneurs dédiés, mise à jour automatique chaque nuit depuis le dépôt, sauvegarde de la base avant chaque mise à jour.
- Survol de la courbe : plus-value en € et en % par rapport au montant investi (ou aux versements depuis le salaire pour l'épargne salariale).
- Courbes tracées depuis l'ouverture de chaque compte, avec un repère vertical à chaque ouverture.
- Glisser sur la courbe sélectionne une période : analyse de la période et filtre repris par les pages Transactions et Entrées/sorties.
- Épargne salariale : distinction entre vos versements et l'abondement de l'employeur (avec primes).

## [0.1.0] — 2026-12-01

- Première maquette : accueil (patrimoine total, évolution, répartition par type de compte avec détail au survol), comptes, placements, transactions, entrées et sorties, documents attendus, actions à faire, saisie manuelle.
- Collecte automatique des cours toutes les 30 minutes en semaine, valorisation quotidienne et veille des opérations sur titres.
- Sécurité : connexion unique avec blocage définitif après trop d'essais, accès limité à une zone géographique, journal des visites avec drapeaux et lignes en rouge hors du Canada.
