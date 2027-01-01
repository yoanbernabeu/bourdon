# Bourdon

Un instrument à drones dans le navigateur, à jouer avec une Akai MIDImix ou à la souris. Référence produit : `PRD.md`.

```sh
npm install
npm run dev      # http://localhost:4321 (accueil), /play (instrument)
npm test         # moteur sonore et logique de la MIDImix
npm run build    # site statique dans dist/
```

Mise en ligne : `npm run build`, puis `netlify deploy --prod --dir dist --no-build`. En-têtes et cache : `netlify.toml`.

1. Ouvrir la page dans **Chrome** ou **Edge**, brancher la MIDImix (mapping d'usine).
2. Choisir une scène (1 à 8) et accepter l'accès MIDI.
3. Jouer. **Record** enregistre en WAV, **Save** garde le son dans une scène, **Share** en fait un lien à envoyer.
