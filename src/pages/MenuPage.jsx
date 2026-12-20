import React, { useCallback, useEffect, useMemo, useState } from 'react';
import PropTypes from 'prop-types';
import { App as AntApp, Button, Empty, Input, Segmented, Skeleton, Switch, Tag, Tooltip } from 'antd';
import { EditOutlined, OrderedListOutlined, PlusOutlined, ReloadOutlined, ShopOutlined } from '@ant-design/icons';
import api from '../api';
import { useStoreView } from '../context/StoreViewContext';
import { menuApi } from '../utils/menuApi';
import { addonDefaultsFrom, isOn, listingIn, menuErrorText, priceText, splitIds } from '../utils/menuItem';
import MenuSourceCard from '../components/menu/MenuSourceCard';
import ItemDrawer from '../components/menu/ItemDrawer';
import CategoriesDrawer from '../components/menu/CategoriesDrawer';
import VegMark from '../components/menu/VegMark';
import './MenuPage.css';

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** The tax set most items use, as the default for a new item. */
function commonTaxIds(definitions) {
  const counts = new Map();
  definitions.forEach((d) => counts.set(d.data.item_tax || '', (counts.get(d.data.item_tax || '') || 0) + 1));
  const [best] = [...counts.entries()].sort((a, b) => b[1] - a[1])[0] || [''];
  return splitIds(best);
}

/**
 * Sharing worth pointing out: most items are in every store, so only the exceptions get a tag.
 * Returns null (in every store), [] (this store only) or the names of the other stores that have it.
 */
function sharingNote(definition, store, stores, storeName) {
  const others = definition.stores.filter((s) => s.store_id !== store.store_id);
  if (others.length === 0) return stores.length > 1 ? [] : null;
  return others.length >= stores.length - 1 ? null : others.map(storeName);
}

const ItemRow = ({ row, busy, sharing, onToggle, onEdit }) => {
  const { data } = row.definition;
  const sizes = (data.variation || []).filter((v) => isOn(v.active)).length;
  return (
    <div
      className={`mn-row${row.on ? '' : ' is-off'}`}
      role="button"
      tabIndex={0}
      onClick={onEdit}
      onKeyDown={(e) => {
        if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) {
          e.preventDefault();
          onEdit();
        }
      }}
    >
      <VegMark attribute={data.item_attributeid} />
      <div className="mn-row-main">
        <span className="mn-row-name">{data.itemname}</span>
        <span className="mn-row-meta">
          {sizes > 0 && <Tag>{plural(sizes, 'size')}</Tag>}
          {(data.addon || []).length > 0 && <Tag>Add-ons</Tag>}
          {sharing && sharing.length === 0 && <Tag className="mn-tag-shared">This store only</Tag>}
          {sharing && sharing.length > 0 && (
            <Tooltip title="Edits apply to these stores too, unless you choose this store only.">
              <Tag className="mn-tag-shared">Also in {sharing.join(', ')}</Tag>
            </Tooltip>
          )}
          {!isOn(data.active ?? '1') && <Tag color="red">Hidden in every store</Tag>}
        </span>
      </div>
      <span className="mn-row-price ktr-num">{priceText(data)}</span>
      <Tooltip title={row.on ? 'On the kiosk: tap to turn off' : 'Off the kiosk: tap to turn on'}>
        <Switch
          checked={row.on}
          loading={busy}
          aria-label={`${data.itemname} on the kiosk`}
          onClick={(checked, e) => {
            e.stopPropagation();
            onToggle(checked);
          }}
        />
      </Tooltip>
      <EditOutlined className="mn-row-edit" aria-hidden="true" />
    </div>
  );
};

ItemRow.propTypes = {
  row: PropTypes.object.isRequired,
  busy: PropTypes.bool,
  sharing: PropTypes.arrayOf(PropTypes.string),
  onToggle: PropTypes.func.isRequired,
  onEdit: PropTypes.func.isRequired,
};

