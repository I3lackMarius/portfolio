# P07 — Finance Advanced: final acceptance

## Decision

**COMPLETATO PARZIALMENTE — P07 presenta requisiti essenziali mancanti.**

P07A–P07D remain implemented on `life2/p07-finance-advanced`, based on
P07D checkpoint `df01d20`. The acceptance pass did not rewrite the phases. It
added a synthetic cross-module financial-invariant test, expanded browser
coverage, corrected four unstable Hook dependencies in `FinancePage.jsx`, and
captured permanent P07A/P07B/P07C screenshots. P07-R1 implements deterministic
categorization and retroactive confirmation; P07-R2 adds ownership shares,
mortgage reconciliation and dated manual FX conversion. P07-R3 remains in
progress for the outstanding investment requirements.

The canonical Finance transaction ledger remains the source of recorded
activity. The arithmetic and APIs listed as operational below are verified;
however, the investment-to-ledger link used by the acceptance scenario was
represented by a synthetic unclassified ledger transaction inserted directly
in the test. The app does not yet provide an atomic user flow that links that
transfer to an investment operation. This and the other essential gaps below
prevent full Product Owner acceptance.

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
| Rimborsi/reversal e trasferimenti | Operativo per gli effetti sul ledger | Reversal firmate riducono le spese; trasferimenti distinguono capitale e commissioni | `budgetPlanning.test.js`; atomic transfer integration; browser transfer/reversal | Nessun flusso separato che colleghi un rimborso alla spesa originaria |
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
| Patrimonio netto senza doppio conteggio | Operativo per conti, immobili, passività e mutui; collegamento investimenti-ledger ancora da completare in P07-R3 | Quota posseduta, liquidità, attività, passività e liquidità/titoli d’investimento sono componenti distinte | Test d’invariante e integrazione net-worth; R2 verifica il saldo mutuo aggiornato senza alterare importo ledger | Il flusso atomico verso broker è requisito P07-R3 ancora mancante |

### P07C — investments

| Requisito | Stato implementativo | Evidenza | Test disponibile | Eventuale limitazione |
| --- | --- | --- | --- | --- |
| Portafogli, strumenti, acquisti/vendite, quote frazionarie | Operativo | Quantità a scala `10^8`; timeline rifiuta cassa negativa e vendite scoperte | Domain/integration; browser trade and valuation | Nessun collegamento a broker esterni |
| Costo medio | **Assente — essenziale** | Lo snapshot contiene quantità e cassa, non costo medio per posizione | Nessun test di costo medio | Non si può verificare profitto/perdita per posizione |
| Commissioni, dividendi, versamenti e prelievi | Operativo | Tipi operazione distinti; cassa e contributi calcolati in minor units | Domain/integration; browser contribution/trade | — |
| Posizioni iniziali | **Assente — essenziale come operazione esplicita** | Non esiste un tipo di operazione di apertura/posizione iniziale | Nessun test | L’acquisto può rappresentare le quote, ma non conserva la natura di saldo iniziale |
| Valutazioni | Operativo | Valutazioni datate e stato stale se precedono l’ultimo trade | Finance integration; browser; screenshot P07C | Prezzi inseriti manualmente |
| Performance | Parziale | Valore corrente e P/L aggregato rispetto ai contributi netti; nessun costo medio o rendimento per posizione | Integration e net-worth | XIRR e TWR sono opzionali quando mancano dati; costo basis e performance realizzata restano mancanti |
| PAC e contributi previsti/effettivi | **Assente — essenziale** | Non esiste un piano di contribuzione periodico né confronto pianificato/effettivo | Nessun test | Nessuna previsione di PAC |
| Collegamento al ledger e operazioni composte atomiche | **Assente — essenziale** | Operazioni investimento e movimenti ledger sono risorse separate | Il test P07 usa un movimento sintetico inserito direttamente, non un flusso UI/API di collegamento | Non è garantita una singola operazione atomica tra trasferimento e investimento; rischio di duplicazione se i due flussi vengono registrati separatamente |
| Correzioni auditabili e idempotenza | Parziale / Operativo | Scrittura append-only, audit e idempotency key sulle operazioni | Finance integration copre audit/idempotenza | Non è esposta una procedura di correzione/reversal dell’operazione d’investimento |
| Integrazione nel patrimonio | Operativo | Liquidità portafoglio e strumenti valutati sono esposti separatamente | Finance integration; browser net-worth | Dipende da un trasferimento ledger rappresentato correttamente |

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
| Autonomia finanziaria | Non disponibile correttamente; incompleta | Il KPI espone `unavailable` finché non sono configurate categorie di spesa essenziali | Analytics integration verifica lo stato non disponibile | Nessun valore stimato o inventato; configurazione categorie ancora assente |

## Invarianti finanziari verificati

Il test sintetico d’integrazione in
`backend/life/finance/finance.integration.test.js` verifica i valori seguenti
in minor units EUR, senza database o conti bancari reali:

1. Apertura conti: `2.000 + 500 = 2.500`.
2. Entrate `+2.000`, spese `−700`, trasferimento interno `200` a saldo zero:
   liquidità `3.800`; budget `900 − 700 = 200`; patrimonio iniziale
   `3.800 + 100.000 − 60.000 = 43.800`.
