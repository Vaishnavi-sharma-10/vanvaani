import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  CheckCircle2,
  LocateFixed,
  Loader2,
  LogIn,
  MapPin,
  Mic,
  PhoneOff,
  Play,
  RotateCcw,
  Send,
  ShieldAlert,
  ShieldCheck,
  SkipForward,
  Sparkles,
  Square,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { MewariNoticeBanner } from '../components/MewariNoticeBanner';
import { useApp } from '../context/AppContext';
import { SCRIPTED_VOICE_CONVERSATION } from '../data/mockIncidents';
import { translations } from '../i18n/translations';
import {
  BrowserPermissionState,
  formatCoordinates,
  formatDurationSeconds,
  formatReverseGeocodeSummary,
  isDifferentMentionedLocation,
  isFeatureAllowedByPolicy,
  isMediaRecorderSupported,
  mapMediaDeviceError,
  mapSpeechRecognitionError,
  matchLocalityToKnownVillages,
  matchVillageString,
  normalizeAudioMimeType,
  OTHER_VILLAGE_VALUE,
  parseManualCoordinates,
  pickSupportedAudioMimeType,
  requestCurrentLocation,
  subscribeBrowserPermission,
  UDAIPUR_VILLAGES,
} from '../lib/browserPermissions';
import {
  blobToBase64,
  DeviceLocationContext,
  requestAudioTranscription,
  requestIncidentClassification,
  requestVoiceIntake,
} from '../services/geminiApi';
import { requestReverseGeocode } from '../services/locationApi';
import {
  AiClassificationMetadata,
  ConfirmedLocation,
  GpsSource,
  IncidentCategory,
  IncidentUrgency,
  ReverseGeocodedLocation,
  TranscriptLine,
} from '../types/incident';

type VoiceState =
  | 'ready'
  | 'requesting'
  | 'listening'
  | 'transcribing'
  | 'processing'
  | 'speaking'
  | 'completed';
type CaptureMode = 'speech' | 'audio';
type SpeechLang = 'hi-IN' | 'en-IN';
type ReportMode = 'sos' | 'sighting';
type LocationMode = 'auto' | 'manual';
type LocationOrigin = 'none' | 'manual' | 'gps_geocoded' | 'ai_extracted' | 'demo_sample';
type CallerTurnSource = 'voice' | 'audio_fallback' | 'text' | 'demo_sample';

interface GpsLocationSnapshot {
  lat: number;
  lng: number;
  accuracyMeters: number | null;
  formatted: string;
  geo: ReverseGeocodedLocation | null;
}

interface LocationConflict {
  gpsLabel: string;
  mentionedVillage: string;
  mentionedLandmark: string;
}

const MAX_AUDIO_RECORDING_SECONDS = 90;
const MAX_AUDIO_BYTES = 6 * 1024 * 1024;
const MAX_SILENT_SPEECH_RESTARTS = 2;

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionErrorEventLike {
  error: string;
}

interface BrowserSpeechRecognition {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives?: number;
  onstart: (() => void) | null;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort?: () => void;
}

const WAVE_BARS = [0.4, 0.75, 0.55, 0.95, 0.65, 1, 0.7, 0.85, 0.45, 0.8, 0.6, 0.9, 0.5, 0.72, 0.42];

const INITIAL_ASSISTANT_GREETING: TranscriptLine = {
  id: 'init-greeting',
  speaker: 'assistant',
  speakerLabelEn: 'VanVaani AI Intake',
  speakerLabelHi: 'वनवाणी AI सहायक',
  textEn:
    'Namaste. Tell me what you saw, which village you are near, and whether anyone is injured or livestock is at risk.',
  textHi:
    'नमस्ते। कृपया बताएं कि आपने क्या देखा, आपका गाँव और स्थान कौन-सा है, और क्या किसी व्यक्ति या मवेशी को तत्काल खतरा है?',
  timestamp: new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }),
};

const QUICK_SAMPLE_PROMPTS = [
  {
    label: 'Gogunda Leopard Near Goat Shed (SOS)',
    text: 'Gogunda gaon mein Kherwara stone wall ke paas abhi ek tendua bakriyon ke bade ke bahar ghum raha hai, bahut dar lag raha hai.',
  },
  {
    label: 'Jhadol Pugmarks on Trail (Sighting)',
    text: 'I saw fresh leopard pugmarks near Bada Talab road in Jhadol this morning around 6:30 AM. No livestock attacked.',
  },
];

function formatTimeNow(): string {
  return new Date().toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

function getSpeechRecognitionConstructor(): (new () => BrowserSpeechRecognition) | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: new () => BrowserSpeechRecognition;
    webkitSpeechRecognition?: new () => BrowserSpeechRecognition;
  };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

