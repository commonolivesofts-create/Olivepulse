import { useState } from 'react';
import {
  Copy,
  Download,
  KeyRound,
  RefreshCw,
  ShieldCheck,
  ShieldOff,
  Smartphone,
} from '../../components/ui/symbols.jsx';
import { Alert } from '../../components/ui/Alert.jsx';
import { Badge } from '../../components/ui/Badge.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { Checkbox } from '../../components/ui/Checkbox.jsx';
import { PageHeader } from '../../components/ui/PageHeader.jsx';
import { DetailList, Panel } from '../../components/ui/Panel.jsx';
import { Spinner } from '../../components/ui/Spinner.jsx';
import { CodeChip } from '../../components/ui/Table.jsx';
import { TextField } from '../../components/ui/TextField.jsx';
import { useApiData } from '../../hooks/useApiData.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { formatDateTime } from '../../utils/format.js';
import { confirmMfa, disableMfa, fetchMfaStatus, replaceRecoveryCodes, startMfaSetup } from '../auth/authApi.js';
import { ReauthCancelled } from '../auth/reauthStore.js';
import { useReauth } from '../auth/useReauth.jsx';

const loadStatus = (signal) => fetchMfaStatus(signal);

/** /me/two-step — two-step sign-in with an authenticator app (5D-1, D-90; optional, for Admins). */
export function TwoStepPage() {
  useDocumentTitle('Two-step sign-in');
  const { data: status, error, loading, reload } = useApiData(loadStatus);
  // Recovery codes are shown once, right after they are made.
  const [codes, setCodes] = useState(null);

  return (
    <>
      <PageHeader
        title="Two-step sign-in"
        description="After your password, OlivePulse also asks for a code from an authenticator app on your phone. Someone who learns your password still cannot sign in."
      />
      {loading && !status && <Spinner />}
      {error && <Alert tone="error">{error.message}</Alert>}
      {status && (
        <div className="op-page">
          {codes && (
            <RecoveryCodes
              codes={codes}
              onDone={() => {
                setCodes(null);
                reload();
              }}
            />
          )}
          {!codes && !status.available && <Alert tone="info">Two-step sign-in is available for Admin accounts.</Alert>}
          {!codes && status.available && !status.keyConfigured && !status.enabled && (
            <Alert tone="warning" title="Not available yet">
              MFA_SECRET_KEY is missing in server/.env. Ask the administrator of the server to add it.
            </Alert>
          )}
          {!codes && status.available && status.keyConfigured && !status.enabled && <SetUp onDone={setCodes} />}
          {!codes && status.enabled && <Enabled status={status} onCodes={setCodes} onOff={reload} />}
        </div>
      )}
    </>
  );
}

