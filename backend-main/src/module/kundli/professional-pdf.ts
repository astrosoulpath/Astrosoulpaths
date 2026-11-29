import { join } from 'path';
import type { GenerateSavedKundliPdfInput } from './kundli-pdf.service';

type Placement = {
  house: number;
  name?: string;
  planet?: string;
  zodiac?: string;
};
type Chart = {
  houses?: Array<{ house: number; sign?: string; sign_name?: string }>;
  planets?: Placement[];
  [key: string]: unknown;
};
type Period = {
  lord: string;
  start: string;
  end: string;
  antardasha?: Period[];
};
type Calculation = {
  ascendant?: { sign?: string };
  metadata?: unknown;
  birthChart: Chart;
  navamsaChart: Chart;
  planetaryPositions?: Array<{ name: string; [key: string]: unknown }>;
  panchang?: unknown;
  dasha?: { birth?: unknown; timeline?: Period[] };
  ashtakavarga?: {
    signs?: string[];
    bhinna?: Array<{ planet: string; bindus: number[]; total: number }>;
    sarvashtakavarga?: { bindus: number[]; total: number };
  };
  analysis?: Record<string, unknown>;
  extended?: { gemSuggestion?: unknown };
  yogas?: unknown;
  dosha?: { mangal?: unknown };
};
function isPlacement(value: unknown): value is Placement {
  return (
    !!value &&
    typeof value === 'object' &&
    'house' in value &&
    Number.isInteger(value.house)
  );
}

