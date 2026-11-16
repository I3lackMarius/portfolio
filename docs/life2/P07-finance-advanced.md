# P07 — Finance Advanced: final acceptance

## Decision

**COMPLETATO — P07 pronta per l'accettazione del Product Owner.**

P07A–P07D remain implemented on `life2/p07-finance-advanced`, based on
P07D checkpoint `df01d20`. The acceptance pass did not rewrite the phases. It
added synthetic cross-module financial-invariant tests, expanded browser
coverage, corrected four unstable Hook dependencies in `FinancePage.jsx`, and
captured permanent P07A/P07B/P07C screenshots. P07-R1 implements deterministic
categorization and retroactive confirmation; P07-R2 adds ownership shares,
mortgage reconciliation and dated manual FX conversion; P07-R3 completes
investment cost basis, opening positions, contribution plans, atomic ledger
linking and auditable corrections.

The canonical Finance transaction ledger remains the sole source of recorded
activity. The end-to-end acceptance scenario now uses the transfer API for the
broker contribution, and verifies that the investment operation is recorded
atomically without duplicating cash or consumption spending. All essential
requirements in the acceptance checklist are operational and covered by
synthetic integration/browser verification. Deferred items and technical debt
are distinguished below.

No branch was created, `main` was not changed, and no merge, push, deployment,
or P08 work was performed.

## Requirement assessment

“Essential” here means explicitly included in the P07 acceptance requirements
checked for this final pass. Features explicitly marked optional, or that are
correctly unavailable in the absence of required data, are identified
separately.

### P07A — budget and cash flow

| Requisito | Stato implementativo | Evidenza | Test disponibile | Eventuale limitazione |
| --- | --- | --- | --- | --- |
| Budget, allocazioni e copia al periodo successivo | Operativo | `FinancePlanningPanel.jsx`; budget tenant-scoped | Finance integration; browser creates and copies a budget | No cross-currency budget conversion |
| Rimborsi/reversal e trasferimenti | Operativo per rimborsi totali e reversal | La reversal append-only è collegata al movimento originario e riduce i totali della relativa categoria; trasferimenti distinguono capitale e commissioni | `budgetPlanning.test.js`; ledger reversal e atomic transfer integration; browser reversal | I rimborsi parziali non hanno un flusso distinto; non sono richiesti dalla specifica P07 verificata |
| Ricorrenze e collegamento a movimento esistente | Operativo | Occorrenze previsionali si registrano collegandole a un movimento già registrato | Finance integration; browser links a synthetic movement | Non genera automaticamente un movimento ledger |
| Obiettivi e contributi virtuali | Operativo | Contributi non modificano liquidità o ledger | Finance integration; browser records a contribution | Nessun movimento reale viene creato per scelta di dominio |
| Cash flow | Operativo | Entrate, consumi, trasferimenti, commissioni e forecast hanno totali distinti per valuta | Domain/integration tests; analytics API and browser | Nessuna conversione valutaria |
| Regole deterministiche di categorizzazione, priorità, protezione delle modifiche manuali, preview/conferma retroattiva | Operativo (P07-R1) | Regole tenant-scoped, matching AND, priorità stabile, provenienza automatica e conferma auditata | Unit, API/import/bank-sync integration e browser E2E sintetico | Preview limitata a 250 movimenti per richiesta; le categorie manuali e storiche senza provenienza sono protette per default |

### P07B — net worth