const MenuPageContent = () => {
  const { message } = AntApp.useApp();
  const { isMultiStore, singleStoreCode } = useStoreView();
  const storeRef = String(singleStoreCode || import.meta.env.VITE_DEFAULT_STORE_ID || '').trim();

  const [stores, setStores] = useState([]);
  const [storesLoaded, setStoresLoaded] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [definitions, setDefinitions] = useState([]);
  const [categories, setCategories] = useState([]);
  const [taxes, setTaxes] = useState([]);
  const [addonGroups, setAddonGroups] = useState([]);
  const [menuSource, setMenuSource] = useState(null);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('all');
  const [busy, setBusy] = useState(() => new Set());
  const [drawer, setDrawer] = useState(null); // { mode: 'create' } or { mode: 'edit', definition }
  const [categoriesOpen, setCategoriesOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    api
      .get('/admin/stores', { params: { active_only: true } })
      .then((res) => !cancelled && setStores(Array.isArray(res.data) ? res.data : []))
      .catch(() => !cancelled && setStores([]))
      .finally(() => !cancelled && setStoresLoaded(true));
    return () => {
      cancelled = true;
    };
  }, []);

  const store = useMemo(() => {
    const ref = storeRef.toLowerCase();
    return stores.find((s) => s.store_code.toLowerCase() === ref || String(s.store_id) === ref) || null;
  }, [stores, storeRef]);

  const load = useCallback(
    async ({ quiet = false } = {}) => {
      if (!store) return;
      if (!quiet) setLoading(true);
      try {
        const [defs, cats, txs, groups, source] = await Promise.all([
          menuApi.listItems(store.store_code),
          menuApi.categories(),
          menuApi.taxes(),
          menuApi.addonGroups(),
          menuApi.getMenuSource(store.store_code),
        ]);
        setDefinitions(defs);
        setCategories(cats);
        setTaxes(txs);
        setAddonGroups(groups);
        setMenuSource(source.menu_source);
        setLoadError(null);
      } catch (error) {
        setLoadError(menuErrorText(error, 'Could not load the menu.'));
      } finally {
        setLoading(false);
      }
    },
    [store]
  );

  useEffect(() => {
    if (!isMultiStore && store) load();
  }, [isMultiStore, store, load]);

  const storeName = useCallback(
    (listing) => stores.find((s) => s.store_id === listing.store_id)?.store_name || listing.store_code,
    [stores]
  );

  const rows = useMemo(() => {
    if (!store) return [];
    return definitions
      .map((definition) => {
        const listing = listingIn(definition, store.store_id);
        return listing ? { definition, listing, on: listing.availability === 1 } : null;
      })
      .filter(Boolean);
  }, [definitions, store]);

  const onCount = rows.filter((r) => r.on).length;
  const liveCount = rows.filter((r) => r.on && isOn(r.definition.data.active ?? '1')).length;

  const categoryName = useCallback(
    (id, fallback) => categories.find((c) => String(c.categoryid) === id)?.categoryname || fallback || 'Uncategorised',
    [categories]
  );

  const groups = useMemo(() => {
    const needle = search.trim().toLowerCase();
    const order = new Map(categories.map((c, i) => [String(c.categoryid), i]));
    const byCategory = new Map();
    rows.forEach((row) => {
      const id = String(row.definition.data.item_categoryid);
      if (!byCategory.has(id)) {
        byCategory.set(id, {
          id,
          name: categoryName(id, row.definition.data.category?.categoryname),
          all: [],
          shown: [],
        });
      }
      const group = byCategory.get(id);
      group.all.push(row);
      const statusOk = status === 'all' || (status === 'on') === row.on;
      const searchOk = !needle || row.definition.data.itemname.toLowerCase().includes(needle);
      if (statusOk && searchOk) group.shown.push(row);
    });
    return [...byCategory.values()]
      .filter((g) => g.shown.length > 0)
      .sort((a, b) => (order.get(a.id) ?? 1e9) - (order.get(b.id) ?? 1e9));
  }, [rows, categories, categoryName, search, status]);

  const markBusy = (ids, on) =>
    setBusy((prev) => {
      const next = new Set(prev);
      ids.forEach((id) => (on ? next.add(id) : next.delete(id)));
      return next;
    });

  /** Sets availability locally for listings in this store, by item id. */
  const applyAvailability = (itemIds, availability) => {
    const ids = new Set(itemIds);
    setDefinitions((prev) =>
      prev.map((d) => {
        const listing = listingIn(d, store.store_id);
        if (!listing || !ids.has(listing.item_id)) return d;
        return {
          ...d,
          stores: d.stores.map((s) => (s.store_id === store.store_id ? { ...s, availability } : s)),
        };
      })
    );
  };

  const toggleItem = async (row, on) => {
    const id = row.listing.item_id;
    markBusy([id], true);
    applyAvailability([id], on ? 1 : 0);
    try {
      await menuApi.setAvailability(store.store_code, id, on ? 1 : 0);
      message.success(`${row.definition.data.itemname} turned ${on ? 'on' : 'off'}`);
    } catch (error) {
      applyAvailability([id], row.listing.availability);
      message.error(menuErrorText(error));
    } finally {
      markBusy([id], false);
    }
  };

  const toggleCategory = async (group, on) => {
    const target = group.all.filter((r) => r.on !== on);
    if (!target.length) return;
    const ids = target.map((r) => r.listing.item_id);
    markBusy(ids, true);
    applyAvailability(ids, on ? 1 : 0);
    try {
      await menuApi.setAvailabilityBulk(store.store_code, ids, on ? 1 : 0);
      message.success(`${group.name}: ${plural(ids.length, 'item')} turned ${on ? 'on' : 'off'}`);
    } catch (error) {
      target.forEach((r) => applyAvailability([r.listing.item_id], r.listing.availability));
      message.error(menuErrorText(error));
    } finally {
      markBusy(ids, false);
    }
  };

  const afterChange = async (text) => {
    setDrawer(null);
    if (text) message.success(text);
    await load({ quiet: true });
  };

  const addonDefaults = useMemo(() => addonDefaultsFrom(definitions), [definitions]);
  const defaultTaxIds = useMemo(() => commonTaxIds(definitions), [definitions]);

  if (isMultiStore) {
    return (
      <div className="ktr-empty">
        <span className="ktr-empty-icon"><ShopOutlined /></span>
        <b>Select a single store</b>
        The menu is managed one store at a time. Switch to Single store and choose a store in the top bar.
      </div>
    );
  }
  if (storesLoaded && !store) {
    return (
      <div className="ktr-empty">
        <span className="ktr-empty-icon"><ShopOutlined /></span>
        <b>Choose a store</b>
        Pick the store whose menu you want to manage in the top bar.
      </div>
    );
  }

  return (
    <div className="mn-page">
      <div className="ktr-page-head">
        <div>
          <div className="ktr-kicker">Menu{store ? ` · ${store.store_name}` : ''}</div>
          <h1 className="ktr-page-title">Menu</h1>
          <div className="ktr-page-sub">
            Items, prices and what this store&apos;s kiosk shows. Item changes apply to every store that has the item,
            unless you choose this store only.
          </div>
        </div>
        <div className="mn-head-actions">
          <Button icon={<OrderedListOutlined />} onClick={() => setCategoriesOpen(true)} disabled={loading || !!loadError}>
            Categories
          </Button>
          <Button type="primary" icon={<PlusOutlined />} onClick={() => setDrawer({ mode: 'create' })} disabled={loading || !!loadError}>
            Add item
          </Button>
        </div>
      </div>

      {loading || !store ? (
        <Skeleton active paragraph={{ rows: 8 }} />
      ) : loadError ? (
        <div className="ktr-empty">
          <b>The menu didn&apos;t load</b>
          <p>{loadError}</p>
          <Button icon={<ReloadOutlined />} onClick={() => load()}>
            Try again
          </Button>
        </div>
      ) : (
        <>
          <MenuSourceCard store={store} menuSource={menuSource} liveCount={liveCount} onChange={setMenuSource} />

          <div className="mn-toolbar">
            <Input.Search
              allowClear
              placeholder="Search items"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="mn-search"
            />
            <Segmented
              value={status}
              onChange={setStatus}
              options={[
                { value: 'all', label: `All ${rows.length}` },
                { value: 'on', label: `On ${onCount}` },
                { value: 'off', label: `Off ${rows.length - onCount}` },
              ]}
            />
          </div>

          {rows.length === 0 ? (
            <div className="ktr-empty">
              <b>No items in this store yet</b>
              Add the first item to start this store&apos;s menu.
            </div>
          ) : groups.length === 0 ? (
            <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="No items match." />
          ) : (
            groups.map((group) => {
              const groupOn = group.all.filter((r) => r.on).length;
              return (
                <section key={group.id} className="mn-cat premium-card" aria-label={group.name}>
                  <header className="mn-cat-head">
                    <div>
                      <h2 className="mn-cat-name">{group.name}</h2>
                      <span className="mn-cat-count">
                        {groupOn} of {group.all.length} on the kiosk
                      </span>
                    </div>
                    <span className="mn-cat-toggle">
                      <span>{groupOn === group.all.length ? 'All on' : groupOn === 0 ? 'All off' : 'Turn all on'}</span>
                      <Switch
                        checked={groupOn === group.all.length}
                        aria-label={`Turn every item in ${group.name} on or off`}
                        loading={group.all.some((r) => busy.has(r.listing.item_id))}
                        onChange={(checked) => toggleCategory(group, checked)}
                      />
                    </span>
                  </header>
                  <div className="mn-rows">
                    {group.shown.map((row) => (
                      <ItemRow
                        key={row.definition.definition_id}
                        row={row}
                        busy={busy.has(row.listing.item_id)}
                        sharing={sharingNote(row.definition, store, stores, storeName)}
                        onToggle={(on) => toggleItem(row, on)}
                        onEdit={() => setDrawer({ mode: 'edit', definition: row.definition })}
                      />
                    ))}
                  </div>
                </section>
              );
            })
          )}
        </>
      )}

      {store && (
        <ItemDrawer
          open={!!drawer}
          mode={drawer?.mode || 'create'}
          definition={drawer?.definition || null}
          store={store}
          stores={stores}
          categories={categories}
          taxes={taxes}
          addonGroups={addonGroups}
          addonDefaults={addonDefaults}
          defaultTaxIds={defaultTaxIds}
          definitions={definitions}
          onClose={() => setDrawer(null)}
          onSaved={afterChange}
          onStale={() => load({ quiet: true })}
        />
      )}
      <CategoriesDrawer
        open={categoriesOpen}
        categories={categories}
        onClose={() => setCategoriesOpen(false)}
        onChanged={() => load({ quiet: true })}
      />
    </div>
  );
};

/** Wrapped in Ant's App so messages and confirms use the KTR theme. */
const MenuPage = () => (
  <AntApp>
    <MenuPageContent />
  </AntApp>
);

export default MenuPage;
