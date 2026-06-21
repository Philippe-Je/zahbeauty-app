import { colors, fonts, spacing } from "@/constants/theme";
import { supabase } from "@/lib/supabase";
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

  async function handleLogin() {
    setLoading(true);
    const { error } = await supabase.auth.signInWithPassword({
      email,
      password,
    });
    if (error) Alert.alert("Error", error.message);
    // Navigation handled by _layout.tsx based on role
    setLoading(false);
  }

  async function handleForgotPassword() {
    if (!resetEmail.trim()) {
      Alert.alert(
        "Enter your email",
        "Please enter the email address on your account.",
      );
      return;
    }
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
          <TextInput
            style={styles.input}
            placeholder="Email"
            placeholderTextColor={colors.stone}
            value={email}
            onChangeText={setEmail}
            autoCapitalize="none"
            keyboardType="email-address"
          />
          <TextInput
            style={styles.input}
            placeholder="Password"
            placeholderTextColor={colors.stone}
            value={password}
            onChangeText={setPassword}
            secureTextEntry
          />
        </View>

        {/* Forgot password link */}
        <TouchableOpacity
          style={styles.forgotBtn}
          onPress={() => {
            setShowForgot(true);
            setResetEmail(email);
            setResetSent(false);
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
                  style={styles.modalInput}
                  placeholder="Email address"
                  placeholderTextColor={colors.stone}
                  value={resetEmail}
                  onChangeText={setResetEmail}
                  autoCapitalize="none"
                  keyboardType="email-address"
                />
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
  forgotBtn: {
    alignSelf: "flex-end",
    marginBottom: spacing.lg,
    paddingVertical: 4,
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
