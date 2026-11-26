import PDFDocument from 'pdfkit';

/**
 * Builds the payslip PDF (row 163): entity name, logo and address, the person, payable days, every earning and
 * deduction with its amount, totals and net pay. Uses the PDF's built-in Helvetica font, which has no ₹ sign, so
 * amounts are written as "Rs. 1,23,456.00".
 */

const money = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const rs = (n) => `Rs. ${money.format(Number(n ?? 0))}`;
const INK = '#0f172a';
const MUTED = '#475569';
const LINE = '#cbd5e1';
const ACCENT = '#1d4ed8';

/** @returns {Promise<Buffer>} */
export function buildPayslipPdf(slip) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      margin: 48,
      info: { Title: `Payslip ${slip.monthLabel}`, Author: slip.entity.name },
    });
    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const left = doc.page.margins.left;
    const width = doc.page.width - left - doc.page.margins.right;

    // Header: logo, entity, title.
    let y = doc.y;
    if (slip.entity.logo) {
      try {
        doc.image(slip.entity.logo, left, y, { fit: [72, 48] });
      } catch {
        // A logo the PDF library cannot read is left out rather than failing the payslip.
      }
    }
    const textLeft = slip.entity.logo ? left + 84 : left;
    doc
      .fillColor(INK)
      .font('Helvetica-Bold')
      .fontSize(15)
      .text(slip.entity.name, textLeft, y, { width: width - 200 });
    if (slip.entity.address)
      doc
        .font('Helvetica')
        .fontSize(8.5)
        .fillColor(MUTED)
        .text(slip.entity.address, { width: width - 200 });
    doc
      .font('Helvetica-Bold')
      .fontSize(13)
      .fillColor(ACCENT)
      .text('PAYSLIP', left + width - 190, y, { width: 190, align: 'right' })
      .font('Helvetica')
      .fontSize(10)
      .fillColor(INK)
      .text(slip.monthLabel, { width: 190, align: 'right' })
      .fontSize(8)
      .fillColor(MUTED)
      .text(`${slip.period}`, { width: 190, align: 'right' });
    y = Math.max(doc.y, y + 56) + 10;
    doc
      .moveTo(left, y)
      .lineTo(left + width, y)
      .strokeColor(LINE)
      .lineWidth(1)
      .stroke();

    // Person details in two columns.
    y += 10;
    const details = [
      ['Name', slip.employee.name],
      ['Employee code', slip.employee.code],
      ['PAN', slip.employee.pan ?? '—'],
      ['UAN', slip.employee.uan ?? '—'],
      ['Bank account', slip.employee.bank ?? '—'],
      ['Days paid', `${slip.payableDays} of ${slip.periodDays}`],
      ['Loss of pay days', String(slip.lopDays)],
      ['Payslip version', String(slip.version)],
    ];
    const half = width / 2;
    details.forEach(([label, value], i) => {
      const x = left + (i % 2) * half;
      const rowY = y + Math.floor(i / 2) * 16;
      doc.font('Helvetica').fontSize(8.5).fillColor(MUTED).text(label, x, rowY, { width: 95 });
      doc
        .font('Helvetica-Bold')
        .fillColor(INK)
        .text(value, x + 95, rowY, { width: half - 105 });
    });
    y += Math.ceil(details.length / 2) * 16 + 12;

    // Earnings and deductions side by side.
    const col = (title, lines, x, total, totalLabel) => {
      let cy = y;
      doc.rect(x, cy, half - 8, 18).fill('#eff6ff');
      doc
        .fillColor(INK)
        .font('Helvetica-Bold')
        .fontSize(9)
        .text(title, x + 6, cy + 5, { width: half - 100 });
      doc.text('Amount', x, cy + 5, { width: half - 14, align: 'right' });
      cy += 24;
      doc.font('Helvetica').fontSize(8.5);
      for (const line of lines) {
        const h = doc.heightOfString(line.label, { width: half - 120 });
        doc.fillColor(INK).text(line.label, x + 6, cy, { width: half - 120 });
        doc.text(rs(line.amount), x, cy, { width: half - 14, align: 'right' });
        cy += Math.max(h, 11) + 3;
      }
      return { bottom: cy, total, totalLabel, x };
    };
    const a = col('Earnings', slip.earnings, left, slip.gross, 'Gross earnings');
    const b = col('Deductions', slip.deductions, left + half + 8, slip.totalDeductions, 'Total deductions');
    y = Math.max(a.bottom, b.bottom) + 4;
    for (const c of [a, b]) {
      doc
        .moveTo(c.x, y)
        .lineTo(c.x + half - 8, y)
        .strokeColor(LINE)
        .stroke();
      doc
        .font('Helvetica-Bold')
        .fontSize(9)
        .fillColor(INK)
        .text(c.totalLabel, c.x + 6, y + 5, { width: half - 120 });
      doc.text(rs(c.total), c.x, y + 5, { width: half - 14, align: 'right' });
    }
    y += 26;

    // Net pay.
    doc.rect(left, y, width, 30).fill(ACCENT);
    doc
      .fillColor('#ffffff')
      .font('Helvetica-Bold')
      .fontSize(12)
      .text('Net pay', left + 10, y + 9);
    doc.text(rs(slip.netPay), left, y + 9, { width: width - 10, align: 'right' });
    y += 42;
    if (slip.rounding) {
      doc
        .fillColor(MUTED)
        .font('Helvetica')
        .fontSize(8)
        .text(`Net pay rounded by ${rs(slip.rounding)}.`, left, y);
      y += 14;
    }

    // Employer contributions (not deducted).
    if (slip.employer.length) {
      doc
        .fillColor(INK)
        .font('Helvetica-Bold')
        .fontSize(9)
        .text('Employer contributions (not deducted from pay)', left, y);
      y += 14;
      doc.font('Helvetica').fontSize(8.5);
      for (const line of slip.employer) {
        doc.fillColor(INK).text(line.label, left + 6, y, { width: width - 140 });
        doc.text(rs(line.amount), left, y, { width: width - 6, align: 'right' });
        y += 13;
      }
    }

    doc
      .fillColor(MUTED)
      .font('Helvetica')
      .fontSize(7.5)
      .text(
        `Computer-generated payslip, published ${slip.publishedOn}. It needs no signature.`,
        left,
        doc.page.height - doc.page.margins.bottom - 12,
        { width, align: 'center' },
      );
    doc.end();
  });
}
