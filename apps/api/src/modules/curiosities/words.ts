import type { DailyWord, WordLanguage } from '@qg/shared';

/**
 * Words of the day, one per line: `word | meaning | example | Italian translation`; in Punjabi
 * the word is followed by its Latin transcription. New words go at the end of a list.
 * English and Italian are advanced, Punjabi literary (for native speakers); Spanish is
 * for learners.
 */
const EN = `
to obfuscate | rendere volutamente oscuro, confondere | The report obfuscates who made the decision. | Il rapporto rende volutamente oscuro chi abbia preso la decisione.
perfunctory | fatto per dovere, senza cura | He gave the contract a perfunctory glance. | Diede al contratto un'occhiata distratta.
to equivocate | parlare in modo ambiguo per non esporsi | Asked about the layoffs, she equivocated. | Interrogata sui licenziamenti, rispose in modo ambiguo.
sycophant | adulatore servile | The king was surrounded by sycophants. | Il re era circondato da adulatori.
recalcitrant | ribelle, che rifiuta di obbedire | The teacher faced a recalcitrant class. | L'insegnante affrontò una classe ribelle.
inchoate | appena abbozzato, non ancora formato | Her plans were still inchoate. | I suoi piani erano ancora in embrione.
quixotic | idealista e irrealizzabile | It was a quixotic attempt to end all wars. | Fu un tentativo donchisciottesco di mettere fine a tutte le guerre.
obdurate | inflessibile, sordo alle ragioni altrui | The committee remained obdurate. | La commissione rimase inflessibile.
pernicious | dannoso in modo lento e subdolo | Rumours can have a pernicious effect. | Le dicerie possono avere un effetto subdolamente dannoso.
lugubrious | triste in modo esagerato, lugubre | He announced it in a lugubrious voice. | Lo annunciò con voce lugubre.
to exacerbate | peggiorare, inasprire | Panic only exacerbated the crisis. | Il panico non fece che inasprire la crisi.
ineffable | che non si può esprimere a parole | She felt an ineffable sense of peace. | Provò un indicibile senso di pace.
truculent | aggressivo, pronto allo scontro (non «truculento») | A truculent customer demanded his money back. | Un cliente aggressivo pretese il rimborso.
to assuage | placare, alleviare | Nothing could assuage his guilt. | Nulla poteva placare il suo senso di colpa.
pusillanimous | vile, senza coraggio | It was a pusillanimous retreat. | Fu una ritirata da vili.
circumlocution | giro di parole | After much circumlocution, he said no. | Dopo tanti giri di parole, disse di no.
to excoriate | criticare con estrema durezza | Critics excoriated the film. | I critici stroncarono il film.
fastidious | esigente, pignolo (non «fastidioso») | He is fastidious about punctuation. | È pignolo sulla punteggiatura.
perspicacious | perspicace, che vede a fondo | A perspicacious reader will spot the clue. | Un lettore perspicace noterà l'indizio.
to vacillate | tentennare, oscillare tra due scelte | She vacillated between the two offers. | Tentennò tra le due offerte.
munificent | molto generoso | A munificent donor paid for the library. | Un donatore munifico pagò la biblioteca.
soporific | che fa venire sonno | The lecture was soporific. | La lezione era soporifera.
to abrogate | abolire formalmente | The treaty was abrogated in 1936. | Il trattato fu abrogato nel 1936.
intransigent | che non accetta compromessi | Both sides were intransigent. | Entrambe le parti erano intransigenti.
mendacity | tendenza a mentire, falsità | His mendacity finally cost him his job. | La sua falsità alla fine gli costò il posto.
to ameliorate | migliorare una situazione cattiva | New laws ameliorated working conditions. | Nuove leggi migliorarono le condizioni di lavoro.
egregious | clamoroso in senso negativo (non «egregio») | It was an egregious error. | Fu un errore madornale.
taciturn | taciturno, di poche parole | The guide was a taciturn man. | La guida era un uomo di poche parole.
to elucidate | chiarire, spiegare | Could you elucidate that last point? | Potrebbe chiarire quest'ultimo punto?
insidious | insidioso, che agisce di nascosto | Rust is an insidious enemy. | La ruggine è un nemico insidioso.
vicarious | vissuto attraverso un'altra persona | He took vicarious pleasure in her success. | Godeva del successo di lei come se fosse suo.
to mollify | calmare, rabbonire | The apology did not mollify her. | Le scuse non la rabbonirono.
spurious | falso, privo di fondamento | The argument rests on spurious data. | L'argomentazione si basa su dati infondati.
ostensibly | in apparenza, stando a ciò che si dichiara | He came ostensibly to help. | Venne, almeno in apparenza, per aiutare.
querulous | lamentoso | A querulous voice called from upstairs. | Una voce lamentosa chiamò dal piano di sopra.
to repudiate | respingere, rinnegare | She repudiated her earlier views. | Rinnegò le sue opinioni di un tempo.
idiosyncratic | del tutto personale, singolare | His filing system is idiosyncratic. | Il suo sistema di archiviazione è tutto suo.
acrimony | astio, asprezza | The meeting ended in acrimony. | La riunione finì con parole aspre.
to inculcate | inculcare con la ripetizione | They inculcated a love of reading in us. | Ci inculcarono l'amore per la lettura.
evanescent | che svanisce presto | The rainbow was beautiful but evanescent. | L'arcobaleno era bello ma evanescente.
dilatory | che tira per le lunghe | He used dilatory tactics to delay the trial. | Usò tattiche dilatorie per ritardare il processo.
sanguine | ottimista, fiducioso (non «sanguigno») | She is sanguine about the future. | È fiduciosa riguardo al futuro.
to disparage | sminuire, denigrare | Don't disparage your own work. | Non sminuire il tuo lavoro.
implacable | che non si lascia placare | They had become implacable enemies. | Erano diventati nemici implacabili.
juxtaposition | accostamento per contrasto | The juxtaposition of old and new works well. | L'accostamento di vecchio e nuovo funziona bene.
to prevaricate | rispondere in modo evasivo (non «prevaricare») | Stop prevaricating and answer me. | Smetti di essere evasivo e rispondimi.
surreptitious | fatto di nascosto | He took a surreptitious look at his phone. | Diede di nascosto un'occhiata al telefono.
magnanimous | generoso, soprattutto con chi ha perso | She was magnanimous in victory. | Fu magnanima nella vittoria.
to corroborate | confermare con altre prove | Two witnesses corroborated his story. | Due testimoni confermarono la sua versione.
anachronistic | fuori dal proprio tempo | The dress code feels anachronistic. | Quelle regole sull'abbigliamento sembrano anacronistiche.
esoteric | comprensibile a pochi | He writes about esoteric branches of maths. | Scrive di rami della matematica noti a pochi.
to galvanize | scuotere e spingere all'azione | The speech galvanized the crowd. | Il discorso scosse la folla.
parochial | di vedute ristrette, provinciale | It is a parochial view of history. | È una visione provinciale della storia.
veracity | veridicità | Nobody questioned the veracity of the letter. | Nessuno mise in dubbio la veridicità della lettera.
to supplant | soppiantare | Streaming has supplanted DVDs. | Lo streaming ha soppiantato i DVD.
conundrum | dilemma, rompicapo | We face an ethical conundrum. | Siamo di fronte a un dilemma etico.
bellicose | bellicoso | The bellicose tone alarmed the diplomats. | Il tono bellicoso allarmò i diplomatici.
to eschew | evitare di proposito, rifuggire | He eschews social media. | Rifugge dai social.
incontrovertible | inconfutabile | They found incontrovertible proof. | Trovarono una prova inconfutabile.
zeitgeist | spirito del tempo | The song captured the zeitgeist of the sixties. | La canzone colse lo spirito degli anni Sessanta.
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
abulico | privo di volontà e d'iniziativa | Dopo la sconfitta divenne abulico e svogliato.
acribia | scrupolo estremo nella ricerca | Ha ricostruito i fatti con acribia da filologo.
adamantino | puro e saldissimo, come il diamante | Era un uomo di onestà adamantina.
adusto | bruciato dal sole, inaridito | Attraversammo una pianura adusta e senza alberi.
afflato | ispirazione, soffio creativo | Nei suoi versi manca ogni afflato poetico.
albagia | superbia piena di boria | Trattava tutti con insopportabile albagia.
algido | gelido, anche nei modi | Ci accolse con un'algida cortesia.
anodino | che non prende posizione, insignificante | Il comunicato era vago e anodino.
apodittico | che si presenta come certo, senza bisogno di prove | Parla sempre in tono apodittico.
aporia | problema logico senza via d'uscita | Il suo ragionamento sfocia in un'aporia.
ascoso | nascosto (letterario) | Nel testo c'è un significato ascoso.
atarassia | serenità di chi non si lascia turbare | Gli epicurei cercavano l'atarassia.
callido | astuto, scaltro (letterario) | Con callida pazienza ottenne ciò che voleva.
cachinno | risata sguaiata e beffarda | Un cachinno interruppe l'oratore.
capzioso | ingannevole, fatto per trarre in errore | Era una domanda capziosa, un vero tranello.
caustico | sarcastico e pungente | Il critico chiuse con una battuta caustica.
chiosa | nota che spiega un passo; commento | Aggiunse una chiosa a margine del testo.
concione | discorso pubblico enfatico | Ci toccò ascoltare un'interminabile concione.
crasi | fusione di due elementi in uno | «Smog» è una crasi di «smoke» e «fog».
deliquio | svenimento | Alla notizia cadde in deliquio.
delibare | assaggiare appena; trattare di sfuggita | Delibò il vino prima di servirlo.
desumere | ricavare per ragionamento | Dal tono desumo che non sei d'accordo.
diuturno | che dura a lungo nel tempo | È il frutto di una fatica diuturna.
elucubrazione | riflessione lunga e troppo complicata | Lascia perdere queste elucubrazioni e agisci.
epigono | imitatore di un maestro, privo di originalità | Fu solo un modesto epigono di Leopardi.
ermeneutica | arte di interpretare i testi | L'ermeneutica biblica ha una lunga storia.
esiziale | che porta alla rovina | Quell'errore fu esiziale per l'azienda.
espungere | togliere da un testo | L'editore espunse due capitoli.
eziologia | studio delle cause, soprattutto delle malattie | L'eziologia del disturbo resta ignota.
fedifrago | che tradisce i patti | L'alleato fedifrago passò al nemico.
ferale | che porta morte o lutto | La ferale notizia giunse all'alba.
fescennino | licenzioso e mordace | Recitarono versi fescennini durante il banchetto.
gaglioffo | buono a nulla, furfante | Quel gaglioffo si è fatto prestare altri soldi.
icastica | arte di rappresentare la realtà con immagini vive | La sua prosa è un esempio di icastica.
ierocratico | che riguarda il potere dei sacerdoti | L'antico Egitto ebbe tratti ierocratici.
improbo | faticosissimo e poco gratificante | Riordinare l'archivio fu una fatica improba.
inane | inutile, vano | Fu un tentativo inane di salvare la nave.
infingardo | pigro che finge per evitare la fatica | Era troppo infingardo per ammettere la sua pigrizia.
iattanza | arroganza ostentata | Rispose con iattanza ai suoi avversari.
irrefragabile | che non si può confutare | Portò in aula una prova irrefragabile.
lubrico | scivoloso; indecente | Si era messo su un terreno lubrico.
luculliano | sontuoso e abbondante (di un pasto) | Ci offrirono una cena luculliana.
maieutica | metodo di Socrate: far nascere la verità con le domande | Il professore insegna con l'arte della maieutica.
mefitico | che manda un odore malsano | Dalla palude saliva un'aria mefitica.
nequizia | malvagità | Il romanzo racconta la nequizia dei potenti.
nugatorio | futile, privo di valore | Perse la causa per un cavillo nugatorio.
obnubilare | annebbiare la mente o i sensi | La rabbia gli obnubilò il giudizio.
obliterare | cancellare; annullare con un timbro | Il tempo ha obliterato l'iscrizione.
palingenesi | rinnovamento totale | Dopo la guerra si sperava in una palingenesi.
peregrino | strano, singolare | L'ipotesi non è del tutto peregrina.
pervicace | ostinato, soprattutto nell'errore | Insiste con pervicace testardaggine.
prodromo | segno che annuncia un fenomeno | Quei tumulti furono i prodromi della rivoluzione.
prosopopea | aria di importanza eccessiva | Parla con la prosopopea di un ministro.
sicumera | sicurezza ostentata e presuntuosa | Affermò con sicumera una sciocchezza.
sinecura | incarico ben pagato e senza fatica | Quel posto era una vera sinecura.
sussiego | contegno sostenuto e altezzoso | Salutò gli invitati con sussiego.
temperie | clima culturale di un'epoca | L'opera riflette la temperie romantica.
tetragono | che resiste fermo a ogni colpo | Rimase tetragono alle pressioni.
ultroneo | non pertinente, che va oltre il necessario | Il giudice ritenne ultronea la richiesta.
vaniloquio | discorso vuoto e inutile | Il dibattito si ridusse a un vaniloquio.
vellicare | solleticare, stuzzicare | Sa vellicare la vanità dei lettori.
`;

