// app/admin/services.tsx
// ----------------------------------------------------------------------------
// Admin-only screen where Freedza manages her services AND add-ons:
//   - Add a new service or add-on
//   - Edit name / price / description / duration / category
//   - Pause (hide from clients) or reactivate a service
//   - Delete a service
//   - Reorder with up/down arrows
//
// Only an admin can even reach this screen (app/admin/_layout.tsx role-gates
// the whole /admin stack), and the Supabase RLS policies reject writes from
// anyone whose profiles.role isn't 'admin' — so this is locked down at both
// the UI and the database.
//
// Design deliberately mirrors app/admin/availability.tsx: charcoal background,
// gold accents, slide-up modals, same button/row styling.
// ----------------------------------------------------------------------------

import { colors } from "@/constants/theme";
import {
    createService,
    deleteService,
    formatPriceLabel,
    getAllServices,
    reorderServices,
    setServiceActive,
    slugify,
    updateService,
    type Service,
    type ServiceCategory,
} from "@/lib/services";
import FontAwesome from "@expo/vector-icons/FontAwesome";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import {
    ActivityIndicator,
    Alert,
    Modal,
    Pressable,
    ScrollView,
    StyleSheet,
    Text,
    TextInput,
    TouchableOpacity,
    View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

// The four category options, shown as selectable chips in the editor modal.
const CATEGORIES: { key: ServiceCategory; label: string }[] = [
  { key: "braids", label: "Braids" },
  { key: "locs", label: "Locs" },
  { key: "press", label: "Press" },
  { key: "addon", label: "Add-on" },
];

export default function AdminServicesScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();

  const [services, setServices] = useState<Service[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  // Editor modal state. `editing` holds the service being edited, or null when
  // we're creating a brand-new one.
  const [modalVisible, setModalVisible] = useState(false);
  const [editing, setEditing] = useState<Service | null>(null);

  // Form fields for the editor. Price is kept as a STRING while typing (text
  // inputs are strings) and parsed to a number on save.
  const [formName, setFormName] = useState("");
  const [formCategory, setFormCategory] = useState<ServiceCategory>("braids");
  const [formPrice, setFormPrice] = useState("");
  const [formDuration, setFormDuration] = useState("");
  const [formDescription, setFormDescription] = useState("");

  useEffect(() => {
    loadServices();
  }, []);

  const loadServices = async () => {
    try {
      setLoading(true);
      // getAllServices() returns active AND paused rows so Freedza can manage
      // everything, unlike the client-facing getActiveServices().
      const data = await getAllServices();
      setServices(data);
    } catch (error) {
      console.error("Error loading services:", error);
      Alert.alert("Error", "Failed to load services");
    } finally {
      setLoading(false);
    }
  };

  // Open the modal in "create" mode: blank form, no service being edited.
  const openCreateModal = () => {
    setEditing(null);
    setFormName("");
    setFormCategory("braids");
    setFormPrice("");
    setFormDuration("");
    setFormDescription("");
    setModalVisible(true);
  };

  // Open the modal in "edit" mode: prefill the form from the chosen service.
  const openEditModal = (service: Service) => {
    setEditing(service);
    setFormName(service.name);
    setFormCategory(service.category);
    setFormPrice(String(service.price));
    setFormDuration(service.duration);
    setFormDescription(service.description);
    setModalVisible(true);
  };

  // Validate + save the form, either creating a new service or updating one.
  const handleSave = async () => {
    // --- Basic validation so bad data never reaches the database ---
    const name = formName.trim();
    if (name.length < 2) {
      Alert.alert("Invalid name", "Please enter a service name.");
      return;
    }

    // Price must be a whole, non-negative number. parseInt drops any stray
    // characters; we then sanity-check it.
    const price = parseInt(formPrice, 10);
    if (isNaN(price) || price < 0) {
      Alert.alert(
        "Invalid price",
        "Enter the price as a whole number, e.g. 180.",
      );
      return;
    }

    try {
      setSaving(true);

      if (editing) {
        // EDIT: update in place. We never change the id (slug/PK) so historical
        // bookings that reference it stay valid.
        const updated = await updateService(editing.id, {
          name,
          category: formCategory,
          price,
          duration: formDuration.trim(),
          description: formDescription.trim(),
        });
        setServices((prev) =>
          prev.map((s) => (s.id === editing.id ? updated : s)),
        );
      } else {
        // CREATE: derive a slug id from the name. If that slug already exists,
        // append a short random suffix so the insert doesn't collide.
        let id = slugify(name);
        if (services.some((s) => s.id === id)) {
          id = `${id}-${Math.random().toString(36).slice(2, 6)}`;
        }

        const created = await createService({
          id,
          name,
          category: formCategory,
          price,
          duration: formDuration.trim(),
          description: formDescription.trim(),
        });
        setServices((prev) => [...prev, created]);
      }

      setModalVisible(false);
    } catch (error: any) {
      console.error("Error saving service:", error);
      Alert.alert("Error", error.message || "Failed to save service");
    } finally {
      setSaving(false);
    }
  };

  // Toggle a service between active (visible to clients) and paused (hidden).
  const handleToggleActive = async (service: Service) => {
    try {
      setSaving(true);
      const updated = await setServiceActive(service.id, !service.is_active);
      setServices((prev) =>
        prev.map((s) => (s.id === service.id ? updated : s)),
      );
    } catch (error) {
      console.error("Error toggling service:", error);
      Alert.alert("Error", "Failed to update service");
    } finally {
      setSaving(false);
    }
  };

  // Delete a service, with a confirmation that warns about booking history.
  const handleDelete = (service: Service) => {
    Alert.alert(
      "Delete Service",
      `Remove "${service.name}"?\n\nIf clients have booked this before, their booking history still shows the name and price — but consider pausing instead of deleting if you might offer it again.`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: async () => {
            try {
              setSaving(true);
              await deleteService(service.id);
              setServices((prev) => prev.filter((s) => s.id !== service.id));
            } catch (error) {
              console.error("Error deleting service:", error);
              Alert.alert("Error", "Failed to delete service");
            } finally {
              setSaving(false);
            }
          },
        },
      ],
    );
  };

  // Move a service up or down in the list, then persist the new order.
  // We optimistically reorder the local array first for instant feedback, then
  // write the new sort_order values to Supabase.
  const handleMove = async (index: number, direction: "up" | "down") => {
    const target = direction === "up" ? index - 1 : index + 1;
    if (target < 0 || target >= services.length) return; // already at an edge

    // Swap the two items locally.
    const reordered = [...services];
    [reordered[index], reordered[target]] = [
      reordered[target],
      reordered[index],
    ];
    setServices(reordered);

    // Persist the whole order (spaced sort_order values) in the background.
    try {
      await reorderServices(reordered.map((s) => s.id));
    } catch (error) {
      console.error("Error reordering:", error);
      Alert.alert("Error", "Failed to save new order");
      loadServices(); // fall back to the server's truth on failure
    }
  };

  // Live preview of what the auto-formatted price label will look like, shown
  // in the editor so Freedza sees "from $180" / "+$25" as she types.
  const previewPrice = parseInt(formPrice, 10);
  const previewLabel = isNaN(previewPrice)
    ? "—"
    : formatPriceLabel(previewPrice, formCategory);

  if (loading) {
    return (
      <View
        style={[
          styles.container,
          {
            paddingTop: insets.top,
            justifyContent: "center",
            alignItems: "center",
          },
        ]}
      >
        <ActivityIndicator color={colors.gold} size="large" />
      </View>
    );
  }

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      {/* Header — same layout as the availability screen */}
      <View style={styles.header}>
        <Pressable onPress={() => router.back()}>
          <FontAwesome name="arrow-left" size={18} color={colors.gold} />
        </Pressable>
        <View style={{ alignItems: "center" }}>
          <Text style={styles.headerTitle}>Services</Text>
          <Text style={styles.headerSub}>Manage your offerings</Text>
        </View>
        {/* + button to add a new service */}
        <Pressable onPress={openCreateModal}>
          <FontAwesome name="plus" size={18} color={colors.gold} />
        </Pressable>
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.content}
      >
        <Text style={styles.sectionDesc}>
          Tap a service to edit its price or details. Paused services stay
          hidden from clients until you turn them back on.
        </Text>

        {services.length === 0 ? (
          <View style={styles.emptyBox}>
            <Text style={styles.emptyText}>
              No services yet. Tap + to add one.
            </Text>
          </View>
        ) : (
          services.map((service, index) => (
            <View
              key={service.id}
              style={[
                styles.serviceRow,
                !service.is_active && styles.serviceRowPaused,
              ]}
            >
              {/* Reorder arrows */}
              <View style={styles.reorderCol}>
                <TouchableOpacity
                  onPress={() => handleMove(index, "up")}
                  disabled={index === 0 || saving}
                  hitSlop={8}
                >
                  <FontAwesome
                    name="chevron-up"
                    size={12}
                    color={index === 0 ? "#444" : colors.stone}
                  />
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => handleMove(index, "down")}
                  disabled={index === services.length - 1 || saving}
                  hitSlop={8}
                >
                  <FontAwesome
                    name="chevron-down"
                    size={12}
                    color={
                      index === services.length - 1 ? "#444" : colors.stone
                    }
                  />
                </TouchableOpacity>
              </View>

              {/* Tapping the main body opens the editor */}
              <TouchableOpacity
                style={{ flex: 1 }}
                onPress={() => openEditModal(service)}
                disabled={saving}
              >
                <View style={styles.serviceTitleRow}>
                  <Text style={styles.serviceName}>{service.name}</Text>
                  {/* Category tag */}
                  <View style={styles.categoryTag}>
                    <Text style={styles.categoryTagText}>
                      {service.category}
                    </Text>
                  </View>
                </View>
                <Text style={styles.servicePrice}>
                  {service.priceLabel}
                  {service.duration ? `  ·  ${service.duration}` : ""}
                </Text>
                {!!service.description && (
                  <Text style={styles.serviceDesc} numberOfLines={1}>
                    {service.description}
                  </Text>
                )}
              </TouchableOpacity>

              {/* Right side: pause/active toggle + delete */}
              <View style={styles.rowActions}>
                <TouchableOpacity
                  style={[
                    styles.toggleBtn,
                    service.is_active && styles.toggleBtnActive,
                  ]}
                  onPress={() => handleToggleActive(service)}
                  disabled={saving}
                >
                  <Text
                    style={[
                      styles.toggleBtnText,
                      service.is_active && styles.toggleBtnTextActive,
                    ]}
                  >
                    {service.is_active ? "LIVE" : "PAUSED"}
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.deleteBtn}
                  onPress={() => handleDelete(service)}
                  disabled={saving}
                  hitSlop={8}
                >
                  <FontAwesome name="trash" size={14} color="#ef4444" />
                </TouchableOpacity>
              </View>
            </View>
          ))
        )}
      </ScrollView>

      {/* Add / Edit Modal */}
      <Modal
        visible={modalVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalAccent} />

            {/* Scrollable in case the keyboard covers lower fields */}
            <ScrollView showsVerticalScrollIndicator={false}>
              <Text style={styles.modalTitle}>
                {editing ? "Edit Service" : "Add Service"}
              </Text>

              {/* Name */}
              <View style={styles.inputGroup}>
                <Text style={styles.inputLabel}>Name</Text>
                <TextInput
                  style={styles.textInput}
                  placeholder="e.g. Box Braids"
                  placeholderTextColor={colors.stone}
                  value={formName}
                  onChangeText={setFormName}
                  maxLength={60}
                />
              </View>

              {/* Category chips */}
              <View style={styles.inputGroup}>
                <Text style={styles.inputLabel}>Category</Text>
                <View style={styles.categoryRow}>
                  {CATEGORIES.map((cat) => (
                    <TouchableOpacity
                      key={cat.key}
                      style={[
                        styles.categoryChip,
                        formCategory === cat.key && styles.categoryChipActive,
                      ]}
                      onPress={() => setFormCategory(cat.key)}
                    >
                      <Text
                        style={[
                          styles.categoryChipText,
                          formCategory === cat.key &&
                            styles.categoryChipTextActive,
                        ]}
                      >
                        {cat.label}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </View>

              {/* Price (number only) + live label preview */}
              <View style={styles.inputGroup}>
                <Text style={styles.inputLabel}>Price (whole dollars)</Text>
                <TextInput
                  style={styles.textInput}
                  placeholder="180"
                  placeholderTextColor={colors.stone}
                  value={formPrice}
                  onChangeText={(t) =>
                    // Strip anything that isn't a digit so she can only enter a
                    // clean whole-dollar amount.
                    setFormPrice(t.replace(/[^0-9]/g, ""))
                  }
                  keyboardType="number-pad"
                  maxLength={5}
                />
                <Text style={styles.pricePreview}>
                  Clients will see: {previewLabel}
                </Text>
              </View>

              {/* Duration (free text) */}
              <View style={styles.inputGroup}>
                <Text style={styles.inputLabel}>Duration</Text>
                <TextInput
                  style={styles.textInput}
                  placeholder="e.g. 5–8 hrs  or  30 min"
                  placeholderTextColor={colors.stone}
                  value={formDuration}
                  onChangeText={setFormDuration}
                  maxLength={30}
                />
              </View>

              {/* Description */}
              <View style={styles.inputGroup}>
                <Text style={styles.inputLabel}>Description</Text>
                <TextInput
                  style={[styles.textInput, styles.textArea]}
                  placeholder="Short description clients will read"
                  placeholderTextColor={colors.stone}
                  value={formDescription}
                  onChangeText={setFormDescription}
                  multiline
                  maxLength={200}
                />
              </View>

              {/* Buttons */}
              <View style={styles.modalButtonRow}>
                <TouchableOpacity
                  style={styles.modalBtnCancel}
                  onPress={() => setModalVisible(false)}
                  disabled={saving}
                >
                  <Text style={styles.modalBtnText}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.modalBtnConfirm}
                  onPress={handleSave}
                  disabled={saving}
                >
                  {saving ? (
                    <ActivityIndicator color={colors.charcoal} />
                  ) : (
                    <Text style={styles.modalBtnConfirmText}>
                      {editing ? "Save" : "Add"}
                    </Text>
                  )}
                </TouchableOpacity>
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
}

// Styles mirror app/admin/availability.tsx so the two admin screens feel like
// one product.
const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.charcoal },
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
    fontSize: 16,
    color: "#FAF7F2",
    fontFamily: "DMSans_500Medium",
  },
  headerSub: {
    fontSize: 12,
    color: colors.stone,
    marginTop: 2,
  },
  content: {
    paddingHorizontal: 24,
    paddingVertical: 24,
    paddingBottom: 40,
  },
  sectionDesc: {
    fontSize: 12,
    color: colors.stone,
    marginBottom: 16,
    lineHeight: 18,
  },
  emptyBox: {
    paddingVertical: 40,
    alignItems: "center",
  },
  emptyText: {
    fontSize: 13,
    color: colors.stone,
    fontStyle: "italic",
    textAlign: "center",
  },
  serviceRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 12,
    paddingHorizontal: 12,
    backgroundColor: "#242424",
    borderRadius: 10,
    marginBottom: 8,
    borderWidth: 0.5,
    borderColor: "#333",
    gap: 10,
  },
  // Paused services are dimmed so it's obvious at a glance they're hidden.
  serviceRowPaused: {
    opacity: 0.55,
  },
  reorderCol: {
    justifyContent: "center",
    alignItems: "center",
    gap: 10,
    paddingRight: 2,
  },
  serviceTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginBottom: 3,
  },
  serviceName: {
    fontSize: 14,
    color: "#FAF7F2",
    fontFamily: "DMSans_500Medium",
  },
  categoryTag: {
    backgroundColor: "#333",
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  categoryTagText: {
    fontSize: 9,
    color: colors.stone,
    letterSpacing: 0.5,
    textTransform: "uppercase",
  },
  servicePrice: {
    fontSize: 12,
    color: colors.gold,
    marginBottom: 2,
  },
  serviceDesc: {
    fontSize: 11,
    color: colors.stone,
  },
  rowActions: {
    alignItems: "center",
    gap: 8,
  },
  toggleBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    backgroundColor: "#333",
    borderRadius: 6,
    minWidth: 58,
    alignItems: "center",
  },
  toggleBtnActive: {
    backgroundColor: colors.gold,
  },
  toggleBtnText: {
    fontSize: 9,
    color: colors.stone,
    fontFamily: "DMSans_500Medium",
    letterSpacing: 0.5,
  },
  toggleBtnTextActive: {
    color: colors.charcoal,
  },
  deleteBtn: {
    padding: 6,
  },
  // ---- Modal ----
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.6)",
    justifyContent: "flex-end",
  },
  modalCard: {
    backgroundColor: colors.charcoal,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 24,
    paddingBottom: 40,
    maxHeight: "88%",
  },
  modalAccent: {
    height: 4,
    backgroundColor: colors.gold,
    marginBottom: 16,
    borderRadius: 2,
    alignSelf: "stretch",
  },
  modalTitle: {
    fontSize: 18,
    color: "#FAF7F2",
    fontFamily: "DMSans_500Medium",
    marginBottom: 20,
  },
  inputGroup: {
    marginBottom: 16,
  },
  inputLabel: {
    fontSize: 11,
    color: colors.stone,
    fontFamily: "DMSans_500Medium",
    letterSpacing: 0.5,
    marginBottom: 6,
  },
  textInput: {
    borderWidth: 0.5,
    borderColor: "#333",
    backgroundColor: "#242424",
    borderRadius: 10,
    paddingHorizontal: 16,
    paddingVertical: 12,
    fontSize: 14,
    color: "#FAF7F2",
    fontFamily: "DMSans_400Regular",
  },
  textArea: {
    height: 72,
    textAlignVertical: "top",
  },
  pricePreview: {
    fontSize: 11,
    color: colors.gold,
    marginTop: 6,
    fontFamily: "DMSans_400Regular",
  },
  categoryRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  categoryChip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
    borderWidth: 0.5,
    borderColor: "#333",
    backgroundColor: "#242424",
  },
  categoryChipActive: {
    backgroundColor: colors.gold,
    borderColor: colors.gold,
  },
  categoryChipText: {
    fontSize: 12,
    color: colors.stone,
    fontFamily: "DMSans_500Medium",
  },
  categoryChipTextActive: {
    color: colors.charcoal,
  },
  modalButtonRow: {
    flexDirection: "row",
    gap: 12,
    marginTop: 8,
  },
  modalBtnCancel: {
    flex: 1,
    paddingVertical: 12,
    backgroundColor: "#333",
    borderRadius: 10,
    alignItems: "center",
  },
  modalBtnConfirm: {
    flex: 1,
    paddingVertical: 12,
    backgroundColor: colors.gold,
    borderRadius: 10,
    alignItems: "center",
  },
  modalBtnText: {
    fontSize: 13,
    color: colors.stone,
    fontFamily: "DMSans_500Medium",
  },
  modalBtnConfirmText: {
    fontSize: 13,
    color: colors.charcoal,
    fontFamily: "DMSans_500Medium",
  },
});
