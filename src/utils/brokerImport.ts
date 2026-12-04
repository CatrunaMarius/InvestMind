/**
 * Logică pură pentru importul tranzacțiilor din CSV / Excel (XLSX, XLS)
 * cu preset-uri pentru brokeri (XTB, Trading212, Interactive Brokers, Tradeville, Revolut, Generic),
 * mapare interactivă de coloane, parsare numerică/dată europeană & SUA și detectare duplicate.
 */
import * as XLSX from 'xlsx';
import type {
  BrokerId,
  CurrencyCode,
  ImportColumnMapping,
  ImportedTransactionCandidate,
  Transaction,
  TransactionType,
} from '../types/finance';

export interface BrokerPresetDefinition {
  id: BrokerId;
  label: string;
  description: string;
  defaultCurrency: CurrencyCode;
  sampleCsv: string;
  columnAliases: Record<keyof ImportColumnMapping, string[]>;
}

export const BROKER_PRESETS: Record<BrokerId, BrokerPresetDefinition> = {
  xtb: {
    id: 'xtb',
    label: 'XTB (xStation)',
    description: 'Export CSV/Excel din xStation (Time, Symbol, Type, Volume, Open price, Commission)',
    defaultCurrency: 'USD',
    sampleCsv:
      'Time;Symbol;Type;Volume;Open price;Commission;Currency;Comment\n2026-03-10 15:42:10;AAPL.US;BUY;4;218.50;0.00;USD;XTB acumulare\n2026-04-15 11:20:00;ASML.NL;BUY;1;675.00;0.00;EUR;Euronext',
    columnAliases: {
      date: ['time', 'open time', 'close time', 'date', 'data'],
      ticker: ['symbol', 'instrument', 'ticker', 'simbol'],
      type: ['type', 'side', 'action', 'tip', 'operatiune'],
      quantity: ['volume', 'quantity', 'shares', 'cantitate', 'qty'],
      price: ['open price', 'price', 'close price', 'pret'],
      commission: ['commission', 'fee', 'comision', 'swap'],
      currency: ['currency', 'moneda', 'ccy'],
      notes: ['comment', 'notes', 'observatii', 'id'],
    },
  },
  trading212: {
    id: 'trading212',
    label: 'Trading 212',
    description: 'Export CSV Trading 212 (Action, Time, Ticker, No. of shares, Price / share)',
    defaultCurrency: 'USD',
    sampleCsv:
      'Action,Time,Ticker,Name,No. of shares,Price / share,Currency (Price / share),Currency conversion fee (RON),Notes\nMarket buy,2026-05-12 14:30:00,MSFT,Microsoft,2,415.20,USD,0.65,Investitie lunara\nMarket sell,2026-08-18 16:05:11,JNJ,Johnson & Johnson,1,158.40,USD,0.00,Rebalansare',
    columnAliases: {
      date: ['time', 'date', 'timestamp'],
      ticker: ['ticker', 'symbol', 'isin'],
      type: ['action', 'type', 'side'],
      quantity: ['no. of shares', 'shares', 'quantity', 'qty'],
      price: ['price / share', 'price', 'share price'],
      commission: ['currency conversion fee', 'fee', 'commission', 'stamp duty'],
      currency: ['currency (price / share)', 'currency', 'ccy'],
      notes: ['notes', 'name', 'id'],
    },
  },
  ibkr: {
    id: 'ibkr',
    label: 'Interactive Brokers (IBKR)',
    description: 'Flex Query / Activity Statement CSV/Excel (Date/Time, Symbol, Buy/Sell, Quantity, T. Price, Comm/Fee)',
    defaultCurrency: 'USD',
    sampleCsv:
      'Symbol,Date/Time,Buy/Sell,Quantity,T. Price,Comm/Fee,Currency,Notes\nAAPL,2026-02-18 10:15:00,BUY,5,214.25,-1.00,USD,IBKR Tiered\nASML,2026-06-03 09:40:00,BUY,2,690.00,-1.25,EUR,AEB',
    columnAliases: {
      date: ['date/time', 'tradedate', 'trade date', 'date', 'settle date'],
      ticker: ['symbol', 'underlying', 'ticker'],
      type: ['buy/sell', 'side', 'action', 'type'],
      quantity: ['quantity', 'shares', 'qty'],
      price: ['t. price', 'trade price', 'price', 'open price'],
      commission: ['comm/fee', 'commission', 'ibcommission', 'fee'],
      currency: ['currency', 'currencyprimary', 'ccy'],
      notes: ['notes', 'code', 'exchange', 'description'],
    },
  },
  tradeville: {
    id: 'tradeville',
    label: 'Tradeville (BVB / Int.)',
    description: 'Export tranzacții Tradeville (Data, Simbol, Operatiune, Cantitate, Pret, Comision, Moneda)',
    defaultCurrency: 'RON',
    sampleCsv:
      'Data;Simbol;Operatiune;Cantitate;Pret;Comision;Moneda;Observatii\n14.04.2026;TLV;Cumparare;120;27,80;14,35;RON;BVB ordin limita\n22.05.2026;SNN;Cumparare;45;43,90;8,50;RON;Dividende',
    columnAliases: {
      date: ['data', 'data tranzactie', 'date', 'time'],
      ticker: ['simbol', 'ticker', 'symbol', 'emitent'],
      type: ['operatiune', 'tip', 'sens', 'type', 'action'],
      quantity: ['cantitate', 'volum', 'nr actiuni', 'quantity'],
      price: ['pret', 'pret mediu', 'pret executie', 'price'],
      commission: ['comision', 'taxe', 'commission'],
      currency: ['moneda', 'valuta', 'currency'],
      notes: ['observatii', 'piata', 'cont', 'notes'],
    },
  },
  revolut: {
    id: 'revolut',
    label: 'Revolut Trading',
    description: 'Extras CSV/Excel Revolut Stocks (Date, Ticker, Type, Quantity, Price per share, Currency)',
    defaultCurrency: 'USD',
    sampleCsv:
      'Date,Ticker,Type,Quantity,Price per share,Total Amount,Currency,FX Rate\n2026-07-02T14:22:09Z,AMZN,BUY - MARKET,3,198.40,595.20,USD,1.00\n2026-09-14T15:10:00Z,KO,BUY - LIMIT,10,63.20,632.00,USD,1.00',
    columnAliases: {
      date: ['date', 'time', 'timestamp'],
      ticker: ['ticker', 'symbol'],
      type: ['type', 'action', 'side'],
      quantity: ['quantity', 'shares', 'qty'],
      price: ['price per share', 'price', 'share price'],
      commission: ['commission', 'fee', 'fx fee'],
      currency: ['currency', 'ccy'],
      notes: ['fx rate', 'notes', 'type'],
    },
  },
  generic: {
    id: 'generic',
    label: 'CSV / Excel generic',
    description: 'Orice fișier tabelar cu mapare manuală a coloanelor',
    defaultCurrency: 'USD',
    sampleCsv:
      'Data,Simbol,Tip,Cantitate,Pret,Comision,Moneda,Notite\n2026-06-15,PG,BUY,5,168.50,1.20,USD,Import manual',
    columnAliases: {
      date: ['date', 'data', 'time', 'zi'],
      ticker: ['ticker', 'simbol', 'symbol'],
      type: ['type', 'tip', 'operatiune', 'action', 'side'],
      quantity: ['quantity', 'cantitate', 'shares', 'volume', 'qty'],
      price: ['price', 'pret', 'open price'],
      commission: ['commission', 'comision', 'fee'],
      currency: ['currency', 'moneda', 'valuta', 'ccy'],
      notes: ['notes', 'notite', 'comment', 'observatii'],
    },
  },
};