export function VoiceReportPage() {
  const {
    language,
    dataMode,
    setDataMode,
    isSupabaseConfigured,
    geminiConfigured,
    authUser,
    profile,
    openAuthModal,
    createLiveIncident,
    addDemoIncident,
  } = useApp();
  const t = translations[language];
  const [searchParams] = useSearchParams();
  const initialMode: ReportMode = searchParams.get('mode') === 'sighting' ? 'sighting' : 'sos';

  const [reportMode, setReportMode] = useState<ReportMode>(initialMode);
  const [voiceState, setVoiceState] = useState<VoiceState>('ready');
  const [transcript, setTranscript] = useState<TranscriptLine[]>([INITIAL_ASSISTANT_GREETING]);
  const [textMessage, setTextMessage] = useState<string>('');
  const [interimSpeech, setInterimSpeech] = useState<string>('');
  const [speechSupported] = useState<boolean>(() => Boolean(getSpeechRecognitionConstructor()));
  const [mediaRecorderSupported] = useState<boolean>(() => isMediaRecorderSupported());
  const [speechLang, setSpeechLang] = useState<SpeechLang>(() =>
    language === 'en' ? 'en-IN' : 'hi-IN'
  );
  const [captureMode, setCaptureMode] = useState<CaptureMode>(() =>
    getSpeechRecognitionConstructor() ? 'speech' : 'audio'
  );
  const [activeCaptureMode, setActiveCaptureMode] = useState<CaptureMode>('speech');
  const [recordingSeconds, setRecordingSeconds] = useState<number>(0);
  const [audioLevels, setAudioLevels] = useState<number[] | null>(null);
  const [listeningHint, setListeningHint] = useState<string>('');
  const [transcriptDraftSource, setTranscriptDraftSource] = useState<'none' | 'speech' | 'audio'>(
    'none'
  );
  const [showAudioFallbackOffer, setShowAudioFallbackOffer] = useState<boolean>(false);
  const [lastRecordedAudio, setLastRecordedAudio] = useState<{
    base64: string;
    mimeType: string;
    lang: 'en' | 'hi' | 'mwr';
  } | null>(null);
  const [micPermissionState, setMicPermissionState] = useState<BrowserPermissionState>('unknown');
  const [micError, setMicError] = useState<string>('');
  const [speakRepliesAloud, setSpeakRepliesAloud] = useState<boolean>(true);
  const [aiError, setAiError] = useState<string>('');
  const [usedGeminiIntake, setUsedGeminiIntake] = useState<boolean>(false);

  // Scripted Demo fallback state (explicitly marked as offline demo playback)
  const [scriptedVisibleLines, setScriptedVisibleLines] = useState<number>(0);
  const [autoPlayingDemo, setAutoPlayingDemo] = useState<boolean>(false);

  // AI Classification Metadata & missing info prompts
  const [aiClassification, setAiClassification] = useState<AiClassificationMetadata | undefined>(
    undefined
  );
  const [missingFields, setMissingFields] = useState<string[]>([]);
  const [classifyingManual, setClassifyingManual] = useState<boolean>(false);

  // Location confirmation state (mandatory before submit — never prefilled or auto-confirmed)
  const [locationMode, setLocationMode] = useState<LocationMode>('auto');
  const [detectingGps, setDetectingGps] = useState<boolean>(false);
  const [geocoding, setGeocoding] = useState<boolean>(false);
  const [gpsPermissionState, setGpsPermissionState] = useState<BrowserPermissionState>('unknown');
  const [gpsSource, setGpsSource] = useState<GpsSource>('unavailable');
  const [gpsCoordsLabel, setGpsCoordsLabel] = useState<string>('');
  const [accuracyMeters, setAccuracyMeters] = useState<number | null>(null);
  const [gpsError, setGpsError] = useState<string>('');
  const [geocodeResult, setGeocodeResult] = useState<ReverseGeocodedLocation | null>(null);
  const [geocodeNotice, setGeocodeNotice] = useState<string>('');
  const [geocodeError, setGeocodeError] = useState<string>('');
  const [manualCoordError, setManualCoordError] = useState<string>('');
  const [numericCoords, setNumericCoords] = useState<{ lat: number | null; lng: number | null }>({
    lat: null,
    lng: null,
  });
  const [manualLatInput, setManualLatInput] = useState<string>('');
  const [manualLngInput, setManualLngInput] = useState<string>('');
  const [villageSelection, setVillageSelection] = useState<string>('');
  const [customVillage, setCustomVillage] = useState<string>('');
  const [cityOrTown, setCityOrTown] = useState<string>('');
  const [district, setDistrict] = useState<string>('');
  const [stateName, setStateName] = useState<string>('');
  const [postalCode, setPostalCode] = useState<string>('');
  const [landmark, setLandmark] = useState<string>('');
  const [locationOrigin, setLocationOrigin] = useState<LocationOrigin>('none');
  const [locationConflict, setLocationConflict] = useState<LocationConflict | null>(null);
  const [confirmedLocation, setConfirmedLocation] = useState<ConfirmedLocation | null>(null);
  const [locationValidationError, setLocationValidationError] = useState<string>('');

  const effectiveVillage =
    villageSelection === OTHER_VILLAGE_VALUE ? customVillage.trim() : villageSelection;
  const locationConfirmed = Boolean(confirmedLocation);

  const [category, setCategory] = useState<IncidentCategory>(
    initialMode === 'sos' ? 'Leopard Sighting' : 'Pugmark / Tracks'
  );
  const [speciesSuspected, setSpeciesSuspected] = useState<string>('Leopard (Suspected)');
  const [urgency, setUrgency] = useState<IncidentUrgency>(
    initialMode === 'sos' ? 'Urgent' : 'Standard'
  );
  const [descriptionNote, setDescriptionNote] = useState<string>('');
  const [descriptionHiNote, setDescriptionHiNote] = useState<string>('');
  const [callerName, setCallerName] = useState<string>('');

  const [submitting, setSubmitting] = useState<boolean>(false);
  const [submittedIncidentId, setSubmittedIncidentId] = useState<string | null>(null);
  const [submittedWasLive, setSubmittedWasLive] = useState<boolean>(false);
  const [validationError, setValidationError] = useState<string>('');
  const [submitError, setSubmitError] = useState<string>('');

  // SpeechRecognition lifecycle refs
  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);
  const sessionStartingRef = useRef<boolean>(false);
  const userStoppedRef = useRef<boolean>(false);
  const discardRecognitionRef = useRef<boolean>(false);
  const hadFatalRecognitionErrorRef = useRef<boolean>(false);
  const silenceRestartTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const silentRestartCountRef = useRef<number>(0);
  const sessionBaseTextRef = useRef<string>('');
  const sessionAccumulatedRef = useRef<string>('');
  const sessionCurrentFinalRef = useRef<string>('');
  const sessionCurrentInterimRef = useRef<string>('');

  // MediaRecorder fallback lifecycle refs
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recordingStartedAtRef = useRef<number>(0);
  const discardAudioRef = useRef<boolean>(false);
  const recordingIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const maxRecordingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const levelRafRef = useRef<number | null>(null);
  const activeMicRequestIdRef = useRef<number>(0);

  // Location & async sync refs
  const geocodeRequestIdRef = useRef<number>(0);
  const lastGpsSnapshotRef = useRef<GpsLocationSnapshot | null>(null);
  const aiMentionedLocationRef = useRef<{ village: string; landmark: string } | null>(null);
  const locationOriginRef = useRef<LocationOrigin>(locationOrigin);
  locationOriginRef.current = locationOrigin;

  const speechFallbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latestTranscriptRef = useRef<TranscriptLine[]>(transcript);
  latestTranscriptRef.current = transcript;
  const textMessageRef = useRef<string>(textMessage);
  textMessageRef.current = textMessage;
  const speechLangRef = useRef<SpeechLang>(speechLang);
  speechLangRef.current = speechLang;

  useEffect(() => {
    const modeParam = searchParams.get('mode');
    if (modeParam === 'sighting') {
      setReportMode('sighting');
      setUrgency('Standard');
      setCategory('Pugmark / Tracks');
    } else if (modeParam === 'sos') {
      setReportMode('sos');
      setUrgency('Urgent');
      setCategory('Leopard Sighting');
    }
  }, [searchParams]);

  // Keep speech recognition language aligned when user switches the app-wide language toggle
  useEffect(() => {
    setSpeechLang(language === 'en' ? 'en-IN' : 'hi-IN');
  }, [language]);

  // Read-only permission state inspection (never prompts the user on page load)
  useEffect(() => {
    const unsubGeo = subscribeBrowserPermission('geolocation', setGpsPermissionState);
    const unsubMic = subscribeBrowserPermission('microphone', setMicPermissionState);
    return () => {
      unsubGeo();
      unsubMic();
    };
  }, []);

  const clearSpeechFallbackTimer = () => {
    if (speechFallbackTimerRef.current !== null) {
      clearTimeout(speechFallbackTimerRef.current);
      speechFallbackTimerRef.current = null;
    }
  };

  const clearSilenceRestartTimer = () => {
    if (silenceRestartTimerRef.current !== null) {
      clearTimeout(silenceRestartTimerRef.current);
      silenceRestartTimerRef.current = null;
    }
  };

  const stopRecordingTimer = () => {
    if (recordingIntervalRef.current !== null) {
      clearInterval(recordingIntervalRef.current);
      recordingIntervalRef.current = null;
    }
    if (maxRecordingTimerRef.current !== null) {
      clearTimeout(maxRecordingTimerRef.current);
      maxRecordingTimerRef.current = null;
    }
    setRecordingSeconds(0);
  };

  const startRecordingTimer = (onMaxReached?: () => void) => {
    if (recordingIntervalRef.current !== null) return;
    setRecordingSeconds(0);
    recordingIntervalRef.current = setInterval(() => {
      setRecordingSeconds((prev) => prev + 1);
    }, 1000);
    if (onMaxReached) {
      maxRecordingTimerRef.current = setTimeout(onMaxReached, MAX_AUDIO_RECORDING_SECONDS * 1000);
    }
  };

  const stopAudioMeter = () => {
    if (levelRafRef.current !== null) {
      cancelAnimationFrame(levelRafRef.current);
      levelRafRef.current = null;
    }
    if (audioContextRef.current) {
      const ctx = audioContextRef.current;
      audioContextRef.current = null;
      void ctx.close().catch(() => undefined);
    }
    setAudioLevels(null);
  };

  const releaseMediaStream = () => {
    stopAudioMeter();
    if (mediaStreamRef.current) {
      for (const track of mediaStreamRef.current.getTracks()) {
        try {
          track.stop();
        } catch {
          // Ignore track cleanup errors
        }
      }
      mediaStreamRef.current = null;
    }
  };

  const abortAllVoiceCapture = () => {
    activeMicRequestIdRef.current += 1;
    sessionStartingRef.current = false;
    userStoppedRef.current = true;
    discardRecognitionRef.current = true;
    discardAudioRef.current = true;
    clearSilenceRestartTimer();
    stopRecordingTimer();

    if (recognitionRef.current) {
      const rec = recognitionRef.current;
      recognitionRef.current = null;
      try {
        if (rec.abort) rec.abort();
        else rec.stop();
      } catch {
        // Ignore stop errors
      }
    }

    if (mediaRecorderRef.current) {
      const mr = mediaRecorderRef.current;
      mediaRecorderRef.current = null;
      try {
        if (mr.state !== 'inactive') mr.stop();
      } catch {
        // Ignore stop errors
      }
    }
    audioChunksRef.current = [];
    releaseMediaStream();
  };

  // Cleanup active speech recognition, MediaRecorder, timers & speechSynthesis on unmount
  useEffect(() => {
    return () => {
      abortAllVoiceCapture();
      clearSpeechFallbackTimer();
      geocodeRequestIdRef.current += 1;
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  // Optional scripted demo auto-advance
  useEffect(() => {
    if (!autoPlayingDemo) return;
    if (scriptedVisibleLines >= SCRIPTED_VOICE_CONVERSATION.length) {
      setAutoPlayingDemo(false);
      setVoiceState('completed');
      return;
    }

    const nextSpeaker = SCRIPTED_VOICE_CONVERSATION[scriptedVisibleLines]?.speaker;
    setVoiceState(nextSpeaker === 'caller' ? 'listening' : 'speaking');

    let inner: ReturnType<typeof setTimeout> | null = null;
    const timer = setTimeout(() => {
      setVoiceState('processing');
      inner = setTimeout(() => {
        const nextCount = Math.min(scriptedVisibleLines + 1, SCRIPTED_VOICE_CONVERSATION.length);
        setScriptedVisibleLines(nextCount);
        setTranscript(SCRIPTED_VOICE_CONVERSATION.slice(0, nextCount));
        if (nextCount === SCRIPTED_VOICE_CONVERSATION.length) {
          setVillageSelection('Gogunda');
          setCustomVillage('');
          setLandmark('Near Kherwara Stone Wall, Sector 4 (Demo Sample)');
          setLocationOrigin('demo_sample');
          setConfirmedLocation(null);
          setCategory('Leopard Sighting');
          setUrgency('Urgent');
          setDescriptionNote(
            'Demo sample: Leopard spotted near goat enclosure by Kherwara stone wall; perimeter lights turned on.'
          );
        }
      }, 450);
    }, 1500);

    return () => {
      clearTimeout(timer);
      if (inner !== null) clearTimeout(inner);
    };
  }, [autoPlayingDemo, scriptedVisibleLines]);

  const speakBilingualReply = (textHi: string, textEn: string, doneCallback: () => void) => {
    clearSpeechFallbackTimer();
    if (
      !speakRepliesAloud ||
      typeof window === 'undefined' ||
      !('speechSynthesis' in window)
    ) {
      doneCallback();
      return;
    }
    let finished = false;
    const finishOnce = () => {
      if (finished) return;
      finished = true;
      clearSpeechFallbackTimer();
      doneCallback();
    };
    try {
      window.speechSynthesis.cancel();
      const spokenText = language === 'en' ? textEn : textHi || textEn;
      const utterance = new SpeechSynthesisUtterance(spokenText);
      utterance.lang = language === 'en' ? 'en-IN' : 'hi-IN';
      utterance.rate = 0.98;
      utterance.onend = finishOnce;
      utterance.onerror = finishOnce;
      // Guard against browsers where speechSynthesis never fires onend
      const timeoutMs = Math.max(6000, Math.min(25000, spokenText.length * 140));
      speechFallbackTimerRef.current = setTimeout(finishOnce, timeoutMs);
      window.speechSynthesis.speak(utterance);
    } catch {
      finishOnce();
    }
  };

  const applyMentionedLocationToForm = (
    mentionedVillage: string | null,
    mentionedLandmark: string | null,
    origin: 'ai_extracted' | 'demo_sample'
  ) => {
    let updated = false;
    const trimmedVillage = (mentionedVillage || '').trim();
    const trimmedLandmark = (mentionedLandmark || '').trim();
    if (trimmedVillage) {
      const matched = matchVillageString(trimmedVillage);
      if (matched) {
        setVillageSelection(matched);
        setCustomVillage('');
      } else {
        setVillageSelection(OTHER_VILLAGE_VALUE);
        setCustomVillage(trimmedVillage);
      }
      updated = true;
    }
    if (trimmedLandmark) {
      setLandmark(trimmedLandmark);
      updated = true;
    }
    if (updated) {
      setLocationOrigin(origin);
      setConfirmedLocation(null);
    }
  };

  const applyReverseGeocodeToForm = (geo: ReverseGeocodedLocation, previousOrigin: LocationOrigin) => {
    const match = matchLocalityToKnownVillages(geo);
    setVillageSelection(match.selectionValue);
    setCustomVillage(match.customVillageValue);
    setCityOrTown(geo.cityOrTown || '');
    setDistrict(geo.district || '');
    setStateName(geo.state || '');
    setPostalCode(geo.postalCode || '');

    if (geo.roadOrLandmark) {
      setLandmark(geo.roadOrLandmark);
    } else if (previousOrigin === 'gps_geocoded') {
      setLandmark('');
    }

    setLocationOrigin('gps_geocoded');
    setConfirmedLocation(null);

    if (match.matchType === 'exact') {
      setGeocodeNotice(
        geo.roadOrLandmark
          ? 'Detected from GPS and matched to the corridor list. Review and click Confirm Location.'
          : 'Detected from GPS and matched to the corridor list. Add a nearby landmark below, then click Confirm Location.'
      );
    } else if (match.matchType === 'unlisted_locality') {
      setGeocodeNotice(
        `Closest detected locality is "${match.detectedLocalityLabel}" (not in the Udaipur dropdown — filled under Other village). Please verify or edit and click Confirm Location.`
      );
    } else {
      setGeocodeNotice(
        'Address lookup did not return a village or locality name. Please select your village and enter a landmark manually.'
      );
    }
  };

  const submitCallerTurnToGemini = async (
    rawMessage: string,
    source: CallerTurnSource = 'text'
  ) => {
    const trimmed = rawMessage.trim();
    if (!trimmed) return;

    // Stop active speech recognition without discarding if user clicks Send directly
    if (voiceState === 'listening' && activeCaptureMode === 'speech' && recognitionRef.current) {
      abortAllVoiceCapture();
    }

    setAiError('');
    setMicError('');
    setShowAudioFallbackOffer(false);
    setListeningHint('');
    setAutoPlayingDemo(false);
    setInterimSpeech('');
    if (source !== 'demo_sample') {
      setTextMessage('');
      setTranscriptDraftSource('none');
    }

    const callerLine: TranscriptLine = {
      id: `caller-${Date.now()}`,
      speaker: 'caller',
      speakerLabelEn:
        source === 'voice'
          ? 'Caller (You · Voice)'
          : source === 'audio_fallback'
            ? 'Caller (You · Audio AI)'
            : source === 'demo_sample'
              ? 'Sample Demo Prompt'
              : 'Caller (You · Typed)',
      speakerLabelHi:
        source === 'voice'
          ? 'कॉलर (आप · आवाज़)'
          : source === 'audio_fallback'
            ? 'कॉलर (आप · ऑडियो AI)'
            : source === 'demo_sample'
              ? 'डेमो नमूना संदेश'
              : 'कॉलर (आप · टाइप)',
      textEn: trimmed,
      textHi: trimmed,
      timestamp: formatTimeNow(),
    };

    const updatedHistory = [...latestTranscriptRef.current, callerLine];
    setTranscript(updatedHistory);
    setVoiceState('processing');

    const activeGps = lastGpsSnapshotRef.current;
    const deviceLocation: DeviceLocationContext | undefined =
      source !== 'demo_sample' && activeGps?.geo
        ? {
            village: activeGps.geo.village || undefined,
            cityOrTown: activeGps.geo.cityOrTown || undefined,
            district: activeGps.geo.district || undefined,
            state: activeGps.geo.state || undefined,
            roadOrLandmark: activeGps.geo.roadOrLandmark || undefined,
          }
        : undefined;

    const intakeLanguage: 'en' | 'hi' | 'mwr' =
      language === 'mwr' ? 'mwr' : speechLangRef.current === 'hi-IN' ? 'hi' : 'en';

    try {
      const response = await requestVoiceIntake({
        transcriptHistory: updatedHistory.map((item) => ({
          speaker: item.speaker,
          text: intakeLanguage === 'hi' ? item.textHi : item.textEn,
        })),
        userMessage: trimmed,
        language: intakeLanguage,
        reportMode,
        deviceLocation,
      });

      setUsedGeminiIntake(true);
      setMissingFields(Array.isArray(response.missingFields) ? response.missingFields : []);

      const assistantLine: TranscriptLine = {
        id: `assistant-${Date.now() + 1}`,
        speaker: 'assistant',
        speakerLabelEn: 'VanVaani AI Intake',
        speakerLabelHi: 'वनवाणी AI सहायक',
        textEn: response.replyEn,
        textHi: response.replyHi,
        timestamp: formatTimeNow(),
      };

      setTranscript((prev) => [...prev, assistantLine]);

      // Populate suggested structured fields from Gemini extraction (never auto-confirm location)
      const ext = response.extracted;
      if (ext.incidentType) setCategory(ext.incidentType);
      if (ext.speciesSuspected) setSpeciesSuspected(ext.speciesSuspected);

      const mentionedVillage = (ext.village || '').trim();
      const mentionedLandmark = (ext.locationDetail || '').trim();
      if (mentionedVillage || mentionedLandmark) {
        aiMentionedLocationRef.current = {
          village: mentionedVillage,
          landmark: mentionedLandmark,
        };
      }

      const origin: 'ai_extracted' | 'demo_sample' =
        source === 'demo_sample' ? 'demo_sample' : 'ai_extracted';

      const latestGps = lastGpsSnapshotRef.current;
      if (latestGps?.geo && source !== 'demo_sample') {
        if (mentionedVillage && isDifferentMentionedLocation(latestGps.geo, mentionedVillage)) {
          // Keep GPS-derived location as primary and ask the user to confirm which location to report
          setLocationConflict({
            gpsLabel: formatReverseGeocodeSummary(latestGps.geo),
            mentionedVillage,
            mentionedLandmark,
          });
          setConfirmedLocation(null);
        } else if (mentionedLandmark && !latestGps.geo.roadOrLandmark) {
          // Same locality (or no village mentioned): enrich missing landmark without overwriting GPS fields
          setLandmark((prev) => (prev.trim() ? prev : mentionedLandmark));
          setConfirmedLocation(null);
        }
      } else if (mentionedVillage || mentionedLandmark) {
        setLocationConflict(null);
        applyMentionedLocationToForm(mentionedVillage || null, mentionedLandmark || null, origin);
      }

      if (ext.severitySuggested) {
        setUrgency(ext.severitySuggested);
      }
      if (ext.descriptionSummaryEn) {
        setDescriptionNote(ext.descriptionSummaryEn);
      }
      if (ext.descriptionSummaryHi) {
        setDescriptionHiNote(ext.descriptionSummaryHi);
      }

      setAiClassification({
        aiCategoryLabel: ext.aiCategoryLabel,
        priorityLevel: ext.priorityLevel,
        rationale: ext.priorityRationale,
        riskIndicators: ext.riskIndicators,
        model: 'Gemini AI Intake',
      });

      setVoiceState('speaking');
      speakBilingualReply(response.replyHi, response.replyEn, () => {
        setVoiceState(response.readyToSubmit ? 'completed' : 'ready');
      });
    } catch (err) {
      setVoiceState('ready');
      // Keep captured voice/text message in the description draft so user input is never lost
      if (source !== 'demo_sample') {
        setDescriptionNote((prev) => (prev.trim() ? prev : trimmed));
      }
      const baseMsg =
        err instanceof Error ? err.message : 'Unable to reach Gemini Voice AI.';
      setAiError(
        `${baseMsg} Your message was saved in the transcript${source !== 'text' ? ' and description draft' : ''} so you can still confirm your location and submit manually.`
      );
    }
  };

  const transcribeRecordedAudio = async (
    base64: string,
    mimeType: string,
    lang: 'en' | 'hi' | 'mwr'
  ) => {
    setVoiceState('transcribing');
    setListeningHint('Transcribing recorded audio with Gemini AI...');
    setMicError('');
    setShowAudioFallbackOffer(false);
    try {
      const result = await requestAudioTranscription({
        audioBase64: base64,
        mimeType,
        language: lang,
      });
      const spoken = (result.transcript || '').trim();
      setLastRecordedAudio(null);
      setListeningHint('');
      setVoiceState('ready');

      if (!spoken) {
        setMicError(
          'No intelligible speech was detected in the recording. Check that your microphone is not muted, speak clearly, or type your report below.'
        );
        return;
      }

      const existing = textMessageRef.current.trim();
      const merged = [existing, spoken].filter(Boolean).join(' ');
      setTextMessage(merged);
      setTranscriptDraftSource('audio');
    } catch (err) {
      setLastRecordedAudio({ base64, mimeType, lang });
      setListeningHint('');
      setVoiceState('ready');
      const msg = err instanceof Error ? err.message : 'Audio transcription failed.';
      setMicError(`${msg} You can retry transcription below or type your report directly.`);
    }
  };

  const startLiveAudioMeter = (stream: MediaStream) => {
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      audioContextRef.current = ctx;
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 64;
      analyser.smoothingTimeConstant = 0.7;
      source.connect(analyser);
      const data = new Uint8Array(analyser.frequencyBinCount);

      const sample = () => {
        if (!audioContextRef.current) return;
        analyser.getByteFrequencyData(data);
        const bars = WAVE_BARS.map((_, idx) => {
          const bin = Math.min(data.length - 1, Math.floor((idx / WAVE_BARS.length) * data.length));
          return Math.max(0.18, Math.min(1, data[bin] / 180));
        });
        setAudioLevels(bars);
        levelRafRef.current = requestAnimationFrame(sample);
      };
      levelRafRef.current = requestAnimationFrame(sample);
    } catch {
      // Ignore Web Audio API errors; recording still proceeds without live level bars
    }
  };

  const startAudioRecordingFallback = async () => {
    if (sessionStartingRef.current || mediaRecorderRef.current || recognitionRef.current) {
      return;
    }

    if (typeof window !== 'undefined' && window.isSecureContext === false) {
      setMicPermissionState('denied');
      setMicError(
        'Microphone access requires a secure HTTPS connection (or localhost). Please type your report below.'
      );
      return;
    }

    if (!isFeatureAllowedByPolicy('microphone')) {
      setMicPermissionState('denied');
      setMicError(
        'Microphone access is blocked by this embedded frame policy. Refresh the preview, open the app in a new tab, or type your report below.'
      );
      return;
    }

    if (!isMediaRecorderSupported()) {
      setMicError(
        'Audio recording is not supported in this browser. Please type your report in the text box below.'
      );
      return;
    }

    if (!geminiConfigured) {
      setMicError(
        'Gemini audio transcription is currently unavailable on the server. Please type your report in the text box below.'
      );
      return;
    }

    const requestId = activeMicRequestIdRef.current + 1;
    activeMicRequestIdRef.current = requestId;
    sessionStartingRef.current = true;
    discardAudioRef.current = false;
    audioChunksRef.current = [];
    setMicError('');
    setShowAudioFallbackOffer(false);
    setLastRecordedAudio(null);
    setListeningHint('');
    setVoiceState('requesting');

    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
    } catch (err) {
      sessionStartingRef.current = false;
      if (activeMicRequestIdRef.current !== requestId) return;
      const mapped = mapMediaDeviceError(err);
      setMicPermissionState(mapped.permissionState);
      setVoiceState('ready');
      setMicError(mapped.message);
      return;
    }

    if (activeMicRequestIdRef.current !== requestId || discardAudioRef.current) {
      for (const track of stream.getTracks()) {
        try {
          track.stop();
        } catch {
          // Ignore
        }
      }
      sessionStartingRef.current = false;
      return;
    }

    mediaStreamRef.current = stream;
    const chosenMime = pickSupportedAudioMimeType();

    try {
      const recorder = chosenMime
        ? new MediaRecorder(stream, { mimeType: chosenMime })
        : new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (event: BlobEvent) => {
        if (event.data && event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      recorder.onstart = () => {
        sessionStartingRef.current = false;
        if (discardAudioRef.current) {
          try {
            recorder.stop();
          } catch {
            // Ignore
          }
          return;
        }
        recordingStartedAtRef.current = Date.now();
        setMicPermissionState('granted');
        setActiveCaptureMode('audio');
        setVoiceState('listening');
        setListeningHint('Recording audio — tap Stop when finished to transcribe with Gemini.');
        startLiveAudioMeter(stream);
        startRecordingTimer(() => {
          if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
            mediaRecorderRef.current.stop();
          }
        });
      };

      recorder.onerror = () => {
        sessionStartingRef.current = false;
        mediaRecorderRef.current = null;
        audioChunksRef.current = [];
        stopRecordingTimer();
        releaseMediaStream();
        setListeningHint('');
        setVoiceState('ready');
        setMicError(
          'Audio recording encountered an error. Please try again or type your report below.'
        );
      };

      recorder.onstop = async () => {
        sessionStartingRef.current = false;
        mediaRecorderRef.current = null;
        stopRecordingTimer();
        releaseMediaStream();

        const shouldDiscard = discardAudioRef.current;
        const chunks = audioChunksRef.current;
        audioChunksRef.current = [];

        if (shouldDiscard) {
          setListeningHint('');
          setVoiceState('ready');
          return;
        }

        const durationMs = Date.now() - recordingStartedAtRef.current;
        const normalizedMime = normalizeAudioMimeType(recorder.mimeType || chosenMime);
        const blob = new Blob(chunks, { type: normalizedMime });

        if (durationMs < 400 || blob.size < 400) {
          setListeningHint('');
          setVoiceState('ready');
          setMicError(
            'Recording was too short or empty. Tap the microphone, speak for at least one second, then tap Stop.'
          );
          return;
        }

        if (blob.size > MAX_AUDIO_BYTES) {
          setListeningHint('');
          setVoiceState('ready');
          setMicError(
            'Recording exceeded the 6 MB size limit. Please record a shorter clip or type your report below.'
          );
          return;
        }

        try {
          const base64 = await blobToBase64(blob);
          const lang: 'en' | 'hi' | 'mwr' = speechLangRef.current === 'hi-IN' ? 'hi' : 'en';
          await transcribeRecordedAudio(base64, normalizedMime, lang);
        } catch (err) {
          setListeningHint('');
          setVoiceState('ready');
          setMicError(
            err instanceof Error
              ? err.message
              : 'Could not prepare recorded audio. Please type your report below.'
          );
        }
      };

      recorder.start(250);
    } catch {
      sessionStartingRef.current = false;
      mediaRecorderRef.current = null;
      releaseMediaStream();
      setVoiceState('ready');
      setMicError(
        'Could not initialize audio recorder in this browser. Please type your report below.'
      );
    }
  };

  const startSpeechRecognitionSession = (isAutoRestart = false) => {
    const RecognitionCtor = getSpeechRecognitionConstructor();
    if (!RecognitionCtor) {
      setVoiceState('ready');
      setMicError(
        mediaRecorderSupported
          ? 'Live browser speech recognition is not supported here. Switching to Record Audio (AI) is recommended, or type your report below.'
          : 'Live browser speech recognition is not supported in this browser. Please type your report in the text box below.'
      );
      if (mediaRecorderSupported) setShowAudioFallbackOffer(true);
      return;
    }

    if (sessionStartingRef.current || recognitionRef.current || mediaRecorderRef.current) {
      return;
    }

    clearSilenceRestartTimer();
    sessionStartingRef.current = true;

    if (!isAutoRestart) {
      userStoppedRef.current = false;
      discardRecognitionRef.current = false;
      hadFatalRecognitionErrorRef.current = false;
      silentRestartCountRef.current = 0;
      sessionBaseTextRef.current = textMessageRef.current.trim();
      sessionAccumulatedRef.current = '';
      sessionCurrentFinalRef.current = '';
      sessionCurrentInterimRef.current = '';
      setInterimSpeech('');
      setMicError('');
      setShowAudioFallbackOffer(false);
      setLastRecordedAudio(null);
      setListeningHint('');
    }

    try {
      // Start SpeechRecognition directly on the click gesture without opening/closing getUserMedia first,
      // preventing device-release races that frequently cause false "no-speech" failures in Chrome.
      const recognition = new RecognitionCtor();
      recognition.lang = speechLangRef.current;
      recognition.interimResults = true;
      recognition.continuous = true;
      recognition.maxAlternatives = 1;

      recognition.onstart = () => {
        sessionStartingRef.current = false;
        if (discardRecognitionRef.current) {
          try {
            if (recognition.abort) recognition.abort();
            else recognition.stop();
          } catch {
            // Ignore
          }
          return;
        }
        setMicError('');
        setMicPermissionState('granted');
        setActiveCaptureMode('speech');
        setVoiceState('listening');
        startRecordingTimer();
      };

      recognition.onresult = (event) => {
        if (discardRecognitionRef.current) return;
        silentRestartCountRef.current = 0;
        setListeningHint('');

        let finals = '';
        let interim = '';
        for (let i = 0; i < event.results.length; i += 1) {
          const result = event.results[i];
          const text = result[0]?.transcript || '';
          if (result.isFinal) {
            finals += `${text} `;
          } else {
            interim += `${text} `;
          }
        }

        sessionCurrentFinalRef.current = finals.trim();
        sessionCurrentInterimRef.current = interim.trim();

        const liveSpoken = [
          sessionAccumulatedRef.current,
          sessionCurrentFinalRef.current,
          sessionCurrentInterimRef.current,
        ]
          .filter(Boolean)
          .join(' ');
        setInterimSpeech(liveSpoken);

        if (liveSpoken) {
          const draft = [sessionBaseTextRef.current, liveSpoken].filter(Boolean).join(' ');
          setTextMessage(draft);
          setTranscriptDraftSource('speech');
        }
      };

      recognition.onerror = (event) => {
        sessionStartingRef.current = false;
        if (discardRecognitionRef.current) return;

        // Do not immediately terminate on a brief silence pause; allow onend to keep listening
        if (event.error === 'no-speech') {
          if (!userStoppedRef.current && silentRestartCountRef.current < MAX_SILENT_SPEECH_RESTARTS) {
            setListeningHint('Still listening — speak clearly or tap Stop when finished.');
            return;
          }
          hadFatalRecognitionErrorRef.current = true;
          userStoppedRef.current = true;
          stopRecordingTimer();
          setListeningHint('');
          setInterimSpeech('');
          setVoiceState('ready');
          const hasSpoken = Boolean(
            sessionAccumulatedRef.current ||
              sessionCurrentFinalRef.current ||
              sessionCurrentInterimRef.current
          );
          if (!hasSpoken) {
            setMicError(
              'No speech was detected by browser speech recognition. Try switching to Record Audio (AI) below, speak closer to your microphone, or type your report.'
            );
            if (mediaRecorderSupported) setShowAudioFallbackOffer(true);
          }
          return;
        }

        if (event.error === 'aborted' && (userStoppedRef.current || discardRecognitionRef.current)) {
          return;
        }

        hadFatalRecognitionErrorRef.current = true;
        userStoppedRef.current = true;
        stopRecordingTimer();
        setListeningHint('');
        setInterimSpeech('');
        setVoiceState('ready');

        const mapped = mapSpeechRecognitionError(event.error);
        if (mapped.isDenied) {
          setMicPermissionState('denied');
        }
        setMicError(mapped.message);

        if (
          mediaRecorderSupported &&
          ['network', 'service-not-allowed', 'language-not-supported', 'audio-capture'].includes(
            event.error
          )
        ) {
          setShowAudioFallbackOffer(true);
        }
      };

      recognition.onend = () => {
        sessionStartingRef.current = false;
        recognitionRef.current = null;

        const segment = [sessionCurrentFinalRef.current, sessionCurrentInterimRef.current]
          .filter(Boolean)
          .join(' ');
        if (segment) {
          sessionAccumulatedRef.current = [sessionAccumulatedRef.current, segment]
            .filter(Boolean)
            .join(' ');
        }
        sessionCurrentFinalRef.current = '';
        sessionCurrentInterimRef.current = '';

        if (discardRecognitionRef.current) {
          stopRecordingTimer();
          setInterimSpeech('');
          setListeningHint('');
          setVoiceState((prev) =>
            prev === 'listening' || prev === 'requesting' ? 'ready' : prev
          );
          return;
        }

        if (hadFatalRecognitionErrorRef.current) {
          stopRecordingTimer();
          setInterimSpeech('');
          setListeningHint('');
          return;
        }

        // Keep listening across short browser pauses until the user clicks Stop
        if (!userStoppedRef.current) {
          if (!segment) {
            silentRestartCountRef.current += 1;
          }
          if (silentRestartCountRef.current > MAX_SILENT_SPEECH_RESTARTS) {
            userStoppedRef.current = true;
            stopRecordingTimer();
            setInterimSpeech('');
            setListeningHint('');
            setVoiceState('ready');
            if (sessionAccumulatedRef.current) {
              const draft = [sessionBaseTextRef.current, sessionAccumulatedRef.current]
                .filter(Boolean)
                .join(' ');
              setTextMessage(draft);
              setTranscriptDraftSource('speech');
            } else {
              setMicError(
                'No speech was detected by browser speech recognition. Try switching to Record Audio (AI) below, speak closer to your microphone, or type your report.'
              );
              if (mediaRecorderSupported) setShowAudioFallbackOffer(true);
            }
            return;
          }

          setListeningHint('Still listening — speak clearly or tap Stop when finished.');
          silenceRestartTimerRef.current = setTimeout(() => {
            if (!userStoppedRef.current && !discardRecognitionRef.current) {
              startSpeechRecognitionSession(true);
            }
          }, 200);
          return;
        }

        // User explicitly tapped Stop: keep transcript in the editable text box (do not auto-send)
        stopRecordingTimer();
        setInterimSpeech('');
        setListeningHint('');
        setVoiceState('ready');

        const captured = sessionAccumulatedRef.current.trim();
        if (captured) {
          const draft = [sessionBaseTextRef.current, captured].filter(Boolean).join(' ');
          setTextMessage(draft);
          setTranscriptDraftSource('speech');
        } else {
          setMicError(
            'No speech was detected before recording stopped. Tap the microphone, wait for the red REC indicator, try Record Audio (AI), or type your report below.'
          );
          if (mediaRecorderSupported) setShowAudioFallbackOffer(true);
        }
      };

      recognitionRef.current = recognition;
      if (!isAutoRestart) {
        setVoiceState('requesting');
      }
      recognition.start();
    } catch (err) {
      sessionStartingRef.current = false;
      recognitionRef.current = null;
      stopRecordingTimer();
      setVoiceState('ready');
      const errName = (err as { name?: string })?.name;
      if (errName === 'NotAllowedError' || errName === 'SecurityError') {
        setMicPermissionState('denied');
        setMicError(
          'Microphone permission was denied. Allow microphone access in browser settings and retry, or type your report below.'
        );
      } else {
        setMicError(
          'Could not start voice recording in this browser. Try Record Audio (AI) or type your report below.'
        );
        if (mediaRecorderSupported) setShowAudioFallbackOffer(true);
      }
    }
  };

  const handleCancelRecording = () => {
    const wasSpeech = activeCaptureMode === 'speech' || recognitionRef.current !== null;
    abortAllVoiceCapture();
    if (wasSpeech) {
      setTextMessage(sessionBaseTextRef.current);
      setTranscriptDraftSource('none');
    }
    setInterimSpeech('');
    setListeningHint('');
    setVoiceState('ready');
  };

  const handleToggleListening = async () => {
    if (voiceState === 'processing' || voiceState === 'transcribing') {
      return;
    }

    setAiError('');
    setAutoPlayingDemo(false);

    // Cancel an in-flight permission prompt request
    if (voiceState === 'requesting') {
      abortAllVoiceCapture();
      setVoiceState('ready');
      setListeningHint('');
      return;
    }

    // Stop active recording so recognized speech or recorded audio is finalized
    if (voiceState === 'listening') {
      clearSilenceRestartTimer();
      if (activeCaptureMode === 'audio' && mediaRecorderRef.current) {
        if (mediaRecorderRef.current.state === 'recording') {
          try {
            mediaRecorderRef.current.stop();
          } catch {
            abortAllVoiceCapture();
            setVoiceState('ready');
          }
        }
        return;
      }

      userStoppedRef.current = true;
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch {
          recognitionRef.current = null;
          stopRecordingTimer();
          setVoiceState('ready');
        }
      } else {
        // Stopped during the 200ms pause-restart gap
        stopRecordingTimer();
        setInterimSpeech('');
        setListeningHint('');
        setVoiceState('ready');
        const captured = sessionAccumulatedRef.current.trim();
        if (captured) {
          setTextMessage([sessionBaseTextRef.current, captured].filter(Boolean).join(' '));
          setTranscriptDraftSource('speech');
        }
      }
      return;
    }

    // Interrupt assistant playback if user taps mic while speaking
    if (voiceState === 'speaking') {
      clearSpeechFallbackTimer();
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    }

    setMicError('');
    setShowAudioFallbackOffer(false);

    if (typeof window !== 'undefined' && window.isSecureContext === false) {
      setMicPermissionState('denied');
      setMicError(
        'Microphone access requires a secure HTTPS connection (or localhost). Please type your report below.'
      );
      return;
    }

    if (!isFeatureAllowedByPolicy('microphone')) {
      setMicPermissionState('denied');
      setMicError(
        'Microphone access is blocked by this embedded frame policy. Refresh the preview, open the app in a new tab, or type your report below.'
      );
      return;
    }

    if (captureMode === 'audio' || !speechSupported) {
      if (captureMode !== 'audio') setCaptureMode('audio');
      await startAudioRecordingFallback();
      return;
    }

    startSpeechRecognitionSession(false);
  };

  const handleSwitchToAudioFallback = () => {
    abortAllVoiceCapture();
    setVoiceState('ready');
    setCaptureMode('audio');
    setMicError('');
    setShowAudioFallbackOffer(false);
    setListeningHint('');
    void startAudioRecordingFallback();
  };

  const handleManualAiClassify = async () => {
    const fallbackLocationText = [landmark.trim(), effectiveVillage].filter(Boolean).join(', ');
    if (!descriptionNote.trim() && !fallbackLocationText) {
      setAiError(
        'Enter an incident description or select a village and landmark before running AI classification.'
      );
      return;
    }
    const textToClassify = descriptionNote.trim() || `${category} near ${fallbackLocationText}`;
    setAiError('');
    setClassifyingManual(true);
    try {
      const res = await requestIncidentClassification({
        description: textToClassify,
        village: effectiveVillage || undefined,
        locationDetail: landmark.trim() || undefined,
        speciesSuspected,
        reportMode,
      });
      setCategory(res.incidentType);
      setUrgency(res.severitySuggested);
      setAiClassification({
        aiCategoryLabel: res.aiCategoryLabel,
        priorityLevel: res.priorityLevel,
        criteriaMatched: res.criteriaMatched,
        rationale: res.rationale,
        model: 'Gemini AI Classifier',
      });
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Unable to classify incident with Gemini.');
    } finally {
      setClassifyingManual(false);
    }
  };

  const handleReportModeChange = (mode: ReportMode) => {
    setReportMode(mode);
    if (mode === 'sos') {
      setUrgency('Urgent');
    } else {
      setUrgency('Standard');
    }
  };

  const handleStartScriptedDemo = () => {
    setAiError('');
    setMicError('');
    setSubmittedIncidentId(null);
    setScriptedVisibleLines(1);
    setTranscript(SCRIPTED_VOICE_CONVERSATION.slice(0, 1));
    setAutoPlayingDemo(true);
  };

  const handleNextScriptedTurn = () => {
    setAutoPlayingDemo(false);
    if (scriptedVisibleLines < SCRIPTED_VOICE_CONVERSATION.length) {
      const next = scriptedVisibleLines + 1;
      const speaker = SCRIPTED_VOICE_CONVERSATION[next - 1]?.speaker;
      setVoiceState(
        next === SCRIPTED_VOICE_CONVERSATION.length
          ? 'completed'
          : speaker === 'caller'
            ? 'listening'
            : 'speaking'
      );
      setScriptedVisibleLines(next);
      setTranscript(SCRIPTED_VOICE_CONVERSATION.slice(0, next));
      if (next === SCRIPTED_VOICE_CONVERSATION.length) {
        setVillageSelection('Gogunda');
        setCustomVillage('');
        setLandmark('Near Kherwara Stone Wall, Sector 4 (Demo Sample)');
        setLocationOrigin('demo_sample');
        setConfirmedLocation(null);
        setCategory('Leopard Sighting');
        setUrgency('Urgent');
        setDescriptionNote(
          'Demo sample: Leopard spotted near goat enclosure by Kherwara stone wall; perimeter lights turned on.'
        );
      }
    } else {
      setVoiceState('completed');
    }
  };

  const handleRetryReset = () => {
    abortAllVoiceCapture();
    hadFatalRecognitionErrorRef.current = false;
    sessionAccumulatedRef.current = '';
    sessionCurrentFinalRef.current = '';
    sessionCurrentInterimRef.current = '';
    sessionBaseTextRef.current = '';
    clearSpeechFallbackTimer();
    setAutoPlayingDemo(false);
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setVoiceState('ready');
    setScriptedVisibleLines(0);
    setTranscript([INITIAL_ASSISTANT_GREETING]);
    setInterimSpeech('');
    setListeningHint('');
    setTextMessage('');
    setTranscriptDraftSource('none');
    setMicError('');
    setShowAudioFallbackOffer(false);
    setLastRecordedAudio(null);
    setAiError('');
    setAiClassification(undefined);
    setMissingFields([]);
    setUsedGeminiIntake(false);
    aiMentionedLocationRef.current = null;
    setLocationConflict(null);
    if (locationOrigin === 'demo_sample' || locationOrigin === 'ai_extracted') {
      setVillageSelection('');
      setCustomVillage('');
      setLandmark('');
      setLocationOrigin('none');
      setConfirmedLocation(null);
    }
    setLocationValidationError('');
    setValidationError('');
    setSubmitError('');
  };

  const handleDetectLocation = async () => {
    const reqId = geocodeRequestIdRef.current + 1;
    geocodeRequestIdRef.current = reqId;
    const previousOrigin = locationOriginRef.current;

    setDetectingGps(true);
    setGeocoding(false);
    setConfirmedLocation(null);
    setLocationConflict(null);
    setNumericCoords({ lat: null, lng: null });
    setAccuracyMeters(null);
    setGpsCoordsLabel('');
    setGpsError('');
    setGeocodeResult(null);
    setGeocodeNotice('');
    setGeocodeError('');
    setManualCoordError('');
    setLocationValidationError('');
    setValidationError('');

    try {
      const result = await requestCurrentLocation();
      if (geocodeRequestIdRef.current !== reqId) return;
      setGpsPermissionState(result.permissionState);

      if (!result.ok) {
        lastGpsSnapshotRef.current = null;
        setNumericCoords({ lat: null, lng: null });
        setAccuracyMeters(null);
        setGpsSource('unavailable');
        setGpsCoordsLabel('');
        setGpsError(result.message);
        return;
      }

      // Preserve the exact real GPS reading before and regardless of reverse geocoding outcome
      setNumericCoords({ lat: result.lat, lng: result.lng });
      setAccuracyMeters(result.accuracyMeters);
      setGpsSource('device_gps');
      setGpsCoordsLabel(result.formatted);
      setGpsError('');
      setDetectingGps(false);

      // Step 2: Reverse-geocode coordinates via backend service (never invents place names)
      setGeocoding(true);
      const geoRes = await requestReverseGeocode(result.lat, result.lng);
      if (geocodeRequestIdRef.current !== reqId) return;
      setGeocoding(false);

      if (!geoRes.ok) {
        lastGpsSnapshotRef.current = {
          lat: result.lat,
          lng: result.lng,
          accuracyMeters: result.accuracyMeters,
          formatted: result.formatted,
          geo: null,
        };
        setGeocodeError(geoRes.error);
        return;
      }

      const geo = geoRes.location;
      lastGpsSnapshotRef.current = {
        lat: result.lat,
        lng: result.lng,
        accuracyMeters: result.accuracyMeters,
        formatted: result.formatted,
        geo,
      };
      setGeocodeResult(geo);
      applyReverseGeocodeToForm(geo, previousOrigin);

      const mentioned = aiMentionedLocationRef.current;
      if (mentioned?.village && isDifferentMentionedLocation(geo, mentioned.village)) {
        setLocationConflict({
          gpsLabel: formatReverseGeocodeSummary(geo),
          mentionedVillage: mentioned.village,
          mentionedLandmark: mentioned.landmark,
        });
      }
    } finally {
      if (geocodeRequestIdRef.current === reqId) {
        setDetectingGps(false);
        setGeocoding(false);
      }
    }
  };

  const handleUseGpsConflictChoice = () => {
    const snap = lastGpsSnapshotRef.current;
    if (snap) {
      setNumericCoords({ lat: snap.lat, lng: snap.lng });
      setAccuracyMeters(snap.accuracyMeters);
      setGpsSource('device_gps');
      setGpsCoordsLabel(snap.formatted);
      if (snap.geo) {
        setGeocodeResult(snap.geo);
        applyReverseGeocodeToForm(snap.geo, 'gps_geocoded');
      }
    }
    setLocationConflict(null);
    setConfirmedLocation(null);
  };

  const handleUseMentionedConflictChoice = () => {
    if (!locationConflict) return;
    // Clear device GPS pin so coordinates from another city/village are not attached to the mentioned site
    setNumericCoords({ lat: null, lng: null });
    setAccuracyMeters(null);
    setGpsSource('village_reference');
    setGpsCoordsLabel('');
    setGeocodeResult(null);
    setGeocodeNotice(
      'Switched to the location mentioned in your report (device GPS coordinates were cleared to avoid mismatch). Verify details and click Confirm Location.'
    );
    setGeocodeError('');
    setCityOrTown('');
    setDistrict('');
    setStateName('');
    setPostalCode('');
    applyMentionedLocationToForm(
      locationConflict.mentionedVillage || null,
      locationConflict.mentionedLandmark || null,
      'ai_extracted'
    );
    setLocationConflict(null);
    setConfirmedLocation(null);
  };

  const handleApplyManualCoords = () => {
    geocodeRequestIdRef.current += 1;
    setGeocoding(false);
    setManualCoordError('');
    setLocationValidationError('');
    const parsed = parseManualCoordinates(manualLatInput, manualLngInput);
    if (!parsed.ok) {
      setManualCoordError(parsed.error);
      return;
    }
    setNumericCoords({ lat: parsed.lat, lng: parsed.lng });
    setAccuracyMeters(null);
    setGpsSource('manual_coordinates');
    setGpsCoordsLabel(`${formatCoordinates(parsed.lat, parsed.lng)} (Manual Coordinates)`);
    setGpsError('');
    setGeocodeError('');
    setConfirmedLocation(null);
  };

  const handleClearCoordinates = () => {
    geocodeRequestIdRef.current += 1;
    lastGpsSnapshotRef.current = null;
    setGeocoding(false);
    setNumericCoords({ lat: null, lng: null });
    setAccuracyMeters(null);
    setGpsSource('unavailable');
    setGpsCoordsLabel('');
    setManualLatInput('');
    setManualLngInput('');
    setManualCoordError('');
    setGpsError('');
    setGeocodeResult(null);
    setGeocodeNotice('');
    setGeocodeError('');
    setLocationConflict(null);
    setConfirmedLocation(null);
  };

  const handleConfirmLocation = () => {
    setLocationValidationError('');
    setValidationError('');

    if (locationConflict) {
      setLocationValidationError(
        'Please choose whether to report your GPS device location or the location mentioned in your message first.'
      );
      setConfirmedLocation(null);
      return;
    }

    if (!effectiveVillage) {
      setLocationValidationError(
        villageSelection === OTHER_VILLAGE_VALUE
          ? 'Please enter your village or locality name before confirming location.'
          : 'Please select a village or locality before confirming location.'
      );
      setConfirmedLocation(null);
      return;
    }

    if (!landmark.trim()) {
      setLocationValidationError(
        'Please enter a nearby landmark or trail before confirming location.'
      );
      setConfirmedLocation(null);
      return;
    }

    if (locationMode === 'manual' && (manualLatInput.trim() || manualLngInput.trim())) {
      const parsed = parseManualCoordinates(manualLatInput, manualLngInput);
      if (!parsed.ok) {
        setManualCoordError(parsed.error);
        setLocationValidationError(
          'Fix or clear the manual coordinates above before confirming location.'
        );
        setConfirmedLocation(null);
        return;
      }
      if (
        gpsSource !== 'manual_coordinates' ||
        numericCoords.lat !== parsed.lat ||
        numericCoords.lng !== parsed.lng
      ) {
        setLocationValidationError(
          'Click "Apply Manual Coordinates" to include your typed coordinates, or clear them before confirming.'
        );
        setConfirmedLocation(null);
        return;
      }
    }

    const hasRealCoords =
      numericCoords.lat !== null &&
      numericCoords.lng !== null &&
      (gpsSource === 'device_gps' || gpsSource === 'manual_coordinates');

    const resolvedSource: GpsSource = hasRealCoords
      ? gpsSource
      : gpsError
        ? 'unavailable'
        : 'village_reference';

    setConfirmedLocation({
      village: effectiveVillage,
      landmark: landmark.trim(),
      cityOrTown: cityOrTown.trim() || null,
      district: district.trim() || null,
      state: stateName.trim() || null,
      postalCode: postalCode.trim() || null,
      latitude: hasRealCoords ? numericCoords.lat : null,
      longitude: hasRealCoords ? numericCoords.lng : null,
      accuracyMeters: gpsSource === 'device_gps' ? accuracyMeters : null,
      gpsSource: resolvedSource,
      reverseGeocoded: locationOrigin === 'gps_geocoded',
      isDemoData: locationOrigin === 'demo_sample',
    });
  };

  const handleEndAndSubmit = async () => {
    setAutoPlayingDemo(false);
    setSubmitError('');
    setSubmittedIncidentId(null);

    if (!effectiveVillage) {
      setValidationError('Please select or enter your village and confirm location before submitting.');
      return;
    }
    if (!landmark.trim()) {
      setValidationError('Location details missing: please enter a landmark and confirm location.');
      return;
    }
    if (!confirmedLocation) {
      setValidationError(
        'Location confirmation is mandatory. Please click "Confirm Location" before submitting.'
      );
      return;
    }

    const savedVillage = confirmedLocation.village;
    const savedLandmark = confirmedLocation.landmark;
    const effectiveUrgency = reportMode === 'sos' && urgency === 'Standard' ? 'High' : urgency;
    const summaryText =
      descriptionNote.trim() ||
      `${reportMode === 'sos' ? '[SOS Emergency] ' : '[Routine Sighting] '}Reported from ${savedVillage} (${savedLandmark}). Category: ${category}.`;

    if (dataMode === 'live') {
      if (!isSupabaseConfigured) {
        setSubmitError(
          'Supabase environment variables are not configured. Configure .env or switch to Demo Mode.'
        );
        return;
      }
      if (!authUser) {
        setSubmitError('Please sign in first to submit an incident to the live database.');
        openAuthModal('signin');
        return;
      }

      setValidationError('');
      setSubmitting(true);
      try {
        const created = await createLiveIncident({
          incidentType: category,
          speciesSuspected: speciesSuspected.trim() || undefined,
          description: summaryText,
          severitySuggested: effectiveUrgency,
          village: savedVillage,
          district: confirmedLocation.district || undefined,
          locationDetail: [
            savedLandmark,
            confirmedLocation.cityOrTown &&
            confirmedLocation.cityOrTown.toLowerCase() !== savedVillage.toLowerCase()
              ? confirmedLocation.cityOrTown
              : null,
            confirmedLocation.state || null,
            confirmedLocation.postalCode || null,
          ]
            .filter(Boolean)
            .join(', '),
          latitude: confirmedLocation.latitude,
          longitude: confirmedLocation.longitude,
          gpsSource: confirmedLocation.gpsSource,
          aiClassification,
          voiceTranscript: transcript,
        });
        setVoiceState('completed');
        setSubmittedWasLive(true);
        setSubmittedIncidentId(created.id);
      } catch (err) {
        setSubmitError(
          err instanceof Error ? err.message : 'Database error while saving incident.'
        );
      } finally {
        setSubmitting(false);
      }
      return;
    }

    // Demo Mode submission
    setValidationError('');
    setVoiceState('completed');
    const created = addDemoIncident({
      village: savedVillage,
      district: confirmedLocation.district || undefined,
      locationDetail: [
        savedLandmark,
        confirmedLocation.cityOrTown &&
        confirmedLocation.cityOrTown.toLowerCase() !== savedVillage.toLowerCase()
          ? confirmedLocation.cityOrTown
          : null,
        confirmedLocation.state || null,
        confirmedLocation.postalCode || null,
      ]
        .filter(Boolean)
        .join(', '),
      category,
      speciesSuspected: speciesSuspected.trim() || undefined,
      urgency: effectiveUrgency,
      descriptionEn: summaryText,
      descriptionHi:
        descriptionHiNote.trim() ||
        `${savedVillage} (${savedLandmark}) से ${reportMode === 'sos' ? 'SOS आपातकालीन' : 'सामान्य'} रिपोर्ट। श्रेणी: ${category}।`,
      callerName: callerName || 'Citizen Voice Reporter (Demo)',
      channel: usedGeminiIntake ? 'Gemini AI Voice Intake' : 'Web Voice Prototype',
      latitude: confirmedLocation.latitude,
      longitude: confirmedLocation.longitude,
      gpsSource: confirmedLocation.gpsSource,
      aiClassification,
      transcript,
    });
    setSubmittedWasLive(false);
    setSubmittedIncidentId(created.id);
  };

  const langDisplayLabel = speechLang === 'hi-IN' ? 'Hindi (hi-IN)' : 'English (en-IN)';
  const usingAudioFallback = captureMode === 'audio' || !speechSupported;

  const stateMeta: Record<
    VoiceState,
    { label: string; badgeClass: string; circleClass: string; barClass: string; hint: string }
  > = {
    ready: {
      label: usingAudioFallback
        ? mediaRecorderSupported
          ? `Tap microphone to record audio in ${langDisplayLabel} for Gemini transcription`
          : 'Voice capture unavailable here — type your report below'
        : `Tap microphone to speak in ${langDisplayLabel} (stays open until you tap Stop)`,
      badgeClass: 'bg-[#F6F5EF] text-[#153C32] border-[#153C32]/20',
      circleClass: 'bg-[#153C32] text-white border-[#D9E5DC]',
      barClass: 'bg-[#153C32] opacity-30',
      hint: usingAudioFallback
        ? mediaRecorderSupported
          ? 'Ready — Audio Recording → Gemini AI Transcription'
          : 'Ready — Type your report below'
        : geminiConfigured
          ? 'Ready — Tap microphone or type your report'
          : 'Ready — Speech & text input ready (AI intake currently offline)',
    },
    requesting: {
      label: 'Requesting microphone permission — tap Allow in your browser prompt...',
      badgeClass: 'bg-[#E7A64B]/20 text-[#7A4B08] border-[#E7A64B]',
      circleClass: 'bg-[#D9E5DC] text-[#153C32] border-[#E7A64B] ring-4 ring-[#E7A64B]/25',
      barClass: 'bg-[#E7A64B]/60',
      hint: 'Waiting for microphone permission (tap again to cancel)',
    },
    listening: {
      label:
        activeCaptureMode === 'audio'
          ? `Recording audio in ${langDisplayLabel} — tap Stop when finished`
          : `Listening in ${langDisplayLabel} — tap Stop when finished to review & send`,
      badgeClass: 'bg-[#912018] text-white border-[#912018]',
      circleClass: 'bg-[#912018] text-white border-[#E7A64B] ring-4 ring-[#912018]/25',
      barClass: 'bg-[#912018]',
      hint:
        activeCaptureMode === 'audio'
          ? `REC · ${formatDurationSeconds(recordingSeconds)} (Audio)`
          : `REC · ${formatDurationSeconds(recordingSeconds)} (Live Speech)`,
    },
    transcribing: {
      label: `Transcribing your ${langDisplayLabel} recording with Gemini AI...`,
      badgeClass: 'bg-[#D9E5DC] text-[#153C32] border-[#153C32]/30',
      circleClass: 'bg-[#D9E5DC] text-[#153C32] border-[#153C32]/40 ring-4 ring-[#D9E5DC]',
      barClass: 'bg-[#153C32]/55',
      hint: 'Transcribing — Converting recorded audio to text',
    },
    processing: {
      label: 'Analyzing with Gemini AI — Extracting category, location, urgency & risks...',
      badgeClass: 'bg-[#D9E5DC] text-[#153C32] border-[#153C32]/30',
      circleClass: 'bg-[#D9E5DC] text-[#153C32] border-[#153C32]/40 ring-4 ring-[#D9E5DC]',
      barClass: 'bg-[#153C32]/55',
      hint: 'Processing — Structuring report via Gemini AI',
    },
    speaking: {
      label: 'Responding — Bilingual safety guidance & follow-up',
      badgeClass: 'bg-[#E7A64B]/25 text-[#7A4B08] border-[#E7A64B]',
      circleClass: 'bg-[#E7A64B] text-[#202824] border-[#153C32]/25 ring-4 ring-[#E7A64B]/25',
      barClass: 'bg-[#E7A64B]',
      hint: 'Speaking — Playing bilingual guidance response',
    },
    completed: {
      label: 'Intake Complete — Verify location and submit report',
      badgeClass: 'bg-[#166534]/12 text-[#14532D] border-[#166534]/30',
      circleClass: 'bg-[#14532D] text-white border-[#D9E5DC]',
      barClass: 'bg-[#166534] opacity-40',
      hint: 'Completed — Review extracted details & confirm location',
    },
  };

  const currentMeta = stateMeta[voiceState];

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-10 space-y-6">
      <MewariNoticeBanner />

      {/* Header & SOS vs Normal Sighting Switcher */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#153C32]">
            {t.voiceReport.pageTitle}
          </h1>
          <p className="text-sm text-[#202824]/75 mt-1 max-w-3xl">
            Speak in Hindi or English using your microphone (or type below). Gemini AI asks follow-up
            questions and structures your wildlife report automatically.{' '}
            {dataMode === 'live'
              ? 'Submitting saves a real incident record to Supabase PostgreSQL.'
              : 'Currently in Demo Mode (local session storage).'}
          </p>
        </div>

        <div
          role="group"
          aria-label="Select Emergency or Normal Sighting mode"
          className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 shrink-0"
        >
          <button
            type="button"
            onClick={() => handleReportModeChange('sos')}
            className={`px-4 py-2.5 rounded-xl border text-left transition-colors cursor-pointer min-h-[48px] ${
              reportMode === 'sos'
                ? 'bg-[#912018] text-white border-[#912018]'
                : 'bg-white text-[#202824] border-[#202824]/15 hover:bg-[#F6F5EF]'
            }`}
          >
            <span className="flex items-center gap-2 text-xs font-bold">
              <ShieldAlert className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{t.voiceReport.modeSosTitle}</span>
            </span>
            <span
              className={`block text-[11px] mt-0.5 ${
                reportMode === 'sos' ? 'text-white/85' : 'text-[#202824]/65'
              }`}
            >
              {t.voiceReport.modeSosDesc}
            </span>
          </button>

          <button
            type="button"
            onClick={() => handleReportModeChange('sighting')}
            className={`px-4 py-2.5 rounded-xl border text-left transition-colors cursor-pointer min-h-[48px] ${
              reportMode === 'sighting'
                ? 'bg-[#153C32] text-white border-[#153C32]'
                : 'bg-white text-[#202824] border-[#202824]/15 hover:bg-[#F6F5EF]'
            }`}
          >
            <span className="flex items-center gap-2 text-xs font-bold">
              <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{t.voiceReport.modeSightingTitle}</span>
            </span>
            <span
              className={`block text-[11px] mt-0.5 ${
                reportMode === 'sighting' ? 'text-[#D9E5DC]' : 'text-[#202824]/65'
              }`}
            >
              {t.voiceReport.modeSightingDesc}
            </span>
          </button>
        </div>
      </div>

      {/* Live Mode Authentication Notice when signed out */}
      {dataMode === 'live' && !authUser && (
        <div className="bg-white rounded-xl border border-[#153C32]/25 px-4 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-[#202824]/85">
            <strong>Live Backend Mode:</strong>{' '}
            {isSupabaseConfigured
              ? 'Sign in or create a Citizen account to save this report to Supabase.'
              : 'Supabase credentials are not configured yet. Switch to Demo Mode to test without a database.'}
          </p>
          <div className="flex items-center gap-2">
            {isSupabaseConfigured && (
              <button
                type="button"
                onClick={() => openAuthModal('signin')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#153C32] text-white text-xs font-semibold cursor-pointer"
              >
                <LogIn className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Sign In / Register</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setDataMode('demo')}
              className="px-3.5 py-2 rounded-lg bg-[#F6F5EF] border border-[#202824]/15 text-xs font-semibold text-[#153C32] cursor-pointer"
            >
              Use Demo Mode
            </button>
          </div>
        </div>
      )}

      {/* Immediate Safety Guidance Strip */}
      <div
        role="note"
        className={`rounded-xl border px-4 py-3.5 flex items-start gap-3 ${
          reportMode === 'sos'
            ? 'bg-[#912018]/8 border-[#912018]/25 text-[#202824]'
            : 'bg-[#D9E5DC]/50 border-[#153C32]/20 text-[#153C32]'
        }`}
      >
        {reportMode === 'sos' ? (
          <AlertTriangle className="w-5 h-5 text-[#912018] shrink-0 mt-0.5" aria-hidden="true" />
        ) : (
          <ShieldCheck className="w-5 h-5 text-[#153C32] shrink-0 mt-0.5" aria-hidden="true" />
        )}
        <div className="text-xs sm:text-sm leading-relaxed">
          <strong className={reportMode === 'sos' ? 'text-[#912018]' : 'text-[#153C32]'}>
            {reportMode === 'sos' ? 'Immediate Safety Protocol: ' : 'Safety Reminder: '}
          </strong>
          <span>{t.voiceReport.safetyReminder}</span>
        </div>
      </div>

      {submittedIncidentId && (
        <div
          role="status"
          aria-live="polite"
          className="bg-[#D9E5DC] border border-[#153C32]/25 rounded-2xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
        >
          <div className="flex items-start gap-3">
            <CheckCircle2 className="w-6 h-6 text-[#153C32] shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <h2 className="text-base font-bold text-[#153C32]">
                {submittedWasLive
                  ? 'Incident Saved to Supabase Database'
                  : t.voiceReport.submittedTitle}{' '}
                · <span className="font-mono tabular-nums">{submittedIncidentId}</span>
              </h2>
              <p className="text-sm text-[#202824]/85 mt-1">
                {submittedWasLive
                  ? 'Confirmed by server. You can attach field evidence photos in My Reports.'
                  : t.voiceReport.submittedBody}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <Link
              to={`/reports?incident=${encodeURIComponent(submittedIncidentId)}`}
              className="px-4 py-2.5 rounded-lg bg-white text-[#153C32] text-xs font-semibold border border-[#153C32]/20 hover:bg-[#F6F5EF] whitespace-nowrap"
            >
              {t.voiceReport.viewInReportsBtn}
            </Link>
            {(!submittedWasLive || profile?.role === 'ranger') && (
              <Link
                to={`/ranger/incidents/${submittedIncidentId}`}
                className="px-4 py-2.5 rounded-lg bg-[#153C32] text-white text-xs font-semibold hover:bg-[#0F2D25] whitespace-nowrap"
              >
                {t.voiceReport.viewInRangerBtn}
              </Link>
            )}
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left Column: Gemini Voice AI Stage & Interactive Transcript */}
        <div className="lg:col-span-7 space-y-6">
          <div className="bg-white rounded-2xl border border-[#202824]/10 p-6 sm:p-8 flex flex-col items-center text-center">
            <div className="flex flex-wrap items-center justify-center gap-2 mb-4">
              <span
                className={`inline-flex items-center gap-1.5 text-[11px] font-semibold px-3 py-1 rounded-md border ${
                  geminiConfigured
                    ? 'bg-[#D9E5DC]/60 text-[#153C32] border-[#153C32]/20'
                    : 'bg-[#E7A64B]/18 text-[#7A4B08] border-[#E7A64B]/30'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                <span>
                  {geminiConfigured
                    ? 'AI Bilingual Voice Intake Connected'
                    : 'AI Voice Intake Offline (Scripted Fallback Available)'}
                </span>
              </span>

              <button
                type="button"
                onClick={() => {
                  setSpeakRepliesAloud((v) => !v);
                  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
                    window.speechSynthesis.cancel();
                  }
                }}
                className="inline-flex items-center gap-1 text-[11px] font-medium px-2.5 py-1 rounded-md border border-[#202824]/15 bg-[#F6F5EF] text-[#202824]/80 cursor-pointer"
              >
                {speakRepliesAloud ? (
                  <>
                    <Volume2 className="w-3.5 h-3.5 text-[#153C32]" aria-hidden="true" />
                    <span>Voice Replies On</span>
                  </>
                ) : (
                  <>
                    <VolumeX className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Voice Replies Muted</span>
                  </>
                )}
              </button>
            </div>

            {/* Speech language (hi-IN / en-IN) & capture mode selector */}
            <div className="flex flex-wrap items-center justify-center gap-2 mb-4">
              <div
                role="group"
                aria-label="Voice recognition language"
                className="inline-flex rounded-lg border border-[#202824]/15 bg-[#F6F5EF] p-0.5 text-[11px]"
              >
                <button
                  type="button"
                  disabled={voiceState === 'listening' || voiceState === 'transcribing'}
                  onClick={() => setSpeechLang('hi-IN')}
                  className={`px-2.5 py-1 rounded-md font-semibold cursor-pointer disabled:opacity-50 ${
                    speechLang === 'hi-IN'
                      ? 'bg-[#153C32] text-white'
                      : 'text-[#202824]/75 hover:text-[#153C32]'
                  }`}
                >
                  हिन्दी (hi-IN)
                </button>
                <button
                  type="button"
                  disabled={voiceState === 'listening' || voiceState === 'transcribing'}
                  onClick={() => setSpeechLang('en-IN')}
                  className={`px-2.5 py-1 rounded-md font-semibold cursor-pointer disabled:opacity-50 ${
                    speechLang === 'en-IN'
                      ? 'bg-[#153C32] text-white'
                      : 'text-[#202824]/75 hover:text-[#153C32]'
                  }`}
                >
                  English (en-IN)
                </button>
              </div>

              {(speechSupported || mediaRecorderSupported) && (
                <div
                  role="group"
                  aria-label="Voice capture method"
                  className="inline-flex rounded-lg border border-[#202824]/15 bg-[#F6F5EF] p-0.5 text-[11px]"
                >
                  {speechSupported && (
                    <button
                      type="button"
                      disabled={voiceState === 'listening' || voiceState === 'transcribing'}
                      onClick={() => {
                        setCaptureMode('speech');
                        setMicError('');
                        setShowAudioFallbackOffer(false);
                      }}
                      className={`px-2.5 py-1 rounded-md font-semibold cursor-pointer disabled:opacity-50 ${
                        captureMode === 'speech'
                          ? 'bg-white text-[#153C32] shadow-xs'
                          : 'text-[#202824]/70 hover:text-[#153C32]'
                      }`}
                    >
                      Live Speech
                    </button>
                  )}
                  {mediaRecorderSupported && (
                    <button
                      type="button"
                      disabled={voiceState === 'listening' || voiceState === 'transcribing'}
                      onClick={() => {
                        setCaptureMode('audio');
                        setMicError('');
                        setShowAudioFallbackOffer(false);
                      }}
                      className={`px-2.5 py-1 rounded-md font-semibold cursor-pointer disabled:opacity-50 ${
                        captureMode === 'audio' || !speechSupported
                          ? 'bg-white text-[#153C32] shadow-xs'
                          : 'text-[#202824]/70 hover:text-[#153C32]'
                      }`}
                    >
                      Record Audio (AI)
                    </button>
                  )}
                </div>
              )}
            </div>

            <div
              role="status"
              aria-live="polite"
              className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-lg border text-xs font-semibold mb-5 tabular-nums ${currentMeta.badgeClass}`}
            >
              {voiceState === 'listening' && (
                <span className="w-2.5 h-2.5 rounded-full bg-white animate-pulse" aria-hidden="true" />
              )}
              <span>{currentMeta.hint}</span>
            </div>

            <button
              type="button"
              onClick={() => void handleToggleListening()}
              disabled={voiceState === 'processing' || voiceState === 'transcribing'}
              aria-label={
                voiceState === 'listening'
                  ? 'Stop recording'
                  : voiceState === 'requesting'
                    ? 'Cancel microphone permission request'
                    : usingAudioFallback
                      ? 'Record audio for Gemini transcription'
                      : 'Start voice recognition'
              }
              className={`w-28 h-28 rounded-full flex items-center justify-center transition-all active:scale-95 cursor-pointer border-4 disabled:opacity-60 ${currentMeta.circleClass}`}
            >
              {voiceState === 'speaking' ? (
                <Volume2 className="w-10 h-10" aria-hidden="true" />
              ) : voiceState === 'processing' ||
                voiceState === 'requesting' ||
                voiceState === 'transcribing' ? (
                <Loader2 className="w-10 h-10 animate-spin" aria-hidden="true" />
              ) : voiceState === 'completed' ? (
                <CheckCircle2 className="w-10 h-10" aria-hidden="true" />
              ) : voiceState === 'listening' ? (
                <Square className="w-9 h-9 fill-current" aria-hidden="true" />
              ) : (
                <Mic className="w-10 h-10" aria-hidden="true" />
              )}
            </button>

            <p className="text-sm font-semibold text-[#153C32] mt-4 max-w-md">
              {currentMeta.label}
            </p>

            {voiceState === 'listening' && (
              <div className="mt-2 flex items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() => void handleToggleListening()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#912018] text-white text-xs font-semibold hover:bg-[#7A1A14] cursor-pointer"
                >
                  <Square className="w-3 h-3 fill-current" aria-hidden="true" />
                  <span>{activeCaptureMode === 'audio' ? 'Stop & Transcribe' : 'Stop Listening'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleCancelRecording}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white border border-[#202824]/20 text-xs font-medium text-[#202824] hover:bg-[#F6F5EF] cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Cancel</span>
                </button>
              </div>
            )}

            {listeningHint && (
              <p className="mt-2 text-xs text-[#7A4B08] font-medium max-w-md">{listeningHint}</p>
            )}

            {interimSpeech && voiceState === 'listening' && (
              <p className="mt-2 text-xs italic text-[#153C32] bg-[#D9E5DC]/50 px-3 py-1.5 rounded-lg max-w-md">
                “{interimSpeech}”
              </p>
            )}

            {/* Animated Waveform Visual (real analyser levels in audio recording mode) */}
            <div aria-hidden="true" className="h-12 flex items-center justify-center gap-1.5 mt-4 px-4">
              {WAVE_BARS.map((heightFactor, idx) => {
                const liveLevel =
                  voiceState === 'listening' && audioLevels ? audioLevels[idx] : null;
                const isAnimating =
                  liveLevel === null &&
                  (voiceState === 'listening' ||
                    voiceState === 'speaking' ||
                    voiceState === 'processing' ||
                    voiceState === 'transcribing');
                const barHeight =
                  liveLevel !== null
                    ? `${Math.max(8, Math.round(liveLevel * 40))}px`
                    : voiceState === 'listening' || voiceState === 'speaking'
                      ? `${Math.round(heightFactor * 38)}px`
                      : voiceState === 'processing' ||
                          voiceState === 'requesting' ||
                          voiceState === 'transcribing'
                        ? `${Math.round(heightFactor * 20)}px`
                        : '8px';
                return (
                  <span
                    key={idx}
                    style={{
                      height: barHeight,
                      animationDelay: `${idx * 75}ms`,
                    }}
                    className={`w-1.5 rounded-full transition-all duration-150 ${currentMeta.barClass} ${
                      isAnimating ? 'voice-bar' : ''
                    }`}
                  />
                );
              })}
            </div>

            {micError && (
              <div
                role="alert"
                className="mt-4 w-full text-left p-3 rounded-xl bg-[#912018]/10 border border-[#912018]/25 text-xs text-[#912018] font-medium leading-relaxed space-y-2"
              >
                <p>{micError}</p>
                <div className="flex flex-wrap items-center gap-2">
                  {showAudioFallbackOffer && mediaRecorderSupported && geminiConfigured && (
                    <button
                      type="button"
                      onClick={handleSwitchToAudioFallback}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#153C32] text-white text-[11px] font-semibold hover:bg-[#0F2D25] cursor-pointer"
                    >
                      <Mic className="w-3 h-3" aria-hidden="true" />
                      <span>Switch & Record Audio (Gemini AI)</span>
                    </button>
                  )}
                  {lastRecordedAudio && (
                    <button
                      type="button"
                      onClick={() =>
                        void transcribeRecordedAudio(
                          lastRecordedAudio.base64,
                          lastRecordedAudio.mimeType,
                          lastRecordedAudio.lang
                        )
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-[#912018]/30 text-[#912018] text-[11px] font-semibold hover:bg-[#F6F5EF] cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" aria-hidden="true" />
                      <span>Retry Transcription</span>
                    </button>
                  )}
                </div>
              </div>
            )}

            {!micError && !speechSupported && mediaRecorderSupported && (
              <div
                role="status"
                className="mt-4 w-full text-left p-3 rounded-xl bg-[#D9E5DC]/50 border border-[#153C32]/20 text-xs text-[#153C32] font-medium leading-relaxed"
              >
                Built-in browser speech recognition is unavailable in this browser. Tap the microphone to record audio and transcribe with Gemini AI, or type your report below.
              </div>
            )}

            {!micError && !speechSupported && !mediaRecorderSupported && (
              <div
                role="status"
                className="mt-4 w-full text-left p-3 rounded-xl bg-[#E7A64B]/18 border border-[#E7A64B]/35 text-xs text-[#7A4B08] font-medium leading-relaxed"
              >
                This browser does not support voice recognition or audio recording. Use the text input box below to report your incident.
              </div>
            )}

            {!micError && (speechSupported || mediaRecorderSupported) && micPermissionState === 'denied' && (
              <p className="mt-3 text-xs text-[#7A4B08] font-medium max-w-md leading-relaxed">
                Microphone permission is currently blocked in your browser. Enable it in site settings and tap the microphone to retry, or type below.
              </p>
            )}

            {/* Editable Transcript & Text Input Fallback */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const source: CallerTurnSource =
                  transcriptDraftSource === 'speech'
                    ? 'voice'
                    : transcriptDraftSource === 'audio'
                      ? 'audio_fallback'
                      : 'text';
                void submitCallerTurnToGemini(textMessage, source);
              }}
              className="mt-5 w-full space-y-2 text-left"
            >
              {transcriptDraftSource !== 'none' && textMessage.trim() && (
                <p className="text-[11px] font-semibold text-[#153C32]">
                  {transcriptDraftSource === 'audio'
                    ? 'Audio transcribed with Gemini AI — review or edit below, then click Send to AI.'
                    : 'Recognized speech — review or edit below, then click Send to AI.'}
                </p>
              )}
              <div className="flex flex-col sm:flex-row gap-2 items-stretch">
                <textarea
                  rows={2}
                  value={textMessage}
                  onChange={(e) => {
                    setTextMessage(e.target.value);
                    if (!e.target.value.trim()) setTranscriptDraftSource('none');
                  }}
                  disabled={voiceState === 'processing' || voiceState === 'transcribing'}
                  placeholder={
                    speechLang === 'hi-IN'
                      ? 'बोलने पर टेक्स्ट यहाँ दिखेगा — भेजने से पहले सुधारें, या सीधे हिंदी/अंग्रेज़ी में लिखें...'
                      : 'Recognized speech appears here so you can edit before sending — or type directly...'
                  }
                  aria-label="Review, edit, or type your incident message for Gemini AI"
                  className="flex-1 rounded-xl border border-[#202824]/20 bg-[#F6F5EF] px-3.5 py-2.5 text-sm text-[#202824] focus:outline-none focus:ring-2 focus:ring-[#153C32] resize-y"
                />
                <div className="flex sm:flex-col gap-1.5">
                  <button
                    type="submit"
                    disabled={
                      voiceState === 'processing' ||
                      voiceState === 'transcribing' ||
                      !textMessage.trim()
                    }
                    className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#153C32] text-white text-xs font-semibold hover:bg-[#0F2D25] disabled:opacity-50 cursor-pointer min-h-[42px] whitespace-nowrap"
                  >
                    <Send className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Send to AI</span>
                  </button>
                  {textMessage.trim() && voiceState !== 'listening' && (
                    <button
                      type="button"
                      onClick={() => {
                        setTextMessage('');
                        setTranscriptDraftSource('none');
                      }}
                      className="px-3 py-1 rounded-lg border border-[#202824]/15 bg-white text-[11px] font-medium text-[#202824]/70 hover:bg-[#F6F5EF] cursor-pointer"
                    >
                      Clear
                    </button>
                  )}
                </div>
              </div>
            </form>

            <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
              <span className="text-[11px] font-semibold text-[#202824]/55">Demo prompts:</span>
              {QUICK_SAMPLE_PROMPTS.map((sample) => (
                <button
                  key={sample.label}
                  type="button"
                  disabled={voiceState === 'processing' || voiceState === 'transcribing'}
                  onClick={() => void submitCallerTurnToGemini(sample.text, 'demo_sample')}
                  className="px-3 py-1.5 rounded-lg bg-[#F6F5EF] border border-[#153C32]/15 text-[11px] font-medium text-[#153C32] hover:bg-[#D9E5DC]/50 cursor-pointer disabled:opacity-50"
                >
                  {sample.label}
                </button>
              ))}
            </div>

            {aiError && (
              <div
                role="alert"
                className="mt-4 w-full text-left p-3 rounded-xl bg-[#912018]/10 border border-[#912018]/25 text-xs text-[#912018] font-medium leading-relaxed"
              >
                {aiError}
              </div>
            )}

            <div className="mt-6 pt-5 border-t border-[#202824]/10 w-full flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                disabled={voiceState === 'processing' || voiceState === 'transcribing'}
                onClick={handleStartScriptedDemo}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#F6F5EF] text-[#153C32] text-xs font-semibold border border-[#153C32]/20 hover:bg-[#D9E5DC]/50 disabled:opacity-50 transition-colors whitespace-nowrap cursor-pointer min-h-[40px]"
              >
                <Play className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Offline Scripted Playback</span>
              </button>
              {scriptedVisibleLines > 0 && (
                <button
                  type="button"
                  onClick={handleNextScriptedTurn}
                  disabled={scriptedVisibleLines >= SCRIPTED_VOICE_CONVERSATION.length}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#F6F5EF] text-[#153C32] text-xs font-semibold border border-[#153C32]/20 hover:bg-[#D9E5DC]/50 disabled:opacity-45 transition-colors whitespace-nowrap cursor-pointer min-h-[40px]"
                >
                  <SkipForward className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{t.voiceReport.nextTurnBtn}</span>
                </button>
              )}
              <button
                type="button"
                onClick={handleRetryReset}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-white text-[#202824] text-xs font-medium border border-[#202824]/15 hover:bg-[#F6F5EF] transition-colors whitespace-nowrap cursor-pointer min-h-[40px]"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{t.voiceReport.retryBtn}</span>
              </button>
            </div>
          </div>

          {/* AI Classification & Triage Card */}
          {aiClassification && (
            <div className="bg-[#D9E5DC]/45 rounded-2xl border border-[#153C32]/20 p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-bold text-[#153C32] flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-[#153C32]" aria-hidden="true" />
                  <span>Gemini AI Triage & Priority Suggestion</span>
                </h2>
                <span
                  className={`px-2.5 py-0.5 rounded-md text-xs font-bold ${
                    aiClassification.priorityLevel === 'Critical'
                      ? 'bg-[#912018] text-white'
                      : aiClassification.priorityLevel === 'High'
                        ? 'bg-[#E7A64B] text-[#202824]'
                        : 'bg-[#153C32] text-white'
                  }`}
                >
                  {aiClassification.priorityLevel} Priority
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="bg-white rounded-xl p-3 border border-[#202824]/10">
                  <span className="text-[#202824]/60 block">Official AI Category</span>
                  <span className="font-semibold text-[#153C32] mt-0.5 block">
                    {aiClassification.aiCategoryLabel}
                  </span>
                </div>
                <div className="bg-white rounded-xl p-3 border border-[#202824]/10">
                  <span className="text-[#202824]/60 block">Suspected Species</span>
                  <span className="font-semibold text-[#153C32] mt-0.5 block">
                    {speciesSuspected || 'Pending review'}
                  </span>
                </div>
              </div>
              <p className="text-xs text-[#202824]/85 leading-relaxed">
                <strong>Criteria & Rationale:</strong> {aiClassification.rationale}
              </p>
              {aiClassification.riskIndicators && aiClassification.riskIndicators.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {aiClassification.riskIndicators.map((risk) => (
                    <span
                      key={risk}
                      className="text-[11px] font-medium px-2 py-0.5 rounded bg-white border border-[#153C32]/15 text-[#153C32]"
                    >
                      {risk}
                    </span>
                  ))}
                </div>
              )}
              {missingFields.length > 0 && (
                <p className="text-xs text-[#7A4B08] bg-white/80 rounded-lg px-3 py-2 border border-[#E7A64B]/30">
                  <strong>Still helpful to confirm:</strong> {missingFields.join(', ')}
                </p>
              )}
              <p className="text-[11px] text-[#7A4B08] font-medium">
                AI classification assists Forest Rangers and never auto-rejects potential danger. Final verification rests with authorized Rangers.
              </p>
            </div>
          )}

          {/* Conversation Transcript Panel */}
          <div className="bg-white rounded-2xl border border-[#202824]/10 p-6">
            <div className="flex items-center justify-between gap-2 pb-4 border-b border-[#202824]/10">
              <h2 className="text-base font-bold text-[#153C32]">
                {t.voiceReport.transcriptTitle}
              </h2>
              <span className="text-xs text-[#202824]/60 tabular-nums">
                {transcript.length} turn{transcript.length === 1 ? '' : 's'}
              </span>
            </div>

            <div className="mt-4 space-y-4">
              {transcript.map((line) => {
                const isAssistant = line.speaker === 'assistant';
                return (
                  <div
                    key={line.id}
                    className={`p-4 rounded-xl border ${
                      isAssistant
                        ? 'bg-[#F6F5EF] border-[#153C32]/12'
                        : 'bg-[#D9E5DC]/40 border-[#153C32]/25'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs mb-2">
                      <span
                        className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md font-semibold ${
                          isAssistant
                            ? 'bg-[#153C32] text-white'
                            : 'bg-white text-[#153C32] border border-[#153C32]/20'
                        }`}
                      >
                        {language === 'hi' ? line.speakerLabelHi : line.speakerLabelEn}
                      </span>
                      <span className="font-mono text-[#202824]/60 tabular-nums">
                        {line.timestamp}
                      </span>
                    </div>
                    <p className="text-sm text-[#202824] leading-relaxed font-medium">
                      {language === 'hi' ? line.textHi : line.textEn}
                    </p>
                    {line.textEn !== line.textHi && (
                      <p className="text-xs text-[#202824]/70 mt-1.5 leading-relaxed">
                        {language === 'hi' ? line.textEn : line.textHi}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Right Column: Mandatory Location Confirmation & Incident Submission Form */}
        <div className="lg:col-span-5 space-y-6">
          <div
            className={`bg-white rounded-2xl border p-6 space-y-4 ${
              (validationError || locationValidationError) && !locationConfirmed
                ? 'border-[#912018] ring-2 ring-[#912018]/15'
                : locationConfirmed
                  ? 'border-[#166534]/40'
                  : 'border-[#202824]/10'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-bold text-[#153C32] flex items-center gap-2">
                <MapPin className="w-4 h-4 text-[#153C32]" aria-hidden="true" />
                <span>{t.voiceReport.locationCardTitle}</span>
              </h2>
              {locationConfirmed ? (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#166534]/12 text-[#14532D] text-xs font-semibold">
                  <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                  Confirmed
                </span>
              ) : (
                <span className="text-xs font-semibold text-[#7A4B08]">Required</span>
              )}
            </div>

            <p className="text-xs text-[#202824]/70">{t.voiceReport.locationMandatoryNote}</p>

            <div
              role="group"
              aria-label="Location input mode"
              className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#F6F5EF] border border-[#202824]/10"
            >
              <button
                type="button"
                onClick={() => {
                  setLocationMode('auto');
                  setManualCoordError('');
                  setLocationValidationError('');
                }}
                className={`px-3 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  locationMode === 'auto'
                    ? 'bg-white text-[#153C32] shadow-xs'
                    : 'text-[#202824]/70 hover:text-[#153C32]'
                }`}
              >
                {t.voiceReport.locationAutoTab}
              </button>
              <button
                type="button"
                onClick={() => {
                  setLocationMode('manual');
                  setLocationValidationError('');
                }}
                className={`px-3 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  locationMode === 'manual'
                    ? 'bg-white text-[#153C32] shadow-xs'
                    : 'text-[#202824]/70 hover:text-[#153C32]'
                }`}
              >
                {t.voiceReport.locationManualTab}
              </button>
            </div>

            {locationMode === 'auto' ? (
              <div className="p-4 rounded-xl bg-[#F6F5EF] border border-[#202824]/10 space-y-3">
                <button
                  type="button"
                  onClick={() => void handleDetectLocation()}
                  disabled={detectingGps || geocoding}
                  className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg bg-[#153C32] text-white text-xs font-semibold hover:bg-[#0F2D25] disabled:opacity-60 transition-colors cursor-pointer min-h-[42px]"
                >
                  {detectingGps || geocoding ? (
                    <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <LocateFixed className="w-4 h-4 text-[#E7A64B]" aria-hidden="true" />
                  )}
                  <span>
                    {detectingGps
                      ? 'Requesting Device GPS...'
                      : geocoding
                        ? 'Looking Up Village & District...'
                        : t.voiceReport.detectLocationBtn}
                  </span>
                </button>
                {gpsSource === 'device_gps' && numericCoords.lat !== null && gpsCoordsLabel && (
                  <div className="space-y-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <p
                        role="status"
                        className="text-xs font-mono text-[#14532D] font-semibold tabular-nums break-words"
                      >
                        Captured: {gpsCoordsLabel}
                      </p>
                      <button
                        type="button"
                        onClick={handleClearCoordinates}
                        className="text-[11px] font-semibold text-[#912018] hover:underline shrink-0 cursor-pointer"
                      >
                        Clear
                      </button>
                    </div>
                    {accuracyMeters !== null && (
                      <p className="text-[11px] text-[#202824]/70 tabular-nums">
                        GPS accuracy radius: <strong>±{accuracyMeters} m</strong>
                      </p>
                    )}
                    {geocodeResult && (
                      <div className="rounded-lg bg-white border border-[#153C32]/15 px-3 py-2 text-[11px] text-[#202824]/85 space-y-0.5">
                        <p className="font-semibold text-[#153C32]">
                          Detected address ({geocodeResult.provider === 'google' ? 'Google' : 'OpenStreetMap'}):
                        </p>
                        <p className="break-words">{formatReverseGeocodeSummary(geocodeResult)}</p>
                      </div>
                    )}
                  </div>
                )}
                {gpsSource === 'manual_coordinates' && numericCoords.lat !== null && gpsCoordsLabel && (
                  <p className="text-xs font-mono text-[#153C32] tabular-nums">
                    Using: {gpsCoordsLabel}
                  </p>
                )}
                {gpsError && (
                  <p role="alert" className="text-xs text-[#912018] font-medium leading-relaxed">
                    {gpsError}
                  </p>
                )}
                {geocodeError && (
                  <p role="alert" className="text-xs text-[#7A4B08] bg-[#E7A64B]/18 border border-[#E7A64B]/35 rounded-lg px-2.5 py-2 font-medium leading-relaxed">
                    {geocodeError}
                  </p>
                )}
                {!gpsError && numericCoords.lat === null && gpsPermissionState === 'denied' && (
                  <p className="text-[11px] text-[#7A4B08] leading-relaxed">
                    Location permission is currently blocked in your browser. Enable it in site settings to retry, or switch to Manual Selection below.
                  </p>
                )}
              </div>
            ) : (
              <div className="p-4 rounded-xl bg-[#F6F5EF] border border-[#202824]/10 space-y-2.5">
                <p className="text-[11px] font-semibold text-[#153C32]">
                  Optional Manual GPS Coordinates (leave blank if unknown)
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    inputMode="decimal"
                    value={manualLatInput}
                    onChange={(e) => {
                      setManualLatInput(e.target.value);
                      setManualCoordError('');
                      setLocationValidationError('');
                      setConfirmedLocation(null);
                    }}
                    placeholder="Lat (-90 to 90)"
                    aria-label="Manual Latitude"
                    className="rounded-lg border border-[#202824]/20 bg-white px-2.5 py-2 text-xs font-mono"
                  />
                  <input
                    type="text"
                    inputMode="decimal"
                    value={manualLngInput}
                    onChange={(e) => {
                      setManualLngInput(e.target.value);
                      setManualCoordError('');
                      setLocationValidationError('');
                      setConfirmedLocation(null);
                    }}
                    placeholder="Lng (-180 to 180)"
                    aria-label="Manual Longitude"
                    className="rounded-lg border border-[#202824]/20 bg-white px-2.5 py-2 text-xs font-mono"
                  />
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleApplyManualCoords}
                    className="px-3 py-1.5 rounded-lg bg-white border border-[#153C32]/25 text-[11px] font-semibold text-[#153C32] hover:bg-[#D9E5DC]/40 cursor-pointer"
                  >
                    Apply Manual Coordinates
                  </button>
                  {(numericCoords.lat !== null || manualLatInput || manualLngInput) && (
                    <button
                      type="button"
                      onClick={handleClearCoordinates}
                      className="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold text-[#912018] hover:underline cursor-pointer"
                    >
                      Clear Coordinates
                    </button>
                  )}
                </div>
                {numericCoords.lat !== null && gpsCoordsLabel && (
                  <p
                    role="status"
                    className="text-xs font-mono text-[#14532D] font-semibold tabular-nums"
                  >
                    {gpsSource === 'device_gps' ? `Active GPS: ${gpsCoordsLabel}` : `Applied: ${gpsCoordsLabel}`}
                  </p>
                )}
                {manualCoordError && (
                  <p role="alert" className="text-xs text-[#912018] font-medium">
                    {manualCoordError}
                  </p>
                )}
              </div>
            )}

            {locationConflict && (
              <div
                role="alert"
                className="p-3.5 rounded-xl bg-[#E7A64B]/20 border border-[#E7A64B] text-xs text-[#202824] space-y-2.5"
              >
                <p className="font-bold text-[#7A4B08]">
                  Different location mentioned — confirm which incident location to use:
                </p>
                <div className="space-y-1 text-[11px]">
                  <p>
                    <strong>Device GPS (Primary):</strong> {locationConflict.gpsLabel}
                  </p>
                  <p>
                    <strong>Mentioned in Report:</strong> {locationConflict.mentionedVillage}
                    {locationConflict.mentionedLandmark ? ` — ${locationConflict.mentionedLandmark}` : ''}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={handleUseGpsConflictChoice}
                    className="px-3 py-1.5 rounded-lg bg-[#153C32] text-white text-[11px] font-semibold hover:bg-[#0F2D25] cursor-pointer"
                  >
                    Use GPS Device Location
                  </button>
                  <button
                    type="button"
                    onClick={handleUseMentionedConflictChoice}
                    className="px-3 py-1.5 rounded-lg bg-white border border-[#153C32]/25 text-[#153C32] text-[11px] font-semibold hover:bg-[#F6F5EF] cursor-pointer"
                  >
                    Use Mentioned Location
                  </button>
                </div>
              </div>
            )}

            {locationOrigin === 'demo_sample' && (
              <p className="text-[11px] font-semibold text-[#7A4B08] bg-[#E7A64B]/18 border border-[#E7A64B]/35 rounded-lg px-3 py-2">
                Demo sample data filled from playback/prompt — replace with your actual village and landmark before confirming.
              </p>
            )}
            {locationOrigin === 'gps_geocoded' && geocodeNotice && !locationConflict && (
              <p className="text-[11px] font-medium text-[#153C32] bg-[#D9E5DC]/50 border border-[#153C32]/20 rounded-lg px-3 py-2">
                {geocodeNotice}
              </p>
            )}
            {locationOrigin === 'ai_extracted' && !locationConflict && (
              <p className="text-[11px] font-medium text-[#153C32] bg-[#D9E5DC]/50 border border-[#153C32]/20 rounded-lg px-3 py-2">
                {geocodeNotice || 'Suggested from your message — please verify or edit before clicking Confirm Location.'}
              </p>
            )}

            <div>
              <label
                htmlFor="voice-village"
                className="block text-xs font-semibold text-[#202824] mb-1.5"
              >
                {t.voiceReport.villageLabel}
              </label>
              <select
                id="voice-village"
                value={villageSelection}
                onChange={(e) => {
                  const nextVal = e.target.value;
                  setVillageSelection(nextVal);
                  if (nextVal !== OTHER_VILLAGE_VALUE) setCustomVillage('');
                  setLocationOrigin(nextVal ? 'manual' : 'none');
                  setGeocodeNotice('');
                  setLocationConflict(null);
                  setLocationValidationError('');
                  setValidationError('');
                  setConfirmedLocation(null);
                }}
                className="w-full rounded-xl border border-[#202824]/20 bg-[#F6F5EF] px-3.5 py-2.5 text-sm text-[#202824] focus:outline-none focus:ring-2 focus:ring-[#153C32]"
              >
                <option value="">Select village / tehsil...</option>
                {UDAIPUR_VILLAGES.map((v) => (
                  <option key={v} value={v}>
                    {v === 'Gogunda'
                      ? 'Gogunda (Udaipur North-West)'
                      : v === 'Jhadol'
                        ? 'Jhadol (South Range)'
                        : v}
                  </option>
                ))}
                <option value={OTHER_VILLAGE_VALUE}>Other village / locality (enter manually)</option>
              </select>
              {villageSelection === OTHER_VILLAGE_VALUE && (
                <input
                  id="voice-custom-village"
                  type="text"
                  value={customVillage}
                  onChange={(e) => {
                    setCustomVillage(e.target.value);
                    setLocationOrigin('manual');
                    setGeocodeNotice('');
                    setLocationValidationError('');
                    setValidationError('');
                    setConfirmedLocation(null);
                  }}
                  placeholder="Enter your village, hamlet, or locality name"
                  aria-label="Custom village or locality name"
                  className="mt-2 w-full rounded-xl border border-[#202824]/20 bg-white px-3.5 py-2.5 text-sm text-[#202824] focus:outline-none focus:ring-2 focus:ring-[#153C32]"
                />
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="voice-city"
                  className="block text-xs font-semibold text-[#202824] mb-1.5"
                >
                  City / Town
                </label>
                <input
                  id="voice-city"
                  type="text"
                  value={cityOrTown}
                  onChange={(e) => {
                    setCityOrTown(e.target.value);
                    setConfirmedLocation(null);
                  }}
                  placeholder="Auto-filled from GPS or enter"
                  className="w-full rounded-xl border border-[#202824]/20 bg-white px-3 py-2 text-xs sm:text-sm text-[#202824] focus:outline-none focus:ring-2 focus:ring-[#153C32]"
                />
              </div>
              <div>
                <label
                  htmlFor="voice-district"
                  className="block text-xs font-semibold text-[#202824] mb-1.5"
                >
                  District
                </label>
                <input
                  id="voice-district"
                  type="text"
                  value={district}
                  onChange={(e) => {
                    setDistrict(e.target.value);
                    setConfirmedLocation(null);
                  }}
                  placeholder="Auto-filled from GPS or enter"
                  className="w-full rounded-xl border border-[#202824]/20 bg-white px-3 py-2 text-xs sm:text-sm text-[#202824] focus:outline-none focus:ring-2 focus:ring-[#153C32]"
                />
              </div>
            </div>

            {(stateName || postalCode) && (
              <p className="text-[11px] text-[#202824]/70">
                {[stateName && `State: ${stateName}`, postalCode && `PIN: ${postalCode}`]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
            )}

            <div>
              <label
                htmlFor="voice-landmark"
                className="block text-xs font-semibold text-[#202824] mb-1.5"
              >
                {t.voiceReport.landmarkLabel}
              </label>
              <input
                id="voice-landmark"
                type="text"
                value={landmark}
                onChange={(e) => {
                  setLandmark(e.target.value);
                  setLocationOrigin('manual');
                  setLocationValidationError('');
                  setValidationError('');
                  setConfirmedLocation(null);
                }}
                placeholder="Enter nearby road, temple, enclosure, or trail"
                className="w-full rounded-xl border border-[#202824]/20 bg-white px-3.5 py-2.5 text-sm text-[#202824] focus:outline-none focus:ring-2 focus:ring-[#153C32]"
              />
            </div>

            {locationValidationError && (
              <p role="alert" className="text-xs text-[#912018] font-medium">
                {locationValidationError}
              </p>
            )}

            {confirmedLocation ? (
              <div
                role="status"
                className="p-3.5 rounded-xl bg-[#D9E5DC]/55 border border-[#153C32]/25 flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <p className="text-xs font-bold text-[#153C32]">
                    {t.voiceReport.locationConfirmedLabel}
                    {confirmedLocation.isDemoData ? ' (Demo Sample Data)' : ''}
                  </p>
                  <p className="text-xs text-[#202824]/80 break-words mt-0.5">
                    {confirmedLocation.village} — {confirmedLocation.landmark}
                  </p>
                  {(confirmedLocation.cityOrTown ||
                    confirmedLocation.district ||
                    confirmedLocation.state ||
                    confirmedLocation.postalCode) && (
                    <p className="text-[11px] text-[#202824]/70 break-words mt-0.5">
                      {[
                        confirmedLocation.cityOrTown,
                        confirmedLocation.district,
                        confirmedLocation.state,
                        confirmedLocation.postalCode,
                      ]
                        .filter(Boolean)
                        .join(', ')}
                    </p>
                  )}
                  <p className="text-[11px] font-mono text-[#202824]/65 mt-0.5">
                    {confirmedLocation.latitude !== null && confirmedLocation.longitude !== null
                      ? `${formatCoordinates(confirmedLocation.latitude, confirmedLocation.longitude)}${
                          confirmedLocation.accuracyMeters != null
                            ? ` ±${confirmedLocation.accuracyMeters}m`
                            : ''
                        } (${
                          confirmedLocation.gpsSource === 'device_gps'
                            ? 'Device GPS'
                            : 'Manual Coordinates'
                        })`
                      : 'No GPS coordinates captured — manual village & landmark only'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setConfirmedLocation(null)}
                  className="text-xs font-semibold text-[#153C32] hover:underline shrink-0 cursor-pointer"
                >
                  Edit
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={handleConfirmLocation}
                className="w-full py-2.5 px-4 rounded-xl text-xs font-semibold bg-[#153C32] text-white hover:bg-[#0F2D25] transition-colors cursor-pointer min-h-[44px]"
              >
                {t.voiceReport.confirmLocationBtn}
              </button>
            )}
          </div>

          {/* Incident Type, Suspected Species, Description & Urgency Fields */}
          <div className="bg-white rounded-2xl border border-[#202824]/10 p-6 space-y-5">
            {dataMode === 'demo' && (
              <div>
                <label
                  htmlFor="voice-caller-name"
                  className="block text-xs font-semibold text-[#202824] mb-1.5"
                >
                  Caller Name (Optional Demo)
                </label>
                <input
                  id="voice-caller-name"
                  type="text"
                  value={callerName}
                  onChange={(e) => setCallerName(e.target.value)}
                  placeholder="e.g., Rameshwar Gameti"
                  className="w-full rounded-xl border border-[#202824]/20 bg-white px-3.5 py-2.5 text-sm text-[#202824] focus:outline-none focus:ring-2 focus:ring-[#153C32]"
                />
              </div>
            )}

            <div>
              <span className="block text-xs font-semibold text-[#202824] mb-2">
                {t.voiceReport.incidentTypeLabel}
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {(
                  [
                    'Leopard Sighting',
                    'Livestock Attack',
                    'Human Injury',
                    'Pugmark / Tracks',
                    'Animal Trapped / Injured',
                  ] as IncidentCategory[]
                ).map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCategory(cat)}
                    className={`px-3 py-2.5 rounded-xl text-xs font-medium text-left border transition-colors cursor-pointer min-h-[42px] ${
                      category === cat
                        ? 'bg-[#153C32] text-white border-[#153C32]'
                        : 'bg-[#F6F5EF] text-[#202824] border-[#202824]/12 hover:bg-[#D9E5DC]/45'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label
                htmlFor="voice-species"
                className="block text-xs font-semibold text-[#202824] mb-1.5"
              >
                Suspected Wildlife Species (Unconfirmed)
              </label>
              <input
                id="voice-species"
                type="text"
                value={speciesSuspected}
                onChange={(e) => setSpeciesSuspected(e.target.value)}
                placeholder="e.g., Leopard, Hyena, Sloth Bear, Unknown"
                className="w-full rounded-xl border border-[#202824]/20 bg-white px-3.5 py-2.5 text-sm text-[#202824] focus:outline-none focus:ring-2 focus:ring-[#153C32]"
              />
            </div>

            <div>
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <label
                  htmlFor="voice-description"
                  className="block text-xs font-semibold text-[#202824]"
                >
                  Incident Description / Details
                </label>
                <button
                  type="button"
                  disabled={classifyingManual}
                  onClick={() => void handleManualAiClassify()}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#153C32] hover:underline disabled:opacity-50 cursor-pointer"
                >
                  {classifyingManual ? (
                    <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />
                  ) : (
                    <Sparkles className="w-3 h-3" aria-hidden="true" />
                  )}
                  <span>AI Classify Priority</span>
                </button>
              </div>
              <textarea
                id="voice-description"
                rows={3}
                value={descriptionNote}
                onChange={(e) => setDescriptionNote(e.target.value)}
                placeholder="Describe direction of movement, enclosure details, or immediate safety risk..."
                className="w-full rounded-xl border border-[#202824]/20 bg-white px-3.5 py-2.5 text-sm text-[#202824] focus:outline-none focus:ring-2 focus:ring-[#153C32]"
              />
            </div>

            <div>
              <span className="block text-xs font-semibold text-[#202824] mb-2">
                {t.voiceReport.urgencyLabel}
              </span>
              <div className="grid grid-cols-3 gap-2">
                {(['Urgent', 'High', 'Standard'] as IncidentUrgency[]).map((level) => (
                  <button
                    key={level}
                    type="button"
                    onClick={() => setUrgency(level)}
                    className={`py-2.5 px-3 rounded-xl text-xs font-semibold border transition-colors cursor-pointer min-h-[42px] ${
                      urgency === level
                        ? level === 'Urgent'
                          ? 'bg-[#912018] text-white border-[#912018]'
                          : level === 'High'
                            ? 'bg-[#E7A64B] text-[#202824] border-[#E7A64B]'
                            : 'bg-[#153C32] text-white border-[#153C32]'
                        : 'bg-white text-[#202824]/80 border-[#202824]/15 hover:bg-[#F6F5EF]'
                    }`}
                  >
                    {level}
                  </button>
                ))}
              </div>
            </div>

            {(validationError || submitError) && (
              <div
                role="alert"
                aria-live="assertive"
                className="p-3 rounded-xl bg-[#912018]/10 border border-[#912018]/25 text-xs font-semibold text-[#912018]"
              >
                {validationError || submitError}
              </div>
            )}

            <div className="pt-2 space-y-2">
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleEndAndSubmit()}
                className={`w-full py-3.5 px-5 rounded-xl text-sm font-semibold transition-colors flex items-center justify-center gap-2 cursor-pointer min-h-[48px] disabled:opacity-60 ${
                  locationConfirmed
                    ? 'bg-[#153C32] text-white hover:bg-[#0F2D25]'
                    : 'bg-[#202824]/15 text-[#202824]/70 hover:bg-[#202824]/20'
                }`}
              >
                {submitting ? (
                  <Loader2 className="w-4 h-4 animate-spin text-[#E7A64B]" aria-hidden="true" />
                ) : (
                  <PhoneOff className="w-4 h-4 text-[#E7A64B]" aria-hidden="true" />
                )}
                <span>
                  {submitting
                    ? 'Saving Incident to Database...'
                    : dataMode === 'live'
                      ? 'Submit Incident Report'
                      : t.voiceReport.endConversationBtn}
                </span>
              </button>
              {!locationConfirmed && (
                <p className="text-[11px] text-center text-[#7A4B08] font-medium">
                  Confirm location above to enable final report submission.
                </p>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
