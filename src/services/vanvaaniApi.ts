import { formatLatitude, formatLongitude } from '../lib/browserPermissions';
import { supabase } from '../lib/supabase';
import {
  AiClassificationMetadata,
  AiPriorityLevel,
  AlertApprovalStatus,
  AlertDeliveryStatus,
  CommunityAlertRecord,
  EvidenceVerificationStatus,
  GpsSource,
  Incident,
  IncidentCategory,
  IncidentStatus,
  IncidentUrgency,
  Language,
  TranscriptLine,
  UserProfile,
} from '../types/incident';

export const EVIDENCE_BUCKET = 'incident-evidence';
export const MAX_EVIDENCE_BYTES = 5 * 1024 * 1024; // 5 MB
export const ALLOWED_EVIDENCE_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

const VILLAGE_SVG_COORDS: Record<string, { x: number; y: number }> = {
  Gogunda: { x: 188, y: 122 },
  Jhadol: { x: 342, y: 266 },
  Sayra: { x: 118, y: 175 },
  Bagrunda: { x: 256, y: 158 },
  Phalasiya: { x: 432, y: 294 },
  Kotra: { x: 162, y: 312 },
};

// Geographic projection bounds for Udaipur West (Kotra -> Phalasiya, Phalasiya -> Gogunda)
export function projectLatLngToSvg(lat: number, lng: number): { x: number; y: number } {
  const minLat = 24.24;
  const maxLat = 24.88;
  const minLng = 73.12;
  const maxLng = 73.72;

  const normX = (lng - minLng) / (maxLng - minLng);
  const normY = 1 - (lat - minLat) / (maxLat - minLat);

  const clampedX = Math.max(36, Math.min(564, Math.round(36 + normX * 528)));
  const clampedY = Math.max(36, Math.min(344, Math.round(36 + normY * 308)));
  return { x: clampedX, y: clampedY };
}

function requireClient() {
  if (!supabase) {
    throw new Error(
      'Supabase is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in your environment.'
    );
  }
  return supabase;
}

export async function fetchUserProfile(userId: string): Promise<UserProfile | null> {
  const client = requireClient();
  const { data, error } = await client
    .from('profiles')
    .select('id, full_name, phone, role, preferred_language, created_at')
    .eq('id', userId)
    .maybeSingle();

  if (error) {
    throw new Error(`Could not load user profile: ${error.message}`);
  }
  return data as UserProfile | null;
}

export async function updateUserProfile(
  userId: string,
  updates: { full_name: string; phone: string | null; preferred_language: Language }
): Promise<UserProfile> {
  const client = requireClient();
  const { data, error } = await client
    .from('profiles')
    .update({
      full_name: updates.full_name.trim(),
      phone: updates.phone?.trim() || null,
      preferred_language: updates.preferred_language,
    })
    .eq('id', userId)
    .select('id, full_name, phone, role, preferred_language, created_at')
    .single();

  if (error || !data) {
    throw new Error(error?.message || 'Unable to update profile.');
  }
  return data as UserProfile;
}

interface DbAlertRow {
  id: string;
  incident_id: string | null;
  target_villages: string[];
  radius_km: number;
  severity: AiPriorityLevel;
  message_en: string;
  message_hi: string;
  status: AlertApprovalStatus;
  delivery_channel: string;
  delivery_status: AlertDeliveryStatus;
  review_notes: string | null;
  reviewed_at: string | null;
  delivered_at: string | null;
  created_at: string;
  reviewer?: { full_name: string } | null;
  incident?: { incident_number: string } | null;
}

