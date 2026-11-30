// lib/deepLink.ts
// ----------------------------------------------------------------------------
// Remembers the most recent deep link the app received.
//
// WHY: when the app is already open and a link arrives (e.g. the password
// reset email), Expo Router navigates to the screen named in the link. The
// "url" event fires BEFORE that screen mounts, so a listener inside the screen
// (Linking.useURL) can miss it and never see the tokens. This module starts
// listening as soon as it is imported (from app/_layout.tsx, which is always
// mounted), stores the latest URL, and lets screens read it whenever they
// mount.
// ----------------------------------------------------------------------------

import * as Linking from "expo-linking";
import { useEffect, useState } from "react";

let latestUrl: string | null = null;
const subscribers = new Set<(url: string) => void>();

function setLatestUrl(url: string) {
  latestUrl = url;
  subscribers.forEach((fn) => fn(url));
}

// Cold start: the link that launched the app.
Linking.getInitialURL().then((url) => {
  if (url && !latestUrl) setLatestUrl(url);
});

// Warm start: links received while the app is open or in the background.
Linking.addEventListener("url", ({ url }) => setLatestUrl(url));

// Hook: the latest deep link, including ones that arrived before the screen
// mounted, plus any that arrive afterwards.
export function useLatestDeepLink(): string | null {
  const [url, setUrl] = useState<string | null>(latestUrl);

  useEffect(() => {
    // Catch anything that arrived between first render and this effect.
    if (latestUrl && latestUrl !== url) setUrl(latestUrl);
    subscribers.add(setUrl);
    return () => {
      subscribers.delete(setUrl);
    };
  }, []);

  return url;
}