| Requisito | Stato implementativo | Evidenza | Test disponibile | Eventuale limitazione |
| --- | --- | --- | --- | --- |
| Asset, passività e valutazioni storiche | Operativo | Modelli separati e valorizzazioni datate; snapshot per valuta | Finance integration; browser Net Worth; screenshot P07B | Valori inseriti manualmente |
| Immobili e quote di proprietà | Operativo (P07-R2) | Gli immobili registrano una quota in basis points; patrimonio e storico espongono il valore lordo e la quota posseduta | Finance integration verifica quota 50% su valore sintetico; browser E2E | Quote statiche, non storicizzate separatamente |
| Mutui e capitale residuo | Operativo (P07-R2) | Condizioni facoltative mantengono compatibilità con i record precedenti; capitale residuo aggiornato dalle rate collegate | Finance integration verifica saldo prima/dopo e storico | Piano indicativo; non sostituisce il piano del creditore |
| Rata collegata al ledger, ripartizione capitale/interessi/commissioni e piano indicativo | Operativo (P07-R2) | Una rata collega un’uscita booked esistente; importo ledger invariato, capitale riduce il debito, interessi/commissioni restano spesa | Integration verifica atomicità, idempotenza, retry, owner/member, audit e date; browser collega un movimento | La rata non viene generata automaticamente; l’utente deve registrare prima il movimento |
| Tassi di cambio manuali e conversioni datate | Operativo (P07-R2) | FX tenant-scoped e idempotente; conversione usa ultimo tasso diretto/inverso applicabile alla data | Integration verifica tasso storico, conversione e valuta mancante; browser crea un tasso sintetico | Nessuna triangolazione tra valute; i tassi sono manuali |
| Patrimonio netto senza doppio conteggio | Operativo | Quote possedute, liquidità bancaria, attività, passività e saldo/titoli del portafoglio sono conteggiati una sola volta | Test d’invariante sintetico e integrazione net-worth; il conto broker mappato è escluso dalla liquidità bancaria ordinaria | Le valutazioni e i cambi sono manuali |

### P07C — investments

| Requisito | Stato implementativo | Evidenza | Test disponibile | Eventuale limitazione |
| --- | --- | --- | --- | --- |
| Portafogli, strumenti, acquisti/vendite, quote frazionarie | Operativo | Quantità a scala `10^8`; timeline rifiuta cassa negativa e vendite scoperte | Domain/integration; browser trade and valuation | Nessun collegamento a broker esterni |
| Costo medio | Operativo (P07-R3) | Il costo delle posizioni usa minor units; acquisti includono commissioni, le vendite rilasciano il costo medio e calcolano il P/L realizzato | Domain e Finance integration; UI Investments | Rendimenti XIRR/TWR opzionali se i dati non bastano; nessun tax-lot accounting |
| Commissioni, dividendi, versamenti e prelievi | Operativo | Tipi operazione distinti; cassa e contributi calcolati in minor units | Domain/integration; browser contribution/trade | — |
| Posizioni iniziali | Operativo (P07-R3) | Operazione append-only esplicita con quantità e costo base, senza modificare la cassa | Domain e Finance integration; UI Investments | Il costo base è fornito dall’utente |
| Valutazioni | Operativo | Valutazioni datate e stato stale se precedono l’ultimo trade | Finance integration; browser; screenshot P07C | Prezzi inseriti manualmente |
| Performance | Operativo per le metriche supportate | Valore corrente, costo base, P/L realizzato e non realizzato distinti | Domain/Finance integration; net-worth e browser | XIRR/TWR restano opzionali se i dati non bastano |
| PAC e contributi previsti/effettivi | Operativo (P07-R3) | Piano periodico tenant-scoped; previsioni separate dalle contribuzioni effettive registrate | Finance integration; UI Investments e browser E2E | Il piano è una previsione e non crea movimenti ledger |
| Collegamento al ledger e operazioni composte atomiche | Operativo (P07-R3) | Trasferimenti verso/da conto broker e operazioni investimento si aggiornano nella stessa transazione; movimenti booked esistenti sono collegabili senza duplicarli | Finance integration copre trasferimenti, collegamento, reversal, idempotenza e rollback; browser E2E | Il movimento deve rispettare conto, valuta, data e importo richiesti |
| Correzioni auditabili e idempotenza | Operativo (P07-R3) | Correzioni append-only con storno/sostituzione auditabili; idempotenza sulle scritture | Finance integration e audit assertions; UI Investments | Le operazioni collegate a trasferimenti non si correggono dal flusso generico |
| Integrazione nel patrimonio | Operativo, senza doppio conteggio | Liquidità portafoglio e strumenti valutati sono esposti separatamente; il conto broker mappato non viene contato di nuovo come liquidità bancaria | Finance integration; scenario d’invariante e browser Net worth | — |