3. Uscita verso broker `−1.000`, acquisto di 10 quote a `100`, valutazione a
   `110`: liquidità bancaria `2.800`, strumenti `1.100`, patrimonio `43.900`,
   profitto non realizzato `100`.
4. Consumo `700`; avanzo operativo `2.000 − 700 = 1.300`; variazione
   complessiva della liquidità dall’apertura `2.800 − 2.500 = +300`.

Forecast e scenari non cambiano il ledger. Il caso d’integrazione non prova
però un collegamento end-to-end del trasferimento broker: la gamba di uscita
viene inserita direttamente nel ledger sintetico, perché l’app non offre
ancora il collegamento investimento-ledger richiesto.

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
| Branch/checkpoint | `life2/p07-finance-advanced`, base `df01d20` |
| Suite completa Node 26.13.1 dopo P07-R2 | **249 passati, 0 falliti, 0 saltati** |
| Browser E2E sintetico dopo P07-R2 | **24 checkpoint passati**, incluso il flusso mutuo/FX |
| Matrice responsive della shell | 20 misure (10 viewport × 2 temi) |
| Matrice sezioni Planning / Net worth / Investments / Analysis | **80 misure** (4 × 10 viewport × 2 temi), overflow orizzontale: **0** |
| P07-R1 — matrice regole di categorizzazione | **20 misure aggiuntive** (10 viewport × 2 temi), overflow orizzontale: **0** |
| Errori JS browser | 0 page errors; 0 richieste fallite non cancellate; 0 HTTP inattesi. I 6 errori console sono 401 attesi dai probe anonimi |
| Build produzione | Build isolata della baseline P07D già superata; nuova build con R2/R3 da ripetere prima dell’accettazione finale |
| ESLint | Passati test e harness modificati; `FinancePage.jsx` invariato a 53 errori PropTypes, warning Hook 0 (baseline 4) |
| `git diff --check` | Passato |
| Processi browser/API | Harness terminato; porte 5173 e 5001 chiuse |

I 24 checkpoint E2E coprono portfolio pubblico, login, workspace Finance,
movimenti/trasferimenti/import CSV, Planning, immobili/passività,
rate mutuo e FX, investimenti, Analysis e report CSV, coerenza Overview, cambio workspace,
accesso negato senza entitlement/membership, permessi member, revoca server-side
al logout, persistenza tema, drawer mobile e menu utente.

La matrice usa i viewport
`320×568, 390×844, 430×932, 768×1024, 820×1180, 1024×768, 1280×720,
1440×900, 1920×1080, 2560×1440` in Light e Dark. Le quattro sezioni sono
state misurate individualmente. Planning ha 1 form, Net worth 4, Investments
3; Analysis mostra 1 tabella e 0 grafici (il trend è una tabella). Il JSON
completo, inclusi dimensioni shell/sidebar/contenuto e modalità navigazione,
è [p07-responsive-section-measurements.json](./screenshots/p07-responsive-section-measurements.json).
Il drawer mobile, il menu utente desktop e il ridimensionamento dinamico sono
stati verificati.

La build ha caricato `vite.config.js` effettivo (Vite 4.5.9 e plugin React),
impostando solo `envDir` e `outDir` temporanei. Non ha usato `configFile:false`
né letto `.env`. Risultati: JavaScript minificato **1.538.284 byte**
(439,50 kB gzip), CSS **86.596 byte** (15,63 kB gzip); tutti gli asset emessi
ammontano a **21.205.691 byte**, inclusi media portfolio legacy. La route e i
componenti Design Lab, Overview Preview e i relativi fixture, i fixture
banking sintetici e le stringhe dei test finanziari sintetici non compaiono
nel JavaScript di produzione. I selettori CSS globali `.life-design-lab`
restano nel CSS condiviso. Restano warning tecnici noti: dati Browserslist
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
- P07-R1: `3f7fe51`
- P07-R2: implementato e verificato; commit locale prima di iniziare P07-R3

Le limitazioni funzionali essenziali non implementate (costo medio,
posizioni iniziali, PAC, link atomico investimenti-ledger e correzioni
investimento) sono elencate nella matrice e devono essere completate prima di
dichiarare P07 pronta all’accettazione. XIRR/TWR sono
opzionali quando i dati non bastano; prezzi automatici, integrazione broker,
serie storiche patrimoniali non disponibili, grafici di trend, localizzazione
italiana di Analysis, selettori UI per periodi custom e i 53 PropTypes sono
limiti opzionali o debito tecnico, non sostituti delle lacune essenziali.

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
$env:P05B_PLAYWRIGHT_CORE_DIR = "$env:TEMP\life2-p06c-playwright"
$env:P05B_CHROME_PATH = 'C:\Program Files\Google\Chrome\Application\chrome.exe'
$env:P05B_SCREENSHOT_DIR = (Join-Path (Get-Location) 'docs\life2\screenshots')
$env:NODE_ENV = 'test'
& $node backend\scripts\testLifeP05BBrowser.js
```

Il runner crea e rimuove browser context isolati, Express, MongoDB effimero e
Vite; non usa il profilo Chrome personale. Password e account sono sintetici.
