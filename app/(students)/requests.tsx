import React, { useCallback, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Modal,
  RefreshControl,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect, useRouter } from "expo-router";
import {
  acceptProposal,
  cancelEnrollmentRequest,
  EnrollmentRequest,
  errorMessage,
  getMyEnrollmentRequests,
  IN_PROGRESS,
  rejectProposal,
  studentStatus,
} from "@/services/enrollmentService";
import PaymentBottomSheet from "@/components/ui/PaymentBottomSheet";

const RED = "#B92124";
const INK = "#303841";
const MUTED = "#64748b";

const rupees = (n: number | null | undefined) =>
  n == null ? "—" : `₹${Math.ceil(n).toLocaleString("en-IN")}`;

const when = (iso?: string | null) =>
  iso
    ? new Date(iso).toLocaleString("en-IN", {
        day: "numeric",
        month: "short",
        hour: "numeric",
        minute: "2-digit",
      })
    : "";

export default function MyRequests() {
  const router = useRouter();
  const [items, setItems] = useState<EnrollmentRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [payFor, setPayFor] = useState<EnrollmentRequest | null>(null);
  const [rejecting, setRejecting] = useState<EnrollmentRequest | null>(null);
  const [reason, setReason] = useState("");
  const [openHistory, setOpenHistory] = useState<number | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await getMyEnrollmentRequests();
      setItems(res.data ?? []);
    } catch {
      setItems([]);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load])
  );

  const accept = (r: EnrollmentRequest) => {
    const p = r.proposal;
    Alert.alert(
      "Accept this teacher?",
      `${p?.institute?.name ?? "Teacher"} · ${p?.subject?.name ?? ""}\nFee: ${rupees(p?.agreed_fee)}/month\n\nYou can pay right after accepting.`,
      [
        { text: "Not yet", style: "cancel" },
        {
          text: "Accept",
          onPress: async () => {
            setBusyId(r.id);
            try {
              const res = await acceptProposal(r.id);
              await load();
              if (res.data?.can_pay) setPayFor(res.data);
            } catch (e) {
              Alert.alert("Could not accept", errorMessage(e));
              void load();
            } finally {
              setBusyId(null);
            }
          },
        },
      ]
    );
  };

  const confirmReject = async () => {
    if (!rejecting || !reason.trim()) return;
    const target = rejecting;
    setRejecting(null);
    setBusyId(target.id);
    try {
      await rejectProposal(target.id, reason);
      Alert.alert("Sent to coordinator", "Our coordinator will follow up with another option.");
    } catch (e) {
      Alert.alert("Could not reject", errorMessage(e));
    }
    setReason("");
    setBusyId(null);
    void load();
  };

  const cancel = (r: EnrollmentRequest) =>
    Alert.alert("Cancel request?", "Your tuition request will be withdrawn.", [
      { text: "Keep", style: "cancel" },
      {
        text: "Cancel Request",
        style: "destructive",
        onPress: async () => {
          try {
            await cancelEnrollmentRequest(r.id);
          } catch (e) {
            Alert.alert("Error", errorMessage(e));
          }
          void load();
        },
      },
    ]);

  if (loading) {
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
        <ActivityIndicator color={RED} />
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: "#f8fafc" }}>
      <Text style={{ fontSize: 22, fontWeight: "700", color: INK, padding: 20, paddingTop: 56 }}>
        My Requests
      </Text>
      <FlatList
        data={items}
        keyExtractor={(r) => String(r.id)}
        contentContainerStyle={{ padding: 20, paddingTop: 0, gap: 12 }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              void load();
            }}
          />
        }
        ListEmptyComponent={
          <Text style={{ textAlign: "center", color: "#94a3b8", marginTop: 60 }}>
            No tuition requests yet.
          </Text>
        }
        renderItem={({ item: r }) => {
          const st = studentStatus(r.status);
          const p = r.proposal;
          const busy = busyId === r.id;
          const requestedTeacher = r.requested.institute?.name ?? "Teacher";
          const requestedCourse = r.requested.subject?.name ?? "";

          return (
            <View style={{ backgroundColor: "#fff", borderRadius: 16, padding: 16 }}>
              {/* Header: what the student asked for */}
              <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start" }}>
                <View style={{ flex: 1, paddingRight: 8 }}>
                  <Text style={{ fontSize: 12, color: "#94a3b8", fontWeight: "600" }}>
                    YOU REQUESTED · #{r.id}
                  </Text>
                  <Text style={{ fontSize: 16, fontWeight: "700", color: INK, marginTop: 2 }}>
                    {requestedTeacher}
                  </Text>
                  {requestedCourse ? <Text style={{ color: MUTED, marginTop: 2 }}>{requestedCourse}</Text> : null}
                </View>
                <View style={{ backgroundColor: st.bg, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 }}>
                  <Text style={{ color: st.fg, fontSize: 12, fontWeight: "600" }}>{st.label}</Text>
                </View>
              </View>

              {/* Coordinator still working */}
              {IN_PROGRESS.includes(r.status) ? (
                <View style={{ flexDirection: "row", gap: 8, marginTop: 12, alignItems: "flex-start" }}>
                  <Ionicons name="person-circle-outline" size={18} color="#92400e" />
                  <Text style={{ color: "#92400e", fontSize: 13, flex: 1 }}>
                    {r.status === "student_rejected"
                      ? "You declined the last proposal. Our coordinator is arranging another teacher."
                      : "Our tuition coordinator is confirming a teacher for you. You'll see their proposal here."}
                  </Text>
                </View>
              ) : null}

              {/* Proposed teacher card */}
              {p ? (
                <View
                  style={{
                    marginTop: 12,
                    borderWidth: 1,
                    borderColor: r.can_respond ? "#c4b5fd" : "#e2e8f0",
                    backgroundColor: r.can_respond ? "#faf5ff" : "#f8fafc",
                    borderRadius: 14,
                    padding: 14,
                  }}
                >
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                    <Text style={{ fontSize: 12, color: "#5b21b6", fontWeight: "700" }}>
                      {r.status === "student_rejected" ? "PREVIOUS PROPOSAL" : "PROPOSED TEACHER"}
                    </Text>
                    {p.is_alternative ? (
                      <View style={{ backgroundColor: "#fef3c7", borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 }}>
                        <Text style={{ color: "#92400e", fontSize: 11, fontWeight: "600" }}>Alternative suggestion</Text>
                      </View>
                    ) : null}
                  </View>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginTop: 6 }}>
                    <Text style={{ fontSize: 17, fontWeight: "700", color: INK }}>{p.institute?.name ?? "Teacher"}</Text>
                    {p.institute?.is_verified ? <Ionicons name="checkmark-circle" size={16} color="#16a34a" /> : null}
                  </View>
                  <Text style={{ color: MUTED, marginTop: 2 }}>
                    {[p.subject?.name, p.institute?.city].filter(Boolean).join(" · ")}
                  </Text>
                  {p.institute?.rating ? (
                    <View style={{ flexDirection: "row", alignItems: "center", marginTop: 4 }}>
                      <Ionicons name="star" size={12} color="#f59e0b" />
                      <Text style={{ fontSize: 12, color: "#78350f", marginLeft: 4 }}>
                        {p.institute.rating}
                        {p.institute.reviews ? ` (${p.institute.reviews})` : ""}
                      </Text>
                    </View>
                  ) : null}

                  <View style={{ marginTop: 10, gap: 6 }}>
                    <Row label="Fee" value={`${rupees(p.agreed_fee)} / month`} strong />
                    {p.proposed_schedule ? <Row label="Schedule" value={p.proposed_schedule} /> : null}
                    {p.terms ? <Row label="Terms" value={p.terms} /> : null}
                  </View>

                  {r.can_respond ? (
                    <View style={{ flexDirection: "row", gap: 10, marginTop: 14 }}>
                      <TouchableOpacity
                        disabled={busy}
                        onPress={() => accept(r)}
                        style={{ flex: 1, backgroundColor: "#16a34a", borderRadius: 999, paddingVertical: 12, alignItems: "center" }}
                      >
                        {busy ? <ActivityIndicator color="#fff" /> : <Text style={{ color: "#fff", fontWeight: "600" }}>Accept</Text>}
                      </TouchableOpacity>
                      <TouchableOpacity
                        disabled={busy}
                        onPress={() => setRejecting(r)}
                        style={{ flex: 1, borderWidth: 1.5, borderColor: RED, borderRadius: 999, paddingVertical: 12, alignItems: "center" }}
                      >
                        <Text style={{ color: RED, fontWeight: "600" }}>Reject</Text>
                      </TouchableOpacity>
                    </View>
                  ) : null}
                </View>
              ) : null}

              {r.status === "student_rejected" && r.student_reject_reason ? (
                <Text style={{ color: MUTED, marginTop: 8, fontSize: 13 }}>
                  Your reason: {r.student_reject_reason}
                </Text>
              ) : null}

              {/* Payment: only after the student accepted */}
              {r.can_pay ? (
                <TouchableOpacity
                  onPress={() => setPayFor(r)}
                  style={{ marginTop: 12, backgroundColor: RED, borderRadius: 999, paddingVertical: 12, alignItems: "center" }}
                >
                  <Text style={{ color: "#fff", fontWeight: "600" }}>
                    Pay {rupees(r.amount_payable)} & Start Classes
                  </Text>
                </TouchableOpacity>
              ) : null}

              {r.status === "classes_active" || r.status === "payment_completed" ? (
                <Text style={{ color: "#166534", marginTop: 10, fontSize: 13 }}>
                  ✓ Paid {when(r.paid_at)}. Your classes with {p?.institute?.name ?? "your teacher"} are active.
                </Text>
              ) : null}

              {r.status === "cancelled" ? (
                <>
                  {r.cancel_reason ? (
                    <Text style={{ color: MUTED, marginTop: 8, fontSize: 13 }}>Reason: {r.cancel_reason}</Text>
                  ) : null}
                  {r.requested.institute ? (
                    <TouchableOpacity
                      onPress={() => router.push(`/course/${r.requested.institute!.id}`)}
                      style={{ marginTop: 10 }}
                    >
                      <Text style={{ color: RED, fontWeight: "600" }}>Request again</Text>
                    </TouchableOpacity>
                  ) : null}
                </>
              ) : null}

              {/* Footer: history + cancel */}
              <View style={{ flexDirection: "row", justifyContent: "space-between", marginTop: 12 }}>
                {r.timeline?.length ? (
                  <TouchableOpacity onPress={() => setOpenHistory(openHistory === r.id ? null : r.id)}>
                    <Text style={{ color: MUTED, fontSize: 13 }}>
                      {openHistory === r.id ? "Hide history" : "Show history"}
                    </Text>
                  </TouchableOpacity>
                ) : (
                  <View />
                )}
                {r.can_cancel ? (
                  <TouchableOpacity onPress={() => cancel(r)}>
                    <Text style={{ color: MUTED, fontSize: 13 }}>Cancel request</Text>
                  </TouchableOpacity>
                ) : null}
              </View>

              {openHistory === r.id ? (
                <View style={{ marginTop: 10, borderLeftWidth: 2, borderLeftColor: "#e2e8f0", paddingLeft: 10, gap: 6 }}>
                  {dedupeTimeline(r).map((t, i) => (
                    <View key={i}>
                      <Text style={{ color: INK, fontSize: 13 }}>{studentStatus(t.status ?? r.status).label}</Text>
                      <Text style={{ color: "#94a3b8", fontSize: 11 }}>{when(t.at)}</Text>
                    </View>
                  ))}
                </View>
              ) : null}
            </View>
          );
        }}
      />

      <Modal visible={!!rejecting} transparent animationType="fade" onRequestClose={() => setRejecting(null)}>
        <View style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.55)", justifyContent: "center", padding: 24 }}>
          <View style={{ backgroundColor: "#fff", borderRadius: 20, padding: 20 }}>
            <Text style={{ fontSize: 18, fontWeight: "700", color: INK }}>Reject proposed teacher</Text>
            <Text style={{ color: MUTED, fontSize: 13, marginTop: 6 }}>
              Tell our coordinator why, so the next suggestion fits you better.
            </Text>
            <TextInput
              value={reason}
              onChangeText={setReason}
              placeholder="e.g. timing doesn't suit me, fee too high"
              placeholderTextColor="#94a3b8"
              multiline
              maxLength={500}
              style={{ marginTop: 12, minHeight: 70, borderWidth: 1, borderColor: "#e2e8f0", borderRadius: 12, padding: 12, textAlignVertical: "top", color: INK }}
            />
            <View style={{ flexDirection: "row", gap: 10, marginTop: 16 }}>
              <TouchableOpacity onPress={() => setRejecting(null)} style={{ flex: 1, alignItems: "center", paddingVertical: 12 }}>
                <Text style={{ color: MUTED, fontWeight: "600" }}>Back</Text>
              </TouchableOpacity>
              <TouchableOpacity
                disabled={!reason.trim()}
                onPress={confirmReject}
                style={{ flex: 1, backgroundColor: RED, borderRadius: 999, alignItems: "center", paddingVertical: 12, opacity: reason.trim() ? 1 : 0.5 }}
              >
                <Text style={{ color: "#fff", fontWeight: "600" }}>Reject</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {payFor ? (
        <PaymentBottomSheet
          visible
          onClose={() => {
            setPayFor(null);
            void load();
          }}
          enrollmentRequestId={payFor.id}
          courseId={String(payFor.subject_id)}
          courseName={`${payFor.institute_name ?? ""} — ${payFor.subject_name ?? ""}`}
          coursePrice={Math.ceil(payFor.amount_payable ?? 0)}
          currency="INR"
        />
      ) : null}
    </View>
  );
}

/** Internal coordinator steps map to the same student label; show each label once in a row. */
function dedupeTimeline(r: EnrollmentRequest) {
  const out: EnrollmentRequest["timeline"] = [];
  for (const t of r.timeline) {
    const label = studentStatus(t.status ?? r.status).label;
    if (out.length && studentStatus(out[out.length - 1].status ?? r.status).label === label) continue;
    out.push(t);
  }
  return out;
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <View style={{ flexDirection: "row" }}>
      <Text style={{ width: 72, color: "#94a3b8", fontSize: 13 }}>{label}</Text>
      <Text style={{ flex: 1, color: strong ? INK : "#475569", fontSize: 13, fontWeight: strong ? "700" : "400" }}>
        {value}
      </Text>
    </View>
  );
}
