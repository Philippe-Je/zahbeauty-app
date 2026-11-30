// app/auth/verify.tsx
// Email verification with a 6-digit code. Shown after signup (and after a
// login attempt on an unconfirmed account). The client types the code from
// their email without leaving the app. On success Supabase creates the
// session, and _layout.tsx routes them in like a normal login.

import { colors, fonts, spacing } from "@/constants/theme";
import { supabase } from "@/lib/supabase";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useState } from "react";
import {
    ActivityIndicator,
    Image,
    KeyboardAvoidingView,
    Platform,
    StyleSheet,
    Text,
    TextInput,
    TouchableOpacity,
    View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

// Must match "Email OTP Length" in Supabase (Auth → Providers → Email).
const CODE_LENGTH = 6;
// Seconds before "Resend code" can be tapped again.
const RESEND_COOLDOWN = 60;

export default function VerifyScreen() {
  const router = useRouter();
  const { email } = useLocalSearchParams<{ email: string }>();

  const [code, setCode] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const [info, setInfo] = useState<string | undefined>();
  const [cooldown, setCooldown] = useState(RESEND_COOLDOWN);

  // Count down the resend cooldown once per second.
  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  // Check the code with Supabase. Success sets the session; _layout.tsx then
  // handles navigation based on role, same as a normal login.
  async function handleVerify(value: string = code) {
    if (value.length !== CODE_LENGTH || !email) return;
    setLoading(true);
    setError(undefined);
    const { error: verifyError } = await supabase.auth.verifyOtp({
      email,
      token: value,
      type: "email",
    });
    setLoading(false);
    if (verifyError) {
      setError("That code is incorrect or has expired. Try again.");
      setCode("");
    }
  }

  // Send a fresh code to the same email.
  async function handleResend() {
    if (cooldown > 0 || !email) return;
    setError(undefined);
    const { error: resendError } = await supabase.auth.resend({
      type: "signup",
      email,
    });
    if (resendError) {
      setError(resendError.message);
      return;
    }
    setInfo("A new code is on its way.");
    setCooldown(RESEND_COOLDOWN);
  }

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

        <Text style={styles.title}>Check your email</Text>
        <Text style={styles.subtitle}>
          We sent a {CODE_LENGTH}-digit code to{"\n"}
          <Text style={styles.email}>{email}</Text>
        </Text>

        {/* Single input; iOS offers the code from Mail above the keyboard
            thanks to textContentType="oneTimeCode". Auto-submits when full. */}
        <TextInput
          style={[styles.codeInput, error && styles.inputError]}
          value={code}
          onChangeText={(t) => {
            const digits = t.replace(/\D/g, "").slice(0, CODE_LENGTH);
            setCode(digits);
            if (error) setError(undefined);
            if (digits.length === CODE_LENGTH) handleVerify(digits);
          }}
          keyboardType="number-pad"
          textContentType="oneTimeCode"
          autoComplete="one-time-code"
          maxLength={CODE_LENGTH}
          placeholder={"•".repeat(CODE_LENGTH)}
          placeholderTextColor={colors.border}
          autoFocus
        />
        {error && <Text style={styles.errorText}>{error}</Text>}
        {info && !error && <Text style={styles.infoText}>{info}</Text>}

        <TouchableOpacity
          style={[
            styles.btn,
            (loading || code.length !== CODE_LENGTH) && styles.btnDisabled,
          ]}
          onPress={() => handleVerify()}
          disabled={loading || code.length !== CODE_LENGTH}
        >
          {loading ? (
            <ActivityIndicator color={colors.gold} />
          ) : (
            <Text style={styles.btnText}>Verify</Text>
          )}
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.linkBtn}
          onPress={handleResend}
          disabled={cooldown > 0}
        >
          <Text style={styles.linkText}>
            Didn't get it?{" "}
            <Text
              style={[
                styles.linkTextBold,
                cooldown > 0 && { color: colors.stone },
              ]}
            >
              {cooldown > 0 ? `Resend in ${cooldown}s` : "Resend code"}
            </Text>
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.linkBtn}
          onPress={() => router.replace("/auth/signup" as any)}
        >
          <Text style={styles.linkText}>
            Wrong email? <Text style={styles.linkTextBold}>Go back</Text>
          </Text>
        </TouchableOpacity>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.cream },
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
    lineHeight: 20,
  },
  email: { fontFamily: fonts.sansMedium, color: colors.charcoal },
  codeInput: {
    backgroundColor: colors.white,
    borderWidth: 0.5,
    borderColor: colors.border,
    borderRadius: 12,
    paddingVertical: spacing.md,
    fontFamily: fonts.sansMedium,
    fontSize: 28,
    letterSpacing: 12,
    textAlign: "center",
    color: colors.charcoal,
  },
  inputError: { borderColor: "#C0392B", borderWidth: 1 },
  errorText: {
    fontFamily: fonts.sans,
    fontSize: 11,
    color: "#C0392B",
    marginTop: 6,
    textAlign: "center",
  },
  infoText: {
    fontFamily: fonts.sans,
    fontSize: 11,
    color: colors.gold,
    marginTop: 6,
    textAlign: "center",
  },
  btn: {
    backgroundColor: colors.charcoal,
    borderRadius: 30,
    paddingVertical: 14,
    alignItems: "center",
    marginTop: spacing.lg,
  },
  btnDisabled: { opacity: 0.6 },
  btnText: {
    fontFamily: fonts.sansMedium,
    fontSize: 13,
    color: colors.gold,
    letterSpacing: 1,
  },
  linkBtn: { marginTop: spacing.lg, alignItems: "center" },
  linkText: { fontFamily: fonts.sans, fontSize: 13, color: colors.stone },
  linkTextBold: { fontFamily: fonts.sansMedium, color: colors.charcoal },
});
