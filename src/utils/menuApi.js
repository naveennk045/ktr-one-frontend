import api from '../api';

/**
 * The in-house menu API (kiosk-server /admin/menu, admin only). `store` is a store code (KTR-BANDRA)
 * or numeric id. Item `data` is the Petpooja item node; see kiosk-server docs/temp-menu-management.md.
 */
const BASE = '/admin/menu';
const seg = (value) => encodeURIComponent(String(value));
const body = (request) => request.then((response) => response.data);

export const menuApi = {
  /** Item definitions listed in a store, each with `stores: [{ store_id, store_code, item_id, availability }]`. */
  listItems: (store) => body(api.get(`${BASE}/items`, { params: { store } })),
  createItem: (data, stores) => body(api.post(`${BASE}/items`, { data, stores })),
  /** Merges top-level keys; applies to every store listing the item. 409 when `version` is stale. */
  updateItem: (definitionId, version, data) => body(api.patch(`${BASE}/items/${seg(definitionId)}`, { version, data })),
  /** "Only this store": the chosen stores get their own copy with `overrides`, keeping their item ids. */
  splitItem: (definitionId, stores, overrides) =>
    body(api.post(`${BASE}/items/${seg(definitionId)}/split`, { stores, overrides })),
  deleteItem: (definitionId) => body(api.delete(`${BASE}/items/${seg(definitionId)}`)),

  setAvailability: (store, itemId, availability) =>
    body(api.patch(`${BASE}/stores/${seg(store)}/items/${seg(itemId)}`, { availability })),
  setAvailabilityBulk: (store, itemIds, availability) =>
    body(api.post(`${BASE}/stores/${seg(store)}/items/availability`, { item_ids: itemIds, availability })),
  removeFromStore: (store, itemId) => body(api.delete(`${BASE}/stores/${seg(store)}/items/${seg(itemId)}`)),

  getMenuSource: (store) => body(api.get(`${BASE}/stores/${seg(store)}/menu-source`)),
  setMenuSource: (store, menuSource) =>
    body(api.put(`${BASE}/stores/${seg(store)}/menu-source`, { menu_source: menuSource })),

  categories: () => body(api.get(`${BASE}/categories`)),
  updateCategory: (categoryId, changes) => body(api.patch(`${BASE}/categories/${seg(categoryId)}`, changes)),
  taxes: () => body(api.get(`${BASE}/taxes`)),
  addonGroups: () => body(api.get(`${BASE}/addon-groups`)),
};

export const MENU_SOURCE_TEMP = 'temp';
export const MENU_SOURCE_PETPOOJA = 'petpooja';
