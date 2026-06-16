// Import AsyncStorage - this is how we store the user's login session
// on their phone so they don't have to log in every time they open the app
import AsyncStorage from "@react-native-async-storage/async-storage";

// Import the function that creates our Supabase connection
import { createClient } from "@supabase/supabase-js";

// Pull in the URL and key from our .env file
// The "!" at the end tells TypeScript "trust me, this value exists"
// EXPO_PUBLIC_ prefix is required for Expo to expose these to the app
const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL!;
const supabaseAnonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY!;

// Create and export the Supabase client
// This is the single connection to our database that every screen will use
// Think of it like a phone line to Supabase - we set it up once here
// and import it wherever we need to talk to the database
export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    // Use the phone's local storage to save the login session
    storage: AsyncStorage,

    // Automatically refresh the login token before it expires
    // so users don't get randomly logged out
    autoRefreshToken: true,

    // Keep the user logged in between app sessions
    persistSession: true,

    // We don't need URL-based auth (that's for web apps)
    // Mobile apps handle auth differently so we turn this off
    detectSessionInUrl: false,
  },
});