### P07D — financial intelligence

| Requisito | Stato implementativo | Evidenza | Test disponibile | Eventuale limitazione |
| --- | --- | --- | --- | --- |
| KPI finanziari; cash flow e risparmio distinti | Operativo | Definizioni esplicite; liquidità, surplus operativo e flusso netto sono distinti | Analytics integration; browser Analysis | Tassi e totali rimangono per valuta |
| Analisi spese e confronti temporali | Operativo | Categorie e periodi confrontabili dal ledger | Analytics domain/integration; browser expense report | Nessuna conversione FX |
| Forecast e scenari senza mutazioni ledger | Operativo | Input espliciti e calcolo non persistente | Integration asserisce che i saldi non cambiano; browser forecast/scenarios | Orizzonte 1–120 mesi; nessun rendimento predefinito |
| Insight | Operativo, insieme limitato di regole | Over-budget, crescita spese, movimenti bank-sync non classificati | Analytics integration | Nessuna raccomandazione, riconciliazione o insight sull’età dati bancaria |
| Report mensili/annuali, patrimonio e investimenti | Operativo | Report basati sulle API esistenti | Analytics integration; browser monthly report | Serie storiche patrimoniali non inferite |
| Export CSV protetto | Operativo | Neutralizzazione dei prefissi formula e risposta `no-store` | Integration verifica contenuto CSV | — |
| Coerenza con Overview | Operativo per i dati correnti condivisi | Overview legge saldo e movimenti Finance live | Browser E2E | — |
| Autonomia finanziaria (runway) | Rinviata, non essenziale per l’accettazione P07 definita in questa verifica | Il KPI dichiara `unavailable` finché non esiste una configurazione esplicita delle categorie essenziali | Analytics integration verifica che non venga inventato un valore | Manca una configurazione utente delle spese essenziali; nessuna stima o categoria viene inferita |

## Invarianti finanziari verificati

Il test sintetico d’integrazione in
`backend/life/finance/finance.integration.test.js` verifica i valori seguenti
in minor units EUR, attraverso le API, senza conti bancari o dati di produzione:

1. Apertura conti: `2.000 + 500 = 2.500`.
2. Entrate `+2.000`, spese `−700`, trasferimento interno `200` a saldo zero:
   liquidità `3.800`; budget `900 − 700 = 200`; patrimonio iniziale
   `3.800 + 100.000 − 60.000 = 43.800`.
3. Trasferimento API di `1.000` verso il conto broker mappato, acquisto di 10
   quote a `100`, valutazione a `110`: liquidità bancaria `2.800`, liquidità
   broker `0`, strumenti `1.100`, patrimonio `43.900`, profitto non realizzato
   `100`. Il trasferimento non diventa spesa e il ledger contiene le due gambe
   del trasferimento una sola volta.
4. Consumo `700`; avanzo operativo `2.000 − 700 = 1.300`; variazione
   complessiva della liquidità dall’apertura `2.800 − 2.500 = +300`.

Forecast e scenari non cambiano il ledger. Le asserzioni controllano anche
spese di consumo `700`, avanzo operativo `1.300` e nessun doppio conteggio tra
conto broker, cassa del portafoglio e titoli. Le mutazioni composte sono
transazionali e idempotenti.

## Sicurezza e integrità dati

- I test API e browser coprono isolamento tenant, membership owner/member,
  entitlement Finance, accesso admin senza membership, cambio workspace,
  sessione revocata al logout, idempotenza, transazioni atomiche dei
  trasferimenti, import atomico, audit delle correzioni ledger e export.
- Il browser cambia workspace e verifica che non rimangano visibili dati del
  tenant precedente. La pagina Finance viene rimontata al cambio tenant.
- Le richieste mutate dei flussi Finance usano la protezione CSRF esistente;
  la suite include test dedicati del middleware e test d’integrazione autenticati.
