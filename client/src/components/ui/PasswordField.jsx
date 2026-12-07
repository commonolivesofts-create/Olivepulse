import { useState } from 'react';
import { Eye, EyeOff } from './symbols.jsx';
import { TextField } from './TextField.jsx';

/** TextField for passwords with a show/hide button. */
export function PasswordField(props) {
  const [visible, setVisible] = useState(false);

  return (
    <TextField {...props}>
      {({ className, ...controlProps }) => (
        <div className="relative">
          <input {...controlProps} type={visible ? 'text' : 'password'} className={`${className} pr-touch`} />
          <button
            type="button"
            onClick={() => setVisible((v) => !v)}
            aria-label={visible ? 'Hide password' : 'Show password'}
            aria-pressed={visible}
            className="absolute inset-y-px right-px flex w-touch items-center justify-center rounded-r-[9px] text-ink-muted transition-colors hover:bg-surface-alt hover:text-ink focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary"
          >
            {visible ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
          </button>
        </div>
      )}
    </TextField>
  );
}
