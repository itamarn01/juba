import React, {
  useState,
  useRef,
  useEffect,
  useMemo,
  useCallback,
  forwardRef,
} from "react";
import {
  View,
  Text,
  TextInput,
  StyleSheet,
  Keyboard,
  Image,
  ScrollView,
  FlatList,
  TouchableOpacity,
  Dimensions,
  useWindowDimensions,
  Modal,
  I18nManager,
  KeyboardAvoidingView,
  Platform,
  Alert,
  Linking,
  Animated,
  Easing,
  LayoutAnimation,
  Pressable,
  InputAccessoryView,
  BackHandler,
  AccessibilityInfo,
  DevSettings,
  AppState,
} from "react-native";
import {
  BannerAd,
  BannerAdSize,
  TestIds,
  InterstitialAd,
  RewardedAd,
  RewardedAdEventType,
  AdEventType,
  mobileAds,
  AdsConsent,
  AdsConsentPrivacyOptionsRequirementStatus,
} from "react-native-google-mobile-ads";
import { captureRef } from "react-native-view-shot";
import Share from "react-native-share";
import * as StoreReview from "expo-store-review";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { I18n } from "i18n-js";
import { Feather } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { getLocales } from "expo-localization";
import { useFonts } from "expo-font";
import * as SplashScreen from "expo-splash-screen";
import * as Haptics from "expo-haptics";
import * as Application from "expo-application";
import * as Updates from "expo-updates";
import Constants from "expo-constants";
import { StatusBar } from "expo-status-bar";
import {
  SafeAreaProvider,
  useSafeAreaInsets,
} from "react-native-safe-area-context";
import axios from "axios";
import { requestTrackingPermission } from "react-native-tracking-transparency";
import Translations from "./components/languages";
import Currencies from "./components/currencies";
import {
  calculateSplit,
  getShares,
  getSplitWith,
  sumExpenses,
} from "./components/settlement";
import {
  loadDraft,
  loadSavedLists,
  writeDraft,
  writeSavedLists,
} from "./components/savedLists";
import {
  getCachedAdsDisabled,
  getCachedProOverride,
  getDeviceId,
  registerDevice,
} from "./components/deviceRegistry";
import { usePro } from "./components/pro";
import { getRate } from "./components/exchangeRates";
import { createReportPdf } from "./components/pdfReport";
import { flushEvents, startAnalytics, track } from "./components/analytics";
import {
  applyChanges,
  createSharedList,
  denormalize,
  diffLists,
  normalize,
  normalizeServer,
  sameList,
  sharedListLink,
  sharingAvailable,
  tokenFromUrl,
  updateSharedList,
} from "./components/sharedList";

SplashScreen.preventAutoHideAsync();
// The app turns with the device and runs on tablets, so sizes are scaled by
// the screen's short and long sides (the same in either orientation), capped
// so tablets don't get giant text.
const screen = Dimensions.get("window");
const shortSide = Math.min(screen.width, screen.height);
const longSide = Math.max(screen.width, screen.height);
const GuideLineBaseWidth = 414;
const GuideLineBaseHeight = 896;
const horizontalScale = (size) =>
  (Math.min(shortSide, 520) / GuideLineBaseWidth) * size;
const verticalScale = (size) =>
  (Math.min(longSide, 1000) / GuideLineBaseHeight) * size;
// Width of the results card, and of the shared image drawn from it.
const RESULTS_WIDTH = Math.min(shortSide * 0.95, 560);
// The widest content gets on tablets and in landscape.
const CONTENT_MAX_WIDTH = 640;
const moderateScale = (size, factor = 0.5) =>
  size + (horizontalScale(size) - size) * factor;

const PURPLE = "#88209B";
const DANGER = "#E53935";
const GRADIENT = ["#BD1865", "#88209B"];

let { languageCode, currencyCode: localeCurrencyCode } = getLocales()[0];
if (languageCode === "iw") {
  languageCode = "he";
}

const i18n = new I18n(Translations);
i18n.enableFallback = true;
i18n.defaultLocale = "en";
i18n.missingBehavior = "guess";

// The app's language: the device's, unless one was picked in the app (saved
// under LANGUAGE_KEY and applied before the first screen). Hebrew and Arabic
// are laid out right to left, which only takes effect after a reload.
const LANGUAGE_KEY = "appLanguage";
const RTL_LANGUAGES = ["he", "ar"];
const LANGUAGES = [
  { code: "en", name: "English" },
  { code: "ar", name: "العربية" },
  { code: "he", name: "עברית" },
  { code: "es", name: "Español" },
  { code: "fr", name: "Français" },
  { code: "pt", name: "Português" },
  { code: "de", name: "Deutsch" },
  { code: "it", name: "Italiano" },
  { code: "ru", name: "Русский" },
  { code: "tr", name: "Türkçe" },
  { code: "hi", name: "हिन्दी" },
  { code: "zh", name: "中文" },
  { code: "ja", name: "日本語" },
  { code: "ko", name: "한국어" },
].filter((language) => Translations[language.code]);
const supportsLanguage = (code) =>
  Object.prototype.hasOwnProperty.call(Translations, code);
const deviceLanguage = supportsLanguage(languageCode) ? languageCode : "en";
let isRTL = false;
// Android picks a paragraph's direction from its first letter, so a Hebrew
// or Arabic line that starts with "JUBA" would be laid out left to right. A
// leading right-to-left mark keeps it RTL.
let RTL_MARK = "";
const applyLanguage = (code) => {
  i18n.locale = supportsLanguage(code) ? code : deviceLanguage;
  isRTL = RTL_LANGUAGES.includes(i18n.locale);
  RTL_MARK = isRTL ? "\u200f" : "";
};
applyLanguage(deviceLanguage);

const isAndroid = Platform.OS === "android";
const adUnitId = __DEV__
  ? TestIds.ADAPTIVE_BANNER
  : isAndroid
  ? "ca-app-pub-8754599705550429/2706265136"
  : "ca-app-pub-8754599705550429/4186593720";
const adUnitIdInterstitial = __DEV__
  ? TestIds.INTERSTITIAL
  : isAndroid
  ? "ca-app-pub-8754599705550429/7575448434"
  : "ca-app-pub-8754599705550429/2597147010";
// JUBA is used for trips, nights out and shared homes.
const adKeywords = [
  "travel",
  "flights",
  "hotels",
  "vacation",
  "restaurants",
  "budget",
];

// The interstitial before the results is skipped on a device's first
// calculation, and shown at most once every few minutes, because people
// recalculate after every fix.
const FIRST_CALC_DONE_KEY = "firstCalcDone";
const INTERSTITIAL_INTERVAL_MS = 4 * 60 * 1000;
// A shared list is checked for others' changes this often while it's open.
const SHARED_SYNC_MS = 8000;
// The install referrer (which can carry a shared list from the link that led
// to the install) is read once, on the first launch.
const INSTALL_REFERRER_KEY = "installReferrerChecked";
// The "What is JUBA" intro opens by itself only on the first launch.
const INTRO_SEEN_KEY = "introSeen";

const findCurrency = (code) => Currencies.find((item) => item.value === code);
const defaultCurrencyCode = findCurrency(localeCurrencyCode)
  ? localeCurrencyCode
  : "USD";

