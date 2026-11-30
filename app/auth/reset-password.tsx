// app/auth/reset-password.tsx
// ----------------------------------------------------------------------------
// Handles the password-reset deep link from the email Supabase sends.
//
// FLOW:
//   1. User taps "Send Reset Link" on the login screen.
//   2. Supabase emails a link that opens this screen via the app's custom
//      scheme (zahbeautyapp://auth/reset-password#access_token=...&refresh_token=...).
//   3. This screen extracts the tokens from that URL and calls setSession() to
//      establish a short-lived "recovery" session.
//   4. User types a new password (strength-validated, with confirm), we call
//      updateUser(), then send them to login.
//
// Two well-known gotchas from the Supabase/Expo community are handled here:
//   - The incoming URL can be null on first mount (the link handling races the
//     render). On a warm start the "url" event can even fire before this screen
//     mounts, so Linking.useURL() misses it. We use useLatestDeepLink() from
//     lib/deepLink.ts, which listens from app start and remembers the latest
//     link, and react to it in an effect.
//   - "Auth session missing" happens when tokens are hand-parsed wrong. We use
//     expo-auth-session's QueryParams parser and pass the tokens to setSession
//     exactly as received.
// ----------------------------------------------------------------------------

import PasswordInput from "@/components/PasswordInput";
import { colors, fonts, spacing } from "@/constants/theme";
// Latest deep link, captured from app start so a link that arrives before this
// screen mounts isn't lost.
import { useLatestDeepLink } from "@/lib/deepLink";
import { supabase } from "@/lib/supabase";
import { validatePassword } from "@/lib/validation";
import * as QueryParams from "expo-auth-session/build/QueryParams";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

