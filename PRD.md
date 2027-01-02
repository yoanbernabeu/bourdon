# Bourdon — PRD

> Version 1.0 · 31 décembre 2026
> Statut : **app web**, qui remplace le plugin MPC (abandonné et supprimé le 31/12/2026). Première version codée, à revoir ensemble.
> Les décisions marquées ✅ viennent de Yoan ; le reste est une proposition.

## 1. Vision

Un instrument à drones dans le navigateur, joué avec une **Akai MIDImix** : six voix de synthèse qui sonnent en continu, deux tranches d'effets, et rien à préparer.

**Promesse** : ouvrir la page, brancher la console, monter un fader, le drone est là. On le sculpte ensuite à la main pendant 20 à 60 minutes.

Le geste de base est le fader, pas la note. Le temps se compte en secondes et en minutes : fondus lents, battements, dérives.

## 2. Décisions de cadrage

| Sujet | Décision |
|---|---|
| Support ✅ | **App web**, pas de plugin MPC |
| Stack ✅ | **Astro, TypeScript, Tailwind** ; Web Audio (AudioWorklet) et Web MIDI ; ni React ni Vue ; aucun serveur |
| Look ✅ | **Rétro-futuriste**, dans l'esprit du Minimoog et du Solar 42 |
| Source sonore ✅ | **Synthèse pure**, sauf le piano des skanks, enregistré (02/01/2027) |
| Console ✅ | **6 voix + 2 tranches d'effets** (7 = echo, 8 = space) |
| Usage ✅ | **Performance autonome** : aucune note tenue, aucune séquence |
| Harmonie ✅ | **Une fondamentale commune + un intervalle par voix** |
| Rythmique ✅ | **Page BEAT** : sub, percussions et découpage des drones, sans séquenceur à pas (31/12/2026, remplace « pas de boîte à rythmes ») |
| Nom ✅ | **Bourdon** |
| Navigateurs | Chrome et Edge. Safari : à la souris seulement, il ne gère pas le MIDI (non testé) |
| Langue de l'interface | Anglais |
| Licence | MIT (proposition) |

## 3. Akai MIDImix

Mapping d'usine, relevé et vérifié pour DubStemMix, canal MIDI 1.

| Contrôle | Message |
|---|---|
| Potards, tranches 1 à 8 (haut, milieu, bas) | CC 16-17-18 · 20-21-22 · 24-25-26 · 28-29-30 · 46-47-48 · 50-51-52 · 54-55-56 · 58-59-60 |
| Faders, tranches 1 à 8 | CC 19, 23, 27, 31, 49, 53, 57, 61 |
| Fader master | CC 62 |
| MUTE, tranche *i* | Note 1 + 3(*i*−1) |
| REC ARM, tranche *i* | Note 3 + 3(*i*−1) |
| BANK LEFT / BANK RIGHT / SOLO | Notes 25 / 26 / 27 |
| LED | Note On sur la note du bouton : 127 allumée, 0 éteinte |

## 4. Fonctionnalités

### 4.1 Une voix

Chaque voix est une paire d'oscillateurs ou de résonateurs, suivie d'un filtre, d'un mouvement lent et de deux envois (echo, space).

| Source | Caractère |
|---|---|
| **SAW** | Six dents de scie instables et deux impulsions à largeur mobile |
| **ORGAN** | Seize harmoniques par couche, qui gonflent et se déplacent chacune à leur rythme |
| **STRING** | Deux cordes frottées et pincées de temps en temps, chevalet courbe et caisse en bois, esprit tanpura |
| **AIR** | Souffle accordé sur cinq harmoniques, comme un chœur lointain |
| **BOWL** | Bol frotté, touché d'une mailloche toutes les 6 à 16 s ; douze tons inharmoniques par couche. BODY : du bol rond au gong sale |
| **REED** | Trois anches de laiton par couche sur un soufflet qui pousse puis tire, comme un harmonium. BODY : d'une anche douce à une anche nasillarde |
| **CHOIR** | Quatre chanteurs par côté, chacun son vibrato. BODY : la voyelle, de « ou » à « i » en passant par « a » |
| **HUM** | Transformateur : la note et surtout son octave. BODY : la tôle vibre, crépite, et un moteur se met à tourner |

Les quatre dernières datent du 02/01/2027 (`src/engine/sources.ts`). Les réglages, scènes et liens d'avant gardent leur son : ils sont convertis à la lecture.

Toutes passent par un filtre en échelle saturé, puis par un ensemble stéréo à quatre copies qui laisse les graves au centre. Sous 120 Hz environ, les drones sont en mono, et aucune voix n'a de composante continue.

### 4.2 Console : tranches 1 à 6 (voix)

