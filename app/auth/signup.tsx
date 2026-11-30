// app/auth/signup.tsx
// Inline validation (name, email, phone, password) + PasswordInput with a
// show/hide eye toggle. Phone is required. Email confirmation is on, so a
// successful signup goes to the 6-digit code screen (auth/verify).

import PasswordInput from "@/components/PasswordInput";
import { colors, fonts, spacing } from "@/constants/theme";
import { supabase } from "@/lib/supabase";
import {
  validateEmail,
  validateName,
  validatePassword,
  validatePhone,
} from "@/lib/validation";
import { useRouter } from "expo-router";
import { useState } from "react";
import {
  Alert,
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

export default function SignupScreen() {
  const router = useRouter();
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);

  // Per-field error messages, shown in red under each field.
  const [errors, setErrors] = useState<{
    fullName?: string;
    email?: string;
    phone?: string;
    password?: string;
  }>({});

  // Validate all fields at once so every problem lights up together.
  function validateForm(): boolean {
    const nameResult = validateName(fullName);
    const emailResult = validateEmail(email);
    const phoneResult = validatePhone(phone);
    const passwordResult = validatePassword(password);

    setErrors({
      fullName: nameResult.valid ? undefined : nameResult.error,
      email: emailResult.valid ? undefined : emailResult.error,
      phone: phoneResult.valid ? undefined : phoneResult.error,
      password: passwordResult.valid ? undefined : passwordResult.error,
    });

    return (
      nameResult.valid &&
      emailResult.valid &&
      phoneResult.valid &&
      passwordResult.valid
    );
  }

  async function handleSignup() {
    // Client-side gate — don't hit the network if anything's invalid.
    if (!validateForm()) return;

    setLoading(true);

    // Send trimmed values so no stray whitespace is stored. Name + phone go in
    // as metadata for the profile-creation trigger.
    const { data, error } = await supabase.auth.signUp({
      email: email.trim(),
      password,
      options: {
        data: {
          full_name: fullName.trim(),
          phone: phone.trim(),
        },
      },
    });

    if (error) {
      // Server errors (e.g. email already registered) aren't field-specific.
      Alert.alert("Error", error.message);
      setLoading(false);
      return;
    }

    setLoading(false);

    // No session means Supabase is waiting for the emailed code. Send the user
    // to the verify screen. (If confirmation were ever turned off, a session
    // comes back and _layout.tsx routes them in as before.)
    if (!data.session) {
      router.replace({
        pathname: "/auth/verify",
        params: { email: email.trim() },
      } as any);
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

        <Text style={styles.title}>Create account</Text>
        <Text style={styles.subtitle}>Book and manage your appointments</Text>

        <View style={styles.form}>
          {/* Full name */}
          <View>
            <TextInput
              style={[styles.input, errors.fullName && styles.inputError]}
              placeholder="Full name"
              placeholderTextColor={colors.stone}
              value={fullName}
              onChangeText={(t) => {
                setFullName(t);
                if (errors.fullName)
                  setErrors((e) => ({ ...e, fullName: undefined }));
              }}
            />
            {errors.fullName && (
              <Text style={styles.errorText}>{errors.fullName}</Text>
            )}
          </View>

          {/* Email */}
          <View>
            <TextInput
              style={[styles.input, errors.email && styles.inputError]}
              placeholder="Email"
              placeholderTextColor={colors.stone}
              value={email}
              onChangeText={(t) => {
                setEmail(t);
                if (errors.email)
                  setErrors((e) => ({ ...e, email: undefined }));
              }}
              autoCapitalize="none"
              keyboardType="email-address"
            />
            {errors.email && (
              <Text style={styles.errorText}>{errors.email}</Text>
            )}
          </View>

          {/* Phone */}
          <View>
            <TextInput
              style={[styles.input, errors.phone && styles.inputError]}
              placeholder="Phone number"
              placeholderTextColor={colors.stone}
              value={phone}
              onChangeText={(t) => {
                setPhone(t);
                if (errors.phone)
                  setErrors((e) => ({ ...e, phone: undefined }));
              }}
              keyboardType="phone-pad"
            />
            {errors.phone && (
              <Text style={styles.errorText}>{errors.phone}</Text>
            )}
          </View>

          {/* Password — reusable PasswordInput with show/hide eye. The
              component owns secureTextEntry, the error border, and the
              right-padding for the icon; we just pass value/handler/error. */}
          <View>
            <PasswordInput
              inputStyle={styles.input}
              hasError={!!errors.password}
              placeholder="Password"
              value={password}
              onChangeText={(t) => {
                setPassword(t);
                if (errors.password)
                  setErrors((e) => ({ ...e, password: undefined }));
              }}
            />
            {errors.password && (
              <Text style={styles.errorText}>{errors.password}</Text>
            )}
          </View>
        </View>

        <TouchableOpacity
          style={[styles.btn, loading && styles.btnDisabled]}
          onPress={handleSignup}
          disabled={loading}
        >
          <Text style={styles.btnText}>
            {loading ? "Creating account..." : "Create Account"}
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.linkBtn}
          onPress={() => router.push("/auth/login" as any)}
        >
          <Text style={styles.linkText}>
            Already have an account?{" "}
            <Text style={styles.linkTextBold}>Sign in</Text>
          </Text>
        </TouchableOpacity>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.cream,
  },
  inner: {
    flex: 1,
    paddingHorizontal: spacing.md,
    justifyContent: "center",
  },
  logoWrap: {
    alignItems: "center",
    marginBottom: spacing.xl,
  },
  logo: {
    width: 160,
    height: 120,
  },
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
  form: {
    gap: 12,
    marginBottom: spacing.lg,
  },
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
  btn: {
    backgroundColor: colors.charcoal,
    borderRadius: 30,
    paddingVertical: 14,
    alignItems: "center",
  },
  btnDisabled: {
    opacity: 0.6,
  },
  btnText: {
    fontFamily: fonts.sansMedium,
    fontSize: 13,
    color: colors.gold,
    letterSpacing: 1,
  },
  linkBtn: {
    marginTop: spacing.lg,
    alignItems: "center",
  },
  linkText: {
    fontFamily: fonts.sans,
    fontSize: 13,
    color: colors.stone,
  },
  linkTextBold: {
    fontFamily: fonts.sansMedium,
    color: colors.charcoal,
  },
});
