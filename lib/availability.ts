// lib/availability.ts
// Utility functions for managing and checking availability

import { supabase } from "./supabase";

export interface TimeRange {
  start: string; // "09:00" in 24-hour format
  end: string; // "22:00"
}

export interface RecurringAvailability {
  id: string;
  day_of_week: number; // 0-6
  start_time: string;
  end_time: string;
}

export interface AvailabilityException {
  id: string;
  exception_date: string; // "2026-07-04"
  is_available: boolean;
  start_time: string | null;
  end_time: string | null;
  reason: string | null;
}

/**
 * Get the available time range for a specific date
 * Returns null if closed, or { start, end } if open
 *
 * Priority: Exceptions override recurring schedule
 */
export async function getAvailabilityForDate(
  date: Date,
): Promise<TimeRange | null> {
  try {
    const dayOfWeek = date.getDay();
    const dateStr = date.toISOString().split("T")[0]; // "2026-06-23"

    // 1. Check exceptions first
    const { data: exception } = await supabase
      .from("availability_exceptions")
      .select("*")
      .eq("exception_date", dateStr)
      .maybeSingle();

    if (exception) {
      if (!exception.is_available) {
        // Explicitly closed on this date
        return null;
      }
      if (exception.start_time && exception.end_time) {
        // Override hours for this specific date
        return { start: exception.start_time, end: exception.end_time };
      }
    }

    // 2. Check recurring schedule
    const { data: recurring } = await supabase
      .from("recurring_availability")
      .select("*")
      .eq("day_of_week", dayOfWeek)
      .maybeSingle();

    if (!recurring) {
      // Not scheduled for this day of week
      return null;
    }

    return {
      start: recurring.start_time,
      end: recurring.end_time,
    };
  } catch (error) {
    console.error("getAvailabilityForDate error:", error);
    return null;
  }
}

/**
 * Check if a specific date + time is available
 * time should be in "HH:MM" format (24-hour)
 */
export async function isTimeSlotAvailable(
  date: Date,
  time: string,
): Promise<boolean> {
  const availability = await getAvailabilityForDate(date);
  if (!availability) return false;

  // Simple string comparison for HH:MM format
  return time >= availability.start && time < availability.end;
}

/**
 * Get all available time slots for a date
 * Returns array of times in "HH:MM" format
 * Creates 30-minute intervals within available hours
 */
export async function getAvailableTimeSlots(
  date: Date,
  intervalMinutes: number = 30,
): Promise<string[]> {
  const availability = await getAvailabilityForDate(date);
  if (!availability) return [];

  const slots: string[] = [];

  // Parse start time "09:00"
  const [startHourStr, startMinStr] = availability.start.split(":");
  const startHour = parseInt(startHourStr, 10);
  const startMin = parseInt(startMinStr, 10);

  // Parse end time "22:00"
  const [endHourStr, endMinStr] = availability.end.split(":");
  const endHour = parseInt(endHourStr, 10);
  const endMin = parseInt(endMinStr, 10);

  // Generate slots
  let currentHour = startHour;
  let currentMin = startMin;

  while (
    currentHour < endHour ||
    (currentHour === endHour && currentMin < endMin)
  ) {
    const hourStr = String(currentHour).padStart(2, "0");
    const minStr = String(currentMin).padStart(2, "0");
    slots.push(`${hourStr}:${minStr}`);

    // Add interval
    currentMin += intervalMinutes;
    if (currentMin >= 60) {
      currentHour += Math.floor(currentMin / 60);
      currentMin = currentMin % 60;
    }
  }

  return slots;
}

/**
 * Get the full weekly recurring schedule
 * Returns { 0: { start: "09:00", end: "22:00" }, ... }
 */
export async function getRecurringSchedule(): Promise<
  Record<number, TimeRange>
> {
  try {
    const { data } = await supabase.from("recurring_availability").select("*");

    const scheduleMap: Record<number, TimeRange> = {};
    (data ?? []).forEach((row) => {
      scheduleMap[row.day_of_week] = {
        start: row.start_time,
        end: row.end_time,
      };
    });

    return scheduleMap;
  } catch (error) {
    console.error("getRecurringSchedule error:", error);
    return {};
  }
}

/**
 * Get all exceptions in a date range
 */
export async function getExceptionsInRange(
  startDate: Date,
  endDate: Date,
): Promise<AvailabilityException[]> {
  try {
    const startStr = startDate.toISOString().split("T")[0];
    const endStr = endDate.toISOString().split("T")[0];

    const { data } = await supabase
      .from("availability_exceptions")
      .select("*")
      .gte("exception_date", startStr)
      .lte("exception_date", endStr)
      .order("exception_date", { ascending: true });

    return (data ?? []) as AvailabilityException[];
  } catch (error) {
    console.error("getExceptionsInRange error:", error);
    return [];
  }
}

/**
 * Convert 24-hour time to 12-hour format with AM/PM
 * "09:00" → "9:00 AM"
 * "22:00" → "10:00 PM"
 */
export function formatTime12h(time: string): string {
  const [hourStr, minStr] = time.split(":");
  const hour = parseInt(hourStr, 10);
  const min = parseInt(minStr, 10);

  const period = hour >= 12 ? "PM" : "AM";
  const displayHour = hour % 12 || 12;

  return `${displayHour}:${minStr} ${period}`;
}

/**
 * Convert 12-hour time to 24-hour format
 * "9:00 AM" → "09:00"
 * "10:00 PM" → "22:00"
 */
export function parse12hTime(time: string): string {
  const match = time.match(/(\d{1,2}):(\d{2})\s(AM|PM)/i);
  if (!match) return time;

  let [, hourStr, minStr, period] = match;
  let hour = parseInt(hourStr, 10);

  if (period.toUpperCase() === "PM" && hour !== 12) {
    hour += 12;
  } else if (period.toUpperCase() === "AM" && hour === 12) {
    hour = 0;
  }

  return `${String(hour).padStart(2, "0")}:${minStr}`;
}

/**
 * Get day name from day of week number
 * 0 → "Sunday", 3 → "Wednesday", etc.
 */
export function getDayName(dayOfWeek: number): string {
  const days = [
    "Sunday",
    "Monday",
    "Tuesday",
    "Wednesday",
    "Thursday",
    "Friday",
    "Saturday",
  ];
  return days[dayOfWeek] ?? "";
}

/**
 * Get day abbreviation
 * 0 → "Sun", 3 → "Wed", etc.
 */
export function getDayAbbr(dayOfWeek: number): string {
  const days = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  return days[dayOfWeek] ?? "";
}
