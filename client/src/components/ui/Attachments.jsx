import { useId, useRef, useState } from 'react';
import { Download, FileImage, FileText, Paperclip, Trash2 } from './symbols.jsx';
import { formatDateTime } from '../../utils/format.js';
import { Alert } from './Alert.jsx';
import { Button } from './Button.jsx';
import { Dialog } from './Dialog.jsx';
import { TextAreaField } from './TextAreaField.jsx';
import { ICON } from './iconSizes.js';
import { ATTACH_ACCEPT, checkLocalFile, formatBytes } from './attachmentRules.js';

const iconFor = (mimeType = '') => (mimeType.startsWith('image/') ? FileImage : FileText);

/**
 * "Add files" button: opens the browser's file chooser and hands the chosen files over. It is a real button;
 * the file input itself is hidden.
 */
export function FilePicker({ onPick, disabled = false, loading = false, label = 'Add files', multiple = true }) {
  const input = useRef(null);
  return (
    <>
      <input
        ref={input}
        type="file"
        accept={ATTACH_ACCEPT}
        multiple={multiple}
        hidden
        onChange={(event) => {
          const files = [...event.target.files];
          event.target.value = '';
          if (files.length > 0) onPick(files);
        }}
      />
      <Button
        variant="secondary"
        icon={Paperclip}
        onClick={() => input.current.click()}
        disabled={disabled}
        loading={loading}
      >
        {label}
      </Button>
    </>
  );
}

/**
 * A list of attached files. A file with `href` opens or downloads it (pictures open in a new tab, other files are
 * downloaded); `onRemove` adds a remove button for files whose `canRemove` is true.
 * @param {{ files: { id: string|number, name: string, byteSize: number, mimeType?: string, createdAt?: string,
 *           uploadedBy?: string, href?: string, canRemove?: boolean }[], onRemove?: (file: object) => void,
 *           removingId?: string|number|null, emptyText?: string }} props
 */
export function FileList({ files, onRemove, removingId = null, emptyText = 'No files.' }) {
  if (files.length === 0) return <p className="text-small text-ink-muted">{emptyText}</p>;
  return (
    <ul className="flex flex-col divide-y divide-line rounded-xl border border-line">
      {files.map((file) => {
        const Icon = iconFor(file.mimeType);
        const details = [formatBytes(file.byteSize), file.uploadedBy, file.createdAt && formatDateTime(file.createdAt)]
          .filter(Boolean)
          .join(' · ');
        return (
          <li key={file.id} className="flex items-center gap-3 px-3 py-2">
            <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-surface-alt text-ink-muted">
              <Icon size={ICON.nav} aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
              {file.href ? (
                <a
                  href={file.href}
                  target={file.mimeType?.startsWith('image/') ? '_blank' : undefined}
                  rel="noopener noreferrer"
                  className="flex items-center gap-1 truncate font-medium text-primary max-sm:min-h-touch underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                >
                  <span className="truncate">{file.name}</span>
                  <Download size={ICON.inline} className="shrink-0" aria-hidden="true" />
                </a>
              ) : (
                <p className="truncate font-medium text-ink">{file.name}</p>
              )}
              <p className="truncate text-small text-ink-muted">{details}</p>
            </div>
            {onRemove && file.canRemove && (
              <Button
                variant="ghost"
                iconOnly
                icon={Trash2}
                label={`Remove ${file.name}`}
                loading={removingId === file.id}
                onClick={() => onRemove(file)}
              />
            )}
          </li>
        );
      })}
    </ul>
  );
}

/**
 * Files of a saved task or report: the list, "Add files" and removing (with a reason when an Admin removes
 * someone else's file, D-109). Uploads go one by one; each error is shown and the others carry on.
 * @param {{ files: object[], canAdd: boolean, max: number, onUpload: (file: File) => Promise<void>,
 *           onRemove: (file: object, reason?: string) => Promise<void>, hint?: string }} props
 */
export function AttachmentsEditor({ files, canAdd, max, onUpload, onRemove, hint }) {
  const [errors, setErrors] = useState([]);
  const [busy, setBusy] = useState(false);
  const [removingId, setRemovingId] = useState(null);
  const [asking, setAsking] = useState(null);
  const [reason, setReason] = useState('');
  const reasonId = useId();
  const room = Math.max(0, max - files.length);

  const upload = async (picked) => {
    const problems = [];
    const allowed = [];
    for (const file of picked) {
      const problem = checkLocalFile(file);
      if (problem) problems.push(problem);
      else allowed.push(file);
    }
    if (allowed.length > room) {
      problems.push(`Only ${max} files are allowed here; ${allowed.length - room} were not added.`);
      allowed.length = room;
    }
    setBusy(true);
    for (const file of allowed) {
      try {
        await onUpload(file);
      } catch (error) {
        problems.push(`${file.name}: ${error.details?.[0]?.message ?? error.message}`);
      }
    }
    setBusy(false);
    setErrors(problems);
  };

  const remove = async (file, why) => {
    setRemovingId(file.id);
    try {
      await onRemove(file, why);
      setErrors([]);
    } catch (error) {
      setErrors([error.message]);
    } finally {
      setRemovingId(null);
    }
  };

  return (
    <div className="flex flex-col gap-3">
      {errors.length > 0 && (
        <Alert tone="error" title="Some files could not be changed">
          <ul className="list-disc pl-4">
            {errors.map((text) => (
              <li key={text}>{text}</li>
            ))}
          </ul>
        </Alert>
      )}
      <FileList
        files={files}
        onRemove={(file) => (file.removeNeedsReason ? (setReason(''), setAsking(file)) : remove(file))}
        removingId={removingId}
        emptyText="No files yet."
      />
      {canAdd && (
        <div className="flex flex-wrap items-center gap-3">
          <FilePicker onPick={upload} loading={busy} disabled={room === 0} />
          <p className="text-small text-ink-muted">
            {hint ?? `Up to ${max} files, 10 MB each: PDF, pictures, Word, Excel, PowerPoint, text or CSV.`}
          </p>
        </div>
      )}
      <Dialog
        open={asking !== null}
        onClose={() => setAsking(null)}
        title="Remove this file?"
        description={asking ? `${asking.name} was added by someone else. The reason is kept in the history.` : ''}
        footer={
          <>
            <Button variant="secondary" onClick={() => setAsking(null)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              icon={Trash2}
              disabled={!reason.trim()}
              onClick={() => {
                const file = asking;
                setAsking(null);
                remove(file, reason.trim());
              }}
            >
              Remove file
            </Button>
          </>
        }
      >
        <TextAreaField
          id={reasonId}
          label="Reason"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          maxLength={500}
        />
      </Dialog>
    </div>
  );
}
