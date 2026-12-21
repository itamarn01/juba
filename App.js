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

// Design tokens. Surfaces, borders and text come from one neutral ramp; the
// brand plum is the one accent, for primary actions, selection and the
// amounts people pay each other.
const C = {
  page: "#F4F4F5",
  card: "#FFFFFF",
  raised: "#F4F4F5",
  hairline: "rgba(23, 23, 23, 0.08)",
  field: "rgba(23, 23, 23, 0.16)",
  track: "#E5E5E5",
  text: "#171717",
  text2: "#525252",
  muted: "#737373",
  disabled: "#D4D4D4",
  accent: "#88209B",
  accentSoft: "#F6EEF8",
  accentBorder: "rgba(136, 32, 155, 0.24)",
  accentOnDark: "#E5B8EE",
  danger: "#DC2626",
  positive: "#16A34A",
  warning: "#D97706",
};
// One easing curve for every transition in the app.
const EASE = Easing.bezier(0.22, 1, 0.36, 1);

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
      [6, -6, 4, -4, 2, 0].map((toValue) =>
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
        Animated.timing(translateY, {
          toValue: 0,
          duration: 200,
          easing: EASE,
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
    placeholderTextColor={C.muted}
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

// Shrinks slightly while pressed, like a physical button.
const PressScale = ({ onPress, style, innerStyle, disabled, children, ...props }) => {
  const scale = useRef(new Animated.Value(1)).current;
  const scaleTo = (toValue) =>
    Animated.timing(scale, {
      toValue,
      duration: 120,
      easing: EASE,
      useNativeDriver: true,
    }).start();
  return (
    <Pressable
      onPress={onPress}
      onPressIn={() => scaleTo(0.97)}
      onPressOut={() => scaleTo(1)}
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
const FadeIn = ({ delay = 0, from = 8, animate = true, style, children }) => {
  const progress = useRef(new Animated.Value(animate ? 0 : 1)).current;
  useEffect(() => {
    if (!animate) return;
    Animated.timing(progress, {
      toValue: 1,
      duration: 300,
      delay,
      easing: EASE,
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
      duration: 600,
      delay: 150,
      easing: EASE,
      useNativeDriver: false,
    }).start(() => setShown(value));
    return () => {
      progress.stopAnimation();
      progress.removeListener(id);
    };
  }, [value, animate]);
  return <AppText style={style}>{format(shown)}</AppText>;
};

// The one main action of a screen or dialog: solid plum.
const PrimaryButton = ({ title, icon, onPress, style, small, disabled }) => (
  <PressScale
    onPress={onPress}
    style={style}
    disabled={disabled}
    innerStyle={[
      styles.button,
      styles.primaryButton,
      small && styles.buttonSmall,
      disabled && styles.disabled,
    ]}
  >
    {icon ? (
      <Feather
        name={icon}
        size={small ? 16 : 18}
        color={C.card}
        style={title ? styles.buttonIcon : null}
      />
    ) : null}
    {title ? (
      <AppText
        style={[styles.buttonText, styles.primaryButtonText, small && styles.buttonTextSmall]}
        numberOfLines={1}
      >
        {title}
      </AppText>
    ) : null}
  </PressScale>
);

// Every other action: a quiet neutral surface with a hairline.
const SecondaryButton = ({ title, icon, onPress, style, small, danger }) => (
  <PressScale
    onPress={onPress}
    style={style}
    innerStyle={[styles.button, styles.secondaryButton, small && styles.buttonSmall]}
  >
    {icon ? (
      <Feather
        name={icon}
        size={small ? 16 : 18}
        color={danger ? C.danger : C.text2}
        style={title ? styles.buttonIcon : null}
      />
    ) : null}
    {title ? (
      <AppText
        style={[
          styles.buttonText,
          danger && { color: C.danger },
          small && styles.buttonTextSmall,
        ]}
        numberOfLines={1}
      >
        {title}
      </AppText>
    ) : null}
  </PressScale>
);

const ToolbarButton = ({ icon, label, onPress }) => (
  <TouchableOpacity onPress={onPress} style={styles.toolbarButton}>
    <View style={styles.toolbarIcon}>
      <Feather name={icon} size={20} color={C.text2} />
    </View>
    <AppText style={styles.toolbarButtonText} numberOfLines={2}>
      {label}
    </AppText>
  </TouchableOpacity>
);

// Each friend gets their own color (picked from their name, so it is the same
// on every screen) and their initials. The avatars are the one place with many
// colors, and each color means a person. All keep white initials readable.
const AVATAR_COLORS = [
  "#88209B",
  "#B4532A",
  "#0F766E",
  "#1D4ED8",
  "#15803D",
  "#B45309",
  "#BE185D",
  "#4338CA",
  "#57534E",
  "#0E7490",
];
const avatarColor = (name = "") => {
  let hash = 0;
  for (const char of name.toLocaleLowerCase()) {
    hash = (hash * 31 + char.codePointAt(0)) | 0;
  }
  return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length];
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
  <View
    style={[
      styles.avatar,
      {
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: avatarColor(name),
      },
    ]}
  >
    <Text
      allowFontScaling={false}
      style={[styles.avatarText, { fontSize: size * (initials(name).length > 1 ? 0.36 : 0.44) }]}
    >
      {initials(name)}
    </Text>
  </View>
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
              <Feather name="x" size={22} color={C.text2} />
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
                    size={18}
                    color={active ? C.accent : C.muted}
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
                    <Feather name="check" size={18} color={C.accent} />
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

// The opening. It starts exactly like the native splash screen (the logo on
// white) and fades into the app.
const LaunchIntro = ({ onDone }) => {
  const fade = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    const animation = Animated.timing(fade, {
      toValue: 0,
      duration: 300,
      delay: 200,
      easing: EASE,
      useNativeDriver: true,
    });
    animation.start(({ finished }) => {
      if (finished) onDone();
    });
    return () => animation.stop();
  }, []);
  return (
    <Animated.View pointerEvents="none" style={[styles.intro, { opacity: fade }]}>
      <Image
        source={require("./assets/icon-apple.png")}
        style={styles.introLogoImage}
      />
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
          <View style={styles.sharedCtaIcon}>
            <Feather name={busy ? "loader" : "link"} size={20} color={C.accent} />
          </View>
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
            color={C.muted}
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
      <PrimaryButton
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
        <Feather name="more-vertical" size={20} color={C.text2} />
      </TouchableOpacity>
    </FadeIn>
  );
};

// A small quiet "Pro" tag next to features that need Pro.
const ProBadge = () => (
  <View style={styles.proBadge}>
    <Feather name="lock" size={12} color={C.text2} />
    <AppText style={styles.proBadgeText}>Pro</AppText>
  </View>
);

// Invites free users to Pro under the results. Hidden until the store returns
// the product, so it never offers something that can't be bought.
const ProCard = ({ price, onPress }) => (
  <FadeIn delay={400} style={styles.proPromo}>
    <View style={styles.flex}>
      <AppText style={styles.proPromoTitle}>
        {RTL_MARK + i18n.t("proCardTitle")}
      </AppText>
      <AppText style={styles.proPromoDesc}>
        {RTL_MARK + i18n.t("proCardDesc", { price })}
      </AppText>
    </View>
    <SecondaryButton small title={i18n.t("proCardButton")} onPress={onPress} />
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
          <View style={styles.proHeader}>
            <TouchableOpacity
              onPress={onClose}
              hitSlop={12}
              style={styles.proClose}
            >
              <Feather name="x" size={22} color={C.text2} />
            </TouchableOpacity>
            <Image
              source={require("./assets/icon-apple.png")}
              style={styles.proLogo}
            />
            <AppText style={styles.proTitle}>{i18n.t("proTitle")}</AppText>
            <AppText style={styles.proSubtitle}>
              {i18n.t(isPro ? "proActiveDesc" : "proSubtitle")}
            </AppText>
          </View>
          <ScrollView contentContainerStyle={styles.proBody}>
            {PRO_FEATURES.map((feature, index) => (
              <FadeIn
                key={feature.icon}
                delay={80 + index * 50}
                style={styles.proFeature}
              >
                <Feather
                  name={feature.icon}
                  size={20}
                  color={C.text2}
                  style={styles.proFeatureIcon}
                />
                <View style={styles.flex}>
                  <AppText style={styles.proFeatureTitle}>
                    {i18n.t(feature.title)}
                  </AppText>
                  <AppText style={styles.mutedText}>
                    {i18n.t(feature.desc)}
                  </AppText>
                </View>
                {isPro ? (
                  <Feather name="check" size={18} color={C.positive} />
                ) : null}
              </FadeIn>
            ))}
            {isPro ? (
              <View style={styles.proActiveBox}>
                <Feather name="check" size={18} color={C.positive} />
                <AppText style={styles.proActiveText}>
                  {i18n.t("proActive")}
                </AppText>
              </View>
            ) : (
              <>
                <PrimaryButton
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
                  <SecondaryButton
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
              <Feather name="x" size={22} color={C.text2} />
            </TouchableOpacity>
          </View>
          {hint ? <AppText style={styles.sheetHint}>{hint}</AppText> : null}
          <View style={styles.searchBox}>
            <Feather name="search" size={18} color={C.muted} />
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder={i18n.t("searchCurrency")}
              placeholderTextColor={C.muted}
              allowFontScaling={false}
              maxLength={25}
              autoCorrect={false}
              style={[styles.searchInput, isRTL ? styles.inputRTL : null]}
            />
            {query ? (
              <TouchableOpacity onPress={() => setQuery("")} hitSlop={10}>
                <Feather name="x-circle" size={18} color={C.muted} />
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
                      name="check"
                      size={18}
                      color={C.accent}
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

// The line between two steps fills with color when the step is reached. It
// grows from the earlier step's side, which is the right side in RTL.
const StepLine = ({ filled }) => {
  const progress = useRef(new Animated.Value(filled ? 1 : 0)).current;
  useEffect(() => {
    Animated.timing(progress, {
      toValue: filled ? 1 : 0,
      duration: 300,
      easing: EASE,
      useNativeDriver: true,
    }).start();
  }, [filled]);
  return (
    <View style={styles.stepLine}>
      <Animated.View
        style={[
          styles.stepLineFill,
          {
            transformOrigin: isRTL ? "right" : "left",
            transform: [{ scaleX: progress }],
          },
        ]}
      />
    </View>
  );
};

const StepCircle = ({ active, done, number }) => (
  <View
    style={[
      styles.stepCircle,
      active || done ? styles.stepCircleActive : styles.stepCircleInactive,
    ]}
  >
    {done ? (
      <Feather name="check" size={16} color={C.card} />
    ) : (
      <AppText style={active ? styles.stepNumberActive : styles.stepNumber}>
        {number}
      </AppText>
    )}
  </View>
);

// Slides a wizard step in from the side it comes from.
const StepTransition = ({ direction, children }) => {
  const progress = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(progress, {
      toValue: 1,
      duration: 300,
      easing: EASE,
      useNativeDriver: true,
    }).start();
  }, []);
  // Forward comes from the end side: the right in LTR, the left in RTL.
  const offset = direction * (isRTL ? -16 : 16);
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
          <SecondaryButton
            title={i18n.t("cancelButton")}
            onPress={onClose}
            style={styles.flexButton}
          />
          <PrimaryButton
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
            color={selected ? C.accent : C.muted}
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
                      selected ? styles.chipSelected : styles.chipUnselected,
                    ]}
                  >
                    <AppText
                      style={[styles.chipText, selected && styles.chipTextSelected]}
                      numberOfLines={1}
                    >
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
                style={isRTL ? styles.inputRTL : null}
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
              <SecondaryButton
                small
                icon={isPro ? "check-square" : "lock"}
                title={i18n.t("selectAll")}
                onPress={isPro ? onSelectAll : onLockedSplit}
                style={styles.flexButton}
              />
              <SecondaryButton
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
            <SecondaryButton
              title={i18n.t("cancelButton")}
              onPress={onClose}
              style={styles.flexButton}
            />
            <PrimaryButton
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
      <Image
        source={require("./assets/icon-apple.png")}
        style={styles.resultsLogo}
      />
      <AppText style={styles.resultsTitle}>
        {i18n.t("resultsTitle")}
      </AppText>
      <AppText style={styles.resultsSubtitle} numberOfLines={1}>
        {[listName, new Date().toLocaleDateString()].filter(Boolean).join(" · ")}
      </AppText>
      <View style={styles.statsRow}>
        <View style={styles.statBox}>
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
          <View style={styles.statBox}>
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
          <View key={friend.id} style={styles.breakdownRow}>
            <View style={!selected && styles.mutedAvatar}>
              <Avatar name={friend.name} size={28} />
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

      <View style={styles.sectionGap} />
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
              <Avatar name={transfer.from} size={32} />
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
                size={18}
                color={C.muted}
              />
            </View>
            <View style={styles.transferPerson}>
              <Avatar name={transfer.to} size={32} />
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

// The torn bottom edge of a receipt, under the results slip. It is the one
// place this detail appears: in the results window and in the shared image.
const TOOTH = 12;
const ReceiptEdge = () => {
  const [width, setWidth] = useState(0);
  // One extra tooth so the row overflows evenly on both sides.
  const teeth = width ? Math.ceil(width / TOOTH) + 1 : 0;
  return (
    <View
      style={styles.receiptEdge}
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
    >
      {Array.from({ length: teeth }, (_, index) => (
        <View key={index} style={styles.receiptTooth} />
      ))}
    </View>
  );
};

// Branding at the bottom of the shared image, so every share advertises JUBA.
const ShareFooter = () => (
  <View style={styles.shareFooter}>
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
  </View>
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

  // Saves the picked language and shows the app in it. A language that
  // reads in the same direction switches in place. Hebrew and Arabic flip
  // the layout, which Android and iOS apply only when the app starts again,
  // so those restart it.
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
    } catch (error) {
      console.log("Error saving the language:", error);
    }
    const target = code === "system" ? deviceLanguage : code;
    const rtl = RTL_LANGUAGES.includes(target);
    if (Platform.OS !== "web") {
      I18nManager.allowRTL(rtl);
      I18nManager.forceRTL(rtl);
    }
    if (Platform.OS === "web" || rtl === I18nManager.isRTL) {
      applyLanguage(target);
      setAppLanguage(code);
      return;
    }
    // Events stay queued on the device, so a slow network must not hold
    // up the restart.
    await Promise.race([
      flushEvents(),
      new Promise((resolve) => setTimeout(resolve, 1000)),
    ]);
    reloadApp();
    // expo-updates queues the restart behind its launch check for updates,
    // which can take long on a slow network. If the app is still running,
    // ask to reopen it rather than leave the choice looking ignored.
    setTimeout(() => {
      Alert.alert(
        i18n.t("languageRestartTitle", { locale: target }),
        i18n.t("languageRestartMessage", { locale: target })
      );
    }, 4000);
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
        <PrimaryButton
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
          <Feather name="users" size={28} color={C.muted} />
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
              <Feather name="x" size={20} color={C.muted} />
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
              <View
                style={[
                  styles.chip,
                  selected ? styles.chipSelected : styles.chipUnselected,
                ]}
              >
                {chipContent}
              </View>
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
            size={14}
            color={C.muted}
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
          style={inputDirectionStyle}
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
        <Feather name="users" size={16} color={C.text2} />
        <AppText style={styles.splitToggleText} numberOfLines={2}>
          {i18n.t("splitAdvanced")}
        </AppText>
        {isPro ? (
          <Feather
            name={splitOpen ? "chevron-up" : "chevron-down"}
            size={16}
            color={C.text2}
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
      <PrimaryButton
        icon="plus"
        title={i18n.t("addExpenseButton")}
        onPress={addExpense}
        style={styles.fullWidthButton}
      />
      <View style={styles.divider} />
      {friends.map((friend) => (
        <View key={friend.id} style={styles.expenseGroup}>
          <View style={styles.expenseGroupHeader}>
            <Avatar name={friend.name} size={28} />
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
                    color={C.muted}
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
                    <Feather name="trash-2" size={18} color={C.muted} />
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
        <SecondaryButton
          small
          icon="check-square"
          title={i18n.t("selectAll")}
          onPress={() => {
            setStepError("");
            setSelectedIds(friends.map((friend) => friend.id));
          }}
          style={styles.flexButton}
        />
        <SecondaryButton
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
              size={20}
              color={selected ? C.accent : C.muted}
            />
            <View style={[styles.participantAvatar, !selected && styles.mutedAvatar]}>
              <Avatar name={friend.name} size={32} />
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
                      color={getShares(friend) <= MIN_SHARES ? C.disabled : C.text}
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
                      color={getShares(friend) >= MAX_SHARES ? C.disabled : C.text}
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
            styles.resultsSlip,
            { maxHeight: screenHeight - insets.top - insets.bottom - 32 },
          ]}
        >
        <View style={styles.resultsCard}>
          <TouchableOpacity
            onPress={closeResults}
            hitSlop={8}
            accessibilityLabel={i18n.t("close")}
            style={styles.resultsClose}
          >
            <Feather name="x" size={18} color={C.text2} />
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
            <PrimaryButton
              small
              icon="share-2"
              title={i18n.t("share")}
              onPress={shareResults}
              style={styles.flexButton}
            />
            <SecondaryButton
              small
              icon={isPro ? "file-text" : "lock"}
              title={i18n.t("exportPdf")}
              onPress={onPdfPress}
              style={styles.flexButton}
            />
            <SecondaryButton
              small
              icon="save"
              title={i18n.t("saveButton")}
              onPress={openSaveModal}
              style={styles.flexButton}
            />
          </View>
        </View>
        <ReceiptEdge />
        </View>
        <View
          ref={resultsShotRef}
          collapsable={false}
          pointerEvents="none"
          style={styles.shareSnapshot}
        >
          <View style={[styles.resultsContent, styles.shareSlip]}>
            <ResultsContent
              friends={friends}
              selectedIds={selectedIds}
              results={results}
              formatMoney={formatMoney}
              listName={currentListName}
            />
          </View>
          <ReceiptEdge />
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
                      <Feather name="folder" size={20} color={C.text2} />
                    </TouchableOpacity>
                    <TouchableOpacity
                      onPress={() => deleteList(list)}
                      hitSlop={6}
                      style={styles.savedListAction}
                    >
                      <Feather name="trash-2" size={20} color={C.muted} />
                    </TouchableOpacity>
                  </View>
                );
              })
            )}
          </ScrollView>
          <SecondaryButton
            title={i18n.t("close")}
            onPress={() => setSavedListsVisible(false)}
            style={styles.fullWidthButton}
          />
        </View>
      </View>
    </Modal>
  );

  const renderDescriptionModal = () => {
    // "left" in both directions: RTL keeps the value it always had, and LTR
    // text no longer lines up on the right.
    const rtlTextStyle = {
      textAlign: "left",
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
              hitSlop={8}
              accessibilityLabel={i18n.t("close")}
              style={styles.descriptionClose}
            >
              <Feather name="x" size={22} color={C.text2} />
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
                      size={20}
                      color={C.text2}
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
      <StatusBar style="dark" />
      <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
        <View style={styles.headerBrand}>
          <Image
            source={require("./assets/icon-apple.png")}
            style={styles.headerLogo}
          />
          <View style={styles.flexShrink}>
            <AppText style={styles.headerTitle}>JUBA</AppText>
            <AppText style={styles.headerSubtitle} numberOfLines={1}>
              {i18n.t("expenseCalculator")}
            </AppText>
          </View>
        </View>
        <TouchableOpacity
          onPress={() => openPro("header")}
          hitSlop={8}
          accessibilityLabel={i18n.t("proTitle")}
          style={styles.headerProButton}
        >
          <Feather
            name={isPro ? "check" : "star"}
            size={14}
            color={isPro ? C.muted : C.accent}
          />
          <AppText style={[styles.headerProText, isPro && styles.headerProTextActive]}>
            Pro
          </AppText>
        </TouchableOpacity>
        <TouchableOpacity
          onPress={recommendApp}
          hitSlop={4}
          accessibilityLabel={i18n.t("recommendApp")}
          style={styles.headerIconButton}
        >
          <Feather name="user-plus" size={20} color={C.text2} />
        </TouchableOpacity>
        <TouchableOpacity
          onPress={() => setLanguageOpen(true)}
          hitSlop={4}
          accessibilityLabel={i18n.t("languageTitle")}
          style={styles.headerIconButton}
        >
          <Feather name="globe" size={20} color={C.text2} />
        </TouchableOpacity>
        <TouchableOpacity
          onPress={() => setShowDescription(true)}
          hitSlop={4}
          accessibilityLabel={i18n.t("whatIsJuba")}
          style={styles.headerIconButton}
        >
          <Feather name="info" size={20} color={C.text2} />
        </TouchableOpacity>
      </View>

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
              <SecondaryButton
                icon={isRTL ? "chevron-right" : "chevron-left"}
                title={i18n.t("previous")}
                onPress={() => goToStep(currentStep - 1)}
                style={styles.flexButton}
              />
            ) : (
              <View style={styles.flex} />
            )}
            {currentStep < 3 ? (
              <PrimaryButton
                title={i18n.t("next")}
                onPress={onNext}
                style={styles.flexButton}
              />
            ) : (
              <PrimaryButton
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
              <Text style={styles.accessoryText}>{i18n.t("close")}</Text>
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
  flexShrink: {
    flexShrink: 1,
  },
  root: {
    flex: 1,
    backgroundColor: C.page,
  },
  text: {
    fontFamily: "Varela",
    fontSize: 15,
    color: C.text,
  },
  loadingContainer: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: C.card,
  },

  // Header and toolbar
  header: {
    flexDirection: "row",
    alignItems: "center",
    paddingStart: 16,
    paddingEnd: 8,
    paddingBottom: 8,
    backgroundColor: C.card,
  },
  headerBrand: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    minWidth: 0,
  },
  headerLogo: {
    width: 32,
    height: 32,
    marginEnd: 8,
  },
  headerTitle: {
    fontSize: 17,
    lineHeight: 20,
  },
  headerSubtitle: {
    fontSize: 12,
    lineHeight: 16,
    color: C.muted,
  },
  headerProButton: {
    flexDirection: "row",
    alignItems: "center",
    height: 36,
    paddingHorizontal: 8,
  },
  headerProText: {
    color: C.accent,
    fontSize: 14,
    marginStart: 4,
  },
  headerProTextActive: {
    color: C.muted,
  },
  headerIconButton: {
    width: 36,
    height: 36,
    alignItems: "center",
    justifyContent: "center",
  },
  toolbar: {
    flexDirection: "row",
    alignItems: "flex-start",
    paddingHorizontal: 8,
    paddingTop: 4,
    paddingBottom: 8,
    backgroundColor: C.card,
    borderBottomWidth: 1,
    borderBottomColor: C.hairline,
  },
  toolbarButton: {
    flex: 1,
    alignItems: "center",
    paddingHorizontal: 4,
  },
  toolbarButtonText: {
    fontSize: 12,
    lineHeight: 16,
    color: C.text2,
    marginTop: 4,
    textAlign: "center",
  },
  toolbarIcon: {
    height: 24,
    justifyContent: "center",
  },
  toolbarCurrency: {
    flexDirection: "row",
    alignItems: "center",
    height: 24,
  },
  toolbarFlag: {
    fontSize: 16,
  },
  toolbarCurrencyCode: {
    fontSize: 14,
    marginStart: 4,
  },
  banner: {
    alignItems: "center",
    backgroundColor: C.card,
    borderTopWidth: 1,
    borderTopColor: C.hairline,
  },

  // Wizard
  scrollContent: {
    alignItems: "center",
    paddingTop: 16,
    paddingHorizontal: 16,
  },
  stepIndicator: {
    flexDirection: "row",
    alignItems: "flex-start",
    width: "100%",
    maxWidth: CONTENT_MAX_WIDTH,
    marginBottom: 16,
  },
  stepItem: {
    alignItems: "center",
    width: 80,
  },
  stepCircle: {
    width: 28,
    height: 28,
    borderRadius: 14,
    justifyContent: "center",
    alignItems: "center",
  },
  stepCircleActive: {
    backgroundColor: C.accent,
  },
  stepCircleInactive: {
    backgroundColor: C.card,
    borderWidth: 1,
    borderColor: C.field,
  },
  stepNumber: {
    color: C.muted,
    fontSize: 13,
  },
  stepNumberActive: {
    color: C.card,
    fontSize: 13,
  },
  stepLabel: {
    marginTop: 4,
    fontSize: 12,
    color: C.muted,
  },
  stepLabelActive: {
    color: C.text,
  },
  stepLine: {
    flex: 1,
    height: 2,
    marginTop: 13,
    borderRadius: 1,
    backgroundColor: C.track,
    overflow: "hidden",
  },
  stepLineFill: {
    width: "100%",
    height: "100%",
    backgroundColor: C.accent,
  },
  card: {
    backgroundColor: C.card,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: C.hairline,
    width: "100%",
    maxWidth: CONTENT_MAX_WIDTH,
    padding: 16,
  },
  cardHeader: {
    alignItems: "center",
    marginBottom: 16,
  },
  cardTitle: {
    fontSize: 20,
    textAlign: "center",
  },
  cardDescription: {
    color: C.text2,
    fontSize: 14,
    textAlign: "center",
    marginTop: 4,
  },
  navRow: {
    flexDirection: "row",
    gap: 8,
    width: "100%",
    maxWidth: CONTENT_MAX_WIDTH,
    marginTop: 16,
  },

  // Fields
  input: {
    flex: 1,
    minWidth: 0,
    height: 48,
    borderWidth: 1,
    borderColor: C.field,
    borderRadius: 12,
    paddingHorizontal: 12,
    fontFamily: "Varela",
    fontSize: 16,
    color: C.text,
    backgroundColor: C.card,
  },
  inputRTL: {
    textAlign: "right",
    writingDirection: "rtl",
  },
  inputRow: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: 8,
  },
  inputRowButton: {
    marginStart: 8,
  },
  amountInput: {
    flex: 1,
  },
  fieldLabel: {
    color: C.text2,
    fontSize: 14,
    marginBottom: 8,
  },
  errorText: {
    color: C.danger,
    fontSize: 13,
    textAlign: "center",
    marginTop: 8,
  },
  currencyButton: {
    height: 48,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
    marginEnd: 8,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: C.field,
    backgroundColor: C.card,
  },
  currencyButtonFlag: {
    fontSize: 18,
    marginEnd: 8,
  },
  currencyButtonText: {
    fontSize: 14,
    marginEnd: 4,
  },
  conversionHint: {
    color: C.text2,
    fontSize: 12,
    marginTop: 8,
  },

  // Lists and rows
  emptyText: {
    color: C.text2,
    fontSize: 14,
    textAlign: "center",
    paddingVertical: 16,
  },
  emptyState: {
    alignItems: "center",
    paddingTop: 24,
  },
  emptyTextSmall: {
    color: C.muted,
    fontSize: 13,
    paddingVertical: 4,
    paddingStart: 36,
  },
  mutedText: {
    color: C.muted,
    fontSize: 13,
  },
  mutedAvatar: {
    opacity: 0.4,
  },
  listRow: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: 52,
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: C.hairline,
  },
  listRowTitle: {
    flex: 1,
    fontSize: 16,
    marginHorizontal: 12,
  },
  avatar: {
    justifyContent: "center",
    alignItems: "center",
  },
  avatarText: {
    color: C.card,
    fontFamily: "Varela",
  },
  divider: {
    height: 1,
    backgroundColor: C.hairline,
    marginVertical: 16,
    alignSelf: "stretch",
  },
  sectionGap: {
    height: 24,
  },
  expenseGroup: {
    marginBottom: 16,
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
    minHeight: 48,
    backgroundColor: C.raised,
    borderRadius: 10,
    paddingHorizontal: 12,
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
    color: C.muted,
    fontSize: 12,
    marginTop: 2,
  },

  // Chips
  chipsRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    marginBottom: 4,
  },
  chip: {
    height: 36,
    justifyContent: "center",
    borderRadius: 10,
    paddingHorizontal: 12,
    marginEnd: 8,
    marginBottom: 8,
    maxWidth: horizontalScale(180),
  },
  chipUnselected: {
    borderWidth: 1,
    borderColor: C.field,
    backgroundColor: C.card,
  },
  chipSelected: {
    borderWidth: 1,
    borderColor: C.accent,
    backgroundColor: C.accent,
  },
  chipText: {
    fontSize: 14,
  },
  chipTextSelected: {
    color: C.card,
  },
  splitToggle: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "stretch",
    minHeight: 32,
    marginTop: 12,
  },
  splitToggleText: {
    flexShrink: 1,
    color: C.text2,
    fontSize: 14,
    marginHorizontal: 8,
  },
  sharedWrap: {
    width: "100%",
    maxWidth: CONTENT_MAX_WIDTH,
    marginBottom: 12,
  },
  sharedCta: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 12,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: C.hairline,
    backgroundColor: C.card,
  },
  sharedCtaIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: C.accentSoft,
  },
  sharedCtaTitle: {
    color: C.text,
    fontSize: 15,
  },
  sharedCtaDesc: {
    color: C.muted,
    fontSize: 12,
    marginTop: 2,
  },
  sharedBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 16,
    backgroundColor: C.card,
    borderWidth: 1,
    borderColor: C.hairline,
  },
  sharedDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: C.positive,
  },
  sharedDotSyncing: {
    backgroundColor: C.warning,
  },
  sharedDotOffline: {
    backgroundColor: C.muted,
  },
  sharedBarTitle: {
    color: C.text,
    fontSize: 14,
  },
  sharedBarStatus: {
    color: C.muted,
    fontSize: 12,
  },
  sharedBarMore: {
    padding: 4,
  },
  splitPanel: {
    marginTop: 8,
    padding: 12,
    paddingBottom: 4,
    borderRadius: 12,
    backgroundColor: C.raised,
  },
  splitHint: {
    color: C.muted,
    fontSize: 12,
    marginBottom: 8,
  },
  splitChip: {
    flexDirection: "row",
    alignItems: "center",
  },
  splitChipSelected: {
    borderWidth: 1,
    borderColor: C.accent,
    backgroundColor: C.card,
  },
  splitChipText: {
    fontSize: 14,
    marginStart: 8,
    flexShrink: 1,
  },
  lockedChips: {
    opacity: 0.5,
  },
  editorCard: {
    maxHeight: "88%",
  },
  editorSectionLabel: {
    marginTop: 16,
  },
  editorSectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },

  // Participants
  selectionButtonsRow: {
    flexDirection: "row",
    gap: 8,
    marginBottom: 8,
  },
  participantRow: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: 56,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    marginTop: 8,
    borderWidth: 1,
    borderColor: C.hairline,
  },
  participantRowSelected: {
    borderColor: C.accentBorder,
    backgroundColor: C.accentSoft,
  },
  participantAvatar: {
    marginStart: 12,
  },
  participantName: {
    flex: 1,
    marginHorizontal: 12,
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
    height: 32,
    borderWidth: 1,
    borderColor: C.field,
    borderRadius: 10,
    backgroundColor: C.card,
  },
  sharesStepperButton: {
    height: 32,
    justifyContent: "center",
    paddingHorizontal: 8,
  },
  sharesValue: {
    minWidth: 28,
    textAlign: "center",
  },
  sharesLabel: {
    fontSize: 12,
    color: C.muted,
    marginTop: 4,
  },
  sharesHint: {
    color: C.muted,
    fontSize: 12,
    textAlign: "center",
    marginTop: 8,
  },
  selectionSummary: {
    color: C.text2,
    fontSize: 14,
    textAlign: "center",
    marginTop: 16,
  },

  // Buttons
  button: {
    flexDirection: "row",
    height: 48,
    borderRadius: 12,
    paddingHorizontal: 16,
    justifyContent: "center",
    alignItems: "center",
  },
  buttonSmall: {
    height: 40,
    borderRadius: 10,
    paddingHorizontal: 12,
  },
  primaryButton: {
    backgroundColor: C.accent,
  },
  secondaryButton: {
    backgroundColor: C.raised,
    borderWidth: 1,
    borderColor: C.hairline,
  },
  buttonIcon: {
    marginEnd: 8,
  },
  buttonText: {
    fontSize: 16,
  },
  primaryButtonText: {
    color: C.card,
  },
  buttonTextSmall: {
    fontSize: 14,
  },
  flexButton: {
    flex: 1,
  },
  fullWidthButton: {
    alignSelf: "stretch",
    marginTop: 16,
  },
  disabled: {
    opacity: 0.4,
  },

  // Dialogs
  modalOverlay: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: "rgba(10, 10, 10, 0.5)",
  },
  dialogCard: {
    backgroundColor: C.card,
    borderRadius: 20,
    width: "90%",
    maxWidth: 520,
    padding: 20,
  },
  dialogTitle: {
    fontSize: 20,
    textAlign: "center",
    marginBottom: 8,
  },
  dialogButtonsRow: {
    flexDirection: "row",
    gap: 8,
    marginTop: 16,
  },

  // Results
  resultsSlip: {
    width: RESULTS_WIDTH,
    maxWidth: "95%",
  },
  resultsCard: {
    flexShrink: 1,
    backgroundColor: C.card,
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    paddingHorizontal: 8,
    paddingBottom: 16,
  },
  resultsScroll: {
    flexGrow: 0,
  },
  resultsContent: {
    backgroundColor: C.card,
    paddingHorizontal: 12,
    paddingTop: 20,
    paddingBottom: 8,
  },
  resultsClose: {
    position: "absolute",
    top: 12,
    end: 12,
    zIndex: 2,
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: C.raised,
    justifyContent: "center",
    alignItems: "center",
  },
  receiptEdge: {
    flexDirection: "row",
    justifyContent: "center",
    alignSelf: "stretch",
    height: 6,
    overflow: "hidden",
  },
  // A square turned 45 degrees with its center on the top edge, so only its
  // lower half shows: one 12px tooth.
  receiptTooth: {
    width: 8.5,
    height: 8.5,
    marginHorizontal: 1.75,
    marginTop: -4.25,
    backgroundColor: C.card,
    transform: [{ rotate: "45deg" }],
  },
  shareSnapshot: {
    position: "absolute",
    top: 0,
    // Far off-screen in either orientation.
    left: longSide * 2,
    width: RESULTS_WIDTH,
    padding: 16,
    backgroundColor: C.page,
  },
  shareSlip: {
    paddingHorizontal: 20,
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
  },
  shareFooter: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: 16,
    padding: 12,
    borderRadius: 12,
    backgroundColor: C.accent,
  },
  shareFooterIcon: {
    width: 32,
    height: 32,
    borderRadius: 8,
    marginEnd: 12,
  },
  shareFooterText: {
    flex: 1,
  },
  shareFooterTitle: {
    color: C.card,
    fontSize: 15,
  },
  shareFooterCta: {
    color: "rgba(255, 255, 255, 0.85)",
    fontSize: 12,
    marginTop: 2,
  },
  resultsLogo: {
    width: 32,
    height: 32,
    alignSelf: "center",
    marginBottom: 8,
  },
  resultsTitle: {
    fontSize: 20,
    textAlign: "center",
  },
  resultsSubtitle: {
    color: C.muted,
    fontSize: 13,
    textAlign: "center",
    marginTop: 4,
    marginBottom: 16,
  },
  statsRow: {
    flexDirection: "row",
    marginHorizontal: -4,
    marginBottom: 24,
  },
  statBox: {
    flex: 1,
    borderRadius: 12,
    padding: 12,
    marginHorizontal: 4,
    backgroundColor: C.raised,
  },
  statLabel: {
    color: C.text2,
    fontSize: 13,
  },
  statValue: {
    fontSize: 24,
    marginTop: 4,
  },
  sectionTitle: {
    marginBottom: 4,
  },
  breakdownRow: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: 48,
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: C.hairline,
  },
  breakdownName: {
    flex: 1,
    marginHorizontal: 12,
  },
  transferRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: C.hairline,
  },
  transferPerson: {
    width: RESULTS_WIDTH * 0.21,
    alignItems: "center",
  },
  transferName: {
    fontSize: 12,
    textAlign: "center",
    marginTop: 4,
  },
  transferMiddle: {
    alignItems: "center",
    marginHorizontal: 4,
  },
  transferPays: {
    fontSize: 12,
    color: C.muted,
  },
  transferAmount: {
    flex: 1,
    fontSize: 17,
    color: C.accent,
    textAlign: "center",
  },

  // Saved lists
  savedListsScroll: {
    marginVertical: 8,
  },
  savedListRow: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: 56,
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: C.hairline,
  },
  savedListInfo: {
    flex: 1,
  },
  savedListName: {
    fontSize: 16,
    marginBottom: 2,
  },
  savedListAction: {
    height: 40,
    justifyContent: "center",
    paddingHorizontal: 8,
  },

  // Toast and keyboard bar
  toast: {
    position: "absolute",
    alignSelf: "center",
    backgroundColor: "rgba(23, 23, 23, 0.92)",
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
    maxWidth: "90%",
  },
  toastText: {
    color: C.card,
    fontSize: 14,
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
    color: C.accentOnDark,
    fontSize: 14,
  },
  accessory: {
    alignItems: "flex-end",
    paddingVertical: 8,
    paddingHorizontal: 16,
    backgroundColor: C.raised,
    borderTopWidth: 1,
    borderTopColor: C.hairline,
  },
  accessoryText: {
    fontFamily: "Varela",
    fontSize: 16,
    color: C.accent,
  },

  // Launch
  intro: {
    ...StyleSheet.absoluteFillObject,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: C.card,
  },
  introLogoImage: {
    width: 100,
    height: 100,
  },

  // About JUBA
  descriptionCard: {
    backgroundColor: C.card,
    borderRadius: 20,
    width: "90%",
    maxWidth: 520,
    maxHeight: "85%",
    paddingVertical: 8,
  },
  descriptionClose: {
    position: "absolute",
    top: 12,
    end: 12,
    zIndex: 10,
    width: 32,
    height: 32,
    alignItems: "center",
    justifyContent: "center",
  },
  descriptionContent: {
    paddingHorizontal: 24,
    paddingTop: 32,
    paddingBottom: 16,
  },
  descriptionTitle: {
    fontFamily: "Varela",
    fontSize: 24,
    color: C.text,
    textAlign: "center",
    marginBottom: 8,
  },
  descriptionText: {
    fontFamily: "Varela",
    fontSize: 15,
    lineHeight: 22,
    color: C.text2,
    textAlign: "center",
    marginBottom: 24,
  },
  featuresGrid: {
    marginBottom: 8,
  },
  featureRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    marginBottom: 16,
  },
  featureIcon: {
    marginEnd: 12,
    marginTop: 2,
  },
  featureTextContainer: {
    flex: 1,
  },
  featureTitle: {
    fontFamily: "Varela",
    fontSize: 15,
    color: C.text,
  },
  featureDesc: {
    fontFamily: "Varela",
    fontSize: 14,
    lineHeight: 20,
    color: C.text2,
    marginTop: 2,
  },
  howItWorksBox: {
    backgroundColor: C.raised,
    borderRadius: 12,
    padding: 16,
  },
  howItWorksTitle: {
    fontFamily: "Varela",
    fontSize: 15,
    color: C.text,
    marginBottom: 8,
  },
  howItWorksStep: {
    fontFamily: "Varela",
    fontSize: 14,
    lineHeight: 20,
    color: C.text2,
    marginBottom: 4,
  },
  privacyLinks: {
    flexDirection: "row",
    justifyContent: "center",
    flexWrap: "wrap",
    gap: 24,
    marginTop: 24,
  },
  privacyLink: {
    fontFamily: "Varela",
    fontSize: 14,
    color: C.accent,
  },
  deviceIdText: {
    fontFamily: "Varela",
    fontSize: 12,
    color: C.muted,
    textAlign: "center",
    marginTop: 12,
  },

  // Pro
  proBadge: {
    flexDirection: "row",
    alignItems: "center",
    height: 20,
    paddingHorizontal: 6,
    borderRadius: 6,
    backgroundColor: C.raised,
  },
  proBadgeText: {
    color: C.text2,
    fontSize: 12,
    marginStart: 4,
  },
  proPromo: {
    flexDirection: "row",
    alignItems: "center",
    marginHorizontal: 4,
    marginTop: 24,
    marginBottom: 8,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: C.hairline,
  },
  proPromoTitle: {
    fontSize: 15,
  },
  proPromoDesc: {
    color: C.text2,
    fontSize: 13,
    marginTop: 2,
    marginEnd: 12,
  },
  proSheet: {
    backgroundColor: C.card,
    borderRadius: 20,
    width: "92%",
    maxWidth: 520,
    maxHeight: "90%",
    overflow: "hidden",
  },
  proHeader: {
    alignItems: "center",
    paddingTop: 32,
    paddingHorizontal: 24,
  },
  proClose: {
    position: "absolute",
    top: 12,
    end: 12,
    width: 32,
    height: 32,
    alignItems: "center",
    justifyContent: "center",
  },
  proLogo: {
    width: 48,
    height: 48,
  },
  proTitle: {
    fontSize: 28,
    marginTop: 12,
  },
  proSubtitle: {
    color: C.text2,
    textAlign: "center",
    marginTop: 4,
  },
  proBody: {
    padding: 24,
  },
  proFeature: {
    flexDirection: "row",
    alignItems: "flex-start",
    marginBottom: 16,
  },
  proFeatureIcon: {
    marginEnd: 12,
    marginTop: 2,
  },
  proFeatureTitle: {
    fontSize: 15,
  },
  proActiveBox: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    marginTop: 8,
    padding: 12,
    borderRadius: 12,
    backgroundColor: C.raised,
  },
  proActiveText: {
    marginStart: 8,
  },
  proUnavailable: {
    color: C.text2,
    fontSize: 13,
    textAlign: "center",
    marginTop: 8,
  },
  proRestore: {
    alignSelf: "center",
    marginTop: 16,
    paddingVertical: 4,
  },
  proRestoreText: {
    color: C.accent,
    fontSize: 14,
  },

  // Bottom sheets
  sheetOverlay: {
    flex: 1,
    backgroundColor: "rgba(10, 10, 10, 0.5)",
  },
  sheet: {
    width: "100%",
    maxWidth: CONTENT_MAX_WIDTH,
    alignSelf: "center",
    backgroundColor: C.card,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingHorizontal: 16,
    maxHeight: "88%",
    minHeight: "60%",
  },
  sheetHandle: {
    alignSelf: "center",
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: C.track,
    marginTop: 8,
    marginBottom: 8,
  },
  sheetHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 4,
  },
  sheetTitle: {
    fontSize: 20,
  },
  sheetHint: {
    color: C.text2,
    fontSize: 13,
    marginBottom: 4,
  },
  sheetSection: {
    color: C.muted,
    fontSize: 13,
    marginTop: 16,
    marginBottom: 8,
  },
  searchBox: {
    flexDirection: "row",
    alignItems: "center",
    height: 44,
    marginTop: 8,
    paddingHorizontal: 12,
    borderRadius: 12,
    backgroundColor: C.raised,
  },
  searchInput: {
    flex: 1,
    minWidth: 0,
    height: "100%",
    marginHorizontal: 8,
    fontFamily: "Varela",
    fontSize: 16,
    color: C.text,
  },
  languageIcon: {
    marginEnd: 12,
  },
  languageName: {
    fontFamily: "Varela",
    fontSize: 15,
    color: C.text,
    // Names in Arabic or Hebrew would otherwise align to the other side.
    textAlign: "left",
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
    paddingVertical: 8,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: C.hairline,
    backgroundColor: C.card,
  },
  popularChipActive: {
    borderColor: C.accent,
    backgroundColor: C.accentSoft,
  },
  popularFlag: {
    fontSize: 24,
  },
  popularCode: {
    marginTop: 4,
  },
  popularCodeActive: {
    color: C.accent,
  },
  popularSymbol: {
    color: C.muted,
    fontSize: 12,
  },
  currencyList: {
    flexGrow: 0,
    flexShrink: 1,
  },
  currencyRow: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: 52,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 12,
  },
  currencyRowActive: {
    backgroundColor: C.accentSoft,
  },
  currencyFlag: {
    fontSize: 24,
    marginEnd: 12,
  },
  currencyName: {},
  currencyCode: {
    color: C.muted,
    fontSize: 12,
    marginTop: 2,
  },
  currencySymbol: {
    color: C.text2,
    marginStart: 8,
  },
  currencyCheck: {
    marginStart: 12,
  },
  ratesAttribution: {
    color: C.muted,
    fontSize: 12,
    textAlign: "center",
    marginTop: 8,
    paddingBottom: 4,
  },
});
