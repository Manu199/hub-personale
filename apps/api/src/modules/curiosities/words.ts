import type { DailyWord, WordLanguage } from '@qg/shared';

/**
 * Words of the day, one per line: `word | meaning | example | Italian translation`; in Punjabi
 * the word is followed by its Latin transcription. New words go at the end of a list.
 */
const EN = `
serendipity | il trovare qualcosa di bello per caso | We met by pure serendipity on a delayed train. | Ci siamo conosciuti per puro caso su un treno in ritardo.
to procrastinate | rimandare di continuo | Stop procrastinating and open the book. | Smetti di rimandare e apri il libro.
thorough | accurato, scrupoloso | She did a thorough check of the code. | Ha fatto un controllo accurato del codice.
to overcome | superare, vincere (un ostacolo) | He overcame his fear of flying. | Ha superato la paura di volare.
reliable | affidabile | This old car is surprisingly reliable. | Questa vecchia auto è sorprendentemente affidabile.
awkward | imbarazzante, goffo | There was an awkward silence. | Ci fu un silenzio imbarazzante.
to figure out | capire, arrivare a una soluzione | I can't figure out what went wrong. | Non riesco a capire che cosa sia andato storto.
eventually | alla fine, prima o poi (non «eventualmente») | Eventually the rain stopped. | Alla fine smise di piovere.
actually | in realtà (non «attualmente») | Actually, I have never been to London. | In realtà non sono mai stato a Londra.
willing | disposto, pronto a | Are you willing to help? | Sei disposto ad aiutare?
shortcut | scorciatoia | Learn the keyboard shortcuts. | Impara le scorciatoie da tastiera.
to achieve | raggiungere, ottenere (un obiettivo) | You can achieve a lot in an hour a day. | Con un'ora al giorno puoi ottenere molto.
overwhelmed | sopraffatto | I feel overwhelmed by all these emails. | Mi sento sopraffatto da tutte queste email.
nevertheless | ciò nonostante | It was late; nevertheless, we kept working. | Era tardi; ciò nonostante continuammo a lavorare.
to look forward to | non vedere l'ora di | I look forward to seeing you. | Non vedo l'ora di vederti.
insight | intuizione, comprensione profonda | The data gave us a useful insight. | I dati ci hanno dato un'intuizione utile.
to cope with | affrontare, far fronte a | She copes well with stress. | Affronta bene lo stress.
deadline | scadenza | The deadline is on Friday. | La scadenza è venerdì.
commute | tragitto casa-lavoro | My commute takes forty minutes. | Il mio tragitto casa-lavoro dura quaranta minuti.
to enhance | migliorare, valorizzare | Salt enhances the flavour. | Il sale esalta il sapore.
flaw | difetto | The plan has one serious flaw. | Il piano ha un difetto serio.
to rely on | fare affidamento su | You can rely on me. | Puoi contare su di me.
bias | pregiudizio, distorsione | Every source has some bias. | Ogni fonte ha qualche distorsione.
to thrive | prosperare, dare il meglio | Some plants thrive in the shade. | Alcune piante prosperano all'ombra.
threshold | soglia | The alarm goes off above this threshold. | L'allarme scatta sopra questa soglia.
to struggle | fare fatica, lottare | Many students struggle with maths. | Molti studenti fanno fatica in matematica.
meaningful | significativo, che ha senso | They had a meaningful conversation. | Hanno avuto una conversazione significativa.
to acknowledge | riconoscere, ammettere | He acknowledged his mistake. | Ha ammesso il suo errore.
trade-off | compromesso tra due vantaggi | There is a trade-off between speed and quality. | C'è un compromesso tra velocità e qualità.
to postpone | rinviare | The match was postponed. | La partita è stata rinviata.
stubborn | testardo | He's as stubborn as a mule. | È testardo come un mulo.
to grasp | afferrare, comprendere | It took me a while to grasp the idea. | Ci ho messo un po' ad afferrare l'idea.
seldom | di rado | She seldom watches television. | Guarda di rado la televisione.
to wander | vagare, girovagare | We wandered through the old town. | Abbiamo girovagato per la città vecchia.
resilience | capacità di riprendersi | Resilience can be learned. | La capacità di riprendersi si può imparare.
to gather | raccogliere, radunare | They gathered around the fire. | Si radunarono attorno al fuoco.
cheerful | allegro | He is cheerful even on Mondays. | È allegro persino di lunedì.
to spare | avere in più; risparmiare | Can you spare five minutes? | Hai cinque minuti da dedicarmi?
dusk | crepuscolo, imbrunire | Bats come out at dusk. | I pipistrelli escono all'imbrunire.
to mislead | trarre in inganno | The headline misleads the reader. | Il titolo trae in inganno il lettore.
core | nucleo, parte centrale | Trust is at the core of teamwork. | La fiducia è al centro del lavoro di squadra.
to foster | favorire, incoraggiare | Good teachers foster curiosity. | I bravi insegnanti incoraggiano la curiosità.
likelihood | probabilità | The likelihood of rain is low. | La probabilità di pioggia è bassa.
to dwell on | rimuginare su | Don't dwell on the past. | Non rimuginare sul passato.
hindsight | il senno di poi | In hindsight, it was a good choice. | Con il senno di poi, è stata una buona scelta.
to tackle | affrontare (un problema) | Let's tackle the hardest task first. | Affrontiamo prima il compito più difficile.
ubiquitous | onnipresente | Smartphones are ubiquitous. | Gli smartphone sono onnipresenti.
to hinder | ostacolare | Noise hinders concentration. | Il rumore ostacola la concentrazione.
accurate | preciso, esatto | The forecast was accurate. | La previsione era esatta.
to vanish | svanire, sparire | The cat vanished into the garden. | Il gatto sparì nel giardino.
wisdom | saggezza | There is wisdom in old proverbs. | C'è saggezza nei vecchi proverbi.
to strive | impegnarsi, sforzarsi | We strive to improve every day. | Ci sforziamo di migliorare ogni giorno.
blunt | brusco, diretto; smussato | Let me be blunt: it won't work. | Sarò diretto: non funzionerà.
to unfold | svolgersi; aprire (ciò che è piegato) | He unfolded the map on the table. | Aprì la mappa sul tavolo.
sensible | sensato, ragionevole (non «sensibile») | Wear sensible shoes for the walk. | Metti scarpe adatte per la camminata.
to pretend | fingere (non «pretendere») | The children pretended to be asleep. | I bambini fingevano di dormire.
ordinary | comune, normale | It began as an ordinary day. | Iniziò come un giorno qualunque.
to borrow | prendere in prestito | May I borrow your pen? | Posso prendere in prestito la tua penna?
to lend | prestare, dare in prestito | Could you lend me ten euros? | Potresti prestarmi dieci euro?
gratitude | gratitudine | She wrote a letter of gratitude. | Scrisse una lettera di gratitudine.
`;