- Non sono state effettuate richieste Enable Banking live; i flussi bancari
  coperti sono sintetici/offline. Nessuna chiave PEM è stata letta.
- `.env` è ignorato e non tracciato. La build è stata eseguita con `envDir`
  temporaneo vuoto e variabili di credenziale esplicitamente rimosse.

I quattro warning `react-hooks/exhaustive-deps` di `FinancePage.jsx` sono stati
corretti stabilizzando i fallback di categorie e conti. Un confronto ESLint
contro `df01d20` conferma `4 → 0` warning Hook e nessun nuovo finding; restano
gli stessi 53 errori `react/prop-types`, debito tecnico preesistente. Non sono
state aggiunte eccezioni ESLint.

## Verifica finale

| Verifica | Risultato |
| --- | --- |
| Branch/checkpoint | `life2/p07-finance-advanced`, base `df01d20`; QA `2b97071`; R1 `3f7fe51`; R2 `bc2eb2f`; R3 `24df7d7` |
| Suite completa Node 26.13.1 dopo P07-R3 | Baseline 241 preservata; **251 passati, 0 falliti, 0 saltati** |
| Browser E2E sintetico dopo P07-R3 | **24 checkpoint passati**, inclusi PAC, trasferimenti broker, correzione investimento, mutuo e FX |
| Matrice responsive della shell | 20 misure (10 viewport × 2 temi) |
| Matrice sezioni Planning / Net worth / Investments / Analysis | **80 misure** (4 × 10 viewport × 2 temi), overflow orizzontale: **0** |
| P07-R1 — matrice regole di categorizzazione | **20 misure aggiuntive** (10 viewport × 2 temi), overflow orizzontale: **0** |
| Errori JS browser | 0 page errors; 0 richieste fallite non cancellate; 0 HTTP inattesi. I 6 errori console sono 401 attesi dai probe anonimi |
| Build produzione | Configurazione reale `vite.config.js`, envDir vuota, 1096 moduli compilati; dettagli e dimensioni sotto |
| ESLint | I file mirati modificati passano; restano i 53 errori PropTypes preesistenti in `FinancePage.jsx`, warning Hook 0 (baseline 4), nessuna nuova eccezione |
| `git diff --check` | Passato |
| Processi browser/API | Harness terminato; porte 5173 e 5001 chiuse |

I 24 checkpoint E2E coprono portfolio pubblico, login, workspace Finance,
movimenti/trasferimenti/import CSV, Planning, immobili/passività,
rate mutuo e FX, trasferimenti al broker, creazione PAC, operazioni e correzioni
d’investimento, valutazioni, Analysis e report CSV, coerenza Overview, cambio workspace,
accesso negato senza entitlement/membership, permessi member, revoca server-side
al logout, persistenza tema, drawer mobile e menu utente.

La suite completa mantiene le regressioni di Accounts, ledger, trasferimenti,
import CSV/XLSX, banking sintetico/offline, Overview e autorizzazione tenant.
Non sono state eseguite richieste bancarie live.

La matrice usa i viewport
`320×568, 390×844, 430×932, 768×1024, 820×1180, 1024×768, 1280×720,
1440×900, 1920×1080, 2560×1440` in Light e Dark. Le quattro sezioni sono
state misurate individualmente. Planning ha 1 form, Net worth 4, Investments
3; Analysis mostra 1 tabella e 0 grafici (il trend è una tabella). Il JSON
completo, inclusi dimensioni shell/sidebar/contenuto e modalità navigazione,
è [p07-responsive-section-measurements.json](./screenshots/p07-responsive-section-measurements.json).
Il drawer mobile, il menu utente desktop e il ridimensionamento dinamico sono
stati verificati.

