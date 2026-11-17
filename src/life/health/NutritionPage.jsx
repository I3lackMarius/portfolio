import { useEffect, useRef, useState } from "react";
import i18next from "i18next";
import PropTypes from "prop-types";
import { api, getCsrfToken } from "../../services/api.js";
import { Button, SelectField, TextField, WidgetCard } from "../components/index.js";
import { getDateKey } from "../overview/data/dates.js";

const labels = {
  en: {
    diary: "Food diary", foods: "Food catalog", recipes: "Recipes", targets: "Nutrition targets",
    statistics: "Statistics", date: "Date", from: "From", to: "To", name: "Name", category: "Category",
    referenceQuantity: "Reference quantity", unit: "Unit", g: "g", ml: "ml", portion: "portion",
    calories: "Calories (kcal)", protein: "Protein (g)", carbohydrates: "Carbohydrates (g)", fat: "Fat (g)", fiber: "Fiber (g)",
    source: "Source", preparationState: "Preparation state (e.g. raw or cooked)", notes: "Notes", save: "Save",
    cancel: "Cancel", edit: "Edit", duplicate: "Duplicate", remove: "Remove", delete: "Delete",
    deleteConfirm: "Delete this meal?", copyName: "Name of the copied recipe", missing: "Not recorded", partial: "Partial",
    servings: "Servings", preparation: "Preparation", quantity: "Quantity", food: "Food", recipe: "Recipe",
    choose: "Choose an item", add: "Add", ingredients: "Ingredients", items: "Meal items",
    newFood: "New food", editFood: "Edit food", newRecipe: "New recipe", editRecipe: "Edit recipe",
    newMeal: "New meal", editMeal: "Edit meal", mealType: "Meal", time: "Time (optional)",
    breakfast: "Breakfast", lunch: "Lunch", dinner: "Dinner", snack: "Snack", other: "Other",
    refresh: "Refresh saved nutrition values from the current catalog", refreshConfirm: "Replace historical nutrition snapshots with current values? The previous values will be retained in the audit history.",
    total: "Daily nutrition", noItems: "Nothing recorded.", loading: "Loading nutrition…",
    error: "Could not load or save nutrition. Check the values and try again.",
    conflict: "This record changed elsewhere. Reload before saving.", saved: "Saved.", reload: "Reload",
    dailyHelp: "Water, sleep and activity are shared with Journal and can be edited in Lifestyle. Nutrition values come only from the personal food and recipe snapshots.",
    targetHelp: "Optional targets; blank means no target. No target is prescribed by the application.",
    previous: "Previous", next: "Next", page: "Page", recorded: "Recorded", target: "Target",
    reached: "Target reached", coverage: "Coverage", history: "Meal history",
    lifestyle: "Shared daily wellbeing", sleepHours: "Sleep (hours)", waterLiters: "Water (liters)",
    steps: "Steps", workoutMinutes: "Activity (minutes)", energy: "Energy", mood: "Mood",
    moods: { neutral: "Neutral", stressed: "Stressed", worried: "Worried", angry: "Angry", demotivated: "Demotivated", focused: "Focused", motivated: "Motivated", excited: "Excited", sick: "Sick", tired: "Tired", relaxed: "Relaxed" },
  },
  it: {
    diary: "Diario alimentare", foods: "Catalogo alimenti", recipes: "Ricette", targets: "Obiettivi nutrizionali",
    statistics: "Statistiche", date: "Data", from: "Dal", to: "Al", name: "Nome", category: "Categoria",
    referenceQuantity: "Quantità di riferimento", unit: "Unità", g: "g", ml: "ml", portion: "porzione",
    calories: "Calorie (kcal)", protein: "Proteine (g)", carbohydrates: "Carboidrati (g)", fat: "Grassi (g)", fiber: "Fibre (g)",
    source: "Fonte", preparationState: "Preparazione (es. crudo o cotto)", notes: "Note", save: "Salva",
    cancel: "Annulla", edit: "Modifica", duplicate: "Duplica", remove: "Rimuovi", delete: "Elimina",
    deleteConfirm: "Eliminare questo pasto?", copyName: "Nome della ricetta duplicata", missing: "Non registrato", partial: "Parziale",
    servings: "Porzioni", preparation: "Preparazione", quantity: "Quantità", food: "Alimento", recipe: "Ricetta",
    choose: "Scegli un elemento", add: "Aggiungi", ingredients: "Ingredienti", items: "Elementi del pasto",
    newFood: "Nuovo alimento", editFood: "Modifica alimento", newRecipe: "Nuova ricetta", editRecipe: "Modifica ricetta",
    newMeal: "Nuovo pasto", editMeal: "Modifica pasto", mealType: "Pasto", time: "Orario (facoltativo)",
    breakfast: "Colazione", lunch: "Pranzo", dinner: "Cena", snack: "Spuntino", other: "Altro",
    refresh: "Aggiorna i valori nutrizionali salvati dal catalogo attuale", refreshConfirm: "Sostituire gli snapshot nutrizionali storici con i valori attuali? I valori precedenti resteranno nello storico.",
    total: "Nutrienti giornalieri", noItems: "Nessun dato registrato.", loading: "Caricamento alimentazione…",
    error: "Impossibile caricare o salvare. Controlla i valori e riprova.",
    conflict: "Questo elemento è cambiato altrove. Ricarica prima di salvare.", saved: "Salvato.", reload: "Ricarica",
    dailyHelp: "Acqua, sonno e attività sono condivisi con Journal e modificabili in Stile di vita. I nutrienti provengono solo dagli snapshot personali di alimenti e ricette.",
    targetHelp: "Obiettivi facoltativi; vuoto significa nessun obiettivo. L'applicazione non prescrive target.",
    previous: "Precedente", next: "Successiva", page: "Pagina", recorded: "Registrato", target: "Obiettivo",
    reached: "Obiettivo raggiunto", coverage: "Copertura", history: "Storico pasti",
    lifestyle: "Benessere giornaliero condiviso", sleepHours: "Sonno (ore)", waterLiters: "Acqua (litri)",
    steps: "Passi", workoutMinutes: "Attività (minuti)", energy: "Energia", mood: "Umore",
    moods: { neutral: "Neutro", stressed: "Stressato", worried: "Preoccupato", angry: "Arrabbiato", demotivated: "Demotivato", focused: "Concentrato", motivated: "Motivato", excited: "Entusiasta", sick: "Malato", tired: "Stanco", relaxed: "Rilassato" },
  },
};
const nutrientFields = ["calories", "protein", "carbohydrates", "fat", "fiber"];
const nutrientInput = () => Object.fromEntries(nutrientFields.map((field) => [field, ""]));
const numeric = (value) => value === "" || value == null ? null : Number(value);
const emptyFood = () => ({ name: "", category: "", referenceQuantity: 100, unit: "g", nutrients: nutrientInput(), source: "", preparationState: "", notes: "" });
const emptyRecipe = () => ({ name: "", servings: 1, ingredients: [], preparation: "", notes: "" });
const emptyMeal = (date) => ({ date, time: "", type: "lunch", notes: "", items: [], refreshNutrition: false });

