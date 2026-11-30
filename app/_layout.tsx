// app/_layout.tsx
// UPDATED: the root navigator now checks the account STATUS as well as the
// role. A suspended or pending-deletion user is routed to the reactivation
// screen instead of into the app, so a "deleted" account can't be used
// normally during the 30-day grace period.
//
// ALSO ADDED: BusinessProvider, which loads the editable studio info (address,
// phone, socials) once and shares it app-wide so screens don't each re-fetch
// or read a hardcoded constant.

import { BusinessProvider } from "@/lib/BusinessContext";
// Imported for its side effect: starts listening for deep links as soon as the
// app loads, so the password reset link is never missed (see lib/deepLink.ts).
import "@/lib/deepLink";
import {
  configureNotificationHandler,
  registerPushToken,
  setNotificationListener,
} from "@/lib/notifications";
import { supabase } from "@/lib/supabase";
import { UserProvider, useUser } from "@/lib/UserContext";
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
  const { role, roleLoading, status } = useUser();

  useEffect(() => {
    // Always wait for the profile (role + status) to finish loading
    if (roleLoading) return;

    const inAuthGroup = segments[0] === "auth";
    const inAdminGroup = segments[0] === "admin";

    // The reset-password screen signs the user in via the recovery link, which
    // would normally trigger a redirect away from /auth. Never redirect off it —
    // the user must stay on this screen to set their new password. The reset
    // screen itself sends them to /auth/login once they're done.
    const onResetScreen =
      segments[0] === "auth" && segments[1] === "reset-password";
    if (onResetScreen) return;

    // Signed out — role will be null, send to login
    if (!session) {
      if (!inAuthGroup) {
        router.replace("/auth/login" as any);
      }
      return;
    }

    // Signed in but role not resolved yet — wait
    if (role === null) return;

    // ---- ACCOUNT STATUS GATE ----
    // Checked BEFORE the role routing below, so a suspended/pending-deletion
    // user never slips through to the app (or admin dashboard) first.
    const onReactivateScreen =
      segments[0] === "auth" && segments[1] === "reactivate";

    if (status === "suspended" || status === "pending_deletion") {
      // Send them to the reactivation screen and keep them there until they
      // either reactivate (status flips to 'active' and this effect re-runs)
      // or sign out.
      if (!onReactivateScreen) {
        router.replace("/auth/reactivate" as any);
      }
      return;
    }

    // Account is active — if they're sitting on the reactivation screen (e.g.
    // they just reactivated), fall through to the normal role routing below.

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
  }, [session, role, roleLoading, status]);

  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="(tabs)" />
      <Stack.Screen name="auth/login" />
      <Stack.Screen name="auth/signup" />
      {/* Password reset — opened from the email deep link */}
      <Stack.Screen name="auth/reset-password" />
      {/* Reactivation — for suspended / pending-deletion accounts */}
      <Stack.Screen name="auth/reactivate" />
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

          // You can add navigation here if needed based on type/bookingId.
          void type;
          void bookingId;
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
      <BusinessProvider>
        <StripeProvider
          publishableKey={process.env.EXPO_PUBLIC_STRIPE_PUBLISHABLE_KEY ?? ""}
          merchantIdentifier="merchant.com.zahbeauty"
        >
          <RootNavigator session={session} />
        </StripeProvider>
      </BusinessProvider>
    </UserProvider>
  );
}
