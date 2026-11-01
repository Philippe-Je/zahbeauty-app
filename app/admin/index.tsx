import { colors } from "@/constants/theme";
// Admin emails: cancellation (byAdmin) + confirmation (on confirm).
import { sendBookingConfirmation, sendCancellationEmail } from "@/lib/email";
// Refund a deposit when the admin cancels.
import { refundDeposit } from "@/lib/stripe";
import { supabase } from "@/lib/supabase";
import FontAwesome from "@expo/vector-icons/FontAwesome";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Linking,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

type Booking = {
  id: string;
  service_name: string;
  appointment_date: string;
  appointment_time: string;
  total_price: number;
  deposit_paid: boolean;
  deposit_amount?: number;
  status: string;
  // Nullable: the scheduled purge sets this to null when a client's account is
  // permanently deleted, so the booking row survives without pointing at a person.
  client_id: string | null;
  // Client's email, captured at booking time. Used to email them when the
  // ADMIN cancels/confirms (the admin can't read the client's auth session).
  client_email?: string | null;
  // True when this booking was anonymized by the account-deletion purge.
  client_deleted?: boolean;
  // Stripe PaymentIntent id — used to refund the deposit on admin cancel.
  stripe_payment_intent_id?: string | null;
  // True once the deposit has been refunded through Stripe. Keeps refunded
  // deposits out of the Deposits Collected total.
  deposit_refunded?: boolean;
  profiles: { full_name: string; phone: string } | null;
};

type Client = {
  id: string;
  full_name: string;
  phone: string;
  no_show_count: number;
  created_at: string;
  role: string;
  booking_count?: number;
};

type Tab = "bookings" | "clients" | "revenue" | "reviews";

const STATUS_COLORS: Record<string, string> = {
  pending: "#C9A96E",
  confirmed: "#4CAF50",
  cancelled: "#ef4444",
  completed: "#6B7280",
};

