import { BUSINESS_INFO, FEATURED_SERVICES } from "@/constants/services";
import { colors, fonts, spacing } from "@/constants/theme";
import { useRouter } from "expo-router";
import {
  Image,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

export default function HomeScreen() {
  const router = useRouter();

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
          <Text style={styles.tagline}>NATURAL HAIR · LONG ISLAND</Text>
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

        {/* Featured Services */}
        <View style={styles.section}>
          <Text style={styles.sectionLabel}>FEATURED SERVICES</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            {FEATURED_SERVICES.map((service) => (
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

        {/* Info */}
        <View style={styles.infoCard}>
          <Text style={styles.infoLabel}>HOURS</Text>
          <Text style={styles.infoValue}>{BUSINESS_INFO.hours}</Text>
          <Text style={[styles.infoLabel, { marginTop: spacing.sm }]}>
            LOCATION
          </Text>
          <Text style={styles.infoValue}>{BUSINESS_INFO.location}</Text>
          <Text style={[styles.infoLabel, { marginTop: spacing.sm }]}>
            PHONE
          </Text>
          <Text style={styles.infoValue}>{BUSINESS_INFO.phone}</Text>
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
  infoLabel: {
    fontFamily: fonts.sans,
    fontSize: 9,
    color: colors.stone,
    letterSpacing: 2,
  },
  infoValue: {
    fontFamily: fonts.sansMedium,
    fontSize: 13,
    color: colors.charcoal,
    marginTop: 2,
  },
});
