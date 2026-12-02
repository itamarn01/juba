// Expense lists saved on the device.
import AsyncStorage from "@react-native-async-storage/async-storage";

const STORAGE_KEY = "juba.savedLists.v1";

export async function loadSavedLists() {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    const lists = raw ? JSON.parse(raw) : [];
    return Array.isArray(lists) ? lists : [];
  } catch (error) {
    console.log("Error loading saved lists:", error);
    return [];
  }
}

export async function writeSavedLists(lists) {
  await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(lists));
}

// The list being worked on, kept so it survives the app being closed.
const DRAFT_KEY = "juba.draft.v1";

export async function loadDraft() {
  try {
    const raw = await AsyncStorage.getItem(DRAFT_KEY);
    const draft = raw ? JSON.parse(raw) : null;
    return draft && Array.isArray(draft.friends) ? draft : null;
  } catch (error) {
    console.log("Error loading draft:", error);
    return null;
  }
}

export async function writeDraft(draft) {
  try {
    if (!draft || draft.friends.length === 0) {
      await AsyncStorage.removeItem(DRAFT_KEY);
    } else {
      await AsyncStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
    }
  } catch (error) {
    console.log("Error saving draft:", error);
  }
}
