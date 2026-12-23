# Salvaschermo per Fire TV

[← Servizi di contorno](../README.md) · **[Guida passo per passo](../../docs/installazione/fire-tv-stick.md#come-salvaschermo-fire-os-7)**

Una piccola app Android che mostra solo la schermata di QG e fa da salvaschermo sulle Fire TV con Fire OS 7.
Il PC la costruisce e la installa da un container Docker: non serve Android Studio.

```powershell
powershell -ExecutionPolicy Bypass -File .\infra\fire-tv\fire-tv.ps1
```

| Azione        | Cosa fa                                                       |
| ------------- | ------------------------------------------------------------- |
| _(nessuna)_   | Costruisce, installa e chiede il link da mostrare             |
| `spegnimento` | Cambia dopo quante ore senza telecomando si spegne lo schermo |
| `ripristina`  | Rimette salvaschermo e tempi di Amazon e toglie l'app         |
| `costruisci`  | Costruisce soltanto l'app                                     |

La prima volta prepara gli strumenti (circa 800 MB) e può restare **qualche minuto senza scrivere niente**: è
normale.

## Com'è fatta

| File                  | Cosa contiene                                                          |
| --------------------- | ---------------------------------------------------------------------- |
| `fire-tv.ps1`         | Il comando da lanciare: prepara il container e gli passa l'azione      |
| `Dockerfile`          | Gli strumenti Android presi da Debian                                  |
| `build.sh`            | Compila e firma l'app                                                  |
| `install.sh`          | Parla con la TV: installa, imposta, ripristina                         |
| `src`, `res`          | Il codice Java e l'icona                                               |
| `.state` (non su Git) | Chiave di firma, app pronta e impostazioni di prima, per il ripristino |

Il link viene mandato alla TV durante l'installazione e non finisce nel file dell'app.
