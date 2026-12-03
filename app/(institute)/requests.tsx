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
import { useFocusEffect } from "expo-router";
import {
  approveEnrollmentRequest,
  EnquiryFilter,
  errorMessage,
  getTeacherEnquiries,
  rejectEnrollmentRequest,
  TeacherEnquiry,
} from "@/services/enrollmentService";

const RED = "#B92124";
const INK = "#303841";
const MUTED = "#64748b";

/** Tuition enquiries sent by the coordinator (students no longer request teachers directly). */
const FILTERS: { key: EnquiryFilter; label: string }[] = [
  { key: "pending", label: "Awaiting reply" },
  { key: "accepted", label: "Accepted" },
  { key: "paid", label: "Confirmed" },
  { key: "declined", label: "Declined" },
];

/** Where an accepted enquiry is after the teacher said yes. */
const ACCEPTED_STAGE: Partial<Record<TeacherEnquiry["status"], string>> = {
  teacher_available: "Coordinator is preparing the proposal for the student",
  teacher_suggested: "Proposal sent – waiting for the student",
  pending_student_confirmation: "Proposal sent – waiting for the student",
  student_rejected: "Student declined – coordinator is following up",
  pending_payment: "Student accepted – waiting for payment",
};

export default function InstituteRequests() {
  const [filter, setFilter] = useState<EnquiryFilter>("pending");
  const [items, setItems] = useState<TeacherEnquiry[]>([]);
  const [pendingCount, setPendingCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [rejecting, setRejecting] = useState<TeacherEnquiry | null>(null);
  const [reason, setReason] = useState("");

  const load = useCallback(async () => {
    try {
      const res = await getTeacherEnquiries(filter);
      setItems(res.data ?? []);
      setPendingCount(res.pending_count ?? 0);
    } catch {
      setItems([]);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [filter]);

  useFocusEffect(
    useCallback(() => {
      setLoading(true);
      void load();
    }, [load])
  );

  const approve = async (r: TeacherEnquiry) => {
    setBusyId(r.id);
    try {
      await approveEnrollmentRequest(r.id);
      Alert.alert("Thanks!", "The coordinator will confirm with the student.");
    } catch (e) {
      Alert.alert("Error", errorMessage(e));
    }
    setBusyId(null);
    void load();
  };

  const confirmReject = async () => {
    if (!rejecting) return;
    const target = rejecting;
    setRejecting(null);
    setBusyId(target.id);
    try {
      await rejectEnrollmentRequest(target.id, reason);
    } catch (e) {
      Alert.alert("Error", errorMessage(e));
    }
    setReason("");
    setBusyId(null);
    void load();
  };

  return (
    <View style={{ flex: 1, backgroundColor: "#f8fafc" }}>
      <Text style={{ fontSize: 22, fontWeight: "700", color: INK, padding: 20, paddingTop: 56, paddingBottom: 4 }}>
        Tuition Enquiries
      </Text>
      <Text style={{ color: MUTED, fontSize: 13, paddingHorizontal: 20, marginBottom: 12 }}>
        Our coordinator asks if you can take a student. Reply here.
      </Text>

      <View style={{ flexDirection: "row", flexWrap: "wrap", paddingHorizontal: 20, gap: 8, marginBottom: 12 }}>
        {FILTERS.map((f) => (
          <TouchableOpacity
            key={f.key}
            onPress={() => setFilter(f.key)}
            style={{
              paddingHorizontal: 12,
              paddingVertical: 6,
              borderRadius: 999,
              backgroundColor: filter === f.key ? RED : "#e2e8f0",
            }}
          >
            <Text style={{ color: filter === f.key ? "#fff" : "#475569", fontSize: 13, fontWeight: "600" }}>
              {f.label}
              {f.key === "pending" && pendingCount ? ` (${pendingCount})` : ""}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      {loading ? (
        <ActivityIndicator color={RED} style={{ marginTop: 40 }} />
      ) : (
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
            <Text style={{ textAlign: "center", color: "#94a3b8", marginTop: 60 }}>Nothing here.</Text>
          }
          renderItem={({ item: r }) => {
            const confirmed = r.status === "payment_completed" || r.status === "classes_active";
            return (
              <View style={{ backgroundColor: "#fff", borderRadius: 16, padding: 16 }}>
                <Text style={{ fontSize: 16, fontWeight: "700", color: INK }}>{r.student?.name ?? "Student"}</Text>
                <Text style={{ color: MUTED, marginTop: 2 }}>
                  {r.subject_name}
                  {r.student?.education_level ? ` · ${r.student.education_level}` : ""}
                </Text>
                {r.student?.city ? (
                  <Text style={{ color: "#94a3b8", fontSize: 12, marginTop: 2 }}>{r.student.city}</Text>
                ) : null}
                {!r.is_original_choice ? (
                  <Text style={{ color: "#92400e", fontSize: 12, marginTop: 4 }}>
                    Suggested by the coordinator (the student asked for another teacher)
                  </Text>
                ) : null}

                {r.agreed_fee || r.proposed_schedule || r.terms ? (
                  <View style={{ marginTop: 10, backgroundColor: "#f8fafc", borderRadius: 10, padding: 10, gap: 4 }}>
                    {r.agreed_fee ? <Line label="Fee" value={`₹${Math.ceil(r.agreed_fee).toLocaleString("en-IN")} / month`} /> : null}
                    {r.proposed_schedule ? <Line label="Schedule" value={r.proposed_schedule} /> : null}
                    {r.terms ? <Line label="Terms" value={r.terms} /> : null}
                  </View>
                ) : null}

                {r.student_note ? (
                  <Text style={{ color: "#475569", marginTop: 8, fontStyle: "italic" }}>“{r.student_note}”</Text>
                ) : null}
                {r.coordinator_name ? (
                  <Text style={{ color: "#94a3b8", fontSize: 12, marginTop: 6 }}>Coordinator: {r.coordinator_name}</Text>
                ) : null}

                {confirmed && (r.student?.phone || r.student?.email) ? (
                  <Text style={{ color: "#166534", marginTop: 8, fontSize: 13 }}>
                    ✓ Paid · {[r.student?.phone, r.student?.email].filter(Boolean).join(" · ")}
                  </Text>
                ) : null}

                {r.awaiting_response ? (
                  <View style={{ flexDirection: "row", gap: 10, marginTop: 14 }}>
                    <TouchableOpacity
                      disabled={busyId === r.id}
                      onPress={() => approve(r)}
                      style={{ flex: 1, backgroundColor: "#16a34a", borderRadius: 999, paddingVertical: 12, alignItems: "center" }}
                    >
                      {busyId === r.id ? (
                        <ActivityIndicator color="#fff" />
                      ) : (
                        <Text style={{ color: "#fff", fontWeight: "600" }}>I can take it</Text>
                      )}
                    </TouchableOpacity>
                    <TouchableOpacity
                      disabled={busyId === r.id}
                      onPress={() => setRejecting(r)}
                      style={{ flex: 1, borderWidth: 1.5, borderColor: RED, borderRadius: 999, paddingVertical: 12, alignItems: "center" }}
                    >
                      <Text style={{ color: RED, fontWeight: "600" }}>Decline</Text>
                    </TouchableOpacity>
                  </View>
                ) : null}

                {ACCEPTED_STAGE[r.status] && r.teacher_response === "available" ? (
                  <Text style={{ color: "#1d4ed8", marginTop: 10, fontSize: 13 }}>{ACCEPTED_STAGE[r.status]}</Text>
                ) : null}
                {r.status === "teacher_available" ? (
                  <TouchableOpacity onPress={() => setRejecting(r)} style={{ marginTop: 8 }}>
                    <Text style={{ color: MUTED, fontSize: 13 }}>Can no longer take it? Decline</Text>
                  </TouchableOpacity>
                ) : null}
              </View>
            );
          }}
        />
      )}

      <Modal visible={!!rejecting} transparent animationType="fade" onRequestClose={() => setRejecting(null)}>
        <View style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.55)", justifyContent: "center", padding: 24 }}>
          <View style={{ backgroundColor: "#fff", borderRadius: 20, padding: 20 }}>
            <Text style={{ fontSize: 18, fontWeight: "700", color: INK }}>Decline tuition</Text>
            <TextInput
              value={reason}
              onChangeText={setReason}
              placeholder="Reason for the coordinator (optional)"
              placeholderTextColor="#94a3b8"
              multiline
              maxLength={500}
              style={{ marginTop: 12, minHeight: 70, borderWidth: 1, borderColor: "#e2e8f0", borderRadius: 12, padding: 12, textAlignVertical: "top", color: INK }}
            />
            <View style={{ flexDirection: "row", gap: 10, marginTop: 16 }}>
              <TouchableOpacity onPress={() => setRejecting(null)} style={{ flex: 1, alignItems: "center", paddingVertical: 12 }}>
                <Text style={{ color: MUTED, fontWeight: "600" }}>Back</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={confirmReject} style={{ flex: 1, backgroundColor: RED, borderRadius: 999, alignItems: "center", paddingVertical: 12 }}>
                <Text style={{ color: "#fff", fontWeight: "600" }}>Decline</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

function Line({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ flexDirection: "row" }}>
      <Text style={{ width: 72, color: "#94a3b8", fontSize: 13 }}>{label}</Text>
      <Text style={{ flex: 1, color: INK, fontSize: 13 }}>{value}</Text>
    </View>
  );
}