export interface ParsedSpreadsheetTable {
  headers: string[];
  rows: Record<string, string>[];
  detectedDelimiter?: string;
}

function normalizeHeaderToken(h: string): string {
  return h
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function detectDelimiter(text: string): string {
  const firstLines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0)
    .slice(0, 5);
  const sample = firstLines.join('\n');
  const counts = [
    { d: ';', n: (sample.match(/;/g) || []).length },
    { d: ',', n: (sample.match(/,/g) || []).length },
    { d: '\t', n: (sample.match(/\t/g) || []).length },
  ].sort((a, b) => b.n - a.n);
  return counts[0].n > 0 ? counts[0].d : ',';
}

function parseDelimitedLine(line: string, delimiter: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

/**
 * Parsează text CSV/TSV (cu UTF-8 BOM și separator automat `;`, `,` sau `\t`).
 */
export function parseCsvText(rawText: string): ParsedSpreadsheetTable {
  const cleanText = rawText.replace(/^\uFEFF/, '').trim();
  if (!cleanText) return { headers: [], rows: [] };

  const delimiter = detectDelimiter(cleanText);
  const rawLines = cleanText.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (rawLines.length === 0) return { headers: [], rows: [], detectedDelimiter: delimiter };

  // Unele rapoarte broker au linii introductive înaintea antetului: găsim primul rând cu >= 3 coloane
  let headerIdx = 0;
  for (let i = 0; i < Math.min(rawLines.length, 10); i++) {
    const cols = parseDelimitedLine(rawLines[i], delimiter);
    if (cols.length >= 3) {
      headerIdx = i;
      break;
    }
  }

  const rawHeaders = parseDelimitedLine(rawLines[headerIdx], delimiter);
  const headers = rawHeaders.map((h, idx) => (h.trim().length > 0 ? h.trim() : `Coloana_${idx + 1}`));
  const rows: Record<string, string>[] = [];

  for (let i = headerIdx + 1; i < rawLines.length; i++) {
    const cells = parseDelimitedLine(rawLines[i], delimiter);
    if (cells.every((c) => c.trim().length === 0)) continue;
    const rowObj: Record<string, string> = {};
    for (let c = 0; c < headers.length; c++) {
      rowObj[headers[c]] = (cells[c] ?? '').trim();
    }
    rows.push(rowObj);
  }

  return { headers, rows, detectedDelimiter: delimiter };
}

/**
 * Parsează un ArrayBuffer din fișier Excel (.xlsx / .xls) sau CSV folosind SheetJS.
 */
export function parseSpreadsheetBuffer(
  buffer: ArrayBuffer,
  fileName: string,
): ParsedSpreadsheetTable {
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.csv') || lower.endsWith('.tsv') || lower.endsWith('.txt')) {
    const text = new TextDecoder('utf-8').decode(buffer);
    return parseCsvText(text);
  }

  const workbook = XLSX.read(buffer, { type: 'array', cellDates: false });
  const sheetName = workbook.SheetNames[0];
  if (!sheetName) return { headers: [], rows: [] };
  const sheet = workbook.Sheets[sheetName];
  const matrix = XLSX.utils.sheet_to_json<(string | number | boolean | null)[]>(sheet, {
    header: 1,
    raw: true,
    defval: '',
  });

  if (matrix.length === 0) return { headers: [], rows: [] };

  let headerIdx = 0;
  for (let i = 0; i < Math.min(matrix.length, 10); i++) {
    const nonEmpty = (matrix[i] ?? []).filter((v) => String(v ?? '').trim().length > 0);
    if (nonEmpty.length >= 3) {
      headerIdx = i;
      break;
    }
  }

  const rawHeaders = (matrix[headerIdx] ?? []).map((v, idx) => {
    const s = String(v ?? '').trim();
    return s.length > 0 ? s : `Coloana_${idx + 1}`;
  });

  const rows: Record<string, string>[] = [];
  for (let i = headerIdx + 1; i < matrix.length; i++) {
    const line = matrix[i] ?? [];
    const values = rawHeaders.map((_, c) => String(line[c] ?? '').trim());
    if (values.every((v) => v.length === 0)) continue;
    const rowObj: Record<string, string> = {};
    for (let c = 0; c < rawHeaders.length; c++) {
      rowObj[rawHeaders[c]] = values[c];
    }
    rows.push(rowObj);
  }

  return { headers: rawHeaders, rows };
}