interface DbIncidentRow {
  id: string;
  incident_number: string;
  reported_by: string;
  incident_type: IncidentCategory;
  species_suspected: string | null;
  description: string;
  severity_suggested: IncidentUrgency;
  severity_confirmed: IncidentUrgency | null;
  status: IncidentStatus;
  village: Incident['village'];
  district: string;
  location_detail: string | null;
  latitude: number | null;
  longitude: number | null;
  gps_source?: GpsSource | null;
  ai_classification?: AiClassificationMetadata | null;
  voice_transcript?: TranscriptLine[] | null;
  rejection_reason?: string | null;
  ai_summary?: string | null;
  occurred_at: string;
  created_at: string;
  updated_at: string;
  reporter?: { full_name: string; phone: string | null; preferred_language: string } | null;
  evidence?: Array<{
    id: string;
    incident_id: string;
    uploaded_by: string;
    file_path: string;
    file_type: string;
    ai_observation: string | null;
    verification_status: EvidenceVerificationStatus;
    created_at: string;
  }>;
  incident_updates?: Array<{
    id: string;
    incident_id: string;
    updated_by: string;
    previous_status: string | null;
    new_status: string;
    notes: string;
    created_at: string;
    author?: { full_name: string } | null;
  }>;
  incident_assignments?: Array<{
    id: string;
    incident_id: string;
    assigned_to: string;
    assigned_by: string;
    assigned_at: string;
    assignee?: { full_name: string } | null;
  }>;
  community_alerts?: DbAlertRow[];
}

async function resolveSignedEvidenceUrls(
  evidenceRows: DbIncidentRow['evidence'] = []
): Promise<Incident['evidence']> {
  const client = requireClient();
  if (!evidenceRows.length) return [];

  const resolved = await Promise.all(
    evidenceRows.map(async (ev) => {
      const { data: signedData } = await client.storage
        .from(EVIDENCE_BUCKET)
        .createSignedUrl(ev.file_path, 3600);

      return {
        id: ev.id,
        url: signedData?.signedUrl || '',
        filePath: ev.file_path,
        fileType: ev.file_type,
        verificationStatus: ev.verification_status,
        aiObservation: ev.ai_observation || undefined,
        captionEn: ev.ai_observation || `Uploaded file (${ev.file_path.split('/').pop() || 'image'})`,
        captionHi: ev.ai_observation || `अपलोड की गई फ़ोटो (${ev.file_path.split('/').pop() || 'फ़ाइल'})`,
        capturedAt: new Date(ev.created_at).toLocaleString('en-IN', {
          dateStyle: 'medium',
          timeStyle: 'short',
        }),
        source: `Supabase Storage (${ev.verification_status})`,
      };
    })
  );

  return resolved;
}

function getDateBucket(iso: string): 'today' | 'week' | 'month' {
  const diffDays = (Date.now() - new Date(iso).getTime()) / (1000 * 60 * 60 * 24);
  if (diffDays <= 1) return 'today';
  if (diffDays <= 7) return 'week';
  return 'month';
}