| Contrôle | PLAY | TUNE | SOUND | MOVE |
|---|---|---|---|---|
| Potard haut | **COLOR** : sombre → brillant | **INTERVAL** | **SOURCE** | **MOVES** : ce qui bouge |
| Potard milieu | **MOTION** : quantité de dérive | **BEAT** : battement, 0 à 8 Hz | **BODY** : timbre propre à la source | **RATE** : 100 s par tour à 12 Hz |
| Potard bas | **SPACE** : envoi reverb | **OCTAVE** : −2 à +2 | **ECHO** : envoi delay | **DEPTH** : quantité, 0 par défaut |

Sur toutes les pages de voix :

- **Fader** : niveau de la voix.
- **MUTE** : fait disparaître ou revenir la voix en **fondu** (durée FADE, § 4.6), jamais en coupure sèche.
- **REC ARM maintenu** : **SWELL**, la voix s'ouvre lentement (niveau et brillance), puis redescend au relâchement.
- **SOLO maintenu + MUTE** : solo, en fondu aussi.

**MOVE** (31/12/2026) : chaque voix a son propre mouvement, qui agit sur une chose à la fois.

| MOVES | Effet |
|---|---|
| **COLOR** | Le filtre s'ouvre et se ferme |
| **LEVEL** | La voix respire |
| **PAN** | Elle traverse la pièce |
| **PITCH** | Du vibrato à la quinte, selon DEPTH |
| **BODY** | Le timbre propre à la source |
| **FOLD** | L'onde se replie sur elle-même : cuivre, puis verre |
| **VOWEL** | Une bouche qui va de « ou » à « i » |

