// app/admin/business.tsx
// ----------------------------------------------------------------------------
// Admin-only screen where Freedza edits the studio's public info: name,
// stylist, address/location, phone, email, and Instagram handle. Saving writes
// to the business_settings table (RLS restricts writes to admins) and updates
// the shared BusinessContext so every screen reflects the change immediately.
//
// Styled to match the admin dashboard (dark charcoal + gold), not the light
// client screens.
//
// TikTok and Pinterest columns still exist in the DB, but their fields are
// hidden here since the studio doesn't use them. Their values are preserved on
// save (we only send the fields shown). To re-enable, add them back to FIELDS.
// Because the Profile screen only renders a social button when a handle is
// non-empty, unused handles never appear anywhere in the app.
// ----------------------------------------------------------------------------

import { colors } from "@/constants/theme";
import { useBusiness } from "@/lib/BusinessContext";
import { updateBusinessSettings, type BusinessSettings } from "@/lib/settings";
import { useUser } from "@/lib/UserContext";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import {
    ActivityIndicator,
    Alert,
    KeyboardAvoidingView,
    Platform,
    Pressable,
    ScrollView,
    StyleSheet,
    Text,
    TextInput,
    TouchableOpacity,
    View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

// The fields we render, in order, with labels, hints, and keyboard types.
// TikTok/Pinterest are intentionally omitted (see file header). Adding them
// back here re-enables their edit rows; the DB columns are untouched either way.
type FieldKey = keyof BusinessSettings;

const FIELDS: {
  key: FieldKey;
  label: string;
  hint?: string;
  keyboardType?: "default" | "phone-pad" | "email-address" | "url";
  autoCapitalize?: "none" | "words" | "sentences";
}[] = [
  { key: "name", label: "Business Name", autoCapitalize: "words" },
  { key: "stylist", label: "Stylist Name", autoCapitalize: "words" },
  {
    key: "location",
    label: "Address / Location",
    hint: "Shown on the home screen and profile. e.g. 123 Main St, Babylon, NY",
    autoCapitalize: "words",
  },
  { key: "phone", label: "Phone", keyboardType: "phone-pad" },
  {
    key: "email",
    label: "Email",
    keyboardType: "email-address",
    autoCapitalize: "none",
  },
  {
    key: "instagram",
    label: "Instagram Handle",
    hint: "Just the handle, no @ or URL",
    autoCapitalize: "none",
  },
];

export default function AdminBusinessScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { role, roleLoading } = useUser();
  const { business, setBusiness, refresh } = useBusiness();

  // Local editable copy, seeded from the shared value. We edit this and only
  // push to the context + DB on Save.
  const [form, setForm] = useState<BusinessSettings>(business);
  const [saving, setSaving] = useState(false);

  // Keep the form in sync if the shared value loads/changes while we're here
  // (e.g. the initial DB fetch resolves after this screen mounted).
  useEffect(() => {
    setForm(business);
  }, [business]);

  // Belt-and-suspenders role guard. RLS already blocks non-admin writes, but
  // there's no reason to even render the form for a non-admin.
  if (!roleLoading && role !== "admin") {
    return (
      <View style={[styles.container, { paddingTop: insets.top }]}>
        <View style={styles.blockedWrap}>
          <Text style={styles.blockedText}>
            This screen is only available to the studio admin.
          </Text>
          <TouchableOpacity
            style={styles.blockedBtn}
            onPress={() => router.back()}
          >
            <Text style={styles.blockedBtnText}>Go Back</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  const setField = (key: FieldKey, value: string) =>
    setForm((prev) => ({ ...prev, [key]: value }));

  async function handleSave() {
    // Minimal validation: name and location shouldn't be blank since they're
    // the most visible fields. Everything else can legitimately be empty.
    if (!form.name.trim()) {
      Alert.alert("Missing name", "Business name can't be empty.");
      return;
    }
    if (!form.location.trim()) {
      Alert.alert("Missing address", "Address / location can't be empty.");
      return;
    }

    try {
      setSaving(true);
      // Only send the fields we actually edit here, trimmed. This leaves the
      // untouched columns (tiktok, pinterest) exactly as they are in the DB.
      const updates: Partial<BusinessSettings> = {};
      FIELDS.forEach(({ key }) => {
        updates[key] = form[key].trim();
      });

      const saved = await updateBusinessSettings(updates);
      // Push into the shared context so every screen updates right away...
      setBusiness(saved);
      // ...and re-sync from the DB to be certain we match the server.
      await refresh();

      Alert.alert("Saved", "Your business info has been updated.");
    } catch (e: any) {
      Alert.alert("Error", e.message || "Couldn't save. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        {/* Header — matches the dashboard's charcoal + gold look */}
        <View style={styles.header}>
          <Pressable onPress={() => router.back()} hitSlop={12}>
            <Text style={styles.headerBack}>‹ Back</Text>
          </Pressable>
          <View style={{ alignItems: "center" }}>
            <Text style={styles.headerTitle}>Edit Shop Info</Text>
            <Text style={styles.headerSub}>Manage your details</Text>
          </View>
          {/* Spacer to keep the title centered against the back button. */}
          <View style={{ width: 48 }} />
        </View>

        <ScrollView
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          <Text style={styles.intro}>
            Changes here update everywhere the info appears in the app the home
            screen, your profile, and contact links as soon as you save.
          </Text>

          {/* Hours aren't edited here — they come from the availability screen
              so the displayed hours always match real booking availability. */}
          <View style={styles.noteCard}>
            <Text style={styles.noteText}>
              Your hours are set on the Availability screen and update
              automatically wherever hours are shown. There's nothing to enter
              here for hours.
            </Text>
          </View>

          <View style={styles.card}>
            {FIELDS.map((field, i) => (
              <View key={field.key}>
                {i > 0 && <View style={styles.divider} />}
                <View style={styles.fieldRow}>
                  <Text style={styles.fieldLabel}>{field.label}</Text>
                  <TextInput
                    style={styles.input}
                    value={form[field.key]}
                    onChangeText={(t) => setField(field.key, t)}
                    keyboardType={field.keyboardType ?? "default"}
                    autoCapitalize={field.autoCapitalize ?? "sentences"}
                    autoCorrect={false}
                    placeholder={field.label}
                    placeholderTextColor={colors.stone}
                  />
                  {field.hint ? (
                    <Text style={styles.fieldHint}>{field.hint}</Text>
                  ) : null}
                </View>
              </View>
            ))}
          </View>

          <TouchableOpacity
            style={[styles.saveBtn, saving && { opacity: 0.6 }]}
            onPress={handleSave}
            disabled={saving}
          >
            {saving ? (
              <ActivityIndicator color="#1C1C1C" />
            ) : (
              <Text style={styles.saveBtnText}>SAVE CHANGES</Text>
            )}
          </TouchableOpacity>

          <View style={{ height: 40 }} />
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#1C1C1C" },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 24,
    paddingTop: 16,
    paddingBottom: 16,
    borderBottomWidth: 0.5,
    borderBottomColor: "#333",
  },
  headerBack: {
    fontFamily: "DMSans_500Medium",
    fontSize: 15,
    color: colors.gold,
    width: 48,
  },
  headerTitle: {
    fontFamily: "CormorantGaramond_300Light",
    fontSize: 22,
    color: colors.gold,
    letterSpacing: 1,
  },
  headerSub: {
    fontSize: 11,
    color: colors.stone,
    letterSpacing: 1.5,
    marginTop: 2,
  },
  scrollContent: { padding: 24 },
  intro: {
    fontFamily: "DMSans_400Regular",
    fontSize: 12,
    color: colors.stone,
    lineHeight: 18,
    marginBottom: 16,
  },
  card: {
    backgroundColor: "#242424",
    borderRadius: 12,
    borderWidth: 0.5,
    borderColor: "#333",
    overflow: "hidden",
  },
  noteCard: {
    backgroundColor: colors.gold + "14",
    borderWidth: 0.5,
    borderColor: colors.gold + "44",
    borderRadius: 12,
    padding: 16,
    marginBottom: 16,
  },
  noteText: {
    fontFamily: "DMSans_400Regular",
    fontSize: 12,
    color: "#FAF7F2",
    lineHeight: 18,
  },
  fieldRow: { padding: 16 },
  fieldLabel: {
    fontFamily: "DMSans_500Medium",
    fontSize: 10,
    color: colors.stone,
    letterSpacing: 1.5,
    textTransform: "uppercase",
    marginBottom: 8,
  },
  input: {
    fontFamily: "DMSans_500Medium",
    fontSize: 15,
    color: "#FAF7F2",
    paddingVertical: 4,
  },
  fieldHint: {
    fontFamily: "DMSans_400Regular",
    fontSize: 11,
    color: colors.stone,
    marginTop: 6,
    lineHeight: 15,
  },
  divider: {
    height: 0.5,
    backgroundColor: "#333",
    marginHorizontal: 16,
  },
  saveBtn: {
    backgroundColor: colors.gold,
    borderRadius: 30,
    paddingVertical: 15,
    alignItems: "center",
    marginTop: 24,
  },
  saveBtnText: {
    fontFamily: "DMSans_500Medium",
    fontSize: 12,
    color: "#1C1C1C",
    letterSpacing: 2,
  },
  blockedWrap: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    padding: 24,
  },
  blockedText: {
    fontFamily: "DMSans_400Regular",
    fontSize: 14,
    color: "#FAF7F2",
    textAlign: "center",
    marginBottom: 24,
  },
  blockedBtn: {
    backgroundColor: colors.gold,
    borderRadius: 30,
    paddingVertical: 12,
    paddingHorizontal: 32,
  },
  blockedBtnText: {
    fontFamily: "DMSans_500Medium",
    fontSize: 12,
    color: "#1C1C1C",
    letterSpacing: 1,
  },
});
