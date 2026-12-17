export type Language = 'en' | 'hi' | 'mwr';

export type UserRole = 'citizen' | 'ranger';

export type DataMode = 'live' | 'demo';

export type IncidentCategory =
  | 'Leopard Sighting'
  | 'Livestock Attack'
  | 'Human Injury'
  | 'Pugmark / Tracks'
  | 'Animal Trapped / Injured';

export type AiIncidentCategory =
  | 'Wildlife sighting'
  | 'Human-wildlife conflict'
  | 'Livestock attack'
  | 'Injured wildlife'
  | 'Human injury'
  | 'Wildlife entering residential areas'
  | 'Other emergencies';

export type AiPriorityLevel = 'Critical' | 'High' | 'Medium' | 'Low';

export type IncidentUrgency = 'Urgent' | 'High' | 'Standard';

export type IncidentStatus =
  | 'Pending Verification'
  | 'Patrol Dispatched'
  | 'On-Site Assessment'
  | 'Resolved'
  | 'Rejected';

export type GpsSource =
  | 'device_gps'
  | 'manual_coordinates'
  | 'village_reference'
  | 'unavailable';

export interface ReverseGeocodedLocation {
  provider: 'nominatim' | 'google';
  displayName: string;
  village: string | null;
  cityOrTown: string | null;
  tehsil: string | null;
  district: string | null;
  state: string | null;
  postalCode: string | null;
  roadOrLandmark: string | null;
  country: string | null;
  countryCode: string | null;
}

export interface ConfirmedLocation {
  village: string;
  landmark: string;
  cityOrTown?: string | null;
  district?: string | null;
  state?: string | null;
  postalCode?: string | null;
  latitude: number | null;
  longitude: number | null;
  accuracyMeters?: number | null;
  gpsSource: GpsSource;
  reverseGeocoded?: boolean;
  isDemoData?: boolean;
}

export type AlertApprovalStatus = 'Suggested' | 'Approved' | 'Rejected';

export type AlertDeliveryStatus =
  | 'Pending Ranger Approval'
  | 'Delivered (In-App)'
  | 'Withheld (Rejected)';

export type EvidenceVerificationStatus = 'Pending Verification' | 'Verified' | 'Rejected';

export interface UserProfile {
  id: string;
  full_name: string;
  phone: string | null;
  role: UserRole;
  preferred_language: Language;
  created_at: string;
}

export interface TranscriptLine {
  id: string;
  speaker: 'caller' | 'assistant';
  speakerLabelEn: string;
  speakerLabelHi: string;
  textEn: string;
  textHi: string;
  timestamp: string;
}

export interface EvidencePhoto {
  id: string;
  url: string;
  captionEn: string;
  captionHi: string;
  capturedAt: string;
  source: string;
  filePath?: string;
  fileType?: string;
  verificationStatus?: EvidenceVerificationStatus;
  aiObservation?: string;
}

export interface TimelineEvent {
  id: string;
  time: string;
  titleEn: string;
  titleHi: string;
  detailEn: string;
  detailHi: string;
  actor: string;
}

export interface NearbyAlertProposal {
  alertId?: string;
  targetVillages: string[];
  radiusKm: number;
  severity?: AiPriorityLevel;
  messageEn: string;
  messageHi: string;
  status: AlertApprovalStatus;
  deliveryChannel?: string;
  deliveryStatus?: AlertDeliveryStatus;
  reviewedBy?: string;
  reviewedAt?: string;
  deliveredAt?: string;
  reviewNotes?: string;
}

export interface CommunityAlertRecord {
  id: string;
  incidentId?: string;
  incidentNumber?: string;
  targetVillages: string[];
  radiusKm: number;
  severity: AiPriorityLevel;
  messageEn: string;
  messageHi: string;
  status: AlertApprovalStatus;
  deliveryChannel: string;
  deliveryStatus: AlertDeliveryStatus;
  reviewedBy?: string;
  reviewedAt?: string;
  deliveredAt?: string;
  createdAt: string;
  isDemo?: boolean;
}

export interface AiClassificationMetadata {
  aiCategoryLabel: AiIncidentCategory;
  priorityLevel: AiPriorityLevel;
  criteriaMatched?: string[];
  rationale: string;
  riskIndicators?: string[];
  model?: string;
}

export interface Incident {
  id: string;
  dbId?: string;
  isDemo?: boolean;
  reportedBy?: string;
  reportedAt: string;
  dateISO: string;
  dateBucket: 'today' | 'week' | 'month';
  village: string;
  district?: string;
  locationDetail: string;
  gpsSource?: GpsSource;
  rawCoordinates?: {
    lat: number;
    lng: number;
  } | null;
  coordinates: {
    x: number; // SVG map coordinate 0..600
    y: number; // SVG map coordinate 0..380
    lat: string;
    lng: string;
  };
  category: IncidentCategory;
  speciesSuspected?: string;
  urgency: IncidentUrgency;
  severitySuggested?: IncidentUrgency;
  severityConfirmed?: IncidentUrgency | null;
  status: IncidentStatus;
  rejectionReason?: string;
  descriptionEn: string;
  descriptionHi: string;
  caller: {
    name: string;
    phoneMasked: string;
    preferredLanguage: string;
    channel:
      | 'Voice Helpline (Demo)'
      | 'Web Voice Prototype'
      | 'Gemini AI Voice Intake'
      | 'Photo Report Form'
      | 'Authenticated Web Portal';
  };
  responseTimeMinutes: number;
  aiObservationNote: string;
  aiSummary?: string;
  aiClassification?: AiClassificationMetadata;
  transcript: TranscriptLine[];
  evidence: EvidencePhoto[];
  timeline: TimelineEvent[];
  assignedTo?: {
    id: string;
    name: string;
    assignedAt: string;
  };
  suggestedAlert: NearbyAlertProposal;
}

export interface RangerSettingsState {
  autoDraftVillageAlert: boolean;
  highUrgencyThresholdMinutes: number;
  defaultAdvisoryRadiusKm: number;
  bilingualBroadcastEnabled: boolean;
  shiftRangeOfficer: string;
}
