import { colors } from "@/constants/theme";
import { supabase } from "@/lib/supabase";
import FontAwesome from "@expo/vector-icons/FontAwesome";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import {
    ActivityIndicator,
    Pressable,
    ScrollView,
    StyleSheet,
    Text,
    View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

type Booking = {
  id: string;
  service_name: string;
  appointment_date: string;
  appointment_time: string;
  total_price: number;
  status: string;
  profiles: { full_name: string } | null;
};

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function getWeekDates(offset: number): Date[] {
  const today = new Date();
  const sunday = new Date(today);
  sunday.setDate(today.getDate() - today.getDay() + offset * 7);
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(sunday);
    d.setDate(sunday.getDate() + i);
    return d;
  });
}

function toLocalISO(date: Date): string {
  return date.toLocaleDateString("en-CA"); // YYYY-MM-DD in local time
}

export default function AdminCalendar() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const [weekOffset, setWeekOffset] = useState(0);
  const [selectedDate, setSelectedDate] = useState(toLocalISO(new Date()));
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [loading, setLoading] = useState(true);

  const weekDates = getWeekDates(weekOffset);
  const weekStart = toLocalISO(weekDates[0]);
  const weekEnd = toLocalISO(weekDates[6]);

  useEffect(() => {
    setLoading(true);
    supabase
      .from("bookings")
      .select("*, profiles(full_name)")
      .gte("appointment_date", weekStart)
      .lte("appointment_date", weekEnd)
      .neq("status", "cancelled")
      .order("appointment_time", { ascending: true })
      .then(({ data }) => {
        setBookings((data as Booking[]) ?? []);
        setLoading(false);
      });
  }, [weekOffset]);

  const bookingsForDate = bookings.filter(
    (b) => b.appointment_date === selectedDate,
  );

  const hasBooking = (dateStr: string) =>
    bookings.some((b) => b.appointment_date === dateStr);

  const isToday = (date: Date) => toLocalISO(date) === toLocalISO(new Date());

  const formatMonth = () => {
    const start = weekDates[0];
    const end = weekDates[6];
    if (start.getMonth() === end.getMonth()) {
      return start.toLocaleDateString("en-US", {
        month: "long",
        year: "numeric",
      });
    }
    return `${start.toLocaleDateString("en-US", { month: "short" })} – ${end.toLocaleDateString("en-US", { month: "short", year: "numeric" })}`;
  };

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      {/* Header */}
      <View style={styles.header}>
        <Pressable onPress={() => router.back()}>
          <FontAwesome name="arrow-left" size={18} color={colors.gold} />
        </Pressable>
        <View style={{ alignItems: "center" }}>
          <Text style={styles.headerTitle}>Calendar</Text>
          <Text style={styles.headerSub}>{formatMonth()}</Text>
        </View>
        <View style={{ width: 18 }} />
      </View>

      {/* Week navigation */}
      <View style={styles.weekNav}>
        <Pressable
          onPress={() => setWeekOffset((o) => o - 1)}
          style={styles.navBtn}
        >
          <FontAwesome name="chevron-left" size={14} color={colors.gold} />
        </Pressable>

        <View style={styles.weekRow}>
          {weekDates.map((date, i) => {
            const dateStr = toLocalISO(date);
            const selected = dateStr === selectedDate;
            const today = isToday(date);
            const hasAppt = hasBooking(dateStr);

            return (
              <Pressable
                key={i}
                style={[styles.dayCell, selected && styles.dayCellSelected]}
                onPress={() => setSelectedDate(dateStr)}
              >
                <Text
                  style={[styles.dayLabel, selected && styles.dayLabelSelected]}
                >
                  {DAYS[date.getDay()]}
                </Text>
                <Text
                  style={[
                    styles.dayNumber,
                    today && styles.dayNumberToday,
                    selected && styles.dayNumberSelected,
                  ]}
                >
                  {date.getDate()}
                </Text>
                {hasAppt && (
                  <View style={[styles.dot, selected && styles.dotSelected]} />
                )}
              </Pressable>
            );
          })}
        </View>

        <Pressable
          onPress={() => setWeekOffset((o) => o + 1)}
          style={styles.navBtn}
        >
          <FontAwesome name="chevron-right" size={14} color={colors.gold} />
        </Pressable>
      </View>

      {/* Bookings for selected day */}
      <View style={styles.dayHeader}>
        <Text style={styles.dayHeaderText}>
          {new Date(selectedDate + "T00:00:00").toLocaleDateString("en-US", {
            weekday: "long",
            month: "long",
            day: "numeric",
          })}
        </Text>
        <Text style={styles.dayHeaderCount}>
          {bookingsForDate.length} appointment
          {bookingsForDate.length !== 1 ? "s" : ""}
        </Text>
      </View>

      {loading ? (
        <View style={styles.centered}>
          <ActivityIndicator color={colors.gold} />
        </View>
      ) : bookingsForDate.length === 0 ? (
        <View style={styles.centered}>
          <FontAwesome name="calendar-o" size={36} color={colors.stone} />
          <Text style={styles.emptyText}>No appointments this day</Text>
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.apptList}>
          {bookingsForDate.map((booking) => (
            <View key={booking.id} style={styles.apptCard}>
              <View style={styles.timeBlock}>
                <Text style={styles.timeText}>{booking.appointment_time}</Text>
              </View>
              <View style={styles.apptInfo}>
                <Text style={styles.apptClient}>
                  {booking.profiles?.full_name ?? "Unknown"}
                </Text>
                <Text style={styles.apptService}>{booking.service_name}</Text>
                <Text style={styles.apptPrice}>${booking.total_price}</Text>
              </View>
              <View
                style={[
                  styles.statusDot,
                  {
                    backgroundColor:
                      booking.status === "confirmed" ? "#4CAF50" : colors.gold,
                  },
                ]}
              />
            </View>
          ))}
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.charcoal,
  },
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
  weekNav: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 16,
    paddingHorizontal: 8,
    borderBottomWidth: 0.5,
    borderBottomColor: "#333",
  },
  navBtn: {
    padding: 10,
  },
  weekRow: {
    flex: 1,
    flexDirection: "row",
    justifyContent: "space-around",
  },
  dayCell: {
    alignItems: "center",
    paddingVertical: 8,
    paddingHorizontal: 6,
    borderRadius: 10,
    minWidth: 36,
  },
  dayCellSelected: {
    backgroundColor: colors.gold,
  },
  dayLabel: {
    fontSize: 10,
    color: colors.stone,
    marginBottom: 4,
    letterSpacing: 0.5,
  },
  dayLabelSelected: {
    color: colors.charcoal,
  },
  dayNumber: {
    fontSize: 15,
    color: "#FAF7F2",
    fontFamily: "DMSans_500Medium",
  },
  dayNumberToday: {
    color: colors.gold,
  },
  dayNumberSelected: {
    color: colors.charcoal,
  },
  dot: {
    width: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.gold,
    marginTop: 4,
  },
  dotSelected: {
    backgroundColor: colors.charcoal,
  },
  dayHeader: {
    paddingHorizontal: 24,
    paddingVertical: 16,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  dayHeaderText: {
    fontSize: 15,
    color: "#FAF7F2",
    fontFamily: "DMSans_500Medium",
  },
  dayHeaderCount: {
    fontSize: 12,
    color: colors.stone,
  },
  apptList: {
    paddingHorizontal: 24,
    paddingBottom: 40,
    gap: 12,
  },
  apptCard: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#242424",
    borderRadius: 12,
    padding: 14,
    borderWidth: 0.5,
    borderColor: "#333",
    gap: 14,
  },
  timeBlock: {
    minWidth: 56,
  },
  timeText: {
    fontSize: 13,
    color: colors.gold,
    fontFamily: "DMSans_500Medium",
  },
  apptInfo: {
    flex: 1,
    gap: 2,
  },
  apptClient: {
    fontSize: 15,
    color: "#FAF7F2",
    fontFamily: "DMSans_500Medium",
  },
  apptService: {
    fontSize: 12,
    color: colors.stone,
  },
  apptPrice: {
    fontSize: 12,
    color: colors.stone,
    marginTop: 2,
  },
  statusDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  centered: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    gap: 12,
  },
  emptyText: {
    color: colors.stone,
    fontSize: 14,
  },
});
