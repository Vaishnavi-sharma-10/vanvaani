import { GoogleGenAI } from '@google/genai';

const GEMINI_MODEL = 'gemini-3.5-flash-lite';
const GEMINI_TRANSCRIBE_MODEL = 'gemini-3.5-transcribe';

let cachedAudioAi: GoogleGenAI | null = null;
let cachedAudioApiKey = '';

function requireGeminiApiKey(): string {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new GeminiConfigError(
      'GEMINI_API_KEY is not configured on the server. Set GEMINI_API_KEY in Settings > Secrets.'
    );
  }
  return apiKey;
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = requireGeminiApiKey();
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: { 'User-Agent': 'aistudio-build' },
      timeout: 45000,
    },
  });
}

// Pre-recorded audio transcription uses v1beta via a dedicated module-scope client.
function getGeminiAudioClient(): GoogleGenAI {
  const apiKey = requireGeminiApiKey();
  if (cachedAudioAi && cachedAudioApiKey === apiKey) {
    return cachedAudioAi;
  }
  cachedAudioApiKey = apiKey;
  cachedAudioAi = new GoogleGenAI({
    apiKey,
    apiVersion: 'v1beta',
    httpOptions: {
      headers: { 'User-Agent': 'aistudio-build' },
      timeout: 60000,
    },
  });
  return cachedAudioAi;
}

export class GeminiConfigError extends Error {
  statusCode = 503;
  constructor(message: string) {
    super(message);
    this.name = 'GeminiConfigError';
  }
}

export function isGeminiConfigured(): boolean {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  return Boolean(apiKey && apiKey !== 'MY_GEMINI_API_KEY');
}

function parseJsonResponse<T>(rawText: string | undefined, context: string): T {
  const trimmed = (rawText || '').trim();
  if (!trimmed) {
    throw new Error(`Gemini returned an empty response for ${context}.`);
  }
  const cleaned = trimmed
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();
  return JSON.parse(cleaned) as T;
}

export type SupportedAudioMimeType =
  | 'audio/webm'
  | 'audio/mp4'
  | 'audio/ogg'
  | 'audio/wav'
  | 'audio/mpeg'
  | 'audio/mp3'
  | 'audio/aac'
  | 'audio/flac';

export interface AudioTranscriptionResult {
  transcript: string;
  languageHint: 'en' | 'hi' | 'mwr';
  model: string;
}

