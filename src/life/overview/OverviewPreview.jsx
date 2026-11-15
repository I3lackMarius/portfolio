import { useMemo, useState } from "react";
import { useLife } from "../LifeProvider.jsx";
import { DEFAULT_TIME_ZONE, getDateKey } from "./data/dates.js";
import {
  buildPreviewData,
  PREVIEW_SCENARIOS,
} from "./data/previewFixtures.js";
import {
  OverviewAccessState,
} from "./OverviewAccessState.jsx";
import { OverviewDashboard } from "./OverviewDashboard.jsx";
import { useOverviewClock } from "./useOverviewClock.js";
import { useOverviewWorkspace } from "./useOverviewWorkspace.js";

const EMPTY_MODULES = Object.freeze([]);

export const OverviewPreview = () => {
  const { selectedTenantId } = useLife();
  const { context, state, user } = useOverviewWorkspace();
  const [scenario, setScenario] = useState("ready");
  const now = useOverviewClock();
  const dateKey = getDateKey(now, DEFAULT_TIME_ZONE);
  const modules = context?.modules ?? EMPTY_MODULES;
  const dataByWidget = useMemo(
    () =>
      buildPreviewData(
        modules,
        scenario,
        new Date(`${dateKey}T12:00:00.000Z`),
        DEFAULT_TIME_ZONE,
      ),
    [dateKey, modules, scenario],
  );
  const toolbar = (
    <label className="life-overview-preview-control">
      <span>Preview state</span>
      <select
        aria-label="Preview state"
        data-testid="overview-preview-state"
        onChange={(event) => setScenario(event.target.value)}
        value={scenario}
      >
        {PREVIEW_SCENARIOS.map(({ label, value }) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
      </select>
    </label>
  );

  if (state !== "ready") return <OverviewAccessState state={state} />;

  return (
    <div className="life-overview-preview">
      <p className="life-overview-preview__banner" role="note">
        Synthetic preview only. No account, health, habit or task data is real
        or connected.
      </p>
      <OverviewDashboard
        key={`${selectedTenantId}:${scenario}`}
        dataByWidget={dataByWidget}
        isPreview
        locale="it-IT"
        modules={modules}
        now={now}
        toolbar={toolbar}
        userName={user?.name || ""}
      />
    </div>
  );
};

export default OverviewPreview;