const inputAccessoryViewID = "uniqueID";
const newId = () =>
  `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;

// Accepts "12", "12.5", "12,50" (comma decimal keyboards) up to 9 digits.
const parseAmount = (text) => {
  const normalized = text.trim().replace(",", ".");
  if (!/^(\d{1,9}(\.\d{0,2})?|\.\d{1,2})$/.test(normalized)) return null;
  const value = parseFloat(normalized);
  return value > 0 ? value : null;
};

const MIN_SHARES = 0.5;
const MAX_SHARES = 20;
const formatShares = (shares) =>
  shares.toLocaleString(undefined, { maximumFractionDigits: 1 });

const formatAmount = (amount) =>
  amount.toLocaleString(undefined, {
    minimumFractionDigits: Number.isInteger(amount) ? 0 : 2,
    maximumFractionDigits: 2,
  });

const PLAY_STORE_URL =
  "https://play.google.com/store/apps/details?id=com.gigtunetry.JUBA";
const APP_STORE_URL = "https://apps.apple.com/app/id6502645038";
const PRIVACY_POLICY_URL = "https://juba-backend.vercel.app/privacy";

// Store links for shared messages. The Play link carries a UTM referrer, so
// installs that came from shares show up in Play Console acquisition reports.
const shareStoreLinks = (campaign) => {
  const referrer = encodeURIComponent(
    `utm_source=juba_app&utm_medium=share&utm_campaign=${campaign}`
  );
  return `Android: ${PLAY_STORE_URL}&referrer=${referrer}`;
};

// Asks for a store review after the user's second share, at most once in
// REVIEW_INTERVAL_MS. The stores also limit how often the dialog appears.
const SHARE_COUNT_KEY = "shareCount";
const REVIEW_REQUESTED_AT_KEY = "reviewRequestedAt";
const REVIEW_INTERVAL_MS = 90 * 24 * 60 * 60 * 1000;
const DEVICE_SYNC_MS = 2 * 60 * 1000;
const maybeRequestReview = async () => {
  try {
    const shareCount = Number(await AsyncStorage.getItem(SHARE_COUNT_KEY)) || 0;
    const requestedAt =
      Number(await AsyncStorage.getItem(REVIEW_REQUESTED_AT_KEY)) || 0;
    if (shareCount < 2 || Date.now() - requestedAt < REVIEW_INTERVAL_MS) return;
    if (!(await StoreReview.hasAction())) return;
    await AsyncStorage.setItem(REVIEW_REQUESTED_AT_KEY, String(Date.now()));
    await StoreReview.requestReview();
  } catch (error) {
    console.log("Error requesting review:", error);
  }
};

const countShare = async () => {
  try {
    const shareCount = Number(await AsyncStorage.getItem(SHARE_COUNT_KEY)) || 0;
    await AsyncStorage.setItem(SHARE_COUNT_KEY, String(shareCount + 1));
  } catch (error) {
    console.log("Error counting share:", error);
  }
};

// Returns "mustUpdate" when the major/minor version is behind, and
// "recommendToUpdate" when only the patch version is behind.
function getUpdateStatus(currentVersion, latestVersion) {
  const current = currentVersion.split(".").map(Number);
  const latest = latestVersion.split(".").map(Number);
  for (let i = 0; i < 2; i++) {
    const currentPart = current[i] || 0;
    const latestPart = latest[i] || 0;
    if (currentPart !== latestPart) {
      return currentPart < latestPart ? "mustUpdate" : "noUpdate";
    }
  }
  return (current[2] || 0) < (latest[2] || 0) ? "recommendToUpdate" : "noUpdate";
}

const reloadApp = () => {
  if (__DEV__) {
    DevSettings.reload();
  } else {
    Updates.reloadAsync().catch((error) =>
      console.log("Error reloading the app:", error)
    );
  }
};

const showUpdateAlert = (title, message, mandatory) => {
  const openStore = () => {
    const link = Platform.OS === "ios" ? APP_STORE_URL : PLAY_STORE_URL;
    Linking.openURL(link).catch((err) =>
      console.error("An error occurred", err)
    );
  };
  const buttons = [{ text: i18n.t("updateButton"), onPress: openStore }];
  if (!mandatory) buttons.unshift({ text: i18n.t("laterButton"), style: "cancel" });
  Alert.alert(title, message, buttons, { cancelable: false });
};

function useShake() {
  const translateX = useRef(new Animated.Value(0)).current;
  const shake = useCallback(() => {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(
      () => {}
    );
    translateX.setValue(0);
    Animated.sequence(
      [10, -10, 8, -8, 4, 0].map((toValue) =>
        Animated.timing(translateX, {
          toValue,
          duration: 50,
          useNativeDriver: true,
        })
      )
    ).start();
  }, [translateX]);
  return [{ transform: [{ translateX }] }, shake];
}

// A short message at the bottom of the screen. With an action (such as
// "Undo") it stays a little longer and shows a button.
function useToast() {
  const [message, setMessage] = useState(null);
  const [action, setAction] = useState(null);
  const opacity = useRef(new Animated.Value(0)).current;
  const translateY = useRef(new Animated.Value(20)).current;
  const timer = useRef(null);
  const hide = useCallback(() => {
    clearTimeout(timer.current);
    Animated.parallel([
      Animated.timing(opacity, {
        toValue: 0,
        duration: 200,
        useNativeDriver: true,
      }),
      Animated.timing(translateY, {
        toValue: 20,
        duration: 200,
        useNativeDriver: true,
      }),
    ]).start(({ finished }) => {
      if (!finished) return;
      setMessage(null);
      setAction(null);
    });
  }, [opacity, translateY]);
  const show = useCallback(
    (text, nextAction = null) => {
      clearTimeout(timer.current);
      setMessage(text);
      setAction(nextAction);
      Animated.parallel([
        Animated.timing(opacity, {
          toValue: 1,
          duration: 150,
          useNativeDriver: true,
        }),
        Animated.spring(translateY, {
          toValue: 0,
          friction: 7,
          useNativeDriver: true,
        }),
      ]).start();
      timer.current = setTimeout(hide, nextAction ? 4000 : 1800);
    },
    [opacity, translateY, hide]
  );
  useEffect(() => () => clearTimeout(timer.current), []);
  return { message, action, opacity, translateY, show, hide };
}

const AppText = ({ style, ...props }) => (
  <Text allowFontScaling={false} style={[styles.text, style]} {...props} />
);

const AppInput = forwardRef(({ style, ...props }, ref) => (
  <TextInput
    ref={ref}
    allowFontScaling={false}
    placeholderTextColor="#707070"
    inputAccessoryViewID={
      Platform.OS === "ios" ? inputAccessoryViewID : undefined
    }
    style={[styles.input, style]}
    {...props}
  />
));

// Animates the layout change caused by the next state update: rows that are
// removed fade out and the rows below slide into place.
const animateNextLayout = () => {
  try {
    LayoutAnimation.configureNext({
      duration: 220,
      update: { type: LayoutAnimation.Types.easeInEaseOut },
      delete: {
        type: LayoutAnimation.Types.easeInEaseOut,
        property: LayoutAnimation.Properties.opacity,
      },
    });
  } catch (error) {
    console.log("Error animating layout:", error);
  }
};

// Shrinks slightly while pressed and springs back, like a physical button.
const PressScale = ({ onPress, style, innerStyle, disabled, children, ...props }) => {
  const scale = useRef(new Animated.Value(1)).current;
  const springTo = (toValue) =>
    Animated.spring(scale, {
      toValue,
      speed: 40,
      bounciness: toValue === 1 ? 8 : 0,
      useNativeDriver: true,
    }).start();
  return (
    <Pressable
      onPress={onPress}
      onPressIn={() => springTo(0.95)}
      onPressOut={() => springTo(1)}
      disabled={disabled}
      style={style}
      {...props}
    >
      <Animated.View style={[innerStyle, { transform: [{ scale }] }]}>
        {children}
      </Animated.View>
    </Pressable>
  );
};

// Fades and slides its content in when it first appears.
const FadeIn = ({ delay = 0, from = 10, animate = true, style, children }) => {
  const progress = useRef(new Animated.Value(animate ? 0 : 1)).current;
  useEffect(() => {
    if (!animate) return;
    Animated.timing(progress, {
      toValue: 1,
      duration: 260,
      delay,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, []);
  return (
    <Animated.View
      style={[
        style,
        {
          opacity: progress,
          transform: [
            {
              translateY: progress.interpolate({
                inputRange: [0, 1],
                outputRange: [from, 0],
              }),
            },
          ],
        },
      ]}
    >
      {children}
    </Animated.View>
  );
};

// A money amount that counts up from zero when it appears.
const CountUp = ({ value, format, style, animate = true }) => {
  const [shown, setShown] = useState(animate ? 0 : value);
  useEffect(() => {
    if (!animate) {
      setShown(value);
      return;
    }
    const progress = new Animated.Value(0);
    const id = progress.addListener(({ value: current }) =>
      setShown(Math.round(current * 100) / 100)
    );
    Animated.timing(progress, {
      toValue: value,
      duration: 700,
      delay: 150,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    }).start(() => setShown(value));
    return () => {
      progress.stopAnimation();
      progress.removeListener(id);
    };
  }, [value, animate]);
  return <AppText style={style}>{format(shown)}</AppText>;
};

// Springs its content in from a smaller size.
const PopIn = ({ animate = true, children }) => {
  const scale = useRef(new Animated.Value(animate ? 0.5 : 1)).current;
  useEffect(() => {
    if (!animate) return;
    Animated.spring(scale, {
      toValue: 1,
      friction: 5,
      tension: 90,
      useNativeDriver: true,
    }).start();
  }, []);
  return (
    <Animated.View style={{ transform: [{ scale }] }}>{children}</Animated.View>
  );
};

const GradientButton = ({ title, icon, onPress, style, small, disabled }) => (
  <PressScale onPress={onPress} style={style} disabled={disabled}>
    <LinearGradient
      colors={GRADIENT}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 0 }}
      style={[styles.button, small && styles.buttonSmall, disabled && styles.disabled]}
    >
      {icon ? (
        <Feather
          name={icon}
          size={small ? 16 : 18}
          color="white"
          style={title ? styles.buttonIcon : null}
        />
      ) : null}
      {title ? (
        <AppText
          style={[styles.buttonText, small && styles.buttonTextSmall]}
          numberOfLines={1}
        >
          {title}
        </AppText>
      ) : null}
    </LinearGradient>
  </PressScale>
);

const OutlineButton = ({ title, icon, onPress, style, small, danger }) => {
  const color = danger ? DANGER : PURPLE;
  return (
    <PressScale
      onPress={onPress}
      style={style}
      innerStyle={[
        styles.button,
        styles.outlineButton,
        small && styles.buttonSmall,
        danger && styles.dangerButton,
      ]}
    >
      {icon ? (
        <Feather
          name={icon}
          size={small ? 16 : 18}
          color={color}
          style={title ? styles.buttonIcon : null}
        />
      ) : null}
      {title ? (
        <AppText
          style={[
            styles.buttonText,
            styles.outlineButtonText,
            { color },
            small && styles.buttonTextSmall,
          ]}
          numberOfLines={1}
        >
          {title}
        </AppText>
      ) : null}
    </PressScale>
  );
};

const ToolbarButton = ({ icon, label, onPress }) => (
  <TouchableOpacity onPress={onPress} style={styles.toolbarButton}>
    <Feather name={icon} size={22} color={PURPLE} />
    <AppText style={styles.toolbarButtonText} numberOfLines={2}>
      {label}
    </AppText>
  </TouchableOpacity>
);

// Each friend gets their own color (picked from their name, so it is the same
// on every screen) and their initials.
const AVATAR_GRADIENTS = [
  ["#BD1865", "#88209B"],
  ["#FF7043", "#E64A19"],
  ["#26A69A", "#00796B"],
  ["#42A5F5", "#3949AB"],
  ["#AB47BC", "#6A1B9A"],
  ["#66BB6A", "#2E7D32"],
  ["#FFA726", "#EF6C00"],
  ["#EC407A", "#AD1457"],
  ["#5C6BC0", "#283593"],
  ["#8D6E63", "#5D4037"],
];
const avatarGradient = (name = "") => {
  let hash = 0;
  for (const char of name.toLocaleLowerCase()) {
    hash = (hash * 31 + char.codePointAt(0)) | 0;
  }
  return AVATAR_GRADIENTS[Math.abs(hash) % AVATAR_GRADIENTS.length];
};
const initials = (name = "") => {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const first = (word) => Array.from(word)[0] ?? "";
  if (words.length === 0) return "?";
  const letters =
    words.length > 1 ? first(words[0]) + first(words[words.length - 1]) : first(words[0]);
  return letters.toLocaleUpperCase();
};

const Avatar = ({ name, size = 32 }) => (
  <LinearGradient
    colors={avatarGradient(name)}
    start={{ x: 0, y: 0 }}
    end={{ x: 1, y: 1 }}
    style={[
      styles.avatar,
      { width: size, height: size, borderRadius: size / 2 },
    ]}
  >
    <Text
      allowFontScaling={false}
      style={[styles.avatarText, { fontSize: size * (initials(name).length > 1 ? 0.36 : 0.44) }]}
    >
      {initials(name)}
    </Text>
  </LinearGradient>
);

const CardHeader = ({ title, description }) => (
  <View style={styles.cardHeader}>
    <AppText style={styles.cardTitle}>{title}</AppText>
    <AppText style={styles.cardDescription}>{description}</AppText>
  </View>
);

const ErrorText = ({ message, style }) =>
  message ? (
    <Animated.View style={style}>
      <AppText style={styles.errorText}>{message}</AppText>
    </Animated.View>
  ) : null;


const PRO_FEATURES = [
  { icon: "slash", title: "proNoAdsTitle", desc: "proNoAdsDesc" },
  { icon: "globe", title: "proCurrencyTitle", desc: "proCurrencyDesc" },
  { icon: "file-text", title: "proPdfTitle", desc: "proPdfDesc" },
  { icon: "users", title: "proSplitTitle", desc: "proSplitDesc" },
  { icon: "heart", title: "proSupportTitle", desc: "proSupportDesc" },
];

// Picks the app's language. "system" follows the device's language.
const LanguagePickerModal = ({ visible, selected, onSelect, onClose }) => {
  const insets = useSafeAreaInsets();
  const options = [
    {
      code: "system",
      name: i18n.t("systemLanguage"),
      detail: LANGUAGES.find((language) => language.code === deviceLanguage)?.name,
    },
    ...LANGUAGES,
  ];
  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={onClose}
    >
      <View style={styles.sheetOverlay}>
        <Pressable style={styles.flex} onPress={onClose} />
        <View style={[styles.sheet, { paddingBottom: insets.bottom + 8 }]}>
          <View style={styles.sheetHandle} />
          <View style={styles.sheetHeader}>
            <AppText style={styles.sheetTitle}>{i18n.t("languageTitle")}</AppText>
            <TouchableOpacity onPress={onClose} hitSlop={10}>
              <Feather name="x" size={24} color="#616161" />
            </TouchableOpacity>
          </View>
          <ScrollView style={styles.currencyList}>
            {options.map((option) => {
              const active = option.code === selected;
              return (
                <TouchableOpacity
                  key={option.code}
                  onPress={() => onSelect(option.code)}
                  activeOpacity={0.6}
                  style={[styles.currencyRow, active && styles.currencyRowActive]}
                >
                  <Feather
                    name={option.code === "system" ? "smartphone" : "globe"}
                    size={20}
                    color={active ? PURPLE : "#9E9E9E"}
                    style={styles.languageIcon}
                  />
                  <View style={styles.flex}>
                    <Text allowFontScaling={false} style={styles.languageName}>
                      {option.name}
                    </Text>
                    {option.detail ? (
                      <Text allowFontScaling={false} style={styles.currencyCode}>
                        {option.detail}
                      </Text>
                    ) : null}
                  </View>
                  {active ? (
                    <Feather name="check-circle" size={20} color={PURPLE} />
                  ) : null}
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
};

// The opening animation. It starts exactly like the native splash screen
// (the logo on white), then the logo bounces, a purple circle opens out from
// it, the letters of JUBA drop in, and it all fades to reveal the app.
const INTRO_LETTERS = ["J", "U", "B", "A"];
const LaunchIntro = ({ onDone }) => {
  const logo = useRef(new Animated.Value(0)).current;
  const circle = useRef(new Animated.Value(0)).current;
  const letters = useRef(INTRO_LETTERS.map(() => new Animated.Value(0))).current;
  const fade = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    let animation = null;
    let cancelled = false;
    AccessibilityInfo.isReduceMotionEnabled()
      .catch(() => false)
      .then((reduceMotion) => {
        if (cancelled) return;
        if (reduceMotion) {
          animation = Animated.timing(fade, {
            toValue: 0,
            duration: 200,
            useNativeDriver: true,
          });
        } else {
          animation = Animated.sequence([
            Animated.parallel([
              Animated.spring(logo, {
                toValue: 1,
                friction: 4,
                tension: 70,
                useNativeDriver: true,
              }),
              Animated.timing(circle, {
                toValue: 1,
                duration: 480,
                delay: 180,
                easing: Easing.out(Easing.cubic),
                useNativeDriver: true,
              }),
              Animated.stagger(
                70,
                letters.map((letter) =>
                  Animated.spring(letter, {
                    toValue: 1,
                    friction: 5,
                    tension: 90,
                    delay: 300,
                    useNativeDriver: true,
                  })
                )
              ),
            ]),
            Animated.timing(fade, {
              toValue: 0,
              duration: 280,
              easing: Easing.in(Easing.quad),
              useNativeDriver: true,
            }),
          ]);
        }
        animation.start(() => onDone());
      });
    return () => {
      cancelled = true;
      animation?.stop();
    };
  }, []);
  const circleSize = longSide * 2.4;
  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.intro,
        {
          opacity: fade,
          transform: [
            {
              scale: fade.interpolate({ inputRange: [0, 1], outputRange: [1.08, 1] }),
            },
          ],
        },
      ]}
    >
      <Animated.View
        style={{
          position: "absolute",
          width: circleSize,
          height: circleSize,
          borderRadius: circleSize / 2,
          overflow: "hidden",
          transform: [{ scale: circle }],
        }}
      >
        <LinearGradient
          colors={GRADIENT}
          start={{ x: 0.2, y: 0.2 }}
          end={{ x: 0.8, y: 0.8 }}
          style={styles.flex}
        />
      </Animated.View>
      <Animated.View
        style={[
          styles.introLogo,
          {
            transform: [
              {
                scale: logo.interpolate({
                  inputRange: [0, 0.5, 1],
                  outputRange: [1, 1.3, 1],
                }),
              },
              {
                rotate: logo.interpolate({
                  inputRange: [0, 0.5, 1],
                  outputRange: ["0deg", "-12deg", "0deg"],
                }),
              },
            ],
          },
        ]}
      >
        <Image
          source={require("./assets/icon-apple.png")}
          style={styles.introLogoImage}
        />
      </Animated.View>
      <View style={styles.introLetters}>
        {INTRO_LETTERS.map((char, index) => (
          <Animated.Text
            key={char}
            allowFontScaling={false}
            style={[
              styles.introLetter,
              {
                opacity: letters[index],
                transform: [
                  {
                    translateY: letters[index].interpolate({
                      inputRange: [0, 1],
                      outputRange: [-40, 0],
                    }),
                  },
                  {
                    scale: letters[index].interpolate({
                      inputRange: [0, 1],
                      outputRange: [0.4, 1],
                    }),
                  },
                ],
              },
            ]}
          >
            {char}
          </Animated.Text>
        ))}
      </View>
    </Animated.View>
  );
};

// Under the steps: an invitation to edit the list together, or, once it is
// shared, its sync status with buttons to invite more friends or stop.
const SHARED_STATUS_TEXT = {
  synced: "sharedSynced",
  syncing: "sharedSyncing",
  offline: "sharedOffline",
};
const SharedListBar = ({ visible, shared, status, busy, onShare, onStop }) => {
  if (!visible) return null;
  if (!shared) {
    return (
      <FadeIn style={styles.sharedWrap}>
        <PressScale onPress={onShare} disabled={busy} innerStyle={styles.sharedCta}>
          <LinearGradient
            colors={GRADIENT}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.sharedCtaIcon}
          >
            <Feather name={busy ? "loader" : "link"} size={18} color="white" />
          </LinearGradient>
          <View style={styles.flex}>
            <AppText style={styles.sharedCtaTitle} numberOfLines={1}>
              {i18n.t("shareListButton")}
            </AppText>
            <AppText style={styles.sharedCtaDesc} numberOfLines={2}>
              {i18n.t("shareListDesc")}
            </AppText>
          </View>
          <Feather
            name={isRTL ? "chevron-left" : "chevron-right"}
            size={20}
            color={PURPLE}
          />
        </PressScale>
      </FadeIn>
    );
  }
  return (
    <FadeIn style={[styles.sharedWrap, styles.sharedBar]}>
      <View
        style={[
          styles.sharedDot,
          status === "syncing" && styles.sharedDotSyncing,
          status === "offline" && styles.sharedDotOffline,
        ]}
      />
      <View style={styles.flex}>
        <AppText style={styles.sharedBarTitle} numberOfLines={1}>
          {i18n.t("sharedListLabel")}
        </AppText>
        <AppText style={styles.sharedBarStatus} numberOfLines={1}>
          {i18n.t(SHARED_STATUS_TEXT[status] ?? "sharedSynced")}
        </AppText>
      </View>
      <GradientButton
        small
        icon="user-plus"
        title={i18n.t("inviteButton")}
        onPress={onShare}
      />
      <TouchableOpacity
        onPress={onStop}
        hitSlop={10}
        accessibilityLabel={i18n.t("stopSharing")}
        style={styles.sharedBarMore}
      >
        <Feather name="more-vertical" size={20} color="#757575" />
      </TouchableOpacity>
    </FadeIn>
  );
};

// A small "PRO" tag next to features that need Pro.
const ProBadge = () => (
  <View style={styles.proBadge}>
    <Feather name="lock" size={10} color="white" />
    <AppText style={styles.proBadgeText}>PRO</AppText>
  </View>
);

// Invites free users to Pro under the results. Hidden until the store returns
// the product, so it never offers something that can't be bought.
const ProCard = ({ price, onPress }) => (
  <FadeIn delay={600} style={styles.proPromo}>
    <View style={styles.proPromoIcon}>
      <Feather name="star" size={20} color="white" />
    </View>
    <View style={styles.flex}>
      <AppText style={styles.proPromoTitle}>
        {RTL_MARK + i18n.t("proCardTitle")}
      </AppText>
      <AppText style={styles.proPromoDesc}>
        {RTL_MARK + i18n.t("proCardDesc", { price })}
      </AppText>
    </View>
    <GradientButton small title={i18n.t("proCardButton")} onPress={onPress} />
  </FadeIn>
);

const ProModal = ({
  visible,
  isPro,
  price,
  buying,
  onBuy,
  onRestore,
  canWatchAd,
  onWatchAd,
  onClose,
}) => (
  <Modal
    visible={visible}
    transparent
    animationType="slide"
    statusBarTranslucent
    navigationBarTranslucent
    onRequestClose={onClose}
  >
    <View style={styles.modalOverlay}>
      {visible ? (
        <View style={styles.proSheet}>
          <LinearGradient
            colors={GRADIENT}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.proHeader}
          >
            <TouchableOpacity
              onPress={onClose}
              hitSlop={12}
              style={styles.proClose}
            >
              <Feather name="x" size={24} color="white" />
            </TouchableOpacity>
            <PopIn>
              <View style={styles.proStar}>
                <Feather name="star" size={30} color={PURPLE} />
              </View>
            </PopIn>
            <AppText style={styles.proTitle}>{i18n.t("proTitle")}</AppText>
            <AppText style={styles.proSubtitle}>
              {i18n.t(isPro ? "proActiveDesc" : "proSubtitle")}
            </AppText>
          </LinearGradient>
          <ScrollView contentContainerStyle={styles.proBody}>
            {PRO_FEATURES.map((feature, index) => (
              <FadeIn
                key={feature.icon}
                delay={120 + index * 70}
                style={styles.proFeature}
              >
                <View style={styles.proFeatureIcon}>
                  <Feather name={feature.icon} size={20} color={PURPLE} />
                </View>
                <View style={styles.flex}>
                  <AppText style={styles.proFeatureTitle}>
                    {i18n.t(feature.title)}
                  </AppText>
                  <AppText style={styles.mutedText}>
                    {i18n.t(feature.desc)}
                  </AppText>
                </View>
                {isPro ? (
                  <Feather name="check-circle" size={20} color="#2E7D32" />
                ) : null}
              </FadeIn>
            ))}
            {isPro ? (
              <View style={styles.proActiveBox}>
                <AppText style={styles.proActiveText}>
                  {i18n.t("proActive")}
                </AppText>
              </View>
            ) : (
              <>
                <GradientButton
                  icon="star"
                  title={
                    price
                      ? i18n.t("proBuyButton", { price })
                      : i18n.t("proTitle")
                  }
                  onPress={onBuy}
                  disabled={!price || buying}
                  style={styles.fullWidthButton}
                />
                {price ? null : (
                  <AppText style={styles.proUnavailable}>
                    {i18n.t("proUnavailable")}
                  </AppText>
                )}
                {canWatchAd ? (
                  <OutlineButton
                    small
                    icon="play-circle"
                    title={i18n.t("proWatchAd")}
                    onPress={onWatchAd}
                    style={styles.fullWidthButton}
                  />
                ) : null}
                <TouchableOpacity
                  onPress={onRestore}
                  hitSlop={8}
                  style={styles.proRestore}
                >
                  <AppText style={styles.proRestoreText}>
                    {i18n.t("proRestore")}
                  </AppText>
                </TouchableOpacity>
              </>
            )}
          </ScrollView>
        </View>
      ) : null}
    </View>
  </Modal>
);

// Currency names come from components/currencies.js labels like
// "🇮🇱 Israeli New Shekel (ILS)".
const CURRENCY_ITEMS = Currencies.map((item) => {
  const [flag, ...words] = item.label.split(" ");
  return {
    code: item.value,
    symbol: item.symbol,
    flag,
    name: words.join(" ").replace(/\s*\([A-Z]{3}\)$/, ""),
  };
});
const currencyItem = (code) => CURRENCY_ITEMS.find((item) => item.code === code);
// Local names for common currencies, so searching "שקל" or "dólar" works.
const CURRENCY_ALIASES = {
  ILS: "שקל ש\"ח shekel",
  USD: "דולר dollar dólar dollaro доллар",
  EUR: "אירו יורו euro евро",
  GBP: "פאונד לירה שטרלינג pound sterling livre",
  JPY: "ין yen 円",
  CHF: "פרנק franc franken",
  CAD: "דולר קנדי",
  AUD: "דולר אוסטרלי",
  THB: "בהט baht",
  TRY: "לירה טורקית lira",
  INR: "רופי rupee रुपया",
  RUB: "רובל рубль ruble",
};
const POPULAR_CURRENCIES = [
  ...new Set([defaultCurrencyCode, "USD", "EUR", "GBP", "ILS", "JPY"]),
].filter((code) => currencyItem(code));

// A bottom sheet for picking a currency: quick picks for common currencies,
// then a searchable list of all of them. Used for the list's currency and,
// in Pro, for a single expense's currency.
const CurrencyPickerModal = ({
  visible,
  title,
  hint,
  selected,
  showAttribution,
  onSelect,
  onClose,
}) => {
  const insets = useSafeAreaInsets();
  const [query, setQuery] = useState("");
  const items = useMemo(() => {
    const search = query.trim().toLocaleLowerCase();
    if (!search) return CURRENCY_ITEMS;
    return CURRENCY_ITEMS.filter((item) =>
      `${item.code} ${item.name} ${item.symbol} ${CURRENCY_ALIASES[item.code] ?? ""}`
        .toLocaleLowerCase()
        .includes(search)
    );
  }, [query]);
  const close = () => {
    setQuery("");
    onClose();
  };
  const pick = (code) => {
    Haptics.selectionAsync().catch(() => {});
    setQuery("");
    onSelect(code);
  };
  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={close}
    >
      <KeyboardAvoidingView behavior="padding" style={styles.sheetOverlay}>
        <Pressable style={styles.flex} onPress={close} />
        <View style={[styles.sheet, { paddingBottom: insets.bottom + 8 }]}>
          <View style={styles.sheetHandle} />
          <View style={styles.sheetHeader}>
            <AppText style={styles.sheetTitle}>{title}</AppText>
            <TouchableOpacity onPress={close} hitSlop={10}>
              <Feather name="x" size={24} color="#616161" />
            </TouchableOpacity>
          </View>
          {hint ? <AppText style={styles.sheetHint}>{hint}</AppText> : null}
          <View style={styles.searchBox}>
            <Feather name="search" size={18} color="#9E9E9E" />
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder={i18n.t("searchCurrency")}
              placeholderTextColor="#9E9E9E"
              allowFontScaling={false}
              maxLength={25}
              autoCorrect={false}
              style={[styles.searchInput, isRTL ? styles.inputRTL : null]}
            />
            {query ? (
              <TouchableOpacity onPress={() => setQuery("")} hitSlop={10}>
                <Feather name="x-circle" size={18} color="#9E9E9E" />
              </TouchableOpacity>
            ) : null}
          </View>
          <FlatList
            data={items}
            keyExtractor={(item) => item.code}
            keyboardShouldPersistTaps="handled"
            style={styles.currencyList}
            ListHeaderComponent={
              query ? null : (
                <>
                  <AppText style={styles.sheetSection}>
                    {i18n.t("popularCurrencies")}
                  </AppText>
                  <View style={styles.popularGrid}>
                    {POPULAR_CURRENCIES.map((code) => {
                      const item = currencyItem(code);
                      const active = code === selected;
                      return (
                        <PressScale
                          key={code}
                          onPress={() => pick(code)}
                          style={styles.popularCell}
                          innerStyle={[
                            styles.popularChip,
                            active && styles.popularChipActive,
                          ]}
                        >
                          <Text allowFontScaling={false} style={styles.popularFlag}>
                            {item.flag}
                          </Text>
                          <AppText
                            style={[styles.popularCode, active && styles.popularCodeActive]}
                          >
                            {code}
                          </AppText>
                          <AppText style={styles.popularSymbol}>{item.symbol}</AppText>
                        </PressScale>
                      );
                    })}
                  </View>
                  <AppText style={styles.sheetSection}>
                    {i18n.t("allCurrencies")}
                  </AppText>
                </>
              )
            }
            ListEmptyComponent={
              <AppText style={styles.emptyText}>{i18n.t("noCurrencyFound")}</AppText>
            }
            renderItem={({ item }) => {
              const active = item.code === selected;
              return (
                <TouchableOpacity
                  onPress={() => pick(item.code)}
                  activeOpacity={0.6}
                  style={[styles.currencyRow, active && styles.currencyRowActive]}
                >
                  <Text allowFontScaling={false} style={styles.currencyFlag}>
                    {item.flag}
                  </Text>
                  <View style={styles.flex}>
                    <AppText style={styles.currencyName} numberOfLines={1}>
                      {item.name}
                    </AppText>
                    <AppText style={styles.currencyCode}>{item.code}</AppText>
                  </View>
                  <AppText style={styles.currencySymbol}>{item.symbol}</AppText>
                  {active ? (
                    <Feather
                      name="check-circle"
                      size={20}
                      color={PURPLE}
                      style={styles.currencyCheck}
                    />
                  ) : null}
                </TouchableOpacity>
              );
            }}
          />
          {showAttribution ? (
            <TouchableOpacity
              onPress={() =>
                Linking.openURL("https://www.exchangerate-api.com").catch(() => {})
              }
            >
              <AppText style={styles.ratesAttribution}>
                {i18n.t("ratesAttribution")}
              </AppText>
            </TouchableOpacity>
          ) : null}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
};

const ToastView = ({ toast, bottom }) =>
  toast.message ? (
    <Animated.View
      pointerEvents={toast.action ? "box-none" : "none"}
      style={[
        styles.toast,
        toast.action && styles.toastWithAction,
        {
          opacity: toast.opacity,
          transform: [{ translateY: toast.translateY }],
          bottom,
        },
      ]}
    >
      <AppText style={styles.toastText}>{toast.message}</AppText>
      {toast.action ? (
        <TouchableOpacity
          onPress={() => {
            toast.hide();
            toast.action.onPress();
          }}
          hitSlop={10}
          style={styles.toastAction}
        >
          <AppText style={styles.toastActionText}>{toast.action.label}</AppText>
        </TouchableOpacity>
      ) : null}
    </Animated.View>
  ) : null;

// The line between two steps fills with color when the step is reached.
const StepLine = ({ filled }) => {
  const progress = useRef(new Animated.Value(filled ? 1 : 0)).current;
  useEffect(() => {
    Animated.timing(progress, {
      toValue: filled ? 1 : 0,
      duration: 350,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    }).start();
  }, [filled]);
  return (
    <View style={styles.stepLine}>
      <Animated.View
        style={[
          styles.stepLineFill,
          {
            width: progress.interpolate({
              inputRange: [0, 1],
              outputRange: ["0%", "100%"],
            }),
          },
        ]}
      />
    </View>
  );
};

// The active step's circle pops in when it becomes active.
const StepCircle = ({ active, done, number }) => {
  const scale = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (!active) return;
    scale.setValue(0.6);
    Animated.spring(scale, {
      toValue: 1,
      friction: 4,
      tension: 120,
      useNativeDriver: true,
    }).start();
  }, [active]);
  if (!active && !done) {
    return (
      <View style={[styles.stepCircle, styles.stepCircleInactive]}>
        <AppText style={styles.stepNumber}>{number}</AppText>
      </View>
    );
  }
  return (
    <Animated.View style={{ transform: [{ scale }] }}>
      <LinearGradient colors={GRADIENT} style={styles.stepCircle}>
        {done ? (
          <Feather name="check" size={16} color="white" />
        ) : (
          <AppText style={styles.stepNumberActive}>{number}</AppText>
        )}
      </LinearGradient>
    </Animated.View>
  );
};

// Slides a wizard step in from the side it comes from.
const StepTransition = ({ direction, children }) => {
  const progress = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(progress, {
      toValue: 1,
      duration: 280,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, []);
  // Forward comes from the end side: the right in LTR, the left in RTL.
  const offset = direction * (isRTL ? -40 : 40);
  return (
    <Animated.View
      style={{
        opacity: progress,
        transform: [
          {
            translateX: progress.interpolate({
              inputRange: [0, 1],
              outputRange: [offset, 0],
            }),
          },
        ],
      }}
    >
      {children}
    </Animated.View>
  );
};

const StepIndicator = ({ currentStep, onStepPress }) => {
  const steps = [
    { number: 1, label: i18n.t("stepFriends") },
    { number: 2, label: i18n.t("stepExpenses") },
    { number: 3, label: i18n.t("stepParticipants") },
  ];
  return (
    <View style={styles.stepIndicator}>
      {steps.map((step, index) => {
        const active = step.number === currentStep;
        const done = step.number < currentStep;
        return (
          <React.Fragment key={step.number}>
            {index > 0 ? <StepLine filled={active || done} /> : null}
            <TouchableOpacity
              disabled={!done}
              onPress={() => onStepPress(step.number)}
              style={styles.stepItem}
            >
              <StepCircle active={active} done={done} number={step.number} />
              <AppText
                style={[styles.stepLabel, active && styles.stepLabelActive]}
                numberOfLines={1}
              >
                {step.label}
              </AppText>
            </TouchableOpacity>
          </React.Fragment>
        );
      })}
    </View>
  );
};

const SaveListModal = ({
  visible,
  name,
  onChangeName,
  error,
  shakeStyle,
  onSave,
  onClose,
}) => (
  <Modal
    visible={visible}
    transparent
    animationType="fade"
    statusBarTranslucent
    navigationBarTranslucent
    onRequestClose={onClose}
  >
    <KeyboardAvoidingView behavior="padding" style={styles.modalOverlay}>
      <View style={styles.dialogCard}>
        <AppText style={styles.dialogTitle}>{i18n.t("saveListTitle")}</AppText>
        <AppText style={styles.cardDescription}>
          {i18n.t("saveListDesc")}
        </AppText>
        <Animated.View style={[styles.inputRow, shakeStyle]}>
          <AppInput
            value={name}
            onChangeText={onChangeName}
            placeholder={i18n.t("saveListPlaceholder")}
            maxLength={40}
            autoFocus
            returnKeyType="done"
            onSubmitEditing={onSave}
            style={isRTL ? styles.inputRTL : null}
          />
        </Animated.View>
        <ErrorText message={error} />
        <View style={styles.dialogButtonsRow}>
          <OutlineButton
            title={i18n.t("cancelButton")}
            onPress={onClose}
            style={styles.flexButton}
          />
          <GradientButton
            icon="save"
            title={i18n.t("saveButton")}
            onPress={onSave}
            style={styles.flexButton}
          />
        </View>
      </View>
    </KeyboardAvoidingView>
  </Modal>
);

// Multi-select chips for choosing who shares an expense.
const SplitChips = ({ friends, selectedIds, onToggle }) => (
  <View style={styles.chipsRow}>
    {friends.map((friend) => {
      const selected = selectedIds.includes(friend.id);
      return (
        <TouchableOpacity
          key={friend.id}
          onPress={() => onToggle(friend.id)}
          style={[
            styles.chip,
            styles.splitChip,
            selected ? styles.splitChipSelected : styles.chipUnselected,
          ]}
        >
          <Feather
            name={selected ? "check-square" : "square"}
            size={16}
            color={selected ? PURPLE : "#9E9E9E"}
          />
          <AppText style={styles.splitChipText} numberOfLines={1}>
            {friend.name}
          </AppText>
        </TouchableOpacity>
      );
    })}
  </View>
);

// Edits an expense: its payer, amount, description and who shares it.
const ExpenseEditorModal = ({
  edit,
  isPro,
  onLockedSplit,
  friends,
  currencySymbol,
  onChange,
  onToggle,
  onSelectAll,
  error,
  shakeStyle,
  onSave,
  onDelete,
  onClose,
}) => (
  <Modal
    visible={!!edit}
    transparent
    animationType="fade"
    statusBarTranslucent
    navigationBarTranslucent
    onRequestClose={onClose}
  >
    <KeyboardAvoidingView behavior="padding" style={styles.modalOverlay}>
      {edit ? (
        <View style={[styles.dialogCard, styles.editorCard]}>
          <ScrollView keyboardShouldPersistTaps="handled">
            <AppText style={styles.dialogTitle}>
              {i18n.t("editExpenseTitle")}
            </AppText>
            <AppText style={styles.fieldLabel}>{i18n.t("whoPaid")}</AppText>
            <View style={styles.chipsRow}>
              {friends.map((friend) => {
                const selected = friend.id === edit.payerId;
                return (
                  <TouchableOpacity
                    key={friend.id}
                    onPress={() => onChange({ payerId: friend.id })}
                    style={[
                      styles.chip,
                      selected ? styles.splitChipSelected : styles.chipUnselected,
                    ]}
                  >
                    <AppText style={styles.chipText} numberOfLines={1}>
                      {friend.name}
                    </AppText>
                  </TouchableOpacity>
                );
              })}
            </View>
            <Animated.View style={[styles.inputRow, shakeStyle]}>
              <AppInput
                value={edit.amount}
                onChangeText={(amount) => onChange({ amount })}
                placeholder={`${i18n.t("expenseAmountPlaceholder")} (${currencySymbol})`}
                keyboardType="decimal-pad"
                maxLength={12}
                style={[styles.amountInput, isRTL ? styles.inputRTL : null]}
              />
            </Animated.View>
            <View style={styles.inputRow}>
              <AppInput
                value={edit.description}
                onChangeText={(description) => onChange({ description })}
                placeholder={i18n.t("expenseDescriptionPlaceholder")}
                maxLength={40}
                returnKeyType="done"
                style={[styles.inputBelow, isRTL ? styles.inputRTL : null]}
              />
            </View>
            <View style={[styles.editorSectionHeader, styles.editorSectionLabel]}>
              <AppText style={[styles.fieldLabel, styles.flexShrink]}>
                {i18n.t("editSplitTitle")}
              </AppText>
              {isPro ? null : (
                <TouchableOpacity onPress={onLockedSplit} hitSlop={8}>
                  <ProBadge />
                </TouchableOpacity>
              )}
            </View>
            {/* Free users see how an expense is shared but need Pro to change it. */}
            <View pointerEvents={isPro ? "auto" : "none"} style={!isPro && styles.lockedChips}>
              <SplitChips
                friends={friends}
                selectedIds={edit.ids}
                onToggle={onToggle}
              />
            </View>
            <View style={styles.selectionButtonsRow}>
              <OutlineButton
                small
                icon={isPro ? "check-square" : "lock"}
                title={i18n.t("selectAll")}
                onPress={isPro ? onSelectAll : onLockedSplit}
                style={styles.flexButton}
              />
              <OutlineButton
                small
                icon="trash-2"
                title={i18n.t("deleteButton")}
                onPress={onDelete}
                danger
                style={styles.flexButton}
              />
            </View>
            <ErrorText message={error} />
          </ScrollView>
          <View style={styles.dialogButtonsRow}>
            <OutlineButton
              title={i18n.t("cancelButton")}
              onPress={onClose}
              style={styles.flexButton}
            />
            <GradientButton
              icon="check"
              title={i18n.t("saveButton")}
              onPress={onSave}
              style={styles.flexButton}
            />
          </View>
        </View>
      ) : null}
    </KeyboardAvoidingView>
  </Modal>
);

// The results body. Rendered in the scrollable results window and again in an
// off-screen full-height copy that is captured for sharing, because content
// scrolled out of view is not drawn and would come out blank in the image.
const ResultsContent = ({
  friends,
  selectedIds,
  results,
  formatMoney,
  listName,
  animate = false,
}) => {
  // With uneven shares, show the amount per share and each person's part.
  const weighted = friends.some(
    (friend) => selectedIds.includes(friend.id) && getShares(friend) !== 1
  );
  // Expenses shared by specific friends make every part different, so each
  // person's part is shown and a single per-friend amount is not.
  const showParts = weighted || results.customSplits;
  return (
    <>
      <PopIn animate={animate}>
        <Image
          source={require("./assets/juba-spend.png")}
          style={styles.resultsImage}
          resizeMode="contain"
        />
      </PopIn>
      <AppText style={styles.resultsTitle}>
        {i18n.t("resultsTitle")}
      </AppText>
      <AppText style={styles.resultsSubtitle} numberOfLines={1}>
        {[listName, new Date().toLocaleDateString()].filter(Boolean).join(" · ")}
      </AppText>
      <View style={styles.statsRow}>
        <View style={[styles.statBox, styles.statBoxTotal]}>
          <AppText style={styles.statLabel}>
            {i18n.t("totalExpenses")}
          </AppText>
          <CountUp
            value={results.total}
            format={formatMoney}
            animate={animate}
            style={styles.statValue}
          />
        </View>
        {results.customSplits ? null : (
          <View style={[styles.statBox, styles.statBoxPerFriend]}>
            <AppText style={styles.statLabel}>
              {i18n.t(weighted ? "perShare" : "perFriend")}
            </AppText>
            <CountUp
              value={results.perShare}
              format={formatMoney}
              animate={animate}
              style={styles.statValue}
            />
          </View>
        )}
      </View>

      <AppText style={styles.sectionTitle}>
        {i18n.t("expenseBreakdown")}
      </AppText>
      {friends.map((friend) => {
        const selected = selectedIds.includes(friend.id);
        return (
          <View
            key={friend.id}
            style={[
              styles.breakdownRow,
              !selected && styles.breakdownRowMuted,
            ]}
          >
            <View style={!selected && styles.mutedAvatar}>
              <Avatar name={friend.name} size={24} />
            </View>
            <View style={styles.breakdownName}>
              <AppText
                style={!selected ? styles.mutedText : null}
                numberOfLines={1}
              >
                {selected
                  ? friend.name
                  : `${friend.name} ${i18n.t("notParticipating")}`}
              </AppText>
              {selected && showParts ? (
                <AppText style={styles.mutedText} numberOfLines={1}>
                  {weighted
                    ? i18n.t("friendPart", {
                        amount: formatMoney(results.parts[friend.id] ?? 0),
                        shares: formatShares(getShares(friend)),
                      })
                    : i18n.t("friendPartSimple", {
                        amount: formatMoney(results.parts[friend.id] ?? 0),
                      })}
                </AppText>
              ) : null}
            </View>
            <AppText style={!selected ? styles.mutedText : null}>
              {formatMoney(sumExpenses(friend))}
            </AppText>
          </View>
        );
      })}

      <View style={styles.divider} />
      <AppText style={styles.sectionTitle}>{i18n.t("repayments")}</AppText>
      {results.transfers.length === 0 ? (
        <AppText style={styles.emptyText}>
          {i18n.t("noRepayments")}
        </AppText>
      ) : (
        results.transfers.map((transfer, index) => (
          <FadeIn
            key={index}
            animate={animate}
            delay={350 + index * 90}
            from={16}
            style={styles.transferRow}
          >
            <View style={styles.transferPerson}>
              <Avatar name={transfer.from} size={30} />
              <AppText style={styles.transferName} numberOfLines={2}>
                {transfer.from}
              </AppText>
            </View>
            <View style={styles.transferMiddle}>
              <AppText style={styles.transferPays} numberOfLines={1}>
                {i18n.t("pays")}
              </AppText>
              <Feather
                name={isRTL ? "arrow-left" : "arrow-right"}
                size={22}
                color={PURPLE}
              />
            </View>
            <View style={styles.transferPerson}>
              <Avatar name={transfer.to} size={30} />
              <AppText style={styles.transferName} numberOfLines={2}>
                {transfer.to}
              </AppText>
            </View>
            <AppText style={styles.transferAmount} numberOfLines={1}>
              {formatMoney(transfer.amount)}
            </AppText>
          </FadeIn>
        ))
      )}
    </>
  );
};

// Branding at the bottom of the shared image, so every share advertises JUBA.
const ShareFooter = () => (
  <LinearGradient
    colors={GRADIENT}
    start={{ x: 0, y: 0 }}
    end={{ x: 1, y: 0 }}
    style={styles.shareFooter}
  >
    <Image
      source={require("./assets/icon-apple.png")}
      style={styles.shareFooterIcon}
    />
    <View style={styles.shareFooterText}>
      <AppText style={styles.shareFooterTitle} numberOfLines={1}>
        {i18n.t("shareImageFooter")}
      </AppText>
      <AppText style={styles.shareFooterCta} numberOfLines={2}>
        {i18n.t("shareImageCta")}
      </AppText>
    </View>
  </LinearGradient>
);

function Main() {
  const insets = useSafeAreaInsets();
  const { height: screenHeight } = useWindowDimensions();
  const [fontsLoaded, fontError] = useFonts({
    Varela: require("./assets/fonts/Varela.ttf"),
  });
  const [isTrackingPermission, setIsTrackingPermission] = useState(false);
  const [trackingPermissionProcessEnd, setTrackingPermissionProcessEnd] =
    useState(false);
  const [showDescription, setShowDescription] = useState(false);
  const [launchIntroDone, setLaunchIntroDone] = useState(false);
  const [languageLoaded, setLanguageLoaded] = useState(false);
  // "system" or the code of the language picked in the app.
  const [appLanguage, setAppLanguage] = useState("system");
  const [languageOpen, setLanguageOpen] = useState(false);
  const descriptionScrollRef = useRef(null);
  const [, setTranslationsVersion] = useState(0);

  // The current expense list.
  const [friends, setFriends] = useState([]);
  const [selectedIds, setSelectedIds] = useState([]);
  const [currencyCode, setCurrencyCode] = useState(defaultCurrencyCode);
  const currencyCodeRef = useRef(currencyCode);
  currencyCodeRef.current = currencyCode;
  const [currentListName, setCurrentListName] = useState("");
  const [currentStep, setCurrentStep] = useState(1);
  // 1 when moving forward through the wizard, -1 when going back.
  const stepDirectionRef = useRef(1);

  // Wizard inputs.
  const [friendName, setFriendName] = useState("");
  const [friendError, setFriendError] = useState("");
  const [payerId, setPayerId] = useState(null);
  const [expenseAmount, setExpenseAmount] = useState("");
  const [expenseDescription, setExpenseDescription] = useState("");
  const [expenseError, setExpenseError] = useState("");
  // Advanced: while open, new expenses are shared only by splitIds.
  const [splitOpen, setSplitOpen] = useState(false);
  const [splitIds, setSplitIds] = useState([]);
  // The expense being edited in the expense editor.
  const [expenseEdit, setExpenseEdit] = useState(null);
  const [expenseEditError, setExpenseEditError] = useState("");
  // Shared list: the token of the list this one is synced with, or null, and
  // the last state the server sent (to work out what changed here).
  const [sharedToken, setSharedToken] = useState(null);
  const sharedTokenRef = useRef(null);
  sharedTokenRef.current = sharedToken;
  const sharedBaseRef = useRef(null);
  // "synced", "syncing" or "offline".
  const [sharedStatus, setSharedStatus] = useState("synced");
  // The server's version of the list, so the draft is saved with each new one.
  const [sharedVersion, setSharedVersion] = useState(0);
  const [sharingBusy, setSharingBusy] = useState(false);
  const syncingRef = useRef(false);
  const resyncRef = useRef(false);
  // Set once the saved draft (if any) has been restored.
  const [draftLoaded, setDraftLoaded] = useState(false);
  const draftRestoredRef = useRef(false);
  const [stepError, setStepError] = useState("");
  const descriptionInput = useRef(null);

  // Modals.
  const [currencyOpen, setCurrencyOpen] = useState(false);
  const [resultsVisible, setResultsVisible] = useState(false);
  const [saveModalVisible, setSaveModalVisible] = useState(false);
  const [saveListName, setSaveListName] = useState("");
  const [saveError, setSaveError] = useState("");
  const [savedListsVisible, setSavedListsVisible] = useState(false);
  const [savedLists, setSavedLists] = useState([]);
  const resultsShotRef = useRef(null);
  // Set when the results were shared, to ask for a review on closing them.
  const sharedResultsRef = useRef(false);

  // Pro: which screen opened the Pro sheet (null while it's closed).
  const [proReason, setProReason] = useState(null);
  // Pro: the currency of the next expense (null means the list's currency).
  const [expenseCurrency, setExpenseCurrency] = useState(null);
  const [currencyPickerOpen, setCurrencyPickerOpen] = useState(false);
  const addingExpenseRef = useRef(false);
  const exportingRef = useRef(false);

  // Rewarded video that unlocks one PDF export for free users. Its ad unit
  // comes from version.json, so it can be set without a new release.
  const rewardedRef = useRef(null);
  const rewardEarnedRef = useRef(false);
  const exportPdfRef = useRef(null);
  const [rewardedLoaded, setRewardedLoaded] = useState(false);
  const [rewardedUnitId, setRewardedUnitId] = useState(
    __DEV__ ? TestIds.REWARDED : null
  );

  // Ads. adsDisabled is set per device from the admin panel.
  const interstitialRef = useRef(null);
  const [interstitialLoaded, setInterstitialLoaded] = useState(false);
  const awaitingAdRef = useRef(false);
  const lastInterstitialAtRef = useRef(0);
  // Assumed done until storage says otherwise, so a read error never skips ads.
  const firstCalcDoneRef = useRef(true);
  const [adsDisabled, setAdsDisabled] = useState(false);
  // Pro set from the admin panel: "grant", "revoke" or null (the purchase).
  const [proOverride, setProOverride] = useState(null);
  const [proOverrideLoaded, setProOverrideLoaded] = useState(false);
  const [deviceId, setDeviceId] = useState("");
  // Google's consent form (UMP) for the EEA, UK and Switzerland. Elsewhere
  // canRequestAds is true without asking.
  const [canRequestAds, setCanRequestAds] = useState(false);
  const [privacyOptionsRequired, setPrivacyOptionsRequired] = useState(false);

  const [friendShakeStyle, shakeFriend] = useShake();
  const [expenseShakeStyle, shakeExpense] = useShake();
  const [stepShakeStyle, shakeStep] = useShake();
  const [saveShakeStyle, shakeSave] = useShake();
  const [expenseEditShakeStyle, shakeExpenseEdit] = useShake();
  const toast = useToast();
  const {
    isPro: purchasedPro,
    proReady,
    proPrice,
    buyPro,
    restorePro,
    buying,
  } = usePro({
    onUnlocked: () => {
      track("pro_purchased");
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(
        () => {}
      );
      toast.show(i18n.t("proUnlocked"));
    },
    onPending: () => toast.show(i18n.t("proPending")),
    onError: (error) => {
      track("pro_purchase_failed", { code: String(error?.code ?? "").slice(0, 40) });
      toast.show(i18n.t("tipError"));
    },
  });
  // The admin panel can give Pro for free or hide a purchase (for testing).
  const isPro =
    proOverride === "grant" || (proOverride !== "revoke" && purchasedPro);
  const adsOff = adsDisabled || isPro;

  const currencySymbol = findCurrency(currencyCode)?.symbol ?? currencyCode;
  const formatMoney = (amount) => `${currencySymbol}${formatAmount(amount)}`;
  const results = useMemo(
    () => calculateSplit(friends, selectedIds),
    [friends, selectedIds]
  );
  const appReady =
    (fontsLoaded || !!fontError) &&
    trackingPermissionProcessEnd &&
    draftLoaded &&
    proReady &&
    proOverrideLoaded &&
    languageLoaded;

  // Restores the list from the last session, so closing the app (or Android
  // killing it in the background) never loses the expenses entered so far.
  useEffect(() => {
    startAnalytics();
    loadDraft().then((draft) => {
      track("app_open", draft ? { restored_list: true } : undefined);
      if (draft) {
        draftRestoredRef.current = true;
        const friendIds = draft.friends.map((friend) => friend.id);
        setFriends(draft.friends);
        setSelectedIds(
          (Array.isArray(draft.selectedIds) ? draft.selectedIds : []).filter(
            (id) => friendIds.includes(id)
          )
        );
        if (findCurrency(draft.currency)) setCurrencyCode(draft.currency);
        if (typeof draft.listName === "string") setCurrentListName(draft.listName);
        if ([1, 2, 3].includes(draft.step)) setCurrentStep(draft.step);
        if (draft.sharedToken && draft.sharedBase) {
          sharedBaseRef.current = draft.sharedBase;
          setSharedToken(draft.sharedToken);
        }
      }
      setDraftLoaded(true);
    });
  }, []);

  useEffect(() => {
    AsyncStorage.getItem(FIRST_CALC_DONE_KEY)
      .then((done) => {
        firstCalcDoneRef.current = !!done;
      })
      .catch(() => {});
  }, []);

  // Saves the draft shortly after every change.
  useEffect(() => {
    if (!draftLoaded) return;
    const timer = setTimeout(() => {
      writeDraft({
        friends,
        selectedIds,
        currency: currencyCode,
        listName: currentListName,
        step: currentStep,
        sharedToken,
        sharedBase: sharedToken ? sharedBaseRef.current : null,
      });
    }, 400);
    return () => clearTimeout(timer);
  }, [
    draftLoaded,
    friends,
    selectedIds,
    currencyCode,
    currentListName,
    currentStep,
    sharedToken,
    sharedVersion,
  ]);

  // --- Shared list sync ------------------------------------------------------

  // The list on screen in the flat form the sync compares.
  const localNorm = useMemo(
    () =>
      normalize({
        friends,
        selectedIds,
        name: currentListName,
        currency: currencyCode,
      }),
    [friends, selectedIds, currentListName, currencyCode]
  );
  const localNormRef = useRef(localNorm);
  localNormRef.current = localNorm;

  const applyNorm = useCallback((norm) => {
    const list = denormalize(norm);
    setFriends(list.friends);
    setSelectedIds(list.selectedIds);
    setCurrentListName(list.name);
    if (findCurrency(list.currency)) setCurrencyCode(list.currency);
  }, []);

  const disconnectShared = useCallback(() => {
    sharedBaseRef.current = null;
    setSharedToken(null);
    setSharedStatus("synced");
  }, []);

  // Sends what changed here since the server's last state, and takes in
  // everyone else's changes. Edits made while the request is in flight are
  // put back on top of the server's answer and sent next time.
  const syncShared = useCallback(async () => {
    const token = sharedTokenRef.current;
    if (!token || !sharedBaseRef.current) return;
    if (syncingRef.current) {
      resyncRef.current = true;
      return;
    }
    syncingRef.current = true;
    const sent = localNormRef.current;
    const changes = diffLists(sharedBaseRef.current, sent);
    try {
      const state = await updateSharedList(token, changes);
      if (sharedTokenRef.current !== token) return;
      if (!state) {
        disconnectShared();
        toast.show(i18n.t("sharedListNotFound"));
        return;
      }
      const server = normalizeServer(state);
      sharedBaseRef.current = server;
      setSharedVersion(state.version ?? 0);
      const merged = applyChanges(server, diffLists(sent, localNormRef.current));
      if (!sameList(merged, localNormRef.current)) applyNorm(merged);
      setSharedStatus("synced");
    } catch (error) {
      console.log("Error syncing the shared list:", error?.message ?? error);
      setSharedStatus("offline");
    } finally {
      syncingRef.current = false;
      if (resyncRef.current) {
        resyncRef.current = false;
        setTimeout(() => syncShared(), 300);
      }
    }
  }, [applyNorm, disconnectShared]);

  // Sends edits shortly after they're made.
  useEffect(() => {
    if (!sharedToken || !sharedBaseRef.current) return;
    if (diffLists(sharedBaseRef.current, localNorm).length === 0) return;
    setSharedStatus((status) => (status === "offline" ? status : "syncing"));
    const timer = setTimeout(syncShared, 700);
    return () => clearTimeout(timer);
  }, [localNorm, sharedToken, syncShared]);

  // Picks up others' changes while the app is open.
  useEffect(() => {
    if (!sharedToken) return;
    syncShared();
    const interval = setInterval(() => {
      if (AppState.currentState === "active") syncShared();
    }, SHARED_SYNC_MS);
    const subscription = AppState.addEventListener("change", (nextState) => {
      if (nextState === "active") syncShared();
    });
    return () => {
      clearInterval(interval);
      subscription.remove();
    };
  }, [sharedToken, syncShared]);

  useEffect(() => {
    const fetchTranslations = async () => {
      try {
        const response = await axios.get(
          "https://itamarn01.github.io/Juba-backend/components/languages.json",
          { timeout: 10000 }
        );
        if (response.data && typeof response.data === "object") {
          i18n.store(response.data);
          setTranslationsVersion((version) => version + 1);
        }
      } catch (error) {
        console.log("Error fetching translations:", error);
      }
    };

    const appVersionChecker = async () => {
      try {
        const currentVersion = Constants.expoConfig?.version;
        if (!currentVersion) return;
        const response = await axios.get(
          "https://itamarn01.github.io/Juba-backend/components/version.json",
          { timeout: 10000 }
        );
        const rewardedUnit = response.data?.rewardedAdUnitAndroid;
        if (
          !__DEV__ &&
          isAndroid &&
          typeof rewardedUnit === "string" &&
          rewardedUnit.startsWith("ca-app-pub-")
        ) {
          setRewardedUnitId(rewardedUnit);
        }
        const latestVersion =
          Platform.OS === "ios"
            ? response.data.iosUpdatedVersion
            : response.data.updatedVersion;
        if (typeof latestVersion !== "string") return;
        const updateStatus = getUpdateStatus(currentVersion, latestVersion);
        if (updateStatus === "mustUpdate") {
          showUpdateAlert(
            i18n.t("updateRequiredTitle"),
            i18n.t("updateRequiredMessage"),
            true
          );
        } else if (updateStatus === "recommendToUpdate") {
          showUpdateAlert(
            i18n.t("updateRecommendedTitle"),
            i18n.t("updateRecommendedMessage"),
            false
          );
        }
      } catch (error) {
        console.log("error to fetch version", error);
      }
    };

    fetchTranslations();
    appVersionChecker();
  }, []);

  // Registers the device on launch, on returning to the app, and every few
  // minutes while it's open (the admin panel shows it as online), and picks
  // up whether ads were turned off for it.
  useEffect(() => {
    let cancelled = false;
    const sync = async (launch = false) => {
      const status = await registerDevice({ launch });
      if (cancelled || !status) return;
      setAdsDisabled(status.adsDisabled);
      setProOverride(status.proOverride);
    };

    getCachedProOverride()
      .then((override) => {
        if (!cancelled && override) setProOverride(override);
      })
      .finally(() => !cancelled && setProOverrideLoaded(true));
    getCachedAdsDisabled().then((disabled) => {
      if (!cancelled && disabled) setAdsDisabled(true);
    });
    getDeviceId()
      .then((id) => !cancelled && setDeviceId(id))
      .catch(() => {});
    sync(true);

    const interval = setInterval(() => {
      if (AppState.currentState === "active") sync();
    }, DEVICE_SYNC_MS);
    const subscription = AppState.addEventListener("change", (nextState) => {
      if (nextState === "active") sync();
    });
    return () => {
      cancelled = true;
      clearInterval(interval);
      subscription.remove();
    };
  }, []);

  // Applies the language picked in the app, if any, before the first screen.
  useEffect(() => {
    AsyncStorage.getItem(LANGUAGE_KEY)
      .then((code) => {
        if (code && supportsLanguage(code)) {
          applyLanguage(code);
          setAppLanguage(code);
        }
      })
      .catch(() => {})
      .finally(() => setLanguageLoaded(true));
  }, []);

  // Hebrew and Arabic need an RTL layout, which only applies after a reload.
  useEffect(() => {
    if (!languageLoaded) return;
    if (Platform.OS === "web" || I18nManager.isRTL === isRTL) return;
    I18nManager.allowRTL(isRTL);
    I18nManager.forceRTL(isRTL);
    reloadApp();
  }, [languageLoaded]);

  // Saves the picked language and restarts the app in it (the layout
  // direction and every screen's text are set at startup).
  const changeLanguage = async (code) => {
    setLanguageOpen(false);
    if (code === appLanguage) return;
    track("language_changed", { code });
    try {
      if (code === "system") {
        await AsyncStorage.removeItem(LANGUAGE_KEY);
      } else {
        await AsyncStorage.setItem(LANGUAGE_KEY, code);
      }
      await flushEvents();
    } catch (error) {
      console.log("Error saving the language:", error);
    }
    const rtl = RTL_LANGUAGES.includes(code === "system" ? deviceLanguage : code);
    if (Platform.OS !== "web") {
      I18nManager.allowRTL(rtl);
      I18nManager.forceRTL(rtl);
    }
    reloadApp();
  };

  useEffect(() => {
    const getTrackingPermission = async () => {
      // Google's consent form comes first, as Google requires for the EEA and
      // UK. It shows only where needed, and only until the user answers.
      try {
        const info = await AdsConsent.gatherConsent();
        setPrivacyOptionsRequired(
          info.privacyOptionsRequirementStatus ===
            AdsConsentPrivacyOptionsRequirementStatus.REQUIRED
        );
      } catch (error) {
        console.log("Error gathering ads consent:", error);
      }
      try {
        const permission = await requestTrackingPermission();
        if (permission === "authorized") {
          setIsTrackingPermission(true);
        }
      } catch (error) {
        console.log("Error during tracking permissions request:", error);
      } finally {
        setTrackingPermissionProcessEnd(true);
        try {
          // Also true when consent was given in an earlier session and this
          // launch couldn't reach Google.
          const { canRequestAds: allowed } = await AdsConsent.getConsentInfo();
          setCanRequestAds(allowed);
          if (allowed) await mobileAds().initialize();
        } catch (error) {
          console.log("Error initializing ads:", error);
        }
      }
    };

    getTrackingPermission();
  }, []);

  // Lets EEA/UK users change their ads consent (Google requires this entry point).
  const openPrivacyOptions = async () => {
    try {
      const info = await AdsConsent.showPrivacyOptionsForm();
      setCanRequestAds(info.canRequestAds);
      if (info.canRequestAds) await mobileAds().initialize();
    } catch (error) {
      console.log("Error showing privacy options:", error);
    }
  };

  useEffect(() => {
    if (!appReady) return;
    SplashScreen.hideAsync().catch(() => {});
  }, [appReady]);

  // After the opening animation: the "list restored" note, and the "What is
  // JUBA" screen on the first launch.
  useEffect(() => {
    if (!launchIntroDone) return;
    if (draftRestoredRef.current) toast.show(i18n.t("draftRestored"));
    (async () => {
      try {
        if (await AsyncStorage.getItem(INTRO_SEEN_KEY)) return;
        await AsyncStorage.setItem(INTRO_SEEN_KEY, "true");
      } catch (error) {
        console.log("Error checking the intro:", error);
      }
      track("intro_shown");
      setShowDescription(true);
    })();
  }, [launchIntroDone]);

  useEffect(() => {
    if (!canRequestAds || adsOff) return;
    const interstitial = InterstitialAd.createForAdRequest(
      adUnitIdInterstitial,
      {
        keywords: adKeywords,
        requestNonPersonalizedAdsOnly: !isTrackingPermission,
      }
    );
    interstitialRef.current = interstitial;
    let retryTimer = null;

    const showPendingResults = () => {
      if (awaitingAdRef.current) {
        awaitingAdRef.current = false;
        setResultsVisible(true);
      }
    };

    const unsubscribers = [
      interstitial.addAdEventListener(AdEventType.LOADED, () => {
        setInterstitialLoaded(true);
      }),
      interstitial.addAdEventListener(AdEventType.ERROR, (error) => {
        console.log("Interstitial error:", error);
        setInterstitialLoaded(false);
        showPendingResults();
        clearTimeout(retryTimer);
        retryTimer = setTimeout(() => interstitial.load(), 30000);
      }),
      interstitial.addAdEventListener(AdEventType.CLOSED, () => {
        setInterstitialLoaded(false);
        interstitial.load();
        showPendingResults();
      }),
    ];

    interstitial.load();

    return () => {
      clearTimeout(retryTimer);
      unsubscribers.forEach((unsubscribe) => unsubscribe());
      interstitialRef.current = null;
      setInterstitialLoaded(false);
    };
  }, [isTrackingPermission, canRequestAds, adsOff]);

  useEffect(() => {
    if (!canRequestAds || adsOff || !rewardedUnitId) return;
    const rewarded = RewardedAd.createForAdRequest(rewardedUnitId, {
      keywords: adKeywords,
      requestNonPersonalizedAdsOnly: !isTrackingPermission,
    });
    rewardedRef.current = rewarded;
    let retryTimer = null;
    const unsubscribers = [
      rewarded.addAdEventListener(RewardedAdEventType.LOADED, () =>
        setRewardedLoaded(true)
      ),
      rewarded.addAdEventListener(RewardedAdEventType.EARNED_REWARD, () => {
        track("rewarded_watched");
        rewardEarnedRef.current = true;
      }),
      rewarded.addAdEventListener(AdEventType.CLOSED, () => {
        setRewardedLoaded(false);
        rewarded.load();
        if (rewardEarnedRef.current) {
          rewardEarnedRef.current = false;
          exportPdfRef.current?.("reward");
        }
      }),
      rewarded.addAdEventListener(AdEventType.ERROR, (error) => {
        console.log("Rewarded error:", error);
        setRewardedLoaded(false);
        clearTimeout(retryTimer);
        retryTimer = setTimeout(() => rewarded.load(), 60000);
      }),
    ];
    rewarded.load();
    return () => {
      clearTimeout(retryTimer);
      unsubscribers.forEach((unsubscribe) => unsubscribe());
      rewardedRef.current = null;
      setRewardedLoaded(false);
    };
  }, [isTrackingPermission, canRequestAds, adsOff, rewardedUnitId]);

  // Expense currencies and per-expense splits are Pro features.
  useEffect(() => {
    if (isPro) return;
    setExpenseCurrency(null);
    setSplitOpen(false);
  }, [isPro]);

  useEffect(() => {
    if (!resultsVisible) return;
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(
      () => {}
    );
  }, [resultsVisible]);

  // Keep a valid payer selected in the expenses step.
  useEffect(() => {
    if (!friends.some((friend) => friend.id === payerId)) {
      setPayerId(friends[0]?.id ?? null);
    }
  }, [friends, payerId]);

  const clearErrors = () => {
    setFriendError("");
    setExpenseError("");
    setStepError("");
  };

  const goToStep = (step) => {
    Keyboard.dismiss();
    clearErrors();
    stepDirectionRef.current = step >= currentStep ? 1 : -1;
    setCurrentStep(step);
  };

  // Android back button steps back through the wizard before leaving the app.
  useEffect(() => {
    const subscription = BackHandler.addEventListener(
      "hardwareBackPress",
      () => {
        if (currentStep > 1) {
          goToStep(currentStep - 1);
          return true;
        }
        return false;
      }
    );
    return () => subscription.remove();
  }, [currentStep]);

  const failStep = (message) => {
    setStepError(message);
    shakeStep();
  };

  const addFriend = () => {
    const name = friendName.trim();
    if (!name) {
      setFriendError(i18n.t("errorEnterName"));
      shakeFriend();
      return;
    }
    const nameTaken = friends.some(
      (friend) => friend.name.toLocaleLowerCase() === name.toLocaleLowerCase()
    );
    if (nameTaken) {
      setFriendError(i18n.t("errorNameExists"));
      shakeFriend();
      return;
    }
    const friend = { id: newId(), name, expenses: [] };
    track("friend_added", { friends: friends.length + 1 });
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    setFriends((prev) => [...prev, friend]);
    setSelectedIds((prev) => [...prev, friend.id]);
    setFriendName("");
    clearErrors();
  };

  const removeFriend = (friend) => {
    const remove = () => {
      // Expenses left with nobody sharing them go back to everyone.
      const withoutFriend = (expense) => {
        const splitWith = getSplitWith(expense);
        if (!splitWith) return expense;
        const { splitWith: _, ...rest } = expense;
        const remaining = splitWith.filter((id) => id !== friend.id);
        return remaining.length > 0 ? { ...rest, splitWith: remaining } : rest;
      };
      track("friend_removed");
      animateNextLayout();
      setFriends((prev) =>
        prev
          .filter((item) => item.id !== friend.id)
          .map((item) => ({
            ...item,
            expenses: item.expenses.map(withoutFriend),
          }))
      );
      setSelectedIds((prev) => prev.filter((id) => id !== friend.id));
      setSplitIds((prev) => prev.filter((id) => id !== friend.id));
    };
    if (friend.expenses.length === 0) {
      remove();
      return;
    }
    Alert.alert("", i18n.t("confirmRemoveFriend", { name: friend.name }), [
      { text: i18n.t("cancelButton"), style: "cancel" },
      { text: i18n.t("removeButton"), style: "destructive", onPress: remove },
    ]);
  };

  const failExpense = (message) => {
    setExpenseError(message);
    shakeExpense();
  };

  const addExpense = async () => {
    if (addingExpenseRef.current) return;
    const amount = parseAmount(expenseAmount);
    if (!payerId || amount === null) {
      failExpense(i18n.t("errorInvalidExpense"));
      return;
    }
    const expense = { id: newId(), amount };
    const description = expenseDescription.trim();
    if (description) expense.description = description;
    if (splitOpen) {
      const splitWith = friends
        .map((friend) => friend.id)
        .filter((id) => splitIds.includes(id));
      if (splitWith.length === 0) {
        failExpense(i18n.t("errorNoSplit"));
        return;
      }
      if (splitWith.length < friends.length) expense.splitWith = splitWith;
    }
    // Pro: an expense in another currency is converted to the list's currency
    // at today's rate, and the original amount is kept for display.
    const foreignCurrency =
      expenseCurrency && expenseCurrency !== currencyCode ? expenseCurrency : null;
    if (foreignCurrency) {
      addingExpenseRef.current = true;
      const rate = await getRate(foreignCurrency, currencyCode);
      addingExpenseRef.current = false;
      if (!rate) {
        failExpense(i18n.t("errorNoRate"));
        return;
      }
      expense.amount = Math.round(amount * rate * 100) / 100;
      if (expense.amount <= 0) {
        failExpense(i18n.t("errorInvalidExpense"));
        return;
      }
      expense.original = { amount, currency: foreignCurrency };
    }
    track("expense_added", {
      foreign: !!foreignCurrency,
      split: !!expense.splitWith,
      described: !!expense.description,
    });
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    setFriends((prev) =>
      prev.map((friend) =>
        friend.id === payerId
          ? { ...friend, expenses: [...friend.expenses, expense] }
          : friend
      )
    );
    setExpenseAmount("");
    setExpenseDescription("");
    clearErrors();
  };

  // Deletes an expense right away, with an Undo button in the toast.
  const removeExpense = (friendId, expenseId) => {
    const friend = friends.find((item) => item.id === friendId);
    const index = friend?.expenses.findIndex((e) => e.id === expenseId) ?? -1;
    if (index < 0) return;
    const expense = friend.expenses[index];
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    animateNextLayout();
    setFriends((prev) =>
      prev.map((item) =>
        item.id === friendId
          ? {
              ...item,
              expenses: item.expenses.filter((e) => e.id !== expenseId),
            }
          : item
      )
    );
    track("expense_deleted");
    toast.show(i18n.t("expenseDeleted"), {
      label: i18n.t("undoButton"),
      onPress: () => {
        track("expense_undo");
        setFriends((prev) =>
          prev.map((item) => {
            if (item.id !== friendId) return item;
            if (item.expenses.some((e) => e.id === expenseId)) return item;
            const expenses = [...item.expenses];
            expenses.splice(Math.min(index, expenses.length), 0, expense);
            return { ...item, expenses };
          })
        );
      },
    });
  };

  const toggleSplitOpen = () => {
    if (!isPro && !splitOpen) {
      openPro("split");
      return;
    }
    setExpenseError("");
    // Opening starts from everyone; closing goes back to everyone.
    setSplitIds(friends.map((friend) => friend.id));
    animateNextLayout();
    setSplitOpen((open) => !open);
  };

  const toggleId = (ids, id) =>
    ids.includes(id) ? ids.filter((item) => item !== id) : [...ids, id];

  const openExpenseEdit = (friend, expense) => {
    setExpenseEditError("");
    setExpenseEdit({
      friendId: friend.id,
      payerId: friend.id,
      expenseId: expense.id,
      amount: String(expense.amount),
      initialAmount: String(expense.amount),
      original: expense.original ?? null,
      description: expense.description ?? "",
      ids: getSplitWith(expense) ?? friends.map((item) => item.id),
    });
  };

  const changeExpenseEdit = (changes) => {
    setExpenseEditError("");
    setExpenseEdit((prev) => ({ ...prev, ...changes }));
  };

  const failExpenseEdit = (message) => {
    setExpenseEditError(message);
    shakeExpenseEdit();
  };

  const saveExpenseEdit = () => {
    const edit = expenseEdit;
    const amount = parseAmount(edit.amount);
    if (amount === null) {
      failExpenseEdit(i18n.t("errorInvalidExpense"));
      return;
    }
    const splitWith = friends
      .map((friend) => friend.id)
      .filter((id) => edit.ids.includes(id));
    if (splitWith.length === 0) {
      failExpenseEdit(i18n.t("errorNoSplit"));
      return;
    }
    const expense = { id: edit.expenseId, amount };
    const description = edit.description.trim();
    if (description) expense.description = description;
    if (splitWith.length < friends.length) expense.splitWith = splitWith;
    // A converted amount that wasn't changed keeps its original currency.
    if (edit.original && edit.amount === edit.initialAmount) {
      expense.original = edit.original;
    }
    setFriends((prev) =>
      prev.map((friend) => {
        if (edit.payerId === edit.friendId && friend.id === edit.friendId) {
          // Same payer: replace the expense in place.
          return {
            ...friend,
            expenses: friend.expenses.map((item) =>
              item.id === edit.expenseId ? expense : item
            ),
          };
        }
        if (friend.id === edit.friendId) {
          return {
            ...friend,
            expenses: friend.expenses.filter((item) => item.id !== edit.expenseId),
          };
        }
        if (friend.id === edit.payerId) {
          return { ...friend, expenses: [...friend.expenses, expense] };
        }
        return friend;
      })
    );
    track("expense_edited", {
      payer: edit.payerId !== edit.friendId,
      amount: edit.amount !== edit.initialAmount,
    });
    setExpenseEdit(null);
  };

  const deleteEditedExpense = () => {
    const { friendId, expenseId } = expenseEdit;
    setExpenseEdit(null);
    removeExpense(friendId, expenseId);
  };

  const adjustShares = (friendId, delta) => {
    setFriends((prev) =>
      prev.map((friend) => {
        if (friend.id !== friendId) return friend;
        const shares = Math.min(
          MAX_SHARES,
          Math.max(MIN_SHARES, getShares(friend) + delta)
        );
        return { ...friend, shares };
      })
    );
  };

  const toggleParticipant = (friendId) => {
    setStepError("");
    setSelectedIds((prev) =>
      prev.includes(friendId)
        ? prev.filter((id) => id !== friendId)
        : [...prev, friendId]
    );
  };

  const onNext = () => {
    if (currentStep === 1 && friends.length < 2) {
      failStep(i18n.t("errorMinFriends"));
      return;
    }
    if (
      currentStep === 2 &&
      !friends.some((friend) => friend.expenses.length > 0)
    ) {
      failStep(i18n.t("errorNoExpenses"));
      return;
    }
    track("step", { to: currentStep + 1 });
    goToStep(currentStep + 1);
  };

  // The results window opens only after the interstitial ad is closed.
  // If no ad could be loaded, the results open directly.
  // The ad is skipped on the device's first calculation ever and when one was
  // shown in the last few minutes.
  const shouldShowInterstitial = () => {
    if (!firstCalcDoneRef.current) {
      firstCalcDoneRef.current = true;
      AsyncStorage.setItem(FIRST_CALC_DONE_KEY, "true").catch(() => {});
      return false;
    }
    return Date.now() - lastInterstitialAtRef.current >= INTERSTITIAL_INTERVAL_MS;
  };

  const onCalculate = async () => {
    if (selectedIds.length === 0) {
      failStep(i18n.t("errorNoParticipants"));
      return;
    }
    if (awaitingAdRef.current) return;
    Keyboard.dismiss();
    setStepError("");
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    const interstitial = interstitialRef.current;
    const showAd =
      !adsOff && interstitialLoaded && !!interstitial && shouldShowInterstitial();
    track("calculate", {
      friends: friends.length,
      participants: selectedIds.length,
      expenses: friends.reduce((sum, friend) => sum + friend.expenses.length, 0),
      transfers: results.transfers.length,
      ad: showAd,
      pro: isPro,
    });
    if (showAd) {
      awaitingAdRef.current = true;
      lastInterstitialAtRef.current = Date.now();
      try {
        await interstitial.show();
      } catch (error) {
        console.log("Error showing interstitial:", error);
        awaitingAdRef.current = false;
        setResultsVisible(true);
      }
    } else {
      setResultsVisible(true);
    }
  };

  // The repayments as text, sent as the image caption (WhatsApp shows it under
  // the image) with links to download JUBA.
  const buildShareMessage = () => {
    const transferLines =
      results.transfers.length === 0
        ? [i18n.t("noRepayments")]
        : results.transfers.map((transfer) =>
            i18n.t("shareTransferLine", {
              from: transfer.from,
              to: transfer.to,
              amount: formatMoney(transfer.amount),
            })
          );
    return [
      i18n.t("repayments"),
      ...transferLines,
      "",
      ...(sharedToken
        ? [i18n.t("sharedListLinkLine", { link: sharedListLink(sharedToken) }), ""]
        : []),
      i18n.t("shareMessageCta"),
      shareStoreLinks("results"),
    ].join("\n");
  };

  const shareResults = async () => {
    try {
      const uri = await captureRef(resultsShotRef, {
        format: "jpg",
        quality: 0.9,
        // The snapshot view is off-screen; iOS can only render it this way.
        useRenderInContext: Platform.OS === "ios",
      });
      const result = await Share.open({
        url: uri,
        type: "image/jpeg",
        message: buildShareMessage(),
        title: i18n.t("share"),
        failOnCancel: false,
      });
      if (result?.dismissedAction) return;
      track("results_shared");
      sharedResultsRef.current = true;
      countShare();
    } catch (error) {
      console.log("Error capturing and sharing image:", error);
    }
  };

  const closeResults = () => {
    setResultsVisible(false);
    if (sharedResultsRef.current) {
      sharedResultsRef.current = false;
      maybeRequestReview();
    }
  };

  const recommendApp = async () => {
    try {
      const result = await Share.open({
        message: `${i18n.t("inviteMessage")}\n${shareStoreLinks("invite")}`,
        title: i18n.t("recommendApp"),
        failOnCancel: false,
      });
      if (!result?.dismissedAction) {
        track("invite_shared");
        countShare();
      }
    } catch (error) {
      console.log("Error recommending the app:", error);
    }
  };

  const formatOriginal = (original) =>
    `${formatAmount(original.amount)} ${original.currency}`;

  const openPro = (reason) => {
    track("pro_viewed", { reason });
    Keyboard.dismiss();
    setProReason(reason);
  };

  const restorePurchase = async () => {
    const owned = await restorePro();
    track("pro_restored", { found: owned === true });
    toast.show(
      i18n.t(
        owned ? "proRestored" : owned === false ? "proNothingToRestore" : "tipError"
      )
    );
  };

  const exportPdf = async (via = "pro") => {
    if (exportingRef.current) return;
    exportingRef.current = true;
    try {
      const uri = await createReportPdf({
        t: (key, options) => i18n.t(key, options),
        isRTL,
        listName: currentListName,
        dateText: new Date().toLocaleDateString(),
        friends,
        selectedIds,
        results,
        formatMoney,
        formatOriginal,
      });
      const result = await Share.open({
        url: uri,
        type: "application/pdf",
        title: i18n.t("proPdfTitle"),
        failOnCancel: false,
      });
      track("pdf_exported", { via, shared: !result?.dismissedAction });
      if (!result?.dismissedAction) {
        sharedResultsRef.current = true;
        countShare();
      }
    } catch (error) {
      console.log("Error exporting the PDF:", error);
      toast.show(i18n.t("pdfError"));
    } finally {
      exportingRef.current = false;
    }
  };
  exportPdfRef.current = exportPdf;

  const onPdfPress = () => {
    if (isPro) {
      exportPdf();
    } else {
      openPro("pdf");
    }
  };

  // Free users can watch a rewarded video for one PDF export, which starts
  // when the video is closed after earning the reward.
  const watchAdForPdf = async () => {
    const rewarded = rewardedRef.current;
    setProReason(null);
    if (!rewarded || !rewardedLoaded) {
      toast.show(i18n.t("videoNotReady"));
      return;
    }
    rewardEarnedRef.current = false;
    try {
      await rewarded.show();
    } catch (error) {
      console.log("Error showing the rewarded video:", error);
      toast.show(i18n.t("videoNotReady"));
    }
  };

  const onExpenseCurrencyPress = () => {
    if (isPro) {
      Keyboard.dismiss();
      setCurrencyPickerOpen(true);
    } else {
      openPro("currency");
    }
  };

  // --- Shared lists ----------------------------------------------------------

  const sharedListName = () => currentListName || i18n.t("shareListDefaultName");

  // Turns the current list into a shared one (the first time) and opens the
  // share sheet with its link.
  const shareListLink = async () => {
    if (sharingBusy) return;
    if (friends.length === 0) {
      toast.show(i18n.t("errorNothingToSave"));
      return;
    }
    if (!sharingAvailable()) {
      toast.show(i18n.t("sharedListError"));
      return;
    }
    let token = sharedToken;
    if (!token) {
      setSharingBusy(true);
      try {
        const state = await createSharedList(localNorm);
        token = state.token;
        sharedBaseRef.current = normalizeServer(state);
        setSharedVersion(state.version ?? 0);
        setSharedStatus("synced");
        setSharedToken(token);
        track("list_shared", { friends: friends.length });
      } catch (error) {
        console.log("Error creating the shared list:", error?.message ?? error);
        toast.show(i18n.t("sharedListError"));
        return;
      } finally {
        setSharingBusy(false);
      }
    }
    try {
      const result = await Share.open({
        message: i18n.t("shareListMessage", {
          name: sharedListName(),
          link: sharedListLink(token),
        }),
        title: i18n.t("shareListButton"),
        failOnCancel: false,
      });
      if (!result?.dismissedAction) {
        track("shared_link_sent");
        countShare();
      }
    } catch (error) {
      console.log("Error sharing the list link:", error);
    }
  };

  const confirmStopSharing = () => {
    Alert.alert(i18n.t("stopSharing"), i18n.t("confirmStopSharing"), [
      { text: i18n.t("cancelButton"), style: "cancel" },
      {
        text: i18n.t("stopSharing"),
        style: "destructive",
        onPress: () => {
          track("shared_list_left");
          disconnectShared();
        },
      },
    ]);
  };

  // Keeps the list on screen in Saved lists before another one replaces it.
  const keepCurrentList = async () => {
    const current = denormalize(localNormRef.current);
    if (current.friends.length === 0) return false;
    const list = {
      id: newId(),
      name:
        current.name ||
        `${i18n.t("shareListDefaultName")} ${new Date().toLocaleDateString()}`,
      savedAt: Date.now(),
      currency: currencyCodeRef.current,
      friends: current.friends,
      selectedIds: current.selectedIds,
    };
    if (sharedTokenRef.current) {
      list.sharedToken = sharedTokenRef.current;
      list.sharedBase = sharedBaseRef.current;
    }
    await writeSavedLists([list, ...(await loadSavedLists())]);
    return true;
  };

  // Opens the shared list behind a link. The list on screen, if any, is kept
  // in Saved lists.
  const openSharedList = async (token, via) => {
    if (token === sharedTokenRef.current) {
      syncShared();
      return;
    }
    setSharingBusy(true);
    try {
      const state = await updateSharedList(token, []);
      if (!state) {
        toast.show(i18n.t("sharedListNotFound"));
        return;
      }
      const kept = await keepCurrentList().catch(() => false);
      const server = normalizeServer(state);
      sharedBaseRef.current = server;
      setSharedVersion(state.version ?? 0);
      setSharedStatus("synced");
      setSharedToken(token);
      applyNorm(server);
      setFriendName("");
      setExpenseAmount("");
      setExpenseDescription("");
      setSplitOpen(false);
      goToStep(Object.keys(server.friends).length >= 2 ? 2 : 1);
      track("shared_list_joined", { via });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(
        () => {}
      );
      toast.show(
        i18n.t(kept ? "sharedListJoinedKept" : "sharedListJoined", {
          name: server.name || i18n.t("shareListDefaultName"),
        })
      );
    } catch (error) {
      console.log("Error opening the shared list:", error?.message ?? error);
      toast.show(i18n.t("sharedListError"));
    } finally {
      setSharingBusy(false);
    }
  };
  const openSharedListRef = useRef(openSharedList);
  openSharedListRef.current = openSharedList;

  // Links (https://…/l/TOKEN or juba://l/TOKEN) that opened the app or arrive
  // while it runs, and on the first launch the install referrer, which holds
  // the list when JUBA was installed from a list's web page.
  useEffect(() => {
    if (!launchIntroDone) return;
    const open = (url, via) => {
      const token = tokenFromUrl(url);
      if (token) openSharedListRef.current(token, via);
    };
    Linking.getInitialURL()
      .then((url) => open(url, "link"))
      .catch(() => {});
    const subscription = Linking.addEventListener("url", ({ url }) =>
      open(url, "link")
    );
    (async () => {
      if (Platform.OS !== "android") return;
      try {
        if (await AsyncStorage.getItem(INSTALL_REFERRER_KEY)) return;
        await AsyncStorage.setItem(INSTALL_REFERRER_KEY, "true");
        open(await Application.getInstallReferrerAsync(), "install");
      } catch (error) {
        console.log("Error reading the install referrer:", error);
      }
    })();
    return () => subscription.remove();
  }, [launchIntroDone]);

  const resetList = () => {
    if (friends.length > 0) track("new_list");
    disconnectShared();
    setFriends([]);
    setSelectedIds([]);
    setCurrentListName("");
    setFriendName("");
    setExpenseAmount("");
    setExpenseDescription("");
    setSplitOpen(false);
    goToStep(1);
  };

  const startNewList = () => {
    if (friends.length === 0) {
      resetList();
      return;
    }
    Alert.alert("", i18n.t("confirmNewList"), [
      { text: i18n.t("cancelButton"), style: "cancel" },
      {
        text: i18n.t("continueButton"),
        style: "destructive",
        onPress: resetList,
      },
    ]);
  };

  const openSaveModal = () => {
    if (friends.length === 0) {
      toast.show(i18n.t("errorNothingToSave"));
      return;
    }
    setSaveListName(currentListName);
    setSaveError("");
    setSaveModalVisible(true);
  };

  const saveCurrentList = async () => {
    const name = saveListName.trim();
    if (!name) {
      setSaveError(i18n.t("errorListName"));
      shakeSave();
      return;
    }
    const list = {
      id: newId(),
      name,
      savedAt: Date.now(),
      currency: currencyCode,
      friends,
      selectedIds,
    };
    if (sharedToken) {
      list.sharedToken = sharedToken;
      list.sharedBase = sharedBaseRef.current;
    }
    try {
      const existing = await loadSavedLists();
      // Saving under an existing name replaces that list.
      const updated = [
        list,
        ...existing.filter(
          (item) => item.name.toLocaleLowerCase() !== name.toLocaleLowerCase()
        ),
      ];
      await writeSavedLists(updated);
      setSavedLists(updated);
      setCurrentListName(name);
      setSaveModalVisible(false);
      track("list_saved", { lists: updated.length });
      toast.show(i18n.t("listSaved"));
    } catch (error) {
      console.log("Error saving list:", error);
    }
  };

  const openSavedLists = async () => {
    setSavedLists(await loadSavedLists());
    setSavedListsVisible(true);
  };

  const loadList = (list) => {
    const apply = () => {
      const loadedFriends = Array.isArray(list.friends) ? list.friends : [];
      const friendIds = loadedFriends.map((friend) => friend.id);
      setFriends(loadedFriends);
      setSelectedIds(
        (Array.isArray(list.selectedIds) ? list.selectedIds : []).filter(
          (id) => friendIds.includes(id)
        )
      );
      if (findCurrency(list.currency)) setCurrencyCode(list.currency);
      setCurrentListName(list.name);
      // A shared list reconnects and catches up with others' changes.
      if (list.sharedToken && list.sharedBase) {
        sharedBaseRef.current = list.sharedBase;
        setSharedStatus("synced");
        setSharedToken(list.sharedToken);
      } else {
        disconnectShared();
      }
      setFriendName("");
      setExpenseAmount("");
      setExpenseDescription("");
      setSplitOpen(false);
      const complete =
        loadedFriends.length >= 2 &&
        loadedFriends.some((friend) => friend.expenses.length > 0);
      goToStep(complete ? 3 : 1);
      setSavedListsVisible(false);
      track("list_loaded");
      toast.show(i18n.t("listLoaded"));
    };
    if (friends.length === 0) {
      apply();
      return;
    }
    Alert.alert("", i18n.t("confirmLoadList", { name: list.name }), [
      { text: i18n.t("cancelButton"), style: "cancel" },
      { text: i18n.t("loadButton"), onPress: apply },
    ]);
  };

  const deleteList = (list) => {
    Alert.alert("", i18n.t("confirmDeleteList", { name: list.name }), [
      { text: i18n.t("cancelButton"), style: "cancel" },
      {
        text: i18n.t("deleteButton"),
        style: "destructive",
        onPress: async () => {
          const updated = savedLists.filter((item) => item.id !== list.id);
          setSavedLists(updated);
          try {
            await writeSavedLists(updated);
          } catch (error) {
            console.log("Error deleting list:", error);
          }
        },
      },
    ]);
  };

  const inputDirectionStyle = isRTL ? styles.inputRTL : null;

  const renderFriendsStep = () => (
    <>
      <CardHeader
        title={i18n.t("friendsTitle")}
        description={i18n.t("friendsDesc")}
      />
      <Animated.View style={[styles.inputRow, friendShakeStyle]}>
        <AppInput
          value={friendName}
          onChangeText={(text) => {
            setFriendName(text);
            setFriendError("");
          }}
          placeholder={i18n.t("friendNamePlaceholder")}
          maxLength={30}
          autoCapitalize="words"
          returnKeyType="done"
          submitBehavior="submit"
          onSubmitEditing={addFriend}
          style={inputDirectionStyle}
        />
        <GradientButton
          small
          icon="plus"
          title={i18n.t("addButton")}
          onPress={addFriend}
          style={styles.inputRowButton}
        />
      </Animated.View>
      <ErrorText message={friendError} />
      {friends.length === 0 ? (
        <FadeIn style={styles.emptyState}>
          <View style={styles.emptyStateIcon}>
            <Feather name="users" size={30} color={PURPLE} />
          </View>
          <AppText style={styles.emptyText}>{i18n.t("noFriendsYet")}</AppText>
        </FadeIn>
      ) : (
        friends.map((friend) => (
          <FadeIn key={friend.id} style={styles.listRow}>
            <Avatar name={friend.name} />
            <AppText style={styles.listRowTitle} numberOfLines={1}>
              {friend.name}
            </AppText>
            <TouchableOpacity
              onPress={() => removeFriend(friend)}
              hitSlop={8}
            >
              <Feather name="x-circle" size={24} color="#BDBDBD" />
            </TouchableOpacity>
          </FadeIn>
        ))
      )}
    </>
  );

  const renderExpensesStep = () => (
    <>
      <CardHeader
        title={i18n.t("expensesTitle")}
        description={i18n.t("expensesDesc")}
      />
      <AppText style={styles.fieldLabel}>{i18n.t("whoPaid")}</AppText>
      <View style={styles.chipsRow}>
        {friends.map((friend) => {
          const selected = friend.id === payerId;
          const chipContent = (
            <AppText
              style={[styles.chipText, selected && styles.chipTextSelected]}
              numberOfLines={1}
            >
              {friend.name}
            </AppText>
          );
          return (
            <TouchableOpacity
              key={friend.id}
              onPress={() => {
                setPayerId(friend.id);
                setExpenseError("");
              }}
            >
              {selected ? (
                <LinearGradient colors={GRADIENT} style={styles.chip}>
                  {chipContent}
                </LinearGradient>
              ) : (
                <View style={[styles.chip, styles.chipUnselected]}>
                  {chipContent}
                </View>
              )}
            </TouchableOpacity>
          );
        })}
      </View>
      <Animated.View style={[styles.inputRow, expenseShakeStyle]}>
        <TouchableOpacity
          onPress={onExpenseCurrencyPress}
          accessibilityLabel={i18n.t("expenseCurrencyTitle")}
          style={styles.currencyButton}
        >
          <Text allowFontScaling={false} style={styles.currencyButtonFlag}>
            {currencyItem(expenseCurrency ?? currencyCode)?.flag}
          </Text>
          <AppText style={styles.currencyButtonText}>
            {expenseCurrency ?? currencyCode}
          </AppText>
          <Feather
            name={isPro ? "chevron-down" : "lock"}
            size={isPro ? 16 : 12}
            color={PURPLE}
          />
        </TouchableOpacity>
        <AppInput
          value={expenseAmount}
          onChangeText={(text) => {
            setExpenseAmount(text);
            setExpenseError("");
          }}
          placeholder={i18n.t("expenseAmountPlaceholder")}
          keyboardType="decimal-pad"
          maxLength={12}
          returnKeyType="next"
          onSubmitEditing={() => descriptionInput.current?.focus()}
          style={[styles.amountInput, inputDirectionStyle]}
        />
      </Animated.View>
      <View style={styles.inputRow}>
        <AppInput
          ref={descriptionInput}
          value={expenseDescription}
          onChangeText={setExpenseDescription}
          placeholder={i18n.t("expenseDescriptionPlaceholder")}
          maxLength={40}
          returnKeyType="done"
          submitBehavior="blurAndSubmit"
          onSubmitEditing={addExpense}
          style={[styles.inputBelow, inputDirectionStyle]}
        />
      </View>
      {expenseCurrency && expenseCurrency !== currencyCode ? (
        <AppText style={styles.conversionHint}>
          {i18n.t("expenseCurrencyHint", { currency: currencyCode })}
        </AppText>
      ) : null}
      <TouchableOpacity
        onPress={toggleSplitOpen}
        hitSlop={6}
        style={styles.splitToggle}
      >
        <Feather name="users" size={16} color={PURPLE} />
        <AppText style={styles.splitToggleText} numberOfLines={2}>
          {i18n.t("splitAdvanced")}
        </AppText>
        {isPro ? (
          <Feather
            name={splitOpen ? "chevron-up" : "chevron-down"}
            size={18}
            color={PURPLE}
          />
        ) : (
          <ProBadge />
        )}
      </TouchableOpacity>
      {splitOpen ? (
        <View style={styles.splitPanel}>
          <SplitChips
            friends={friends}
            selectedIds={splitIds}
            onToggle={(id) => {
              setExpenseError("");
              setSplitIds((prev) => toggleId(prev, id));
            }}
          />
          <AppText style={styles.splitHint}>{i18n.t("splitHint")}</AppText>
        </View>
      ) : null}
      <ErrorText message={expenseError} />
      <GradientButton
        icon="plus"
        title={i18n.t("addExpenseButton")}
        onPress={addExpense}
        style={styles.fullWidthButton}
      />
      <View style={styles.divider} />
      {friends.map((friend) => (
        <View key={friend.id} style={styles.expenseGroup}>
          <View style={styles.expenseGroupHeader}>
            <Avatar name={friend.name} size={26} />
            <AppText style={styles.expenseGroupName} numberOfLines={1}>
              {friend.name}
            </AppText>
            {friend.expenses.length > 0 ? (
              <AppText style={styles.mutedText}>
                {i18n.t("totalLabel", {
                  amount: formatMoney(sumExpenses(friend)),
                })}
              </AppText>
            ) : null}
          </View>
          {friend.expenses.length === 0 ? (
            <AppText style={styles.emptyTextSmall}>
              {i18n.t("noExpensesYet")}
            </AppText>
          ) : (
            friend.expenses.map((expense) => {
              const splitWith = getSplitWith(expense);
              return (
                <FadeIn key={expense.id}>
                <TouchableOpacity
                  onPress={() => openExpenseEdit(friend, expense)}
                  activeOpacity={0.7}
                  style={styles.expenseRow}
                >
                  <Feather
                    name={splitWith ? "users" : "tag"}
                    size={16}
                    color="#BD1865"
                  />
                  <View style={styles.expenseDescription}>
                    <AppText numberOfLines={1}>
                      {expense.description || i18n.t("generalExpense")}
                    </AppText>
                    {expense.original ? (
                      <AppText style={styles.expenseSharedBy} numberOfLines={1}>
                        {i18n.t("paidOriginal", {
                          amount: formatOriginal(expense.original),
                        })}
                      </AppText>
                    ) : null}
                    {splitWith ? (
                      <AppText style={styles.expenseSharedBy} numberOfLines={2}>
                        {i18n.t("sharedBy", {
                          names: friends
                            .filter((item) => splitWith.includes(item.id))
                            .map((item) => item.name)
                            .join(", "),
                        })}
                      </AppText>
                    ) : null}
                  </View>
                  <AppText style={styles.expenseAmount}>
                    {formatMoney(expense.amount)}
                  </AppText>
                  <TouchableOpacity
                    onPress={() => removeExpense(friend.id, expense.id)}
                    hitSlop={8}
                  >
                    <Feather name="trash-2" size={18} color={DANGER} />
                  </TouchableOpacity>
                </TouchableOpacity>
                </FadeIn>
              );
            })
          )}
        </View>
      ))}
    </>
  );

  const renderParticipantsStep = () => (
    <>
      <CardHeader
        title={i18n.t("participantsTitle")}
        description={i18n.t("participantsDesc")}
      />
      <View style={styles.selectionButtonsRow}>
        <OutlineButton
          small
          icon="check-square"
          title={i18n.t("selectAll")}
          onPress={() => {
            setStepError("");
            setSelectedIds(friends.map((friend) => friend.id));
          }}
          style={styles.flexButton}
        />
        <OutlineButton
          small
          icon="square"
          title={i18n.t("clearSelection")}
          onPress={() => setSelectedIds([])}
          style={styles.flexButton}
        />
      </View>
      {friends.map((friend) => {
        const selected = selectedIds.includes(friend.id);
        return (
          <TouchableOpacity
            key={friend.id}
            onPress={() => toggleParticipant(friend.id)}
            activeOpacity={0.7}
            style={[
              styles.participantRow,
              selected && styles.participantRowSelected,
            ]}
          >
            <Feather
              name={selected ? "check-square" : "square"}
              size={24}
              color={selected ? PURPLE : "#9E9E9E"}
            />
            <View style={[styles.participantAvatar, !selected && styles.mutedAvatar]}>
              <Avatar name={friend.name} size={30} />
            </View>
            <View style={styles.participantName}>
              <AppText style={styles.participantNameText} numberOfLines={1}>
                {friend.name}
              </AppText>
              {friend.expenses.length > 0 ? (
                <AppText style={styles.mutedText} numberOfLines={1}>
                  {i18n.t("spentLabel", {
                    amount: formatMoney(sumExpenses(friend)),
                  })}
                </AppText>
              ) : null}
            </View>
            {selected ? (
              <View style={styles.sharesStepper}>
                <View style={styles.sharesStepperRow}>
                  <TouchableOpacity
                    onPress={() => adjustShares(friend.id, -MIN_SHARES)}
                    disabled={getShares(friend) <= MIN_SHARES}
                    hitSlop={6}
                    style={styles.sharesStepperButton}
                  >
                    <Feather
                      name="minus"
                      size={18}
                      color={getShares(friend) <= MIN_SHARES ? "#CECECE" : PURPLE}
                    />
                  </TouchableOpacity>
                  <AppText style={styles.sharesValue}>
                    {formatShares(getShares(friend))}
                  </AppText>
                  <TouchableOpacity
                    onPress={() => adjustShares(friend.id, MIN_SHARES)}
                    disabled={getShares(friend) >= MAX_SHARES}
                    hitSlop={6}
                    style={styles.sharesStepperButton}
                  >
                    <Feather
                      name="plus"
                      size={18}
                      color={getShares(friend) >= MAX_SHARES ? "#CECECE" : PURPLE}
                    />
                  </TouchableOpacity>
                </View>
                <AppText style={styles.sharesLabel}>
                  {i18n.t("sharesLabel")}
                </AppText>
              </View>
            ) : null}
          </TouchableOpacity>
        );
      })}
      <AppText style={styles.selectionSummary}>
        {selectedIds.length === 0
          ? i18n.t("noneSelected")
          : `${i18n.t("selectedCount", {
              count: selectedIds.length,
              total: friends.length,
            })} · ${i18n.t("sharesSummary", {
              shares: formatShares(results.totalShares),
            })}`}
      </AppText>
      <AppText style={styles.sharesHint}>{i18n.t("sharesHint")}</AppText>
    </>
  );

  const renderResultsModal = () => (
    <Modal
      transparent
      animationType="slide"
      statusBarTranslucent
      navigationBarTranslucent
      visible={resultsVisible}
      onRequestClose={closeResults}
    >
      <View style={styles.modalOverlay}>
        <View
          style={[
            styles.resultsCard,
            { maxHeight: screenHeight - insets.top - insets.bottom - 32 },
          ]}
        >
          <TouchableOpacity
            onPress={closeResults}
            hitSlop={8}
            accessibilityLabel={i18n.t("close")}
            style={styles.resultsClose}
          >
            <Feather name="x" size={20} color="#616161" />
          </TouchableOpacity>
          <ScrollView
            style={styles.resultsScroll}
            contentContainerStyle={styles.resultsContent}
          >
            <ResultsContent
              friends={friends}
              selectedIds={selectedIds}
              results={results}
              formatMoney={formatMoney}
              listName={currentListName}
              animate
            />
            {!isPro && proPrice ? (
              <ProCard price={proPrice} onPress={() => openPro("results")} />
            ) : null}
          </ScrollView>

          <View style={styles.dialogButtonsRow}>
            <GradientButton
              small
              icon="share-2"
              title={i18n.t("share")}
              onPress={shareResults}
              style={styles.flexButton}
            />
            <OutlineButton
              small
              icon={isPro ? "file-text" : "lock"}
              title={i18n.t("exportPdf")}
              onPress={onPdfPress}
              style={styles.flexButton}
            />
            <OutlineButton
              small
              icon="save"
              title={i18n.t("saveList")}
              onPress={openSaveModal}
              style={styles.flexButton}
            />
          </View>
        </View>
        <View
          ref={resultsShotRef}
          collapsable={false}
          pointerEvents="none"
          style={[styles.resultsContent, styles.shareSnapshot]}
        >
          <ResultsContent
            friends={friends}
            selectedIds={selectedIds}
            results={results}
            formatMoney={formatMoney}
            listName={currentListName}
          />
          <ShareFooter />
        </View>
        <ToastView toast={toast} bottom={insets.bottom + 24} />
      </View>
      {/* Rendered inside the results modal so iOS can stack it on top. */}
      <SaveListModal
        visible={saveModalVisible && resultsVisible}
        name={saveListName}
        onChangeName={(text) => {
          setSaveListName(text);
          setSaveError("");
        }}
        error={saveError}
        shakeStyle={saveShakeStyle}
        onSave={saveCurrentList}
        onClose={() => setSaveModalVisible(false)}
      />
    </Modal>
  );

  const renderSavedListsModal = () => (
    <Modal
      transparent
      animationType="slide"
      statusBarTranslucent
      navigationBarTranslucent
      visible={savedListsVisible}
      onRequestClose={() => setSavedListsVisible(false)}
    >
      <View style={styles.modalOverlay}>
        <View
          style={[
            styles.dialogCard,
            { maxHeight: screenHeight - insets.top - insets.bottom - 32 },
          ]}
        >
          <AppText style={styles.dialogTitle}>
            {i18n.t("savedListsTitle")}
          </AppText>
          <ScrollView style={styles.savedListsScroll}>
            {savedLists.length === 0 ? (
              <AppText style={styles.emptyText}>
                {i18n.t("noSavedLists")}
              </AppText>
            ) : (
              savedLists.map((list) => {
                const listFriends = Array.isArray(list.friends)
                  ? list.friends
                  : [];
                const listTotal = listFriends.reduce(
                  (sum, friend) => sum + sumExpenses(friend),
                  0
                );
                const listSymbol =
                  findCurrency(list.currency)?.symbol ?? currencySymbol;
                return (
                  <View key={list.id} style={styles.savedListRow}>
                    <TouchableOpacity
                      style={styles.savedListInfo}
                      onPress={() => loadList(list)}
                    >
                      <AppText style={styles.savedListName} numberOfLines={1}>
                        {list.name}
                      </AppText>
                      <AppText style={styles.mutedText} numberOfLines={1}>
                        {`${new Date(list.savedAt).toLocaleDateString()} · ${i18n.t(
                          "friendsCount",
                          { count: listFriends.length }
                        )} · ${listSymbol}${formatAmount(listTotal)}`}
                      </AppText>
                    </TouchableOpacity>
                    <TouchableOpacity
                      onPress={() => loadList(list)}
                      hitSlop={6}
                      style={styles.savedListAction}
                    >
                      <Feather name="folder" size={22} color={PURPLE} />
                    </TouchableOpacity>
                    <TouchableOpacity
                      onPress={() => deleteList(list)}
                      hitSlop={6}
                      style={styles.savedListAction}
                    >
                      <Feather name="trash-2" size={22} color="#E53935" />
                    </TouchableOpacity>
                  </View>
                );
              })
            )}
          </ScrollView>
          <OutlineButton
            title={i18n.t("close")}
            onPress={() => setSavedListsVisible(false)}
            style={styles.fullWidthButton}
          />
        </View>
      </View>
    </Modal>
  );

  const renderDescriptionModal = () => {
    const rtlTextStyle = {
      textAlign: isRTL ? "left" : "right",
      writingDirection: isRTL ? "rtl" : "ltr",
    };
    const features = [
      { icon: "users", title: "addFriendsTitle", desc: "addFriendsDesc" },
      { icon: "edit-3", title: "recordExpensesTitle", desc: "recordExpensesDesc" },
      {
        icon: "check-circle",
        title: "autoCalculationTitle",
        desc: "autoCalculationDesc",
      },
      { icon: "share-2", title: "easySharingTitle", desc: "easySharingDesc" },
    ];
    return (
      <Modal
        visible={showDescription}
        animationType="slide"
        transparent
        statusBarTranslucent
        navigationBarTranslucent
        onShow={() =>
          descriptionScrollRef.current?.scrollTo({ y: 0, animated: false })
        }
        onRequestClose={() => setShowDescription(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.descriptionCard}>
            <TouchableOpacity
              onPress={() => setShowDescription(false)}
              style={styles.descriptionClose}
            >
              <Feather name="x-circle" size={28} color={PURPLE} />
            </TouchableOpacity>
            <ScrollView
              ref={descriptionScrollRef}
              contentContainerStyle={styles.descriptionContent}
            >
              <Text style={styles.descriptionTitle}>
                {RTL_MARK + i18n.t("whatIsJuba")}
              </Text>
              <Text style={styles.descriptionText}>
                {RTL_MARK + i18n.t("appDescription")}
              </Text>
              <View style={styles.featuresGrid}>
                {features.map((feature) => (
                  <View key={feature.icon} style={styles.featureRow}>
                    <Feather
                      name={feature.icon}
                      size={28}
                      color={PURPLE}
                      style={styles.featureIcon}
                    />
                    <View style={styles.featureTextContainer}>
                      <Text style={[styles.featureTitle, rtlTextStyle]}>
                        {RTL_MARK + i18n.t(feature.title)}
                      </Text>
                      <Text style={[styles.featureDesc, rtlTextStyle]}>
                        {RTL_MARK + i18n.t(feature.desc)}
                      </Text>
                    </View>
                  </View>
                ))}
              </View>
              <View style={styles.howItWorksBox}>
                <Text style={[styles.howItWorksTitle, rtlTextStyle]}>
                  {RTL_MARK + i18n.t("howItWorksTitle")}
                </Text>
                {[1, 2, 3, 4, 5].map((step) => (
                  <Text key={step} style={[styles.howItWorksStep, rtlTextStyle]}>
                    {`${RTL_MARK}${step}. ${i18n.t(`howStep${step}`)}`}
                  </Text>
                ))}
              </View>
              <View style={styles.privacyLinks}>
                <TouchableOpacity
                  onPress={() =>
                    Linking.openURL(
                      `${PRIVACY_POLICY_URL}?lang=${i18n.locale === "he" ? "he" : "en"}`
                    ).catch(() => {})
                  }
                >
                  <Text style={styles.privacyLink}>{i18n.t("privacyPolicy")}</Text>
                </TouchableOpacity>
                {privacyOptionsRequired ? (
                  <TouchableOpacity onPress={openPrivacyOptions}>
                    <Text style={styles.privacyLink}>
                      {i18n.t("privacySettings")}
                    </Text>
                  </TouchableOpacity>
                ) : null}
              </View>
              {deviceId ? (
                <Text style={styles.deviceIdText}>
                  {`${i18n.t("deviceIdLabel")}: ${deviceId.slice(0, 8)}`}
                </Text>
              ) : null}
            </ScrollView>
          </View>
        </View>
      </Modal>
    );
  };

  if (!appReady) {
    return (
      <View style={styles.loadingContainer}>
        <Image
          style={styles.introLogoImage}
          source={require("./assets/icon-apple.png")}
        />
      </View>
    );
  }

  const showBanner = canRequestAds && !adsOff;
  const banner = (unitId) =>
    showBanner ? (
      <View style={[styles.banner, { paddingBottom: insets.bottom }]}>
        <BannerAd
          unitId={unitId}
          size={BannerAdSize.ANCHORED_ADAPTIVE_BANNER}
          requestOptions={{
            requestNonPersonalizedAdsOnly: !isTrackingPermission,
          }}
        />
      </View>
    ) : null;

  return (
    <View style={styles.root}>
      <StatusBar style="light" />
      <LinearGradient
        colors={GRADIENT}
        style={[styles.header, { paddingTop: insets.top + verticalScale(12) }]}
      >
        <TouchableOpacity
          onPress={() => setShowDescription(true)}
          hitSlop={10}
          style={[styles.headerInfoButton, { top: insets.top + 10 }]}
        >
          <Feather name="info" size={24} color="white" />
        </TouchableOpacity>
        <TouchableOpacity
          onPress={recommendApp}
          hitSlop={10}
          accessibilityLabel={i18n.t("recommendApp")}
          style={[styles.headerRecommendButton, { top: insets.top + 10 }]}
        >
          <Feather name="user-plus" size={24} color="white" />
        </TouchableOpacity>
        <TouchableOpacity
          onPress={() => setLanguageOpen(true)}
          hitSlop={10}
          accessibilityLabel={i18n.t("languageTitle")}
          style={[styles.headerLanguageButton, { top: insets.top + 10 }]}
        >
          <Feather name="globe" size={24} color="white" />
        </TouchableOpacity>
        <TouchableOpacity
          onPress={() => openPro("header")}
          hitSlop={8}
          accessibilityLabel={i18n.t("proTitle")}
          style={[
            styles.headerProButton,
            isPro && styles.headerProButtonActive,
            { top: insets.top + 10 },
          ]}
        >
          <Feather name="star" size={12} color={isPro ? "white" : PURPLE} />
          <AppText style={[styles.headerProText, isPro && { color: "white" }]}>
            PRO
          </AppText>
        </TouchableOpacity>
        <AppText style={styles.headerTitle}>JUBA</AppText>
        <AppText style={styles.headerSubtitle}>
          {i18n.t("expenseCalculator")}
        </AppText>
      </LinearGradient>

      <View style={styles.toolbar}>
        <TouchableOpacity
          onPress={() => setCurrencyOpen(true)}
          accessibilityLabel={i18n.t("listCurrencyTitle")}
          style={styles.toolbarButton}
        >
          <View style={styles.toolbarCurrency}>
            <Text allowFontScaling={false} style={styles.toolbarFlag}>
              {currencyItem(currencyCode)?.flag}
            </Text>
            <AppText style={styles.toolbarCurrencyCode}>{currencyCode}</AppText>
          </View>
          <AppText style={styles.toolbarButtonText} numberOfLines={2}>
            {i18n.t("currencyLabel")}
          </AppText>
        </TouchableOpacity>
        <ToolbarButton
          icon="folder"
          label={i18n.t("savedListsTitle")}
          onPress={openSavedLists}
        />
        <ToolbarButton
          icon="save"
          label={i18n.t("saveList")}
          onPress={openSaveModal}
        />
        <ToolbarButton
          icon="file-plus"
          label={i18n.t("newList")}
          onPress={startNewList}
        />
      </View>

      <KeyboardAvoidingView behavior="padding" style={styles.flex}>
        <ScrollView
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          contentContainerStyle={[
            styles.scrollContent,
            { paddingBottom: (showBanner ? 0 : insets.bottom) + 16 },
          ]}
        >
          <StepIndicator currentStep={currentStep} onStepPress={goToStep} />
          <SharedListBar
            visible={friends.length > 0 || !!sharedToken}
            shared={!!sharedToken}
            status={sharedStatus}
            busy={sharingBusy}
            onShare={shareListLink}
            onStop={confirmStopSharing}
          />
          <View style={styles.card}>
            <StepTransition
              key={currentStep}
              direction={stepDirectionRef.current}
            >
              {currentStep === 1 ? renderFriendsStep() : null}
              {currentStep === 2 ? renderExpensesStep() : null}
              {currentStep === 3 ? renderParticipantsStep() : null}
            </StepTransition>
          </View>
          <ErrorText message={stepError} style={stepShakeStyle} />
          <View style={styles.navRow}>
            {currentStep > 1 ? (
              <OutlineButton
                icon={isRTL ? "chevron-right" : "chevron-left"}
                title={i18n.t("previous")}
                onPress={() => goToStep(currentStep - 1)}
                style={styles.flexButton}
              />
            ) : (
              <View style={styles.flex} />
            )}
            {currentStep < 3 ? (
              <GradientButton
                title={i18n.t("next")}
                onPress={onNext}
                style={styles.flexButton}
              />
            ) : (
              <GradientButton
                icon="check-circle"
                title={i18n.t("calculate")}
                onPress={onCalculate}
                style={styles.flexButton}
              />
            )}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
      {banner(adUnitId)}

      {Platform.OS === "ios" ? (
        <InputAccessoryView nativeID={inputAccessoryViewID}>
          <View style={styles.accessory}>
            <TouchableOpacity onPress={() => Keyboard.dismiss()}>
              <Text style={styles.accessoryText}>Close</Text>
            </TouchableOpacity>
          </View>
        </InputAccessoryView>
      ) : null}

      <ToastView
        toast={toast}
        bottom={insets.bottom + (showBanner ? 84 : 24)}
      />
      {renderDescriptionModal()}
      {renderResultsModal()}
      {renderSavedListsModal()}
      <ExpenseEditorModal
        edit={expenseEdit}
        isPro={isPro}
        onLockedSplit={() => openPro("split")}
        friends={friends}
        currencySymbol={currencySymbol}
        onChange={changeExpenseEdit}
        onToggle={(id) => {
          setExpenseEditError("");
          setExpenseEdit((prev) => ({ ...prev, ids: toggleId(prev.ids, id) }));
        }}
        onSelectAll={() =>
          changeExpenseEdit({ ids: friends.map((friend) => friend.id) })
        }
        error={expenseEditError}
        shakeStyle={expenseEditShakeStyle}
        onSave={saveExpenseEdit}
        onDelete={deleteEditedExpense}
        onClose={() => setExpenseEdit(null)}
      />
      <CurrencyPickerModal
        visible={currencyOpen}
        title={i18n.t("listCurrencyTitle")}
        hint={i18n.t("listCurrencyHint")}
        selected={currencyCode}
        onSelect={(code) => {
          if (code !== currencyCode) track("currency_changed", { code });
          setCurrencyCode(code);
          setCurrencyOpen(false);
        }}
        onClose={() => setCurrencyOpen(false)}
      />
      <CurrencyPickerModal
        visible={currencyPickerOpen}
        title={i18n.t("expenseCurrencyTitle")}
        hint={i18n.t("expenseCurrencyHint", { currency: currencyCode })}
        selected={expenseCurrency ?? currencyCode}
        showAttribution
        onSelect={(code) => {
          track("expense_currency", { code });
          setExpenseCurrency(code === currencyCode ? null : code);
          setExpenseError("");
          setCurrencyPickerOpen(false);
        }}
        onClose={() => setCurrencyPickerOpen(false)}
      />
      <LanguagePickerModal
        visible={languageOpen}
        selected={appLanguage}
        onSelect={changeLanguage}
        onClose={() => setLanguageOpen(false)}
      />
      {launchIntroDone ? null : (
        <LaunchIntro onDone={() => setLaunchIntroDone(true)} />
      )}
      <ProModal
        visible={proReason !== null}
        isPro={isPro}
        price={proPrice}
        buying={buying}
        onBuy={() => {
          track("pro_purchase_started", { reason: proReason });
          buyPro();
        }}
        onRestore={restorePurchase}
        canWatchAd={proReason === "pdf" && rewardedLoaded}
        onWatchAd={watchAdForPdf}
        onClose={() => setProReason(null)}
      />
      <SaveListModal
        visible={saveModalVisible && !resultsVisible}
        name={saveListName}
        onChangeName={(text) => {
          setSaveListName(text);
          setSaveError("");
        }}
        error={saveError}
        shakeStyle={saveShakeStyle}
        onSave={saveCurrentList}
        onClose={() => setSaveModalVisible(false)}
      />
    </View>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <Main />
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  root: {
    flex: 1,
    backgroundColor: "#EDEDED",
  },
  text: {
    fontFamily: "Varela",
    color: "#2B2B2B",
  },
  loadingContainer: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: "white",
  },
  header: {
    alignItems: "center",
    justifyContent: "center",
    paddingBottom: verticalScale(14),
    elevation: 5,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 4,
  },
  headerInfoButton: {
    position: "absolute",
    end: 16,
  },
  headerRecommendButton: {
    position: "absolute",
    start: 16,
  },
  headerLanguageButton: {
    position: "absolute",
    start: 56,
  },
  languageIcon: {
    marginEnd: 14,
  },
  languageName: {
    fontSize: 16,
    color: "#2B2B2B",
    // Names in Arabic or Hebrew would otherwise align to the other side.
    textAlign: "left",
  },
  headerTitle: {
    color: "white",
    fontSize: moderateScale(44),
  },
  headerSubtitle: {
    color: "white",
    fontSize: 18,
  },
  toolbar: {
    flexDirection: "row",
    alignItems: "flex-start",
    paddingHorizontal: 4,
    paddingVertical: 8,
    backgroundColor: "white",
    borderBottomWidth: 1,
    borderBottomColor: "#E0E0E0",
  },
  toolbarButton: {
    flex: 1,
    alignItems: "center",
    paddingHorizontal: 2,
  },
  toolbarButtonText: {
    fontSize: 12,
    lineHeight: 15,
    color: PURPLE,
    marginTop: 3,
    textAlign: "center",
  },
  toolbarCurrency: {
    flexDirection: "row",
    alignItems: "center",
    height: 22,
  },
  toolbarFlag: {
    fontSize: 18,
  },
  toolbarCurrencyCode: {
    color: PURPLE,
    fontSize: 14,
    fontWeight: "bold",
    marginStart: 4,
  },
  scrollContent: {
    alignItems: "center",
    paddingTop: 4,
  },
  banner: {
    alignItems: "center",
    backgroundColor: "white",
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: "#D6D6D6",
  },
  stepIndicator: {
    flexDirection: "row",
    alignItems: "flex-start",
    width: "92%",
    maxWidth: CONTENT_MAX_WIDTH,
    marginBottom: 12,
  },
  stepItem: {
    alignItems: "center",
    width: 84,
  },
  stepCircle: {
    width: 32,
    height: 32,
    borderRadius: 16,
    justifyContent: "center",
    alignItems: "center",
  },
  stepCircleInactive: {
    backgroundColor: "white",
    borderWidth: 1,
    borderColor: "#BDBDBD",
  },
  stepNumber: {
    color: "#9E9E9E",
    fontSize: 15,
  },
  stepNumberActive: {
    color: "white",
    fontSize: 15,
  },
  stepLabel: {
    marginTop: 4,
    fontSize: 12,
    color: "#757575",
  },
  stepLabelActive: {
    color: PURPLE,
  },
  stepLine: {
    flex: 1,
    height: 2,
    marginTop: 15,
    backgroundColor: "#BDBDBD",
    overflow: "hidden",
  },
  stepLineFill: {
    height: "100%",
    backgroundColor: PURPLE,
  },
  card: {
    backgroundColor: "white",
    borderRadius: moderateScale(12),
    width: "92%",
    maxWidth: CONTENT_MAX_WIDTH,
    padding: 16,
    elevation: 2,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.1,
    shadowRadius: 3,
  },
  cardHeader: {
    alignItems: "center",
    marginBottom: 12,
  },
  cardTitle: {
    color: "#474747",
    fontSize: 22,
    textAlign: "center",
  },
  cardDescription: {
    color: "grey",
    textAlign: "center",
    marginTop: 4,
  },
  input: {
    flex: 1,
    minWidth: 0,
    height: 48,
    borderWidth: 1,
    borderColor: "#CECECE",
    borderRadius: 12,
    paddingHorizontal: 12,
    fontFamily: "Varela",
    fontSize: 16,
    color: "#2B2B2B",
    backgroundColor: "white",
  },
  inputRTL: {
    textAlign: "right",
    writingDirection: "rtl",
  },
  inputRow: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: 4,
  },
  inputRowButton: {
    marginStart: 8,
  },
  amountInput: {
    flex: 1,
  },
  inputBelow: {
    marginTop: 4,
  },
  errorText: {
    color: "#E53935",
    textAlign: "center",
    marginTop: 6,
  },
  emptyText: {
    color: "grey",
    textAlign: "center",
    paddingVertical: 16,
  },
  emptyState: {
    alignItems: "center",
    paddingTop: 16,
  },
  emptyStateIcon: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: "#F3E6F8",
    justifyContent: "center",
    alignItems: "center",
  },
  participantAvatar: {
    marginStart: 10,
  },
  mutedAvatar: {
    opacity: 0.35,
  },
  emptyTextSmall: {
    color: "#9E9E9E",
    fontSize: 13,
    paddingVertical: 4,
    paddingHorizontal: 34,
  },
  mutedText: {
    color: "#9E9E9E",
    fontSize: 13,
  },
  listRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: "#F0F0F0",
  },
  listRowTitle: {
    flex: 1,
    fontSize: 16,
    marginHorizontal: 10,
  },
  avatar: {
    justifyContent: "center",
    alignItems: "center",
  },
  avatarText: {
    color: "white",
    fontFamily: "Varela",
    fontWeight: "bold",
  },
  fieldLabel: {
    color: "#474747",
    fontSize: 15,
    marginBottom: 8,
  },
  chipsRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    marginBottom: 8,
  },
  chip: {
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 8,
    marginEnd: 8,
    marginBottom: 8,
    maxWidth: horizontalScale(180),
  },
  chipUnselected: {
    borderWidth: 1,
    borderColor: "#CECECE",
    backgroundColor: "#FAFAFA",
  },
  chipText: {
    fontSize: 14,
  },
  chipTextSelected: {
    color: "white",
  },
  fullWidthButton: {
    alignSelf: "stretch",
    marginTop: 12,
  },
  divider: {
    height: 1,
    backgroundColor: "#E0E0E0",
    marginVertical: 14,
    alignSelf: "stretch",
  },
  expenseGroup: {
    marginBottom: 12,
  },
  expenseGroupHeader: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 4,
  },
  expenseGroupName: {
    flex: 1,
    fontSize: 16,
    marginHorizontal: 8,
  },
  expenseRow: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#F7F2F9",
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    marginTop: 4,
  },
  expenseDescription: {
    flex: 1,
    marginHorizontal: 8,
  },
  expenseAmount: {
    marginEnd: 12,
  },
  expenseSharedBy: {
    color: "#9E9E9E",
    fontSize: 12,
    marginTop: 2,
  },
  splitToggle: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "stretch",
    marginTop: 10,
  },
  splitToggleText: {
    flexShrink: 1,
    color: PURPLE,
    fontSize: 14,
    marginHorizontal: 6,
  },
  intro: {
    ...StyleSheet.absoluteFillObject,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "white",
    overflow: "hidden",
  },
  introLogo: {
    width: 128,
    height: 128,
    borderRadius: 32,
    backgroundColor: "white",
    alignItems: "center",
    justifyContent: "center",
  },
  introLogoImage: {
    width: 100,
    height: 100,
  },
  introLetters: {
    position: "absolute",
    top: "50%",
    marginTop: 90,
    flexDirection: "row",
    // Letters of a Latin brand name, so always left to right.
    direction: "ltr",
  },
  introLetter: {
    color: "white",
    fontFamily: "Varela",
    fontSize: 52,
    letterSpacing: 6,
    marginHorizontal: 2,
  },
  sharedWrap: {
    width: "92%",
    maxWidth: CONTENT_MAX_WIDTH,
    marginBottom: 10,
  },
  sharedCta: {
    flexDirection: "row",
    alignItems: "center",
    padding: 12,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: "#E3C8EC",
    borderStyle: "dashed",
    backgroundColor: "#FBF6FC",
  },
  sharedCtaIcon: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: "center",
    justifyContent: "center",
    marginEnd: 12,
  },
  sharedCtaTitle: {
    color: PURPLE,
    fontSize: 15,
  },
  sharedCtaDesc: {
    color: "#757575",
    fontSize: 12,
    marginTop: 1,
  },
  sharedBar: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 14,
    backgroundColor: "white",
    borderWidth: 1,
    borderColor: "#E8F5E9",
  },
  sharedDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: "#43A047",
    marginEnd: 10,
  },
  sharedDotSyncing: {
    backgroundColor: "#FFB300",
  },
  sharedDotOffline: {
    backgroundColor: "#9E9E9E",
  },
  sharedBarTitle: {
    fontSize: 14,
  },
  sharedBarStatus: {
    color: "#757575",
    fontSize: 12,
  },
  sharedBarMore: {
    marginStart: 8,
    padding: 2,
  },
  proBadge: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 10,
    backgroundColor: PURPLE,
  },
  proBadgeText: {
    color: "white",
    fontSize: 11,
    fontWeight: "bold",
    marginStart: 3,
  },
  splitPanel: {
    marginTop: 8,
    padding: 10,
    paddingBottom: 4,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#D9B8E3",
    backgroundColor: "#F7F2F9",
  },
  splitHint: {
    color: "#9E9E9E",
    fontSize: 12,
    marginBottom: 6,
  },
  splitChip: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 10,
  },
  splitChipSelected: {
    borderWidth: 1,
    borderColor: PURPLE,
    backgroundColor: "white",
  },
  splitChipText: {
    fontSize: 14,
    marginStart: 6,
    flexShrink: 1,
  },
  editorCard: {
    maxHeight: "88%",
  },
  editorSectionLabel: {
    marginTop: 14,
  },
  editorSectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  flexShrink: {
    flexShrink: 1,
  },
  lockedChips: {
    opacity: 0.55,
  },
  dangerButton: {
    borderColor: DANGER,
  },
  selectionButtonsRow: {
    flexDirection: "row",
    marginBottom: 8,
  },
  participantRow: {
    flexDirection: "row",
    alignItems: "center",
    padding: 10,
    borderRadius: 10,
    marginTop: 6,
    borderWidth: 1,
    borderColor: "#EEEEEE",
  },
  participantRowSelected: {
    borderColor: "#D9B8E3",
    backgroundColor: "#F7F2F9",
  },
  participantName: {
    flex: 1,
    marginHorizontal: 10,
  },
  participantNameText: {
    fontSize: 16,
  },
  sharesStepper: {
    alignItems: "center",
  },
  sharesStepperRow: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#D9B8E3",
    borderRadius: 16,
    backgroundColor: "white",
  },
  sharesStepperButton: {
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  sharesValue: {
    minWidth: 28,
    textAlign: "center",
    fontSize: 15,
    color: PURPLE,
  },
  sharesLabel: {
    fontSize: 11,
    color: "#9E9E9E",
    marginTop: 2,
  },
  sharesHint: {
    color: "#9E9E9E",
    fontSize: 12,
    textAlign: "center",
    marginTop: 6,
  },
  selectionSummary: {
    color: "grey",
    textAlign: "center",
    marginTop: 12,
  },
  navRow: {
    flexDirection: "row",
    width: "92%",
    maxWidth: CONTENT_MAX_WIDTH,
    marginTop: 14,
  },
  button: {
    flexDirection: "row",
    height: 48,
    borderRadius: 24,
    paddingHorizontal: 18,
    justifyContent: "center",
    alignItems: "center",
  },
  buttonSmall: {
    height: 40,
    borderRadius: 20,
    paddingHorizontal: 12,
  },
  buttonIcon: {
    marginEnd: 6,
  },
  buttonText: {
    color: "white",
    fontSize: 17,
  },
  buttonTextSmall: {
    fontSize: 14,
  },
  outlineButton: {
    backgroundColor: "white",
    borderWidth: 1.5,
    borderColor: PURPLE,
  },
  outlineButtonText: {
    color: PURPLE,
  },
  flexButton: {
    flex: 1,
    marginHorizontal: 4,
  },
  disabled: {
    opacity: 0.5,
  },
  modalOverlay: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: "rgba(0, 0, 0, 0.5)",
  },
  dialogCard: {
    backgroundColor: "white",
    borderRadius: 16,
    width: "90%",
    maxWidth: 520,
    padding: 18,
    elevation: 6,
  },
  dialogTitle: {
    color: PURPLE,
    fontSize: 20,
    textAlign: "center",
    marginBottom: 6,
  },
  dialogButtonsRow: {
    flexDirection: "row",
    marginTop: 14,
  },
  resultsCard: {
    backgroundColor: "white",
    borderRadius: 16,
    width: RESULTS_WIDTH,
    maxWidth: "95%",
    paddingBottom: 12,
    paddingHorizontal: 8,
    elevation: 6,
  },
  resultsScroll: {
    flexGrow: 0,
  },
  resultsContent: {
    backgroundColor: "white",
    padding: 12,
  },
  shareSnapshot: {
    position: "absolute",
    top: 0,
    // Far off-screen in either orientation.
    left: longSide * 2,
    width: RESULTS_WIDTH,
    paddingHorizontal: 20,
  },
  shareFooter: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: 16,
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: 12,
  },
  shareFooterIcon: {
    width: 32,
    height: 32,
    borderRadius: 8,
    marginEnd: 10,
  },
  shareFooterText: {
    flex: 1,
  },
  shareFooterTitle: {
    color: "white",
    fontSize: 15,
  },
  shareFooterCta: {
    color: "white",
    fontSize: 11,
    opacity: 0.9,
  },
  resultsImage: {
    width: horizontalScale(250),
    height: verticalScale(100),
    alignSelf: "center",
  },
  resultsTitle: {
    fontSize: moderateScale(22),
    textAlign: "center",
  },
  resultsSubtitle: {
    color: "#9E9E9E",
    fontSize: 13,
    textAlign: "center",
    marginTop: 2,
    marginBottom: 12,
  },
  statsRow: {
    flexDirection: "row",
    marginBottom: 12,
  },
  statBox: {
    flex: 1,
    borderRadius: 10,
    padding: 10,
    marginHorizontal: 4,
    alignItems: "center",
  },
  statBoxTotal: {
    backgroundColor: "#F3E6F8",
  },
  statBoxPerFriend: {
    backgroundColor: "#FDE7F0",
  },
  statLabel: {
    color: "#757575",
    fontSize: 13,
  },
  statValue: {
    fontSize: moderateScale(20),
    marginTop: 4,
  },
  sectionTitle: {
    fontSize: 16,
    color: "#474747",
    marginBottom: 6,
  },
  breakdownRow: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#F5F5F5",
    borderRadius: 8,
    padding: 8,
    marginBottom: 4,
  },
  breakdownRowMuted: {
    backgroundColor: "#FAFAFA",
  },
  breakdownName: {
    flex: 1,
    marginHorizontal: 8,
  },
  transferRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "grey",
  },
  transferPerson: {
    width: RESULTS_WIDTH * 0.21,
    alignItems: "center",
  },
  transferName: {
    fontSize: moderateScale(12),
    textAlign: "center",
    marginTop: 2,
  },
  transferMiddle: {
    alignItems: "center",
    marginHorizontal: 4,
  },
  transferPays: {
    fontSize: moderateScale(11),
  },
  transferAmount: {
    flex: 1,
    fontSize: moderateScale(16),
    textAlign: "center",
  },
  savedListsScroll: {
    marginVertical: 8,
  },
  savedListRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: "#F0F0F0",
  },
  savedListInfo: {
    flex: 1,
  },
  savedListName: {
    fontSize: 16,
    marginBottom: 2,
  },
  savedListAction: {
    paddingHorizontal: 8,
  },
  toast: {
    position: "absolute",
    alignSelf: "center",
    backgroundColor: "rgba(40, 40, 40, 0.9)",
    borderRadius: 20,
    paddingHorizontal: 18,
    paddingVertical: 10,
    maxWidth: "90%",
  },
  toastText: {
    color: "white",
    textAlign: "center",
  },
  toastWithAction: {
    flexDirection: "row",
    alignItems: "center",
  },
  toastAction: {
    marginStart: 16,
  },
  toastActionText: {
    color: "#F48FB1",
    fontSize: 15,
    fontWeight: "bold",
  },
  accessory: {
    backgroundColor: "#f0f0f0",
    padding: 10,
    alignItems: "center",
  },
  accessoryText: {
    color: "#007bff",
    fontSize: 16,
  },
  descriptionCard: {
    backgroundColor: "#fff",
    borderRadius: 18,
    width: "90%",
    maxWidth: 520,
    maxHeight: "85%",
    elevation: 6,
    shadowColor: "#000",
    shadowOpacity: 0.2,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 2 },
    padding: 10,
  },
  descriptionClose: {
    position: "absolute",
    top: 10,
    right: 10,
    zIndex: 10,
  },
  descriptionContent: {
    padding: 5,
    marginHorizontal: 20,
  },
  descriptionTitle: {
    fontSize: 24,
    fontWeight: "bold",
    color: PURPLE,
    textAlign: "center",
    marginBottom: 10,
  },
  descriptionText: {
    fontSize: 16,
    color: "#333",
    textAlign: "center",
    marginBottom: 20,
  },
  featuresGrid: {
    marginBottom: 20,
  },
  featureRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    marginBottom: 16,
  },
  featureIcon: {
    marginRight: 12,
    marginTop: 2,
  },
  featureTextContainer: {
    flex: 1,
  },
  featureTitle: {
    fontWeight: "bold",
    fontSize: 16,
    color: PURPLE,
  },
  featureDesc: {
    fontSize: 14,
    color: "#666",
  },
  howItWorksBox: {
    backgroundColor: "#F3E6F8",
    borderRadius: 10,
    padding: 14,
    marginTop: 10,
  },
  howItWorksTitle: {
    fontWeight: "bold",
    fontSize: 16,
    marginBottom: 6,
    color: PURPLE,
  },
  howItWorksStep: {
    fontSize: 14,
    color: "#666",
    marginBottom: 2,
    paddingLeft: 8,
  },
  privacyLinks: {
    flexDirection: "row",
    justifyContent: "center",
    flexWrap: "wrap",
    gap: 20,
    marginTop: 20,
  },
  privacyLink: {
    fontSize: 14,
    color: PURPLE,
    textDecorationLine: "underline",
  },
  deviceIdText: {
    marginTop: 12,
    fontSize: 12,
    color: "#aaa",
    textAlign: "center",
  },
  proPromo: {
    flexDirection: "row",
    alignItems: "center",
    marginHorizontal: 8,
    marginTop: 24,
    marginBottom: 8,
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#E9D7EE",
    backgroundColor: "#FBF6FC",
  },
  proPromoIcon: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: PURPLE,
    justifyContent: "center",
    alignItems: "center",
    marginEnd: 10,
  },
  proPromoTitle: {
    color: PURPLE,
    fontSize: 15,
  },
  proPromoDesc: {
    color: "#757575",
    fontSize: 12,
    marginTop: 2,
    marginEnd: 8,
  },
  proSheet: {
    backgroundColor: "white",
    borderRadius: 20,
    width: "92%",
    maxWidth: 520,
    maxHeight: "90%",
    overflow: "hidden",
    elevation: 8,
  },
  proHeader: {
    alignItems: "center",
    paddingTop: 26,
    paddingBottom: 20,
    paddingHorizontal: 20,
  },
  proClose: {
    position: "absolute",
    top: 12,
    end: 12,
  },
  proStar: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: "white",
    justifyContent: "center",
    alignItems: "center",
  },
  proTitle: {
    color: "white",
    fontSize: 28,
    marginTop: 10,
  },
  proSubtitle: {
    color: "white",
    opacity: 0.9,
    fontSize: 15,
    marginTop: 2,
    textAlign: "center",
  },
  proBody: {
    padding: 18,
  },
  proFeature: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 14,
  },
  proFeatureIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "#F3E6F8",
    justifyContent: "center",
    alignItems: "center",
    marginEnd: 12,
  },
  proFeatureTitle: {
    fontSize: 16,
  },
  proActiveBox: {
    marginTop: 6,
    padding: 14,
    borderRadius: 12,
    backgroundColor: "#E8F5E9",
    alignItems: "center",
  },
  proActiveText: {
    color: "#2E7D32",
    fontSize: 16,
  },
  proUnavailable: {
    color: "#757575",
    fontSize: 13,
    textAlign: "center",
    marginTop: 8,
  },
  proRestore: {
    alignSelf: "center",
    marginTop: 14,
  },
  proRestoreText: {
    color: PURPLE,
    textDecorationLine: "underline",
  },
  headerProButton: {
    position: "absolute",
    end: 52,
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "white",
    borderRadius: 14,
    paddingHorizontal: 9,
    paddingVertical: 4,
  },
  headerProButtonActive: {
    backgroundColor: "rgba(255, 255, 255, 0.22)",
  },
  headerProText: {
    color: PURPLE,
    fontSize: 13,
    fontWeight: "bold",
    marginStart: 4,
  },
  sheetOverlay: {
    flex: 1,
    backgroundColor: "rgba(0, 0, 0, 0.5)",
  },
  sheet: {
    width: "100%",
    maxWidth: CONTENT_MAX_WIDTH,
    alignSelf: "center",
    backgroundColor: "white",
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 16,
    maxHeight: "88%",
    minHeight: "60%",
  },
  sheetHandle: {
    alignSelf: "center",
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: "#E0E0E0",
    marginTop: 8,
    marginBottom: 6,
  },
  sheetHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 6,
  },
  sheetTitle: {
    fontSize: 20,
    color: PURPLE,
  },
  sheetHint: {
    color: "#757575",
    fontSize: 13,
    marginBottom: 4,
  },
  sheetSection: {
    color: "#757575",
    fontSize: 13,
    marginTop: 14,
    marginBottom: 8,
  },
  searchBox: {
    flexDirection: "row",
    alignItems: "center",
    height: 46,
    marginTop: 8,
    paddingHorizontal: 12,
    borderRadius: 23,
    backgroundColor: "#F3EEF5",
  },
  searchInput: {
    flex: 1,
    minWidth: 0,
    height: "100%",
    marginHorizontal: 8,
    fontFamily: "Varela",
    fontSize: 16,
    color: "#2B2B2B",
  },
  popularGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    marginHorizontal: -4,
  },
  popularCell: {
    width: "33.33%",
    padding: 4,
  },
  popularChip: {
    alignItems: "center",
    paddingVertical: 10,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: "#EEE6F1",
    backgroundColor: "#FBF8FC",
  },
  popularChipActive: {
    borderColor: PURPLE,
    backgroundColor: "#F3E6F8",
  },
  popularFlag: {
    fontSize: 24,
  },
  popularCode: {
    fontSize: 15,
    marginTop: 2,
  },
  popularCodeActive: {
    color: PURPLE,
  },
  popularSymbol: {
    color: "#9E9E9E",
    fontSize: 12,
  },
  currencyList: {
    flexGrow: 0,
    flexShrink: 1,
  },
  currencyRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 10,
    paddingHorizontal: 10,
    borderRadius: 12,
  },
  currencyRowActive: {
    backgroundColor: "#F3E6F8",
  },
  currencyFlag: {
    fontSize: 26,
    marginEnd: 12,
  },
  currencyName: {
    fontSize: 15,
  },
  currencyCode: {
    color: "#9E9E9E",
    fontSize: 12,
    marginTop: 1,
  },
  currencySymbol: {
    color: "#757575",
    fontSize: 15,
    marginStart: 8,
  },
  currencyCheck: {
    marginStart: 10,
  },
  ratesAttribution: {
    color: "#9E9E9E",
    fontSize: 11,
    textAlign: "center",
    marginTop: 8,
    textDecorationLine: "underline",
  },
  currencyButton: {
    height: 48,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 10,
    marginEnd: 8,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#CECECE",
    backgroundColor: "#FBF6FC",
  },
  currencyButtonFlag: {
    fontSize: 18,
    marginEnd: 6,
  },
  currencyButtonText: {
    color: PURPLE,
    fontSize: 14,
    marginEnd: 4,
  },
  conversionHint: {
    color: PURPLE,
    fontSize: 12,
    marginTop: 6,
  },
  resultsClose: {
    position: "absolute",
    top: 10,
    end: 10,
    zIndex: 2,
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: "#F2F2F2",
    justifyContent: "center",
    alignItems: "center",
  },
});
