import { AlertTriangle, CheckCircle2, Clock, Radio, ShieldAlert, XCircle } from 'lucide-react';
import { AlertApprovalStatus, IncidentStatus, IncidentUrgency } from '../types/incident';

export function UrgencyBadge({ urgency }: { urgency: IncidentUrgency }) {
  if (urgency === 'Urgent') {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold bg-[#B42318]/10 text-[#912018] border border-[#B42318]/20 whitespace-nowrap shrink-0">
        <ShieldAlert className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        Urgent
      </span>
    );
  }
  if (urgency === 'High') {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold bg-[#E7A64B]/20 text-[#7A4B08] border border-[#E7A64B]/40 whitespace-nowrap shrink-0">
        <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        High
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium bg-[#D9E5DC]/60 text-[#153C32] border border-[#153C32]/15 whitespace-nowrap shrink-0">
      <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      Standard
    </span>
  );
}

export function StatusBadge({ status }: { status: IncidentStatus }) {
  switch (status) {
    case 'Pending Verification':
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium bg-[#E7A64B]/18 text-[#7A4B08] border border-[#E7A64B]/35 whitespace-nowrap shrink-0">
          <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          Pending Verification
        </span>
      );
    case 'Patrol Dispatched':
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium bg-[#153C32]/10 text-[#153C32] border border-[#153C32]/20 whitespace-nowrap shrink-0">
          <Radio className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          Patrol Dispatched
        </span>
      );
    case 'On-Site Assessment':
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium bg-[#D9E5DC] text-[#153C32] border border-[#153C32]/25 whitespace-nowrap shrink-0">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          On-Site Assessment
        </span>
      );
    case 'Resolved':
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium bg-[#166534]/10 text-[#14532D] border border-[#166534]/20 whitespace-nowrap shrink-0">
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          Resolved
        </span>
      );
    case 'Rejected':
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium bg-[#912018]/10 text-[#912018] border border-[#912018]/25 whitespace-nowrap shrink-0">
          <XCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          Rejected
        </span>
      );
  }
}

export function AlertStatusBadge({ status }: { status: AlertApprovalStatus }) {
  if (status === 'Approved') {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold bg-[#166534]/10 text-[#14532D] border border-[#166534]/20 whitespace-nowrap shrink-0">
        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        Approved · Delivered (In-App)
      </span>
    );
  }
  if (status === 'Rejected') {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold bg-[#202824]/8 text-[#202824] border border-[#202824]/15 whitespace-nowrap shrink-0">
        Withheld (Rejected)
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold bg-[#E7A64B]/20 text-[#7A4B08] border border-[#E7A64B]/40 whitespace-nowrap shrink-0">
      <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      Awaiting Officer Decision
    </span>
  );
}