const ES = `
la madrugada | le ore tra mezzanotte e l'alba | Llegamos a las tres de la madrugada. | Siamo arrivati alle tre di notte.
la sobremesa | il tempo passato a chiacchierare a tavola dopo aver mangiato | La sobremesa duró dos horas. | Siamo rimasti a chiacchierare a tavola per due ore.
estrenar | usare o indossare per la prima volta | Hoy estreno zapatos. | Oggi metto per la prima volta le scarpe nuove.
embarazada | incinta (non «imbarazzata») | Mi hermana está embarazada. | Mia sorella è incinta.
el aceite | olio (non «aceto», che è «vinagre») | Echa un poco de aceite en la sartén. | Metti un po' d'olio nella padella.
largo | lungo (non «largo», che è «ancho») | El camino es largo. | Il cammino è lungo.
salir | uscire, partire (non «salire») | Salgo de casa a las ocho. | Esco di casa alle otto.
subir | salire (non «subire») | Subimos por la escalera. | Siamo saliti per le scale.
el burro | asino (il burro è «la mantequilla») | El burro lleva la carga. | L'asino porta il carico.
todavía | ancora | Todavía no he terminado. | Non ho ancora finito.
aprovechar | approfittare, sfruttare bene | Hay que aprovechar el tiempo. | Bisogna sfruttare bene il tempo.
el desarrollo | sviluppo | Trabaja en el desarrollo de programas. | Lavora nello sviluppo di programmi.
anteayer | l'altro ieri | Anteayer llovió mucho. | L'altro ieri ha piovuto molto.
echar de menos | sentire la mancanza di | Te echo de menos. | Mi manchi.
la pregunta | domanda | Tengo una pregunta. | Ho una domanda.
guardar | conservare, salvare (non «guardare») | Guarda el archivo antes de salir. | Salva il file prima di uscire.
mirar | guardare | Mira por la ventana. | Guarda dalla finestra.
el ordenador | computer (in America Latina «la computadora») | El ordenador no arranca. | Il computer non si avvia.
la mañana | mattina; «mañana» da solo significa domani | Mañana por la mañana voy al mercado. | Domani mattina vado al mercato.
quizás | forse | Quizás llueva esta tarde. | Forse pioverà questo pomeriggio.
lograr | riuscire a, ottenere | Logré abrir la puerta. | Sono riuscito ad aprire la porta.
el sueño | sogno; sonno | Tengo mucho sueño. | Ho molto sonno.
acordarse | ricordarsi | No me acuerdo de su nombre. | Non mi ricordo il suo nome.
la acera | marciapiede | Camina por la acera. | Cammina sul marciapiede.
caro | costoso | Este reloj es muy caro. | Questo orologio è molto costoso.
el éxito | successo (non «esito») | La película fue un éxito. | Il film è stato un successo.
contestar | rispondere (non «contestare») | Nadie contesta al teléfono. | Nessuno risponde al telefono.
el plátano | banana | Desayuno un plátano. | A colazione mangio una banana.
ojalá | magari, speriamo che (dall'arabo) | Ojalá venga mañana. | Speriamo che venga domani.
la almohada | cuscino (dall'arabo) | La almohada es muy blanda. | Il cuscino è molto morbido.
el alcalde | sindaco (dall'arabo «il giudice») | El alcalde inauguró la plaza. | Il sindaco ha inaugurato la piazza.
despacio | piano, lentamente | Habla más despacio, por favor. | Parla più lentamente, per favore.
enseñar | insegnare; mostrare | Enséñame las fotos. | Fammi vedere le foto.
el apellido | cognome | ¿Cuál es tu apellido? | Qual è il tuo cognome?
disfrutar | godersi | Disfruta de las vacaciones. | Goditi le vacanze.
la huella | impronta, traccia | Dejó huellas en la arena. | Lasciò impronte sulla sabbia.
madrugar | alzarsi molto presto | A quien madruga, Dios le ayuda. | Chi dorme non piglia pesci.
el atardecer | tramonto | Vimos el atardecer en la playa. | Abbiamo visto il tramonto in spiaggia.
conseguir | ottenere, riuscire | Conseguí dos entradas. | Ho trovato due biglietti.
la cuchara | cucchiaio | Falta una cuchara. | Manca un cucchiaio.
enfadarse | arrabbiarsi | No te enfades conmigo. | Non arrabbiarti con me.
el vaso | bicchiere (non «vaso») | Un vaso de agua, por favor. | Un bicchiere d'acqua, per favore.
la tienda | negozio; tenda da campeggio | La tienda cierra a las ocho. | Il negozio chiude alle otto.
equivocarse | sbagliarsi | Me equivoqué de calle. | Ho sbagliato strada.
el rato | un po' di tempo, momento | Espera un rato. | Aspetta un momento.
sin embargo | tuttavia | Es caro; sin embargo, vale la pena. | È caro; tuttavia ne vale la pena.
la lluvia | pioggia | Me gusta el olor de la lluvia. | Mi piace l'odore della pioggia.
averiguar | scoprire, informarsi | Voy a averiguar el precio. | Mi informo sul prezzo.
el cariño | affetto, tenerezza | Le tengo mucho cariño. | Gli sono molto affezionato.
tampoco | neanche, nemmeno | Yo tampoco lo sé. | Neanch'io lo so.
el puente | ponte (anche quello tra due feste) | En diciembre hay un puente largo. | A dicembre c'è un ponte lungo.
probar | provare, assaggiare | ¿Quieres probar la tortilla? | Vuoi assaggiare la tortilla?
la esquina | angolo della strada | Nos vemos en la esquina. | Ci vediamo all'angolo.
el rincón | angolo interno, cantuccio | Lee en un rincón de la sala. | Legge in un angolo del salotto.
apagar | spegnere | Apaga la luz. | Spegni la luce.
encender | accendere | Enciende la radio. | Accendi la radio.
la vergüenza | vergogna, imbarazzo | Me da vergüenza cantar. | Mi vergogno a cantare.
hacia | verso | Caminamos hacia el río. | Camminiamo verso il fiume.
el olvido | l'oblio, la dimenticanza | El pueblo cayó en el olvido. | Il paese cadde nell'oblio.
atreverse | osare | No me atrevo a saltar. | Non oso saltare.
`;

