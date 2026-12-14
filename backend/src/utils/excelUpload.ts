import { Readable } from 'node:stream';
import ExcelJS from 'exceljs';
import multer from 'multer';
import type { StudentProfileFieldDef } from '../services/systemSettingsService.js';
import { badRequest } from './errors.js';

export const MAX_SPREADSHEET_BYTES = 10 * 1024 * 1024; // 10 MB

const ALLOWED_EXTENSIONS = ['.xlsx', '.csv'];

export const spreadsheetUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_SPREADSHEET_BYTES },
  fileFilter: (_req, file, cb) => {
    const lower = file.originalname.toLowerCase();
    const ok = ALLOWED_EXTENSIONS.some((ext) => lower.endsWith(ext));
    if (!ok) {
      return cb(badRequest('Only Excel (.xlsx) or CSV (.csv) files are allowed', 'INVALID_FILE_TYPE'));
    }
    cb(null, true);
  },
});

export interface ParsedStudentImportRow {
  rowNumber: number;
  rollNumber: string;
  fullName: string;
  email: string;
  batch?: string;
  department?: string;
  section?: string;
  phone?: string;
  cgpa?: number;
  activeBacklogs?: number;
  tenthPercent?: number;
  twelfthPercent?: number;
  skills?: string[];
  githubUrl?: string;
  linkedinUrl?: string;
  customFields?: Record<string, string>;
  password?: string;
  rowErrors?: string[];
}

const COLUMN_ALIASES: Record<string, string[]> = {
  rollNumber: ['roll', 'roll_number', 'roll number', 'rollno', 'roll no', 'student_id', 'student id', 'uai_id', 'uai id', 'id', 'registration', 'enrollment', 'reg_no'],
  fullName: ['name', 'full_name', 'full name', 'student_name', 'student name', 'student'],
  email: ['email', 'email_id', 'email address', 'mail', 'e-mail'],
  batch: ['batch', 'year', 'academic_year', 'academic year', 'cohort', 'class'],
  department: ['department', 'dept', 'branch', 'program', 'school', 'stream'],
  section: ['section', 'sec', 'division', 'div'],
  phone: ['phone', 'mobile', 'contact', 'phone_number', 'phone number'],
  cgpa: ['cgpa', 'gpa', 'grade', 'cgpa / gpa'],
  activeBacklogs: ['active_backlogs', 'active backlogs', 'backlogs', 'backlog'],
  tenthPercent: ['tenth_percent', '10th', '10th_percent', '10th %', '10th percentage', 'tenth', 'tenth percentage', 'class 10', 'ssc'],
  twelfthPercent: ['twelfth_percent', '12th', '12th_percent', '12th %', '12th percentage', 'twelfth', 'twelfth percentage', 'class 12', 'hsc'],
  skills: ['skills', 'tech_skills', 'technical_skills'],
  githubUrl: ['github', 'github_url', 'github url'],
  linkedinUrl: ['linkedin', 'linkedin_url', 'linkedin url'],
  password: ['password', 'pass', 'temp_password', 'temporary_password'],
};

function resolveHeaderKey(rawHeader: string, customFields: StudentProfileFieldDef[]): string | null {
  const normalized = rawHeader.trim().toLowerCase().replace(/[\s_-]+/g, ' ');
  for (const [canonical, aliases] of Object.entries(COLUMN_ALIASES)) {
    if (aliases.some((alias) => alias.replace(/[\s_-]+/g, ' ') === normalized)) {
      return canonical;
    }
  }

  for (const cf of customFields) {
    const keyNorm = cf.key.trim().toLowerCase().replace(/[\s_-]+/g, ' ');
    const labelNorm = cf.label.trim().toLowerCase().replace(/[\s_-]+/g, ' ');
    if (normalized === keyNorm || normalized === labelNorm) {
      return `custom:${cf.key}`;
    }
  }
  return null;
}

