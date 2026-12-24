const API_BASE = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '');
const STAFF_TOKEN_KEY = 'ariya_staff_token';

export function getStaffToken() {
  try {
    return localStorage.getItem(STAFF_TOKEN_KEY) || '';
  } catch {
    return '';
  }
}

export function setStaffToken(token) {
  try {
    if (token) {
      localStorage.setItem(STAFF_TOKEN_KEY, token);
    } else {
      localStorage.removeItem(STAFF_TOKEN_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

function buildUrl(path) {
  return `${API_BASE}${path}`;
}

async function request(path, options = {}) {
  const isFormData = options.body instanceof FormData;
  const headers = {
    ...(isFormData ? {} : { 'Content-Type': 'application/json' }),
    ...(options.headers || {}),
  };

  if (options.auth) {
    const token = getStaffToken();
    if (token) {
      headers.Authorization = `Token ${token}`;
    }
  }

  const response = await fetch(buildUrl(path), {
    ...options,
    headers,
  });

  const contentType = response.headers.get('content-type') || '';
  const data = contentType.includes('application/json') ? await response.json() : null;

  if (!response.ok) {
    const err = new Error(extractErrorMessage(data, response.status));
    err.status = response.status;
    err.data = data;
    throw err;
  }

  return data;
}

function extractErrorMessage(data, status) {
  if (!data) return `Ошибка запроса (${status})`;
  if (typeof data.detail === 'string') return data.detail;
  if (typeof data === 'object') {
    const firstKey = Object.keys(data)[0];
    if (firstKey) {
      const value = data[firstKey];
      if (Array.isArray(value) && value.length > 0) return String(value[0]);
      if (typeof value === 'string') return value;
    }
  }
  return `Ошибка запроса (${status})`;
}

export const api = {
  getCafes() {
    return request('/api/cafes/');
  },

  getMenu(cafeId) {
    const qs = cafeId ? `?cafe=${encodeURIComponent(cafeId)}` : '';
    return request(`/api/menu/${qs}`);
  },

  createOrder(payload) {
    return request('/api/orders/', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  getOrder(orderId) {
    return request(`/api/orders/${orderId}/`);
  },

  getVapidPublicKey() {
    return request('/api/push/vapid-public-key/');
  },

  subscribeOrderPush(orderId, subscription) {
    return request(`/api/orders/${orderId}/subscribe-push/`, {
      method: 'POST',
      body: JSON.stringify(subscription),
    });
  },

  callWaiter(payload) {
    return request('/api/waiter-call/', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  staffLogin(username, password) {
    return request('/api/staff/login/', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    });
  },

  staffLogout() {
    return request('/api/staff/logout/', {
      method: 'POST',
      auth: true,
    });
  },

  staffMe() {
    return request('/api/staff/me/', {
      auth: true,
    });
  },

  getStaffOrders({ cafe = 'all', status = 'all' } = {}) {
    const params = new URLSearchParams();
    if (cafe && cafe !== 'all') params.set('cafe', String(cafe));
    if (status && status !== 'all') params.set('status', status);
    const qs = params.toString();
    return request(`/api/staff/orders/${qs ? `?${qs}` : ''}`, { auth: true });
  },

  updateOrderStatus(orderId, status) {
    return request(`/api/staff/orders/${orderId}/status/`, {
      method: 'PATCH',
      auth: true,
      body: JSON.stringify({ status }),
    });
  },

  getStaffWaiterCalls({ cafe = 'all', includeResolved = false } = {}) {
    const params = new URLSearchParams();
    if (cafe && cafe !== 'all') params.set('cafe', String(cafe));
    if (includeResolved) params.set('include_resolved', 'true');
    const qs = params.toString();
    return request(`/api/staff/waiter-calls/${qs ? `?${qs}` : ''}`, { auth: true });
  },

  resolveWaiterCall(callId) {
    return request(`/api/staff/waiter-calls/${callId}/resolve/`, {
      method: 'PATCH',
      auth: true,
    });
  },

  // Superuser management endpoints
  getManageCategories() {
    return request('/api/manage/categories/', { auth: true });
  },

  createCategory(payload) {
    return request('/api/manage/categories/', {
      method: 'POST',
      auth: true,
      body: JSON.stringify(payload),
    });
  },

  updateCategory(categoryId, payload) {
    return request(`/api/manage/categories/${categoryId}/`, {
      method: 'PATCH',
      auth: true,
      body: JSON.stringify(payload),
    });
  },

  deleteCategory(categoryId) {
    return request(`/api/manage/categories/${categoryId}/`, {
      method: 'DELETE',
      auth: true,
    });
  },

  getManageItems(cafeId) {
    const qs = cafeId ? `?cafe=${encodeURIComponent(cafeId)}` : '';
    return request(`/api/manage/items/${qs}`, { auth: true });
  },

  createMenuItem(formData) {
    return request('/api/manage/items/', {
      method: 'POST',
      auth: true,
      body: formData,
    });
  },

  updateMenuItem(itemId, body) {
    const isForm = body instanceof FormData;
    return request(`/api/manage/items/${itemId}/`, {
      method: 'PATCH',
      auth: true,
      body: isForm ? body : JSON.stringify(body),
    });
  },

  deleteMenuItem(itemId) {
    return request(`/api/manage/items/${itemId}/`, {
      method: 'DELETE',
      auth: true,
    });
  },

  toggleStopList(cafeId, menuItemId, isStopped) {
    return request('/api/manage/stop-list/toggle/', {
      method: 'POST',
      auth: true,
      body: JSON.stringify({
        cafe_id: cafeId,
        menu_item_id: menuItemId,
        is_stopped: isStopped,
      }),
    });
  },

  getManageCafes() {
    return request('/api/manage/cafes/', { auth: true });
  },

  updateManageCafe(cafeId, payload) {
    return request(`/api/manage/cafes/${cafeId}/`, {
      method: 'PATCH',
      auth: true,
      body: JSON.stringify(payload),
    });
  },

  createOptionGroup(itemId, payload) {
    return request(`/api/manage/items/${itemId}/option-groups/`, {
      method: 'POST',
      auth: true,
      body: JSON.stringify(payload),
    });
  },

  updateOptionGroup(groupId, payload) {
    return request(`/api/manage/option-groups/${groupId}/`, {
      method: 'PATCH',
      auth: true,
      body: JSON.stringify(payload),
    });
  },

  deleteOptionGroup(groupId) {
    return request(`/api/manage/option-groups/${groupId}/`, {
      method: 'DELETE',
      auth: true,
    });
  },

  createOption(groupId, payload) {
    return request(`/api/manage/option-groups/${groupId}/options/`, {
      method: 'POST',
      auth: true,
      body: JSON.stringify(payload),
    });
  },

  updateOption(optionId, payload) {
    return request(`/api/manage/options/${optionId}/`, {
      method: 'PATCH',
      auth: true,
      body: JSON.stringify(payload),
    });
  },

  deleteOption(optionId) {
    return request(`/api/manage/options/${optionId}/`, {
      method: 'DELETE',
      auth: true,
    });
  },

  async exportMenuExcel(cafeId) {
    const token = getStaffToken();
    const qs = cafeId ? `?cafe=${encodeURIComponent(cafeId)}` : '';
    const response = await fetch(buildUrl(`/api/manage/menu/export/${qs}`), {
      headers: token ? { Authorization: `Token ${token}` } : {},
    });
    if (!response.ok) {
      throw new Error('Не удалось выгрузить Excel-файл');
    }
    const blob = await response.blob();
    const disposition = response.headers.get('content-disposition') || '';
    const match = disposition.match(/filename="([^"]+)"/);
    const filename = match ? match[1] : `ariya_menu_${cafeId || 'export'}.xlsx`;
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  },

  importMenuExcel(cafeId, file) {
    const fd = new FormData();
    if (cafeId) fd.append('cafe', String(cafeId));
    fd.append('file', file);
    return request('/api/manage/menu/import/', {
      method: 'POST',
      auth: true,
      body: fd,
    });
  },
};

export function resolveMediaUrl(url) {
  if (!url) return '';
  if (url.startsWith('http://') || url.startsWith('https://')) {
    // Если бэкенд вернул localhost:8000/media/..., а мы открыли через Vite proxy с телефона — делаем путь относительным
    try {
      const parsed = new URL(url);
      if (parsed.pathname.startsWith('/media/')) {
        return `${API_BASE}${parsed.pathname}`;
      }
    } catch {
      return url;
    }
    return url;
  }
  return `${API_BASE}${url}`;
}
