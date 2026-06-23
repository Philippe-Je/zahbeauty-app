// app/admin/availability.tsx
// Admin screen to manage weekly schedule and exceptions

import { colors } from "@/constants/theme";
import {
    formatTime12h,
    getExceptionsInRange
} from "@/lib/availability";
import { supabase } from "@/lib/supabase";
import FontAwesome from "@expo/vector-icons/FontAwesome";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import {
    ActivityIndicator,
    Alert,
    Modal,
    Pressable,
    ScrollView,
    StyleSheet,
    Text,
    TextInput,
    TouchableOpacity,
    View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

interface ScheduleDay {
  id: string | null;
  day_of_week: number;
  start_time: string;
  end_time: string;
}

interface ExceptionDay {
  id: string;
  exception_date: string;
  is_available: boolean;
  start_time: string | null;
  end_time: string | null;
  reason: string | null;
}

const DAYS = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];

export default function AvailabilityScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const [schedule, setSchedule] = useState<ScheduleDay[]>([]);
  const [exceptions, setExceptions] = useState<ExceptionDay[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  // Modal states
  const [timeModalVisible, setTimeModalVisible] = useState(false);
  const [timeModalMode, setTimeModalMode] = useState<"start" | "end">("start");
  const [timeModalDay, setTimeModalDay] = useState<number | null>(null);
  const [tempTime, setTempTime] = useState("09:00");

  const [exceptionModalVisible, setExceptionModalVisible] = useState(false);
  const [exceptionDate, setExceptionDate] = useState("");
  const [exceptionReason, setExceptionReason] = useState("");

  useEffect(() => {
    loadSchedule();
  }, []);

  const loadSchedule = async () => {
    try {
      setLoading(true);

      // Fetch recurring schedule
      const { data: recurringData } = await supabase
        .from("recurring_availability")
        .select("*")
        .order("day_of_week", { ascending: true });

      // Build schedule for all 7 days
      const scheduleMap: ScheduleDay[] = [];
      for (let day = 0; day < 7; day++) {
        const found = (recurringData ?? []).find((r) => r.day_of_week === day);
        scheduleMap.push({
          id: found?.id ?? null,
          day_of_week: day,
          start_time: found?.start_time ?? "09:00",
          end_time: found?.end_time ?? "22:00",
        });
      }
      setSchedule(scheduleMap);

      // Fetch exceptions for next 90 days
      const today = new Date();
      const future = new Date(today);
      future.setDate(future.getDate() + 90);
      const exceptionsData = await getExceptionsInRange(today, future);
      setExceptions(exceptionsData as ExceptionDay[]);
    } catch (error) {
      console.error("Error loading schedule:", error);
      Alert.alert("Error", "Failed to load schedule");
    } finally {
      setLoading(false);
    }
  };

  const handleToggleDay = async (day: ScheduleDay) => {
    try {
      setSaving(true);

      if (day.id) {
        // Delete (close this day)
        const { error } = await supabase
          .from("recurring_availability")
          .delete()
          .eq("id", day.id);

        if (error) throw error;

        setSchedule((prev) =>
          prev.map((d) =>
            d.day_of_week === day.day_of_week ? { ...d, id: null } : d,
          ),
        );
      } else {
        // Insert (open this day)
        const { data, error } = await supabase
          .from("recurring_availability")
          .insert([
            {
              day_of_week: day.day_of_week,
              start_time: "09:00",
              end_time: "22:00",
            },
          ])
          .select();

        if (error) throw error;

        setSchedule((prev) =>
          prev.map((d) =>
            d.day_of_week === day.day_of_week
              ? { ...d, id: data[0].id, start_time: "09:00", end_time: "22:00" }
              : d,
          ),
        );
      }
    } catch (error) {
      console.error("Error toggling day:", error);
      Alert.alert("Error", "Failed to update day");
    } finally {
      setSaving(false);
    }
  };

  const handleEditTime = (day: ScheduleDay, mode: "start" | "end") => {
    setTimeModalDay(day.day_of_week);
    setTimeModalMode(mode);
    setTempTime(mode === "start" ? day.start_time : day.end_time);
    setTimeModalVisible(true);
  };

  const handleSaveTime = async () => {
    if (timeModalDay === null) return;

    try {
      setSaving(true);
      const day = schedule.find((d) => d.day_of_week === timeModalDay);
      if (!day || !day.id) return;

      const updateData =
        timeModalMode === "start"
          ? { start_time: tempTime }
          : { end_time: tempTime };

      const { error } = await supabase
        .from("recurring_availability")
        .update(updateData)
        .eq("id", day.id);

      if (error) throw error;

      setSchedule((prev) =>
        prev.map((d) =>
          d.day_of_week === timeModalDay ? { ...d, ...updateData } : d,
        ),
      );

      setTimeModalVisible(false);
      Alert.alert("Success", "Time updated");
    } catch (error) {
      console.error("Error saving time:", error);
      Alert.alert("Error", "Failed to save time");
    } finally {
      setSaving(false);
    }
  };

  const handleAddException = async () => {
    if (!exceptionDate) {
      Alert.alert("Error", "Please enter a date (YYYY-MM-DD)");
      return;
    }

    try {
      setSaving(true);
      const { data, error } = await supabase
        .from("availability_exceptions")
        .insert([
          {
            exception_date: exceptionDate,
            is_available: false,
            reason: exceptionReason || "Closed",
          },
        ])
        .select();

      if (error) throw error;

      setExceptions((prev) => [...prev, data[0]]);
      setExceptionDate("");
      setExceptionReason("");
      setExceptionModalVisible(false);
      Alert.alert("Success", "Exception added");
    } catch (error) {
      console.error("Error adding exception:", error);
      Alert.alert(
        "Error",
        "Failed to add exception (maybe date already exists?)",
      );
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteException = async (exceptionId: string) => {
    try {
      setSaving(true);
      const { error } = await supabase
        .from("availability_exceptions")
        .delete()
        .eq("id", exceptionId);

      if (error) throw error;

      setExceptions((prev) => prev.filter((e) => e.id !== exceptionId));
      Alert.alert("Success", "Exception deleted");
    } catch (error) {
      console.error("Error deleting exception:", error);
      Alert.alert("Error", "Failed to delete exception");
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <View
        style={[
          styles.container,
          {
            paddingTop: insets.top,
            justifyContent: "center",
            alignItems: "center",
          },
        ]}
      >
        <ActivityIndicator color={colors.gold} size="large" />
      </View>
    );
  }

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      {/* Header */}
      <View style={styles.header}>
        <Pressable onPress={() => router.back()}>
          <FontAwesome name="arrow-left" size={18} color={colors.gold} />
        </Pressable>
        <View style={{ alignItems: "center" }}>
          <Text style={styles.headerTitle}>Schedule</Text>
          <Text style={styles.headerSub}>Manage your availability</Text>
        </View>
        <View style={{ width: 18 }} />
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.content}
      >
        {/* Weekly Schedule Section */}
        <View>
          <Text style={styles.sectionTitle}>Weekly Schedule</Text>
          <Text style={styles.sectionDesc}>
            Toggle days on/off and adjust your hours
          </Text>

          {schedule.map((day) => {
            const isOpen = day.id !== null;

            return (
              <View key={day.day_of_week} style={styles.dayRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.dayLabel}>{DAYS[day.day_of_week]}</Text>
                  {isOpen && (
                    <Text style={styles.dayTime}>
                      {formatTime12h(day.start_time)} –{" "}
                      {formatTime12h(day.end_time)}
                    </Text>
                  )}
                </View>

                <TouchableOpacity
                  style={[styles.toggleBtn, isOpen && styles.toggleBtnActive]}
                  onPress={() => handleToggleDay(day)}
                  disabled={saving}
                >
                  <Text
                    style={[
                      styles.toggleBtnText,
                      isOpen && styles.toggleBtnTextActive,
                    ]}
                  >
                    {isOpen ? "OPEN" : "CLOSED"}
                  </Text>
                </TouchableOpacity>

                {isOpen && (
                  <View style={styles.timeButtonsGroup}>
                    <TouchableOpacity
                      onPress={() => handleEditTime(day, "start")}
                      disabled={saving}
                      style={styles.timeEditBtn}
                    >
                      <FontAwesome
                        name="pencil"
                        size={12}
                        color={colors.gold}
                      />
                    </TouchableOpacity>
                    <TouchableOpacity
                      onPress={() => handleEditTime(day, "end")}
                      disabled={saving}
                      style={styles.timeEditBtn}
                    >
                      <FontAwesome
                        name="pencil"
                        size={12}
                        color={colors.gold}
                      />
                    </TouchableOpacity>
                  </View>
                )}
              </View>
            );
          })}
        </View>

        {/* Exceptions Section */}
        <View style={{ marginTop: 32 }}>
          <View
            style={{
              flexDirection: "row",
              justifyContent: "space-between",
              alignItems: "center",
              marginBottom: 12,
            }}
          >
            <View>
              <Text style={styles.sectionTitle}>Exceptions</Text>
              <Text style={styles.sectionDesc}>
                Holidays, vacations, special closures
              </Text>
            </View>
            <TouchableOpacity
              style={styles.addBtn}
              onPress={() => setExceptionModalVisible(true)}
              disabled={saving}
            >
              <Text style={styles.addBtnText}>+ ADD</Text>
            </TouchableOpacity>
          </View>

          {exceptions.length === 0 ? (
            <View style={styles.emptyBox}>
              <Text style={styles.emptyText}>No exceptions yet</Text>
            </View>
          ) : (
            exceptions.map((exc) => (
              <View key={exc.id} style={styles.exceptionRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.exceptionDate}>{exc.exception_date}</Text>
                  <Text style={styles.exceptionReason}>
                    {exc.reason || "Closed"}
                  </Text>
                </View>
                <TouchableOpacity
                  style={styles.deleteBtn}
                  onPress={() => handleDeleteException(exc.id)}
                  disabled={saving}
                >
                  <FontAwesome name="trash" size={14} color="#ef4444" />
                </TouchableOpacity>
              </View>
            ))
          )}
        </View>
      </ScrollView>

      {/* Time Edit Modal */}
      <Modal
        visible={timeModalVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setTimeModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalAccent} />
            <Text style={styles.modalTitle}>
              {timeModalMode === "start" ? "Start Time" : "End Time"}
            </Text>

            <TextInput
              style={styles.timeInput}
              placeholder="HH:MM (24-hour)"
              placeholderTextColor={colors.stone}
              value={tempTime}
              onChangeText={setTempTime}
              maxLength={5}
            />

            <View style={styles.modalButtonRow}>
              <TouchableOpacity
                style={styles.modalBtnCancel}
                onPress={() => setTimeModalVisible(false)}
                disabled={saving}
              >
                <Text style={styles.modalBtnText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.modalBtnConfirm}
                onPress={handleSaveTime}
                disabled={saving}
              >
                {saving ? (
                  <ActivityIndicator color={colors.charcoal} />
                ) : (
                  <Text style={styles.modalBtnConfirmText}>Save</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Add Exception Modal */}
      <Modal
        visible={exceptionModalVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setExceptionModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalAccent} />
            <Text style={styles.modalTitle}>Add Exception</Text>

            <View style={styles.inputGroup}>
              <Text style={styles.inputLabel}>Date (YYYY-MM-DD)</Text>
              <TextInput
                style={styles.textInput}
                placeholder="2026-07-04"
                placeholderTextColor={colors.stone}
                value={exceptionDate}
                onChangeText={setExceptionDate}
              />
            </View>

            <View style={styles.inputGroup}>
              <Text style={styles.inputLabel}>Reason</Text>
              <TextInput
                style={styles.textInput}
                placeholder="e.g., July 4 Holiday"
                placeholderTextColor={colors.stone}
                value={exceptionReason}
                onChangeText={setExceptionReason}
              />
            </View>

            <View style={styles.modalButtonRow}>
              <TouchableOpacity
                style={styles.modalBtnCancel}
                onPress={() => setExceptionModalVisible(false)}
                disabled={saving}
              >
                <Text style={styles.modalBtnText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.modalBtnConfirm}
                onPress={handleAddException}
                disabled={saving}
              >
                {saving ? (
                  <ActivityIndicator color={colors.charcoal} />
                ) : (
                  <Text style={styles.modalBtnConfirmText}>Add</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.charcoal },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 24,
    paddingTop: 16,
    paddingBottom: 16,
    borderBottomWidth: 0.5,
    borderBottomColor: "#333",
  },
  headerTitle: {
    fontSize: 16,
    color: "#FAF7F2",
    fontFamily: "DMSans_500Medium",
  },
  headerSub: {
    fontSize: 12,
    color: colors.stone,
    marginTop: 2,
  },
  content: {
    paddingHorizontal: 24,
    paddingVertical: 24,
    paddingBottom: 40,
  },
  sectionTitle: {
    fontSize: 14,
    color: "#FAF7F2",
    fontFamily: "DMSans_500Medium",
    marginBottom: 4,
  },
  sectionDesc: {
    fontSize: 12,
    color: colors.stone,
    marginBottom: 16,
  },
  dayRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 12,
    borderBottomWidth: 0.5,
    borderBottomColor: "#333",
    gap: 12,
  },
  dayLabel: {
    fontSize: 14,
    color: "#FAF7F2",
    fontFamily: "DMSans_500Medium",
    marginBottom: 2,
  },
  dayTime: {
    fontSize: 11,
    color: colors.gold,
    marginTop: 2,
  },
  toggleBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    backgroundColor: "#333",
    borderRadius: 6,
  },
  toggleBtnActive: {
    backgroundColor: colors.gold,
  },
  toggleBtnText: {
    fontSize: 10,
    color: colors.stone,
    fontFamily: "DMSans_500Medium",
    letterSpacing: 0.5,
  },
  toggleBtnTextActive: {
    color: colors.charcoal,
  },
  timeButtonsGroup: {
    flexDirection: "row",
    gap: 8,
  },
  timeEditBtn: {
    padding: 6,
    borderRadius: 4,
    backgroundColor: "#242424",
  },
  addBtn: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: colors.gold,
    borderRadius: 6,
  },
  addBtnText: {
    fontSize: 10,
    color: colors.charcoal,
    fontFamily: "DMSans_500Medium",
    letterSpacing: 1,
  },
  emptyBox: {
    paddingVertical: 24,
    alignItems: "center",
  },
  emptyText: {
    fontSize: 12,
    color: colors.stone,
    fontStyle: "italic",
  },
  exceptionRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 12,
    paddingHorizontal: 12,
    backgroundColor: "#242424",
    borderRadius: 10,
    marginBottom: 8,
    borderWidth: 0.5,
    borderColor: "#333",
  },
  exceptionDate: {
    fontSize: 13,
    color: "#FAF7F2",
    fontFamily: "DMSans_500Medium",
    marginBottom: 2,
  },
  exceptionReason: {
    fontSize: 11,
    color: colors.stone,
    marginTop: 2,
  },
  deleteBtn: {
    padding: 8,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.6)",
    justifyContent: "flex-end",
  },
  modalCard: {
    backgroundColor: colors.charcoal,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 24,
    paddingBottom: 40,
  },
  modalAccent: {
    height: 4,
    backgroundColor: colors.gold,
    marginBottom: 16,
    borderRadius: 2,
  },
  modalTitle: {
    fontSize: 18,
    color: "#FAF7F2",
    fontFamily: "DMSans_500Medium",
    marginBottom: 20,
  },
  timeInput: {
    borderWidth: 0.5,
    borderColor: "#333",
    backgroundColor: "#242424",
    borderRadius: 10,
    paddingHorizontal: 16,
    paddingVertical: 12,
    fontSize: 14,
    color: "#FAF7F2",
    marginBottom: 20,
    fontFamily: "DMSans_400Regular",
  },
  inputGroup: {
    marginBottom: 16,
  },
  inputLabel: {
    fontSize: 11,
    color: colors.stone,
    fontFamily: "DMSans_500Medium",
    letterSpacing: 0.5,
    marginBottom: 6,
  },
  textInput: {
    borderWidth: 0.5,
    borderColor: "#333",
    backgroundColor: "#242424",
    borderRadius: 10,
    paddingHorizontal: 16,
    paddingVertical: 12,
    fontSize: 14,
    color: "#FAF7F2",
    fontFamily: "DMSans_400Regular",
  },
  modalButtonRow: {
    flexDirection: "row",
    gap: 12,
    marginTop: 20,
  },
  modalBtnCancel: {
    flex: 1,
    paddingVertical: 12,
    backgroundColor: "#333",
    borderRadius: 10,
    alignItems: "center",
  },
  modalBtnConfirm: {
    flex: 1,
    paddingVertical: 12,
    backgroundColor: colors.gold,
    borderRadius: 10,
    alignItems: "center",
  },
  modalBtnText: {
    fontSize: 13,
    color: colors.stone,
    fontFamily: "DMSans_500Medium",
  },
  modalBtnConfirmText: {
    fontSize: 13,
    color: colors.charcoal,
    fontFamily: "DMSans_500Medium",
  },
});
