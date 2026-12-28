# Recette Foundry VTT 14 — autorisations granulaires

Utiliser un monde de test, deux vrais comptes MJ (dont un Guardian), un assistant, un joueur de confiance et deux joueurs, avec des modules actifs comportant des paramètres personnels, globaux et des menus.

- [ ] Mettre à niveau un monde v1.2.0 ; vérifier que la liste d'administrateurs et les cinq protections demeurent inchangées.
- [ ] Depuis un compte joueur, ouvrir **Mes paramètres** : préférences personnelles Foundry/système, aucun module non autorisé, aucune gestion des utilisateurs/modules.
- [ ] Depuis Guardian, autoriser un module pour le rôle joueur et enregistrer. Vérifier l'accès depuis le joueur déjà connecté ; changer un réglage client et utilisateur. Vérifier la valeur après rechargement et depuis un second compte.
- [ ] Autoriser/refuser un seul paramètre, ajouter une exception individuelle, changer de sujet puis de module avant d'enregistrer : vérifier la priorité et la persistance.
- [ ] Autoriser explicitement un menu non restreint. Vérifier qu'un menu restreint et un réglage de monde ne sont jamais présentés dans le panneau personnel.
- [ ] Révoquer un accès alors que le joueur a les réglages et un menu tiers ouverts ; vérifier la fermeture puis le refus à la réouverture.
- [ ] Tester un champ nécessitant un rechargement et un contrôle DataField/personnalisé ; vérifier qu'aucune donnée globale n'est écrite.
- [ ] Tester les applications V1/V2 de modules utilisés sur le serveur et l'ouverture native directe des réglages.
- [ ] Désactiver/réactiver la protection des réglages ; vérifier que les autres protections restent inchangées et que les règles granulaires sont conservées.
- [ ] Vérifier que le journal liste chaque changement, que les enregistrements répétés sans modification n'ajoutent pas de ligne et que les administrateurs conservent leurs interfaces natives.
- [ ] Depuis deux administrateurs, modifier simultanément la configuration ; vérifier l'avertissement de conflit avant d'enregistrer un état périmé.
- [ ] Désactiver un module et relancer : ses entrées ne doivent plus être présentées, ni donner d'accès.
