export interface VoiceTurnInput {
  speaker: 'caller' | 'assistant';
  text: string;
}

export interface VoiceIntakeResponse {
  replyEn: string;
  replyHi: string;
  missingFields: string[];
  readyToSubmit: boolean;
  extracted: {
    incidentType:
      | 'Leopard Sighting'
      | 'Livestock Attack'
      | 'Human Injury'
      | 'Pugmark / Tracks'
      | 'Animal Trapped / Injured';
    aiCategoryLabel:
      | 'Wildlife sighting'
      | 'Human-wildlife conflict'
      | 'Livestock attack'
      | 'Injured wildlife'
      | 'Human injury'
      | 'Wildlife entering residential areas'
      | 'Other emergencies';
    speciesSuspected: string;
    village: string | null;
    locationDetail: string;
    timeReported: string;
    riskIndicators: string[];
    priorityLevel: 'Critical' | 'High' | 'Medium' | 'Low';
    severitySuggested: 'Urgent' | 'High' | 'Standard';
    priorityRationale: string;
    descriptionSummaryEn: string;
    descriptionSummaryHi: string;
  };
}

export interface IncidentClassificationResponse {
  aiCategoryLabel:
    | 'Wildlife sighting'
    | 'Human-wildlife conflict'
    | 'Livestock attack'
    | 'Injured wildlife'
    | 'Human injury'
    | 'Wildlife entering residential areas'
    | 'Other emergencies';
  incidentType:
    | 'Leopard Sighting'
    | 'Livestock Attack'
    | 'Human Injury'
    | 'Pugmark / Tracks'
    | 'Animal Trapped / Injured';
  priorityLevel: 'Critical' | 'High' | 'Medium' | 'Low';
  severitySuggested: 'Urgent' | 'High' | 'Standard';
  criteriaMatched: string[];
  rationale: string;
  rangerActionNote: string;
}

export interface EvidenceAnalysisResponse {
  aiDescription: string;
  evidenceCategory:
    | 'Wildlife Photograph'
    | 'Footprint / Pugmark'
    | 'Enclosure / Property Damage'
    | 'Habitat / Corridor Surroundings'
    | 'Unclear / Unrelated Image';
  possibleSpecies: string | null;
  confidenceLevel: 'Moderate (Suggestive Only)' | 'Low (Inconclusive)' | 'Insufficient Evidence';
  uncertaintyExplanation: string;
  preliminaryRangerReport: string;
  disclaimer: string;
}

export interface RangerBriefingResponse {
  aiIncidentSummary: string;
  recommendedNextSteps: string[];
  advisoryEn: string;
  advisoryHi: string;
  recommendedRadiusKm: number;
}

async function postAiJson<T>(
  path: string,
  payload: Record<string, unknown>,
  accessToken?: string | null
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (accessToken) {
    headers.Authorization = `Bearer ${accessToken}`;
  }

  const res = await fetch(path, {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });

  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) {
    throw new Error(data?.error || `AI service request failed (${res.status}).`);
  }
  return data;
}

export async function checkAiHealth(): Promise<{ geminiConfigured: boolean }> {
  try {
    const res = await fetch('/api/health');
    if (!res.ok) return { geminiConfigured: false };
    const data = (await res.json()) as { geminiConfigured?: boolean };
    return { geminiConfigured: Boolean(data.geminiConfigured) };
  } catch {
    return { geminiConfigured: false };
  }
}

export interface DeviceLocationContext {
  village?: string;
  cityOrTown?: string;
  district?: string;
  state?: string;
  roadOrLandmark?: string;
}

export interface AudioTranscriptionResponse {
  transcript: string;
  languageHint: 'en' | 'hi' | 'mwr';
  model: string;
}

export function requestVoiceIntake(params: {
  transcriptHistory: VoiceTurnInput[];
  userMessage: string;
  language: 'en' | 'hi' | 'mwr';
  reportMode: 'sos' | 'sighting';
  deviceLocation?: DeviceLocationContext;
}): Promise<VoiceIntakeResponse> {
  return postAiJson<VoiceIntakeResponse>('/api/ai/voice-intake', params);
}

export function requestAudioTranscription(params: {
  audioBase64: string;
  mimeType: string;
  language: 'en' | 'hi' | 'mwr';
}): Promise<AudioTranscriptionResponse> {
  return postAiJson<AudioTranscriptionResponse>('/api/ai/transcribe-audio', params);
}

export function requestIncidentClassification(params: {
  description: string;
  village?: string;
  locationDetail?: string;
  speciesSuspected?: string;
  reportMode?: 'sos' | 'sighting';
}): Promise<IncidentClassificationResponse> {
  return postAiJson<IncidentClassificationResponse>('/api/ai/classify-incident', params);
}

export async function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const base64 = result.includes(',') ? result.split(',')[1] : result;
      if (!base64) {
        reject(new Error('Could not read file bytes.'));
        return;
      }
      resolve(base64);
    };
    reader.onerror = () => reject(new Error('Failed to read file bytes.'));
    reader.readAsDataURL(blob);
  });
}

export function fileToBase64(file: File): Promise<string> {
  return blobToBase64(file);
}

export function requestEvidenceAnalysis(params: {
  imageBase64: string;
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
  village?: string;
  category?: string;
  notes?: string;
}): Promise<EvidenceAnalysisResponse> {
  return postAiJson<EvidenceAnalysisResponse>('/api/ai/analyze-evidence', params);
}

export function requestRangerBriefing(
  params: {
    incidentNumber: string;
    village: string;
    locationDetail: string;
    category: string;
    urgency: string;
    speciesSuspected?: string;
    description: string;
    evidenceNotes?: string[];
    mode?: 'live' | 'demo';
  },
  accessToken?: string | null
): Promise<RangerBriefingResponse> {
  return postAiJson<RangerBriefingResponse>('/api/ai/ranger-briefing', params, accessToken);
}
