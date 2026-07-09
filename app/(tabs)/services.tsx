// app/(tabs)/services.tsx
// UPDATED: services now come from the Supabase `services` table (live-editable
// by Freedza in the admin panel) instead of the hardcoded SERVICES constant.
// Visual design is unchanged — only the data source and loading/empty states
// were added.

import { colors, fonts, spacing } from "@/constants/theme";
// getActiveServices() returns only is_active rows, already sorted, each with a
// derived priceLabel — so the render code below reads exactly like before.
import { getActiveServices, type Service } from "@/lib/services";
import { useRouter } from "expo-router";
// useFocusEffect re-fetches whenever the tab regains focus, so if Freedza edits
// a price in the admin panel, clients see it next time they open this tab —
// no app restart needed.
import { useFocusEffect } from "expo-router";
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

  // Live services pulled from Supabase, plus loading/error flags for the
  // states that a network fetch introduces (vs. an in-memory constant).
  const [services, setServices] = useState<Service[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  // Fetch active services. Wrapped in useCallback so useFocusEffect can depend
  // on a stable reference.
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

  // Re-run the fetch every time this screen comes into focus.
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

      {/* Filter Pills — horizontal scroll with enough padding so last pill isn't clipped */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.filterRow}
        contentContainerStyle={styles.filterContent}
      >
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
      </ScrollView>

      {/* Body: loading -> error -> empty -> list */}
      {loading ? (
        // First load: show a spinner while we hit Supabase.
        <View style={styles.stateBox}>
          <ActivityIndicator color={colors.gold} />
        </View>
      ) : error ? (
        // Network/DB failed: let the client retry rather than showing nothing.
        <View style={styles.stateBox}>
          <Text style={styles.stateText}>Couldn&apos;t load services.</Text>
          <TouchableOpacity onPress={loadServices} style={styles.retryBtn}>
            <Text style={styles.retryText}>Retry</Text>
          </TouchableOpacity>
        </View>
      ) : filtered.length === 0 ? (
        // No services in this category (e.g. Freedza hasn't added any locs yet).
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
  filterRow: {
    borderBottomWidth: 0.5,
    borderBottomColor: colors.border,
    flexGrow: 0,
  },
  filterContent: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    paddingRight: 32, // ensures last pill is never clipped
    gap: 8,
    flexDirection: "row",
    alignItems: "center",
  },
  pill: {
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 20,
    borderWidth: 0.5,
    borderColor: colors.gold,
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
  // New states introduced by fetching over the network.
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
