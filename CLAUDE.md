# AgroLD — guide technique

AgroLD est une plateforme de graphe de connaissances RDF (génomique des
plantes : gènes, protéines, QTLs, pathways, termes d'ontologie) interrogée
via SPARQL contre un triplestore Virtuoso. Instance de production :
https://agrold.southgreen.fr/. Ce backend Django/DRF réécrit en Python le
backend Java/JSP historique (`agrold.webservices.*`) ; les DAO gardent
volontairement la même forme SPARQL que l'original, souvent avec des
commentaires signalant les écarts et corrections.

## Stack technique

**Backend** (`backend/`, le seul code applicatif présent) :
- Python 3.11, Django 4.2 LTS + Django REST Framework 3.14 (voir
  `backend/requirements.txt` pour toutes les bornes de version). Django 4.2
  est **hors support sécurité depuis avril 2026** (release notes : au moins
  3 ans de correctifs après sa sortie du 3 avril 2023) — nous sommes le
  14/12/2026, donc ce n'est plus une échéance à venir. Voir *Dette
  technique* pour le détail des CVE concernées.
- `drf-spectacular` pour le schéma OpenAPI (`/api/openapi.json`),
  `django-cors-headers`, `SPARQLWrapper` pour l'accès SPARQL, `requests` pour
  les intégrations externes, `gunicorn` en prod, `python-dotenv` pour charger
  `.env`.
- Pas de base de données relationnelle : `DATABASES = {}` dans
  `config/settings.py`. ORM, admin et auth Django ne sont pas utilisés —
  Django sert uniquement de couche HTTP/routage au-dessus de SPARQL.
  Conséquence pour les tests : `django.test.TestCase` échoue
  (`ImproperlyConfigured: settings.DATABASES is improperly configured`,
  vérifié) car il tente d'ouvrir une transaction de test ; toute suite de
  tests doit utiliser `django.test.SimpleTestCase` (ou mocker
  `core.sparql_client.execute_select`) à la place.
- Aucun test (`find . -iname '*test*'` ne retourne rien), aucun lockfile
  (`requirements.txt` seul, pas de venv committé).

**Frontend** (`frontend/`) — **importé dans ce dépôt le 2026-12-17**
(import à plat, sans historique, depuis
https://github.com/SouthGreenPlatform/agrold-new-frontend@`SparQL-LLM`, qui
était jusque-là la branche de travail active d'un dépôt séparé). L'ancien
dépôt existe toujours sur GitHub, non archivé, laissé comme référence
historique en attendant une décision :
- Vue 3.5 + Vite 6 + TypeScript + Vue Router 4 + Pinia, ESLint/oxlint +
  Prettier, npm (`package-lock.json` présent).
- Contient `src/views/ChatPage.vue`, `src/components/advanced-search/`,
  `src/views/SparqlEditor.vue`.

## Architecture & flux de données

Chaque app Django (`genes`, `proteins`, `qtls`, `pathways`, `ontologies`,
`graphs`) suit le même pattern à trois couches :

```
urls.py  →  views.py (@api_view DRF, lit les query params)  →  dao.py (construit le SPARQL, exécute, aplatit)
```

- `core/sparql_client.py` est le point d'entrée unique vers Virtuoso :
  `execute_select`/`execute_select_raw` exécutent une requête via
  `SPARQLWrapper`, avec un double timeout (timeout socket client +
  paramètre `timeout` natif Virtuoso en ms, pour que Virtuoso abandonne
  l'exécution lui-même). `flatten_bindings` aplatit le JSON SPARQL-Results
  en `list[dict]`. Helpers partagés : `add_limit_offset` (pagination SPARQL),
  `types_union` (filtre multi-`rdf:type`), `keyword_search` (recherche
  plein texte Virtuoso via `bif:contains`).
- Les requêtes SPARQL sont construites par **concaténation/f-string** dans
  chaque `dao.py` : pas de requêtes paramétrées, pas d'échappement des
  valeurs utilisateur avant insertion dans le texte SPARQL (voir
  *Dette technique* ci-dessous — c'est le point le plus important à
  connaître avant de toucher à un DAO).
- Pagination : convention héritée de l'app Java, `page` (numéro de page,
  défaut 0) et `pageSize` (défaut 10) — gérée par `core/pagination.py`, pas
  par le paginator DRF standard (`DEFAULT_PAGINATION_CLASS = None`).
- Proxy SPARQL ouvert : `GET /api/sparql/?query=<SPARQL>&timeout=<ms>`
  (`graphs/views.py:sparql_proxy`) exécute **telle quelle** une requête
  SPARQL fournie par le client contre Virtuoso, sans authentification ni
  restriction au type `SELECT`. Volontaire (parité avec l'API Java
  d'origine, qui était déjà entièrement ouverte), mais à garder en tête.
- `POST /api/llm/` est la seule fonctionnalité sans équivalent legacy :
  `llm/services.py` choisit un provider (`anthropic`/`openai`/`none` via
  `LLM_PROVIDER`), détecte une entité AgroLD dans le message (URI littérale,
  ou recherche mot-clé via `keyword_search`), récupère sa Concise Bounded
  Description (`graphs.dao.get_iri_description`) pour enrichir le prompt
  système, puis appelle l'API REST du provider directement avec `requests`
  (pas de SDK officiel). Cet endpoint n'a ni auth ni throttling DRF
  (`DEFAULT_THROTTLE_CLASSES` absent) : n'importe qui peut consommer
  `LLM_API_KEY` sans limite. Le champ `history[].role` vient du client sans
  validation — côté `_generate_openai`, un appelant peut donc injecter un
  message `role: "system"` dans la conversation envoyée au provider.
- Pas d'authentification nulle part (`DEFAULT_AUTHENTICATION_CLASSES = []`,
  `AllowAny` partout) et CORS ouvert par défaut
  (`CORS_ALLOW_ALL_ORIGINS=true`) : l'API ne sert que des données publiques
  en lecture seule, même surface que l'app d'origine.
- **Le frontend ne passe pas entièrement par ce backend.** Son
  `.env.example` définit `VITE_API_BASE_URL` (cette
  API Django, défaut `http://localhost:8000`) mais aussi
  `VITE_SPARQL_ENDPOINT_URL` : le SPARQL Editor et les mini-descriptions
  des modales d'Advanced Search interrogent **directement** Virtuoso
  depuis le navigateur, en contournant `/api/sparql/` et
  `/api/describe/`. `VITE_FACETED_URL`/`VITE_REL_FINDER_URL` pointent vers
  les mêmes outils externes que `FACETED_SEARCH_URL`/`RF_LINK` côté Django
  — ces deux variables backend ne servent qu'à les republier sur `/api/`
  pour que le frontend les lise une fois, elles ne sont pas appelées par
  Django lui-même.
- Erreurs : `core/exceptions.py` convertit toute `SparqlQueryError` en
  réponse `502`, le reste passe par le handler DRF par défaut.

## Commandes clés

Pas de venv committé ; installer les dépendances avant toute exécution :

```bash
cd backend
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env   # puis ajuster SPARQL_ENDPOINT etc.
python manage.py runserver
```

Toutes les commandes ci-dessous ont été exécutées pour cette analyse (venv
jetable, `backend/.env` copié depuis `.env.example`) :
- `python manage.py check` → `System check identified no issues`.
- `python manage.py runserver` démarre et `GET /api/` répond bien le JSON
  d'index décrit dans `core/views.py` — **et atteint réellement l'endpoint
  Virtuoso de prod** dès qu'une route interroge SPARQL (`SPARQL_ENDPOINT`
  par défaut pointe sur `sparql.southgreen.fr`, pas un mock local) : sans
  `.env` pointant vers une instance de test, lancer le serveur en local
  interroge déjà la production.
- **Pas de `migrate`** : `DATABASES = {}`, il n'y a pas de migrations à
  appliquer.
- **Tests** : aucun test n'existe ; `python manage.py test` ne trouvera
  rien. Voir *Stack technique* pour la contrainte `SimpleTestCase` à
  respecter en écrivant les premiers tests.
- **Build prod** : `backend/Dockerfile` (Python 3.11-slim → `collectstatic`
  → `gunicorn config.wsgi:application --bind 0.0.0.0:8000 --workers 3`).
  Pas de `docker-compose.yml` dans le dépôt.
- **Frontend** (`frontend/`, importé dans ce dépôt le 2026-12-17, cf.
  *Stack technique*) :
  ```bash
  cd frontend
  npm install
  cp .env.example .env   # VITE_API_BASE_URL=http://localhost:8000 pour pointer sur le backend local
  npm run dev             # Vite, port 5173 par défaut
  npm run build            # prod — vérifié, succès (avertissements CSS
                            #   pré-existants uniquement, vendor IE-hacks)
  npm run lint             # oxlint + eslint
  ```

## Configuration & variables d'environnement

Fichier de référence : `backend/.env.example` (à copier en `backend/.env`,
lu via `python-dotenv` dans `config/settings.py`).

| Variable | Rôle |
|---|---|
| `DJANGO_SECRET_KEY` | Clé secrète Django. Défaut `"insecure-dev-key-change-me"` si absente — **à définir en prod**, sinon fallback non sécurisé silencieux. |
| `DJANGO_DEBUG` | `true`/`false`. |
| `DJANGO_ALLOWED_HOSTS` | Liste séparée par virgules, défaut `*`. |
| `SPARQL_ENDPOINT` | Endpoint Virtuoso interrogé par `core/sparql_client.py`. Défaut `https://sparql.southgreen.fr/sparql/`. |
| `FACETED_SEARCH_URL` | URL de recherche à facettes, exposée telle quelle par `/api/` (`core/views.py`). |
| `RF_LINK` | URL du Relation Finder, idem. |
| `AGROLD_INSTANCE` | Libellé d'instance, affiché sur `/api/`. |
| `API_VERSION` | Version affichée (API racine + schéma OpenAPI). |
| `SPARQL_QUERY_TIMEOUT` | Timeout par défaut (secondes) des requêtes SPARQL. |
| `EUROPEPMC_SERVICE_URL`, `GRAMENE_GENES_URL` | Intégrations externes (`core/external_services.py`). |
| `CORS_ALLOWED_ORIGINS`, `CORS_ALLOW_ALL_ORIGINS` | CORS ; allow-all par défaut (API publique en lecture seule, cf. ci-dessus). |
| `LLM_PROVIDER`, `LLM_API_KEY`, `LLM_MODEL` | Provider du chat SPARQL (`anthropic`/`openai`/`none`), clé API, modèle. |

## Dette technique / points d'attention

1. **✅ Corrigé (2026-12-17) — Injection SPARQL systémique.** Toutes les
   valeurs client interpolées dans une requête SPARQL passent désormais par
   `backend/core/sparql_safety.py` avant assemblage :
   `validate_token` (allow-list stricte, pour les identifiants insérés hors
   guillemets — IRI suffixes, `PREFIX`, motifs `REGEX`), `validate_iri`
   (rejette les caractères qui referment un `<...>`, pour les IRI complètes
   fournies par le client comme `geneUri`) et `escape_literal` (échappe
   `\`/`"`/`'`, pour le texte libre inséré dans un littéral `"..."`, ex.
   recherche par mot-clé). Une valeur rejetée lève `SparqlInputError`,
   convertie en **400 JSON** par `core/exceptions.py` (pas un 500). Appliqué
   à tous les points d'interpolation identifiés : chaque `dao.py`
   (`genes`, `proteins`, `qtls`, `pathways`, `ontologies`, `graphs`) et le
   helper partagé `core/sparql_client.py:keyword_search`. Les lookups par id
   qui filtraient par `REGEX` non ancré (`genes.get_gene_labels`,
   `proteins.get_protein_labels`, `genes.get_publications_of_gene_by_id`,
   `genes.get_genes_by_pathway_id`) sont au passage ancrés (`^...$`), ce qui
   corrige aussi l'ancien point "sous-chaîne matche à tort" (ex-point 5).
   Vérifié par des tests (`core/tests.py`) et par des requêtes réelles
   contre le serveur de dev (tentative d'injection sur `geneUri` → 400,
   `chromosomeStart` non numérique → 400).
   **Suivi d'une revue Copilot (2026-12-17), deux correctifs
   supplémentaires** : (a) `validate_token` utilisait `re.match` — `$` dans
   ce pattern matche aussi juste avant un `\n` final, donc `"id\n"`
   passait la validation et le `\n` brut atterrissait dans le SPARQL
   généré ; passé en `fullmatch`. (b) `validate_token` autorise `.`, qui
   reste un joker regex une fois le token inséré dans un `REGEX(...)` —
   un `onto_id`/`term_id` contenant un point pouvait donc matcher plus
   large que prévu (`"P0.127"` validé matchait aussi `"P0C127"`). Nouveau
   helper `token_as_regex()` qui échappe le point ; composé avec
   `escape_literal()` partout où un id est inséré dans un motif `REGEX`
   par suffixe (`proteins.get_proteins_id_associated_with_onto_id`,
   `qtls.get_qtl_id_associated_with_onto_id`,
   `ontologies.get_onto_term_by_id`/`get_ancestor_by_id`/
   `get_descendants_by_id`). Les 4 lookups par id à correspondance exacte
   (`genes.get_genes_by_pathway_id`, `genes.get_gene_labels`,
   `genes.get_publications_of_gene_by_id`, `proteins.get_protein_labels`)
   n'utilisent plus `REGEX` du tout : remplacés par une égalité de chaîne
   (`FILTER(STR(?id) = "...")`), qui élimine le problème à la racine pour
   ces cas-là plutôt que de le contourner.
   **Limite restante** : `chromosome_num`/`graph_local_name` passent par
   `validate_token`, donc par une allow-list — pas une preuve formelle
   d'absence de contournement dans un contexte SPARQL non anticipé par ces
   helpers ; toute nouvelle interpolation ajoutée à un `dao.py` doit
   explicitement choisir le bon helper (`validate_token`/`validate_iri`/
   `escape_literal`, plus `token_as_regex` si la valeur finit dans un
   motif `REGEX`) avant d'aller en f-string.
2. **✅ Corrigé (2026-12-17) — Proxy SPARQL ouvert.** `graphs/views.py:
   sparql_proxy` passe maintenant par
   `core/sparql_client.py:is_read_only_query` avant d'envoyer la requête à
   Virtuoso : toute requête contenant `INSERT`/`DELETE`/`LOAD`/`CLEAR`/
   `CREATE`/`DROP`/`COPY`/`MOVE`/`ADD` (mot entier, insensible à la casse)
   est rejetée en 400. **Défense en profondeur, pas une garantie absolue**
   (un mot-clé caché dans un commentaire SPARQL ou une construction
   inhabituelle pourrait en théorie passer au travers) — elle ne remplace
   pas une restriction en écriture côté Virtuoso lui-même, qui reste à
   vérifier.
3. **`POST /api/llm/` sans auth ni throttling**, détaillé dans
   *Architecture & flux de données* — consommation illimitée de
   `LLM_API_KEY` et injection possible d'un rôle `system` côté OpenAI via
   `history`. **Pas encore corrigé.**
4. **✅ Corrigé (2026-12-17) — Tailles de requête non bornées.**
   - `core/pagination.py:get_pagination` clampe désormais `page_size` entre
     `MIN_PAGE_SIZE=1` et `MAX_PAGE_SIZE=500` (avant : `pageSize=0` ou
     négatif faisait sauter `LIMIT`/`OFFSET` entièrement dans
     `add_limit_offset`, donc renvoyait tout sans pagination).
   - `ontologies/views.py` borne `level` entre 1 et `MAX_LEVEL=10` via
     `_parse_level`, et attrape l'erreur de `int()` pour renvoyer un 400 JSON
     (`{"error": "Invalid parameter", ...}`) au lieu de la page HTML 500 par
     défaut de Django constatée avec `?level=abc`.
5. *(fusionné dans le point 1 : REGEX ancrée en même temps que la validation
   des identifiants.)*
6. **Aucun test métier.** `core/tests.py` existe maintenant (9 tests,
   `SimpleTestCase`) mais ne couvre que les helpers de sécurité
   (`sparql_safety`, `is_read_only_query`) — purement unitaires, sans appel
   réseau. Les DAO eux-mêmes (requêtes SPARQL complexes, souvent déjà
   retouchées pour des problèmes de performance — voir les commentaires
   dans `qtls/dao.py` et `proteins/dao.py`) restent sans test, et toute
   modification s'y fait donc sans filet, et contre l'endpoint Virtuoso de
   production par défaut (cf. *Commandes clés*).
7. **✅ Corrigé (2026-12-17, partiellement) — pas de contrat d'API
   versionné.** Le frontend vit maintenant dans ce dépôt (`frontend/`, cf.
   *Stack technique*), ce qui supprime le risque de dérive entre deux
   dépôts qui ne se voient pas l'un l'autre. Mais le problème de fond
   reste : `drf-spectacular` génère bien un OpenAPI (`/api/openapi.json`),
   rien n'indique que le frontend le consomme plutôt que de coder les URLs
   en dur, donc un changement de forme de réponse côté DAO (ex. renommer
   une clé dans un dict retourné) peut toujours casser silencieusement le
   frontend sans qu'aucun des deux côtés ne le signale — un même PR touchant
   les deux ne le détecterait que par relecture manuelle, pas par CI.
   L'ancien dépôt `agrold-new-frontend` existe toujours sur GitHub, non
   archivé ; aucune décision prise sur son sort.
8. **`DJANGO_SECRET_KEY` avec fallback non sécurisé.** Si la variable
   d'environnement est absente en prod, `config/settings.py` retombe
   silencieusement sur `"insecure-dev-key-change-me"` plutôt que d'échouer
   au démarrage. `DJANGO_ALLOWED_HOSTS` défaute aussi à `*`.
9. **Détails d'erreur renvoyés au client.** `core/exceptions.py` renvoie
   `str(exc)` tel quel dans `{"error": "SPARQL query failed", "detail":
   ...}` — on l'a vu plus haut exposer le texte complet de la requête SPARQL
   générée et le message d'erreur Virtuoso brut. `llm/views.py` fait pareil
   avec les erreurs du provider LLM (`f"LLM request failed: {exc}"`).
10. **Dépendances obsolètes — confirmé avec `pip-audit -r
    backend/requirements.txt`, 20 vulnérabilités connues, résolu dans un
    venv jetable le 14/12/2026 :**
    - **Django** 4.2.30 (borne du projet : `<5.0`) — 9 avis (dont
      `PYSEC-2026-3717`, `PYSEC-2026-4035`) dont aucun n'est corrigé avant
      5.2.15+/6.0.6+ : la borne `<5.0` du `requirements.txt` empêche
      d'obtenir un correctif sans changer cette borne. Django 4.2 est hors
      support sécurité depuis avril 2026 (sortie le 2023-04-03 + 3 ans
      annoncés dans les release notes officielles) — nous sommes le
      14/12/2026, donc la fenêtre est déjà dépassée de ~8 mois, pas "à
      surveiller".
    - **djangorestframework** 3.14.0 (borne : `<3.15`) — 5 avis (dont
      CVE-2026-114136/114137/114138), corrigés seulement à partir de
      3.15.2, certains seulement en 3.17.2/3.18.2 : la borne actuelle ne
      peut recevoir aucun de ces correctifs.
    - **gunicorn** 21.2.0 (borne : `<22.0`) — 2 avis (`PYSEC-2026-1433`,
      `PYSEC-2026-1434`), corrigés en 22.0.0, hors de la borne du projet.
    - `drf-spectacular`, `SPARQLWrapper`, `requests`, `python-dotenv` : rien
      signalé par `pip-audit` au moment du test.
    Pas de politique de mise à jour ni de `pip-audit`/Dependabot visible
    dans le dépôt pour détecter ça automatiquement.
11. **⚠️ Mitigé côté code (2026-12-17), révocation en cours — secret GHCR
    committé en clair.** `frontend/argocd/vue-deployment.yaml` contenait
    un `Secret` Kubernetes (`.dockerconfigjson`) en base64, qui décodait
    en un vrai Personal Access Token GitHub (compte tiers, propriété de
    "Bill"). Base64 n'est pas du chiffrement : le credential était lisible
    par quiconque avait accès au dépôt. Identique dans le dépôt séparé
    `agrold-new-frontend`@`SparQL-LLM` (source de l'import, donc pas
    introduit par la fusion, seulement dupliqué par elle). Signalé par une
    revue Copilot sur la PR #2.
    **Fait** : le bloc `Secret` littéral a été retiré du manifeste dans
    cette PR, remplacé par des instructions de provisionnement hors Git
    (`kubectl create secret docker-registry` ou gestionnaire de secrets).
    **En cours** : Bill (propriétaire du token) s'est engagé (2026-12-17)
    à le révoquer, mais la révocation elle-même n'est pas encore
    effective — à vérifier avant de considérer ce point clos.
    **Reste à faire** : nettoyer le même fichier dans
    `agrold-new-frontend`@`SparQL-LLM` (hors périmètre de ce dépôt) ; le
    secret reste lisible dans l'historique Git des deux dépôts tant qu'il
    n'est pas réécrit (`git filter-repo` ou équivalent) — la révocation du
    token le rend inoffensif en attendant, sans effacer l'exposition
    passée.
12. **✅ Corrigé (2026-12-17) — 17 bugs frontend pré-existants signalés
    par une revue Copilot sur la PR #2**, hérités tels quels de
    `agrold-new-frontend`, pas introduits par l'import. Traités en deux
    PRs par sévérité, toutes deux mergées dans `main` :
    - **PR #3 (haute sévérité, 5 points + 1 trouvé en cours de route)** :
      XSS via `processHtmlResult`/`displayPublications`/`dispalyHeader`/
      `simpleDataDisplay`/`buildResultTable` dans `public/scripts/lib.js`
      (valeurs SPARQL/API injectées comme HTML exécutable) — fixé par un
      helper `escapeHtml()` appliqué à chaque valeur avant insertion ;
      interpolation de mot-clé dans un attribut `onclick` qui cassait la
      pagination sur guillemet/backslash (`public/scripts/search.js`) —
      remplacé par des closures `.on("click", ...)` ; boucle infinie
      possible via `MutationObserver` qui réécrivait l'attribut qu'il
      observait (`src/App.vue`) — gardé par une comparaison avant
      écriture ; imports de composables manquants
      (`useRoute`/`nextTick`/`onUnmounted`) faisant planter
      `/sparql-editor` (`src/views/SparqlEditor.vue`) — ajoutés ;
      remplacement de paramètres par sous-chaîne globale qui corrompait
      d'autres paramètres numériques (`src/views/SparqlEditor.vue`) —
      réécrit pour localiser chaque paramètre par position réelle dans le
      texte avant substitution, plutôt que par ordre du tableau.
    - **PR #4 (moyenne sévérité, 12 points)**, empilée sur #3 ; sa base
      n'a pas été retargetée automatiquement vers `main` après le merge de
      #3, donc ses commits ont atterri sur la branche de #3 et ont dû être
      rapatriés via une PR de rattrapage (**PR #5**) — à surveiller la
      prochaine fois qu'une PR empilée doit suivre sa base mergée :
      lien URI incomplet dans la modale (`lib.js`) — construit un `<a>`
      complet, texte brut si le schéma n'est pas http(s) ; colonne `IRI`
      des pathways non reconnue (`lib.js`, cf.
      `backend/pathways/dao.py:29`) — reconnaît `IRI` en plus de `URI` ;
      liens vers les anciennes routes JSP mortes (`lib.js`) — "(in
      Sparql)" réutilise le handoff `localStorage` déjà utilisé par le
      chat vers `/sparql-editor`, "(Visualize)" réutilise le mécanisme
      `.mdpre` de "(display)" ; pagination des résultats perdue dans le
      rendu en table à plat (`lib.js`/`search.js`) — `addNavButtonsADVS`
      cible maintenant l'élément réel (`#as-result`) au lieu d'un
      sélecteur YASR mort ; mauvaise accession protéine dans un motif de
      requête (`src/assets/scripts/querypatterns.ts`) — requête alignée
      sur son libellé ; course entre chargement async de script et
      initialisation YASR (`src/assets/scripts/utils.ts`,
      `AdvancedSearch.vue`) — `addPlugin()` renvoie une vraie Promise
      résolue au `onload`, plus de `setTimeout` arbitraire ; handler de
      fermeture de modale enregistré avant montage, et `ModalContext`/
      `SearchContext` jamais déclarés nulle part malgré leur usage dans
      tout `advanced-search/*.js` (`AdvancedSearchModal.vue`,
      `AdvancedSearchForm.vue`) — pont minimal choisi délibérément plutôt
      qu'une réécriture en Pinia (option discutée avec l'utilisateur) :
      `window.ModalContext`/`window.SearchContext` déclarés explicitement,
      `invoke`/`WaitingModal`/`graphicalInitialisation` exposés sur
      `window` (un `<script setup>` n'expose rien dessus par défaut,
      contrairement à un `<script>` classique), handler de fermeture
      déplacé dans `onMounted`/`onUnmounted` ; Swagger qui ne se
      réinitialisait pas au remontage de la route (`ApiDoc.vue`) —
      déplacé de `window.onload` vers `onMounted`/`onUnmounted` ; chat qui
      n'envoyait jamais l'historique de conversation alors que le backend
      l'accepte (`ChatPage.vue`) — `history` construit et envoyé ;
      sélecteur de format de résultats ignoré par le proxy
      (`SparqlEditor.vue`) — restreint à JSON pour l'endpoint AgroLD par
      défaut ; lien de catalogue vers une route inexistante
      (`SparqlEditor.vue`) — supprimé.
    Correctifs vérifiés par `npm run build` après chaque changement (pas
    de test automatisé sur ce frontend, cf. absence de suite de tests côté
    frontend) ; le pont `ModalContext`/`SearchContext` (le changement le
    plus profond de PR #4) n'a pu être vérifié qu'en relecture manuelle
    du flux, aucune session Claude-in-Chrome n'étant disponible pour un
    clic réel sur la recherche avancée au moment du correctif — à
    confirmer en test manuel si un comportement inattendu apparaît sur
    `/advanced-search`.
13. **✅ Corrigé (2026-12-18) — Advanced Search réellement cassé en local,
    trouvé en faisant tourner l'app pour de vrai (pas en relecture de
    code).** Trois bugs bloquaient toute recherche :
    - `addPlugin()` (`utils.ts`) exécutait son script `extend` *après* le
      chargement du script principal au lieu d'avant — régression
      introduite par le point 12 ci-dessus (commit `78fe1eb`) pour le
      seul appelant qui a besoin de l'ordre inverse
      (`AdvancedSearch.vue` définit `SPAR_QL_ENDPOINT_URL` et consorts
      via `extend` pour que `lib.js` les lise à son propre niveau
      racine) — `lib.js` plantait dès sa première ligne
      (`ReferenceError: SPAR_QL_ENDPOINT_URL is not defined`).
    - CORS : `lib.js` envoie toujours l'en-tête
      `ngrok-skip-browser-warning` (utile seulement derrière un tunnel
      ngrok), absent de la liste par défaut de `django-cors-headers` —
      chaque appel `/api/...` échouait en préflight
      (`HeaderDisallowedByPreflightResponse`), même en local sans ngrok.
      Ajouté à `CORS_ALLOW_HEADERS` dans `backend/config/settings.py`.
    - Conflit `window.jQuery` entre Bootstrap et knetmaps :
      `knetmaps-lib.min.js` embarque son propre jQuery (+ jQuery UI + un
      plugin jQuery pour cytoscape) et, en tant que script classique,
      remplace `window.jQuery`/`$` au chargement — ce qui vide les
      délégués `data-API` de Bootstrap (déjà câblés, dans `index.html`,
      contre le jQuery d'origine). Conséquence concrète : le menu
      déroulant "Filter by" (Gene/Protein/QTL/...) de la recherche
      avancée ne s'ouvrait plus du tout, et `$(...).modal is not a
      function` plantait sur chaque clic "(display)"/"(Visualize)".
      **Fix retenu** : charger `knetmaps-lib-nojquery.min.js` à la place
      (variante prévue par knetmaps pour les pages qui chargent déjà
      jQuery elles-mêmes) — corrige le menu et la modale, vérifié avec
      de vrais clics (y compris un aller-retour via la nav de l'app,
      Advanced Search → Home → Advanced Search, pour écarter un double
      enregistrement au remontage).
      **Piste rejetée** : recharger `bootstrap.min.js` une seconde fois
      après knetmaps — empire les choses : deux copies de Bootstrap,
      chacune avec son propre listener `document`, un clic ouvrant le
      menu et l'autre le refermant aussitôt (constaté seulement en
      testant avec de vrais clics, pas via le bypass JS utilisé au
      premier essai — voir *limite restante* ci-dessous).
      **Limite restante, non résolue** : `knetmaps.js` a besoin de
      `$.fn.cytoscape`, fourni uniquement par le jQuery embarqué de
      `knetmaps-lib.min.js` (pas la variante `-nojquery`) — l'onglet
      "View as graph" de la modale de résultat affiche désormais un
      graphe vide et lève `TypeError: $(...).cytoscape is not a
      function`. Un échange ciblé de `window.jQuery` (via
      `noConflict()`) autour du seul appel de rendu a été tenté puis
      écarté : cet appel a lieu au fond de callbacks asynchrones de
      cytoscape dans `knetmaps.js`, pas à un point d'entrée unique et
      maîtrisé côté code applicatif. Les autres onglets de la modale
      (Proteins, Pathways, Publications, Terms associated, Expression,
      See also) ne sont pas affectés.
      **Piste à évaluer (suivi, pas encore commencé) : KnetMaps a été
      repris et mis à jour par KnetMinerLegacy —
      https://github.com/KnetMinerLegacy/knetmaps.js. Occasion de tester
      une version plus récente pour voir si elle lève le conflit
      jQuery/cytoscape ci-dessus (ou au moins expose un point
      d'intégration plus propre que la variante `-nojquery`), avant de
      chercher un contournement plus invasif côté AgroLD.**
    **Leçon tirée** : un correctif vérifié uniquement par lecture de
    code ou par un bypass JS (appeler directement une fonction plutôt
    que simuler un vrai clic utilisateur) peut masquer une régression
    réelle — le point 12 ci-dessus avait justement signalé ne pas avoir
    pu tester `/advanced-search` avec de vrais clics ; c'est exactement
    ce qui a caché la régression `addPlugin()` jusqu'à ce qu'un test en
    conditions réelles (serveurs locaux + navigateur connecté) la
    révèle.
