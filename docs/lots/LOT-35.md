# Lot 35 — Programme Commando (2/3) : les débuffs

_15 déc. 2026. Demande : « rendre le fait de ne pas faire une séance très punitif, avec des relances tout le temps et des débuffs ». Choix : XP perdue et grade qui baisse, gage à la séance suivante, bandeau rouge et pastille, rattrapage sous 48 h._

## Les règles (recalculées depuis l'historique, rien n'est stocké)

| Séance prévue                             | Effet                                                                                |
| ----------------------------------------- | ------------------------------------------------------------------------------------ |
| Faite le jour même                        | +10 XP Commando                                                                      |
| Rattrapée le lendemain ou le surlendemain | +5 XP (une séance du même type en plus ce jour-là)                                   |
| Encore rattrapable (≤ 48 h)               | Bandeau rouge et pastille : « rattrape-la d'ici … au soir »                          |
| Ratée pour de bon                         | −20 XP, le grade peut baisser, gage de 25 burpees à la séance suivante (100 au plus) |

- **Grades** : Recrue (0), Soldat (100), Caporal (250), Sergent (450), Adjudant (700), Commando (1000). Ils montent et descendent avec l'XP Commando ; « en baisse » quand tu es sous ton meilleur grade.
- **Gage** payé dès qu'une séance est faite après la séance ratée.
- **Bandeau rouge** en haut d'Aujourd'hui à chaque ouverture, tant que ce n'est pas rattrapé ou payé ; grade et XP rappelés.
- **Pastille rouge** sur l'icône de l'appli (nombre de séances ratées non réglées), si le téléphone le permet (iPhone : notifications autorisées pour l'appli).
- **Grade et XP** dans l'onglet Plan, avec le grade suivant.
- **Pas de débuff** une semaine déclarée malade, ni quand une douleur gèle le plan.

## Pas fait

- Rappels quand l'appli est fermée : ils demandent un serveur (Supabase coupé). À décider à part.
- Une séance retirée d'un jour (Modifier la journée) n'est pas comptée comme ratée.

## Vérifié

- Tests : séance faite, rattrapée (pas avec une séance d'un autre type, pas avec celle du jour), à rattraper, ratée (XP, gage, grade en baisse, gage payé), plafond du gage, semaine malade, grades ; bandeau, gage, pastille.
