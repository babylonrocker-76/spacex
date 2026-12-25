# Dominio Profondo · Manuale di gioco

**Versione 3.3** · gioco di strategia spaziale a turni, da 1 a 4 giocatori, ognuno nel proprio browser.

Quattro agenzie spaziali si contendono un settore di galassia sconosciuto. Si esplora, si fondano colonie e si costruisce sulla superficie dei pianeti. Le flotte combattono contro alieni, nativi e rivali, e le carte danno azioni speciali. Vince chi per primo arriva a **180 punti dominio**.

> Le tabelle di questo manuale sono generate dai dati del gioco (`shared/data.js`) della versione 3.3. Se modifichi i dati per il bilanciamento, i valori in partita possono cambiare.

## Indice

1. [Avvio rapido](#1-avvio-rapido)
2. [Creare e unirsi a una partita](#2-creare-e-unirsi-a-una-partita)
3. [Le fazioni](#3-le-fazioni)
4. [Lo schermo di gioco](#4-lo-schermo-di-gioco)
5. [Il turno](#5-il-turno)
6. [Risorse](#6-risorse)
7. [La mappa](#7-la-mappa)
8. [Navi, movimento e rotte](#8-navi-movimento-e-rotte)
9. [Squadre](#9-squadre)
10. [Combattimento](#10-combattimento)
11. [Relitti, rovine ed estrazione mineraria](#11-relitti-rovine-ed-estrazione-mineraria)
12. [Colonie](#12-colonie)
13. [La superficie del pianeta](#13-la-superficie-del-pianeta)
14. [Edifici](#14-edifici)
15. [Ricerca](#15-ricerca)
16. [Spazioporto: varo, riparazioni e potenziamenti](#16-spazioporto-varo-riparazioni-e-potenziamenti)
17. [Carte](#17-carte)
18. [Carte speciali](#18-carte-speciali)
19. [Alieni e nativi](#19-alieni-e-nativi)
20. [Conquista, assedio e invasione](#20-conquista-assedio-e-invasione)
21. [Diplomazia](#21-diplomazia)
22. [Eventi galattici](#22-eventi-galattici)
23. [Punteggio e vittoria](#23-punteggio-e-vittoria)
24. [Audio](#24-audio)
25. [Scorciatoie da tastiera](#25-scorciatoie-da-tastiera)
26. [Consigli strategici](#26-consigli-strategici)

---

## 1. Avvio rapido

Con Docker:

```bash
docker compose up -d --build
```

Poi apri `http://<indirizzo-del-server>:8080`. Le partite si salvano nel volume `partite` e sopravvivono al riavvio del container.

Senza Docker serve Node 18 o superiore, senza dipendenze da installare:

```bash
node server/server.js          # porta 8080
PORT=3000 node server/server.js
```

Per giocare fuori dalla rete di casa usa un reverse proxy **con HTTPS** (per esempio Caddy), perché password e sessioni non devono viaggiare in chiaro su internet. Il gioco usa Server-Sent Events: con nginx disattiva il buffering su `/api/stream`. Le opzioni degli account (`AUTH`, `ALLOW_SIGNUP`, `REQUIRE_2FA`...) sono descritte nel README.

## 2. Creare e unirsi a una partita

![Schermata iniziale](docs/screenshots/01-schermata-iniziale.jpg)

![Sala d'attesa](docs/screenshots/02-sala-attesa.jpg)

1. Entra con il tuo account (o creane uno: vedi [Account e verifica in due passaggi](#account-e-verifica-in-due-passaggi)). Poi scrivi il tuo nome da comandante e premi **Crea una partita**. Ottieni un codice di 5 lettere.
2. Gli altri giocatori aprono lo stesso indirizzo, inseriscono il codice e premono **Unisciti**, oppure usano il link copiato con **Copia link**.
3. Nella sala d'attesa ci sono quattro posti al tavolo. Ognuno sceglie la propria fazione dalle schede grandi: ogni scheda mostra la nave tipica, i punti di forza, i punti deboli e le due carte esclusive.
4. L'host può riempire i posti vuoti con l'**intelligenza artificiale** (pulsante sul posto libero).
5. Nella sezione **Regole della partita** l'host sceglie le condizioni di vittoria e la grandezza della galassia (gli altri vedono la scelta in tempo reale):

| Vittoria | Come si vince |
| --- | --- |
| **Standard** | Vince chi arriva per primo a 180 punti dominio (o ha più punti al turno 120). |
| **Annientamento totale** | Vince l'ultima fazione rimasta: bisogna conquistare o distruggere tutte le colonie avversarie. |

| Galassia | Raggio | Settori | Descrizione |
| --- | --- | --- | --- |
| **Piccola** | 10 | 331 | Partite rapide, scontri presto. |
| **Media** | 13 | 547 | Equilibrata: spazio per espandersi. |
| **Grande** | 16 | 817 | Esplorazione lunga, imperi vasti. |

![Regole della partita](docs/screenshots/20-regole-della-partita.jpg)

   La partita in corso mostra la modalità accanto al numero del turno.
6. L'host avvia la partita. Se un giocatore si disconnette, l'host può saltare il suo turno. Ricaricando la pagina si rientra nella partita.

### Intelligenza artificiale

![Difficoltà dell'IA](docs/screenshots/38-difficolta-ia.jpg)

Per ogni posto occupato dall'IA l'host sceglie **livello** e **strategia** direttamente sulla scheda del posto. Sotto le regole della partita può anche attivare o disattivare gli **eventi galattici** (vedi il capitolo 22).

| Livello | Entrate | Ordini di costruzione | Attacca i giocatori dal turno | Comportamento |
| --- | --- | --- | --- | --- |
| **Facile** | 80% | 1 o più, ridotti | 45 | Produce meno, costruisce piano e attacca i giocatori umani solo molto tardi. Accetta volentieri tregue e scambi. |
| **Normale** | 100% | 2, più 1 ogni 4 colonie | 16 | Avversario esperto: si espande in fretta, ricerca con un piano, muove le navi in squadra e dal turno 16 circa sbarca sulle colonie nemiche. Entrate uguali alle tue. |
| **Difficile** | 125% | tutti i cantieri liberi | 9 | Entrate +25%. Costruisce in ogni cantiere libero, compra le carte migliori, attacca già dal turno 9 circa con flotta e truppe e prende di mira chi sta per vincere. |

Dalla versione 3.2 i livelli normale e difficile usano un'IA nuova, che gioca con le stesse regole di un giocatore: stessi costi, stessi ordini per turno, e deve esplorare la galassia per scoprirla. L'unico vantaggio nascosto sono le entrate +25% del livello difficile. Che cosa aspettarsi:

- **Economia:** sceglie edifici e potenziamenti in base a quanto rendono, tiene in equilibrio ogni pianeta e fonda colonie anche con la carta Squadra di sbarco.
- **Guerra:** raduna le navi in squadre, attacca solo se i conti tornano, abbatte le difese, tiene l'orbita e fa scendere le truppe. Ritira e ripara le navi danneggiate. Se la attacchi per primo, risponde anche prima del turno indicato.
- **Difesa:** torna indietro se una colonia è minacciata, arruola fanteria e schiera presidi.
- **Diplomazia:** dopo un rifiuto non cambia idea per 5 turni, non concede due tregue di fila e non firma la pace con chi è in testa oltre i 108 punti. I turni di attacco cambiano un po' con la strategia: la conquistatrice parte 4 turni prima, la scienziata e la mercante 4 dopo.

| Strategia | Come gioca |
| --- | --- |
| **A sorpresa** | La strategia viene scelta a caso all'avvio e si scopre giocando. |
| **Equilibrata** | Un po' di tutto: colonie, ricerca, flotta e difese. |
| **Conquistatrice** | Flotta numerosa, va presto a caccia di colonie nemiche. Difficile da convincere a firmare la pace. |
| **Espansionista** | Fonda colonie a ripetizione e punta su habitat e cibo. |
| **Scienziata** | Laboratori prima di tutto: completa l'albero delle ricerche e arriva presto all'arma segreta. |
| **Mercante** | Mercati e raffinerie, propone scambi di risorse e cerca alleanze. |

Con la strategia «A sorpresa» gli altri giocatori vedono «strategia sconosciuta» fino alla fine della partita: la si capisce solo da come gioca.

### Tutorial guidato

![Tutorial guidato](docs/screenshots/33-tutorial-guidato.jpg)

Nella schermata iniziale, **Prima volta? Gioca il tutorial guidato** crea subito una partita contro un'IA facile in una galassia piccola. In basso a sinistra un riquadro spiega 20 passi: mappa, risorse, selezione e movimento delle navi, superficie e costruzioni, carte, ricerca, fine turno, relitti, nuove colonie, cantiere navale, squadre, combattimento con assedi e truppe, livelli e armi segrete, diplomazia, eventi galattici e salvataggio. L'elemento di cui si parla si illumina di giallo. I passi con la clessidra si completano da soli quando fai l'azione; puoi sempre tornare indietro, saltare un passo o chiudere il tutorial con la ×. Nelle partite normali resta il riquadro «Primi passi» nel pannello a destra.

### Account e verifica in due passaggi

- Per giocare si entra con un **account**: nella schermata iniziale scegli **Crea un account** (nome utente di 3-20 caratteri, password di almeno 8) oppure **Accedi**. La password è conservata cifrata con scrypt.
- Le partite che crei o a cui ti unisci restano legate all'account: in **Le tue partite** le ritrovi da qualsiasi computer o telefono, dopo l'accesso.
- In alto nel riquadro vedi il tuo nome, lo stato della verifica (**2FA attiva** o **non attiva**), il pulsante **Sicurezza** e **Esci**.
- **Attivare la verifica in due passaggi.** Apri **Sicurezza**, premi **Attiva** e inquadra il codice QR con un'app di autenticazione (Google Authenticator, Microsoft Authenticator, Authy, 1Password...). Se non puoi inquadrarlo, inserisci a mano la chiave mostrata sotto. Poi scrivi il codice a 6 cifre dell'app e premi **Conferma**.
- **Codici di recupero.** Subito dopo ricevi 8 codici monouso (puoi copiarli o scaricarli come file). Conservali: se perdi il telefono, uno di questi sostituisce il codice dell'app per un accesso (**Ho perso il telefono: usa un codice di recupero**).
- Da quel momento, dopo la password, il gioco chiede il **codice a 6 cifre**, che cambia ogni 30 secondi. Se il codice risulta sbagliato controlla che l'ora del telefono sia impostata in automatico.
- Da **Sicurezza** puoi generare nuovi codici di recupero, disattivare la verifica (servono password e codice) o cambiare la password. Cambiare password o attivare la verifica chiude le sessioni aperte sugli altri dispositivi.
- Dopo 5 tentativi sbagliati l'accesso a quell'account si blocca per 15 minuti.
- Se hai perso sia il telefono sia i codici di recupero, chiedi a chi gestisce il server: può togliere il secondo fattore con `node server/admin.js reset-2fa <utente>`.

![Verifica in due passaggi](docs/screenshots/31-verifica-due-passaggi.jpg)

### Salvare e riprendere una partita

- In partita, il pulsante **Salva ed esci** in alto salva la partita sul server e mostra la tua **chiave di ripresa** (8 caratteri, per esempio `K7QX-M2PA`). Puoi uscire alla schermata iniziale o continuare a giocare.
- Una partita salvata **non scade**. Le altre restano sul server per 30 giorni dall'ultima mossa.
- Nella schermata iniziale, il riquadro **Le tue partite** elenca le partite del tuo account (e quelle giocate da questo browser), con turno, galassia, avversari e chiave: premi **Riprendi**. La ✕ toglie una partita solo dall'elenco.
- Da un altro computer o telefono scrivi la chiave in **Riprendi con la chiave di ripresa**: rientri nel tuo posto, con la tua fazione.
- In una partita con altri giocatori umani gli altri possono continuare: quando tocca a te l'host può saltare il tuo turno. Le fazioni dell'IA aspettano il tuo ritorno.

![Partita salvata](docs/screenshots/29-partita-salvata.jpg)

Per compensare chi gioca dopo, ogni posto parte con **4 crediti in più** del precedente (60, 64, 68, 72).

## 3. Le fazioni

### SpaceX

*Razzi riutilizzabili e ritmo da startup.*

- **Punti di forza:** +1 movimento a tutte le navi; Navi costano il 5% in meno.
- **Punti deboli:** -30% produzione di cibo; -20% difesa delle colonie.
- **Carte esclusive:** Razzi riutilizzabili (Tutte le tue navi +2 movimento in questo turno.); Costellazione satellitare (Rivela 4 esagoni attorno a ogni tua colonia e +6 crediti per colonia.)

### NASA

*Scienza prima di tutto, budget permettendo.*

- **Punti di forza:** +20% scienza; +1 raggio visivo; Parte con un laboratorio.
- **Punti deboli:** Navi +15% di costo (budget federale); -10% difesa delle colonie.
- **Carte esclusive:** Telescopio profondo (Rivela tutti i pianeti e satelliti entro 7 esagoni dalla capitale.); Programma lunare (+15 scienza e una nave colonia gratuita nella capitale.)

### Agenzia Spaziale Russa

*Robusta, testarda, costruita per durare.*

- **Punti di forza:** +50% difesa delle colonie; +1 difesa a tutte le navi in combattimento; +50% metalli; Navi -15% di costo (Soyuz); Parte con un incrociatore in più.
- **Punti deboli:** -20% cibo; Esploratori -1 movimento.
- **Carte esclusive:** Capsula affidabile (Ripara tutte le tue navi e dà loro +1 movimento.); Stazione orbitale (+15 metalli e tutte le tue colonie tornano a piena integrità.)

### Agenzia Spaziale Cinese

*Pianificazione di lungo periodo, costruzione in massa.*

- **Punti di forza:** Edifici costano il 35% in meno; +30% cibo; +1 Punto Comando per turno; Navi varate 1 turno prima (minimo 1).
- **Punti deboli:** Bottino dai relitti -25%; Esploratori -1 movimento.
- **Carte esclusive:** Palazzo celeste (I prossimi 2 edifici sono gratuiti.); Via della seta stellare (+5 crediti e +2 cibo per ogni tua colonia.)

## 4. Lo schermo di gioco

![Schermo di gioco](docs/screenshots/04-mappa-e-colonia.jpg)

- **Barra in alto:** risorse con produzione netta per turno, turno corrente, punteggi, e i pulsanti **Ricerca**, **Carte**, **Speciali**, **Rapporti**, **Audio**, **Regole** e **Fine turno**.
- **Mano di carte:** in alto, accanto alle risorse. Ogni carta mostra il costo in Punti Comando (PC).
- **Riquadro «Cosa puoi ancora fare»:** Punti Comando rimasti, navi che possono ancora muovere, ordini di costruzione e spedizioni ancora disponibili.
- **Mappa a esagoni:** trascina per spostarti e usa la rotellina per lo zoom.
- **Pannello a destra:** dettagli della nave, della squadra, del pianeta o dell'esagono selezionato, con i pulsanti delle azioni possibili.
- **Pannello del combattimento e del bottino:** si apre a ogni scontro, recupero o carta speciale ottenuta.

## 5. Il turno

![Rapporto di inizio turno](docs/screenshots/03-rapporto-inizio-turno.jpg)

I giocatori giocano a rotazione. All'inizio del tuo turno:

1. **Incassi la produzione** di tutte le colonie, meno i consumi e l'energia di mantenimento degli edifici.
2. **Peschi** fino al limite di mano: 5 carte, più 1 per ogni Antenna ricevente (massimo +2), più le dottrine.
3. **Ricevi i Punti Comando:** 3, più i bonus di fazione (Cina +1), più 1 per ogni Linea di assemblaggio o Ripetitore quantico (massimo +3), più le dottrine.
4. **Le costruzioni avanzano.** Le navi in rotta proseguono da sole e quelle in estrazione consegnano il carico.
5. Un **rapporto** riassume cosa è successo.

Poi muovi le navi, giochi carte, costruisci, ricerchi ed esplori nell'ordine che preferisci, e premi **Fine turno**. Dopo l'ultimo giocatore si muovono gli alieni. Le colonie danneggiate recuperano 3 punti di integrità per turno.

## 6. Risorse

| Risorsa | Uso principale | Limite |
| --- | --- | --- |
| **Crediti** | edifici, navi, riparazioni | nessuno |
| **Metalli** | edifici, navi, riparazioni | stoccaggio |
| **Energia** | mantenimento degli edifici, spedizioni (3), potenziamenti | stoccaggio |
| **Cibo** | sfamare i coloni (1 per colonia) e le abitazioni | stoccaggio |
| **Acqua** | serre e biodomi | stoccaggio |
| **Terre rare** | edifici avanzati, potenziamenti, prototipi | stoccaggio |
| **Scienza** | ricerche, carte del mercato, prototipi | nessuno |

Lo stoccaggio parte da 80 (Modulo di comando) e cresce con magazzini e silos.

### Bilancio del pianeta: energia, cibo e acqua

Crediti, metalli, terre rare e scienza vanno in un'unica riserva dell'impero. **Energia, cibo e acqua invece si bilanciano pianeta per pianeta**: gli edifici di una colonia possono usare solo quello che si produce su quella colonia. Le scorte dell'impero servono per pagare costruzioni, spedizioni e navi, non per tenere accesi gli edifici.

- **Consumi.** L'energia di mantenimento degli edifici (e dei loro livelli), l'acqua di serre e biodomi, il cibo degli stabilimenti abitativi e 1 cibo per i coloni di ogni colonia.
- **Nuove costruzioni.** Non puoi costruire o potenziare un edificio se la colonia non ha abbastanza energia, cibo o acqua in avanzo per farlo funzionare. Le costruzioni già in coda contano come finite. Il pannello dell'edificio spiega cosa manca e cosa costruire prima (per esempio un campo solare).
- **Edifici spenti.** Se il bilancio va in rosso (per esempio perché hai demolito una centrale o una colonia ha perso un edificio in un attacco), si spengono gli edifici che consumano la risorsa che manca, finché il bilancio torna in pari. Un edificio spento non produce, non consuma e non dà nessun effetto (difesa, stoccaggio, cantieri, livello dello spazioporto).
- **Chi si spegne per primo.** L'ordine è fisso: ricerca, antenne e ripetitori, stabilimenti e borse, fabbriche e spazioporto, estrazione, stoccaggio, difese, poi cibo e acqua per ultimi. Nello stesso gruppo si spegne prima l'edificio che consuma di più. Il Modulo di comando non si spegne mai.
- **Riaccensione.** Appena il pianeta produce abbastanza (per esempio quando finisci un campo solare) gli edifici tornano in funzione da soli, dal più importante. Il rapporto di inizio turno avvisa quando qualcosa si spegne o si riaccende.
![Bilancio del pianeta](docs/screenshots/39-bilancio-pianeta.jpg)

- **Dove vederlo.** Nella superficie del pianeta il riquadro **Bilancio del pianeta** mostra produzione, consumi e avanzo di energia, cibo e acqua, con l'elenco degli edifici spenti; sulla mappa della superficie gli edifici spenti hanno un bordo rosso e la scritta «SPENTO». Lo stesso bilancio è nel pannello della colonia e nell'elenco «Le tue colonie».

## 7. La mappa

La galassia è una mappa a esagoni generata a ogni partita, di raggio 10, 13 o 16 settori secondo la grandezza scelta nella sala d'attesa (capitolo 2). Pianeti, nidi alieni e distanze fra le capitali crescono con lei. Contiene:

![Galassia grande](docs/screenshots/21-galassia-grande.jpg)

Sulla mappa le navi hanno grandezze diverse secondo l'importanza: le ammiraglie (destroyer, corazzata, Sfera Nera, armi segrete e soprattutto il Distruttore Iperstellare) occupano quasi un esagono intero e hanno un alone del colore della fazione. Sopra un pianeta si rimpiccioliscono per lasciarlo visibile.

![Navi ammiraglie sulla mappa](docs/screenshots/26-navi-ammiraglie.jpg)


- **Pianeti e lune**, colonizzabili. Ognuno ha tipo, dimensione (piccolo, medio o grande: più zone di superficie), atmosfera, temperatura, gravità e **ricchezza del sottosuolo** per metalli, acqua, cibo e terre rare (da ×0,5 a ×2).
- **Campi di asteroidi**, da cui si estraggono metalli e terre rare.
- **Relitti**, da recuperare con un esploratore.
- **Nebulose**, che costano il doppio del movimento.
- **Stelle e nidi alieni**, invalicabili.

| Tipo di mondo | Atmosfera | Temperatura | Terreni prevalenti |
| --- | --- | --- | --- |
| **Roccioso** | Sottile / Assente | -60 / 30 °C | Pianura, Montagne, Cratere, Giacimento di cristalli |
| **Desertico** | Secca / Sottile | 20 / 90 °C | Pianura, Montagne, Cratere, Giacimento di cristalli |
| **Oceanico** | Respirabile / Umida | 5 / 35 °C | Oceano, Pianura, Terreno fertile, Ghiacciaio |
| **Ghiacciato** | Sottile / Azoto | -180 / -40 °C | Ghiacciaio, Pianura, Cratere, Giacimento di cristalli |
| **Vulcanico** | Tossica / Solforosa | 120 / 400 °C | Colata lavica, Sorgente termica, Montagne, Pianura |
| **Rigoglioso** | Respirabile / Densa | 18 / 45 °C | Terreno fertile, Pianura, Oceano, Montagne |
| **Gigante gassoso** | Idrogeno / Elio | -150 / -90 °C | Strato di nubi, Vortice di tempesta |
| **Luna rocciosa** | Assente | -170 / 110 °C | Cratere, Pianura, Montagne, Giacimento di cristalli |
| **Luna ghiacciata** | Assente / Vapore | -200 / -120 °C | Ghiacciaio, Cratere, Sorgente termica, Giacimento di cristalli |

La nebbia di guerra nasconde ciò che le tue navi e colonie non vedono. Antenne, ripetitori, sensori e alcune carte allargano la vista.

## 8. Navi, movimento e rotte

| Nave | Scafo | Attacco | Difesa | Movimento | Vista | Costo base | Ruolo |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Esploratore** | 4 | 1 | 1 | 4 | 3 | 20 Crediti, 12 Metalli | Veloce, vede lontano. Recupera relitti. |
| **Nave colonia** | 6 | 0 | 0 | 2 | 2 | 55 Crediti, 40 Metalli, 20 Cibo, 10 Acqua | Fonda una colonia su un pianeta o satellite libero. |
| **Incrociatore** | 12 | 4 | 2 | 3 | 2 | 35 Crediti, 35 Metalli, 10 Energia | Nave da guerra: attacca alieni, nativi e nemici. |
| **Cargo minerario** | 6 | 0 | 1 | 3 | 2 | 25 Crediti, 20 Metalli | In modalità estrazione su un campo di asteroidi estrae da solo, a ogni turno, 4 + 2 per densità metalli e 1 terra rara. |
| **Fanteria da sbarco** | 6 | 0 | 1 | 3 | 1 | 16 Crediti, 8 Metalli, 6 Cibo | Truppe d'assalto in capsule da sbarco: occupano i pianeti nemici e presidiano i tuoi. |

Queste sono le navi dello spazioporto di livello I. Con lo spazioporto di livello II e III si sbloccano altre 13 navi da guerra, civili e industriali e la super nave: sono descritte nel capitolo 16.

I costi reali dipendono dalla fazione e calano del 10% per ogni Fabbrica che possiedi (fino a −30%).

- **Selezionare (clic sinistro):** clicca una tua nave o squadra. Cliccando di nuovo lo stesso settore passi alla nave successiva lì. Il clic sinistro **non muove mai** le navi: puoi cliccare pianeti e nemici per vederne i dettagli senza rischiare spostamenti. Un clic su uno spazio vuoto o il tasto **Esc** deselezionano.
- **Dare un ordine (clic destro):** con una nave selezionata, clic destro su un esagono evidenziato per muoverla subito, su un nemico vicino per attaccarlo (con tutta la squadra, se è in squadra), su un esagono lontano per impostare una **rotta**: la nave la segue da sola per più turni e sulla mappa vedi il percorso e il turno di arrivo. I puntini sotto la nave sono i passi rimasti. Senza nave selezionata il clic destro seleziona come il sinistro.
- **Annullare un viaggio:** clic destro sulla nave (o sulla squadra) stessa, oppure il pulsante **«Annulla»** accanto alla rotta nel pannello.
- **Nebulose:** costano 2 passi, ma una nave con almeno un passo può sempre entrare in un settore vicino, consumando tutti i passi. Così anche le navi lente come la Sfera Nera non restano mai intrappolate.
- **Doppio clic:** seleziona l'oggetto del settore (pianeta, luna, campo di asteroidi, nido) lasciando la nave. Su una tua colonia apre direttamente la superficie con i suoi edifici.
- **Telefono e tablet:** tocco per selezionare, **tocco lungo** per dare l'ordine. Restano anche i pulsanti del pannello, come **«Invia qui la nave»** e **«Attacca»**.
- **Prossima nave** (tasto **N**) seleziona la prossima nave o squadra che può ancora muovere.
- Ruoli: gli esploratori recuperano relitti, le navi colonia fondano colonie, gli incrociatori combattono, i cargo minerari estraggono.

## 9. Squadre

![Squadra di navi](docs/screenshots/06-squadra-di-navi.jpg)

Più navi tue nello stesso settore possono formare una **squadra** dal pannello della nave.

- **Sulla mappa** la squadra è un unico segnalino a scudo esagonale con le navi in formazione a V, il numero di navi, l'etichetta «SQUADRA n», la barra dello scafo totale e i passi rimasti.
- **Movimento:** selezionando la squadra la muovi tutta insieme, alla velocità della nave più lenta. Le rotte lunghe valgono per tutta la squadra. Se una nave resta senza passi (per esempio colpita dal Cannone ionico) il pannello lo segnala e con **«Lascia indietro la nave ferma»** il resto della squadra riparte.
- **Cannone ionico:** contro una squadra immobilizza solo la nave colpita dal contrattacco, non tutte quelle che hanno sparato.
- **Attacco di squadra:** spara **ogni nave armata** che non ha ancora attaccato, ognuna con il proprio dado contro la difesa del bersaglio. I danni si sommano e il fuoco si ferma appena il bersaglio è distrutto. Il pannello del combattimento mostra un tiro per ogni nave e le schede di tutti i membri.
- **Contrattacco:** se sopravvive, il bersaglio risponde una sola volta, contro la nave più robusta della squadra. Il Cannone al plasma di quella nave impedisce la risposta.
- **Attacco singolo:** con «Attacca solo con la nave selezionata» fai fuoco con una sola nave.
- Puoi sciogliere la squadra in qualsiasi momento. Se tutte le navi vengono distrutte, l'esito è «Squadra distrutta».

## 10. Combattimento

![Combattimento di squadra](docs/screenshots/07-combattimento.jpg)

Ogni scontro si risolve con **due dadi a 6 facce**:

- **Attaccante:** attacco della nave (base, potenziamenti e moduli speciali) + 1d6.
- **Difensore:** difesa (nave, alieno, nido, nativi, o colonia: 1 più un terzo delle sue difese) + 1d6.
- **Danni** = attacco − difesa + 3, **minimo 1**.
- Un **6 dell'attaccante** è un **colpo critico**: +2 danni.
- Un **6 del difensore** è una **manovra evasiva**: danni dimezzati.
- Se il bersaglio sopravvive e può rispondere, segue il **contrattacco** con le stesse regole.

Ogni nave può attaccare una volta per turno, e l'attacco consuma un passo di movimento. Un esploratore che recupera un relitto ha agito per quel turno. Lo scontro si vede in una scena animata con musica di battaglia, seguita dai tiri di dado e dall'esito.

**Che cosa mostra la scena:**

- **Le navi vere:** a sinistra chi attacca, a destra chi difende, con lo stesso tipo, lo stesso numero, la stessa sagoma e i colori di fazione della mappa. Compaiono anche le altre navi del difensore presenti nel settore.
- **Il luogo:** il pianeta è quello del settore, con la sua colonia. Se le difese planetarie contano nel tiro, sparano anche nella scena.
- **Le armi:** ogni nave ha le sue, per esempio missili per la fregata, cannone a rotaia per il cacciatorpediniere, superlaser per la Sfera Nera.
- **I dadi:** un colpo critico esplode più forte, una manovra evasiva fa scartare il bersaglio, uno scafo danneggiato brucia e una nave distrutta si spezza.

Con **«Salta animazione»** o la **barra spaziatrice** vai subito all'esito. **«Rapporti»** ti fa rivedere gli ultimi 15 eventi.

Distruggere un nemico vale **2 punti**.

## 11. Relitti, rovine ed estrazione mineraria

- **Relitti:** porta una nave sul relitto, di solito un esploratore, e premi **Recupera**. Il Drone di recupero raddoppia il bottino. Il bottino può contenere risorse, carte o una carta speciale e vale **2 punti**. La Cina ottiene il 25% in meno.
- **Rovine aliene:** si trovano esplorando la superficie e danno scienza, risorse o carte speciali.
- **Estrazione:** porta una nave su un campo di asteroidi e premi **«Avvia l'estrazione»**. La nave resta impegnata (barra arancione sulla mappa) e all'inizio di ogni tuo turno consegna il carico, finché il campo non si esaurisce o le dai un altro ordine.
  - Cargo minerario: 4 + 2 × densità metalli e 1 terra rara per turno.
  - Altre navi: 2 + densità metalli.
  - Il Trapano sonico raddoppia la resa. Quando la riserva finisce, il campo scompare.

## 12. Colonie

- **Fondare:** seleziona la nave colonia. I mondi colonizzabili si illuminano con un cerchio verde e il pannello elenca i più vicini. Portala sopra uno di essi e premi **«Fonda colonia»**. Se ci sono nativi ostili, prima vanno sconfitti o pacificati (carta Diplomazia, o Centro xenologico).
- **Integrità:** ogni colonia ha 15 punti di integrità più la sua difesa (torrette, scudi, protocolli), modificata dalla fazione. Recupera 3 punti per turno.
- **Cantieri:** ogni colonia ha 1 cantiere, più 1 per ogni Fabbrica o Linea di assemblaggio e per il protocollo Ascensore orbitale, fino a **4**. Ogni cantiere accetta **un nuovo ordine per turno** e costruisce un edificio alla volta. Gli ordini in più aspettano in coda (massimo 5).
- **Annullare** una costruzione rimborsa tutto il costo. **Demolire** libera la zona.
- Sulla mappa, sopra ogni tua colonia, un'etichetta gialla mostra l'edificio in costruzione e i turni che mancano.
- Ogni colonia vale **5 punti** e ogni edificio **1 punto**.

## 13. La superficie del pianeta

![Superficie del pianeta](docs/screenshots/05-superficie-pianeta.jpg)

Apri la superficie dal pannello della colonia.

- **Barra in alto:** integrità, difesa, cantieri e ordini rimasti, spedizione, stoccaggio, e la produzione netta per ogni risorsa (produzione, consumi, scorte).
- **Griglia delle zone:** all'inizio conosci solo le zone attorno all'atterraggio. Una **spedizione** (una per colonia per turno, costa 3 energia) esplora una zona nuova e può trovare rovine o risorse.
- **Pannello a destra:** cliccando una zona vedi il terreno con i suoi bonus e la scheda completa di ogni edificio possibile:
  - cosa produrrebbe proprio lì, con il perché dei numeri (terreno, sottosuolo, fazione);
  - cosa consuma e quali effetti speciali ha;
  - il costo confrontato con le tue risorse e il tempo di costruzione;
  - la ricerca richiesta e il motivo per cui il pulsante è bloccato.
- Gli edifici **ideali** per quella zona compaiono per primi e quelli bloccati per ultimi.
![Zoom della superficie](docs/screenshots/24-zoom-superficie.jpg)

- **Zoom:** usa la rotellina o i pulsanti **+** e **−** in alto a destra della griglia per ingrandire; trascina per spostarti e premi **Intero** per tornare alla vista completa.

### Terreni

| Terreno | Costruibile | Bonus |
| --- | --- | --- |
| **Pianura** | sì | — |
| **Montagne** | sì | miniere ×2 |
| **Cratere** | sì | — |
| **Ghiacciaio** | sì | estrattori di ghiaccio ×2 |
| **Terreno fertile** | sì | biodomi ×2 |
| **Giacimento di cristalli** | sì | raffinerie ×2 |
| **Sorgente termica** | sì | centrali geotermiche ×2 |
| **Rovine aliene** | sì | laboratori ×2 |
| **Oceano** | solo dissalazione | — |
| **Colata lavica** | solo geotermia | — |
| **Strato di nubi** | sì | — |
| **Vortice di tempesta** | no | — |

Sui **giganti gassosi** si costruisce solo sullo strato di nubi, e solo gli edifici fluttuanti (segnati «anche sui giganti gassosi» nelle tabelle) e il Collettore di gas.

La resa di miniere, trivelle, estrattori, dissalatori, raffinerie, serre e biodomi è moltiplicata per la **ricchezza del sottosuolo** del pianeta in quella risorsa: ×0,5, ×1, ×1,5 o ×2.

## 14. Edifici

Il **Modulo di comando** viene posato all'atterraggio e non si costruisce. Produce 7 Crediti, 4 Energia, 2 Cibo, 2 Metalli, 1 Acqua, 2 Scienza, dà stoccaggio 80 e difesa 3.

Edifici disponibili dall'inizio: Campo solare, Miniera, Estrattore di ghiaccio, Serra idroponica, Magazzino, Stabilimento abitativo, Laboratorio di ricerca, Torretta difensiva. Tutti gli altri si sbloccano con la ricerca. L'energia di mantenimento si sottrae ogni turno dalla produzione di energia. La Cina paga gli edifici il 35% in meno.

#### Energia

| Edificio | Costo | Produce | Consuma | Energia di mantenimento | Turni | Ricerca | Livelli | Note |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| **Campo solare** | 6 Crediti, 10 Metalli | 4 Energia | — | — | 1 | base | — | — |
| **Centrale geotermica** | 12 Crediti, 20 Metalli | 6 Energia | — | — | 2 | Ingegneria geotermica | I–III | ×2 su Sorgente termica; solo su Sorgente termica, Colata lavica |
| **Reattore a fusione** | 30 Crediti, 52 Metalli, 10 Terre rare | 16 Energia | — | — | 4 | Fusione nucleare | I–III | anche sui giganti gassosi |
| **Collettore di gas** | 18 Crediti, 26 Metalli | 9 Energia, 1 Terre rare | — | — | 3 | Estrazione atmosferica | I–III | solo giganti gassosi |

#### Estrazione

| Edificio | Costo | Produce | Consuma | Energia di mantenimento | Turni | Ricerca | Livelli | Note |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| **Miniera** | 7 Crediti, 6 Metalli | 3 Metalli | — | 1 | 1 | base | — | ×2 su Montagne; dipende dal sottosuolo |
| **Trivella profonda** | 21 Crediti, 32 Metalli | 6 Metalli, 1 Terre rare | — | 3 | 2 | Industria pesante | I–III | dipende dal sottosuolo |
| **Estrattore di ghiaccio** | 7 Crediti, 10 Metalli | 3 Acqua | — | 1 | 1 | base | — | ×2 su Ghiacciaio; dipende dal sottosuolo |
| **Piattaforma di dissalazione** | 12 Crediti, 16 Metalli | 6 Acqua | — | 2 | 2 | Ingegneria geotermica | — | solo su Oceano; dipende dal sottosuolo |
| **Raffineria di terre rare** | 18 Crediti, 26 Metalli | 2 Terre rare | — | 3 | 3 | Metallurgia delle terre rare | I–III | ×2 su Giacimento di cristalli; dipende dal sottosuolo |

#### Cibo

| Edificio | Costo | Produce | Consuma | Energia di mantenimento | Turni | Ricerca | Livelli | Note |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| **Serra idroponica** | 7 Crediti, 10 Metalli | 3 Cibo | 1 Acqua | 1 | 1 | base | — | anche sui giganti gassosi; dipende dal sottosuolo |
| **Biodomo agricolo** | 11 Crediti, 13 Metalli | 4 Cibo | 1 Acqua | 1 | 2 | Agronomia spaziale | I–III | ×2 su Terreno fertile; dipende dal sottosuolo |

#### Stoccaggio

| Edificio | Costo | Produce | Consuma | Energia di mantenimento | Turni | Ricerca | Livelli | Note |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| **Magazzino** | 6 Crediti, 13 Metalli | — | — | — | 1 | base | — | stoccaggio +100; anche sui giganti gassosi |
| **Silo criogenico** | 11 Crediti, 18 Metalli | 1 Cibo | — | 1 | 2 | Agronomia spaziale | — | stoccaggio +70; anche sui giganti gassosi |

#### Stabilimenti

| Edificio | Costo | Produce | Consuma | Energia di mantenimento | Turni | Ricerca | Livelli | Note |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| **Stabilimento abitativo** | 12 Crediti, 20 Metalli | 5 Crediti | 2 Cibo | 1 | 2 | base | — | anche sui giganti gassosi |
| **Borsa commerciale** | 18 Crediti, 13 Metalli | 7 Crediti | — | 1 | 2 | Radioastronomia | I–III | anche sui giganti gassosi |

#### Fabbriche

| Edificio | Costo | Produce | Consuma | Energia di mantenimento | Turni | Ricerca | Livelli | Note |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| **Fabbrica** | 15 Crediti, 26 Metalli | 2 Metalli, 2 Crediti | — | 2 | 2 | Industria pesante | I–III | +1 cantiere, navi −10% |
| **Linea di assemblaggio** | 24 Crediti, 39 Metalli | 3 Crediti | — | 3 | 3 | Automazione | I–III | PC +1; +1 cantiere |
| **Spazioporto** | 24 Crediti, 39 Metalli | — | — | 2 | 2 | Industria pesante | I–III | anche sui giganti gassosi; varo, riparazioni, potenziamenti |

#### Ricerca

| Edificio | Costo | Produce | Consuma | Energia di mantenimento | Turni | Ricerca | Livelli | Note |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| **Laboratorio di ricerca** | 12 Crediti, 20 Metalli | 3 Scienza | — | 2 | 2 | base | I–III | ×2 su Rovine aliene; anche sui giganti gassosi |
| **Centro xenologico** | 15 Crediti, 13 Metalli, 3 Terre rare | 2 Scienza | — | 1 | 3 | Xenobiologia | I–III | anche sui giganti gassosi |
| **Centro di ricerca quantistica** | 40 Crediti, 50 Metalli, 12 Terre rare | 5 Scienza | — | 4 | 5 | Fisica quantistica avanzata | I–III | anche sui giganti gassosi |
| **Centro di ricerca atomica** | 40 Crediti, 60 Metalli, 10 Terre rare | 3 Scienza, 6 Energia | — | 2 | 5 | Fisica atomica | I–III | — |

#### Riceventi

| Edificio | Costo | Produce | Consuma | Energia di mantenimento | Turni | Ricerca | Livelli | Note |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| **Antenna ricevente** | 9 Crediti, 13 Metalli | 1 Scienza | — | 1 | 2 | Radioastronomia | I–III | vista +3; mano +1 |
| **Ripetitore quantico** | 21 Crediti, 26 Metalli, 6 Terre rare | 2 Scienza | — | 2 | 4 | Comunicazione quantica | I–III | vista +2; PC +1; anche sui giganti gassosi |

#### Difesa

| Edificio | Costo | Produce | Consuma | Energia di mantenimento | Turni | Ricerca | Livelli | Note |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| **Torretta difensiva** | 9 Crediti, 20 Metalli | — | — | 1 | 2 | base | I–III | difesa +4; anche sui giganti gassosi |
| **Batteria antinave** | 14 Crediti, 24 Metalli | — | — | 1 | 3 | Difesa planetaria | I–III | difesa +3; contrattacco +3; anche sui giganti gassosi |
| **Bunker corazzato** | 16 Crediti, 30 Metalli | — | — | 1 | 3 | Difesa planetaria | I–III | guarnigione +4; integrità +8 |
| **Caserma** | 14 Crediti, 20 Metalli, 4 Cibo | — | — | 1 | 3 | Difesa planetaria | I–III | guarnigione +2 |
| **Silo missilistico orbitale** | 28 Crediti, 36 Metalli, 4 Terre rare | — | — | 2 | 4 | Balistica orbitale | I–III | difesa +2; missili 4 danni a 2 navi entro 1 esagono |
| **Cannone ionico** | 30 Crediti, 40 Metalli, 6 Terre rare | — | — | 3 | 5 | Armi ioniche | I–III | difesa +6; contrattacco +4; blocca il movimento della nave colpita; anche sui giganti gassosi |
| **Scudo planetario** | 24 Crediti, 39 Metalli, 5 Terre rare | — | — | 4 | 4 | Campi di forza | I–III | difesa +10; anche sui giganti gassosi |

### Livelli degli edifici

Gli edifici avanzati si possono **potenziare fino al livello III**. Apri la superficie, clicca l'edificio e usa il riquadro «Potenzia al livello …». Il riquadro mostra quanto guadagni ogni turno, il costo, il tempo e la ricerca richiesta.

| Livello | Produzione, stoccaggio e difesa | Mantenimento in energia | Costo del potenziamento | Tempo |
| --- | --- | --- | --- | --- |
| I | ×1 | ×1 | costo dell'edificio | tempo di costruzione |
| II | ×1,6 | ×1,5 | 1,2 × costo dell'edificio | tempo di costruzione + 1 turno |
| III | ×2,25 | ×2 | 2 × costo dell'edificio | tempo di costruzione + 2 turni |

- Il livello III richiede la ricerca **Ingegneria delle megastrutture**.
- Il potenziamento occupa un cantiere e un ordine del turno, ma l'edificio continua a produrre durante i lavori. Annullarlo rimborsa tutto.
- Ogni livello vale **1 punto dominio**: un edificio di livello III vale 3 punti.
- Sulla superficie gli edifici potenziati hanno un bollino con il numero romano (azzurro per il II, oro per il III).
- Lo **spazioporto** di livello II e III sblocca nuove navi (vedi il capitolo 16). Il **laboratorio di ricerca** di livello III è uno dei requisiti della super nave.

Edifici potenziabili: Centrale geotermica, Reattore a fusione, Collettore di gas, Trivella profonda, Raffineria di terre rare, Biodomo agricolo, Borsa commerciale, Fabbrica, Linea di assemblaggio, Spazioporto, Laboratorio di ricerca, Centro xenologico, Antenna ricevente, Ripetitore quantico, Torretta difensiva, Centro di ricerca quantistica, Centro di ricerca atomica, Batteria antinave, Bunker corazzato, Caserma, Silo missilistico orbitale, Cannone ionico, Scudo planetario.

![Potenziamento dello spazioporto](docs/screenshots/16-potenziamento-edificio.jpg)

## 15. Ricerca

![Albero tecnologico](docs/screenshots/08-ricerca.jpg)

Dal pulsante **Ricerca** si apre l'**albero tecnologico**: le ricerche sono disposte in cinque livelli, da sinistra a destra, e le linee mostrano chi richiede cosa (verdi se completate, azzurre animate se la ricerca è già disponibile). Con la **rotellina del mouse** fai lo zoom attorno al puntatore, **trascinando** ti sposti e «Adatta» riporta tutto l'albero nella finestra. Cliccando una ricerca, il pannello a destra mostra costo, requisiti, ricerche che apre ed edifici o navi che sblocca, con il pulsante per avviarla. Ogni ricerca si completa subito. Alcune richiedono ricerche precedenti. Ogni 10 scienza spesa (ricerche e carte) vale **1 punto**. Le ricerche di livello più alto sbloccano edifici che richiedono più turni di costruzione.

| Ricerca | Livello | Costo (scienza) | Richiede | Sblocca |
| --- | --- | --- | --- | --- |
| **Ingegneria geotermica** | 1 | 20 | — | Centrale geotermica, Piattaforma di dissalazione |
| **Agronomia spaziale** | 1 | 20 | — | Biodomo agricolo, Silo criogenico |
| **Radioastronomia** | 1 | 24 | — | Antenna ricevente, Borsa commerciale |
| **Industria pesante** | 1 | 30 | — | Fabbrica, Trivella profonda, Spazioporto |
| **Xenobiologia** | 2 | 36 | Radioastronomia | Centro xenologico |
| **Metallurgia delle terre rare** | 2 | 40 | Industria pesante | Raffineria di terre rare |
| **Estrazione atmosferica** | 2 | 40 | Ingegneria geotermica | Collettore di gas |
| **Automazione** | 2 | 50 | Industria pesante | Linea di assemblaggio |
| **Campi di forza** | 3 | 60 | Metallurgia delle terre rare | Scudo planetario |
| **Comunicazione quantica** | 3 | 70 | Radioastronomia, Metallurgia delle terre rare | Ripetitore quantico |
| **Fusione nucleare** | 3 | 80 | Ingegneria geotermica, Metallurgia delle terre rare | Reattore a fusione |
| **Difesa planetaria** | 2 | 30 | Industria pesante | Batteria antinave, Bunker corazzato, Caserma, Fanteria da sbarco e mezzi corazzati (con la caserma), Genieri d'assalto (caserma di livello II), Esoscheletri |
| **Balistica orbitale** | 3 | 50 | Difesa planetaria, Metallurgia delle terre rare | Silo missilistico orbitale |
| **Robotica da combattimento** | 3 | 60 | Automazione, Difesa planetaria | Mech da battaglia e Mech Sentinella (caserma di livello II), Mech Titano (spazioporto e caserma di livello III), Cannoni a rotaia |
| **Armi ioniche** | 4 | 75 | Campi di forza, Balistica orbitale | Cannone ionico |
| **Ingegneria delle megastrutture** | 3 | 70 | Automazione | Livello 3 degli edifici avanzati, Spazioporto di livello 3: corazzate, cacciatorpediniere, Sfera Nera, Arca coloniale, Nave cantiere |
| **Fisica quantistica avanzata** | 4 | 80 | Comunicazione quantica | Centro di ricerca quantistica |
| **Fisica atomica** | 4 | 80 | Fusione nucleare | Centro di ricerca atomica |
| **Motore iperspaziale** | 5 | 110 | Fisica quantistica avanzata, Fisica atomica, Ingegneria delle megastrutture | Distruttore Iperstellare (nave unica) |

![Albero tecnologico ingrandito](docs/screenshots/15-albero-zoom.jpg)

## 16. Spazioporto: varo, riparazioni e potenziamenti

In una colonia con **Spazioporto** puoi:

- **Ordinare navi**, se l'orbita non è occupata da nemici. Il **livello dello spazioporto** decide quali navi puoi varare, e il pannello le divide in navi da guerra, forze di terra, civili, industriali e super nave, mostrando cosa manca per quelle bloccate.
- **Seguire il cantiere navale:** ogni nave ha i suoi **turni di varo** (colonna «Turni di varo» qui sotto). L'ordine si paga subito ed entra in coda (al massimo 4 ordini per colonia). Gli scali lavorano in parallelo: 2 navi alla volta con lo spazioporto I, 3 navi alla volta con lo spazioporto II, 4 navi alla volta con lo spazioporto III. Puoi annullare un ordine con rimborso completo. Con navi nemiche armate in orbita il cantiere si ferma. La Cina vara ogni nave un turno prima (minimo 1).
- **Riparare** una nave ferma sulla colonia: 1 credito e 1 metallo per ogni punto di scafo mancante.
- **Potenziare** una nave, una volta per tipo di potenziamento:

| Potenziamento | Ricerca | Costo | Effetto |
| --- | --- | --- | --- |
| **Sensori a lungo raggio** | Radioastronomia | 12 Crediti, 8 Metalli | +1 raggio visivo. |
| **Corazza rinforzata** | Industria pesante | 15 Crediti, 25 Metalli | +1 difesa e +3 scafo. |
| **Cannoni migliorati** | Metallurgia delle terre rare | 20 Crediti, 20 Metalli, 3 Terre rare | +1 attacco. |
| **Propulsori ionici** | Automazione | 20 Crediti, 15 Metalli, 10 Energia | +1 movimento. |
| **Scudi deflettori** | Campi di forza | 25 Crediti, 20 Metalli, 5 Terre rare | +2 difesa. |
| **Testate a fusione** | Fusione nucleare | 30 Crediti, 25 Metalli, 6 Terre rare | +2 attacco. |
| **Bombe orbitali** | Balistica orbitale | 18 Crediti, 16 Metalli | +3 danni contro colonie, nidi e nativi. |
| **Missili penetranti** | Balistica orbitale | 22 Crediti, 18 Metalli, 3 Terre rare | Ignorano le difese della colonia nel tiro di difesa. |
| **Testate EMP** | Armi ioniche | 24 Crediti, 20 Metalli, 4 Terre rare | La colonia colpita non risponde al fuoco. |
| **Esoscheletri potenziati** | Difesa planetaria | 16 Crediti, 14 Metalli | +2 forza a terra. Solo per le forze di terra. |
| **Cannoni a rotaia** | Robotica da combattimento | 28 Crediti, 26 Metalli, 4 Terre rare | +4 forza a terra. Solo per i mech. |

### Schede di dettaglio

Ogni nave del cantiere ha un piccolo pulsante **i** (oppure clicca il nome o l'immagine): si apre una scheda grande con statistiche, turni di varo, caratteristiche (assedio, forza d'invasione, estrazione...), capacità speciali, costo confrontato con le tue risorse e requisiti sul pianeta selezionato. Lo stesso pulsante c'è su carte in mano e al mercato, carte speciali, potenziamenti e moduli installati. La scheda si chiude con la ×, con **Esc** o cliccando fuori, e il pulsante **i** non gioca la carta né ordina la nave.

### Il cantiere navale

![Cantiere navale](docs/screenshots/22-cantiere-navale.jpg)

### Le navi dello spazioporto

| Nave | Classe | Spazioporto | Turni di varo | Scafo | Attacco | Difesa | Movimento | Costo base | Note |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| **Esploratore** | civile | livello I | 1 | 4 | 1 | 1 | 4 | 20 Crediti, 12 Metalli | Veloce, vede lontano. Recupera relitti. |
| **Nave colonia** | civile | livello I | 2 | 6 | 0 | 0 | 2 | 55 Crediti, 40 Metalli, 20 Cibo, 10 Acqua | Fonda una colonia su un pianeta o satellite libero. |
| **Incrociatore** | guerra | livello I | 2 | 12 | 4 | 2 | 3 | 35 Crediti, 35 Metalli, 10 Energia | Nave da guerra: attacca alieni, nativi e nemici. |
| **Cargo minerario** | industriale | livello I | 1 | 6 | 0 | 1 | 3 | 25 Crediti, 20 Metalli | In modalità estrazione su un campo di asteroidi estrae da solo, a ogni turno, 4 + 2 per densità metalli e 1 terra rara. |
| **Stormo di caccia** | guerra | livello II | 1 | 6 | 3 | 1 | 5 | 22 Crediti, 14 Metalli | Caccia leggeri e velocissimi: ideali per finire i bersagli e intercettare. |
| **Fregata** | guerra | livello II | 2 | 11 | 4 | 2 | 4 | 32 Crediti, 26 Metalli, 6 Energia | Scorta versatile, più rapida di un incrociatore. |
| **Bombardiere** | guerra | livello II | 2 | 9 | 5 | 1 | 3 | 36 Crediti, 28 Metalli, 2 Terre rare | Danni doppi contro colonie, nidi e nativi. Fragile contro le navi. |
| **Nave di linea** | civile | livello II | 1 | 8 | 0 | 1 | 4 | 28 Crediti, 18 Metalli | Passeggeri e turisti: ferma su una tua colonia rende +4 crediti a turno. |
| **Nave ospedale** | civile | livello II | 2 | 10 | 0 | 1 | 3 | 30 Crediti, 24 Metalli, 6 Cibo | Ripara di 3 punti a turno le tue navi nel suo settore e in quelli vicini. |
| **Rimorchiatore minerario** | industriale | livello II | 2 | 10 | 0 | 2 | 3 | 34 Crediti, 26 Metalli | Estrae il doppio di un cargo minerario dai campi di asteroidi. |
| **Collettore di nebulosa** | industriale | livello II | 2 | 8 | 0 | 1 | 3 | 30 Crediti, 22 Metalli | Fermo in una nebulosa raccoglie 5 energia e 2 scienza a turno, senza esaurirla. |
| **Cacciatorpediniere** | guerra | livello III | 3 | 16 | 6 | 3 | 4 | 48 Crediti, 44 Metalli, 4 Terre rare | Nave da caccia pesante: veloce e ben armata. |
| **Corazzata** | guerra | livello III | 4 | 26 | 8 | 5 | 2 | 80 Crediti, 80 Metalli, 10 Terre rare, 20 Energia | Il pilastro della flotta: lenta, ma quasi inaffondabile. |
| **Sfera Nera** | guerra | livello III + «Ingegneria delle megastrutture» | 6 | 45 | 11 | 6 | 1 | 200 Crediti, 220 Metalli, 40 Terre rare, 60 Energia | unica · Stazione da battaglia grande come una luna. Una sola per giocatore; danni doppi contro colonie, nidi e nativi. |
| **Arca coloniale** | civile | livello III | 3 | 14 | 0 | 2 | 2 | 60 Crediti, 50 Metalli, 25 Cibo, 15 Acqua | Fonda una colonia già avviata: campo solare e serra pronti e più zone esplorate. |
| **Nave cantiere** | industriale | livello III | 3 | 14 | 0 | 2 | 2 | 50 Crediti, 50 Metalli | Ferma su una tua colonia le dà un cantiere in più (fino a 5). |
| **Distruttore Iperstellare** | super nave | livello III + «Motore iperspaziale» | 8 | 60 | 12 | 6 | 3 | 300 Crediti, 300 Metalli, 60 Terre rare, 120 Energia, 80 Scienza | unica · La super nave: disintegra una luna, rade al suolo un pianeta con un bombardamento atomico e salta ovunque con il motore iperspaziale. |
| **Monitore d'assedio** | guerra | livello III + «Balistica orbitale» | 4 | 18 | 6 | 3 | 2 | 60 Crediti, 56 Metalli, 6 Terre rare | Artiglieria orbitale: danni ×3 contro colonie, nidi e nativi e +3 a ogni battaglia di terra appoggiata dall'orbita. |
| **Fanteria da sbarco** | forze di terra | livello I + caserma I | 1 | 6 | 0 | 1 | 3 | 16 Crediti, 8 Metalli, 6 Cibo | forza d'invasione 4 · Truppe d'assalto in capsule da sbarco: occupano i pianeti nemici e presidiano i tuoi. |
| **Genieri d'assalto** | forze di terra | livello I + caserma II | 1 | 5 | 0 | 1 | 3 | 22 Crediti, 14 Metalli, 1 Terre rare | forza d'invasione 2 · Ogni squadra annulla fino a 4 punti di bunker e caserme nemiche. |
| **Mezzi corazzati da sbarco** | forze di terra | livello II + caserma I | 2 | 10 | 0 | 2 | 3 | 26 Crediti, 22 Metalli | forza d'invasione 7 · Carri armati calati dall'orbita: sfondano le guarnigioni. |
| **Mech da battaglia** | forze di terra | livello II + «Robotica da combattimento» + caserma II | 3 | 14 | 2 | 3 | 3 | 40 Crediti, 36 Metalli, 4 Terre rare | forza d'invasione 9, supporto +2 · Robot da battaglia: forza 9 e +2 a ogni altra truppa sbarcata con lui. |
| **Mech Sentinella** | forze di terra | livello II + «Robotica da combattimento» + caserma II | 2 | 16 | 0 | 4 | 2 | 36 Crediti, 40 Metalli, 3 Terre rare | forza d'invasione 5, 11 in difesa · Mech da presidio per le tue colonie. |
| **Mech Titano** | forze di terra | livello III + «Robotica da combattimento» + caserma III | 4 | 24 | 4 | 4 | 2 | 80 Crediti, 70 Metalli, 12 Terre rare, 20 Energia | forza d'invasione 16, supporto +3 · Colosso d'assalto: forza 16 e +3 a ogni altra truppa sbarcata. |
| **Ares Omega** | arma segreta | livello III | 10 | 75 | 14 | 7 | 5 | 420 Crediti, 380 Metalli, 80 Terre rare, 160 Energia, 120 Scienza | unica · Arma segreta di SpaceX: nave d'assalto riutilizzabile velocissima che scatena una pioggia di proiettili cinetici dall'orbita. |
| **Lancia di Prometeo** | arma segreta | livello III | 10 | 70 | 15 | 7 | 3 | 400 Crediti, 360 Metalli, 90 Terre rare, 180 Energia, 160 Scienza | unica · Arma segreta della NASA: un osservatorio armato con un raggio a fusione che colpisce a 4 esagoni e vede mezza galassia. |
| **Car' Orbitale** | arma segreta | livello III | 10 | 95 | 13 | 9 | 2 | 380 Crediti, 460 Metalli, 70 Terre rare, 150 Energia, 110 Scienza | unica · Arma segreta russa: una fortezza volante corazzata che porta la Zar Bomba, la testata più potente mai costruita. |
| **Drago di Giada** | arma segreta | livello III | 10 | 85 | 13 | 8 | 3 | 400 Crediti, 400 Metalli, 70 Terre rare, 150 Energia, 120 Scienza | unica · Arma segreta cinese: una nave madre che ripara la flotta e alza la Grande Muraglia stellare sulle colonie vicine. |

Le capacità speciali:

- **Bombardiere, Sfera Nera, Distruttore Iperstellare:** danni ×2 contro colonie, nidi e nativi (bombardamento orbitale).
- **Nave di linea:** ferma su una tua colonia rende +4 crediti a turno.
- **Nave ospedale:** a inizio turno ripara di 3 punti le tue navi nel suo settore e in quelli vicini.
- **Rimorchiatore minerario:** estrae il doppio di un cargo minerario dagli asteroidi.
- **Collettore di nebulosa:** fermo in una nebulosa vuota premi «Avvia la raccolta»: +5 energia e +2 scienza a turno, senza esaurirla.
- **Arca coloniale:** fonda una colonia come la nave colonia, ma con campo solare e serra già costruiti e tutte le zone entro 2 passi esplorate.
- **Nave cantiere:** ferma su una tua colonia le dà un cantiere in più (fino a 5).
- Le navi da guerra conquistano il **dominio dell'orbita**, ma non i pianeti: per quelli servono le truppe (capitolo 20).

![Spazioporto di livello II](docs/screenshots/17-spazioporto.jpg)

### Il Distruttore Iperstellare

La super nave è **unica**: ne puoi avere una sola alla volta. Si vara su un pianeta che ha, tutti insieme:

1. **Laboratorio di ricerca di livello III**;
2. **Spazioporto di livello III**;
3. **Centro di ricerca quantistica** (ricerca «Fisica quantistica avanzata»);
4. **Centro di ricerca atomica** (ricerca «Fisica atomica»);

più la ricerca **Motore iperspaziale**. Costa 300 Crediti, 300 Metalli, 60 Terre rare, 120 Energia, 80 Scienza. Ha scafo 60, attacco 12, difesa 6 e 3 slot per i moduli speciali.

Dal pannello della nave, nel riquadro «Armi e motori della super nave», usi tre capacità. Ognuna ha la sua ricarica:

| Capacità | Portata | Ricarica | Effetto |
| --- | --- | --- | --- |
| **Disintegratore lunare** | 2 esagoni | 4 turni | Polverizza una luna entro 2 esagoni: diventa un campo di asteroidi ricchissimo. Se era una colonia nemica, la colonia è perduta. |
| **Bombardamento atomico planetario** | 2 esagoni | 3 turni | Rade al suolo tutte le strutture di un pianeta entro 2 esagoni (resta solo il modulo di comando), annienta i nativi o distrugge un nido. |
| **Salto iperspaziale** | tutta la galassia esplorata | 2 turni | Teletrasporto in qualsiasi settore esplorato della galassia. |

- Disintegratore lunare e Bombardamento atomico contano come l'attacco del turno.
- Le **capitali** resistono al disintegratore lunare.
- Il disintegratore infligge anche 8 danni alle navi nemiche sulla luna. Distruggere una colonia nemica vale 6 punti, il bombardamento atomico di una colonia 4.
- Un pannello animato mostra l'esito di ogni colpo.

![Distruttore Iperstellare](docs/screenshots/18-super-nave.jpg)

![Bombardamento atomico planetario](docs/screenshots/19-bombardamento-atomico.jpg)

### Le armi segrete delle fazioni

Ogni fazione ha un'**arma segreta finale**, unica e riservata a lei: nello spazioporto vedi solo la tua. Si vara su un pianeta che ha **Spazioporto, Fabbrica e Linea di assemblaggio di livello III**, dopo aver completato **tutte le ricerche** dell'albero tecnologico. Richiede 10 turni di cantiere (9 per la Cina).

| Arma segreta | Fazione | Scafo | Attacco | Difesa | Movimento | Vista | Costo base | Capacità | Portata | Ricarica |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| **Ares Omega** | SpaceX | 75 | 14 | 7 | 5 | 4 | 420 Crediti, 380 Metalli, 80 Terre rare, 160 Energia, 120 Scienza | **Pioggia orbitale**: Proiettili cinetici su un settore entro 3 esagoni e su quelli attorno: 10 danni a ogni nave nemica o aliena, 12 alle colonie nemiche (non le distrugge), ai nidi e ai nativi. | 3 esagoni | 3 turni |
| **Lancia di Prometeo** | NASA | 70 | 15 | 7 | 3 | 7 | 400 Crediti, 360 Metalli, 90 Terre rare, 180 Energia, 160 Scienza | **Raggio di Prometeo**: Un raggio a fusione entro 4 esagoni: 30 danni a una nave, un nido o dei nativi; su una colonia nemica 25 danni e 2 edifici distrutti. Rivela i settori attorno al bersaglio. | 4 esagoni | 2 turni |
| **Car' Orbitale** | Agenzia Spaziale Russa | 95 | 13 | 9 | 2 | 4 | 380 Crediti, 460 Metalli, 70 Terre rare, 150 Energia, 110 Scienza | **Zar Bomba**: Una testata colossale su un settore entro 3 esagoni: rade al suolo le colonie nemiche nel settore e in quelli attorno (resta il modulo di comando), annienta nativi e nidi e fa 15 danni a ogni nave nemica. | 3 esagoni | 4 turni |
| **Drago di Giada** | Agenzia Spaziale Cinese | 85 | 13 | 8 | 3 | 4 | 400 Crediti, 400 Metalli, 70 Terre rare, 150 Energia, 120 Scienza | **Grande Muraglia stellare**: Ripara del tutto le tue navi e le tue colonie entro 3 esagoni e per 2 turni dà alle colonie +5 difesa e +6 guarnigione. | su di sé, raggio 3 | 3 turni |

- Le capacità si usano dal riquadro «Arma segreta» nel pannello della nave. Pioggia orbitale, Raggio di Prometeo e Zar Bomba contano come l'attacco del turno.
- La **Pioggia orbitale** lascia le colonie con almeno 1 punto di integrità: per prenderle servono poi le truppe da sbarco.
- La **Zar Bomba** colpisce il settore bersaglio e i 6 attorno: ogni colonia nemica perde tutti gli edifici tranne il modulo di comando.
- Il **Drago di Giada** ripara anche, a ogni turno, le tue navi nel suo settore e in quelli vicini.
- Anche l'intelligenza artificiale prepara la sua arma segreta nelle partite lunghe e la usa appena ha un bersaglio.

![Arma segreta nello spazioporto](docs/screenshots/27-arma-segreta.jpg)

![Zar Bomba](docs/screenshots/28-zar-bomba.jpg)

## 17. Carte

![Mercato delle carte](docs/screenshots/09-mercato-carte.jpg)

Ogni fazione parte con un mazzo base di 12 carte e due carte esclusive. Giocare una carta costa **Punti Comando**. Alcune carte agiscono sulla nave o sull'esagono selezionato: selezionali prima di giocarla. Le carte giocate finiscono negli scarti e tornano nel mazzo quando si rimescola. Puoi anche scartare una carta.

Dal pulsante **Carte** si apre il **mercato**: 4 carte acquistabili con la scienza, che vanno nei tuoi scarti. Rinnovare il mercato costa 3 scienza.

| Carta | Tipo | PC | Prezzo (scienza) | Dove si trova | Effetto |
| --- | --- | --- | --- | --- | --- |
| **Spinta ionica** | Flotta | 1 | 6 | mazzo iniziale ×2, mercato | La nave selezionata ottiene +3 movimento. |
| **Contratto minerario** | Risorse | 1 | 6 | mazzo iniziale ×1, mercato | +14 metalli. |
| **Finanziamento governativo** | Risorse | 1 | 6 | mazzo iniziale ×2, mercato | +20 crediti. |
| **Celle a combustibile** | Risorse | 1 | 6 | mazzo iniziale ×1, mercato | +14 energia. |
| **Rifornimento viveri** | Risorse | 1 | 6 | mazzo iniziale ×1, mercato | +10 cibo e +8 acqua. |
| **Scansione profonda** | Esplorazione | 1 | 8 | mazzo iniziale ×1, mercato | Rivela 4 esagoni attorno all'esagono selezionato. |
| **Costruzione rapida** | Costruzione | 1 | 10 | mazzo iniziale ×1, mercato | Il prossimo edificio costa la metà. |
| **Salva di missili** | Combattimento | 2 | 10 | mazzo iniziale ×1, mercato | 6 danni a una nave nemica o aliena adiacente alla nave selezionata. |
| **Scudi deflettori** | Combattimento | 1 | 8 | mazzo iniziale ×1, mercato | +5 scafo alla nave selezionata, anche oltre il massimo. |
| **Riparazioni d'emergenza** | Flotta | 1 | 8 | mercato | Ripara completamente la nave selezionata. |
| **Squadra di sbarco** | Colonizzazione | 2 | 14 | mercato | La nave selezionata fonda una colonia dove si trova, anche se non è una nave colonia (la nave resta). |
| **Svolta scientifica** | Ricerca | 1 | 8 | mercato | +12 scienza. |
| **Pianificazione strategica** | Comando | 0 | 8 | mazzo iniziale ×1, mercato | Pesca 2 carte. |
| **Contatto xenologico** | Diplomazia | 2 | 12 | mercato | Pacifica i nativi del pianeta selezionato, oppure scaccia una nave aliena adiacente alla nave selezionata. |
| **Spionaggio industriale** | Intrigo | 2 | 12 | mercato | Ruba 15 crediti e 8 scienza alla fazione più ricca. |
| **Cantiere d'emergenza** | Flotta | 3 | 16 | mercato | Un incrociatore gratuito nella tua capitale. |
| **Lancio di sonda** | Flotta | 1 | 8 | mercato | Un esploratore gratuito nella tua capitale. |
| **Bombardamento orbitale** | Combattimento | 2 | 12 | mercato | 8 danni a nativi, nido alieno o colonia nemica nell'esagono selezionato, se una tua nave è lì o accanto. |
| **Mercato nero** | Intrigo | 1 | 8 | mercato | Paga 15 crediti, ottieni 6 terre rare. |
| **Squadra di recupero** | Esplorazione | 1 | 10 | mercato | Recupera con bottino doppio un relitto entro 2 esagoni dalla nave selezionata. |
| **Terraformazione** | Costruzione | 2 | 16 | mercato | Aumenta di 1 la ricchezza di cibo e acqua del pianeta selezionato (se è tuo). |
| **Sovraccarico produttivo** | Risorse | 2 | 14 | mercato | Riscuoti subito di nuovo la produzione di una tua colonia selezionata. |
| **Razzi riutilizzabili** | Fazione | 1 | — | esclusiva SpaceX | Tutte le tue navi +2 movimento in questo turno. |
| **Costellazione satellitare** | Fazione | 2 | — | esclusiva SpaceX | Rivela 4 esagoni attorno a ogni tua colonia e +6 crediti per colonia. |
| **Telescopio profondo** | Fazione | 1 | — | esclusiva NASA | Rivela tutti i pianeti e satelliti entro 7 esagoni dalla capitale. |
| **Programma lunare** | Fazione | 2 | — | esclusiva NASA | +15 scienza e una nave colonia gratuita nella capitale. |
| **Capsula affidabile** | Fazione | 1 | — | esclusiva Agenzia Spaziale Russa | Ripara tutte le tue navi e dà loro +1 movimento. |
| **Stazione orbitale** | Fazione | 2 | — | esclusiva Agenzia Spaziale Russa | +15 metalli e tutte le tue colonie tornano a piena integrità. |
| **Palazzo celeste** | Fazione | 2 | — | esclusiva Agenzia Spaziale Cinese | I prossimi 2 edifici sono gratuiti. |
| **Via della seta stellare** | Fazione | 1 | — | esclusiva Agenzia Spaziale Cinese | +5 crediti e +2 cibo per ogni tua colonia. |

## 18. Carte speciali

![Carte speciali](docs/screenshots/10-carte-speciali.jpg)

Ci sono 26 carte speciali, comuni, rare o leggendarie (probabilità 70%, 25% e 5%). Si equipaggiano dal pulsante **Speciali**:

- **Moduli nave:** si montano su una tua nave. Il numero di slot dipende dal tipo di nave, e alcuni moduli servono solo su navi armate.
- **Protocolli colonia:** 1 per colonia.
- **Dottrine:** 2 per tutto l'impero.

Si ottengono dai relitti, dalle rovine aliene, distruggendo i nidi o dal **laboratorio prototipi** (8 terre rare e 15 scienza). Ogni fazione parte con una carta speciale comune.

#### Modulo nave

| Carta speciale | Rarità | Effetto |
| --- | --- | --- |
| **Motore a curvatura** | Rara | +2 movimento a ogni turno. |
| **Cannone a rotaia** | Comune | +2 attacco. Serve una nave armata. |
| **Scafo in grafene** | Comune | +6 scafo massimo. |
| **Occultamento olografico** | Rara | Gli alieni non vedono questa nave e non la attaccano. |
| **Drone di recupero** | Comune | Bottino doppio quando questa nave recupera un relitto. |
| **Sonde a sciame** | Comune | +2 raggio visivo. |
| **Rostro al plasma** | Rara | Chi viene attaccato da questa nave non può rispondere al fuoco. |
| **Nanoriparatori** | Comune | Ripara 2 scafo all'inizio di ogni turno. |
| **Trivella a ultrasuoni** | Comune | Estrazione dagli asteroidi doppia per questa nave. |
| **Vela fotonica** | Comune | Le nebulose non rallentano questa nave. |
| **Cuore di Vorr** | Leggendaria | Un cristallo vivo strappato a un colosso: +4 attacco e +8 scafo. |
| **Salto quantico** | Leggendaria | Una volta per turno la nave può saltare in un esagono esplorato entro 6, ignorando ostacoli. |

#### Protocollo colonia

| Carta speciale | Rarità | Effetto |
| --- | --- | --- |
| **Ascensore spaziale** | Rara | +1 cantiere in questa colonia. |
| **Bioreattore simbiotico** | Comune | +4 cibo e +2 acqua a turno. |
| **Cupola geodetica** | Comune | +8 difesa. |
| **Banca dati aliena** | Rara | +4 scienza a turno. |
| **Fonderia orbitale** | Comune | +5 metalli a turno. |
| **Borsa galattica** | Comune | +6 crediti a turno. |
| **Reattore a punto zero** | Leggendaria | +15 energia a turno, senza consumi. |
| **Scudo temporale** | Leggendaria | Gli alieni non possono distruggere la colonia e le truppe nemiche ne prendono il controllo a metà velocità. |

#### Dottrina

| Carta speciale | Rarità | Effetto |
| --- | --- | --- |
| **Dottrina dei pionieri** | Comune | Tutti i tuoi esploratori +2 movimento. |
| **Mente alveare** | Rara | +1 Punto Comando a ogni turno. |
| **Archivio infinito** | Rara | +1 carta in mano. |
| **Patto xenologico** | Rara | Gli alieni fanno 1 danno in meno a navi e colonie. |
| **Economia di guerra** | Comune | +10 crediti per ogni nemico o alieno distrutto. |
| **Cronometria** | Leggendaria | Tutte le costruzioni richiedono 1 turno in meno (minimo 1). |

## 19. Alieni e nativi

Gli alieni escono dai **nidi**, invalicabili e con difesa 2, e attaccano navi e colonie dopo il turno dell'ultimo giocatore. Distruggere un nido dà scienza e punti e può dare una carta speciale.

| Alieno | Scafo | Attacco | Difesa | Movimento | Descrizione |
| --- | --- | --- | --- | --- | --- |
| **Sciame Xilid** | 5 | 3 | 1 | 3 | Insettoidi telepatici: veloci e fragili, colpiscono in branco. |
| **Colosso Vorr** | 14 | 5 | 3 | 1 | Entità cristalline: lente ma devastanti. |
| **Predoni Umbrali** | 8 | 4 | 2 | 2 | Nomadi che vivono tra i relitti e saccheggiano le colonie. |

Alcuni pianeti sono abitati da **nativi** ostili (difesa 2). Per colonizzare quei pianeti devi prima sconfiggere i nativi o pacificarli.

| Nativi | Resistenza | Descrizione |
| --- | --- | --- |
| **Nativi Kesh** | 10 | Tribù sotterranee che difendono il loro mondo con armi biologiche. |
| **Alveare Thorn** | 14 | Una mente collettiva che considera ogni atterraggio un'invasione. |
| **Coscienza Lumen** | 8 | Esseri di luce: si possono pacificare con il contatto xenologico. |

## 20. Conquista, assedio e invasione

Le navi **da sole non conquistano un pianeta**: possono sconfiggere la flotta in orbita e abbattere le difese (l'integrità non scende sotto 1), ma per prenderlo servono le truppe. I passi sono quattro, e il pannello di ogni colonia nemica mostra a che punto sei:

1. **Dominio dell'orbita:** nessuna nave nemica sopra il pianeta e almeno una tua nave da guerra sul posto.
2. **Difese abbattute:** l'integrità della colonia dev'essere scesa a metà o meno.
3. **Sbarco:** porta le truppe nella stessa orbita e premi «Sbarca».
4. **Controllo del pianeta:** la battaglia di terra dura più turni; al 100% la colonia è tua con tutti i suoi edifici.

Gli alieni, se azzerano l'integrità di una colonia, la radono al suolo. La Russia ha +50% di difesa delle colonie.

### Difese planetarie

![Cannone ionico](docs/screenshots/25-difese-planetarie.jpg)

Le ricerche **Difesa planetaria**, **Balistica orbitale** e **Armi ioniche** sbloccano difese specializzate (valori completi nella tabella «Difesa» del capitolo 14):

- **Batteria antinave:** difesa e soprattutto danni di contrattacco contro chi attacca la colonia.
- **Bunker corazzato:** rinforza la guarnigione contro gli sbarchi e alza l'integrità massima.
- **Caserma:** addestra le forze di terra, aggiunge guarnigione, un posto di presidio per livello e la leva di fanteria.
- **Silo missilistico orbitale:** all'inizio di ogni tuo turno colpisce da solo fino a due navi nemiche entro 1 esagono.
- **Cannone ionico:** molta difesa e contrattacco; la nave colpita dal contrattacco perde tutto il movimento.

### Armi d'assedio

- **Monitore d'assedio** (spazioporto III, «Balistica orbitale»): danni ×3 contro colonie, nidi e nativi e +3 a ogni battaglia di terra che appoggia dall'orbita.
- **Bombe orbitali:** +3 danni contro colonie, nidi e nativi.
- **Missili penetranti:** la colonia attaccata non somma la sua difesa al tiro.
- **Testate EMP:** la colonia colpita non risponde al fuoco.

I tre potenziamenti si montano allo spazioporto (tabella del capitolo 16).

### Forze di terra e mech

| Truppa | Forza | Speciale | Turni | Requisiti | Costo |
| --- | --- | --- | --- | --- | --- |
| **Fanteria da sbarco** | 4 | — | 1 | spazioporto I, caserma I | 16 Crediti, 8 Metalli, 6 Cibo |
| **Genieri d'assalto** | 2 | annullano fino a 4 punti di bunker e caserme | 1 | spazioporto I, caserma II | 22 Crediti, 14 Metalli, 1 Terre rare |
| **Mezzi corazzati da sbarco** | 7 | — | 2 | spazioporto II, caserma I | 26 Crediti, 22 Metalli |
| **Mech da battaglia** | 9 | +2 a ogni altra truppa | 3 | spazioporto II, caserma II, «Robotica da combattimento» | 40 Crediti, 36 Metalli, 4 Terre rare |
| **Mech Sentinella** | 5 | forza 11 in difesa | 2 | spazioporto II, caserma II, «Robotica da combattimento» | 36 Crediti, 40 Metalli, 3 Terre rare |
| **Mech Titano** | 16 | +3 a ogni altra truppa | 4 | spazioporto III, caserma III, «Robotica da combattimento» | 80 Crediti, 70 Metalli, 12 Terre rare, 20 Energia |

- **Armi combinate:** +2 se schieri due specialità tra fanteria, corazzati e mech, +5 se le schieri tutte e tre.
- **Mech davanti:** i danni colpiscono prima le unità più corazzate, quindi i mech proteggono la fanteria.
- **Ferite:** un'unità danneggiata perde forza, fino a metà.
- **Veterani:** ogni conquista, invasione respinta o vittoria sui nativi dà +1 forza alle truppe che hanno combattuto, fino a +3 (le stelle accanto al nome).
- **Potenziamenti:** allo spazioporto si montano Esoscheletri (+2) e, sui mech, Cannoni a rotaia (+4).

| Pianeta | Fanteria | Corazzati | Mech |
| --- | --- | --- | --- |
| Roccioso, Desertico | — | +25% | — |
| Oceanico | — | −40% | — |
| Ghiacciato | −20% | −20% | — |
| Vulcanico, Luna ghiacciata | −20% | — | +20% |
| Rigoglioso | +25% | −20% | — |
| Gigante gassoso | — | −50% | −20% |
| Luna rocciosa | — | — | +20% |

### La battaglia di terra

![Sbarco](docs/screenshots/40-sbarco.jpg)

Si combatte un round allo sbarco e uno all'inizio di ogni turno dell'invasore. Ogni round confronta:

- **Invasori** = forza delle truppe + supporto dei mech + armi combinate + **appoggio dall'orbita** (un terzo dell'attacco delle tue navi armate lì sopra più il bonus dei monitori, fino a +8) + un dado.
- **Guarnigione** = milizia dei coloni (4, +1 ogni 3 edifici, +4 sulla capitale) + caserme e bunker + un quarto della difesa della colonia + truppe di presidio + un dado. La milizia cala con l'integrità della colonia e man mano che il nemico avanza.

A parità di totale il controllo cresce del 12%, più o meno 3 punti per ogni punto di differenza (da −25% a +40% per round). Entrambe le parti subiscono danni.

![Battaglia di terra](docs/screenshots/23-invasione-di-terra.jpg)

| Ordine | Effetto |
| --- | --- |
| **Assalto** | controllo +40%, perdite +50% |
| **Avanzata** | normale |
| **Trincea** | non avanza, perdite −60%: per aspettare rinforzi |

Puoi mandare **rinforzi** (entrano in battaglia dal round successivo) o **ritirare** le truppe finché domini l'orbita. Mentre si combatte, la colonia non si ripara e le zone occupate non producono.

**Come ci si difende:**

- **Presidio:** ogni colonia ospita 2 truppe, più una per livello della caserma. Portale in orbita e premi «Schiera». Recuperano 2 punti a turno.
- **Leva di fanteria:** con una caserma attiva, una volta per turno e anche sotto invasione, 24 Crediti, 12 Metalli e 8 Cibo per una fanteria subito schierata.
- **Riprendi l'orbita:** senza navi da guerra sopra il pianeta gli invasori combattono al 70%, si logorano e non possono completare la conquista.

Contro i **nativi** basta uno scontro solo e non serve il dominio dell'orbita. Se vinci, il pianeta resta libero per una nave colonia e le truppe sopravvivono.

### Navi in orbita

Le navi armate ferme sopra un pianeta aiutano **senza consumare azioni né passi**:

- quando una tua nave o squadra attacca una colonia, le altre tue navi nello stesso esagono aggiungono il loro fuoco (un terzo del loro attacco, fino a +10) e alzano il contrattacco che la colonia deve sostenere;
- durante una battaglia di terra danno l'appoggio dall'orbita (fino a +8);
- sopra una tua colonia la difendono (fino a +5 difesa) e ricevono la **Copertura planetaria** (fino a +4 difesa).

**Le difese del pianeta partecipano alle battaglie in orbita con il difensore.** Quando si combatte tra navi sopra una colonia, torrette, batterie, cannoni e scudi aggiungono fino a +6 ai tiri del proprietario e fino a 10 danni nel contrattacco, anche se la nave attaccata viene distrutta. Il loro contributo cala con l'integrità della colonia. Le Testate EMP annullano il contrattacco, il Cannone ionico blocca i motori di chi attacca.

## 21. Diplomazia

![Diplomazia](docs/screenshots/34-diplomazia.jpg)

Il pulsante **Diplomazia** in alto apre l'elenco delle altre fazioni, con punti, colonie, navi, il tipo di avversario (giocatore o IA, con livello e strategia se nota) e il vostro rapporto:

| Rapporto | Effetto |
| --- | --- |
| **Nessun accordo** | Potete attaccarvi liberamente. |
| **Tregua** | Per alcuni turni nessuno dei due può attaccare l'altro, nemmeno con carte o armi speciali. Alla scadenza si torna senza accordi. |
| **Alleanza** | Non potete attaccarvi, vedete quello che vede l'alleato e le vostre navi passano nei settori dell'altro. Chi rompe l'alleanza passa prima a una tregua di 3 turni. |

- **Tregua.** Dura 8 turni. Finché è in corso nessuno dei due può attaccare le navi o le colonie dell'altro, invaderle, bombardarle, colpirle con carte (Salva di missili, Spionaggio...) o con le armi speciali ad area. Alla scadenza si torna senza accordi.
- **Alleanza.** Oltre alla protezione della tregua, vedete tutto quello che vede l'alleato (navi e colonie) e le vostre navi possono attraversare e fermarsi nei settori occupati dall'alleato. Per un'alleanza l'IA chiede prima una tregua di almeno 2 turni. Chi **rompe l'alleanza** la trasforma in una tregua di 3 turni: niente attacchi a sorpresa.
- **Scambi, tributi e richieste.** Con «Scambio o tributo» indichi cosa offri e cosa chiedi tra crediti, metalli, energia, cibo, acqua, terre rare e scienza. Se compili solo «Offri» è un **tributo** (un regalo, utile per comprare la pace); se compili solo «Chiedi» è una **richiesta**. Le risorse passano di mano solo se l'altra fazione accetta e se entrambi le hanno ancora.
- **Proposte.** Le proposte ricevute arrivano come avviso con **Accetta** e **Rifiuta** e restano anche nel pannello Diplomazia, dove puoi ritirare le tue. Scadono dopo 2 turni. Al massimo 4 proposte in attesa per fazione. Si può trattare anche quando non è il proprio turno.
- **L'IA** risponde subito. Accetta uno scambio se ci guadagna (la mercante si accontenta di meno, la conquistatrice vuole di più), paga una richiesta solo se sei molto più forte, firma una tregua più volentieri se è in difficoltà o se è mercante o scienziata, e rifiuta le alleanze con chi è troppo avanti nel punteggio. Ogni tanto propone lei una tregua (se la stai colpendo e sei più forte), un'alleanza dopo una lunga tregua o uno scambio tra le risorse che le avanzano e quelle che le mancano.
- Nel registro della partita e nel pannello Diplomazia vedi anche gli accordi tra le altre fazioni.
- In modalità **annientamento**, se le fazioni rimaste in gioco sono tutte alleate tra loro la partita finisce: vince l'alleanza e il primo posto va a chi ha più punti.

## 22. Eventi galattici

![Evento galattico](docs/screenshots/36-evento-galattico.jpg)

Se l'host li lascia attivi in sala d'attesa, dal turno 6 la galassia può cambiare all'improvviso: a ogni nuovo giro c'è una probabilità su tre che parta un evento, con almeno 4 turni tra uno e l'altro. Tutti ricevono un avviso con la descrizione e, dove serve, il pulsante **Mostra sulla mappa**. Gli eventi in corso compaiono come gettoni in alto sulla mappa: cliccali per i dettagli.

| Evento | Durata | Effetto |
| --- | --- | --- |
| **Tempesta ionica** | 3 turni | Una tempesta di particelle cariche avvolge una regione della galassia: le navi al suo interno hanno metà dei passi e perdono 1 punto di scafo a ogni turno. |
| **Incursione dei Predoni** | immediato | Una banda di Predoni Umbrali compare vicino alle colonie della fazione più ricca di punti. |
| **Scoperta aliena** | immediato | I sensori rilevano una reliquia dei Precursori alla deriva: chi la recupera con una nave ottiene scienza, terre rare e una carta speciale rara. |
| **Crisi economica** | 3 turni | I mercati della galassia crollano: le entrate di crediti di tutte le fazioni calano del 30%. |
| **Boom dei commerci** | 3 turni | Le rotte commerciali sono in fermento: le entrate di crediti di tutte le fazioni crescono del 30%. |
| **Pioggia di meteore** | immediato | Uno sciame di meteore si frantuma nella galassia: compaiono nuovi campi di asteroidi da sfruttare. |
| **Brillamento stellare** | 2 turni | Le stelle eruttano energia: le colonie producono +3 energia ciascuna, ma le navi vicine a una stella (entro 1 settore) perdono 2 punti di scafo a turno. |

- La **tempesta ionica** si vede sulla mappa come una zona azzurra percorsa da fulmini, con raggio 3 settori.
- La **reliquia dei Precursori** è segnata da un anello dorato: chi la recupera per primo con una nave che può recuperare relitti ottiene 20 crediti, 8 terre rare e 25 scienza in più del solito bottino alieno e una carta speciale almeno rara.
- L'**incursione dei Predoni** colpisce chi è primo in classifica: un buon motivo per tenere qualche nave a difesa.
- Crisi economica e boom dei commerci non possono essere attivi insieme. I loro effetti si vedono già nelle entrate a turno in alto.

![Tempesta ionica](docs/screenshots/37-tempesta-ionica.jpg)

## 23. Punteggio e vittoria

| Fonte | Punti |
| --- | --- |
| Ogni colonia | 5 |
| Ogni edificio | 1 per livello (I = 1, II = 2, III = 3) |
| Ogni relitto recuperato | 2 |
| Ogni nemico distrutto | 2 |
| Ogni 10 scienza spesa | 1 |

In modalità **Standard** chi raggiunge **180 punti** vince, ma il round si chiude sempre: tutti giocano lo stesso numero di turni. Se più giocatori superano la soglia vince il punteggio più alto. Se nessuno arriva a 180, al **turno 120** vince chi ha più punti.

In modalità **Annientamento totale** i punti servono solo come spareggio: vince l'ultima fazione rimasta. Se dopo **220 turni** ci sono ancora più fazioni in gioco, vince chi ha più punti.

Un giocatore che resta senza colonie e senza navi colonia è eliminato.

## 24. Audio

![Comandi audio](docs/screenshots/11-audio.jpg)

Il pulsante **Audio** in alto apre i comandi:

- **Musica:** interruttore e volume. La musica ambient lascia il posto a un tema di battaglia durante ogni scontro.
- **Effetti:** interruttore, volume e un pulsante di prova. Ci sono suoni per dadi, colpi, critici, schivate, esplosioni, vittorie e sconfitte. Il bottino ha monete per le risorse, un fruscio per le carte e un arpeggio per le carte speciali, e c'è un suono anche per l'inizio del tuo turno.

Tutti i suoni sono generati dal browser, senza file da scaricare, e le impostazioni restano salvate nel browser.

## 25. Scorciatoie da tastiera

| Tasto | Azione |
| --- | --- |
| **N** | prossima nave o squadra che può muovere |
| **Barra spaziatrice** | salta l'animazione del combattimento |
| **Clic sinistro** | seleziona nave, squadra o settore (non muove mai) |
| **Clic destro** su un esagono | muove, attacca o imposta la rotta della nave o squadra selezionata |
| **Doppio clic** | seleziona l'oggetto del settore; sulla tua colonia apre la superficie |
| **Clic destro** sulla nave selezionata | annulla il suo viaggio |
| **Esc** | deseleziona |
| **Rotellina** | zoom della mappa, dell'albero delle ricerche e della superficie del pianeta |

## 26. Consigli strategici

- **Espandi presto:** ogni colonia vale 5 punti e moltiplica la produzione. Usa gli esploratori per trovare mondi ricchi.
- **Guarda il terreno:** un edificio sul terreno giusto rende il doppio, e un sottosuolo ricco fino a ×2. Il pannello della superficie mette in cima le scelte ideali.
- **Ogni pianeta si regge da solo:** prima di laboratori e fabbriche costruisci un campo solare; prima di un biodomo, un estrattore di ghiaccio. Un pianeta oceanico con piattaforme di dissalazione è perfetto per l'agricoltura.
- **Compra tempo con la diplomazia:** una tregua con il vicino più forte ti lascia crescere in pace per 8 turni; un tributo ben dosato può convincere un'IA indecisa.
- **Scambia gli avanzi:** se ti avanzano metalli e ti mancano terre rare, proponi uno scambio. L'IA mercante è la più disponibile.
- **Insegui le reliquie:** una reliquia dei Precursori vale quasi quanto un nido distrutto. Tieni un esploratore pronto.
- **Occhio alle tempeste:** non mandare una flotta d'attacco dentro una tempesta ionica, arriverebbe lenta e ammaccata.
- **Cantieri:** le Fabbriche danno un cantiere in più e navi meno care, e spesso conviene costruirle presto.
- **Scienza:** le ricerche sbloccano edifici e valgono punti. Le carte del mercato rafforzano il mazzo.
- **Squadre:** due o tre incrociatori insieme abbattono nidi e colonie in un solo turno e incassano un solo contrattacco.
- **Difendi le colonie di confine** con torrette e scudi: una colonia conquistata passa al nemico con tutti i suoi punti.
- **Parcheggia la flotta:** le navi ferme sopra una tua colonia la difendono senza spendere azioni, e quelle sopra una colonia nemica rinforzano ogni attacco e ogni sbarco.
- **Ordina in anticipo:** le navi grandi richiedono molti turni di varo, quindi metti in coda le corazzate prima di averne bisogno.
- **Prepara lo sbarco:** prima la flotta, poi le bombe fino a metà integrità, infine le truppe. Un Titano o un mech con fanteria e mezzi corazzati vale molto più della somma delle singole unità.
- **Non lasciare sguarnita la capitale:** un paio di Mech Sentinella e un bunker costringono il nemico a portare un vero esercito.
