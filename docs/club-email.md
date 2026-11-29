# Notifications e-mail du club

1. Dans Brevo, vérifier le forfait Free, les autres usages du compte, puis la validation de l’expéditeur. Authentifier un domaine existant si Brevo le demande. Vérifier que l’envoi transactionnel est disponible avant de créer une clé API. Garder les achats de crédits et les options payantes désactivés.
2. Dans Vercel Production, renseigner `BREVO_API_KEY`, `BREVO_SENDER_EMAIL` et `BREVO_FREE_DAILY_AVAILABLE` avec la part quotidienne disponible après les autres usages (le plafond du club est 100, codes et tests compris). Générer deux secrets indépendants d’au moins 32 caractères pour `EMAIL_VERIFICATION_SECRET` et `CRON_SECRET`. Vérifier aussi `SUPABASE_SERVICE_ROLE_KEY`. Les valeurs restent dans Vercel.
3. Définir `CLUB_EMAIL_ENABLED=1` puis redéployer. Le Cron groupé appelle `/api/cron/club-email` pendant l’heure de 08 h UTC. Le panneau ADMIN affiche le dernier passage. Supabase continue de produire les rappels internes existants.
4. Confirmer son adresse dans Mon compte, ouvrir un aperçu dans ADMIN, puis déclencher un seul test vers l’adresse vérifiée de l’administrateur si autorisé. Activer les e-mails métier dans ADMIN après ce contrôle. Les types facultatifs sont désactivés jusqu’au choix de chaque membre.

Un succès Brevo indique que le message a été accepté. L’historique ne déduit ni livraison ni ouverture. Un résultat ambigu est signalé pour contrôle manuel dans Brevo, sans renvoi automatique. Un membre peut arrêter tous ses e-mails depuis Mon compte en retirant son adresse.
