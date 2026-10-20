import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { FileList } from './Attachments.jsx';
import { checkLocalFile, formatBytes } from './attachmentRules.js';

const file = (name, size, type = '') => new File([new Uint8Array(size)], name, { type });

describe('attachment rules (D-104, D-105)', () => {
  it('formats sizes', () => {
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(820 * 1024)).toBe('820 KB');
    expect(formatBytes(2.4 * 1024 * 1024)).toBe('2.4 MB');
    expect(formatBytes(10 * 1024 * 1024)).toBe('10 MB');
  });

  it('refuses types, empty and too large files before uploading', () => {
    expect(checkLocalFile(file('brief.PDF', 10))).toBeNull();
    expect(checkLocalFile(file('logo.svg', 10))).toMatch(/cannot be attached/);
    expect(checkLocalFile(file('README', 10))).toMatch(/cannot be attached/);
    expect(checkLocalFile(file('empty.txt', 0))).toMatch(/empty/);
    expect(checkLocalFile(file('big.pdf', 10 * 1024 * 1024 + 1))).toMatch(/larger than 10 MB/);
  });
});

describe('FileList', () => {
  it('links each file to its download and offers removing only where allowed', () => {
    const onRemove = vi.fn();
    render(
      <FileList
        files={[
          { id: 1, name: 'brief.pdf', byteSize: 2048, mimeType: 'application/pdf', href: '/x/1', canRemove: true },
          { id: 2, name: 'screen.png', byteSize: 100, mimeType: 'image/png', href: '/x/2', canRemove: false },
        ]}
        onRemove={onRemove}
      />,
    );
    expect(screen.getByRole('link', { name: 'brief.pdf' })).toHaveAttribute('href', '/x/1');
    // Pictures open in a new tab; other files are downloaded.
    expect(screen.getByRole('link', { name: 'screen.png' })).toHaveAttribute('target', '_blank');
    fireEvent.click(screen.getByRole('button', { name: 'Remove brief.pdf' }));
    expect(onRemove).toHaveBeenCalledWith(expect.objectContaining({ id: 1 }));
    expect(screen.queryByRole('button', { name: 'Remove screen.png' })).not.toBeInTheDocument();
  });

  it('says when there are no files', () => {
    render(<FileList files={[]} emptyText="No files yet." />);
    expect(screen.getByText('No files yet.')).toBeInTheDocument();
  });
});
