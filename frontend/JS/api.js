const API_BASE_URL = 'http://127.0.0.1:8000';
const AUTH_TOKEN_KEY = 'financeflow_auth_token';

function getAuthToken() {
  return localStorage.getItem(AUTH_TOKEN_KEY);
}

function setAuthToken(token) {
  localStorage.setItem(AUTH_TOKEN_KEY, token);
}

function clearAuthToken() {
  localStorage.removeItem(AUTH_TOKEN_KEY);
}

async function apiRequest(path, options = {}) {
  const headers = new Headers(options.headers || {});
  headers.set('Accept', 'application/json');

  if (options.body !== undefined) {
    headers.set('Content-Type', 'application/json');
  }

  const token = getAuthToken();
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    headers,
  });

  if (response.status === 204) {
    return null;
  }

  let payload = null;
  try {
    payload = await response.json();
  } catch (error) {
    payload = null;
  }

  if (!response.ok) {
    const detail = payload && payload.detail;
    const message = Array.isArray(detail)
      ? detail.map((item) => item.msg).join(' ')
      : (typeof detail === 'string' ? detail : 'La solicitud no pudo completarse');
    const error = new Error(message);
    error.status = response.status;
    throw error;
  }

  return payload;
}

async function registerUserApi(payload) {
  return apiRequest('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

async function loginUserApi(payload) {
  return apiRequest('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

async function getCurrentProfileApi() {
  return apiRequest('/api/auth/me');
}

async function getCategoriesApi(categoryType = '', includeInactive = false) {
  const query = new URLSearchParams();
  if (categoryType) query.set('category_type', categoryType);
  if (includeInactive) query.set('include_inactive', 'true');
  const suffix = query.toString() ? `?${query.toString()}` : '';
  return apiRequest(`/api/categories${suffix}`);
}

async function createCategoryApi(payload) {
  const category = await apiRequest('/api/categories', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  notifyCategoryChange();
  return category;
}

async function updateCategoryApi(categoryId, payload) {
  const category = await apiRequest(`/api/categories/${categoryId}`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
  notifyCategoryChange();
  return category;
}

async function deleteCategoryApi(categoryId) {
  const result = await apiRequest(`/api/categories/${categoryId}`, {
    method: 'DELETE',
  });
  notifyCategoryChange();
  return result;
}

function notifyCategoryChange() {
  window.dispatchEvent(new Event('financeflow:categories-changed'));
  if (typeof BroadcastChannel !== 'undefined') {
    const channel = new BroadcastChannel('financeflow-categories');
    channel.postMessage({ changedAt: Date.now() });
    channel.close();
  }
}

async function getBudgetsApi(params = {}) {
  const query = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') {
      query.set(key, String(value));
    }
  });
  const suffix = query.toString() ? `?${query.toString()}` : '';
  return apiRequest(`/api/budgets${suffix}`);
}

function createBudgetApi(payload) {
  return apiRequest('/api/budgets', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

function updateBudgetApi(budgetId, payload) {
  return apiRequest(`/api/budgets/${budgetId}`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

function deleteBudgetApi(budgetId) {
  return apiRequest(`/api/budgets/${budgetId}`, {
    method: 'DELETE',
  });
}

async function getTransactionsApi(params = {}) {
  const query = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') {
      query.set(key, String(value));
    }
  });
  const suffix = query.toString() ? `?${query.toString()}` : '';
  return apiRequest(`/api/transactions${suffix}`);
}

async function createTransactionApi(payload) {
  const transaction = await apiRequest('/api/transactions', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  notifyTransactionChange();
  return transaction;
}

async function updateTransactionApi(transactionId, payload) {
  const transaction = await apiRequest(`/api/transactions/${transactionId}`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
  notifyTransactionChange();
  return transaction;
}

async function deleteTransactionApi(transactionId) {
  const result = await apiRequest(`/api/transactions/${transactionId}`, {
    method: 'DELETE',
  });
  notifyTransactionChange();
  return result;
}

function notifyTransactionChange() {
  window.dispatchEvent(new Event('financeflow:transactions-changed'));
  if (typeof BroadcastChannel !== 'undefined') {
    const channel = new BroadcastChannel('financeflow-transactions');
    channel.postMessage({ changedAt: Date.now() });
    channel.close();
  }
}

async function getDashboardSummaryApi(params = {}) {
  const query = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') {
      query.set(key, String(value));
    }
  });
  const suffix = query.toString() ? `?${query.toString()}` : '';
  return apiRequest(`/api/dashboard/summary${suffix}`);
}

async function getGoalsApi() {
  return apiRequest('/api/goals');
}

async function createGoalApi(payload) {
  return apiRequest('/api/goals', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

async function updateGoalApi(goalId, payload) {
  return apiRequest(`/api/goals/${goalId}`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

async function deleteGoalApi(goalId) {
  return apiRequest(`/api/goals/${goalId}`, {
    method: 'DELETE',
  });
}

async function addGoalContributionApi(goalId, payload) {
  return apiRequest(`/api/goals/${goalId}/contributions`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

async function getDashboardChartsApi(params = {}) {
  const query = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') {
      query.set(key, String(value));
    }
  });
  const suffix = query.toString() ? `?${query.toString()}` : '';
  return apiRequest(`/api/dashboard/charts${suffix}`);
}
