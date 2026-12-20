import { brand } from '../theme';

/** item_attributeid values. */
export const FOOD_TYPES = [
  { value: '1', label: 'Veg', color: brand.ok },
  { value: '2', label: 'Non-veg', color: brand.maroon },
  { value: '3', label: 'Egg', color: '#d99a00' },
];

export const foodType = (id) => FOOD_TYPES.find((f) => f.value === String(id)) || FOOD_TYPES[0];

/** Select value for "create a new category" in the item form. */
export const NEW_CATEGORY = '__new__';

export function rupees(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return '–';
  return `₹${n.toLocaleString('en-IN', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 })}`;
}

export const isOn = (flag) => String(flag) === '1';

/** "₹180", or "₹90 – ₹150" for an item with sizes. */
export function priceText(data) {
  const sizes = (data.variation || []).filter((v) => isOn(v.active));
  if (!sizes.length) return rupees(data.price);
  const prices = sizes.map((v) => Number(v.price));
  const low = Math.min(...prices);
  const high = Math.max(...prices);
  return low === high ? rupees(low) : `${rupees(low)} – ${rupees(high)}`;
}

export function taxText(taxes) {
  const total = (taxes || []).reduce((sum, t) => sum + (Number(t.tax) || 0), 0);
  return total ? `${Number(total.toFixed(2))}% tax` : 'No tax';
}

export const splitIds = (value) =>
  String(value || '')
    .split(',')
    .map((v) => v.trim())
    .filter(Boolean);

/** The store's listing of a definition: { store_id, store_code, item_id, availability }. */
export const listingIn = (definition, storeId) => definition.stores.find((s) => s.store_id === storeId);

/** Form values for an existing item document. */
export function formValuesFromItem(data) {
  const sizes = data.variation || [];
  return {
    itemname: data.itemname || '',
    itemdescription: data.itemdescription || '',
    category: data.item_categoryid || undefined,
    newCategoryName: '',
    item_attributeid: String(data.item_attributeid || '1'),
    hasSizes: sizes.length > 0,
    price: sizes.length ? undefined : Number(data.price),
    variation_groupname: data.variation_groupname || 'Size',
    sizes: sizes.map((v) => ({ id: v.id, name: v.name, price: Number(v.price), active: isOn(v.active) })),
    taxIds: splitIds(data.item_tax),
    addonGroupIds: (data.addon || []).map((ref) => String(ref.addon_group_id)),
    itemrank: Number(data.itemrank) || 1,
  };
}

/**
 * The item fields the form manages, as the API takes them. Fields the form doesn't show (Petpooja
 * extras, a size's other settings, an add-on's selection limits) are kept from `original`.
 * `addonDefaults` gives selection limits for newly attached groups, by group id.
 */
export function itemDataFromForm(values, original = {}, addonDefaults = {}) {
  const data = {
    itemname: values.itemname.trim(),
    itemdescription: (values.itemdescription || '').trim(),
    item_attributeid: values.item_attributeid,
    item_tax: (values.taxIds || []).join(','),
    itemrank: String(values.itemrank ?? 1),
  };
  if (values.category === NEW_CATEGORY) {
    data.category = { categoryname: values.newCategoryName.trim() };
  } else {
    data.item_categoryid = values.category;
  }

  if (values.hasSizes) {
    const groupname = (values.variation_groupname || 'Size').trim();
    const before = Object.fromEntries((original.variation || []).map((v) => [String(v.id), v]));
    data.variation_groupname = groupname;
    data.variation = (values.sizes || []).map((size, index) => ({
      ...(size.id ? before[String(size.id)] : {}),
      ...(size.id ? { id: size.id } : {}),
      name: size.name.trim(),
      price: String(size.price),
      active: size.active ? '1' : '0',
      groupname,
      variationrank: String(index + 1),
    }));
  } else {
    data.variation = [];
    data.price = String(values.price);
  }

  const refs = Object.fromEntries((original.addon || []).map((ref) => [String(ref.addon_group_id), ref]));
  data.addon = (values.addonGroupIds || []).map(
    (gid) =>
      refs[gid] || {
        addon_group_id: gid,
        addon_item_selection_min: addonDefaults[gid]?.min ?? '0',
        addon_item_selection_max: addonDefaults[gid]?.max ?? '1',
      }
  );
  return data;
}

/** Selection limits each add-on group already uses on other items, so a new attachment matches them. */
export function addonDefaultsFrom(definitions) {
  const out = {};
  definitions.forEach((d) =>
    (d.data.addon || []).forEach((ref) => {
      const gid = String(ref.addon_group_id);
      if (!out[gid]) out[gid] = { min: ref.addon_item_selection_min, max: ref.addon_item_selection_max };
    })
  );
  return out;
}

const FIELD_FOR_KEY = {
  itemname: 'itemname',
  itemdescription: 'itemdescription',
  price: 'price',
  item_categoryid: 'category',
  item_attributeid: 'item_attributeid',
  item_tax: 'taxIds',
  taxes: 'taxIds',
  addon: 'addonGroupIds',
  addongroups: 'addonGroupIds',
  itemrank: 'itemrank',
  variation_groupname: 'variation_groupname',
};

/**
 * Turns a 422 from the menu API into form field errors. Returns the messages it couldn't place on
 * a field (show those as a toast).
 */
export function applyItemErrors(form, error) {
  const detail = error?.response?.data?.detail;
  if (error?.response?.status !== 422 || !Array.isArray(detail)) return null;
  const byField = new Map();
  const leftover = [];
  detail.forEach((e) => {
    const loc = (Array.isArray(e.loc) ? e.loc : []).filter((p) => p !== 'body' && p !== 'data' && p !== 'overrides');
    const [key, index, sub] = loc;
    let name = FIELD_FOR_KEY[key];
    if (key === 'category') name = loc[1] === 'categoryname' ? 'newCategoryName' : 'category';
    if (key === 'variation') {
      name = typeof index === 'number' && (sub === 'name' || sub === 'price') ? ['sizes', index, sub] : 'hasSizes';
    }
    if (!name) {
      leftover.push(e.msg);
      return;
    }
    const k = JSON.stringify(name);
    byField.set(k, { name, errors: [...(byField.get(k)?.errors || []), capitalise(e.msg)] });
  });
  form.setFields([...byField.values()]);
  return leftover;
}

const capitalise = (text) => (text ? text.charAt(0).toUpperCase() + text.slice(1) : text);

/** The message of a menu API error: conflicts send { message, ... } as detail. */
export function menuErrorText(error, fallback = 'Something went wrong. Please try again.') {
  const detail = error?.response?.data?.detail;
  if (typeof detail === 'string') return detail;
  if (detail && typeof detail === 'object' && !Array.isArray(detail) && detail.message) return detail.message;
  if (Array.isArray(detail)) return detail.map((e) => e.msg).join(' ');
  return error?.message || fallback;
}
