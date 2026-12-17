import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type {
  BrandingConfig,
  EmailPreferencesConfig,
  StudentProfileFieldDef,
  SystemStructureConfig,
} from '@/types';
import { ACADEMIC_BATCHES } from '@/types';
import { API_CONFIG, getStoredSession, tryRefreshSession } from '@/services/api/apiClient';
import { settingsService } from '@/services/api/operations.service';
import { useAuth } from './AuthContext';

const CACHE_KEY = 'connectx_system_structure_v1';

const FALLBACK_STRUCTURE: SystemStructureConfig = {
  batches: ACADEMIC_BATCHES,
  departments: [
    'Computer Science & AI',
    'Data Science & Analytics',
    'Business & FinTech',
    'Electronics & IoT',
    'Training & Placement Cell',
  ],
  designations: [
    'TPO Head',
    'Placement Officer',
    'Placement Coordinator',
    'Faculty Coordinator',
    'Dean',
    'Professor',
    'Lab Instructor',
  ],
  studentProfileFields: [
    {
      key: 'githubUrl',
      label: 'GitHub Repository / Profile URL',
      section: 'Coding & Developer Profiles',
      fieldType: 'url',
      placeholder: 'https://github.com/username',
      required: false,
      enabled: true,
      isCore: true,
    },
    {
      key: 'linkedinUrl',
      label: 'LinkedIn Profile URL',
      section: 'Coding & Developer Profiles',
      fieldType: 'url',
      placeholder: 'https://linkedin.com/in/username',
      required: false,
      enabled: true,
      isCore: true,
    },
  ],
  branding: {
    shortName: 'ConnectX',
    fullName: 'Universal AI University',
    subtitle: 'ConnectX Placement Portal',
    logoUrl: '/connectx-logo.jpeg',
  },
  academicCycle: '2026-27',
  placementCellEmail: 'AICONNECTX@universalai.in',
  maxOffersPerStudent: 2,
  dreamTierThresholdLpa: 12,
  superDreamThresholdLpa: 18,
  registrationCodeRequired: true,
};

function normalizeStructure(
  patch: Partial<SystemStructureConfig>,
  base: SystemStructureConfig = FALLBACK_STRUCTURE
): SystemStructureConfig {
  return {
    batches: Array.isArray(patch.batches) && patch.batches.length > 0 ? patch.batches : base.batches,
    departments:
      Array.isArray(patch.departments) && patch.departments.length > 0 ? patch.departments : base.departments,
    designations:
      Array.isArray(patch.designations) && patch.designations.length > 0 ? patch.designations : base.designations,
    studentProfileFields:
      Array.isArray(patch.studentProfileFields) && patch.studentProfileFields.length > 0
        ? patch.studentProfileFields
        : base.studentProfileFields,
    branding: patch.branding?.shortName ? patch.branding : base.branding,
    emailPreferences: patch.emailPreferences ?? base.emailPreferences ?? {
      deliveryMode: 'hybrid',
      digestHour: 18,
      digestEnabled: true,
    },
    academicCycle: patch.academicCycle ?? base.academicCycle ?? '2026-27',
    placementCellEmail: patch.placementCellEmail ?? base.placementCellEmail ?? 'AICONNECTX@universalai.in',
    maxOffersPerStudent: patch.maxOffersPerStudent ?? base.maxOffersPerStudent ?? 2,
    dreamTierThresholdLpa: patch.dreamTierThresholdLpa ?? base.dreamTierThresholdLpa ?? 12,
    superDreamThresholdLpa: patch.superDreamThresholdLpa ?? base.superDreamThresholdLpa ?? 18,
    registrationCodeRequired:
      patch.registrationCodeRequired !== undefined
        ? patch.registrationCodeRequired
        : base.registrationCodeRequired ?? true,
  };
}

function loadCachedStructure(): SystemStructureConfig {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return FALLBACK_STRUCTURE;
    const parsed = JSON.parse(raw) as Partial<SystemStructureConfig>;
    return normalizeStructure(parsed, FALLBACK_STRUCTURE);
  } catch {
    return FALLBACK_STRUCTURE;
  }
}

interface SystemConfigContextValue {
  batches: string[];
  departments: string[];
  designations: string[];
  studentProfileFields: StudentProfileFieldDef[];
  branding: BrandingConfig;
  emailPreferences: EmailPreferencesConfig;
  academicCycle: string;
  placementCellEmail: string;
  maxOffersPerStudent: number;
  dreamTierThresholdLpa: number;
  superDreamThresholdLpa: number;
  registrationCodeRequired: boolean;
  lastRealtimeTick: number;
  reloadStructure: () => Promise<void>;
  setStructureSnapshot: (next: Partial<SystemStructureConfig>) => void;
}

const SystemConfigContext = createContext<SystemConfigContextValue | undefined>(undefined);

