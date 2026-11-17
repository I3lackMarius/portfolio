# P10C — Nutrition & Lifestyle

This local checkpoint is not Product Owner acceptance. Do not merge or deploy
P10 without approval. P10D analytics and Overview integration remain separate.

## Data and calculations

- Personal foods, recipes, meals and nutrition targets are tenant- and
  user-scoped. Health membership and entitlement are required; writes use
  CSRF protection, creation keys and optimistic versions.
- Each food has a reference quantity in `g`, `ml` or `portion`. Energy and
  macronutrients are declared values, not certified data; source and
  preparation state distinguish, for example, cooked and raw foods.
  Null means unknown; zero is a recorded value.
- Meal entries retain the food or recipe snapshot and its unit. Changing a
  catalog item does not rewrite an existing meal. Changing quantities keeps
  the old snapshot. Explicitly refreshing a historical snapshot requires
  confirmation and records the previous entries in a versioned revision;
  revisions are available to the owner via the API and personal export.
- Recipe totals sum ingredient quantities against their stored food
  snapshots. A serving uses the recipe total divided by its declared number
  of servings. Recording a recipe adds one recipe snapshot, not both a recipe
  and its ingredients. Unknown nutrients remain unknown; partial totals
  retain per-nutrient ingredient coverage and are not presented as complete.
- Calculated totals are rounded to four decimal places; impossible magnitudes
  are rejected. The application does not infer calories from macros, invent
  values, calculate a diet or compensate food with workout calories.
- Meals can be corrected, duplicated and soft-deleted. Nutrition statistics
  include only dates with recorded meals and are limited to 366 days and
  5,000 meals per request. Daily summaries are limited to 500 meals.
  Catalogs, recipes, history and export are paginated.
- Calories and nutrient targets are optional and have no prescribed defaults.
  Water targets remain shared with Journal and are edited in Health settings.

## Shared lifestyle metrics

Water, sleep, steps, activity, energy and mood remain in the Journal-backed
shared metric contract. Nutrition reads its restricted Health projection and
does not store a second lifestyle total. Lifestyle accepts water in liters or
milliliters and persists liters; 1,250 ml therefore becomes 1.25 l. An
explicit confirmation is required when replacing Journal-origin values.
No hydration-event ledger was introduced.

## API and privacy

`/life/v1/health/nutrition` exposes foods, recipes, meals, meal revisions,
daily summaries, statistics and targets. Express and Vercel adapters use the
same protected Health router. Nutrition personal export includes foods,
recipes, targets, meals, deletion state and meal revisions. It does not expose
another user's records or Journal reflections.

## Validation

Validation uses synthetic identities and isolated MongoDB fixtures. The
targeted Nutrition/Foundation/Journal run passed 19 tests. The browser flow
created a food and recipe, recorded food and recipe servings, verified 150 g
of a 200 kcal/100 g food as 300 kcal, changed shared water from Health in ml
and verified it in Journal, and checked 100 light/dark responsive combinations.
These checks do not replace accessibility, visual, security or owner acceptance.

The full serial regression passed 310/310 using
`node --import ./backend/testEnv.js --test --test-concurrency=1`.
Targeted ESLint and an isolated Vite build passed; existing Browserslist,
third-party `eval` and bundle-size warnings are unrelated to Nutrition.