export async function transcribeAudioWithGemini(params: {
  audioBase64: string;
  mimeType: SupportedAudioMimeType;
  language: 'en' | 'hi' | 'mwr';
}): Promise<AudioTranscriptionResult> {
  const audioAi = getGeminiAudioClient();
  const normalizedMime = params.mimeType === 'audio/mp3' ? 'audio/mpeg' : params.mimeType;

  const langLabel =
    params.language === 'hi'
      ? 'Hindi (hi-IN, Devanagari script) — note callers may occasionally mix English words'
      : params.language === 'mwr'
        ? 'Hindi or Mewari (transcribe accurately in Devanagari script)'
        : 'English (en-IN) — note callers may occasionally mix Hindi words or Indian place names';

  const promptText = [
    `Transcribe the spoken audio verbatim. Primary expected language: ${langLabel}.`,
    'Output ONLY the spoken transcript text with no labels, timestamps, commentary, or quotation marks.',
    'Do NOT invent, guess, or add words that are not spoken.',
    'If the recording contains only silence, static, or background noise with no intelligible speech, output the exact token: [NO_SPEECH]',
  ].join(' ');

  const interaction = await audioAi.interactions.create({
    model: GEMINI_TRANSCRIBE_MODEL,
    input: [
      {
        type: 'audio',
        data: params.audioBase64,
        mime_type: normalizedMime,
      },
      {
        type: 'text',
        text: promptText,
      },
    ],
    store: false,
  });

  const raw = (interaction.output_text || '').trim();
  const stripped = raw
    .replace(/^["'`]+|["'`]+$/g, '')
    .replace(/\[NO_SPEECH\]/gi, '')
    .trim();

  // Filter out common empty-audio descriptions if the model emitted a bracketed marker
  const isSilenceMarker =
    !stripped ||
    /^\[(silence|no speech|inaudible|background noise|music|blank audio|noise)\]$/i.test(stripped);

  return {
    transcript: isSilenceMarker ? '' : stripped,
    languageHint: params.language,
    model: GEMINI_TRANSCRIBE_MODEL,
  };
}

export interface VoiceTurnInput {
  speaker: 'caller' | 'assistant';
  text: string;
}

export interface DeviceLocationContext {
  village?: string;
  cityOrTown?: string;
  district?: string;
  state?: string;
  roadOrLandmark?: string;
}

export interface VoiceIntakeResult {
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

export async function runVoiceIntakeWithGemini(params: {
  transcriptHistory: VoiceTurnInput[];
  userMessage: string;
  language: 'en' | 'hi' | 'mwr';
  reportMode: 'sos' | 'sighting';
  deviceLocation?: DeviceLocationContext;
}): Promise<VoiceIntakeResult> {
  const ai = getGeminiClient();

  const historyBlock = params.transcriptHistory
    .slice(-10)
    .map((line) => `${line.speaker === 'caller' ? 'Caller' : 'Assistant'}: ${line.text}`)
    .join('\n');

  const deviceLocParts = params.deviceLocation
    ? [
        params.deviceLocation.roadOrLandmark,
        params.deviceLocation.village,
        params.deviceLocation.cityOrTown,
        params.deviceLocation.district,
        params.deviceLocation.state,
      ].filter(Boolean)
    : [];

  const prompt = [
    `Interface language preference: ${params.language === 'hi' ? 'Hindi (हिन्दी)' : params.language === 'mwr' ? 'Mewari placeholder (respond in clear simple Hindi + English)' : 'English'}.`,
    `Caller selected report mode: ${params.reportMode === 'sos' ? 'SOS / Immediate Emergency' : 'Normal Wildlife Sighting'}.`,
    deviceLocParts.length > 0
      ? `Primary GPS-detected device location: ${deviceLocParts.join(', ')}`
      : 'Primary GPS-detected device location: (Not captured yet)',
    historyBlock ? `Conversation so far:\n${historyBlock}` : 'Conversation so far: (First message)',
    `Latest caller input:\n${params.userMessage}`,
  ].join('\n\n');

  const systemInstruction = `You are VanVaani's Wildlife Emergency Intake Assistant (serving Udaipur division corridor villages: Gogunda, Jhadol, Sayra, Bagrunda, Phalasiya, Kotra, as well as any other village, town, or city the caller reports from).
Your job is to listen calmly to villagers reporting sightings, tracks, livestock attacks, injured animals, or human injuries, keep them safe, and extract structured incident data.

CRITICAL SAFETY RULES:
1. NEVER instruct callers to approach, chase, corner, throw stones at, crowd around, or photograph wild animals.
2. Always remind callers in danger to move indoors, secure children/elders/livestock, keep lights on, and maintain safe distance.
3. NEVER auto-reject or dismiss potentially dangerous reports. Final decisions always rest with authorized Forest Rangers.
4. Only extract facts stated by the caller.
   - Set extracted.village ONLY to a village, town, or city explicitly spoken/written by the caller (e.g. "Gogunda", "Bargaon", "Jaipur"). If the caller did NOT name a village/town/city in their message, set extracted.village to null (do NOT copy the GPS device location into extracted.village and do NOT invent a name).
   - If a primary GPS-detected device location is provided AND the caller mentions a DIFFERENT village, town, or city, explicitly ask the caller in replyEn and replyHi to confirm whether the incident is at their GPS location or the location they mentioned.
   - If village/location, landmark, or injury status is unclear (and no GPS location fills it), list them in missingFields and ask concise, empathetic follow-up questions in both replyEn and replyHi.
5. Transparent Priority Rules:
   - Critical (map severitySuggested="Urgent"): Human injury, animal inside/immediately beside home or school, active attack, or animal trapped near crowd.
   - High (map severitySuggested="High" or "Urgent" if SOS): Recent sighting/livestock loss near village perimeter or dusk/dawn activity.
   - Medium (map severitySuggested="Standard"): Fresh tracks/pugmarks or distant road crossing without active threat.
   - Low (map severitySuggested="Standard"): Old tracks or routine non-urgent observation.
6. Return valid JSON matching the exact schema.`;

  const interaction = await ai.interactions.create({
    model: GEMINI_MODEL,
    input: prompt,
    system_instruction: systemInstruction,
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          replyEn: { type: 'string' },
          replyHi: { type: 'string' },
          missingFields: { type: 'array', items: { type: 'string' } },
          readyToSubmit: { type: 'boolean' },
          extracted: {
            type: 'object',
            properties: {
              incidentType: {
                type: 'string',
                enum: [
                  'Leopard Sighting',
                  'Livestock Attack',
                  'Human Injury',
                  'Pugmark / Tracks',
                  'Animal Trapped / Injured',
                ],
              },
              aiCategoryLabel: {
                type: 'string',
                enum: [
                  'Wildlife sighting',
                  'Human-wildlife conflict',
                  'Livestock attack',
                  'Injured wildlife',
                  'Human injury',
                  'Wildlife entering residential areas',
                  'Other emergencies',
                ],
              },
              speciesSuspected: { type: 'string' },
              village: {
                type: ['string', 'null'],
              },
              locationDetail: { type: 'string' },
              timeReported: { type: 'string' },
              riskIndicators: { type: 'array', items: { type: 'string' } },
              priorityLevel: { type: 'string', enum: ['Critical', 'High', 'Medium', 'Low'] },
              severitySuggested: { type: 'string', enum: ['Urgent', 'High', 'Standard'] },
              priorityRationale: { type: 'string' },
              descriptionSummaryEn: { type: 'string' },
              descriptionSummaryHi: { type: 'string' },
            },
            required: [
              'incidentType',
              'aiCategoryLabel',
              'speciesSuspected',
              'village',
              'locationDetail',
              'timeReported',
              'riskIndicators',
              'priorityLevel',
              'severitySuggested',
              'priorityRationale',
              'descriptionSummaryEn',
              'descriptionSummaryHi',
            ],
          },
        },
        required: ['replyEn', 'replyHi', 'missingFields', 'readyToSubmit', 'extracted'],
      },
    },
  });

  return parseJsonResponse<VoiceIntakeResult>(interaction.output_text, 'voice intake');
}

