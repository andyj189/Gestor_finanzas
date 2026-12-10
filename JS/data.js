const FINANZAS_DB_KEY = 'finanzas_db_v1';
const ACTIVE_USER_KEY = 'finanzas_active_user';

const EMPTY_DB = {
  users: [],
  categories: [],
  incomes: [],
  expenses: [],
  goals: []
};

function getDatabase() {
  const raw = localStorage.getItem(FINANZAS_DB_KEY);

  if (!raw) {
    localStorage.setItem(FINANZAS_DB_KEY, JSON.stringify(EMPTY_DB));
    return structuredClone(EMPTY_DB);
  }

  try {
    const db = JSON.parse(raw);
    return {
      ...EMPTY_DB,
      ...db,
      users: Array.isArray(db.users) ? db.users : [],
      categories: Array.isArray(db.categories) ? db.categories : [],
      incomes: Array.isArray(db.incomes) ? db.incomes : [],
      expenses: Array.isArray(db.expenses) ? db.expenses : [],
      goals: Array.isArray(db.goals) ? db.goals : []
    };
  } catch (error) {
    localStorage.setItem(FINANZAS_DB_KEY, JSON.stringify(EMPTY_DB));
    return structuredClone(EMPTY_DB);
  }
}

function saveDatabase(db) {
  localStorage.setItem(FINANZAS_DB_KEY, JSON.stringify(db));
}

function getCurrentUser() {
  const raw = localStorage.getItem(ACTIVE_USER_KEY);
  return raw ? JSON.parse(raw) : null;
}

function setCurrentUser(user) {
  localStorage.setItem(ACTIVE_USER_KEY, JSON.stringify(user));
}

function clearCurrentUser() {
  localStorage.removeItem(ACTIVE_USER_KEY);
}

function createUserRecord({ name, email, username, password }) {
  return {
    id: Date.now(),
    name: name.trim(),
    email: email.trim().toLowerCase(),
    username: username.trim(),
    password,
    createdAt: new Date().toISOString()
  };
}

function addUser(userData) {
  const db = getDatabase();
  const exists = db.users.some(
    (user) => user.email === userData.email.toLowerCase() || user.username.toLowerCase() === userData.username.toLowerCase()
  );

  if (exists) {
    return null;
  }

  const newUser = createUserRecord(userData);
  db.users.push(newUser);
  saveDatabase(db);
  return newUser;
}

function getUserByIdentifier(identifier) {
  const db = getDatabase();
  const value = identifier.trim();

  return db.users.find(
    (user) =>
      user.email === value.toLowerCase() ||
      user.username.toLowerCase() === value.toLowerCase()
  );
}

function loginUser(identifier, password) {
  const user = getUserByIdentifier(identifier);

  if (!user || user.password !== password) {
    return null;
  }

  setCurrentUser({
    id: user.id,
    name: user.name,
    username: user.username,
    email: user.email
  });

  return user;
}

function getCategoriesByUser(userId) {
  const db = getDatabase();
  return db.categories.filter((category) => category.userId === userId);
}

function addCategory(categoryData) {
  const db = getDatabase();
  const newCategory = {
    id: Date.now(),
    userId: categoryData.userId,
    name: categoryData.name.trim(),
    type: categoryData.type,
    presupuesto: Number(categoryData.presupuesto || 0),
    createdAt: new Date().toISOString()
  };

  db.categories.push(newCategory);
  saveDatabase(db);
  return newCategory;
}

function getIncomesByUser(userId) {
  const db = getDatabase();
  return db.incomes.filter((income) => income.userId === userId);
}

function addIncome(incomeData) {
  const db = getDatabase();
  const newIncome = {
    id: Date.now(),
    userId: incomeData.userId,
    categoryId: incomeData.categoryId,
    description: incomeData.description.trim(),
    amount: Number(incomeData.amount || 0),
    date: incomeData.date || new Date().toISOString().slice(0, 10)
  };

  db.incomes.push(newIncome);
  saveDatabase(db);
  return newIncome;
}

function getExpensesByUser(userId) {
  const db = getDatabase();
  return db.expenses.filter((expense) => expense.userId === userId);
}

function getCategoryBudgetStatus(userId, categoryId) {
  const category = getCategoriesByUser(userId).find((item) => item.id === categoryId);

  if (!category) {
    return {
      categoryId,
      categoryName: 'Sin categoría',
      presupuesto: 0,
      gastado: 0,
      restante: 0,
      porcentajeUsado: 0
    };
  }

  const gastado = getExpensesByUser(userId)
    .filter((expense) => expense.categoryId === categoryId)
    .reduce((sum, expense) => sum + Number(expense.amount || 0), 0);

  const presupuesto = Number(category.presupuesto || 0);
  const restante = presupuesto - gastado;

  return {
    categoryId,
    categoryName: category.name,
    presupuesto,
    gastado,
    restante,
    porcentajeUsado: presupuesto > 0 ? Math.min((gastado / presupuesto) * 100, 100) : 0
  };
}

