import {
  ACADEMIC_BATCHES,
  type Achievement,
  type AdminRole,
  type AnalyticsOverview,
  type AuditLogEntry,
  type AuthUser,
  type BrandingConfig,
  type CalendarEvent,
  type EmailAutomationRule,
  type EmailCampaign,
  type EmailLogEntry,
  type EmailPreferencesConfig,
  type EmailTemplate,
  type EmailTransportStatus,
  type EmailTriggerEvent,
  type Hackathon,
  type HackathonRegistration,
  type PermissionOverrides,
  type PlacementGuideline,
  type PlatformSettings,
  type RagChatMessage,
  type RagDocument,
  type RegistrationConfig,
  type StudentProfileFieldDef,
  type SystemStructureConfig,
} from '@/types';
import { generateId, mockStore, simulateLatency } from '@/mocks/store';
import { renderEmailTemplate } from '@/utils/emailAutomation';
import { API_CONFIG, apiRequest } from './apiClient';

export const hackathonsService = {
  async list(): Promise<Hackathon[]> {
    if (!API_CONFIG.useMockApi) return apiRequest<Hackathon[]>('/hackathons');
    return simulateLatency(mockStore.hackathons);
  },
  async create(payload: Omit<Hackathon, 'id' | 'registeredTeamsCount'>): Promise<Hackathon> {
    if (!API_CONFIG.useMockApi) {
      return apiRequest<Hackathon>('/hackathons', { method: 'POST', body: JSON.stringify(payload) });
    }
    const created: Hackathon = { ...payload, id: generateId('hack'), registeredTeamsCount: 0 };
    mockStore.hackathons.unshift(created);
    return simulateLatency(created);
  },
  async updateStatus(id: string, status: Hackathon['status']): Promise<Hackathon> {
    if (!API_CONFIG.useMockApi) {
      return apiRequest<Hackathon>(`/hackathons/${id}`, { method: 'PATCH', body: JSON.stringify({ status }) });
    }
    const item = mockStore.hackathons.find((h) => h.id === id);
    if (!item) throw new Error('Hackathon not found');
    item.status = status;
    return simulateLatency(item);
  },
  async update(id: string, patch: Partial<Hackathon>): Promise<Hackathon> {
    return apiRequest<Hackathon>(`/hackathons/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
  },
  async remove(id: string): Promise<void> {
    if (!API_CONFIG.useMockApi) {
      await apiRequest(`/hackathons/${id}`, { method: 'DELETE' });
      return;
    }
    mockStore.hackathons = mockStore.hackathons.filter((h) => h.id !== id);
  },
  async register(
    id: string,
    payload: { teamName?: string; track?: string; memberEmails?: string[] } = {}
  ): Promise<unknown> {
    if (!API_CONFIG.useMockApi) {
      return apiRequest(`/hackathons/${id}/register`, {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    }
    return simulateLatency({ id: generateId('hreg'), hackathonId: id });
  },
  async listMyRegistrations(): Promise<HackathonRegistration[]> {
    if (!API_CONFIG.useMockApi) return apiRequest<HackathonRegistration[]>('/hackathons/my-registrations');
    return simulateLatency([]);
  },
};

export const achievementsService = {
  async list(): Promise<Achievement[]> {
    if (!API_CONFIG.useMockApi) return apiRequest<Achievement[]>('/achievements');
    return simulateLatency([]);
  },
  async create(payload: Omit<Achievement, 'id' | 'createdAt'>): Promise<Achievement> {
    return apiRequest<Achievement>('/achievements', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
  async update(id: string, patch: Partial<Achievement>): Promise<Achievement> {
    return apiRequest<Achievement>(`/achievements/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
  },
  async remove(id: string): Promise<void> {
    await apiRequest(`/achievements/${id}`, { method: 'DELETE' });
  },
};

export const guidelinesService = {
  async list(): Promise<PlacementGuideline[]> {
    if (!API_CONFIG.useMockApi) return apiRequest<PlacementGuideline[]>('/guidelines');
    return simulateLatency(mockStore.guidelines);
  },
  async create(
    payload: Omit<PlacementGuideline, 'id' | 'updatedAt' | 'indexedInRag'>,
    attachmentFile?: File
  ): Promise<PlacementGuideline> {
    if (!API_CONFIG.useMockApi) {
      if (attachmentFile) {
        const formData = new FormData();
        formData.append('title', payload.title);
        formData.append('category', payload.category);
        formData.append('version', payload.version);
        formData.append('summary', payload.summary);
        formData.append('content', payload.content);
        formData.append('isPublishedToStudents', String(payload.isPublishedToStudents));
        formData.append('attachment', attachmentFile);
        return apiRequest<PlacementGuideline>('/guidelines', { method: 'POST', body: formData });
      }
      return apiRequest<PlacementGuideline>('/guidelines', { method: 'POST', body: JSON.stringify(payload) });
    }
    const created: PlacementGuideline = {
      ...payload,
      id: generateId('gdl'),
      attachmentFileName: attachmentFile?.name ?? payload.attachmentFileName,
      indexedInRag: payload.isPublishedToStudents,
      updatedAt: new Date().toISOString(),
    };
    mockStore.guidelines.unshift(created);
    return simulateLatency(created);
  },
  async update(
    id: string,
    payload: Partial<Omit<PlacementGuideline, 'id' | 'updatedAt' | 'indexedInRag'>>,
    attachmentFile?: File
  ): Promise<PlacementGuideline> {
    if (!API_CONFIG.useMockApi) {
      if (attachmentFile) {
        const formData = new FormData();
        if (payload.title !== undefined) formData.append('title', payload.title);
        if (payload.category !== undefined) formData.append('category', payload.category);
        if (payload.version !== undefined) formData.append('version', payload.version);
        if (payload.summary !== undefined) formData.append('summary', payload.summary);
        if (payload.content !== undefined) formData.append('content', payload.content);
        if (payload.isPublishedToStudents !== undefined) {
          formData.append('isPublishedToStudents', String(payload.isPublishedToStudents));
        }
        formData.append('attachment', attachmentFile);
        return apiRequest<PlacementGuideline>(`/guidelines/${id}`, { method: 'PATCH', body: formData });
      }
      return apiRequest<PlacementGuideline>(`/guidelines/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });
    }
    const item = mockStore.guidelines.find((g) => g.id === id);
    if (!item) throw new Error('Guideline not found');
    Object.assign(item, payload, {
      ...(attachmentFile ? { attachmentFileName: attachmentFile.name } : {}),
      updatedAt: new Date().toISOString(),
    });
    return simulateLatency(item);
  },
  async togglePublish(id: string): Promise<PlacementGuideline> {
    if (!API_CONFIG.useMockApi) {
      return apiRequest<PlacementGuideline>(`/guidelines/${id}/toggle-publish`, { method: 'PATCH' });
    }
    const item = mockStore.guidelines.find((g) => g.id === id);
    if (!item) throw new Error('Guideline not found');
    item.isPublishedToStudents = !item.isPublishedToStudents;
    item.updatedAt = new Date().toISOString();
    return simulateLatency(item);
  },
  async remove(id: string): Promise<void> {
    if (!API_CONFIG.useMockApi) {
      await apiRequest(`/guidelines/${id}`, { method: 'DELETE' });
      return;
    }
    mockStore.guidelines = mockStore.guidelines.filter((g) => g.id !== id);
  },
};

export const ragService = {
  async listDocuments(): Promise<RagDocument[]> {
    if (!API_CONFIG.useMockApi) return apiRequest<RagDocument[]>('/rag/documents');
    return simulateLatency(mockStore.ragDocuments);
  },
  async indexDocument(payload: Pick<RagDocument, 'title' | 'sourceType' | 'uploadedBy'>): Promise<RagDocument> {
    if (!API_CONFIG.useMockApi) {
      return apiRequest<RagDocument>('/rag/documents', { method: 'POST', body: JSON.stringify(payload) });
    }
    const created: RagDocument = {
      id: generateId('rag'),
      title: payload.title,
      sourceType: payload.sourceType,
      storagePath: `supabase://rag-docs/${payload.title.replace(/\s+/g, '_')}.pdf`,
      chunkCount: Math.floor(Math.random() * 20) + 10,
      status: 'indexed',
      lastIndexedAt: new Date().toISOString(),
      uploadedBy: payload.uploadedBy,
    };
    mockStore.ragDocuments.unshift(created);
    return simulateLatency(created, 250);
  },
  async queryAssistant(prompt: string): Promise<RagChatMessage> {
    if (!API_CONFIG.useMockApi) {
      return apiRequest<RagChatMessage>('/rag/query', {
        method: 'POST',
        body: JSON.stringify({ query: prompt, scope: 'admin' }),
      });
    }

    const docs = mockStore.ragDocuments;
    const guidelines = mockStore.guidelines;

    if (docs.length === 0 && guidelines.length === 0) {
      return simulateLatency(
        {
          id: generateId('msg'),
          role: 'assistant',
          content:
            'No placement policy documents or job descriptions have been indexed yet. Use "Index New Document" or publish a Placement Guideline, or connect the live Express RAG Service.',
          citations: [],
          createdAt: new Date().toISOString(),
        },
        220
      );
    }

    const q = prompt.toLowerCase();
    const matchedGuideline = guidelines.find(
      (g) =>
        g.title.toLowerCase().includes(q) ||
        g.summary.toLowerCase().includes(q) ||
        g.content.toLowerCase().includes(q)
    );

    const answer = matchedGuideline
      ? `${matchedGuideline.title}: ${matchedGuideline.content}`
      : `Found ${docs.length} indexed document(s) and ${guidelines.length} guideline(s) in the current workspace. Connect the live Express RAG Service for full semantic vector retrieval.`;

    return simulateLatency(
      {
        id: generateId('msg'),
        role: 'assistant',
        content: answer,
        citations: docs.slice(0, 2).map((d) => ({
          documentId: d.id,
          documentTitle: d.title,
          excerpt: `Source type: ${d.sourceType} (${d.chunkCount} chunks indexed)`,
          similarityScore: 0.9,
        })),
        createdAt: new Date().toISOString(),
      },
      220
    );
  },
};

export interface TriggerEmailPayload {
  triggerEvent: EmailTriggerEvent;
  recipientEmail: string;
  recipientName: string;
  companyName: string;
  driveTitle: string;
  roundName?: string;
  variables: Record<string, string | number | undefined>;
}

export const emailsService = {
  async getStatus(): Promise<EmailTransportStatus> {
    if (!API_CONFIG.useMockApi) return apiRequest<EmailTransportStatus>('/emails/status');
    return simulateLatency({
      provider: 'log',
      configured: true,
      smtpHost: 'smtp.office365.com',
      smtpPort: 587,
      smtpUser: null,
      fromAddress: 'placements@universalai.in',
    });
  },
  async verifyConnection(): Promise<{ ok: boolean; provider: string; message: string }> {
    if (!API_CONFIG.useMockApi) {
      return apiRequest<{ ok: boolean; provider: string; message: string }>('/emails/verify', {
        method: 'POST',
      });
    }
    return simulateLatency({ ok: true, provider: 'log', message: 'Mock email transport active' });
  },
  async sendTestEmail(
    to?: string
  ): Promise<{ success: boolean; provider: string; messageId?: string; error?: string }> {
    return apiRequest<{ success: boolean; provider: string; messageId?: string; error?: string }>(
      '/emails/test',
      {
        method: 'POST',
        body: JSON.stringify(to ? { to } : {}),
      }
    );
  },
  async getPreferences(): Promise<EmailPreferencesConfig> {
    if (!API_CONFIG.useMockApi) return apiRequest<EmailPreferencesConfig>('/emails/preferences');
    return simulateLatency({ deliveryMode: 'hybrid', digestHour: 18, digestEnabled: true });
  },
  async updatePreferences(prefs: EmailPreferencesConfig): Promise<EmailPreferencesConfig> {
    return apiRequest<EmailPreferencesConfig>('/emails/preferences', {
      method: 'PUT',
      body: JSON.stringify(prefs),
    });
  },
  async dispatchDigest(): Promise<{ studentsEmailed: number; itemsBundled: number; failedCount: number }> {
    return apiRequest<{ studentsEmailed: number; itemsBundled: number; failedCount: number }>(
      '/emails/dispatch-digest',
      { method: 'POST' }
    );
  },
  async listTemplates(): Promise<EmailTemplate[]> {
    if (!API_CONFIG.useMockApi) return apiRequest<EmailTemplate[]>('/emails/templates');
    return simulateLatency(mockStore.emailTemplates);
  },
  async createTemplate(
    payload: Omit<EmailTemplate, 'id' | 'updatedAt'>
  ): Promise<EmailTemplate> {
    if (!API_CONFIG.useMockApi) {
      return apiRequest<EmailTemplate>('/emails/templates', { method: 'POST', body: JSON.stringify(payload) });
    }
    const created: EmailTemplate = {
      ...payload,
      id: generateId('tpl'),
      updatedAt: new Date().toISOString(),
    };
    mockStore.emailTemplates.unshift(created);
    return simulateLatency(created);
  },
  async updateTemplate(
    id: string,
    patch: Partial<Pick<EmailTemplate, 'name' | 'subject' | 'category' | 'bodyTemplate' | 'bodyPreview' | 'variables'>>
  ): Promise<EmailTemplate> {
    return apiRequest<EmailTemplate>(`/emails/templates/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
  },
  async deleteTemplate(id: string): Promise<void> {
    await apiRequest(`/emails/templates/${id}`, { method: 'DELETE' });
  },
  async listRules(): Promise<EmailAutomationRule[]> {
    if (!API_CONFIG.useMockApi) return apiRequest<EmailAutomationRule[]>('/emails/rules');
    return simulateLatency(mockStore.emailRules);
  },
  async updateRule(
    id: string,
    patch: Partial<Pick<EmailAutomationRule, 'enabled' | 'requireApproval' | 'templateId'>>
  ): Promise<EmailAutomationRule> {
    if (!API_CONFIG.useMockApi) {
      return apiRequest<EmailAutomationRule>(`/emails/rules/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
    }
    const rule = mockStore.emailRules.find((r) => r.id === id);
    if (!rule) throw new Error('Automation rule not found');
    Object.assign(rule, patch, { updatedAt: new Date().toISOString() });
    return simulateLatency(rule);
  },
  async listLogs(): Promise<EmailLogEntry[]> {
    if (!API_CONFIG.useMockApi) return apiRequest<EmailLogEntry[]>('/emails/logs');
    return simulateLatency(mockStore.emailLogs);
  },
  async approveQueuedLog(id: string): Promise<EmailLogEntry> {
    if (!API_CONFIG.useMockApi) {
      return apiRequest<EmailLogEntry>(`/emails/logs/${id}/approve`, { method: 'PATCH' });
    }
    const entry = mockStore.emailLogs.find((l) => l.id === id);
    if (!entry) throw new Error('Email log entry not found');
    entry.status = 'sent';
    entry.providerMessageId = `msg_${generateId('email')}`;
    return simulateLatency(entry);
  },
  async rejectQueuedLog(id: string): Promise<EmailLogEntry> {
    if (!API_CONFIG.useMockApi) {
      return apiRequest<EmailLogEntry>(`/emails/logs/${id}/reject`, { method: 'PATCH' });
    }
    const entry = mockStore.emailLogs.find((l) => l.id === id);
    if (!entry) throw new Error('Email log entry not found');
    entry.status = 'skipped_rule_disabled';
    return simulateLatency(entry);
  },
  async retryLog(id: string): Promise<EmailLogEntry> {
    return apiRequest<EmailLogEntry>(`/emails/logs/${id}/retry`, { method: 'PATCH' });
  },
  async triggerAutomatedEmail(payload: TriggerEmailPayload): Promise<EmailLogEntry | null> {
    if (!API_CONFIG.useMockApi) {
      return apiRequest<EmailLogEntry>('/emails/trigger', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    }

    const rule = mockStore.emailRules.find((r) => r.triggerEvent === payload.triggerEvent);
    const template =
      mockStore.emailTemplates.find((t) => t.id === rule?.templateId) ??
      mockStore.emailTemplates.find((t) => t.triggerEvent === payload.triggerEvent);

    if (!template) return null;

    const subject = renderEmailTemplate(template.subject, payload.variables);
    const bodyRendered = renderEmailTemplate(template.bodyTemplate, payload.variables);
    const status: EmailLogEntry['status'] =
      rule && !rule.enabled
        ? 'skipped_rule_disabled'
        : rule?.requireApproval
        ? 'queued'
        : 'sent';

    const entry: EmailLogEntry = {
      id: generateId('eml'),
      triggerEvent: payload.triggerEvent,
      templateId: template.id,
      recipientEmail: payload.recipientEmail,
      recipientName: payload.recipientName,
      companyName: payload.companyName,
      driveTitle: payload.driveTitle,
      roundName: payload.roundName,
      subject,
      bodyRendered,
      status,
      providerMessageId: status === 'sent' ? `re_${generateId('resend')}` : undefined,
      createdAt: new Date().toISOString(),
    };
    mockStore.emailLogs.unshift(entry);
    return entry;
  },
  async listCampaigns(): Promise<EmailCampaign[]> {
    if (!API_CONFIG.useMockApi) return apiRequest<EmailCampaign[]>('/emails/campaigns');
    return simulateLatency(mockStore.emailCampaigns);
  },
  async sendCampaign(payload: {
    name: string;
    templateId?: string;
    templateName?: string;
    customSubject?: string;
    customBody?: string;
    audienceLabel: string;
    batchFilter?: string;
    driveId?: string;
    recipientCount?: number;
    scheduledAt?: string;
    createdBy?: string;
  }): Promise<EmailCampaign> {
    if (!API_CONFIG.useMockApi) {
      return apiRequest<EmailCampaign>('/emails/campaigns', { method: 'POST', body: JSON.stringify(payload) });
    }
    const template = mockStore.emailTemplates.find((t) => t.id === payload.templateId);
    const isScheduled = Boolean(payload.scheduledAt);
    const count = payload.recipientCount ?? 0;
    const created: EmailCampaign = {
      id: generateId('cmp'),
      name: payload.name,
      templateId: payload.templateId || 'custom',
      templateName: template?.name ?? payload.templateName ?? 'Custom Broadcast',
      audienceLabel: payload.audienceLabel,
      batchFilter: payload.batchFilter,
      driveId: payload.driveId,
      customSubject: payload.customSubject,
      customBody: payload.customBody,
      recipientCount: count,
      deliveredCount: isScheduled ? 0 : count,
      openRatePercent: 0,
      status: isScheduled ? 'scheduled' : 'sent',
      scheduledAt: payload.scheduledAt,
      sentAt: isScheduled ? undefined : new Date().toISOString(),
      createdBy: payload.createdBy ?? 'Admin',
    };
    mockStore.emailCampaigns.unshift(created);
    return simulateLatency(created, 220);
  },
  async deleteCampaign(id: string): Promise<void> {
    await apiRequest(`/emails/campaigns/${id}`, { method: 'DELETE' });
  },
};

export const calendarService = {
  async listEvents(): Promise<CalendarEvent[]> {
    if (!API_CONFIG.useMockApi) return apiRequest<CalendarEvent[]>('/calendar/events');
    return simulateLatency(mockStore.calendarEvents);
  },
  async createEvent(payload: Omit<CalendarEvent, 'id' | 'status'>): Promise<CalendarEvent> {
    if (!API_CONFIG.useMockApi) {
      return apiRequest<CalendarEvent>('/calendar/events', { method: 'POST', body: JSON.stringify(payload) });
    }
    const created: CalendarEvent = {
      ...payload,
      id: generateId('evt'),
      status: 'scheduled',
    };
    mockStore.calendarEvents.push(created);

    if (created.companyName || created.driveId) {
      await emailsService.triggerAutomatedEmail({
        triggerEvent: 'interview_scheduled',
        recipientEmail: 'shortlisted.candidates@universalai.in',
        recipientName: `${created.assignedStudentsCount} Scheduled Candidates`,
        companyName: created.companyName ?? 'ConnectX Placement Cell',
        driveTitle: created.title,
        roundName: created.title,
        variables: {
          student_name: 'Candidate',
          company_name: created.companyName ?? 'ConnectX Placement Cell',
          round_name: created.title,
          interview_date: created.date,
          interview_time: `${created.startTime}–${created.endTime}`,
          location_or_link: created.locationOrLink,
        },
      });
    }

    return simulateLatency(created);
  },
  async updateEvent(
    id: string,
    patch: Partial<Omit<CalendarEvent, 'id'>> & { rescheduleReason?: string }
  ): Promise<CalendarEvent> {
    if (!API_CONFIG.useMockApi) {
      return apiRequest<CalendarEvent>(`/calendar/events/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
    }
    const idx = mockStore.calendarEvents.findIndex((e) => e.id === id);
    if (idx === -1) throw new Error('Calendar event not found');
    mockStore.calendarEvents[idx] = { ...mockStore.calendarEvents[idx], ...patch };
    return simulateLatency(mockStore.calendarEvents[idx]);
  },
  async updateEventStatus(id: string, status: CalendarEvent['status']): Promise<CalendarEvent> {
    return this.updateEvent(id, { status });
  },
  async deleteEvent(id: string): Promise<void> {
    if (!API_CONFIG.useMockApi) {
      await apiRequest(`/calendar/events/${id}`, { method: 'DELETE' });
      return;
    }
    const idx = mockStore.calendarEvents.findIndex((e) => e.id === id);
    if (idx !== -1) mockStore.calendarEvents.splice(idx, 1);
  },
};

export const analyticsService = {
  async getOverview(): Promise<AnalyticsOverview> {
    if (!API_CONFIG.useMockApi) return apiRequest<AnalyticsOverview>('/analytics/overview');

    const students = mockStore.students;
    const companies = mockStore.companies;
    const drives = mockStore.drives;
    const offers = mockStore.pipeline.filter(
      (p) =>
        p.overallStatus === 'selected' ||
        p.overallStatus === 'offer_released' ||
        p.overallStatus === 'offer_accepted'
    );

    const totalRegisteredStudents = students.length;
    const eligibleStudents = students.filter((s) => s.activeBacklogs === 0).length;
    const placedList = students.filter(
      (s) => s.placementStatus === 'placed_core' || s.placementStatus === 'placed_dream'
    );
    const placedStudents = placedList.length;
    const placementRatePercent =
      eligibleStudents > 0 ? Number(((placedStudents / eligibleStudents) * 100).toFixed(1)) : 0;

    const packages = [
      ...placedList.map((s) => s.placedPackageLpa ?? 0).filter((v) => v > 0),
      ...offers.map((o) => o.offerCtcLpa ?? 0).filter((v) => v > 0),
    ];
    const avgPackageLpa =
      packages.length > 0
        ? Number((packages.reduce((a, b) => a + b, 0) / packages.length).toFixed(1))
        : 0;
    const highestPackageLpa = packages.length > 0 ? Math.max(...packages) : 0;

    const batchMetrics = ACADEMIC_BATCHES.map((batch) => {
      const inBatch = students.filter((s) => s.batch === batch);
      const batchEligible = inBatch.filter((s) => s.activeBacklogs === 0).length;
      const batchPlaced = inBatch.filter(
        (s) => s.placementStatus === 'placed_core' || s.placementStatus === 'placed_dream'
      );
      const batchCtcs = batchPlaced.map((s) => s.placedPackageLpa ?? 0).filter((v) => v > 0);
      return {
        batch,
        eligibleStudents: batchEligible,
        placedStudents: batchPlaced.length,
        placementRatePercent:
          batchEligible > 0 ? Number(((batchPlaced.length / batchEligible) * 100).toFixed(1)) : 0,
        avgCtcLpa:
          batchCtcs.length > 0
            ? Number((batchCtcs.reduce((a, b) => a + b, 0) / batchCtcs.length).toFixed(1))
            : 0,
        highestCtcLpa: batchCtcs.length > 0 ? Math.max(...batchCtcs) : 0,
      };
    });

    const activeDrivesCount = drives.filter((d) => d.status === 'open' || d.status === 'ongoing').length;

    return simulateLatency({
      totalRegisteredStudents,
      eligibleStudents,
      placedStudents,
      placementRatePercent,
      activeDrivesCount,
      partnerCompaniesCount: companies.length,
      avgPackageLpa,
      highestPackageLpa,
      totalOffersReleased: offers.length + placedStudents,
      batchMetrics,
      monthlyTrends: [],
      ctcDistribution: [],
    });
  },
};

export interface CreateStaffUserPayload {
  email: string;
  prefix?: string;
  fullName: string;
  role: AdminRole;
  department?: string;
  designation?: string;
  password: string;
  permissionOverrides?: PermissionOverrides;
}

export const settingsService = {
  async getPublicConfig(): Promise<SystemStructureConfig> {
    if (!API_CONFIG.useMockApi) return apiRequest<SystemStructureConfig>('/public-config');
    return simulateLatency({
      batches: ACADEMIC_BATCHES,
      departments: ['Computer Science & AI', 'Data Science & Analytics', 'Business & FinTech'],
      designations: ['TPO Head', 'Placement Officer', 'Placement Coordinator', 'Faculty Coordinator'],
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
    });
  },
  async getStructure(): Promise<SystemStructureConfig> {
    if (!API_CONFIG.useMockApi) return apiRequest<SystemStructureConfig>('/settings/structure');
    return settingsService.getPublicConfig();
  },
  async updateBatches(batches: string[]): Promise<{ batches: string[] }> {
    return apiRequest<{ batches: string[] }>('/settings/batches', {
      method: 'PUT',
      body: JSON.stringify({ batches }),
    });
  },
  async updateDepartments(departments: string[]): Promise<{ departments: string[] }> {
    return apiRequest<{ departments: string[] }>('/settings/departments', {
      method: 'PUT',
      body: JSON.stringify({ departments }),
    });
  },
  async updateDesignations(designations: string[]): Promise<{ designations: string[] }> {
    return apiRequest<{ designations: string[] }>('/settings/designations', {
      method: 'PUT',
      body: JSON.stringify({ designations }),
    });
  },
  async updateProfileFields(fields: StudentProfileFieldDef[]): Promise<{ fields: StudentProfileFieldDef[] }> {
    return apiRequest<{ fields: StudentProfileFieldDef[] }>('/settings/profile-fields', {
      method: 'PUT',
      body: JSON.stringify({ fields }),
    });
  },
  async updateBranding(branding: BrandingConfig): Promise<BrandingConfig> {
    return apiRequest<BrandingConfig>('/settings/branding', {
      method: 'PUT',
      body: JSON.stringify(branding),
    });
  },
  async getRegistrationCode(): Promise<RegistrationConfig> {
    if (!API_CONFIG.useMockApi) return apiRequest<RegistrationConfig>('/settings/registration-code');
    return simulateLatency({
      enabled: true,
      secretCode: 'CONNECTX-2026',
      keys: [
        {
          id: 'default-key',
          code: 'CONNECTX-2026',
          label: 'Default Student Enrollment Key',
          batch: ACADEMIC_BATCHES[0],
          department: 'Computer Science & AI',
          degree: 'B.Tech',
          university: 'Universal AI University',
          section: '',
          active: true,
        },
      ],
    });
  },
  async updateRegistrationCode(cfg: RegistrationConfig): Promise<RegistrationConfig> {
    if (!API_CONFIG.useMockApi) {
      return apiRequest<RegistrationConfig>('/settings/registration-code', {
        method: 'PUT',
        body: JSON.stringify(cfg),
      });
    }
    return simulateLatency(cfg);
  },
  async resetStructure(key: string): Promise<SystemStructureConfig> {
    return apiRequest<SystemStructureConfig>('/settings/structure/reset', {
      method: 'POST',
      body: JSON.stringify({ key }),
    });
  },
  async listUsers(): Promise<AuthUser[]> {
    if (!API_CONFIG.useMockApi) return apiRequest<AuthUser[]>('/settings/users');
    return simulateLatency(
      mockStore.users
        .filter((u) => u.role !== 'student')
        .map(({ password: _, ...rest }) => rest)
    );
  },
  async createUser(payload: CreateStaffUserPayload): Promise<AuthUser> {
    return apiRequest<AuthUser>('/settings/users', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
  async updateUser(
    id: string,
    patch: {
      prefix?: string;
      fullName?: string;
      role?: AdminRole;
      department?: string;
      designation?: string;
      isActive?: boolean;
      permissionOverrides?: PermissionOverrides;
    }
  ): Promise<AuthUser> {
    return apiRequest<AuthUser>(`/settings/users/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
  },
  async resetUserPassword(id: string, password: string): Promise<void> {
    await apiRequest(`/settings/users/${id}/password`, {
      method: 'POST',
      body: JSON.stringify({ password }),
    });
  },
  async deleteUser(id: string): Promise<void> {
    await apiRequest(`/settings/users/${id}`, { method: 'DELETE' });
  },
  async getSettings(): Promise<PlatformSettings> {
    if (!API_CONFIG.useMockApi) return apiRequest<PlatformSettings>('/settings');
    return simulateLatency(mockStore.settings);
  },
  async updateSettings(patch: Partial<PlatformSettings>): Promise<PlatformSettings> {
    if (!API_CONFIG.useMockApi) {
      return apiRequest<PlatformSettings>('/settings', { method: 'PATCH', body: JSON.stringify(patch) });
    }
    Object.assign(mockStore.settings, patch);
    return simulateLatency(mockStore.settings);
  },
  async getAuditLogs(): Promise<AuditLogEntry[]> {
    if (!API_CONFIG.useMockApi) return apiRequest<AuditLogEntry[]>('/audit-logs');
    return simulateLatency(mockStore.auditLogs);
  },
};

export const mediaService = {
  async uploadImage(
    file: File,
    folder: 'hackathons' | 'achievements' | 'branding' | 'avatars' | 'companies' = 'hackathons'
  ): Promise<{ storagePath: string; publicUrl: string }> {
    const formData = new FormData();
    formData.append('folder', folder);
    formData.append('image', file);
    return apiRequest<{ storagePath: string; publicUrl: string }>('/media/upload', {
      method: 'POST',
      body: formData,
    });
  },
};