const IT = `
acume | finezza e prontezza d'ingegno | Ha risolto il caso con grande acume.
alacre | pronto e svelto nell'agire | Un lavoratore alacre finisce prima del tempo.
ameno | piacevole, che dà serenità | Ci fermammo in un luogo ameno, vicino al ruscello.
apotropaico | che allontana il malocchio o gli influssi maligni | Il cornetto rosso ha un valore apotropaico.
atavico | che viene dagli antenati, antichissimo | Quella del buio è una paura atavica.
beffardo | che si prende gioco con scherno | Mi guardò con un sorriso beffardo.
blando | debole, delicato | Fu una punizione piuttosto blanda.
bislacco | strano e un po' sconclusionato | Ebbe un'idea bislacca, ma funzionò.
cogente | che obbliga, stringente | Non c'è una ragione cogente per rimandare.
congettura | ipotesi fondata su indizi, non dimostrata | È solo una congettura, mancano le prove.
desueto | non più in uso | Il telegramma è un mezzo desueto.
diatriba | discussione lunga e aspra | La diatriba tra i vicini dura da anni.
dirimere | risolvere definitivamente (una lite, un dubbio) | Il giudice ha il compito di dirimere la controversia.
ecumenico | universale; che cerca di unire posizioni diverse | Fece un discorso ecumenico che accontentò tutti.
effimero | che dura pochissimo | La fama può essere effimera.
encomiabile | degno di lode | Ha mostrato un impegno encomiabile.
epitome | esempio che riassume in sé una qualità | Quella villa è l'epitome dell'eleganza.
esimere | liberare da un obbligo | Non posso esimermi dal ringraziarvi.
facondia | facilità ed eleganza nel parlare | L'avvocato era noto per la sua facondia.
fallace | che trae in inganno, illusorio | È un ragionamento fallace: la premessa è sbagliata.
foriero | che annuncia qualcosa in arrivo | Nubi nere, foriere di tempesta.
fugace | che passa in fretta | Si scambiarono uno sguardo fugace.
garrulo | che cinguetta; allegro e chiacchierone | Un gruppo garrulo di studenti riempì il tram.
icastico | che rappresenta con efficacia, in poche parole | Con una frase icastica descrisse tutta la situazione.
idiosincrasia | forte avversione personale | Ha un'idiosincrasia per le riunioni lunghe.
imperituro | che non morirà mai | Gli dobbiamo una gratitudine imperitura.
ineluttabile | che non si può evitare | Il cambiamento era ormai ineluttabile.
inveterato | radicato da molto tempo | È un fumatore inveterato.
iperbole | esagerazione voluta | «Muoio di fame» è un'iperbole.
lapalissiano | così evidente da essere ovvio | È una verità lapalissiana: se piove, ci si bagna.
lapidario | conciso e solenne, come inciso nella pietra | La sua risposta fu lapidaria: «No».
laconico | che usa pochissime parole | Mi rispose con un laconico «vedremo».
mellifluo | di una dolcezza falsa | Parlava con un tono mellifluo.
mendace | bugiardo, falso | Il testimone rilasciò una dichiarazione mendace.
meticoloso | attento a ogni minimo dettaglio | È meticoloso nel tenere i conti.
nefasto | che porta sventura, dannoso | La siccità ebbe effetti nefasti sul raccolto.
nitido | chiaro, ben definito | Conservo un ricordo nitido di quel giorno.
obsoleto | superato, invecchiato | Il programma è ormai obsoleto.
ossimoro | accostamento di due parole opposte | «Silenzio assordante» è un ossimoro.
palinsesto | programma delle trasmissioni; pergamena riscritta | Il nuovo palinsesto parte a settembre.
panacea | rimedio per tutti i mali | La tecnologia non è la panacea di ogni problema.
paradigma | modello di riferimento | Quella scoperta cambiò il paradigma della fisica.
parsimonia | uso misurato, moderazione nello spendere | Usa il sale con parsimonia.
pedissequo | che imita senza alcuna originalità | È una copia pedissequa dell'originale.
perentorio | che non ammette repliche | Ricevette un ordine perentorio.
perspicace | che capisce a fondo e in fretta | Una domanda perspicace sorprese il relatore.
pleonastico | superfluo, di troppo | «A me mi» contiene un pronome pleonastico.
procrastinare | rimandare a un altro momento | Non possiamo procrastinare ancora la decisione.
prolisso | troppo lungo nel parlare o nello scrivere | Il tema è corretto ma prolisso.
propedeutico | che prepara a studi successivi | Il corso di base è propedeutico a quello avanzato.
redivivo | tornato in vita o riapparso dopo molto tempo | Ecco il redivivo: non ti vedevo da anni!
refrattario | che resiste; insensibile a qualcosa | È refrattario a ogni consiglio.
reticente | che evita di dire ciò che sa | Il testimone apparve reticente.
sagace | acuto, dotato di intuito | Un commento sagace fece ridere tutti.
sinestesia | unione di sensazioni di sensi diversi | «Colore caldo» è una sinestesia.
solerte | che lavora con cura e prontezza | Un'impiegata solerte trovò subito la pratica.
tergiversare | prendere tempo con scuse per non decidere | Smetti di tergiversare e rispondi.
ubiquo | che si trova in più luoghi insieme | Lo smartphone è diventato un oggetto ubiquo.
velleitario | che mira a ciò che non può raggiungere | È un progetto velleitario, senza fondi né tempo.
vetusto | molto antico, venerabile | Entrammo in un vetusto palazzo del Trecento.
`;

