import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Award,
  Building2,
  Check,
  CheckCircle2,
  Copy,
  Edit3,
  ExternalLink,
  Eye,
  EyeOff,
  History,
  Image as ImageIcon,
  KeyRound,
  Layers,
  Link2,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Shield,
  Sliders,
  Trash2,
  Trophy,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import type {
  Achievement,
  AdminRole,
  AuditLogEntry,
  AuthUser,
  BrandingConfig,
  Hackathon,
  HackathonStatus,
  PlatformSettings,
  RegistrationConfig,
  RegistrationKeyRule,
  StudentProfileFieldDef,
} from '@/types';
import { useAuth } from '@/context/AuthContext';
import { useNotificationCenter } from '@/context/NotificationCenterContext';
import { useSystemConfig } from '@/context/SystemConfigContext';
import { ROLE_DEFINITIONS } from '@/rbac/permissions';
import {
  achievementsService,
  authService,
  hackathonsService,
  mediaService,
  settingsService,
} from '@/services/api';
import { API_CONFIG } from '@/services/api/apiClient';
import { formatDate, formatDateTime } from '@/utils/formatters';
import {
  Badge,
  Button,
  Card,
  CardHeader,
  ConfirmModal,
  Modal,
  PageHeader,
  PaginationBar,
} from '@/components/ui';

type PendingConfirmAction =
  | { kind: 'batch'; index: number; label: string }
  | { kind: 'department'; idx: number; label: string }
  | { kind: 'designation'; idx: number; label: string }
  | { kind: 'reset'; key: string }
  | { kind: 'staff'; target: AuthUser }
  | { kind: 'cohort_key'; id: string; code: string }
  | { kind: 'hackathon'; id: string; title: string }
  | { kind: 'achievement'; id: string; title: string };

const SETTINGS_PAGE_SIZE = 25;

import type { BadgeVariant } from '@/components/ui/Badge';

type TopTab =
  | 'profile'
  | 'academic_structure'
  | 'access'
  | 'hackathons'
  | 'achievements'
  | 'rules'
  | 'audit';
type StructureSubTab = 'batches' | 'departments' | 'designations' | 'profile_fields';

const ROLE_BADGE_MAP: Record<AdminRole, BadgeVariant> = {
  super_admin: 'violet',
  placement_officer: 'info',
  coordinator: 'success',
  faculty_viewer: 'neutral',
};

function resizeAvatarDataUrl(file: File, maxDim = 256): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read image'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image file'));
      img.onload = () => {
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) return reject(new Error('Canvas unavailable'));
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.84));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

