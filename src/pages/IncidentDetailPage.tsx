import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  Clock,
  Loader2,
  MapPin,
  MessageSquare,
  Phone,
  ShieldAlert,
  Sparkles,
  UserCheck,
  X,
} from 'lucide-react';
import { LiveAccessGate } from '../components/LiveAccessGate';
import { MewariNoticeBanner } from '../components/MewariNoticeBanner';
import { AlertStatusBadge, StatusBadge, UrgencyBadge } from '../components/StatusBadge';
import { useApp } from '../context/AppContext';
import { translations } from '../i18n/translations';
import { requestRangerBriefing } from '../services/geminiApi';
import { fetchIncidentByNumberOrId, fetchRangerRoster } from '../services/vanvaaniApi';
import {
  AiPriorityLevel,
  EvidenceVerificationStatus,
  Incident,
  IncidentStatus,
  IncidentUrgency,
} from '../types/incident';

const ALL_STATUSES: IncidentStatus[] = [
  'Pending Verification',
  'Patrol Dispatched',
  'On-Site Assessment',
  'Resolved',
  'Rejected',
];

const UDAIPUR_VILLAGES: Incident['village'][] = [
  'Gogunda',
  'Jhadol',
  'Sayra',
  'Bagrunda',
  'Phalasiya',
  'Kotra',
];