export function SystemConfigProvider({ children }: { children: ReactNode }) {
  const { session } = useAuth();
  const [config, setConfig] = useState<SystemStructureConfig>(loadCachedStructure);
  const [lastRealtimeTick, setLastRealtimeTick] = useState(0);
  const throttleRef = useRef<number | null>(null);

  const persistSnapshot = useCallback((patch: Partial<SystemStructureConfig>) => {
    setConfig((prev) => {
      const normalized = normalizeStructure(patch, prev);
      try {
        localStorage.setItem(CACHE_KEY, JSON.stringify(normalized));
      } catch {
        // ignore storage quota
      }
      return normalized;
    });
  }, []);

  const reloadStructure = useCallback(async () => {
    try {
      const hasToken = Boolean(session?.accessToken || getStoredSession()?.accessToken);
      const [publicCfg, authStruct] = await Promise.all([
        settingsService.getPublicConfig().catch(() => null),
        hasToken ? settingsService.getStructure().catch(() => null) : Promise.resolve(null),
      ]);
      if (publicCfg || authStruct) {
        persistSnapshot({ ...(publicCfg ?? {}), ...(authStruct ?? {}) });
      }
    } catch {
      // keep cached fallback cleanly
    }
  }, [persistSnapshot, session?.accessToken]);

  const setStructureSnapshot = useCallback(
    (patch: Partial<SystemStructureConfig>) => {
      persistSnapshot(patch);
    },
    [persistSnapshot]
  );

  useEffect(() => {
    void reloadStructure();
  }, [reloadStructure, session?.user.id]);

  useEffect(() => {
    const titleBrand = config.branding.shortName || 'ConnectX';
    const fullInst = config.branding.fullName || 'Universal AI University';
    const sub = config.branding.subtitle || 'Placement Portal';
    document.title = `${titleBrand} • ${sub} — ${fullInst}`;
  }, [config.branding.shortName, config.branding.fullName, config.branding.subtitle]);

  // Throttled SSE listener for realtime updates with automatic reconnect on stream drop
  useEffect(() => {
    if (API_CONFIG.useMockApi || !session?.accessToken) return;

    let cancelled = false;
    let reconnectTimer: number | null = null;
    let attempt = 0;
    let controller = new AbortController();

    const triggerRefresh = (isSettingsEvent: boolean) => {
      if (throttleRef.current) window.clearTimeout(throttleRef.current);
      throttleRef.current = window.setTimeout(() => {
        if (isSettingsEvent) void reloadStructure();
        setLastRealtimeTick((t) => t + 1);
      }, 400);
    };

    const scheduleReconnect = () => {
      if (cancelled) return;
      const delay = Math.min(30_000, 1000 * Math.pow(2, attempt));
      attempt += 1;
      reconnectTimer = window.setTimeout(() => {
        if (!cancelled) void connect();
      }, delay);
    };

    const connect = async () => {
      const token = getStoredSession()?.accessToken ?? session.accessToken;
      if (!token || cancelled) return;
      controller = new AbortController();
      try {
        const res = await fetch(`${API_CONFIG.baseUrl}/events/stream`, {
          headers: { Authorization: `Bearer ${token}` },
          signal: controller.signal,
        });
        if (res.status === 401) {
          const refreshed = await tryRefreshSession();
          if (refreshed?.accessToken && !cancelled) {
            scheduleReconnect();
          }
          return;
        }
        if (res.status === 403) {
          return;
        }
        if (!res.ok || !res.body) {
          scheduleReconnect();
          return;
        }
        attempt = 0;
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        while (!cancelled) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const frames = buffer.split('\n\n');
          buffer = frames.pop() ?? '';
          for (const frame of frames) {
            if (frame.includes('event: settings_changed')) {
              triggerRefresh(true);
            } else if (
              frame.includes('event: directory_changed') ||
              frame.includes('event: staff_changed') ||
              frame.includes('event: drives_changed') ||
              frame.includes('event: guidelines_changed')
            ) {
              triggerRefresh(false);
            }
          }
        }
        scheduleReconnect();
      } catch {
        if (!cancelled) scheduleReconnect();
      }
    };

    void connect();

    return () => {
      cancelled = true;
      controller.abort();
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      if (throttleRef.current) window.clearTimeout(throttleRef.current);
    };
  }, [session?.user.id, Boolean(session?.accessToken), reloadStructure]);

  return (
    <SystemConfigContext.Provider
      value={{
        batches: config.batches,
        departments: config.departments,
        designations: config.designations,
        studentProfileFields: config.studentProfileFields,
        branding: config.branding,
        emailPreferences: config.emailPreferences ?? {
          deliveryMode: 'hybrid',
          digestHour: 18,
          digestEnabled: true,
        },
        academicCycle: config.academicCycle ?? '2026-27',
        placementCellEmail: config.placementCellEmail ?? 'AICONNECTX@universalai.in',
        maxOffersPerStudent: config.maxOffersPerStudent ?? 2,
        dreamTierThresholdLpa: config.dreamTierThresholdLpa ?? 12,
        superDreamThresholdLpa: config.superDreamThresholdLpa ?? 18,
        registrationCodeRequired: config.registrationCodeRequired !== false,
        lastRealtimeTick,
        reloadStructure,
        setStructureSnapshot,
      }}
    >
      {children}
    </SystemConfigContext.Provider>
  );
}

export function useSystemConfig(): SystemConfigContextValue {
  const ctx = useContext(SystemConfigContext);
  if (!ctx) {
    throw new Error('useSystemConfig must be used inside SystemConfigProvider');
  }
  return ctx;
}
