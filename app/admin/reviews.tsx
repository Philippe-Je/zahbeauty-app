import { colors, fonts, spacing } from "@/constants/theme";
import { supabase } from "@/lib/supabase";
import FontAwesome from "@expo/vector-icons/FontAwesome";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import {
    ActivityIndicator,
    Alert,
    FlatList,
    Modal,
    Pressable,
    RefreshControl,
    StyleSheet,
    Text,
    TouchableOpacity,
    View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

type Review = {
  id: string;
  rating: number;
  comment: string;
  improvement: string;
  created_at: string;
  service_name: string;
  client_id: string;
  profiles: { full_name: string } | null;
};

type FilterType = "all" | "positive" | "critical";

export default function AdminReviewsScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const [reviews, setReviews] = useState<Review[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [filter, setFilter] = useState<FilterType>("all");
  const [deleteModalVisible, setDeleteModalVisible] = useState(false);
  const [selectedReview, setSelectedReview] = useState<Review | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    fetchReviews();
  }, []);

  async function fetchReviews() {
    try {
      const { data, error } = await supabase
        .from("reviews")
        .select(
          "id, rating, comment, improvement, created_at, service_name, client_id",
        )
        .order("created_at", { ascending: false });

      if (error) {
        console.error("Error fetching reviews:", error.message);
        return;
      }

      if (data && data.length > 0) {
        // Fetch profile names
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
        })) as Review[];

        setReviews(enriched);
      } else {
        setReviews([]);
      }
    } catch (err) {
      console.error("Fetch reviews error:", err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }

  const filteredReviews = reviews.filter((r) => {
    if (filter === "positive") return r.rating >= 4;
    if (filter === "critical") return r.rating <= 3;
    return true;
  });

  const positiveCount = reviews.filter((r) => r.rating >= 4).length;
  const criticalCount = reviews.filter((r) => r.rating <= 3).length;

  const handleDeleteReview = async () => {
    if (!selectedReview) return;
    setDeleting(true);

    try {
      const { error } = await supabase
        .from("reviews")
        .delete()
        .eq("id", selectedReview.id);

      if (error) {
        Alert.alert("Error", "Failed to delete review");
        setDeleting(false);
        return;
      }

      setReviews((prev) => prev.filter((r) => r.id !== selectedReview.id));
      setDeleteModalVisible(false);
      setSelectedReview(null);
    } catch (err) {
      Alert.alert("Error", "Failed to delete review");
    } finally {
      setDeleting(false);
    }
  };

  const openDeleteModal = (review: Review) => {
    setSelectedReview(review);
    setDeleteModalVisible(true);
  };

  const renderReview = ({ item }: { item: Review }) => (
    <View
      style={[styles.reviewCard, item.rating <= 3 && styles.reviewCardCritical]}
    >
      {/* Header */}
      <View style={styles.reviewHeader}>
        <View style={{ flex: 1 }}>
          <Text style={styles.reviewName}>
            {item.profiles?.full_name ?? "Client"}
          </Text>
          <Text style={styles.reviewService}>{item.service_name}</Text>
        </View>
        <TouchableOpacity
          style={styles.deleteBtn}
          onPress={() => openDeleteModal(item)}
        >
          <FontAwesome name="trash" size={16} color="#ef4444" />
        </TouchableOpacity>
      </View>

      {/* Rating */}
      <View style={styles.ratingRow}>
        {[1, 2, 3, 4, 5].map((s) => (
          <Text
            key={s}
            style={[
              styles.star,
              { color: s <= item.rating ? colors.gold : colors.border },
            ]}
          >
            ★
          </Text>
        ))}
        <Text style={styles.ratingNum}>{item.rating}/5</Text>
      </View>

      {/* Comment */}
      {item.comment ? (
        <Text style={styles.reviewComment}>"{item.comment}"</Text>
      ) : null}

      {/* Improvement tags */}
      {item.improvement ? (
        <View style={styles.improvementTags}>
          {item.improvement.split(", ").map((tag, j) => (
            <View key={j} style={styles.improvementTag}>
              <Text style={styles.improvementTagText}>{tag}</Text>
            </View>
          ))}
        </View>
      ) : null}

      {/* Date */}
      <Text style={styles.reviewDate}>
        {new Date(item.created_at).toLocaleDateString("en-US", {
          month: "short",
          day: "numeric",
          year: "numeric",
        })}
      </Text>
    </View>
  );

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      {/* Header */}
      <View style={styles.header}>
        <Pressable onPress={() => router.back()}>
          <FontAwesome name="arrow-left" size={20} color={colors.gold} />
        </Pressable>
        <View>
          <Text style={styles.headerTitle}>Reviews</Text>
          <Text style={styles.headerSub}>
            {reviews.length > 0
              ? `${reviews.length} total · ${(reviews.reduce((sum, r) => sum + r.rating, 0) / reviews.length).toFixed(1)}★`
              : "No reviews yet"}
          </Text>
        </View>
        <View style={{ width: 20 }} />
      </View>

      {/* Filter Pills */}
      {reviews.length > 0 && (
        <View style={styles.filterRow}>
          {(["all", "positive", "critical"] as FilterType[]).map((f) => (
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
                {f === "all"
                  ? `All (${reviews.length})`
                  : f === "positive"
                    ? `★ 4-5 (${positiveCount})`
                    : `★ 1-3 (${criticalCount})`}
              </Text>
            </Pressable>
          ))}
        </View>
      )}

      {/* Reviews List */}
      {loading ? (
        <View style={styles.centered}>
          <ActivityIndicator color={colors.gold} />
        </View>
      ) : filteredReviews.length === 0 ? (
        <View style={styles.centered}>
          <FontAwesome name="star-o" size={40} color={colors.stone} />
          <Text style={styles.emptyText}>
            {reviews.length === 0
              ? "No reviews yet"
              : "No reviews match this filter"}
          </Text>
        </View>
      ) : (
        <FlatList
          data={filteredReviews}
          keyExtractor={(item) => item.id}
          renderItem={renderReview}
          contentContainerStyle={styles.list}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true);
                fetchReviews();
              }}
              tintColor={colors.gold}
            />
          }
        />
      )}

      {/* Delete Confirmation Modal */}
      <Modal
        visible={deleteModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => !deleting && setDeleteModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View
              style={[styles.modalAccent, { backgroundColor: "#ef4444" }]}
            />
            <Text style={styles.modalTitle}>Delete Review?</Text>
            <Text style={styles.modalSubtitle}>
              This action cannot be undone.
            </Text>

            {selectedReview && (
              <View style={styles.modalSummary}>
                <View style={styles.modalRow}>
                  <Text style={styles.modalRowLabel}>Client</Text>
                  <Text style={styles.modalRowValue}>
                    {selectedReview.profiles?.full_name ?? "Client"}
                  </Text>
                </View>
                <View style={styles.modalDivider} />
                <View style={styles.modalRow}>
                  <Text style={styles.modalRowLabel}>Service</Text>
                  <Text style={styles.modalRowValue}>
                    {selectedReview.service_name}
                  </Text>
                </View>
                <View style={styles.modalDivider} />
                <View style={styles.modalRow}>
                  <Text style={styles.modalRowLabel}>Rating</Text>
                  <Text style={styles.modalRowValue}>
                    {selectedReview.rating}/5
                  </Text>
                </View>
              </View>
            )}

            <TouchableOpacity
              style={[
                styles.modalBtn,
                { backgroundColor: "#ef4444", marginTop: spacing.lg },
                deleting && { opacity: 0.6 },
              ]}
              onPress={handleDeleteReview}
              disabled={deleting}
            >
              <Text style={styles.modalBtnText}>
                {deleting ? "Deleting..." : "Delete Review"}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.modalCancelBtn}
              onPress={() => {
                setDeleteModalVisible(false);
                setSelectedReview(null);
              }}
              disabled={deleting}
            >
              <Text style={styles.modalCancelText}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#1C1C1C",
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    borderBottomWidth: 0.5,
    borderBottomColor: "#333",
  },
  headerTitle: {
    fontSize: 22,
    fontFamily: fonts.serif,
    color: colors.gold,
    letterSpacing: 2,
  },
  headerSub: {
    fontSize: 11,
    color: colors.stone,
    letterSpacing: 0.5,
    marginTop: 2,
  },
  filterRow: {
    flexDirection: "row",
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    gap: 10,
  },
  filterPill: {
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: "#333",
  },
  filterPillActive: {
    backgroundColor: colors.gold,
    borderColor: colors.gold,
  },
  filterText: {
    fontSize: 12,
    color: colors.stone,
    letterSpacing: 0.5,
  },
  filterTextActive: {
    color: "#1C1C1C",
    fontFamily: fonts.sansMedium,
  },
  list: {
    paddingHorizontal: spacing.md,
    paddingTop: spacing.md,
    paddingBottom: 40,
    gap: 12,
  },
  reviewCard: {
    backgroundColor: "#242424",
    borderWidth: 0.5,
    borderColor: "#333",
    borderRadius: 12,
    padding: spacing.md,
  },
  reviewCardCritical: {
    borderColor: "#E8C4C4",
    backgroundColor: "#2A2420",
  },
  reviewHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    marginBottom: spacing.sm,
  },
  reviewName: {
    fontFamily: fonts.sansMedium,
    fontSize: 13,
    color: "#FAF7F2",
  },
  reviewService: {
    fontFamily: fonts.sans,
    fontSize: 11,
    color: colors.stone,
    marginTop: 2,
  },
  deleteBtn: {
    padding: 8,
  },
  ratingRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    marginBottom: spacing.sm,
  },
  star: {
    fontSize: 14,
  },
  ratingNum: {
    fontFamily: fonts.sans,
    fontSize: 10,
    color: colors.stone,
    marginLeft: spacing.sm,
  },
  reviewComment: {
    fontFamily: fonts.sans,
    fontSize: 12,
    color: "#FAF7F2",
    lineHeight: 18,
    marginBottom: spacing.sm,
    fontStyle: "italic",
  },
  improvementTags: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
    marginBottom: spacing.sm,
  },
  improvementTag: {
    backgroundColor: "#3A3430",
    borderWidth: 0.5,
    borderColor: "#E8C4C4",
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  improvementTagText: {
    fontFamily: fonts.sans,
    fontSize: 10,
    color: "#E8C4C4",
  },
  reviewDate: {
    fontFamily: fonts.sans,
    fontSize: 10,
    color: colors.stone,
  },
  centered: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    gap: 12,
  },
  emptyText: {
    color: colors.stone,
    fontSize: 14,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.6)",
    justifyContent: "center",
    alignItems: "center",
    padding: spacing.lg,
  },
  modalCard: {
    backgroundColor: "#1C1C1C",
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
    color: "#FAF7F2",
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
    marginBottom: spacing.md,
  },
  modalSummary: {
    backgroundColor: "#242424",
    borderWidth: 0.5,
    borderColor: "#333",
    borderRadius: 12,
    margin: spacing.md,
    overflow: "hidden",
  },
  modalRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    padding: spacing.md,
  },
  modalRowLabel: {
    fontFamily: fonts.sans,
    fontSize: 12,
    color: colors.stone,
  },
  modalRowValue: {
    fontFamily: fonts.sansMedium,
    fontSize: 12,
    color: "#FAF7F2",
    maxWidth: "60%",
    textAlign: "right",
  },
  modalDivider: {
    height: 0.5,
    backgroundColor: "#333",
    marginHorizontal: spacing.md,
  },
  modalBtn: {
    backgroundColor: colors.gold,
    borderRadius: 30,
    paddingVertical: 14,
    alignItems: "center",
    marginHorizontal: spacing.lg,
  },
  modalBtnText: {
    fontFamily: fonts.sansMedium,
    fontSize: 13,
    color: "#1C1C1C",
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
});
