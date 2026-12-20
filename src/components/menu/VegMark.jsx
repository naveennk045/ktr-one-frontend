import React from 'react';
import PropTypes from 'prop-types';
import { foodType } from '../../utils/menuItem';

/** The Indian veg / non-veg / egg mark: a coloured square with a dot. */
const VegMark = ({ attribute }) => {
  const type = foodType(attribute);
  return <span className="mn-veg" style={{ '--mn-veg': type.color }} role="img" aria-label={type.label} title={type.label} />;
};

VegMark.propTypes = { attribute: PropTypes.oneOfType([PropTypes.string, PropTypes.number]) };

export default VegMark;
