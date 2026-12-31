<p align="center">
  <a href="../../README.md">English</a> ·
  <a href="ko.md">한국어</a> ·
  <a href="ja.md">日本語</a> ·
  <a href="zh-CN.md">简体中文</a> ·
  <a href="zh-TW.md">繁體中文</a> ·
  <a href="es.md">Español</a> ·
  <a href="pt-BR.md">Português (Brasil)</a> ·
  <strong>Français</strong>
</p>

<h1 align="center">
  <a href="https://crowdians.com/landing/en"><img src="../../docs/images/crowdians.svg" alt="Crowdians" width="100%"></a>
</h1>

<p align="center">
  <strong>Plusieurs IA. Une seule mémoire.</strong><br>
  Un journal privé pour garder, avec vos propres mots, une trace de vos décisions prises avec l’IA.
</p>

<p align="center">
  <strong><a href="#web">Commencer sur le web</a></strong> ·
  <a href="https://crowdians.com/landing/en">Démo en anglais</a> ·
  <a href="#mcp">Connecter une IA</a> ·
  <a href="#local">Essayer la CLI</a> ·
  <a href="https://crowdians.com/en/docs">Guides en anglais</a>
</p>

<p align="center">
  <picture>
    <source media="(prefers-reduced-motion: reduce)" srcset="../../docs/images/crowdians-demo-en.png">
    <img src="../../docs/images/crowdians-demo-en.gif" alt="Je vérifie et enregistre dans Crowdians le brouillon envoyé par Claude Code, je recherche « frais de port » et je demande à Codex pourquoi nous avons choisi le panier." width="100%">
  </picture>
  <br><sub>Démo de 20 secondes en anglais avec des données fictives · <a href="#example">Lire la note en français</a></sub>
</p>

## Qu’est-ce que Crowdians ?

Vous pouvez discuter d’une idée avec Claude et confier sa mise en œuvre à Codex. Crowdians réunit pour chaque projet vos décisions, leurs motifs et les modifications apportées par chaque assistant.

Rédigez une note ou demandez un brouillon à votre IA. Vous choisissez les brouillons à transformer en documents et les dépôts accessibles à chaque assistant.