function extractCellString(val: ExcelJS.CellValue): string {
  if (val === null || val === undefined) return '';
  if (typeof val === 'string' || typeof val === 'number' || typeof val === 'boolean') {
    return String(val).trim();
  }
  if (val instanceof Date) {
    return val.toISOString().slice(0, 10);
  }
  if (typeof val === 'object') {
    if ('text' in val && val.text !== undefined) return String(val.text).trim();
    if ('result' in val && val.result !== undefined) return String(val.result).trim();
    if ('hyperlink' in val && val.hyperlink !== undefined) return String(val.hyperlink).trim();
    if ('richText' in val && Array.isArray(val.richText)) {
      return val.richText.map((part) => part.text ?? '').join('').trim();
    }
  }
  return '';
}

function sanitizeExcelCell(val: unknown): string | number {
  if (typeof val === 'number') return val;
  const s = val === undefined || val === null ? '' : String(val);
  return /^[=+\-@\t\r]/.test(s.trimStart()) ? `'${s}` : s;
}

export async function parseSpreadsheetToStudentRows(
  buffer: Buffer,
  customFields: StudentProfileFieldDef[] = []
): Promise<ParsedStudentImportRow[]> {
  const workbook = new ExcelJS.Workbook();
  const isZipXlsx = buffer.length >= 2 && buffer[0] === 0x50 && buffer[1] === 0x4b;
  if (isZipXlsx) {
    await workbook.xlsx.load(buffer as any);
  } else {
    await workbook.csv.read(Readable.from(buffer));
  }

  const sheet = workbook.worksheets[0];
  if (!sheet || sheet.rowCount === 0) {
    throw badRequest('Uploaded spreadsheet contains no worksheets or rows');
  }

  const headerRow = sheet.getRow(1);
  const headersByCol = new Map<number, string>();
  headerRow.eachCell({ includeEmpty: false }, (cell, colNumber) => {
    const text = extractCellString(cell.value);
    if (text) headersByCol.set(colNumber, text);
  });

  if (headersByCol.size === 0) {
    throw badRequest('Uploaded spreadsheet has no header columns in row 1');
  }

  const results: ParsedStudentImportRow[] = [];

  sheet.eachRow({ includeEmpty: false }, (row, rowNumber) => {
    if (rowNumber === 1) return;

    const mapped: Partial<ParsedStudentImportRow> = {
      rowNumber,
      customFields: {},
    };
    const rowErrors: string[] = [];

    for (const [colNumber, colHeader] of headersByCol.entries()) {
      const target = resolveHeaderKey(colHeader, customFields);
      if (!target) continue;
      const strVal = extractCellString(row.getCell(colNumber).value);
      if (!strVal) continue;

      if (target.startsWith('custom:')) {
        const cfKey = target.slice('custom:'.length);
        mapped.customFields![cfKey] = strVal;
      } else if (target === 'cgpa' || target === 'tenthPercent' || target === 'twelfthPercent') {
        const num = Number(strVal);
        if (Number.isNaN(num)) {
          rowErrors.push(`Invalid numeric value "${strVal}" for ${target}`);
        } else {
          (mapped as any)[target] = num;
        }
      } else if (target === 'activeBacklogs') {
        const num = Number(strVal);
        if (Number.isNaN(num) || !Number.isInteger(num)) {
          rowErrors.push(`Invalid integer "${strVal}" for active_backlogs`);
        } else {
          mapped.activeBacklogs = num;
        }
      } else if (target === 'skills') {
        mapped.skills = strVal
          .split(/[;,]/)
          .map((s) => s.trim())
          .filter(Boolean);
      } else {
        (mapped as any)[target] = strVal;
      }
    }

    if (mapped.rollNumber || mapped.fullName || mapped.email) {
      results.push({
        rowNumber: mapped.rowNumber!,
        rollNumber: (mapped.rollNumber ?? '').toUpperCase(),
        fullName: mapped.fullName ?? '',
        email: (mapped.email ?? '').toLowerCase(),
        batch: mapped.batch,
        department: mapped.department,
        section: mapped.section,
        phone: mapped.phone,
        cgpa: mapped.cgpa,
        activeBacklogs: mapped.activeBacklogs,
        tenthPercent: mapped.tenthPercent,
        twelfthPercent: mapped.twelfthPercent,
        skills: mapped.skills,
        githubUrl: mapped.githubUrl,
        linkedinUrl: mapped.linkedinUrl,
        customFields: mapped.customFields,
        password: mapped.password,
        ...(rowErrors.length > 0 ? { rowErrors } : {}),
      });
    }
  });

  return results;
}

