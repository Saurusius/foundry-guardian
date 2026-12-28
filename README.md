# 🛡️ Foundry Guardian

**Module d'assistance administrative pour les mondes Foundry VTT avec plusieurs MJ.** Il sépare les responsabilités administratives de la maîtrise de jeu, sans remplacer le modèle de permissions natif.

[![Release](https://img.shields.io/github/v/release/Saurusius/foundry-guardian?display_name=tag&style=flat-square)](https://github.com/Saurusius/foundry-guardian/releases/latest) ![Foundry VTT](https://img.shields.io/badge/Foundry%20VTT-14-7b2d2d?style=flat-square) ![JavaScript](https://img.shields.io/badge/JavaScript-ES%20modules-333333?style=flat-square&logo=javascript) ![CSS](https://img.shields.io/badge/CSS-UI-333333?style=flat-square&logo=css3) ![Licence MIT](https://img.shields.io/badge/Licence-MIT-2f855a?style=flat-square)

## Installation et mises à jour

### Depuis Foundry VTT (recommandé)

1. Dans **Configuration et installation**, ouvrez **Modules complémentaires → Installer un module**.
2. Collez l'URL du manifeste :

```text
https://github.com/Saurusius/foundry-guardian/releases/latest/download/module.json
```

3. Installez le module, puis activez **Foundry Guardian** dans votre monde.

Ce manifeste permet à Foundry de détecter les mises à jour des versions publiées.

### Installation manuelle

Téléchargez `foundry-guardian-vX.Y.Z.zip` depuis la [dernière release](https://github.com/Saurusius/foundry-guardian/releases/latest). Extrayez son contenu dans `FoundryVTT/Data/modules/foundry-guardian/`, avec `module.json` directement dans ce dossier. Relancez Foundry et activez le module.

## Fonctionnalités

* Protection des réglages sensibles de Foundry VTT.
* Séparation entre le rôle **Game Master** et le statut **Administrateur Guardian**.
* Gestion des administrateurs autorisés.
* Gestion intégrée des comptes utilisateurs.
* Création, modification et suppression d’utilisateurs.
* Modification des rôles Foundry.
* Modification des mots de passe via l'interface d'administration.
* Protection du dernier Game Master.
* Masquage des commandes administratives pour les MJ non autorisés.
* Blocage des interfaces protégées ouvertes directement.
* Macro de lancement rapide.
* API simple pour les macros et intégrations.
* Conçu sans dépendance à un système de jeu spécifique.

## Protections Guardian

Foundry Guardian peut restreindre, dans l'interface, l'accès des Game Masters non autorisés à certaines fonctions sensibles.

Selon la configuration du module, Guardian peut protéger :

* les réglages généraux de Foundry ;
* les paramètres du système de jeu ;
* les paramètres des modules ;
* les modules actifs ;
* les comptes utilisateurs ;
* les rôles et permissions ;
* les réglages du monde ;
* le retour à l’administration de Foundry.

Les commandes protégées sont masquées pour les MJ non autorisés.

Guardian applique également un garde-fou lors de l'ouverture directe d'une interface protégée ; cette protection côté client ne constitue pas une frontière de sécurité serveur.

## Autorisations granulaires (prochaine version 1.3.0)

Lorsque **Réglages de Foundry** est protégé, les utilisateurs non administrateurs disposent de leur propre bouton **Mes paramètres** dans l'onglet Paramètres de Foundry. Ce panneau ne donne pas accès à la fenêtre d'administration native.

Un administrateur Guardian configure les accès dans **Gérer les accès → Autorisations détaillées** :

* La matrice affiche les modules actifs, Foundry et le système de jeu. Pour chacun des quatre rôles (joueur, joueur de confiance, assistant MJ et MJ), sélectionnez **Autoriser**, **Refuser** ou **Hériter**.
* La section **Exceptions ciblées** permet de choisir un rôle ou un utilisateur et un module, puis de configurer l'accès à ses paramètres et menus pris individuellement.
* **Enregistrer les règles** enregistre les changements ensemble. **Abandonner / recharger** restaure les règles enregistrées.
* Le journal conserve les 100 derniers enregistrements modifiant les règles (auteur, date, détail des décisions), et non les valeurs privées des paramètres.

### Priorité et limites

| Priorité | Règle |
| --- | --- |
| 1 | Exception individuelle pour un paramètre ou un menu |
| 2 | Exception individuelle pour un module |
| 3 | Autorisation de rôle pour un paramètre ou un menu |
| 4 | Autorisation de rôle pour un module |
| 5 | Préférences Foundry et système autorisées ; modules refusés |

**Hériter** ne crée aucune règle explicite. Une autorisation de module couvre ses paramètres visibles de portée `client` et `user`, jamais ses réglages de portée `world`. Les menus de configuration non restreints nécessitent une autorisation explicite, même si le module est autorisé ; une autorisation de module seule ne suffit pas. Les menus réservés au MJ et les paramètres internes de Guardian ne sont pas délégables.

Les menus tiers peuvent exécuter leur propre logique : l'administrateur doit vérifier leur comportement avant de les accorder. Guardian permet d'éditer les champs standard Foundry et les champs DataField compatibles. Un contrôle personnalisé complexe peut ne pas être pris en charge ; dans ce cas, l'interface l'indique au lieu de tenter une écriture hasardeuse.

Désactiver la protection **Réglages de Foundry** revient au comportement natif préalable ; les règles sont conservées et réappliquées lors de la réactivation. Les protections des comptes, du monde, des modules actifs et du setup restent indépendantes.

### Mise à niveau depuis 1.2.0

Aucune modification manuelle des anciens paramètres n'est nécessaire : les listes d'administrateurs et les protections globales sont conservées. La nouvelle politique est initialisée sans autorisation de module. Seules les préférences personnelles visibles de Foundry et du système sont autorisées par défaut ; les réglages globaux restent protégés.

Les interfaces concernées déjà ouvertes sont fermées lors d'une révocation. Les vérifications sont répétées immédiatement avant les écritures via Guardian. Il n'y a pas de relais GM : les permissions serveur natives restent applicables, et le module reste un garde-fou côté client.

Pour les intégrations :

```javascript
const guardian = game.modules.get("foundry-guardian")?.api;
guardian?.openPersonalSettings();
guardian?.canAccessSetting("dice-so-nice.exampleSetting");
guardian?.canAccessMenu("dice-so-nice.exampleMenu");
guardian?.openPolicy(); // administrateurs Guardian uniquement
```

Les méthodes `canAccessSetting` et `canAccessMenu` indiquent l'accès au panneau de préférences Guardian, pas les permissions serveur ni l'accès natif d'un administrateur aux réglages globaux.

## Administrateurs Guardian

Guardian distingue volontairement deux notions :

**Game Master Foundry**

et

**Administrateur Guardian**

Un utilisateur peut donc être **Game Master** dans Foundry sans nécessairement disposer des accès administratifs protégés par Guardian.

Les administrateurs Guardian sont les utilisateurs autorisés à modifier la configuration du module et à accéder aux fonctions sensibles protégées.

Lors de la première configuration, tant qu’aucun administrateur Guardian n’a encore été défini, les Game Masters peuvent accéder au panneau afin d’éviter tout verrouillage accidentel.

Une fois Guardian configuré, il doit toujours rester au moins un administrateur autorisé.

## Gestion des utilisateurs

Depuis la version **1.2.0**, Foundry Guardian intègre directement un gestionnaire de comptes utilisateurs.

Il est accessible depuis :

**Configuration des paramètres → Foundry Guardian → Gérer les accès**

Un administrateur Guardian peut :

* créer un utilisateur ;
* définir son nom ;
* choisir son rôle Foundry ;
* définir son mot de passe ;
* modifier un utilisateur existant ;
* changer son rôle ;
* changer son mot de passe ;
* supprimer un utilisateur.

### Rôles disponibles

Guardian utilise directement les rôles natifs de Foundry VTT :

* Bloqué ;
* Joueur ;
* Joueur de confiance ;
* Assistant MJ ;
* Game Master.

## Sécurité des comptes

La gestion des utilisateurs possède plusieurs protections destinées à éviter les erreurs administratives.

* Seuls les administrateurs Guardian peuvent gérer les utilisateurs.
* Un administrateur ne peut pas supprimer son propre compte depuis Guardian.
* Le dernier Game Master du monde ne peut pas être supprimé.
* Le dernier Game Master ne peut pas être rétrogradé.
* Une promotion au rôle Game Master demande confirmation.
* Les mots de passe existants ne sont jamais affichés.
* La confirmation du mot de passe limite les erreurs lors de la création d’un compte.

## Macro de lancement

Foundry Guardian expose une petite API permettant notamment d’ouvrir directement ses interfaces depuis une macro.

Pour ouvrir la configuration principale :

```javascript
game.modules.get("foundry-guardian")?.api?.openConfig();
```

Cette macro peut être placée dans la hotbar afin d’accéder rapidement à Guardian.

Une macro dédiée à la gestion des utilisateurs peut également être utilisée lorsque cette fonction est disponible dans la version installée.

## API

Foundry Guardian expose une API simple pour les macros, le diagnostic et les intégrations avec d’autres modules.

```javascript
game.modules.get("foundry-guardian")?.api?.isAuthorized();
game.modules.get("foundry-guardian")?.api?.getAdminIds();
game.modules.get("foundry-guardian")?.api?.getProtections();
game.modules.get("foundry-guardian")?.api?.openConfig();
```

### `isAuthorized()`

Indique si l’utilisateur actuellement connecté possède les droits administrateur Guardian.

### `getAdminIds()`

Retourne la liste des identifiants des administrateurs Guardian configurés.

### `getProtections()`

Retourne la configuration actuelle des protections Guardian.

### `openConfig()`

Ouvre directement l’interface principale de configuration de Foundry Guardian.

## Limite de sécurité

Foundry Guardian est principalement conçu pour **séparer les responsabilités administratives** et empêcher les erreurs ou manipulations accidentelles sur les mondes utilisant plusieurs Game Masters.

Un véritable compte Game Master reste très puissant selon le système de permissions natif de Foundry VTT.

Guardian complète donc les permissions de Foundry mais ne remplace pas son modèle de sécurité natif.

Il ne doit pas être considéré comme une solution d’isolation de sécurité face à un utilisateur disposant volontairement d’un accès complet au serveur ou aux fichiers Foundry.

## Compatibilité et technologies

| Élément | Information |
| --- | --- |
| Version publiée | `1.2.0` |
| Foundry VTT minimum | 14 |
| Version vérifiée (manifeste) | 14.366 |
| Langues déclarées | Français |
| Technologies | JavaScript (ES modules), Handlebars, CSS, JSON, API Foundry VTT |
| Identifiant du module | `foundry-guardian` |

## Développement et contribution

```bash
git clone https://github.com/Saurusius/foundry-guardian.git
cd foundry-guardian
git switch dev
```

`dev` est la branche de développement ; `master` est réservée aux versions stables. Proposez vos contributions via une pull request vers `dev`. Les workflows GitHub Actions contrôlent le manifeste, la syntaxe et les tests Node.js (`node --test tests/*.test.mjs`). La promotion d'une version et sa publication restent des opérations distinctes.

[Signaler un problème ou proposer une amélioration](https://github.com/Saurusius/foundry-guardian/issues).

## Changelog

### 1.2.0 — Gestion intégrée des utilisateurs

* Intégration de la gestion des utilisateurs dans Foundry Guardian.
* Création de comptes utilisateurs.
* Modification du nom, du rôle et du mot de passe.
* Suppression sécurisée des utilisateurs.
* Protection du dernier Game Master.
* Confirmation avant promotion au rôle Game Master.
* Accès réservé aux administrateurs Guardian.
* Amélioration de l’accès au gestionnaire depuis les paramètres du module.
* Support des macros de lancement rapide.

### 1.1.x — Gestion des utilisateurs

* Première intégration du gestionnaire d’utilisateurs.
* Ajout d’une entrée dédiée dans les paramètres Foundry.
* Ajout de macros d’accès rapide.
* Corrections successives de compatibilité avec les interfaces ApplicationV2 de Foundry V14.
* Renforcement de la fiabilité des boutons et actions du gestionnaire.

### 1.0.0 — Première version publique

* Protection des paramètres sensibles.
* Gestion des administrateurs Guardian.
* Restriction des fonctions administratives pour les Game Masters non autorisés.
* Protection contre l’ouverture directe des interfaces sensibles.
* API destinée aux macros et intégrations.

Le changelog complet est disponible dans [`CHANGELOG.md`](CHANGELOG.md).


## Licence et crédits

Le code et les contenus originaux dont Saurusius détient les droits sont distribués sous [licence MIT](LICENSE). Cette licence ne s'étend pas aux marques, univers, œuvres ni autres contenus de tiers, qui restent soumis à leurs conditions de réutilisation respectives.

Développé pour Foundry VTT par Saurusius. Foundry VTT appartient à ses titulaires respectifs.
