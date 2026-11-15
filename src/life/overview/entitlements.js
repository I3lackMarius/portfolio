export const isOverviewModuleEntitled = (modules, moduleKey) =>
  Array.isArray(modules) &&
  modules.some(
    (module) => module?.key === moduleKey && module.entitled === true,
  );

export const filterAuthorizedGoalMetrics = (metrics, modules = []) => {
  if (!Array.isArray(metrics) || !Array.isArray(modules)) return [];
  return metrics.filter(
    (metric) =>
      ["health", "journal"].includes(metric?.module) &&
      isOverviewModuleEntitled(modules, metric.module),
  );
};

export const filterAuthorizedModuleItems = (
  items,
  modules,
  defaultModule,
) => {
  if (!Array.isArray(items) || !Array.isArray(modules)) return [];
  return items.filter((item) =>
    isOverviewModuleEntitled(
      modules,
      item?.module || defaultModule,
    ),
  );
};
