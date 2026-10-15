import { Link } from 'react-router';
import { buttonClasses } from './buttonStyles.js';

/** A router link that looks like a Button (for navigation actions such as "New employee"). */
export function LinkButton({ to, variant = 'secondary', icon: Icon, children, className = '', ...rest }) {
  return (
    <Link to={to} className={buttonClasses({ variant, className })} {...rest}>
      {Icon && <Icon aria-hidden="true" />}
      {children}
    </Link>
  );
}
