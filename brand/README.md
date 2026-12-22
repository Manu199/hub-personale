# QG · Quartier Generale: kit di identità

L'icona si chiama **Tre livelli**: diario, calendario e drive impilati come i piani dello stesso edificio. C'è in versione **light** (predefinita) e **dark**.

![Anteprima](anteprime/qg-brand-sheet.png)

## Cosa c'è nel pacchetto

```
icons/      icone dell'app, favicon e icone PWA (light e dark)
logo/       logo orizzontale, verticale e solo scritta, in SVG (testo già in tracciati) e PNG @2x
code/       qg-theme.css, QGLogo.tsx, tailwind.qg.js, site.webmanifest, head.html
anteprime/  scheda riassuntiva del marchio
```

### Icone (`icons/`)

| File | Uso |
|---|---|
| `icon-light.svg`, `icon-dark.svg` | Master vettoriali con angoli arrotondati |
| `icon-*-192.png`, `icon-*-512.png`, `icon-*-1024.png` | Icone PWA `any` e store |
| `icon-*-maskable-192.png`, `icon-*-maskable-512.png` | Icone PWA `maskable`: sfondo pieno, segno dentro la zona sicura |
| `apple-touch-icon-*.png` | 180×180 per iPhone/iPad (iOS arrotonda gli angoli da solo) |
| `favicon.svg` | Favicon unica che **cambia da sola** con il tema chiaro/scuro del sistema |
| `favicon-light.ico`, `favicon-dark.ico` | Favicon classiche 16/32/48 px, con il segno ingrandito per restare leggibile |

### Logo (`logo/`)

- `qg-logo-orizzontale-*`: per la barra in alto e la pagina di login
- `qg-logo-verticale-*`: per la schermata di avvio e la pagina "info"
- `qg-logo-scritta-*`: solo la scritta "Quartier Generale"

Usa la versione `light` su sfondi chiari e la `dark` su sfondi scuri. Lascia attorno al logo uno spazio libero pari almeno all'altezza di un livello.

## Palette

| Ruolo | Light | Dark |
|---|---|---|
| Livello alto | `#7FC6C0` | `#A8DCD6` |
| Livello medio / primario | `#1F6F78` | `#4FA39E` (primario: `#7FC6C0`) |
| Livello basso | `#0E3B43` | `#2A6E70` |
| Sfondo | `#F2F5F4` | `#060707` |
| Superficie (card) | `#FFFFFF` | `#101212` |
| Testo | `#0E2A2E` | `#EDF1F0` |
| Testo secondario | `#4A6266` | `#A3ACAA` |

Tutte le coppie testo/sfondo e i colori di stato (successo, errore, avviso, usati anche per le azioni su/giù) superano il contrasto WCAG AA (≥ 4.5:1) in entrambi i temi.

Font: **Geist** (600 per titoli e logo, 500 per etichette e pulsanti, 400 per il testo); **Fraunces** solo per saluti e titoli grandi; **Geist Mono** solo per codici e valori tecnici. Dettagli nella sezione Tipografia.

## Istruzioni per l'integrazione

Copia questa cartella nella radice del progetto come `brand/` e segui questi passi:

> Integra il kit di identità in `brand/` seguendo `brand/README.md`:
> 1. Copia `brand/icons/` in `apps/web/public/icons/` e `brand/code/site.webmanifest` in `apps/web/public/` (oppure riporta le stesse voci nella config di `vite-plugin-pwa`).
> 2. Incolla il contenuto di `brand/code/head.html` nell'`<head>` di `apps/web/index.html`.
> 3. Importa `brand/code/qg-theme.css` nel CSS globale e usa **solo** le variabili `--qg-*` per i colori di tutta l'interfaccia, niente colori scritti a mano.
> 4. Collega Tailwind ai token con `brand/code/tailwind.qg.js` (v3) o con il blocco `@theme` del README (v4).
> 5. Metti `QGLogo.tsx` in `apps/web/src/components/` e usalo nella sidebar, nella pagina di login e nella schermata di avvio.
> 6. Aggiungi nelle impostazioni un selettore del tema Chiaro / Scuro / Automatico che imposta `data-theme` su `<html>` (`"light"`, `"dark"` oppure nessun attributo per seguire il sistema), lo salva e lo applica prima del primo render per evitare il lampo bianco.
> 7. Font Geist e Geist Mono in self-hosting (pacchetti `@fontsource-variable/geist` e `@fontsource-variable/geist-mono`), niente Google Fonts.

### Tailwind v4 (`@theme`)

```css
@import "tailwindcss";
@import "../brand/code/qg-theme.css";
@custom-variant dark (&:where([data-theme="dark"], [data-theme="dark"] *));

@theme inline {
  --color-qg-bg: var(--qg-bg);
  --color-qg-surface: var(--qg-surface);
  --color-qg-surface-2: var(--qg-surface-2);
  --color-qg-border: var(--qg-border);
  --color-qg-text: var(--qg-text);
  --color-qg-muted: var(--qg-text-muted);
  --color-qg-primary: var(--qg-primary);
  --color-qg-primary-hover: var(--qg-primary-hover);
  --color-qg-on-primary: var(--qg-on-primary);
  --color-qg-primary-soft: var(--qg-primary-soft);
  --color-qg-success: var(--qg-success);
  --color-qg-danger: var(--qg-danger);
  --color-qg-warning: var(--qg-warning);
  --radius-qg: var(--qg-radius);
}
```

## Tipografia

| Ruolo | Font | Dove |
|---|---|---|
| Saluti e titoli grandi | **Fraunces** (500, asse `opsz` automatico) | "Buonasera", "Buongiorno", titoli di pagina grandi. Solo frasi brevi, da 28 px in su |
| Tutto il resto | **Geist** (400 testo, 500 etichette e pulsanti, 600 titoli piccoli) | Testo, impegni, diario, pulsanti, menu, logo |
| Numeri e codici | **Geist** con `tabular-nums`; **Geist Mono** solo per codici e valori tecnici | Prezzi, percentuali, orari, date, contatori |

Regole: testo base 16 px su mobile; Fraunces mai sotto i 24 px e mai per paragrafi, pulsanti o etichette; al massimo questi due font nell'app. Il logo usa Geist 600 (già convertito in tracciati nei file di `logo/`).

Pacchetti: `@fontsource-variable/geist`, `@fontsource-variable/geist-mono`, `@fontsource-variable/fraunces`.
