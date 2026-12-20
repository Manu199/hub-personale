import { FACT_TOPICS, type DailyFact, type FactTopic } from '@qg/shared';

/** Facts of the day, one per line: `title | text`. New ones go at the end of a topic. */
const BY_TOPIC: Record<FactTopic, string> = {
  storia: `
Cleopatra è più vicina a noi che alle piramidi | La piramide di Cheope fu costruita intorno al 2560 a.C., Cleopatra morì nel 30 a.C.: tra loro passano circa 2500 anni, più di quelli che separano la regina dallo sbarco sulla Luna.
La guerra più breve | Nel 1896 la guerra tra Regno Unito e Zanzibar durò meno di un'ora: secondo le stime, tra i 38 e i 45 minuti.
Oxford è più antica degli Aztechi | A Oxford si insegnava già nel 1096; Tenochtitlan, la capitale azteca, fu fondata solo intorno al 1325.
Il giorno che non c'è mai stato | In Italia al 4 ottobre 1582 seguì il 15 ottobre: con il calendario gregoriano si saltarono dieci giorni per rimettere le stagioni al loro posto.
Il sale e il salario | «Salario» viene dal latino salarium, parola legata al sale: indicava una somma data a soldati e funzionari. Che venissero pagati proprio in sale, invece, non è dimostrato.
La grande biblioteca di Baghdad | Tra l'VIII e il IX secolo, a Baghdad, studiosi di molte lingue tradussero in arabo le opere greche, persiane e indiane: molte arrivarono in Europa da lì.
Il telegrafo prima della lampadina | Nel 1866 un cavo sotto l'Atlantico collegava già in modo stabile Europa e America: tredici anni prima della lampadina di Edison.
Il Grand Trunk Road | Una delle strade più antiche dell'Asia attraversa il Punjab: collega da oltre duemila anni l'Afghanistan al Bengala.
Napoleone non era basso | Era alto circa 1,68 metri, nella media del suo tempo. L'equivoco nasce anche dalle vignette inglesi e dai pollici francesi, più lunghi di quelli britannici.
La prima donna con due Nobel | Marie Curie vinse il Nobel per la fisica nel 1903 e quello per la chimica nel 1911: è ancora l'unica persona premiata in due scienze diverse.
`,
  informatica: `
Il primo «bug» con le ali | Nel 1947 i tecnici del computer Harvard Mark II trovarono una falena in un relè e la incollarono nel registro. La parola «bug» per un guasto, però, si usava già.
La prima programmatrice | Nel 1843 Ada Lovelace pubblicò il procedimento per calcolare i numeri di Bernoulli con la macchina analitica di Babbage, che non fu mai costruita.
Perché il 1° gennaio 1970 | Molti sistemi contano il tempo in secondi da quella data, l'«epoca Unix». Nei sistemi a 32 bit il contatore finirà il 19 gennaio 2038.
QWERTY e le macchine da scrivere | La disposizione dei tasti che usiamo risale alle macchine da scrivere degli anni 1870: è rimasta per abitudine, non perché sia la più veloce.
Un byte non è sempre stato di 8 bit | Nei primi computer un byte poteva avere 6, 7 o 9 bit. Gli 8 si imposero negli anni Sessanta con l'IBM System/360.
Il Wi-Fi non è una sigla | «Wi-Fi» è un nome commerciale inventato nel 1999: non significa «Wireless Fidelity», anche se per un po' fu usato quello slogan.
0,1 + 0,2 non fa 0,3 | In quasi tutti i linguaggi il risultato è 0,30000000000000004: in binario 0,1 ha infinite cifre, come un terzo nei decimali, e va arrotondato.
Il primo sito è ancora online | Tim Berners-Lee lo pubblicò al CERN nel 1991: si trova all'indirizzo info.cern.ch e spiega che cos'è il World Wide Web.
La chiocciola delle email | Nel 1971 Ray Tomlinson scelse @ per separare l'utente dal computer perché non compariva mai nei nomi. In inglese si legge «at», cioè «presso».
Il problema della fermata | Nel 1936 Alan Turing dimostrò che nessun programma può stabilire, per qualunque altro programma, se prima o poi si fermerà.
`,
  matematica: `
Quanti modi ha un mazzo di carte | Le 52 carte si possono ordinare in circa 8 × 10⁶⁷ modi: un mazzo mescolato bene è quasi certamente in un ordine mai visto prima.
Il paradosso del compleanno | Bastano 23 persone perché la probabilità che due compiano gli anni lo stesso giorno superi il 50%. Con 70 si arriva al 99,9%.
Il trucco del 9 | Se la somma delle cifre di un numero è divisibile per 9, lo è anche il numero. Prova: 4 + 5 + 8 + 1 = 18, e 4581 = 9 × 509.
Piegare la carta fino alla Luna | Se potessi piegare a metà 42 volte un foglio spesso 0,1 mm, lo spessore supererebbe la distanza tra la Terra e la Luna.
Lo zero è arrivato tardi | I Romani non avevano un simbolo per lo zero. Le regole per calcolarci furono scritte in India da Brahmagupta nel 628.
Infiniti più grandi di altri | Nell'Ottocento Georg Cantor dimostrò che i numeri reali sono «di più» dei numeri interi, anche se entrambi sono infiniti.
Il piccolo Gauss | Si racconta che da bambino sommò subito i numeri da 1 a 100: 1 + 100, 2 + 99… sono 50 coppie da 101, cioè 5050.
L'ultimo teorema di Fermat | Nel 1637 Fermat scrisse di avere una dimostrazione troppo lunga per il margine del libro. Quella vera arrivò nel 1994 con Andrew Wiles.
Il problema di Monty Hall | Tre porte, un premio. Ne scegli una, il conduttore ne apre una vuota: cambiare porta porta la probabilità di vincere da 1/3 a 2/3.
Perché le celle delle api sono esagonali | Tra tutti i modi di dividere un piano in celle uguali, l'esagono usa meno perimetro, quindi meno cera. Fu dimostrato solo nel 1999.
`,
  scienza: `
Il miele quasi eterno | Contiene pochissima acqua ed è acido: i batteri non ci vivono. Ben chiuso, può restare commestibile per moltissimo tempo.
I polpi hanno tre cuori | Due pompano il sangue verso le branchie, uno verso il resto del corpo. Il sangue è blu, perché usa il rame invece del ferro.
L'acqua calda può gelare prima | In certe condizioni l'acqua calda sembra congelare più in fretta della fredda: è l'effetto Mpemba, ancora discusso dagli scienziati.
Le banane sono radioattive | Contengono potassio, e una piccola parte è potassio-40, radioattivo. La dose è minima e del tutto innocua.
Un fulmine è più caldo del Sole | L'aria attraversata da un fulmine arriva a circa 30.000 °C, cinque volte la temperatura della superficie del Sole.
Siamo fatti di vuoto | Se il nucleo di un atomo fosse una biglia al centro di uno stadio, gli elettroni si troverebbero sulle tribune più lontane.
Il vetro non cola | Le vetrate antiche più spesse in basso non si sono deformate: il vetro veniva prodotto così, irregolare, e montato con il lato pesante sotto.
Gli alberi e l'aria | Quasi tutta la massa di un albero non viene dal terreno ma dall'aria: è il carbonio dell'anidride carbonica.
Perché il cielo è blu | L'aria diffonde la luce blu molto più di quella rossa. Al tramonto la luce attraversa più aria, il blu si perde e resta il rosso.
Il DNA di una cellula è lungo due metri | È avvolto così stretto da stare in un nucleo di pochi millesimi di millimetro.
`,
  spazio: `
Su Venere un giorno dura più di un anno | Venere gira su sé stessa in 243 giorni terrestri, ma fa il giro del Sole in 225.
Le impronte sulla Luna | Senza vento né pioggia, quelle lasciate dagli astronauti dell'Apollo possono restare lì per milioni di anni.
La luce del Sole è «vecchia» di otto minuti | È il tempo che impiega per percorrere i circa 150 milioni di chilometri fino alla Terra.
Saturno galleggerebbe | La sua densità media è più bassa di quella dell'acqua: con una vasca abbastanza grande resterebbe a galla.
Il Sole è quasi tutto | Contiene circa il 99,8% della massa dell'intero sistema solare.
Voyager 1 parla ancora | Lanciata nel 1977, è l'oggetto costruito dall'uomo più lontano dalla Terra: un suo segnale impiega circa un giorno ad arrivare.
Il vulcano più alto | L'Olympus Mons, su Marte, è alto circa 22 km: due volte e mezza l'Everest.
Nello spazio nessun rumore | Il suono ha bisogno di qualcosa che vibri, come l'aria o l'acqua: nel vuoto non si propaga.
La Luna si allontana | Ogni anno è circa 3,8 centimetri più distante: lo misuriamo con i laser e gli specchi lasciati dalle missioni Apollo.
Sedici albe al giorno | La Stazione Spaziale Internazionale gira attorno alla Terra in circa 90 minuti: chi è a bordo vede un'alba ogni ora e mezza.
`,
  geografia: `
Il Paese con più laghi | Il Canada ha più laghi di tutti gli altri Paesi del mondo messi insieme, secondo le stime più citate.
La Russia e i fusi orari | Ne ha undici: quando a Kaliningrad ci si sveglia, in Kamčatka è già pomeriggio inoltrato.
Due Paesi dentro l'Italia | San Marino e Città del Vaticano sono interamente circondati dall'Italia. L'unico altro Stato così è il Lesotho, dentro il Sudafrica.
Il deserto più grande è di ghiaccio | Un deserto si definisce dalle poche precipitazioni: il più grande è l'Antartide, non il Sahara.
Istanbul sta su due continenti | Il Bosforo divide la città: una parte è in Europa, l'altra in Asia.
I cinque fiumi del Punjab | Il nome viene dal persiano panj, «cinque», e āb, «acqua»: Jhelum, Chenab, Ravi, Beas e Sutlej.
L'Everest cresce ancora | India ed Eurasia continuano a spingersi: la catena dell'Himalaya si alza di alcuni millimetri all'anno.
Il punto più profondo | L'Abisso Challenger, nella Fossa delle Marianne, scende a quasi 11 km: l'Everest ci starebbe dentro, con oltre 2 km d'acqua sopra.
L'Africa è più grande di come sembra | Le mappe più comuni ingrandiscono le terre vicine ai poli: la Groenlandia sembra grande come l'Africa, che invece è 14 volte più estesa.
Il lago più profondo | Il Bajkal, in Siberia, arriva a oltre 1600 metri e contiene circa un quinto dell'acqua dolce liquida di superficie del pianeta.
`,
  arte: `
La Gioconda non è su tela | Leonardo la dipinse su una tavola di pioppo, non su tela.
Van Gogh e le vendite | In vita vendette pochissimi quadri. Oggi i suoi dipinti sono tra i più costosi al mondo.
Beethoven e la Nona | Quando la diresse per la prima volta, nel 1824, era quasi del tutto sordo: lo fecero voltare verso il pubblico perché vedesse gli applausi.
Le statue greche erano colorate | Il marmo bianco che conosciamo è un effetto del tempo: in origine molte sculture erano dipinte con colori vivaci.
La Cappella Sistina non fu dipinta da sdraiati | Michelangelo lavorò in piedi, su un ponteggio, con la testa piegata all'indietro: se ne lamentò anche in una poesia.
Dante e l'italiano | Gran parte delle parole più usate oggi in italiano si trova già nella Divina Commedia, scritta nel Trecento.
Il furto che rese celebre la Gioconda | Nel 1911 l'italiano Vincenzo Peruggia la rubò dal Louvre: rimase nascosta per due anni e i giornali di tutto il mondo ne parlarono.
Il Tempio d'Oro di Amritsar | Ha quattro ingressi, uno per lato, per dire che è aperto a tutti. La sua cucina comune offre ogni giorno pasti gratuiti a decine di migliaia di persone.
Il blu più caro | Nel Rinascimento il blu oltremare si ricavava dai lapislazzuli dell'Afghanistan e poteva costare più dell'oro.
Don Chisciotte e il romanzo moderno | Pubblicato da Cervantes nel 1605, è spesso considerato il primo romanzo moderno ed è tra i libri più tradotti al mondo.
`,
};

const perTopic = FACT_TOPICS.map((topic) =>
  BY_TOPIC[topic]
    .trim()
    .split('\n')
    .map((line): DailyFact => {
      const [title = '', text = ''] = line.split('|').map((field) => field.trim());
      return { topic, title, text };
    }),
);

/** One topic after the other, so the same one never comes two days in a row. */
export const FACTS: DailyFact[] = Array.from(
  { length: Math.max(...perTopic.map((facts) => facts.length)) },
  (_, index) => perTopic.flatMap((facts) => facts[index] ?? []),
).flat();
