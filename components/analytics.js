import { AppState } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import Constants from "expo-constants";
import { callRpc, getDeviceId, isConfigured } from "./deviceRegistry";

// Anonymous usage events (see log_events in Juba-backend/supabase/schema.sql)
// for the funnel in the admin panel: which steps people reach, where they
// stop, and what leads to buying Pro. Events wait in a queue that is kept on
// the device, so nothing is lost offline, and are sent in batches.
const QUEUE_KEY = "juba.events.v1";
const MAX_QUEUE = 300;
const BATCH_SIZE = 50;
const FLUSH_DELAY_MS = 15000;

let queue = [];
let flushTimer = null;
let flushing = false;
let started = false;
// The saved queue is merged in once read; writing before that would
// overwrite it.
let loaded = false;

const persist = () => {
  if (!loaded) return;
  AsyncStorage.setItem(QUEUE_KEY, JSON.stringify(queue)).catch(() => {});
};

const scheduleFlush = () => {
  if (flushTimer) return;
  flushTimer = setTimeout(() => {
    flushTimer = null;
    flushEvents();
  }, FLUSH_DELAY_MS);
};

// Records an event. Names are snake_case; props is a small object of
// numbers, booleans or short strings (never names or amounts people typed).
export function track(name, props) {
  const event = { name, ms: Date.now() };
  if (props && Object.keys(props).length > 0) event.props = props;
  queue.push(event);
  if (queue.length > MAX_QUEUE) queue = queue.slice(-MAX_QUEUE);
  persist();
  scheduleFlush();
}

export async function flushEvents() {
  if (!loaded || flushing || queue.length === 0 || !isConfigured()) return;
  flushing = true;
  const batch = queue.slice(0, BATCH_SIZE);
  try {
    await callRpc("log_events", {
      p_device_id: await getDeviceId(),
      p_app_version: Constants.expoConfig?.version ?? null,
      p_events: batch,
    });
    // Events tracked while sending were appended after the batch.
    queue = queue.slice(batch.length);
    persist();
    if (queue.length > 0) scheduleFlush();
  } catch (error) {
    console.log("Error sending events:", error?.message ?? error);
    scheduleFlush();
  } finally {
    flushing = false;
  }
}

// Loads events left from the last session and sends the queue whenever the
// app goes to the background.
export function startAnalytics() {
  if (started) return;
  started = true;
  AsyncStorage.getItem(QUEUE_KEY)
    .then((raw) => {
      const saved = raw ? JSON.parse(raw) : [];
      if (Array.isArray(saved)) queue = [...saved, ...queue].slice(-MAX_QUEUE);
    })
    .catch(() => {})
    .finally(() => {
      loaded = true;
      persist();
      scheduleFlush();
    });
  AppState.addEventListener("change", (state) => {
    if (state !== "active") flushEvents();
  });
}
