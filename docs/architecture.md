# Architecture

## Les fichiers de `src`

- [`serveur.ts`](../src/serveur.ts) démarre le serveur HTTP, associe les requêtes aux traitements et renvoie les réponses.
- [`pages.ts`](../src/pages.ts) construit les pages HTML et formate les montants pour l'affichage.
- [`commandes.ts`](../src/commandes.ts) gère les commandes, les pauses et leurs calculs.
- [`depot.ts`](../src/depot.ts) lit et écrit les données dans les fichiers JSON locaux.
- [`calendrier.ts`](../src/calendrier.ts) calcule les dates de distribution et de clôture et vérifie les pauses.
- [`types.ts`](../src/types.ts) définit les types des produits, familles, commandes, pauses et retraits.

Une semaine est représentée par la date de son jeudi. Dans les pauses, elle est représentée par la date de son lundi.

## Trajet d'une commande

1. Dans [`pages.ts`](../src/pages.ts), la page famille propose un formulaire contenant une quantité par produit. Son envoi produit une requête `POST /familles/:id/commande`.
2. Dans [`serveur.ts`](../src/serveur.ts), le serveur reçoit la requête ; `repondre` reconnaît la route et `lireFormulaire` décode les champs. Après réception du formulaire, `envoyerCommande` retrouve la famille et refuse la requête si la semaine est close ; sinon il lit le catalogue et convertit les quantités en nombres. Le même contrôle s'applique aux pauses et aux reprises.
3. Dans [`calendrier.ts`](../src/calendrier.ts), `jeudiDe` détermine le jeudi de distribution concerné.
4. Dans [`commandes.ts`](../src/commandes.ts), `enregistrerCommande` retire l'éventuelle commande précédente de cette famille pour ce jeudi et les lignes de quantité zéro.
5. Dans [`depot.ts`](../src/depot.ts), `ecrireCommandes` réécrit le fichier [`commandes.json`](../donnees/commandes.json) avec la liste mise à jour.
6. Dans [`serveur.ts`](../src/serveur.ts), une redirection ramène le navigateur à la page famille, qui affiche la confirmation.
