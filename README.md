# Curva Pazza

Gioco della serie "Videogiochi della mia infanzia", genere runner di folle (porte che moltiplicano, scontri tra
gruppi). Parti da solo in mezzo allo stadio di notte: scegli le porte giuste (+, ×) e diventa una curva intera,
evita tornelli, transenne e palloni giganti, travolgi gli ultras rivali, abbatti l'arbitro (ogni 3 livelli) e
porta più gente possibile in cima ai gradoni: ogni gradino moltiplica i punti. Livelli infiniti, sempre più duri;
la partita finisce quando la curva si scioglie.

- `src/level.ts`: logica pura (generazione dei livelli con seme, folla su reticolo esagonale, porte, ostacoli con
  tetto alle vittime, scontri, arbitro, gradoni, autopilota). Gira senza grafica: `bun run sim`.
- `src/mathgen.ts`: i conti sulle porte, dal banale (3+4) al tosto (2⁶−7×8), sempre verificati.
- `src/human.ts`: la persona fatta in codice (faccia, vestiti, capelli) con uno scheletro rigido: anche, ginocchia,
  spalle, gomiti, petto, testa.
- `src/fans.ts`: ultras instanziati, corsa, pose da tifo, vestiti e colori della squadra nel vertex shader (migliaia
  di persone in poche draw call, due livelli di dettaglio).
- `src/stadium.ts`: stadio di notte (spalti con pubblico a cartoncini animati, fari, LED a bordo pista), porte,
  ostacoli, arbitro gigante, gradoni coi moltiplicatori.
- `src/fx.ts`: coriandoli, fumogeni, scintille, fuochi d'artificio.
- `src/audio.ts`: grancassa da curva e coro "oh" originale che si allarga con la folla, tutto Web Audio.
- `src/scores.ts`: classifica condivisa della serie (GAME = curva-pazza), punteggio = totale della partita.

```sh
bun run build   # dist/
bun run dev     # build + http://localhost:5361
bun run check   # typecheck
bun run sim     # 12 livelli giocati dal bot, senza grafica
```

Comandi: mouse (posizione orizzontale), ← → o A D, M audio, P pausa. Telefono: cursore nella barra sotto lo stadio.
Per i test: `?bot` (autopilota), `?play`, `?level=N`, `?n=N` (ultras iniziali), `?t=S` (salta avanti S secondi),
`?freeze`, `?team=N`, `?touch`, `?nobloom`, `?shot`.
