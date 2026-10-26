// app/(tabs)/services.tsx
// UPDATED: services now come from the Supabase `services` table (live-editable
// by Freedza in the admin panel) instead of the hardcoded SERVICES constant.
//
// FILTER-PILL CLIP FIX (v2): the horizontal filter ScrollView was clipping pills
// on first render. The reliable fix is to wrap the pills in a plain row View
// INSIDE the ScrollView, rather than relying on the ScrollView's content
// container to lay them out. A View measures its row width correctly on the
// first pass; the ScrollView then just handles scrolling.

import { colors, fonts, spacing } from "@/constants/theme";
import { getActiveServices, type Service } from "@/lib/services";
import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useState } from "react";
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

type Category = "all" | "braids" | "locs" | "press" | "addon";

export default function ServicesScreen() {
  const [activeCategory, setActiveCategory] = useState<Category>("all");
  const router = useRouter();

  const [services, setServices] = useState<Service[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  const loadServices = useCallback(async () => {
    try {
      setError(false);
      const data = await getActiveServices();
      setServices(data);
    } catch (e) {
      console.error("Error loading services:", e);
      setError(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadServices();
    }, [loadServices]),
  );

  const categories: { key: Category; label: string }[] = [
    { key: "all", label: "All" },
    { key: "braids", label: "Braids" },
    { key: "locs", label: "Locs" },
    { key: "press", label: "Press" },
    { key: "addon", label: "Add-ons" },
  ];

  const filtered =
    activeCategory === "all"
      ? services
      : services.filter((s) => s.category === activeCategory);

  return (
    <SafeAreaView style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <Text style={styles.title}>Services</Text>
        <Text style={styles.subtitle}>By Freedza Vilfranc</Text>
      </View>

      {/* Filter Pills — the pills live in a plain row View INSIDE the
          ScrollView. The View measures its row width correctly on first render
          (the ScrollView content container did not, which clipped the pills).
          The ScrollView just handles horizontal scrolling. */}
      <View style={styles.filterRow}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filterScroll}
        >
          <View style={styles.filterInner}>
            {categories.map((cat) => (
              <TouchableOpacity
                key={cat.key}
                style={[
                  styles.pill,
                  activeCategory === cat.key && styles.pillActive,
                ]}
                onPress={() => setActiveCategory(cat.key)}
              >
                <Text
                  style={[
                    styles.pillText,
                    activeCategory === cat.key && styles.pillTextActive,
                  ]}
                >
                  {cat.label}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        </ScrollView>
      </View>

      {/* Body: loading -> error -> empty -> list */}
      {loading ? (
        <View style={styles.stateBox}>
          <ActivityIndicator color={colors.gold} />
        </View>
      ) : error ? (
        <View style={styles.stateBox}>
          <Text style={styles.stateText}>Couldn&apos;t load services.</Text>
          <TouchableOpacity onPress={loadServices} style={styles.retryBtn}>
            <Text style={styles.retryText}>Retry</Text>
          </TouchableOpacity>
        </View>
      ) : filtered.length === 0 ? (
        <View style={styles.stateBox}>
          <Text style={styles.stateText}>
            No services in this category yet.
          </Text>
        </View>
      ) : (
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.list}
        >
          {filtered.map((service) => (
            <View key={service.id} style={styles.serviceItem}>
              <View style={styles.serviceLeft}>
                <Text style={styles.serviceName}>{service.name}</Text>
                <Text style={styles.serviceDescription}>
                  {service.description}
                </Text>
                <Text style={styles.serviceDuration}>{service.duration}</Text>
              </View>
              <View style={styles.serviceRight}>
                <Text style={styles.servicePrice}>{service.priceLabel}</Text>
                <TouchableOpacity
                  style={styles.bookBtn}
                  onPress={() => router.push("/booking" as any)}
                >
                  <Text style={styles.bookBtnText}>Book</Text>
                </TouchableOpacity>
              </View>
            </View>
          ))}

          {activeCategory === "all" && (
            <View style={styles.addonNote}>
              <Text style={styles.addonNoteText}>
                Add-ons can be combined with any service at booking.
              </Text>
            </View>
          )}
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.cream,
  },
  header: {
    paddingHorizontal: spacing.md,
    paddingTop: spacing.lg,
    paddingBottom: spacing.sm,
    borderBottomWidth: 0.5,
    borderBottomColor: colors.border,
  },
  title: {
    fontFamily: fonts.serif,
    fontSize: 32,
    color: colors.charcoal,
  },
  subtitle: {
    fontFamily: fonts.sans,
    fontSize: 11,
    color: colors.stone,
    letterSpacing: 1,
    marginTop: 2,
  },
  // The row is now just a bordered container holding the ScrollView.
  filterRow: {
    borderBottomWidth: 0.5,
    borderBottomColor: colors.border,
  },
  // Padding lives on the scroll content so the first/last pill clear the edges.
  filterScroll: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    paddingRight: 32,
  },
  // The plain row View that actually holds + measures the pills.
  filterInner: {
    flexDirection: "row",
    alignItems: "center",
  },
  pill: {
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 20,
    borderWidth: 0.5,
    borderColor: colors.gold,
    marginRight: 8, // spacing between pills (no `gap`)
  },
  pillActive: {
    backgroundColor: colors.gold,
  },
  pillText: {
    fontFamily: fonts.sans,
    fontSize: 11,
    color: colors.stone,
  },
  pillTextActive: {
    color: colors.white,
  },
  list: {
    padding: spacing.md,
    gap: 10,
  },
  serviceItem: {
    backgroundColor: colors.white,
    borderWidth: 0.5,
    borderColor: colors.border,
    borderRadius: 12,
    padding: spacing.md,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  serviceLeft: {
    flex: 1,
    marginRight: spacing.sm,
  },
  serviceName: {
    fontFamily: fonts.sansMedium,
    fontSize: 14,
    color: colors.charcoal,
  },
  serviceDescription: {
    fontFamily: fonts.sans,
    fontSize: 11,
    color: colors.stone,
    marginTop: 3,
    lineHeight: 16,
  },
  serviceDuration: {
    fontFamily: fonts.sans,
    fontSize: 10,
    color: colors.stone,
    marginTop: 4,
    letterSpacing: 0.5,
  },
  serviceRight: {
    alignItems: "flex-end",
    gap: 8,
  },
  servicePrice: {
    fontFamily: fonts.sansMedium,
    fontSize: 14,
    color: colors.gold,
  },
  bookBtn: {
    backgroundColor: colors.charcoal,
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 6,
  },
  bookBtnText: {
    fontFamily: fonts.sansMedium,
    fontSize: 11,
    color: colors.gold,
    letterSpacing: 1,
  },
  addonNote: {
    backgroundColor: colors.blush,
    borderRadius: 10,
    padding: spacing.md,
    marginTop: spacing.sm,
  },
  addonNoteText: {
    fontFamily: fonts.sans,
    fontSize: 11,
    color: colors.stone,
    textAlign: "center",
    lineHeight: 16,
  },
  stateBox: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    padding: spacing.lg,
    gap: 12,
  },
  stateText: {
    fontFamily: fonts.sans,
    fontSize: 13,
    color: colors.stone,
    textAlign: "center",
  },
  retryBtn: {
    backgroundColor: colors.charcoal,
    borderRadius: 20,
    paddingHorizontal: 20,
    paddingVertical: 8,
  },
  retryText: {
    fontFamily: fonts.sansMedium,
    fontSize: 12,
    color: colors.gold,
    letterSpacing: 1,
  },
});
