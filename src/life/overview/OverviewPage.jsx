import { useEffect, useMemo, useState } from "react";
import i18next from "i18next";
import { DEFAULT_TIME_ZONE, getDateKey } from "./data/dates.js";
import {
  getFinanceOverviewData,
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
  const [financeData, setFinanceData] = useState(null);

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
    return data;
  }, [dateKey, financeAvailable, financeData]);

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
