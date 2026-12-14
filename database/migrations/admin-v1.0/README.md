# MBY Consulting – Administration V1.0 – R04
**CANDIDAT CONSOLIDÉ PROTÉGÉ — SQL EXECUTION NOT AUTHORIZED — PRODUCTION NO-GO**
Ce package remplace le brouillon local Copilot après sauvegarde et contrôle SHA256. Ne pas exécuter les SQL, ne pas retirer les protections, ne pas committer. BR-DEPLOY-01 autorise seulement les lectures Production, pas cette migration.

Ordre de recette future (non autorisé à ce stade) : preflight 00/10/11/12 en lecture seule; comparaison fraîche avec sources; recette indépendante PG17 isolée; orchestrateur migration/00_structure_atomic_candidate.sql (8 composants 20–90, une transaction, garde et rollback); postflights 100/110/120; initialisation RBAC 130; provisionnement identité et MFA 150; budget 140 sur approbation indépendante. Les postflights 100/110 exigent le login désactivé. L'ordre de validation final après provisioning devra inclure de nouveaux contrôles d'identité.

Le fichier 00_structure_atomic_candidate.sql n'est PAS un script prêt à être exécuté; il contient une exception intentionnelle et ROLLBACK. Les huit composants sont des références bloquées, pas des lots indépendants. Les contraintes et droits font l'objet de contrôles statiques uniquement. Aucun changement de configuration, de rôles existants, de job ou de données n'est autorisé. Lire reports/missing-readonly-extractions.md pour les réserves réelles.

Les comptes TEST, sessions, facteurs MFA, audits, dépenses QA, secrets et données personnelles sont exclus. Le contrôle notifications Production est préservé; aucune garantie sur le worker Vercel. Le budget et les données métier historiques ne sont pas automatiquement copiés.

L'intégrateur local est livré à côté du dossier admin-v1.0 (hors repository); il exige le checkpoint Git initial et vérifie les 28 fichiers actuels par empreinte, effectue une sauvegarde et ne touche qu'au dossier de migration. Ne pas exécuter si une autre intervention est en cours.
