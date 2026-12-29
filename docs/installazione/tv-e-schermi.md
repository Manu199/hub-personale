# QG su altre TV, tablet a muro e salvaschermo

[← Tutte le guide](README.md)

Funziona su tutto ciò che ha un browser aggiornato. È una schermata da guardare, senza password.

## 1. Crea il link

In QG: **Impostazioni → Home** → **Nuovo profilo** → scegli i riquadri → **Crea il link**. Copialo
subito: compare una volta sola. Chi lo possiede vede quei riquadri, quindi non condividerlo.

«La tua settimana» e «Tocca a te» riassumono solo i riquadri accesi in quel profilo: ore e spese restano fuori
finché non accendi anche quelli. I servizi del homelab hanno un pallino: verde attivo, rosso fermo, grigio da
controllare.

## 2. Aprilo sullo schermo

- **Smart TV con browser** (Samsung, LG…): apri il browser della TV, scrivi il link per intero e
  salvalo nei preferiti. I browser delle TV vecchie possono non riuscire ad aprirlo.
- **Google TV e Android TV:** installa un browser dal Play Store della TV e apri il link.
- **Fire TV Stick:** vedi [fire-tv-stick.md](fire-tv-stick.md).
- **Tablet a muro:** apri il link nel browser e, nelle impostazioni del tablet, allunga al massimo lo
  spegnimento dello schermo.
- **PC Windows a tutto schermo:** con Edge, sostituendo il link:

  ```powershell
  Start-Process msedge '--kiosk "https://qg.tuodominio.it/schermo#codice" --edge-kiosk-type=fullscreen'
  ```

  Si chiude con **Alt + F4**. Chiudi Edge prima di lanciarlo.

- **Salvaschermo o sfondo del PC:** serve un programma che mostri una pagina web, per esempio Lively
  Wallpaper. Dagli il link come indirizzo.

## Togliere uno schermo

**Impostazioni → Home → Togli il link**. **Crea un link nuovo** blocca quello di prima. Per spegnere uno
schermo senza toccare gli altri, dai a ognuno il suo profilo.
