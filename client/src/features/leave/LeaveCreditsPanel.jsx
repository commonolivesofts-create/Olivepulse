import { useState } from 'react';
import { CalendarClock, CalendarCheck2, Coins } from '../../components/ui/symbols.jsx';
import { Alert } from '../../components/ui/Alert.jsx';
import { Badge } from '../../components/ui/Badge.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { Checkbox } from '../../components/ui/Checkbox.jsx';
import { FormGrid } from '../../components/ui/FormGrid.jsx';
import { Panel } from '../../components/ui/Panel.jsx';
import { SelectField } from '../../components/ui/SelectField.jsx';
import { TextField } from '../../components/ui/TextField.jsx';
import { useApiData } from '../../hooks/useApiData.js';
import { formatDateTime } from '../../utils/format.js';
import { fetchCreditSettings, runLeaveCredits, runLeaveYearEnd, saveCreditSettings } from './leaveApi.js';
import { YEAR_OPTIONS, currentYear } from './leaveLabels.js';

const loadSettings = (signal) => fetchCreditSettings(signal);
const lastYear = String(Number(currentYear()) - 1);
const thisMonth = () => new Date().toISOString().slice(0, 7);

/** Credits and year end for HR (rows 114, 115): manual runs, the automatic switch and recent runs. */
export function LeaveCreditsPanel({ entityId, onPosted }) {
  const { data, setData } = useApiData(loadSettings);
  const [creditYear, setCreditYear] = useState(currentYear());
  const [creditMonth, setCreditMonth] = useState(thisMonth());
  const [endYear, setEndYear] = useState(lastYear);
  const [flash, setFlash] = useState(null);
  const [busy, setBusy] = useState(null);

  const run = async (key, action) => {
    setBusy(key);
    setFlash(null);
    try {
      const { message } = await action();
      setFlash({ tone: 'success', message });
      onPosted();
    } catch (err) {
      setFlash({ tone: 'error', message: err.message });
    }
    setBusy(null);
  };
  const toggle = async (on) => {
    setBusy('auto');
    setFlash(null);
    try {
      const { data: next, message } = await saveCreditSettings(on);
      setData(next);
      setFlash({ tone: 'success', message });
    } catch (err) {
      setFlash({ tone: 'error', message: err.message });
    }
    setBusy(null);
  };

  return (
    <Panel
      title="Credits and year end"
      description="Posting a period twice never credits twice, so it is safe to run again."
      icon={Coins}
      className="mt-4"
    >
      <div className="flex flex-col gap-4">
        {flash && <Alert tone={flash.tone}>{flash.message}</Alert>}
        <FormGrid>
          <div className="flex flex-col gap-2">
            <SelectField
              label="Yearly credits for"
              value={creditYear}
              onChange={(e) => setCreditYear(e.target.value)}
              options={YEAR_OPTIONS}
              hint="Policies credited yearly; joiners get a share by months left."
            />
            <div>
              <Button
                variant="secondary"
                icon={CalendarCheck2}
                loading={busy === 'year'}
                onClick={() => run('year', () => runLeaveCredits({ entityId: Number(entityId), period: creditYear }))}
              >
                Post yearly credits
              </Button>
            </div>
          </div>
          <div className="flex flex-col gap-2">
            <TextField
              label="Monthly credits for"
              type="month"
              value={creditMonth}
              onChange={(e) => setCreditMonth(e.target.value)}
              hint="Policies credited monthly: a twelfth of the year."
            />
            <div>
              <Button
                variant="secondary"
                icon={CalendarCheck2}
                loading={busy === 'month'}
                onClick={() => run('month', () => runLeaveCredits({ entityId: Number(entityId), period: creditMonth }))}
              >
                Post monthly credits
              </Button>
            </div>
          </div>
          <div className="flex flex-col gap-2">
            <SelectField
              label="Year end for"
              value={endYear}
              onChange={(e) => setEndYear(e.target.value)}
              options={YEAR_OPTIONS}
              hint="Carries what is left into the next year up to the policy maximum; the rest expires."
            />
            <div>
              <Button
                variant="secondary"
                icon={CalendarClock}
                loading={busy === 'end'}
                onClick={() => run('end', () => runLeaveYearEnd({ entityId: Number(entityId), year: Number(endYear) }))}
              >
                Close the year
              </Button>
            </div>
          </div>
        </FormGrid>
        {data && (
          <div className="flex flex-col gap-3 border-t border-line pt-4">
            <Checkbox
              label="Post credits automatically every day (this year, this month, and last year's year end in January)"
              checked={data.autoEnabled}
              onChange={toggle}
              locked={busy === 'auto'}
            />
            {data.runs.length > 0 && (
              <ul className="flex flex-col gap-1 text-small text-ink-muted">
                {data.runs.slice(0, 5).map((r) => (
                  <li key={r.id} className="flex flex-wrap items-center gap-2">
                    <Badge tone={r.status === 'SUCCEEDED' ? 'success' : r.status === 'FAILED' ? 'danger' : 'warning'}>
                      {r.status}
                    </Badge>
                    {formatDateTime(r.startedAt)} ·{' '}
                    {r.detail?.enabled === false
                      ? 'switched off'
                      : (r.detail?.entities ?? [])
                          .map((e) => `${e.code}: ${e.yearly.credited + e.monthly.credited} credit(s)`)
                          .join(', ') ||
                        (r.detail?.error ?? '—')}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>
    </Panel>
  );
}
