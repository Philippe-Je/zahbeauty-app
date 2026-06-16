import { POLICIES } from "@/constants/policies";
import { BUSINESS_INFO } from "@/constants/services";
import { colors, fonts, spacing } from "@/constants/theme";
import { supabase } from "@/lib/supabase";
import { useEffect, useState } from "react";
import {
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
};

type Profile = {
  full_name: string;
  phone: string;
};

export default function ProfileScreen() {
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [showPasswordModal, setShowPasswordModal] = useState(false);
  const [newPassword, setNewPassword] = useState("");
  const [passwordLoading, setPasswordLoading] = useState(false);
  const [activeTab, setActiveTab] = useState<"upcoming" | "past">("upcoming");
  const [showReviewModal, setShowReviewModal] = useState(false);
  const [reviewBooking, setReviewBooking] = useState<Booking | null>(null);
  const [rating, setRating] = useState(0);
  const [reviewComment, setReviewComment] = useState("");
  const [reviewLoading, setReviewLoading] = useState(false);

  useEffect(() => {
    fetchProfile();
    fetchBookings();
  }, []);

  async function fetchProfile() {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return;
    const { data } = await supabase
      .from("profiles")
      .select("full_name, phone")
      .eq("id", user.id)
      .single();
    if (data) setProfile(data);
  }

  async function fetchBookings() {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return;
    const { data } = await supabase
      .from("bookings")
      .select("*")
      .eq("client_id", user.id)
      .order("appointment_date", { ascending: true });
    if (data) setBookings(data);
  }

  async function handleChangePassword() {
    setPasswordLoading(true);
    const { error } = await supabase.auth.updateUser({
      password: newPassword,
    });
    setPasswordLoading(false);
    if (error) {
      console.error(error.message);
      return;
    }
    setShowPasswordModal(false);
    setNewPassword("");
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
    });

    if (error) {
      console.error(error.message);
      setReviewLoading(false);
      return;
    }

    // Mark booking as reviewed locally so button disappears
    setBookings((prev) =>
      prev.map((b) =>
        b.id === reviewBooking.id ? { ...b, has_review: true } : b,
      ),
    );

    setReviewLoading(false);
    setShowReviewModal(false);
    setRating(0);
    setReviewComment("");
    setReviewBooking(null);
  }

  const today = new Date().toISOString().split("T")[0];
  const upcomingBookings = bookings.filter((b) => b.appointment_date >= today);
  const pastBookings = bookings.filter((b) => b.appointment_date < today);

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

          {/* Tabs */}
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

          {/* Booking Cards */}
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
                    {activeTab === "past" && !booking.has_review && (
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
            onPress={async () => await supabase.auth.signOut()}
          >
            <Text style={styles.logoutText}>Sign Out</Text>
          </TouchableOpacity>
        </View>

        <View style={{ height: spacing.xl }} />
      </ScrollView>

      {/* Change Password Modal */}
      <Modal
        visible={showPasswordModal}
        transparent
        animationType="fade"
        onRequestClose={() => setShowPasswordModal(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalAccent} />
            <Text style={styles.modalTitle}>Change Password</Text>
            <Text style={styles.modalSubtitle}>
              Enter your new password below
            </Text>
            <TextInput
              style={styles.modalInput}
              placeholder="New password"
              placeholderTextColor={colors.stone}
              secureTextEntry
              value={newPassword}
              onChangeText={setNewPassword}
            />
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
              onPress={() => setShowPasswordModal(false)}
            >
              <Text style={styles.modalCancelText}>Cancel</Text>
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
          <View style={styles.modalCard}>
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

            {/* Comment */}
            <TextInput
              style={styles.reviewInput}
              placeholder="Share your experience (optional)"
              placeholderTextColor={colors.stone}
              value={reviewComment}
              onChangeText={setReviewComment}
              multiline
              numberOfLines={3}
            />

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
              }}
            >
              <Text style={styles.modalCancelText}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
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
  tabRow: {
    flexDirection: "row",
    backgroundColor: colors.white,
    borderWidth: 0.5,
    borderColor: colors.border,
    borderRadius: 10,
    marginBottom: spacing.sm,
    overflow: "hidden",
  },
  tab: {
    flex: 1,
    paddingVertical: 10,
    alignItems: "center",
  },
  tabActive: {
    backgroundColor: colors.charcoal,
  },
  tabText: {
    fontFamily: fonts.sans,
    fontSize: 12,
    color: colors.stone,
  },
  tabTextActive: {
    color: colors.gold,
    fontFamily: fonts.sansMedium,
  },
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
  bookingLeft: {
    flex: 1,
  },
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
  emptyText: {
    fontFamily: fonts.sans,
    fontSize: 12,
    color: colors.stone,
  },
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
  modalAccent: {
    height: 4,
    backgroundColor: colors.gold,
  },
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
  modalCancelBtn: {
    paddingVertical: spacing.md,
    alignItems: "center",
  },
  modalCancelText: {
    fontFamily: fonts.sans,
    fontSize: 13,
    color: colors.stone,
  },
  starsRow: {
    flexDirection: "row",
    justifyContent: "center",
    gap: 8,
    paddingVertical: spacing.md,
  },
  star: {
    fontSize: 40,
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
});
