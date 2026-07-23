// app/auth/reactivate.tsx
// ----------------------------------------------------------------------------
// Where a signed-in user lands when their account is 'suspended' or
// 'pending_deletion'. The root navigator routes them here instead of into the
// app, so a "deleted" account can't just be used normally during the grace
// period.
//
// Copy changes based on which state they're in:
//   suspended        -> "paused, reactivate to continue"
//   pending_deletion -> "scheduled for deletion on <date>, reactivate to keep"
//
// Either way, reactivating calls reactivateAccount() (status back to 'active',
// deletion_date cleared), then refreshes UserContext so the navigator
// immediately lets them through.
// ----------------------------------------------------------------------------

import { colors, fonts, spacing } from "@/constants/theme";
import { reactivateAccount } from "@/lib/account";
import { supabase } from "@/lib/supabase";
import { useUser } from "@/lib/UserContext";
import { useState } from "react";
import {
    ActivityIndicator,
    Alert,
    Image,
    StyleSheet,
    Text,
    TouchableOpacity,
    View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

export default function ReactivateScreen() {
  const { status, deletionDate, refreshProfile } = useUser();
  const [loading, setLoading] = useState(false);

  const isPendingDeletion = status === "pending_deletion";

  // Human-readable version of the scheduled deletion date.
  const readableDate = deletionDate
    ? new Date(deletionDate).toLocaleDateString("en-US", {
        month: "long",
        day: "numeric",
        year: "numeric",
      })
    : null;

  // Restore the account, then refresh the context so RootNavigator sees
  // status = 'active' and routes into the app.
  async function handleReactivate() {
    try {
      setLoading(true);
      await reactivateAccount();
      await refreshProfile();
      // No manual navigation needed — once status flips to 'active', the
      // navigator's effect sends them to the tabs (or admin) automatically.
    } catch (e: any) {
      Alert.alert(
        "Error",
        e.message || "Couldn't reactivate your account. Please try again.",
      );
      setLoading(false);
    }
  }

  // Sign out without changing anything — for a pending deletion this means
  // letting the scheduled deletion go ahead.
  async function handleSignOut() {
    await supabase.auth.signOut();
  }

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.inner}>
        <View style={styles.logoWrap}>
          <Image
            source={require("../../assets/images/logo.png")}
            style={styles.logo}
            resizeMode="contain"
          />
        </View>

        <Text style={styles.title}>
          {isPendingDeletion
            ? "Account scheduled for deletion"
            : "Account paused"}
        </Text>

        <Text style={styles.body}>
          {isPendingDeletion
            ? readableDate
              ? `Your account and all your data are scheduled to be permanently deleted on ${readableDate}. ` +
                `You can still change your mind — reactivating now keeps your account, bookings, and reviews.`
              : `Your account is scheduled for permanent deletion. Reactivating now keeps your account, ` +
                `bookings, and reviews.`
            : `Your account is currently paused. Your data is safe — reactivate to pick up where you left off.`}
        </Text>

        <TouchableOpacity
          style={[styles.primaryBtn, loading && styles.btnDisabled]}
          onPress={handleReactivate}
          disabled={loading}
        >
          {loading ? (
            <ActivityIndicator color={colors.gold} />
          ) : (
            <Text style={styles.primaryBtnText}>
              {isPendingDeletion ? "Keep My Account" : "Reactivate Account"}
            </Text>
          )}
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.secondaryBtn}
          onPress={handleSignOut}
          disabled={loading}
        >
          <Text style={styles.secondaryBtnText}>Sign Out</Text>
        </TouchableOpacity>

        {/* For a pending deletion, make the consequence of walking away explicit. */}
        {isPendingDeletion && (
          <Text style={styles.footnote}>
            If you do nothing, your account will be deleted
            {readableDate ? ` on ${readableDate}` : ""} and cannot be recovered.
          </Text>
        )}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.cream },
  inner: {
    flex: 1,
    paddingHorizontal: spacing.lg,
    justifyContent: "center",
  },
  logoWrap: { alignItems: "center", marginBottom: spacing.xl },
  logo: { width: 160, height: 120 },
  title: {
    fontFamily: fonts.serif,
    fontSize: 28,
    color: colors.charcoal,
    textAlign: "center",
    marginBottom: spacing.md,
  },
  body: {
    fontFamily: fonts.sans,
    fontSize: 14,
    color: colors.stone,
    textAlign: "center",
    lineHeight: 22,
    marginBottom: spacing.xl,
  },
  primaryBtn: {
    backgroundColor: colors.charcoal,
    borderRadius: 30,
    paddingVertical: 15,
    alignItems: "center",
    marginBottom: spacing.sm,
  },
  primaryBtnText: {
    fontFamily: fonts.sansMedium,
    fontSize: 13,
    color: colors.gold,
    letterSpacing: 1,
  },
  btnDisabled: { opacity: 0.6 },
  secondaryBtn: {
    paddingVertical: spacing.md,
    alignItems: "center",
  },
  secondaryBtnText: {
    fontFamily: fonts.sans,
    fontSize: 13,
    color: colors.stone,
  },
  footnote: {
    fontFamily: fonts.sans,
    fontSize: 11,
    color: "#C0392B",
    textAlign: "center",
    lineHeight: 16,
    marginTop: spacing.sm,
  },
});
