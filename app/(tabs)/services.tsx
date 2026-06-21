import { SERVICES } from "@/constants/services";
import { colors, fonts, spacing } from "@/constants/theme";
import { useRouter } from "expo-router";
import { useState } from "react";
import {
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

  const categories: { key: Category; label: string }[] = [
    { key: "all", label: "All" },
    { key: "braids", label: "Braids" },
    { key: "locs", label: "Locs" },
    { key: "press", label: "Press" },
    { key: "addon", label: "Add-ons" },
  ];

  const filtered =
    activeCategory === "all"
      ? SERVICES
      : SERVICES.filter((s) => s.category === activeCategory);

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

      {/* Services List */}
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
});
