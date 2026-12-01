import {
  BadRequestException,
  ConflictException,
  Injectable,
} from '@nestjs/common';
import { join } from 'path';
import PDFDocument from 'pdfkit';
import {
  KundliPdfService,
  type GenerateSavedKundliPdfInput,
} from './kundli-pdf.service';
import { validateProfessionalKundliReport } from './professional-kundli-report.validator';
import { writeProfessionalPdf } from './professional-pdf';

/** Customer-only composition; the existing professional renderer is read-only. */
@Injectable()
export class CustomerPersonalKundliPdfService {
  constructor(private readonly original: KundliPdfService) {}
  async generateProfileKundliPdf(
    input: GenerateSavedKundliPdfInput & { profileId: string },
  ): Promise<Buffer> {
    if (!['en', 'hi'].includes(input.lang))
      throw new BadRequestException('PDF layout supports English and Hindi');
    const analysis = input.report.analysis as
      | Record<string, unknown>
      | undefined;
    const fields = [
      ['character', 'Character', 'स्वभाव'],
      ['career', 'Career', 'करियर'],
      ['finance', 'Finance', 'वित्त'],
      ['health', 'Health', 'स्वास्थ्य'],
      ['marriage', 'Marriage and relationships', 'विवाह और संबंध'],
      ['d1Explanation', 'Birth chart interpretation', 'जन्म कुंडली व्याख्या'],
      ['d9Explanation', 'Navamsa interpretation', 'नवांश व्याख्या'],
      ['transit', 'Transit interpretation', 'गोचर व्याख्या'],
    ];
    const available = fields.filter(
      ([key]) => typeof analysis?.[key] === 'string' && analysis[key].trim(),
    );
    if (!available.length) return this.original.generateProfileKundliPdf(input);
    if (!validateProfessionalKundliReport(input.report).valid)
      throw new ConflictException('This saved chart is incomplete');
    const doc = new PDFDocument({
      size: 'A4',
      margins: { top: 48, bottom: 55, left: 48, right: 48 },
      bufferPages: true,
      info: {
        Title: 'Astro Soul Path Personal Kundli',
        Author: 'Astro Soul Path',
      },
    });
    doc.registerFont(
      'AspUnicode',
      join(
        process.cwd(),
        'assets',
        'fonts',
        input.lang === 'hi' ? 'NotoSansDevanagari.ttf' : 'NotoSans.ttf',
      ),
    );
    doc.font('AspUnicode');
    const chunks: Buffer[] = [];
    doc.on('data', (part: Buffer) => chunks.push(Buffer.from(part)));
    const completed = new Promise<Buffer>((resolve, reject) => {
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);
    });
    writeProfessionalPdf(doc, input);
    const before = doc.bufferedPageRange();
    doc.switchToPage(before.start + before.count - 1);
    doc.addPage();
    doc
      .fillColor('#0B1026')
      .fontSize(20)
      .text(
        input.lang === 'hi'
          ? 'विस्तृत व्यक्तिगत मार्गदर्शन'
          : 'Detailed personal guidance',
      );
    doc.moveDown();
    doc
      .fontSize(9)
      .text(
        input.lang === 'hi'
          ? 'यह मार्गदर्शन सहेजी गई कुंडली से लिया गया है। भाषा मूल सहेजी गई व्याख्या के अनुसार है।'
          : 'This guidance is taken from your saved chart. Interpretations remain in their recorded language.',
      );
    doc.moveDown();
    for (const [key, en, hi] of available) {
      if (doc.y > 680) doc.addPage();
      doc
        .fillColor('#0B1026')
        .fontSize(13)
        .text(input.lang === 'hi' ? hi : en);
      doc.moveDown(0.4);
      doc
        .fillColor('#263850')
        .fontSize(10)
        .text(String(analysis?.[key]), { lineGap: 3 });
      doc.moveDown();
    }
    const remedies = analysis?.remedies;
    if (Array.isArray(remedies) && remedies.length) {
      if (doc.y > 680) doc.addPage();
      doc
        .fontSize(13)
        .text(
          input.lang === 'hi'
            ? 'वैकल्पिक पारंपरिक सुझाव'
            : 'Optional traditional suggestions',
        );
      for (const remedy of remedies) {
        if (typeof remedy === 'string' && remedy.trim()) {
          doc.moveDown(0.4);
          doc.fontSize(10).text(remedy, { lineGap: 3 });
        }
      }
    }
    const range = doc.bufferedPageRange();
    for (let i = range.start; i < range.start + range.count; i++) {
      doc.switchToPage(i);
      const bottom = doc.page.margins.bottom;
      doc.page.margins.bottom = 0;
      doc.save().rect(40, 798, 520, 25).fill('white').restore();
      doc
        .fillColor('#B58A12')
        .fontSize(8)
        .text('ASTRO SOUL PATH  |  ' + (i + 1) + ' / ' + range.count, 48, 804, {
          width: 499,
          align: 'center',
          lineBreak: false,
        });
      doc.page.margins.bottom = bottom;
    }
    doc.end();
    return completed;
  }
}