La build ha caricato `vite.config.js` effettivo (Vite 4.5.9, plugin React,
alias, define e opzioni repository), impostando solo `envDir` vuota e `outDir`
temporanea. Non ha usato `configFile:false` né letto `.env`. Sono stati
compilati 1096 moduli: JavaScript minificato **1.570.955 byte**
(446.685 byte gzip), CSS **86.723 byte** (15.646 byte gzip); tutti gli asset
emessi ammontano a **21.238.489 byte**, inclusi media portfolio legacy.
L’analisi dei componenti e delle route nei bundle conferma l’esclusione di
Design Lab, Overview Preview, Banking mock e fixture di test; non risultano
valori finanziari sintetici nei bundle. Restano nel CSS condiviso i selettori
globali `.life-design-lab`; la sottostringa `overview-preview` compare solo
nelle classi `.life-overview-preview-note` dei widget generici. La route
`path:"overview-preview"`, il componente e il relativo fallback non sono nel
bundle. Altre stringhe `preview` appartengono ai medesimi widget generici.
Warning tecnici: dati Browserslist
obsoleti, `eval` in `three-stdlib/libs/lottie.js` e chunk JavaScript oltre la
soglia consultiva Vite di 500 kB.

La suite completa è stata eseguita con Node 26.13.1 e bootstrap di test:

```powershell
$node = "$env:TEMP\life2-node-v26.13.1\node-v26.13.1-win-x64\node.exe"
$testEnv = [System.Uri]::new((Resolve-Path 'backend\testEnv.js').Path).AbsoluteUri
foreach ($name in @('MONGODB_URI','APP_ORIGINS','LOGIN_RATE_LIMIT_SECRET','EMAIL_USER','EMAIL_PASS','GOOGLE_CLIENT_ID','GOOGLE_CLIENT_SECRET')) { Remove-Item "Env:\$name" -ErrorAction SilentlyContinue }
$env:NODE_ENV = 'test'
& $node --import $testEnv --test
```

Comando riproducibile per la build effettiva, con configurazione repository,
`envDir` vuoto e output temporaneo:

```powershell
$node = "$env:TEMP\life2-node-v26.13.1\node-v26.13.1-win-x64\node.exe"
$run = [guid]::NewGuid().ToString('N')
$env:P07_EMPTY_ENV = Join-Path $env:TEMP "life2-p07-empty-env-$run"
$env:P07_BUILD_OUT = Join-Path $env:TEMP "life2-p07-build-$run"
New-Item -ItemType Directory -Force -Path $env:P07_EMPTY_ENV,$env:P07_BUILD_OUT | Out-Null
@'
import path from "node:path";
import process from "node:process";
import { build } from "vite";
for (const key of Object.keys(process.env)) {
  if (key.startsWith("VITE_")) delete process.env[key];
}
for (const key of ["MONGODB_URI", "APP_ORIGINS", "LOGIN_RATE_LIMIT_SECRET", "EMAIL_USER", "EMAIL_PASS", "GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET"]) delete process.env[key];
process.env.NODE_ENV = "production";
await build({
  configFile: path.resolve("vite.config.js"),
  envDir: process.env.P07_EMPTY_ENV,
  mode: "production",
  build: { outDir: process.env.P07_BUILD_OUT, emptyOutDir: true },
});
'@ | & $node --input-type=module
```

## Screenshot e confronto v0.4

Gli screenshot P07A/P07B/P07C sono stati catturati da Chrome reale tramite
`page.screenshot()` a `1280×720`, tema Light:

- [P07A — Planning](./screenshots/p07a-planning-1280-light.png)
- [P07B — Net worth](./screenshots/p07b-net-worth-1280-light.png)
- [P07C — Investments](./screenshots/p07c-investments-1280-light.png)
- [P07-R1 — Categorizzazione e preview](./screenshots/p07r1-categorization-rules-1280-light.png)

## P07-R1 — categorizzazione e riclassificazione retroattiva

R1 completa il requisito P07A rimasto essenziale: l’owner può creare, aggiornare,
attivare o disattivare regole per tenant. Condizioni AND ammesse sono descrizione,
controparte, conto e provenienza; il motore usa priorità decrescente e tie-break
stabile per data/ID. Import CSV/XLSX e sincronizzazione bancaria applicano le
regole ai nuovi movimenti; le categorie manuali e i dati storici senza
provenienza non vengono sovrascritti implicitamente. Un match assegna solo una
categoria compatibile col segno, senza cambiare importo o identità del movimento.