function addExpense(expenseData) {
  const db = getDatabase();
  const newExpense = {
    id: Date.now(),
    userId: expenseData.userId,
    categoryId: expenseData.categoryId,
    description: expenseData.description.trim(),
    amount: Number(expenseData.amount || 0),
    date: expenseData.date || new Date().toISOString().slice(0, 10)
  };

  db.expenses.push(newExpense);
  saveDatabase(db);
  return newExpense;
}

function getGoalsByUser(userId) {
  const db = getDatabase();
  return db.goals.filter((goal) => goal.userId === userId);
}

function addGoal(goalData) {
  const db = getDatabase();
  const newGoal = {
    id: Date.now(),
    userId: goalData.userId,
    name: goalData.name.trim(),
    targetAmount: Number(goalData.targetAmount || 0),
    savedAmount: Number(goalData.savedAmount || 0),
    deadline: goalData.deadline || '',
    createdAt: new Date().toISOString()
  };

  db.goals.push(newGoal);
  saveDatabase(db);
  return newGoal;
}

function getDashboardSummary(userId) {
  const db = getDatabase();
  const currentMonth = new Date().toISOString().slice(0, 7);

  const incomes = db.incomes.filter(
    (income) => income.userId === userId && (income.date || '').slice(0, 7) === currentMonth
  );
  const expenses = db.expenses.filter(
    (expense) => expense.userId === userId && (expense.date || '').slice(0, 7) === currentMonth
  );
  const goals = db.goals.filter((goal) => goal.userId === userId);

  const totalIngresos = incomes.reduce((sum, item) => sum + Number(item.amount || 0), 0);
  const totalGastos = expenses.reduce((sum, item) => sum + Number(item.amount || 0), 0);
  const totalAhorrado = goals.reduce((sum, item) => sum + Number(item.savedAmount || 0), 0);

  return {
    ingresos: totalIngresos,
    gastos: totalGastos,
    ahorro: totalAhorrado,
    saldoActual: totalIngresos - totalGastos,
    patrimonioTotal: totalIngresos - totalGastos + totalAhorrado,
    metasActivas: goals.length,
    categorias: getCategoriesByUser(userId).length
  };
}

function formatMoney(value) {
  return new Intl.NumberFormat('es-PE', {
    style: 'currency',
    currency: 'PEN',
    minimumFractionDigits: 2
  }).format(Number(value || 0));
}

function ensureUserSeedData(userId) {
  const db = getDatabase();
  const categories = db.categories.filter((category) => category.userId === userId);

  if (categories.length === 0) {
    db.categories.push(
      { id: Date.now() + 1, userId, name: 'Salario', type: 'INGRESO', presupuesto: 2000, createdAt: new Date().toISOString() },
      { id: Date.now() + 2, userId, name: 'Comida', type: 'GASTO', presupuesto: 600, createdAt: new Date().toISOString() },
      { id: Date.now() + 3, userId, name: 'Transporte', type: 'GASTO', presupuesto: 350, createdAt: new Date().toISOString() }
    );
  }

  if (db.incomes.filter((income) => income.userId === userId).length === 0) {
    db.incomes.push(
      { id: Date.now() + 4, userId, categoryId: db.categories.find((category) => category.userId === userId && category.name === 'Salario')?.id || 1, description: 'Sueldo del mes', amount: 3200, date: new Date().toISOString().slice(0, 10) }
    );
  }

  if (db.expenses.filter((expense) => expense.userId === userId).length === 0) {
    db.expenses.push(
      { id: Date.now() + 5, userId, categoryId: db.categories.find((category) => category.userId === userId && category.name === 'Comida')?.id || 2, description: 'Supermercado', amount: 420, date: new Date().toISOString().slice(0, 10) },
      { id: Date.now() + 6, userId, categoryId: db.categories.find((category) => category.userId === userId && category.name === 'Transporte')?.id || 3, description: 'Pasaje', amount: 180, date: new Date().toISOString().slice(0, 10) }
    );
  }

  if (db.goals.filter((goal) => goal.userId === userId).length === 0) {
    db.goals.push(
      { id: Date.now() + 7, userId, name: 'Vacaciones', targetAmount: 2500, savedAmount: 1200, deadline: new Date(Date.now() + 1000 * 60 * 60 * 24 * 30).toISOString().slice(0, 10) }
    );
  }

  saveDatabase(db);
}