- **Pour préparer une fonctionnalité**, gardez une trace des pistes écartées et des raisons de ce choix.
- **Pour reprendre une correction**, retrouvez ce que l’IA a modifié et testé ainsi que les points qui restent à vérifier.
- **Pour réexaminer une décision**, ouvrez [la version consultée à l’époque](https://crowdians.com/en/docs/features/links), même si le document a changé depuis.

<a name="example"></a>

### Pourquoi avions-nous choisi d’afficher les frais de port dans le panier ?

Le code indique où apparaît l’estimation. La note de la semaine dernière explique pourquoi nous avons écarté la fiche produit.

> **J’ai choisi d’afficher les frais de port estimés à côté du total**
>
> Sur les huit personnes interrogées, cinq n’ont découvert les frais de port qu’au moment de payer. Pour les estimer, il nous faut le montant total de la commande. Sur la fiche produit, on ne connaît que le prix d’un article.
>
> Claude a proposé le panier. J’ai choisi l’emplacement à côté du total. Il reste à décider quelle adresse utiliser pour le calcul.

Une fois la note ajoutée à votre dépôt Crowdians, vous pouvez la relire ou demander à Codex de retrouver le raisonnement avant de développer le paiement sur mobile.

<a name="web"></a>

## Essayer dans le navigateur sans rien installer

1. [Connectez-vous ou créez un compte](https://crowdians.com/login), puis [créez un dépôt privé](https://crowdians.com/repositories?create=repository) pour vos notes. Vous pourrez connecter une IA plus tard.
2. [Créez un document](https://crowdians.com/repositories?create=document) intitulé **Quatre places au premier cours de poterie**. Écrivez « Nous avons quatre tours de potier. Avec six élèves, deux devraient attendre. » Enregistrez le document directement, sans passer par la boîte de réception.
3. [Recherchez « tours »](https://crowdians.com/search?q=tours). Même si le titre vous échappe, vous pouvez retrouver la décision grâce à sa justification.

<a name="mcp"></a>

## Consulter ses notes depuis plusieurs assistants IA

Suivez le [guide de connexion de votre application](https://crowdians.com/en/docs/mcp). Si elle demande l’adresse du serveur MCP distant, utilisez cette URL.

```text
https://mcp.crowdians.com/mcp
```

1. Connectez-vous à Crowdians, puis créez ou choisissez un dépôt. Autorisez **Submit drafts** pour envoyer des brouillons et **Read documents** pour rechercher des documents.
2. Dites à l’assistant « Nous avons choisi le panier parce que les frais de port dépendent du total de la commande. Note cette décision dans Crowdians. »
3. Dans votre boîte de réception, [relisez le brouillon](https://crowdians.com/en/docs/review), modifiez-le si nécessaire et ajoutez-le à vos documents.
4. Dans une nouvelle conversation ayant accès au même dépôt, demandez « Pourquoi a-t-on choisi le panier pour afficher les frais de port ? Cherche dans Crowdians. »

<details>
<summary>Installer l’extension Codex ou Antigravity</summary>

**[Codex](../../plugins/crowdians/README.md)**

```sh
codex plugin marketplace add Crowdians/crowdians-oss
codex plugin add crowdians@crowdians
```

Redémarrez Codex et connectez-vous à Crowdians lorsque l’application vous le propose.

**[Antigravity](../../antigravity/crowdians/README.md)**

Clonez ce dépôt et exécutez les commandes à sa racine.

```sh
agy plugin validate ./antigravity/crowdians --strict
agy plugin install ./antigravity/crowdians
```

Les deux extensions utilisent le service hébergé de Crowdians. Si vous avez déjà ajouté ce serveur MCP manuellement, gardez une seule connexion.

</details>

<details>
<summary>Voir la boîte de réception, les résultats de recherche et la CLI locale</summary>

Les captures de l’interface web sont en coréen. Les données sont fictives.

<p align="center">
  <a href="../../docs/images/cr_review.jpg"><img src="../../docs/images/cr_review.jpg" width="48%" alt="Relecture d’un brouillon sur les modes de paiement"></a>
  <a href="../../docs/images/cr_search.jpg"><img src="../../docs/images/cr_search.jpg" width="48%" alt="Résultats de recherche sur les frais de port"></a>
</p>
<p align="center">
  <a href="../../docs/images/crowdians-cli.png"><img src="../../docs/images/crowdians-cli.png" width="78%" alt="Recherche et lecture de brouillons Markdown dans le terminal"></a>
</p>

</details>

<a name="local"></a>

## Essayer en local sans créer de compte

Avec **Node.js 22.24.0 ou une version ultérieure**, exécutez ces commandes dans un dossier vide. Cet exemple n’active pas la prise de notes automatique.

```sh
npm install -g @crowdians/cli
crowdians init --no-agent
echo "Les frais de port dépendent du total." | crowdians save "Afficher les frais de port dans le panier"
crowdians find "frais de port"
```

La recherche doit afficher **Afficher les frais de port dans le panier**. Exécutez `crowdians show <ID>` en remplaçant `<ID>` par l’identifiant du résultat pour lire la note.

Envie de confier la prochaine ébauche à votre assistant ? [Activez les hooks du projet](https://crowdians.com/en/docs/cli) pour Claude Code, Codex ou Antigravity. Vous pouvez aussi [connecter un client MCP en local](../../apps/mcp/LOCAL.md).

## Où vont mes données ?

Crowdians ne transfère pas automatiquement toute la conversation. Pour suggérer un type de document, le service peut transmettre le titre et le texte d’un brouillon soumis à un modèle externe via OpenRouter. [Voir les données transmises](https://crowdians.com/en/docs/privacy).

- **Brouillons locaux.** La CLI stocke le texte en Markdown dans `.crowdians/drafts/` et les titres, l’historique des modifications et l’état des envois dans `.crowdians/state.json`.
- **Envoi depuis la CLI.** Après avoir [ouvert une session et lié un dépôt](../../apps/cli/README.md#accounts-and-repositories), utilisez `crowdians submit <ID>` pour transmettre à votre boîte de réception les brouillons choisis, les révisions en attente, les liens et les références aux commits associés.
- **MCP distant.** L’application transmet à Crowdians les données fournies aux outils, comme le texte des brouillons et les termes de recherche. Les brouillons arrivent directement dans votre boîte de réception. Vous choisissez lesquels deviennent des documents consultables.

## Contribuer

Une étape vous a posé problème ? [Ouvrez un ticket](https://github.com/Crowdians/crowdians-oss/issues) en précisant l’application utilisée, le résultat attendu et le résultat obtenu. Ne joignez ni conversations ni identifiants. [Signalez les problèmes de sécurité en privé](../../SECURITY.md).

Pour proposer une modification du code ou une traduction, ouvrez une pull request en précisant comment vous avez vérifié le résultat.

Pour explorer le code, exécutez `node apps/cli/cli.mjs --help` à la racine du dépôt ou suivez le [guide de développement](../../DEVELOPMENT.md).

| Composant | Pistes de lecture |
| --- | --- |
| [CLI](../../apps/cli/README.md) | [Hooks des agents](../../apps/cli/agents.mjs) · [Fichiers Markdown](../../apps/cli/draft-files.mjs) · [Tests de capture](../../apps/cli/test/recording.test.mjs) |
| [MCP](../../apps/mcp/README.md) | [Limites du projet](../../apps/mcp/local.mjs) · [Outils distants](../../apps/mcp/server.mjs) |
| Web · Next.js | [Fonctionnement de la boîte de réception](../../apps/web/src/features/review) |
| [API](../../apps/api/README.md) · FastAPI | [Mises à jour simultanées du consentement](../../apps/api/src/crowdians_api/presentation/analytics.py) · [Mesure de l’utilisation](../../apps/api/src/crowdians_api/infrastructure/analytics.py) · [Tests aux limites](../../apps/api/tests/test_plan_trial.py) |

<details>
<summary>Que contient le dépôt public ?</summary>

La configuration de production, les comptes, les identifiants et les données des utilisateurs en sont exclus. La version publique utilise des illustrations de remplacement, des polices système et des exemples de textes juridiques.

La CLI et les exemples de connexion utilisent par défaut le service hébergé de Crowdians. Avant de lancer votre propre serveur, vérifiez les adresses et les autorisations, puis remplacez les conditions d’utilisation, la politique de confidentialité et les coordonnées de l’exploitant.

</details>

## Licences

- [AGPL-3.0-only](../../LICENSES/AGPL-3.0-only.txt) · Interface web, API, documentation et autres fichiers du projet, à l’exception des éléments ci-dessous.
- [Apache-2.0](../../LICENSES/Apache-2.0.txt) · CLI, MCP, extensions, Antigravity et configuration du catalogue d’extensions.

Consultez les [licences par chemin](../../LICENSE) et les [mentions relatives aux tiers](../../THIRD_PARTY.md). Les droits sur le nom et les logos de Crowdians sont réservés.
