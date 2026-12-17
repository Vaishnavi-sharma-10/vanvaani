import React, { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  FileImage,
  Loader2,
  LocateFixed,
  MapPin,
  Printer,
  Sparkles,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import { LiveAccessGate } from '../components/LiveAccessGate';
import { MewariNoticeBanner } from '../components/MewariNoticeBanner';
import { StatusBadge, UrgencyBadge } from '../components/StatusBadge';
import { useApp } from '../context/AppContext';
import { GENERATED_IMAGES } from '../data/mockIncidents';
import { translations } from '../i18n/translations';
import {
  BrowserPermissionState,
  formatCoordinates,
  formatReverseGeocodeSummary,
  matchLocalityToKnownVillages,
  OTHER_VILLAGE_VALUE,
  requestCurrentLocation,
  subscribeBrowserPermission,
  UDAIPUR_VILLAGES,
} from '../lib/browserPermissions';
import {
  EvidenceAnalysisResponse,
  fileToBase64,
  requestEvidenceAnalysis,
} from '../services/geminiApi';
import { requestReverseGeocode } from '../services/locationApi';
import { validateEvidenceFile } from '../services/vanvaaniApi';
import {
  ConfirmedLocation,
  GpsSource,
  IncidentCategory,
  ReverseGeocodedLocation,
} from '../types/incident';

export function EvidenceReportsPage() {
  const {
    language,
    dataMode,
    isSupabaseConfigured,
    geminiConfigured,
    authUser,
    profile,
    incidents,
    incidentsLoading,
    createLiveIncident,
    uploadLiveEvidence,
    addDemoIncident,
  } = useApp();
  const t = translations[language];
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [searchParams] = useSearchParams();
  const initialSelectedParam = searchParams.get('incident');

  const [isDragging, setIsDragging] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string>(
    dataMode === 'demo' ? GENERATED_IMAGES.pugmarkTrail : ''
  );
  const [fileName, setFileName] = useState<string>(
    dataMode === 'demo' ? 'sample_pugmark_gogunda_trail.jpg (Demo)' : ''
  );
  const [fileSizeLabel, setFileSizeLabel] = useState<string>(
    dataMode === 'demo' ? 'Demo Asset' : ''
  );
  const [uploadStatus, setUploadStatus] = useState<
    'none' | 'sample' | 'ready' | 'uploaded' | 'removed'
  >(dataMode === 'demo' ? 'sample' : 'none');
  const [uploadProgress, setUploadProgress] = useState<number>(0);

  // Gemini Vision AI Evidence Analysis state
  const [analyzingAi, setAnalyzingAi] = useState<boolean>(false);
  const [aiAnalysis, setAiAnalysis] = useState<EvidenceAnalysisResponse | null>(null);
  const [aiAnalysisError, setAiAnalysisError] = useState<string>('');

  // Target incident selector in Live Mode ('new' creates a new incident + attaches photo)
  const [targetIncidentDbId, setTargetIncidentDbId] = useState<string>('new');
  const [expandedIncidentId, setExpandedIncidentId] = useState<string | null>(initialSelectedParam);

  const [reporterName, setReporterName] = useState(
    dataMode === 'live' ? profile?.full_name || '' : ''
  );
  const [villageSelection, setVillageSelection] = useState<string>('');
  const [customVillage, setCustomVillage] = useState<string>('');
  const [cityOrTown, setCityOrTown] = useState<string>('');
  const [district, setDistrict] = useState<string>('');
  const [stateName, setStateName] = useState<string>('');
  const [postalCode, setPostalCode] = useState<string>('');
  const [landmark, setLandmark] = useState('');
  const [locationIsDemo, setLocationIsDemo] = useState<boolean>(false);
  const [confirmedLocation, setConfirmedLocation] = useState<ConfirmedLocation | null>(null);
  const [gpsCoords, setGpsCoords] = useState<{ lat: number | null; lng: number | null }>({
    lat: null,
    lng: null,
  });
  const [accuracyMeters, setAccuracyMeters] = useState<number | null>(null);
  const [gpsSource, setGpsSource] = useState<GpsSource>('unavailable');
  const [gpsLabel, setGpsLabel] = useState<string>('');
  const [gpsError, setGpsError] = useState<string>('');
  const [geocoding, setGeocoding] = useState<boolean>(false);
  const [geocodeResult, setGeocodeResult] = useState<ReverseGeocodedLocation | null>(null);
  const [geocodeNotice, setGeocodeNotice] = useState<string>('');
  const [geocodeError, setGeocodeError] = useState<string>('');
  const [gpsPermissionState, setGpsPermissionState] =
    useState<BrowserPermissionState>('unknown');
  const [detectingGps, setDetectingGps] = useState<boolean>(false);
  const geocodeRequestIdRef = useRef<number>(0);

  const effectiveVillage =
    villageSelection === OTHER_VILLAGE_VALUE ? customVillage.trim() : villageSelection;

  const [category, setCategory] = useState<IncidentCategory>('Livestock Attack');
  const [impactSummary, setImpactSummary] = useState('');
  const [incidentDate, setIncidentDate] = useState(new Date().toISOString().slice(0, 10));
  const [notes, setNotes] = useState('');

  const [formErrors, setFormErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [savedIncidentId, setSavedIncidentId] = useState<string | null>(null);
  const [savedSuccessNote, setSavedSuccessNote] = useState<string>('');

  useEffect(() => {
    if (initialSelectedParam) {
      setExpandedIncidentId(initialSelectedParam);
    }
  }, [initialSelectedParam]);

  // Read-only permission check; never prompts automatically
  useEffect(() => {
    return subscribeBrowserPermission('geolocation', setGpsPermissionState);
  }, []);

  useEffect(() => {
    return () => {
      geocodeRequestIdRef.current += 1;
    };
  }, []);

  // Sync defaults when switching between Live DB and Demo Mode (never prefill misleading location values)
  useEffect(() => {
    geocodeRequestIdRef.current += 1;
    setFormErrors({});
    setSubmitError('');
    setSavedIncidentId(null);
    setSavedSuccessNote('');
    setUploadProgress(0);
    setAiAnalysis(null);
    setAiAnalysisError('');
    setVillageSelection('');
    setCustomVillage('');
    setCityOrTown('');
    setDistrict('');
    setStateName('');
    setPostalCode('');
    setLandmark('');
    setLocationIsDemo(false);
    setConfirmedLocation(null);
    setGpsCoords({ lat: null, lng: null });
    setAccuracyMeters(null);
    setGpsSource('unavailable');
    setGpsLabel('');
    setGpsError('');
    setGeocoding(false);
    setGeocodeResult(null);
    setGeocodeNotice('');
    setGeocodeError('');
    setImpactSummary('');
    setNotes('');

    if (dataMode === 'live') {
      setSelectedFile(null);
      setPreviewUrl('');
      setFileName('');
      setFileSizeLabel('');
      setUploadStatus('none');
      setReporterName(profile?.full_name || '');
    } else {
      setSelectedFile(null);
      setPreviewUrl(GENERATED_IMAGES.pugmarkTrail);
      setFileName('sample_pugmark_gogunda_trail.jpg (Demo)');
      setFileSizeLabel('Demo Asset');
      setUploadStatus('sample');
      setReporterName('');
    }
  }, [dataMode, profile?.full_name]);

  const handleFillDemoSample = () => {
    geocodeRequestIdRef.current += 1;
    setReporterName('Rameshwar Gameti (Demo)');
    setVillageSelection('Gogunda');
    setCustomVillage('');
    setCityOrTown('');
    setDistrict('Udaipur');
    setStateName('Rajasthan');
    setPostalCode('');
    setLandmark('Kherwara Stone Wall, Sector 4 (Demo Sample)');
    setLocationIsDemo(true);
    setConfirmedLocation(null);
    setGpsCoords({ lat: null, lng: null });
    setAccuracyMeters(null);
    setGpsSource('unavailable');
    setGpsLabel('');
    setGpsError('');
    setGeocoding(false);
    setGeocodeResult(null);
    setGeocodeNotice('');
    setGeocodeError('');
    setCategory('Livestock Attack');
    setImpactSummary('1 goat injured inside stone-and-thorn enclosure');
    setNotes(
      'Observed tracks along western scrub wall at 05:45 IST; perimeter lights turned on immediately.'
    );
    setFormErrors({});
  };

  const runGeminiPhotoAnalysis = async (fileToInspect?: File | null) => {
    setAiAnalysisError('');
    setAnalyzingAi(true);
    try {
      let base64 = '';
      let mimeType: 'image/jpeg' | 'image/png' | 'image/webp' = 'image/jpeg';

      if (fileToInspect) {
        base64 = await fileToBase64(fileToInspect);
        if (fileToInspect.type === 'image/png') mimeType = 'image/png';
        else if (fileToInspect.type === 'image/webp') mimeType = 'image/webp';
      } else if (previewUrl) {
        const res = await fetch(previewUrl);
        if (!res.ok) {
          throw new Error('Could not load image bytes for Gemini analysis.');
        }
        const blob = await res.blob();
        const convertedFile = new File([blob], fileName || 'sample.jpg', {
          type: blob.type || 'image/jpeg',
        });
        base64 = await fileToBase64(convertedFile);
        if (blob.type === 'image/png') mimeType = 'image/png';
        else if (blob.type === 'image/webp') mimeType = 'image/webp';
      } else {
        throw new Error('Please choose a photo first.');
      }

      const result = await requestEvidenceAnalysis({
        imageBase64: base64,
        mimeType,
        village: effectiveVillage || undefined,
        category,
        notes: `${impactSummary} ${notes}`.trim(),
      });
      setAiAnalysis(result);
    } catch (err) {
      setAiAnalysisError(
        err instanceof Error
          ? err.message
          : 'Gemini Vision analysis unavailable. Photo can still be uploaded for Ranger verification.'
      );
    } finally {
      setAnalyzingAi(false);
    }
  };

  const handleFileSelected = (file: File) => {
    const err = validateEvidenceFile(file);
    if (err) {
      setFormErrors((prev) => ({ ...prev, photo: err }));
      return;
    }
    setFormErrors((prev) => {
      const next = { ...prev };
      delete next.photo;
      return next;
    });
    const url = URL.createObjectURL(file);
    setSelectedFile(file);
    setPreviewUrl(url);
    setFileName(file.name);
    setFileSizeLabel(`${Math.max(1, Math.round(file.size / 1024))} KB`);
    setUploadStatus('ready');
    setUploadProgress(0);
    setAiAnalysis(null);
    setAiAnalysisError('');

    if (geminiConfigured) {
      void runGeminiPhotoAnalysis(file);
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) handleFileSelected(file);
  };

  const handleClearPhoto = () => {
    setSelectedFile(null);
    setPreviewUrl('');
    setFileName('');
    setFileSizeLabel('');
    setUploadStatus('removed');
    setUploadProgress(0);
    setAiAnalysis(null);
    setAiAnalysisError('');
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleDetectGps = async () => {
    geocodeRequestIdRef.current += 1;
    const reqId = geocodeRequestIdRef.current;
    setGpsError('');
    setGpsLabel('');
    setGpsCoords({ lat: null, lng: null });
    setAccuracyMeters(null);
    setGeocoding(false);
    setGeocodeResult(null);
    setGeocodeNotice('');
    setGeocodeError('');
    setConfirmedLocation(null);
    setDetectingGps(true);
    try {
      const result = await requestCurrentLocation();
      if (geocodeRequestIdRef.current !== reqId) return;
      setGpsPermissionState(result.permissionState);
      if (!result.ok) {
        setGpsCoords({ lat: null, lng: null });
        setAccuracyMeters(null);
        setGpsSource('unavailable');
        setGpsLabel('');
        setGpsError(result.message);
        return;
      }
      setGpsCoords({ lat: result.lat, lng: result.lng });
      setAccuracyMeters(result.accuracyMeters);
      setGpsSource('device_gps');
      setGpsLabel(result.formatted);
      setGpsError('');
      setLocationIsDemo(false);
      setDetectingGps(false);

      setGeocoding(true);
      const geoRes = await requestReverseGeocode(result.lat, result.lng);
      if (geocodeRequestIdRef.current !== reqId) return;
      setGeocoding(false);

      if (!geoRes.ok) {
        setGeocodeResult(null);
        setGeocodeNotice('');
        setGeocodeError(geoRes.error);
        return;
      }

      const geo = geoRes.location;
      setGeocodeResult(geo);
      setGeocodeError('');

      const match = matchLocalityToKnownVillages(geo);
      if (match.matchType === 'exact') {
        setVillageSelection(match.selectionValue);
        setCustomVillage('');
        setGeocodeNotice(
          `Detected "${match.detectedLocalityLabel}" and matched it to ${match.matchedVillage}. Review the fields below and click Confirm Location.`
        );
      } else if (match.matchType === 'unlisted_locality') {
        setVillageSelection(OTHER_VILLAGE_VALUE);
        setCustomVillage(match.customVillageValue);
        setGeocodeNotice(
          `Detected "${match.detectedLocalityLabel}" (closest locality, outside the preset Udaipur village list). You can edit it or choose another option, then click Confirm Location.`
        );
      } else {
        setGeocodeNotice(
          'GPS coordinates were captured, but no specific village or locality name was returned. Please select or enter your village manually and click Confirm Location.'
        );
      }

      setCityOrTown(geo.cityOrTown || '');
      setDistrict(geo.district || '');
      setStateName(geo.state || '');
      setPostalCode(geo.postalCode || '');

      const shouldFillLandmark = Boolean(geo.roadOrLandmark && (!landmark.trim() || locationIsDemo));
      if (shouldFillLandmark && geo.roadOrLandmark) {
        setLandmark(geo.roadOrLandmark);
      }

      setFormErrors((prev) => {
        const next = { ...prev };
        if (match.matchType !== 'none') delete next.village;
        if (shouldFillLandmark) delete next.landmark;
        delete next.locationConfirmed;
        return next;
      });
    } finally {
      if (geocodeRequestIdRef.current === reqId) {
        setDetectingGps(false);
        setGeocoding(false);
      }
    }
  };

  const handleClearGps = () => {
    geocodeRequestIdRef.current += 1;
    setGpsCoords({ lat: null, lng: null });
    setAccuracyMeters(null);
    setGpsSource('unavailable');
    setGpsLabel('');
    setGpsError('');
    setGeocoding(false);
    setGeocodeResult(null);
    setGeocodeNotice('');
    setGeocodeError('');
    setCityOrTown('');
    setDistrict('');
    setStateName('');
    setPostalCode('');
    setConfirmedLocation(null);
  };

  const handleConfirmLocation = () => {
    const errors: Record<string, string> = {};
    if (!effectiveVillage) {
      errors.village =
        villageSelection === OTHER_VILLAGE_VALUE
          ? 'Please enter your village name before confirming location.'
          : 'Please select a village before confirming location.';
    }
    if (!landmark.trim()) {
      errors.landmark = 'Please enter a nearby landmark or location detail before confirming.';
    }
    if (Object.keys(errors).length > 0) {
      setFormErrors((prev) => ({ ...prev, ...errors }));
      setConfirmedLocation(null);
      return;
    }

    setFormErrors((prev) => {
      const next = { ...prev };
      delete next.village;
      delete next.landmark;
      delete next.locationConfirmed;
      return next;
    });

    const hasRealGps = gpsCoords.lat !== null && gpsCoords.lng !== null && gpsSource === 'device_gps';
    setConfirmedLocation({
      village: effectiveVillage,
      landmark: landmark.trim(),
      cityOrTown: cityOrTown.trim() || null,
      district: district.trim() || null,
      state: stateName.trim() || null,
      postalCode: postalCode.trim() || null,
      latitude: hasRealGps ? gpsCoords.lat : null,
      longitude: hasRealGps ? gpsCoords.lng : null,
      accuracyMeters: hasRealGps ? accuracyMeters : null,
      gpsSource: hasRealGps ? 'device_gps' : gpsError ? 'unavailable' : 'village_reference',
      reverseGeocoded: hasRealGps && Boolean(geocodeResult),
      isDemoData: locationIsDemo,
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError('');
    setSavedIncidentId(null);
    setSavedSuccessNote('');

    const observationNote = aiAnalysis
      ? `[AI Suggestion · ${aiAnalysis.confidenceLevel}] ${aiAnalysis.evidenceCategory}: ${aiAnalysis.preliminaryRangerReport}`
      : undefined;

    if (dataMode === 'live') {
      if (!authUser) {
        setSubmitError('Please sign in first to submit reports or upload evidence.');
        return;
      }

      if (targetIncidentDbId !== 'new') {
        if (!selectedFile) {
          setFormErrors({ photo: 'Please choose a JPG, PNG, or WEBP photograph to upload.' });
          return;
        }
        setFormErrors({});
        setSubmitting(true);
        setUploadProgress(10);
        try {
          await uploadLiveEvidence({
            incidentDbId: targetIncidentDbId,
            file: selectedFile,
            aiObservationNote: observationNote,
            onProgress: (pct) => setUploadProgress(pct),
          });
          const linked = incidents.find((i) => i.dbId === targetIncidentDbId);
          setUploadStatus('uploaded');
          setSavedIncidentId(linked?.id || targetIncidentDbId);
          setSavedSuccessNote(
            `Evidence uploaded to private Supabase Storage and linked to ${linked?.id || 'incident'}.`
          );
          setSelectedFile(null);
        } catch (err) {
          setUploadProgress(0);
          setSubmitError(
            err instanceof Error ? err.message : 'Failed to upload evidence photograph.'
          );
        } finally {
          setSubmitting(false);
        }
        return;
      }

      const errors: Record<string, string> = {};
      if (!effectiveVillage) {
        errors.village = 'Please select or enter a village name.';
      }
      if (!landmark.trim()) errors.landmark = 'Village landmark or location detail is required.';
      if (!confirmedLocation) {
        errors.locationConfirmed = 'Please confirm the village and landmark location before saving.';
      }
      if (!impactSummary.trim()) errors.impactSummary = 'Please describe the sighting or impact.';

      if (Object.keys(errors).length > 0 || !confirmedLocation) {
        setFormErrors(errors);
        return;
      }

      setFormErrors({});
      setSubmitting(true);
      try {
        const enrichedLocationDetail = [
          confirmedLocation.landmark,
          confirmedLocation.cityOrTown &&
          confirmedLocation.cityOrTown.toLowerCase() !== confirmedLocation.village.toLowerCase()
            ? confirmedLocation.cityOrTown
            : '',
          confirmedLocation.state || '',
          confirmedLocation.postalCode ? `PIN ${confirmedLocation.postalCode}` : '',
        ]
          .filter(Boolean)
          .join(', ');

        const created = await createLiveIncident({
          incidentType: category,
          speciesSuspected: aiAnalysis?.possibleSpecies || undefined,
          description: `${impactSummary.trim()}${notes.trim() ? `. ${notes.trim()}` : ''}`,
          severitySuggested:
            category === 'Human Injury' || category === 'Livestock Attack' ? 'Urgent' : 'High',
          village: confirmedLocation.village,
          district: confirmedLocation.district || undefined,
          locationDetail: enrichedLocationDetail || confirmedLocation.landmark,
          latitude: confirmedLocation.latitude,
          longitude: confirmedLocation.longitude,
          gpsSource: confirmedLocation.gpsSource,
          occurredAt: new Date(`${incidentDate}T06:00:00Z`).toISOString(),
        });

        if (selectedFile && created.dbId) {
          await uploadLiveEvidence({
            incidentDbId: created.dbId,
            file: selectedFile,
            aiObservationNote: observationNote,
            onProgress: (pct) => setUploadProgress(pct),
          });
          setUploadStatus('uploaded');
        }

        setSavedIncidentId(created.id);
        setExpandedIncidentId(created.id);
        setSavedSuccessNote(
          selectedFile
            ? `Report ${created.id} saved and evidence photograph uploaded to private storage.`
            : `Report ${created.id} saved to Supabase PostgreSQL.`
        );
        setSelectedFile(null);
      } catch (err) {
        setUploadProgress(0);
        setSubmitError(
          err instanceof Error ? err.message : 'Unable to save incident or upload evidence.'
        );
      } finally {
        setSubmitting(false);
      }
      return;
    }

    // Demo Mode submission
    const errors: Record<string, string> = {};
    if (!reporterName.trim()) errors.reporterName = 'Reporter name is required.';
    if (!effectiveVillage) {
      errors.village = 'Please select or enter a village name.';
    }
    if (!landmark.trim()) errors.landmark = 'Village landmark or location detail is required.';
    if (!confirmedLocation) {
      errors.locationConfirmed = 'Please confirm the village and landmark location before saving.';
    }
    if (!impactSummary.trim()) errors.impactSummary = 'Please describe the sighting or impact.';

    if (Object.keys(errors).length > 0 || !confirmedLocation) {
      setFormErrors(errors);
      return;
    }

    setFormErrors({});
    const demoLocationDetail = [
      confirmedLocation.landmark,
      confirmedLocation.cityOrTown &&
      confirmedLocation.cityOrTown.toLowerCase() !== confirmedLocation.village.toLowerCase()
        ? confirmedLocation.cityOrTown
        : '',
      confirmedLocation.state || '',
      confirmedLocation.postalCode ? `PIN ${confirmedLocation.postalCode}` : '',
    ]
      .filter(Boolean)
      .join(', ');
    const created = addDemoIncident({
      village: confirmedLocation.village,
      district: confirmedLocation.district || undefined,
      locationDetail: demoLocationDetail || confirmedLocation.landmark,
      category,
      speciesSuspected: aiAnalysis?.possibleSpecies || undefined,
      urgency: category === 'Human Injury' || category === 'Livestock Attack' ? 'Urgent' : 'High',
      descriptionEn: `${impactSummary.trim()}${notes.trim() ? `. ${notes.trim()}` : ''}`,
      descriptionHi: `${confirmedLocation.village} (${confirmedLocation.landmark}) से साक्ष्य रिपोर्ट दर्ज।`,
      callerName: reporterName.trim(),
      channel: 'Photo Report Form',
      evidenceUrl: previewUrl || undefined,
      evidenceAiObservation: observationNote,
      latitude: confirmedLocation.latitude,
      longitude: confirmedLocation.longitude,
      gpsSource: confirmedLocation.gpsSource,
    });
    setSavedIncidentId(created.id);
    setExpandedIncidentId(created.id);
    setSavedSuccessNote(t.reportsPage.submittedBanner);
  };

  const activeDraftVillage = confirmedLocation?.village || effectiveVillage || '';
  const activeDraftCity = (confirmedLocation?.cityOrTown ?? cityOrTown).trim();
  const activeDraftDistrict = (confirmedLocation?.district ?? district).trim();
  const activeDraftState = (confirmedLocation?.state ?? stateName).trim();
  const activeDraftPin = (confirmedLocation?.postalCode ?? postalCode).trim();
  const activeDraftAdminSummary = [
    activeDraftVillage || 'Not selected',
    activeDraftCity && activeDraftCity.toLowerCase() !== activeDraftVillage.toLowerCase()
      ? activeDraftCity
      : '',
    activeDraftDistrict ? `District ${activeDraftDistrict}` : '',
    activeDraftState,
    activeDraftPin,
  ]
    .filter(Boolean)
    .join(', ');

  const handleDownloadDraft = () => {
    const draftLandmark = confirmedLocation?.landmark || landmark || 'Not specified';
    const draftGps =
      confirmedLocation && confirmedLocation.latitude !== null && confirmedLocation.longitude !== null
        ? `${formatCoordinates(confirmedLocation.latitude, confirmedLocation.longitude)}${
            confirmedLocation.accuracyMeters != null
              ? ` (±${confirmedLocation.accuracyMeters}m)`
              : ''
          } (Device GPS)`
        : gpsLabel || 'Not captured (manual village & landmark only)';

    const content = [
      'VANVAANI — WILDLIFE CONFLICT COMPENSATION APPLICATION DRAFT (DRAFT ONLY)',
      '==================================================================',
      `Draft Date: ${incidentDate}`,
      `Applicant Name: ${reporterName || profile?.full_name || 'N/A'}`,
      `Village / Locality: ${activeDraftAdminSummary}`,
      `Location / Landmark: ${draftLandmark}`,
      `GPS Coordinates: ${draftGps}`,
      `Incident Category: ${category}`,
      `Reported Loss / Sighting Summary: ${impactSummary || 'N/A'}`,
      `Field Notes: ${notes || 'N/A'}`,
      `Attached Evidence File: ${previewUrl ? fileName : 'None attached'}`,
      `AI Preliminary Suggestion (Unverified): ${aiAnalysis ? aiAnalysis.preliminaryRangerReport : 'Not run'}`,
      '',
      'PRELIMINARY NOTE:',
      'AI observations are preliminary triage suggestions only, NOT verified facts.',
      'Requires Forest Range Officer site verification and Panchnama signature.',
      '==================================================================',
    ].join('\n');

    const safeVillageSlug = (confirmedLocation?.village || effectiveVillage || 'draft').replace(
      /[^a-zA-Z0-9_-]+/g,
      '_'
    );
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `VanVaani_Compensation_Draft_${safeVillageSlug}_${incidentDate}.txt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const showLiveGate = dataMode === 'live' && (!isSupabaseConfigured || !authUser);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-10 space-y-8">
      <MewariNoticeBanner />

      <div className="no-print">
        <h1 className="text-2xl sm:text-3xl font-bold text-[#153C32]">
          {t.reportsPage.title}
        </h1>
        <p className="text-sm text-[#202824]/75 mt-1.5 max-w-3xl">
          {t.reportsPage.subtitle}
        </p>
      </div>

      {showLiveGate ? (
        <LiveAccessGate title="Sign In to View Your Reports & Upload Evidence" />
      ) : (
        <>
          {/* Submitted Reports & Status Tracking List (Live & Demo) */}
          <section className="bg-white rounded-2xl border border-[#202824]/10 p-6 space-y-4 no-print">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#202824]/10">
              <div>
                <h2 className="text-base font-bold text-[#153C32]">
                  {dataMode === 'live'
                    ? profile?.role === 'ranger'
                      ? 'Department Incidents'
                      : 'My Submitted Reports'
                    : 'Submitted Reports Status (Demo Session)'}
                </h2>
                <p className="text-xs text-[#202824]/65">
                  {dataMode === 'live'
                    ? 'Click any report below to track verification status, Ranger notes, and attached evidence.'
                    : 'Click any demo report below to inspect its status timeline and evidence.'}
                </p>
              </div>
              <span className="text-xs font-mono text-[#153C32] font-semibold tabular-nums">
                {incidents.length} record{incidents.length === 1 ? '' : 's'}
              </span>
            </div>

            {dataMode === 'live' && incidentsLoading ? (
              <div className="py-8 flex items-center justify-center gap-2 text-xs text-[#202824]/70">
                <Loader2 className="w-4 h-4 animate-spin text-[#153C32]" aria-hidden="true" />
                <span>Loading submitted reports...</span>
              </div>
            ) : incidents.length === 0 ? (
              <div className="py-6 text-center bg-[#F6F5EF]/70 rounded-xl border border-dashed border-[#202824]/15 text-xs text-[#202824]/70">
                No incidents submitted under your account yet. Use the form below or Voice Report to create one.
              </div>
            ) : (
              <div className="divide-y divide-[#202824]/10">
                {incidents.map((inc) => {
                  const isOpen = expandedIncidentId === inc.id || expandedIncidentId === inc.dbId;
                  return (
                    <div key={inc.id} className="py-3.5">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2 text-xs text-[#202824]/65">
                            <span className="font-mono font-semibold text-[#153C32] tabular-nums">
                              {inc.id}
                            </span>
                            <span>·</span>
                            <span>{inc.village}</span>
                            <span>·</span>
                            <span>{inc.reportedAt}</span>
                            {inc.evidence.length > 0 && (
                              <>
                                <span>·</span>
                                <span className="font-semibold text-[#153C32]">
                                  {inc.evidence.length} photo{inc.evidence.length > 1 ? 's' : ''} (
                                  {inc.evidence[0].verificationStatus || 'Pending Verification'})
                                </span>
                              </>
                            )}
                          </div>
                          <p className="text-sm font-semibold text-[#202824] mt-0.5">
                            {inc.category} — {inc.locationDetail}
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <UrgencyBadge urgency={inc.urgency} />
                          <StatusBadge status={inc.status} />
                          <button
                            type="button"
                            onClick={() => setExpandedIncidentId(isOpen ? null : inc.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#F6F5EF] border border-[#202824]/15 text-xs font-semibold text-[#153C32] cursor-pointer"
                          >
                            <span>{isOpen ? 'Hide' : 'Details'}</span>
                            {isOpen ? (
                              <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
                            ) : (
                              <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
                            )}
                          </button>
                          {(dataMode === 'demo' || profile?.role === 'ranger') && (
                            <Link
                              to={`/ranger/incidents/${inc.id}`}
                              className="px-2.5 py-1.5 rounded-lg bg-[#153C32] text-white text-xs font-semibold"
                            >
                              Ranger View
                            </Link>
                          )}
                        </div>
                      </div>

                      {isOpen && (
                        <div className="mt-3 p-4 rounded-xl bg-[#F6F5EF] border border-[#202824]/10 space-y-3 text-xs">
                          <p className="text-[#202824]/90 leading-relaxed">
                            <strong>Summary:</strong>{' '}
                            {language === 'hi' ? inc.descriptionHi : inc.descriptionEn}
                          </p>
                          <p className="font-mono text-[#202824]/65">
                            Coordinates: {inc.coordinates.lat}, {inc.coordinates.lng}
                            {inc.gpsSource ? ` (${inc.gpsSource})` : ''}
                          </p>
                          {inc.status === 'Rejected' && inc.rejectionReason && (
                            <p className="p-2.5 rounded-lg bg-[#912018]/10 border border-[#912018]/25 text-[#912018] font-medium">
                              Rejection Reason: {inc.rejectionReason}
                            </p>
                          )}
                          {inc.timeline.length > 0 && (
                            <div>
                              <p className="font-semibold text-[#153C32] mb-1">Latest Updates:</p>
                              <ul className="space-y-1">
                                {inc.timeline.slice(-3).map((ev) => (
                                  <li key={ev.id} className="text-[#202824]/80">
                                    <span className="font-mono text-[#153C32]">{ev.time}</span> ·{' '}
                                    <strong>{language === 'hi' ? ev.titleHi : ev.titleEn}</strong> —{' '}
                                    {language === 'hi' ? ev.detailHi : ev.detailEn}
                                  </li>
                                ))}
                              </ul>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {savedIncidentId && (
            <div
              role="status"
              className="bg-[#D9E5DC] border border-[#153C32]/25 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 no-print"
            >
              <div className="flex items-start gap-3">
                <CheckCircle2 className="w-5 h-5 text-[#153C32] shrink-0 mt-0.5" aria-hidden="true" />
                <div>
                  <p className="text-sm font-bold text-[#153C32]">
                    {savedSuccessNote} ({savedIncidentId})
                  </p>
                  <p className="text-xs text-[#202824]/80 mt-0.5">
                    {dataMode === 'live'
                      ? 'Confirmed by Supabase server.'
                      : 'Now visible in Demo Recent Reports and Demo Ranger Command Centre.'}
                  </p>
                </div>
              </div>
              {(dataMode === 'demo' || profile?.role === 'ranger') && (
                <Link
                  to={`/ranger/incidents/${savedIncidentId}`}
                  className="px-4 py-2 rounded-lg bg-[#153C32] text-white text-xs font-semibold hover:bg-[#0F2D25] whitespace-nowrap shrink-0"
                >
                  Inspect Record in Ranger View →
                </Link>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            {/* Left Column: Photo Upload + Incident Form */}
            <div className="lg:col-span-6 space-y-6 no-print">
              <div className="bg-white rounded-2xl border border-[#202824]/10 p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-base font-bold text-[#153C32]">{t.reportsPage.uploadTitle}</h2>
                  {dataMode === 'demo' && !previewUrl && (
                    <button
                      type="button"
                      onClick={() => {
                        setPreviewUrl(GENERATED_IMAGES.pugmarkTrail);
                        setFileName('sample_pugmark_gogunda_trail.jpg (Demo)');
                        setFileSizeLabel('Demo Asset');
                        setUploadStatus('sample');
                        setAiAnalysis(null);
                      }}
                      className="text-xs font-semibold text-[#153C32] hover:underline cursor-pointer"
                    >
                      {t.reportsPage.useSamplePhoto}
                    </button>
                  )}
                </div>

                <p className="text-xs text-[#7A4B08] bg-[#E7A64B]/18 border border-[#E7A64B]/35 rounded-lg px-3 py-2 font-medium leading-relaxed">
                  Safety Reminder: Never approach or attempt to photograph wild animals. Only attach photos of pugmarks, fences, or damage taken safely after the animal has left. Max size: 5 MB (JPG, PNG, WEBP).
                </p>

                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsDragging(true);
                  }}
                  onDragLeave={() => setIsDragging(false)}
                  onDrop={handleDrop}
                  className={`rounded-xl border-2 border-dashed p-6 text-center transition-colors ${
                    isDragging
                      ? 'border-[#153C32] bg-[#D9E5DC]/40'
                      : 'border-[#202824]/20 bg-[#F6F5EF]/60'
                  }`}
                >
                  <UploadCloud className="w-8 h-8 text-[#153C32] mx-auto mb-2" aria-hidden="true" />
                  <p className="text-sm font-medium text-[#202824]">{t.reportsPage.uploadHint}</p>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="sr-only"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) handleFileSelected(file);
                    }}
                  />
                  <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="px-4 py-2 rounded-lg bg-[#153C32] text-white text-xs font-semibold hover:bg-[#0F2D25] cursor-pointer min-h-[40px]"
                    >
                      {t.reportsPage.chooseFile}
                    </button>
                    {dataMode === 'demo' && (
                      <button
                        type="button"
                        onClick={() => {
                          setPreviewUrl(GENERATED_IMAGES.villageScrub);
                          setFileName('sample_village_boundary_wall.jpg (Demo)');
                          setFileSizeLabel('Demo Asset');
                          setUploadStatus('sample');
                          setAiAnalysis(null);
                        }}
                        className="px-4 py-2 rounded-lg bg-white text-[#153C32] text-xs font-semibold border border-[#153C32]/20 hover:bg-[#D9E5DC]/35 cursor-pointer min-h-[40px]"
                      >
                        {t.reportsPage.useSamplePhoto}
                      </button>
                    )}
                  </div>
                  {formErrors.photo && (
                    <p role="alert" className="text-xs text-[#912018] mt-2 font-medium">
                      {formErrors.photo}
                    </p>
                  )}
                </div>

                {uploadProgress > 0 && submitting && (
                  <div className="space-y-1.5">
                    <div className="flex justify-between text-[11px] font-semibold text-[#153C32]">
                      <span>Uploading to private Storage...</span>
                      <span className="tabular-nums">{uploadProgress}%</span>
                    </div>
                    <div className="h-2 rounded-full bg-[#F6F5EF] overflow-hidden">
                      <div
                        style={{ width: `${uploadProgress}%` }}
                        className="h-full bg-[#153C32] transition-all duration-200"
                      />
                    </div>
                  </div>
                )}

                {previewUrl ? (
                  <div className="rounded-xl border border-[#202824]/12 overflow-hidden bg-[#F6F5EF]">
                    <img
                      src={previewUrl}
                      alt="Selected field evidence preview"
                      referrerPolicy="no-referrer"
                      className="w-full h-56 object-cover"
                    />
                    <div className="px-4 py-3 bg-white flex flex-wrap items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <FileImage className="w-4 h-4 text-[#153C32] shrink-0" aria-hidden="true" />
                          <span className="text-xs font-semibold text-[#202824] truncate">
                            {fileName}
                          </span>
                        </div>
                        <p className="text-[11px] text-[#14532D] font-medium mt-0.5">
                          Status:{' '}
                          {uploadStatus === 'uploaded'
                            ? `Uploaded to Supabase Storage (${fileSizeLabel})`
                            : uploadStatus === 'ready'
                              ? `Ready for upload (${fileSizeLabel})`
                              : `Demo sample loaded (${fileSizeLabel})`}
                        </p>
                      </div>
                      <div className="flex items-center gap-3 shrink-0">
                        <button
                          type="button"
                          disabled={analyzingAi}
                          onClick={() => void runGeminiPhotoAnalysis(selectedFile)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#153C32] text-white text-xs font-semibold hover:bg-[#0F2D25] disabled:opacity-50 cursor-pointer"
                        >
                          {analyzingAi ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                          ) : (
                            <Sparkles className="w-3.5 h-3.5 text-[#E7A64B]" aria-hidden="true" />
                          )}
                          <span>{analyzingAi ? 'Analyzing...' : 'Analyze with Gemini AI'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={handleClearPhoto}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-[#912018] hover:underline cursor-pointer min-h-[36px]"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>{t.reportsPage.removePhoto}</span>
                        </button>
                      </div>
                    </div>
                  </div>
                ) : (
                  <p className="text-xs text-[#202824]/65 bg-[#F6F5EF] rounded-lg px-3.5 py-2.5">
                    Upload Status: No photograph currently selected.
                  </p>
                )}
              </div>

              {/* Incident Information & Upload Target Form */}
              <form
                onSubmit={(e) => void handleSubmit(e)}
                className="bg-white rounded-2xl border border-[#202824]/10 p-6 space-y-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-base font-bold text-[#153C32]">{t.reportsPage.formTitle}</h2>
                  {dataMode === 'demo' && (
                    <button
                      type="button"
                      onClick={handleFillDemoSample}
                      className="text-xs font-semibold text-[#153C32] hover:underline cursor-pointer"
                    >
                      Fill Demo Sample (Optional)
                    </button>
                  )}
                </div>

                {dataMode === 'live' && incidents.length > 0 && (
                  <div>
                    <label
                      htmlFor="rep-target"
                      className="block text-xs font-semibold text-[#202824] mb-1"
                    >
                      Attach Evidence To
                    </label>
                    <select
                      id="rep-target"
                      value={targetIncidentDbId}
                      onChange={(e) => setTargetIncidentDbId(e.target.value)}
                      className="w-full rounded-xl border border-[#202824]/20 bg-[#F6F5EF] px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#153C32]"
                    >
                      <option value="new">Create New Incident Report (+ Attach Photo)</option>
                      {incidents.map((inc) => (
                        <option key={inc.id} value={inc.dbId || ''}>
                          {inc.id} — {inc.village} ({inc.category})
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {(dataMode === 'demo' || targetIncidentDbId === 'new') && (
                  <>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label
                          htmlFor="rep-name"
                          className="block text-xs font-semibold text-[#202824] mb-1"
                        >
                          Applicant / Reporter Name
                        </label>
                        <input
                          id="rep-name"
                          type="text"
                          value={reporterName}
                          onChange={(e) => setReporterName(e.target.value)}
                          readOnly={dataMode === 'live' && Boolean(profile?.full_name)}
                          placeholder="Enter full name"
                          className="w-full rounded-xl border border-[#202824]/20 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#153C32]"
                        />
                        {formErrors.reporterName && (
                          <p className="text-xs text-[#912018] mt-1">{formErrors.reporterName}</p>
                        )}
                      </div>

                      <div>
                        <label
                          htmlFor="rep-date"
                          className="block text-xs font-semibold text-[#202824] mb-1"
                        >
                          Incident Date
                        </label>
                        <input
                          id="rep-date"
                          type="date"
                          value={incidentDate}
                          onChange={(e) => setIncidentDate(e.target.value)}
                          className="w-full rounded-xl border border-[#202824]/20 px-3.5 py-2.5 text-sm font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-[#153C32]"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label
                          htmlFor="rep-village"
                          className="block text-xs font-semibold text-[#202824] mb-1"
                        >
                          Village / Gram Panchayat
                        </label>
                        <select
                          id="rep-village"
                          value={villageSelection}
                          onChange={(e) => {
                            const val = e.target.value;
                            setVillageSelection(val);
                            if (val !== OTHER_VILLAGE_VALUE) setCustomVillage('');
                            setLocationIsDemo(false);
                            setConfirmedLocation(null);
                            setFormErrors((prev) => {
                              const next = { ...prev };
                              delete next.village;
                              return next;
                            });
                          }}
                          className="w-full rounded-xl border border-[#202824]/20 bg-[#F6F5EF] px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#153C32]"
                        >
                          <option value="">Select village / gram panchayat...</option>
                          {UDAIPUR_VILLAGES.map((v) => (
                            <option key={v} value={v}>
                              {v}
                            </option>
                          ))}
                          <option value={OTHER_VILLAGE_VALUE}>Other village (enter manually)</option>
                        </select>
                        {villageSelection === OTHER_VILLAGE_VALUE && (
                          <input
                            id="rep-custom-village"
                            type="text"
                            value={customVillage}
                            onChange={(e) => {
                              setCustomVillage(e.target.value);
                              setLocationIsDemo(false);
                              setConfirmedLocation(null);
                              setFormErrors((prev) => {
                                const next = { ...prev };
                                delete next.village;
                                return next;
                              });
                            }}
                            placeholder="Enter your village name"
                            aria-label="Custom village name"
                            className="mt-2 w-full rounded-xl border border-[#202824]/20 px-3.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#153C32]"
                          />
                        )}
                        {formErrors.village && (
                          <p role="alert" className="text-xs text-[#912018] mt-1">
                            {formErrors.village}
                          </p>
                        )}
                      </div>

                      <div>
                        <label
                          htmlFor="rep-category"
                          className="block text-xs font-semibold text-[#202824] mb-1"
                        >
                          Incident Category
                        </label>
                        <select
                          id="rep-category"
                          value={category}
                          onChange={(e) => setCategory(e.target.value as IncidentCategory)}
                          className="w-full rounded-xl border border-[#202824]/20 bg-[#F6F5EF] px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#153C32]"
                        >
                          <option value="Livestock Attack">Livestock Attack</option>
                          <option value="Leopard Sighting">Leopard Sighting</option>
                          <option value="Pugmark / Tracks">Pugmark / Tracks</option>
                          <option value="Animal Trapped / Injured">Animal Trapped / Injured</option>
                          <option value="Human Injury">Human Injury</option>
                        </select>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label
                          htmlFor="rep-city"
                          className="block text-xs font-semibold text-[#202824] mb-1"
                        >
                          City / Town (Optional)
                        </label>
                        <input
                          id="rep-city"
                          type="text"
                          value={cityOrTown}
                          onChange={(e) => {
                            setCityOrTown(e.target.value);
                            setLocationIsDemo(false);
                            setConfirmedLocation(null);
                          }}
                          placeholder="Auto-filled from GPS or enter manually"
                          className="w-full rounded-xl border border-[#202824]/20 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#153C32]"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="rep-district"
                          className="block text-xs font-semibold text-[#202824] mb-1"
                        >
                          District (Optional)
                        </label>
                        <input
                          id="rep-district"
                          type="text"
                          value={district}
                          onChange={(e) => {
                            setDistrict(e.target.value);
                            setLocationIsDemo(false);
                            setConfirmedLocation(null);
                          }}
                          placeholder="Auto-filled from GPS or enter manually"
                          className="w-full rounded-xl border border-[#202824]/20 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#153C32]"
                        />
                      </div>
                    </div>

                    {(stateName || postalCode) && (
                      <p className="text-[11px] text-[#202824]/70 -mt-2">
                        {[
                          stateName ? `State: ${stateName}` : '',
                          postalCode ? `PIN: ${postalCode}` : '',
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </p>
                    )}

                    <div>
                      <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                        <label
                          htmlFor="rep-landmark"
                          className="block text-xs font-semibold text-[#202824]"
                        >
                          Location / Landmark
                        </label>
                        <button
                          type="button"
                          disabled={detectingGps || geocoding}
                          onClick={() => void handleDetectGps()}
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#153C32] hover:underline cursor-pointer disabled:opacity-60"
                        >
                          {detectingGps || geocoding ? (
                            <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />
                          ) : (
                            <LocateFixed className="w-3 h-3" aria-hidden="true" />
                          )}
                          <span>
                            {detectingGps
                              ? 'Requesting GPS...'
                              : geocoding
                                ? 'Looking up address...'
                                : 'Detect My Location'}
                          </span>
                        </button>
                      </div>
                      {locationIsDemo && (
                        <p className="text-[11px] font-semibold text-[#7A4B08] bg-[#E7A64B]/18 border border-[#E7A64B]/35 rounded-lg px-2.5 py-1 mb-2">
                          Demo sample data loaded — replace with your actual village and landmark before confirming.
                        </p>
                      )}
                      <div className="flex flex-col sm:flex-row gap-2">
                        <input
                          id="rep-landmark"
                          type="text"
                          value={landmark}
                          onChange={(e) => {
                            setLandmark(e.target.value);
                            setLocationIsDemo(false);
                            setConfirmedLocation(null);
                            setFormErrors((prev) => {
                              const next = { ...prev };
                              delete next.landmark;
                              return next;
                            });
                          }}
                          placeholder="Enter nearby road, temple, enclosure, or trail"
                          className="flex-1 rounded-xl border border-[#202824]/20 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#153C32]"
                        />
                        {confirmedLocation ? (
                          <button
                            type="button"
                            onClick={() => setConfirmedLocation(null)}
                            className="px-3.5 py-2.5 rounded-xl text-xs font-semibold border whitespace-nowrap cursor-pointer min-h-[42px] bg-[#D9E5DC] text-[#153C32] border-[#153C32]/25 hover:bg-[#D9E5DC]/80"
                          >
                            Edit Location
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={handleConfirmLocation}
                            className="px-3.5 py-2.5 rounded-xl text-xs font-semibold border whitespace-nowrap cursor-pointer min-h-[42px] bg-[#153C32] text-white border-[#153C32] hover:bg-[#0F2D25]"
                          >
                            Confirm Location
                          </button>
                        )}
                      </div>
                      {gpsLabel && gpsCoords.lat !== null && (
                        <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px] font-mono text-[#14532D] font-semibold">
                          <span role="status">Captured: {gpsLabel}</span>
                          <button
                            type="button"
                            onClick={handleClearGps}
                            className="font-sans text-[#912018] hover:underline cursor-pointer"
                          >
                            Clear
                          </button>
                        </div>
                      )}
                      {geocoding && (
                        <p
                          role="status"
                          className="mt-1.5 flex items-center gap-1.5 text-[11px] text-[#153C32] font-medium"
                        >
                          <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />
                          <span>Looking up village, city, and district from GPS coordinates...</span>
                        </p>
                      )}
                      {geocodeResult && !geocoding && (
                        <div className="mt-2 p-2.5 rounded-lg bg-[#F6F5EF] border border-[#153C32]/15 text-[11px] text-[#202824]">
                          <p className="font-semibold text-[#153C32] flex items-center gap-1.5">
                            <MapPin className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                            <span>
                              Detected Address ({geocodeResult.provider === 'google' ? 'Google Geocoding' : 'OpenStreetMap Nominatim'})
                            </span>
                          </p>
                          <p className="mt-0.5 text-[#202824]/85 leading-relaxed">
                            {formatReverseGeocodeSummary(geocodeResult)}
                          </p>
                          {accuracyMeters !== null && (
                            <p className="mt-0.5 font-mono text-[#202824]/65">
                              GPS accuracy radius: ±{accuracyMeters} m
                            </p>
                          )}
                        </div>
                      )}
                      {geocodeNotice && !confirmedLocation && (
                        <p className="mt-1.5 text-[11px] font-medium text-[#7A4B08] bg-[#E7A64B]/18 border border-[#E7A64B]/35 rounded-lg px-2.5 py-1.5 leading-relaxed">
                          {geocodeNotice}
                        </p>
                      )}
                      {geocodeError && (
                        <p role="alert" className="text-[11px] text-[#7A4B08] font-medium mt-1.5 leading-relaxed">
                          {geocodeError}
                        </p>
                      )}
                      {gpsError && (
                        <p role="alert" className="text-[11px] text-[#912018] font-medium mt-1.5 leading-relaxed">
                          {gpsError}
                        </p>
                      )}
                      {!gpsError && !gpsLabel && gpsPermissionState === 'denied' && (
                        <p className="text-[11px] text-[#7A4B08] mt-1.5 leading-relaxed">
                          Browser location permission is currently blocked. Enable it in site settings to capture GPS, or confirm your village and landmark manually.
                        </p>
                      )}
                      {confirmedLocation && (
                        <div
                          role="status"
                          className="mt-2 p-2.5 rounded-lg bg-[#D9E5DC]/55 border border-[#153C32]/20 text-[11px] text-[#153C32]"
                        >
                          <p className="font-bold flex items-center gap-1.5">
                            <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>
                              Location Confirmed
                              {confirmedLocation.isDemoData ? ' (Demo Sample Data)' : ''}
                            </span>
                          </p>
                          <p className="text-[#202824]/85 mt-0.5">
                            {activeDraftAdminSummary} — {confirmedLocation.landmark}
                          </p>
                          <p className="font-mono text-[#202824]/70 mt-0.5">
                            {confirmedLocation.latitude !== null && confirmedLocation.longitude !== null
                              ? `${formatCoordinates(confirmedLocation.latitude, confirmedLocation.longitude)}${
                                  confirmedLocation.accuracyMeters != null
                                    ? ` (±${confirmedLocation.accuracyMeters}m)`
                                    : ''
                                } (Device GPS)`
                              : 'No GPS coordinates captured — manual village & landmark only'}
                          </p>
                        </div>
                      )}
                      {formErrors.landmark && (
                        <p role="alert" className="text-xs text-[#912018] mt-1">
                          {formErrors.landmark}
                        </p>
                      )}
                      {formErrors.locationConfirmed && (
                        <p role="alert" className="text-xs text-[#912018] mt-1 font-medium">
                          {formErrors.locationConfirmed}
                        </p>
                      )}
                    </div>

                    <div>
                      <label
                        htmlFor="rep-impact"
                        className="block text-xs font-semibold text-[#202824] mb-1"
                      >
                        Sighting or Livestock Impact Details
                      </label>
                      <input
                        id="rep-impact"
                        type="text"
                        value={impactSummary}
                        onChange={(e) => setImpactSummary(e.target.value)}
                        placeholder="e.g., Pugmarks near stone enclosure"
                        className="w-full rounded-xl border border-[#202824]/20 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#153C32]"
                      />
                      {formErrors.impactSummary && (
                        <p className="text-xs text-[#912018] mt-1">{formErrors.impactSummary}</p>
                      )}
                    </div>

                    <div>
                      <label
                        htmlFor="rep-notes"
                        className="block text-xs font-semibold text-[#202824] mb-1"
                      >
                        Additional Field Notes
                      </label>
                      <textarea
                        id="rep-notes"
                        rows={3}
                        value={notes}
                        onChange={(e) => setNotes(e.target.value)}
                        placeholder="Optional time, lighting, or enclosure condition notes..."
                        className="w-full rounded-xl border border-[#202824]/20 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#153C32]"
                      />
                    </div>
                  </>
                )}

                {submitError && (
                  <div
                    role="alert"
                    className="p-3 rounded-xl bg-[#912018]/10 border border-[#912018]/25 text-xs font-semibold text-[#912018]"
                  >
                    {submitError}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-3.5 px-5 rounded-xl bg-[#153C32] text-white text-sm font-semibold hover:bg-[#0F2D25] disabled:opacity-60 transition-colors cursor-pointer min-h-[48px] inline-flex items-center justify-center gap-2"
                >
                  {submitting && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
                  <span>
                    {submitting
                      ? 'Saving & Uploading...'
                      : dataMode === 'live' && targetIncidentDbId !== 'new'
                        ? 'Upload Evidence to Selected Incident'
                        : t.reportsPage.submitEvidenceBtn}
                  </span>
                </button>
              </form>
            </div>

            {/* Right Column: Gemini AI Multimodal Analysis + Compensation Draft Preview */}
            <div className="lg:col-span-6 space-y-6">
              <div className="bg-[#D9E5DC]/45 rounded-2xl border border-[#153C32]/15 p-6 space-y-3 no-print">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-base font-bold text-[#153C32] flex items-center gap-2">
                    <Sparkles className="w-4 h-4" aria-hidden="true" />
                    <span>Gemini Vision Evidence Observation (Preliminary)</span>
                  </h2>
                  {aiAnalysis && (
                    <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded bg-white text-[#153C32] border border-[#153C32]/20">
                      {aiAnalysis.confidenceLevel}
                    </span>
                  )}
                </div>

                {analyzingAi ? (
                  <div className="py-4 flex items-center gap-2 text-xs font-medium text-[#153C32]">
                    <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                    <span>Analyzing evidence image with Gemini multimodal vision...</span>
                  </div>
                ) : aiAnalysisError ? (
                  <div
                    role="alert"
                    className="p-3 rounded-xl bg-[#912018]/10 border border-[#912018]/25 text-xs text-[#912018] font-medium flex items-start gap-2"
                  >
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                    <span>{aiAnalysisError}</span>
                  </div>
                ) : aiAnalysis ? (
                  <div className="space-y-2.5 text-xs text-[#202824]">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div className="bg-white rounded-xl p-3 border border-[#202824]/10">
                        <span className="text-[#202824]/60 block">Observed Evidence Type</span>
                        <span className="font-semibold text-[#153C32] mt-0.5 block">
                          {aiAnalysis.evidenceCategory}
                        </span>
                      </div>
                      <div className="bg-white rounded-xl p-3 border border-[#202824]/10">
                        <span className="text-[#202824]/60 block">Possible Species (Tentative)</span>
                        <span className="font-semibold text-[#153C32] mt-0.5 block">
                          {aiAnalysis.possibleSpecies || 'Inconclusive / Not Clearly Visible'}
                        </span>
                      </div>
                    </div>
                    <p className="text-sm text-[#202824] leading-relaxed bg-white rounded-xl p-3.5 border border-[#202824]/10">
                      {aiAnalysis.aiDescription}
                    </p>
                    <p className="leading-relaxed">
                      <strong className="text-[#153C32]">Uncertainty Note:</strong>{' '}
                      {aiAnalysis.uncertaintyExplanation}
                    </p>
                    <p className="leading-relaxed">
                      <strong className="text-[#153C32]">Preliminary Ranger Summary:</strong>{' '}
                      {aiAnalysis.preliminaryRangerReport}
                    </p>
                  </div>
                ) : (
                  <p className="text-sm text-[#202824] leading-relaxed">
                    {previewUrl
                      ? 'Photo selected. Click "Analyze with Gemini AI" above to generate a preliminary visual description and uncertainty note for Range Officer review.'
                      : 'Attach a field photograph on the left to run Gemini multimodal evidence analysis.'}
                  </p>
                )}

                <p className="text-xs text-[#7A4B08] bg-[#E7A64B]/20 border border-[#E7A64B]/35 rounded-lg px-3 py-2 font-medium">
                  {aiAnalysis?.disclaimer ||
                    'AI Suggestion Only — Not Verified Fact. Authorised Forest Range Officer field inspection and Panchnama verification are mandatory.'}
                </p>
              </div>

              <div className="bg-white rounded-2xl border border-[#202824]/12 p-6 sm:p-8 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#202824]/12 no-print">
                  <div>
                    <h2 className="text-base font-bold text-[#153C32]">
                      {t.reportsPage.compensationTitle}
                    </h2>
                    <p className="text-[11px] font-semibold text-[#7A4B08] mt-0.5">
                      DRAFT ONLY — Local printable worksheet (not submitted as a government claim)
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => window.print()}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#F6F5EF] border border-[#202824]/15 text-xs font-semibold text-[#202824] hover:bg-[#D9E5DC]/50 cursor-pointer"
                    >
                      <Printer className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{t.reportsPage.printPreviewBtn}</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleDownloadDraft}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#153C32] text-white text-xs font-semibold hover:bg-[#0F2D25] cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{t.reportsPage.downloadDraftBtn}</span>
                    </button>
                  </div>
                </div>

                <div className="space-y-4 text-sm">
                  <div className="text-center border-b border-[#202824]/10 pb-4">
                    <p className="text-xs font-semibold text-[#153C32]">
                      DRAFT ONLY · EX-GRATIA APPLICATION WORKSHEET
                    </p>
                    <h3 className="text-lg font-bold text-[#202824] mt-1">
                      Wildlife Conflict Relief & Compensation Draft
                    </h3>
                    <p className="text-xs text-[#202824]/65 mt-0.5">
                      For Forest Department Panchnama Review
                      {activeDraftDistrict ? ` · ${activeDraftDistrict} District` : ''}
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs bg-[#F6F5EF] p-4 rounded-xl">
                    <div>
                      <span className="text-[#202824]/60 block">Applicant Name</span>
                      <span className="font-semibold text-[#202824] mt-0.5 block">
                        {reporterName || profile?.full_name || '—'}
                      </span>
                    </div>
                    <div>
                      <span className="text-[#202824]/60 block">Date of Incident</span>
                      <span className="font-mono font-semibold text-[#202824] mt-0.5 block tabular-nums">
                        {incidentDate}
                      </span>
                    </div>
                    <div>
                      <span className="text-[#202824]/60 block">Village & District</span>
                      <span className="font-semibold text-[#202824] mt-0.5 block">
                        {activeDraftAdminSummary}
                      </span>
                    </div>
                    <div>
                      <span className="text-[#202824]/60 block">Incident Category</span>
                      <span className="font-semibold text-[#202824] mt-0.5 block">{category}</span>
                    </div>
                  </div>

                  <div className="space-y-2 text-xs leading-relaxed text-[#202824]/85">
                    <p>
                      <strong className="text-[#153C32]">Location Detail:</strong>{' '}
                      {confirmedLocation?.landmark || landmark || '—'}
                      {gpsLabel ? ` (${gpsLabel})` : ''}
                    </p>
                    <p>
                      <strong className="text-[#153C32]">Claim / Impact Statement:</strong>{' '}
                      {impactSummary || '—'}
                    </p>
                    <p>
                      <strong className="text-[#153C32]">Field Notes:</strong> {notes || '—'}
                    </p>
                    <p>
                      <strong className="text-[#153C32]">Evidence Attachment:</strong>{' '}
                      {previewUrl ? `Attached (${fileName})` : 'No photograph attached'}
                    </p>
                    {aiAnalysis && (
                      <p>
                        <strong className="text-[#153C32]">AI Observation (Unverified):</strong>{' '}
                        {aiAnalysis.preliminaryRangerReport}
                      </p>
                    )}
                  </div>

                  <div className="pt-4 border-t border-dashed border-[#202824]/20 flex flex-col sm:flex-row justify-between gap-4 text-xs text-[#202824]/70">
                    <div>
                      <p className="font-semibold text-[#202824]">Citizen Signature / Thumbprint</p>
                      <p className="mt-4 border-t border-[#202824]/25 pt-1 w-44">
                        {reporterName || profile?.full_name || 'Applicant'}
                      </p>
                    </div>
                    <div>
                      <p className="font-semibold text-[#202824]">
                        Range Officer Panchnama Verification
                      </p>
                      <p className="mt-4 border-t border-[#202824]/25 pt-1 w-48">
                        Pending Field Inspection
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
