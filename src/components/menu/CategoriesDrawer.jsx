import React, { useEffect, useState } from 'react';
import PropTypes from 'prop-types';
import { App as AntApp, Button, Drawer, Input, Tooltip } from 'antd';
import { ArrowDownOutlined, ArrowUpOutlined, CheckOutlined } from '@ant-design/icons';
import { menuApi } from '../../utils/menuApi';
import { menuErrorText } from '../../utils/menuItem';

/** Rename and reorder categories. They are shared: a change applies in every store. */
const CategoriesDrawer = ({ open, categories, onClose, onChanged }) => {
  const { message } = AntApp.useApp();
  const [list, setList] = useState([]);
  const [names, setNames] = useState({});
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setList(categories.map((c) => ({ ...c, categoryid: String(c.categoryid) })));
    setNames(Object.fromEntries(categories.map((c) => [String(c.categoryid), c.categoryname])));
  }, [open, categories]);

  const rename = async (category) => {
    const name = (names[category.categoryid] || '').trim();
    if (!name || name === category.categoryname) return;
    setBusy(true);
    try {
      await menuApi.updateCategory(category.categoryid, { categoryname: name });
      setList((prev) => prev.map((c) => (c.categoryid === category.categoryid ? { ...c, categoryname: name } : c)));
      message.success(`Renamed to ${name}`);
      onChanged();
    } catch (error) {
      setNames((prev) => ({ ...prev, [category.categoryid]: category.categoryname }));
      message.error(menuErrorText(error));
    } finally {
      setBusy(false);
    }
  };

  /** Moves a category one place and saves the new order (categoryrank 1..n) for those that changed. */
  const move = async (index, step) => {
    const target = index + step;
    if (target < 0 || target >= list.length) return;
    const next = [...list];
    [next[index], next[target]] = [next[target], next[index]];
    const changed = next
      .map((c, i) => ({ category: c, rank: String(i + 1) }))
      .filter(({ category, rank }) => String(category.categoryrank) !== rank);
    setList(next.map((c, i) => ({ ...c, categoryrank: String(i + 1) })));
    setBusy(true);
    try {
      // One at a time: each change rewrites every item in that category.
      for (const { category, rank } of changed) {
        await menuApi.updateCategory(category.categoryid, { categoryrank: rank });
      }
      onChanged();
    } catch (error) {
      message.error(menuErrorText(error));
      onChanged();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Drawer title="Categories" open={open} onClose={onClose} size={480} destroyOnHidden>
      <p className="mn-cats-note">
        The kiosk shows categories in this order. Categories are shared by all stores, so a new name or order
        applies everywhere.
      </p>
      <ol className="mn-cats">
        {list.map((category, index) => {
          const dirty = (names[category.categoryid] || '').trim() !== category.categoryname;
          return (
            <li key={category.categoryid} className="mn-cats-row">
              <span className="mn-cats-pos ktr-num">{index + 1}</span>
              <Input
                value={names[category.categoryid] ?? ''}
                maxLength={60}
                aria-label={`Name of category ${index + 1}`}
                onChange={(e) => setNames((prev) => ({ ...prev, [category.categoryid]: e.target.value }))}
                onPressEnter={() => rename(category)}
                suffix={
                  dirty ? (
                    <Tooltip title="Save name">
                      <Button size="small" type="primary" icon={<CheckOutlined />} aria-label="Save name" loading={busy} onClick={() => rename(category)} />
                    </Tooltip>
                  ) : (
                    <span />
                  )
                }
              />
              <Button
                type="text"
                icon={<ArrowUpOutlined />}
                aria-label={`Move ${category.categoryname} up`}
                disabled={busy || index === 0}
                onClick={() => move(index, -1)}
              />
              <Button
                type="text"
                icon={<ArrowDownOutlined />}
                aria-label={`Move ${category.categoryname} down`}
                disabled={busy || index === list.length - 1}
                onClick={() => move(index, 1)}
              />
            </li>
          );
        })}
      </ol>
    </Drawer>
  );
};

CategoriesDrawer.propTypes = {
  open: PropTypes.bool.isRequired,
  categories: PropTypes.array.isRequired,
  onClose: PropTypes.func.isRequired,
  onChanged: PropTypes.func.isRequired,
};

export default CategoriesDrawer;
