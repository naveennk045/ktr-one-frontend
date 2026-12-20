import React, { useEffect, useMemo, useState } from 'react';
import PropTypes from 'prop-types';
import {
  Alert,
  App as AntApp,
  Button,
  Checkbox,
  Drawer,
  Form,
  Input,
  InputNumber,
  Radio,
  Select,
  Space,
  Switch,
} from 'antd';
import { DeleteOutlined, MinusCircleOutlined, PlusOutlined } from '@ant-design/icons';
import { menuApi } from '../../utils/menuApi';
import {
  FOOD_TYPES,
  NEW_CATEGORY,
  applyItemErrors,
  formValuesFromItem,
  isOn,
  itemDataFromForm,
  listingIn,
  menuErrorText,
  splitIds,
} from '../../utils/menuItem';
import VegMark from './VegMark';

const nameRule = { required: true, whitespace: true, message: 'Enter a name' };

/** Next display order in a category: after its last item. */
function nextRank(definitions, categoryId) {
  const ranks = definitions
    .filter((d) => String(d.data.item_categoryid) === String(categoryId))
    .map((d) => Number(d.data.itemrank) || 0);
  return ranks.length ? Math.max(...ranks) + 1 : 1;
}

const ItemDrawer = ({
  open,
  mode,
  definition,
  store,
  stores,
  categories,
  taxes,
  addonGroups,
  addonDefaults,
  defaultTaxIds,
  definitions,
  onClose,
  onSaved,
  onStale,
}) => {
  const { message, modal } = AntApp.useApp();
  const [form] = Form.useForm();
  const [saving, setSaving] = useState(false);
  const isEdit = mode === 'edit' && !!definition;
  const listing = isEdit ? listingIn(definition, store.store_id) : null;
  const others = isEdit ? definition.stores.filter((s) => s.store_id !== store.store_id) : [];
  const shared = others.length > 0;
  const nameOf = (s) => stores.find((x) => x.store_id === s.store_id)?.store_name || s.store_code;
  const otherNames = others.map(nameOf).join(', ');
  const itemName = definition?.data?.itemname || 'this item';

  const initialValues = useMemo(() => {
    if (!open) return {};
    if (isEdit) return { ...formValuesFromItem(definition.data), scope: 'all' };
    return {
      itemname: '',
      itemdescription: '',
      category: undefined,
      newCategoryName: '',
      item_attributeid: '1',
      hasSizes: false,
      price: undefined,
      variation_groupname: 'Size',
      sizes: [
        { name: 'Regular', price: undefined, active: true },
        { name: 'Large', price: undefined, active: true },
      ],
      taxIds: defaultTaxIds.filter((id) => taxes.some((t) => String(t.taxid) === id)),
      addonGroupIds: [],
      itemrank: undefined,
      storeIds: [store.store_id],
      onKiosk: true,
    };
    // Snapshot when the drawer opens; the form owns the values after that.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, definition]);

  // The form instance outlives each opening and keeps its last values; start every opening from
  // initialValues (an effect, so it runs once the Form is mounted, also under StrictMode).
  useEffect(() => {
    if (open) form.resetFields();
  }, [open, definition, form]);

  const categoryOptions = [
    ...categories.map((c) => ({ value: String(c.categoryid), label: c.categoryname })),
    { value: NEW_CATEGORY, label: '+ New category…' },
  ];
  const taxOptions = taxes.map((t) => ({ value: String(t.taxid), label: `${t.taxname} ${Number(t.tax)}%` }));
  const addonOptions = addonGroups.map((g) => ({
    value: String(g.addongroupid),
    label: `${g.addongroup_name} (${(g.addongroupitems || []).filter((i) => isOn(i.active)).map((i) => i.addonitem_name).join(', ') || 'no add-ons'})`,
  }));

  const submit = async () => {
    let values;
    try {
      values = await form.validateFields();
    } catch {
      return;
    }
    if (values.itemrank == null) {
      values = { ...values, itemrank: values.category === NEW_CATEGORY ? 1 : nextRank(definitions, values.category) };
    }
    const data = itemDataFromForm(values, isEdit ? definition.data : {}, addonDefaults);
    setSaving(true);
    try {
      if (!isEdit) {
        const listings = values.storeIds.map((id) => ({ store: String(id), availability: values.onKiosk ? 1 : 0 }));
        await menuApi.createItem(data, listings);
        await onSaved(`${data.itemname} added`);
      } else if (shared && values.scope === 'this') {
        await menuApi.splitItem(definition.definition_id, [store.store_code], data);
        await onSaved(`${data.itemname} saved for ${store.store_name} only`);
      } else {
        await menuApi.updateItem(definition.definition_id, definition.version, data);
        await onSaved(`${data.itemname} saved`);
      }
    } catch (error) {
      const status = error?.response?.status;
      const detail = error?.response?.data?.detail;
      if (status === 409 && detail?.category_id) {
        form.setFieldsValue({ category: String(detail.category_id), newCategoryName: '' });
        message.warning(`${detail.message.replace(' Use its id instead.', '')} It's now selected; save again.`);
      } else if (status === 409 && detail?.current_version != null) {
        message.error('Someone else changed this item while you had it open. Close it and open it again to see their changes.');
        onStale();
      } else {
        const leftover = applyItemErrors(form, error);
        if (leftover === null) message.error(menuErrorText(error));
        else if (leftover.length) message.error(leftover.join(' '));
      }
    } finally {
      setSaving(false);
    }
  };

  const confirmRemove = () => {
    modal.confirm({
      title: shared ? `Remove ${itemName} from ${store.store_name}?` : `Delete ${itemName}?`,
      content: (
        <>
          {shared
            ? `It disappears from this store's kiosk and menu. ${otherNames} keep${others.length === 1 ? 's' : ''} it.`
            : 'It disappears from the kiosk and from this menu.'}{' '}
          To hide it for a while, turn it off instead.
        </>
      ),
      okText: shared ? 'Remove' : 'Delete',
      okButtonProps: { danger: true },
      cancelText: 'Cancel',
      onOk: async () => {
        try {
          if (shared) await menuApi.removeFromStore(store.store_code, listing.item_id);
          else await menuApi.deleteItem(definition.definition_id);
          await onSaved(shared ? `${itemName} removed from ${store.store_name}` : `${itemName} deleted`);
        } catch (error) {
          message.error(menuErrorText(error));
        }
      },
    });
  };

  const existingCategoryNamed = (name) =>
    categories.find((c) => c.categoryname.trim().toLowerCase() === name.trim().toLowerCase());

  return (
    <Drawer
      title={isEdit ? `Edit ${itemName}` : 'Add item'}
      open={open}
      onClose={onClose}
      size={560}
      destroyOnHidden
      footer={
        <div className="mn-drawer-foot">
          {isEdit ? (
            <Button danger type="text" icon={<DeleteOutlined />} onClick={confirmRemove}>
              {shared ? `Remove from ${store.store_name}` : 'Delete item'}
            </Button>
          ) : (
            <span />
          )}
          <Space>
            <Button onClick={onClose}>Cancel</Button>
            <Button type="primary" loading={saving} onClick={submit}>
              {isEdit ? 'Save changes' : 'Add item'}
            </Button>
          </Space>
        </div>
      }
    >
      {open && (
        <Form form={form} layout="vertical" initialValues={initialValues} requiredMark={false} className="mn-form">
          {shared && (
            <Alert
              type="info"
              showIcon
              className="mn-shared-note"
              title={`${otherNames} ${others.length === 1 ? 'has' : 'have'} this item too`}
              description="Choose at the bottom whether your changes apply to every store or only to this one. Turning it on or off is always per store."
            />
          )}

          <Form.Item name="itemname" label="Name" rules={[nameRule, { max: 200 }]}>
            <Input placeholder="e.g. Ghee Podi Idli" maxLength={200} />
          </Form.Item>

          <Form.Item name="itemdescription" label="Description (optional)">
            <Input.TextArea autoSize={{ minRows: 2, maxRows: 4 }} placeholder="Shown under the name on the kiosk" />
          </Form.Item>

          <Form.Item name="category" label="Category" rules={[{ required: true, message: 'Choose a category' }]}>
            <Select options={categoryOptions} placeholder="Choose a category" showSearch optionFilterProp="label" />
          </Form.Item>
          <Form.Item noStyle dependencies={['category']}>
            {({ getFieldValue }) =>
              getFieldValue('category') === NEW_CATEGORY && (
                <Form.Item
                  name="newCategoryName"
                  label="New category name"
                  extra="It's added at the end of the menu. Reorder it in Categories."
                  rules={[
                    { required: true, whitespace: true, message: 'Enter a name for the new category' },
                    {
                      validator: (_, value) => {
                        const same = value && existingCategoryNamed(value);
                        return same
                          ? Promise.reject(new Error(`There's already a category called "${same.categoryname}". Choose it from the list.`))
                          : Promise.resolve();
                      },
                    },
                  ]}
                >
                  <Input placeholder="e.g. Desserts" maxLength={60} />
                </Form.Item>
              )
            }
          </Form.Item>

          <Form.Item name="item_attributeid" label="Type">
            <Radio.Group
              optionType="button"
              options={FOOD_TYPES.map((f) => ({
                value: f.value,
                label: (
                  <span className="mn-type-option">
                    <VegMark attribute={f.value} /> {f.label}
                  </span>
                ),
              }))}
            />
          </Form.Item>

          <Form.Item name="hasSizes" valuePropName="checked" label="Sizes" extra="For items sold in more than one size, each with its own price.">
            <Switch checkedChildren="Has sizes" unCheckedChildren="One price" />
          </Form.Item>

          <Form.Item noStyle dependencies={['hasSizes']}>
            {({ getFieldValue }) =>
              getFieldValue('hasSizes') ? (
                <div className="mn-sizes">
                  <Form.Item name="variation_groupname" label="Size label" extra='What the kiosk calls the choice, e.g. "Size".'>
                    <Input maxLength={40} style={{ maxWidth: 220 }} />
                  </Form.Item>
                  <Form.List
                    name="sizes"
                    rules={[
                      {
                        validator: async (_, sizes) => {
                          if (!sizes || sizes.length === 0) throw new Error('Add at least one size');
                          if (!sizes.some((s) => s?.active)) throw new Error('Keep at least one size on');
                        },
                      },
                    ]}
                  >
                    {(fields, { add, remove }, { errors }) => (
                      <>
                        {fields.map(({ key, name }) => (
                          <div key={key} className="mn-size-row">
                            <Form.Item name={[name, 'name']} rules={[nameRule]} className="mn-size-name">
                              <Input placeholder="Size name" maxLength={60} aria-label="Size name" />
                            </Form.Item>
                            <Form.Item name={[name, 'price']} rules={[{ required: true, message: 'Enter a price' }]} className="mn-size-price">
                              <InputNumber prefix="₹" min={0} max={100000} precision={2} placeholder="Price" style={{ width: '100%' }} aria-label="Size price" />
                            </Form.Item>
                            <Form.Item name={[name, 'active']} valuePropName="checked" className="mn-size-on">
                              <Switch size="small" aria-label="Size available" />
                            </Form.Item>
                            <Button type="text" icon={<MinusCircleOutlined />} aria-label="Remove size" onClick={() => remove(name)} />
                          </div>
                        ))}
                        <Button type="dashed" icon={<PlusOutlined />} onClick={() => add({ name: '', price: undefined, active: true })}>
                          Add size
                        </Button>
                        <Form.ErrorList errors={errors} />
                      </>
                    )}
                  </Form.List>
                </div>
              ) : (
                <Form.Item name="price" label="Price" rules={[{ required: true, message: 'Enter a price' }]}>
                  <InputNumber prefix="₹" min={0} max={100000} precision={2} style={{ width: 200 }} placeholder="0.00" />
                </Form.Item>
              )
            }
          </Form.Item>

          <Form.Item noStyle dependencies={['taxIds']}>
            {({ getFieldValue }) => {
              const chosen = getFieldValue('taxIds') || [];
              const total = taxes
                .filter((t) => chosen.includes(String(t.taxid)))
                .reduce((sum, t) => sum + (Number(t.tax) || 0), 0);
              return (
                <Form.Item
                  name="taxIds"
                  label="Taxes"
                  extra={chosen.length ? `${Number(total.toFixed(2))}% in total, added on top of the price.` : 'No tax will be charged on this item.'}
                >
                  <Checkbox.Group options={taxOptions} />
                </Form.Item>
              );
            }}
          </Form.Item>

          {addonOptions.length > 0 && (
            <Form.Item name="addonGroupIds" label="Add-ons (optional)" extra="Extras customers can add to this item.">
              <Select mode="multiple" options={addonOptions} placeholder="None" allowClear />
            </Form.Item>
          )}

          <Form.Item name="itemrank" label="Display order (optional)" extra="Lower numbers show first in the category. Leave empty to put it last.">
            <InputNumber min={1} max={9999} precision={0} style={{ width: 160 }} placeholder="Last" />
          </Form.Item>

          {!isEdit && (
            <>
              <Form.Item
                name="storeIds"
                label="Stores"
                rules={[{ required: true, type: 'array', min: 1, message: 'Choose at least one store' }]}
              >
                <Checkbox.Group options={stores.map((s) => ({ value: s.store_id, label: s.store_name }))} />
              </Form.Item>
              <Form.Item name="onKiosk" valuePropName="checked" label="Show on the kiosk now">
                <Switch />
              </Form.Item>
            </>
          )}

          {isEdit && shared && (
            <Form.Item name="scope" label="Apply changes to">
              <Radio.Group className="mn-scope">
                <Radio value="all">
                  Every store with this item ({[store.store_name, ...others.map(nameOf)].join(', ')})
                </Radio>
                <Radio value="this">
                  Only {store.store_name}
                  <span className="mn-scope-hint">This store gets its own copy. Other stores keep the current version.</span>
                </Radio>
              </Radio.Group>
            </Form.Item>
          )}

          {isEdit && (
            <p className="mn-form-foot">
              Kiosk item id {listing?.item_id}
              {splitIds(definition.data.item_tax).length === 0 ? ' · no tax' : ''}
            </p>
          )}
        </Form>
      )}
    </Drawer>
  );
};

ItemDrawer.propTypes = {
  open: PropTypes.bool.isRequired,
  mode: PropTypes.oneOf(['create', 'edit']).isRequired,
  definition: PropTypes.object,
  store: PropTypes.object.isRequired,
  stores: PropTypes.array.isRequired,
  categories: PropTypes.array.isRequired,
  taxes: PropTypes.array.isRequired,
  addonGroups: PropTypes.array.isRequired,
  addonDefaults: PropTypes.object.isRequired,
  defaultTaxIds: PropTypes.arrayOf(PropTypes.string).isRequired,
  definitions: PropTypes.array.isRequired,
  onClose: PropTypes.func.isRequired,
  onSaved: PropTypes.func.isRequired,
  onStale: PropTypes.func.isRequired,
};

export default ItemDrawer;
