// public/js/api.js

const API_BASE_URL = '' // 'http://localhost:3000';

// simple wrapper for fetch
async function apiRequest(path, options = {}) {
  const token = localStorage.getItem('ims_token');

  const headers = {
    'Content-Type': 'application/json',
    ...(options.headers || {})
  };

  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const res = await fetch(API_BASE_URL + path, {
    ...options,
    headers
  });

  const data = await res.json().catch(() => ({}));

  if (!res.ok) {
    throw new Error(data.message || 'Request failed');
  }
  return data;
}