/**
 * Detectează automat brokerul probabil din antetele tabelului.
 */
export function detectBrokerFromHeaders(headers: string[]): BrokerId {
  const norm = headers.map(normalizeHeaderToken);
  const joined = norm.join('|');
  if (joined.includes('no. of shares') || joined.includes('price / share') || joined.includes('action')) {
    return 'trading212';
  }
  if (joined.includes('open price') && joined.includes('volume')) {
    return 'xtb';
  }
  if (joined.includes('t. price') || joined.includes('comm/fee') || joined.includes('buy/sell')) {
    return 'ibkr';
  }
  if (joined.includes('simbol') && (joined.includes('operatiune') || joined.includes('cantitate'))) {
    return 'tradeville';
  }
  if (joined.includes('price per share') && joined.includes('fx rate')) {
    return 'revolut';
  }
  return 'generic';
}

/**
 * Propune maparea optimă a coloanelor pe baza brokerului selectat și a alias-urilor cunoscute.
 */
export function buildDefaultColumnMapping(
  headers: string[],
  brokerId: BrokerId,
): ImportColumnMapping {
  const preset = BROKER_PRESETS[brokerId] ?? BROKER_PRESETS.generic;
  const normalizedHeaders = headers.map((h) => ({ raw: h, norm: normalizeHeaderToken(h) }));

  const findMatch = (aliases: string[]): string => {
    for (const alias of aliases) {
      const exact = normalizedHeaders.find((h) => h.norm === alias);
      if (exact) return exact.raw;
    }
    for (const alias of aliases) {
      const partial = normalizedHeaders.find((h) => h.norm.includes(alias));
      if (partial) return partial.raw;
    }
    return '';
  };

  return {
    date: findMatch(preset.columnAliases.date),
    ticker: findMatch(preset.columnAliases.ticker),
    type: findMatch(preset.columnAliases.type),
    quantity: findMatch(preset.columnAliases.quantity),
    price: findMatch(preset.columnAliases.price),
    commission: findMatch(preset.columnAliases.commission),
    currency: findMatch(preset.columnAliases.currency),
    notes: findMatch(preset.columnAliases.notes),
  };
}

