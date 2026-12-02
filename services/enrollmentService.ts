import { fetchData, postData } from "./apiClient";

/**
 * Coordinator-led tuition requests.
 * Student requests a teacher → coordinator confirms a teacher (requested or alternative)
 * → student accepts/rejects the proposal → student pays → classes active.
 */
export type EnrollmentStatus =
  | "request_submitted"
  | "pending_coordinator"
  | "contacting_teacher"
  | "teacher_available"
  | "teacher_unavailable"
  | "teacher_suggested"
  | "pending_student_confirmation"
  | "student_rejected"
  | "pending_payment"
  | "payment_completed"
  | "classes_active"
  | "cancelled";

export interface TeacherCard {
  id: number;
  name: string;
  service: string | null;
  city: string | null;
  state: string | null;
  rating: number | null;
  reviews: number | null;
  is_verified: boolean;
}

export interface CourseRef {
  id: number;
  name: string | null;
}

export interface Proposal {
  institute: TeacherCard | null;
  subject: CourseRef | null;
  /** True when the coordinator proposes a different teacher/course than the student picked. */
  is_alternative: boolean;
  agreed_fee: number | null;
  proposed_schedule: string | null;
  terms: string | null;
  sent_at: string | null;
}

export interface TimelineEntry {
  action: string;
  status: EnrollmentStatus | null;
  label: string;
  at: string;
}

/** Student-facing request (GET /enrollment/my-requests, /enrollment/status/{subject}). */
export interface EnrollmentRequest {
  id: number;
  status: EnrollmentStatus;
  status_label: string;
  student_note: string | null;
  created_at: string;
  updated_at: string;
  requested: { institute: TeacherCard | null; subject: CourseRef | null };
  proposal: Proposal | null;
  student_response: "accepted" | "rejected" | null;
  student_responded_at: string | null;
  student_reject_reason: string | null;
  cancel_reason: string | null;
  cancelled_at: string | null;
  paid_at: string | null;
  can_respond: boolean;
  can_pay: boolean;
  can_cancel: boolean;
  amount_payable: number | null;
  timeline: TimelineEntry[];
  // Final (or originally requested) teacher/course
  institute_id: number;
  subject_id: number;
  institute_name: string | null;
  subject_name: string | null;
  amount: number | null;
}

/** Teacher/institute-facing coordinator enquiry (GET /institute/enrollment-requests). */
export interface TeacherEnquiry {
  id: number;
  status: EnrollmentStatus;
  status_label: string;
  awaiting_response: boolean;
  teacher_response: "available" | "unavailable" | "follow_up" | null;
  teacher_responded_at: string | null;
  subject_id: number | null;
  subject_name: string | null;
  is_original_choice: boolean;
  agreed_fee: number | null;
  proposed_schedule: string | null;
  terms: string | null;
  student_note: string | null;
  coordinator_name: string | null;
  paid_at: string | null;
  created_at: string;
  student: {
    id: number;
    name: string;
    city: string | null;
    education_level: string | null;
    email: string | null;
    phone: string | null;
  } | null;
}

interface ApiResult<T> {
  success: boolean;
  message?: string;
  data: T;
}

// ─── Status presentation ──────────────────────────────────────────────────────

export type StatusTone = "waiting" | "action" | "pay" | "done" | "closed";

const TONE_COLORS: Record<StatusTone, { bg: string; fg: string }> = {
  waiting: { bg: "#fef9c3", fg: "#92400e" },
  action: { bg: "#ede9fe", fg: "#5b21b6" },
  pay: { bg: "#dbeafe", fg: "#1d4ed8" },
  done: { bg: "#dcfce7", fg: "#166534" },
  closed: { bg: "#f1f5f9", fg: "#64748b" },
};