const PA = `
ਅਲੌਕਿਕ | alaukik | ultraterreno, fuori dal mondo ordinario | ਉਸ ਦੀ ਆਵਾਜ਼ ਵਿੱਚ ਅਲੌਕਿਕ ਮਿਠਾਸ ਸੀ। | Nella sua voce c'era una dolcezza ultraterrena.
ਅਕ੍ਰਿਤਘਣ | akritghaṇ | ingrato, che dimentica il bene ricevuto | ਅਕ੍ਰਿਤਘਣ ਮਨੁੱਖ ਕਿਸੇ ਦਾ ਮਿੱਤਰ ਨਹੀਂ ਹੁੰਦਾ। | L'ingrato non è amico di nessuno.
ਅਭੇਦ | abhed | fuso in una cosa sola, indistinto | ਬੂੰਦ ਸਮੁੰਦਰ ਵਿੱਚ ਅਭੇਦ ਹੋ ਗਈ। | La goccia si fuse con il mare.
ਅੰਤਰਮੁਖੀ | antarmukhī | introverso, rivolto all'interno | ਉਹ ਬਚਪਨ ਤੋਂ ਹੀ ਅੰਤਰਮੁਖੀ ਹੈ। | È introverso fin dall'infanzia.
ਆਤਮਸਾਤ | ātamsāt | assimilato, fatto proprio | ਉਸ ਨੇ ਨਵੇਂ ਵਿਚਾਰ ਆਤਮਸਾਤ ਕਰ ਲਏ। | Ha fatto proprie le nuove idee.
ਇਕਾਗਰਤਾ | ikāgartā | concentrazione profonda | ਪੜ੍ਹਾਈ ਲਈ ਇਕਾਗਰਤਾ ਜ਼ਰੂਰੀ ਹੈ। | Per studiare serve concentrazione.
ਉਪਰਾਮਤਾ | uparāmtā | distacco malinconico, disaffezione | ਉਸ ਦੇ ਮਨ ਉੱਤੇ ਉਪਰਾਮਤਾ ਛਾ ਗਈ। | Sul suo animo calò un malinconico distacco.
ਉਤਕੰਠਾ | utkaṇṭhā | desiderio ardente, attesa impaziente | ਪਾਠਕ ਦੇ ਮਨ ਵਿੱਚ ਉਤਕੰਠਾ ਪੈਦਾ ਹੁੰਦੀ ਹੈ। | Nel lettore nasce un'attesa impaziente.
ਸੰਵੇਦਨਸ਼ੀਲਤਾ | sanvedanshīltā | sensibilità d'animo | ਕਵੀ ਦੀ ਸੰਵੇਦਨਸ਼ੀਲਤਾ ਹਰ ਸਤਰ ਵਿੱਚ ਦਿਸਦੀ ਹੈ। | La sensibilità del poeta si vede in ogni verso.
ਸਹਿਹੋਂਦ | sahihond | coesistenza | ਸ਼ਾਂਤੀ ਲਈ ਸਹਿਹੋਂਦ ਜ਼ਰੂਰੀ ਹੈ। | Per la pace è necessaria la coesistenza.
ਸਰਬਵਿਆਪਕ | sarabviāpak | onnipresente, che pervade tutto | ਪਰਮਾਤਮਾ ਸਰਬਵਿਆਪਕ ਹੈ। | Dio è onnipresente.
ਸਮਰਪਣ | samarpaṇ | dedizione totale | ਉਸ ਨੇ ਪੂਰੇ ਸਮਰਪਣ ਨਾਲ ਕੰਮ ਕੀਤਾ। | Lavorò con totale dedizione.
ਸੁਹਜ | suhaj | senso del bello, bellezza estetica | ਇਸ ਕਵਿਤਾ ਦਾ ਸੁਹਜ ਵਿਲੱਖਣ ਹੈ। | La bellezza di questa poesia è singolare.
ਸਿਰਜਣਾ | sirjaṇā | creazione (artistica) | ਸਾਹਿਤ ਦੀ ਸਿਰਜਣਾ ਸੌਖਾ ਕੰਮ ਨਹੀਂ। | Creare letteratura non è un compito facile.
ਸੰਕੀਰਣ | saṅkīraṇ | ristretto, di vedute limitate | ਸੰਕੀਰਣ ਸੋਚ ਤਰੱਕੀ ਰੋਕਦੀ ਹੈ। | La mentalità ristretta blocca il progresso.
ਸਹਿਣਸ਼ੀਲਤਾ | sahiṇshīltā | tolleranza, capacità di sopportare | ਸਹਿਣਸ਼ੀਲਤਾ ਕਮਜ਼ੋਰੀ ਨਹੀਂ ਹੈ। | La tolleranza non è debolezza.
ਸ਼ਨਾਖ਼ਤ | shanākhat | identificazione, riconoscimento | ਗਵਾਹ ਨੇ ਚੋਰ ਦੀ ਸ਼ਨਾਖ਼ਤ ਕੀਤੀ। | Il testimone identificò il ladro.
ਹਉਮੈ | haumai | ego, attaccamento all'io (termine del Gurbani) | ਹਉਮੈ ਮਨੁੱਖ ਨੂੰ ਅੰਨ੍ਹਾ ਕਰ ਦਿੰਦੀ ਹੈ। | L'ego acceca l'uomo.
ਹਲੀਮੀ | halīmī | umiltà, mitezza | ਉਹ ਸਭ ਨਾਲ ਹਲੀਮੀ ਨਾਲ ਬੋਲਦਾ ਹੈ। | Parla con tutti con umiltà.
ਕਰੁਣਾ | karuṇā | compassione | ਉਸ ਦੀਆਂ ਅੱਖਾਂ ਵਿੱਚ ਕਰੁਣਾ ਸੀ। | Nei suoi occhi c'era compassione.
ਕਿਆਸਅਰਾਈ | kiāsarāī | congettura, speculazione | ਅਖ਼ਬਾਰਾਂ ਵਿੱਚ ਕਿਆਸਅਰਾਈ ਜਾਰੀ ਹੈ। | Sui giornali continuano le congetture.
ਖ਼ਸਲਤ | khaslat | indole, natura di una persona | ਬੰਦੇ ਦੀ ਖ਼ਸਲਤ ਛੇਤੀ ਨਹੀਂ ਬਦਲਦੀ। | L'indole di una persona non cambia in fretta.
ਖ਼ੁਦਮੁਖ਼ਤਿਆਰੀ | khudmukhtiārī | autonomia, indipendenza | ਸੂਬੇ ਨੇ ਖ਼ੁਦਮੁਖ਼ਤਿਆਰੀ ਦੀ ਮੰਗ ਕੀਤੀ। | La regione chiese l'autonomia.
ਗ਼ੈਰਤ | ghairat | senso dell'onore, amor proprio | ਉਸ ਦੀ ਗ਼ੈਰਤ ਨੇ ਝੁਕਣਾ ਕਬੂਲ ਨਾ ਕੀਤਾ। | Il suo amor proprio non accettò di piegarsi.
ਗੁਰਬਤ | gurbat | povertà, miseria | ਉਸ ਦਾ ਬਚਪਨ ਗੁਰਬਤ ਵਿੱਚ ਬੀਤਿਆ। | La sua infanzia trascorse nella miseria.
ਘਾਲਣਾ | ghālṇā | lunga e dura fatica per uno scopo | ਉਸ ਦੀ ਘਾਲਣਾ ਸਫਲ ਹੋਈ। | La sua lunga fatica ebbe successo.
ਚਿਰਸਥਾਈ | chirsathāī | duraturo, permanente | ਉਹ ਚਿਰਸਥਾਈ ਸ਼ਾਂਤੀ ਚਾਹੁੰਦੇ ਹਨ। | Vogliono una pace duratura.
ਚੇਤਨਾ | chetnā | coscienza, consapevolezza | ਲੋਕਾਂ ਵਿੱਚ ਚੇਤਨਾ ਜਾਗ ਰਹੀ ਹੈ। | Tra la gente si risveglia la coscienza.
ਜਗਿਆਸਾ | jagiāsā | desiderio di sapere | ਜਗਿਆਸਾ ਗਿਆਨ ਦੀ ਮਾਂ ਹੈ। | Il desiderio di sapere è la madre della conoscenza.
ਜ਼ਿਹਨੀਅਤ | zihnīat | mentalità | ਗ਼ੁਲਾਮ ਜ਼ਿਹਨੀਅਤ ਤੋਂ ਛੁਟਕਾਰਾ ਔਖਾ ਹੈ। | È difficile liberarsi di una mentalità da schiavi.
ਤ੍ਰਾਸਦੀ | trāsdī | tragedia | ਦੇਸ਼ ਦੀ ਵੰਡ ਇੱਕ ਵੱਡੀ ਤ੍ਰਾਸਦੀ ਸੀ। | La spartizione del Paese fu una grande tragedia.
ਤਰਕਸੰਗਤ | tarksaṅgat | logico, conforme alla ragione | ਤੁਹਾਡੀ ਦਲੀਲ ਤਰਕਸੰਗਤ ਹੈ। | La Sua argomentazione è logica.
ਤਸ਼ਬੀਹ | tashbīh | similitudine (figura retorica) | ਸ਼ਾਇਰ ਨੇ ਚੰਦ ਦੀ ਤਸ਼ਬੀਹ ਵਰਤੀ ਹੈ। | Il poeta ha usato la similitudine della luna.
ਤਲਿਸਮ | talisam | incantesimo, magia | ਉਸ ਦੇ ਸ਼ਬਦਾਂ ਦਾ ਤਲਿਸਮ ਟੁੱਟ ਗਿਆ। | L'incantesimo delle sue parole si ruppe.
ਦੂਰਅੰਦੇਸ਼ੀ | dūrandeshī | lungimiranza | ਇਹ ਫ਼ੈਸਲਾ ਉਸ ਦੀ ਦੂਰਅੰਦੇਸ਼ੀ ਦਾ ਸਬੂਤ ਹੈ। | Questa decisione è la prova della sua lungimiranza.
ਦ੍ਰਿੜ੍ਹਤਾ | driṛhtā | fermezza, determinazione | ਉਸ ਨੇ ਦ੍ਰਿੜ੍ਹਤਾ ਨਾਲ ਮੁਸ਼ਕਲਾਂ ਦਾ ਸਾਹਮਣਾ ਕੀਤਾ। | Affrontò le difficoltà con fermezza.
ਨਿਰਲੇਪ | nirlep | distaccato, non toccato dal mondo | ਕੰਵਲ ਚਿੱਕੜ ਵਿੱਚ ਵੀ ਨਿਰਲੇਪ ਰਹਿੰਦਾ ਹੈ। | Il loto resta puro anche nel fango.
ਨਿਸ਼ਕਾਮ | nishkām | disinteressato, senza attesa di ricompensa | ਨਿਸ਼ਕਾਮ ਸੇਵਾ ਸਭ ਤੋਂ ਉੱਤਮ ਹੈ। | Il servizio disinteressato è il più alto.
ਨਿਰਵਿਘਨ | nirvighan | senza ostacoli né interruzioni | ਸਮਾਗਮ ਨਿਰਵਿਘਨ ਸਮਾਪਤ ਹੋਇਆ। | La cerimonia si concluse senza intoppi.
ਨਾਸ਼ਵਾਨ | nāshvān | destinato a perire, mortale | ਇਹ ਸਰੀਰ ਨਾਸ਼ਵਾਨ ਹੈ। | Questo corpo è mortale.
ਪਰਉਪਕਾਰ | parupkār | altruismo, bene fatto agli altri | ਉਸ ਨੇ ਸਾਰੀ ਉਮਰ ਪਰਉਪਕਾਰ ਵਿੱਚ ਲਾਈ। | Dedicò tutta la vita al bene degli altri.
ਪਰਸਪਰ | paraspar | reciproco | ਰਿਸ਼ਤੇ ਪਰਸਪਰ ਵਿਸ਼ਵਾਸ ਉੱਤੇ ਟਿਕਦੇ ਹਨ। | I rapporti si reggono sulla fiducia reciproca.
ਪਾਖੰਡ | pākhaṇḍ | ipocrisia, devozione di facciata | ਗੁਰੂ ਨਾਨਕ ਨੇ ਪਾਖੰਡ ਦਾ ਵਿਰੋਧ ਕੀਤਾ। | Guru Nanak si oppose all'ipocrisia.
ਪ੍ਰਤੀਬਿੰਬ | pratībimb | riflesso, immagine riflessa | ਪਾਣੀ ਵਿੱਚ ਰੁੱਖਾਂ ਦਾ ਪ੍ਰਤੀਬਿੰਬ ਸੀ। | Nell'acqua c'era il riflesso degli alberi.
ਪ੍ਰਪੰਚ | prapañch | il mondo come illusione; anche intrigo | ਉਹ ਦੁਨੀਆਂ ਦੇ ਪ੍ਰਪੰਚ ਤੋਂ ਦੂਰ ਰਹਿੰਦਾ ਹੈ। | Vive lontano dalle illusioni del mondo.
ਪੁਨਰਜਾਗਰਣ | punarjāgraṇ | rinascita culturale, Rinascimento | ਪੁਨਰਜਾਗਰਣ ਇਟਲੀ ਤੋਂ ਸ਼ੁਰੂ ਹੋਇਆ। | Il Rinascimento iniziò in Italia.
ਬਿਰਹਾ | birhā | dolore per la separazione dall'amato | ਸ਼ਿਵ ਕੁਮਾਰ ਨੂੰ ਬਿਰਹਾ ਦਾ ਕਵੀ ਕਿਹਾ ਜਾਂਦਾ ਹੈ। | Shiv Kumar è detto il poeta della separazione.
ਬੇਬਾਕ | bebāk | schietto, che parla senza timore | ਉਹ ਬੇਬਾਕ ਪੱਤਰਕਾਰ ਹੈ। | È un giornalista che parla senza timore.
ਮਨੋਬਿਰਤੀ | manobirtī | disposizione mentale, inclinazione | ਲੇਖਕ ਪਾਤਰਾਂ ਦੀ ਮਨੋਬਿਰਤੀ ਸਮਝਾਉਂਦਾ ਹੈ। | L'autore spiega la disposizione mentale dei personaggi.
ਮਰਿਆਦਾ | mariādā | codice di condotta, regola tradizionale | ਹਰ ਸੰਸਥਾ ਦੀ ਆਪਣੀ ਮਰਿਆਦਾ ਹੁੰਦੀ ਹੈ। | Ogni istituzione ha le sue regole.
ਮੁਤਾਲਿਆ | mutāliā | studio attento, lettura approfondita | ਉਸ ਨੇ ਇਤਿਹਾਸ ਦਾ ਡੂੰਘਾ ਮੁਤਾਲਿਆ ਕੀਤਾ ਹੈ। | Ha studiato a fondo la storia.
ਮਸਲਹਤ | maslahat | saggia opportunità, motivo prudente | ਉਸ ਦੀ ਚੁੱਪ ਵਿੱਚ ਕੋਈ ਮਸਲਹਤ ਸੀ। | Nel suo silenzio c'era un motivo prudente.
ਰਹੱਸਮਈ | rahassmaī | misterioso | ਉਹ ਰਹੱਸਮਈ ਢੰਗ ਨਾਲ ਗ਼ਾਇਬ ਹੋ ਗਿਆ। | Scomparve in modo misterioso.
ਰੂਪਮਾਨ | rūpmān | reso visibile, incarnato | ਨਾਟਕ ਸਮਾਜ ਦੀ ਸੱਚਾਈ ਨੂੰ ਰੂਪਮਾਨ ਕਰਦਾ ਹੈ। | Il dramma dà forma alla verità della società.
ਵਿਸਮਾਦ | vismād | meraviglia estatica davanti al creato | ਕੁਦਰਤ ਵੇਖ ਕੇ ਮਨ ਵਿਸਮਾਦ ਵਿੱਚ ਆ ਗਿਆ। | Alla vista della natura l'animo fu preso da meraviglia.
ਵਿਅੰਗ | viaṅg | satira, ironia pungente | ਉਸ ਦੇ ਲੇਖਾਂ ਵਿੱਚ ਤਿੱਖਾ ਵਿਅੰਗ ਹੈ। | Nei suoi articoli c'è una satira tagliente.
ਵਿਡੰਬਨਾ | viḍambnā | ironia amara della sorte | ਇਹ ਸਮੇਂ ਦੀ ਵਿਡੰਬਨਾ ਹੈ। | È l'amara ironia dei tempi.
ਵਿਵੇਕ | vivek | discernimento tra giusto e sbagliato | ਫ਼ੈਸਲਾ ਵਿਵੇਕ ਨਾਲ ਕਰੋ। | Decidete con discernimento.
ਵੈਰਾਗ | vairāg | distacco dal mondo; struggimento spirituale | ਕੀਰਤਨ ਸੁਣ ਕੇ ਮਨ ਵਿੱਚ ਵੈਰਾਗ ਆ ਗਿਆ। | Ascoltando il kirtan l'animo fu preso da struggimento.
ਅਧਿਆਤਮਿਕ | adhiātmik | spirituale | ਇਹ ਅਧਿਆਤਮਿਕ ਅਨੁਭਵ ਸੀ। | Fu un'esperienza spirituale.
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