const PA = `
ਸਤ ਸ੍ਰੀ ਅਕਾਲ | sat srī akāl | saluto: «vero è l'Eterno» (si usa per ciao e arrivederci) | ਸਤ ਸ੍ਰੀ ਅਕਾਲ, ਤੁਸੀਂ ਕਿਵੇਂ ਹੋ? | Salve, come sta?
ਪਾਣੀ | pāṇī | acqua | ਮੈਨੂੰ ਪਾਣੀ ਚਾਹੀਦਾ ਹੈ। | Ho bisogno di acqua.
ਘਰ | ghar | casa | ਮੈਂ ਘਰ ਜਾ ਰਿਹਾ ਹਾਂ। | Sto andando a casa (parla un uomo).
ਮਾਂ | mā̃ | mamma | ਮੇਰੀ ਮਾਂ ਘਰ ਹੈ। | Mia mamma è a casa.
ਪਿਤਾ | pitā | padre | ਮੇਰੇ ਪਿਤਾ ਜੀ ਕੰਮ ਕਰਦੇ ਹਨ। | Mio padre lavora.
ਭਰਾ | bharā | fratello | ਇਹ ਮੇਰਾ ਭਰਾ ਹੈ। | Questo è mio fratello.
ਭੈਣ | bhaiṇ | sorella | ਮੇਰੀ ਇੱਕ ਭੈਣ ਹੈ। | Ho una sorella.
ਦੋਸਤ | dost | amico | ਉਹ ਮੇਰਾ ਦੋਸਤ ਹੈ। | Lui è mio amico.
ਧੰਨਵਾਦ | dhannvād | grazie | ਤੁਹਾਡਾ ਬਹੁਤ ਧੰਨਵਾਦ। | La ringrazio molto.
ਹਾਂ | hā̃ | sì | ਹਾਂ ਜੀ, ਮੈਂ ਆਵਾਂਗਾ। | Sì, verrò (parla un uomo).
ਨਹੀਂ | nahī̃ | no, non | ਮੈਨੂੰ ਨਹੀਂ ਪਤਾ। | Non lo so.
ਰੋਟੀ | roṭī | pane piatto; per estensione, pasto | ਰੋਟੀ ਖਾ ਲਓ। | Mangiate!
ਦੁੱਧ | duddh | latte | ਬੱਚਾ ਦੁੱਧ ਪੀਂਦਾ ਹੈ। | Il bambino beve il latte.
ਚਾਹ | chāh | tè; anche desiderio | ਕੀ ਤੁਸੀਂ ਚਾਹ ਪੀਓਗੇ? | Beve un tè?
ਕਿਤਾਬ | kitāb | libro | ਇਹ ਕਿਤਾਬ ਚੰਗੀ ਹੈ। | Questo libro è bello.
ਸਕੂਲ | sakūl | scuola (dall'inglese «school») | ਬੱਚੇ ਸਕੂਲ ਜਾਂਦੇ ਹਨ। | I bambini vanno a scuola.
ਸੂਰਜ | sūraj | sole | ਸੂਰਜ ਚੜ੍ਹ ਗਿਆ ਹੈ। | Il sole è sorto.
ਚੰਦ | chand | luna | ਅੱਜ ਚੰਦ ਪੂਰਾ ਹੈ। | Oggi la luna è piena.
ਤਾਰਾ | tārā | stella | ਉਹ ਤਾਰਾ ਚਮਕਦਾ ਹੈ। | Quella stella brilla.
ਦਿਲ | dil | cuore | ਮੇਰਾ ਦਿਲ ਖੁਸ਼ ਹੈ। | Il mio cuore è felice.
ਅੱਖ | akkh | occhio | ਮੇਰੀ ਅੱਖ ਲਾਲ ਹੈ। | Il mio occhio è rosso.
ਹੱਥ | hatth | mano | ਹੱਥ ਧੋ ਲਓ। | Lavatevi le mani.
ਸਿਰ | sir | testa | ਮੇਰਾ ਸਿਰ ਦੁਖਦਾ ਹੈ। | Mi fa male la testa.
ਅੱਜ | ajj | oggi | ਅੱਜ ਸੋਮਵਾਰ ਹੈ। | Oggi è lunedì.
ਕੱਲ੍ਹ | kallh | domani, ma anche ieri: lo dice il verbo | ਮੈਂ ਕੱਲ੍ਹ ਆਵਾਂਗਾ। | Verrò domani (parla un uomo).
ਰਾਤ | rāt | notte | ਰਾਤ ਠੰਢੀ ਹੈ। | La notte è fredda.
ਦਿਨ | din | giorno | ਅੱਜ ਚੰਗਾ ਦਿਨ ਹੈ। | Oggi è una bella giornata.
ਸਵੇਰ | saver | mattina | ਸਵੇਰ ਹੋ ਗਈ ਹੈ। | È mattina.
ਸ਼ਾਮ | shām | sera | ਅਸੀਂ ਸ਼ਾਮ ਨੂੰ ਮਿਲਾਂਗੇ। | Ci incontreremo di sera.
ਕੰਮ | kamm | lavoro | ਮੈਨੂੰ ਬਹੁਤ ਕੰਮ ਹੈ। | Ho molto lavoro.
ਖੇਤ | khet | campo coltivato | ਕਿਸਾਨ ਖੇਤ ਵਿੱਚ ਹੈ। | Il contadino è nel campo.
ਪਿੰਡ | piṇḍ | villaggio, paese d'origine | ਮੇਰਾ ਪਿੰਡ ਛੋਟਾ ਹੈ। | Il mio villaggio è piccolo.
ਸ਼ਹਿਰ | shahir | città | ਇਹ ਸ਼ਹਿਰ ਵੱਡਾ ਹੈ। | Questa città è grande.
ਪੰਜਾਬ | panjāb | Punjab, «cinque acque»: la terra dei cinque fiumi | ਪੰਜਾਬ ਬਹੁਤ ਸੋਹਣਾ ਹੈ। | Il Punjab è molto bello.
ਦਰਿਆ | dariā | fiume | ਦਰਿਆ ਡੂੰਘਾ ਹੈ। | Il fiume è profondo.
ਮੀਂਹ | mī̃h | pioggia | ਮੀਂਹ ਪੈ ਰਿਹਾ ਹੈ। | Sta piovendo.
ਹਵਾ | havā | vento, aria | ਅੱਜ ਹਵਾ ਤੇਜ਼ ਹੈ। | Oggi il vento è forte.
ਰੁੱਖ | rukkh | albero | ਇਹ ਰੁੱਖ ਪੁਰਾਣਾ ਹੈ। | Questo albero è vecchio.
ਫੁੱਲ | phull | fiore | ਫੁੱਲ ਲਾਲ ਹੈ। | Il fiore è rosso.
ਕੁੱਤਾ | kuttā | cane | ਕੁੱਤਾ ਸੌਂ ਰਿਹਾ ਹੈ। | Il cane sta dormendo.
ਬਿੱਲੀ | billī | gatto | ਬਿੱਲੀ ਦੁੱਧ ਪੀਂਦੀ ਹੈ। | Il gatto beve il latte.
ਖੁਸ਼ੀ | khushī | felicità, gioia | ਮੈਨੂੰ ਬਹੁਤ ਖੁਸ਼ੀ ਹੋਈ। | Mi ha fatto molto piacere.
ਪਿਆਰ | piār | amore, affetto | ਮਾਂ ਦਾ ਪਿਆਰ ਵੱਡਾ ਹੈ। | L'amore di una mamma è grande.
ਸੱਚ | sachch | verità | ਸੱਚ ਬੋਲੋ। | Dite la verità.
ਨਾਂ | nā̃ | nome | ਤੁਹਾਡਾ ਨਾਂ ਕੀ ਹੈ? | Come si chiama?
ਭਾਸ਼ਾ | bhāshā | lingua (che si parla) | ਪੰਜਾਬੀ ਮੇਰੀ ਭਾਸ਼ਾ ਹੈ। | Il punjabi è la mia lingua.
ਸੋਹਣਾ | sohṇā | bello | ਇਹ ਘਰ ਸੋਹਣਾ ਹੈ। | Questa casa è bella.
ਵੱਡਾ | vaḍḍā | grande; anche maggiore d'età | ਉਹ ਮੇਰਾ ਵੱਡਾ ਭਰਾ ਹੈ। | Lui è il mio fratello maggiore.
ਛੋਟਾ | chhoṭā | piccolo | ਕਮਰਾ ਛੋਟਾ ਹੈ। | La stanza è piccola.
ਨਵਾਂ | navā̃ | nuovo | ਮੇਰਾ ਫ਼ੋਨ ਨਵਾਂ ਹੈ। | Il mio telefono è nuovo.
ਗਰਮ | garam | caldo | ਚਾਹ ਗਰਮ ਹੈ। | Il tè è caldo.
ਠੰਢਾ | ṭhaṇḍhā | freddo | ਪਾਣੀ ਠੰਢਾ ਹੈ। | L'acqua è fredda.
ਲੂਣ | lūṇ | sale | ਦਾਲ ਵਿੱਚ ਲੂਣ ਘੱਟ ਹੈ। | Nelle lenticchie c'è poco sale.
ਖੰਡ | khaṇḍ | zucchero | ਚਾਹ ਵਿੱਚ ਖੰਡ ਪਾਓ। | Mettete lo zucchero nel tè.
ਸਮਾਂ | samā̃ | tempo (che passa) | ਮੇਰੇ ਕੋਲ ਸਮਾਂ ਨਹੀਂ ਹੈ। | Non ho tempo.
ਰਾਹ | rāh | strada, cammino | ਇਹ ਰਾਹ ਲੰਮਾ ਹੈ। | Questa strada è lunga.
ਦਰਵਾਜ਼ਾ | darvāzā | porta | ਦਰਵਾਜ਼ਾ ਬੰਦ ਕਰੋ। | Chiudete la porta.
ਗੱਡੀ | gaḍḍī | automobile, veicolo | ਗੱਡੀ ਤੇਜ਼ ਚੱਲਦੀ ਹੈ। | L'auto va veloce.
ਸੇਵਾ | sevā | servizio disinteressato agli altri | ਸੇਵਾ ਕਰਨੀ ਚੰਗੀ ਗੱਲ ਹੈ। | Aiutare gli altri è una cosa buona.
ਚੜ੍ਹਦੀ ਕਲਾ | chaṛhdī kalā | spirito sempre alto, ottimismo anche nelle difficoltà | ਚੜ੍ਹਦੀ ਕਲਾ ਵਿੱਚ ਰਹੋ। | Restate sempre di buon animo.
`;

function parse(language: WordLanguage, lines: string): DailyWord[] {
  return lines
    .trim()
    .split('\n')
    .map((line) => {
      const fields = line.split('|').map((field) => field.trim());
      const [word = '', ...rest] = fields;
      const reading = language === 'pa' ? (rest.shift() ?? null) : null;
      const [meaning = '', example = '', translation = null] = rest;
      return { language, word, reading, meaning, example, translation };
    });
}

export const WORDS: Record<WordLanguage, DailyWord[]> = {
  en: parse('en', EN),
  es: parse('es', ES),
  it: parse('it', IT),
  pa: parse('pa', PA),
};
