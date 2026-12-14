# Choix de la technologie front-end : React

*Document de décision technique (ADR) — Auteur : Rosa Carvalho — Date : 01/12/2026 — Statut : proposé*

## 1. Contexte et objectif

Ce document justifie le choix de la technologie front-end du projet AREA (une application qui automatise des tâches entre plusieurs services, comme IFTTT ou Zapier, composée d’un serveur, d’un site web et d’une application Android) par une comparaison avec **Angular**, **Vue.js** et **Svelte**. Les frameworks full-stack (Next.js, Nuxt, SvelteKit) sont écartés d’emblée, car le sujet les déconseille.

**Décision proposée : utiliser React** (avec TypeScript) comme bibliothèque front-end.

### Contraintes du projet

Il s’agit d’un projet scolaire avec un MVP à 4 semaines : la maintenance sur plusieurs années n’est pas le critère principal. Le sujet impose en revanche de pouvoir transmettre le projet à quelqu’un d’autre, et ce sont surtout les contraintes suivantes qui orientent le choix :

- le client web est séparé du serveur, qui expose une description OpenAPI servant de contrat entre les deux ;
- le builder de workflows (web uniquement) édite des nœuds et le mapping de données entre eux : il faut des formulaires dynamiques et une bonne validation ;
- le niveau WCAG AA est exigé, avec un rapport d’audit d’accessibilité ;
- deux langues au minimum sur tout le parcours principal, de l’inscription à la création d’une automatisation ;
- plusieurs membres travaillent en parallèle (client web, mobile, serveur) sur un délai court ;
- la sécurité doit être évaluée dans le choix (XSS, jetons, dépendances) ;
- le produit doit se construire de façon reproductible avec Docker Compose.

## 2. Critères de choix

| # | Critère | Poids | Pourquoi il compte pour AREA |
|---|---------|-------|------------------------------|
| 1 | Intégration au contrat OpenAPI | Élevé | Client et serveur sont développés en parallèle par des membres différents |
| 2 | Formulaires dynamiques et validation | Élevé | Le builder édite des nœuds, leurs paramètres et le mapping de données |
| 3 | Accessibilité (WCAG AA) | Élevé | Un audit est exigé et doit être honnête |
| 4 | Sécurité | Élevé | Protection XSS, gestion des jetons côté client, dépendances |
| 5 | Internationalisation | Moyen | Deux langues minimum sur le parcours principal |
| 6 | Structure pour le travail en équipe | Moyen | Plusieurs développeurs, projet transmissible |
| 7 | Écosystème pour un éditeur de workflow | Moyen | Un canvas est possible, mais une liste d’étapes ou un wizard est accepté |
| 8 | Performance | Faible | Application de taille modeste |

## 3. Présentation des solutions comparées

**React** : bibliothèque d’interface maintenue par Meta et une large communauté. Très flexible, elle ne couvre que la couche vue : routing, gestion d’état, formulaires et structure du projet sont à choisir parmi de nombreuses bibliothèques tierces (ou via un méta-framework comme Next.js).

**Angular** : framework complet maintenu par Google, basé sur TypeScript. Il fournit nativement le routing, les formulaires, le client HTTP, l’injection de dépendances, la CLI et les outils de test. Il impose une architecture structurée.

**Vue.js** : framework progressif, réputé pour sa simplicité de prise en main et sa documentation. Il couvre l'essentiel via des bibliothèques officielles (Vue Router, Pinia), avec une structuration plus libre qu'Angular.

**Svelte** : approche par compilation produisant un code léger, avec une syntaxe concise. Son méta-framework SvelteKit est full-stack et donc déconseillé par le sujet ; Svelte seul reste possible. Écosystème et communauté plus restreints, moins de ressources pour les débutants.

## 4. Comparaison détaillée