function ImageMediaField({
  label,
  value,
  folder = 'hackathons',
  onChange,
  onError,
}: {
  label: string;
  value: string;
  folder?: 'hackathons' | 'achievements' | 'branding' | 'avatars';
  onChange: (next: string) => void;
  onError: (msg: string) => void;
}) {
  const [uploading, setUploading] = useState(false);

  return (
    <div className="space-y-1.5">
      <label className="block font-medium text-slate-700">{label}</label>
      <div className="flex flex-wrap items-center gap-2">
        <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-uai-navy hover:bg-slate-50">
          <ImageIcon className="h-3.5 w-3.5 text-uai-royal" /> {uploading ? 'Uploading...' : 'Upload Image'}
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp,image/gif"
            disabled={uploading}
            className="hidden"
            onChange={async (e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (!file) return;
              if (file.size > 5 * 1024 * 1024) {
                onError('Image exceeds the 5 MB size limit.');
                return;
              }
              setUploading(true);
              try {
                if (!API_CONFIG.useMockApi) {
                  const res = await mediaService.uploadImage(file, folder);
                  onChange(res.publicUrl);
                } else {
                  const dataUrl = await resizeAvatarDataUrl(file, 960);
                  onChange(dataUrl);
                }
              } catch {
                try {
                  const dataUrl = await resizeAvatarDataUrl(file, 960);
                  onChange(dataUrl);
                } catch {
                  onError('Could not process or upload selected image file.');
                }
              } finally {
                setUploading(false);
              }
            }}
          />
        </label>
        {value && (
          <button
            type="button"
            onClick={() => onChange('')}
            className="text-xs font-medium text-rose-600 hover:underline cursor-pointer"
          >
            Clear image
          </button>
        )}
      </div>
      <input
        type="url"
        value={value.startsWith('data:') ? '' : value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="Or paste HTTPS image URL..."
        className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
      />
      {value && (
        <div className="overflow-hidden rounded-lg border border-slate-200 bg-slate-50">
          <img src={value} alt={label} className="h-24 w-full object-cover" />
        </div>
      )}
    </div>
  );
}

export function SettingsPage() {
  const { user, can, refreshSessionUser } = useAuth();
  const { notify: pushNotification } = useNotificationCenter();
  const {
    batches,
    departments,
    designations,
    studentProfileFields,
    branding,
    reloadStructure,
    setStructureSnapshot,
  } = useSystemConfig();

  const canWrite = can('settings:write');
  const [searchParams] = useSearchParams();
  const initialParamTab = searchParams.get('tab') as TopTab | null;
  const [activeTab, setActiveTab] = useState<TopTab>(
    initialParamTab || (canWrite ? 'academic_structure' : 'profile')
  );
  const [subTab, setSubTab] = useState<StructureSubTab>('batches');

  const [settings, setSettings] = useState<PlatformSettings | null>(null);
  const [logs, setLogs] = useState<AuditLogEntry[]>([]);
  const [staffUsers, setStaffUsers] = useState<AuthUser[]>([]);
  const [brandingForm, setBrandingForm] = useState<BrandingConfig>(branding);

  // Enclosed Hackathons (startTime + endDate/endTime auto-delete on close) & Permanent Achievements
  const [hackathons, setHackathons] = useState<Hackathon[]>([]);
  const [hackForm, setHackForm] = useState({
    title: '',
    organizer: 'ConnectX Placement Club',
    sponsorCompanyName: '',
    mode: 'hybrid' as 'online' | 'offline' | 'hybrid',
    startDate: new Date().toISOString().slice(0, 10),
    startTime: '09:00',
    endDate: new Date(Date.now() + 7 * 86400_000).toISOString().slice(0, 10),
    endTime: '23:59',
    registrationDeadline: new Date(Date.now() + 5 * 86400_000).toISOString().slice(0, 10),
    maxTeamSize: 4,
    prizePool: '₹1,00,000',
    ppoOpportunity: true,
    autoDeleteOnClose: true,
    tracksText: 'AI & ML, Cloud, FinTech',
    description: '',
    imageUrl: '',
    externalLink: '',
  });

  const [achievements, setAchievements] = useState<Achievement[]>([]);
  const [achForm, setAchForm] = useState({
    title: '',
    studentName: '',
    studentRollNumber: '',
    batch: batches[0] || '1st Year',
    category: 'placement',
    badgeLabel: 'Top Achiever',
    awardedDate: new Date().toISOString().slice(0, 10),
    description: '',
    imageUrl: '',
  });

  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmAction, setConfirmAction] = useState<PendingConfirmAction | null>(null);
  const [staffPage, setStaffPage] = useState(1);
  const [auditPage, setAuditPage] = useState(1);
  const [auditSearch, setAuditSearch] = useState('');

  // Profile & Security state
  const [profileForm, setProfileForm] = useState({
    prefix: user?.prefix || '',
    fullName: user?.fullName || '',
    department: user?.department || departments[0] || '',
    designation: user?.designation || designations[0] || '',
    profilePicUrl: user?.profilePicUrl || '',
  });
  const [pwForm, setPwForm] = useState({ current: '', next: '', confirm: '' });
  const [showCurrentPw, setShowCurrentPw] = useState(false);
  const [showNextPw, setShowNextPw] = useState(false);
  const [regCodeForm, setRegCodeForm] = useState<RegistrationConfig>({
    enabled: true,
    secretCode: 'CONNECTX-2026',
    keys: [],
  });
  const [newKeyDraft, setNewKeyDraft] = useState({
    code: '',
    label: '',
    batch: batches?.[0] || '1st Year',
    department: departments?.[0] || 'Computer Science & AI',
    degree: 'B.Tech',
    university: 'Universal AI University',
    section: '',
  });
  const [showRegSecret, setShowRegSecret] = useState(false);

  // Batches / Departments / Designations editors
  const [newBatch, setNewBatch] = useState('');
  const [renamingBatchIdx, setRenamingBatchIdx] = useState<number | null>(null);
  const [renameBatchValue, setRenameBatchValue] = useState('');
  const [newDepartment, setNewDepartment] = useState('');
  const [newDesignation, setNewDesignation] = useState('');

  // Custom Student Profile Fields editor
  const [newField, setNewField] = useState<{
    key: string;
    label: string;
    section: string;
    fieldType: 'url' | 'text' | 'number';
    placeholder: string;
    required: boolean;
  }>({
    key: '',
    label: '',
    section: 'Coding & Developer Profiles',
    fieldType: 'url',
    placeholder: 'https://...',
    required: false,
  });

  // Grant Staff Access form & modals
  const [grantForm, setGrantForm] = useState({
    email: '',
    prefix: '',
    fullName: '',
    designation: designations?.[1] || designations?.[0] || 'Placement Officer',
    department: departments?.[0] || 'Training & Placement Cell',
    role: 'placement_officer' as AdminRole,
    password: '',
    allowDeleteStudents: false,
    allowPublishDrives: false,
  });
  const [showGrantPw, setShowGrantPw] = useState(false);
  const [editingStaff, setEditingStaff] = useState<AuthUser | null>(null);
  const [resetStaffTarget, setResetStaffTarget] = useState<AuthUser | null>(null);
  const [resetStaffPw, setResetStaffPw] = useState('');
  const [showResetPw, setShowResetPw] = useState(false);

  const noticeTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (noticeTimerRef.current) window.clearTimeout(noticeTimerRef.current);
    };
  }, []);

  const notify = (msg: string) => {
    setError(null);
    setSavedNotice(msg);
    pushNotification({ title: 'Settings Updated', message: msg, module: 'Settings', variant: 'success' });
    if (noticeTimerRef.current) window.clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = window.setTimeout(() => setSavedNotice(null), 3000);
  };

  useEffect(() => {
    if (!error) return;
    pushNotification({ title: 'Settings Error', message: error, module: 'Settings', variant: 'error' });
    const t = window.setTimeout(() => setError(null), 3000);
    return () => window.clearTimeout(t);
  }, [error, pushNotification]);

  const loadAll = async () => {
    try {
      const [s, l, usersList, hacksList, achList, regCfg] = await Promise.all([
        settingsService.getSettings().catch(() => null),
        settingsService.getAuditLogs().catch(() => []),
        settingsService.listUsers().catch(() => []),
        hackathonsService.list().catch(() => []),
        achievementsService.list().catch(() => []),
        canWrite ? settingsService.getRegistrationCode().catch(() => null) : Promise.resolve(null),
      ]);
      if (s) setSettings(s);
      setLogs(l);
      setStaffUsers(usersList);
      setHackathons(hacksList);
      setAchievements(achList);
      if (regCfg) setRegCodeForm(regCfg);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load settings');
    }
  };

  useEffect(() => {
    void loadAll();
  }, []);

  useEffect(() => {
    const paramTab = searchParams.get('tab') as TopTab | null;
    if (paramTab) {
      setActiveTab(paramTab);
    }
  }, [searchParams]);

  useEffect(() => {
    setBrandingForm(branding);
  }, [branding]);

  useEffect(() => {
    if (user) {
      setProfileForm({
        prefix: user.prefix || '',
        fullName: user.fullName || '',
        department: user.department || departments[0] || '',
        designation: user.designation || designations[0] || '',
        profilePicUrl: user.profilePicUrl || '',
      });
    }
  }, [user, departments, designations]);

  // -------------------------------------------------------------------------
  // Handlers: Profile & Security
  // -------------------------------------------------------------------------
  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await authService.updateProfile({
        prefix: profileForm.prefix,
        fullName: profileForm.fullName,
        department: profileForm.department,
        designation: profileForm.designation,
        profilePicUrl: profileForm.profilePicUrl || null,
      });
      await refreshSessionUser();
      notify('Account profile updated.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Profile update failed');
    } finally {
      setSaving(false);
    }
  };

  const handleChangePassword = async (e: FormEvent) => {
    e.preventDefault();
    if (pwForm.next.length < 8) {
      setError('New password must be at least 8 characters.');
      return;
    }
    if (pwForm.next !== pwForm.confirm) {
      setError('New password and confirmation do not match.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await authService.changePassword(pwForm.current, pwForm.next);
      setPwForm({ current: '', next: '', confirm: '' });
      notify('Password updated cleanly.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Password change failed');
    } finally {
      setSaving(false);
    }
  };

  // -------------------------------------------------------------------------
  // Handlers: Batches, Departments, Designations, Custom Profile Fields
  // -------------------------------------------------------------------------
  const persistBatches = async (next: string[], message: string) => {
    setSaving(true);
    setError(null);
    try {
      const res = await settingsService.updateBatches(next);
      setStructureSnapshot({ batches: res.batches });
      await reloadStructure();
      notify(message);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update batches');
    } finally {
      setSaving(false);
    }
  };

  const handleAddBatch = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = newBatch.trim();
    if (!trimmed) return;
    if (batches.some((b) => b.toLowerCase() === trimmed.toLowerCase())) {
      setError(`Batch "${trimmed}" already exists.`);
      return;
    }
    await persistBatches([...batches, trimmed], `Added cohort "${trimmed}"`);
    setNewBatch('');
  };

  const handleSaveRenameBatch = async (index: number) => {
    const trimmed = renameBatchValue.trim();
    if (!trimmed) return;
    if (batches.some((b, idx) => idx !== index && b.toLowerCase() === trimmed.toLowerCase())) {
      setError(`Another batch already uses "${trimmed}".`);
      return;
    }
    const next = batches.map((b, idx) => (idx === index ? trimmed : b));
    await persistBatches(next, `Renamed cohort to "${trimmed}"`);
    setRenamingBatchIdx(null);
    setRenameBatchValue('');
  };

  const handleDeleteBatch = async (index: number) => {
    if (batches.length <= 1) return;
    const target = batches[index];
    await persistBatches(
      batches.filter((_, i) => i !== index),
      `Removed cohort "${target}"`
    );
  };

  const handleAddDepartment = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = newDepartment.trim();
    if (!trimmed) return;
    if (departments.some((d) => d.toLowerCase() === trimmed.toLowerCase())) {
      setError(`Department "${trimmed}" already exists.`);
      return;
    }
    setSaving(true);
    try {
      const res = await settingsService.updateDepartments([...departments, trimmed]);
      setStructureSnapshot({ departments: res.departments });
      setNewDepartment('');
      notify(`Added department "${trimmed}"`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save department');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteDepartment = async (idx: number) => {
    if (departments.length <= 1) return;
    setSaving(true);
    try {
      const res = await settingsService.updateDepartments(departments.filter((_, i) => i !== idx));
      setStructureSnapshot({ departments: res.departments });
      notify('Department removed.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete department');
    } finally {
      setSaving(false);
    }
  };

  const handleAddDesignation = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = newDesignation.trim();
    if (!trimmed) return;
    if (designations.some((d) => d.toLowerCase() === trimmed.toLowerCase())) {
      setError(`Designation "${trimmed}" already exists.`);
      return;
    }
    setSaving(true);
    try {
      const res = await settingsService.updateDesignations([...designations, trimmed]);
      setStructureSnapshot({ designations: res.designations });
      setNewDesignation('');
      notify(`Added designation "${trimmed}"`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save designation');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteDesignation = async (idx: number) => {
    if (designations.length <= 1) return;
    setSaving(true);
    try {
      const res = await settingsService.updateDesignations(designations.filter((_, i) => i !== idx));
      setStructureSnapshot({ designations: res.designations });
      notify('Designation removed.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete designation');
    } finally {
      setSaving(false);
    }
  };

  const persistProfileFields = async (next: StudentProfileFieldDef[], msg: string) => {
    setSaving(true);
    setError(null);
    try {
      const res = await settingsService.updateProfileFields(next);
      setStructureSnapshot({ studentProfileFields: res.fields });
      notify(msg);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save student profile fields');
    } finally {
      setSaving(false);
    }
  };

  const handleAddProfileField = async (e: FormEvent) => {
    e.preventDefault();
    const label = newField.label.trim();
    if (!label) return;
    const rawKey =
      newField.key.trim() ||
      label
        .replace(/[^a-zA-Z0-9\s]/g, '')
        .trim()
        .replace(/(?:^\w|[A-Z]|\b\w)/g, (word, i) => (i === 0 ? word.toLowerCase() : word.toUpperCase()))
        .replace(/\s+/g, '');

    if (!/^[a-zA-Z][a-zA-Z0-9_]*$/.test(rawKey)) {
      setError('Field key must start with a letter and contain only letters, digits, or underscores.');
      return;
    }
    if (studentProfileFields.some((f) => f.key.toLowerCase() === rawKey.toLowerCase())) {
      setError(`A profile field with key "${rawKey}" already exists.`);
      return;
    }

    const fieldDef: StudentProfileFieldDef = {
      key: rawKey,
      label,
      section: newField.section.trim() || 'Coding & Developer Profiles',
      fieldType: newField.fieldType,
      placeholder: newField.placeholder.trim() || undefined,
      required: newField.required,
      enabled: true,
      isCore: false,
    };
    await persistProfileFields([...studentProfileFields, fieldDef], `Added profile field "${label}"`);
    setNewField({
      key: '',
      label: '',
      section: 'Coding & Developer Profiles',
      fieldType: 'url',
      placeholder: 'https://...',
      required: false,
    });
  };

  const handleResetStructure = async (key: string) => {
    setSaving(true);
    try {
      const res = await settingsService.resetStructure(key);
      setStructureSnapshot(res);
      notify('Reset to system defaults.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Reset failed');
    } finally {
      setSaving(false);
    }
  };

  // -------------------------------------------------------------------------
  // Handlers: Staff & Role Access Control
  // -------------------------------------------------------------------------
  const handleGrantStaff = async (e: FormEvent) => {
    e.preventDefault();
    if (grantForm.password.length < 8) {
      setError('Temporary password must be at least 8 characters.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const grants: string[] = [];
      if (grantForm.allowDeleteStudents) grants.push('students:write');
      if (grantForm.allowPublishDrives) grants.push('drives:publish');

      const created = await settingsService.createUser({
        email: grantForm.email,
        prefix: grantForm.prefix,
        fullName: grantForm.fullName,
        designation: grantForm.designation,
        department: grantForm.department,
        role: grantForm.role,
        password: grantForm.password,
        permissionOverrides: grants.length > 0 ? { grant: grants } : undefined,
      });
      setStaffUsers((prev) => [...prev, created]);
      setGrantForm({
        ...grantForm,
        email: '',
        prefix: '',
        fullName: '',
        password: '',
        allowDeleteStudents: false,
        allowPublishDrives: false,
      });
      notify(`Granted ${grantForm.role} access to ${created.email}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not grant staff access');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveStaffEdit = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingStaff) return;
    setSaving(true);
    setError(null);
    try {
      const updated = await settingsService.updateUser(editingStaff.id, {
        prefix: editingStaff.prefix,
        fullName: editingStaff.fullName,
        role: editingStaff.role as AdminRole,
        department: editingStaff.department,
        designation: editingStaff.designation,
        isActive: editingStaff.isActive,
        permissionOverrides: editingStaff.permissionOverrides,
      });
      setStaffUsers((prev) => prev.map((u) => (u.id === updated.id ? updated : u)));
      setEditingStaff(null);
      notify(`Updated access for ${updated.email}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update staff user');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleStaffActive = async (target: AuthUser) => {
    setSaving(true);
    setError(null);
    try {
      const updated = await settingsService.updateUser(target.id, {
        isActive: !(target.isActive !== false),
      });
      setStaffUsers((prev) => prev.map((u) => (u.id === updated.id ? updated : u)));
      notify(`${updated.isActive !== false ? 'Enabled' : 'Disabled'} ${updated.email}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not change status');
    } finally {
      setSaving(false);
    }
  };

  const handleResetStaffPassword = async (e: FormEvent) => {
    e.preventDefault();
    if (!resetStaffTarget || resetStaffPw.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await settingsService.resetUserPassword(resetStaffTarget.id, resetStaffPw);
      setResetStaffTarget(null);
      setResetStaffPw('');
      notify('Staff password updated & stale tokens invalidated.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Password reset failed');
    } finally {
      setSaving(false);
    }
  };

  const handleRevokeStaff = async (target: AuthUser) => {
    setSaving(true);
    try {
      await settingsService.deleteUser(target.id);
      setStaffUsers((prev) => prev.filter((u) => u.id !== target.id));
      notify(`Revoked portal access for ${target.email}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Revoke failed');
    } finally {
      setSaving(false);
    }
  };

  // -------------------------------------------------------------------------
  // Handlers: Placement Rules & Branding
  // -------------------------------------------------------------------------
  const handleSaveRulesAndBranding = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      if (settings && settings.superDreamThresholdLpa < settings.dreamTierThresholdLpa) {
        setError('Super Dream threshold (LPA) must be greater than or equal to Dream threshold (LPA).');
        setSaving(false);
        return;
      }
      if (settings) {
        const updatedSettings = await settingsService.updateSettings({
          ...settings,
          institutionName: brandingForm.fullName.trim() || settings.institutionName,
        });
        setSettings(updatedSettings);
      }
      const updatedBrand = await settingsService.updateBranding(brandingForm);
      setStructureSnapshot({
        branding: updatedBrand,
        ...(settings
          ? {
              academicCycle: settings.academicCycle,
              placementCellEmail: settings.placementCellEmail,
              maxOffersPerStudent: settings.maxOffersPerStudent,
              dreamTierThresholdLpa: settings.dreamTierThresholdLpa,
              superDreamThresholdLpa: settings.superDreamThresholdLpa,
            }
          : {}),
      });
      await reloadStructure();
      notify('Placement rules & portal branding saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save rules/branding');
    } finally {
      setSaving(false);
    }
  };

  const persistRegConfig = async (next: RegistrationConfig, noticeMsg: string) => {
    setSaving(true);
    setError(null);
    try {
      const saved = await settingsService.updateRegistrationCode(next);
      setRegCodeForm(saved);
      await reloadStructure();
      notify(noticeMsg);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update cohort registration keys');
    } finally {
      setSaving(false);
    }
  };

  const handleGenerateRandomKeyCode = () => {
    const cleanBatch = (newKeyDraft.batch || 'COHORT').replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 6);
    const rand = Math.random().toString(36).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
    setNewKeyDraft((prev) => ({ ...prev, code: `UAI-${cleanBatch || 'STU'}-${rand || '2026'}` }));
  };

  const handleAddCohortKey = async (e: FormEvent) => {
    e.preventDefault();
    const code = newKeyDraft.code.trim();
    if (code.length < 2) {
      setError('Secret enrollment key must be at least 2 characters.');
      return;
    }
    if (regCodeForm.keys.some((k) => k.code.trim().toLowerCase() === code.toLowerCase())) {
      setError(`Enrollment key "${code}" already exists.`);
      return;
    }
    const createdKey: RegistrationKeyRule = {
      id: `key-${Date.now().toString(36)}`,
      code,
      label: newKeyDraft.label.trim() || `${newKeyDraft.batch} · ${newKeyDraft.department}`,
      batch: newKeyDraft.batch,
      department: newKeyDraft.department,
      degree: newKeyDraft.degree.trim() || 'B.Tech',
      university: newKeyDraft.university.trim() || 'Universal AI University',
      section: newKeyDraft.section.trim(),
      active: true,
      createdAt: new Date().toISOString(),
    };
    const nextKeys = [createdKey, ...regCodeForm.keys];
    await persistRegConfig(
      {
        enabled: regCodeForm.enabled,
        secretCode: nextKeys.find((k) => k.active)?.code ?? createdKey.code,
        keys: nextKeys,
      },
      `Created enrollment key "${createdKey.code}" for ${createdKey.batch} (${createdKey.department}).`
    );
    setNewKeyDraft((prev) => ({ ...prev, code: '', label: '', section: '' }));
  };

  const handleToggleCohortKey = async (keyId: string) => {
    const nextKeys = regCodeForm.keys.map((k) => (k.id === keyId ? { ...k, active: !k.active } : k));
    if (regCodeForm.enabled && !nextKeys.some((k) => k.active)) {
      setError('At least one active enrollment key must remain enabled while key-gated registration is on.');
      return;
    }
    await persistRegConfig(
      {
        enabled: regCodeForm.enabled,
        secretCode: nextKeys.find((k) => k.active)?.code ?? '',
        keys: nextKeys,
      },
      'Updated enrollment key status.'
    );
  };

  const handleRemoveCohortKey = async (keyId: string) => {
    const nextKeys = regCodeForm.keys.filter((k) => k.id !== keyId);
    if (regCodeForm.enabled && !nextKeys.some((k) => k.active)) {
      setError('Keep at least one active key or disable key requirement first.');
      return;
    }
    await persistRegConfig(
      {
        enabled: regCodeForm.enabled,
        secretCode: nextKeys.find((k) => k.active)?.code ?? '',
        keys: nextKeys,
      },
      'Removed cohort enrollment key.'
    );
  };

  const handleCreateHackathonInSettings = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const created = await hackathonsService.create({
        title: hackForm.title.trim(),
        organizer: hackForm.organizer.trim(),
        sponsorCompanyName: hackForm.sponsorCompanyName.trim() || undefined,
        mode: hackForm.mode,
        status: 'registration_open',
        startDate: hackForm.startDate,
        startTime: hackForm.startTime,
        endDate: hackForm.endDate,
        endTime: hackForm.endTime,
        registrationDeadline: hackForm.registrationDeadline,
        maxTeamSize: Number(hackForm.maxTeamSize),
        prizePool: hackForm.prizePool.trim(),
        ppoOpportunity: hackForm.ppoOpportunity,
        autoDeleteOnClose: hackForm.autoDeleteOnClose,
        tracks: hackForm.tracksText.split(',').map((t) => t.trim()).filter(Boolean),
        description: hackForm.description.trim(),
        imageUrl: hackForm.imageUrl.trim() || undefined,
        externalLink: hackForm.externalLink.trim() || undefined,
      });
      setHackathons((prev) => [created, ...prev]);
      setHackForm({ ...hackForm, title: '', description: '', imageUrl: '', externalLink: '' });
      notify(`Added Hackathon "${created.title}" (closes ${created.endDate} ${created.endTime ?? '23:59'}).`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create hackathon');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteHackathon = async (id: string) => {
    setSaving(true);
    setError(null);
    try {
      await hackathonsService.remove(id);
      setHackathons((prev) => prev.filter((h) => h.id !== id));
      notify('Hackathon removed from database.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to remove hackathon');
    } finally {
      setSaving(false);
    }
  };

  const handleCreateAchievement = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const created = await achievementsService.create({
        title: achForm.title.trim(),
        studentName: achForm.studentName.trim(),
        studentRollNumber: achForm.studentRollNumber.trim().toUpperCase(),
        batch: achForm.batch,
        category: achForm.category,
        badgeLabel: achForm.badgeLabel.trim() || 'Achiever',
        awardedDate: achForm.awardedDate,
        description: achForm.description.trim(),
        imageUrl: achForm.imageUrl.trim() || undefined,
        isFeatured: true,
      });
      setAchievements((prev) => [created, ...prev]);
      setAchForm({ ...achForm, title: '', studentName: '', studentRollNumber: '', description: '', imageUrl: '' });
      notify(`Added permanent achievement "${created.title}" to Student Portal.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add achievement');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteAchievement = async (id: string) => {
    setSaving(true);
    setError(null);
    try {
      await achievementsService.remove(id);
      setAchievements((prev) => prev.filter((a) => a.id !== id));
      notify('Achievement deleted.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete achievement');
    } finally {
      setSaving(false);
    }
  };

  const executeConfirmAction = async () => {
    if (!confirmAction || saving) return;
    const action = confirmAction;
    try {
      if (action.kind === 'batch') await handleDeleteBatch(action.index);
      else if (action.kind === 'department') await handleDeleteDepartment(action.idx);
      else if (action.kind === 'designation') await handleDeleteDesignation(action.idx);
      else if (action.kind === 'reset') await handleResetStructure(action.key);
      else if (action.kind === 'staff') await handleRevokeStaff(action.target);
      else if (action.kind === 'cohort_key') await handleRemoveCohortKey(action.id);
      else if (action.kind === 'hackathon') await handleDeleteHackathon(action.id);
      else if (action.kind === 'achievement') await handleDeleteAchievement(action.id);
    } finally {
      setConfirmAction(null);
    }
  };

  const paginatedStaffUsers = staffUsers.slice(
    (staffPage - 1) * SETTINGS_PAGE_SIZE,
    staffPage * SETTINGS_PAGE_SIZE
  );
  const filteredAuditLogs = logs.filter((log) => {
    const q = auditSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      log.actorName.toLowerCase().includes(q) ||
      log.action.toLowerCase().includes(q) ||
      log.targetResource.toLowerCase().includes(q) ||
      log.actorRole.toLowerCase().includes(q)
    );
  });
  const paginatedAuditLogs = filteredAuditLogs.slice(
    (auditPage - 1) * SETTINGS_PAGE_SIZE,
    auditPage * SETTINGS_PAGE_SIZE
  );

  const tabs: Array<{ id: TopTab; label: string; icon: typeof Layers; adminOnly?: boolean }> = [
    { id: 'academic_structure', label: 'Batches, Depts & Profile Fields', icon: Layers, adminOnly: true },
    { id: 'hackathons', label: 'Hackathons (Auto-Close)', icon: Trophy, adminOnly: true },
    { id: 'achievements', label: 'Achievements Showcase', icon: Award, adminOnly: true },
    { id: 'access', label: 'Faculty & Staff Access', icon: Shield, adminOnly: true },
    { id: 'rules', label: 'Placement Cell & Branding', icon: Sliders, adminOnly: true },
    { id: 'profile', label: 'My Profile & Password', icon: Users },
    { id: 'audit', label: 'Audit & Activity Logs', icon: History },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Settings & Governance Control Center"
        description="Single source of truth for academic cohorts/batches, departments, custom student profile sections, faculty RBAC accounts, and placement cell policies."
      />

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {error}
        </div>
      )}
      {savedNotice && (
        <div className="flex items-center gap-2 rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm font-medium text-uai-navy">
          <CheckCircle2 className="h-4 w-4 text-uai-royal" />
          {savedNotice}
        </div>
      )}

      {/* Top Navigation Pills */}
      <div className="flex flex-wrap gap-2 rounded-xl border border-uai-border bg-white p-2 shadow-xs">
        {tabs
          .filter((t) => !t.adminOnly || canWrite)
          .map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id)}
                className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold transition cursor-pointer ${
                  active
                    ? 'bg-uai-navy text-white shadow-xs'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-uai-navy'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {t.label}
              </button>
            );
          })}
      </div>

      {/* ==================================================================== */}
      {/* TAB 1: ACADEMIC STRUCTURE, BATCHES & STUDENT PROFILE FIELDS          */}
      {/* ==================================================================== */}
      {activeTab === 'academic_structure' && canWrite && (
        <div className="space-y-5">
          <Card className="p-5 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-1">
                <div className="flex items-center gap-2 text-uai-navy">
                  <KeyRound className="h-4 w-4 text-uai-royal" />
                  <h3 className="text-sm font-bold">Cohort Enrollment Keys (Student Self-Registration)</h3>
                </div>
                <p className="text-xs text-slate-500">
                  Pre-configure Batch, Stream, Degree &amp; University defaults per secret key. Students enter only the Key, ID, Name, Email &amp; Password — then enter Admin Approval.
                </p>
              </div>
              <div className="flex items-center gap-3">
                <label className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={regCodeForm.enabled}
                    onChange={(e) => {
                      const nextEnabled = e.target.checked;
                      void persistRegConfig(
                        { ...regCodeForm, enabled: nextEnabled },
                        nextEnabled ? 'Secret enrollment keys enabled.' : 'Secret key gate paused.'
                      );
                    }}
                  />
                  Require Key on Register
                </label>
                <button
                  type="button"
                  onClick={() => setShowRegSecret((v) => !v)}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50 cursor-pointer"
                >
                  {showRegSecret ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                  {showRegSecret ? 'Hide Keys' : 'Reveal Keys'}
                </button>
              </div>
            </div>

            <form
              onSubmit={handleAddCohortKey}
              className="grid grid-cols-1 gap-2.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 sm:grid-cols-2 lg:grid-cols-4"
            >
              <div className="sm:col-span-2 lg:col-span-2">
                <label className="mb-1 block text-[11px] font-semibold text-slate-700">Secret Enrollment Key *</label>
                <div className="flex gap-1.5">
                  <input
                    required
                    value={newKeyDraft.code}
                    onChange={(e) => setNewKeyDraft({ ...newKeyDraft, code: e.target.value })}
                    placeholder="e.g., UAI-2029-XYZ"
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-mono text-xs"
                  />
                  <Button type="button" size="sm" variant="outline" onClick={handleGenerateRandomKeyCode}>
                    Generate
                  </Button>
                </div>
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-700">Assigned Batch *</label>
                <select
                  value={newKeyDraft.batch}
                  onChange={(e) => setNewKeyDraft({ ...newKeyDraft, batch: e.target.value })}
                  className="w-full appearance-none rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 pr-8 text-xs"
                >
                  {batches.map((b) => (
                    <option key={b} value={b}>
                      {b}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-700">Assigned Stream / Dept *</label>
                <select
                  value={newKeyDraft.department}
                  onChange={(e) => setNewKeyDraft({ ...newKeyDraft, department: e.target.value })}
                  className="w-full appearance-none rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 pr-8 text-xs"
                >
                  {departments.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-700">Default Degree</label>
                <input
                  value={newKeyDraft.degree}
                  onChange={(e) => setNewKeyDraft({ ...newKeyDraft, degree: e.target.value })}
                  placeholder="B.Tech / MBA"
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-700">Section (Optional)</label>
                <input
                  value={newKeyDraft.section}
                  onChange={(e) => setNewKeyDraft({ ...newKeyDraft, section: e.target.value })}
                  placeholder="e.g., A"
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-700">University Name</label>
                <input
                  value={newKeyDraft.university}
                  onChange={(e) => setNewKeyDraft({ ...newKeyDraft, university: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                />
              </div>
              <div className="flex items-end">
                <Button type="submit" size="sm" className="w-full" disabled={saving}>
                  <Plus className="h-3.5 w-3.5" /> Add Cohort Key
                </Button>
              </div>
            </form>

            <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
              {regCodeForm.keys.length === 0 ? (
                <p className="p-4 text-center text-xs text-slate-500">
                  No cohort enrollment keys configured yet. Generate a key above to assign batch defaults automatically.
                </p>
              ) : (
                regCodeForm.keys.map((k) => (
                  <div key={k.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 text-xs">
                    <div className="space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <code className="rounded bg-blue-50 px-2 py-0.5 font-mono font-bold text-uai-navy">
                          {showRegSecret ? k.code : '••••••••••••'}
                        </code>
                        <button
                          type="button"
                          onClick={() => {
                            void navigator.clipboard?.writeText(k.code);
                            notify(`Copied enrollment key "${k.code}".`);
                          }}
                          className="inline-flex items-center gap-1 text-[11px] font-medium text-uai-royal hover:underline cursor-pointer"
                        >
                          <Copy className="h-3 w-3" /> Copy
                        </button>
                        <Badge variant={k.active ? 'success' : 'neutral'}>{k.active ? 'Active' : 'Paused'}</Badge>
                      </div>
                      <p className="text-[11px] text-slate-600">
                        Defaults: <b>{k.batch}</b> · {k.department} · {k.degree}
                        {k.section ? ` · Sec ${k.section}` : ''} · {k.university}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Button size="sm" variant="outline" onClick={() => void handleToggleCohortKey(k.id)}>
                        {k.active ? 'Pause' : 'Activate'}
                      </Button>
                      <button
                        type="button"
                        aria-label={`Remove enrollment key ${k.code}`}
                        onClick={() => setConfirmAction({ kind: 'cohort_key', id: k.id, code: k.code })}
                        className="inline-flex items-center gap-1 rounded-md border border-rose-200 px-2 py-1 text-rose-600 hover:bg-rose-50 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </Card>

          <div className="flex flex-wrap gap-2">
            {(
              [
                { id: 'batches', label: 'Batches / Cohorts', icon: Layers },
                { id: 'profile_fields', label: 'Student Profile Fields', icon: Link2 },
                { id: 'departments', label: 'Departments / Branches', icon: Building2 },
                { id: 'designations', label: 'Staff Designations', icon: Users },
              ] as const
            ).map((s) => {
              const Icon = s.icon;
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setSubTab(s.id)}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition cursor-pointer ${
                    subTab === s.id
                      ? 'border-uai-royal bg-uai-royal-tint text-uai-royal'
                      : 'border-uai-border bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {s.label}
                </button>
              );
            })}
          </div>

          {/* SUBTAB: BATCHES / COHORTS */}
          {subTab === 'batches' && (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
              <Card className="lg:col-span-2">
                <CardHeader
                  title="Configured Academic Batches / Cohorts"
                  subtitle="Used dynamically across the Student Directory tabs, Excel imports, Student Registration, and Company Slot criteria."
                  action={
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setConfirmAction({ kind: 'reset', key: 'batches' })}
                      disabled={saving}
                    >
                      <RotateCcw className="h-3.5 w-3.5" /> Reset Defaults
                    </Button>
                  }
                />
                <div className="divide-y divide-slate-100 px-5 pb-4">
                  {batches.map((batch, index) => (
                    <div key={`${batch}-${index}`} className="flex flex-wrap items-center justify-between gap-3 py-3">
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        <span className="inline-flex h-6 w-7 shrink-0 items-center justify-center rounded-md bg-slate-100 text-xs font-bold text-uai-navy">
                          #{index + 1}
                        </span>
                        {renamingBatchIdx === index ? (
                          <div className="flex flex-wrap items-center gap-2 flex-1">
                            <input
                              autoFocus
                              value={renameBatchValue}
                              onChange={(e) => setRenameBatchValue(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') void handleSaveRenameBatch(index);
                                if (e.key === 'Escape') {
                                  setRenamingBatchIdx(null);
                                  setRenameBatchValue('');
                                }
                              }}
                              className="w-full max-w-xs rounded-lg border border-uai-royal px-2.5 py-1.5 text-sm font-medium text-uai-navy focus:outline-none"
                            />
                            <Button size="sm" onClick={() => void handleSaveRenameBatch(index)} disabled={saving}>
                              <Check className="h-3.5 w-3.5" /> Save
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => {
                                setRenamingBatchIdx(null);
                                setRenameBatchValue('');
                              }}
                            >
                              <X className="h-3.5 w-3.5" /> Cancel
                            </Button>
                          </div>
                        ) : (
                          <span className="font-semibold text-uai-navy">{batch}</span>
                        )}
                      </div>

                      {renamingBatchIdx !== index && (
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setRenamingBatchIdx(index);
                              setRenameBatchValue(batch);
                            }}
                            className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                          >
                            <Edit3 className="h-3 w-3" /> Rename
                          </button>
                          <button
                            type="button"
                            disabled={batches.length <= 1 || saving}
                            onClick={() => setConfirmAction({ kind: 'batch', index, label: batch })}
                            className="inline-flex items-center gap-1 rounded-md border border-rose-200 px-2.5 py-1 text-xs font-medium text-rose-600 hover:bg-rose-50 disabled:opacity-40 cursor-pointer"
                          >
                            <Trash2 className="h-3 w-3" /> Delete
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </Card>

              <Card className="p-5 self-start">
                <h3 className="text-sm font-bold text-uai-navy">Add Cohort / Batch</h3>
                <p className="mt-1 text-xs text-slate-500">
                  Create arbitrary batch labels such as &quot;1st Year&quot;, &quot;Batch 1&quot;, &quot;MCA 2026&quot;, or &quot;2026-2030&quot;.
                </p>
                <form onSubmit={handleAddBatch} className="mt-4 space-y-3">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">Batch / Cohort Title *</label>
                    <input
                      required
                      value={newBatch}
                      onChange={(e) => setNewBatch(e.target.value)}
                      placeholder="e.g., Batch 1 or 2026-2030"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-uai-royal focus:outline-none"
                    />
                  </div>
                  <Button type="submit" className="w-full" disabled={saving}>
                    <Plus className="h-4 w-4" /> Add Batch
                  </Button>
                </form>
              </Card>
            </div>
          )}

          {/* SUBTAB: DYNAMIC STUDENT PROFILE FIELDS (GITHUB, LINKEDIN + CUSTOM SECTIONS) */}
          {subTab === 'profile_fields' && (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
              <Card className="lg:col-span-2">
                <CardHeader
                  title="Student Profile Sections & Links"
                  subtitle="GitHub and LinkedIn are preconfigured by default. Add any extra coding/portfolio option (e.g., HackerRank Link, LeetCode, Portfolio) and students will see it immediately on their Profile page."
                  action={
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => void handleResetStructure('student_profile_fields')}
                      disabled={saving}
                    >
                      <RotateCcw className="h-3.5 w-3.5" /> Reset Defaults
                    </Button>
                  }
                />
                <div className="divide-y divide-slate-100 px-5 pb-4">
                  {studentProfileFields.map((field) => (
                    <div key={field.key} className="flex flex-wrap items-center justify-between gap-3 py-3.5">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-uai-navy">{field.label}</span>
                          <Badge variant={field.enabled ? 'success' : 'neutral'}>
                            {field.enabled ? 'Visible to Students' : 'Hidden'}
                          </Badge>
                          {field.isCore && <Badge variant="info">Default Core</Badge>}
                          {field.required && <Badge variant="warning">Required</Badge>}
                        </div>
                        <p className="mt-1 text-xs text-slate-500">
                          Section: <b>{field.section}</b> • Key: <code>{field.key}</code> • Type: {field.fieldType.toUpperCase()}
                        </p>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            void persistProfileFields(
                              studentProfileFields.map((f) =>
                                f.key === field.key ? { ...f, enabled: !f.enabled } : f
                              ),
                              `${field.enabled ? 'Hidden' : 'Enabled'} "${field.label}"`
                            )
                          }
                          className="rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                        >
                          {field.enabled ? 'Hide' : 'Enable'}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            void persistProfileFields(
                              studentProfileFields.map((f) =>
                                f.key === field.key ? { ...f, required: !f.required } : f
                              ),
                              `Marked "${field.label}" as ${field.required ? 'optional' : 'required'}`
                            )
                          }
                          className="rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                        >
                          {field.required ? 'Make Optional' : 'Make Required'}
                        </button>
                        {!field.isCore && (
                          <button
                            type="button"
                            onClick={() =>
                              void persistProfileFields(
                                studentProfileFields.filter((f) => f.key !== field.key),
                                `Removed field "${field.label}"`
                              )
                            }
                            className="inline-flex items-center gap-1 rounded-md border border-rose-200 px-2.5 py-1 text-xs font-medium text-rose-600 hover:bg-rose-50 cursor-pointer"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </Card>

              <Card className="p-5 self-start">
                <h3 className="text-sm font-bold text-uai-navy">Create New Profile Option / Section</h3>
                <p className="mt-1 text-xs text-slate-500">
                  Add custom student profile inputs such as HackerRank Link, LeetCode URL, Kaggle, or Research Portfolio.
                </p>
                <form onSubmit={handleAddProfileField} className="mt-4 space-y-3 text-xs">
                  <div>
                    <label className="mb-1 block font-medium text-slate-700">Field Label *</label>
                    <input
                      required
                      value={newField.label}
                      onChange={(e) => setNewField({ ...newField, label: e.target.value })}
                      placeholder="e.g., HackerRank Profile Link"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-uai-royal focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block font-medium text-slate-700">Section Heading *</label>
                    <input
                      required
                      value={newField.section}
                      onChange={(e) => setNewField({ ...newField, section: e.target.value })}
                      placeholder="e.g., Coding & Developer Profiles"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-uai-royal focus:outline-none"
                    />
                  </div>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block font-medium text-slate-700">Input Type</label>
                      <select
                        value={newField.fieldType}
                        onChange={(e) =>
                          setNewField({ ...newField, fieldType: e.target.value as 'url' | 'text' | 'number' })
                        }
                        className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm"
                      >
                        <option value="url">URL Link</option>
                        <option value="text">Text</option>
                        <option value="number">Number</option>
                      </select>
                    </div>
                    <div>
                      <label className="mb-1 block font-medium text-slate-700">Field Key (auto)</label>
                      <input
                        value={newField.key}
                        onChange={(e) => setNewField({ ...newField, key: e.target.value })}
                        placeholder="hackerrankUrl"
                        className="w-full rounded-lg border border-slate-300 px-2.5 py-2 font-mono text-xs"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="mb-1 block font-medium text-slate-700">Placeholder</label>
                    <input
                      value={newField.placeholder}
                      onChange={(e) => setNewField({ ...newField, placeholder: e.target.value })}
                      placeholder="https://hackerrank.com/profile/username"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <label className="flex items-center gap-2 pt-1 font-medium text-slate-700">
                    <input
                      type="checkbox"
                      checked={newField.required}
                      onChange={(e) => setNewField({ ...newField, required: e.target.checked })}
                    />
                    Mark as required in Student Profile
                  </label>
                  <Button type="submit" className="w-full" disabled={saving}>
                    <Plus className="h-4 w-4" /> Add Profile Field
                  </Button>
                </form>
              </Card>
            </div>
          )}

          {/* SUBTAB: DEPARTMENTS */}
          {subTab === 'departments' && (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
              <Card className="lg:col-span-2">
                <CardHeader
                  title="Academic Departments / Branches"
                  subtitle="Populates Department dropdowns across Student Directory, Staff Access Control, and Company Slot creation."
                  action={
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setConfirmAction({ kind: 'reset', key: 'departments' })}
                      disabled={saving}
                    >
                      <RotateCcw className="h-3.5 w-3.5" /> Reset Defaults
                    </Button>
                  }
                />
                <div className="divide-y divide-slate-100 px-5 pb-4">
                  {departments.map((dept, idx) => (
                    <div key={`${dept}-${idx}`} className="flex items-center justify-between gap-3 py-3">
                      <span className="font-medium text-uai-navy">{dept}</span>
                      <button
                        type="button"
                        disabled={departments.length <= 1 || saving}
                        onClick={() => setConfirmAction({ kind: 'department', idx, label: dept })}
                        className="inline-flex items-center gap-1 rounded-md border border-rose-200 px-2.5 py-1 text-xs font-medium text-rose-600 hover:bg-rose-50 disabled:opacity-40 cursor-pointer"
                      >
                        <Trash2 className="h-3 w-3" /> Delete
                      </button>
                    </div>
                  ))}
                </div>
              </Card>
              <Card className="p-5 self-start">
                <h3 className="text-sm font-bold text-uai-navy">Add Department</h3>
                <form onSubmit={handleAddDepartment} className="mt-3 space-y-3">
                  <input
                    required
                    value={newDepartment}
                    onChange={(e) => setNewDepartment(e.target.value)}
                    placeholder="e.g., Artificial Intelligence & Robotics"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                  <Button type="submit" className="w-full" disabled={saving}>
                    <Plus className="h-4 w-4" /> Add Department
                  </Button>
                </form>
              </Card>
            </div>
          )}

          {/* SUBTAB: DESIGNATIONS */}
          {subTab === 'designations' && (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
              <Card className="lg:col-span-2">
                <CardHeader
                  title="Faculty & Placement Staff Designations"
                  subtitle="Populates Academic Designation selectors when creating or editing staff accounts."
                  action={
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setConfirmAction({ kind: 'reset', key: 'designations' })}
                      disabled={saving}
                    >
                      <RotateCcw className="h-3.5 w-3.5" /> Reset Defaults
                    </Button>
                  }
                />
                <div className="divide-y divide-slate-100 px-5 pb-4">
                  {designations.map((desig, idx) => (
                    <div key={`${desig}-${idx}`} className="flex items-center justify-between gap-3 py-3">
                      <span className="font-medium text-uai-navy">{desig}</span>
                      <button
                        type="button"
                        disabled={designations.length <= 1 || saving}
                        onClick={() => setConfirmAction({ kind: 'designation', idx, label: desig })}
                        className="inline-flex items-center gap-1 rounded-md border border-rose-200 px-2.5 py-1 text-xs font-medium text-rose-600 hover:bg-rose-50 disabled:opacity-40 cursor-pointer"
                      >
                        <Trash2 className="h-3 w-3" /> Delete
                      </button>
                    </div>
                  ))}
                </div>
              </Card>
              <Card className="p-5 self-start">
                <h3 className="text-sm font-bold text-uai-navy">Add Designation</h3>
                <form onSubmit={handleAddDesignation} className="mt-3 space-y-3">
                  <input
                    required
                    value={newDesignation}
                    onChange={(e) => setNewDesignation(e.target.value)}
                    placeholder="e.g., Associate Dean - Placements"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                  <Button type="submit" className="w-full" disabled={saving}>
                    <Plus className="h-4 w-4" /> Add Designation
                  </Button>
                </form>
              </Card>
            </div>
          )}
        </div>
      )}

      {/* ==================================================================== */}
      {/* TAB 2: FACULTY & STAFF ROLE ACCESS CONTROL                           */}
      {/* ==================================================================== */}
      {activeTab === 'access' && canWrite && (
        <div className="grid grid-cols-1 gap-6 2xl:grid-cols-3">
          <Card className="2xl:col-span-2 overflow-hidden">
            <CardHeader
              title="Staff, Faculty & Admin Accounts"
              subtitle="Add placement officers, coordinators, or faculty viewers, reset passwords, toggle active status, or revoke access."
            />
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-uai-border bg-slate-50 font-semibold uppercase tracking-wider text-slate-600">
                  <tr>
                    <th className="px-3 py-3">Staff Member</th>
                    <th className="px-3 py-3">Role & Permissions</th>
                    <th className="px-3 py-3">Designation · Dept</th>
                    <th className="px-3 py-3">Status</th>
                    <th className="px-3 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {paginatedStaffUsers.map((u) => {
                    const isSelf = u.id === user?.id;
                    const roleKey = (u.role as AdminRole) in ROLE_BADGE_MAP ? (u.role as AdminRole) : 'faculty_viewer';
                    return (
                      <tr key={u.id} className="hover:bg-slate-50/80">
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2.5">
                            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-uai-royal-tint text-xs font-bold text-uai-royal overflow-hidden">
                              {u.profilePicUrl ? (
                                <img src={u.profilePicUrl} alt={u.fullName} className="h-full w-full object-cover" />
                              ) : (
                                u.avatarInitials
                              )}
                            </div>
                            <div className="min-w-0">
                              <p className="font-semibold text-uai-navy">
                                {u.prefix ? `${u.prefix} ` : ''}
                                {u.fullName}{' '}
                                {isSelf && (
                                  <span className="ml-1 rounded bg-uai-royal-tint px-1.5 py-0.5 text-[10px] font-bold text-uai-royal">
                                    You
                                  </span>
                                )}
                              </p>
                              <p className="text-[11px] text-slate-500">{u.email}</p>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <Badge variant={ROLE_BADGE_MAP[roleKey]}>
                            {ROLE_DEFINITIONS[roleKey]?.label || u.role}
                          </Badge>
                          {u.permissionOverrides?.grant && u.permissionOverrides.grant.length > 0 && (
                            <p className="mt-1 text-[10px] text-slate-500">
                              +{u.permissionOverrides.grant.join(', ')}
                            </p>
                          )}
                        </td>
                        <td className="px-4 py-3 text-slate-600">
                          <p className="font-medium text-slate-800">{u.designation || '—'}</p>
                          <p className="text-[11px] text-slate-500">{u.department || '—'}</p>
                        </td>
                        <td className="px-4 py-3">
                          <Badge variant={u.isActive !== false ? 'success' : 'danger'}>
                            {u.isActive !== false ? 'Active' : 'Disabled'}
                          </Badge>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex flex-wrap justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => setEditingStaff(u)}
                              className="rounded border border-slate-200 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setResetStaffTarget(u);
                                setResetStaffPw('');
                              }}
                              className="rounded border border-slate-200 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                            >
                              Reset PW
                            </button>
                            {!isSelf && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => void handleToggleStaffActive(u)}
                                  className="rounded border border-amber-200 px-2 py-1 text-[11px] font-medium text-amber-700 hover:bg-amber-50 cursor-pointer"
                                >
                                  {u.isActive !== false ? 'Disable' : 'Enable'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmAction({ kind: 'staff', target: u })}
                                  className="rounded border border-rose-200 px-2 py-1 text-[11px] font-medium text-rose-600 hover:bg-rose-50 cursor-pointer"
                                >
                                  Revoke
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              <PaginationBar
                page={staffPage}
                pageSize={SETTINGS_PAGE_SIZE}
                total={staffUsers.length}
                onPageChange={setStaffPage}
                itemLabel="staff accounts"
              />
            </div>
          </Card>

          <Card className="p-5 self-start">
            <div className="flex items-center gap-2 text-uai-navy">
              <UserPlus className="h-4 w-4 text-uai-royal" />
              <h3 className="text-sm font-bold">Grant Admin / Faculty Access</h3>
            </div>
            <form onSubmit={handleGrantStaff} className="mt-4 space-y-3 text-xs">
              <div>
                <label className="mb-1 block font-medium text-slate-700">Email *</label>
                <input
                  type="email"
                  required
                  value={grantForm.email}
                  onChange={(e) => setGrantForm({ ...grantForm, email: e.target.value })}
                  placeholder="faculty@universalai.in"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block font-medium text-slate-700">Prefix</label>
                  <select
                    value={grantForm.prefix}
                    onChange={(e) => setGrantForm({ ...grantForm, prefix: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 bg-white px-2 py-2 text-sm"
                  >
                    <option value="">None</option>
                    <option value="Dr.">Dr.</option>
                    <option value="Prof.">Prof.</option>
                    <option value="Mr.">Mr.</option>
                    <option value="Ms.">Ms.</option>
                  </select>
                </div>
                <div className="col-span-2">
                  <label className="mb-1 block font-medium text-slate-700">Full Name *</label>
                  <input
                    required
                    value={grantForm.fullName}
                    onChange={(e) => setGrantForm({ ...grantForm, fullName: e.target.value })}
                    placeholder="Dr. Rajesh Nair"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block font-medium text-slate-700">Designation</label>
                <select
                  value={grantForm.designation}
                  onChange={(e) => setGrantForm({ ...grantForm, designation: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  {designations.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block font-medium text-slate-700">Department</label>
                <select
                  value={grantForm.department}
                  onChange={(e) => setGrantForm({ ...grantForm, department: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  {departments.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block font-medium text-slate-700">RBAC Role *</label>
                <select
                  value={grantForm.role}
                  onChange={(e) => setGrantForm({ ...grantForm, role: e.target.value as AdminRole })}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  {(Object.keys(ROLE_DEFINITIONS) as AdminRole[]).map((r) => (
                    <option key={r} value={r}>
                      {ROLE_DEFINITIONS[r].label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5 rounded-lg border border-slate-200 bg-slate-50 p-2.5">
                <p className="font-semibold text-slate-700">Extra Permission Overrides</p>
                <label className="flex items-center gap-2 text-slate-600">
                  <input
                    type="checkbox"
                    checked={grantForm.allowPublishDrives}
                    onChange={(e) => setGrantForm({ ...grantForm, allowPublishDrives: e.target.checked })}
                  />
                  Allow publishing company slots (`drives:publish`)
                </label>
                <label className="flex items-center gap-2 text-slate-600">
                  <input
                    type="checkbox"
                    checked={grantForm.allowDeleteStudents}
                    onChange={(e) => setGrantForm({ ...grantForm, allowDeleteStudents: e.target.checked })}
                  />
                  Allow adding/editing directory students (`students:write`)
                </label>
              </div>
              <div>
                <label className="mb-1 block font-medium text-slate-700">Temporary Password (min 8 chars) *</label>
                <div className="relative">
                  <input
                    type={showGrantPw ? 'text' : 'password'}
                    required
                    minLength={8}
                    autoComplete="new-password"
                    value={grantForm.password}
                    onChange={(e) => setGrantForm({ ...grantForm, password: e.target.value })}
                    placeholder="Minimum 8 characters"
                    className="w-full rounded-lg border border-slate-300 py-2 pr-9 pl-3 text-sm"
                  />
                  <button
                    type="button"
                    onClick={() => setShowGrantPw((v) => !v)}
                    className="absolute inset-y-0 right-2 flex items-center text-slate-400 hover:text-slate-700 cursor-pointer"
                  >
                    {showGrantPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>
              <Button type="submit" className="w-full" disabled={saving}>
                <UserPlus className="h-4 w-4" /> Create Staff Account
              </Button>
            </form>
          </Card>
        </div>
      )}

      {/* ==================================================================== */}
      {/* TAB 3: PLACEMENT CELL RULES & BRANDING                               */}
      {/* ==================================================================== */}
      {activeTab === 'rules' && canWrite && (
        <form onSubmit={handleSaveRulesAndBranding} className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <Card className="p-5">
            <h3 className="text-sm font-bold text-uai-navy">Portal Branding & Official Logo</h3>
            <p className="mt-1 text-xs text-slate-500">
              Displayed on the Sign-In screen, Admin Sidebar, and Student Portal.
            </p>
            <div className="mt-4 flex items-center gap-4">
                <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-uai-border bg-white p-1">
                <img
                  src={brandingForm.logoUrl || '/connectx-logo.jpeg'}
                  alt="Portal Logo"
                  onError={(e) => {
                    (e.currentTarget as HTMLImageElement).src = '/connectx-logo.jpeg';
                  }}
                  className="h-full w-full rounded-xl object-contain"
                />
              </div>
              <div className="space-y-1.5">
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-uai-navy hover:bg-slate-50">
                  <ImageIcon className="h-3.5 w-3.5" /> Upload Custom Logo
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      try {
                        if (API_CONFIG.useMockApi) {
                          const dataUrl = await resizeAvatarDataUrl(file);
                          setBrandingForm({ ...brandingForm, logoUrl: dataUrl });
                        } else {
                          const uploaded = await mediaService.uploadImage(file, 'branding');
                          setBrandingForm({ ...brandingForm, logoUrl: uploaded.publicUrl });
                        }
                      } catch {
                        try {
                          const fallback = await resizeAvatarDataUrl(file);
                          setBrandingForm({ ...brandingForm, logoUrl: fallback });
                        } catch {
                          setError('Could not process selected image file.');
                        }
                      }
                    }}
                  />
                </label>
                {brandingForm.logoUrl !== '/connectx-logo.jpeg' && (
                  <button
                    type="button"
                    onClick={() => setBrandingForm({ ...brandingForm, logoUrl: '/connectx-logo.jpeg' })}
                    className="ml-2 text-xs font-medium text-rose-600 hover:underline cursor-pointer"
                  >
                    Reset to ConnectX Logo
                  </button>
                )}
              </div>
            </div>

            <div className="mt-4 space-y-3 text-sm">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Short Brand Name</label>
                <input
                  value={brandingForm.shortName}
                  onChange={(e) => setBrandingForm({ ...brandingForm, shortName: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Institution Full Name</label>
                <input
                  value={brandingForm.fullName}
                  onChange={(e) => setBrandingForm({ ...brandingForm, fullName: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Portal Subtitle</label>
                <input
                  value={brandingForm.subtitle}
                  onChange={(e) => setBrandingForm({ ...brandingForm, subtitle: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </div>
            </div>
          </Card>

          {settings && (
            <Card className="p-5">
              <h3 className="text-sm font-bold text-uai-navy">Placement Governance Policies</h3>
              <div className="mt-4 space-y-4 text-sm">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">Academic Cycle</label>
                    <input
                      value={settings.academicCycle}
                      onChange={(e) => setSettings({ ...settings, academicCycle: e.target.value })}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">Placement Cell Email</label>
                    <input
                      value={settings.placementCellEmail}
                      onChange={(e) => setSettings({ ...settings, placementCellEmail: e.target.value })}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">Max Offers per Student</label>
                    <input
                      type="number"
                      min={1}
                      max={10}
                      value={settings.maxOffersPerStudent}
                      onChange={(e) =>
                        setSettings({ ...settings, maxOffersPerStudent: Number(e.target.value) })
                      }
                      className="w-full rounded-lg border border-slate-300 px-3 py-2"
                    />
                    <p className="mt-1 text-[11px] text-slate-500">
                      Maximum offers a student can hold/accept in this cycle before new applications &amp; offer acceptances lock.
                    </p>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">Dream Threshold (LPA)</label>
                    <input
                      type="number"
                      min={0}
                      step="0.5"
                      value={settings.dreamTierThresholdLpa}
                      onChange={(e) =>
                        setSettings({ ...settings, dreamTierThresholdLpa: Number(e.target.value) })
                      }
                      className="w-full rounded-lg border border-slate-300 px-3 py-2"
                    />
                    <p className="mt-1 text-[11px] text-slate-500">
                      Full-time offers at or above this CTC are classified as Dream tier.
                    </p>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">Super Dream (LPA)</label>
                    <input
                      type="number"
                      min={0}
                      step="0.5"
                      value={settings.superDreamThresholdLpa}
                      onChange={(e) =>
                        setSettings({ ...settings, superDreamThresholdLpa: Number(e.target.value) })
                      }
                      className="w-full rounded-lg border border-slate-300 px-3 py-2"
                    />
                    <p className="mt-1 text-[11px] text-slate-500">
                      Minimum CTC benchmark for Super Dream offers.
                    </p>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">Sender Domain</label>
                    <input
                      value={settings.resendSenderDomain}
                      onChange={(e) => setSettings({ ...settings, resendSenderDomain: e.target.value })}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2"
                    />
                  </div>
                </div>

                <label className="flex items-center gap-2 text-xs text-slate-700">
                  <input
                    type="checkbox"
                    checked={settings.autoVerifyCgpaFromErp}
                    onChange={(e) => setSettings({ ...settings, autoVerifyCgpaFromErp: e.target.checked })}
                  />
                  Auto-verify student CGPA during directory imports
                </label>
                <label className="flex items-center gap-2 text-xs text-slate-700">
                  <input
                    type="checkbox"
                    checked={settings.allowStudentSelfWithdrawBeforeShortlist}
                    onChange={(e) =>
                      setSettings({ ...settings, allowStudentSelfWithdrawBeforeShortlist: e.target.checked })
                    }
                  />
                  Allow students to withdraw before Round 1 shortlisting
                </label>

                <div className="pt-2">
                  <Button type="submit" disabled={saving}>
                    <Save className="h-4 w-4" /> Save Policies & Branding
                  </Button>
                </div>
              </div>
            </Card>
          )}
        </form>
      )}

      {/* ==================================================================== */}
      {/* TAB 4: MY PROFILE & PASSWORD                                         */}
      {/* ==================================================================== */}
      {activeTab === 'profile' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <Card className="p-5">
            <h3 className="text-sm font-bold text-uai-navy">My Staff Profile</h3>
            <form onSubmit={handleSaveProfile} className="mt-4 space-y-3 text-sm">
              <div className="flex items-center gap-4 pb-2">
                <div className="flex h-14 w-14 items-center justify-center overflow-hidden rounded-full bg-uai-royal-tint text-base font-bold text-uai-royal">
                  {profileForm.profilePicUrl ? (
                    <img src={profileForm.profilePicUrl} alt="Avatar" className="h-full w-full object-cover" />
                  ) : (
                    user?.avatarInitials
                  )}
                </div>
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-uai-navy hover:bg-slate-50">
                  <ImageIcon className="h-3.5 w-3.5" /> Change Photo
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      try {
                        if (API_CONFIG.useMockApi) {
                          const dataUrl = await resizeAvatarDataUrl(file);
                          setProfileForm({ ...profileForm, profilePicUrl: dataUrl });
                        } else {
                          const uploaded = await mediaService.uploadImage(file, 'avatars');
                          setProfileForm({ ...profileForm, profilePicUrl: uploaded.publicUrl });
                        }
                      } catch {
                        try {
                          const fallback = await resizeAvatarDataUrl(file);
                          setProfileForm({ ...profileForm, profilePicUrl: fallback });
                        } catch {
                          setError('Could not upload avatar image.');
                        }
                      }
                    }}
                  />
                </label>
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Prefix</label>
                  <select
                    value={profileForm.prefix}
                    onChange={(e) => setProfileForm({ ...profileForm, prefix: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2"
                  >
                    <option value="">None</option>
                    <option value="Dr.">Dr.</option>
                    <option value="Prof.">Prof.</option>
                    <option value="Mr.">Mr.</option>
                    <option value="Ms.">Ms.</option>
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-medium text-slate-700">Full Name</label>
                  <input
                    required
                    value={profileForm.fullName}
                    onChange={(e) => setProfileForm({ ...profileForm, fullName: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2"
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Designation</label>
                  <select
                    value={profileForm.designation}
                    onChange={(e) => setProfileForm({ ...profileForm, designation: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
                  >
                    {!designations.includes(profileForm.designation) && profileForm.designation && (
                      <option value={profileForm.designation}>{profileForm.designation}</option>
                    )}
                    {designations.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Department</label>
                  <select
                    value={profileForm.department}
                    onChange={(e) => setProfileForm({ ...profileForm, department: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
                  >
                    {!departments.includes(profileForm.department) && profileForm.department && (
                      <option value={profileForm.department}>{profileForm.department}</option>
                    )}
                    {departments.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <Button type="submit" disabled={saving}>
                <Save className="h-4 w-4" /> Save My Profile
              </Button>
            </form>
          </Card>

          <Card className="p-5 self-start">
            <div className="flex items-center gap-2 text-uai-navy">
              <KeyRound className="h-4 w-4 text-uai-royal" />
              <h3 className="text-sm font-bold">Change Password</h3>
            </div>
            <form onSubmit={handleChangePassword} className="mt-4 space-y-3 text-sm">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Current Password</label>
                <div className="relative">
                  <input
                    type={showCurrentPw ? 'text' : 'password'}
                    required
                    value={pwForm.current}
                    onChange={(e) => setPwForm({ ...pwForm, current: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 py-2 pr-9 pl-3"
                  />
                  <button
                    type="button"
                    onClick={() => setShowCurrentPw((v) => !v)}
                    className="absolute inset-y-0 right-2 flex items-center text-slate-400 cursor-pointer"
                  >
                    {showCurrentPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">New Password (min 8 chars)</label>
                <div className="relative">
                  <input
                    type={showNextPw ? 'text' : 'password'}
                    required
                    minLength={8}
                    autoComplete="new-password"
                    value={pwForm.next}
                    onChange={(e) => setPwForm({ ...pwForm, next: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 py-2 pr-9 pl-3"
                  />
                  <button
                    type="button"
                    onClick={() => setShowNextPw((v) => !v)}
                    className="absolute inset-y-0 right-2 flex items-center text-slate-400 cursor-pointer"
                  >
                    {showNextPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Confirm New Password</label>
                <input
                  type={showNextPw ? 'text' : 'password'}
                  required
                  minLength={8}
                  value={pwForm.confirm}
                  onChange={(e) => setPwForm({ ...pwForm, confirm: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </div>
              <Button type="submit" disabled={saving}>
                Update Password
              </Button>
            </form>
          </Card>
        </div>
      )}

      {/* ==================================================================== */}
      {/* TAB: HACKATHONS MANAGEMENT (ENCLOSED IN SETTINGS WITH AUTO-DELETE)   */}
      {/* ==================================================================== */}
      {activeTab === 'hackathons' && canWrite && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <Card className="lg:col-span-2">
            <CardHeader
              title="Active Hackathons & Challenges"
              subtitle="Hackathons automatically close and are removed from the database once their End Date & Closing Time elapses."
            />
            <div className="divide-y divide-slate-100 px-5 pb-4">
              {hackathons.length === 0 ? (
                <p className="py-8 text-center text-xs text-slate-500">
                  No active hackathons right now. Add one using the form.
                </p>
              ) : (
                hackathons.map((h) => (
                  <div key={h.id} className="flex flex-wrap items-start justify-between gap-3 py-3.5 text-xs">
                    <div className="flex min-w-0 flex-1 items-start gap-3">
                      {h.imageUrl && (
                        <img
                          src={h.imageUrl}
                          alt={h.title}
                          className="h-14 w-20 shrink-0 rounded-lg border border-slate-200 object-cover"
                        />
                      )}
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-bold text-uai-navy">{h.title}</span>
                          <Badge variant="info">{h.mode}</Badge>
                          {h.ppoOpportunity && <Badge variant="success">PPO Track</Badge>}
                        </div>
                        <p className="text-slate-600">
                          Organizer: <b>{h.organizer}</b> • Prize: <b>{h.prizePool}</b>
                        </p>
                        <p className="text-slate-500">
                          Starts: <b>{formatDate(h.startDate)}</b> at <b>{h.startTime || '09:00'}</b> • Closes &amp; Auto-Removes:{' '}
                          <b>{formatDate(h.endDate)}</b> at <b>{h.endTime || '23:59'}</b>
                        </p>
                        {h.description && <p className="line-clamp-2 text-slate-600">{h.description}</p>}
                        {h.externalLink && /^https?:\/\//i.test(h.externalLink) && (
                          <a
                            href={h.externalLink}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 font-semibold text-uai-royal hover:underline"
                          >
                            <ExternalLink className="h-3 w-3" /> Form / Official Link
                          </a>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <select
                        value={h.status}
                        onChange={async (e) => {
                          try {
                            setError(null);
                            const updated = await hackathonsService.updateStatus(
                              h.id,
                              e.target.value as HackathonStatus
                            );
                            setHackathons((prev) => prev.map((x) => (x.id === h.id ? updated : x)));
                          } catch (err) {
                            setError(err instanceof Error ? err.message : 'Failed to update hackathon status');
                          }
                        }}
                        className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs"
                      >
                        <option value="upcoming">Upcoming</option>
                        <option value="registration_open">Registration Open</option>
                        <option value="live">Live</option>
                        <option value="judging">Judging</option>
                        <option value="completed">Completed</option>
                      </select>
                      <button
                        type="button"
                        onClick={() => setConfirmAction({ kind: 'hackathon', id: h.id, title: h.title })}
                        className="inline-flex items-center gap-1 rounded-md border border-rose-200 px-2.5 py-1 font-medium text-rose-600 hover:bg-rose-50 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" /> Remove
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </Card>

          <Card className="p-5 self-start">
            <div className="flex items-center gap-2 text-uai-navy">
              <Trophy className="h-4 w-4 text-uai-royal" />
              <h3 className="text-sm font-bold">Add Hackathon</h3>
            </div>
            <form onSubmit={handleCreateHackathonInSettings} className="mt-4 space-y-3 text-xs">
              <div>
                <label className="mb-1 block font-medium text-slate-700">Hackathon Title *</label>
                <input
                  required
                  value={hackForm.title}
                  onChange={(e) => setHackForm({ ...hackForm, title: e.target.value })}
                  placeholder="e.g., Campus Agentic AI Hackathon"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block font-medium text-slate-700">Organizer *</label>
                  <input
                    required
                    value={hackForm.organizer}
                    onChange={(e) => setHackForm({ ...hackForm, organizer: e.target.value })}
                    placeholder="ConnectX Placement Club"
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-medium text-slate-700">Sponsor Company</label>
                  <input
                    value={hackForm.sponsorCompanyName}
                    onChange={(e) => setHackForm({ ...hackForm, sponsorCompanyName: e.target.value })}
                    placeholder="Optional"
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block font-medium text-slate-700">Start Date *</label>
                  <input
                    type="date"
                    required
                    value={hackForm.startDate}
                    onChange={(e) => setHackForm({ ...hackForm, startDate: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-medium text-slate-700">Start Time *</label>
                  <input
                    type="time"
                    required
                    value={hackForm.startTime}
                    onChange={(e) => setHackForm({ ...hackForm, startTime: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-medium text-slate-700">End / Close Date *</label>
                  <input
                    type="date"
                    required
                    value={hackForm.endDate}
                    onChange={(e) => setHackForm({ ...hackForm, endDate: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-medium text-slate-700">Close Time *</label>
                  <input
                    type="time"
                    required
                    value={hackForm.endTime}
                    onChange={(e) => setHackForm({ ...hackForm, endTime: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-medium text-slate-700">Registration Deadline *</label>
                  <input
                    type="date"
                    required
                    value={hackForm.registrationDeadline}
                    onChange={(e) => setHackForm({ ...hackForm, registrationDeadline: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-medium text-slate-700">Max Team Size *</label>
                  <input
                    type="number"
                    min={1}
                    max={10}
                    required
                    value={hackForm.maxTeamSize}
                    onChange={(e) => setHackForm({ ...hackForm, maxTeamSize: Number(e.target.value) })}
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block font-medium text-slate-700">Mode</label>
                  <select
                    value={hackForm.mode}
                    onChange={(e) =>
                      setHackForm({ ...hackForm, mode: e.target.value as 'online' | 'offline' | 'hybrid' })
                    }
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm"
                  >
                    <option value="hybrid">Hybrid</option>
                    <option value="online">Online</option>
                    <option value="offline">On-Campus</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block font-medium text-slate-700">Prize Pool</label>
                  <input
                    value={hackForm.prizePool}
                    onChange={(e) => setHackForm({ ...hackForm, prizePool: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block font-medium text-slate-700">Tracks (comma-separated)</label>
                <input
                  value={hackForm.tracksText}
                  onChange={(e) => setHackForm({ ...hackForm, tracksText: e.target.value })}
                  placeholder="AI & ML, Cloud, FinTech"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block font-medium text-slate-700">
                  Circulation Form / Registration Link
                </label>
                <input
                  type="url"
                  value={hackForm.externalLink}
                  onChange={(e) => setHackForm({ ...hackForm, externalLink: e.target.value })}
                  placeholder="https://forms.gle/... or official portal link"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <ImageMediaField
                label="Hackathon Banner Image"
                value={hackForm.imageUrl}
                onChange={(next) => setHackForm({ ...hackForm, imageUrl: next })}
                onError={(msg) => setError(msg)}
              />
              <div>
                <label className="mb-1 block font-medium text-slate-700">Description &amp; Rules *</label>
                <textarea
                  rows={2}
                  required
                  value={hackForm.description}
                  onChange={(e) => setHackForm({ ...hackForm, description: e.target.value })}
                  placeholder="Problem tracks, rules, deliverables, and evaluation criteria..."
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <label className="flex items-center gap-2 font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={hackForm.autoDeleteOnClose}
                  onChange={(e) => setHackForm({ ...hackForm, autoDeleteOnClose: e.target.checked })}
                />
                Automatically delete from database after End Date &amp; Close Time
              </label>
              <label className="flex items-center gap-2 font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={hackForm.ppoOpportunity}
                  onChange={(e) => setHackForm({ ...hackForm, ppoOpportunity: e.target.checked })}
                />
                Includes PPO / Internship Interview Fast-Track
              </label>
              <Button type="submit" className="w-full" disabled={saving}>
                <Plus className="h-4 w-4" /> Publish Hackathon
              </Button>
            </form>
          </Card>
        </div>
      )}

      {/* ==================================================================== */}
      {/* TAB: PERMANENT ACHIEVEMENTS SHOWCASE (NO EXPIRY / NO TIMER)          */}
      {/* ==================================================================== */}
      {activeTab === 'achievements' && canWrite && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <Card className="lg:col-span-2">
            <CardHeader
              title="Student & Placement Achievements"
              subtitle="Permanent showcase visible in the Student Portal — achievements never expire or auto-delete."
            />
            <div className="divide-y divide-slate-100 px-5 pb-4">
              {achievements.length === 0 ? (
                <p className="py-8 text-center text-xs text-slate-500">
                  No achievements published yet. Add student or cohort milestones on the right.
                </p>
              ) : (
                achievements.map((ach) => (
                  <div key={ach.id} className="flex flex-wrap items-start justify-between gap-3 py-3.5 text-xs">
                    <div className="flex min-w-0 flex-1 items-start gap-3">
                      {ach.imageUrl && (
                        <img
                          src={ach.imageUrl}
                          alt={ach.title}
                          className="h-14 w-20 shrink-0 rounded-lg border border-slate-200 object-cover"
                        />
                      )}
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-bold text-uai-navy">{ach.title}</span>
                          <Badge variant="success">{ach.badgeLabel}</Badge>
                          {ach.batch && <Badge variant="neutral">{ach.batch}</Badge>}
                        </div>
                        {(ach.studentName || ach.studentRollNumber) && (
                          <p className="font-medium text-uai-royal">
                            {ach.studentName} {ach.studentRollNumber ? `(${ach.studentRollNumber})` : ''}
                          </p>
                        )}
                        {ach.description && <p className="text-slate-600">{ach.description}</p>}
                        <p className="text-[11px] text-slate-400">Awarded {formatDate(ach.awardedDate)}</p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setConfirmAction({ kind: 'achievement', id: ach.id, title: ach.title })}
                      className="inline-flex items-center gap-1 rounded-md border border-rose-200 px-2.5 py-1 font-medium text-rose-600 hover:bg-rose-50 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" /> Delete
                    </button>
                  </div>
                ))
              )}
            </div>
          </Card>

          <Card className="p-5 self-start">
            <div className="flex items-center gap-2 text-uai-navy">
              <Award className="h-4 w-4 text-uai-royal" />
              <h3 className="text-sm font-bold">Add Achievement (Permanent)</h3>
            </div>
            <form onSubmit={handleCreateAchievement} className="mt-4 space-y-3 text-xs">
              <div>
                <label className="mb-1 block font-medium text-slate-700">Achievement Title *</label>
                <input
                  required
                  value={achForm.title}
                  onChange={(e) => setAchForm({ ...achForm, title: e.target.value })}
                  placeholder="e.g., Smart India Hackathon Winner"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block font-medium text-slate-700">Student Name</label>
                <input
                  value={achForm.studentName}
                  onChange={(e) => setAchForm({ ...achForm, studentName: e.target.value })}
                  placeholder="e.g., Sujay Potnuru"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block font-medium text-slate-700">Roll Number</label>
                <input
                  value={achForm.studentRollNumber}
                  onChange={(e) => setAchForm({ ...achForm, studentRollNumber: e.target.value })}
                  placeholder="e.g., UAI2027CS001"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block font-medium text-slate-700">Cohort / Batch</label>
                  <select
                    value={achForm.batch}
                    onChange={(e) => setAchForm({ ...achForm, batch: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm"
                  >
                    {batches.map((b) => (
                      <option key={b} value={b}>
                        {b}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block font-medium text-slate-700">Badge Label</label>
                  <input
                    value={achForm.badgeLabel}
                    onChange={(e) => setAchForm({ ...achForm, badgeLabel: e.target.value })}
                    placeholder="Gold Medal"
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block font-medium text-slate-700">Category</label>
                  <select
                    value={achForm.category}
                    onChange={(e) => setAchForm({ ...achForm, category: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm"
                  >
                    <option value="placement">Placement Milestone</option>
                    <option value="hackathon">Hackathon Winner</option>
                    <option value="research">Research / Publication</option>
                    <option value="certification">Certification</option>
                    <option value="competition">Campus Competition</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block font-medium text-slate-700">Date Awarded</label>
                  <input
                    type="date"
                    value={achForm.awardedDate}
                    onChange={(e) => setAchForm({ ...achForm, awardedDate: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>
              <ImageMediaField
                label="Achievement Image / Photo"
                value={achForm.imageUrl}
                onChange={(next) => setAchForm({ ...achForm, imageUrl: next })}
                onError={(msg) => setError(msg)}
              />
              <div>
                <label className="mb-1 block font-medium text-slate-700">Short Caption / Story</label>
                <textarea
                  rows={2}
                  value={achForm.description}
                  onChange={(e) => setAchForm({ ...achForm, description: e.target.value })}
                  placeholder="Short caption appears below the rotating showcase image; full details open on click."
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <Button type="submit" className="w-full" disabled={saving}>
                <Plus className="h-4 w-4" /> Publish Achievement
              </Button>
            </form>
          </Card>
        </div>
      )}

      {/* ==================================================================== */}
      {/* TAB 5: AUDIT TRAIL                                                   */}
      {/* ==================================================================== */}
      {activeTab === 'audit' && (
        <Card className="p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-uai-navy">
              <History className="h-4 w-4 text-uai-royal" />
              <h3 className="text-sm font-bold">Platform Audit &amp; Activity Logs ({filteredAuditLogs.length})</h3>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="pointer-events-none absolute top-2 left-2.5 h-3.5 w-3.5 text-slate-400" />
                <input
                  type="search"
                  value={auditSearch}
                  onChange={(e) => {
                    setAuditSearch(e.target.value);
                    setAuditPage(1);
                  }}
                  placeholder="Search actor, action, target..."
                  className="w-60 sm:w-72 rounded-lg border border-slate-300 bg-white py-1.5 pr-3 pl-8 text-xs focus:border-uai-royal focus:outline-none"
                />
              </div>
              <Button size="sm" variant="outline" onClick={() => void loadAll()}>
                <RefreshCw className="h-3.5 w-3.5" /> Refresh
              </Button>
            </div>
          </div>
          <div className="mt-4 space-y-2">
            {filteredAuditLogs.length === 0 ? (
              <p className="text-xs text-slate-500">No matching audit logs recorded yet.</p>
            ) : (
              <>
                {paginatedAuditLogs.map((log) => (
                  <div
                    key={log.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-100 bg-slate-50/70 px-3.5 py-2.5 text-xs"
                  >
                    <div>
                      <span className="font-semibold text-uai-navy">{log.actorName}</span>{' '}
                      <span className="text-slate-600">{log.action}</span>{' '}
                      <span className="font-medium text-uai-royal">{log.targetResource}</span>
                    </div>
                    <div className="flex items-center gap-2 whitespace-nowrap text-slate-500">
                      <Badge variant="neutral">{log.actorRole}</Badge>
                      <span>{formatDateTime(log.timestamp)}</span>
                    </div>
                  </div>
                ))}
                <div className="overflow-hidden rounded-lg border border-slate-100">
                  <PaginationBar
                    page={auditPage}
                    pageSize={SETTINGS_PAGE_SIZE}
                    total={filteredAuditLogs.length}
                    onPageChange={setAuditPage}
                    itemLabel="audit logs"
                  />
                </div>
              </>
            )}
          </div>
        </Card>
      )}

      {/* MODAL: EDIT STAFF USER */}
      <Modal
        open={Boolean(editingStaff)}
        onClose={() => setEditingStaff(null)}
        title={`Edit Staff Access — ${editingStaff?.email || ''}`}
      >
        {editingStaff && (
          <form onSubmit={handleSaveStaffEdit} className="space-y-3 text-sm">
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Prefix</label>
                <input
                  value={editingStaff.prefix || ''}
                  onChange={(e) => setEditingStaff({ ...editingStaff, prefix: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-medium text-slate-700">Full Name</label>
                <input
                  required
                  value={editingStaff.fullName}
                  onChange={(e) => setEditingStaff({ ...editingStaff, fullName: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </div>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Role</label>
              <select
                value={editingStaff.role}
                onChange={(e) => setEditingStaff({ ...editingStaff, role: e.target.value as AdminRole })}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
              >
                {(Object.keys(ROLE_DEFINITIONS) as AdminRole[]).map((r) => (
                  <option key={r} value={r}>
                    {ROLE_DEFINITIONS[r].label}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Designation</label>
                <select
                  value={editingStaff.designation || ''}
                  onChange={(e) => setEditingStaff({ ...editingStaff, designation: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
                >
                  {editingStaff.designation && !designations.includes(editingStaff.designation) && (
                    <option value={editingStaff.designation}>{editingStaff.designation}</option>
                  )}
                  {designations.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Department</label>
                <select
                  value={editingStaff.department || ''}
                  onChange={(e) => setEditingStaff({ ...editingStaff, department: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
                >
                  {editingStaff.department && !departments.includes(editingStaff.department) && (
                    <option value={editingStaff.department}>{editingStaff.department}</option>
                  )}
                  {departments.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="space-y-1.5 rounded-lg border border-slate-200 bg-slate-50/70 p-3 text-xs">
              <p className="font-semibold text-uai-navy">Permission Overrides</p>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(editingStaff.permissionOverrides?.grant?.includes('students:write'))}
                  onChange={(e) => {
                    const current = new Set(editingStaff.permissionOverrides?.grant ?? []);
                    if (e.target.checked) current.add('students:write');
                    else current.delete('students:write');
                    setEditingStaff({
                      ...editingStaff,
                      permissionOverrides: {
                        ...editingStaff.permissionOverrides,
                        grant: Array.from(current),
                      },
                    });
                  }}
                />
                Allow editing / deleting student directory records (`students:write`)
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(editingStaff.permissionOverrides?.grant?.includes('drives:publish'))}
                  onChange={(e) => {
                    const current = new Set(editingStaff.permissionOverrides?.grant ?? []);
                    if (e.target.checked) current.add('drives:publish');
                    else current.delete('drives:publish');
                    setEditingStaff({
                      ...editingStaff,
                      permissionOverrides: {
                        ...editingStaff.permissionOverrides,
                        grant: Array.from(current),
                      },
                    });
                  }}
                />
                Allow publishing company drives to students (`drives:publish`)
              </label>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setEditingStaff(null)}>
                Cancel
              </Button>
              <Button type="submit" disabled={saving}>
                Save Changes
              </Button>
            </div>
          </form>
        )}
      </Modal>

      {/* MODAL: RESET STAFF PASSWORD */}
      <Modal
        open={Boolean(resetStaffTarget)}
        onClose={() => setResetStaffTarget(null)}
        title={`Reset Password — ${resetStaffTarget?.fullName || ''}`}
      >
        {resetStaffTarget && (
          <form onSubmit={handleResetStaffPassword} className="space-y-4 text-sm">
            <p className="text-xs text-slate-600">
              Setting a new temporary password for <b>{resetStaffTarget.email}</b> will invalidate their stale sessions.
            </p>
            <div className="relative">
              <input
                type={showResetPw ? 'text' : 'password'}
                required
                minLength={8}
                autoComplete="new-password"
                value={resetStaffPw}
                onChange={(e) => setResetStaffPw(e.target.value)}
                placeholder="Enter new password (min 8 chars)"
                className="w-full rounded-lg border border-slate-300 py-2 pr-9 pl-3"
              />
              <button
                type="button"
                onClick={() => setShowResetPw((v) => !v)}
                className="absolute inset-y-0 right-2 flex items-center text-slate-400 cursor-pointer"
              >
                {showResetPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setResetStaffTarget(null)}>
                Cancel
              </Button>
              <Button type="submit" disabled={saving}>
                Update Password
              </Button>
            </div>
          </form>
        )}
      </Modal>

      <ConfirmModal
        open={Boolean(confirmAction)}
        onClose={() => !saving && setConfirmAction(null)}
        onConfirm={() => void executeConfirmAction()}
        title={
          confirmAction?.kind === 'batch'
            ? 'Remove Cohort / Batch'
            : confirmAction?.kind === 'department'
            ? 'Delete Department'
            : confirmAction?.kind === 'designation'
            ? 'Delete Designation'
            : confirmAction?.kind === 'reset'
            ? 'Reset Configuration List'
            : confirmAction?.kind === 'staff'
            ? 'Revoke Portal Access'
            : confirmAction?.kind === 'cohort_key'
            ? 'Remove Enrollment Key'
            : confirmAction?.kind === 'hackathon'
            ? 'Remove Hackathon'
            : 'Delete Achievement'
        }
        message={
          confirmAction?.kind === 'batch'
            ? `Remove cohort "${confirmAction.label}" from active dropdowns? Existing student records will keep their label.`
            : confirmAction?.kind === 'department'
            ? `Remove department "${confirmAction.label}" from configured dropdown options?`
            : confirmAction?.kind === 'designation'
            ? `Remove designation "${confirmAction.label}" from configured dropdown options?`
            : confirmAction?.kind === 'reset'
            ? 'Reset this configuration list back to system defaults?'
            : confirmAction?.kind === 'staff'
            ? `Revoke and permanently remove portal access for ${confirmAction.target.email}?`
            : confirmAction?.kind === 'cohort_key'
            ? `Remove enrollment key "${confirmAction.code}"? Students will no longer be able to self-register with this code.`
            : confirmAction?.kind === 'hackathon'
            ? `Remove hackathon "${confirmAction.title}" from the database and Student Portal?`
            : confirmAction?.kind === 'achievement'
            ? `Delete achievement "${confirmAction.title}" permanently?`
            : ''
        }
        confirmLabel={confirmAction?.kind === 'reset' ? 'Reset Defaults' : 'Confirm'}
        variant="danger"
        loading={saving}
      />
    </div>
  );
}