/**
 * Normalizează un număr din formate SUA (1,234.56) sau Europene (1.234,56 / 27,80).
 */
export function parseLocaleNumber(raw: string): number | null {
  if (!raw) return null;
  let cleaned = raw.replace(/[^\d.,\-+]/g, '').trim();
  if (!cleaned) return null;

  const hasComma = cleaned.includes(',');
  const hasDot = cleaned.includes('.');

  if (hasComma && hasDot) {
    // Ultimul separator este cel zecimal
    if (cleaned.lastIndexOf(',') > cleaned.lastIndexOf('.')) {
      cleaned = cleaned.replace(/\./g, '').replace(',', '.');
    } else {
      cleaned = cleaned.replace(/,/g, '');
    }
  } else if (hasComma) {
    // Ex: 27,80 -> 27.80; ex: 1,234 (dacă are exact 3 cifre după virgulă, tratăm cu grijă)
    const parts = cleaned.split(',');
    if (parts.length === 2 && parts[1].length <= 6) {
      cleaned = `${parts[0]}.${parts[1]}`;
    } else {
      cleaned = cleaned.replace(/,/g, '');
    }
  }

  const num = Number(cleaned);
  return Number.isFinite(num) ? num : null;
}

/**
 * Normalizează o dată din formate uzuale de broker (ISO, YYYY-MM-DD HH:MM:SS, DD.MM.YYYY, DD/MM/YYYY, serial Excel).
 */
export function parseBrokerDate(raw: string): string | null {
  const s = (raw || '').trim();
  if (!s) return null;

  // 1. Serial numeric Excel (ex. 46050)
  if (/^\d{5}(\.\d+)?$/.test(s)) {
    const serial = Number(s);
    if (serial > 25000 && serial < 75000) {
      const utcMs = Math.round((serial - 25569) * 86400 * 1000);
      const d = new Date(utcMs);
      if (!Number.isNaN(d.getTime())) {
        return d.toISOString().slice(0, 10);
      }
    }
  }

  // 2. YYYY-MM-DD ...
  const isoMatch = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (isoMatch) {
    const y = isoMatch[1];
    const m = isoMatch[2].padStart(2, '0');
    const d = isoMatch[3].padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  // 3. DD.MM.YYYY sau DD/MM/YYYY
  const euMatch = s.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})/);
  if (euMatch) {
    const d = euMatch[1].padStart(2, '0');
    const m = euMatch[2].padStart(2, '0');
    const y = euMatch[3];
    return `${y}-${m}-${d}`;
  }

  const parsed = new Date(s);
  if (!Number.isNaN(parsed.getTime())) {
    return parsed.toISOString().slice(0, 10);
  }
  return null;
}

/**
 * Normalizează simbolul bursier (ex: TLV -> TLV.RO pe Tradeville, AAPL.US -> AAPL pe XTB).
 */
