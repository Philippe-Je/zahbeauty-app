import PasswordInput from "@/components/PasswordInput";
import { POLICIES } from "@/constants/policies";
import { colors, fonts, spacing } from "@/constants/theme";
// Account management: suspend, request deletion, reactivate, export data.
import {
  DELETION_GRACE_DAYS,
  exportUserData,
  formatExportAsHtml,
  getAccountState,
  reactivateAccount,
  requestAccountDeletion,
  suspendAccount,
  type AccountState,
} from "@/lib/account";
// Weekly hours summary, derived from the same availability data that drives
// the home screen — so the Profile "Hours" row always matches real booking
// availability instead of a hardcoded label.
import { getRecurringSchedule, summarizeSchedule } from "@/lib/availability";
// Editable studio info (stylist, contact, socials), shared app-wide.
import { useBusiness } from "@/lib/BusinessContext";
// Cancellation email (non-blocking send).
import { sendCancellationEmail } from "@/lib/email";
//Refund helpers for the 24-hour client-cancel policy.
import { isWithinRefundWindow, refundDeposit } from "@/lib/stripe";
import { supabase } from "@/lib/supabase";
// Role is read from context so we can hide destructive account actions from
// the admin (Freedza) — she shouldn't be able to self-delete the business's
// only admin account.
import { useUser } from "@/lib/UserContext";
// Password strength validator for the secure change-password flow.
import { validatePassword } from "@/lib/validation";
// File writing + native share sheet for the data export.
// NOTE: expo-file-system was rewritten in SDK 54 — it now uses a class-based
// API (File / Paths) instead of the old cacheDirectory + writeAsStringAsync
// functions, which moved to "expo-file-system/legacy".
import { File, Paths } from "expo-file-system";
// Renders the branded export HTML into a PDF on the device. Native module:
// needs a full rebuild (npx expo run:ios) after installing.
import * as Print from "expo-print";
import { useFocusEffect } from "expo-router";
import * as Sharing from "expo-sharing";
import { useCallback, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  Linking,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

type Booking = {
  id: string;
  service_name: string;
  appointment_date: string;
  appointment_time: string;
  status: string;
  total_price: number;
  has_review?: boolean;
  deposit_paid?: boolean;
  stripe_payment_intent_id?: string | null;
  // True once the deposit has been refunded through Stripe. Read by the admin
  // Revenue tab so refunded deposits aren't counted as collected.
  deposit_refunded?: boolean;
};

type Profile = {
  full_name: string;
  phone: string;
};

type Review = {
  rating: number;
  comment: string;
  improvement: string;
  created_at: string;
  service_name: string;
  profiles: { full_name: string };
};

const IMPROVEMENT_OPTIONS = [
  "Wait time was too long",
  "Service didn't meet expectations",
  "Communication could be better",
  "Pricing felt unclear",
  "Atmosphere/comfort",
  "Other",
];

export default function ProfileScreen() {
  // Role from context — used to hide the destructive Account Settings actions
  // from admins.
  const { role } = useUser();
  const isAdmin = role === "admin";

  // Shared, admin-editable business info. Falls back to the baked-in constant
  // until the DB row loads, so contact info is never blank.
  const { business } = useBusiness();

  const [bookings, setBookings] = useState<Booking[]>([]);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [avgRating, setAvgRating] = useState<number | null>(null);
  const [showPasswordModal, setShowPasswordModal] = useState(false);
  const [passwordLoading, setPasswordLoading] = useState(false);
  // Secure change-password flow: three separate fields + one inline error.
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordError, setPasswordError] = useState<string | undefined>();
  const [activeTab, setActiveTab] = useState<"upcoming" | "past">("upcoming");
  const [showReviewModal, setShowReviewModal] = useState(false);
  const [reviewBooking, setReviewBooking] = useState<Booking | null>(null);
  const [rating, setRating] = useState(0);
  const [reviewComment, setReviewComment] = useState("");
  const [selectedImprovements, setSelectedImprovements] = useState<string[]>(
    [],
  );
  const [reviewLoading, setReviewLoading] = useState(false);
  const [showCancelModal, setShowCancelModal] = useState(false);
  const [cancelBooking, setCancelBooking] = useState<Booking | null>(null);
  const [reviewFilter, setReviewFilter] = useState<
    "all" | "positive" | "critical"
  >("all");

  // ---- Account management state ----
  // Current account status (active / suspended / pending_deletion) so the UI can
  // show a banner and swap the buttons when deletion is already pending.
  const [accountState, setAccountState] = useState<AccountState | null>(null);
  // Which confirmation modal is open: 'suspend' or 'delete'. Null = closed.
  const [accountModal, setAccountModal] = useState<"suspend" | "delete" | null>(
    null,
  );
  const [accountLoading, setAccountLoading] = useState(false);
  const [exportLoading, setExportLoading] = useState(false);

  // Human-readable weekly hours (e.g. "Wed–Sat · 9:00 AM – 10:00 PM"), derived
  // from the recurring availability schedule. Starts as a dash until loaded.
  const [hoursSummary, setHoursSummary] = useState<string>("—");

  // Re-run all the data loads every time the Profile tab regains focus, so a // booking the client just made on the Book tab shows up in Upcoming right // away (it previously only loaded once on mount, so new bookings were // missing until a full app reload).
  useFocusEffect(
    useCallback(() => {
      fetchProfile();
      fetchBookings();
      fetchReviews();
      fetchAccountState();
      fetchHours();
    }, []),
  );

  // Load the recurring weekly schedule and collapse it into a readable summary.
  async function fetchHours() {
    try {
      const schedule = await getRecurringSchedule();
      setHoursSummary(summarizeSchedule(schedule));
    } catch (e) {
      console.error("Error loading hours summary:", e);
    }
  }

  async function fetchProfile() {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return;
    const { data } = await supabase
      .from("profiles")
      .select("full_name, phone, role")
      .eq("id", user.id)
      .single();
    if (data) setProfile(data);
  }

  // Load the account status so we know whether to show the normal actions or a
  // "deletion scheduled" banner with a cancel option.
  async function fetchAccountState() {
    try {
      const state = await getAccountState();
      setAccountState(state);
    } catch (e) {
      console.error("Error loading account state:", e);
    }
  }

  async function fetchBookings() {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return;

    // Fetch bookings
    const { data: bookingsData } = await supabase
      .from("bookings")
      .select("*")
      .eq("client_id", user.id)
      .order("appointment_date", { ascending: true });

    if (!bookingsData) return;

    // Fetch which bookings already have reviews
    const { data: reviewsData } = await supabase
      .from("reviews")
      .select("booking_id")
      .eq("client_id", user.id);

    const reviewedBookingIds = new Set(
      (reviewsData ?? []).map((r) => r.booking_id),
    );

    // Mark each booking with has_review
    setBookings(
      bookingsData.map((b) => ({
        ...b,
        has_review: reviewedBookingIds.has(b.id),
      })),
    );
  }

  async function fetchReviews() {
    const { data } = await supabase
      .from("reviews")
      .select(
        "rating, comment, improvement, created_at, service_name, client_id",
      )
      .order("created_at", { ascending: false });

    if (data && data.length > 0) {
      // Fetch profile names separately to avoid join RLS issues
      const clientIds = [...new Set(data.map((r) => r.client_id))];
      const { data: profileData } = await supabase
        .from("profiles")
        .select("id, full_name")
        .in("id", clientIds);

      const profileMap = Object.fromEntries(
        (profileData ?? []).map((p) => [p.id, p.full_name]),
      );

      const enriched = data.map((r) => ({
        ...r,
        profiles: { full_name: profileMap[r.client_id] ?? "Client" },
      }));

      setReviews(enriched as any);
      const avg = data.reduce((sum, r) => sum + r.rating, 0) / data.length;
      setAvgRating(Math.round(avg * 10) / 10);
    }
  }

  // Client-initiated cancel: update the status, optimistically update the UI,
  // then send the client-flavored cancellation email. The email is
  // fire-and-forget — a mail failure must never affect the cancellation. The
  // client's email comes from their own auth session; the name from profile.
  // Client-initiated cancel: update status, optimistic UI, then refund the
  // deposit ONLY if the appointment is 24h+ away (policy). Inside 24h the
  // deposit is forfeited (Freedza can still refund manually in Stripe).
  // Finally email the client with the refunded flag. All best-effort.
  async function confirmCancel() {
    if (!cancelBooking) return;

    const { error } = await supabase
      .from("bookings")
      .update({ status: "cancelled" })
      .eq("id", cancelBooking.id);

    if (!error) {
      setBookings((prev) =>
        prev.map((b) =>
          b.id === cancelBooking.id ? { ...b, status: "cancelled" } : b,
        ),
      );

      // Refund only if within the 24h window.
      let refunded = false;
      const eligible = isWithinRefundWindow(
        cancelBooking.appointment_date,
        cancelBooking.appointment_time,
      );
      if (
        eligible &&
        cancelBooking.deposit_paid &&
        cancelBooking.stripe_payment_intent_id
      ) {
        refunded = await refundDeposit(cancelBooking.stripe_payment_intent_id);
      }

      // Record the refund so the admin Revenue tab stops counting this
      // deposit as collected. Forfeited deposits (inside 24h) stay false.
      if (refunded) {
        await supabase
          .from("bookings")
          .update({ deposit_refunded: true })
          .eq("id", cancelBooking.id);
      }

      try {
        const {
          data: { user },
        } = await supabase.auth.getUser();
        if (user?.email) {
          await sendCancellationEmail(
            user.email,
            {
              clientName: profile?.full_name || "there",
              serviceName: cancelBooking.service_name,
              appointmentDate: cancelBooking.appointment_date,
              appointmentTime: cancelBooking.appointment_time,
              totalPrice: cancelBooking.total_price,
            },
            false, // byAdmin
            refunded, // whether the deposit was refunded
          );
        }
      } catch (e) {
        console.error("Cancellation email failed (non-blocking):", e);
      }
    }

    // Re-pull bookings from the DB so the cancelled one reflects its true
    // status (the optimistic update can get overwritten by a focus refetch).
    await fetchBookings();

    setShowCancelModal(false);
    setCancelBooking(null);
  }

  // ---- Account actions ----

  // Suspend: flags the account, then signs out. Logging back in will offer
  // reactivation (handled by the login routing in a later stage).
  async function handleSuspendAccount() {
    try {
      setAccountLoading(true);
      await suspendAccount();
      setAccountModal(null);
      Alert.alert(
        "Account suspended",
        "Your account is paused. Sign in any time to reactivate it.",
        [
          {
            text: "OK",
            onPress: async () => {
              await supabase.auth.signOut();
            },
          },
        ],
      );
    } catch (e: any) {
      Alert.alert("Error", e.message || "Couldn't suspend your account.");
    } finally {
      setAccountLoading(false);
    }
  }

  // Delete: starts the 30-day grace period, then signs out. Nothing is actually
  // removed yet — the user can cancel by signing in before the deletion date.
  async function handleDeleteAccount() {
    try {
      setAccountLoading(true);
      const deletionDate = await requestAccountDeletion();
      setAccountModal(null);
      const readable = new Date(deletionDate).toLocaleDateString("en-US", {
        month: "long",
        day: "numeric",
        year: "numeric",
      });
      Alert.alert(
        "Deletion scheduled",
        `Your account and data will be permanently deleted on ${readable}. ` +
          `You can cancel any time before then by signing in.`,
        [
          {
            text: "OK",
            onPress: async () => {
              await supabase.auth.signOut();
            },
          },
        ],
      );
    } catch (e: any) {
      Alert.alert("Error", e.message || "Couldn't schedule deletion.");
    } finally {
      setAccountLoading(false);
    }
  }

  // Cancel a pending deletion (or un-suspend) from inside the app.
  async function handleCancelDeletion() {
    try {
      setAccountLoading(true);
      await reactivateAccount();
      await fetchAccountState();
      Alert.alert("Deletion cancelled", "Your account is active again.");
    } catch (e: any) {
      Alert.alert("Error", e.message || "Couldn't cancel deletion.");
    } finally {
      setAccountLoading(false);
    }
  }

  // Export: assemble the user's data, render it as a branded PDF, and open the
  // native share sheet so they can save it to Files, AirDrop it, email it,
  // etc. This satisfies the GDPR/CCPA right to data portability.
  async function handleDownloadData() {
    try {
      setExportLoading(true);

      // Check the device can actually present a share sheet before doing work.
      const canShare = await Sharing.isAvailableAsync();
      if (!canShare) {
        Alert.alert("Not available", "Sharing isn't available on this device.");
        return;
      }

      const data = await exportUserData();
      // Format as a branded, readable document rather than raw JSON — most
      // clients aren't technical and a wall of braces tells them nothing.
      const html = formatExportAsHtml(data);

      // Render the HTML to a PDF. expo-print writes it to a temp file with a
      // random name and returns its uri.
      const { uri } = await Print.printToFileAsync({ html });

      // Copy it into the app's cache directory with a dated filename, so the
      // share sheet shows "ZahBeauty-My-Data-2026-11-02.pdf" instead of a
      // random id. SDK 54 API: construct a File from a base directory
      // (Paths.cache) plus a name.
      const stamp = new Date().toISOString().split("T")[0];
      const file = new File(Paths.cache, `ZahBeauty-My-Data-${stamp}.pdf`);

      // If a previous export from today is still in the cache, remove it first
      // so the copy doesn't fail on an existing file.
      if (file.exists) {
        file.delete();
      }
      const printed = new File(uri);
      printed.copy(file);
      // Clean up the randomly named temp file; the dated copy is what we share.
      try {
        printed.delete();
      } catch {}

      // Hand it to the OS share sheet.
      await Sharing.shareAsync(file.uri, {
        mimeType: "application/pdf",
        dialogTitle: "Export your ZahBeauty data",
        UTI: "com.adobe.pdf",
      });
    } catch (e: any) {
      console.error("Data export failed:", e);
      Alert.alert("Error", e.message || "Couldn't export your data.");
    } finally {
      setExportLoading(false);
    }
  }

  // Reset every field + error in the password modal. Called on cancel and after
  // a successful change so the modal never reopens with stale input.
  function resetPasswordModal() {
    setShowPasswordModal(false);
    setCurrentPassword("");
    setNewPassword("");
    setConfirmPassword("");
    setPasswordError(undefined);
  }

  async function handleChangePassword() {
    // 1. All three fields required.
    if (!currentPassword || !newPassword || !confirmPassword) {
      setPasswordError("Please fill in all password fields.");
      return;
    }

    // 2. New password must meet the strength rule.
    const strength = validatePassword(newPassword);
    if (!strength.valid) {
      setPasswordError(strength.error);
      return;
    }

    // 3. New and confirm must match.
    if (newPassword !== confirmPassword) {
      setPasswordError("New passwords don't match.");
      return;
    }

    // 4. Don't allow reusing the current password.
    if (newPassword === currentPassword) {
      setPasswordError("New password must be different from the current one.");
      return;
    }

    setPasswordError(undefined);
    setPasswordLoading(true);

    // 5. Re-authenticate: verify the CURRENT password before allowing a change.
    //    We do this by signing in again with the user's email + current
    //    password. If it fails, the current password was wrong.
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user?.email) {
      setPasswordLoading(false);
      setPasswordError("Couldn't verify your account. Please sign in again.");
      return;
    }

    const { error: reauthError } = await supabase.auth.signInWithPassword({
      email: user.email,
      password: currentPassword,
    });

    if (reauthError) {
      setPasswordLoading(false);
      setPasswordError("Current password is incorrect.");
      return;
    }

    // 6. Current password verified — update to the new password.
    const { error: updateError } = await supabase.auth.updateUser({
      password: newPassword,
    });

    setPasswordLoading(false);

    if (updateError) {
      setPasswordError(updateError.message);
      return;
    }

    // Success — close, clear, and confirm.
    resetPasswordModal();
    Alert.alert("Success", "Your password has been updated.");
  }

  async function handleSubmitReview() {
    if (!reviewBooking || rating === 0) return;
    setReviewLoading(true);
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return;

    const { error } = await supabase.from("reviews").insert({
      client_id: user.id,
      booking_id: reviewBooking.id,
      rating,
      comment: reviewComment,
      improvement: selectedImprovements.join(", "),
      service_name: reviewBooking.service_name,
    });

    if (error) {
      console.error(error.message);
      setReviewLoading(false);
      return;
    }

    setBookings((prev) =>
      prev.map((b) =>
        b.id === reviewBooking.id ? { ...b, has_review: true } : b,
      ),
    );
    await fetchReviews();
    setReviewLoading(false);
    setShowReviewModal(false);
    setRating(0);
    setReviewComment("");
    setSelectedImprovements([]);
    setReviewBooking(null);
  }

  const toggleImprovement = (item: string) => {
    setSelectedImprovements((prev) =>
      prev.includes(item) ? prev.filter((i) => i !== item) : [...prev, item],
    );
  };

  const today = new Date().toISOString().split("T")[0];
  // Completed bookings count as Past even if the date hasn't passed yet, so
  // the client can review right away and can't cancel a finished appointment.
  const upcomingBookings = bookings.filter(
    (b) =>
      b.appointment_date >= today &&
      b.status !== "cancelled" &&
      b.status !== "completed",
  );
  const pastBookings = bookings.filter(
    (b) =>
      b.appointment_date < today ||
      b.status === "cancelled" ||
      b.status === "completed",
  );

  const filteredReviews = reviews.filter((r) => {
    if (reviewFilter === "positive") return r.rating >= 4;
    if (reviewFilter === "critical") return r.rating <= 3;
    return true;
  });

  const formatDate = (dateStr: string) => {
    const date = new Date(dateStr + "T00:00:00");
    return date.toLocaleDateString("en-US", {
      weekday: "short",
      month: "short",
      day: "numeric",
    });
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case "confirmed":
        return colors.gold;
      case "pending":
        return colors.stone;
      case "cancelled":
        return "#C0392B";
      default:
        return colors.stone;
    }
  };

  const renderStars = (count: number) => {
    return (
      <View style={styles.starsInline}>
        {[1, 2, 3, 4, 5].map((s) => (
          <Text
            key={s}
            style={[
              styles.starSmall,
              { color: s <= count ? colors.gold : colors.border },
            ]}
          >
            ★
          </Text>
        ))}
      </View>
    );
  };

  // Is a deletion currently scheduled? Drives the warning banner + cancel button.
  const deletionPending = accountState?.status === "pending_deletion";
  const deletionDateReadable = accountState?.deletion_date
    ? new Date(accountState.deletion_date).toLocaleDateString("en-US", {
        month: "long",
        day: "numeric",
        year: "numeric",
      })
    : null;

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
          <Text style={styles.stylistName}>{business.stylist}</Text>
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
            <Text style={styles.statNum}>
              {avgRating ? `${avgRating}★` : "—"}
            </Text>
            <Text style={styles.statLabel}>
              {reviews.length > 0 ? `${reviews.length} Reviews` : "Rating"}
            </Text>
          </View>
        </View>

        {/* Pending-deletion banner — shown at the top so it's impossible to miss
            if the user has a deletion scheduled. Offers a one-tap cancel. */}
        {deletionPending && (
          <View style={styles.deletionBanner}>
            <Text style={styles.deletionBannerTitle}>Deletion scheduled</Text>
            <Text style={styles.deletionBannerText}>
              Your account and all your data will be permanently deleted
              {deletionDateReadable ? ` on ${deletionDateReadable}` : ""}. You
              can cancel any time before then.
            </Text>
            <TouchableOpacity
              style={styles.deletionBannerBtn}
              onPress={handleCancelDeletion}
              disabled={accountLoading}
            >
              <Text style={styles.deletionBannerBtnText}>
                {accountLoading ? "Cancelling..." : "Cancel Deletion"}
              </Text>
            </TouchableOpacity>
          </View>
        )}

        {/* My Account */}
        <View style={styles.section}>
          <Text style={styles.sectionLabel}>MY ACCOUNT</Text>
          <View style={styles.card}>
            <View style={styles.contactRow}>
              <Text style={styles.contactLabel}>Name</Text>
              <Text style={styles.contactValue}>
                {profile?.full_name ?? "—"}
              </Text>
            </View>
            <View style={styles.divider} />
            <View style={styles.contactRow}>
              <Text style={styles.contactLabel}>Phone</Text>
              <Text style={styles.contactValue}>{profile?.phone ?? "—"}</Text>
            </View>
            <View style={styles.divider} />
            <TouchableOpacity
              style={styles.contactRow}
              onPress={() => setShowPasswordModal(true)}
            >
              <Text style={styles.contactLabel}>Password</Text>
              <Text style={[styles.contactValue, { color: colors.gold }]}>
                Change →
              </Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* My Appointments */}
        <View style={styles.section}>
          <Text style={styles.sectionLabel}>MY APPOINTMENTS</Text>
          <View style={styles.tabRow}>
            <TouchableOpacity
              style={[styles.tab, activeTab === "upcoming" && styles.tabActive]}
              onPress={() => setActiveTab("upcoming")}
            >
              <Text
                style={[
                  styles.tabText,
                  activeTab === "upcoming" && styles.tabTextActive,
                ]}
              >
                Upcoming ({upcomingBookings.length})
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.tab, activeTab === "past" && styles.tabActive]}
              onPress={() => setActiveTab("past")}
            >
              <Text
                style={[
                  styles.tabText,
                  activeTab === "past" && styles.tabTextActive,
                ]}
              >
                Past ({pastBookings.length})
              </Text>
            </TouchableOpacity>
          </View>

          {(activeTab === "upcoming" ? upcomingBookings : pastBookings)
            .length === 0 ? (
            <View style={styles.emptyState}>
              <Text style={styles.emptyText}>
                {activeTab === "upcoming"
                  ? "No upcoming appointments"
                  : "No past appointments"}
              </Text>
            </View>
          ) : (
            (activeTab === "upcoming" ? upcomingBookings : pastBookings).map(
              (booking) => (
                <View key={booking.id} style={styles.bookingCard}>
                  <View style={styles.bookingLeft}>
                    <Text style={styles.bookingService}>
                      {booking.service_name}
                    </Text>
                    <Text style={styles.bookingDate}>
                      {formatDate(booking.appointment_date)} ·{" "}
                      {booking.appointment_time}
                    </Text>
                    <Text
                      style={[
                        styles.bookingStatus,
                        { color: getStatusColor(booking.status) },
                      ]}
                    >
                      {booking.status.charAt(0).toUpperCase() +
                        booking.status.slice(1)}
                    </Text>
                    {activeTab === "upcoming" &&
                      booking.status !== "cancelled" && (
                        <TouchableOpacity
                          style={styles.cancelBtn}
                          onPress={() => {
                            setCancelBooking(booking);
                            setShowCancelModal(true);
                          }}
                        >
                          <Text style={styles.cancelBtnText}>Cancel</Text>
                        </TouchableOpacity>
                      )}
                    {activeTab === "past" &&
                      !booking.has_review &&
                      booking.status !== "cancelled" && (
                        <TouchableOpacity
                          style={styles.reviewBtn}
                          onPress={() => {
                            setReviewBooking(booking);
                            setShowReviewModal(true);
                          }}
                        >
                          <Text style={styles.reviewBtnText}>Leave Review</Text>
                        </TouchableOpacity>
                      )}
                    {activeTab === "past" && booking.has_review && (
                      <Text style={styles.reviewedText}>✓ Reviewed</Text>
                    )}
                  </View>
                  <Text style={styles.bookingPrice}>
                    ${booking.total_price}
                  </Text>
                </View>
              ),
            )
          )}
        </View>

        {/* Bio */}
        <View style={styles.section}>
          <Text style={styles.sectionLabel}>ABOUT</Text>
          <Text style={styles.bio}>
            Natural hair specialist based in Philadelphia, PA. Specializing in
            braids, locs, and silk presses for all textures. Started doing hair
            for friends and family, and over time grew into a confident
            professional dedicated to making every client feel beautiful.
          </Text>
        </View>

        {/* Client Reviews */}
        <View style={styles.section}>
          <View style={styles.reviewHeaderRow}>
            <Text style={styles.sectionLabel}>
              {avgRating
                ? `CLIENT REVIEWS · ${avgRating}★ · ${reviews.length} TOTAL`
                : "CLIENT REVIEWS"}
            </Text>
          </View>

          {/* Review Filter Pills */}
          {reviews.length > 0 && (
            <View style={styles.filterRow}>
              {(["all", "positive", "critical"] as const).map((f) => (
                <TouchableOpacity
                  key={f}
                  style={[
                    styles.filterPill,
                    reviewFilter === f && styles.filterPillActive,
                  ]}
                  onPress={() => setReviewFilter(f)}
                >
                  <Text
                    style={[
                      styles.filterPillText,
                      reviewFilter === f && styles.filterPillTextActive,
                    ]}
                  >
                    {f === "all"
                      ? `All (${reviews.length})`
                      : f === "positive"
                        ? `★ 4-5 (${reviews.filter((r) => r.rating >= 4).length})`
                        : `★ 1-3 (${reviews.filter((r) => r.rating <= 3).length})`}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
          )}

          {filteredReviews.length === 0 ? (
            <View style={styles.emptyState}>
              <Text style={styles.emptyText}>No reviews yet</Text>
            </View>
          ) : (
            filteredReviews.map((review, i) => (
              <View
                key={i}
                style={[
                  styles.reviewCard,
                  review.rating <= 3 && styles.reviewCardCritical,
                ]}
              >
                {/* Review Header */}
                <View style={styles.reviewHeader}>
                  <View>
                    <Text style={styles.reviewName}>
                      {(review.profiles as any)?.full_name ?? "Client"}
                    </Text>
                    <Text style={styles.reviewService}>
                      {review.service_name}
                    </Text>
                  </View>
                  <View style={styles.reviewRatingWrap}>
                    {renderStars(review.rating)}
                    <Text style={styles.reviewRatingNum}>
                      {review.rating}/5
                    </Text>
                  </View>
                </View>

                {/* Comment */}
                {review.comment ? (
                  <Text style={styles.reviewComment}>"{review.comment}"</Text>
                ) : null}

                {/* Improvement tags for low ratings */}
                {review.improvement ? (
                  <View style={styles.improvementTags}>
                    {review.improvement.split(", ").map((tag, j) => (
                      <View key={j} style={styles.improvementTag}>
                        <Text style={styles.improvementTagText}>{tag}</Text>
                      </View>
                    ))}
                  </View>
                ) : null}

                <Text style={styles.reviewDate}>
                  {new Date(review.created_at).toLocaleDateString("en-US", {
                    month: "short",
                    day: "numeric",
                    year: "numeric",
                  })}
                </Text>
              </View>
            ))
          )}
        </View>

        {/* Contact */}
        <View style={styles.section}>
          <Text style={styles.sectionLabel}>CONTACT</Text>
          <View style={styles.card}>
            <TouchableOpacity
              style={styles.contactRow}
              onPress={() => Linking.openURL(`tel:${business.phone}`)}
            >
              <Text style={styles.contactLabel}>Phone</Text>
              <Text style={styles.contactValue}>{business.phone}</Text>
            </TouchableOpacity>
            <View style={styles.divider} />
            <TouchableOpacity
              style={styles.contactRow}
              onPress={() => Linking.openURL(`mailto:${business.email}`)}
            >
              <Text style={styles.contactLabel}>Email</Text>
              <Text style={styles.contactValue}>{business.email}</Text>
            </TouchableOpacity>
            <View style={styles.divider} />
            <View style={styles.contactRow}>
              <Text style={styles.contactLabel}>Location</Text>
              <Text style={styles.contactValue}>{business.location}</Text>
            </View>
            <View style={styles.divider} />
            <View style={styles.contactRow}>
              <Text style={styles.contactLabel}>Hours</Text>
              {/* Derived from availability, so it always matches her real
                  schedule. May be multiple lines if days differ. */}
              <Text style={styles.contactValue}>{hoursSummary}</Text>
            </View>
          </View>
        </View>

        {/* Social — only render a button for handles that are actually set, so
            we don't link to an empty tiktok/pinterest URL. */}
        <View style={styles.section}>
          <Text style={styles.sectionLabel}>FOLLOW ALONG</Text>
          <View style={styles.socialRow}>
            {business.instagram ? (
              <TouchableOpacity
                style={styles.socialBtn}
                onPress={() =>
                  Linking.openURL(`https://instagram.com/${business.instagram}`)
                }
              >
                <Text style={styles.socialBtnText}>Instagram</Text>
              </TouchableOpacity>
            ) : null}
            {business.tiktok ? (
              <TouchableOpacity
                style={styles.socialBtn}
                onPress={() =>
                  Linking.openURL(`https://tiktok.com/@${business.tiktok}`)
                }
              >
                <Text style={styles.socialBtnText}>TikTok</Text>
              </TouchableOpacity>
            ) : null}
            {business.pinterest ? (
              <TouchableOpacity
                style={styles.socialBtn}
                onPress={() =>
                  Linking.openURL(`https://pinterest.com/${business.pinterest}`)
                }
              >
                <Text style={styles.socialBtnText}>Pinterest</Text>
              </TouchableOpacity>
            ) : null}
          </View>
        </View>

        {/* Policies */}
        <View style={styles.section}>
          <Text style={styles.sectionLabel}>POLICIES</Text>
          <View style={styles.card}>
            {POLICIES.map((policy, i) => (
              <View key={i}>
                <Text style={styles.policyText}>{policy}</Text>
                <View style={styles.divider} />
              </View>
            ))}
            {/* Links to the full hosted legal documents. These open in the browser. */}
            <TouchableOpacity
              style={styles.contactRow}
              onPress={() =>
                Linking.openURL(
                  "https://philippe-je.github.io/zahbeauty-legal/terms-of-service",
                )
              }
            >
              <Text style={styles.contactLabel}>Terms of Service</Text>
              <Text style={[styles.contactValue, { color: colors.gold }]}>
                View →
              </Text>
            </TouchableOpacity>
            <View style={styles.divider} />
            <TouchableOpacity
              style={styles.contactRow}
              onPress={() =>
                Linking.openURL(
                  "https://philippe-je.github.io/zahbeauty-legal/privacy-policy",
                )
              }
            >
              <Text style={styles.contactLabel}>Privacy Policy</Text>
              <Text style={[styles.contactValue, { color: colors.gold }]}>
                View →
              </Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* Account Settings — data export, suspend, and delete.
            Placed near the bottom, above Sign Out, since these are
            infrequent/destructive actions.

            HIDDEN FOR ADMINS: Freedza is the business's only admin. If she
            self-deleted or suspended her own account, the studio would lose
            its admin access entirely. Admins who need account changes should
            go through the developer instead. */}
        {!isAdmin && (
          <View style={styles.section}>
            <Text style={styles.sectionLabel}>ACCOUNT SETTINGS</Text>
            <View style={styles.card}>
              {/* Download My Data (GDPR/CCPA data portability) */}
              <TouchableOpacity
                style={styles.contactRow}
                onPress={handleDownloadData}
                disabled={exportLoading}
              >
                <View style={{ flex: 1 }}>
                  <Text style={styles.accountActionLabel}>
                    Download My Data
                  </Text>
                  <Text style={styles.accountActionHint}>
                    Export a copy of your profile, bookings, and reviews
                  </Text>
                </View>
                {exportLoading ? (
                  <ActivityIndicator color={colors.gold} size="small" />
                ) : (
                  <Text style={[styles.contactValue, { color: colors.gold }]}>
                    Export →
                  </Text>
                )}
              </TouchableOpacity>

              <View style={styles.divider} />

              {/* Suspend */}
              <TouchableOpacity
                style={styles.contactRow}
                onPress={() => setAccountModal("suspend")}
                disabled={accountLoading || deletionPending}
              >
                <View style={{ flex: 1 }}>
                  <Text style={styles.accountActionLabel}>Suspend Account</Text>
                  <Text style={styles.accountActionHint}>
                    Temporarily pause your account — reactivate any time
                  </Text>
                </View>
                <Text style={[styles.contactValue, { color: colors.stone }]}>
                  →
                </Text>
              </TouchableOpacity>

              <View style={styles.divider} />

              {/* Delete — destructive, styled red. If a deletion is already
                pending we show the cancel action instead. */}
              {deletionPending ? (
                <TouchableOpacity
                  style={styles.contactRow}
                  onPress={handleCancelDeletion}
                  disabled={accountLoading}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={styles.accountActionLabel}>
                      Cancel Deletion
                    </Text>
                    <Text style={styles.accountActionHint}>
                      Keep your account and stop the scheduled deletion
                    </Text>
                  </View>
                  <Text style={[styles.contactValue, { color: colors.gold }]}>
                    Cancel →
                  </Text>
                </TouchableOpacity>
              ) : (
                <TouchableOpacity
                  style={styles.contactRow}
                  onPress={() => setAccountModal("delete")}
                  disabled={accountLoading}
                >
                  <View style={{ flex: 1 }}>
                    <Text
                      style={[styles.accountActionLabel, { color: "#C0392B" }]}
                    >
                      Delete Account
                    </Text>
                    <Text style={styles.accountActionHint}>
                      Permanently delete your account and all data
                    </Text>
                  </View>
                  <Text style={[styles.contactValue, { color: "#C0392B" }]}>
                    →
                  </Text>
                </TouchableOpacity>
              )}
            </View>
          </View>
        )}

        {/* Sign Out */}
        <View style={styles.section}>
          <TouchableOpacity
            style={styles.logoutBtn}
            onPress={async () => await supabase.auth.signOut()}
          >
            <Text style={styles.logoutText}>Sign Out</Text>
          </TouchableOpacity>
        </View>

        <View style={{ height: spacing.xl }} />
      </ScrollView>

      {/* Account action confirmation modal — one modal handles both suspend
          and delete, with copy that changes based on which was tapped. */}
      <Modal
        visible={accountModal !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setAccountModal(null)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View
              style={[
                styles.modalAccent,
                accountModal === "delete" && { backgroundColor: "#C0392B" },
              ]}
            />
            <Text style={styles.modalTitle}>
              {accountModal === "delete" ? "Delete Account" : "Suspend Account"}
            </Text>

            <Text style={styles.modalNote}>
              {accountModal === "delete"
                ? `Your account will be scheduled for permanent deletion in ${DELETION_GRACE_DAYS} days. ` +
                  `During that time you can sign in and cancel. After that, your profile, ` +
                  `bookings, and reviews are permanently erased and cannot be recovered.`
                : `Your account will be paused and you'll be signed out. Your data is kept — ` +
                  `sign in any time to reactivate. Any upcoming appointments remain booked.`}
            </Text>

            <TouchableOpacity
              style={[
                styles.modalBtn,
                {
                  marginTop: spacing.md,
                  backgroundColor:
                    accountModal === "delete" ? "#C0392B" : colors.charcoal,
                },
                accountLoading && { opacity: 0.6 },
              ]}
              onPress={
                accountModal === "delete"
                  ? handleDeleteAccount
                  : handleSuspendAccount
              }
              disabled={accountLoading}
            >
              <Text
                style={[
                  styles.modalBtnText,
                  accountModal === "delete" && { color: colors.white },
                ]}
              >
                {accountLoading
                  ? "Working..."
                  : accountModal === "delete"
                    ? "Schedule Deletion"
                    : "Suspend Account"}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.modalCancelBtn}
              onPress={() => setAccountModal(null)}
              disabled={accountLoading}
            >
              <Text style={styles.modalCancelText}>Keep My Account</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* Change Password Modal — secure flow: current + new + confirm, with a
          re-auth check on the current password before updating. */}
      <Modal
        visible={showPasswordModal}
        transparent
        animationType="fade"
        onRequestClose={resetPasswordModal}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalAccent} />
            <Text style={styles.modalTitle}>Change Password</Text>
            <Text style={styles.modalSubtitle}>
              Enter your current password, then choose a new one
            </Text>

            {/* Current password */}
            <PasswordInput
              inputStyle={styles.modalInput}
              placeholder="Current password"
              value={currentPassword}
              onChangeText={(t) => {
                setCurrentPassword(t);
                if (passwordError) setPasswordError(undefined);
              }}
            />

            {/* New password */}
            <PasswordInput
              inputStyle={styles.modalInput}
              placeholder="New password"
              value={newPassword}
              onChangeText={(t) => {
                setNewPassword(t);
                if (passwordError) setPasswordError(undefined);
              }}
            />

            {/* Confirm new password */}
            <PasswordInput
              inputStyle={styles.modalInput}
              placeholder="Confirm new password"
              value={confirmPassword}
              onChangeText={(t) => {
                setConfirmPassword(t);
                if (passwordError) setPasswordError(undefined);
              }}
            />

            {/* Inline error */}
            {passwordError && (
              <Text style={styles.passwordErrorText}>{passwordError}</Text>
            )}

            {/* Strength hint */}
            <Text style={styles.passwordHint}>
              At least 8 characters, with uppercase, lowercase, a number, and a
              special character.
            </Text>

            <TouchableOpacity
              style={[styles.modalBtn, passwordLoading && { opacity: 0.6 }]}
              onPress={handleChangePassword}
              disabled={passwordLoading}
            >
              <Text style={styles.modalBtnText}>
                {passwordLoading ? "Updating..." : "Update Password"}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.modalCancelBtn}
              onPress={resetPasswordModal}
            >
              <Text style={styles.modalCancelText}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* Cancel Confirmation Modal */}
      <Modal
        visible={showCancelModal}
        transparent
        animationType="fade"
        onRequestClose={() => setShowCancelModal(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View
              style={[styles.modalAccent, { backgroundColor: "#C0392B" }]}
            />
            <Text style={styles.modalTitle}>Cancel Appointment</Text>
            <Text style={styles.modalSubtitle}>
              {cancelBooking?.service_name}
            </Text>
            <View style={styles.modalSummary}>
              <View style={styles.modalRow}>
                <Text style={styles.modalRowLabel}>Date</Text>
                <Text style={styles.modalRowValue}>
                  {cancelBooking
                    ? formatDate(cancelBooking.appointment_date)
                    : ""}
                </Text>
              </View>
              <View style={styles.modalDivider} />
              <View style={styles.modalRow}>
                <Text style={styles.modalRowLabel}>Time</Text>
                <Text style={styles.modalRowValue}>
                  {cancelBooking?.appointment_time}
                </Text>
              </View>
            </View>
            <Text style={styles.modalNote}>
              Cancellations must be made 24 hours in advance.{"\n"}
              No-shows will forfeit their deposit.
            </Text>
            <TouchableOpacity
              style={[
                styles.modalBtn,
                { backgroundColor: "#C0392B", marginTop: spacing.md },
              ]}
              onPress={confirmCancel}
            >
              <Text style={[styles.modalBtnText, { color: colors.white }]}>
                Cancel Appointment
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.modalCancelBtn}
              onPress={() => {
                setShowCancelModal(false);
                setCancelBooking(null);
              }}
            >
              <Text style={styles.modalCancelText}>Keep Appointment</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* Review Modal */}
      <Modal
        visible={showReviewModal}
        transparent
        animationType="fade"
        onRequestClose={() => setShowReviewModal(false)}
      >
        <View style={styles.modalOverlay}>
          <ScrollView>
            <View style={[styles.modalCard, { marginVertical: 40 }]}>
              <View style={styles.modalAccent} />
              <Text style={styles.modalTitle}>Leave a Review</Text>
              <Text style={styles.modalSubtitle}>
                {reviewBooking?.service_name}
              </Text>

              {/* Star Rating */}
              <View style={styles.starsRow}>
                {[1, 2, 3, 4, 5].map((star) => (
                  <TouchableOpacity key={star} onPress={() => setRating(star)}>
                    <Text
                      style={[
                        styles.star,
                        { color: star <= rating ? colors.gold : colors.border },
                      ]}
                    >
                      ★
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              {/* Rating label */}
              {rating > 0 && (
                <Text style={styles.ratingLabel}>
                  {rating === 5
                    ? "Amazing experience!"
                    : rating === 4
                      ? "Great service!"
                      : rating === 3
                        ? "It was okay"
                        : rating === 2
                          ? "Could be better"
                          : "Not satisfied"}
                </Text>
              )}

              {/* Comment */}
              <TextInput
                style={styles.reviewInput}
                placeholder={
                  rating >= 4
                    ? "Share what you loved about your experience..."
                    : rating > 0
                      ? "Tell us what happened..."
                      : "Share your experience (optional)"
                }
                placeholderTextColor={colors.stone}
                value={reviewComment}
                onChangeText={setReviewComment}
                multiline
                numberOfLines={3}
              />

              {/* Low rating extra options */}
              {rating > 0 && rating <= 3 && (
                <View style={styles.improvementSection}>
                  <Text style={styles.improvementTitle}>
                    What could we improve?
                  </Text>
                  <Text style={styles.improvementSubtitle}>
                    Select all that apply
                  </Text>
                  <View style={styles.improvementGrid}>
                    {IMPROVEMENT_OPTIONS.map((option) => (
                      <TouchableOpacity
                        key={option}
                        style={[
                          styles.improvementOption,
                          selectedImprovements.includes(option) &&
                            styles.improvementOptionActive,
                        ]}
                        onPress={() => toggleImprovement(option)}
                      >
                        <Text
                          style={[
                            styles.improvementOptionText,
                            selectedImprovements.includes(option) &&
                              styles.improvementOptionTextActive,
                          ]}
                        >
                          {option}
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                </View>
              )}

              <TouchableOpacity
                style={[
                  styles.modalBtn,
                  (rating === 0 || reviewLoading) && { opacity: 0.5 },
                ]}
                onPress={handleSubmitReview}
                disabled={rating === 0 || reviewLoading}
              >
                <Text style={styles.modalBtnText}>
                  {reviewLoading ? "Submitting..." : "Submit Review"}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.modalCancelBtn}
                onPress={() => {
                  setShowReviewModal(false);
                  setRating(0);
                  setReviewComment("");
                  setSelectedImprovements([]);
                }}
              >
                <Text style={styles.modalCancelText}>Cancel</Text>
              </TouchableOpacity>
            </View>
          </ScrollView>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.cream },
  hero: {
    backgroundColor: colors.charcoal,
    alignItems: "center",
    paddingVertical: 32,
  },
  logo: { width: 120, height: 90, marginBottom: spacing.sm },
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
  stat: { flex: 1, alignItems: "center", paddingVertical: spacing.md },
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
  section: { paddingHorizontal: spacing.md, paddingTop: spacing.lg },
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
  contactLabel: { fontFamily: fonts.sans, fontSize: 12, color: colors.stone },
  contactValue: {
    fontFamily: fonts.sansMedium,
    fontSize: 12,
    color: colors.charcoal,
    maxWidth: "60%",
    textAlign: "right",
  },
  // ---- Account Settings rows ----
  // Slightly larger/darker than contactLabel since these are actions, and each
  // has a hint line beneath explaining what it does.
  accountActionLabel: {
    fontFamily: fonts.sansMedium,
    fontSize: 13,
    color: colors.charcoal,
  },
  accountActionHint: {
    fontFamily: fonts.sans,
    fontSize: 11,
    color: colors.stone,
    marginTop: 2,
    lineHeight: 15,
  },
  // ---- Pending-deletion banner ----
  deletionBanner: {
    margin: spacing.md,
    marginBottom: 0,
    backgroundColor: "#FFF0F0",
    borderWidth: 1,
    borderColor: "#E8C4C4",
    borderRadius: 12,
    padding: spacing.md,
  },
  deletionBannerTitle: {
    fontFamily: fonts.sansMedium,
    fontSize: 13,
    color: "#C0392B",
    marginBottom: 4,
  },
  deletionBannerText: {
    fontFamily: fonts.sans,
    fontSize: 12,
    color: colors.charcoal,
    lineHeight: 18,
    marginBottom: spacing.sm,
  },
  deletionBannerBtn: {
    backgroundColor: "#C0392B",
    borderRadius: 20,
    paddingVertical: 9,
    alignItems: "center",
  },
  deletionBannerBtnText: {
    fontFamily: fonts.sansMedium,
    fontSize: 12,
    color: colors.white,
    letterSpacing: 0.5,
  },
  divider: {
    height: 0.5,
    backgroundColor: colors.border,
    marginHorizontal: spacing.md,
  },
  socialRow: { flexDirection: "row", gap: 8 },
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
  tabRow: {
    flexDirection: "row",
    backgroundColor: colors.white,
    borderWidth: 0.5,
    borderColor: colors.border,
    borderRadius: 10,
    marginBottom: spacing.sm,
    overflow: "hidden",
  },
  tab: { flex: 1, paddingVertical: 10, alignItems: "center" },
  tabActive: { backgroundColor: colors.charcoal },
  tabText: { fontFamily: fonts.sans, fontSize: 12, color: colors.stone },
  tabTextActive: { color: colors.gold, fontFamily: fonts.sansMedium },
  bookingCard: {
    backgroundColor: colors.white,
    borderWidth: 0.5,
    borderColor: colors.border,
    borderRadius: 12,
    padding: spacing.md,
    marginBottom: spacing.sm,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  bookingLeft: { flex: 1 },
  bookingService: {
    fontFamily: fonts.sansMedium,
    fontSize: 13,
    color: colors.charcoal,
  },
  bookingDate: {
    fontFamily: fonts.sans,
    fontSize: 11,
    color: colors.stone,
    marginTop: 3,
  },
  bookingStatus: {
    fontFamily: fonts.sans,
    fontSize: 10,
    marginTop: 4,
    letterSpacing: 0.5,
  },
  cancelBtn: {
    marginTop: 6,
    borderWidth: 0.5,
    borderColor: "#C0392B",
    borderRadius: 20,
    paddingHorizontal: 12,
    paddingVertical: 5,
    alignSelf: "flex-start",
  },
  cancelBtnText: {
    fontFamily: fonts.sansMedium,
    fontSize: 10,
    color: "#C0392B",
    letterSpacing: 0.5,
  },
  reviewBtn: {
    marginTop: 6,
    backgroundColor: colors.charcoal,
    borderRadius: 20,
    paddingHorizontal: 12,
    paddingVertical: 5,
    alignSelf: "flex-start",
  },
  reviewBtnText: {
    fontFamily: fonts.sansMedium,
    fontSize: 10,
    color: colors.gold,
    letterSpacing: 0.5,
  },
  reviewedText: {
    fontFamily: fonts.sans,
    fontSize: 10,
    color: colors.gold,
    marginTop: 6,
  },
  bookingPrice: {
    fontFamily: fonts.sansMedium,
    fontSize: 14,
    color: colors.gold,
  },
  emptyState: {
    backgroundColor: colors.white,
    borderWidth: 0.5,
    borderColor: colors.border,
    borderRadius: 12,
    padding: spacing.lg,
    alignItems: "center",
  },
  emptyText: { fontFamily: fonts.sans, fontSize: 12, color: colors.stone },
  reviewHeaderRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  filterRow: { flexDirection: "row", gap: 8, marginBottom: spacing.sm },
  filterPill: {
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 20,
    borderWidth: 0.5,
    borderColor: colors.border,
    backgroundColor: colors.white,
  },
  filterPillActive: {
    backgroundColor: colors.charcoal,
    borderColor: colors.charcoal,
  },
  filterPillText: { fontFamily: fonts.sans, fontSize: 10, color: colors.stone },
  filterPillTextActive: { color: colors.gold },
  reviewCard: {
    backgroundColor: colors.white,
    borderWidth: 0.5,
    borderColor: colors.border,
    borderRadius: 12,
    padding: spacing.md,
    marginBottom: spacing.sm,
  },
  reviewCardCritical: { borderColor: "#E8C4C4", backgroundColor: "#FFF8F8" },
  reviewHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    marginBottom: 6,
  },
  reviewName: {
    fontFamily: fonts.sansMedium,
    fontSize: 13,
    color: colors.charcoal,
  },
  reviewService: {
    fontFamily: fonts.sans,
    fontSize: 11,
    color: colors.stone,
    marginTop: 2,
  },
  reviewRatingWrap: { alignItems: "flex-end" },
  starsInline: { flexDirection: "row", gap: 1 },
  starSmall: { fontSize: 12 },
  reviewRatingNum: {
    fontFamily: fonts.sans,
    fontSize: 10,
    color: colors.stone,
    marginTop: 2,
  },
  reviewComment: {
    fontFamily: fonts.sans,
    fontSize: 12,
    color: colors.charcoal,
    lineHeight: 18,
    marginBottom: 6,
    fontStyle: "italic",
  },
  improvementTags: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
    marginBottom: 6,
  },
  improvementTag: {
    backgroundColor: "#FFF0F0",
    borderWidth: 0.5,
    borderColor: "#E8C4C4",
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  improvementTagText: {
    fontFamily: fonts.sans,
    fontSize: 10,
    color: "#C0392B",
  },
  reviewDate: { fontFamily: fonts.sans, fontSize: 10, color: colors.stone },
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
  modalSubtitle: {
    fontFamily: fonts.sans,
    fontSize: 12,
    color: colors.stone,
    textAlign: "center",
    marginTop: 4,
    marginBottom: spacing.sm,
  },
  // Inline error text inside the password modal.
  passwordErrorText: {
    fontFamily: fonts.sans,
    fontSize: 11,
    color: "#C0392B",
    textAlign: "center",
    marginHorizontal: spacing.md,
    marginBottom: spacing.sm,
  },
  // Strength-rule hint under the password fields.
  passwordHint: {
    fontFamily: fonts.sans,
    fontSize: 10,
    color: colors.stone,
    textAlign: "center",
    marginHorizontal: spacing.md,
    marginBottom: spacing.md,
    lineHeight: 15,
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
  modalSummary: {
    backgroundColor: colors.white,
    borderWidth: 0.5,
    borderColor: colors.border,
    borderRadius: 12,
    margin: spacing.md,
    marginTop: spacing.lg,
    overflow: "hidden",
  },
  modalRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    padding: spacing.md,
  },
  modalRowLabel: { fontFamily: fonts.sans, fontSize: 12, color: colors.stone },
  modalRowValue: {
    fontFamily: fonts.sansMedium,
    fontSize: 12,
    color: colors.charcoal,
    maxWidth: "60%",
    textAlign: "right",
  },
  modalDivider: {
    height: 0.5,
    backgroundColor: colors.border,
    marginHorizontal: spacing.md,
  },
  modalNote: {
    fontFamily: fonts.sans,
    fontSize: 11,
    color: colors.stone,
    textAlign: "center",
    lineHeight: 18,
    paddingHorizontal: spacing.lg,
  },
  starsRow: {
    flexDirection: "row",
    justifyContent: "center",
    gap: 8,
    paddingVertical: spacing.md,
  },
  star: { fontSize: 40 },
  ratingLabel: {
    fontFamily: fonts.sansMedium,
    fontSize: 13,
    color: colors.charcoal,
    textAlign: "center",
    marginBottom: spacing.sm,
  },
  reviewInput: {
    backgroundColor: colors.white,
    borderWidth: 0.5,
    borderColor: colors.border,
    borderRadius: 12,
    padding: spacing.md,
    fontFamily: fonts.sans,
    fontSize: 13,
    color: colors.charcoal,
    marginHorizontal: spacing.md,
    marginBottom: spacing.md,
    minHeight: 80,
    textAlignVertical: "top",
  },
  improvementSection: {
    marginHorizontal: spacing.md,
    marginBottom: spacing.md,
  },
  improvementTitle: {
    fontFamily: fonts.sansMedium,
    fontSize: 13,
    color: colors.charcoal,
    marginBottom: 2,
  },
  improvementSubtitle: {
    fontFamily: fonts.sans,
    fontSize: 11,
    color: colors.stone,
    marginBottom: spacing.sm,
  },
  improvementGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  improvementOption: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 20,
    borderWidth: 0.5,
    borderColor: colors.border,
    backgroundColor: colors.white,
  },
  improvementOptionActive: {
    backgroundColor: colors.charcoal,
    borderColor: colors.charcoal,
  },
  improvementOptionText: {
    fontFamily: fonts.sans,
    fontSize: 11,
    color: colors.stone,
  },
  improvementOptionTextActive: { color: colors.gold },
});
