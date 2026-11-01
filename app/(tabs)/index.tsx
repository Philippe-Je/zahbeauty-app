// app/(tabs)/index.tsx
// UPDATED: "Featured Services" come from the Supabase `services` table (via
// getActiveServices, add-ons filtered out). Studio LOCATION and PHONE now come
// from the shared BusinessContext (editable by the admin) instead of the
// hardcoded BUSINESS_INFO constant. The dynamic hours logic is unchanged.

import { colors, fonts, spacing } from "@/constants/theme";
import { formatTime12h, getAvailabilityForDate } from "@/lib/availability";
// Editable studio info (address, phone, etc), shared app-wide.
import { useBusiness } from "@/lib/BusinessContext";
// Live services. We fetch all active ones and drop add-ons for the featured row.
import { getActiveServices, type Service } from "@/lib/services";
import { useRouter } from "expo-router";
// useFocusEffect re-fetches featured services when the tab regains focus, so
// Freedza's admin edits show up here too without an app restart.
import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Image,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

type DaySchedule = {
  date: Date;
  dayName: string;
  dayNum: number;
  hours: string | null; // "9:00 AM – 10:00 PM" or null if closed
};

export default function HomeScreen() {
  const router = useRouter();
  // Shared, admin-editable business info. Falls back to the baked-in constant
  // until the DB row loads, so location/phone are never blank.
  const { business } = useBusiness();

  const [schedule, setSchedule] = useState<DaySchedule[]>([]);
  const [hoursLoading, setHoursLoading] = useState(true);

  // Featured services (bookable only — no add-ons on the home carousel).
  const [featured, setFeatured] = useState<Service[]>([]);
  const [featuredLoading, setFeaturedLoading] = useState(true);

  // Hours load once on mount (they don't change often within a session).
  useEffect(() => {
    loadSchedule();
  }, []);

  // Featured services reload every time the tab is focused.
  const loadFeatured = useCallback(async () => {
    try {
      const all = await getActiveServices();
      // Same category rule as everywhere else: featured = bookable, not add-ons.
      setFeatured(all.filter((s) => s.category !== "addon"));
    } catch (e) {
      console.error("Error loading featured services:", e);
      // Non-fatal: the home screen still works without the featured row.
    } finally {
      setFeaturedLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadFeatured();
    }, [loadFeatured]),
  );

  async function loadSchedule() {
    setHoursLoading(true);
    const days: DaySchedule[] = [];
    const today = new Date();

    // Get today + next 3 days
    for (let i = 0; i < 4; i++) {
      const date = new Date(today);
      date.setDate(today.getDate() + i);

      const dayNames = [
        "Sunday",
        "Monday",
        "Tuesday",
        "Wednesday",
        "Thursday",
        "Friday",
        "Saturday",
      ];
      const dayName = i === 0 ? "Today" : dayNames[date.getDay()];
      const dayNum = date.getDate();

      // Get availability for this date
      const availability = await getAvailabilityForDate(date);
      const hours = availability
        ? `${formatTime12h(availability.start)} – ${formatTime12h(availability.end)}`
        : null;

      days.push({
        date,
        dayName,
        dayNum,
        hours,
      });
    }

    setSchedule(days);
    setHoursLoading(false);
  }

  const isOpen = schedule.some((d) => d.hours !== null);

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView showsVerticalScrollIndicator={false}>
        {/* Hero */}
        <View style={styles.hero}>
          <Image
            source={require("../../assets/images/logo.png")}
            style={styles.logo}
            resizeMode="contain"
          />
          <Text style={styles.tagline}>NATURAL HAIR · PHILADELPHIA</Text>
        </View>

        {/* Book CTA */}
        <View style={styles.section}>
          <TouchableOpacity
            style={styles.bookBtn}
            onPress={() => router.push("/booking" as any)}
          >
            <Text style={styles.bookBtnText}>BOOK YOUR APPOINTMENT</Text>
          </TouchableOpacity>
        </View>

        {/* Featured Services — only render the section if there are any to show.
            While loading, show a small spinner in place of the carousel. */}
        {featuredLoading ? (
          <View style={styles.section}>
            <Text style={styles.sectionLabel}>FEATURED SERVICES</Text>
            <ActivityIndicator color={colors.gold} style={{ marginTop: 8 }} />
          </View>
        ) : featured.length > 0 ? (
          <View style={styles.section}>
            <Text style={styles.sectionLabel}>FEATURED SERVICES</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              {featured.map((service) => (
                <TouchableOpacity
                  key={service.id}
                  style={styles.serviceCard}
                  onPress={() => router.push("/services" as any)}
                >
                  <Text style={styles.serviceCardName}>{service.name}</Text>
                  <Text style={styles.serviceCardPrice}>
                    {service.priceLabel}
                  </Text>
                  <Text style={styles.serviceCardDuration}>
                    {service.duration}
                  </Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
          </View>
        ) : null}

        {/* Dynamic Hours */}
        <View style={styles.infoCard}>
          <View style={styles.hoursHeader}>
            <Text style={styles.infoLabel}>HOURS</Text>
            {hoursLoading ? (
              <ActivityIndicator color={colors.gold} size="small" />
            ) : (
              <View style={[styles.statusDot, isOpen && styles.statusDotOpen]}>
                <Text style={styles.statusDotText}>{isOpen ? "🟢" : "🔴"}</Text>
              </View>
            )}
          </View>

          {hoursLoading ? (
            <ActivityIndicator
              color={colors.gold}
              style={{ marginTop: spacing.md }}
            />
          ) : isOpen ? (
            schedule.map((day, i) => (
              <View key={i}>
                {day.hours ? (
                  <View style={styles.daySchedule}>
                    <Text style={styles.dayScheduleName}>{day.dayName}</Text>
                    <Text style={styles.dayScheduleHours}>{day.hours}</Text>
                  </View>
                ) : null}
              </View>
            ))
          ) : (
            <Text style={styles.closedText}>Currently Closed</Text>
          )}

          <Text style={[styles.infoLabel, { marginTop: spacing.md }]}>
            LOCATION
          </Text>
          <Text style={styles.infoValue}>{business.location}</Text>
          <Text style={[styles.infoLabel, { marginTop: spacing.sm }]}>
            PHONE
          </Text>
          <Text style={styles.infoValue}>{business.phone}</Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.cream,
  },
  hero: {
    backgroundColor: colors.charcoal,
    paddingVertical: 32,
    paddingHorizontal: spacing.md,
    alignItems: "center",
  },
  logo: {
    width: 220,
    height: 160,
  },
  tagline: {
    fontFamily: fonts.sans,
    fontSize: 10,
    color: colors.gold,
    letterSpacing: 3,
    marginTop: 4,
  },
  section: {
    paddingHorizontal: spacing.md,
    paddingTop: spacing.lg,
  },
  sectionLabel: {
    fontFamily: fonts.sans,
    fontSize: 10,
    color: colors.stone,
    letterSpacing: 2,
    marginBottom: spacing.sm,
  },
  bookBtn: {
    backgroundColor: colors.charcoal,
    borderRadius: 30,
    paddingVertical: 14,
    alignItems: "center",
  },
  bookBtnText: {
    fontFamily: fonts.sansMedium,
    fontSize: 11,
    color: colors.gold,
    letterSpacing: 2,
  },
  serviceCard: {
    backgroundColor: colors.white,
    borderWidth: 0.5,
    borderColor: colors.border,
    borderRadius: 12,
    padding: spacing.md,
    marginRight: spacing.sm,
    width: 140,
  },
  serviceCardName: {
    fontFamily: fonts.sansMedium,
    fontSize: 13,
    color: colors.charcoal,
  },
  serviceCardPrice: {
    fontFamily: fonts.sans,
    fontSize: 12,
    color: colors.gold,
    marginTop: 4,
  },
  serviceCardDuration: {
    fontFamily: fonts.sans,
    fontSize: 11,
    color: colors.stone,
    marginTop: 2,
  },
  infoCard: {
    margin: spacing.md,
    marginTop: spacing.lg,
    backgroundColor: colors.white,
    borderWidth: 0.5,
    borderColor: colors.border,
    borderRadius: 12,
    padding: spacing.md,
  },
  hoursHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: spacing.sm,
  },
  statusDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: "#ef4444",
    justifyContent: "center",
    alignItems: "center",
  },
  statusDotOpen: {
    backgroundColor: "#10b981",
  },
  statusDotText: {
    fontSize: 8,
  },
  daySchedule: {
    marginBottom: spacing.sm,
    paddingBottom: spacing.sm,
  },
  dayScheduleName: {
    fontFamily: fonts.sansMedium,
    fontSize: 12,
    color: colors.charcoal,
    marginBottom: 2,
  },
  dayScheduleHours: {
    fontFamily: fonts.sans,
    fontSize: 12,
    color: colors.gold,
  },
  closedText: {
    fontFamily: fonts.sansMedium,
    fontSize: 13,
    color: colors.charcoal,
    marginVertical: spacing.md,
  },
  infoLabel: {
    fontFamily: fonts.sans,
    fontSize: 9,
    color: colors.stone,
    letterSpacing: 2,
    marginBottom: 2,
  },
  infoValue: {
    fontFamily: fonts.sansMedium,
    fontSize: 13,
    color: colors.charcoal,
    marginBottom: spacing.sm,
  },
});
