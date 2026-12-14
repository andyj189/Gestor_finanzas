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

  let response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      ...options,
      headers,
    });
  } catch (error) {
    const networkError = new Error(
      'No se pudo conectar con el servidor. Verifica que el backend esté activo.',
    );
    networkError.status = 0;
    throw networkError;
  }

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

async function updateCurrentProfileApi(payload) {
  return apiRequest('/api/auth/me', {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

async function changePasswordApi(payload) {
  return apiRequest('/api/auth/password', {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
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
  const budget = apiRequest('/api/budgets', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return budget.then((result) => {
    notifyFinanceChange('financeflow:budgets-changed');
    return result;
  });
}

function updateBudgetApi(budgetId, payload) {
  const budget = apiRequest(`/api/budgets/${budgetId}`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
  return budget.then((result) => {
    notifyFinanceChange('financeflow:budgets-changed');
    return result;
  });
}

function deleteBudgetApi(budgetId) {
  const result = apiRequest(`/api/budgets/${budgetId}`, {
    method: 'DELETE',
  });
  return result.then((value) => {
    notifyFinanceChange('financeflow:budgets-changed');
    return value;
  });
}

function notifyFinanceChange(eventName) {
  window.dispatchEvent(new Event(eventName));
  if (typeof BroadcastChannel !== 'undefined') {
    const channelName = eventName.replace('financeflow:', 'financeflow-');
    const channel = new BroadcastChannel(channelName);
    channel.postMessage({ changedAt: Date.now() });
    channel.close();
  }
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
  notifyFinanceChange('financeflow:transactions-changed');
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

async function downloadReportApi(format, params = {}) {
  const paths = {
    excel: '/api/dashboard/reports/excel',
    pdf: '/api/dashboard/reports/pdf',
  };
  const path = paths[format];
  if (!path) {
    throw new Error('Formato de reporte no válido.');
  }

  const query = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') {
      query.set(key, String(value));
    }
  });
  const suffix = query.toString() ? `?${query.toString()}` : '';
  const headers = new Headers();
  const token = getAuthToken();
  if (token) headers.set('Authorization', `Bearer ${token}`);

  let response;
  try {
    response = await fetch(`${API_BASE_URL}${path}${suffix}`, { headers });
  } catch (error) {
    const networkError = new Error(
      'No se pudo conectar con el servidor. Verifica que el backend esté activo.',
    );
    networkError.status = 0;
    throw networkError;
  }

  if (!response.ok) {
    let payload = null;
    try {
      payload = await response.json();
    } catch (error) {
      payload = null;
    }
    const message = typeof payload?.detail === 'string'
      ? payload.detail
      : 'No se pudo descargar el reporte.';
    const downloadError = new Error(message);
    downloadError.status = response.status;
    throw downloadError;
  }

  const blob = await response.blob();
  const disposition = response.headers.get('Content-Disposition') || '';
  const extension = format === 'excel' ? 'xlsx' : 'pdf';
  const periodSuffix = params.date_from && params.date_to
    ? `_${params.date_from}_${params.date_to}`
    : '';
  const filename = disposition.match(/filename="([^"]+)"/)?.[1]
    || `financeflow_reporte${periodSuffix}.${extension}`;
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
  return filename;
}

async function getGoalsApi() {
  return apiRequest('/api/goals');
}

async function createGoalApi(payload) {
  const goal = await apiRequest('/api/goals', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  notifyFinanceChange('financeflow:goals-changed');
  return goal;
}

async function updateGoalApi(goalId, payload) {
  const goal = await apiRequest(`/api/goals/${goalId}`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
  notifyFinanceChange('financeflow:goals-changed');
  return goal;
}

async function deleteGoalApi(goalId) {
  const result = await apiRequest(`/api/goals/${goalId}`, {
    method: 'DELETE',
  });
  notifyFinanceChange('financeflow:goals-changed');
  return result;
}

async function addGoalContributionApi(goalId, payload) {
  const result = await apiRequest(`/api/goals/${goalId}/contributions`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  notifyFinanceChange('financeflow:goals-changed');
  return result;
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
