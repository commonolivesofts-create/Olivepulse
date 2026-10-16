import { useCallback, useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { RefreshCw, ShieldCheck } from 'lucide-react';
import { Alert } from '../../components/ui/Alert.jsx';
import { BackLink } from '../../components/ui/BackLink.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { PageHeader } from '../../components/ui/PageHeader.jsx';
import { Spinner } from '../../components/ui/Spinner.jsx';
import { TextField } from '../../components/ui/TextField.jsx';
import { useApiData } from '../../hooks/useApiData.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { formatDate } from '../../utils/format.js';
import { fetchTaskProjectOptions } from '../tasks/tasksApi.js';
import { ReportFields } from './ReportForm.jsx';
import { contentFrom, formFrom } from './reportFormState.js';
import { correctReport, fetchAuthorTaskOptions, fetchReport, fetchReportingPolicy } from './dailyReportsApi.js';

const loadProjects = (signal) => fetchTaskProjectOptions(signal);
const loadPolicy = (signal) => fetchReportingPolicy(signal);

/** /daily-updates/:id/correct — Admin correction with a reason that stays visible on the report (D-3, D-55). */
export function CorrectReportPage() {
  const { id } = useParams();
  const load = useCallback((signal) => fetchReport(id, signal), [id]);
  const { data: report, error, loading, reload } = useApiData(load);
  useDocumentTitle('Correct daily report');

  if (loading && !report) return <Spinner />;
  if (error || !report.can.correct) {
    return (
      <>
        <BackLink to={`/daily-updates/${id}`}>Report</BackLink>
        <Alert tone="error">{error?.message ?? 'This report cannot be corrected.'}</Alert>
      </>
    );
  }
  return <CorrectionForm key={report.updatedAt} report={report} onReload={reload} />;
}

function CorrectionForm({ report, onReload }) {
  const navigate = useNavigate();
  const [form, setForm] = useState(() => formFrom(report));
  const [errors, setErrors] = useState({});
  const [flash, setFlash] = useState(null);
  const [saving, setSaving] = useState(false);
  const loadTasks = useCallback((signal) => fetchAuthorTaskOptions(report.id, signal), [report.id]);
  const { data: tasks } = useApiData(loadTasks);
  const { data: projects } = useApiData(loadProjects);
  const { data: policy } = useApiData(loadPolicy);

  const save = async (event) => {
    event.preventDefault();
    setSaving(true);
    setErrors({});
    setFlash(null);
    try {
      const { message } = await correctReport(report.id, {
        ...contentFrom(form),
        updatedAt: report.updatedAt,
        changeReason: form.changeReason,
      });
      navigate(`/daily-updates/${report.id}`, { state: { flash: { tone: 'success', message } } });
    } catch (err) {
      setErrors(err.fieldErrors ?? {});
      setFlash({
        tone: 'error',
        message: err.fieldErrors?.changeReason ?? err.message,
        stale: err.code === 'REPORT_CHANGED',
      });
      setSaving(false);
    }
  };

  return (
    <>
      <BackLink to={`/daily-updates/${report.id}`}>Report</BackLink>
      <PageHeader
        title={`Correct ${report.employee.displayName}'s report`}
        description={`${formatDate(report.workDate)} · the submission time and late flag do not change`}
      />
      <form onSubmit={save} noValidate className="flex max-w-4xl flex-col gap-4">
        {flash && (
          <Alert tone={flash.tone}>
            <span className="flex flex-wrap items-center gap-3">
              {flash.message}
              {flash.stale && (
                <Button variant="secondary" icon={RefreshCw} onClick={onReload}>
                  Reload
                </Button>
              )}
            </span>
          </Alert>
        )}
        <ReportFields
          form={form}
          setForm={setForm}
          errors={errors}
          tasks={tasks ?? []}
          projects={projects ?? []}
          requireMinutes={policy?.requireMinutes ?? false}
          noTasksText="No open or recent tasks for this person"
        />
        <TextField
          label="Reason for the correction"
          value={form.changeReason}
          onChange={(e) => setForm((prev) => ({ ...prev, changeReason: e.target.value }))}
          error={errors.changeReason}
          maxLength={500}
          hint={`Shown on the report to ${report.employee.displayName} and everyone who can read it.`}
        />
        <div>
          <Button type="submit" icon={ShieldCheck} loading={saving}>
            Save correction
          </Button>
        </div>
      </form>
    </>
  );
}