export function normalizeBrokerTicker(rawTicker: string, brokerId: BrokerId): string {
  let clean = (rawTicker || '').trim().toUpperCase();
  if (!clean) return '';

  // Elimină sufixele specifice XTB pentru burse US/UE (AAPL.US -> AAPL, ASML.NL -> ASML)
  if (clean.endsWith('.US') || clean.endsWith('.NL') || clean.endsWith('.DE')) {
    clean = clean.replace(/\.(US|NL|DE)$/, '');
  }

  if (brokerId === 'tradeville' && !clean.includes('.')) {
    if (['TLV', 'SNN', 'SNP', 'H2O', 'BRD', 'SNG', 'TGN', 'EL', 'M', 'DIGI', 'FP'].includes(clean)) {
      clean = `${clean}.RO`;
    }
  }
  return clean.slice(0, 16);
}

function normalizeCurrency(raw: string, fallback: CurrencyCode): CurrencyCode {
  const up = (raw || '').trim().toUpperCase();
  if (up.includes('EUR')) return 'EUR';
  if (up.includes('RON') || up.includes('LEI')) return 'RON';
  if (up.includes('USD') || up === '$') return 'USD';
  return fallback;
}

function parseOperationType(
  rawType: string,
  rawQty: number | null,
): { type: TransactionType | null; skipReason?: string } {
  const norm = normalizeHeaderToken(rawType);
  if (!norm && rawQty !== null) {
    return { type: rawQty < 0 ? 'SELL' : 'BUY' };
  }

  if (
    norm.includes('stock dividend') ||
    norm.includes('dividend in actiuni') ||
    norm.includes('actiuni gratuite') ||
    norm.includes('bonus share') ||
    norm.includes('scrip dividend')
  ) {
    return { type: 'STOCK_DIVIDEND' };
  }

  if (
    norm.includes('split') ||
    norm.includes('scindare')
  ) {
    return { type: 'SPLIT' };
  }

  if (
    norm.includes('dividend') ||
    norm.includes('deposit') ||
    norm.includes('withdraw') ||
    norm.includes('depunere') ||
    norm.includes('retragere') ||
    norm.includes('interest') ||
    norm.includes('dobanda') ||
    norm.includes('cash')
  ) {
    return { type: null, skipReason: `Rând non-tranzacție (${rawType})` };
  }

  if (
    norm.includes('sell') ||
    norm.includes('vanzare') ||
    norm === 'v' ||
    norm === 's' ||
    norm.includes('close')
  ) {
    return { type: 'SELL' };
  }

  if (
    norm.includes('buy') ||
    norm.includes('cumparare') ||
    norm === 'c' ||
    norm === 'b' ||
    norm.includes('open')
  ) {
    return { type: 'BUY' };
  }

  if (rawQty !== null && rawQty < 0) {
    return { type: 'SELL' };
  }

  return { type: null, skipReason: `Tip operațiune nerecunoscut (${rawType || 'gol'})` };
}

/**
 * Verifică dacă o tranzacție este duplicat față de o listă de referință.
 */
export function isSameTransactionFingerprint(a: Transaction, b: Transaction): boolean {
  if (a.ticker.trim().toUpperCase() !== b.ticker.trim().toUpperCase()) return false;
  if (a.date !== b.date) return false;
  if (a.type !== b.type) return false;
  if (Math.abs(a.quantity - b.quantity) > 0.0001) return false;
  if (Math.abs(a.price - b.price) > 0.01) return false;
  return true;
}

/**
 * Construiește lista de candidați validați și cu detecție de duplicate pentru previzualizare înainte de import.
 */
