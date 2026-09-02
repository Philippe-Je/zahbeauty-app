// app/admin/_layout.tsx
// UPDATED: Added the `services` and `business` routes so the new admin screens
// are part of the role-gated /admin stack.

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
      {/* New: services management screen */}
      <Stack.Screen name="services" />
      {/* New: editable business info (address, phone, socials) */}
      <Stack.Screen name="business" />
    </Stack>
  );
}