| Critère | Angular | React | Vue.js | Svelte |
|---------|---------|-------|--------|--------|
| Type | Framework complet | Bibliothèque UI | Framework progressif | Compilateur / framework |
| Courbe d’apprentissage | Plus raide (RxJS, injection de dépendances, signals) | Moyenne, mais beaucoup de choix d’outils à faire | Douce | Douce |
| Ressources pour apprendre | Documentation officielle solide, nombreux cours | Les plus nombreuses | Très bonne documentation | Plus limitées |
| TypeScript | Natif | Supporté | Bien supporté | Bien supporté |
| Client typé depuis OpenAPI | Générateurs dédiés Angular | Générateurs tiers | Générateurs tiers | Générateurs tiers |
| Formulaires dynamiques | Reactive Forms intégrés | Bibliothèque tierce | Bibliothèque tierce | Bibliothèque tierce |
| Accessibilité | Angular Material et CDK a11y (focus, annonces) | Dépend des bibliothèques choisies | Dépend des bibliothèques choisies | Dépend des bibliothèques choisies |
| Internationalisation | Intégrée (localize) ou Transloco | Bibliothèque tierce (react-i18next) | vue-i18n | Bibliothèque tierce |
| Sécurité (XSS, requêtes) | Échappement et sanitation par défaut, support XSRF dans HttpClient | Échappement par défaut ; dangerouslySetInnerHTML à surveiller | Échappement par défaut ; v-html à surveiller | Échappement par défaut ; {@html} à surveiller |
| Structure imposée | Forte | Aucune, à définir | Modérée | Faible |
| Canvas de workflow | Choix plus restreint de bibliothèques | Le plus large (React Flow) | Vue Flow | Svelte Flow |
| Compatible avec les contraintes du sujet | Oui | Oui | Oui | Oui, hors SvelteKit |

*Les appréciations ci-dessus sont qualitatives et reflètent l'état général des frameworks ; elles sont à confirmer par une courte veille sur les versions actuelles avant validation finale.*

## 5. Pourquoi React

React répond bien aux contraintes du sujet, avec un compromis : il ne fournit que la couche d’interface, et l’équipe doit choisir et fixer les bibliothèques complémentaires (section 8).

### 5.1 Apprentissage rapide et nombreuses ressources

React est la technologie qui compte le plus de tutoriels, d’exemples et de réponses en ligne, et son modèle (composants, état, props) s’apprend vite. Avec un MVP à livrer en 4 semaines, c’est un avantage pour les membres qui découvrent le développement front-end.

### 5.2 Un éditeur de workflow avec React Flow

Si l’équipe choisit un builder en canvas (nœuds reliés par des liens), React Flow est une bibliothèque de référence pour cela. Le sujet accepte aussi une liste d’étapes ou un wizard : le format sera choisi d’après le PoC.

### 5.3 Formulaires dynamiques par bibliothèques

Les paramètres de chaque nœud peuvent être gérés avec React Hook Form et un schéma de validation comme Zod. Ces bibliothèques sont tierces : elles sont à choisir et à vérifier, alors qu’elles seraient intégrées dans Angular. Le serveur reste la source de vérité pour la validation à l’enregistrement.

### 5.4 Contrat OpenAPI et TypeScript

Un client typé peut être généré depuis la description OpenAPI avec un générateur tiers (par exemple openapi-typescript ou Orval). Un changement d’API fait alors échouer la compilation plutôt que l’exécution.

### 5.5 Accessibilité et internationalisation

React n’apporte aucun outil d’accessibilité intégré. On s’appuiera sur des composants accessibles (Radix UI ou React Aria) plutôt que sur des composants faits maison, sur la règle ESLint jsx-a11y, et sur un audit avec axe ou Lighthouse. Pour les deux langues, on utilisera react-i18next ou une bibliothèque équivalente.

### 5.6 Sécurité

JSX échappe les valeurs affichées par défaut, ce qui limite le XSS ; dangerouslySetInnerHTML est à éviter, ou à utiliser avec une donnée assainie. React ne propose aucune protection XSRF : elle dépend du client HTTP et du serveur. Le stockage des jetons (cookie HttpOnly plutôt que localStorage) et la politique CSP restent à notre charge. Les nombreuses dépendances tierces augmentent la surface d’attaque : npm audit sera exécuté en intégration continue.

