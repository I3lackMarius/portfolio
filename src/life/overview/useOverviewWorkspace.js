import { useAuth } from "../../context/AuthContext.jsx";
import { useLife } from "../LifeProvider.jsx";

export const useOverviewWorkspace = () => {
  const { user } = useAuth();
  const {
    workspaces,
    selectedTenantId,
    context,
    workspacesLoading,
    contextLoading,
    error,
  } = useLife();

  let state = "ready";
  if (workspacesLoading) state = "loading-workspaces";
  else if (error) state = "error";
  else if (workspaces.length === 0) state = "no-workspaces";
  else if (!selectedTenantId && workspaces.length > 1) state = "choose-workspace";
  else if (contextLoading || !context) state = "loading-context";
  else if (!context.modules.some((module) => module.entitled === true)) {
    state = "no-modules";
  }

  return {
    context,
    error,
    selectedTenantId,
    state,
    user,
    workspaces,
  };
};