export interface IncidentClassificationResult {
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

export async function classifyIncidentWithGemini(params: {
  description: string;
  village?: string;
  locationDetail?: string;
  speciesSuspected?: string;
  reportMode?: 'sos' | 'sighting';
}): Promise<IncidentClassificationResult> {
  const ai = getGeminiClient();

  const prompt = [
    `Description: ${params.description}`,
    params.village ? `Village: ${params.village}` : '',
    params.locationDetail ? `Location Detail: ${params.locationDetail}` : '',
    params.speciesSuspected ? `Caller Suspected Species: ${params.speciesSuspected}` : '',
    params.reportMode ? `Submission Mode: ${params.reportMode}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  const interaction = await ai.interactions.create({
    model: GEMINI_MODEL,
    input: prompt,
    system_instruction: `You classify rural Udaipur wildlife emergency reports for Forest Rangers.
Classify into one of the 7 official categories:
- Wildlife sighting
- Human-wildlife conflict
- Livestock attack
- Injured wildlife
- Human injury
- Wildlife entering residential areas
- Other emergencies

Map to the closest database category (incidentType):
- Leopard Sighting
- Livestock Attack
- Human Injury
- Pugmark / Tracks
- Animal Trapped / Injured

Assign priorityLevel (Critical, High, Medium, Low) using transparent criteria (human harm risk, proximity to dwellings/schools, livestock loss, animal trapped/injured, time recency) and map severitySuggested (Urgent for Critical/immediate High; High for active High; Standard for Medium/Low).
Never dismiss or reject potentially dangerous reports; emphasize that final classification and dispatch remain with authorized Forest Rangers.`,
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          aiCategoryLabel: {
            type: 'string',
            enum: [
              'Wildlife sighting',
              'Human-wildlife conflict',
              'Livestock attack',
              'Injured wildlife',
              'Human injury',
              'Wildlife entering residential areas',
              'Other emergencies',
            ],
          },
          incidentType: {
            type: 'string',
            enum: [
              'Leopard Sighting',
              'Livestock Attack',
              'Human Injury',
              'Pugmark / Tracks',
              'Animal Trapped / Injured',
            ],
          },
          priorityLevel: { type: 'string', enum: ['Critical', 'High', 'Medium', 'Low'] },
          severitySuggested: { type: 'string', enum: ['Urgent', 'High', 'Standard'] },
          criteriaMatched: { type: 'array', items: { type: 'string' } },
          rationale: { type: 'string' },
          rangerActionNote: { type: 'string' },
        },
        required: [
          'aiCategoryLabel',
          'incidentType',
          'priorityLevel',
          'severitySuggested',
          'criteriaMatched',
          'rationale',
          'rangerActionNote',
        ],
      },
    },
  });

  return parseJsonResponse<IncidentClassificationResult>(
    interaction.output_text,
    'incident classification'
  );
}

export interface EvidenceAnalysisResult {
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

export async function analyzeEvidenceImageWithGemini(params: {
  imageBase64: string;
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
  village?: string;
  category?: string;
  notes?: string;
}): Promise<EvidenceAnalysisResult> {
  const ai = getGeminiClient();

  const contextLines = [
    params.village ? `Reported Village: ${params.village}` : '',
    params.category ? `Reported Category: ${params.category}` : '',
    params.notes ? `Citizen Notes: ${params.notes}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  const promptText = `Examine this field evidence image submitted to the VanVaani Wildlife Emergency Response Network (Udaipur region).
${contextLines ? `\nContext provided by reporter:\n${contextLines}\n` : ''}
Describe strictly what is visibly present in the image (animal features, footprint/pugmark shape, boundary fence/enclosure damage, lighting, blur, or lack of clear wildlife indicators).
Follow strict scientific honesty:
- Only suggest a possible species if clear anatomical or track features visibly support it. If unclear, dark, blurred, distant, or ambiguous, set possibleSpecies to null and explain why.
- Never claim certainty or confirm species identification.
- Provide a concise Preliminary Ranger Review Report summarizing what an officer should verify on-site.`;

  const interaction = await ai.interactions.create({
    model: GEMINI_MODEL,
    input: [
      {
        type: 'image',
        mime_type: params.mimeType,
        data: params.imageBase64,
      },
      {
        type: 'text',
        text: promptText,
      },
    ],
    system_instruction:
      'You are an honest wildlife field-evidence triage assistant for Forest Rangers. Never fabricate details or claim species certainty from ambiguous images.',
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          aiDescription: { type: 'string' },
          evidenceCategory: {
            type: 'string',
            enum: [
              'Wildlife Photograph',
              'Footprint / Pugmark',
              'Enclosure / Property Damage',
              'Habitat / Corridor Surroundings',
              'Unclear / Unrelated Image',
            ],
          },
          possibleSpecies: { type: ['string', 'null'] },
          confidenceLevel: {
            type: 'string',
            enum: [
              'Moderate (Suggestive Only)',
              'Low (Inconclusive)',
              'Insufficient Evidence',
            ],
          },
          uncertaintyExplanation: { type: 'string' },
          preliminaryRangerReport: { type: 'string' },
          disclaimer: { type: 'string' },
        },
        required: [
          'aiDescription',
          'evidenceCategory',
          'possibleSpecies',
          'confidenceLevel',
          'uncertaintyExplanation',
          'preliminaryRangerReport',
          'disclaimer',
        ],
      },
    },
  });

  return parseJsonResponse<EvidenceAnalysisResult>(interaction.output_text, 'evidence analysis');
}