export default function ResetPasswordScreen() {
  const router = useRouter();

  // The deep link URL that opened this screen. useLatestDeepLink() returns it
  // on both cold start (app was closed) and warm start (app was backgrounded),
  // even if the link arrived before this screen mounted.
  const url = useLatestDeepLink();

  // Session status: we can't let the user set a password until the recovery
  // session from the link is established.
  const [sessionReady, setSessionReady] = useState(false);
  const [linkError, setLinkError] = useState<string | undefined>();

  // Form state.
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [formError, setFormError] = useState<string | undefined>();
  const [loading, setLoading] = useState(false);

  // Safety net: if we never manage to establish a recovery session within a
  // few seconds (no tokens arrived, a malformed link, or the URL never resolved),
  // stop spinning and show the invalid-link error instead of hanging forever.
  // This runs independently of whether the deep-link URL ever arrives.
  useEffect(() => {
    const timer = setTimeout(() => {
      // Only trip if we haven't already succeeded or errored. We read the
      // latest state via the setter callbacks so this doesn't need them as deps.
      setSessionReady((ready) => {
        if (!ready) {
          setLinkError(
            (existing) =>
              existing ?? "This reset link is invalid or has expired.",
          );
        }
        return ready;
      });
    }, 6000); // 6s is plenty for setSession to complete on a normal connection.

    return () => clearTimeout(timer);
  }, []);

  // When the deep link arrives, pull the tokens out of it and establish the
  // recovery session.
  useEffect(() => {
    if (!url) return;

    // Ignore URLs that aren't a reset link (e.g. the dev-client launch URL),
    // so they can't overwrite a real link with an error.
    const looksLikeResetLink =
      url.includes("access_token") ||
      url.includes("code=") ||
      url.includes("error");
    if (!looksLikeResetLink) return;

    // A new reset link arrived. If this screen is still showing an error from
    // an earlier (used or expired) link, clear it so the new link gets a fair
    // try. Without this, the old error stays on screen even when the new link
    // verifies fine.
    setLinkError(undefined);

    (async () => {
      try {
        // Supabase puts access_token / refresh_token in the URL. Let their
        // parser handle it rather than parsing by hand (avoids the classic
        // "session missing" bug).
        const { params, errorCode } = QueryParams.getQueryParams(url);

        if (errorCode) {
          setLinkError("This reset link is invalid or has expired.");
          return;
        }

        const { access_token, refresh_token, code } = params;

        // PKCE-style link (?code=...): exchange the code for a session instead.
        // Not used by our current setup, but handled so the screen keeps working
        // if Supabase's auth flow setting ever changes.
        if (code && !access_token) {
          const { error } = await supabase.auth.exchangeCodeForSession(code);
          if (error) {
            setLinkError(
              "Couldn't verify the reset link. Please request a new one.",
            );
            return;
          }
          setSessionReady(true);
          return;
        }

        if (!access_token || !refresh_token) {
          setLinkError("This reset link is invalid or has expired.");
          return;
        }

        // Establish the recovery session from the link's tokens.
        const { error } = await supabase.auth.setSession({
          access_token,
          refresh_token,
        });

        if (error) {
          setLinkError(
            "Couldn't verify the reset link. Please request a new one.",
          );
          return;
        }

        // Session is live — allow the password form.
        setSessionReady(true);
      } catch {
        setLinkError("Something went wrong opening the reset link.");
      }
    })();
  }, [url]);

  async function handleUpdatePassword() {
    // Validate the new password strength.
    const strength = validatePassword(newPassword);
    if (!strength.valid) {
      setFormError(strength.error);
      return;
    }

    // Confirm match.
    if (newPassword !== confirmPassword) {
      setFormError("Passwords don't match.");
      return;
    }

    setFormError(undefined);
    setLoading(true);

    // With the recovery session active, updateUser sets the new password.
    const { error } = await supabase.auth.updateUser({ password: newPassword });

    setLoading(false);

    if (error) {
      setFormError(error.message);
      return;
    }

    // Sign out of the recovery session so the user logs in fresh with the new
    // password, then send them to the login screen.
    await supabase.auth.signOut();
    Alert.alert(
      "Password updated",
      "Your password has been changed. Please sign in with your new password.",
      [{ text: "OK", onPress: () => router.replace("/auth/login" as any) }],
    );
  }

  // ---- Render states ----

  // Link failed to verify.
  if (linkError) {
    return (
      <SafeAreaView style={[styles.container, styles.center]}>
        <Text style={styles.title}>Reset link problem</Text>
        <Text style={styles.errorBody}>{linkError}</Text>
        <TouchableOpacity
          style={styles.errorBtn}
          onPress={() => router.replace("/auth/login" as any)}
        >
          <Text style={styles.btnText}>Back to Sign In</Text>
        </TouchableOpacity>
      </SafeAreaView>
    );
  }

  // Waiting for the link/session to be established.
  if (!sessionReady) {
    return (
      <SafeAreaView style={[styles.container, styles.center]}>
        <ActivityIndicator color={colors.gold} />
        <Text style={styles.waitingText}>Verifying your reset link…</Text>
      </SafeAreaView>
    );
  }

  // Session ready — show the new-password form.
  return (
    <SafeAreaView style={styles.container}>
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        style={styles.inner}
      >
        <View style={styles.logoWrap}>
          <Image
            source={require("../../assets/images/logo.png")}
            style={styles.logo}
            resizeMode="contain"
          />
        </View>

        <Text style={styles.title}>Set a new password</Text>
        <Text style={styles.subtitle}>
          Choose a strong password you'll remember
        </Text>

        <View style={styles.form}>
          <PasswordInput
            inputStyle={styles.input}
            hasError={!!formError}
            placeholder="New password"
            value={newPassword}
            onChangeText={(t) => {
              setNewPassword(t);
              if (formError) setFormError(undefined);
            }}
          />
          <PasswordInput
            inputStyle={styles.input}
            hasError={!!formError}
            placeholder="Confirm new password"
            value={confirmPassword}
            onChangeText={(t) => {
              setConfirmPassword(t);
              if (formError) setFormError(undefined);
            }}
          />
          {formError && <Text style={styles.errorText}>{formError}</Text>}
          <Text style={styles.hint}>
            At least 8 characters, with uppercase, lowercase, a number, and a
            special character.
          </Text>
        </View>

        <TouchableOpacity
          style={[styles.btn, loading && styles.btnDisabled]}
          onPress={handleUpdatePassword}
          disabled={loading}
        >
          <Text style={styles.btnText}>
            {loading ? "Updating…" : "Update Password"}
          </Text>
        </TouchableOpacity>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.cream },
  center: {
    justifyContent: "center",
    alignItems: "center",
    padding: spacing.lg,
  },
  inner: { flex: 1, paddingHorizontal: spacing.md, justifyContent: "center" },
  logoWrap: { alignItems: "center", marginBottom: spacing.xl },
  logo: { width: 160, height: 120 },
  title: {
    fontFamily: fonts.serif,
    fontSize: 32,
    color: colors.charcoal,
    textAlign: "center",
  },
  subtitle: {
    fontFamily: fonts.sans,
    fontSize: 13,
    color: colors.stone,
    textAlign: "center",
    marginTop: 6,
    marginBottom: spacing.xl,
  },
  form: { gap: 12, marginBottom: spacing.lg },
  input: {
    backgroundColor: colors.white,
    borderWidth: 0.5,
    borderColor: colors.border,
    borderRadius: 12,
    padding: spacing.md,
    fontFamily: fonts.sans,
    fontSize: 14,
    color: colors.charcoal,
  },
  errorText: {
    fontFamily: fonts.sans,
    fontSize: 11,
    color: "#C0392B",
    marginLeft: 4,
  },
  errorBody: {
    fontFamily: fonts.sans,
    fontSize: 13,
    color: colors.stone,
    textAlign: "center",
    lineHeight: 20,
    marginTop: spacing.sm,
    marginBottom: spacing.lg,
  },
  hint: {
    fontFamily: fonts.sans,
    fontSize: 10,
    color: colors.stone,
    marginLeft: 4,
    lineHeight: 15,
  },
  waitingText: {
    fontFamily: fonts.sans,
    fontSize: 13,
    color: colors.stone,
    marginTop: spacing.md,
  },
  btn: {
    backgroundColor: colors.charcoal,
    borderRadius: 30,
    paddingVertical: 14,
    alignItems: "center",
    marginHorizontal: spacing.md,
  },
  // Standalone button on the error screen — not full-width, so it needs its own
  // horizontal padding to breathe around the text.
  errorBtn: {
    backgroundColor: colors.charcoal,
    borderRadius: 30,
    paddingVertical: 15,
    paddingHorizontal: 40,
    alignItems: "center",
  },
  btnDisabled: { opacity: 0.6 },
  btnText: {
    fontFamily: fonts.sansMedium,
    fontSize: 13,
    color: colors.gold,
    letterSpacing: 1,
  },
});
