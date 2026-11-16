import { useEffect, useMemo, useState } from "react";
import i18next from "i18next";
import { DEFAULT_TIME_ZONE, getDateKey } from "./data/dates.js";
import {
  getFinanceOverviewData,
  getJournalOverviewData,
  getRuntimeOverviewData,
} from "./data/widgetData.js";
import { OverviewAccessState } from "./OverviewAccessState.jsx";
import { OverviewDashboard } from "./OverviewDashboard.jsx";
import { useOverviewClock } from "./useOverviewClock.js";
import { useOverviewWorkspace } from "./useOverviewWorkspace.js";
import { api } from "../../services/api.js";

export const OverviewPage = () => {
  const { context, selectedTenantId, state, user } = useOverviewWorkspace();
  const now = useOverviewClock();
  const locale = i18next.language?.startsWith("it") ? "it-IT" : "en-GB";
  const dateKey = getDateKey(now, DEFAULT_TIME_ZONE);
  const financeAvailable = context?.modules?.some(
    (module) => module.key === "finance" && module.available === true,
  );
  const journalAvailable = context?.modules?.some(
    (module) => module.key === "journal" && module.available === true,
  );
  const [financeData, setFinanceData] = useState(null);
  const [journalContext, setJournalContext] = useState({
    tenantId: "",
    timezone: DEFAULT_TIME_ZONE,
    data: null,
  });
  const journalTimezone =
    journalContext.tenantId === selectedTenantId
      ? journalContext.timezone
      : DEFAULT_TIME_ZONE;
  const journalDateKey = getDateKey(now, journalTimezone);

  useEffect(() => {
    if (!selectedTenantId || !financeAvailable) {
      setFinanceData(null);
      return undefined;
    }

    const controller = new AbortController();
    let active = true;
    setFinanceData(null);
    api
      .get("/life/v1/finance/summary", {
        params: { tenantId: selectedTenantId, asOf: dateKey },
        signal: controller.signal,
      })
      .then(({ data }) => {
        if (active) setFinanceData(getFinanceOverviewData(data, locale));
      })
      .catch(() => {
        if (active) {
          setFinanceData({
            "finance-balance": {
              status: "error",
              message: "Finance balance could not be loaded.",
            },
            "latest-transactions": {
              status: "error",
              message: "Finance transactions could not be loaded.",
            },
          });
        }
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [dateKey, financeAvailable, locale, selectedTenantId]);

  useEffect(() => {
    if (!selectedTenantId || !journalAvailable) {
      setJournalContext({
        tenantId: "",
        timezone: DEFAULT_TIME_ZONE,
        data: null,
      });
      return undefined;
    }

    const controller = new AbortController();
    let active = true;
    setJournalContext((current) => ({
      tenantId: selectedTenantId,
      timezone:
        current.tenantId === selectedTenantId
          ? current.timezone
          : DEFAULT_TIME_ZONE,
      data: null,
    }));
    api
      .get("/life/v1/journal/overview", {
        params: { tenantId: selectedTenantId, asOf: journalDateKey },
        signal: controller.signal,
      })
      .then(({ data }) => {
        if (active) {
          setJournalContext({
            tenantId: selectedTenantId,
            timezone: data.timezone,
            data: {
              journalDate: data.journalDate,
              widgets: getJournalOverviewData(data, locale),
            },
          });
        }
      })
      .catch(() => {
        if (active) {
          setJournalContext((current) => ({
            tenantId: selectedTenantId,
            timezone:
              current.tenantId === selectedTenantId
                ? current.timezone
                : DEFAULT_TIME_ZONE,
            data: {
              journalDate: journalDateKey,
              widgets: {
                "daily-habits": {
                  status: "error",
                  message: "Journal habits could not be loaded.",
                },
                "daily-goals": {
                  status: "error",
                  message: "Journal goals could not be loaded.",
                },
              },
            },
          }));
        }
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [
    journalDateKey,
    journalAvailable,
    locale,
    selectedTenantId,
  ]);

  const dataByWidget = useMemo(() => {
    const data = getRuntimeOverviewData(dateKey);
    if (financeAvailable) {
      const currentFinanceData = financeData ?? {
        "finance-balance": { status: "loading" },
        "latest-transactions": { status: "loading" },
      };
      data["finance-balance"] = currentFinanceData["finance-balance"];
      data["latest-transactions"] =
        currentFinanceData["latest-transactions"];
    }
    if (journalAvailable) {
      const currentJournalData =
        journalContext.tenantId === selectedTenantId &&
        journalContext.data &&
        journalContext.data.journalDate === journalDateKey
          ? journalContext.data.widgets
          : null;
      const journalState = currentJournalData ?? {
        "daily-habits": { status: "loading" },
        "daily-goals": { status: "loading" },
      };
      data["daily-habits"] = journalState["daily-habits"];
      data["daily-goals"] = journalState["daily-goals"];
    }
    return data;
  }, [
    dateKey,
    financeAvailable,
    financeData,
    journalContext,
    journalDateKey,
    journalAvailable,
    selectedTenantId,
  ]);

  if (state !== "ready") return <OverviewAccessState state={state} />;

  return (
    <OverviewDashboard
      key={selectedTenantId}
      dataByWidget={dataByWidget}
      locale={locale}
      modules={context.modules}
      now={now}
      userName={user?.name || ""}
    />
  );
};
