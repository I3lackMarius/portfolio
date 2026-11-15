import { useEffect, useMemo, useState } from "react";
import i18next from "i18next";
import PropTypes from "prop-types";
import { Button } from "../components/index.js";
import { financeApi } from "./financeApi.js";
import { formatFinanceMoney } from "./financeFormatting.js";

const labels = {
  en: {
    uploadTitle: "Import a statement",
    review: "Review",
    account: "Target account",
    file: "CSV or XLSX file",
    delimiter: "CSV delimiter",
    auto: "Detect automatically",
    comma: "Comma",
    semicolon: "Semicolon",
    tab: "Tab",
    upload: "Upload file",
    chooseAccount: "Choose an account",
    noAccounts: "Create an active account before importing a statement.",
    mapTitle: "Choose worksheet and columns",
    worksheet: "Worksheet",
    headerRow: "Header row",
    dateColumn: "Transaction date",
    descriptionColumn: "Description",
    amountMode: "Amount format",
    signedAmount: "Signed amount",
    debitCredit: "Separate debit and credit",
    amountColumn: "Amount column",
    debitColumn: "Debit column",
    creditColumn: "Credit column",
    dateFormat: "Date format",
    isoDate: "YYYY-MM-DD",
    dmyDate: "DD/MM/YYYY",
    mdyDate: "MM/DD/YYYY",
    excelDate: "Excel date serial",
    decimalSeparator: "Decimal separator",
    counterpartyColumn: "Counterparty (optional)",
    chooseColumn: "Choose a column",
    preview: "Build preview",
    rowsTitle: "Preview and reconciliation",
    row: "Source row",
    date: "Date",
    description: "Description",
    amount: "Amount",
    status: "Status",
    decision: "Decision",
    chooseDecision: "Choose",
    importDecision: "Import",
    skipDecision: "Skip",
    ready: "Ready",
    invalid: "Invalid",
    exact_duplicate: "Exact duplicate",
    review_candidate: "Review candidate",
    confirmed: "Imported",
    saveDecisions: "Save decisions",
    confirm: "Confirm next batch",
    cancelBatch: "Cancel batch",
    batchHistory: "Import history",
    noBatches: "No import batches yet.",
    noRows: "No rows to display.",
    noCandidates: "No candidate transactions need review.",
    readOnly: "Only workspace owners can upload or confirm imports.",
    pending: "Pending",
    invalidCount: "Invalid",
    duplicateCount: "Exact duplicates",
    candidateCount: "Review candidates",
    confirmedCount: "Imported",
    skippedCount: "Skipped",
    errors: "The import action could not be completed.",
    loaded: "Statement uploaded. Review the sheet and mapping before previewing.",
    mapped: "Preview updated. Review every row before confirming.",
    decided: "Decisions saved.",
    imported: "Import batch confirmed.",
    cancelled: "Import batch cancelled.",
    requiresMapping: "Choose all required columns to continue.",
    statusLabel: "Batch status",
    uploaded: "Uploaded",
    previewed: "Preview ready",
    partially_confirmed: "Partially imported",
    cancelledStatus: "Cancelled",
    confirmedStatus: "Confirmed",
    exactOnly: "This row already exists and can only be skipped.",
    confirmNotice:
      "Each confirmation commits up to 100 rows atomically. Review the account and selected rows before continuing.",
    fileRequired: "Select a CSV or XLSX file.",
    open: "Open",
    samples: "Sample rows",
    errorsCode: "Error code",
  },
  it: {
    uploadTitle: "Importa un estratto",
    review: "Da controllare",
    account: "Conto di destinazione",
    file: "File CSV o XLSX",
    delimiter: "Separatore CSV",
    auto: "Rileva automaticamente",
    comma: "Virgola",
    semicolon: "Punto e virgola",
    tab: "Tabulazione",
    upload: "Carica file",
    chooseAccount: "Scegli un conto",
    noAccounts: "Crea un conto attivo prima di importare un estratto.",
    mapTitle: "Scegli foglio e colonne",
    worksheet: "Foglio",
    headerRow: "Riga intestazioni",
    dateColumn: "Data movimento",
    descriptionColumn: "Descrizione",
    amountMode: "Formato importo",
    signedAmount: "Importo con segno",
    debitCredit: "Addebito e accredito separati",
    amountColumn: "Colonna importo",
    debitColumn: "Colonna addebito",
    creditColumn: "Colonna accredito",
    dateFormat: "Formato data",
    isoDate: "AAAA-MM-GG",
    dmyDate: "GG/MM/AAAA",
    mdyDate: "MM/GG/AAAA",
    excelDate: "Seriale data Excel",
    decimalSeparator: "Separatore decimale",
    counterpartyColumn: "Controparte (facoltativa)",
    chooseColumn: "Scegli una colonna",
    preview: "Crea anteprima",
    rowsTitle: "Anteprima e riconciliazione",
    row: "Riga origine",
    date: "Data",
    description: "Descrizione",
    amount: "Importo",
    status: "Stato",
    decision: "Decisione",
    chooseDecision: "Scegli",
    importDecision: "Importa",
    skipDecision: "Ignora",
    ready: "Pronta",
    invalid: "Non valida",
    exact_duplicate: "Duplicato esatto",
    review_candidate: "Candidata da controllare",
    confirmed: "Importata",
    saveDecisions: "Salva decisioni",
    confirm: "Conferma lotto successivo",
    cancelBatch: "Annulla lotto",
    batchHistory: "Cronologia importazioni",
    noBatches: "Nessun lotto importato.",
    noRows: "Nessuna riga da mostrare.",
    noCandidates: "Nessuna transazione candidata da controllare.",
    readOnly: "Solo i proprietari del workspace possono caricare o confermare importazioni.",
    pending: "In attesa",
    invalidCount: "Non valide",
    duplicateCount: "Duplicati esatti",
    candidateCount: "Da controllare",
    confirmedCount: "Importate",
    skippedCount: "Ignorate",
    errors: "Impossibile completare l'operazione di importazione.",
    loaded: "Estratto caricato. Controlla foglio e mappatura prima dell'anteprima.",
    mapped: "Anteprima aggiornata. Controlla ogni riga prima della conferma.",
    decided: "Decisioni salvate.",
    imported: "Lotto di importazione confermato.",
    cancelled: "Lotto di importazione annullato.",
    requiresMapping: "Scegli tutte le colonne obbligatorie per continuare.",
    statusLabel: "Stato lotto",
    uploaded: "Caricato",
    previewed: "Anteprima pronta",
    partially_confirmed: "Importato parzialmente",
    cancelledStatus: "Annullato",
    confirmedStatus: "Confermato",
    exactOnly: "La riga esiste già e può solo essere ignorata.",
    confirmNotice:
      "Ogni conferma registra atomicamente fino a 100 righe. Controlla conto e selezione prima di continuare.",
    fileRequired: "Seleziona un file CSV o XLSX.",
    open: "Apri",
    samples: "Righe di esempio",
    errorsCode: "Codice errore",
  },
};

