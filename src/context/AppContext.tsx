import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { INITIAL_INCIDENTS } from '../data/mockIncidents';
import { formatLatitude, formatLongitude } from '../lib/browserPermissions';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { checkAiHealth } from '../services/geminiApi';
import {
  assignIncidentAsRanger,
  CreateIncidentInput,
  createIncidentRecord,
  fetchCommunityAlerts,
  fetchIncidents,
  fetchUserProfile,
  projectLatLngToSvg,
  publishCommunityAlertAsRanger,
  updateIncidentAsRanger,
  updateUserProfile,
  uploadEvidenceToIncident,
  verifyEvidenceAsRanger,
} from '../services/vanvaaniApi';
import {
  AiClassificationMetadata,
  AiPriorityLevel,
  AlertApprovalStatus,
  CommunityAlertRecord,
  DataMode,
  EvidenceVerificationStatus,
  GpsSource,
  Incident,
  IncidentCategory,
  IncidentStatus,
  IncidentUrgency,
  Language,
  RangerSettingsState,
  TranscriptLine,
  UserProfile,
  UserRole,
} from '../types/incident';

export type AuthModalTab = 'signin' | 'signup' | 'profile';

interface NewDemoIncidentPayload {
  village: Incident['village'];
  district?: string;
  locationDetail: string;
  category: IncidentCategory;
  speciesSuspected?: string;
  urgency: IncidentUrgency;
  descriptionEn: string;
  descriptionHi: string;
  callerName?: string;
  channel?: Incident['caller']['channel'];
  evidenceUrl?: string;
  evidenceAiObservation?: string;
  latitude?: number | null;
  longitude?: number | null;
  gpsSource?: GpsSource;
  aiClassification?: AiClassificationMetadata;
  transcript?: TranscriptLine[];
}

interface SignUpPayload {
  email: string;
  password: string;
  fullName: string;
  phone: string;
  preferredLanguage: Language;
}

interface AppContextValue {
  language: Language;
  setLanguage: (lang: Language) => void;
  dataMode: DataMode;
  setDataMode: (mode: DataMode) => void;
  isSupabaseConfigured: boolean;
  geminiConfigured: boolean;
  realtimeConnected: boolean;

  // Role: in live mode, strictly comes from profile.role; in demo mode, switchable
  role: UserRole;
  setDemoRole: (role: UserRole) => void;

  // Auth & Profile state (Live Supabase)
  session: Session | null;
  authUser: User | null;
  profile: UserProfile | null;
  accessToken: string | null;
  authLoading: boolean;
  authError: string | null;
  clearAuthError: () => void;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (payload: SignUpPayload) => Promise<{ needsEmailVerification: boolean }>;
  signOut: () => Promise<void>;
  saveProfile: (updates: {
    fullName: string;
    phone: string;
    preferredLanguage: Language;
  }) => Promise<void>;

  // Auth modal control
  authModalOpen: boolean;
  authModalTab: AuthModalTab;
  openAuthModal: (tab?: AuthModalTab) => void;
  closeAuthModal: () => void;

  // Active dataset (isolated by dataMode)
  incidents: Incident[];
  incidentsLoading: boolean;
  incidentsError: string | null;
  refreshIncidents: () => Promise<void>;

  // Community Safety Alerts (In-App Notifications)
  communityAlerts: CommunityAlertRecord[];
  refreshCommunityAlerts: () => Promise<void>;
  publishLiveAlert: (params: {
    incidentDbId: string;
    targetVillages: string[];
    radiusKm: number;
    severity: AiPriorityLevel;
    messageEn: string;
    messageHi: string;
    decision: AlertApprovalStatus;
    reviewNotes?: string;
  }) => Promise<void>;

  // Live backend mutations
  createLiveIncident: (input: Omit<CreateIncidentInput, 'reportedBy'>) => Promise<Incident>;
  uploadLiveEvidence: (params: {
    incidentDbId: string;
    file: File;
    aiObservationNote?: string;
    onProgress?: (pct: number) => void;
  }) => Promise<Incident['evidence'][number]>;
  updateLiveIncident: (params: {
    incidentDbId: string;
    previousStatus: IncidentStatus;
    newStatus: IncidentStatus;
    severityConfirmed?: IncidentUrgency | null;
    speciesSuspected?: string;
    notes: string;
    rejectionReason?: string;
    aiSummary?: string;
  }) => Promise<void>;
  verifyLiveEvidence: (params: {
    evidenceId: string;
    verificationStatus: EvidenceVerificationStatus;
    aiObservation?: string;
  }) => Promise<void>;
  assignLiveIncident: (params: {
    incidentDbId: string;
    assignedTo: string;
    currentStatus: IncidentStatus;
    assigneeName: string;
  }) => Promise<void>;

