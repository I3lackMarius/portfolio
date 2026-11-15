export const FINANCE_DEFAULT_CATEGORIES = Object.freeze([
  Object.freeze({
    id: 'system:salary',
    name: 'Salary',
    nameIt: 'Stipendio',
    kind: 'income',
  }),
  Object.freeze({
    id: 'system:other-income',
    name: 'Other income',
    nameIt: 'Altre entrate',
    kind: 'income',
  }),
  Object.freeze({
    id: 'system:food',
    name: 'Food',
    nameIt: 'Alimentari',
    kind: 'expense',
  }),
  Object.freeze({
    id: 'system:housing',
    name: 'Housing',
    nameIt: 'Casa',
    kind: 'expense',
  }),
  Object.freeze({
    id: 'system:transport',
    name: 'Transport',
    nameIt: 'Trasporti',
    kind: 'expense',
  }),
  Object.freeze({
    id: 'system:health',
    name: 'Health',
    nameIt: 'Salute',
    kind: 'expense',
  }),
  Object.freeze({
    id: 'system:leisure',
    name: 'Leisure',
    nameIt: 'Tempo libero',
    kind: 'expense',
  }),
  Object.freeze({
    id: 'system:fees',
    name: 'Fees',
    nameIt: 'Commissioni',
    kind: 'expense',
  }),
  Object.freeze({
    id: 'system:other-expense',
    name: 'Other expense',
    nameIt: 'Altre uscite',
    kind: 'expense',
  }),
]);

export const getDefaultFinanceCategory = (categoryId) =>
  FINANCE_DEFAULT_CATEGORIES.find(({ id }) => id === categoryId) ?? null;
