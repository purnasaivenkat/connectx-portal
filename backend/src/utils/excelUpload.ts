import multer from 'multer';
import * as XLSX from 'xlsx';
import type { StudentProfileFieldDef } from '../services/systemSettingsService.js';
import { badRequest } from './errors.js';

export const MAX_SPREADSHEET_BYTES = 10 * 1024 * 1024; // 10 MB

const ALLOWED_EXTENSIONS = ['.xlsx', '.xls', '.csv'];

export const spreadsheetUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_SPREADSHEET_BYTES },
  fileFilter: (_req, file, cb) => {
    const lower = file.originalname.toLowerCase();
    const ok = ALLOWED_EXTENSIONS.some((ext) => lower.endsWith(ext));
    if (!ok) {
      return cb(badRequest('Only Excel (.xlsx, .xls) or CSV (.csv) files are allowed', 'INVALID_FILE_TYPE'));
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
  rollNumber: ['roll', 'roll_number', 'roll number', 'rollno', 'roll no', 'student_id', 'student id', 'id', 'registration', 'enrollment', 'reg_no'],
  fullName: ['name', 'full_name', 'full name', 'student_name', 'student name', 'student'],
  email: ['email', 'email_id', 'email address', 'mail', 'e-mail'],
  batch: ['batch', 'year', 'academic_year', 'academic year', 'cohort', 'class'],
  department: ['department', 'dept', 'branch', 'program', 'school'],
  section: ['section', 'sec', 'division', 'div'],
  phone: ['phone', 'mobile', 'contact', 'phone_number', 'phone number'],
  cgpa: ['cgpa', 'gpa', 'grade'],
  activeBacklogs: ['active_backlogs', 'active backlogs', 'backlogs', 'backlog'],
  tenthPercent: ['tenth_percent', '10th', '10th_percent', '10th %', 'tenth', 'ssc'],
  twelfthPercent: ['twelfth_percent', '12th', '12th_percent', '12th %', 'twelfth', 'hsc'],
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

export function parseSpreadsheetToStudentRows(
  buffer: Buffer,
  customFields: StudentProfileFieldDef[] = []
): ParsedStudentImportRow[] {
  const workbook = XLSX.read(buffer, { type: 'buffer' });
  const firstSheetName = workbook.SheetNames[0];
  if (!firstSheetName) {
    throw badRequest('Uploaded spreadsheet contains no worksheets');
  }
  const sheet = workbook.Sheets[firstSheetName];
  const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });

  const results: ParsedStudentImportRow[] = [];
  rawRows.forEach((rawRow, idx) => {
    const mapped: Partial<ParsedStudentImportRow> = {
      rowNumber: idx + 2,
      customFields: {},
    };

    const rowErrors: string[] = [];

    for (const [colKey, cellVal] of Object.entries(rawRow)) {
      const target = resolveHeaderKey(colKey, customFields);
      if (!target) continue;
      const strVal = String(cellVal ?? '').trim();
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

export function generateStudentTemplateWorkbook(params: {
  batches: string[];
  departments: string[];
  customFields: StudentProfileFieldDef[];
}): Buffer {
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
    const base: Record<string, unknown> = {
      roll_number: roll,
      full_name: name,
      email,
      batch,
      department: dept,
      section: sec,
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
      base[ef.key] = ef.placeholder || '';
    }
    return base;
  };

  const rows = [
    buildRow('UAI2027CS101', 'Aarav Sharma', 'aarav.sharma@universalai.in', sampleBatch1, sampleDept1, 'A', 8.75),
    buildRow('UAI2027DS102', 'Diya Mehta', 'diya.mehta@universalai.in', sampleBatch2, sampleDept2, 'B', 9.10),
  ];

  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.json_to_sheet(rows);
  ws['!cols'] = Object.keys(rows[0]).map((key) => ({ wch: Math.max(key.length + 4, 18) }));
  XLSX.utils.book_append_sheet(wb, ws, 'Students');

  const metaRows = [
    { Setting: 'Configured Batches / Cohorts', Values: params.batches.join(', ') },
    { Setting: 'Configured Departments', Values: params.departments.join(', ') },
    {
      Setting: 'Custom Profile Fields',
      Values: params.customFields.filter((f) => f.enabled).map((f) => `${f.label} (${f.key})`).join(', '),
    },
    {
      Setting: 'Notes',
      Values: 'Leave password blank to auto-generate temporary password. Use "Assign all uploaded students" checkbox during import to place every row into a single target batch.',
    },
  ];
  const metaSheet = XLSX.utils.json_to_sheet(metaRows);
  metaSheet['!cols'] = [{ wch: 28 }, { wch: 70 }];
  XLSX.utils.book_append_sheet(wb, metaSheet, 'Reference_Settings');

  return Buffer.from(XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }));
}