export default function AdminDashboard() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<Tab>("bookings");
  const [bookings, setBookings] = useState<Booking[]>([]);
  // Every booking regardless of the Bookings tab filter. The Revenue tab
  // reads from this so its totals don't change with the Upcoming/All toggle.
  const [allBookings, setAllBookings] = useState<Booking[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [filter, setFilter] = useState<"upcoming" | "all">("upcoming");
  const [selectedClient, setSelectedClient] = useState<Client | null>(null);
  const [clientBookings, setClientBookings] = useState<Booking[]>([]);
  const [clientModalLoading, setClientModalLoading] = useState(false);

  // Revenue stats
  // Calculated from the bookings table (not pulled from Stripe). Uses
  // allBookings so the numbers cover every booking, not just upcoming ones.
  const totalRevenue = allBookings
    .filter((b) => b.status !== "cancelled")
    .reduce((sum, b) => sum + b.total_price, 0);
  // Deposits actually kept: paid and not refunded. Late cancels and
  // no-shows forfeit the deposit, so those still count.
  const depositRevenue = allBookings
    .filter((b) => b.deposit_paid && !b.deposit_refunded)
    .reduce(
      (sum, b) => sum + (b.deposit_amount ?? Math.round(b.total_price * 0.3)),
      0,
    );
  const pendingCount = allBookings.filter((b) => b.status === "pending").length;
  const confirmedCount = allBookings.filter(
    (b) => b.status === "confirmed",
  ).length;

  const fetchBookings = async () => {
    let query = supabase
      .from("bookings")
      .select("*, profiles(full_name, phone)")
      .order("appointment_date", { ascending: true })
      .order("appointment_time", { ascending: true });

    if (filter === "upcoming") {
      const today = new Date().toISOString().split("T")[0];
      query = query.gte("appointment_date", today).neq("status", "cancelled");
    }

    const { data } = await query;
    if (data) setBookings(data as Booking[]);
  };

  // Unfiltered fetch for the Revenue tab, newest first.
  const fetchAllBookings = async () => {
    const { data } = await supabase
      .from("bookings")
      .select("*, profiles(full_name, phone)")
      .order("appointment_date", { ascending: false })
      .order("appointment_time", { ascending: false });
    if (data) setAllBookings(data as Booking[]);
  };

  const fetchClients = async () => {
    const { data: profileData } = await supabase
      .from("profiles")
      .select("*")
      .eq("role", "client")
      .order("created_at", { ascending: false });

    if (!profileData) return;

    const { data: bookingCounts } = await supabase
      .from("bookings")
      .select("client_id");

    const countMap: Record<string, number> = {};
    (bookingCounts ?? []).forEach((b) => {
      countMap[b.client_id] = (countMap[b.client_id] ?? 0) + 1;
    });

    setClients(
      profileData.map((p) => ({ ...p, booking_count: countMap[p.id] ?? 0 })),
    );
  };

  const loadAll = async () => {
    setLoading(true);
    await Promise.all([fetchBookings(), fetchAllBookings(), fetchClients()]);
    setLoading(false);
    setRefreshing(false);
  };

  useEffect(() => {
    loadAll();
  }, []);
  useEffect(() => {
    fetchBookings();
  }, [filter]);

  const onRefresh = () => {
    setRefreshing(true);
    loadAll();
  };

  const updateStatus = async (id: string, status: string) => {
    await supabase.from("bookings").update({ status }).eq("id", id);
    setBookings((prev) =>
      prev.map((b) => (b.id === id ? { ...b, status } : b)),
    );
    fetchAllBookings(); // keep Revenue tab in sync
  };

  // Admin confirms a pending booking -> flip status and email the client the
  // real "you're confirmed" message. Non-blocking email.
  const confirmBookingAsAdmin = async (booking: Booking) => {
    await supabase
      .from("bookings")
      .update({ status: "confirmed" })
      .eq("id", booking.id);

    setBookings((prev) =>
      prev.map((b) =>
        b.id === booking.id ? { ...b, status: "confirmed" } : b,
      ),
    );
    fetchAllBookings(); // keep Revenue tab in sync

    if (booking.client_email) {
      try {
        await sendBookingConfirmation(booking.client_email, {
          clientName: booking.profiles?.full_name || "there",
          serviceName: booking.service_name,
          appointmentDate: booking.appointment_date,
          appointmentTime: booking.appointment_time,
          totalPrice: booking.total_price,
        });
      } catch (e) {
        console.error("Confirm email failed (non-blocking):", e);
      }
    }
  };

  // Admin-initiated cancel: update status, ALWAYS refund the deposit (the
  // business cancelling is never the client's fault), then email the client the
  // admin-flavored cancellation with the refunded flag. All best-effort — a
  // refund or email failure never blocks the cancellation.
  const cancelBookingAsAdmin = async (booking: Booking) => {
    await supabase
      .from("bookings")
      .update({ status: "cancelled" })
      .eq("id", booking.id);

    setBookings((prev) =>
      prev.map((b) =>
        b.id === booking.id ? { ...b, status: "cancelled" } : b,
      ),
    );

    let refunded = false;
    if (booking.deposit_paid && booking.stripe_payment_intent_id) {
      refunded = await refundDeposit(booking.stripe_payment_intent_id);
    }

    // Record the refund so Revenue stops counting this deposit as collected.
    if (refunded) {
      await supabase
        .from("bookings")
        .update({ deposit_refunded: true })
        .eq("id", booking.id);
    }
    fetchAllBookings(); // keep Revenue tab in sync

    if (booking.client_email) {
      try {
        await sendCancellationEmail(
          booking.client_email,
          {
            clientName: booking.profiles?.full_name || "there",
            serviceName: booking.service_name,
            appointmentDate: booking.appointment_date,
            appointmentTime: booking.appointment_time,
            totalPrice: booking.total_price,
          },
          true, // byAdmin
          refunded,
        );
      } catch (e) {
        console.error("Admin cancellation email failed (non-blocking):", e);
      }
    }
  };

  const openClientModal = async (client: Client) => {
    setSelectedClient(client);
    setClientModalLoading(true);
    const { data } = await supabase
      .from("bookings")
      .select("*")
      .eq("client_id", client.id)
      .order("appointment_date", { ascending: false });
    setClientBookings((data as Booking[]) ?? []);
    setClientModalLoading(false);
  };

  const handleDeleteClient = (client: Client) => {
    Alert.alert(
      "Delete Client",
      `Remove ${client.full_name} from ZahBeauty? This cannot be undone.`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: async () => {
            await supabase.from("profiles").delete().eq("id", client.id);
            setClients((prev) => prev.filter((c) => c.id !== client.id));
            setSelectedClient(null);
          },
        },
      ],
    );
  };

  const formatDate = (dateStr: string) => {
    const date = new Date(dateStr + "T00:00:00");
    return date.toLocaleDateString("en-US", {
      weekday: "short",
      month: "short",
      day: "numeric",
    });
  };

  const isToday = (dateStr: string) =>
    dateStr === new Date().toISOString().split("T")[0];

  const renderBookingClientName = (b: Booking) => {
    if (b.client_deleted) {
      return <Text style={styles.deletedClientName}>Deleted client</Text>;
    }
    return (
      <Text style={styles.clientName}>
        {b.profiles?.full_name ?? "Unknown"}
      </Text>
    );
  };

  const renderBooking = ({ item }: { item: Booking }) => (
    <View
      style={[styles.card, isToday(item.appointment_date) && styles.cardToday]}
    >
      {isToday(item.appointment_date) && (
        <View style={styles.todayBadge}>
          <Text style={styles.todayBadgeText}>TODAY</Text>
        </View>
      )}
      <View style={styles.cardHeader}>
        <View style={{ flex: 1 }}>
          {renderBookingClientName(item)}
          <Text style={styles.serviceName}>{item.service_name}</Text>
        </View>
        <View
          style={[
            styles.statusBadge,
            { backgroundColor: (STATUS_COLORS[item.status] ?? "#888") + "22" },
          ]}
        >
          <Text
            style={[
              styles.statusText,
              { color: STATUS_COLORS[item.status] ?? "#888" },
            ]}
          >
            {item.status.toUpperCase()}
          </Text>
        </View>
      </View>

      <View style={styles.cardMeta}>
        <View style={styles.metaRow}>
          <FontAwesome name="calendar" size={12} color={colors.stone} />
          <Text style={styles.metaText}>
            {formatDate(item.appointment_date)} · {item.appointment_time}
          </Text>
        </View>
        {item.profiles?.phone && (
          <TouchableOpacity
            style={styles.metaRow}
            onPress={() => Linking.openURL(`tel:${item.profiles?.phone}`)}
          >
            <FontAwesome name="phone" size={12} color={colors.stone} />
            <Text style={[styles.metaText, { color: colors.gold }]}>
              {item.profiles.phone}
            </Text>
          </TouchableOpacity>
        )}
        <View style={styles.metaRow}>
          <FontAwesome name="dollar" size={12} color={colors.stone} />
          <Text style={styles.metaText}>
            ${item.total_price} total ·{" "}
            {item.deposit_paid ? "Deposit paid" : "No deposit"}
          </Text>
        </View>
        {item.deposit_paid && item.stripe_payment_intent_id && (
          <TouchableOpacity
            style={styles.metaRow}
            onPress={() =>
              Linking.openURL(
                `https://dashboard.stripe.com/payments/${item.stripe_payment_intent_id}`,
              )
            }
          >
            <FontAwesome name="credit-card" size={12} color={colors.stone} />
            <Text style={[styles.metaText, { color: colors.gold }]}>
              View / refund via Stripe →
            </Text>
          </TouchableOpacity>
        )}
      </View>

      {item.status === "pending" && (
        <View style={styles.actions}>
          <TouchableOpacity
            style={[styles.actionBtn, styles.confirmBtn]}
            onPress={() => confirmBookingAsAdmin(item)}
          >
            <Text style={styles.confirmBtnText}>Confirm</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.actionBtn, styles.cancelBtn]}
            onPress={() => cancelBookingAsAdmin(item)}
          >
            <Text style={styles.cancelBtnText}>Cancel</Text>
          </TouchableOpacity>
        </View>
      )}
      {item.status === "confirmed" && (
        <View style={styles.actions}>
          <TouchableOpacity
            style={[styles.actionBtn, styles.confirmBtn]}
            onPress={() => updateStatus(item.id, "completed")}
          >
            <Text style={styles.confirmBtnText}>Mark Complete</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.actionBtn, styles.cancelBtn]}
            onPress={() => cancelBookingAsAdmin(item)}
          >
            <Text style={styles.cancelBtnText}>Cancel</Text>
          </TouchableOpacity>
        </View>
      )}
    </View>
  );

  const renderClient = ({ item }: { item: Client }) => (
    <TouchableOpacity style={styles.card} onPress={() => openClientModal(item)}>
      <View style={styles.cardHeader}>
        <View style={styles.clientAvatar}>
          <Text style={styles.clientAvatarText}>
            {item.full_name?.charAt(0)?.toUpperCase() ?? "?"}
          </Text>
        </View>
        <View style={{ flex: 1, marginLeft: 12 }}>
          <Text style={styles.clientName}>{item.full_name}</Text>
          <Text style={styles.serviceName}>{item.phone ?? "No phone"}</Text>
        </View>
        <View style={{ alignItems: "flex-end", gap: 4 }}>
          <Text style={styles.statValue}>{item.booking_count}</Text>
          <Text style={styles.statLabel}>bookings</Text>
          {(item.no_show_count ?? 0) > 0 && (
            <View style={styles.noShowBadge}>
              <Text style={styles.noShowText}>
                {item.no_show_count} no-show{item.no_show_count > 1 ? "s" : ""}
              </Text>
            </View>
          )}
        </View>
      </View>
    </TouchableOpacity>
  );

  const renderRevenue = () => (
    <ScrollView contentContainerStyle={{ padding: 24, gap: 16 }}>
      <View style={styles.revenueGrid}>
        <View style={styles.revenueCard}>
          <Text style={styles.revenueAmount}>
            ${totalRevenue.toLocaleString()}
          </Text>
          <Text style={styles.revenueLabel}>Total Booked</Text>
        </View>
        <View style={styles.revenueCard}>
          <Text style={styles.revenueAmount}>
            ${depositRevenue.toLocaleString()}
          </Text>
          <Text style={styles.revenueLabel}>Deposits Collected</Text>
        </View>
        <View style={styles.revenueCard}>
          <Text style={styles.revenueAmount}>{pendingCount}</Text>
          <Text style={styles.revenueLabel}>Pending</Text>
        </View>
        <View style={styles.revenueCard}>
          <Text style={styles.revenueAmount}>{confirmedCount}</Text>
          <Text style={styles.revenueLabel}>Confirmed</Text>
        </View>
      </View>

      <TouchableOpacity
        style={styles.stripeBtn}
        onPress={() => Linking.openURL("https://dashboard.stripe.com")}
      >
        <FontAwesome name="credit-card" size={14} color={colors.gold} />
        <Text style={styles.stripeBtnText}>Open Stripe Dashboard</Text>
        <FontAwesome name="external-link" size={12} color={colors.stone} />
      </TouchableOpacity>

      <Text style={styles.revenueNote}>
        Deposits auto-refund when you cancel a booking or when a client cancels
        24+ hours ahead. For anything else, open the Stripe dashboard to issue a
        manual refund.
      </Text>

      <Text style={[styles.sectionTitle, { marginTop: 8 }]}>All Bookings</Text>
      {allBookings.map((b) => (
        <View key={b.id} style={styles.revenueRow}>
          <View style={{ flex: 1 }}>
            {renderBookingClientName(b)}
            <Text style={styles.serviceName}>
              {b.service_name} · {formatDate(b.appointment_date)}
            </Text>
          </View>
          <View style={{ alignItems: "flex-end" }}>
            <Text style={styles.revenueRowAmount}>${b.total_price}</Text>
            <Text
              style={[
                styles.statusText,
                { color: STATUS_COLORS[b.status] ?? "#888" },
              ]}
            >
              {b.status}
            </Text>
          </View>
        </View>
      ))}
    </ScrollView>
  );

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      {/* Header */}
      <View style={styles.header}>
        <View>
          <Text style={styles.headerTitle}>ZahBeauty</Text>
          <Text style={styles.headerSub}>Admin Dashboard</Text>
        </View>
        <View style={styles.headerActions}>
          <Pressable
            onPress={() => router.push("/admin/calendar" as any)}
            style={styles.headerIcon}
          >
            <FontAwesome name="calendar" size={20} color={colors.gold} />
          </Pressable>

          <Pressable
            onPress={() => router.push("/admin/availability" as any)}
            style={styles.headerIcon}
          >
            <FontAwesome name="clock-o" size={20} color={colors.gold} />
          </Pressable>
          <Pressable
            onPress={() => router.push("/admin/services" as any)}
            style={styles.headerIcon}
          >
            <FontAwesome name="scissors" size={20} color={colors.gold} />
          </Pressable>
          <Pressable
            onPress={() => router.push("/admin/business" as any)}
            style={styles.headerIcon}
          >
            <FontAwesome name="building-o" size={20} color={colors.gold} />
          </Pressable>

          <Pressable
            onPress={() =>
              Alert.alert("Sign Out", "Sign out of the admin dashboard?", [
                { text: "Cancel", style: "cancel" },
                {
                  text: "Sign Out",
                  style: "destructive",
                  onPress: async () => {
                    await supabase.auth.signOut();
                    router.replace("/auth/login" as any);
                  },
                },
              ])
            }
            style={styles.headerIcon}
          >
            <FontAwesome name="sign-out" size={20} color={colors.stone} />
          </Pressable>
        </View>
      </View>

      {/* Tab bar */}
      <View style={styles.tabBar}>
        {(["bookings", "clients", "revenue", "reviews"] as Tab[]).map((t) => (
          <Pressable
            key={t}
            style={[styles.tabItem, activeTab === t && styles.tabItemActive]}
            onPress={() => setActiveTab(t)}
          >
            <Text
              style={[styles.tabText, activeTab === t && styles.tabTextActive]}
            >
              {t === "reviews"
                ? "Reviews"
                : t.charAt(0).toUpperCase() + t.slice(1)}
            </Text>
          </Pressable>
        ))}
      </View>

      {loading && activeTab !== "reviews" ? (
        <View style={styles.centered}>
          <ActivityIndicator color={colors.gold} />
        </View>
      ) : activeTab === "bookings" ? (
        <>
          <View style={styles.filterRow}>
            {(["upcoming", "all"] as const).map((f) => (
              <Pressable
                key={f}
                style={[
                  styles.filterPill,
                  filter === f && styles.filterPillActive,
                ]}
                onPress={() => setFilter(f)}
              >
                <Text
                  style={[
                    styles.filterText,
                    filter === f && styles.filterTextActive,
                  ]}
                >
                  {f === "upcoming" ? "Upcoming" : "All Bookings"}
                </Text>
              </Pressable>
            ))}
          </View>
          {bookings.length === 0 ? (
            <View style={styles.centered}>
              <FontAwesome name="calendar-o" size={40} color={colors.stone} />
              <Text style={styles.emptyText}>No bookings</Text>
            </View>
          ) : (
            <FlatList
              data={bookings}
              keyExtractor={(item) => item.id}
              renderItem={renderBooking}
              contentContainerStyle={styles.list}
              refreshControl={
                <RefreshControl
                  refreshing={refreshing}
                  onRefresh={onRefresh}
                  tintColor={colors.gold}
                />
              }
            />
          )}
        </>
      ) : activeTab === "clients" ? (
        clients.length === 0 ? (
          <View style={styles.centered}>
            <FontAwesome name="users" size={40} color={colors.stone} />
            <Text style={styles.emptyText}>No clients yet</Text>
          </View>
        ) : (
          <FlatList
            data={clients}
            keyExtractor={(item) => item.id}
            renderItem={renderClient}
            contentContainerStyle={styles.list}
            refreshControl={
              <RefreshControl
                refreshing={refreshing}
                onRefresh={onRefresh}
                tintColor={colors.gold}
              />
            }
          />
        )
      ) : activeTab === "revenue" ? (
        renderRevenue()
      ) : (
        <View style={styles.reviewsTabContainer}>
          <TouchableOpacity
            style={styles.reviewsBtn}
            onPress={() => router.push("/admin/reviews" as any)}
          >
            <FontAwesome name="star" size={20} color={colors.gold} />
            <Text style={styles.reviewsBtnText}>Manage Reviews</Text>
            <FontAwesome name="arrow-right" size={14} color={colors.gold} />
          </TouchableOpacity>
        </View>
      )}

      {/* Client detail modal */}
      <Modal
        visible={!!selectedClient}
        transparent
        animationType="slide"
        onRequestClose={() => setSelectedClient(null)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalAccent} />
            <View style={styles.modalHeader}>
              <View
                style={[
                  styles.clientAvatar,
                  { width: 48, height: 48, borderRadius: 24 },
                ]}
              >
                <Text style={[styles.clientAvatarText, { fontSize: 20 }]}>
                  {selectedClient?.full_name?.charAt(0)?.toUpperCase() ?? "?"}
                </Text>
              </View>
              <View style={{ flex: 1, marginLeft: 12 }}>
                <Text style={styles.modalTitle}>
                  {selectedClient?.full_name}
                </Text>
                <Text style={styles.modalSub}>
                  {selectedClient?.phone ?? "No phone"}
                </Text>
              </View>
              <Pressable onPress={() => setSelectedClient(null)}>
                <FontAwesome name="times" size={18} color={colors.stone} />
              </Pressable>
            </View>

            <View style={styles.clientStatRow}>
              <View style={styles.clientStat}>
                <Text style={styles.statValue}>
                  {selectedClient?.booking_count ?? 0}
                </Text>
                <Text style={styles.statLabel}>Bookings</Text>
              </View>
              <View style={styles.clientStat}>
                <Text style={styles.statValue}>
                  {selectedClient?.no_show_count ?? 0}
                </Text>
                <Text style={styles.statLabel}>No-shows</Text>
              </View>
              <View style={styles.clientStat}>
                <Text style={styles.statValue}>
                  {selectedClient?.created_at
                    ? new Date(selectedClient.created_at).toLocaleDateString(
                        "en-US",
                        { month: "short", year: "numeric" },
                      )
                    : "—"}
                </Text>
                <Text style={styles.statLabel}>Member since</Text>
              </View>
            </View>

            <View style={styles.clientActions}>
              {selectedClient?.phone && (
                <TouchableOpacity
                  style={styles.clientActionBtn}
                  onPress={() => Linking.openURL(`tel:${selectedClient.phone}`)}
                >
                  <FontAwesome name="phone" size={14} color={colors.gold} />
                  <Text style={styles.clientActionText}>Call</Text>
                </TouchableOpacity>
              )}
              {selectedClient?.phone && (
                <TouchableOpacity
                  style={styles.clientActionBtn}
                  onPress={() => Linking.openURL(`sms:${selectedClient.phone}`)}
                >
                  <FontAwesome name="comment" size={14} color={colors.gold} />
                  <Text style={styles.clientActionText}>Text</Text>
                </TouchableOpacity>
              )}
              <TouchableOpacity
                style={[styles.clientActionBtn, { borderColor: "#ef4444" }]}
                onPress={() =>
                  selectedClient && handleDeleteClient(selectedClient)
                }
              >
                <FontAwesome name="trash" size={14} color="#ef4444" />
                <Text style={[styles.clientActionText, { color: "#ef4444" }]}>
                  Remove
                </Text>
              </TouchableOpacity>
            </View>

            <Text
              style={[
                styles.sectionTitle,
                { marginHorizontal: 20, marginTop: 16, marginBottom: 8 },
              ]}
            >
              Booking History
            </Text>
            <ScrollView
              style={{ maxHeight: 220 }}
              contentContainerStyle={{
                paddingHorizontal: 20,
                gap: 8,
                paddingBottom: 20,
              }}
            >
              {clientModalLoading ? (
                <ActivityIndicator
                  color={colors.gold}
                  style={{ marginTop: 20 }}
                />
              ) : clientBookings.length === 0 ? (
                <Text style={[styles.emptyText, { textAlign: "left" }]}>
                  No bookings yet
                </Text>
              ) : (
                clientBookings.map((b) => (
                  <View key={b.id} style={styles.historyRow}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.clientName}>{b.service_name}</Text>
                      <Text style={styles.serviceName}>
                        {formatDate(b.appointment_date)} · {b.appointment_time}
                      </Text>
                    </View>
                    <View style={{ alignItems: "flex-end" }}>
                      <Text style={styles.revenueRowAmount}>
                        ${b.total_price}
                      </Text>
                      <Text
                        style={[
                          styles.statusText,
                          { color: STATUS_COLORS[b.status] ?? "#888" },
                        ]}
                      >
                        {b.status}
                      </Text>
                    </View>
                  </View>
                ))
              )}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#1C1C1C" },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 24,
    paddingTop: 16,
    paddingBottom: 16,
    borderBottomWidth: 0.5,
    borderBottomColor: "#333",
  },
  headerTitle: {
    fontSize: 22,
    fontFamily: "CormorantGaramond_300Light",
    color: colors.gold,
    letterSpacing: 2,
  },
  headerSub: {
    fontSize: 11,
    color: colors.stone,
    letterSpacing: 1.5,
    marginTop: 2,
  },
  headerActions: { flexDirection: "row", gap: 16, alignItems: "center" },
  headerIcon: { padding: 4 },
  tabBar: {
    flexDirection: "row",
    borderBottomWidth: 0.5,
    borderBottomColor: "#333",
  },
  tabItem: { flex: 1, paddingVertical: 12, alignItems: "center" },
  tabItemActive: { borderBottomWidth: 2, borderBottomColor: colors.gold },
  tabText: { fontSize: 12, color: colors.stone, letterSpacing: 0.5 },
  tabTextActive: { color: colors.gold, fontFamily: "DMSans_500Medium" },
  filterRow: {
    flexDirection: "row",
    paddingHorizontal: 24,
    paddingVertical: 14,
    gap: 10,
  },
  filterPill: {
    paddingHorizontal: 16,
    paddingVertical: 7,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: "#333",
  },
  filterPillActive: { backgroundColor: colors.gold, borderColor: colors.gold },
  filterText: { fontSize: 12, color: colors.stone, letterSpacing: 0.5 },
  filterTextActive: { color: "#1C1C1C", fontFamily: "DMSans_500Medium" },
  list: { paddingHorizontal: 24, paddingTop: 16, paddingBottom: 40, gap: 14 },
  card: {
    backgroundColor: "#242424",
    borderRadius: 12,
    padding: 16,
    borderWidth: 0.5,
    borderColor: "#333",
  },
  cardToday: { borderColor: colors.gold, borderWidth: 1 },
  todayBadge: {
    alignSelf: "flex-start",
    backgroundColor: colors.gold + "22",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    marginBottom: 10,
  },
  todayBadgeText: {
    fontSize: 10,
    color: colors.gold,
    letterSpacing: 1.5,
    fontFamily: "DMSans_500Medium",
  },
  cardHeader: {
    flexDirection: "row",
    alignItems: "flex-start",
    marginBottom: 12,
  },
  clientName: {
    fontSize: 16,
    color: "#FAF7F2",
    fontFamily: "DMSans_500Medium",
    marginBottom: 2,
  },
  deletedClientName: {
    fontSize: 16,
    color: colors.stone,
    fontFamily: "DMSans_400Regular",
    fontStyle: "italic",
    marginBottom: 2,
  },
  serviceName: { fontSize: 13, color: colors.stone },
  statusBadge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 20 },
  statusText: {
    fontSize: 10,
    letterSpacing: 1,
    fontFamily: "DMSans_500Medium",
  },
  cardMeta: { gap: 6, marginBottom: 14 },
  metaRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  metaText: { fontSize: 13, color: colors.stone },
  actions: {
    flexDirection: "row",
    gap: 10,
    borderTopWidth: 0.5,
    borderTopColor: "#333",
    paddingTop: 12,
  },
  actionBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 8,
    alignItems: "center",
  },
  confirmBtn: { backgroundColor: colors.gold },
  confirmBtnText: {
    color: "#1C1C1C",
    fontFamily: "DMSans_500Medium",
    fontSize: 13,
  },
  cancelBtn: { borderWidth: 1, borderColor: "#ef4444" },
  cancelBtnText: {
    color: "#ef4444",
    fontFamily: "DMSans_500Medium",
    fontSize: 13,
  },
  clientAvatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.gold + "33",
    justifyContent: "center",
    alignItems: "center",
  },
  clientAvatarText: {
    fontSize: 16,
    color: colors.gold,
    fontFamily: "DMSans_500Medium",
  },
  noShowBadge: {
    backgroundColor: "#ef444422",
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  noShowText: { fontSize: 10, color: "#ef4444" },
  statValue: {
    fontSize: 16,
    color: "#FAF7F2",
    fontFamily: "DMSans_500Medium",
    textAlign: "center",
  },
  statLabel: {
    fontSize: 10,
    color: colors.stone,
    letterSpacing: 0.5,
    textAlign: "center",
  },
  revenueGrid: { flexDirection: "row", flexWrap: "wrap", gap: 12 },
  revenueCard: {
    flex: 1,
    minWidth: "45%",
    backgroundColor: "#242424",
    borderRadius: 12,
    padding: 16,
    borderWidth: 0.5,
    borderColor: "#333",
    alignItems: "center",
    gap: 4,
  },
  revenueAmount: {
    fontSize: 24,
    color: colors.gold,
    fontFamily: "DMSans_500Medium",
  },
  revenueLabel: {
    fontSize: 11,
    color: colors.stone,
    letterSpacing: 0.5,
    textAlign: "center",
  },
  stripeBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: "#242424",
    borderRadius: 12,
    padding: 16,
    borderWidth: 0.5,
    borderColor: "#333",
  },
  stripeBtnText: {
    flex: 1,
    fontSize: 14,
    color: "#FAF7F2",
    fontFamily: "DMSans_500Medium",
  },
  revenueNote: { fontSize: 12, color: colors.stone, lineHeight: 18 },
  sectionTitle: { fontSize: 11, color: colors.stone, letterSpacing: 1.5 },
  revenueRow: {
    flexDirection: "row",
    backgroundColor: "#242424",
    borderRadius: 10,
    padding: 14,
    borderWidth: 0.5,
    borderColor: "#333",
  },
  revenueRowAmount: {
    fontSize: 14,
    color: colors.gold,
    fontFamily: "DMSans_500Medium",
  },
  reviewsBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: "#242424",
    borderRadius: 12,
    paddingHorizontal: 24,
    paddingVertical: 16,
    borderWidth: 0.5,
    borderColor: "#333",
  },
  reviewsBtnText: {
    flex: 1,
    fontSize: 14,
    color: "#FAF7F2",
    fontFamily: "DMSans_500Medium",
  },
  centered: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    gap: 12,
  },
  reviewsTabContainer: {
    flex: 1,
    paddingHorizontal: 24,
    paddingTop: 24,
  },
  emptyText: { color: colors.stone, fontSize: 14 },
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.6)",
    justifyContent: "flex-end",
  },
  modalCard: {
    backgroundColor: "#1C1C1C",
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    overflow: "hidden",
    paddingBottom: 40,
  },
  modalAccent: { height: 4, backgroundColor: colors.gold },
  modalHeader: {
    flexDirection: "row",
    alignItems: "center",
    padding: 20,
    paddingBottom: 12,
  },
  modalTitle: {
    fontSize: 18,
    color: "#FAF7F2",
    fontFamily: "DMSans_500Medium",
  },
  modalSub: { fontSize: 13, color: colors.stone, marginTop: 2 },
  clientStatRow: {
    flexDirection: "row",
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderTopWidth: 0.5,
    borderBottomWidth: 0.5,
    borderColor: "#333",
  },
  clientStat: { flex: 1, alignItems: "center", gap: 4 },
  clientActions: {
    flexDirection: "row",
    gap: 10,
    paddingHorizontal: 20,
    paddingTop: 14,
  },
  clientActionBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#333",
  },
  clientActionText: {
    fontSize: 13,
    color: colors.gold,
    fontFamily: "DMSans_500Medium",
  },
  historyRow: {
    flexDirection: "row",
    backgroundColor: "#242424",
    borderRadius: 10,
    padding: 12,
    borderWidth: 0.5,
    borderColor: "#333",
  },
});