async function mapDbIncidentToUi(row: DbIncidentRow): Promise<Incident> {
  const villageFallback = VILLAGE_SVG_COORDS[row.village] ?? { x: 300, y: 200 };
  const hasRealCoords = row.latitude !== null && row.longitude !== null;
  const mapCoords = hasRealCoords
    ? projectLatLngToSvg(row.latitude!, row.longitude!)
    : { x: villageFallback.x, y: villageFallback.y };

  const resolvedEvidence = await resolveSignedEvidenceUrls(row.evidence || []);

  const sortedUpdates = [...(row.incident_updates || [])].sort(
    (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
  );

  const sortedAssignments = [...(row.incident_assignments || [])].sort(
    (a, b) => new Date(b.assigned_at).getTime() - new Date(a.assigned_at).getTime()
  );
  const latestAssignment = sortedAssignments[0];

  const sortedAlerts = [...(row.community_alerts || [])].sort(
    (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
  );
  const latestAlert = sortedAlerts[0];

  const createdMs = new Date(row.created_at).getTime();
  const firstResponseMs = sortedUpdates.find((u) => u.previous_status !== null)?.created_at
    ? new Date(sortedUpdates.find((u) => u.previous_status !== null)!.created_at).getTime()
    : null;
  const responseMinutes =
    firstResponseMs && firstResponseMs > createdMs
      ? Math.max(1, Math.round((firstResponseMs - createdMs) / 60000))
      : 0;

  const transcript = Array.isArray(row.voice_transcript) ? row.voice_transcript : [];

  return {
    id: row.incident_number,
    dbId: row.id,
    isDemo: false,
    reportedBy: row.reported_by,
    reportedAt: new Date(row.created_at).toLocaleString('en-IN', {
      dateStyle: 'medium',
      timeStyle: 'short',
    }),
    dateISO: row.created_at.slice(0, 10),
    dateBucket: getDateBucket(row.created_at),
    village: row.village,
    district: row.district || 'Udaipur',
    locationDetail: row.location_detail || `${row.village}, ${row.district || 'Udaipur'}`,
    gpsSource: row.gps_source || (hasRealCoords ? 'manual_coordinates' : 'unavailable'),
    rawCoordinates: hasRealCoords ? { lat: row.latitude!, lng: row.longitude! } : null,
    coordinates: {
      x: mapCoords.x,
      y: mapCoords.y,
      lat: hasRealCoords ? formatLatitude(row.latitude!, 5) : 'GPS Unavailable',
      lng: hasRealCoords ? formatLongitude(row.longitude!, 5) : `${row.village} Area`,
    },
    category: row.incident_type,
    speciesSuspected: row.species_suspected || undefined,
    urgency: row.severity_confirmed || row.severity_suggested,
    severitySuggested: row.severity_suggested,
    severityConfirmed: row.severity_confirmed,
    status: row.status,
    rejectionReason: row.rejection_reason || undefined,
    descriptionEn: row.description,
    descriptionHi: row.description,
    caller: {
      name: row.reporter?.full_name || 'Registered Citizen',
      phoneMasked: row.reporter?.phone || 'Not provided',
      preferredLanguage: row.reporter?.preferred_language || 'en',
      channel: transcript.length > 0 ? 'Gemini AI Voice Intake' : 'Authenticated Web Portal',
    },
    responseTimeMinutes: responseMinutes,
    aiObservationNote:
      resolvedEvidence.find((e) => e.aiObservation)?.aiObservation ||
      row.ai_classification?.rationale ||
      'No automated wildlife observation attached. Field verification by authorized Range Officer required.',
    aiSummary: row.ai_summary || undefined,
    aiClassification: row.ai_classification || undefined,
    transcript,
    evidence: resolvedEvidence,
    timeline: sortedUpdates.map((u) => ({
      id: u.id,
      time: new Date(u.created_at).toLocaleString('en-IN', {
        dateStyle: 'short',
        timeStyle: 'short',
      }),
      titleEn: u.previous_status
        ? `Status: ${u.previous_status} → ${u.new_status}`
        : `Report Created (${u.new_status})`,
      titleHi: u.previous_status
        ? `स्थिति: ${u.previous_status} → ${u.new_status}`
        : `रिपोर्ट दर्ज (${u.new_status})`,
      detailEn: u.notes,
      detailHi: u.notes,
      actor: u.author?.full_name || 'Department User',
    })),
    assignedTo: latestAssignment
      ? {
          id: latestAssignment.assigned_to,
          name: latestAssignment.assignee?.full_name || 'Assigned Ranger',
          assignedAt: new Date(latestAssignment.assigned_at).toLocaleString('en-IN', {
            dateStyle: 'medium',
            timeStyle: 'short',
          }),
        }
      : undefined,
    suggestedAlert: latestAlert
      ? {
          alertId: latestAlert.id,
          targetVillages: latestAlert.target_villages || [row.village],
          radiusKm: Number(latestAlert.radius_km || 3),
          severity: latestAlert.severity,
          messageEn: latestAlert.message_en,
          messageHi: latestAlert.message_hi,
          status: latestAlert.status,
          deliveryChannel: latestAlert.delivery_channel,
          deliveryStatus: latestAlert.delivery_status,
          reviewedBy: latestAlert.reviewer?.full_name || undefined,
          reviewedAt: latestAlert.reviewed_at
            ? new Date(latestAlert.reviewed_at).toLocaleString('en-IN', {
                dateStyle: 'medium',
                timeStyle: 'short',
              })
            : undefined,
          deliveredAt: latestAlert.delivered_at
            ? new Date(latestAlert.delivered_at).toLocaleString('en-IN', {
                dateStyle: 'medium',
                timeStyle: 'short',
              })
            : undefined,
          reviewNotes: latestAlert.review_notes || undefined,
        }
      : {
          targetVillages: [row.village],
          radiusKm: 3,
          severity:
            row.severity_suggested === 'Urgent'
              ? 'Critical'
              : row.severity_suggested === 'High'
                ? 'High'
                : 'Medium',
          messageEn: `Draft advisory (not yet approved): ${row.incident_type} reported in ${row.village}. Keep livestock indoors and stay inside after dusk until ranger inspection.`,
          messageHi: `ड्राफ्ट सूचना (स्वीकृति लंबित): ${row.village} में ${row.incident_type} दर्ज हुई है। रेंजर जांच तक मवेशियों को अंदर रखें और अंधेरे में बाहर न निकलें।`,
          status: 'Suggested',
          deliveryChannel: 'In-App Advisory Feed',
          deliveryStatus: 'Pending Ranger Approval',
        },
  };
}

const INCIDENT_SELECT_QUERY_V1 = `
  id,
  incident_number,
  reported_by,
  incident_type,
  species_suspected,
  description,
  severity_suggested,
  severity_confirmed,
  status,
  village,
  district,
  location_detail,
  latitude,
  longitude,
  occurred_at,
  created_at,
  updated_at,
  reporter:profiles!incidents_reported_by_fkey(full_name, phone, preferred_language),
  evidence(id, incident_id, uploaded_by, file_path, file_type, ai_observation, verification_status, created_at),
  incident_updates(id, incident_id, updated_by, previous_status, new_status, notes, created_at, author:profiles!incident_updates_updated_by_fkey(full_name)),
  incident_assignments(id, incident_id, assigned_to, assigned_by, assigned_at, assignee:profiles!incident_assignments_assigned_to_fkey(full_name))
`;

const INCIDENT_SELECT_QUERY_V2 = `
  id,
  incident_number,
  reported_by,
  incident_type,
  species_suspected,
  description,
  severity_suggested,
  severity_confirmed,
  status,
  village,
  district,
  location_detail,
  latitude,
  longitude,
  gps_source,
  ai_classification,
  voice_transcript,
  rejection_reason,
  ai_summary,
  occurred_at,
  created_at,
  updated_at,
  reporter:profiles!incidents_reported_by_fkey(full_name, phone, preferred_language),
  evidence(id, incident_id, uploaded_by, file_path, file_type, ai_observation, verification_status, created_at),
  incident_updates(id, incident_id, updated_by, previous_status, new_status, notes, created_at, author:profiles!incident_updates_updated_by_fkey(full_name)),
  incident_assignments(id, incident_id, assigned_to, assigned_by, assigned_at, assignee:profiles!incident_assignments_assigned_to_fkey(full_name)),
  community_alerts(id, incident_id, target_villages, radius_km, severity, message_en, message_hi, status, delivery_channel, delivery_status, review_notes, reviewed_at, delivered_at, created_at, reviewer:profiles!community_alerts_reviewed_by_fkey(full_name))
`;

function isMissingV2SchemaError(message?: string): boolean {
  if (!message) return false;
  const lower = message.toLowerCase();
  return (
    lower.includes('does not exist') ||
    lower.includes('could not find') ||
    lower.includes('schema cache') ||
    lower.includes('pgrst202') ||
    lower.includes('pgrst200')
  );
}

export async function fetchIncidents(role: 'citizen' | 'ranger', userId: string): Promise<Incident[]> {
  const client = requireClient();

  const runQuery = (selectExpr: string) => {
    let q = client
      .from('incidents')
      .select(selectExpr)
      .order('created_at', { ascending: false });
    if (role === 'citizen') {
      q = q.eq('reported_by', userId);
    }
    return q;
  };

  let { data, error } = await runQuery(INCIDENT_SELECT_QUERY_V2);
  if (error && isMissingV2SchemaError(error.message)) {
    ({ data, error } = await runQuery(INCIDENT_SELECT_QUERY_V1));
  }

  if (error) {
    throw new Error(`Failed to load incidents: ${error.message}`);
  }

  const rows = (data || []) as unknown as DbIncidentRow[];
  return Promise.all(rows.map(mapDbIncidentToUi));
}

export async function fetchIncidentByNumberOrId(idOrNumber: string): Promise<Incident | null> {
  const client = requireClient();
  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(idOrNumber);

  const runSingle = (selectExpr: string) =>
    client
      .from('incidents')
      .select(selectExpr)
      .eq(isUuid ? 'id' : 'incident_number', idOrNumber)
      .maybeSingle();

  let { data, error } = await runSingle(INCIDENT_SELECT_QUERY_V2);
  if (error && isMissingV2SchemaError(error.message)) {
    ({ data, error } = await runSingle(INCIDENT_SELECT_QUERY_V1));
  }

  if (error) {
    throw new Error(`Failed to fetch incident details: ${error.message}`);
  }
  if (!data) return null;
  return mapDbIncidentToUi(data as unknown as DbIncidentRow);
}

export interface CreateIncidentInput {
  reportedBy?: string;
  incidentType: IncidentCategory;
  speciesSuspected?: string;
  description: string;
  severitySuggested: IncidentUrgency;
  village: Incident['village'];
  district?: string;
  locationDetail: string;
  latitude?: number | null;
  longitude?: number | null;
  gpsSource?: GpsSource;
  aiClassification?: AiClassificationMetadata | null;
  voiceTranscript?: TranscriptLine[] | null;
  occurredAt?: string;
}

export async function createIncidentRecord(input: CreateIncidentInput): Promise<Incident> {
  const client = requireClient();

  let { data, error } = await client.rpc('create_incident_v2', {
    p_incident_type: input.incidentType,
    p_description: input.description.trim(),
    p_severity_suggested: input.severitySuggested,
    p_village: input.village,
    p_location_detail: input.locationDetail.trim(),
    p_species_suspected: input.speciesSuspected?.trim() || null,
    p_district: input.district || 'Udaipur',
    p_latitude: input.latitude ?? null,
    p_longitude: input.longitude ?? null,
    p_occurred_at: input.occurredAt || new Date().toISOString(),
    p_gps_source: input.gpsSource || (input.latitude != null ? 'manual_coordinates' : 'unavailable'),
    p_ai_classification: input.aiClassification ?? null,
    p_voice_transcript: input.voiceTranscript ?? null,
  });

  if (error && isMissingV2SchemaError(error.message)) {
    ({ data, error } = await client.rpc('create_incident_with_timeline', {
      p_incident_type: input.incidentType,
      p_description: input.description.trim(),
      p_severity_suggested: input.severitySuggested,
      p_village: input.village,
      p_location_detail: input.locationDetail.trim(),
      p_species_suspected: input.speciesSuspected?.trim() || null,
      p_district: input.district || 'Udaipur',
      p_latitude: input.latitude ?? null,
      p_longitude: input.longitude ?? null,
      p_occurred_at: input.occurredAt || new Date().toISOString(),
    }));
  }

  const result = data as { id?: string; incident_number?: string } | null;
  if (error || !result?.id) {
    throw new Error(error?.message || 'Failed to save incident to database.');
  }

  const created = await fetchIncidentByNumberOrId(result.id);
  if (!created) {
    throw new Error('Incident saved, but could not reload record.');
  }
  return created;
}

export function validateEvidenceFile(file: File): string | null {
  if (!ALLOWED_EVIDENCE_MIME_TYPES.includes(file.type)) {
    return 'Unsupported file type. Please upload a JPG, PNG, or WEBP photograph.';
  }
  if (file.size > MAX_EVIDENCE_BYTES) {
    return 'File exceeds the 5 MB maximum upload limit.';
  }
  return null;
}

export async function uploadEvidenceToIncident(params: {
  incidentDbId: string;
  userId: string;
  file: File;
  aiObservationNote?: string;
  onProgress?: (pct: number) => void;
}): Promise<Incident['evidence'][number]> {
  const client = requireClient();
  const validationError = validateEvidenceFile(params.file);
  if (validationError) {
    throw new Error(validationError);
  }

  params.onProgress?.(15);

  const safeName = params.file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
  const filePath = `${params.userId}/${params.incidentDbId}/${Date.now()}_${safeName}`;

  params.onProgress?.(40);

  const { error: storageErr } = await client.storage
    .from(EVIDENCE_BUCKET)
    .upload(filePath, params.file, {
      contentType: params.file.type,
      upsert: false,
    });

  if (storageErr) {
    throw new Error(`Storage upload failed: ${storageErr.message}`);
  }

  params.onProgress?.(75);

  const { data: dbEvidence, error: dbErr } = await client
    .from('evidence')
    .insert({
      incident_id: params.incidentDbId,
      uploaded_by: params.userId,
      file_path: filePath,
      file_type: params.file.type,
      ai_observation: params.aiObservationNote || null,
      verification_status: 'Pending Verification',
    })
    .select('id, incident_id, uploaded_by, file_path, file_type, ai_observation, verification_status, created_at')
    .single();

  if (dbErr || !dbEvidence) {
    await client.storage.from(EVIDENCE_BUCKET).remove([filePath]);
    throw new Error(`Failed to link evidence record: ${dbErr?.message || 'Unknown error'}`);
  }

  const { data: signedData } = await client.storage
    .from(EVIDENCE_BUCKET)
    .createSignedUrl(filePath, 3600);

  params.onProgress?.(100);

  return {
    id: dbEvidence.id,
    url: signedData?.signedUrl || '',
    filePath: dbEvidence.file_path,
    fileType: dbEvidence.file_type,
    verificationStatus: dbEvidence.verification_status,
    aiObservation: dbEvidence.ai_observation || undefined,
    captionEn: dbEvidence.ai_observation || params.file.name,
    captionHi: dbEvidence.ai_observation || params.file.name,
    capturedAt: new Date(dbEvidence.created_at).toLocaleString('en-IN', {
      dateStyle: 'medium',
      timeStyle: 'short',
    }),
    source: 'Supabase Private Storage (Pending Verification)',
  };
}

export async function updateIncidentAsRanger(params: {
  incidentDbId: string;
  rangerId?: string;
  previousStatus?: IncidentStatus;
  newStatus: IncidentStatus;
  severityConfirmed?: IncidentUrgency | null;
  speciesSuspected?: string;
  notes: string;
  rejectionReason?: string;
  aiSummary?: string;
}): Promise<void> {
  const client = requireClient();

  let { error } = await client.rpc('ranger_update_incident_v2', {
    p_incident_id: params.incidentDbId,
    p_new_status: params.newStatus,
    p_severity_confirmed: params.severityConfirmed ?? null,
    p_species_suspected: params.speciesSuspected?.trim() || null,
    p_update_severity: params.severityConfirmed !== undefined,
    p_update_species: params.speciesSuspected !== undefined,
    p_notes: params.notes.trim(),
    p_rejection_reason: params.rejectionReason?.trim() || null,
    p_ai_summary: params.aiSummary?.trim() || null,
  });

  if (error && isMissingV2SchemaError(error.message)) {
    if (params.newStatus === 'Rejected') {
      throw new Error(
        'Applying Rejected status requires running migration 006_alerts_ai_and_status_enhancements.sql in Supabase SQL Editor.'
      );
    }
    ({ error } = await client.rpc('ranger_update_incident', {
      p_incident_id: params.incidentDbId,
      p_new_status: params.newStatus,
      p_severity_confirmed: params.severityConfirmed ?? null,
      p_species_suspected: params.speciesSuspected?.trim() || null,
      p_update_severity: params.severityConfirmed !== undefined,
      p_update_species: params.speciesSuspected !== undefined,
      p_notes: params.notes.trim(),
    }));
  }

  if (error) {
    throw new Error(`Failed to update incident status: ${error.message}`);
  }
}

export async function verifyEvidenceAsRanger(params: {
  evidenceId: string;
  verificationStatus: EvidenceVerificationStatus;
  aiObservation?: string;
}): Promise<void> {
  const client = requireClient();

  const { error } = await client.rpc('ranger_verify_evidence', {
    p_evidence_id: params.evidenceId,
    p_verification_status: params.verificationStatus,
    p_ai_observation: params.aiObservation?.trim() || null,
    p_update_observation: params.aiObservation !== undefined,
  });

  if (error) {
    throw new Error(`Failed to update evidence verification: ${error.message}`);
  }
}

export async function assignIncidentAsRanger(params: {
  incidentDbId: string;
  assignedTo: string;
  assignedBy?: string;
  currentStatus?: IncidentStatus;
  assigneeName?: string;
}): Promise<void> {
  const client = requireClient();

  const { error } = await client.rpc('ranger_assign_incident', {
    p_incident_id: params.incidentDbId,
    p_assigned_to: params.assignedTo,
  });

  if (error) {
    throw new Error(`Failed to assign incident: ${error.message}`);
  }
}

export async function fetchCommunityAlerts(): Promise<CommunityAlertRecord[]> {
  if (!supabase) return [];

  const { data, error } = await supabase
    .from('community_alerts')
    .select(
      'id, incident_id, target_villages, radius_km, severity, message_en, message_hi, status, delivery_channel, delivery_status, reviewed_at, delivered_at, created_at, reviewer:profiles!community_alerts_reviewed_by_fkey(full_name), incident:incidents!community_alerts_incident_id_fkey(incident_number)'
    )
    .order('created_at', { ascending: false })
    .limit(25);

  if (error) {
    if (isMissingV2SchemaError(error.message)) {
      return [];
    }
    throw new Error(`Failed to fetch community alerts: ${error.message}`);
  }

  const rows = (data || []) as unknown as DbAlertRow[];
  return rows.map((row) => ({
    id: row.id,
    incidentId: row.incident_id || undefined,
    incidentNumber: row.incident?.incident_number || undefined,
    targetVillages: row.target_villages || [],
    radiusKm: Number(row.radius_km || 3),
    severity: row.severity,
    messageEn: row.message_en,
    messageHi: row.message_hi,
    status: row.status,
    deliveryChannel: row.delivery_channel,
    deliveryStatus: row.delivery_status,
    reviewedBy: row.reviewer?.full_name || undefined,
    reviewedAt: row.reviewed_at
      ? new Date(row.reviewed_at).toLocaleString('en-IN', {
          dateStyle: 'medium',
          timeStyle: 'short',
        })
      : undefined,
    deliveredAt: row.delivered_at
      ? new Date(row.delivered_at).toLocaleString('en-IN', {
          dateStyle: 'medium',
          timeStyle: 'short',
        })
      : undefined,
    createdAt: new Date(row.created_at).toLocaleString('en-IN', {
      dateStyle: 'medium',
      timeStyle: 'short',
    }),
    isDemo: false,
  }));
}

export async function publishCommunityAlertAsRanger(params: {
  incidentDbId: string;
  targetVillages: string[];
  radiusKm: number;
  severity: AiPriorityLevel;
  messageEn: string;
  messageHi: string;
  decision: AlertApprovalStatus;
  reviewNotes?: string;
}): Promise<void> {
  const client = requireClient();

  const { error } = await client.rpc('ranger_publish_community_alert', {
    p_incident_id: params.incidentDbId,
    p_target_villages: params.targetVillages,
    p_radius_km: params.radiusKm,
    p_severity: params.severity,
    p_message_en: params.messageEn.trim(),
    p_message_hi: params.messageHi.trim(),
    p_decision: params.decision,
    p_review_notes: params.reviewNotes?.trim() || null,
  });

  if (error) {
    if (isMissingV2SchemaError(error.message)) {
      throw new Error(
        'Community alert persistence requires executing migration 006_alerts_ai_and_status_enhancements.sql in Supabase SQL Editor.'
      );
    }
    throw new Error(`Failed to update community safety alert: ${error.message}`);
  }
}

export async function fetchRangerRoster(accessToken: string): Promise<Array<{ id: string; full_name: string }>> {
  const res = await fetch('/api/rangers', {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });
  if (!res.ok) {
    return [];
  }
  const json = (await res.json()) as { rangers?: Array<{ id: string; full_name: string }> };
  return json.rangers || [];
}
