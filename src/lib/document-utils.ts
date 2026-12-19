import { Attachment } from './chat-sessions';

export const MAX_ATTACHMENT_SIZE = 10 * 1024 * 1024; // 10 MB for images, PDFs, Office files
export const MAX_TEXT_FILE_SIZE = 2 * 1024 * 1024; // 2 MB for plain text/code/data files
export const MAX_EXTRACTED_TEXT_CHARS = 200_000; // Safety cap for extracted Office text
export const MAX_ATTACHMENTS = 5;

export const SUPPORTED_IMAGE_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
]);

export const SUPPORTED_PDF_TYPE = 'application/pdf';

export const SUPPORTED_OFFICE_EXTENSIONS = new Set(['docx', 'xlsx', 'pptx']);

export const LEGACY_OFFICE_EXTENSIONS = new Set(['doc', 'xls', 'ppt']);

export const SUPPORTED_OFFICE_MIME_TYPES = new Map<string, 'docx' | 'xlsx' | 'pptx'>([
  [
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'docx',
  ],
  [
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'xlsx',
  ],
  [
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'pptx',
  ],
]);

export const SUPPORTED_TEXT_EXTENSIONS = new Set([
  'txt',
  'md',
  'markdown',
  'csv',
  'tsv',
  'json',
  'jsonl',
  'ndjson',
  'xml',
  'yaml',
  'yml',
  'html',
  'htm',
  'css',
  'scss',
  'less',
  'js',
  'mjs',
  'cjs',
  'jsx',
  'ts',
  'tsx',
  'py',
  'java',
  'c',
  'h',
  'cpp',
  'hpp',
  'cs',
  'go',
  'rs',
  'rb',
  'php',
  'sql',
  'sh',
  'bash',
  'zsh',
  'ps1',
  'bat',
  'log',
  'ini',
  'cfg',
  'conf',
  'toml',
  'env',
  'svg',
  'tex',
]);

const EXTENSION_MIME_MAP: Record<string, string> = {
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  txt: 'text/plain',
  md: 'text/markdown',
  markdown: 'text/markdown',
  csv: 'text/csv',
  tsv: 'text/tab-separated-values',
  json: 'application/json',
  jsonl: 'application/x-ndjson',
  ndjson: 'application/x-ndjson',
  xml: 'application/xml',
  yaml: 'application/yaml',
  yml: 'application/yaml',
  html: 'text/html',
  htm: 'text/html',
  css: 'text/css',
  js: 'text/javascript',
  mjs: 'text/javascript',
  ts: 'text/typescript',
  tsx: 'text/typescript',
  jsx: 'text/javascript',
  svg: 'image/svg+xml',
};

const SUPPORTED_TEXT_MIME_TYPES = new Set([
  'application/json',
  'application/x-ndjson',
  'application/ld+json',
  'application/xml',
  'application/x-yaml',
  'application/yaml',
  'application/javascript',
  'application/x-javascript',
  'application/typescript',
  'application/sql',
  'application/x-sh',
  'image/svg+xml',
]);

export type FileClassification =
  | 'image'
  | 'pdf'
  | 'office'
  | 'text'
  | 'legacy-office'
  | 'unsupported';

export function getFileExtension(filename: string): string {
  const idx = filename.lastIndexOf('.');
  if (idx === -1 || idx === filename.length - 1) return '';
  return filename.slice(idx + 1).toLowerCase();
}

export function classifyFile(file: File): FileClassification {
  const mime = (file.type || '').toLowerCase();
  const ext = getFileExtension(file.name);

  if (SUPPORTED_IMAGE_TYPES.has(mime)) {
    return 'image';
  }

  if (mime === SUPPORTED_PDF_TYPE || ext === 'pdf') {
    return 'pdf';
  }

  if (SUPPORTED_OFFICE_MIME_TYPES.has(mime) || SUPPORTED_OFFICE_EXTENSIONS.has(ext)) {
    return 'office';
  }

  if (
    LEGACY_OFFICE_EXTENSIONS.has(ext) ||
    mime === 'application/msword' ||
    mime === 'application/vnd.ms-excel' ||
    mime === 'application/vnd.ms-powerpoint'
  ) {
    return 'legacy-office';
  }

  if (
    mime.startsWith('text/') ||
    SUPPORTED_TEXT_MIME_TYPES.has(mime) ||
    SUPPORTED_TEXT_EXTENSIONS.has(ext)
  ) {
    return 'text';
  }

  return 'unsupported';
}