### 5.7 Lien possible avec le mobile

Si le client mobile est développé en React Native, les compétences (composants, hooks, TypeScript) sont partagées. Ce n’est pas obligatoire : le mobile fait l’objet d’un choix séparé.

## 6. Limites et risques de React

Par honnêteté, le choix comporte des contreparties :

| Limite | Mitigation |
|--------|------------|
| Aucune structure imposée : chaque membre peut organiser son code différemment | Écrire des conventions (dossiers, nommage, composants) dès la semaine 1 et les faire respecter avec ESLint et la revue de code |
| Beaucoup de choix de bibliothèques (navigation, formulaires, état, composants) | Fixer la liste en section 8 dès le début, sans en ajouter sans accord de l’équipe |
| Ni accessibilité ni protection XSRF intégrées | Composants accessibles (Radix UI, React Aria), eslint-plugin-jsx-a11y, audit axe, vérification XSRF côté serveur |
| Plus de dépendances tierces, donc plus de risque de vulnérabilités | npm audit en intégration continue et versions verrouillées |

## 7. Quand un autre choix serait préférable

- **Angular** : si plusieurs membres le maîtrisent déjà, ou si l’on veut une structure imposée avec formulaires, client HTTP et outils d’accessibilité intégrés.
- **Vue.js** : pour démarrer vite avec des débutants, au prix d’une structure moins imposée.
- **Svelte** : pour une application légère avec une petite équipe, en acceptant un écosystème plus restreint ; SvelteKit reste exclu.

Pour AREA, la durée de vie du code compte peu ; ce qui pèse, ce sont le délai, le travail en parallèle, les formulaires du builder, OpenAPI, WCAG et l’i18n. React est retenu parce qu’il est rapide à apprendre, très documenté et bien outillé pour le builder. Le coût est de devoir fixer les bibliothèques et les conventions dès le début. Si les PoC de la section 9 révèlent des difficultés, la décision pourra être révisée et documentée.

## 8. Décision

**React est retenu** comme bibliothèque front-end, avec :

- **TypeScript** en mode strict ;
- **Vite** pour le build (Next.js est écarté, car full-stack) ;
- **React Router** pour la navigation ;
- **React Hook Form** et **Zod** pour les formulaires du builder ;
- un **client HTTP généré** depuis la description OpenAPI du serveur ;
- **Radix UI** ou **React Aria** pour des composants accessibles ;
- **react-i18next** pour les deux langues ;
- **React Flow** seulement si le builder est un canvas (décision d’après le PoC) ;
- **ESLint** (dont jsx-a11y) et tests (Vitest, Testing Library, Playwright) exécutés en intégration continue.

## 9. Preuves pratiques (PoC) et plan de mise en œuvre

1. **PoC formulaires** : un formulaire dynamique pour un nœud (trigger ou réaction) dont les champs viennent du catalogue de services du serveur, avec validation.
2. **PoC contrat OpenAPI** : un client généré appelant un endpoint du serveur, avec gestion du jeton et des erreurs 401 et 429.
3. **PoC builder** : une liste d’étapes et, si le temps le permet, un petit canvas React Flow, pour choisir le format du builder.
4. **PoC accessibilité et langues** : un écran vérifié avec axe ou Lighthouse et basculable entre deux langues.
5. **Bilan** : consigner dans ce document le temps passé, les difficultés et le ressenti de chaque membre, puis confirmer ou ajuster la décision.
6. **Mise en place** : structure du projet, conventions de code et intégration continue (lint, tests, build).

## 10. Sources et références à compléter

- Sujet AREA (Epitech) : contraintes du client web, accessibilité, i18n et documentation
- Documentation officielle Angular, React, Vue.js et Svelte
- Code des PoC et leurs résultats (à compléter)
- Enquêtes Stack Overflow Developer Survey et State of JS (à citer avec leur année si utilisées)