function SetUp({ onDone }) {
  const { run, dialog } = useReauth();
  const [setup, setSetup] = useState(null);
  const [code, setCode] = useState('');
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  const start = async () => {
    setBusy(true);
    setError(null);
    try {
      const { data } = await run((token) => startMfaSetup(token));
      setSetup(data);
    } catch (err) {
      if (!(err instanceof ReauthCancelled)) setError(err.message);
    }
    setBusy(false);
  };

  const confirm = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const { data } = await confirmMfa(code.trim());
      onDone(data.recoveryCodes);
    } catch (err) {
      setError(err.fieldErrors?.code ?? err.message);
      setCode('');
    }
    setBusy(false);
  };

  if (!setup) {
    return (
      <Panel title="Turn on two-step sign-in" icon={ShieldCheck}>
        <div className="flex flex-col gap-4">
          <p className="text-ink">
            You need an authenticator app on your phone, for example Microsoft Authenticator or Google Authenticator.
            Turning it on asks for your password.
          </p>
          {error && <Alert tone="error">{error}</Alert>}
          <div>
            <Button icon={ShieldCheck} loading={busy} onClick={start}>
              Turn on two-step sign-in
            </Button>
          </div>
        </div>
        {dialog}
      </Panel>
    );
  }

  return (
    <Panel title="Connect your authenticator app" icon={Smartphone}>
      <form onSubmit={confirm} noValidate className="flex flex-col gap-4">
        <ol className="flex list-decimal flex-col gap-3 pl-5 text-ink">
          <li>
            In the app, add an account and scan this QR code.
            <img
              src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(setup.qrSvg)}`}
              alt="QR code to add OlivePulse to your authenticator app"
              className="mt-2 size-44 rounded-md border border-line bg-paper p-1"
            />
          </li>
          <li>
            Cannot scan? Type this key instead:
            <span className="mt-1 block">
              <CodeChip>{setup.secret}</CodeChip>
            </span>
          </li>
          <li>Enter the 6-digit code the app now shows for OlivePulse.</li>
        </ol>
        <div className="max-w-xs">
          <TextField
            label="Code from the app"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            error={error}
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            placeholder="123456"
          />
        </div>
        <div>
          <Button type="submit" icon={KeyRound} loading={busy}>
            Confirm and turn on
          </Button>
        </div>
      </form>
    </Panel>
  );
}

/** The recovery codes, shown once: copy or download them, then confirm they are saved. */
function RecoveryCodes({ codes, onDone }) {
  const [saved, setSaved] = useState(false);
  const [copied, setCopied] = useState(false);
  const text = `OlivePulse recovery codes — each works once\n\n${codes.join('\n')}\n`;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };
  const download = () => {
    const url = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'olivepulse-recovery-codes.txt';
    link.click();
    URL.revokeObjectURL(url);
  };
  return (
    <Panel title="Save your recovery codes" icon={KeyRound}>
      <div className="flex flex-col gap-4">
        <Alert tone="warning" title="Shown only now">
          If you lose your phone, each of these codes lets you sign in once. Keep them somewhere safe, away from your
          phone — for example in a password manager.
        </Alert>
        <ul className="grid grid-cols-2 gap-2 sm:grid-cols-5" aria-label="Recovery codes">
          {codes.map((code) => (
            <li key={code}>
              <CodeChip>{code}</CodeChip>
            </li>
          ))}
        </ul>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" icon={Copy} onClick={copy}>
            {copied ? 'Copied' : 'Copy'}
          </Button>
          <Button variant="secondary" icon={Download} onClick={download}>
            Download as a text file
          </Button>
        </div>
        <Checkbox label="I have saved these codes" checked={saved} onChange={setSaved} />
        <div>
          <Button disabled={!saved} onClick={onDone}>
            Done
          </Button>
        </div>
      </div>
    </Panel>
  );
}

function Enabled({ status, onCodes, onOff }) {
  const { run, dialog } = useReauth();
  const [code, setCode] = useState('');
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(null);

  const act = async (kind) => {
    if (!code.trim()) {
      setError('Enter a code from your app (or a recovery code) first.');
      return;
    }
    setBusy(kind);
    setError(null);
    try {
      if (kind === 'off') {
        await run((token) => disableMfa(code.trim(), token));
        onOff();
      } else {
        const { data } = await run((token) => replaceRecoveryCodes(code.trim(), token));
        onCodes(data.recoveryCodes);
      }
    } catch (err) {
      if (!(err instanceof ReauthCancelled)) setError(err.fieldErrors?.code ?? err.message);
      setCode('');
    }
    setBusy(null);
  };

  return (
    <>
      <Panel title="Two-step sign-in is on" icon={ShieldCheck}>
        <DetailList
          items={[
            { label: 'Status', value: <Badge tone="success">On</Badge> },
            { label: 'Since', value: formatDateTime(status.enabledAt) },
            {
              label: 'Recovery codes left',
              value:
                status.recoveryCodesLeft <= 2 ? (
                  <span className="font-medium text-warning-text">{status.recoveryCodesLeft} — make new ones soon</span>
                ) : (
                  status.recoveryCodesLeft
                ),
            },
          ]}
        />
      </Panel>
      <Panel title="Change" icon={KeyRound}>
        <div className="flex flex-col gap-4">
          <p className="text-ink-muted">Both actions ask for a current code (or a recovery code) and your password.</p>
          <div className="max-w-xs">
            <TextField
              label="Code from the app or a recovery code"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              error={error}
              autoComplete="one-time-code"
              maxLength={20}
            />
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" icon={RefreshCw} loading={busy === 'codes'} onClick={() => act('codes')}>
              Make new recovery codes
            </Button>
            <Button variant="danger" icon={ShieldOff} loading={busy === 'off'} onClick={() => act('off')}>
              Turn off two-step sign-in
            </Button>
          </div>
        </div>
      </Panel>
      {dialog}
    </>
  );
}