export function IncidentDetailPage() {
  const { id } = useParams<{ id: string }>();
  const {
    language,
    dataMode,
    isSupabaseConfigured,
    authUser,
    profile,
    accessToken,
    incidents,
    updateLiveIncident,
    verifyLiveEvidence,
    assignLiveIncident,
    publishLiveAlert,
    updateDemoIncidentStatus,
    updateDemoAlertDecision,
    verifyDemoEvidence,
    assignDemoIncident,
  } = useApp();
  const t = translations[language];

  const contextMatch = incidents.find((inc) => inc.id === id || inc.dbId === id) || null;
  const [fetchedIncident, setFetchedIncident] = useState<Incident | null>(null);
  const [loadingDetail, setLoadingDetail] = useState<boolean>(false);
  const [detailError, setDetailError] = useState<string>('');

  const incident = contextMatch || (dataMode === 'live' ? fetchedIncident : null);

  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);
  const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({});
  const [feedbackMsg, setFeedbackMsg] = useState<string>('');
  const [actionError, setActionError] = useState<string>('');
  const [savingStatus, setSavingStatus] = useState<boolean>(false);
  const [savingAssignment, setSavingAssignment] = useState<boolean>(false);
  const [verifyingEvidenceId, setVerifyingEvidenceId] = useState<string | null>(null);

  // Gemini Ranger Briefing & Advisory Generator
  const [generatingBriefing, setGeneratingBriefing] = useState<boolean>(false);
  const [aiBriefingSummary, setAiBriefingSummary] = useState<string>('');
  const [aiNextSteps, setAiNextSteps] = useState<string[]>([]);

  // Ranger Status & Rejection form state
  const [nextStatus, setNextStatus] = useState<IncidentStatus>('Pending Verification');
  const [severityConfirmed, setSeverityConfirmed] = useState<IncidentUrgency>('High');
  const [speciesSuspected, setSpeciesSuspected] = useState<string>('');
  const [investigationNotes, setInvestigationNotes] = useState<string>('');
  const [rejectionReason, setRejectionReason] = useState<string>('');

  // Editable Community Alert state (works in both Live & Demo modes)
  const [alertVillages, setAlertVillages] = useState<string[]>([]);
  const [alertRadiusKm, setAlertRadiusKm] = useState<number>(3);
  const [alertSeverity, setAlertSeverity] = useState<AiPriorityLevel>('High');
  const [alertMessageEn, setAlertMessageEn] = useState<string>('');
  const [alertMessageHi, setAlertMessageHi] = useState<string>('');
  const [alertReviewNotes, setAlertReviewNotes] = useState<string>('');
  const [savingAlert, setSavingAlert] = useState<boolean>(false);

  // Ranger assignment roster
  const [rangerRoster, setRangerRoster] = useState<Array<{ id: string; full_name: string }>>([]);
  const [selectedAssigneeId, setSelectedAssigneeId] = useState<string>('');

  useEffect(() => {
    if (incident) {
      setNextStatus(incident.status);
      setSeverityConfirmed(incident.severityConfirmed || incident.urgency);
      setSpeciesSuspected(incident.speciesSuspected || '');
      setRejectionReason(incident.rejectionReason || '');
      setAiBriefingSummary(incident.aiSummary || '');
      setAlertVillages(incident.suggestedAlert.targetVillages);
      setAlertRadiusKm(incident.suggestedAlert.radiusKm || 3);
      setAlertSeverity(
        incident.suggestedAlert.severity ||
          (incident.urgency === 'Urgent' ? 'Critical' : incident.urgency === 'High' ? 'High' : 'Medium')
      );
      setAlertMessageEn(incident.suggestedAlert.messageEn);
      setAlertMessageHi(incident.suggestedAlert.messageHi);
      setAlertReviewNotes(incident.suggestedAlert.reviewNotes || '');
      if (incident.assignedTo?.id) {
        setSelectedAssigneeId(incident.assignedTo.id);
      }
    }
  }, [incident]);

  useEffect(() => {
    if (
      dataMode !== 'live' ||
      !isSupabaseConfigured ||
      !authUser ||
      profile?.role !== 'ranger' ||
      !id ||
      contextMatch
    ) {
      return;
    }

    let cancelled = false;
    setLoadingDetail(true);
    setDetailError('');
    fetchIncidentByNumberOrId(id)
      .then((res) => {
        if (!cancelled) setFetchedIncident(res);
      })
      .catch((err) => {
        if (!cancelled) {
          setDetailError(err instanceof Error ? err.message : 'Unable to load incident.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingDetail(false);
      });

    return () => {
      cancelled = true;
    };
  }, [dataMode, isSupabaseConfigured, authUser, profile?.role, id, contextMatch]);

  useEffect(() => {
    if (dataMode !== 'live' || !accessToken || profile?.role !== 'ranger') return;
    let cancelled = false;
    fetchRangerRoster(accessToken).then((list) => {
      if (cancelled) return;
      if (list.length > 0) {
        setRangerRoster(list);
        setSelectedAssigneeId((prev) => prev || list[0].id);
      } else if (profile) {
        setRangerRoster([{ id: profile.id, full_name: profile.full_name }]);
        setSelectedAssigneeId((prev) => prev || profile.id);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [dataMode, accessToken, profile]);

  const liveBlocked =
    dataMode === 'live' && (!isSupabaseConfigured || !authUser || profile?.role !== 'ranger');

  if (liveBlocked) {
    return (
      <div className="space-y-6">
        <MewariNoticeBanner />
        <LiveAccessGate requireRanger />
      </div>
    );
  }

  if (loadingDetail) {
    return (
      <div className="max-w-3xl mx-auto py-16 text-center flex items-center justify-center gap-2 text-sm text-[#202824]/70">
        <Loader2 className="w-5 h-5 animate-spin text-[#153C32]" aria-hidden="true" />
        <span>Loading incident details from Supabase...</span>
      </div>
    );
  }

  if (detailError) {
    return (
      <div className="max-w-3xl mx-auto py-12 px-4 space-y-4">
        <div className="p-4 rounded-xl bg-[#912018]/10 border border-[#912018]/25 text-sm text-[#912018]">
          {detailError}
        </div>
        <Link
          to="/ranger"
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#153C32] text-white text-xs font-semibold"
        >
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          <span>{t.incidentDetail.backToCommand}</span>
        </Link>
      </div>
    );
  }

  if (!incident) {
    return (
      <div className="max-w-3xl mx-auto py-12 px-4 text-center space-y-4">
        <h1 className="text-xl font-bold text-[#153C32]">Incident Record Not Found</h1>
        <p className="text-sm text-[#202824]/70">
          The requested incident ID ({id}) could not be located.
        </p>
        <Link
          to="/ranger"
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#153C32] text-white text-xs font-semibold"
        >
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          <span>{t.incidentDetail.backToCommand}</span>
        </Link>
      </div>
    );
  }

  const handleGenerateAiBriefing = async () => {
    setActionError('');
    setFeedbackMsg('');
    setGeneratingBriefing(true);
    try {
      const res = await requestRangerBriefing(
        {
          incidentNumber: incident.id,
          village: incident.village,
          locationDetail: incident.locationDetail,
          category: incident.category,
          urgency: incident.urgency,
          speciesSuspected: speciesSuspected || incident.speciesSuspected,
          description: incident.descriptionEn,
          evidenceNotes: incident.evidence.map((e) => e.aiObservation || e.captionEn).filter(Boolean),
          mode: dataMode,
        },
        dataMode === 'live' ? accessToken : null
      );
      setAiBriefingSummary(res.aiIncidentSummary);
      setAiNextSteps(res.recommendedNextSteps);
      setAlertMessageEn(res.advisoryEn);
      setAlertMessageHi(res.advisoryHi);
      setAlertRadiusKm(res.recommendedRadiusKm);
      setFeedbackMsg(
        'Gemini generated an incident briefing and bilingual community advisory draft. Review and edit before approving.'
      );
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Unable to generate Gemini Ranger briefing.'
      );
    } finally {
      setGeneratingBriefing(false);
    }
  };

  const handleSaveRangerUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    setActionError('');
    setFeedbackMsg('');

    if (nextStatus === 'Rejected' && !rejectionReason.trim()) {
      setActionError('A clear rejection reason is required when marking an incident as Rejected.');
      return;
    }

    if (dataMode === 'live') {
      if (!incident.dbId) {
        setActionError('Missing database incident UUID.');
        return;
      }
      setSavingStatus(true);
      try {
        await updateLiveIncident({
          incidentDbId: incident.dbId,
          previousStatus: incident.status,
          newStatus: nextStatus,
          severityConfirmed,
          speciesSuspected,
          notes: investigationNotes,
          rejectionReason: nextStatus === 'Rejected' ? rejectionReason.trim() : undefined,
          aiSummary: aiBriefingSummary.trim() || undefined,
        });
        setInvestigationNotes('');
        setFeedbackMsg(
          `Saved official status "${nextStatus}" and investigation note to Supabase.`
        );
      } catch (err) {
        setActionError(err instanceof Error ? err.message : 'Failed to update incident.');
      } finally {
        setSavingStatus(false);
      }
      return;
    }

    updateDemoIncidentStatus(incident.id, nextStatus, {
      notes: investigationNotes,
      rejectionReason: nextStatus === 'Rejected' ? rejectionReason.trim() : undefined,
      aiSummary: aiBriefingSummary.trim() || undefined,
      severityConfirmed,
      speciesSuspected: speciesSuspected.trim() || undefined,
    });
    setInvestigationNotes('');
    setFeedbackMsg(`Incident ${incident.id} status updated to "${nextStatus}" in Demo Mode.`);
  };

  const handleAssignRanger = async () => {
    setActionError('');
    setFeedbackMsg('');

    if (dataMode === 'live') {
      if (!incident.dbId || !selectedAssigneeId) {
        setActionError('Please select a Ranger to assign.');
        return;
      }
      const assigneeName =
        rangerRoster.find((r) => r.id === selectedAssigneeId)?.full_name || 'Assigned Ranger';
      setSavingAssignment(true);
      try {
        await assignLiveIncident({
          incidentDbId: incident.dbId,
          assignedTo: selectedAssigneeId,
          currentStatus: incident.status,
          assigneeName,
        });
        setFeedbackMsg(`Incident ${incident.id} assigned to ${assigneeName} in Supabase.`);
      } catch (err) {
        setActionError(err instanceof Error ? err.message : 'Failed to assign incident.');
      } finally {
        setSavingAssignment(false);
      }
      return;
    }

    assignDemoIncident(incident.id, 'RFO Devendra Singh Rathore (Demo)');
    setFeedbackMsg(`Incident ${incident.id} assigned in Demo Mode.`);
  };

  const handleVerifyEvidence = async (
    evidenceId: string,
    verificationStatus: EvidenceVerificationStatus
  ) => {
    setActionError('');
    setFeedbackMsg('');

    if (dataMode === 'live') {
      setVerifyingEvidenceId(evidenceId);
      try {
        await verifyLiveEvidence({ evidenceId, verificationStatus });
        setFeedbackMsg(`Evidence verification updated to "${verificationStatus}" in Supabase.`);
      } catch (err) {
        setActionError(
          err instanceof Error ? err.message : 'Failed to update evidence verification.'
        );
      } finally {
        setVerifyingEvidenceId(null);
      }
      return;
    }

    verifyDemoEvidence(incident.id, evidenceId, verificationStatus);
    setFeedbackMsg(`Evidence marked "${verificationStatus}" in Demo Mode.`);
  };

  const toggleAlertVillage = (v: string) => {
    setAlertVillages((prev) =>
      prev.includes(v) ? (prev.length > 1 ? prev.filter((item) => item !== v) : prev) : [...prev, v]
    );
  };

  const handleAlertDecision = async (decision: 'Approved' | 'Rejected') => {
    setActionError('');
    setFeedbackMsg('');

    if (!alertMessageEn.trim() || !alertMessageHi.trim()) {
      setActionError('Both English and Hindi advisory text must be present.');
      return;
    }

    if (dataMode === 'live') {
      if (!incident.dbId) {
        setActionError('Missing database incident UUID.');
        return;
      }
      setSavingAlert(true);
      try {
        await publishLiveAlert({
          incidentDbId: incident.dbId,
          targetVillages: alertVillages.length ? alertVillages : [incident.village],
          radiusKm: alertRadiusKm,
          severity: alertSeverity,
          messageEn: alertMessageEn.trim(),
          messageHi: alertMessageHi.trim(),
          decision,
          reviewNotes: alertReviewNotes.trim() || undefined,
        });
        setFeedbackMsg(
          decision === 'Approved'
            ? 'Community safety advisory approved and delivered to the live In-App Citizen Advisory Feed.'
            : 'Community safety advisory rejected and withheld from citizens.'
        );
      } catch (err) {
        setActionError(
          err instanceof Error ? err.message : 'Unable to save community advisory.'
        );
      } finally {
        setSavingAlert(false);
      }
      return;
    }

    updateDemoAlertDecision(incident.id, decision, {
      messageEn: alertMessageEn.trim(),
      messageHi: alertMessageHi.trim(),
      targetVillages: alertVillages.length ? alertVillages : [incident.village],
      radiusKm: alertRadiusKm,
      reviewNotes: alertReviewNotes.trim() || undefined,
    });
    setFeedbackMsg(
      decision === 'Approved'
        ? 'Advisory approved and delivered to the Demo In-App Citizen Feed (SMS/WhatsApp disabled).'
        : 'Advisory rejected and withheld in Demo Mode.'
    );
  };

  return (
    <div className="space-y-6">
      <MewariNoticeBanner />

      {/* Top Navigation & Header Summary */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1.5">
          <Link
            to="/ranger"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#153C32] hover:underline"
          >
            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{t.incidentDetail.backToCommand}</span>
          </Link>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-bold text-[#153C32] font-mono tabular-nums">
              {incident.id}
            </h1>
            <UrgencyBadge urgency={incident.urgency} />
            <StatusBadge status={incident.status} />
          </div>
          <p className="text-xs text-[#202824]/65">
            {incident.category} · {incident.village} ·{' '}
            <span className="font-mono tabular-nums">{incident.reportedAt}</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          <button
            type="button"
            disabled={generatingBriefing}
            onClick={() => void handleGenerateAiBriefing()}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#153C32] text-white text-xs font-semibold hover:bg-[#0F2D25] disabled:opacity-60 cursor-pointer whitespace-nowrap"
          >
            {generatingBriefing ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Sparkles className="w-3.5 h-3.5 text-[#E7A64B]" aria-hidden="true" />
            )}
            <span>
              {generatingBriefing ? 'Generating Gemini Briefing...' : 'Generate AI Briefing & Advisory'}
            </span>
          </button>
          <Link
            to="/reports"
            className="px-4 py-2.5 rounded-xl bg-white border border-[#153C32]/20 text-xs font-semibold text-[#153C32] hover:bg-[#D9E5DC]/40 transition-colors whitespace-nowrap"
          >
            Compensation Draft →
          </Link>
        </div>
      </div>

      {feedbackMsg && (
        <div
          role="status"
          aria-live="polite"
          className="bg-[#D9E5DC] border border-[#153C32]/25 rounded-xl px-4 py-3 flex items-center justify-between gap-3 text-xs font-semibold text-[#153C32]"
        >
          <span>{feedbackMsg}</span>
          <button
            type="button"
            onClick={() => setFeedbackMsg('')}
            className="text-[#153C32]/75 hover:text-[#153C32] cursor-pointer"
            aria-label="Dismiss notification"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {actionError && (
        <div
          role="alert"
          className="bg-[#912018]/10 border border-[#912018]/25 rounded-xl px-4 py-3 flex items-center justify-between gap-3 text-xs font-semibold text-[#912018]"
        >
          <span>{actionError}</span>
          <button
            type="button"
            onClick={() => setActionError('')}
            className="text-[#912018]/75 hover:text-[#912018] cursor-pointer"
            aria-label="Dismiss error"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Main 2-Column Incident Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column */}
        <div className="lg:col-span-7 space-y-6">
          <div className="bg-white rounded-2xl border border-[#202824]/10 p-6 space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pb-5 border-b border-[#202824]/10">
              <div>
                <p className="text-xs font-medium text-[#202824]/60">
                  {t.incidentDetail.reportedTime}
                </p>
                <p className="text-sm font-semibold text-[#202824] font-mono tabular-nums mt-1 flex items-center gap-1.5">
                  <Clock className="w-4 h-4 text-[#153C32]" aria-hidden="true" />
                  <span>{incident.reportedAt}</span>
                </p>
              </div>
              <div>
                <p className="text-xs font-medium text-[#202824]/60">
                  {t.incidentDetail.villageLocation}
                </p>
                <p className="text-sm font-semibold text-[#202824] mt-1 flex items-start gap-1.5">
                  <MapPin className="w-4 h-4 text-[#153C32] shrink-0 mt-0.5" aria-hidden="true" />
                  <span>
                    {incident.village} — {incident.locationDetail}
                  </span>
                </p>
                <p className="text-xs font-mono text-[#202824]/65 mt-0.5 pl-5 tabular-nums">
                  {incident.coordinates.lat}, {incident.coordinates.lng}
                  {incident.gpsSource ? ` (${incident.gpsSource})` : ''}
                </p>
              </div>
            </div>

            <div>
              <h2 className="text-sm font-bold text-[#153C32]">{t.incidentDetail.description}</h2>
              <p className="text-sm text-[#202824]/90 mt-2 leading-relaxed">
                {language === 'hi' ? incident.descriptionHi : incident.descriptionEn}
              </p>
              {incident.speciesSuspected && (
                <p className="text-xs text-[#202824]/70 mt-2">
                  Suspected Species: <strong>{incident.speciesSuspected}</strong>
                </p>
              )}
              {incident.status === 'Rejected' && incident.rejectionReason && (
                <div className="mt-3 p-3 rounded-xl bg-[#912018]/10 border border-[#912018]/25 text-xs text-[#912018]">
                  <strong>Rejection Reason:</strong> {incident.rejectionReason}
                </div>
              )}
            </div>

            {/* Caller Information */}
            <div className="pt-4 border-t border-[#202824]/10">
              <h2 className="text-sm font-bold text-[#153C32] mb-3">
                {dataMode === 'live' ? 'Reporter Profile' : t.incidentDetail.callerInfo}
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-[#F6F5EF] rounded-xl p-4 text-xs">
                <div>
                  <span className="text-[#202824]/60 block">Reporter Name</span>
                  <span className="font-semibold text-[#202824] mt-0.5 block">
                    {incident.caller.name}
                  </span>
                </div>
                <div>
                  <span className="text-[#202824]/60 block">Contact</span>
                  <span className="font-mono font-semibold text-[#202824] mt-0.5 flex items-center gap-1 tabular-nums">
                    <Phone className="w-3 h-3 text-[#153C32]" aria-hidden="true" />
                    {incident.caller.phoneMasked}
                  </span>
                </div>
                <div>
                  <span className="text-[#202824]/60 block">Channel & Language</span>
                  <span className="font-semibold text-[#202824] mt-0.5 block">
                    {incident.caller.channel} · {incident.caller.preferredLanguage}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* AI Classification & Gemini Ranger Briefing Card */}
          <div className="bg-[#D9E5DC]/45 rounded-2xl border border-[#153C32]/15 p-6 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-[#153C32] flex items-center gap-2">
                <AlertCircle className="w-4 h-4" aria-hidden="true" />
                <span>AI Triage Classification & Ranger Briefing</span>
              </h2>
              {incident.aiClassification && (
                <span className="text-[11px] font-bold px-2.5 py-0.5 rounded bg-white text-[#153C32] border border-[#153C32]/20">
                  {incident.aiClassification.priorityLevel} ·{' '}
                  {incident.aiClassification.aiCategoryLabel}
                </span>
              )}
            </div>

            {aiBriefingSummary ? (
              <div className="bg-white rounded-xl p-4 border border-[#153C32]/15 space-y-2">
                <p className="text-xs font-bold text-[#153C32]">Gemini Ranger Briefing Summary</p>
                <p className="text-sm text-[#202824] leading-relaxed">{aiBriefingSummary}</p>
                {aiNextSteps.length > 0 && (
                  <ul className="list-disc pl-5 text-xs text-[#202824]/85 space-y-1 pt-1">
                    {aiNextSteps.map((step) => (
                      <li key={step}>{step}</li>
                    ))}
                  </ul>
                )}
              </div>
            ) : (
              <p className="text-sm text-[#202824] leading-relaxed">{incident.aiObservationNote}</p>
            )}

            {incident.aiClassification?.rationale && (
              <p className="text-xs text-[#202824]/80">
                <strong>AI Triage Rationale:</strong> {incident.aiClassification.rationale}
              </p>
            )}

            <p className="text-xs text-[#7A4B08] bg-[#E7A64B]/20 border border-[#E7A64B]/35 rounded-lg px-3 py-2 font-medium">
              {t.incidentDetail.aiDisclaimer}
            </p>
          </div>

          {/* Evidence Photo Gallery with Ranger Verification Controls */}
          <div className="bg-white rounded-2xl border border-[#202824]/10 p-6">
            <h2 className="text-base font-bold text-[#153C32] mb-4">
              {t.incidentDetail.evidenceTitle}
            </h2>
            {incident.evidence.length === 0 ? (
              <p className="text-sm text-[#202824]/65 bg-[#F6F5EF] rounded-xl p-4">
                No photographs attached to this report yet. Citizens or field guards can attach photos via Evidence & Reports.
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {incident.evidence.map((item) => {
                  const verStatus = item.verificationStatus || 'Pending Verification';
                  return (
                    <div
                      key={item.id}
                      className="rounded-xl border border-[#202824]/12 overflow-hidden bg-[#F6F5EF] flex flex-col"
                    >
                      <button
                        type="button"
                        onClick={() => item.url && setLightboxUrl(item.url)}
                        className="w-full h-44 block overflow-hidden cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#153C32]"
                      >
                        {item.url && !brokenImages[item.id] ? (
                          <img
                            src={item.url}
                            alt={item.captionEn}
                            referrerPolicy="no-referrer"
                            onError={() =>
                              setBrokenImages((prev) => ({ ...prev, [item.id]: true }))
                            }
                            className="w-full h-full object-cover hover:scale-[1.02] transition-transform"
                          />
                        ) : (
                          <div className="w-full h-full bg-[#D9E5DC] flex items-center justify-center text-xs text-[#153C32] p-4">
                            Field Evidence Photo ({item.source})
                          </div>
                        )}
                      </button>
                      <div className="p-3.5 bg-white flex-1 flex flex-col justify-between gap-3">
                        <div>
                          <div className="flex items-center justify-between gap-2 mb-1">
                            <span
                              className={`text-[10px] font-semibold px-2 py-0.5 rounded ${
                                verStatus === 'Verified'
                                  ? 'bg-[#166534]/12 text-[#14532D]'
                                  : verStatus === 'Rejected'
                                    ? 'bg-[#912018]/12 text-[#912018]'
                                    : 'bg-[#E7A64B]/20 text-[#7A4B08]'
                              }`}
                            >
                              {verStatus}
                            </span>
                          </div>
                          <p className="text-xs font-medium text-[#202824]">
                            {language === 'hi' ? item.captionHi : item.captionEn}
                          </p>
                          <p className="text-[11px] text-[#202824]/60 mt-1 tabular-nums">
                            {item.capturedAt}
                          </p>
                        </div>

                        <div className="grid grid-cols-2 gap-2 pt-2 border-t border-[#202824]/10">
                          <button
                            type="button"
                            disabled={verifyingEvidenceId === item.id}
                            onClick={() => void handleVerifyEvidence(item.id, 'Verified')}
                            className="px-2.5 py-1.5 rounded-lg bg-[#153C32] text-white text-[11px] font-semibold hover:bg-[#0F2D25] disabled:opacity-50 cursor-pointer"
                          >
                            Verify Photo
                          </button>
                          <button
                            type="button"
                            disabled={verifyingEvidenceId === item.id}
                            onClick={() => void handleVerifyEvidence(item.id, 'Rejected')}
                            className="px-2.5 py-1.5 rounded-lg border border-[#912018]/30 text-[#912018] text-[11px] font-semibold hover:bg-[#912018]/8 disabled:opacity-50 cursor-pointer"
                          >
                            Reject
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Conversation Transcript */}
          <div className="bg-white rounded-2xl border border-[#202824]/10 p-6">
            <h2 className="text-base font-bold text-[#153C32] flex items-center gap-2 mb-4">
              <MessageSquare className="w-4 h-4" aria-hidden="true" />
              <span>{t.incidentDetail.transcriptTitle}</span>
            </h2>
            {incident.transcript.length === 0 ? (
              <p className="text-sm text-[#202824]/65 bg-[#F6F5EF] rounded-xl p-4">
                Submitted via structured web intake; no voice call transcript attached.
              </p>
            ) : (
              <div className="space-y-3">
                {incident.transcript.map((line) => (
                  <div
                    key={line.id}
                    className={`p-4 rounded-xl border ${
                      line.speaker === 'assistant'
                        ? 'bg-[#F6F5EF] border-[#202824]/10'
                        : 'bg-[#D9E5DC]/30 border-[#153C32]/15'
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs text-[#202824]/65 mb-1">
                      <span className="font-semibold text-[#153C32]">
                        {language === 'hi' ? line.speakerLabelHi : line.speakerLabelEn}
                      </span>
                      <span className="font-mono tabular-nums">{line.timestamp}</span>
                    </div>
                    <p className="text-sm text-[#202824]">
                      {language === 'hi' ? line.textHi : line.textEn}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right Column: Assignment, Status & Notes Controls, Community Alert System, Timeline */}
        <div className="lg:col-span-5 space-y-6">
          {/* Ranger Assignment Card */}
          <div className="bg-white rounded-2xl border border-[#202824]/10 p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-bold text-[#153C32] flex items-center gap-2">
                <UserCheck className="w-4 h-4" aria-hidden="true" />
                <span>Ranger Assignment</span>
              </h2>
              {incident.assignedTo && (
                <span className="text-xs font-semibold text-[#14532D] bg-[#D9E5DC] px-2.5 py-0.5 rounded">
                  {incident.assignedTo.name}
                </span>
              )}
            </div>

            {dataMode === 'live' ? (
              <div className="flex flex-col sm:flex-row gap-2">
                <select
                  aria-label="Assign Ranger Officer"
                  value={selectedAssigneeId}
                  onChange={(e) => setSelectedAssigneeId(e.target.value)}
                  className="flex-1 rounded-xl border border-[#202824]/20 bg-[#F6F5EF] px-3 py-2 text-xs font-medium"
                >
                  {rangerRoster.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.full_name}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={savingAssignment || !selectedAssigneeId}
                  onClick={() => void handleAssignRanger()}
                  className="px-4 py-2 rounded-xl bg-[#153C32] text-white text-xs font-semibold hover:bg-[#0F2D25] disabled:opacity-50 cursor-pointer whitespace-nowrap"
                >
                  {savingAssignment ? 'Assigning...' : 'Assign Officer'}
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => void handleAssignRanger()}
                className="w-full px-4 py-2.5 rounded-xl bg-[#F6F5EF] border border-[#153C32]/20 text-xs font-semibold text-[#153C32] hover:bg-[#D9E5DC]/45 cursor-pointer"
              >
                Assign to Shift Officer (Demo)
              </button>
            )}
          </div>

          {/* Official Status, Rejection Reason & Investigation Notes Form */}
          <form
            onSubmit={(e) => void handleSaveRangerUpdate(e)}
            className="bg-white rounded-2xl border border-[#202824]/10 p-6 space-y-4"
          >
            <h2 className="text-base font-bold text-[#153C32]">
              {t.incidentDetail.statusControlTitle}
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {ALL_STATUSES.map((st) => {
                const active = nextStatus === st;
                return (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setNextStatus(st)}
                    className={`px-3 py-2.5 rounded-xl text-xs font-semibold border transition-colors text-left cursor-pointer min-h-[42px] ${
                      active
                        ? st === 'Rejected'
                          ? 'bg-[#912018] text-white border-[#912018]'
                          : 'bg-[#153C32] text-white border-[#153C32]'
                        : 'bg-[#F6F5EF] text-[#202824] border-[#202824]/15 hover:bg-[#D9E5DC]/50'
                    }`}
                  >
                    {st}
                  </button>
                );
              })}
            </div>

            {nextStatus === 'Rejected' && (
              <div>
                <label
                  htmlFor="det-reject-reason"
                  className="block text-xs font-semibold text-[#912018] mb-1"
                >
                  Rejection Reason (Required for Audit Trail)
                </label>
                <input
                  id="det-reject-reason"
                  type="text"
                  value={rejectionReason}
                  onChange={(e) => setRejectionReason(e.target.value)}
                  placeholder="e.g., Duplicate report / Verified domestic dog tracks on field check"
                  className="w-full rounded-xl border border-[#912018]/35 bg-[#912018]/5 px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-[#912018]"
                />
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <div>
                <label htmlFor="det-sev" className="block text-xs font-semibold text-[#202824] mb-1">
                  Confirmed Severity
                </label>
                <select
                  id="det-sev"
                  value={severityConfirmed}
                  onChange={(e) => setSeverityConfirmed(e.target.value as IncidentUrgency)}
                  className="w-full rounded-xl border border-[#202824]/20 bg-[#F6F5EF] px-3 py-2 text-xs font-medium"
                >
                  <option value="Urgent">Urgent</option>
                  <option value="High">High</option>
                  <option value="Standard">Standard</option>
                </select>
              </div>
              <div>
                <label
                  htmlFor="det-species"
                  className="block text-xs font-semibold text-[#202824] mb-1"
                >
                  Species Assessed
                </label>
                <input
                  id="det-species"
                  type="text"
                  value={speciesSuspected}
                  onChange={(e) => setSpeciesSuspected(e.target.value)}
                  placeholder="e.g., Leopard"
                  className="w-full rounded-xl border border-[#202824]/20 px-3 py-2 text-xs"
                />
              </div>
            </div>

            <div>
              <label htmlFor="det-notes" className="block text-xs font-semibold text-[#202824] mb-1">
                Field Investigation / Dispatch Notes
              </label>
              <textarea
                id="det-notes"
                rows={3}
                value={investigationNotes}
                onChange={(e) => setInvestigationNotes(e.target.value)}
                placeholder="Record patrol findings, trap placement, or panchnama status..."
                className="w-full rounded-xl border border-[#202824]/20 px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-[#153C32]"
              />
            </div>

            <button
              type="submit"
              disabled={savingStatus}
              className="w-full py-2.5 px-4 rounded-xl bg-[#153C32] text-white text-xs font-semibold hover:bg-[#0F2D25] disabled:opacity-60 inline-flex items-center justify-center gap-2 cursor-pointer min-h-[42px]"
            >
              {savingStatus && <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />}
              <span>Save Status & Investigation Update</span>
            </button>
          </form>

          {/* Bilingual Community Safety Alert Review & In-App Publisher */}
          <div className="bg-white rounded-2xl border border-[#202824]/10 p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-bold text-[#153C32] flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 text-[#E7A64B]" aria-hidden="true" />
                <span>Community Safety Alert (In-App)</span>
              </h2>
              <AlertStatusBadge status={incident.suggestedAlert.status} />
            </div>

            <p className="text-[11px] font-semibold text-[#7A4B08] bg-[#E7A64B]/18 border border-[#E7A64B]/30 rounded-lg px-3 py-2 leading-relaxed">
              Approved advisories are saved and delivered to the{' '}
              <strong>VanVaani In-App Citizen Advisory Feed</strong> ({incident.suggestedAlert.deliveryStatus || 'Pending Ranger Approval'}). External SMS / WhatsApp / Push broadcasts remain disabled.
            </p>

            {/* Target Villages & Radius */}
            <div className="space-y-2">
              <span className="block text-xs font-semibold text-[#202824]">
                Affected Villages ({alertRadiusKm} km perimeter)
              </span>
              <div className="flex flex-wrap gap-1.5">
                {UDAIPUR_VILLAGES.map((v) => {
                  const selected = alertVillages.includes(v);
                  return (
                    <button
                      key={v}
                      type="button"
                      onClick={() => toggleAlertVillage(v)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border cursor-pointer ${
                        selected
                          ? 'bg-[#153C32] text-white border-[#153C32]'
                          : 'bg-[#F6F5EF] text-[#202824]/75 border-[#202824]/15'
                      }`}
                    >
                      {v}
                    </button>
                  );
                })}
              </div>
              <div className="grid grid-cols-2 gap-2 pt-1">
                <div>
                  <label htmlFor="alert-rad" className="block text-[11px] font-semibold text-[#202824]/75 mb-1">
                    Radius (km)
                  </label>
                  <input
                    id="alert-rad"
                    type="number"
                    min={1}
                    max={25}
                    value={alertRadiusKm}
                    onChange={(e) => setAlertRadiusKm(Number(e.target.value) || 3)}
                    className="w-full rounded-lg border border-[#202824]/20 px-2.5 py-1.5 text-xs font-mono"
                  />
                </div>
                <div>
                  <label htmlFor="alert-sev" className="block text-[11px] font-semibold text-[#202824]/75 mb-1">
                    Advisory Severity
                  </label>
                  <select
                    id="alert-sev"
                    value={alertSeverity}
                    onChange={(e) => setAlertSeverity(e.target.value as AiPriorityLevel)}
                    className="w-full rounded-lg border border-[#202824]/20 bg-[#F6F5EF] px-2.5 py-1.5 text-xs"
                  >
                    <option value="Critical">Critical</option>
                    <option value="High">High</option>
                    <option value="Medium">Medium</option>
                    <option value="Low">Low</option>
                  </select>
                </div>
              </div>
            </div>

            <div className="space-y-3">
              <div>
                <label htmlFor="alert-en" className="block text-xs font-semibold text-[#202824] mb-1">
                  English Safety Advisory
                </label>
                <textarea
                  id="alert-en"
                  rows={3}
                  value={alertMessageEn}
                  onChange={(e) => setAlertMessageEn(e.target.value)}
                  className="w-full rounded-xl border border-[#202824]/20 bg-[#F6F5EF] px-3 py-2 text-xs leading-relaxed"
                />
              </div>
              <div>
                <label htmlFor="alert-hi" className="block text-xs font-semibold text-[#202824] mb-1">
                  हिन्दी सुरक्षा चेतावनी (Hindi Advisory)
                </label>
                <textarea
                  id="alert-hi"
                  rows={3}
                  value={alertMessageHi}
                  onChange={(e) => setAlertMessageHi(e.target.value)}
                  className="w-full rounded-xl border border-[#202824]/20 bg-[#F6F5EF] px-3 py-2 text-xs leading-relaxed"
                />
              </div>
              <div>
                <label htmlFor="alert-notes" className="block text-xs font-semibold text-[#202824] mb-1">
                  Ranger Review Note (Optional)
                </label>
                <input
                  id="alert-notes"
                  type="text"
                  value={alertReviewNotes}
                  onChange={(e) => setAlertReviewNotes(e.target.value)}
                  placeholder="e.g., Confirmed with Beat Guard before publishing"
                  className="w-full rounded-xl border border-[#202824]/20 px-3 py-2 text-xs"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
              <button
                type="button"
                disabled={savingAlert}
                onClick={() => void handleAlertDecision('Approved')}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold bg-[#153C32] text-white hover:bg-[#0F2D25] disabled:opacity-60 cursor-pointer min-h-[44px]"
              >
                {savingAlert ? (
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Check className="w-4 h-4" aria-hidden="true" />
                )}
                <span>Approve & Deliver In-App</span>
              </button>
              <button
                type="button"
                disabled={savingAlert}
                onClick={() => void handleAlertDecision('Rejected')}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold border border-[#912018]/30 bg-white text-[#912018] hover:bg-[#912018]/8 disabled:opacity-60 cursor-pointer min-h-[44px]"
              >
                <X className="w-4 h-4" aria-hidden="true" />
                <span>Reject & Withhold</span>
              </button>
            </div>
          </div>

          {/* Response Timeline */}
          <div className="bg-white rounded-2xl border border-[#202824]/10 p-6">
            <h2 className="text-base font-bold text-[#153C32] mb-4">
              {t.incidentDetail.timelineTitle}
            </h2>
            <ol className="space-y-4">
              {incident.timeline.map((event, index) => (
                <li key={event.id} className="flex gap-3">
                  <div className="flex flex-col items-center">
                    <span className="w-6 h-6 rounded-full bg-[#D9E5DC] text-[#153C32] text-[11px] font-bold flex items-center justify-center tabular-nums shrink-0">
                      {index + 1}
                    </span>
                    {index < incident.timeline.length - 1 && (
                      <span className="w-px flex-1 bg-[#202824]/15 my-1" aria-hidden="true" />
                    )}
                  </div>
                  <div className="pb-2">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-[#202824]/60">
                      <span className="font-mono font-medium text-[#153C32] tabular-nums">
                        {event.time}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{event.actor}</span>
                    </div>
                    <p className="text-sm font-semibold text-[#202824] mt-0.5">
                      {language === 'hi' ? event.titleHi : event.titleEn}
                    </p>
                    <p className="text-xs text-[#202824]/75 mt-0.5 leading-relaxed">
                      {language === 'hi' ? event.detailHi : event.detailEn}
                    </p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </div>
      </div>

      {/* Lightbox Modal for Evidence Photo */}
      {lightboxUrl && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Evidence image preview"
          onClick={() => setLightboxUrl(null)}
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl overflow-hidden max-w-3xl w-full shadow-2xl"
          >
            <div className="px-4 py-3 flex items-center justify-between border-b border-[#202824]/10">
              <span className="text-xs font-semibold text-[#153C32]">
                Field Evidence Preview · {incident.id}
              </span>
              <button
                type="button"
                onClick={() => setLightboxUrl(null)}
                className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg hover:bg-[#F6F5EF] cursor-pointer"
                aria-label="Close preview"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <img
              src={lightboxUrl}
              alt="Enlarged field evidence"
              referrerPolicy="no-referrer"
              className="w-full max-h-[75vh] object-contain bg-[#202824]"
            />
          </div>
        </div>
      )}
    </div>
  );
}