La riclassificazione storica è separata in preview e conferma: il preview non
modifica il ledger, ha limite di 250 movimenti, scadenza, filtro data/conto/regole
e opzione esplicita per includere movimenti manuali. La conferma rivalida le
versioni di regole e movimenti, è idempotente e scrive l’audit nella transazione
MongoDB; importo, saldo e subtotali di flusso non cambiano. Il test copre anche
un preview diventato obsoleto e il retry idempotente.

Verifiche specifiche R1:

- 5 unit test del motore; integrazione API per priorità/protezione manuale,
  isolamento owner/member, preview, audit, idempotenza e stale version.
- Import CSV sintetico con categoria applicata e sync bancaria sandbox offline
  con categoria e cash flow compatibili.
- Browser: creazione regola, preview, cambio workspace senza mostrare il preview
  precedente, nuova preview e conferma; gli importi e la forma finanziaria del
  ledger sono invariati.
- Harness P07 completo: 24 checkpoint E2E, 80 misure per le quattro sezioni
  originali più 20 misure della vista regole (10 viewport × 2 temi). Zero
  overflow, errori JS, richieste fallite non cancellate o HTTP inattesi. Le
  richieste cancellate durante resize/navigazione e i 401 dei probe anonimi sono
  attesi.
- Evidenza completa delle misure: [p07r1-categorization-responsive-measurements.json](./screenshots/p07r1-categorization-responsive-measurements.json).

## P07-R2 — quote, mutui e cambi

P07-R2 completa i requisiti essenziali P07B per quota immobiliare, rata
riconciliata al ledger, capitale residuo, piano indicativo e conversione FX
con data di validità.

- Un immobile conserva la quota in basis points; il valore patrimoniale
  posseduto è `round(valore lordo × quota / 10.000)`. Lo storico espone sia il
  valore lordo sia quello di proprietà.
- I termini del mutuo sono facoltativi per compatibilità con passività esistenti.
  Il piano è indicativo: per ogni mese, `interessi = round(saldo × tasso annuo
  basis points / 120.000)`, `rata = min(rata contrattuale, saldo + interessi)`
  e `capitale = rata − interessi`; se il capitale non è positivo, il piano è
  indicato come non ammortizzante. Non sostituisce il piano del creditore.
- Per registrare una rata si seleziona un movimento ledger booked, negativo e
  nella stessa valuta; capitale + interessi + commissioni devono essere uguali
  al movimento. La scrittura atomica collega il movimento alla rata, registra
  audit e riduce il debito solo della quota capitale. L’importo cash resta il
  totale originario e il flusso di spesa è solo interessi + commissioni.
  L’idempotenza consente il retry; una rata collegata non può essere corretta o
  stornata dal flusso generico del ledger. Il movimento va registrato prima
  della rata.
- I tassi FX manuali sono tenant-scoped, datati e conservano otto decimali.
  La conversione patrimoniale usa l’ultimo tasso diretto o inverso applicabile
  alla data richiesta; calcoli in minor units con arrotondamento intero
  evitano errori floating-point. Se manca un cambio storico, il risultato è
  parziale ed esplicita la valuta mancante. Non è implementata triangolazione.

Verifiche specifiche R2, tutte con dati sintetici:

- Integration API: mutuo EUR 60.000 e rata EUR 1.000 ripartita in EUR 790 di
  capitale, EUR 200 di interessi ed EUR 10 di commissioni; saldo EUR 59.210,
  cashflow spese EUR 210, retry idempotente, blocco storno, storico prima/dopo,
  autorizzazione owner/member e audit.
- Integration API: proprietà USD 2.200 con quota del 50% (valore posseduto
  USD 1.100); tasso EUR/USD 1,1 valido dalla data inserita, subtotale
  convertito e storico parziale prima dell’entrata in vigore del tasso.
