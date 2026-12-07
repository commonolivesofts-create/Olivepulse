import { useState } from 'react';
import { Download, Info, Mail } from '../../components/ui/symbols.jsx';
import { FilterBar } from '../../components/ui/FilterBar.jsx';
import { Alert } from '../../components/ui/Alert.jsx';
import { Avatar } from '../../components/ui/Avatar.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { PageHeader } from '../../components/ui/PageHeader.jsx';
import { DetailList, Panel } from '../../components/ui/Panel.jsx';
import { FilterSelect } from '../../components/ui/SelectField.jsx';
import { Tabs } from '../../components/ui/Tabs.jsx';
import { TextField } from '../../components/ui/TextField.jsx';
import { formatDate } from '../../utils/format.js';
import { useAuth } from '../auth/authContext.js';
import { PAGE_SIZES, PERIODS } from './reportLabels.js';
import { downloadReport } from './reportsApi.js';
import { EmailReportDialog } from './EmailReportDialog.jsx';
import { useReportOptions } from './useReportParams.js';

/** "Reports" title with a tab per report. */
export function ReportsHeader() {
  const { hasPermission } = useAuth();
  return (
    <>
      <PageHeader
        title="Reports"
        description="Numbers for the people you can see, with the records behind every number."
      />
      <Tabs
        label="Reports"
        className="mb-4"
        items={[
          { to: '/reports/daily-compliance', label: 'Daily submission register', end: false },
          { to: '/reports/employees', label: 'Employee work summary', end: false },
          { to: '/reports/tasks', label: 'Task performance', end: false },
          { to: '/reports/projects', label: 'Project progress', end: false },
          { to: '/reports/team-capacity', label: 'Team capacity', end: false },
          ...(hasPermission('audit.view') ? [{ to: '/reports/activity', label: 'Activity', end: false }] : []),
        ]}
      />
    </>
  );
}

/**
 * The filter bar every report shares (D-76): period (with custom dates), manager and person — the last two
 * only for people who see others — plus the CSV download when allowed. `children` adds report filters.
 */
export function ReportFilters({ path, params, update, period, peopleFilters = true, children }) {
  const { hasPermission } = useAuth();
  const options = useReportOptions();
  const [download, setDownload] = useState({ busy: false, error: null });
  const [emailing, setEmailing] = useState(false);
  const [sent, setSent] = useState(null);
  const preset = params.period ?? 'this_month';
  const seesOthers = options && options.scope !== 'SELF';
  const people = options?.people ?? [];
  const personLabel = (p) => `${p.displayName}${p.status === 'ACTIVE' ? '' : ' (inactive)'}`;

  const runDownload = async () => {
    setDownload({ busy: true, error: null });
    try {
      await downloadReport(path, params);
      setDownload({ busy: false, error: null });
    } catch (err) {
      setDownload({ busy: false, error: err.message });
    }
  };

  return (
    <FilterBar
      extra={
        <>
          {period && (
            <p className="text-small text-ink-muted">
              {formatDate(period.from)} – {formatDate(period.to)}
              {preset === 'custom' && ' · custom periods can be at most 366 days'}
            </p>
          )}
          {download.error && <Alert tone="error">{download.error}</Alert>}
          {sent && <Alert tone="success">{sent}</Alert>}
        </>
      }
    >
      <FilterSelect
        label="Period"
        value={preset}
        options={PERIODS}
        onChange={(value) =>
          update(
            value === 'custom'
              ? { period: value, from: period?.from, to: period?.to }
              : { period: value, from: '', to: '' },
          )
        }
      />
      {preset === 'custom' && (
        <>
          <TextField
            label="From"
            type="date"
            value={params.from ?? ''}
            max={period?.today}
            onChange={(e) => update({ from: e.target.value })}
          />
          <TextField
            label="To"
            type="date"
            value={params.to ?? ''}
            max={period?.today}
            onChange={(e) => update({ to: e.target.value })}
          />
        </>
      )}
      {peopleFilters && seesOthers && (
        <>
          <FilterSelect
            label="Manager"
            value={params.managerId ?? ''}
            options={[
              { value: '', label: 'All teams' },
              ...people
                .filter((p) => p.isManager)
                .map((p) => ({ value: String(p.id), label: `Team of ${personLabel(p)}` })),
            ]}
            onChange={(managerId) => update({ managerId })}
          />
          <FilterSelect
            label="Person"
            value={params.employeeId ?? ''}
            options={[
              { value: '', label: 'Everyone' },
              ...people.map((p) => ({ value: String(p.id), label: personLabel(p) })),
            ]}
            onChange={(employeeId) => update({ employeeId })}
          />
        </>
      )}
      {children}
      {hasPermission('reports.export') && (
        <div className="flex flex-wrap gap-2 sm:ml-auto">
          <Button variant="secondary" icon={Download} loading={download.busy} onClick={runDownload}>
            Download CSV
          </Button>
          {/* D-133: the same people who may download (reports.export). */}
          <Button
            variant="secondary"
            icon={Mail}
            onClick={() => {
              setSent(null);
              setEmailing(true);
            }}
          >
            Email report
          </Button>
        </div>
      )}
      {emailing && (
        <EmailReportDialog
          path={path}
          params={params}
          period={period}
          onClose={() => setEmailing(false)}
          onSent={(message) => {
            setEmailing(false);
            setSent(message);
          }}
        />
      )}
    </FilterBar>
  );
}

/** Rows per page, for the pagination row. */
export function PageSizeSelect({ params, update }) {
  return (
    <FilterSelect
      label="Rows per page"
      value={params.limit ?? '25'}
      options={PAGE_SIZES}
      onChange={(limit) => update({ limit })}
    />
  );
}

export function PersonCell({ employee }) {
  return (
    <span className="flex items-center gap-2">
      <Avatar name={employee.displayName} muted={employee.status !== 'ACTIVE'} />
      <span className="min-w-0">
        <span className="block font-medium whitespace-nowrap text-ink">{employee.displayName}</span>
        <span className="block text-caption whitespace-nowrap text-ink-muted">
          {employee.employeeCode}
          {employee.status !== 'ACTIVE' && ' · inactive'}
        </span>
      </span>
    </span>
  );
}

/** "How these numbers are calculated" (RPT-003, D-85): the definitions in plain words. */
export function Definitions({ items }) {
  return (
    <Panel title="How these numbers are calculated" icon={Info}>
      <DetailList items={items} />
    </Panel>
  );
}

/** Explains that finished days are saved and today is worked out live (D-77, Stage 4E). */
export function SavedDaysNote({ liveDays }) {
  return (
    <p className="text-small text-ink-muted">
      Finished days use the result saved after their deadline, so later changes to the calendar or to someone&apos;s
      requirement do not change them.
      {liveDays > 0 &&
        ` ${liveDays} ${liveDays === 1 ? 'day is' : 'days are'} not finished or not saved yet (such as today) and ${
          liveDays === 1 ? 'is' : 'are'
        } worked out with today's rules.`}
    </p>
  );
}
