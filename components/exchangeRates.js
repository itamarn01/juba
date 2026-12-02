import AsyncStorage from "@react-native-async-storage/async-storage";
import axios from "axios";

// Daily exchange rates from ExchangeRate-API's free endpoint (no key needed;
// it asks for the attribution shown in the currency picker). Rates are cached
// per base currency, so conversion keeps working offline with the last ones.
const RATES_URL = "https://open.er-api.com/v6/latest/";
const CACHE_PREFIX = "juba.rates.";
const MAX_AGE_MS = 12 * 60 * 60 * 1000;

const readCache = async (base) => {
  try {
    const raw = await AsyncStorage.getItem(CACHE_PREFIX + base);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
};

// How many `to` one `from` is worth, or null when no rate is available.
export async function getRate(from, to) {
  if (from === to) return 1;
  const cached = await readCache(from);
  if (cached?.rates?.[to] && Date.now() - cached.savedAt < MAX_AGE_MS) {
    return cached.rates[to];
  }
  try {
    const { data } = await axios.get(RATES_URL + encodeURIComponent(from), {
      timeout: 10000,
    });
    if (data?.result === "success" && data.rates) {
      AsyncStorage.setItem(
        CACHE_PREFIX + from,
        JSON.stringify({ savedAt: Date.now(), rates: data.rates })
      ).catch(() => {});
      return data.rates[to] ?? null;
    }
  } catch (error) {
    console.log("Error fetching exchange rates:", error?.message ?? error);
  }
  // Offline: an older rate is better than none.
  return cached?.rates?.[to] ?? null;
}