/** Presentation only: every value comes from the existing, validated provider. */
export function writeProfessionalPdf(
  doc: PDFKit.PDFDocument,
  input: GenerateSavedKundliPdfInput,
): void {
  const hi = input.lang === 'hi';
  const tr = (en: string, hindi: string) => (hi ? hindi : en);
  const navy = '#101E38',
    gold = '#9B752A',
    ink = '#24334B';
  const report = input.report as Calculation;
  const entries: Array<{ title: string; page: number }> = [];
  const pageNumber = () => doc.bufferedPageRange().count;
  const hindi: Record<string, string> = {
    Ashwini: 'अश्विनी',
    Bharani: 'भरणी',
    Krittika: 'कृत्तिका',
    Rohini: 'रोहिणी',
    Mrigashira: 'मृगशिरा',
    Ardra: 'आर्द्रा',
    Punarvasu: 'पुनर्वसु',
    Pushya: 'पुष्य',
    Ashlesha: 'आश्लेषा',
    Magha: 'मघा',
    Purva: 'पूर्व',
    Uttara: 'उत्तर',
    Phalguni: 'फाल्गुनी',
    Hasta: 'हस्त',
    Chitra: 'चित्रा',
    Swati: 'स्वाती',
    Vishakha: 'विशाखा',
    Anuradha: 'अनुराधा',
    Jyeshtha: 'ज्येष्ठा',
    Mula: 'मूल',
    Ashadha: 'आषाढ़ा',
    Shravana: 'श्रवण',
    Dhanishta: 'धनिष्ठा',
    Shatabhisha: 'शतभिषा',
    Bhadrapada: 'भाद्रपदा',
    Revati: 'रेवती',
    Sun: 'सूर्य',
    Moon: 'चंद्र',
    Mercury: 'बुध',
    Venus: 'शुक्र',
    Mars: 'मंगल',
    Jupiter: 'गुरु',
    Saturn: 'शनि',
    Rahu: 'राहु',
    Ketu: 'केतु',
    Ascendant: 'लग्न',
    Aries: 'मेष',
    Taurus: 'वृषभ',
    Gemini: 'मिथुन',
    Cancer: 'कर्क',
    Leo: 'सिंह',
    Virgo: 'कन्या',
    Libra: 'तुला',
    Scorpio: 'वृश्चिक',
    Sagittarius: 'धनु',
    Capricorn: 'मकर',
    Aquarius: 'कुंभ',
    Pisces: 'मीन',
    longitude: 'देशांतर',
    degree: 'अंश',
    sign: 'राशि',
    house: 'भाव',
    nakshatra: 'नक्षत्र',
    nakshatra_pada: 'नक्षत्र चरण',
    retro: 'वक्री',
    true: 'हाँ',
    false: 'नहीं',
    Mahadasha: 'महादशा',
    Antardasha: 'अंतर्दशा',
    total: 'योग',
    engine: 'इंजन',
    zodiac: 'राशिचक्र',
    ayanamsha: 'अयनांश',
    houseSystem: 'भाव प्रणाली',
    calculatedUtc: 'गणना यूटीसी',
    generatedCharts: 'उपलब्ध चार्ट',
    nakshatraNumber: 'नक्षत्र संख्या',
    nakshatraLord: 'नक्षत्र स्वामी',
    elapsedFraction: 'व्यतीत अंश',
    remainingFraction: 'शेष अंश',
    remainingYears: 'शेष वर्ष',
    tithi: 'तिथि',
    vara: 'वार',
    yoga: 'योग',
    karana: 'करण',
    sunrise: 'सूर्योदय',
    sunset: 'सूर्यास्त',
    name: 'नाम',
    number: 'संख्या',
    present: 'उपस्थित',
    isManglik: 'मांगलिक',
    marsHouse: 'मंगल का भाव',
    reference: 'संदर्भ',
    Lagna: 'लग्न',
    doshaHouses: 'दोष भाव',
    severity: 'स्थिति',
    cancellationApplied: 'दोष निरस्तीकरण लागू',
    calculation: 'गणना',
  };
  const localized = (value: unknown) => {
    const result = String(value);
    return hi
      ? result.replace(/[A-Za-z_]+/g, (token) => hindi[token] ?? token)
      : result;
  };
  const text = (value: unknown) =>
    value === null || value === undefined
      ? tr('Not supplied', 'उपलब्ध नहीं')
      : localized(value);
  const room = (height: number) => {
    if (doc.y + height > 770) {
      doc.addPage();
      doc.y = 60;
    }
  };
  const heading = (en: string, hindi: string) => {
    doc.addPage();
    doc.y = 65;
    const title = tr(en, hindi);
    entries.push({ title, page: pageNumber() });
    doc.fillColor(gold).fontSize(10).text('ASTRO SOUL PATH', 48, doc.y);
    doc.moveDown().fillColor(navy).fontSize(19).text(title, { width: 499 });
    doc.moveDown(0.8);
  };
  const paragraph = (value: string) => {
    doc.fontSize(10);
    room(doc.heightOfString(value, { width: 499 }) + 18);
    doc.fillColor(ink).text(value, 48, doc.y, { width: 499, lineGap: 3 });
    doc.moveDown();
  };
  const row = (key: string, value: unknown) => {
    doc.fontSize(9);
    const left = doc.heightOfString(localized(key), { width: 145 });
    const right = doc.heightOfString(text(value), { width: 330 });
    const height = Math.max(left, right) + 16;
    room(height);
    const y = doc.y;
    doc.fillColor(gold).text(localized(key), 48, y, { width: 145 });
    doc.fillColor(ink).text(text(value), 205, y, { width: 330, lineGap: 1 });
    doc.y = y + height;
  };
  const flatten = (object: unknown, prefix = '', depth = 0) => {
    if (!object || typeof object !== 'object' || depth > 3) return;
    for (const [key, value] of Object.entries(object)) {
      if (value === null || value === undefined) continue;
      if (typeof value === 'object')
        flatten(value, `${prefix}${key} / `, depth + 1);
      else row(`${prefix}${key}`, value);
    }
  };
  doc.rect(0, 0, doc.page.width, doc.page.height).fill('#F8F5ED');
  doc.rect(0, 0, doc.page.width, 260).fill(navy);
  doc.image(
    join(process.cwd(), 'assets/branding/astro-soul-path.png'),
    48,
    45,
    { width: 85 },
  );
  doc
    .fillColor('#E2C278')
    .fontSize(22)
    .text('ASTRO SOUL PATH', 48, 155, { width: 499 });
  doc
    .fillColor('#FFFFFF')
    .fontSize(13)
    .text(tr('PROFESSIONAL VEDIC REPORT', 'व्यावसायिक वैदिक कुंडली'), 48, 200);
  doc.y = 310;
  doc.fillColor(navy).fontSize(25).text(input.name, 48, doc.y, { width: 499 });
  doc.moveDown();
  row(
    tr('Birth date and time', 'जन्म तिथि और समय'),
    `${input.dob}  ${input.tob}`,
  );
  row(tr('Birthplace', 'जन्म स्थान'), input.birthPlace);
  row(
    tr('Calculation', 'गणना'),
    tr(
      'Local Vedic / Sidereal / Lahiri / Whole-sign',
      'स्थानीय वैदिक / निरयण / लाहिरी / पूर्ण राशि भाव',
    ),
  );
  paragraph(
    tr(
      'Private report. Astrology is interpretive and does not guarantee outcomes. No medical, legal or financial advice.',
      'निजी रिपोर्ट। ज्योतिष व्याख्यात्मक है और परिणामों की गारंटी नहीं देता। यह चिकित्सा, कानूनी या वित्तीय सलाह नहीं है।',
    ),
  );
  doc.addPage();
  const contentsPage = pageNumber() - 1;
  heading('Birth and calculation settings', 'जन्म और गणना विवरण');
  for (const [key, value] of [
    [tr('Name', 'नाम'), input.name],
    [tr('Date', 'तिथि'), input.dob],
    [tr('Time', 'समय'), input.tob],
    [tr('Place', 'स्थान'), input.birthPlace],
    [
      tr('Coordinates', 'अक्षांश / देशांतर'),
      `${input.latitude}, ${input.longitude}`,
    ],
    [tr('UTC offset', 'यूटीसी अंतर'), input.timezone],
    [tr('Ascendant', 'लग्न'), report.ascendant?.sign],
  ])
    row(String(key), value);
  flatten(report.metadata);
  const chart = (value: Chart, en: string, hindi: string) => {
    heading(en, hindi);
    const x = 88,
      y = doc.y + 15,
      size = 420,
      mid = size / 2;
    doc.strokeColor(gold).lineWidth(1).rect(x, y, size, size).stroke();
    doc
      .moveTo(x, y)
      .lineTo(x + size, y + size)
      .moveTo(x + size, y)
      .lineTo(x, y + size)
      .stroke();
    doc
      .moveTo(x + mid, y)
      .lineTo(x + size, y + mid)
      .lineTo(x + mid, y + size)
      .lineTo(x, y + mid)
      .closePath()
      .stroke();
    // Fixed house geometry is display layout, never a calculation or a sign change.
    const centers = [
      [0.5, 0.25],
      [0.25, 0.08],
      [0.08, 0.25],
      [0.25, 0.5],
      [0.08, 0.75],
      [0.25, 0.92],
      [0.5, 0.75],
      [0.75, 0.92],
      [0.92, 0.75],
      [0.75, 0.5],
      [0.92, 0.25],
      [0.75, 0.08],
    ];
    const placements: Placement[] = Array.isArray(value.planets)
      ? value.planets
      : Object.values(value).filter(isPlacement);
    if (placements.length < 9)
      throw new Error('Validated chart placements are missing');
    for (let index = 0; index < 12; index++) {
      const house = value.houses?.find((h) => Number(h.house) === index + 1);
      const planets = placements.filter((p) => Number(p.house) === index + 1);
      const [cx, cy] = centers[index];
      const label = `${index + 1} / ${house?.sign ?? house?.sign_name ?? planets[0]?.zodiac ?? ''}\n${planets.map((p) => p.name ?? p.planet).join('\n')}`;
      doc
        .fillColor(ink)
        .fontSize(9)
        .text(localized(label), x + size * cx - 38, y + size * cy - 12, {
          width: 76,
          align: 'center',
          lineBreak: false,
        });
    }
    doc.y = y + size + 30;
    paragraph(
      tr(
        'House numbers are fixed; signs and planetary placements are supplied by the existing engine.',
        'भाव संख्या स्थिर हैं; राशियाँ और ग्रह स्थितियाँ मौजूदा गणना इंजन से प्राप्त हैं।',
      ),
    );
  };
  chart(report.birthChart, 'D1 — Rashi / Lagna', 'डी१ — राशि / लग्न');
  chart(report.navamsaChart, 'D9 — Navamsha', 'डी९ — नवांश');
  heading('Planetary positions', 'ग्रह स्थितियाँ');
  for (const planet of report.planetaryPositions ?? []) {
    room(165);
    doc.fillColor(navy).fontSize(12).text(text(planet.name), 48, doc.y);
    doc.moveDown(0.4);
    for (const key of [
      'longitude',
      'degree',
      'sign',
      'house',
      'nakshatra',
      'nakshatra_pada',
      'retro',
    ]) {
      if (planet[key] !== undefined)
        row(
          key,
          typeof planet[key] === 'object'
            ? JSON.stringify(planet[key])
            : planet[key],
        );
    }
  }
  heading('Panchang', 'पंचांग');
  flatten(report.panchang);
  heading('Vimshottari Dasha', 'विंशोत्तरी दशा');
  flatten(report.dasha?.birth);
  for (const period of report.dasha?.timeline ?? []) {
    row(`${period.lord} / Mahadasha`, `${period.start} — ${period.end}`);
    for (const antar of period.antardasha ?? [])
      row(`  ${antar.lord} / Antardasha`, `${antar.start} — ${antar.end}`);
  }
  heading('Ashtakavarga and Sarvashtakavarga', 'अष्टकवर्ग और सर्वाष्टकवर्ग');
  paragraph(localized((report.ashtakavarga?.signs ?? []).join(' / ')));
  for (const item of report.ashtakavarga?.bhinna ?? [])
    row(item.planet, `${item.bindus.join(' / ')}; total ${item.total}`);
  const sav = report.ashtakavarga?.sarvashtakavarga;
  if (sav)
    row('Sarvashtakavarga', `${sav.bindus.join(' / ')}; total ${sav.total}`);
  heading('Calculated Yogas and Manglik factors', 'गणितीय योग और मांगलिक कारक');
  flatten(report.yogas);
  heading('Manglik factors', 'मांगलिक कारक');
  flatten(report.dosha?.mangal);
  if (report.extended?.gemSuggestion) {
    heading('Traditional gemstone reference', 'पारंपरिक रत्न संदर्भ');
    paragraph(
      tr(
        'This existing Lagna-lord rule is traditional guidance, not a finalized personalized Remedy, a purchase recommendation or a guarantee. Individual suitability requires review.',
        'यह मौजूदा लग्न-स्वामी नियम पारंपरिक मार्गदर्शन है; यह अंतिम निजी उपाय, खरीद की सलाह या गारंटी नहीं है। व्यक्तिगत उपयुक्तता की समीक्षा आवश्यक है।',
      ),
    );
    flatten(report.extended.gemSuggestion);
  }
  heading('Report interpretation', 'रिपोर्ट की व्याख्या');
  paragraph(
    tr(
      'Interpretive text supplied with this authorized report is separate from numerical calculations. It is not a guarantee or professional financial advice.',
      'इस अधिकृत रिपोर्ट की व्याख्या संख्यात्मक गणनाओं से अलग है। यह परिणाम की गारंटी या व्यावसायिक वित्तीय सलाह नहीं है।',
    ),
  );
  const interpretationFields = [
    ['character', 'Character and tendencies', 'स्वभाव और प्रवृत्तियाँ'],
    ['career', 'Career and education', 'कार्य और शिक्षा'],
    ['marriage', 'Relationships', 'संबंध'],
    ['finance', 'Resources', 'संसाधन'],
    ['spiritual', 'Spiritual reflection', 'आध्यात्मिक चिंतन'],
  ];
  let available = 0;
  for (const [key, en, hindi] of interpretationFields) {
    const value = report.analysis?.[key];
    if (typeof value !== 'string' || !value.trim()) continue;
    room(65);
    row(tr(en, hindi), value);
    available++;
  }
  if (!available)
    paragraph(
      tr(
        'No personalized interpretation is supplied in this calculation dataset. No substitute prediction has been generated.',
        'इस गणना डेटा में निजी व्याख्या उपलब्ध नहीं है। कोई कृत्रिम भविष्यवाणी नहीं बनाई गई है।',
      ),
    );
  heading(
    'Coverage and interpretation boundaries',
    'उपलब्ध गणना और व्याख्या सीमाएँ',
  );
  paragraph(
    tr(
      'D1, D9, planetary positions, Panchang, Mahadasha, Antardasha and Ashtakavarga use the existing local engine. Independent Jagannatha Hora parity is not established.',
      'डी१, डी९, ग्रह स्थितियाँ, पंचांग, महादशा, अंतर्दशा और अष्टकवर्ग मौजूदा स्थानीय इंजन से हैं। स्वतंत्र जगन्नाथ होरा समानता स्थापित नहीं है।',
    ),
  );
  paragraph(
    tr(
      'Not supported by the existing engine: D2, D3, D4, D7, D10, D12, D16, D20, D24, D27, D30, D40, D45, D60, Bhava Chalit, Shadbala, Bhava Bala, combustion and Pratyantardasha. No empty charts or substitute values are supplied.',
      'मौजूदा इंजन में असमर्थित: डी२, डी३, डी४, डी७, डी१०, डी१२, डी१६, डी२०, डी२४, डी२७, डी३०, डी४०, डी४५, डी६०, भाव चलित, षड्बल, भाव बल, अस्त स्थिति और प्रत्यंतर दशा। खाली चार्ट या कृत्रिम मान नहीं दिए गए हैं।',
    ),
  );
  paragraph(
    tr(
      'Finalized, authorized Remedies remain available through the protected Remedies workflow. This calculation report does not invent personalized guidance or import another account’s advice.',
      'अंतिम स्वीकृत और अधिकृत उपाय सुरक्षित उपाय अनुभाग में उपलब्ध हैं। यह गणना रिपोर्ट निजी मार्गदर्शन नहीं गढ़ती और दूसरे खाते की सलाह शामिल नहीं करती।',
    ),
  );
  doc.switchToPage(contentsPage);
  doc.y = 65;
  doc.fillColor(navy).fontSize(22).text(tr('Contents', 'विषय सूची'), 48, doc.y);
  doc.moveDown();
  for (const entry of entries) row(entry.title, entry.page);
  const range = doc.bufferedPageRange();
  for (let i = 0; i < range.count; i++) {
    doc.switchToPage(i);
    const bottom = doc.page.margins.bottom;
    doc.page.margins.bottom = 0;
    doc
      .fillColor(gold)
      .fontSize(8)
      .text(`ASTRO SOUL PATH  |  ${i + 1} / ${range.count}`, 48, 804, {
        width: 499,
        align: 'center',
        lineBreak: false,
      });
    doc.page.margins.bottom = bottom;
  }
}
