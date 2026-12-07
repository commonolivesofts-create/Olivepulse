import { useState } from 'react';
import { Send } from '../../components/ui/symbols.jsx';
import { Alert } from '../../components/ui/Alert.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { Dialog } from '../../components/ui/Dialog.jsx';
import { SelectField } from '../../components/ui/SelectField.jsx';
import { Spinner } from '../../components/ui/Spinner.jsx';
import { TextField } from '../../components/ui/TextField.jsx';
import { useApiData } from '../../hooks/useApiData.js';
import { formatDate } from '../../utils/format.js';
import { reportTitle } from './reportLabels.js';
import { emailReport, fetchEmailOptions } from './reportsApi.js';

const OTHER = 'other';
const loadOptions = (signal) => fetchEmailOptions(signal);

/**
 * "Send this report by email" (D-133 … D-141): the CSV that "Download CSV" would give right now — same tab, filters,
 * period and sorting — sent at once to one person from the Admin's list, or ("Other…") to an address in an allowed
 * domain. The server checks all of it again.
 */
export function EmailReportDialog({ path, params, period, onClose, onSent }) {
  const { data: options, error: loadError } = useApiData(loadOptions);
  const [choice, setChoice] = useState('');
  const [other, setOther] = useState('');
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState(null);
  const [sending, setSending] = useState(false);
  const title = reportTitle(path);
  const recipients = options?.recipients ?? [];
  const domains = options?.allowedDomains ?? [];
  // Nobody on the list yet: "Other…" is the only choice.
  const selected = choice || (options && recipients.length === 0 ? OTHER : '');
  const domainText = domains.map((d) => `@${d}`).join(' or ');

  const send = async () => {
    const to = selected === OTHER ? other.trim().toLowerCase() : selected;
    const problems = {};
    if (!to) problems[selected === OTHER ? 'other' : 'choice'] = 'Choose who gets the report.';
    else if (selected === OTHER && !domains.some((d) => to.endsWith(`@${d}`))) {
      problems.other = domainText ? `Use an address ending in ${domainText}.` : 'Choose someone from the list.';
    }
    setErrors(problems);
    if (Object.keys(problems).length) return;
    setSending(true);
    setFormError(null);
    try {
      const { message } = await emailReport(path, params, to);
      onSent(message);
    } catch (err) {
      const field = err.fieldErrors?.to;
      if (field) setErrors({ [selected === OTHER ? 'other' : 'choice']: field });
      else setFormError(err.message);
      setSending(false);
    }
  };

  return (
    <Dialog
      open
      onClose={onClose}
      title="Send this report by email"
      description={`${title}${period ? ` · ${formatDate(period.from)} – ${formatDate(period.to)}` : ''} · with the filters and sorting on this page, as a CSV file`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={sending}>
            Cancel
          </Button>
          <Button icon={Send} onClick={send} loading={sending} disabled={!options}>
            Send
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        {(formError || loadError) && <Alert tone="error">{formError ?? loadError.message}</Alert>}
        {!options && !loadError && <Spinner />}
        {options && (
          <>
            <SelectField
              label="Send to"
              value={selected}
              onChange={(e) => {
                setChoice(e.target.value);
                setErrors({});
              }}
              options={[
                ...recipients.map((p) => ({ value: p.email, label: `${p.name} (${p.email})` })),
                { value: OTHER, label: 'Other…' },
              ]}
              placeholder={recipients.length ? 'Choose a person…' : undefined}
              error={errors.choice}
            />
            {selected === OTHER && (
              <TextField
                label="Email address"
                type="email"
                autoComplete="email"
                value={other}
                onChange={(e) => {
                  setOther(e.target.value);
                  setErrors({});
                }}
                error={errors.other}
                hint={domainText ? `Only addresses ending in ${domainText}.` : undefined}
                maxLength={254}
              />
            )}
            {/* D-141: the sender's own view of the data goes out. */}
            <Alert tone="warning" title="They will see the same rows you see">
              The file holds everything this report shows you, even people or projects they cannot open themselves.
            </Alert>
          </>
        )}
      </div>
    </Dialog>
  );
}