- Browser E2E: inserimento termini mutuo, collegamento del movimento
  preesistente, ripartizione della rata, visualizzazione del residuo e del
  piano indicativo, inserimento tasso manuale datato. Il run completo passa
  24 checkpoint; misura le quattro sezioni su 80 viewport/tema e la vista
  regole P07-R1 su altre 20 misure.
- Gli screenshot permanenti Planning e Net worth sono aggiornati; la matrice
  responsive resta in
  [p07-responsive-section-measurements.json](./screenshots/p07-responsive-section-measurements.json).
- Dopo la modifica al flusso transazionale, il caricamento delle valutazioni e
  delle rate precedenti avviene in sequenza nella stessa transazione MongoDB,
  evitando operazioni parallele sul medesimo session handle.

## P07-R3 — costo medio, PAC e collegamento investimenti-ledger

P07-R3 completa i requisiti essenziali P07C. Quantità frazionarie sono
rappresentate in atomi interi a scala `10^8`; importi e costi restano in minor
units.

- Il costo base di un acquisto è il lordo più le commissioni. Il costo medio
  unitario è `round(costo base × 10^8 / quantità in atomi)`. Una vendita
  rilascia il costo base in proporzione alla quantità venduta, arrotondato
  all’unità monetaria più vicina (rilascia tutto il residuo sull’ultima
  quota); il P/L realizzato è `ricavo netto − costo base rilasciato`.
- Una posizione iniziale è un’operazione append-only esplicita, con quantità e
  costo base dichiarati, e non crea una falsa entrata o modifica la cassa.
- Il PAC conserva piano, stato e importo mensile. Importi previsti e
  contribuzioni registrate sono distinti; la pianificazione non crea
  transazioni né modifica il ledger.
- Un trasferimento da/verso il conto broker mappato aggiorna le due gambe
  ledger e l’operazione investimento nella stessa transazione MongoDB.
  Movimenti booked preesistenti compatibili possono essere collegati
  all’operazione senza inserirli una seconda volta. Verifiche di conto,
  importo, valuta, data e stato sono tenant-scoped.
- Le correzioni append-only registrano storno e sostituzione con audit e
  idempotenza. I trasferimenti collegati non possono essere corretti dal flusso
  generico; si utilizza il reversal del trasferimento, anch’esso atomico.
- La liquidità del conto broker è esclusa dalla liquidità bancaria ordinaria
  nel net worth; la cassa e i titoli sono inclusi una sola volta dal riepilogo
  del portafoglio.

Verifiche R3 con dati sintetici:

- Finance integration verifica costo medio, posizione iniziale, piano PAC e
  contributi effettivi, correzioni auditabili, idempotenza, collegamento di
  movimenti già registrati senza duplicati, trasferimenti/reversal atomici e
  patrimonio senza doppio conteggio.
- Browser E2E percorre i flussi visibili dell’Investments panel: trasferimento
  al broker, creazione PAC, operazione di acquisto, correzione e valutazione.
  Posizione iniziale e collegamento di movimenti preesistenti sono coperti
  dall’integration API; l’interfaccia espone i relativi controlli.
- Lo scenario d’invariante API verifica il trasferimento di EUR 1.000 verso il
  broker, l’acquisto di 10 quote a EUR 100, la valutazione a EUR 110 e i totali
  attesi descritti sopra.

Sono mantenuti i sei screenshot P07D già committati:

- [Desktop 1920×1080, Light](./screenshots/p07d-finance-analysis-1920-light.png)
- [Laptop 1280×720, Dark](./screenshots/p07d-finance-analysis-1280-dark.png)
- [Tablet 820×1180, Light](./screenshots/p07d-finance-analysis-820-light.png)
- [Mobile 390×844, Light](./screenshots/p07d-finance-analysis-390-light.png)
- [Mobile 390×844, Dark, drawer aperto](./screenshots/p07d-finance-analysis-390-dark-drawer.png)
- [Desktop 1920×1080, menu utente aperto](./screenshots/p07d-finance-analysis-1920-user-menu.png)