export function buildImportCandidates(
  rows: Record<string, string>[],
  mapping: ImportColumnMapping,
  options: {
    brokerId: BrokerId;
    defaultCurrency: CurrencyCode;
    existingTransactions: Transaction[];
    portfolioId?: string;
  },
): ImportedTransactionCandidate[] {
  const seenInBatch: Transaction[] = [];

  return rows.map((rawRow, idx) => {
    const rawDate = mapping.date ? rawRow[mapping.date] ?? '' : '';
    const rawTicker = mapping.ticker ? rawRow[mapping.ticker] ?? '' : '';
    const rawType = mapping.type ? rawRow[mapping.type] ?? '' : '';
    const rawQty = mapping.quantity ? rawRow[mapping.quantity] ?? '' : '';
    const rawPrice = mapping.price ? rawRow[mapping.price] ?? '' : '';
    const rawComm = mapping.commission ? rawRow[mapping.commission] ?? '' : '';
    const rawCurrency = mapping.currency ? rawRow[mapping.currency] ?? '' : '';
    const rawNotes = mapping.notes ? rawRow[mapping.notes] ?? '' : '';

    const parsedDate = parseBrokerDate(rawDate);
    const ticker = normalizeBrokerTicker(rawTicker, options.brokerId);
    const parsedQtyRaw = parseLocaleNumber(rawQty);
    const parsedPrice = parseLocaleNumber(rawPrice);
    const parsedCommRaw = rawComm ? parseLocaleNumber(rawComm) : 0;
    const op = parseOperationType(rawType, parsedQtyRaw);

    if (!op.type) {
      return {
        rowIndex: idx + 1,
        rawRow,
        transaction: null,
        error: op.skipReason || 'Tip operațiune invalid',
        isDuplicate: false,
        duplicateReason: null,
        selected: false,
      };
    }

    const qty = parsedQtyRaw !== null ? Math.abs(parsedQtyRaw) : null;
    const commission = parsedCommRaw !== null ? Math.abs(parsedCommRaw) : 0;
    const isCorporateAction = op.type === 'SPLIT' || op.type === 'STOCK_DIVIDEND';

    if (!ticker || !/^[A-Z0-9.-]{1,16}$/.test(ticker)) {
      return {
        rowIndex: idx + 1,
        rawRow,
        transaction: null,
        error: 'Simbol bursier invalid sau lipsă',
        isDuplicate: false,
        duplicateReason: null,
        selected: false,
      };
    }
    if (!parsedDate) {
      return {
        rowIndex: idx + 1,
        rawRow,
        transaction: null,
        error: `Dată invalidă (${rawDate || 'gol'})`,
        isDuplicate: false,
        duplicateReason: null,
        selected: false,
      };
    }
    if (qty === null || qty <= 0) {
      return {
        rowIndex: idx + 1,
        rawRow,
        transaction: null,
        error: 'Cantitate invalidă',
        isDuplicate: false,
        duplicateReason: null,
        selected: false,
      };
    }
    if (!isCorporateAction && (parsedPrice === null || parsedPrice <= 0)) {
      return {
        rowIndex: idx + 1,
        rawRow,
        transaction: null,
        error: 'Preț invalid',
        isDuplicate: false,
        duplicateReason: null,
        selected: false,
      };
    }
    if (isCorporateAction && parsedPrice !== null && parsedPrice < 0) {
      return {
        rowIndex: idx + 1,
        rawRow,
        transaction: null,
        error: 'Prețul nu poate fi negativ',
        isDuplicate: false,
        duplicateReason: null,
        selected: false,
      };
    }

    const safePrice = isCorporateAction ? Math.max(0, parsedPrice ?? 0) : Number((parsedPrice ?? 0).toFixed(4));
    const currency = normalizeCurrency(rawCurrency, options.defaultCurrency);
    const tx: Transaction = {
      id: `imp-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
      portfolioId: options.portfolioId,
      ticker,
      type: op.type,
      quantity: Number(qty.toFixed(6)),
      price: safePrice,
      splitRatio: op.type === 'SPLIT' ? Number(qty.toFixed(6)) : undefined,
      date: parsedDate,
      commission: Number(commission.toFixed(4)),
      currency,
      notes: (rawNotes || `Import ${BROKER_PRESETS[options.brokerId].label}`).slice(0, 300),
    };

    const dupExisting = options.existingTransactions.some((e) => isSameTransactionFingerprint(e, tx));
    const dupBatch = seenInBatch.some((e) => isSameTransactionFingerprint(e, tx));
    const isDuplicate = dupExisting || dupBatch;
    const duplicateReason = dupExisting
      ? 'Există deja în portofoliu'
      : dupBatch
        ? 'Duplicat în același fișier'
        : null;

    if (!dupBatch) {
      seenInBatch.push(tx);
    }

    return {
      rowIndex: idx + 1,
      rawRow,
      transaction: tx,
      error: null,
      isDuplicate,
      duplicateReason,
      selected: !isDuplicate,
    };
  });
}