FOLD et VOWEL gardent le niveau de la voix. Les six voix partent décalées. **SYNC** (à l'écran, enregistré dans la scène) cale les tours sur le tempo, du quart de beat à 64 beats. Un point de lumière montre le mouvement sur DEPTH, et sur COLOR ou BODY quand c'est eux qui bougent ; le hublot le montre aussi.

### 4.3 Console : tranches 7 et 8 (effets)

Elles gardent les mêmes fonctions sur toutes les pages, sauf SKANK et DUB, où elles pilotent l'écho et le ressort des skanks (§ 4.12).

| Contrôle | 7 — ECHO | 8 — SPACE |
|---|---|---|
| Potard haut | Temps | Durée |
| Potard milieu | Réinjection | Shimmer (octave dans la reverb) |
| Potard bas | Tonalité | Tonalité |
| Fader | Retour | Retour |
| MUTE | **HOLD** : la boucle tourne sans fin | **FREEZE** : la reverb se fige |
| REC ARM maintenu | **×2** : une octave plus haut | **BLOOM** : toutes les voix partent à fond dans la reverb |

### 4.4 Navigation et sécurité

- **BANK RIGHT** : page suivante (PLAY → TUNE → SOUND → MOVE → KIT → PATTERN → SKANK → DUB). **BANK LEFT** : retour à PLAY.
- **BANK LEFT + BANK RIGHT** : **PANIC**, fondu court vers le silence, effets vidés, voix en MUTE. À l'écran : le bouton Silence. À côté, **RESET** (écran seulement) : tous les réglages comme au premier jour et tous les niveaux à zéro, retours d'effets compris, en 1,5 s. Le master, MORPH et les scènes enregistrées restent. Le bouton devient UNDO pendant 12 s.
- **LED** : MUTE allumée = voix qu'on n'entend pas ; REC ARM allumée = geste en cours ; BANK gauche, droite ou les deux = page PLAY, TUNE ou SOUND ; l'une puis l'autre = MOVE ; aucune = KIT ; les deux qui clignotent = PATTERN ; la gauche seule qui clignote = SKANK ; la droite seule qui clignote = DUB.
- **Rattrapage des potards** : après un changement de page, un potard n'agit qu'une fois revenu à la valeur en cours. Aucun saut de son.
- **Fader master** : niveau général, suivi d'un limiteur de sécurité toujours actif.

### 4.5 Harmonie

- **Fondamentale (ROOT)** : une des douze notes, choisie sur le petit clavier à l'écran, au clavier de l'ordinateur (touches A W S E D F T G Y H U J d'un clavier QWERTY, au même endroit sur un AZERTY) ou sur n'importe quel clavier MIDI. Le registre se règle avec OCTAVE.
- **GLIDE** : changer de fondamentale fait glisser toutes les voix, de 0 à 60 s.
- **Intervalles** (potard cranté) :

| Intervalle | Rapport juste |
|---|---|
| Unisson | 1/1 |
| Seconde majeure | 9/8 |
| Tierce mineure | 6/5 |
| Tierce majeure | 5/4 |
| Quarte | 4/3 |
| Quinte | 3/2 |
| Sixte majeure | 5/3 |
| Septième harmonique | 7/4 |

- **TUNING** : JUST (par défaut) ou EQUAL, pour jouer avec d'autres instruments. En EQUAL, la septième devient mineure tempérée.
- **BEAT en hertz** : le battement garde la même vitesse dans le grave et dans l'aigu.

### 4.6 Mouvement

- **MOTION** dose par voix une dérive lente de la brillance, du corps, de la résonance, du niveau et du panoramique. Un attracteur de Lorenz par voix la conduit : il reste dans une humeur, puis bascule sans prévenir.
- **CROSS** (écran) : chaque voix module le timbre de la suivante à vitesse audio, dans l'esprit de la Lyra-8.
- Les dérives des voix sont indépendantes et ne se répètent pas de façon audible.
- **DRIFT** (écran) : vitesse générale, de quelques secondes à plusieurs minutes par cycle.
- **FADE** (écran) : durée des fondus de MUTE et SOLO, de 0,1 à 30 s, 4 s par défaut.

### 4.7 Rythmique : les pages KIT et PATTERN

**KIT** (cinquième page, ex-BEAT) dit comment ça sonne, **PATTERN** dit quand ça frappe (décision du 31/12/2026 : les deux pages faisaient doublon). Page KIT : Les drones continuent pendant qu'on y joue ; les tranches 7 et 8 gardent leurs effets.

| Tranche | Potard haut | Potard milieu | Potard bas | Fader |
|---|---|---|---|---|
| 1. **SUB** | **DIVIDE** : ÷1 à ÷6 | **TONE** : harmoniques | **DECAY** : longueur des notes frappées | Niveau |
| 2. **KICK** | **TUNE** : ±12 demi-tons | **PUNCH** : cœur (deux battements, sauf sur chaque temps ou à moins de 0,9 s) → club | **DECAY** | Niveau |
| 3. **TOM** | **TUNE** : ±12 demi-tons | **TONE** : peau rituelle → bois sur le cercle | **DECAY** | Niveau |
| 4. **METAL** | **TUNE** : ±12 demi-tons | **TONE** : gong → tôle → cloche | **DECAY** | Niveau |
| 5. **NOISE** | **TUNE** : ±12 demi-tons | **TONE** : grave → aigu | **DECAY** : tic → vapeur | Niveau |
| 6. **PULSE** | **EVERY** | **SHAPE** : gonflement → impact | **DUCK** : creux des drones et du sub à chaque kick | Profondeur du découpage des drones |

- **EVERY** (PULSE sur KIT ; au bout de chaque rangée sur PATTERN, où GRID suit les cases) : de 8 beats à la double croche, plus **OFFBEAT** (entre les temps) et **BACKBEAT** (temps 2 et 4). Toutes les divisions viennent d'une même horloge : des valeurs différentes se décalent puis se retrouvent, sans séquenceur à pas.
- **Couches** : chaque percussion réunit un corps accordé, une attaque et un bruit propre, puis passe par une petite pièce (premières réflexions, courte queue) et une saturation de bus.
- **Accord** : sub, kick, tom et metal suivent la fondamentale. Le sub divise la note située deux octaves au-dessus ; ÷3, ÷5 et ÷6 donnent d'autres notes qu'elle.
- **MUTE** : plus de nouvelle frappe, la résonance finit. **SOLO** : entre les cinq sons.
- **REC ARM** : **HIT**, frappe à la main, même en MUTE. Sur PULSE : **DOUBLE**, deux fois plus vite tant qu'on tient.
- **TEMPO** : 30 à 180 BPM, avec tap tempo (bouton ou touche B).
- **CHANCE** : saute des frappes de tom, metal et noise, et varie leur force. Le sub et le kick tiennent toujours le temps. À 0 par défaut.
- **DRIVE** : saturation de tout le mélange, à côté de DRIFT et FADE.
- **Par défaut** : ambiance rituelle à 56 BPM, faders à zéro.
- **Retour au drone** (décision du 31/12/2026) : les styles (REGGAE, STEPPA, TECHNO…), la page SKANK, le piano, la guitare, les cuivres et les enregistrements réels sont retirés. Ils éloignaient Bourdon de la drone music. La version complète est gardée dans `archive/`. Une page SKANK, toute différente, est revenue le 02/01/2027 (§ 4.12).
- **Le tempo appartient à qui joue** : seule la première scène lancée après POWER règle le tempo. Ensuite, une scène garde le tempo en cours et y recale l'écho. Seuls TEMPO et TAP le changent.
- **Percussions** : un seul jeu, entièrement calculé. PUNCH et TONE bas donnent le cœur, la peau et la vapeur ; hauts, un kick, un bois sur le cercle et un charley, calculés à l'allumage avec trois prises par son.
- **Vu-mètres** : une colonne de lampes à côté de chaque fader (14 lampes de 3 dB, la 13e et la 14e en rouge) et une plus fine pour MASTER. Elle suit la page affichée : voix ou percussions. Sur PULSE, qui ne fait pas de son, elle montre de combien les drones sont repoussés.
- **Page PATTERN** : une grille de 16 pas sur quatre mesures et six rangées (sub, kick, tom, metal, noise, noise ouvert). Clic : ajouter ou enlever ; glisser vers le haut ou le bas : la force, de 1 à 9. On écrit dans les quatre mesures à la fois ou dans une seule ; une case pâle ne joue que dans certaines mesures. Au bout de chaque rangée, GRID suit les cases ; sinon le son frappe à intervalle régulier. CLEAR vide, ORIGINAL remet la grille d'origine, UNDO annule l'un ou l'autre.
- **MIDImix sur PATTERN** : MUTE = pas 1 à 8, REC ARM = pas 9 à 16, lampes allumées sur les coups, SOLO tenu + MUTE 1 à 6 choisit la rangée. Potards et faders restent ceux de KIT. Les deux lampes BANK clignotent.
- **Notes des drones** : huit cases, chacune avec sa note et sa durée, de 1 à 32 beats, ou OFF. Les six drones et le sub y glissent ensemble, en gardant leurs intervalles : l'accord se règle sur TUNE. Les notes sont gardées par rapport à la fondamentale : changer ROOT transpose toute la suite. Les percussions restent sur la fondamentale.
- **Scènes** : une scène enregistrée par le joueur garde sa grille et ses notes. Chaque scène d'usine apporte sa grille, affichée dès le clic ; un son que la scène fait taire garde sa ligne pendant le fondu. Elle éteint la suite de notes sans l'effacer. UNDO ramène la grille précédente.
- **Pas prévu** : horloge MIDI externe (décision du 31/12/2026, la MPC est hors du projet).

### 4.8 Écran

- **Un seul écran, miroir de la console**, entièrement jouable à la souris et au clavier. La **barre d'espace** lance et coupe le son.
- **Hublot central** : un anneau par voix. Ses vagues suivent la note (deux fois plus à l'octave), et ses deux brins glissent l'un sur l'autre à la vitesse réelle du battement. La reverb est la lueur du soleil, l'echo ses ondes.
- **Repère bleu** sur un potard : position physique d'un contrôle MIDImix qui n'a pas encore rejoint la valeur.
- **Le hublot est un pavé tactile**, à la souris comme au doigt : vers le haut le son s'ouvre, vers le bas il se ferme ; à droite il part au loin (reverb, echo), à gauche il se rapproche. On lâche : il revient doucement où il était. Un double-clic (ou double tap) garde le son à cet endroit, marqué par un anneau ; on peut alors le faire glisser, et un autre double-clic, ou Échap, le relâche. Rien n'est écrit dans les réglages (`src/app/pad.ts`).
- **Téléphone et tablette** (sous 1024 px de large, 31/12/2026) : la même façade, repliée en trois vues. **Pad** (hublot, scènes, clavier, six niveaux), **Console** (les tranches, à faire défiler de côté ; grille sur deux lignes de huit pas), **Settings** (glide, drive, tempo...). Debout ou couché. L'écran reste allumé tant que le son tourne, et l'iPhone joue même en mode silencieux. Le son exige une adresse https.
- À la souris : glisser verticalement, Maj pour plus de finesse, double-clic pour la valeur par défaut. Touches 1 à 6 : MUTE. Maj + 1 à 8 : scènes. R : enregistrement. B : tap tempo. P : autopilot. X : plein écran, où toute la façade grandit avec l'écran (bouton au bout de la barre en bois ; sur téléphone, dans Settings). Où le navigateur le refuse, l'app s'ajoute à l'écran d'accueil et s'ouvre sans barres (`public/bourdon.webmanifest`).

### 4.9 Démarrage et mémoire

- **POWER** lance le son et la connexion MIDI : le navigateur exige un clic.
- **Première ouverture** : « Pick a scene to begin ». Choisir une scène allume le son et la joue. Sans scène : faders à zéro, voix déjà accordées (fondamentale, quinte, octaves). Monter n'importe quel fader donne un son juste.
- **Réglages gardés** dans le navigateur et retrouvés à la visite suivante, avec une entrée en fondu.

### 4.10 Scènes ✅

Huit sessions prêtes à jouer, que l'on peut remplacer par les siennes.

| N° | Scène | Caractère |
|---|---|---|
| 1 | Cathedral | Orgue et chœur lointain dans une immense nef |
| 2 | Tanpura | Cordes entretenues sur une shruti box |
| 3 | Ritual | Cœur lent, chant grave et gongs |
| 4 | Deep sea | Sub, souffle et une voix qui chante au loin |
| 5 | Machine room | Drone techno à 126 BPM, transformateur et tôles |
| 6 | Solar wind | Souffle, voix lointaines et shimmer, sans grave ni rythme |
| 7 | Iron rain | Bols, gongs et tôles irrégulières |
| 8 | Night train | Drones découpés en rythme, harmonica au loin |

- **Lancer** : clic, Maj + chiffre, ou sur la MIDImix **SOLO maintenu + REC ARM**. Tant que SOLO est tenu, REC ARM montre la scène en cours.
- **MORPH** : durée du passage, de 1 à 180 s, 20 s par défaut ; 3 s si rien ne sonne. Une voix qui change de note ou de source se tait, change, puis revient. Les voix passent chacune leur tour : le son ne se vide jamais.
- **La main gagne** : un réglage touché pendant le passage reste au joueur.
- **Hors des scènes** : master, HOLD et FREEZE. Une reverb figée peut relier deux scènes.
- **SAVE** puis un numéro garde le son en cours ; le nom se modifie. **UNDO** annule pendant 12 s, **RESTORE** rend la scène d'origine.
- **AUTOPILOT** (02/01/2027), bouton ou touche P : le son évolue seul, sans fin. Deux ou trois gestes lents se chevauchent : une voix part et revient autre, la lumière monte ou baisse, une voix s'avance, la pièce change, la fondamentale va à une note voisine. Tous les vingt à trente gestes, il met le cap sur une autre scène, y compris celles du joueur, sans jamais la recopier.
  - **MORPH** règle l'allure : de quelques secondes à plusieurs minutes par geste, 8 s au moins.
  - **Jamais touchés** : tempo, master, HOLD, FREEZE, GLIDE, MUTE et SOLO. Pas de batterie si la scène de départ n'en a pas.
  - **La main gagne** : un réglage touché reste au joueur 4 minutes. Choisir une scène le fait repartir de là.
  - Arrêté, il finit son geste et laisse le son où il est. SILENCE et POWER l'arrêtent net. Un halo bleu marque chaque réglage qu'il tourne, et un voyant les pages de la console où ça se passe. La barre en bois dit ce qu'il fait (`src/app/autopilot.ts`).
- **SHARE** (01/01/2027) : un lien qui contient tout le son, à envoyer. Il porte le nom, les réglages, la grille et les notes, dans la partie de l'adresse que le navigateur n'envoie à aucun serveur (environ 300 caractères). Sur téléphone, la feuille de partage s'ouvre ; ailleurs, le lien est copié. Celui qui l'ouvre voit le nom et **PLAY IT** ; ses scènes et son réglage en cours ne changent pas avant ce clic, et rien ne remplace une scène sans SAVE. Un lien abîmé est refusé (`src/app/share.ts`). Hors du lien : master, HOLD, FREEZE, MORPH et la position du hublot.

### 4.11 Enregistrement ✅

Bouton RECORD ou touche R : tout ce qu'on entend, en WAV 24 bits stéréo, téléchargé à l'arrêt. Environ 1 Go par heure, 4 h au plus. Couper POWER termine l'enregistrement avec son fondu.

### 4.12 Skanks ✅

Page **SKANK** (demandée le 02/01/2027), pour mêler le dub steppa de sound system à la drone music. Six sons frappent le même accord (`src/engine/skanks.ts`, `src/engine/keys.ts`), à zéro par défaut.

| Tranche | Son |
|---|---|
| 1. **PIANO** | Vrai piano à queue, frappé fort et coupé net, dans l'esprit d'O.B.F ou d'Alpha & Omega. Treize notes du Salamander Grand Piano V3 (Alexander Holm, CC BY 3.0, à créditer), 0,4 Mo, préparées par `art/piano.mjs`. C'est le seul son enregistré de Bourdon ; un piano calculé le remplace tant qu'il n'est pas chargé |
| 2. **ORGAN** | Type Hammond : tirettes, percussion, clic des contacts, et une cabine Leslie : pavillon et tambour tournent sans arrêt, chacun à sa vitesse. Aucune saturation |
| 3. **RAZOR** | Pile de dents de scie, coupée net |
| 4. **SQUARE** | Petit clavier des années 80, creux et sec |
| 5. **ACID** | Le filtre fait tout |
| 6. **DUB CHORD** | Plus doux, fait pour l'écho |

- **Potards** : **RHYTHM**, **TONE**, **ECHO**. TONE ouvre le filtre sur toute sa course et creuse sa modulation à chaque coup ; il dose aussi le mordant du piano (haut-médium) et la vitesse de la Leslie, du tournoiement lent au trémolo. Fader, MUTE et SOLO comme ailleurs. **REC ARM = THROW** : un coup entier dans l'écho, même en MUTE.
- **RHYTHM**, du plus rare au plus serré : LONE, CALL, BACKBEAT, DOUBLE, TUMBLE, 3 3 2, OFFBEAT, BUBBLE, SKA, GALLOP, RUN. À 140 BPM, le skank steppa est BACKBEAT. **BUBBLE** est une pompe simple, jouée une octave plus bas.
- **CHORD** et **LENGTH**, dans la barre en bois : FIFTH, MINOR, MINOR 7, MINOR 9, SUS 4, MAJOR ; de la coupe sèche à l'accord tenu. L'accord part de la fondamentale, dans la justesse des drones, et suit leurs notes.
- Page **DUB** (8ᵉ page, `src/engine/dub.ts`, 02/01/2027) : pour chaque skank, **MOD** (OFF, PHASER, FLANGER, CHORUS, PAN, WAH), **RATE** et **DEPTH**. La modulation tourne aussi entre les coups.
- Sur les pages SKANK et DUB, les tranches 7 et 8 pilotent l'écho et le ressort **propres aux skanks** ; ailleurs, l'écho et la réverbe des drones. **DUB ECHO** : TIME calé sur le tempo (1/4 à 2 temps), REPEATS (jusqu'à l'auto-oscillation), TONE, HOLD, DOUBLE. **SPRING** : DECAY, DRIP (le claquement des spires), TONE, MUTE, CRASH (un coup sur le bac). Les répétitions de l'écho retombent un peu dans le ressort.
- PULSE ne hache pas les skanks, CHANCE n'enlève que les coups légers, et le hublot joue sur leur TONE et leur ECHO. Ils font partie des scènes et des liens ; les liens déjà envoyés restent lisibles. Les scènes d'usine les éteignent, AUTOPILOT n'y touche pas.

### 4.13 Tape : rejouer et retoucher une session (codé)

Défini le 02/01/2027. Codé : W5, soit le replay (bouton REPLAY, touche L), la bibliothèque, le fichier `.bourdon`, l'export WAV et le saut à un endroit de la prise. Codé aussi : W6, soit les playlists, NEXT (touche N), RETURN (C) et OVERDUB (O). Et W7, l'éditeur. Un lancement de scène est écrit geste par geste, avec un repère (nom et durée) dont l'éditeur fait un bloc ; les courbes ne sont pas allégées, la compression du fichier suffit (20 min d'autopilot et de scènes : 2,3 Mo). Une **prise** garde les gestes, pas le son : l'état de départ, puis tout ce qui a bougé, daté. Au replay, les potards tournent seuls et le moteur recalcule le son. On joue d'abord, on retouche ensuite : ce n'est pas un DAW.

**Usages** ✅ : finir un morceau, rejouer et prolonger une session en live, partager une session que l'autre peut reprendre en main.

**Enregistrer** ✅ : un seul bouton, RECORD. Il donne le WAV, comme aujourd'hui, **et** range une prise dans la bibliothèque. Son coupé, il s'arme (READY, voyant qui clignote) : on prépare ses réglages en silence, et la prise part avec le son, par une scène, POWER ou AUTOPILOT. Un second appui, ou REPLAY, le désarme.

| Geste | Sur la bande |
|---|---|
| Faders et potards | Courbe, allégée à la fin de la prise |
| MUTE, SOLO, HOLD, FREEZE, choix crantés | Paliers |
| THROW, CRASH, frappes | Impulsions |
| Lancement d'une scène | Un seul bloc, avec une copie de la scène et sa durée |
| Hublot | Une piste X/Y |
| Grille de batterie | Une copie à chaque modification |
| AUTOPILOT | Ce qu'il a fait, jamais ses tirages au sort |
| SILENCE, POWER | Repères ; POWER termine la prise |

Chaque geste est daté en secondes et en position rythmique.

- **Changer le tempo après coup** ✅ : les impulsions restent calées sur le rythme, les fondus gardent leur durée en secondes.
- **Master** ✅ : il fait partie de la prise et compte dans l'export. En live, il reste toujours à la main du joueur.

**Vue TAPE** ✅, séparée de la façade, en deux parties :

- **Bibliothèque** : les prises (nom, durée, date). Renommer, dupliquer, supprimer avec UNDO, importer, exporter. Tout reste dans le navigateur.
- **Éditeur** : une frise, avec les pistes voix 1 à 6, KIT, SKANK, ECHO / SPACE, SCÈNES et HUBLOT. Une piste se déplie en courbes ; seuls les réglages touchés apparaissent. Déplacer, effacer, couper, copier, lisser, étirer, caler les impulsions sur le tempo, annuler. Grand écran seulement ; sur téléphone, on enregistre, on relit et on gère la bibliothèque.

Précisions de W7 (02/01/2027) : EDIT ouvre une prise dans la frise. On sélectionne en glissant sur les pistes ; on déplace en glissant la sélection, avec Alt pour copier. Une scène se sélectionne d'un clic, avec tout ce qui a bougé pendant son arrivée. En plus de la liste ci-dessus : dessiner une courbe, la monter ou la descendre (flèches), retirer un temps de toutes les pistes, grille libre, au quart de temps, au temps ou à la mesure. Ce qu'on efface laisse une ligne droite entre ses deux bouts. Rien n'est écrit avant SAVE ; SAVE A COPY garde l'original.

**Playlist** ✅ : une suite ordonnée de prises. Chaque passage a son mode :

- **MORPH** : la fin d'une prise se fond dans le début de la suivante, comme deux scènes ;
- **WAIT** : le dernier son tient, et la suite part au signal du joueur. C'est le mode du live ;
- **STOP** : fondu de sortie, puis silence.

Précisions de W6 (02/01/2027) :

- Chaque passage a sa durée, de 1 à 180 s. En MORPH, les deux prises continuent de tourner pendant le passage. Une voix qui change de source ou de note se tait, change, puis revient, comme entre deux scènes.
- **Le rythme ne se perd pas** : si les deux prises sont en rythme, la suivante attend la mesure pour entrer, et le tempo glisse de l'une à l'autre de façon à tomber sur ses temps. Si le joueur tient le tempo, c'est le sien qui compte.
- Après un STOP, la suite attend aussi NEXT. La dernière prise a deux fins : HOLD, le son reste, ou STOP, fondu puis Power coupé.
- NEXT, ou PLAY sur une ligne, amène une prise à tout moment. La playlist se modifie pendant qu'elle joue.

La playlist pointe vers les prises : retoucher une prise la change partout. Supprimer une prise utilisée demande confirmation.

**La main gagne, ici aussi** : un réglage touché pendant le replay quitte la bande, les autres continuent. **RETURN** le rend à la bande, en douceur. En live, rien n'est écrit ; en **OVERDUB**, le geste remplace celui de la bande, dans une copie : la prise d'origine ne change jamais. L'overdub porte sur une prise seule, pas sur une playlist, et n'écrit pas le master. Un bouton momentané (THROW, SWELL) et le hublot reviennent à la bande dès qu'on les lâche. Les faders de la MIDImix ne sont pas motorisés : ils doivent rattraper la valeur avant d'agir.

**Importer et exporter** ✅ :

- **Fichier `.bourdon`** : une prise, ou une playlist avec toutes ses prises. Il contient le format, la version des réglages et celle du moteur.
- **WAV** : une prise ou une playlist, calculée sans la jouer. Un passage WAIT y prend une durée fixe, à choisir.
- **À l'import**, chaque valeur est vérifiée, un fichier abîmé ou trop gros est refusé, et rien n'est jamais remplacé : un doublon devient une copie.
- **Partager**, c'est envoyer le fichier : Bourdon n'a pas de serveur, et une longue prise ne tient sans doute pas dans un lien.

**Ordre** ✅ : rejouer (W5), puis le live (W6), puis l'éditeur (W7).

**Limites acceptées** :

- Même performance, mais pas le même fichier au bit près : phases et dérives dépendent de ce qui a sonné avant.
- En sautant au milieu, les réglages sont justes aussitôt ; les queues d'écho et de réverbe se reforment.
- Si le moteur change, une ancienne prise peut sonner un peu autrement. Le WAV reste la trace exacte.

**Pas prévu** : pistes audio, import de sons, plugins, piano roll, mixeur, compte en ligne.

## 5. Exigences

| Exigence | Cible | État au 31/12/2026 |
|---|---|---|
| CPU | Moins de 15 % d'un cœur | De 8 à 11 % avec six voix sur le Mac de Yoan |
| Endurance | 60 min sans décrochage | À vérifier en jouant |
| Propreté | Aucun clic au fader, MUTE, changement de page ou de source | Changement de source et MUTE testés |
| Niveau | Jamais au-dessus de −1 dBFS | Testé, tout à fond pendant 40 s |
| HOLD et FREEZE | Tiennent sans perdre de niveau | Testé sur 30 s |

## 6. Architecture

- `src/engine/` : le son. Aucune dépendance au navigateur, donc testable avec Node.
- `src/app/` : réglages, logique MIDImix, MIDI, audio, hublot.
- `src/components/`, `src/pages/play.astro` : la façade.
- `src/pages/index.astro`, `src/app/listen.ts` : la page d'accueil (`/`), en anglais comme l'instrument. Une section y présente les skanks et ouvre la scène « Steppa dub » (`src/app/steppa.ts`, le même lien que dans le README). Les huit scènes y jouent pour de vrai, avec le même moteur ; le hublot y est un pavé tactile, et la scène choisie s'envoie par lien ; rien n'y est enregistré. Chaque scène a sa photo, et l'une se fond dans l'autre comme les sons.
- `src/app/about.ts`, `src/components/Meta.astro` : ce que Bourdon dit de lui-même aux réseaux sociaux, aux moteurs de recherche et aux moteurs IA (balises, données structurées, questions de l'accueil, `/llms.txt`, `/robots.txt`, `/sitemap.xml`). Adresse publique : `https://bourdon.yoandev.co` (`astro.config.mjs`, ou la variable `SITE`). Cartes de partage : `art/cards.mjs`.
- `src/app/handoff.ts` : de l'accueil à l'instrument sans couper le son. La page n'est pas rechargée : son contenu est remplacé, et l'instrument reprend le moteur qui joue, le fondu en cours et la position du hublot. Le volume et le MORPH du joueur reviennent ; une scène qu'il a enregistrée au même numéro n'est pas touchée. Son coupé, les liens restent des liens ordinaires.
- `src/app/reel.ts`, `src/app/tape.ts` : la prise entière est confiée au moteur audio, qui date les gestes à l'enregistrement et les rejoue lui-même, car les minuteries de la page (50 ms pour un MORPH) sont trop grossières pour un skank et ralentissent quand l'onglet est caché. L'écran suit le son, jamais l'inverse. `shelf.ts` garde les prises dans IndexedDB (`localStorage` est trop petit), `file.ts` écrit et vérifie les fichiers `.bourdon`, `render.ts` calcule le WAV avec le même moteur dans un Worker, `library.ts` est la vue TAPE et `playlists.ts` ses playlists. Les passages se calculent aussi sur le fil audio (`cross.ts`) ; la page recopie les valeurs qu'il lui envoie 30 fois par seconde. `montage.ts` retouche une prise (chaque retouche en donne une nouvelle, d'où l'annulation) et `timeline.ts` est la frise. `overdub.ts` écrit les gestes du joueur dans une copie de la prise.
- `art/` : tout ce qui se voit et n'est pas du CSS. Les pièces de la façade modélisées dans Blender (`parts.py`), la peinture et le cadran (`flat.py`), l'usure et le ruban adhésif (`wear.py`), la mise en place dans `src/assets/` (`pack.py`), puis les photos de l'accueil : `front.mjs` relève la façade de l'app, `studio.py` monte la machine entière et la photographie, `photos.py` recadre. Les huit lieux : `fronts.mjs` relève la façade dans chaque scène, `lit.py` en isole ce qui brille, `places.py` bâtit les décors et photographie.
- Usure (31/12/2026) : l'objet a vécu. Elle se voit là où passent les doigts, jamais sous une valeur à lire.
- Façade (31/12/2026) : elle doit se lire comme un vrai objet d'époque. Pas d'effet d'écran : une valeur se lit sur une graduation éclairée, une fenêtre de verre fumé ou une aiguille.
- `src/assets/` : matières, potards, hublot et décor imprimé, générés avec Nano Banana 3 (Google) le 31/12/2026, puis recadrés et allégés.
- `tests/` : justesse, niveaux, fondus, effets, gestes de la console.

## 7. Jalons

| Jalon | Contenu | Terminé quand |
|---|---|---|
| **W1 — L'instrument** (codé) | 6 voix, 4 sources, effets, MIDImix et LED, écran | Yoan l'a joué avec sa MIDImix et validé le son |
| **W2 — BEAT** (codé) | Page BEAT, tempo, tap, DRIVE | Yoan l'a joué et validé |
| **W3 — Scènes et enregistrement** (codé) | 8 scènes, passage lent, WAV | Une improvisation enregistrée de bout en bout par Yoan |
| **W4 — Site** | Page de présentation, doc, fonctionnement hors ligne, mise en ligne | L'adresse publique marche |
| **W5 — Tape : rejouer** (codé) | Prises, replay, bibliothèque, fichier `.bourdon`, export WAV | Une session de 20 min, exportée puis importée dans un autre navigateur, se rejoue avec les mêmes gestes |
| **W6 — Tape : le live** (codé) | Playlist, MORPH / WAIT / STOP, reprise en main, RETURN, OVERDUB | Yoan a joué un set entier par-dessus une playlist, avec sa MIDImix |
| **W7 — Tape : l'éditeur** (codé) | Frise, courbes, blocs, copier-coller, calage, annuler | Yoan a fini un morceau sans rejouer la prise |

## 8. Points ouverts

1. **Liste des intervalles** : faut-il des couleurs plus tendues, comme la seconde mineure ou le triton ?
2. **SWELL** : à juger à l'usage face à un envoi momentané dans l'echo, le « throw » de DubStemMix.
3. **Équilibre des huit sources** : à régler à l'oreille.