Il confronto visuale è stato fatto con i riferimenti
[v0.4 1280×720 Dark](../design/reference/life2-v04-1280-dark.png) e
[v0.4 1920×1080 Light](../design/reference/life2-v04-1920-light.png).
P07D e il riferimento 1920×1080 condividono superfici chiare, card
arrotondate e accenti viola, ma non sono pixel-identici: il riferimento è
un’Overview dimostrativa con sidebar curva viola, widget attività/abitudini e
grafico; P07D è l’area Finance con sidebar neutra, navigazione/tab orizzontali,
KPI e dati sintetici. P07A/B/C mostrano viste funzionali diverse e Light,
mentre il riferimento 1280 è Dark: il confronto è quindi strutturale e non
una prova di parità cromatica pixel-perfect. Nessuna dichiarazione
pixel-perfect viene fatta.

## Commit e limitazioni

Checkpoint intermedi invariati:

- P06C: `11ef5ae`
- P07A: `09f906b`
- P07B: `042f431`
- P07C: `3237806`
- P07D: `df01d20`
- P07 acceptance QA: `2b97071`
- P07-R1: `3f7fe51`
- P07-R2: `bc2eb2f`
- P07-R3: `24df7d7`

Non restano requisiti essenziali dell’accettazione P07 senza implementazione.
Sono rinviati come opzionali o limitazioni note: XIRR/TWR quando i dati sono
insufficienti, valutazioni e tassi inseriti manualmente, nessuna integrazione
con broker esterni o triangolazione FX, serie storiche patrimoniali non
disponibili, grafici di trend, localizzazione italiana di Analysis, selettori
UI per periodi custom e configurazione del runway tramite categorie di spesa
essenziali. Il runway resta correttamente `unavailable`, senza stime
finanziarie inventate. I 53 errori PropTypes preesistenti sono debito tecnico.
La validazione bancaria live è un gate separato e non è stata eseguita.

Il branch resta `life2/p07-finance-advanced`. Nessun nuovo branch, modifica a
`main`, merge, push, deployment o lavoro P08 è stato effettuato. Il report è
pronto per l’approvazione del Product Owner; P07 non viene integrata né si
procede a P08 senza tale approvazione.

## Procedura browser sintetica per Product Owner

Il server non è lasciato attivo e non esiste un URL remoto pubblicato da questa
verifica. Dopo aver avviato il comando sottostante, il Product Owner può aprire
`http://127.0.0.1:5173/`; è un URL locale disponibile solo sulla macchina che
esegue il harness. La API sintetica è `http://127.0.0.1:5001`. Credenziali:
`finance-owner@example.test` e la password temporanea scelta sotto. Selezionare
`Finance workspace`, quindi Finance e le tab da verificare. Fermare il server
con Ctrl+C.

```powershell
$node = "$env:TEMP\life2-node-v26.13.1\node-v26.13.1-win-x64\node.exe"
$env:P05B_TEST_PASSWORD = 'Synthetic-P07-Manual-2026!'
$env:NODE_ENV = 'test'
& $node backend\scripts\startLifeP05BBrowserHarness.js
```

Per ripetere l’intera suite browser, usare lo stesso Node 26.13.1:

```powershell
$node = "$env:TEMP\life2-node-v26.13.1\node-v26.13.1-win-x64\node.exe"
$env:P05B_TEST_PASSWORD = 'Synthetic-P07-Test-Only-2026!'
$env:P05B_PLAYWRIGHT_CORE_DIR = "$env:TEMP\life2-p07-playwright"
$env:P05B_CHROME_PATH = 'C:\Program Files\Google\Chrome\Application\chrome.exe'
$env:P05B_SCREENSHOT_DIR = (Join-Path (Get-Location) 'docs\life2\screenshots')
$env:NODE_ENV = 'test'
& $node backend\scripts\testLifeP05BBrowser.js
```

Il runner crea e rimuove browser context isolati, Express, MongoDB effimero e
Vite; non usa il profilo Chrome personale. Password e account sono sintetici.