export function getAttachmentAccept(
  supportsImageInput: boolean,
  supportsDocumentInput: boolean
): string {
  const parts: string[] = [];

  if (supportsImageInput) {
    parts.push('image/png,image/jpeg,image/webp,image/gif');
  }

  if (supportsDocumentInput) {
    parts.push(
      'application/pdf',
      '.pdf',
      '.docx',
      '.xlsx',
      '.pptx',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      Array.from(SUPPORTED_TEXT_EXTENSIONS)
        .map((ext) => `.${ext}`)
        .join(',')
    );
  }

  return parts.join(',');
}

export function isImageAttachment(attachment: Attachment): boolean {
  return attachment.kind === 'image';
}

export function isPdfAttachment(attachment: Attachment): boolean {
  return (
    attachment.kind === 'file' &&
    (attachment.mediaType.toLowerCase() === SUPPORTED_PDF_TYPE ||
      getFileExtension(attachment.name) === 'pdf')
  );
}

export function isTextDocumentAttachment(attachment: Attachment): boolean {
  return attachment.kind === 'file' && typeof attachment.textContent === 'string';
}

export function formatFileSize(bytes?: number): string {
  if (bytes === undefined || !Number.isFinite(bytes) || bytes < 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(bytes < 10 * 1024 ? 1 : 0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function getDocumentCategoryLabel(attachment: Attachment): string {
  const ext = getFileExtension(attachment.name);
  if (ext) return ext.toUpperCase().slice(0, 6);
  if (attachment.mediaType === SUPPORTED_PDF_TYPE) return 'PDF';
  return 'FILE';
}

export function formatTextDocumentForModel(attachment: Attachment): string {
  const content = attachment.textContent ?? '';
  const safeName = attachment.name.replace(/["\r\n]/g, '_');
  return `<document name="${safeName}">\n${content}\n</document>`;
}

function truncateExtractedText(text: string): string {
  if (text.length <= MAX_EXTRACTED_TEXT_CHARS) {
    return text;
  }
  return `${text.slice(0, MAX_EXTRACTED_TEXT_CHARS)}\n\n[...Document truncated at ${MAX_EXTRACTED_TEXT_CHARS.toLocaleString()} characters...]`;
}

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error(`Could not read ${file.name}.`));
    reader.readAsDataURL(file);
  });
}

// --- Lightweight zero-dependency ZIP reader using browser DecompressionStream ---

interface ZipEntry {
  name: string;
  method: number;
  compressedSize: number;
  uncompressedSize: number;
  localHeaderOffset: number;
}

const textDecoder = new TextDecoder('utf-8', { fatal: false });

function parseZipDirectory(buffer: ArrayBuffer): Map<string, ZipEntry> {
  const view = new DataView(buffer);
  const bytes = new Uint8Array(buffer);

  // Locate End of Central Directory (EOCD) signature 0x06054b50
  const minOffset = Math.max(0, bytes.length - 65557);
  let eocdOffset = -1;
  for (let i = bytes.length - 22; i >= minOffset; i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }

  if (eocdOffset === -1) {
    throw new Error('Invalid Office document (ZIP header not found).');
  }

  const totalEntries = view.getUint16(eocdOffset + 10, true);
  const cdSize = view.getUint32(eocdOffset + 12, true);
  const cdOffset = view.getUint32(eocdOffset + 16, true);

  if (cdOffset === 0xffffffff || cdSize === 0xffffffff || totalEntries === 0xffff) {
    throw new Error('ZIP64 Office documents are not supported.');
  }

  const entries = new Map<string, ZipEntry>();
  let pos = cdOffset;

  for (let i = 0; i < totalEntries && pos + 46 <= bytes.length; i++) {
    if (view.getUint32(pos, true) !== 0x02014b50) {
      break;
    }
    const method = view.getUint16(pos + 10, true);
    const compressedSize = view.getUint32(pos + 20, true);
    const uncompressedSize = view.getUint32(pos + 24, true);
    const nameLen = view.getUint16(pos + 28, true);
    const extraLen = view.getUint16(pos + 30, true);
    const commentLen = view.getUint16(pos + 32, true);
    const localHeaderOffset = view.getUint32(pos + 42, true);

    const nameStart = pos + 46;
    const name = textDecoder.decode(bytes.subarray(nameStart, nameStart + nameLen));

    entries.set(name, {
      name,
      method,
      compressedSize,
      uncompressedSize,
      localHeaderOffset,
    });

    pos = nameStart + nameLen + extraLen + commentLen;
  }

  return entries;
}

async function readZipEntryText(
  buffer: ArrayBuffer,
  entry: ZipEntry
): Promise<string> {
  const view = new DataView(buffer);
  const bytes = new Uint8Array(buffer);
  const offset = entry.localHeaderOffset;

  if (offset + 30 > bytes.length || view.getUint32(offset, true) !== 0x04034b50) {
    throw new Error(`Corrupt archive entry: ${entry.name}`);
  }

  const nameLen = view.getUint16(offset + 26, true);
  const extraLen = view.getUint16(offset + 28, true);
  const dataStart = offset + 30 + nameLen + extraLen;
  const dataEnd = dataStart + entry.compressedSize;

  if (dataEnd > bytes.length) {
    throw new Error(`Truncated archive entry: ${entry.name}`);
  }

  const slice = bytes.subarray(dataStart, dataEnd);

  if (entry.method === 0) {
    return textDecoder.decode(slice);
  }

  if (entry.method === 8) {
    if (typeof DecompressionStream === 'undefined') {
      throw new Error(
        'Your browser does not support extracting compressed Office documents.'
      );
    }
    const stream = new Blob([slice])
      .stream()
      .pipeThrough(new DecompressionStream('deflate-raw'));
    const decompressed = await new Response(stream).arrayBuffer();
    return textDecoder.decode(decompressed);
  }

  throw new Error(`Unsupported compression method (${entry.method}) in ${entry.name}.`);
}

function parseXml(xmlText: string): Document {
  const doc = new DOMParser().parseFromString(xmlText, 'application/xml');
  if (doc.querySelector('parsererror')) {
    throw new Error('Failed to parse document XML content.');
  }
  return doc;
}

function extractWordParagraphText(p: Element): string {
  const chunks: string[] = [];
  const walk = (node: Node) => {
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const el = node as Element;
    const name = el.localName;
    if (name === 't') {
      chunks.push(el.textContent || '');
      return;
    }
    if (name === 'tab') {
      chunks.push('\t');
      return;
    }
    if (name === 'br' || name === 'cr') {
      chunks.push('\n');
      return;
    }
    for (let i = 0; i < el.childNodes.length; i++) {
      walk(el.childNodes[i]);
    }
  };
  walk(p);
  return chunks.join('');
}

async function extractDocxText(buffer: ArrayBuffer, entries: Map<string, ZipEntry>): Promise<string> {
  const docEntry = entries.get('word/document.xml');
  if (!docEntry) {
    throw new Error('Invalid .docx file (missing word/document.xml).');
  }

  const xml = await readZipEntryText(buffer, docEntry);
  const doc = parseXml(xml);
  const body = Array.from(doc.getElementsByTagName('*')).find((el) => el.localName === 'body');
  if (!body) return '';

  const lines: string[] = [];

  for (let i = 0; i < body.children.length; i++) {
    const child = body.children[i];
    if (child.localName === 'p') {
      const text = extractWordParagraphText(child);
      lines.push(text);
    } else if (child.localName === 'tbl') {
      const rows = Array.from(child.children).filter((el) => el.localName === 'tr');
      for (const row of rows) {
        const cells = Array.from(row.children).filter((el) => el.localName === 'tc');
        const cellTexts = cells.map((cell) => {
          const cellParagraphs = Array.from(cell.children)
            .filter((el) => el.localName === 'p')
            .map(extractWordParagraphText)
            .filter((t) => t.trim().length > 0);
          return cellParagraphs.join(' ').replace(/\|/g, '\\|').trim();
        });
        lines.push(`| ${cellTexts.join(' | ')} |`);
      }
      lines.push('');
    }
  }

  return lines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

function columnLettersToIndex(ref: string): number {
  const match = ref.match(/^[A-Za-z]+/);
  if (!match) return -1;
  const letters = match[0].toUpperCase();
  let index = 0;
  for (let i = 0; i < letters.length; i++) {
    index = index * 26 + (letters.charCodeAt(i) - 64);
  }
  return index - 1;
}

function escapeCsvCell(value: string): string {
  if (/[",\r\n]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

async function extractXlsxText(buffer: ArrayBuffer, entries: Map<string, ZipEntry>): Promise<string> {
  // Load shared strings table if present
  const sharedStrings: string[] = [];
  const sharedEntry = entries.get('xl/sharedStrings.xml');
  if (sharedEntry) {
    const ssXml = await readZipEntryText(buffer, sharedEntry);
    const ssDoc = parseXml(ssXml);
    const siNodes = Array.from(ssDoc.getElementsByTagName('*')).filter((el) => el.localName === 'si');
    for (const si of siNodes) {
      const tNodes = Array.from(si.getElementsByTagName('*')).filter((el) => el.localName === 't');
      sharedStrings.push(tNodes.map((t) => t.textContent || '').join(''));
    }
  }

  // Resolve sheet names & paths
  const sheetTargets: Array<{ name: string; path: string }> = [];
  const workbookEntry = entries.get('xl/workbook.xml');
  const relsEntry = entries.get('xl/_rels/workbook.xml.rels');

  if (workbookEntry && relsEntry) {
    const relsMap = new Map<string, string>();
    const relsDoc = parseXml(await readZipEntryText(buffer, relsEntry));
    for (const rel of Array.from(relsDoc.getElementsByTagName('*'))) {
      if (rel.localName !== 'Relationship') continue;
      const id = rel.getAttribute('Id');
      const target = rel.getAttribute('Target');
      if (id && target) {
        const cleaned = target.replace(/^(\.\.\/)+/, '').replace(/^\.\//, '');
        const normalized = cleaned.startsWith('/')
          ? cleaned.slice(1)
          : cleaned.startsWith('xl/')
            ? cleaned
            : `xl/${cleaned}`;
        relsMap.set(id, normalized);
      }
    }

    const wbDoc = parseXml(await readZipEntryText(buffer, workbookEntry));
    for (const sheet of Array.from(wbDoc.getElementsByTagName('*'))) {
      if (sheet.localName !== 'sheet') continue;
      const name = sheet.getAttribute('name') || 'Sheet';
      const relId =
        sheet.getAttribute('r:id') ||
        sheet.getAttributeNS(
          'http://schemas.openxmlformats.org/officeDocument/2006/relationships',
          'id'
        );
      const path = relId ? relsMap.get(relId) : undefined;
      if (path && entries.has(path)) {
        sheetTargets.push({ name, path });
      }
    }
  }

  // Fallback: discover worksheets directly
  if (sheetTargets.length === 0) {
    const paths = Array.from(entries.keys())
      .filter((k) => /^xl\/worksheets\/sheet\d+\.xml$/i.test(k))
      .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
    for (const path of paths) {
      const num = path.match(/sheet(\d+)\.xml/i)?.[1] || '';
      sheetTargets.push({ name: `Sheet ${num}`, path });
    }
  }

  if (sheetTargets.length === 0) {
    throw new Error('Invalid .xlsx file (no worksheets found).');
  }

  const sections: string[] = [];

  for (const sheet of sheetTargets) {
    const entry = entries.get(sheet.path);
    if (!entry) continue;
    const sheetDoc = parseXml(await readZipEntryText(buffer, entry));
    const rowNodes = Array.from(sheetDoc.getElementsByTagName('*')).filter(
      (el) => el.localName === 'row'
    );

    const csvLines: string[] = [];
    for (const row of rowNodes) {
      const cells = Array.from(row.children).filter((el) => el.localName === 'c');
      const values: string[] = [];

      for (const cell of cells) {
        const ref = cell.getAttribute('r') || '';
        const colIdx = columnLettersToIndex(ref);
        const type = cell.getAttribute('t');
        let cellValue = '';

        if (type === 's') {
          const vNode = Array.from(cell.children).find((el) => el.localName === 'v');
          const ssIndex = Number(vNode?.textContent);
          cellValue = Number.isInteger(ssIndex) ? sharedStrings[ssIndex] ?? '' : '';
        } else if (type === 'inlineStr') {
          const tNodes = Array.from(cell.getElementsByTagName('*')).filter(
            (el) => el.localName === 't'
          );
          cellValue = tNodes.map((t) => t.textContent || '').join('');
        } else if (type === 'b') {
          const vNode = Array.from(cell.children).find((el) => el.localName === 'v');
          cellValue = vNode?.textContent === '1' ? 'TRUE' : 'FALSE';
        } else {
          const vNode = Array.from(cell.children).find((el) => el.localName === 'v');
          cellValue = vNode?.textContent ?? '';
        }

        if (colIdx >= 0) {
          while (values.length < colIdx) values.push('');
          values[colIdx] = escapeCsvCell(cellValue);
        } else {
          values.push(escapeCsvCell(cellValue));
        }
      }

      if (values.some((v) => v.length > 0)) {
        csvLines.push(values.join(','));
      }
    }

    sections.push(`## Sheet: ${sheet.name}\n${csvLines.join('\n')}`);
  }

  return sections.join('\n\n').trim();
}

async function extractPptxText(buffer: ArrayBuffer, entries: Map<string, ZipEntry>): Promise<string> {
  const slidePaths = Array.from(entries.keys())
    .filter((k) => /^ppt\/slides\/slide\d+\.xml$/i.test(k))
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

  if (slidePaths.length === 0) {
    throw new Error('Invalid .pptx file (no slides found).');
  }

  const sections: string[] = [];

  for (const path of slidePaths) {
    const entry = entries.get(path);
    if (!entry) continue;
    const slideNum = path.match(/slide(\d+)\.xml/i)?.[1] || '?';
    const doc = parseXml(await readZipEntryText(buffer, entry));
    const paragraphs = Array.from(doc.getElementsByTagName('*')).filter(
      (el) => el.localName === 'p'
    );

    const lines = paragraphs
      .map((p) => {
        const tNodes = Array.from(p.getElementsByTagName('*')).filter(
          (el) => el.localName === 't'
        );
        return tNodes.map((t) => t.textContent || '').join('').trim();
      })
      .filter(Boolean);

    sections.push(`## Slide ${slideNum}\n${lines.join('\n')}`);
  }

  return sections.join('\n\n').trim();
}

async function extractOfficeDocumentText(file: File): Promise<string> {
  const buffer = await file.arrayBuffer();
  const entries = parseZipDirectory(buffer);
  const ext = getFileExtension(file.name);
  const officeType =
    SUPPORTED_OFFICE_MIME_TYPES.get((file.type || '').toLowerCase()) ||
    (SUPPORTED_OFFICE_EXTENSIONS.has(ext) ? (ext as 'docx' | 'xlsx' | 'pptx') : null);

  let text = '';
  if (officeType === 'docx') {
    text = await extractDocxText(buffer, entries);
  } else if (officeType === 'xlsx') {
    text = await extractXlsxText(buffer, entries);
  } else if (officeType === 'pptx') {
    text = await extractPptxText(buffer, entries);
  } else {
    throw new Error(`Unsupported Office format for ${file.name}.`);
  }

  if (!text.trim()) {
    throw new Error(
      `No readable text could be extracted from ${file.name}. If it contains scanned images, try exporting it as a PDF.`
    );
  }

  return truncateExtractedText(text);
}

export async function readAttachmentFromFile(
  file: File,
  classification: Exclude<FileClassification, 'legacy-office' | 'unsupported'>
): Promise<Attachment> {
  const id = `${file.name}-${file.lastModified}-${crypto.randomUUID()}`;
  const ext = getFileExtension(file.name);
  const mediaType = file.type || EXTENSION_MIME_MAP[ext] || 'application/octet-stream';

  if (classification === 'image') {
    const dataUrl = await readAsDataUrl(file);
    return {
      id,
      name: file.name,
      mediaType,
      dataUrl,
      kind: 'image',
      sizeBytes: file.size,
    };
  }

  if (classification === 'pdf') {
    const dataUrl = await readAsDataUrl(file);
    return {
      id,
      name: file.name,
      mediaType: SUPPORTED_PDF_TYPE,
      dataUrl,
      kind: 'file',
      sizeBytes: file.size,
    };
  }

  if (classification === 'office') {
    const textContent = await extractOfficeDocumentText(file);
    return {
      id,
      name: file.name,
      mediaType,
      dataUrl: '',
      kind: 'file',
      textContent,
      sizeBytes: file.size,
    };
  }

  // Plain text / Markdown / CSV / JSON / Code
  const rawText = await file.text();
  if (!rawText.length) {
    throw new Error(`${file.name} appears to be empty.`);
  }
  if (rawText.includes('\u0000')) {
    throw new Error(`${file.name} appears to be a binary file and cannot be attached as text.`);
  }

  return {
    id,
    name: file.name,
    mediaType: mediaType === 'application/octet-stream' ? 'text/plain' : mediaType,
    dataUrl: '',
    kind: 'file',
    textContent: truncateExtractedText(rawText),
    sizeBytes: file.size,
  };
}
