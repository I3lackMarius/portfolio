import PropTypes from "prop-types";

export const OverviewAccessState = ({ state }) => {
  const messages = {
    "loading-workspaces": "Loading workspaces…",
    "loading-context": "Verifying workspace access…",
    "choose-workspace": "Choose a workspace to view its Overview.",
    "no-workspaces":
      "You are signed in, but this account has no active workspace.",
    "no-modules": "No modules are enabled in this workspace yet.",
  };

  if (state === "error") return null;
  return (
    <section
      aria-live="polite"
      className="life-card life-overview-access-state"
      role="status"
    >
      <h1>Overview</h1>
      <p>{messages[state] || "Workspace information is not available."}</p>
    </section>
  );
};

OverviewAccessState.propTypes = {
  state: PropTypes.string.isRequired,
};
