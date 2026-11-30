// app/auth/login.tsx
// Inline email validation on login + in the reset modal. Password uses the
// PasswordInput component (show/hide eye). We do NOT strength-check the login
// password — existing accounts may predate the strength rule; login only needs
// the email well-formed and both fields present.

import PasswordInput from "@/components/PasswordInput";
import { colors, fonts, spacing } from "@/constants/theme";
import { supabase } from "@/lib/supabase";
import { validateEmail } from "@/lib/validation";
import { useRouter } from "expo-router";
import { useState } from "react";
import {
  Alert,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

export default function LoginScreen() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [showForgot, setShowForgot] = useState(false);
  const [resetEmail, setResetEmail] = useState("");
  const [resetLoading, setResetLoading] = useState(false);
  const [resetSent, setResetSent] = useState(false);

  // Inline errors for the login form and the reset-email field.
  const [emailError, setEmailError] = useState<string | undefined>();
  const [passwordError, setPasswordError] = useState<string | undefined>();
  const [resetEmailError, setResetEmailError] = useState<string | undefined>();

  async function handleLogin() {
    // Validate email format; require a password (but don't strength-check it).
    const emailResult = validateEmail(email);
    const nextEmailError = emailResult.valid ? undefined : emailResult.error;
    const nextPasswordError = password ? undefined : "Password is required.";

    setEmailError(nextEmailError);
    setPasswordError(nextPasswordError);

    if (nextEmailError || nextPasswordError) return;

    setLoading(true);
    const { error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    // Account exists but the email was never confirmed: send a fresh code and
    // take them to the verify screen instead of showing a raw error.
    if (error?.message?.toLowerCase().includes("email not confirmed")) {
      await supabase.auth.resend({ type: "signup", email: email.trim() });
      setLoading(false);
      router.push({
        pathname: "/auth/verify",
        params: { email: email.trim() },
      } as any);
      return;
    }
    if (error) Alert.alert("Error", error.message);
    // Navigation handled by _layout.tsx based on role
    setLoading(false);
  }

  async function handleForgotPassword() {
    // Validate the reset email before sending.
    const result = validateEmail(resetEmail);
    if (!result.valid) {
      setResetEmailError(result.error);
      return;
    }
    setResetEmailError(undefined);

    setResetLoading(true);
    const { error } = await supabase.auth.resetPasswordForEmail(
      resetEmail.trim(),
      {
        redirectTo: "zahbeautyapp://auth/reset-password",
      },
    );
    setResetLoading(false);
    if (error) {
      Alert.alert("Error", error.message);
    } else {
      setResetSent(true);
    }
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

        <Text style={styles.title}>Welcome back</Text>
        <Text style={styles.subtitle}>Sign in to manage your appointments</Text>

        <View style={styles.form}>
          {/* Email */}
          <View>
            <TextInput
              style={[styles.input, emailError && styles.inputError]}
              placeholder="Email"
              placeholderTextColor={colors.stone}
              value={email}
              onChangeText={(t) => {
                setEmail(t);
                if (emailError) setEmailError(undefined);
              }}
              autoCapitalize="none"
              keyboardType="email-address"
            />
            {emailError && <Text style={styles.errorText}>{emailError}</Text>}
          </View>

          {/* Password — PasswordInput with show/hide eye. */}
          <View>
            <PasswordInput
              inputStyle={styles.input}
              hasError={!!passwordError}
              placeholder="Password"
              value={password}
              onChangeText={(t) => {
                setPassword(t);
                if (passwordError) setPasswordError(undefined);
              }}
            />
            {passwordError && (
              <Text style={styles.errorText}>{passwordError}</Text>
            )}
          </View>
        </View>

        {/* Forgot password link */}
        <TouchableOpacity
          style={styles.forgotBtn}
          onPress={() => {
            setShowForgot(true);
            setResetEmail(email);
            setResetSent(false);
            setResetEmailError(undefined);
          }}
        >
          <Text style={styles.forgotText}>Forgot password?</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.btn, loading && styles.btnDisabled]}
          onPress={handleLogin}
          disabled={loading}
        >
          <Text style={styles.btnText}>
            {loading ? "Signing in..." : "Sign In"}
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.linkBtn}
          onPress={() => router.push("/auth/signup" as any)}
        >
          <Text style={styles.linkText}>
            Don't have an account?{" "}
            <Text style={styles.linkTextBold}>Sign up</Text>
          </Text>
        </TouchableOpacity>
      </KeyboardAvoidingView>

      {/* Forgot Password Modal */}
      <Modal
        visible={showForgot}
        transparent
        animationType="fade"
        onRequestClose={() => setShowForgot(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalAccent} />

            {resetSent ? (
              <>
                <Text style={styles.modalTitle}>Check your email</Text>
                <Text style={styles.modalBody}>
                  We sent a password reset link to{"\n"}
                  <Text
                    style={{
                      fontFamily: fonts.sansMedium,
                      color: colors.charcoal,
                    }}
                  >
                    {resetEmail}
                  </Text>
                  {"\n\n"}Follow the link in the email to set a new password.
                </Text>
                <TouchableOpacity
                  style={styles.modalBtn}
                  onPress={() => setShowForgot(false)}
                >
                  <Text style={styles.modalBtnText}>Done</Text>
                </TouchableOpacity>
              </>
            ) : (
              <>
                <Text style={styles.modalTitle}>Reset Password</Text>
                <Text style={styles.modalBody}>
                  Enter your email and we'll send you a link to reset your
                  password.
                </Text>
                <TextInput
                  style={[
                    styles.modalInput,
                    resetEmailError && styles.inputError,
                  ]}
                  placeholder="Email address"
                  placeholderTextColor={colors.stone}
                  value={resetEmail}
                  onChangeText={(t) => {
                    setResetEmail(t);
                    if (resetEmailError) setResetEmailError(undefined);
                  }}
                  autoCapitalize="none"
                  keyboardType="email-address"
                />
                {resetEmailError && (
                  <Text style={[styles.errorText, styles.modalErrorText]}>
                    {resetEmailError}
                  </Text>
                )}
                <TouchableOpacity
                  style={[styles.modalBtn, resetLoading && { opacity: 0.6 }]}
                  onPress={handleForgotPassword}
                  disabled={resetLoading}
                >
                  <Text style={styles.modalBtnText}>
                    {resetLoading ? "Sending..." : "Send Reset Link"}
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.modalCancelBtn}
                  onPress={() => setShowForgot(false)}
                >
                  <Text style={styles.modalCancelText}>Cancel</Text>
                </TouchableOpacity>
              </>
            )}
          </View>
        </View>
      </Modal>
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
  },
  form: { gap: 12, marginBottom: spacing.sm },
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
  inputError: {
    borderColor: "#C0392B",
    borderWidth: 1,
  },
  errorText: {
    fontFamily: fonts.sans,
    fontSize: 11,
    color: "#C0392B",
    marginTop: 4,
    marginLeft: 4,
  },
  modalErrorText: {
    marginHorizontal: spacing.md,
    marginTop: -spacing.sm,
    marginBottom: spacing.sm,
  },
  forgotBtn: {
    alignSelf: "flex-end",
    marginBottom: spacing.lg,
    paddingVertical: 4,
    marginTop: spacing.sm,
  },
  forgotText: { fontFamily: fonts.sans, fontSize: 12, color: colors.gold },
  btn: {
    backgroundColor: colors.charcoal,
    borderRadius: 30,
    paddingVertical: 14,
    alignItems: "center",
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
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.5)",
    justifyContent: "center",
    alignItems: "center",
    padding: spacing.lg,
  },
  modalCard: {
    backgroundColor: colors.cream,
    borderRadius: 20,
    width: "100%",
    overflow: "hidden",
  },
  modalAccent: { height: 4, backgroundColor: colors.gold },
  modalTitle: {
    fontFamily: fonts.serif,
    fontSize: 28,
    color: colors.charcoal,
    textAlign: "center",
    paddingTop: spacing.lg,
    paddingHorizontal: spacing.lg,
  },
  modalBody: {
    fontFamily: fonts.sans,
    fontSize: 13,
    color: colors.stone,
    textAlign: "center",
    lineHeight: 20,
    paddingHorizontal: spacing.lg,
    marginTop: spacing.sm,
    marginBottom: spacing.md,
  },
  modalInput: {
    backgroundColor: colors.white,
    borderWidth: 0.5,
    borderColor: colors.border,
    borderRadius: 12,
    padding: spacing.md,
    fontFamily: fonts.sans,
    fontSize: 14,
    color: colors.charcoal,
    marginHorizontal: spacing.md,
    marginBottom: spacing.md,
  },
  modalBtn: {
    backgroundColor: colors.charcoal,
    borderRadius: 30,
    paddingVertical: 14,
    alignItems: "center",
    marginHorizontal: spacing.md,
  },
  modalBtnText: {
    fontFamily: fonts.sansMedium,
    fontSize: 13,
    color: colors.gold,
    letterSpacing: 1,
  },
  modalCancelBtn: { paddingVertical: spacing.md, alignItems: "center" },
  modalCancelText: {
    fontFamily: fonts.sans,
    fontSize: 13,
    color: colors.stone,
  },
});
