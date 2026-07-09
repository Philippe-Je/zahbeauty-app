// app/(tabs)/booking.tsx
// UPDATED: services + add-ons now come from the Supabase `services` table
// instead of the hardcoded SERVICES constant. Everything else — the calendar,
// dynamic time slots, Stripe deposit flow, and notification scheduling — is
// unchanged. Deposit math still runs through calculateDeposit() (global 30%,
// rounded to the nearest dollar).

import { colors, fonts, spacing } from "@/constants/theme";
import {
  getAvailabilityForDate,
  getAvailableTimeSlots,
} from "@/lib/availability";
import { scheduleLocalNotification } from "@/lib/notifications";
// getActiveServices() gives us the same shape the old constant did (each item
// has id/name/price/priceLabel/category/duration), so the render + booking
// logic barely changes — we just load it asynchronously.
import { getActiveServices, type Service } from "@/lib/services";
import { calculateDeposit, createPaymentIntent } from "@/lib/stripe";
import { supabase } from "@/lib/supabase";
import { useStripe } from "@stripe/stripe-react-native";
import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function getCalendarDays() {
  const today = new Date();
  const days = [];
  for (let i = 0; i < 14; i++) {
    const d = new Date(today);
    d.setDate(today.getDate() + i);
    days.push(d);
  }
  return days;
}

