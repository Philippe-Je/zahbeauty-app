// app/_layout.tsx
// UPDATED: Initialize push notification handler and register tokens

import { UserProvider, useUser } from "@/lib/UserContext";
import {
  configureNotificationHandler,
  registerPushToken,
  setNotificationListener,
} from "@/lib/notifications";
import { supabase } from "@/lib/supabase";
import { CormorantGaramond_300Light } from "@expo-google-fonts/cormorant-garamond";
import {
  DMSans_400Regular,
  DMSans_500Medium,
  useFonts,
} from "@expo-google-fonts/dm-sans";
import { StripeProvider } from "@stripe/stripe-react-native";
import { Session } from "@supabase/supabase-js";
import * as Notifications from "expo-notifications";
import { Stack, useRouter, useSegments } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { useEffect, useState } from "react";
import "../global.css";

SplashScreen.preventAutoHideAsync();

function RootNavigator({ session }: { session: Session | null }) {
  const router = useRouter();
  const segments = useSegments();
  const { role, roleLoading } = useUser();

  useEffect(() => {
    // Always wait for role to finish loading
    if (roleLoading) return;

    const inAuthGroup = segments[0] === "auth";
    const inAdminGroup = segments[0] === "admin";

    // Signed out — role will be null, send to login
    if (!session) {
      if (!inAuthGroup) {
        router.replace("/auth/login" as any);
      }
      return;
    }

    // Signed in but role not resolved yet — wait
    if (role === null) return;

    // Admin → admin dashboard
    if (role === "admin") {
      if (!inAdminGroup) {
        router.replace("/admin" as any);
      }
      return;
    }

    // Client → tabs
    if (role === "client") {
      if (inAuthGroup || inAdminGroup) {
        router.replace("/(tabs)" as any);
      }
      return;
    }
  }, [session, role, roleLoading]);

  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="(tabs)" />
      <Stack.Screen name="auth/login" />
      <Stack.Screen name="auth/signup" />
      <Stack.Screen name="admin" />
    </Stack>
  );
}

export default function RootLayout() {
  const [loaded] = useFonts({
    DMSans_400Regular,
    DMSans_500Medium,
    CormorantGaramond_300Light,
  });

  const [session, setSession] = useState<Session | null>(null);
  const [authReady, setAuthReady] = useState(false);

  // Initialize push notifications
  useEffect(() => {
    configureNotificationHandler();
    setNotificationListener();

    // Set up notification response listener (when user taps notification)
    const subscription = Notifications.addNotificationResponseReceivedListener(
      (response) => {
        try {
          const data = (response?.notification?.request?.content as any)
            ?.data as Record<string, any> | undefined;
          const type = data?.type;
          const bookingId = data?.bookingId;

          console.log("Notification tapped:", type, bookingId);

          // You can add navigation here if needed
          // For now, just logging the interaction
        } catch (error) {
          console.error("Error handling notification response:", error);
        }
      },
    );

    return () => {
      subscription.remove();
    };
  }, []);

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session);
      setAuthReady(true);

      // Register push token on login
      if (session?.user?.id) {
        registerPushToken(session.user.id).catch((err) =>
          console.error("Failed to register push token:", err),
        );
      }
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      setSession(session);

      // Register push token when user signs in
      if (session?.user?.id) {
        registerPushToken(session.user.id).catch((err) =>
          console.error("Failed to register push token:", err),
        );
      }
    });

    return () => subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (loaded && authReady) SplashScreen.hideAsync();
  }, [loaded, authReady]);

  if (!loaded || !authReady) return null;

  return (
    <UserProvider session={session}>
      <StripeProvider
        publishableKey={process.env.EXPO_PUBLIC_STRIPE_PUBLISHABLE_KEY ?? ""}
        merchantIdentifier="merchant.com.zahbeauty"
      >
        <RootNavigator session={session} />
      </StripeProvider>
    </UserProvider>
  );
}