export interface RangerBriefingResult {
  aiIncidentSummary: string;
  recommendedNextSteps: string[];
  advisoryEn: string;
  advisoryHi: string;
  recommendedRadiusKm: number;
}

export async function generateRangerBriefingWithGemini(params: {
  incidentNumber: string;
  village: string;
  locationDetail: string;
  category: string;
  urgency: string;
  speciesSuspected?: string;
  description: string;
  evidenceNotes?: string[];
}): Promise<RangerBriefingResult> {
  const ai = getGeminiClient();

  const prompt = [
    `Incident Number: ${params.incidentNumber}`,
    `Village: ${params.village}`,
    `Location: ${params.locationDetail}`,
    `Category: ${params.category}`,
    `Current Urgency: ${params.urgency}`,
    params.speciesSuspected ? `Suspected Species: ${params.speciesSuspected}` : '',
    `Description: ${params.description}`,
    params.evidenceNotes?.length ? `Evidence Notes: ${params.evidenceNotes.join(' | ')}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  const interaction = await ai.interactions.create({
    model: GEMINI_MODEL,
    input: prompt,
    system_instruction: `You assist Forest Range Officers in Udaipur Division (Rajasthan).
Generate:
1. A crisp operational summary for the Ranger Command Centre.
2. 2-4 practical field dispatch steps.
3. A calm, practical, non-alarmist bilingual Community Safety Advisory draft (advisoryEn and advisoryHi) instructing villagers to stay indoors at dusk/night, secure livestock in closed enclosures, keep perimeter lights on, and never approach, crowd, or photograph wildlife. Note explicitly that this is a draft requiring Range Officer approval.`,
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          aiIncidentSummary: { type: 'string' },
          recommendedNextSteps: { type: 'array', items: { type: 'string' } },
          advisoryEn: { type: 'string' },
          advisoryHi: { type: 'string' },
          recommendedRadiusKm: { type: 'number' },
        },
        required: [
          'aiIncidentSummary',
          'recommendedNextSteps',
          'advisoryEn',
          'advisoryHi',
          'recommendedRadiusKm',
        ],
      },
    },
  });

  return parseJsonResponse<RangerBriefingResult>(interaction.output_text, 'ranger briefing');
}