export async function generateStudentTemplateWorkbook(params: {
  batches: string[];
  departments: string[];
  customFields: StudentProfileFieldDef[];
}): Promise<Buffer> {
  const sampleBatch1 = params.batches[0] || '1st Year';
  const sampleBatch2 = params.batches[1] || sampleBatch1;
  const sampleDept1 = params.departments[0] || 'Computer Science & AI';
  const sampleDept2 = params.departments[1] || sampleDept1;

  const extraFields = params.customFields.filter(
    (f) => f.enabled && f.key !== 'githubUrl' && f.key !== 'linkedinUrl'
  );

  const buildRow = (
    roll: string,
    name: string,
    email: string,
    batch: string,
    dept: string,
    sec: string,
    cgpa: number
  ) => {
    const base: Record<string, string | number> = {
      roll_number: roll,
      full_name: name,
      email,
      batch: sanitizeExcelCell(batch),
      department: sanitizeExcelCell(dept),
      section: sanitizeExcelCell(sec),
      phone: '+91 9876543210',
      cgpa,
      active_backlogs: 0,
      tenth_percent: 88,
      twelfth_percent: 86,
      skills: 'Python; React; SQL',
      github_url: 'https://github.com/example',
      linkedin_url: 'https://linkedin.com/in/example',
      password: '',
    };
    for (const ef of extraFields) {
      base[ef.key] = sanitizeExcelCell(ef.placeholder || '');
    }
    return base;
  };

  const rows = [
    buildRow('UAI2027CS101', 'Aarav Sharma', 'aarav.sharma@universalai.in', sampleBatch1, sampleDept1, 'A', 8.75),
    buildRow('UAI2027DS102', 'Diya Mehta', 'diya.mehta@universalai.in', sampleBatch2, sampleDept2, 'B', 9.1),
  ];

  const wb = new ExcelJS.Workbook();
  wb.creator = 'ConnectX Placement Cell';

  const ws = wb.addWorksheet('Students', {
    views: [{ state: 'frozen', ySplit: 1 }],
  });
  const keys = Object.keys(rows[0]);
  ws.columns = keys.map((key) => ({
    header: key,
    key,
    width: Math.max(key.length + 5, 19),
    style: {
      alignment: { vertical: 'middle' },
    },
  }));
  for (const r of rows) {
    ws.addRow(r);
  }

  const headerRow = ws.getRow(1);
  headerRow.height = 26;
  headerRow.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 11 };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0B1E3D' } };
    cell.alignment = { vertical: 'middle', horizontal: 'left' };
    cell.border = {
      bottom: { style: 'medium', color: { argb: 'FF1D4ED8' } },
    };
  });

  if (keys.length > 0) {
    ws.autoFilter = {
      from: { row: 1, column: 1 },
      to: { row: 1, column: keys.length },
    };
  }

  const colIndexOf = (name: string) => keys.indexOf(name) + 1;
  const colLetter = (idx: number) => {
    let col = '';
    let n = idx;
    while (n > 0) {
      const rem = (n - 1) % 26;
      col = String.fromCharCode(65 + rem) + col;
      n = Math.floor((n - 1) / 26);
    }
    return col;
  };

  // Number formatting + Excel data validation across data entry rows 2..500
  const maxTemplateRow = 500;
  const batchColIdx = colIndexOf('batch');
  const deptColIdx = colIndexOf('department');
  const cgpaColIdx = colIndexOf('cgpa');
  const backlogsColIdx = colIndexOf('active_backlogs');
  const tenthColIdx = colIndexOf('tenth_percent');
  const twelfthColIdx = colIndexOf('twelfth_percent');

  if (cgpaColIdx > 0) ws.getColumn(cgpaColIdx).numFmt = '0.00';
  if (backlogsColIdx > 0) ws.getColumn(backlogsColIdx).numFmt = '0';
  if (tenthColIdx > 0) ws.getColumn(tenthColIdx).numFmt = '0.0';
  if (twelfthColIdx > 0) ws.getColumn(twelfthColIdx).numFmt = '0.0';

  const batchListFormula =
    params.batches.length > 0
      ? `"${params.batches.map((b) => sanitizeExcelCell(b)).join(',').slice(0, 240)}"`
      : undefined;
  const deptListFormula =
    params.departments.length > 0
      ? `"${params.departments.map((d) => sanitizeExcelCell(d)).join(',').slice(0, 240)}"`
      : undefined;

  for (let rowNum = 2; rowNum <= maxTemplateRow; rowNum += 1) {
    if (batchColIdx > 0 && batchListFormula) {
      ws.getCell(`${colLetter(batchColIdx)}${rowNum}`).dataValidation = {
        type: 'list',
        allowBlank: true,
        formulae: [batchListFormula],
        showErrorMessage: false,
      };
    }
    if (deptColIdx > 0 && deptListFormula) {
      ws.getCell(`${colLetter(deptColIdx)}${rowNum}`).dataValidation = {
        type: 'list',
        allowBlank: true,
        formulae: [deptListFormula],
        showErrorMessage: false,
      };
    }
    if (cgpaColIdx > 0) {
      ws.getCell(`${colLetter(cgpaColIdx)}${rowNum}`).dataValidation = {
        type: 'decimal',
        operator: 'between',
        allowBlank: true,
        formulae: [0, 10],
        errorTitle: 'Invalid CGPA',
        error: 'Enter CGPA between 0.00 and 10.00',
      };
    }
    if (backlogsColIdx > 0) {
      ws.getCell(`${colLetter(backlogsColIdx)}${rowNum}`).dataValidation = {
        type: 'whole',
        operator: 'between',
        allowBlank: true,
        formulae: [0, 50],
        errorTitle: 'Invalid Backlogs',
        error: 'Enter a whole number >= 0',
      };
    }
    for (const pctIdx of [tenthColIdx, twelfthColIdx]) {
      if (pctIdx > 0) {
        ws.getCell(`${colLetter(pctIdx)}${rowNum}`).dataValidation = {
          type: 'decimal',
          operator: 'between',
          allowBlank: true,
          formulae: [0, 100],
          errorTitle: 'Invalid Percentage',
          error: 'Enter percentage between 0 and 100',
        };
      }
    }
  }

  const metaSheet = wb.addWorksheet('Reference_Settings');
  metaSheet.columns = [
    { header: 'Setting', key: 'setting', width: 32 },
    { header: 'Values / Specification', key: 'values', width: 78 },
  ];
  metaSheet.getRow(1).eachCell((cell) => {
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0B1E3D' } };
  });
  metaSheet.addRow({
    setting: 'Defined Roster Columns',
    values:
      'Required: roll_number, full_name | Recommended: email, batch, department, section, phone, cgpa, active_backlogs, tenth_percent, twelfth_percent | Optional: skills, github_url, linkedin_url, password + configured custom fields',
  });
  metaSheet.addRow({
    setting: 'Admin-Locked Academic Fields',
    values:
      'roll_number (UAI ID), full_name, batch, department, cgpa, active_backlogs (integer), tenth_percent (0-100), twelfth_percent (0-100). Re-uploading an existing roll_number safely updates those fields.',
  });
  metaSheet.addRow({ setting: 'Configured Batches / Cohorts', values: sanitizeExcelCell(params.batches.join(', ')) });
  metaSheet.addRow({ setting: 'Configured Departments', values: sanitizeExcelCell(params.departments.join(', ')) });
  metaSheet.addRow({
    setting: 'Custom Profile Fields',
    values: sanitizeExcelCell(
      params.customFields
        .filter((f) => f.enabled)
        .map((f) => `${f.label} (${f.key})`)
        .join(', ')
    ),
  });
  metaSheet.addRow({
    setting: 'Notes',
    values:
      'Leave password blank to auto-generate temporary password. Use "Assign all uploaded students" checkbox during import to place every row into a single target batch.',
  });

  const arrayBuffer = await wb.xlsx.writeBuffer();
  return Buffer.from(arrayBuffer);
}