export const NutritionPage = ({ tenantId, timezone }) => {
  const text = i18next.language?.startsWith("it") ? labels.it : labels.en;
  const [section, setSection] = useState("diary");
  const [date, setDate] = useState(() => getDateKey(new Date(), timezone));
  const [range, setRange] = useState(() => {
    const now = new Date();
    return { from: getDateKey(new Date(now.getTime() - 30 * 86400000), timezone), to: getDateKey(now, timezone) };
  });
  const [pages, setPages] = useState({ foods: 1, recipes: 1, meals: 1 });
  const [food, setFood] = useState(emptyFood);
  const [editingFood, setEditingFood] = useState(null);
  const [recipe, setRecipe] = useState(emptyRecipe);
  const [editingRecipe, setEditingRecipe] = useState(null);
  const [meal, setMeal] = useState(() => emptyMeal(getDateKey(new Date(), timezone)));
  const [editingMeal, setEditingMeal] = useState(null);
  const [selectedFood, setSelectedFood] = useState("");
  const [selectedItem, setSelectedItem] = useState("");
  const [target, setTarget] = useState(null);
  const [data, setData] = useState(null);
  const [reload, setReload] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const active = useRef(true);
  const operations = useRef(new Set());
  const keys = useRef(new Map());

  useEffect(() => {
    active.current = true;
    const pending = operations.current;
    return () => { active.current = false; pending.forEach((controller) => controller.abort()); };
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    const params = { tenantId, limit: 30 };
    Promise.all([
      api.get("/life/v1/health/nutrition/foods", { params: { ...params, page: pages.foods }, signal: controller.signal }),
      api.get("/life/v1/health/nutrition/recipes", { params: { ...params, page: pages.recipes }, signal: controller.signal }),
      api.get("/life/v1/health/nutrition/meals", { params: { ...params, page: pages.meals }, signal: controller.signal }),
      api.get(`/life/v1/health/nutrition/daily/${date}`, { params: { tenantId }, signal: controller.signal }),
      api.get("/life/v1/health/nutrition/targets", { params: { tenantId }, signal: controller.signal }),
      api.get("/life/v1/health/nutrition/statistics", { params: { tenantId, ...range }, signal: controller.signal }),
      api.get(`/life/v1/health/metrics/${date}`, { params: { tenantId }, signal: controller.signal }),
      api.get("/life/v1/health/targets", { params: { tenantId }, signal: controller.signal }),
    ]).then(([foods, recipes, meals, daily, targets, statistics, shared, sharedTargets]) => {
      if (controller.signal.aborted) return;
      setData({ foods: foods.data, recipes: recipes.data, meals: meals.data, daily: daily.data, targets: targets.data, statistics: statistics.data, shared: shared.data, sharedTargets: sharedTargets.data.targets });
      setTarget(targets.data);
      setError("");
    }).catch(() => { if (!controller.signal.aborted) setError("load"); });
    return () => controller.abort();
  }, [tenantId, date, pages, range, reload]);

  const mutate = async (method, path, body, idempotent = false) => {
    if (busy) return null;
    const controller = new AbortController();
    const slot = `${method}:${path}:${JSON.stringify(body)}`;
    const key = keys.current.get(slot) ?? crypto.randomUUID();
    if (idempotent) keys.current.set(slot, key);
    operations.current.add(controller);
    setBusy(true); setError(""); setMessage("");
    try {
      await getCsrfToken();
      const { data: result } = await api.request({
        method, url: `/life/v1/health/nutrition${path}`, data: body, params: { tenantId },
        signal: controller.signal, ...(idempotent ? { headers: { "Idempotency-Key": key } } : {}),
      });
      keys.current.delete(slot);
      if (active.current) { setMessage(text.saved); setReload((value) => value + 1); }
      return result;
    } catch (failure) {
      if (active.current && !controller.signal.aborted) setError(failure.response?.status === 409 ? "conflict" : "save");
      return null;
    } finally {
      operations.current.delete(controller);
      if (active.current) setBusy(false);
    }
  };
  const nutrientFieldsView = (value, change) => nutrientFields.map((field) =>
    <TextField key={field} label={text[field]} type="number" min="0" step="0.0001" value={value[field] ?? ""} onChange={(event) => change(field, event.target.value)} />);
  const nutrientsBody = (values) => Object.fromEntries(nutrientFields.map((field) => [field, numeric(values[field])]));
  const totalsView = (totals, targets = null) => <ul className="health-list">{nutrientFields.map((field) => {
    const metric = totals[field];
    const goal = targets?.[field];
    return <li key={field}><div><strong>{text[field]}</strong>: {metric.value ?? text.missing}
      {metric.value !== null && !metric.complete ? ` (${text.partial}; ${text.coverage}: ${metric.known}/${metric.count})` : ""}
      {goal != null ? ` · ${text.target}: ${goal}${metric.complete && metric.value >= goal ? ` · ${text.reached}` : ""}` : ""}</div></li>;
  })}</ul>;
  const pagination = (key) => <div className="health-actions"><Button variant="secondary" disabled={pages[key] === 1} onClick={() => setPages({ ...pages, [key]: pages[key] - 1 })}>{text.previous}</Button><span>{text.page} {pages[key]}</span><Button variant="secondary" disabled={!data[key].hasMore} onClick={() => setPages({ ...pages, [key]: pages[key] + 1 })}>{text.next}</Button></div>;
  if (!data) return <p className="life-notice" role={error ? "alert" : "status"}>{error ? text.error : text.loading}{error && <Button onClick={() => setReload((value) => value + 1)}>{text.reload}</Button>}</p>;

  const foodChoices = [{ value: "", label: text.choose }, ...data.foods.items.map((item) => ({ value: item.id, label: `${item.name} (${item.unit})` }))];
  const itemChoices = [{ value: "", label: text.choose },
    ...data.foods.items.map((item) => ({ value: `food:${item.id}`, label: `${text.food}: ${item.name} (${item.unit})` })),
    ...data.recipes.items.map((item) => ({ value: `recipe:${item.id}`, label: `${text.recipe}: ${item.name} (${text.portion})` }))];
  return <div className="health-page">
    <nav className="health-tabs" aria-label="Nutrition">{["diary", "foods", "recipes", "targets", "statistics"].map((item) => <Button key={item} variant={section === item ? "primary" : "secondary"} onClick={() => setSection(item)}>{text[item]}</Button>)}</nav>
    {error && <p className="life-notice" role="alert">{error === "conflict" ? text.conflict : text.error} <Button variant="ghost" onClick={() => setReload((value) => value + 1)}>{text.reload}</Button></p>}
    {message && <p className="life-notice" role="status">{message}</p>}
    {section === "foods" && <>
      <WidgetCard module="health" title={editingFood ? text.editFood : text.newFood}>
        <form className="health-form" onSubmit={async (event) => {
          event.preventDefault();
          const body = { ...food, referenceQuantity: Number(food.referenceQuantity), nutrients: nutrientsBody(food.nutrients) };
          const result = await mutate(editingFood ? "patch" : "post", editingFood ? `/foods/${editingFood.id}` : "/foods", editingFood ? { ...body, version: editingFood.version } : body, !editingFood);
          if (result) { setFood(emptyFood()); setEditingFood(null); }
        }}>
          {["name", "category", "source", "preparationState", "notes"].map((field) => <TextField key={field} label={text[field]} required={field === "name"} value={food[field]} onChange={(event) => setFood({ ...food, [field]: event.target.value })} />)}
          <TextField label={text.referenceQuantity} type="number" min="0.0001" step="0.0001" required value={food.referenceQuantity} onChange={(event) => setFood({ ...food, referenceQuantity: event.target.value })} />
          <SelectField label={text.unit} value={food.unit} options={["g", "ml", "portion"].map((value) => ({ value, label: text[value] }))} onChange={(event) => setFood({ ...food, unit: event.target.value })} />
          {nutrientFieldsView(food.nutrients, (field, value) => setFood({ ...food, nutrients: { ...food.nutrients, [field]: value } }))}
          <div className="health-actions"><Button type="submit" disabled={busy}>{text.save}</Button>{editingFood && <Button variant="secondary" onClick={() => { setEditingFood(null); setFood(emptyFood()); }}>{text.cancel}</Button>}</div>
        </form>
      </WidgetCard>
      <WidgetCard module="health" title={text.foods}><ul className="health-list">{data.foods.items.map((item) => <li key={item.id}><div><strong>{item.name}</strong> · {item.referenceQuantity} {text[item.unit]} · {item.preparationState || text.missing}</div><Button variant="secondary" onClick={() => { setEditingFood(item); setFood({ name: item.name, category: item.category, source: item.source, preparationState: item.preparationState, notes: item.notes, referenceQuantity: item.referenceQuantity, unit: item.unit, nutrients: item.nutrients }); }}>{text.edit}</Button></li>)}</ul>{pagination("foods")}</WidgetCard>
    </>}
    {section === "recipes" && <>
      <WidgetCard module="health" title={editingRecipe ? text.editRecipe : text.newRecipe}>
        <form className="health-form" onSubmit={async (event) => {
          event.preventDefault();
          const body = { ...recipe, servings: Number(recipe.servings), ingredients: recipe.ingredients.map(({ foodId, quantity }) => ({ foodId, quantity: Number(quantity) })) };
          const result = await mutate(editingRecipe ? "patch" : "post", editingRecipe ? `/recipes/${editingRecipe.id}` : "/recipes", editingRecipe ? { ...body, version: editingRecipe.version } : body, !editingRecipe);
          if (result) { setRecipe(emptyRecipe()); setEditingRecipe(null); }
        }}>
          <TextField label={text.name} required value={recipe.name} onChange={(event) => setRecipe({ ...recipe, name: event.target.value })} />
          <TextField label={text.servings} type="number" min="1" step="1" required value={recipe.servings} onChange={(event) => setRecipe({ ...recipe, servings: event.target.value })} />
          <TextField label={text.preparation} value={recipe.preparation} onChange={(event) => setRecipe({ ...recipe, preparation: event.target.value })} />
          <TextField label={text.notes} value={recipe.notes} onChange={(event) => setRecipe({ ...recipe, notes: event.target.value })} />
          <Button type="submit" disabled={busy || !recipe.ingredients.length}>{text.save}</Button>
          {editingRecipe && <Button variant="secondary" onClick={() => { setEditingRecipe(null); setRecipe(emptyRecipe()); }}>{text.cancel}</Button>}
        </form>
        <SelectField label={text.food} value={selectedFood} options={foodChoices} onChange={(event) => setSelectedFood(event.target.value)} />
        <Button variant="secondary" disabled={!selectedFood} onClick={() => setRecipe({ ...recipe, ingredients: [...recipe.ingredients, { foodId: selectedFood, quantity: 100 }] })}>{text.add}</Button>
        <ul className="health-list">{recipe.ingredients.map((item, index) => <li key={`${item.foodId}-${index}`}><div><strong>{data.foods.items.find((candidate) => candidate.id === item.foodId)?.name ?? item.snapshot?.name ?? item.foodId}</strong><TextField type="number" min="0.0001" step="0.0001" label={`${text.quantity} (${item.snapshot?.unit ?? data.foods.items.find((candidate) => candidate.id === item.foodId)?.unit ?? ""})`} value={item.quantity} onChange={(event) => setRecipe({ ...recipe, ingredients: recipe.ingredients.map((entry, position) => position === index ? { ...entry, quantity: event.target.value } : entry) })} /></div><Button variant="ghost" onClick={() => setRecipe({ ...recipe, ingredients: recipe.ingredients.filter((_, position) => position !== index) })}>{text.remove}</Button></li>)}</ul>
      </WidgetCard>
      <WidgetCard module="health" title={text.recipes}><ul className="health-list">{data.recipes.items.map((item) => <li key={item.id}><div><strong>{item.name}</strong> · {item.servings} {text.servings}{totalsView(item.totals)}</div><div className="health-actions"><Button variant="secondary" onClick={() => { setEditingRecipe(item); setRecipe({ name: item.name, servings: item.servings, ingredients: item.ingredients, preparation: item.preparation, notes: item.notes }); }}>{text.edit}</Button><Button variant="secondary" disabled={busy} onClick={() => { const name = window.prompt(text.copyName); if (name?.trim()) mutate("post", `/recipes/${item.id}/duplicate`, { name }, true); }}>{text.duplicate}</Button></div></li>)}</ul>{pagination("recipes")}</WidgetCard>
    </>}
    {section === "diary" && <>
      <WidgetCard module="health" title={text.total} description={text.dailyHelp}>
        <TextField label={text.date} type="date" value={date} onChange={(event) => { setDate(event.target.value); if (!editingMeal) setMeal(emptyMeal(event.target.value)); }} />
        {totalsView(data.daily.totals, data.targets.nutrients)}
      </WidgetCard>
      <WidgetCard module="health" title={text.lifestyle}><ul className="health-list">
        {["waterLiters", "sleepHours", "steps", "workoutMinutes", "energy"].map((field) => {
          const value = data.shared.wellbeing[field];
          const goal = data.sharedTargets[field];
          return <li key={field}><div><strong>{text[field]}</strong>: {value ?? text.missing}
            {goal != null ? ` · ${text.target}: ${goal}${value != null && value >= goal ? ` · ${text.reached}` : ""}` : ""}</div></li>;
        })}
        <li><div><strong>{text.mood}</strong>: {data.shared.mood.length ? data.shared.mood.map((value) => text.moods[value] ?? value).join(", ") : text.missing}</div></li>
      </ul></WidgetCard>
      <WidgetCard module="health" title={editingMeal ? text.editMeal : text.newMeal}>
        <form className="health-form" onSubmit={async (event) => {
          event.preventDefault();
          if (meal.refreshNutrition && !window.confirm(text.refreshConfirm)) return;
          const body = { date: meal.date, time: meal.time || null, type: meal.type, notes: meal.notes,
            items: meal.items.map(({ entryId, kind, id, quantity }) => ({ ...(entryId ? { entryId } : {}), kind, id, quantity: Number(quantity) })),
            ...(meal.refreshNutrition ? { refreshNutrition: true } : {}) };
          const result = await mutate(editingMeal ? "patch" : "post", editingMeal ? `/meals/${editingMeal.id}` : "/meals", editingMeal ? { ...body, version: editingMeal.version } : body, !editingMeal);
          if (result) { setDate(result.date); setMeal(emptyMeal(result.date)); setEditingMeal(null); }
        }}>
          <TextField label={text.date} type="date" required value={meal.date} onChange={(event) => setMeal({ ...meal, date: event.target.value })} />
          <TextField label={text.time} type="time" value={meal.time ?? ""} onChange={(event) => setMeal({ ...meal, time: event.target.value })} />
          <SelectField label={text.mealType} value={meal.type} options={["breakfast", "lunch", "dinner", "snack", "other"].map((value) => ({ value, label: text[value] }))} onChange={(event) => setMeal({ ...meal, type: event.target.value })} />
          <TextField label={text.notes} value={meal.notes} onChange={(event) => setMeal({ ...meal, notes: event.target.value })} />
          {editingMeal && <label className="health-mood"><input type="checkbox" checked={meal.refreshNutrition} onChange={(event) => setMeal({ ...meal, refreshNutrition: event.target.checked })} /> {text.refresh}</label>}
          <div className="health-actions"><Button type="submit" disabled={busy || !meal.items.length}>{text.save}</Button>{editingMeal && <Button variant="secondary" onClick={() => { setEditingMeal(null); setMeal(emptyMeal(date)); }}>{text.cancel}</Button>}</div>
        </form>
        <SelectField label={text.choose} value={selectedItem} options={itemChoices} onChange={(event) => setSelectedItem(event.target.value)} />
        <Button variant="secondary" disabled={!selectedItem} onClick={() => { const [kind, id] = selectedItem.split(":"); setMeal({ ...meal, items: [...meal.items, { kind, id, quantity: 1 }] }); }}>{text.add}</Button>
        <ul className="health-list">{meal.items.map((item, index) => {
          const found = item.kind === "food" ? data.foods.items.find((candidate) => candidate.id === item.id) : data.recipes.items.find((candidate) => candidate.id === item.id);
          return <li key={item.entryId ?? `${item.id}-${index}`}><div><strong>{item.snapshot?.name ?? found?.name ?? item.id}</strong><TextField type="number" min="0.0001" step="0.0001" label={`${text.quantity} (${item.snapshot?.unit ?? (item.kind === "food" ? found?.unit : text.portion) ?? ""})`} value={item.quantity} onChange={(event) => setMeal({ ...meal, items: meal.items.map((entry, position) => position === index ? { ...entry, quantity: event.target.value } : entry) })} /></div><Button variant="ghost" onClick={() => setMeal({ ...meal, items: meal.items.filter((_, position) => position !== index) })}>{text.remove}</Button></li>;
        })}</ul>
      </WidgetCard>
      <WidgetCard module="health" title={text.history}><ul className="health-list">{data.meals.items.map((item) => <li key={item.id}><div><strong>{item.date}</strong> · {text[item.type]} · {item.time ?? ""}</div><div className="health-actions"><Button variant="secondary" onClick={() => { setEditingMeal(item); setMeal({ date: item.date, time: item.time ?? "", type: item.type, notes: item.notes, items: item.items, refreshNutrition: false }); }}>{text.edit}</Button><Button variant="secondary" disabled={busy} onClick={() => mutate("post", `/meals/${item.id}/duplicate`, { date }, true)}>{text.duplicate}</Button><Button variant="ghost" disabled={busy} onClick={() => { if (window.confirm(text.deleteConfirm)) mutate("delete", `/meals/${item.id}`, { version: item.version, confirm: "delete-meal" }); }}>{text.delete}</Button></div></li>)}</ul>{pagination("meals")}</WidgetCard>
    </>}
    {section === "targets" && <WidgetCard module="health" title={text.targets} description={text.targetHelp}><form className="health-form" onSubmit={async (event) => {
      event.preventDefault();
      const result = await mutate("patch", "/targets", { version: target.version, nutrients: nutrientsBody(target.nutrients) });
      if (result) setTarget(result);
    }}>{nutrientFieldsView(target.nutrients, (field, value) => setTarget({ ...target, nutrients: { ...target.nutrients, [field]: value } }))}<Button type="submit" disabled={busy}>{text.save}</Button></form></WidgetCard>}
    {section === "statistics" && <WidgetCard module="health" title={text.statistics}><div className="health-form"><TextField label={text.from} type="date" value={range.from} onChange={(event) => setRange({ ...range, from: event.target.value })} /><TextField label={text.to} type="date" value={range.to} onChange={(event) => setRange({ ...range, to: event.target.value })} /></div>{data.statistics.days.length ? data.statistics.days.map((item) => <div key={item.date}><strong>{item.date}</strong>{totalsView(item.totals)}</div>) : <p>{text.noItems}</p>}</WidgetCard>}
  </div>;
};

NutritionPage.propTypes = { tenantId: PropTypes.string.isRequired, timezone: PropTypes.string.isRequired };
