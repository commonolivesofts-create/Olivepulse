import { TextField } from './TextField.jsx';

/** Labelled multi-line text input with the same look, hint and error handling as TextField. */
export function TextAreaField({ rows = 4, ...props }) {
  return (
    <TextField {...props} multiline>
      {(controlProps) => <textarea {...controlProps} rows={rows} />}
    </TextField>
  );
}
