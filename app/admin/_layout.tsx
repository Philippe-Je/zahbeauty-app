// app/admin/_layout.tsx
// UPDATED: Added reviews route

import { colors } from "@/constants/theme";
import { useUser } from "@/lib/UserContext";
import { Stack, useRouter } from "expo-router";
import { useEffect } from "react";
import { ActivityIndicator, View } from "react-native";

export default function AdminLayout() {
  const { role, roleLoading } = useUser();
  const router = useRouter();

  useEffect(() => {
    if (roleLoading) return;
    if (role !== "admin") {
      router.replace("/(tabs)" as any);
    }
  }, [role, roleLoading]);

  if (roleLoading) {
    return (
      <View
        style={{
          flex: 1,
          backgroundColor: colors.charcoal,
          justifyContent: "center",
          alignItems: "center",
        }}
      >
        <ActivityIndicator color={colors.gold} />
      </View>
    );
  }

  if (role !== "admin") return null;

  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: colors.charcoal },
      }}
    >
      <Stack.Screen name="index" />
      <Stack.Screen name="calendar" />
      <Stack.Screen name="availability" />
      <Stack.Screen name="reviews" />
    </Stack>
  );
}
