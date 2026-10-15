import { useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { TextField } from './TextField.jsx';

/** TextField for passwords with a show/hide button. */
export function PasswordField(props) {
  const [visible, setVisible] = useState(false);

  return (
    <TextField {...props}>
      {({ className, ...controlProps }) => (
        <div className="relative">
          <input {...controlProps} type={visible ? 'text' : 'password'} className={`${className} pr-11`} />
          <button
            type="button"
            onClick={() => setVisible((v) => !v)}
            aria-label={visible ? 'Hide password' : 'Show password'}
            aria-pressed={visible}
            className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-r-lg text-ink-muted hover:text-ink"
          >
            {visible ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
          </button>
        </div>
      )}
    </TextField>
  );
}
