import { useMemo } from "react";
import i18next from "i18next";
import { DEFAULT_TIME_ZONE, getDateKey } from "./data/dates.js";
import { getRuntimeOverviewData } from "./data/widgetData.js";
import { OverviewAccessState } from "./OverviewAccessState.jsx";
import { OverviewDashboard } from "./OverviewDashboard.jsx";
import { useOverviewClock } from "./useOverviewClock.js";
import { useOverviewWorkspace } from "./useOverviewWorkspace.js";

export const OverviewPage = () => {
  const { context, selectedTenantId, state, user } = useOverviewWorkspace();
  const now = useOverviewClock();
  const locale = i18next.language?.startsWith("it") ? "it-IT" : "en-GB";
  const dateKey = getDateKey(now, DEFAULT_TIME_ZONE);
  const dataByWidget = useMemo(() => getRuntimeOverviewData(dateKey), [dateKey]);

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