export default function BookingScreen() {
  const { initPaymentSheet, presentPaymentSheet } = useStripe();

  // Services now load from the database. Until they arrive, we have no service
  // list, so `selectedService` is nullable and the UI shows a loading state.
  const [allServices, setAllServices] = useState<Service[]>([]);
  const [servicesLoading, setServicesLoading] = useState(true);
  const [selectedService, setSelectedService] = useState<Service | null>(null);

  const [selectedDay, setSelectedDay] = useState<Date | null>(null);
  const [selectedTime, setSelectedTime] = useState<string | null>(null);
  const [addons, setAddons] = useState<string[]>([]);
  const [showConfirm, setShowConfirm] = useState(false);
  const [loading, setLoading] = useState(false);
  const [timeSlotsLoading, setTimeSlotsLoading] = useState(false);
  const [availableTimeSlots, setAvailableTimeSlots] = useState<string[]>([]);
  const [dayUnavailable, setDayUnavailable] = useState(false);

  // Derive bookable services and add-ons from the loaded list. These recompute
  // whenever allServices changes. Same category logic as before: anything that
  // isn't an "addon" is a bookable service.
  const bookableServices = allServices.filter((s) => s.category !== "addon");
  const addonServices = allServices.filter((s) => s.category === "addon");
  const calendarDays = getCalendarDays();

  // Load services once when the screen mounts. Default the selected service to
  // the first bookable one so the picker starts with something chosen.
  useEffect(() => {
    (async () => {
      try {
        const data = await getActiveServices();
        setAllServices(data);
        const firstBookable = data.find((s) => s.category !== "addon") ?? null;
        setSelectedService(firstBookable);
      } catch (e) {
        console.error("Error loading services:", e);
        Alert.alert("Error", "Couldn't load services. Please try again.");
      } finally {
        setServicesLoading(false);
      }
    })();
  }, []);

  const toggleAddon = (id: string) => {
    setAddons((prev) =>
      prev.includes(id) ? prev.filter((a) => a !== id) : [...prev, id],
    );
  };

  // When user selects a date, fetch available time slots
  const handleSelectDay = async (day: Date) => {
    setSelectedDay(day);
    setSelectedTime(null);
    setTimeSlotsLoading(true);

    try {
      // Check if date is available
      const availability = await getAvailabilityForDate(day);

      if (!availability) {
        // Day is closed
        setDayUnavailable(true);
        setAvailableTimeSlots([]);
      } else {
        // Get time slots for this day
        setDayUnavailable(false);
        const slots = await getAvailableTimeSlots(day, 30); // 30-min intervals
        setAvailableTimeSlots(slots);
      }
    } catch (error) {
      console.error("Error checking availability:", error);
      Alert.alert("Error", "Failed to check availability");
      setAvailableTimeSlots([]);
    } finally {
      setTimeSlotsLoading(false);
    }
  };

  const addonTotal = addons.reduce((sum, id) => {
    const addon = addonServices.find((a) => a.id === id);
    return sum + (addon?.price ?? 0);
  }, 0);

  // Guard the price math against the brief window before a service is selected.
  // selectedService is null only while services are still loading; once loaded
  // it's always set, but TypeScript (and safety) wants the fallback.
  const basePrice = selectedService?.price ?? 0;
  const totalPrice = basePrice + addonTotal;
  // Deposit is unchanged: global 30%, rounded to the nearest whole dollar.
  const depositAmount = calculateDeposit(totalPrice);
  const canBook = !!selectedService && !!selectedDay && !!selectedTime;

  const formatDate = (date: Date) => {
    return date.toLocaleDateString("en-US", {
      weekday: "long",
      month: "long",
      day: "numeric",
    });
  };

  async function handleBooking() {
    // Extra guard: never proceed without a selected service.
    if (!selectedService) return;

    setLoading(true);
    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) {
        setLoading(false);
        return;
      }

      const clientSecret = await createPaymentIntent(
        depositAmount,
        `ZahBeauty deposit – ${selectedService.name}`,
      );

      const { error: initError } = await initPaymentSheet({
        merchantDisplayName: "ZahBeauty",
        paymentIntentClientSecret: clientSecret,
        defaultBillingDetails: { name: user.email },
        appearance: {
          colors: {
            primary: colors.gold,
            background: colors.cream,
            componentBackground: colors.white,
            componentBorder: colors.border,
            componentDivider: colors.border,
            primaryText: colors.charcoal,
            secondaryText: colors.stone,
          },
        },
      });

      if (initError) {
        Alert.alert("Error", initError.message);
        setLoading(false);
        return;
      }

      const { error: paymentError } = await presentPaymentSheet();

      if (paymentError) {
        if (paymentError.code !== "Canceled") {
          Alert.alert("Payment failed", paymentError.message);
        }
        setLoading(false);
        return;
      }

      const formattedDate = selectedDay!.toISOString().split("T")[0];

      // Insert booking. We still snapshot service_name and total_price onto the
      // booking row — so if Freedza later reprices or deletes this service, this
      // booking keeps the exact name and amount it was made with.
      const { data: bookingData, error: dbError } = await supabase
        .from("bookings")
        .insert({
          client_id: user.id,
          service_id: selectedService.id,
          service_name: selectedService.name,
          appointment_date: formattedDate,
          appointment_time: selectedTime,
          addons: addons,
          total_price: totalPrice,
          status: "pending",
          deposit_paid: true,
          // Persist the exact deposit charged (same value passed to Stripe).
          // Revenue reporting reads this instead of recomputing from total_price.
          deposit_amount: depositAmount,
        })
        .select()
        .single();

      if (dbError || !bookingData) {
        console.error("Booking insert error:", dbError?.message);
        setLoading(false);
        return;
      }

      // Schedule push notifications for this booking
      try {
        await scheduleLocalNotification(
          formattedDate,
          selectedTime!,
          "24h_before",
          bookingData.id,
        );
        await scheduleLocalNotification(
          formattedDate,
          selectedTime!,
          "1h_before",
          bookingData.id,
        );
        await scheduleLocalNotification(
          formattedDate,
          selectedTime!,
          "24h_after",
          bookingData.id,
        );
      } catch (notificationError) {
        console.error("Error scheduling notifications:", notificationError);
        // Don't fail the booking if notifications fail
      }

      setShowConfirm(true);
    } catch (err: any) {
      Alert.alert("Error", err.message || "Something went wrong");
    } finally {
      setLoading(false);
    }
  }

  function handleConfirmClose() {
    setShowConfirm(false);
    setSelectedDay(null);
    setSelectedTime(null);
    setAddons([]);
    setAvailableTimeSlots([]);
  }

  // While services load (or if none exist yet), show a spinner instead of a
  // half-built form. selectedService is guaranteed non-null past this point in
  // the normal flow.
  if (servicesLoading) {
    return (
      <SafeAreaView style={[styles.container, styles.fullCenter]}>
        <ActivityIndicator color={colors.gold} />
      </SafeAreaView>
    );
  }

  // Edge case: services loaded but there are no bookable services at all
  // (e.g. Freedza paused everything). Don't crash — tell the client.
  if (!selectedService) {
    return (
      <SafeAreaView style={[styles.container, styles.fullCenter]}>
        <Text style={styles.emptyServicesText}>
          No services are available for booking right now.{"\n"}Please check
          back soon.
        </Text>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView showsVerticalScrollIndicator={false}>
        {/* Header */}
        <View style={styles.header}>
          <Text style={styles.title}>Book Appointment</Text>
          <Text style={styles.subtitle}>Select a service, date & time</Text>
        </View>

        {/* Service Picker */}
        <View style={styles.serviceSection}>
          <Text
            style={[styles.sectionLabel, { paddingHorizontal: spacing.md }]}
          >
            SELECT SERVICE
          </Text>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.serviceChipContainer}
          >
            {bookableServices.map((service) => (
              <TouchableOpacity
                key={service.id}
                style={[
                  styles.serviceChip,
                  selectedService.id === service.id && styles.serviceChipActive,
                ]}
                onPress={() => setSelectedService(service)}
              >
                <Text
                  style={[
                    styles.serviceChipText,
                    selectedService.id === service.id &&
                      styles.serviceChipTextActive,
                  ]}
                >
                  {service.name}
                </Text>
                <Text
                  style={[
                    styles.serviceChipPrice,
                    selectedService.id === service.id &&
                      styles.serviceChipPriceActive,
                  ]}
                >
                  {service.priceLabel}
                </Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        </View>

        {/* Calendar */}
        <View style={styles.section}>
          <Text style={styles.sectionLabel}>SELECT DATE</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            {calendarDays.map((day, i) => {
              const isSelected =
                selectedDay?.toDateString() === day.toDateString();
              return (
                <TouchableOpacity
                  key={i}
                  style={[styles.dayCard, isSelected && styles.dayCardActive]}
                  onPress={() => handleSelectDay(day)}
                >
                  <Text
                    style={[styles.dayName, isSelected && styles.dayTextActive]}
                  >
                    {DAYS[day.getDay()]}
                  </Text>
                  <Text
                    style={[styles.dayNum, isSelected && styles.dayTextActive]}
                  >
                    {day.getDate()}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>

        {/* Time Slots (Dynamic) */}
        {selectedDay && (
          <View style={styles.section}>
            <Text style={styles.sectionLabel}>SELECT TIME</Text>
            {timeSlotsLoading ? (
              <View style={styles.loadingContainer}>
                <ActivityIndicator color={colors.gold} />
              </View>
            ) : dayUnavailable ? (
              <View style={styles.unavailableBox}>
                <Text style={styles.unavailableText}>
                  Not available on this date
                </Text>
              </View>
            ) : availableTimeSlots.length === 0 ? (
              <View style={styles.unavailableBox}>
                <Text style={styles.unavailableText}>No available times</Text>
              </View>
            ) : (
              <View style={styles.timeGrid}>
                {availableTimeSlots.map((time) => (
                  <TouchableOpacity
                    key={time}
                    style={[
                      styles.timeSlot,
                      selectedTime === time && styles.timeSlotActive,
                    ]}
                    onPress={() => setSelectedTime(time)}
                  >
                    <Text
                      style={[
                        styles.timeSlotText,
                        selectedTime === time && styles.timeSlotTextActive,
                      ]}
                    >
                      {time}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            )}
          </View>
        )}

        {/* Add-ons — only render the section if Freedza offers any. */}
        {addonServices.length > 0 && (
          <View style={styles.section}>
            <Text style={styles.sectionLabel}>ADD-ONS (OPTIONAL)</Text>
            {addonServices.map((addon) => (
              <TouchableOpacity
                key={addon.id}
                style={[
                  styles.addonRow,
                  addons.includes(addon.id) && styles.addonRowActive,
                ]}
                onPress={() => toggleAddon(addon.id)}
              >
                <View>
                  <Text style={styles.addonName}>{addon.name}</Text>
                  <Text style={styles.addonDuration}>{addon.duration}</Text>
                </View>
                <Text style={styles.addonPrice}>{addon.priceLabel}</Text>
              </TouchableOpacity>
            ))}
          </View>
        )}

        {/* Policy Note */}
        <View style={styles.policyBox}>
          <Text style={styles.policyText}>
            A {Math.round((depositAmount / totalPrice) * 100)}% deposit ($
            {depositAmount}) is required to confirm your booking.{"\n"}
            Cancellations must be made 24 hours in advance.
          </Text>
        </View>

        {/* Total + Book Button */}
        <View style={styles.footer}>
          <View>
            <Text style={styles.totalLabel}>TOTAL</Text>
            <Text style={styles.totalPrice}>from ${totalPrice}</Text>
            <Text style={styles.depositLabel}>Deposit: ${depositAmount}</Text>
          </View>
          <TouchableOpacity
            style={[styles.bookBtn, !canBook && styles.bookBtnDisabled]}
            disabled={!canBook || loading}
            onPress={handleBooking}
          >
            <Text style={styles.bookBtnText}>
              {loading
                ? "Processing..."
                : canBook
                  ? "Pay Deposit"
                  : "Select Date & Time"}
            </Text>
          </TouchableOpacity>
        </View>
      </ScrollView>

      {/* Confirmation Modal */}
      <Modal
        visible={showConfirm}
        transparent
        animationType="fade"
        onRequestClose={handleConfirmClose}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalAccent} />
            <Text style={styles.modalTitle}>Booking Confirmed</Text>
            <View style={styles.modalSummary}>
              <View style={styles.modalRow}>
                <Text style={styles.modalRowLabel}>Service</Text>
                <Text style={styles.modalRowValue}>{selectedService.name}</Text>
              </View>
              <View style={styles.modalDivider} />
              <View style={styles.modalRow}>
                <Text style={styles.modalRowLabel}>Date</Text>
                <Text style={styles.modalRowValue}>
                  {selectedDay ? formatDate(selectedDay) : ""}
                </Text>
              </View>
              <View style={styles.modalDivider} />
              <View style={styles.modalRow}>
                <Text style={styles.modalRowLabel}>Time</Text>
                <Text style={styles.modalRowValue}>{selectedTime}</Text>
              </View>
              <View style={styles.modalDivider} />
              <View style={styles.modalRow}>
                <Text style={styles.modalRowLabel}>Deposit Paid</Text>
                <Text style={[styles.modalRowValue, { color: colors.gold }]}>
                  ${depositAmount}
                </Text>
              </View>
            </View>
            <Text style={styles.modalNote}>
              Your deposit has been received. Freedza will confirm your
              appointment shortly. You'll receive reminders before your
              appointment.
            </Text>
            <TouchableOpacity
              style={styles.modalBtn}
              onPress={handleConfirmClose}
            >
              <Text style={styles.modalBtnText}>Done</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.cream },
  // Centering helper for the loading / empty full-screen states.
  fullCenter: { justifyContent: "center", alignItems: "center" },
  emptyServicesText: {
    fontFamily: fonts.sans,
    fontSize: 14,
    color: colors.stone,
    textAlign: "center",
    lineHeight: 22,
    paddingHorizontal: spacing.lg,
  },
  header: {
    paddingHorizontal: spacing.md,
    paddingTop: spacing.lg,
    paddingBottom: spacing.sm,
    borderBottomWidth: 0.5,
    borderBottomColor: colors.border,
  },
  title: { fontFamily: fonts.serif, fontSize: 32, color: colors.charcoal },
  subtitle: {
    fontFamily: fonts.sans,
    fontSize: 11,
    color: colors.stone,
    letterSpacing: 1,
    marginTop: 2,
  },
  serviceSection: {
    paddingTop: spacing.lg,
  },
  serviceChipContainer: {
    paddingHorizontal: spacing.md,
    paddingVertical: 4,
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
  serviceChip: {
    borderWidth: 0.5,
    borderColor: colors.border,
    borderRadius: 12,
    padding: spacing.sm,
    marginRight: spacing.sm,
    width: 130,
    backgroundColor: colors.white,
  },
  serviceChipActive: {
    backgroundColor: colors.charcoal,
    borderColor: colors.charcoal,
  },
  serviceChipText: {
    fontFamily: fonts.sansMedium,
    fontSize: 12,
    color: colors.charcoal,
  },
  serviceChipTextActive: { color: colors.white },
  serviceChipPrice: {
    fontFamily: fonts.sans,
    fontSize: 11,
    color: colors.gold,
    marginTop: 2,
  },
  serviceChipPriceActive: { color: colors.gold },
  dayCard: {
    width: 52,
    height: 64,
    borderRadius: 10,
    borderWidth: 0.5,
    borderColor: colors.border,
    backgroundColor: colors.white,
    alignItems: "center",
    justifyContent: "center",
    marginRight: spacing.sm,
  },
  dayCardActive: {
    backgroundColor: colors.charcoal,
    borderColor: colors.charcoal,
  },
  dayName: { fontFamily: fonts.sans, fontSize: 10, color: colors.stone },
  dayNum: {
    fontFamily: fonts.sansMedium,
    fontSize: 16,
    color: colors.charcoal,
    marginTop: 2,
  },
  dayTextActive: { color: colors.gold },
  loadingContainer: {
    paddingVertical: 24,
    alignItems: "center",
  },
  unavailableBox: {
    paddingVertical: 16,
    paddingHorizontal: 12,
    backgroundColor: "#FFE8E8",
    borderRadius: 8,
    alignItems: "center",
  },
  unavailableText: {
    fontSize: 12,
    color: "#D32F2F",
    fontFamily: fonts.sansMedium,
  },
  timeGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  timeSlot: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 8,
    borderWidth: 0.5,
    borderColor: colors.border,
    backgroundColor: colors.white,
  },
  timeSlotActive: {
    backgroundColor: colors.charcoal,
    borderColor: colors.charcoal,
  },
  timeSlotText: {
    fontFamily: fonts.sans,
    fontSize: 12,
    color: colors.charcoal,
  },
  timeSlotTextActive: { color: colors.gold },
  addonRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    backgroundColor: colors.white,
    borderWidth: 0.5,
    borderColor: colors.border,
    borderRadius: 10,
    padding: spacing.md,
    marginBottom: spacing.sm,
  },
  addonRowActive: { borderColor: colors.gold, backgroundColor: colors.blush },
  addonName: {
    fontFamily: fonts.sansMedium,
    fontSize: 13,
    color: colors.charcoal,
  },
  addonDuration: {
    fontFamily: fonts.sans,
    fontSize: 11,
    color: colors.stone,
    marginTop: 2,
  },
  addonPrice: {
    fontFamily: fonts.sansMedium,
    fontSize: 13,
    color: colors.gold,
  },
  policyBox: {
    margin: spacing.md,
    marginTop: spacing.lg,
    backgroundColor: colors.blush,
    borderRadius: 10,
    padding: spacing.md,
  },
  policyText: {
    fontFamily: fonts.sans,
    fontSize: 11,
    color: colors.stone,
    lineHeight: 18,
    textAlign: "center",
  },
  footer: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    padding: spacing.md,
    marginBottom: spacing.lg,
  },
  totalLabel: {
    fontFamily: fonts.sans,
    fontSize: 9,
    color: colors.stone,
    letterSpacing: 2,
  },
  totalPrice: {
    fontFamily: fonts.sansMedium,
    fontSize: 20,
    color: colors.charcoal,
    marginTop: 2,
  },
  depositLabel: {
    fontFamily: fonts.sans,
    fontSize: 11,
    color: colors.gold,
    marginTop: 2,
  },
  bookBtn: {
    backgroundColor: colors.gold,
    borderRadius: 30,
    paddingHorizontal: 24,
    paddingVertical: 12,
  },
  bookBtnDisabled: { backgroundColor: colors.border },
  bookBtnText: {
    fontFamily: fonts.sansMedium,
    fontSize: 12,
    color: colors.white,
    letterSpacing: 1,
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
  modalAccent: { height: 4, backgroundColor: colors.gold },
  modalTitle: {
    fontFamily: fonts.serif,
    fontSize: 28,
    color: colors.charcoal,
    textAlign: "center",
    paddingTop: spacing.lg,
    paddingHorizontal: spacing.lg,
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
    marginTop: spacing.sm,
  },
  modalBtn: {
    backgroundColor: colors.charcoal,
    borderRadius: 30,
    paddingVertical: 14,
    alignItems: "center",
    margin: spacing.lg,
    marginTop: spacing.md,
  },
  modalBtnText: {
    fontFamily: fonts.sansMedium,
    fontSize: 13,
    color: colors.gold,
    letterSpacing: 2,
  },
});
