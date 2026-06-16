import { POLICIES } from "@/constants/policies";
import { BUSINESS_INFO } from "@/constants/services";
import { colors, fonts, spacing } from "@/constants/theme";
import { supabase } from "@/lib/supabase";
import {
  Image,
  Linking,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

export default function ProfileScreen() {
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
          <Text style={styles.stylistName}>{BUSINESS_INFO.stylist}</Text>
          <Text style={styles.stylistRole}>
            Natural Hair Specialist · 3 Years
          </Text>
        </View>

        {/* Stats */}
        <View style={styles.statsRow}>
          <View style={styles.stat}>
            <Text style={styles.statNum}>3+</Text>
            <Text style={styles.statLabel}>Years</Text>
          </View>
          <View style={[styles.stat, styles.statBorder]}>
            <Text style={styles.statNum}>200+</Text>
            <Text style={styles.statLabel}>Clients</Text>
          </View>
          <View style={styles.stat}>
            <Text style={styles.statNum}>5★</Text>
            <Text style={styles.statLabel}>Rating</Text>
          </View>
        </View>

        {/* Bio */}
        <View style={styles.section}>
          <Text style={styles.sectionLabel}>ABOUT</Text>
          <Text style={styles.bio}>
            Natural hair specialist based in Babylon, Long Island. Specializing
            in braids, locs, and silk presses for all textures. Started doing
            hair for friends and family, and over time grew into a confident
            professional dedicated to making every client feel beautiful.
          </Text>
        </View>

        {/* Contact */}
        <View style={styles.section}>
          <Text style={styles.sectionLabel}>CONTACT</Text>
          <View style={styles.card}>
            <TouchableOpacity
              style={styles.contactRow}
              onPress={() => Linking.openURL(`tel:${BUSINESS_INFO.phone}`)}
            >
              <Text style={styles.contactLabel}>Phone</Text>
              <Text style={styles.contactValue}>{BUSINESS_INFO.phone}</Text>
            </TouchableOpacity>
            <View style={styles.divider} />
            <TouchableOpacity
              style={styles.contactRow}
              onPress={() => Linking.openURL(`mailto:${BUSINESS_INFO.email}`)}
            >
              <Text style={styles.contactLabel}>Email</Text>
              <Text style={styles.contactValue}>{BUSINESS_INFO.email}</Text>
            </TouchableOpacity>
            <View style={styles.divider} />
            <View style={styles.contactRow}>
              <Text style={styles.contactLabel}>Location</Text>
              <Text style={styles.contactValue}>{BUSINESS_INFO.location}</Text>
            </View>
            <View style={styles.divider} />
            <View style={styles.contactRow}>
              <Text style={styles.contactLabel}>Hours</Text>
              <Text style={styles.contactValue}>{BUSINESS_INFO.hours}</Text>
            </View>
          </View>
        </View>

        {/* Social */}
        <View style={styles.section}>
          <Text style={styles.sectionLabel}>FOLLOW ALONG</Text>
          <View style={styles.socialRow}>
            <TouchableOpacity
              style={styles.socialBtn}
              onPress={() =>
                Linking.openURL(
                  `https://instagram.com/${BUSINESS_INFO.instagram}`,
                )
              }
            >
              <Text style={styles.socialBtnText}>Instagram</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.socialBtn}
              onPress={() =>
                Linking.openURL(`https://tiktok.com/@${BUSINESS_INFO.tiktok}`)
              }
            >
              <Text style={styles.socialBtnText}>TikTok</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.socialBtn}
              onPress={() =>
                Linking.openURL(
                  `https://pinterest.com/${BUSINESS_INFO.pinterest}`,
                )
              }
            >
              <Text style={styles.socialBtnText}>Pinterest</Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* Policies */}
        <View style={styles.section}>
          <Text style={styles.sectionLabel}>POLICIES</Text>
          <View style={styles.card}>
            {POLICIES.map((policy, i) => (
              <View key={i}>
                <Text style={styles.policyText}>{policy}</Text>
                {i < POLICIES.length - 1 && <View style={styles.divider} />}
              </View>
            ))}
          </View>
        </View>

        {/* Sign Out */}
        <View style={styles.section}>
          <TouchableOpacity
            style={styles.logoutBtn}
            onPress={async () => {
              await supabase.auth.signOut();
            }}
          >
            <Text style={styles.logoutText}>Sign Out</Text>
          </TouchableOpacity>
        </View>

        <View style={{ height: spacing.xl }} />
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
    alignItems: "center",
    paddingVertical: 32,
  },
  logo: {
    width: 120,
    height: 90,
    marginBottom: spacing.sm,
  },
  stylistName: {
    fontFamily: fonts.serif,
    fontSize: 24,
    color: colors.white,
    letterSpacing: 1,
  },
  stylistRole: {
    fontFamily: fonts.sans,
    fontSize: 10,
    color: colors.gold,
    letterSpacing: 2,
    marginTop: 4,
  },
  statsRow: {
    flexDirection: "row",
    borderBottomWidth: 0.5,
    borderBottomColor: colors.border,
    backgroundColor: colors.white,
  },
  stat: {
    flex: 1,
    alignItems: "center",
    paddingVertical: spacing.md,
  },
  statBorder: {
    borderLeftWidth: 0.5,
    borderRightWidth: 0.5,
    borderColor: colors.border,
  },
  statNum: {
    fontFamily: fonts.sansMedium,
    fontSize: 20,
    color: colors.charcoal,
  },
  statLabel: {
    fontFamily: fonts.sans,
    fontSize: 10,
    color: colors.stone,
    marginTop: 2,
    letterSpacing: 1,
  },
  section: {
    paddingHorizontal: spacing.md,
    paddingTop: spacing.lg,
  },
  sectionLabel: {
    fontFamily: fonts.sans,
    fontSize: 9,
    color: colors.stone,
    letterSpacing: 2,
    marginBottom: spacing.sm,
  },
  bio: {
    fontFamily: fonts.sans,
    fontSize: 13,
    color: colors.charcoal,
    lineHeight: 22,
  },
  card: {
    backgroundColor: colors.white,
    borderWidth: 0.5,
    borderColor: colors.border,
    borderRadius: 12,
    overflow: "hidden",
  },
  contactRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    padding: spacing.md,
  },
  contactLabel: {
    fontFamily: fonts.sans,
    fontSize: 12,
    color: colors.stone,
  },
  contactValue: {
    fontFamily: fonts.sansMedium,
    fontSize: 12,
    color: colors.charcoal,
    maxWidth: "60%",
    textAlign: "right",
  },
  divider: {
    height: 0.5,
    backgroundColor: colors.border,
    marginHorizontal: spacing.md,
  },
  socialRow: {
    flexDirection: "row",
    gap: 8,
  },
  socialBtn: {
    flex: 1,
    backgroundColor: colors.white,
    borderWidth: 0.5,
    borderColor: colors.border,
    borderRadius: 10,
    paddingVertical: 10,
    alignItems: "center",
  },
  socialBtnText: {
    fontFamily: fonts.sansMedium,
    fontSize: 11,
    color: colors.charcoal,
  },
  policyText: {
    fontFamily: fonts.sans,
    fontSize: 12,
    color: colors.charcoal,
    padding: spacing.md,
    lineHeight: 18,
  },
  logoutBtn: {
    borderWidth: 0.5,
    borderColor: colors.border,
    borderRadius: 30,
    paddingVertical: 14,
    alignItems: "center",
    backgroundColor: colors.white,
  },
  logoutText: {
    fontFamily: fonts.sansMedium,
    fontSize: 13,
    color: colors.stone,
    letterSpacing: 1,
  },
});
