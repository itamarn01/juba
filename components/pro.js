import { useCallback, useEffect, useRef, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useIAP, getAvailablePurchases, isUserCancelledError } from "expo-iap";
import { getDeviceId, recordTip } from "./deviceRegistry";

// One-time (non-consumable) product, created in Play Console under
// Monetize with Play -> Products -> One-time products.
export const PRO_SKU = "juba_pro";
// Tips sold by earlier versions. Any left unfinished are still consumed, so
// Google doesn't refund them.
const LEGACY_TIP_SKUS = ["tip_small", "tip_medium", "tip_large"];
const PRO_KEY = "juba.pro";

// Some Play one-time products only carry the price on their purchase option.
export const productPrice = (product) =>
  product?.displayPrice ||
  product?.discountOffers?.find((offer) => offer.displayPrice)?.displayPrice ||
  (product?.price != null
    ? `${product.price} ${product.currency ?? ""}`.trim()
    : "");

// JUBA Pro through Google Play Billing. isPro is cached on the device, so Pro
// works offline, and checked against Play whenever the store connects (which
// also restores it after a reinstall and removes it after a refund).
export const usePro = ({ onUnlocked, onPending, onError } = {}) => {
  const callbacksRef = useRef({ onUnlocked, onPending, onError });
  callbacksRef.current = { onUnlocked, onPending, onError };
  const handledRef = useRef(new Set());
  const productsRef = useRef([]);
  const finishRef = useRef(null);
  const [isPro, setIsPro] = useState(false);
  // Set once the cached value was read, so ads don't flash for Pro users.
  const [proReady, setProReady] = useState(false);
  const [buying, setBuying] = useState(false);

  useEffect(() => {
    AsyncStorage.getItem(PRO_KEY)
      .then((value) => value === "true" && setIsPro(true))
      .catch(() => {})
      .finally(() => setProReady(true));
  }, []);

  const setPro = useCallback((value) => {
    setIsPro(value);
    AsyncStorage.setItem(PRO_KEY, String(value)).catch(() => {});
  }, []);

  // Grants Pro for a completed purchase and acknowledges it. Google refunds
  // purchases that aren't acknowledged within 3 days.
  const handlePurchase = useCallback(
    async (purchase, { record }) => {
      if (purchase.purchaseState !== "purchased") return false;
      const finish = finishRef.current;
      if (LEGACY_TIP_SKUS.includes(purchase.productId)) {
        finish?.({ purchase, isConsumable: true }).catch(() => {});
        return false;
      }
      if (purchase.productId !== PRO_SKU) return false;
      setPro(true);
      const key = purchase.purchaseToken ?? purchase.id;
      if (handledRef.current.has(key)) return true;
      handledRef.current.add(key);
      if (record) {
        const product = productsRef.current.find((p) => p.id === PRO_SKU);
        recordTip({
          productId: purchase.productId,
          orderId: purchase.transactionId ?? purchase.id ?? key,
          price: product?.price,
          currency: product?.currency,
          displayPrice: productPrice(product),
        });
      }
      if (!purchase.isAcknowledgedAndroid) {
        try {
          await finish?.({ purchase, isConsumable: false });
        } catch (error) {
          handledRef.current.delete(key);
          console.log("Error acknowledging Pro:", error);
        }
      }
      return true;
    },
    [setPro]
  );

  const { connected, products, fetchProducts, requestPurchase, finishTransaction } =
    useIAP({
      onPurchaseSuccess: async (purchase) => {
        if (purchase.productId === PRO_SKU) setBuying(false);
        if (purchase.purchaseState === "pending") {
          if (purchase.productId === PRO_SKU) callbacksRef.current.onPending?.();
          return;
        }
        if (await handlePurchase(purchase, { record: true })) {
          callbacksRef.current.onUnlocked?.();
        }
      },
      onPurchaseError: (error) => {
        setBuying(false);
        if (!isUserCancelledError(error)) callbacksRef.current.onError?.(error);
      },
    });
  finishRef.current = finishTransaction;

  useEffect(() => {
    productsRef.current = products;
  }, [products]);

  // Checks Play for the Pro purchase. Returns true when the device owns Pro,
  // or null when Play couldn't be asked.
  const syncWithStore = useCallback(async () => {
    try {
      const purchases = await getAvailablePurchases();
      let owned = false;
      for (const purchase of purchases) {
        if (await handlePurchase(purchase, { record: false })) owned = true;
      }
      if (!owned) setPro(false);
      return owned;
    } catch (error) {
      console.log("Error checking purchases:", error);
      return null;
    }
  }, [handlePurchase, setPro]);

  useEffect(() => {
    if (!connected) return;
    fetchProducts({ skus: [PRO_SKU], type: "in-app" }).catch((error) =>
      console.log("Error fetching Pro:", error)
    );
    syncWithStore();
  }, [connected]);

  const buyPro = useCallback(async () => {
    if (buying) return;
    setBuying(true);
    try {
      await requestPurchase({
        request: {
          google: { skus: [PRO_SKU], obfuscatedAccountId: await getDeviceId() },
          apple: { sku: PRO_SKU },
        },
        type: "in-app",
      });
    } catch (error) {
      setBuying(false);
      if (!isUserCancelledError(error)) callbacksRef.current.onError?.(error);
    }
  }, [buying, requestPurchase]);

  const proProduct = products.find((product) => product.id === PRO_SKU) ?? null;
  return {
    isPro,
    proReady,
    proProduct,
    proPrice: productPrice(proProduct),
    buyPro,
    restorePro: syncWithStore,
    buying,
  };
};
