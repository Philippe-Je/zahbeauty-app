import { UserProvider, useUser } from "@/lib/UserContext";
import { supabase } from "@/lib/supabase";
import { CormorantGaramond_300Light } from "@expo-google-fonts/cormorant-garamond";
import {
  DMSans_400Regular,
  DMSans_500Medium,
  useFonts,
} from "@expo-google-fonts/dm-sans";
import { StripeProvider } from "@stripe/stripe-react-native";
import { Session } from "@supabase/supabase-js";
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

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session);
      setAuthReady(true);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      setSession(session);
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