  // Isolated Demo Mode mutations
  addDemoIncident: (payload: NewDemoIncidentPayload) => Incident;
  updateDemoIncidentStatus: (
    id: string,
    status: IncidentStatus,
    options?: {
      notes?: string;
      rejectionReason?: string;
      aiSummary?: string;
      severityConfirmed?: IncidentUrgency;
      speciesSuspected?: string;
    }
  ) => void;
  updateDemoAlertDecision: (
    id: string,
    decision: AlertApprovalStatus,
    edits?: {
      messageEn?: string;
      messageHi?: string;
      targetVillages?: string[];
      radiusKm?: number;
      reviewNotes?: string;
    }
  ) => void;
  verifyDemoEvidence: (
    incidentId: string,
    evidenceId: string,
    status: EvidenceVerificationStatus
  ) => void;
  assignDemoIncident: (incidentId: string, officerName: string) => void;

  rangerSettings: RangerSettingsState;
  setRangerSettings: React.Dispatch<React.SetStateAction<RangerSettingsState>>;
}

const VILLAGE_SVG_FALLBACK: Record<string, { x: number; y: number }> = {
  Gogunda: { x: 188, y: 122 },
  Jhadol: { x: 342, y: 266 },
  Sayra: { x: 118, y: 175 },
  Bagrunda: { x: 256, y: 158 },
  Phalasiya: { x: 432, y: 294 },
  Kotra: { x: 162, y: 312 },
};

const DEMO_SEED_INCIDENTS: Incident[] = INITIAL_INCIDENTS.map((inc) => ({
  ...inc,
  isDemo: true,
  gpsSource: 'village_reference',
  evidence: inc.evidence.map((ev) => ({
    ...ev,
    verificationStatus: 'Pending Verification' as EvidenceVerificationStatus,
  })),
  suggestedAlert: {
    ...inc.suggestedAlert,
    deliveryChannel: 'In-App Advisory Feed (Demo)',
    deliveryStatus:
      inc.suggestedAlert.status === 'Approved'
        ? 'Delivered (In-App)'
        : inc.suggestedAlert.status === 'Rejected'
          ? 'Withheld (Rejected)'
          : 'Pending Ranger Approval',
  },
}));

