import PDFDocument from 'pdfkit';

/**
 * A printable report table (Stage 14B, row 182): landscape A4, a title and subtitle, the column headings repeated on
 * every page, page numbers and an optional totals row. Uses the built-in Helvetica (no ₹ sign: amounts are plain
 * numbers, like the payslip). `columns`: [{ key, header, width (share), align? }]; `rows`: plain objects.
 * @returns {Promise<Buffer>}
 */
export function buildTablePdf({ title, subtitle, columns, rows, totals = null, footnote = null }) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      layout: 'landscape',
      margin: 36,
      bufferPages: true,
      info: { Title: title },
    });
    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const left = doc.page.margins.left;
    const width = doc.page.width - left - doc.page.margins.right;
    const share = columns.reduce((s, c) => s + (c.width ?? 1), 0);
    const widths = columns.map((c) => ((c.width ?? 1) / share) * width);
    const bottom = doc.page.height - doc.page.margins.bottom - 20;
    const pageNumberY = doc.page.height - doc.page.margins.bottom - 8;
    const text = (value) => (value === null || value === undefined ? '' : String(value));

    const header = (first) => {
      if (first) {
        doc.font('Helvetica-Bold').fontSize(14).text(title, left, doc.page.margins.top, { width });
        if (subtitle) doc.font('Helvetica').fontSize(9).fillColor('#444444').text(subtitle, { width });
        doc.fillColor('#000000').moveDown(0.6);
      }
      const y = doc.y;
      doc.font('Helvetica-Bold').fontSize(8);
      let x = left;
      const h = Math.max(...columns.map((c, i) => doc.heightOfString(c.header, { width: widths[i] - 6 }))) + 6;
      doc.rect(left, y, width, h).fill('#EEEEEE').fillColor('#000000');
      columns.forEach((c, i) => {
        doc.text(c.header, x + 3, y + 3, { width: widths[i] - 6, align: c.align ?? 'left' });
        x += widths[i];
      });
      doc.y = y + h;
    };

    const line = (row, bold = false) => {
      doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(8);
      const h = Math.max(...columns.map((c, i) => doc.heightOfString(text(row[c.key]), { width: widths[i] - 6 }))) + 5;
      if (doc.y + h > bottom) {
        doc.addPage();
        doc.y = doc.page.margins.top;
        header(false);
        doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(8);
      }
      const y = doc.y;
      let x = left;
      columns.forEach((c, i) => {
        doc.text(text(row[c.key]), x + 3, y + 2.5, { width: widths[i] - 6, align: c.align ?? 'left' });
        x += widths[i];
      });
      doc
        .moveTo(left, y + h)
        .lineTo(left + width, y + h)
        .lineWidth(0.3)
        .strokeColor('#CCCCCC')
        .stroke();
      doc.y = y + h;
    };

    header(true);
    if (rows.length === 0)
      doc
        .font('Helvetica')
        .fontSize(9)
        .text('No rows for this selection.', left, doc.y + 6);
    for (const row of rows) line(row, Boolean(row._bold));
    if (totals) line(totals, true);
    if (footnote)
      doc
        .font('Helvetica')
        .fontSize(7)
        .fillColor('#555555')
        .text(footnote, left, doc.y + 6, { width });

    const range = doc.bufferedPageRange();
    for (let i = range.start; i < range.start + range.count; i += 1) {
      doc.switchToPage(i);
      const keep = doc.page.margins.bottom;
      doc.page.margins.bottom = 0; // the page number sits in the margin: never start a new page for it
      doc
        .font('Helvetica')
        .fontSize(7)
        .fillColor('#777777')
        .text(`Page ${i + 1} of ${range.count} · OlivePulse`, left, pageNumberY, {
          width,
          align: 'right',
          lineBreak: false,
        });
      doc.page.margins.bottom = keep;
    }
    doc.end();
  });
}
