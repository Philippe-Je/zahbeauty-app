// components/PasswordInput.tsx
// ----------------------------------------------------------------------------
// A reusable password TextInput with a show/hide (eyeball) toggle. Used on
// signup, login, and the profile password-change modal so the reveal logic
// lives in one place instead of being repeated at every password field.
//
// It's a thin wrapper around TextInput: it forwards the props we actually use
// (value, onChangeText, placeholder, styling) and manages its own "is the text
// visible?" state internally. The eye icon sits inside the field on the right.
// ----------------------------------------------------------------------------

import { colors } from "@/constants/theme";
import FontAwesome from "@expo/vector-icons/FontAwesome";
import { useState } from "react";
import {
    StyleSheet,
    TextInput,
    type TextStyle,
    TouchableOpacity,
    View,
    type ViewStyle,
} from "react-native";

type PasswordInputProps = {
  value: string;
  onChangeText: (text: string) => void;
  placeholder?: string;
  // The caller passes the same input style it uses for other fields, so the
  // password box matches the rest of the form. We layer the toggle on top.
  inputStyle?: TextStyle | TextStyle[];
  // Optional style for the wrapping View (e.g. margins the caller needs).
  containerStyle?: ViewStyle | ViewStyle[];
  // Show a red border when the field has an error (caller decides).
  hasError?: boolean;
  placeholderTextColor?: string;
};

export default function PasswordInput({
  value,
  onChangeText,
  placeholder = "Password",
  inputStyle,
  containerStyle,
  hasError,
  placeholderTextColor = colors.stone,
}: PasswordInputProps) {
  // Local visibility state. Starts hidden (secure), toggles on eye tap.
  const [visible, setVisible] = useState(false);

  return (
    <View style={[styles.wrapper, containerStyle]}>
      <TextInput
        // Flatten the caller's style with our own padding-right so typed text
        // never runs under the eye icon.
        style={[inputStyle, styles.input, hasError && styles.inputError]}
        placeholder={placeholder}
        placeholderTextColor={placeholderTextColor}
        value={value}
        onChangeText={onChangeText}
        // The whole point: secureTextEntry flips with the toggle.
        secureTextEntry={!visible}
        autoCapitalize="none"
        autoCorrect={false}
      />
      <TouchableOpacity
        style={styles.eyeBtn}
        onPress={() => setVisible((v) => !v)}
        // Generous tap target even though the icon is small.
        hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
        // Accessibility: describe what the button does.
        accessibilityLabel={visible ? "Hide password" : "Show password"}
        accessibilityRole="button"
      >
        <FontAwesome
          // "eye" when hidden (tap to show), "eye-slash" when visible.
          name={visible ? "eye-slash" : "eye"}
          size={16}
          color={colors.stone}
        />
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    // Position context for the absolutely-placed eye button.
    position: "relative",
    justifyContent: "center",
  },
  input: {
    // Extra right padding so text doesn't sit under the eye icon.
    paddingRight: 44,
  },
  inputError: {
    borderColor: "#C0392B",
    borderWidth: 1,
  },
  eyeBtn: {
    position: "absolute",
    right: 14,
    // Vertically centered within the field.
    height: "100%",
    justifyContent: "center",
  },
});