const AppContext = createContext<AppContextValue | undefined>(undefined);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [language, setLanguage] = useState<Language>('en');
  const [dataMode, setDataMode] = useState<DataMode>(isSupabaseConfigured ? 'live' : 'demo');
  const [demoRole, setDemoRole] = useState<UserRole>('citizen');
  const [geminiConfigured, setGeminiConfigured] = useState<boolean>(false);
  const [realtimeConnected, setRealtimeConnected] = useState<boolean>(false);

  // Auth & Profile
  const [session, setSession] = useState<Session | null>(null);
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [authLoading, setAuthLoading] = useState<boolean>(isSupabaseConfigured);
  const [authError, setAuthError] = useState<string | null>(null);

  const [authModalOpen, setAuthModalOpen] = useState<boolean>(false);
  const [authModalTab, setAuthModalTab] = useState<AuthModalTab>('signin');

  // Separate datasets: liveIncidents never includes demo data
  const [liveIncidents, setLiveIncidents] = useState<Incident[]>([]);
  const [liveAlerts, setLiveAlerts] = useState<CommunityAlertRecord[]>([]);
  const [incidentsLoading, setIncidentsLoading] = useState<boolean>(false);
  const [incidentsError, setIncidentsError] = useState<string | null>(null);

  const [demoIncidents, setDemoIncidents] = useState<Incident[]>(DEMO_SEED_INCIDENTS);

  const [rangerSettings, setRangerSettings] = useState<RangerSettingsState>({
    autoDraftVillageAlert: true,
    highUrgencyThresholdMinutes: 15,
    defaultAdvisoryRadiusKm: 3,
    bilingualBroadcastEnabled: true,
    shiftRangeOfficer: 'RFO Devendra Singh Rathore',
  });

  useEffect(() => {
    void checkAiHealth().then((status) => setGeminiConfigured(status.geminiConfigured));
  }, []);

  const openAuthModal = useCallback((tab: AuthModalTab = 'signin') => {
    setAuthError(null);
    setAuthModalTab(tab);
    setAuthModalOpen(true);
  }, []);

  const closeAuthModal = useCallback(() => {
    setAuthModalOpen(false);
  }, []);

  const clearAuthError = useCallback(() => {
    setAuthError(null);
  }, []);

  const refreshCommunityAlerts = useCallback(async () => {
    if (!supabase) return;
    try {
      const alerts = await fetchCommunityAlerts();
      setLiveAlerts(alerts);
    } catch {
      // Non-fatal if migration 006 has not been executed yet
    }
  }, []);

  const loadProfileAndIncidents = useCallback(
    async (user: User | null) => {
      if (!user) {
        setProfile(null);
        setLiveIncidents([]);
        setIncidentsError(null);
        setAuthLoading(false);
        await refreshCommunityAlerts();
        return;
      }

      try {
        const userProfile = await fetchUserProfile(user.id);
        setProfile(userProfile);
        if (userProfile?.preferred_language) {
          setLanguage(userProfile.preferred_language);
        }
        setAuthLoading(false);

        if (userProfile) {
          setIncidentsLoading(true);
          setIncidentsError(null);
          const [rows, alerts] = await Promise.all([
            fetchIncidents(userProfile.role, user.id),
            fetchCommunityAlerts().catch(() => [] as CommunityAlertRecord[]),
          ]);
          setLiveIncidents(rows);
          setLiveAlerts(alerts);
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to load account records.';
        setIncidentsError(msg);
        setAuthLoading(false);
      } finally {
        setIncidentsLoading(false);
      }
    },
    [refreshCommunityAlerts]
  );

  // Initialize Supabase Auth listener
  useEffect(() => {
    if (!supabase) {
      setAuthLoading(false);
      return;
    }

    let mounted = true;

    supabase.auth.getSession().then(({ data, error }) => {
      if (!mounted) return;
      if (error) {
        setAuthError(error.message);
        setAuthLoading(false);
        return;
      }
      setSession(data.session);
      setAuthUser(data.session?.user ?? null);
      void loadProfileAndIncidents(data.session?.user ?? null);
    });

    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!mounted) return;
      setSession(nextSession);
      setAuthUser(nextSession?.user ?? null);
      void loadProfileAndIncidents(nextSession?.user ?? null);
    });

    return () => {
      mounted = false;
      listener.subscription.unsubscribe();
    };
  }, [loadProfileAndIncidents]);

  const refreshIncidents = useCallback(async () => {
    if (dataMode !== 'live') return;
    await refreshCommunityAlerts();
    if (!supabase || !authUser || !profile) {
      setLiveIncidents([]);
      return;
    }
    setIncidentsLoading(true);
    setIncidentsError(null);
    try {
      const rows = await fetchIncidents(profile.role, authUser.id);
      setLiveIncidents(rows);
    } catch (err) {
      setIncidentsError(err instanceof Error ? err.message : 'Failed to refresh incidents.');
    } finally {
      setIncidentsLoading(false);
    }
  }, [dataMode, authUser, profile, refreshCommunityAlerts]);

  // Supabase Realtime subscription for Live Mode
  useEffect(() => {
    if (dataMode !== 'live' || !supabase || !authUser || !profile) {
      setRealtimeConnected(false);
      return;
    }

    const channel = supabase
      .channel(`vanvaani-live-${profile.id}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'incidents' },
        () => {
          void refreshIncidents();
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'incident_updates' },
        () => {
          void refreshIncidents();
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'community_alerts' },
        () => {
          void refreshCommunityAlerts();
        }
      )
      .subscribe((status) => {
        setRealtimeConnected(status === 'SUBSCRIBED');
      });

    return () => {
      setRealtimeConnected(false);
      void supabase?.removeChannel(channel);
    };
  }, [dataMode, authUser, profile, refreshIncidents, refreshCommunityAlerts]);

  const signIn = async (email: string, password: string) => {
    if (!supabase) {
      throw new Error('Supabase credentials are not configured.');
    }
    setAuthError(null);
    const { data, error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    if (error) {
      setAuthError(error.message);
      throw error;
    }
    if (data.user) {
      await loadProfileAndIncidents(data.user);
    }
  };

  const signUp = async (payload: SignUpPayload): Promise<{ needsEmailVerification: boolean }> => {
    if (!supabase) {
      throw new Error('Supabase credentials are not configured.');
    }
    setAuthError(null);
    const { data, error } = await supabase.auth.signUp({
      email: payload.email.trim(),
      password: payload.password,
      options: {
        data: {
          full_name: payload.fullName.trim(),
          phone: payload.phone.trim() || null,
          preferred_language: payload.preferredLanguage,
        },
      },
    });
    if (error) {
      setAuthError(error.message);
      throw error;
    }

    const needsEmailVerification = !data.session;
    if (data.user && data.session) {
      await loadProfileAndIncidents(data.user);
    }
    return { needsEmailVerification };
  };

  const signOut = async () => {
    if (!supabase) return;
    setAuthError(null);
    const { error } = await supabase.auth.signOut();
    if (error) {
      setAuthError(error.message);
      throw error;
    }
    setProfile(null);
    setLiveIncidents([]);
  };

  const saveProfile = async (updates: {
    fullName: string;
    phone: string;
    preferredLanguage: Language;
  }) => {
    if (!authUser) throw new Error('You must be signed in to update your profile.');
    const updated = await updateUserProfile(authUser.id, {
      full_name: updates.fullName,
      phone: updates.phone || null,
      preferred_language: updates.preferredLanguage,
    });
    setProfile(updated);
    setLanguage(updated.preferred_language);
  };

  // Live backend mutations (only succeed on real Supabase confirmation)
  const createLiveIncident = async (
    input: Omit<CreateIncidentInput, 'reportedBy'>
  ): Promise<Incident> => {
    if (!authUser) {
      throw new Error('Please sign in first to submit a report to the live database.');
    }
    const created = await createIncidentRecord({
      ...input,
      reportedBy: authUser.id,
    });
    await refreshIncidents();
    return created;
  };

  const uploadLiveEvidence = async (params: {
    incidentDbId: string;
    file: File;
    aiObservationNote?: string;
    onProgress?: (pct: number) => void;
  }) => {
    if (!authUser) {
      throw new Error('Please sign in to upload field evidence.');
    }
    const uploaded = await uploadEvidenceToIncident({
      ...params,
      userId: authUser.id,
    });
    await refreshIncidents();
    return uploaded;
  };

  const updateLiveIncident = async (params: {
    incidentDbId: string;
    previousStatus: IncidentStatus;
    newStatus: IncidentStatus;
    severityConfirmed?: IncidentUrgency | null;
    speciesSuspected?: string;
    notes: string;
    rejectionReason?: string;
    aiSummary?: string;
  }) => {
    if (!authUser || profile?.role !== 'ranger') {
      throw new Error('Only authenticated Forest Rangers can update official incident statuses.');
    }
    await updateIncidentAsRanger({
      ...params,
      rangerId: authUser.id,
    });
    await refreshIncidents();
  };

  const verifyLiveEvidence = async (params: {
    evidenceId: string;
    verificationStatus: EvidenceVerificationStatus;
    aiObservation?: string;
  }) => {
    if (!authUser || profile?.role !== 'ranger') {
      throw new Error('Only authenticated Forest Rangers can verify field evidence.');
    }
    await verifyEvidenceAsRanger(params);
    await refreshIncidents();
  };

  const assignLiveIncident = async (params: {
    incidentDbId: string;
    assignedTo: string;
    currentStatus: IncidentStatus;
    assigneeName: string;
  }) => {
    if (!authUser || profile?.role !== 'ranger') {
      throw new Error('Only authenticated Forest Rangers can assign incidents.');
    }
    await assignIncidentAsRanger({
      ...params,
      assignedBy: authUser.id,
    });
    await refreshIncidents();
  };

  const publishLiveAlert = async (params: {
    incidentDbId: string;
    targetVillages: string[];
    radiusKm: number;
    severity: AiPriorityLevel;
    messageEn: string;
    messageHi: string;
    decision: AlertApprovalStatus;
    reviewNotes?: string;
  }) => {
    if (!authUser || profile?.role !== 'ranger') {
      throw new Error('Only authenticated Forest Rangers can manage community safety alerts.');
    }
    await publishCommunityAlertAsRanger(params);
    await refreshIncidents();
  };

  // Isolated Demo Mode mutations
  const addDemoIncident = (payload: NewDemoIncidentPayload): Incident => {
    const nextNum = 419 + demoIncidents.length;
    const id = `VV-DEMO-0${nextNum}`;
    const nowTime = 'Just now (Demo)';
    const fallbackCoords = VILLAGE_SVG_FALLBACK[payload.village] ?? { x: 300, y: 200 };
    const hasCoords = payload.latitude != null && payload.longitude != null;
    const projected = hasCoords
      ? projectLatLngToSvg(payload.latitude!, payload.longitude!)
      : {
          x: fallbackCoords.x + ((demoIncidents.length % 3) - 1) * 14,
          y: fallbackCoords.y + ((demoIncidents.length % 2) === 0 ? 10 : -10),
        };

    const newIncident: Incident = {
      id,
      isDemo: true,
      reportedAt: 'Demo Session · Just now',
      dateISO: new Date().toISOString().slice(0, 10),
      dateBucket: 'today',
      village: payload.village,
      district: payload.district?.trim() || undefined,
      locationDetail: payload.locationDetail || `${payload.village} Village Perimeter`,
      gpsSource: payload.gpsSource || (hasCoords ? 'device_gps' : 'unavailable'),
      rawCoordinates: hasCoords ? { lat: payload.latitude!, lng: payload.longitude! } : null,
      coordinates: {
        x: projected.x,
        y: projected.y,
        lat: hasCoords ? formatLatitude(payload.latitude!, 5) : 'GPS Unavailable',
        lng: hasCoords ? formatLongitude(payload.longitude!, 5) : `${payload.village} Area`,
      },
      category: payload.category,
      speciesSuspected: payload.speciesSuspected,
      urgency: payload.urgency,
      status: 'Pending Verification',
      descriptionEn: payload.descriptionEn,
      descriptionHi: payload.descriptionHi,
      caller: {
        name: payload.callerName?.trim() || 'Demo Citizen Reporter',
        phoneMasked: '+91 98XXX XX001',
        preferredLanguage:
          language === 'hi' ? 'Hindi' : language === 'mwr' ? 'Mewari (Pending)' : 'English / Hindi',
        channel: payload.channel || 'Web Voice Prototype',
      },
      responseTimeMinutes: 12,
      aiObservationNote:
        payload.evidenceAiObservation ||
        payload.aiClassification?.rationale ||
        'Submitted in Demo Mode. Pending Ranger inspection.',
      aiClassification: payload.aiClassification,
      transcript: payload.transcript || [],
      evidence: payload.evidenceUrl
        ? [
            {
              id: `ev-${id}`,
              url: payload.evidenceUrl,
              aiObservation: payload.evidenceAiObservation,
              captionEn: payload.evidenceAiObservation || 'Uploaded field evidence preview (Demo session).',
              captionHi: payload.evidenceAiObservation || 'अपलोड की गई फ़ील्ड फ़ोटो (डेमो सत्र)।',
              capturedAt: nowTime,
              source: 'Citizen Web Upload (Demo)',
              verificationStatus: 'Pending Verification',
            },
          ]
        : [],
      timeline: [
        {
          id: `tl-${id}-1`,
          time: 'Demo Now',
          titleEn: 'Demo Report Created',
          titleHi: 'डेमो रिपोर्ट दर्ज हुई',
          detailEn: `Submitted from ${payload.village} via ${payload.channel || 'Web Prototype'} (Demo Mode).`,
          detailHi: `${payload.village} से डेमो मोड में दर्ज।`,
          actor: payload.callerName?.trim() || 'Citizen Demo',
        },
      ],
      suggestedAlert: {
        targetVillages: [payload.village],
        radiusKm: rangerSettings.defaultAdvisoryRadiusKm,
        severity: payload.urgency === 'Urgent' ? 'Critical' : payload.urgency === 'High' ? 'High' : 'Medium',
        messageEn: `Draft Advisory (Demo): ${payload.category} reported near ${payload.village} (${payload.locationDetail}). Keep livestock secure and remain indoors after dusk.`,
        messageHi: `ड्राफ्ट सूचना (डेमो): ${payload.village} (${payload.locationDetail}) के पास ${payload.category} की सूचना मिली है। मवेशियों को अंदर रखें और शाम के बाद घर में रहें।`,
        status: 'Suggested',
        deliveryChannel: 'In-App Advisory Feed (Demo)',
        deliveryStatus: 'Pending Ranger Approval',
      },
    };

    setDemoIncidents((prev) => [newIncident, ...prev]);
    return newIncident;
  };

  const updateDemoIncidentStatus = (
    id: string,
    status: IncidentStatus,
    options?: {
      notes?: string;
      rejectionReason?: string;
      aiSummary?: string;
      severityConfirmed?: IncidentUrgency;
      speciesSuspected?: string;
    }
  ) => {
    setDemoIncidents((prev) =>
      prev.map((inc) => {
        if (inc.id !== id) return inc;
        const noteDetail =
          options?.notes?.trim() ||
          (status === 'Rejected' && options?.rejectionReason
            ? `Rejected: ${options.rejectionReason}`
            : `Updated by ${rangerSettings.shiftRangeOfficer} in Demo Mode.`);
        return {
          ...inc,
          status,
          urgency: options?.severityConfirmed || inc.urgency,
          severityConfirmed: options?.severityConfirmed ?? inc.severityConfirmed,
          speciesSuspected:
            options?.speciesSuspected !== undefined ? options.speciesSuspected : inc.speciesSuspected,
          rejectionReason:
            status === 'Rejected' ? options?.rejectionReason || inc.rejectionReason : inc.rejectionReason,
          aiSummary: options?.aiSummary !== undefined ? options.aiSummary : inc.aiSummary,
          timeline: [
            ...inc.timeline,
            {
              id: `tl-${Date.now()}`,
              time: 'Updated Now (Demo)',
              titleEn: `Status changed to ${status}`,
              titleHi: `स्थिति अपडेट: ${status}`,
              detailEn: noteDetail,
              detailHi: noteDetail,
              actor: rangerSettings.shiftRangeOfficer,
            },
          ],
        };
      })
    );
  };

  const updateDemoAlertDecision = (
    id: string,
    decision: AlertApprovalStatus,
    edits?: {
      messageEn?: string;
      messageHi?: string;
      targetVillages?: string[];
      radiusKm?: number;
      reviewNotes?: string;
    }
  ) => {
    const deliveryStatus: CommunityAlertRecord['deliveryStatus'] =
      decision === 'Approved'
        ? 'Delivered (In-App)'
        : decision === 'Rejected'
          ? 'Withheld (Rejected)'
          : 'Pending Ranger Approval';

    setDemoIncidents((prev) =>
      prev.map((inc) => {
        if (inc.id !== id) return inc;
        return {
          ...inc,
          suggestedAlert: {
            ...inc.suggestedAlert,
            messageEn: edits?.messageEn?.trim() || inc.suggestedAlert.messageEn,
            messageHi: edits?.messageHi?.trim() || inc.suggestedAlert.messageHi,
            targetVillages: edits?.targetVillages?.length
              ? edits.targetVillages
              : inc.suggestedAlert.targetVillages,
            radiusKm: edits?.radiusKm || inc.suggestedAlert.radiusKm,
            status: decision,
            deliveryChannel: 'In-App Advisory Feed (Demo)',
            deliveryStatus,
            reviewedBy: rangerSettings.shiftRangeOfficer,
            reviewedAt: 'Just now (Demo)',
            deliveredAt: decision === 'Approved' ? 'Just now (Demo)' : undefined,
            reviewNotes: edits?.reviewNotes,
          },
          timeline: [
            ...inc.timeline,
            {
              id: `tl-alert-${Date.now()}`,
              time: 'Updated Now (Demo)',
              titleEn: `Community Advisory ${decision} (${deliveryStatus})`,
              titleHi: `ग्राम चेतावनी: ${decision === 'Approved' ? 'स्वीकृत व इन-ऐप प्रसारित' : 'अस्वीकृत'}`,
              detailEn: `Advisory marked ${decision.toLowerCase()} for ${
                (edits?.targetVillages || inc.suggestedAlert.targetVillages).join(', ')
              } (${deliveryStatus}).`,
              detailHi: `चेतावनी स्थिति: ${deliveryStatus}।`,
              actor: rangerSettings.shiftRangeOfficer,
            },
          ],
        };
      })
    );
  };

  const verifyDemoEvidence = (
    incidentId: string,
    evidenceId: string,
    status: EvidenceVerificationStatus
  ) => {
    setDemoIncidents((prev) =>
      prev.map((inc) => {
        if (inc.id !== incidentId) return inc;
        return {
          ...inc,
          evidence: inc.evidence.map((ev) =>
            ev.id === evidenceId
              ? { ...ev, verificationStatus: status, source: `Demo Asset (${status})` }
              : ev
          ),
          timeline: [
            ...inc.timeline,
            {
              id: `tl-ev-${Date.now()}`,
              time: 'Updated Now (Demo)',
              titleEn: `Evidence marked ${status}`,
              titleHi: `साक्ष्य स्थिति: ${status}`,
              detailEn: `Evidence verification updated to ${status} in Demo Mode.`,
              detailHi: `डेमो मोड में साक्ष्य सत्यापन ${status} किया गया।`,
              actor: rangerSettings.shiftRangeOfficer,
            },
          ],
        };
      })
    );
  };

  const assignDemoIncident = (incidentId: string, officerName: string) => {
    setDemoIncidents((prev) =>
      prev.map((inc) => {
        if (inc.id !== incidentId) return inc;
        return {
          ...inc,
          assignedTo: {
            id: 'demo-ranger',
            name: officerName,
            assignedAt: 'Just now (Demo)',
          },
          timeline: [
            ...inc.timeline,
            {
              id: `tl-assign-${Date.now()}`,
              time: 'Updated Now (Demo)',
              titleEn: `Assigned to ${officerName}`,
              titleHi: `अधिकारी को सौंपा गया: ${officerName}`,
              detailEn: `Incident assigned to ${officerName} in Demo Mode.`,
              detailHi: `डेमो मोड में ${officerName} को मामला सौंपा गया।`,
              actor: rangerSettings.shiftRangeOfficer,
            },
          ],
        };
      })
    );
  };

  const demoAlerts = useMemo<CommunityAlertRecord[]>(() => {
    return demoIncidents
      .filter((inc) => inc.suggestedAlert.status === 'Approved')
      .map((inc) => ({
        id: `demo-alert-${inc.id}`,
        incidentId: inc.id,
        incidentNumber: inc.id,
        targetVillages: inc.suggestedAlert.targetVillages,
        radiusKm: inc.suggestedAlert.radiusKm,
        severity: inc.suggestedAlert.severity || (inc.urgency === 'Urgent' ? 'Critical' : 'High'),
        messageEn: inc.suggestedAlert.messageEn,
        messageHi: inc.suggestedAlert.messageHi,
        status: inc.suggestedAlert.status,
        deliveryChannel: inc.suggestedAlert.deliveryChannel || 'In-App Advisory Feed (Demo)',
        deliveryStatus: inc.suggestedAlert.deliveryStatus || 'Delivered (In-App)',
        reviewedBy: inc.suggestedAlert.reviewedBy,
        reviewedAt: inc.suggestedAlert.reviewedAt,
        deliveredAt: inc.suggestedAlert.deliveredAt || inc.suggestedAlert.reviewedAt,
        createdAt: inc.reportedAt,
        isDemo: true,
      }));
  }, [demoIncidents]);

  const effectiveRole: UserRole =
    dataMode === 'demo' ? demoRole : profile?.role || 'citizen';

  const activeIncidents = dataMode === 'demo' ? demoIncidents : liveIncidents;
  const activeAlerts = dataMode === 'demo' ? demoAlerts : liveAlerts;

  return (
    <AppContext.Provider
      value={{
        language,
        setLanguage,
        dataMode,
        setDataMode,
        isSupabaseConfigured,
        geminiConfigured,
        realtimeConnected,
        role: effectiveRole,
        setDemoRole: setDemoRole,
        session,
        authUser,
        profile,
        accessToken: session?.access_token ?? null,
        authLoading,
        authError,
        clearAuthError,
        signIn,
        signUp,
        signOut,
        saveProfile,
        authModalOpen,
        authModalTab,
        openAuthModal,
        closeAuthModal,
        incidents: activeIncidents,
        incidentsLoading: dataMode === 'live' ? incidentsLoading : false,
        incidentsError: dataMode === 'live' ? incidentsError : null,
        refreshIncidents,
        communityAlerts: activeAlerts,
        refreshCommunityAlerts,
        publishLiveAlert,
        createLiveIncident,
        uploadLiveEvidence,
        updateLiveIncident,
        verifyLiveEvidence,
        assignLiveIncident,
        addDemoIncident,
        updateDemoIncidentStatus,
        updateDemoAlertDecision,
        verifyDemoEvidence,
        assignDemoIncident,
        rangerSettings,
        setRangerSettings,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) {
    throw new Error('useApp must be used inside AppProvider');
  }
  return ctx;
}
