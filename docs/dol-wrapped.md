# DOL WRAPPED · Socle 28A

## Mise en service

L’aperçu est accessible depuis l’administration sur `/admin/wrapped`. Les scènes fictives tournent dans le navigateur. L’aperçu réel utilise les données du compte administrateur, la cérémonie ou une édition dont le propriétaire a autorisé le partage. Le rôle admin ne confère pas d’accès aux résultats privés d’un autre membre.

Le rendu final est actif par défaut avec 28B et peut être suspendu par la variable serveur `DOL_WRAPPED_ENABLED=0`. Le bandeau d’accueil, les liens d’archive du compte, les API membres et le traitement planifié suivent ce réglage. Le cron quotidien existant peut préparer les instantanés et envoyer la notification interne. Il n’envoie aucun e-mail Wrapped. Une première visite membre autorisée rattrape aussi une préparation ou une finalisation manquée. L’ouverture dépend du calendrier serveur, quelle que soit l’heure de passage du cron.

Le 1er décembre ouvre le compte à rebours. Le 15 décembre à 00 h, heure de Paris, ouvre l’édition et fixe la borne exclusive du premier instantané. Le second instantané évolue au plus une fois par jour de Paris jusqu’à la fin de décembre. Le 1er janvier à 00 h clôt l’année écoulée. La date de calcul et la période effective sont affichées. L’édition 2026 n’impose aucune borne basse inventée. Les éditions suivantes commencent le 1er janvier à 00 h.

## Contrats pour 28B

- `src/lib/wrapped-calendar.ts` calcule le calendrier et la phase. `src/lib/wrapped-statistics.ts` porte les contrats `WrappedPersonal`, `WrappedCollective`, `WrappedChapter`, `WrappedProgress`, `WrappedMedia` et le calcul pur. Les IDs de chapitre sont stables.
- `GET /api/wrapped?edition=2026&view=personal|collective` renvoie `state`, `calendar` et, si disponible, `snapshot` avec `version`, `cutoff`, `refreshed`, `final`, `data` et `progress`. `member` désigne un propriétaire quand une édition a été partagée. `preview=1` est réservé à l’administration.
- `POST /api/wrapped` accepte les actions de propriétaire `share` avec `shared`, `chapter` avec un identifiant valide et `opened` après la révélation ou son passage volontaire. Chaque action exige `edition`. La lecture personnelle d’un autre membre est soumise à un nouveau contrôle de partage à chaque lecture. Une carte exportée en 28B pourra être diffusée hors du site par son propriétaire.
- `WrappedWorkspace` et `WrappedView` sont communs au mode test et à l’expérience membre. `wrapped-fixtures.ts` couvre les membres actifs, peu actifs, sans activité, les égalités et les métadonnées manquantes. La simulation du 15 décembre réinitialise localement l’ouverture. Les thèmes contrôlent la composition avec les palettes de pochette disponibles. Le lecteur charge les associations Deezer sur demande, et la carte est exportée localement en PNG 1080 × 1080.

## Calcul et sources

Les œuvres album utilisent la clé titre/artiste déjà utilisée dans les archives. Le Jukebox utilise l’identifiant Deezer du titre afin de ne pas confondre deux versions. Un tirage global constitue une proposition et un verdict par contributeur. Les bonus sur un même tirage et pour un même auteur sont dédupliqués, avec priorité au verdict principal dans la période. Une écoute supplémentaire ne constitue une proposition qu’après publication effective. Les verdicts datés peuvent contribuer à une autre édition que la proposition d’origine.

La compatibilité utilise l’écart moyen absolu des notes personnelles moyennes par album commun sur l’échelle réelle de 0 à 5. Un album commun suffit, avec la taille de l’échantillon affichée. La divergence individuelle compare les moyennes par œuvre des autres membres. Les classements partagent les places ex æquo. La controverse utilise l’écart-type population et exige deux notes ainsi qu’une dispersion non nulle. L’activité normalise les quatre catégories selon leurs maxima et renormalise les poids de 65/20/10/5 quand une catégorie est vide. Les créations de mèmes sont comptées séparément des réactions et commentaires, plafonnés à cinq par jour et par membre.

Les archives importées sans date de publication fiable sont exclues des totaux annuels et peuvent fournir des métadonnées aux œuvres. Les verdicts Jukebox existants sans date initiale sont utilisables uniquement quand leur publication appartient avec certitude à la période. Ils sont exclus des séries qui exigent un mois précis. Les valeurs précédentes des notes modifiées et des réactions ne sont pas reconstructibles. Les instantanés figent l’état réellement disponible au moment du calcul. Les échéances album s’appuient sur les sept jours du tirage pour les verdicts principaux dont les dates sont fiables. Les bonus et écoutes facultatives n’ont pas d’échéance. Le catalogue actuel ne fournit pas de durées album fiables. Les scores Wheely couvrent les records datés encore conservés et les jours de fin de partie enregistrés, avec couverture historique incomplète. Les auteurs anonymes et les données du Tribunal sont hors périmètre.

## Stockage et réparation

La migration crée les instantanés privés, les préférences, le journal des notifications et celui des réparations. Elle conserve désormais la date initiale des nouveaux verdicts Jukebox, sans reconstituer les dates anciennes. Les tables ont la RLS activée et les RPC Wrapped sont réservées au rôle serveur. L’écriture bloque les régressions de borne, finalise atomiquement et utilise une clef unique par édition et type d’instantané. Le journal de lancement assure au plus une notification par membre et par édition, même si le cron est rejoué.

Après activation, la réparation d’une archive exige un appel administrateur explicite `POST /api/wrapped` avec `action: "repair"`, `edition` et un `reason` obligatoire. Elle remplace l’instantané final dans la transaction qui journalise le motif et l’auteur. Elle ne modifie aucun événement d’origine.
