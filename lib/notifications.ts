// lib/notifications.ts
// Handles Expo Push Notifications scheduling and deep linking

import * as Notifications from "expo-notifications";
import { supabase } from "./supabase";

export interface PushNotificationPayload {
  type: "appointment_reminder" | "review_reminder";
  bookingId: string;
  appointmentTime?: string;
  minutesBefore?: number; // 24h = 1440, 1h = 60
}

/**
 * Register device for push notifications
 * Called on login/signup to store the push token
 */
export async function registerPushToken(userId: string) {
  try {
    // Request permission
    const { status } = await Notifications.requestPermissionsAsync();

    if (status !== "granted") {
      console.log("Push notification permission not granted");
      return;
    }

    // Get the token
    const token = await Notifications.getExpoPushTokenAsync({
      projectId: "f02b58e2-b3c3-4143-99e0-4fbf6394fbae",
    });

    if (token?.data) {
      // Store token in profiles table
      await supabase
        .from("profiles")
        .update({ push_token: token.data })
        .eq("id", userId);

      console.log("Push token registered:", token.data);
    }
  } catch (error) {
    console.error("Error registering push token:", error);
  }
}

/**
 * Schedule a local notification
 * Used for appointment reminders and review prompts
 */
export async function scheduleLocalNotification(
  appointmentDate: string,
  appointmentTime: string,
  type: "24h_before" | "1h_before" | "24h_after",
  bookingId: string,
) {
  try {
    // Parse appointment date and time
    const [year, month, day] = appointmentDate.split("-").map(Number);
    const [hour, minute] = appointmentTime.split(":").map(Number);

    const appointmentDateTime = new Date(year, month - 1, day, hour, minute);

    // Calculate trigger time based on type
    let triggerDate: Date;

    if (type === "24h_before") {
      triggerDate = new Date(
        appointmentDateTime.getTime() - 24 * 60 * 60 * 1000,
      );
    } else if (type === "1h_before") {
      triggerDate = new Date(appointmentDateTime.getTime() - 60 * 60 * 1000);
    } else {
      // 24h_after
      triggerDate = new Date(
        appointmentDateTime.getTime() + 24 * 60 * 60 * 1000,
      );
    }

    // Don't schedule if time is in the past
    if (triggerDate < new Date()) {
      console.log(`Notification time is in the past, skipping: ${triggerDate}`);
      return;
    }

    // Schedule notification
    const notificationId = await Notifications.scheduleNotificationAsync({
      content: {
        title:
          type === "24h_after"
            ? "How was your appointment?"
            : "Appointment Reminder",
        body:
          type === "24h_after"
            ? "Don't forget to leave a review!"
            : type === "1h_before"
              ? "Your appointment starts in 1 hour"
              : "Your appointment is tomorrow",
        data: {
          type:
            type === "24h_after" ? "review_reminder" : "appointment_reminder",
          bookingId,
        },
      },
      trigger: {
        date: triggerDate,
      },
    });

    console.log(
      `Scheduled ${type} notification for booking ${bookingId}:`,
      triggerDate,
    );
    return notificationId;
  } catch (error) {
    console.error(`Error scheduling ${type} notification:`, error);
  }
}

/**
 * Configure notification handler
 * Call this in app/_layout.tsx
 */
export function configureNotificationHandler() {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowAlert: true,
      shouldPlaySound: true,
      shouldSetBadge: true,
    }),
  });
}

/**
 * Cancel all notifications for a booking
 * Used when booking is cancelled
 */
export async function cancelNotificationsForBooking(bookingId: string) {
  try {
    const notifications =
      await Notifications.getAllScheduledNotificationsAsync();

    for (const notification of notifications) {
      try {
        // Safely access the nested data property
        const content = (notification as any)?.request?.content;
        const data = content?.data as Record<string, any> | undefined;

        if (data?.bookingId === bookingId) {
          await Notifications.cancelScheduledNotificationAsync(
            (notification as any).identifier,
          );
          console.log(`Cancelled notification for booking ${bookingId}`);
        }
      } catch (err) {
        console.error("Error processing notification:", err);
        continue;
      }
    }
  } catch (error) {
    console.error("Error cancelling notifications:", error);
  }
}

/**
 * Handle incoming notification when app is in foreground
 * Set up in app/_layout.tsx
 */
export function setNotificationListener() {
  // This is already handled by configureNotificationHandler()
  // But you can add additional custom logic here if needed
  return Notifications.addNotificationReceivedListener((notification) => {
    console.log("Notification received:", notification);
  });
}
