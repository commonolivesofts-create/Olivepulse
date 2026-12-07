import { Link } from 'react-router';
import { buttonClasses } from './buttonStyles.js';
import { renderIcon } from './renderIcon.jsx';

/** Stage 20: `icon` is a Material Symbols name or an icon component from symbols.jsx.
 * A router link that looks like a Button (for navigation actions such as "New employee"). */
export function LinkButton({ to, variant = 'secondary', icon, children, className = '', ...rest }) {
  return (
    <Link to={to} className={buttonClasses({ variant, className })} {...rest}>
      {renderIcon(icon, { size: 18 })}
      {children}
    </Link>
  );
}
