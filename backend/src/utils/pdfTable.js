// Tablo biçiminde PDF rapor (yatay A4). Türkçe karakterler için DejaVu Sans gömülür;
// PDF'in standart yazı tipleri ğ, ş, ı, İ harflerini içermez.
const PDFDocument = require('pdfkit');

const FONT_REGULAR = require.resolve('dejavu-fonts-ttf/ttf/DejaVuSans.ttf');
const FONT_BOLD = require.resolve('dejavu-fonts-ttf/ttf/DejaVuSans-Bold.ttf');

const MARGIN = 36;
const FONT_SIZE = 8;
const HEADER_SIZE = 8;
const CELL_PADDING = 3;

// columns: [{ header, width (oran) }], rows: [[metin, ...]] -> Promise<Buffer>
function buildPdf({ title, subtitle, columns, rows, footer }) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      layout: 'landscape',
      margin: MARGIN,
      bufferPages: true,
      info: { Title: title, Producer: 'Smart Office AOS' },
    });
    const chunks = [];
    doc.on('data', (chunk) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    doc.registerFont('regular', FONT_REGULAR);
    doc.registerFont('bold', FONT_BOLD);

    const usable = doc.page.width - MARGIN * 2;
    const totalWeight = columns.reduce((sum, column) => sum + (column.width ?? 1), 0);
    const widths = columns.map((column) => (usable * (column.width ?? 1)) / totalWeight);

    doc.font('bold').fontSize(14).text(title, { align: 'left' });
    if (subtitle) doc.font('regular').fontSize(9).fillColor('#475569').text(subtitle).fillColor('black');
    doc.moveDown(0.8);

    const rowHeight = (values, font, size) => {
      doc.font(font).fontSize(size);
      return (
        Math.max(
          ...values.map((value, index) =>
            doc.heightOfString(String(value ?? ''), { width: widths[index] - CELL_PADDING * 2 })
          )
        ) +
        CELL_PADDING * 2
      );
    };

    const drawRow = (values, { font, size, fill }) => {
      const height = rowHeight(values, font, size);
      if (doc.y + height > doc.page.height - MARGIN - 14) {
        doc.addPage();
        drawHeader();
      }
      const top = doc.y;
      if (fill) doc.rect(MARGIN, top, usable, height).fill(fill).fillColor('black');
      let x = MARGIN;
      doc.font(font).fontSize(size);
      values.forEach((value, index) => {
        doc.text(String(value ?? ''), x + CELL_PADDING, top + CELL_PADDING, {
          width: widths[index] - CELL_PADDING * 2,
        });
        x += widths[index];
      });
      doc
        .moveTo(MARGIN, top + height)
        .lineTo(MARGIN + usable, top + height)
        .lineWidth(0.3)
        .strokeColor('#cbd5e1')
        .stroke();
      doc.x = MARGIN;
      doc.y = top + height;
    };

    function drawHeader() {
      drawRow(
        columns.map((column) => column.header),
        { font: 'bold', size: HEADER_SIZE, fill: '#e2e8f0' }
      );
    }

    drawHeader();
    if (rows.length === 0) {
      doc.moveDown(0.5).font('regular').fontSize(9).text('Bu aralıkta kayıt yok.');
    }
    rows.forEach((values) => drawRow(values, { font: 'regular', size: FONT_SIZE }));

    // Sayfa numaraları ve alt bilgi
    const range = doc.bufferedPageRange();
    for (let index = 0; index < range.count; index += 1) {
      doc.switchToPage(range.start + index);
      // Alt boşluğa yazarken pdfkit yeni sayfa açmasın
      doc.page.margins.bottom = 0;
      const label = `${footer ? `${footer} · ` : ''}Sayfa ${index + 1} / ${range.count}`;
      doc
        .font('regular')
        .fontSize(7)
        .fillColor('#64748b')
        .text(label, MARGIN, doc.page.height - MARGIN + 6, { width: usable, align: 'right', lineBreak: false });
    }

    doc.end();
  });
}

module.exports = { buildPdf };
