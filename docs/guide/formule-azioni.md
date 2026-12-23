# Formule per entrare e uscire dalle azioni

[← Pagina principale](../../README.md) · [Mercati in QG](funzioni.md#mercati)

Cosa fanno le **24 formule già in QG** e altre **regole pubblicate da trader e studiosi noti**, con la
formula, il significato e i punti deboli.

> **Leggi prima questo.** Sono informazioni per studiare, non consigli finanziari. «Noto» non vuol dire «fa
> guadagnare»: molte di queste regole hanno smesso di funzionare o non hanno mai battuto il mercato (vedi
> [Cosa dicono le prove](#cosa-dicono-le-prove)). Prima di usare soldi veri, provale sulla carta.

**Vai a:** [Le basi](#le-basi) · [Già in QG](#le-24-formule-già-in-qg) · [Altre entrate](#altre-formule-di-entrata) ·
[Uscite](#formule-di-uscita) · [Quanto comprare](#quanto-comprare) · [Esempio](#un-esempio-completo) ·
[Prove](#cosa-dicono-le-prove) · [Fonti](#fonti)

## In breve

- Un'operazione ha **tre parti**: quando entrare, quando uscire, quanto comprare. Le formule di QG danno solo
  la prima.
- L'uscita in perdita si decide **prima** di comprare. È la regola su cui quasi tutti questi autori concordano;
  Connors è l'eccezione.
- Le regole che seguono la tendenza (media a 10 mesi, momentum) hanno alle spalle più ricerche delle figure a
  candela.

## Le basi

| Sigla         | Significato                                                                                    |
| ------------- | ---------------------------------------------------------------------------------------------- |
| `O H L C`     | Apertura, massimo, minimo e chiusura dell'ultima seduta chiusa                                 |
| `O1 H1 L1 C1` | Gli stessi valori della seduta prima; `2` e `3` sono quelle ancora precedenti                  |
| Verde / rossa | Candela con `C > O` / con `C < O`                                                              |
| `SMA(n)`      | Media semplice delle ultime `n` chiusure                                                       |
| `EMA(n)`      | Media che dà più peso ai giorni recenti: `EMA = EMA di ieri + 2 / (n + 1) × (C − EMA di ieri)` |
| `TR`          | Il più grande tra `H − L`, `\|H − C1\|` e `\|L − C1\|`: quanto si è mosso il titolo            |
| `ATR(14)`     | Media del TR: `(ATR di ieri × 13 + TR) / 14`. Misura quanto si muove di solito in un giorno    |
| Stop          | Prezzo a cui vendi per limitare la perdita                                                     |
| `R`           | Quanto rischi: prezzo d'entrata − stop. Guadagnare «2R» è il doppio di quanto rischiavi        |

**BUY e SELL in QG.** BUY indica una possibile salita, SELL una possibile discesa. Se non possiedi il titolo, un
SELL vuol dire solo «non è il momento di comprare». Vendere allo scoperto è un'altra cosa: la perdita può
superare quanto hai investito.

## Le 24 formule già in QG

Sono in **Mercati → Segnali** e nella pagina di ogni titolo. QG controlla le candele giornaliere **chiuse** e
mostra un **livello**: il prezzo da superare il giorno dopo (al ribasso, da rompere) perché la figura sia
confermata. Se il prezzo non ci arriva, di solito la figura si ignora.

QG **non calcola lo stop**. L'uso comune è l'estremo opposto della figura: sotto il minimo per un BUY, sopra il
massimo per un SELL.

### Inversione: il movimento sembra girarsi

| Figura                 | Segnale | Formula                                                                 | Cosa racconta                                                         | Livello |
| ---------------------- | ------- | ----------------------------------------------------------------------- | --------------------------------------------------------------------- | ------- |
| **3DR**                | BUY     | ultima verde, le tre prima rosse                                        | Dopo tre giorni di discesa tornano i compratori                       | `H`     |
|                        | SELL    | ultima rossa, le tre prima verdi                                        | Dopo tre giorni di salita arrivano i venditori                        | `L`     |
| **Engulfing**          | BUY     | `C1 < O1`, `O < C1`, `C > O1`                                           | Il corpo verde copre tutto quello rosso del giorno prima              | `H`     |
|                        | SELL    | `C1 > O1`, `O > C1`, `C < O1`                                           | Il corpo rosso copre tutto quello verde                               | `L`     |
| **Key reversal**       | BUY     | `O < C1`, `L < L1`, `C > H1`                                            | Scende sotto il minimo di ieri e chiude sopra il massimo              | `H`     |
|                        | SELL    | `O > C1`, `H > H1`, `C < L1`                                            | Sale sopra il massimo di ieri e chiude sotto il minimo                | `L`     |
| **Opening reversal**   | BUY     | verde, `H < L1`                                                         | Apre con un vuoto in basso, ma recupera durante la giornata           | `H`     |
|                        | SELL    | rossa, `L > H1`                                                         | Apre con un vuoto in alto, ma perde terreno                           | `L`     |
| **Piercing line**      | BUY     | ieri rossa, `O < L1`, `H < H1`, `C` oltre metà del corpo di ieri        | Apre debole e recupera più di metà della perdita                      | `H`     |
| **Dark cloud cover**   | SELL    | ieri verde, `O > L1`, `H > H1`, `C` sotto metà del corpo di ieri        | Sale oltre ieri, poi perde più di metà del guadagno                   | `L`     |
| **21-C**               | BUY     | verde, `H > H1` e `H2`, `L < L1` e `L2`, `C1 < C2`                      | Una giornata ampia supera le due prima da entrambi i lati e chiude su | `H`     |
|                        | SELL    | rossa, `H > H1` e `H2`, `L < L1` e `L2`, `C1 > C2`                      | Come sopra, ma chiude giù                                             | `L`     |
| **Long tail reversal** | BUY     | verde, `L < L1 < L2`, ombra sotto più del doppio del corpo e dell'altra | I venditori spingono giù e vengono respinti                           | `H`     |
|                        | SELL    | rossa, `H > H1 > H2`, ombra sopra più del doppio del corpo e dell'altra | I compratori spingono su e vengono respinti                           | `L`     |

### Pausa: il mercato si ferma, poi sceglie

| Figura      | Segnale | Formula                                                 | Cosa racconta                                                                   | Livello |
| ----------- | ------- | ------------------------------------------------------- | ------------------------------------------------------------------------------- | ------- |
| **Harami**  | BUY     | ieri rossa, oggi verde tutta dentro il corpo di ieri    | La discesa perde forza                                                          | `H`     |
|             | SELL    | ieri verde, oggi rossa tutta dentro il corpo di ieri    | La salita perde forza                                                           | `L1`    |
| **BW-R**    | BUY     | rossa poi verde, `H < H1`, `L > L1`, `O > C1`, `C > O1` | Recupera tutto il corpo di ieri restando nel suo intervallo                     | `H1`    |
| **WB-R**    | SELL    | verde poi rossa, `H < H1`, `L > L1`, `O < C1`, `C < O1` | Il contrario di BW-R                                                            | `L1`    |
| **Boomer**  | BUY     | `H < H1 < H2` e `L > L1 > L2`                           | Due giorni sempre più stretti: conta il lato da cui esce. QG mostra entrambi    | `H`     |
|             | SELL    | la stessa                                               |                                                                                 | `L`     |
| **Hikkake** | BUY     | ieri dentro l'altro ieri, poi `H < H1` e `L < L1`       | Finta rottura al ribasso: chi ha venduto resta intrappolato se il prezzo risale | `H1`    |
|             | SELL    | ieri dentro l'altro ieri, poi `H > H1` e `L > L1`       | Finta rottura al rialzo                                                         | `L1`    |

### Forza della giornata

| Figura     | Segnale | Formula                                | Cosa racconta                                     | Livello |
| ---------- | ------- | -------------------------------------- | ------------------------------------------------- | ------- |
| **Bottom** | BUY     | `O = L`, `H > C`, ieri verde, `L > L1` | Dall'apertura non è mai sceso e tiene sopra ieri  | `H`     |
| **Top**    | SELL    | `O = H`, `L < C`, ieri rossa, `H < H1` | Dall'apertura non è mai salito e resta sotto ieri | `L`     |

### Quanto sono affidabili

Thomas Bulkowski ha contato quante volte alcune figure classiche portano davvero a un'inversione. Tra 50 e 55%
siamo vicini al lancio di una moneta.

| Figura               | Inversione riuscita | Nota                                |
| -------------------- | ------------------- | ----------------------------------- |
| Engulfing ribassista | 79%                 | Ma il movimento che segue dura poco |
| Piercing line        | 64%                 |                                     |
| Engulfing rialzista  | 63%                 |                                     |
| Dark cloud cover     | 60%                 |                                     |
| Harami rialzista     | 53%                 | Quasi casuale                       |
| Harami ribassista    | 47%                 | Più spesso la salita continua       |

Tre cose da sapere:

- «Inversione riuscita» **non** vuol dire guadagno: non conta quanto si muove dopo, né commissioni e tasse.
- Bulkowski guarda anche la tendenza prima della figura. **QG no**: controlla solo la forma delle candele, quindi
  può segnalare un'inversione dove non c'è nulla da invertire.
- Il dark cloud cover di QG è più largo di quello classico, che chiede un'apertura sopra la candela di ieri. Le
  percentuali quindi non valgono pari pari. Per le altre figure non ho trovato statistiche affidabili.

## Altre formule di entrata

**Non sono in QG**: qui c'è cosa fanno.

### Seguire la tendenza

Si compra ciò che già sale. Si sbaglia spesso, ma le poche operazioni giuste possono durare a lungo.

#### Rottura del canale (Richard Donchian, le «Tartarughe»)

```text
Entrata   il prezzo supera il massimo delle ultime 20 sedute (versione lenta: 55)
Uscita    il prezzo scende sotto il minimo delle ultime 10 sedute (versione lenta: 20)
Stop      entrata − 2 × ATR(20)
```

- **Chi:** nel 1983 Richard Dennis e William Eckhardt insegnarono queste regole a un gruppo di principianti, le
  Tartarughe. La versione veloce salta il segnale se quello prima era stato vincente.
- **Idea:** un nuovo massimo può essere l'inizio di una tendenza.
- **Limite:** nate per i future, non per le azioni. In una prova dal 1970 al 2009 il sistema rese moltissimo fino
  ai primi anni '90, poi in sostanza più nulla, e arrivò a perdere il 66% dal massimo.

#### Media a 10 mesi (Meb Faber)

```text
A fine mese:   prezzo > SMA(10 mesi)  →  dentro
               prezzo < SMA(10 mesi)  →  fuori, in liquidità
```

- **Idea:** stare fuori dalle grandi discese. Si guarda una volta al mese.
- **Prove:** su cinque classi di investimenti, dal 1973 al 2012, ha reso quasi quanto restare sempre dentro (10,5%
  contro 9,9% l'anno, senza contare costi e tasse), ma la perdita massima fu circa −9,5% invece di −46%.
- **Limite:** è pensata per **indici e fondi**, non per singole azioni. Nei mercati senza direzione entra ed esce a
  vuoto, e il numero 10 potrebbe essere stato scelto perché funzionava nel passato.

#### Doppio momentum (Gary Antonacci)

```text
1. Relativo:  tra più indici scegli quello salito di più negli ultimi 12 mesi
2. Assoluto:  compralo solo se ha reso più della liquidità; altrimenti resta fuori
```

- **Idea:** chi è salito nell'ultimo anno tende a continuare per un po'. Lo studio di Moskowitz, Ooi e Pedersen
  (2012) trova lo stesso effetto sui future di indici, valute, materie prime e titoli di Stato.
- **Limite:** arriva tardi nelle svolte improvvise.

#### Trend Template (Mark Minervini)

Un filtro: dice **quali** titoli guardare, non quando comprare. Devono valere tutte:

```text
C > SMA(50) > SMA(150) > SMA(200)
SMA(200) in salita da almeno un mese
C almeno 25–30% sopra il minimo di 52 settimane
C non oltre il 25% sotto il massimo di 52 settimane
Forza relativa alta rispetto agli altri titoli (di solito si usa 70 su 100)
```

- **Idea:** comprare solo titoli già forti, vicino ai massimi.
- **Limite:** quando il mercato gira, sono spesso i titoli che scendono più in fretta. Le fonti riportano sia 25% sia
  30% per la distanza dal minimo.

#### Rottura con volumi (William O'Neil)

```text
Entrata   C supera il massimo della base (settimane di prezzi laterali)
          e il volume è almeno il 40–50% sopra la media di 50 giorni
Stop      −7% o −8% dal prezzo d'acquisto, senza eccezioni
Obiettivo +20% o +25%
```

- **Idea:** il volume alto dice che stanno comprando i grandi investitori. Il metodo, CAN SLIM, guarda anche la
  crescita degli utili.
- **Limite:** riconoscere la «base» richiede occhio: due persone possono vederla in modo diverso.

#### Fasi del titolo (Stan Weinstein)

```text
Fase 2, si compra   il prezzo rompe la base verso l'alto, sopra una SMA(30 settimane) che sale, con volume forte
Fase 4, si sta fuori   il prezzo è sotto una SMA(30 settimane) che scende
```

- **Idea:** ogni titolo passa per base, salita, cima e discesa. Si sta dentro solo nella salita.
- **Limite:** la media è lenta, quindi si entra dopo l'inizio e si esce dopo la cima.

#### Incrocio MACD (Gerald Appel) e ADX (Welles Wilder)

```text
MACD     = EMA(12) − EMA(26)        Segnale = EMA(9) del MACD
Entrata    il MACD supera il Segnale
Filtro     ADX(14) > 25: c'è una tendenza.  ADX < 20: non c'è
```

- **Idea:** il MACD dice se la spinta aumenta, l'ADX se c'è una tendenza, senza dire in quale direzione.
- **Limite:** senza il filtro, nei periodi laterali il MACD dà molti segnali falsi.

### Comprare il ribasso

Si compra una debolezza breve dentro una salita lunga. Di solito si vince più spesso ma si guadagna poco a volta, e
una perdita grossa può cancellare molte vincite.

#### RSI a 2 giorni (Larry Connors)

```text
RSI(2)    = 100 − 100 / (1 + media dei rialzi / media dei ribassi)    sulle ultime 2 sedute
Entrata   C > SMA(200)  e  RSI(2) < 5   (versione più larga: < 10)
Uscita    C > SMA(5)
```

- **Idea:** in un titolo che sale da mesi, due o tre giorni brutti spesso rientrano.
- **Limite:** Connors **non usa stop**, perché nelle sue prove peggioravano i risultati. Su una singola azione, che
  può crollare per una notizia, è un rischio serio. È nata soprattutto per gli indici.

#### «Holy Grail» (Linda Raschke e Larry Connors)

```text
Condizione   ADX(14) > 30 e in salita, prezzo in rialzo
Attesa       il prezzo torna a toccare la EMA(20)
Entrata      supera il massimo della candela che l'ha toccata
Uscita       al massimo precedente, oppure stop che segue la EMA(20)
```

- **Idea:** entrare alla prima pausa di una tendenza forte. Il nome («Santo Graal») è ironico.
- **Limite:** la prima pausa a volte è la fine della tendenza.

#### Turtle Soup (Larry Connors e Linda Raschke)

```text
Condizione   nuovo minimo di 20 sedute, e il minimo precedente ha almeno 4 sedute
Entrata      il prezzo torna subito sopra il vecchio minimo
Stop         appena sotto il nuovo minimo
```

- **Idea:** il contrario delle Tartarughe: molte rotture sono finte, e chi c'è cascato deve ricomprare. È parente
  dell'Hikkake, già in QG.
- **Limite:** se la rottura è vera, compri all'inizio di un crollo. Lo stop qui è indispensabile.

### Aspettare lo scatto

Dopo giorni molto calmi arriva spesso un movimento ampio. La formula non dice **da che parte**.

| Regola                  | Autore         | Formula                                                                                                             | Uscita                                                   |
| ----------------------- | -------------- | ------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| **NR7**                 | Toby Crabel    | `H − L` è il più piccolo delle ultime 7 sedute. Si entra sopra `H` o sotto `L`                                      | Molto presto: fine giornata o prima chiusura in guadagno |
| **Squeeze**             | John Bollinger | Bande = `SMA(20) ± 2 × deviazione standard`, strette come il minimo di 6 mesi. Si entra quando `C` esce dalle bande | Ritorno dentro le bande o verso la media (scelta comune) |
| **Volatility breakout** | Larry Williams | Prezzo > apertura di oggi `+ 0,5 × (H − L)` di ieri                                                                 | Fine giornata o apertura dopo, con uno stop              |

**Limite:** le finte uscite sono frequenti. In una prova di Oxford Strat l'NR7, tolti i costi, da solo non bastava.
L'ultima regola richiede i prezzi durante la giornata. Del valore 0,5 non ho trovato una fonte diretta di Williams.

### Un semaforo prima di entrare: Impulse (Alexander Elder)

```text
Verde   EMA(13) sale  e  l'istogramma del MACD (MACD − Segnale) sale     →  vietato vendere allo scoperto
Rosso   EMA(13) scende  e  l'istogramma del MACD scende                  →  vietato comprare
Blu     i due non sono d'accordo                                         →  nessun divieto
```

Non dice quando comprare, ma quando **non** farlo. Elder guarda prima il grafico settimanale e poi quello
giornaliero: si compra solo se il settimanale sale.

## Formule di uscita

| Regola                  | Autore         | Formula                                                                                      | Quando ha senso                                  |
| ----------------------- | -------------- | -------------------------------------------------------------------------------------------- | ------------------------------------------------ |
| **Stop percentuale**    | William O'Neil | Entrata − 7% o 8%                                                                            | Semplice, ma uguale per titoli calmi e nervosi   |
| **Stop a 2 ATR**        | Tartarughe     | Entrata − `2 × ATR(20)`                                                                      | Si adatta a quanto si muove il titolo            |
| **Chandelier Exit**     | Chuck LeBeau   | Massimo di 22 sedute − `3 × ATR(22)`                                                         | Segue il prezzo e lascia correre i guadagni      |
| **Parabolic SAR**       | Welles Wilder  | `SAR = SAR prima + AF × (massimo raggiunto − SAR prima)`; `AF` parte da 0,02 e arriva a 0,20 | Solo con una tendenza chiara                     |
| **Minimo di 10 sedute** | Tartarughe     | Esci se il prezzo scende sotto il minimo di 10 sedute                                        | Con la rottura del canale                        |
| **Media a 5 giorni**    | Larry Connors  | Esci se `C > SMA(5)`                                                                         | Con gli acquisti sul ribasso                     |
| **Obiettivo fisso**     | William O'Neil | Entrata + 20% o 25%                                                                          | Quando vuoi incassare senza inseguire il massimo |
| **Uscita a tempo**      | Toby Crabel    | Esci dopo N giorni se non si muove                                                           | Con gli scatti di breve durata                   |

**Lo stop non è una garanzia.** Se il titolo apre molto più in basso, vendi al prezzo che trovi. Uno stop che segue
il prezzo si sposta solo verso l'alto, mai verso il basso.

## Quanto comprare

È la parte che decide se una serie sfortunata ti ferma o no.

**Rischio fisso per operazione** (Elder: al massimo il 2% del capitale; molti usano l'1%)

```text
Azioni = (capitale × percentuale di rischio) / (entrata − stop)
```

**Freno del mese** (Elder): se le perdite del mese, più il rischio delle posizioni aperte, arrivano al 6% del
capitale, niente nuove operazioni fino al mese dopo.

**Aspettativa** (resa nota da Van Tharp): quanto rende in media ogni operazione.

```text
Aspettativa = (% vincenti × guadagno medio) − (% perdenti × perdita media)
```

Con il 40% di vincenti da 2R e il 60% di perdenti da 1R: `0,40 × 2 − 0,60 × 1 = +0,2R`. Si può perdere più spesso di
quanto si vince e guadagnare lo stesso. Vale anche il contrario: con il 70% di vincenti da 0,3R e perdite da 1R,
`0,70 × 0,3 − 0,30 × 1 = −0,09R`.

## Un esempio completo

Numeri inventati, solo per vedere come si incastrano i pezzi. Capitale 5.000 €, rischio 1% (50 €).

| Passo       | Regola                           | Risultato                                |
| ----------- | -------------------------------- | ---------------------------------------- |
| 1. Filtro   | `C > SMA(200)`                   | Il titolo è in salita: si può guardare   |
| 2. Segnale  | Engulfing rialzista in QG        | Livello 20,00 €                          |
| 3. Entrata  | Il giorno dopo supera il livello | Compri a 20,00 €                         |
| 4. Stop     | Sotto il minimo della figura     | 18,50 €, quindi rischi 1,50 € per azione |
| 5. Quantità | `50 / 1,50`                      | 33 azioni, 660 € in tutto                |
| 6. Uscita   | Stop, oppure Chandelier Exit     | Perdita prevista allo stop: circa 50 €   |

A queste cifre pesano molto anche i costi: 5 € di commissione all'acquisto e 5 € alla vendita sono già un quinto del
rischio. In Italia i guadagni sulle azioni sono tassati al 26%.

## Cosa dicono le prove

- **Candele:** Marshall, Young e Rose le hanno provate sulle azioni del Dow Jones dal 1992 al 2002: chi le seguiva
  non batteva il mercato.
- **Medie e rotture:** in uno studio del 1992 di Brock, Lakonishok e LeBaron sembravano funzionare sul Dow Jones.
  Sullivan, Timmermann e White le hanno riprovate sui dieci anni dopo (1987–1996) e i risultati erano peggiori.
- **Fare trading ogni giorno:** in Brasile, sui future di borsa, ha perso soldi il 97% di chi ha continuato per più
  di 300 giorni. A Taiwan meno dell'1% riusciva a guadagnare in modo costante, tolti i costi.

**Perché succede:** provando molte formule sul passato, qualcuna sembra buona per caso; quando una regola diventa
famosa, il vantaggio tende a sparire; commissioni e tasse fanno il resto.

**Come provarne una senza farsi male:**

1. Scrivi la regola completa: entrata, uscita e quantità.
2. Segna su carta almeno 30–50 operazioni, anche quelle perse, senza cambiare la regola a metà.
3. Togli commissioni e tasse.
4. Confronta con la cosa più semplice: comprare un fondo sull'indice e non toccarlo.

## Quali si potrebbero aggiungere a QG

QG oggi legge apertura, massimo, minimo e chiusura delle ultime sedute.

| Cosa serve                              | Regole                                                                                           |
| --------------------------------------- | ------------------------------------------------------------------------------------------------ |
| Solo più storia (fino a un anno)        | Canale 20/55, RSI(2), NR7, Squeeze, Turtle Soup, Holy Grail, MACD, Impulse, Chandelier, stop ATR |
| Più storia e confronto con altri titoli | Trend Template, doppio momentum                                                                  |
| Anche i volumi                          | Rottura di O'Neil, fasi di Weinstein                                                             |
| Prezzi durante la giornata              | Volatility breakout                                                                              |

Le tre aggiunte più utili sarebbero il **filtro `SMA(200)`** sui segnali che ci sono già, lo **stop con ATR** accanto
al livello e il **calcolo della quantità**: completano le formule esistenti invece di aggiungere altri segnali.

## Fonti

Dove non ho potuto leggere il libro originale, la regola viene da una fonte che lo riassume.

| Argomento                      | Fonte                                                                                                                                                                                                                                                                                                                             |
| ------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tartarughe, Donchian           | [TurtleTrader](https://www.turtletrader.com/rules/), [prova 1970–2009](https://tradingwithrayner.com/wp-content/uploads/2014/11/turtle-strategy-revised.pdf)                                                                                                                                                                      |
| Media a 10 mesi                | [CXO Advisory su Faber](https://www.cxoadvisory.com/technical-trading/long-term-outperformance-from-trends-defined-by-moving-averages)                                                                                                                                                                                            |
| Momentum                       | [Moskowitz, Ooi e Pedersen, dati AQR](https://www.aqr.com/insights/datasets/time-series-momentum-factors-monthly), [Morningstar](<https://my.morningstar.com/my/news/136385/absolute-and-relative-momentum-a-primer-(part-1).aspx>)                                                                                               |
| Trend Template                 | [TradingView](https://www.tradingview.com/script/22JWROvE-Mark-Minervini-s-Trend-Template/)                                                                                                                                                                                                                                       |
| O'Neil                         | [AAII su CAN SLIM](https://www.aaii.com/journal/article/william-oneil-can-slim-approach-to-selecting-growth-stocks), [intervista](https://www.fool.com/specials/2002/06/20/foolcom-tmf-interview-bill-oneil-special.aspx), [volumi](https://www.luxalgo.com/library/concept/cup-with-handle-base/)                                |
| Weinstein                      | [LuxAlgo](https://www.luxalgo.com/library/concept/weinstein-stage-analysis.md)                                                                                                                                                                                                                                                    |
| ATR, ADX, SAR, MACD, Bollinger | [StockCharts ChartSchool](https://chartschool.stockcharts.com/)                                                                                                                                                                                                                                                                   |
| RSI(2), NR7                    | [RSI(2)](https://chartschool.stockcharts.com/table-of-contents/trading-strategies-and-models/trading-strategies/rsi-2), [NR7](https://chartschool.stockcharts.com/table-of-contents/trading-strategies-and-models/trading-strategies/narrow-range-day-nr7), [prova NR7](https://oxfordstrat.com/trading-strategies/narrow-range/) |
| Holy Grail, Turtle Soup        | [EBC](https://www.ebc.com/forex/holy-grail-trading-setup), [Technical Traders](https://technical.traders.com/tradersonline/display.asp?art=2414)                                                                                                                                                                                  |
| Volatility breakout            | [LuxAlgo](https://www.luxalgo.com/library/concept/volatility-breakout.md)                                                                                                                                                                                                                                                         |
| Elder                          | [Impulse](https://chartschool.stockcharts.com/table-of-contents/chart-analysis/chart-types/elder-impulse-system), [regola del 6%](https://www.incrediblecharts.com/trading/6_percent_rule.php)                                                                                                                                    |
| Chandelier Exit                | [ChartSchool](https://chartschool.stockcharts.com/table-of-contents/technical-indicators-and-overlays/technical-overlays/chandelier-exit)                                                                                                                                                                                         |
| Hikkake                        | [Wikipedia](https://en.wikipedia.org/wiki/Hikkake_pattern)                                                                                                                                                                                                                                                                        |
| Percentuali delle candele      | [Bulkowski, ThePatternSite](https://thepatternsite.com/BullEngulfing.html)                                                                                                                                                                                                                                                        |
| Prove sulle candele            | [Marshall, Young e Rose](https://ideas.repec.org/a/eee/jbfina/v30y2006i8p2303-2323.html), [riassunto CXO](https://www.cxoadvisory.com/technical-trading/candlesticks-fiddlesticks/)                                                                                                                                               |
| Prove su medie e rotture       | [Sullivan, Timmermann e White](https://www.fmg.ac.uk/publications/discussion-papers/data-snooping-technical-trading-rule-performance-and-bootstrap)                                                                                                                                                                               |
| Chi fa trading ogni giorno     | [Brasile](https://econpapers.repec.org/RePEc:spa:wpaper:2019wpecon47), [Taiwan](https://escholarship.org/uc/item/7k75v0qx)                                                                                                                                                                                                        |