const errorCode = (error) =>
  error?.response?.data?.code || error?.message || "FINANCE_IMPORT_FAILED";

const readAllRows = async (tenantId, firstPage) => {
  const rows = [...firstPage.rows];
  for (
    let offset = rows.length;
    offset < firstPage.totalRows;
    offset += firstPage.limit
  ) {
    const page = await financeApi.loadImportBatch(tenantId, firstPage.batch.id, {
      limit: firstPage.limit,
      offset,
    });
    rows.push(...page.rows);
  }
  return rows;
};

const FinanceImportPanel = ({
  activeView,
  accounts,
  isOwner,
  tenantId,
}) => {
  const localeKey = i18next.language?.startsWith("it") ? "it" : "en";
  const text = labels[localeKey];
  const locale = localeKey === "it" ? "it-IT" : "en-GB";
  const activeAccounts = useMemo(
    () => accounts.filter((account) => account.status === "active"),
    [accounts],
  );
  const [batches, setBatches] = useState([]);
  const [batch, setBatch] = useState(null);
  const [rows, setRows] = useState([]);
  const [worksheets, setWorksheets] = useState([]);
  const [selectedWorksheet, setSelectedWorksheet] = useState("");
  const [mapping, setMapping] = useState({
    headerRow: "",
    dateColumn: "",
    descriptionColumn: "",
    amountMode: "signed",
    amountColumn: "",
    debitColumn: "",
    creditColumn: "",
    counterpartyColumn: "",
    dateFormat: "iso",
    decimalSeparator: ".",
  });
  const [selectedAccountId, setSelectedAccountId] = useState("");
  const [delimiter, setDelimiter] = useState("auto");
  const [file, setFile] = useState(null);
  const [decisions, setDecisions] = useState({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);
  const selectedAccountValid = activeAccounts.some(
    ({ id }) => id === selectedAccountId,
  );

  const currentWorksheet = worksheets.find(
    ({ name }) => name === selectedWorksheet,
  );
  const headerSample =
    currentWorksheet?.sample.find(
      ({ sourceRowNumber }) =>
        sourceRowNumber === Number(mapping.headerRow),
    ) ?? currentWorksheet?.sample[0];
  const headerCells = headerSample?.cells ?? [];
  const columnOptions = headerCells.map((cell, index) => ({
    value: index,
    label: `${index + 1}. ${String(cell ?? "").trim() || `Column ${index + 1}`}`,
  }));
  const reviewableRows = rows.filter(({ status }) =>
    ["ready", "review_candidate", "exact_duplicate"].includes(status),
  );
  const decisionRows =
    activeView === "review"
      ? reviewableRows.filter(({ status }) => status === "review_candidate")
      : reviewableRows;
  const importableRows = rows.filter(
    (row) =>
      ["ready", "review_candidate"].includes(row.status) &&
      decisions[row.id] === "import",
  );
  const rowsToConfirm = importableRows.slice(0, 100);
  const decisionComplete = decisionRows.every((row) =>
    row.status === "exact_duplicate"
      ? true
      : Boolean(decisions[row.id] ?? row.decision),
  );
  const statusLabel = batch
    ? {
        uploaded: text.uploaded,
        previewed: text.previewed,
        partially_confirmed: text.partially_confirmed,
        confirmed: text.confirmedStatus,
        cancelled: text.cancelledStatus,
      }[batch.status] ?? batch.status
    : "";

  useEffect(() => {
    setBatch(null);
    setRows([]);
    setWorksheets([]);
    setSelectedWorksheet("");
    setError("");
    setNotice("");
    setDecisions({});
    setSelectedAccountId("");
  }, [tenantId]);

  useEffect(() => {
    if (!selectedAccountValid) {
      setSelectedAccountId(activeAccounts[0]?.id ?? "");
    }
  }, [activeAccounts, selectedAccountValid]);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    if (!tenantId) {
      setBatches([]);
      return () => controller.abort();
    }
    financeApi
      .listImports(tenantId, controller.signal)
      .then((result) => {
        if (active) setBatches(result.batches);
      })
      .catch((loadError) => {
        if (active && loadError.name !== "CanceledError") {
          setError(errorCode(loadError));
        }
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [refreshKey, tenantId]);

  const updateBatchRows = async (batchId, firstPage) => {
    const allRows = await readAllRows(tenantId, {
      ...firstPage,
      batch: { ...firstPage.batch, id: batchId },
    });
    setBatch(firstPage.batch);
    setRows(allRows);
    setDecisions(
      Object.fromEntries(
        allRows.map((row) => [
          row.id,
          row.decision ??
            (row.status === "exact_duplicate" ? "skip" : ""),
        ]),
      ),
    );
    if (firstPage.batch.selectedWorksheet) {
      setSelectedWorksheet(firstPage.batch.selectedWorksheet);
    }
    const names = firstPage.batch.worksheets?.length
      ? firstPage.batch.worksheets.map(({ name }) => name)
      : [...new Set(allRows.map(({ worksheet }) => worksheet))];
    if (names.length) {
      const worksheetData = names.map((name) => ({
          name,
          rowCount: allRows.filter((row) => row.worksheet === name).length,
          sample: allRows
            .filter((row) => row.worksheet === name)
            .slice(0, 25)
            .map(({ sourceRowNumber, cells }) => ({ sourceRowNumber, cells })),
        }));
      setWorksheets(worksheetData);
      const currentName = firstPage.batch.selectedWorksheet ?? names[0];
      if (!firstPage.batch.selectedWorksheet) setSelectedWorksheet(currentName);
      if (firstPage.batch.status === "uploaded") {
        setMapping({
          headerRow:
            worksheetData.find(({ name }) => name === currentName)?.sample[0]
              ?.sourceRowNumber ?? "",
          dateColumn: "",
          descriptionColumn: "",
          amountMode: "signed",
          amountColumn: "",
          debitColumn: "",
          creditColumn: "",
          counterpartyColumn: "",
          dateFormat: "iso",
          decimalSeparator: ".",
        });
      }
    }
  };

  const loadBatch = async (batchId) => {
    const firstPage = await financeApi.loadImportBatch(tenantId, batchId, {
      limit: 100,
      offset: 0,
    });
    await updateBatchRows(batchId, firstPage);
  };

  const upload = async (event) => {
    event.preventDefault();
    setError("");
    setNotice("");
    if (!file) {
      setError("FINANCE_IMPORT_FILE_REQUIRED");
      return;
    }
    if (!selectedAccountId) {
      setError("FINANCE_ACTIVE_ACCOUNT_NOT_FOUND");
      return;
    }
    setBusy(true);
    try {
      const form = new FormData();
      form.set("accountId", selectedAccountId);
      form.set("delimiter", delimiter);
      form.set("file", file);
      const result = await financeApi.uploadImport(tenantId, form);
      setBatch(result.batch);
      setWorksheets(result.worksheets);
      setSelectedWorksheet(result.worksheets[0]?.name ?? "");
      const firstSample = result.worksheets[0]?.sample[0];
      setMapping({
        headerRow: firstSample?.sourceRowNumber ?? "",
        dateColumn: "",
        descriptionColumn: "",
        amountMode: "signed",
        amountColumn: "",
        debitColumn: "",
        creditColumn: "",
        counterpartyColumn: "",
        dateFormat: "iso",
        decimalSeparator: ".",
      });
      setRows([]);
      setDecisions({});
      setNotice(text.loaded);
      setRefreshKey((value) => value + 1);
    } catch (uploadError) {
      setError(errorCode(uploadError));
    } finally {
      setBusy(false);
    }
  };

  const updateMapping = (event) => {
    const { name, value } = event.target;
    setMapping((current) => ({
      ...current,
      [name]:
        ["headerRow", "dateColumn", "descriptionColumn", "amountColumn", "debitColumn", "creditColumn", "counterpartyColumn"].includes(name) &&
        value !== ""
          ? Number(value)
          : value,
    }));
  };

  const buildMapping = () => ({
    headerRow: Number(mapping.headerRow),
    dateColumn: Number(mapping.dateColumn),
    descriptionColumn: Number(mapping.descriptionColumn),
    amountMode: mapping.amountMode,
    ...(mapping.amountMode === "signed"
      ? { amountColumn: Number(mapping.amountColumn) }
      : {
          debitColumn: Number(mapping.debitColumn),
          creditColumn: Number(mapping.creditColumn),
        }),
    ...(mapping.counterpartyColumn === ""
      ? {}
      : { counterpartyColumn: Number(mapping.counterpartyColumn) }),
    dateFormat: mapping.dateFormat,
    decimalSeparator: mapping.decimalSeparator,
  });

  const mappingReady =
    mapping.headerRow !== "" &&
    mapping.dateColumn !== "" &&
    mapping.descriptionColumn !== "" &&
    (mapping.amountMode === "signed"
      ? mapping.amountColumn !== ""
      : mapping.debitColumn !== "" && mapping.creditColumn !== "");

  const preview = async () => {
    if (!mappingReady || !batch) {
      setError("FINANCE_IMPORT_MAPPING_INVALID");
      return;
    }
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await financeApi.previewImport(tenantId, batch.id, {
        worksheet: selectedWorksheet,
        mapping: buildMapping(),
      });
      const firstPage = { ...result, batch: result.batch };
      await updateBatchRows(batch.id, firstPage);
      setNotice(text.mapped);
      setRefreshKey((value) => value + 1);
    } catch (previewError) {
      setError(errorCode(previewError));
    } finally {
      setBusy(false);
    }
  };

  const saveDecisions = async () => {
    if (!batch || !decisionComplete) {
      setError("FINANCE_IMPORT_REVIEW_INCOMPLETE");
      return;
    }
    const changes = decisionRows.map((row) => ({
      rowId: row.id,
      decision:
        row.status === "exact_duplicate"
          ? "skip"
          : decisions[row.id] ?? row.decision,
    }));
    setBusy(true);
    setError("");
    try {
      const result = await financeApi.decideImportRows(tenantId, batch.id, {
        expectedVersion: batch.version,
        decisions: changes,
      });
      setBatch(result.batch);
      setNotice(text.decided);
      setRefreshKey((value) => value + 1);
    } catch (decisionError) {
      setError(errorCode(decisionError));
    } finally {
      setBusy(false);
    }
  };

  const confirmRows = async () => {
    if (!batch || !rowsToConfirm.length) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await financeApi.confirmImportRows(tenantId, batch.id, {
        expectedVersion: batch.version,
        rowIds: rowsToConfirm.map(({ id }) => id),
      });
      const firstPage = await financeApi.loadImportBatch(tenantId, batch.id, {
        limit: 100,
        offset: 0,
      });
      await updateBatchRows(batch.id, firstPage);
      setNotice(text.imported);
      setRefreshKey((value) => value + 1);
      return result;
    } catch (confirmError) {
      setError(errorCode(confirmError));
    } finally {
      setBusy(false);
    }
  };

  const cancelBatch = async () => {
    if (!batch) return;
    setBusy(true);
    setError("");
    try {
      const result = await financeApi.cancelImport(tenantId, batch.id);
      setBatch(result.batch);
      setRows([]);
      setNotice(text.cancelled);
      setRefreshKey((value) => value + 1);
    } catch (cancelError) {
      setError(errorCode(cancelError));
    } finally {
      setBusy(false);
    }
  };

  const selectBatch = async (batchId) => {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await loadBatch(batchId);
    } catch (loadError) {
      setError(errorCode(loadError));
    } finally {
      setBusy(false);
    }
  };

  const visibleRows =
    activeView === "review"
      ? rows.filter(({ status }) => status === "review_candidate")
      : rows;
  const canEdit =
    isOwner &&
    batch &&
    ["uploaded", "previewed", "partially_confirmed"].includes(batch.status);

  if (!tenantId) return null;

  return (
    <div
      aria-labelledby={`life-finance-${activeView}-title`}
      className="life-finance-import"
      hidden={!["import", "review"].includes(activeView)}
    >
      <header className="life-finance__section-heading">
        <div>
          <h2 id={`life-finance-${activeView}-title`}>
            {activeView === "review" ? text.review : text.import}
          </h2>
          {activeView === "review" && (
            <p>{text.candidateCount}: {batch?.counts.reviewCandidates ?? 0}</p>
          )}
        </div>
      </header>

      {error && (
        <p className="life-finance__notice life-finance__notice--error" role="alert">
          {text.errors} <code>{error}</code>
        </p>
      )}
      {notice && <p className="life-finance__notice" role="status">{notice}</p>}
      {!isOwner && <p className="life-finance__muted">{text.readOnly}</p>}

      {activeView === "import" && isOwner && (
        <form className="life-finance-import__upload" onSubmit={upload}>
          <h3>{text.uploadTitle}</h3>
          <label>
            <span>{text.account}</span>
            <select
              className="life-input"
              onChange={(event) => setSelectedAccountId(event.target.value)}
              required
              value={selectedAccountId}
            >
              <option value="">{text.chooseAccount}</option>
              {activeAccounts.map((account) => (
                <option key={account.id} value={account.id}>
                  {account.name} · {account.currency}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span>{text.file}</span>
            <input
              accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              onChange={(event) => setFile(event.target.files?.[0] ?? null)}
              required
              type="file"
            />
          </label>
          <label>
            <span>{text.delimiter}</span>
            <select
              className="life-input"
              onChange={(event) => setDelimiter(event.target.value)}
              value={delimiter}
            >
              <option value="auto">{text.auto}</option>
              <option value=",">{text.comma}</option>
              <option value=";">{text.semicolon}</option>
              <option value={"\t"}>{text.tab}</option>
            </select>
          </label>
          {!activeAccounts.length && <p>{text.noAccounts}</p>}
          <Button
            disabled={busy || !activeAccounts.length || !file}
            type="submit"
            variant="secondary"
          >
            {busy ? "…" : text.upload}
          </Button>
        </form>
      )}

      {batch && (
        <section className="life-finance-import__batch">
          <header className="life-finance-import__batch-heading">
            <div>
              <h3>{batch.fileName}</h3>
              <p>{text.statusLabel}: {statusLabel} · {batch.format.toUpperCase()}</p>
            </div>
            <div className="life-finance__header-actions">
              {canEdit && batch.status !== "uploaded" && decisionRows.length > 0 && (
                <Button
                  disabled={busy || !decisionComplete}
                  onClick={saveDecisions}
                  variant="secondary"
                >
                  {text.saveDecisions}
                </Button>
              )}
              {activeView === "import" && canEdit && importableRows.length > 0 && (
                <Button
                  disabled={busy || !decisionComplete}
                  onClick={confirmRows}
                >
                  {text.confirm} ({rowsToConfirm.length})
                </Button>
              )}
              {canEdit && (
                <Button
                  disabled={busy}
                  onClick={cancelBatch}
                  variant="ghost"
                >
                  {text.cancelBatch}
                </Button>
              )}
            </div>
          </header>

          <dl className="life-finance-import__counts">
            <div><dt>{text.pending}</dt><dd>{batch.counts.ready}</dd></div>
            <div><dt>{text.invalidCount}</dt><dd>{batch.counts.invalid}</dd></div>
            <div><dt>{text.duplicateCount}</dt><dd>{batch.counts.exactDuplicates}</dd></div>
            <div><dt>{text.candidateCount}</dt><dd>{batch.counts.reviewCandidates}</dd></div>
            <div><dt>{text.confirmedCount}</dt><dd>{batch.counts.confirmed}</dd></div>
            <div><dt>{text.skippedCount}</dt><dd>{batch.counts.skipped}</dd></div>
          </dl>

          {activeView === "import" &&
            isOwner &&
            batch.status === "uploaded" && (
              <div className="life-finance-import__mapping">
                <h4>{text.mapTitle}</h4>
                <label>
                  <span>{text.worksheet}</span>
                  <select
                    className="life-input"
                    onChange={(event) => {
                      const name = event.target.value;
                      setSelectedWorksheet(name);
                      const sample = worksheets.find((item) => item.name === name)
                        ?.sample[0];
                      setMapping((current) => ({
                        ...current,
                        headerRow: sample?.sourceRowNumber ?? "",
                        dateColumn: "",
                        descriptionColumn: "",
                        amountColumn: "",
                        debitColumn: "",
                        creditColumn: "",
                        counterpartyColumn: "",
                      }));
                    }}
                    value={selectedWorksheet}
                  >
                    {worksheets.map(({ name }) => (
                      <option key={name} value={name}>{name}</option>
                    ))}
                  </select>
                </label>
                <label>
                  <span>{text.headerRow}</span>
                  <select
                    className="life-input"
                    name="headerRow"
                    onChange={updateMapping}
                    value={mapping.headerRow}
                  >
                    {currentWorksheet?.sample.map(({ sourceRowNumber }) => (
                      <option key={sourceRowNumber} value={sourceRowNumber}>
                        {sourceRowNumber}
                      </option>
                    ))}
                  </select>
                </label>
                <div className="life-finance-import__mapping-grid">
                  {[
                    ["dateColumn", text.dateColumn],
                    ["descriptionColumn", text.descriptionColumn],
                  ].map(([name, label]) => (
                    <label key={name}>
                      <span>{label}</span>
                      <select
                        className="life-input"
                        name={name}
                        onChange={updateMapping}
                        value={mapping[name]}
                      >
                        <option value="">{text.chooseColumn}</option>
                        {columnOptions.map((option) => (
                          <option key={option.value} value={option.value}>
                            {option.label}
                          </option>
                        ))}
                      </select>
                    </label>
                  ))}
                  <label>
                    <span>{text.amountMode}</span>
                    <select
                      className="life-input"
                      name="amountMode"
                      onChange={updateMapping}
                      value={mapping.amountMode}
                    >
                      <option value="signed">{text.signedAmount}</option>
                      <option value="debit_credit">{text.debitCredit}</option>
                    </select>
                  </label>
                  {mapping.amountMode === "signed" ? (
                    <label>
                      <span>{text.amountColumn}</span>
                      <ColumnSelect
                        name="amountColumn"
                        options={columnOptions}
                        onChange={updateMapping}
                        text={text}
                        value={mapping.amountColumn}
                      />
                    </label>
                  ) : (
                    <>
                      <label>
                        <span>{text.debitColumn}</span>
                        <ColumnSelect
                          name="debitColumn"
                          options={columnOptions}
                          onChange={updateMapping}
                          text={text}
                          value={mapping.debitColumn}
                        />
                      </label>
                      <label>
                        <span>{text.creditColumn}</span>
                        <ColumnSelect
                          name="creditColumn"
                          options={columnOptions}
                          onChange={updateMapping}
                          text={text}
                          value={mapping.creditColumn}
                        />
                      </label>
                    </>
                  )}
                  <label>
                    <span>{text.dateFormat}</span>
                    <select
                      className="life-input"
                      name="dateFormat"
                      onChange={updateMapping}
                      value={mapping.dateFormat}
                    >
                      <option value="iso">{text.isoDate}</option>
                      <option value="dmy">{text.dmyDate}</option>
                      <option value="mdy">{text.mdyDate}</option>
                      <option value="excel_serial">{text.excelDate}</option>
                    </select>
                  </label>
                  <label>
                    <span>{text.decimalSeparator}</span>
                    <select
                      className="life-input"
                      name="decimalSeparator"
                      onChange={updateMapping}
                      value={mapping.decimalSeparator}
                    >
                      <option value=".">.</option>
                      <option value=",">,</option>
                    </select>
                  </label>
                  <label>
                    <span>{text.counterpartyColumn}</span>
                    <ColumnSelect
                      name="counterpartyColumn"
                      options={columnOptions}
                      onChange={updateMapping}
                      text={text}
                      value={mapping.counterpartyColumn}
                    />
                  </label>
                </div>
                <Button
                  disabled={busy || !mappingReady}
                  onClick={preview}
                  type="button"
                  variant="secondary"
                >
                  {text.preview}
                </Button>
                {!mappingReady && (
                  <p className="life-finance__muted">{text.requiresMapping}</p>
                )}
                {currentWorksheet?.sample.length > 0 && (
                  <div className="life-finance-import__sample">
                    <h5>{text.samples}</h5>
                    <SampleRows rows={currentWorksheet.sample} />
                  </div>
                )}
              </div>
            )}

          {activeView === "review" && !rows.length && (
            <p className="life-finance__empty">{text.noCandidates}</p>
          )}
          {activeView === "review" && rows.length > 0 && (
            <p className="life-finance__muted">{text.confirmNotice}</p>
          )}
          {activeView === "import" && rows.length > 0 && (
            <section aria-label={text.rowsTitle} className="life-finance-import__rows">
              <h4>{text.rowsTitle}</h4>
              <ImportRows
                decisions={decisions}
                isOwner={Boolean(canEdit)}
                locale={locale}
                onDecision={(rowId, value) =>
                  setDecisions((current) => ({ ...current, [rowId]: value }))
                }
                rows={visibleRows}
                text={text}
              />
              {importableRows.length > 100 && (
                <p className="life-finance__muted">{text.confirmNotice}</p>
              )}
            </section>
          )}
          {activeView === "review" && visibleRows.length > 0 && (
            <ImportRows
              decisions={decisions}
              isOwner={Boolean(canEdit)}
              locale={locale}
              onDecision={(rowId, value) =>
                setDecisions((current) => ({ ...current, [rowId]: value }))
              }
              rows={visibleRows}
              text={text}
            />
          )}
        </section>
      )}

      <section className="life-finance-import__history">
        <h3>{text.batchHistory}</h3>
        {batches.length === 0 ? (
          <p className="life-finance__empty">{text.noBatches}</p>
        ) : (
          <ul>
            {batches.map((item) => (
              <li key={item.id}>
                <span>
                  <strong>{item.fileName}</strong>
                  <small>{item.status} · {new Date(item.createdAt).toLocaleString(locale)}</small>
                </span>
                <Button
                  disabled={busy}
                  onClick={() => selectBatch(item.id)}
                  variant="ghost"
                >
                  {text.open}
                </Button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
};

const ColumnSelect = ({
  name,
  onChange,
  options,
  text,
  value,
}) => (
  <select
    className="life-input"
    name={name}
    onChange={onChange}
    value={value}
  >
    <option value="">{text.chooseColumn}</option>
    {options.map((option) => (
      <option key={option.value} value={option.value}>{option.label}</option>
    ))}
  </select>
);

FinanceImportPanel.propTypes = {
  activeView: PropTypes.string.isRequired,
  accounts: PropTypes.arrayOf(PropTypes.object).isRequired,
  isOwner: PropTypes.bool.isRequired,
  tenantId: PropTypes.string,
};

ColumnSelect.propTypes = {
  name: PropTypes.string.isRequired,
  onChange: PropTypes.func.isRequired,
  options: PropTypes.arrayOf(
    PropTypes.shape({
      value: PropTypes.number.isRequired,
      label: PropTypes.string.isRequired,
    }),
  ).isRequired,
  text: PropTypes.shape({ chooseColumn: PropTypes.string.isRequired }).isRequired,
  value: PropTypes.oneOfType([PropTypes.string, PropTypes.number]).isRequired,
};

const SampleRows = ({ rows }) => (
  <div className="life-finance-import__table-wrap">
    <table>
      <tbody>
        {rows.map(({ sourceRowNumber, cells }) => (
          <tr key={sourceRowNumber}>
            <th scope="row">{sourceRowNumber}</th>
            {cells.map((cell, index) => (
              <td key={`${sourceRowNumber}-${index}`}>{String(cell ?? "")}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  </div>
);

SampleRows.propTypes = {
  rows: PropTypes.arrayOf(PropTypes.object).isRequired,
};

const ImportRows = ({ decisions, isOwner, locale, onDecision, rows, text }) => (
  <div className="life-finance-import__table-wrap">
    {rows.length === 0 ? (
      <p className="life-finance__empty">{text.noRows}</p>
    ) : (
      <table>
        <thead>
          <tr>
            <th>{text.row}</th>
            <th>{text.date}</th>
            <th>{text.description}</th>
            <th>{text.amount}</th>
            <th>{text.status}</th>
            <th>{text.decision}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id} data-import-status={row.status}>
              <td>{row.sourceRowNumber}</td>
              <td>{row.transaction?.bookingDate ?? "—"}</td>
              <td>{row.transaction?.description ?? row.cells.join(" · ")}</td>
              <td>
                {row.transaction
                  ? formatFinanceMoney(
                      row.transaction.amountMinor,
                      row.transaction.currency,
                      locale,
                    )
                  : "—"}
              </td>
              <td>
                {text[row.status] ?? row.status}
                {row.errorCode && <small>{row.errorCode}</small>}
                {row.candidateTransactionIds?.length > 0 && (
                  <small>{row.candidateTransactionIds.length} candidate(s)</small>
                )}
              </td>
              <td>
                {row.status === "exact_duplicate" ? (
                  <span>{text.skipDecision}</span>
                ) : ["ready", "review_candidate"].includes(row.status) && isOwner ? (
                  <select
                    aria-label={`${text.decision} ${row.sourceRowNumber}`}
                    className="life-input"
                    onChange={(event) => onDecision(row.id, event.target.value)}
                    value={decisions[row.id] ?? row.decision ?? ""}
                  >
                    <option value="">{text.chooseDecision}</option>
                    <option value="import">{text.importDecision}</option>
                    <option value="skip">{text.skipDecision}</option>
                  </select>
                ) : (
                  <span>{row.decision ? text[`${row.decision}Decision`] : "—"}</span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    )}
  </div>
);

ImportRows.propTypes = {
  decisions: PropTypes.objectOf(PropTypes.string).isRequired,
  isOwner: PropTypes.bool.isRequired,
  locale: PropTypes.string.isRequired,
  onDecision: PropTypes.func.isRequired,
  rows: PropTypes.arrayOf(PropTypes.object).isRequired,
  text: PropTypes.object.isRequired,
};

export default FinanceImportPanel;
