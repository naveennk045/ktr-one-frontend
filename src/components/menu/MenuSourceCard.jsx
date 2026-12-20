import React from 'react';
import PropTypes from 'prop-types';
import { App as AntApp, Button } from 'antd';
import { SwapOutlined, CheckCircleFilled } from '@ant-design/icons';
import { menuApi, MENU_SOURCE_PETPOOJA, MENU_SOURCE_TEMP } from '../../utils/menuApi';
import { menuErrorText } from '../../utils/menuItem';

/**
 * Which menu this store's kiosk shows: the old Petpooja menu, or the in-house menu on this page.
 * Switching is per store and can be undone.
 */
const MenuSourceCard = ({ store, menuSource, liveCount, onChange }) => {
  const { modal, message } = AntApp.useApp();
  const onInHouse = menuSource === MENU_SOURCE_TEMP;

  const switchTo = (target) => {
    const toInHouse = target === MENU_SOURCE_TEMP;
    modal.confirm({
      title: toInHouse
        ? `Switch ${store.store_name} to the in-house menu?`
        : `Switch ${store.store_name} back to the Petpooja menu?`,
      width: 520,
      content: toInHouse ? (
        <ul className="mn-confirm-list">
          <li>
            The kiosk will show the menu on this page, with the {liveCount} item{liveCount === 1 ? '' : 's'} that
            {liveCount === 1 ? ' is' : ' are'} switched on.
          </li>
          <li>From then on, changes you make here reach the kiosk straight away.</li>
          <li>This store&apos;s orders will no longer be sent to Petpooja.</li>
          <li>You can switch back at any time.</li>
        </ul>
      ) : (
        <ul className="mn-confirm-list">
          <li>The kiosk goes back to the last menu stored from Petpooja and Live Menu.</li>
          <li>Changes made on this page stop showing on the kiosk until you switch again.</li>
          <li>This store&apos;s orders will be sent to Petpooja again.</li>
        </ul>
      ),
      okText: toInHouse ? 'Switch to in-house menu' : 'Switch back',
      okButtonProps: toInHouse ? undefined : { danger: true },
      cancelText: 'Cancel',
      onOk: async () => {
        try {
          const result = await menuApi.setMenuSource(store.store_code, target);
          onChange(result.menu_source);
          message.success(
            toInHouse
              ? `${store.store_name} now shows the in-house menu.`
              : `${store.store_name} shows the Petpooja menu again.`
          );
        } catch (error) {
          message.error(menuErrorText(error));
        }
      },
    });
  };

  if (onInHouse) {
    return (
      <div className="mn-source is-live">
        <CheckCircleFilled className="mn-source-icon" />
        <span className="mn-source-text">
          <b>The kiosk shows this menu.</b> Changes reach it straight away.
        </span>
        <Button type="link" size="small" onClick={() => switchTo(MENU_SOURCE_PETPOOJA)}>
          Switch back to Petpooja
        </Button>
      </div>
    );
  }

  return (
    <div className="mn-source is-pending">
      <SwapOutlined className="mn-source-icon" />
      <div className="mn-source-body">
        <b>This kiosk still shows the Petpooja menu.</b>
        <span>
          The menu below started as a copy of it. Switch over to manage the menu here: until then, changes
          you make on this page are saved but don&apos;t reach the kiosk.
        </span>
      </div>
      <Button type="primary" onClick={() => switchTo(MENU_SOURCE_TEMP)}>
        Switch to in-house menu
      </Button>
    </div>
  );
};

MenuSourceCard.propTypes = {
  store: PropTypes.shape({ store_code: PropTypes.string, store_name: PropTypes.string }).isRequired,
  menuSource: PropTypes.string,
  liveCount: PropTypes.number.isRequired,
  onChange: PropTypes.func.isRequired,
};

export default MenuSourceCard;