/** What the student sees. Internal coordinator steps all read as "finding your teacher". */
const STUDENT_STATUS: Record<EnrollmentStatus, { label: string; tone: StatusTone }> = {
  request_submitted: { label: "Request sent", tone: "waiting" },
  pending_coordinator: { label: "With our coordinator", tone: "waiting" },
  contacting_teacher: { label: "Confirming teacher", tone: "waiting" },
  teacher_available: { label: "Confirming teacher", tone: "waiting" },
  teacher_unavailable: { label: "Finding another teacher", tone: "waiting" },
  teacher_suggested: { label: "Teacher proposed – review", tone: "action" },
  pending_student_confirmation: { label: "Teacher proposed – review", tone: "action" },
  student_rejected: { label: "Finding another teacher", tone: "waiting" },
  pending_payment: { label: "Accepted – pay now", tone: "pay" },
  payment_completed: { label: "Paid", tone: "done" },
  classes_active: { label: "Classes active", tone: "done" },
  cancelled: { label: "Cancelled", tone: "closed" },
};

export const studentStatus = (s: EnrollmentStatus) => {
  const st = STUDENT_STATUS[s] ?? { label: s, tone: "closed" as StatusTone };
  return { ...st, ...TONE_COLORS[st.tone] };
};

export const toneColors = (t: StatusTone) => TONE_COLORS[t];

/** Statuses where the coordinator is still working and the student just waits. */
export const IN_PROGRESS: EnrollmentStatus[] = [
  "request_submitted",
  "pending_coordinator",
  "contacting_teacher",
  "teacher_available",
  "teacher_unavailable",
  "student_rejected",
];

export const isEnrolled = (s?: EnrollmentStatus | null) =>
  s === "payment_completed" || s === "classes_active";

export const errorMessage = (e: any, fallback = "Please try again.") =>
  e?.response?.data?.message || fallback;

// ─── Student ──────────────────────────────────────────────────────────────────

export const requestEnrollment = (subject_id: number | string, student_note?: string) =>
  postData<ApiResult<EnrollmentRequest>, object>("/enrollment/request", {
    subject_id,
    student_note: student_note?.trim() || undefined,
  });

export const cancelEnrollmentRequest = (id: number, reason?: string) =>
  postData<ApiResult<EnrollmentRequest>, object>(`/enrollment/${id}/cancel`, {
    reason: reason?.trim() || undefined,
  });

export const getMyEnrollmentRequests = () =>
  fetchData<ApiResult<EnrollmentRequest[]>>("/enrollment/my-requests");

export const getEnrollmentRequest = (id: number) =>
  fetchData<ApiResult<EnrollmentRequest>>(`/enrollment/requests/${id}`);

/** Accept the proposed teacher and terms; enables payment. */
export const acceptProposal = (id: number) =>
  postData<ApiResult<EnrollmentRequest>, object>(`/enrollment/${id}/accept`, {});

/** Reject the proposal; the request goes back to the coordinator. Reason is required. */
export const rejectProposal = (id: number, reason: string) =>
  postData<ApiResult<EnrollmentRequest>, object>(`/enrollment/${id}/reject`, {
    reason: reason.trim(),
  });

// ─── Teacher / institute ──────────────────────────────────────────────────────

/** pending = awaiting your reply, accepted, declined, paid = confirmed students. */
export type EnquiryFilter = "pending" | "accepted" | "paid" | "declined";

export const getTeacherEnquiries = (filter: EnquiryFilter) =>
  fetchData<ApiResult<TeacherEnquiry[]> & { pending_count: number }>(
    `/institute/enrollment-requests?status=${filter}`
  );

export const approveEnrollmentRequest = (id: number, note?: string) =>
  postData<ApiResult<TeacherEnquiry>, object>(
    `/institute/enrollment-requests/${id}/approve`,
    { note: note?.trim() || undefined }
  );

export const rejectEnrollmentRequest = (id: number, reason?: string) =>
  postData<ApiResult<TeacherEnquiry>, object>(
    `/institute/enrollment-requests/${id}/reject`,
    { reason: reason?.trim() || undefined }
  );
