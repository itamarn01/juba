// Shared lists: a list several people edit through a link (see the
// shared_list_* functions in Juba-backend/supabase/schema.sql).
//
// Sync works on a flat, comparable form of a list (`norm`): friends and
// expenses by id, plus its name and currency. The app keeps `base`, the last
// state the server sent. To sync, it sends the changes between `base` and
// what is on screen, gets the server's new state back (with everyone else's
// changes), and puts back on top of it anything edited while the request was
// in flight.
import { callRpc, getDeviceId, isConfigured } from "./deviceRegistry";
import { getShares, getSplitWith } from "./settlement";

// Where links point: the web page that shows the list, which also opens the
// app when it is installed.
export const SHARED_LIST_BASE_URL = "https://juba-backend.vercel.app/l/";
export const sharedListLink = (token) => SHARED_LIST_BASE_URL + token;

// Finds a list token in a link (https://…/l/TOKEN, juba://l/TOKEN) or an
// install referrer (…&juba_list=TOKEN).
export const tokenFromUrl = (url) => {
  if (typeof url !== "string") return null;
  const match =
    url.match(/\/l\/([a-f0-9]{24})(?:[/?#]|$)/i) ??
    url.match(/^juba:\/\/l\/([a-f0-9]{24})/i) ??
    url.match(/juba_list(?:=|%3D)([a-f0-9]{24})/i);
  return match ? match[1].toLowerCase() : null;
};

export const EMPTY_NORM = { name: "", currency: "", friends: {}, expenses: {} };

// The app's list (friends with their expenses, the selected participants,
// name and currency) in the flat form.
export function normalize({ friends, selectedIds, name, currency }) {
  const norm = { name: name ?? "", currency: currency ?? "", friends: {}, expenses: {} };
  friends.forEach((friend, position) => {
    norm.friends[friend.id] = {
      name: friend.name,
      shares: getShares(friend),
      included: selectedIds.includes(friend.id),
      position,
    };
    friend.expenses.forEach((expense, index) => {
      norm.expenses[expense.id] = {
        payer: friend.id,
        amount: Math.round(expense.amount * 100) / 100,
        description: expense.description ?? null,
        split: getSplitWith(expense),
        original: expense.original ?? null,
        position: index,
      };
    });
  });
  return norm;
}

// The server's state in the flat form.
export function normalizeServer(state) {
  const norm = {
    name: state.name ?? "",
    currency: state.currency ?? "",
    friends: {},
    expenses: {},
  };
  (state.friends ?? []).forEach((friend) => {
    norm.friends[friend.id] = {
      name: friend.name,
      shares: Number(friend.shares) || 1,
      included: friend.included !== false,
      position: friend.position ?? 0,
    };
  });
  (state.expenses ?? []).forEach((expense) => {
    norm.expenses[expense.id] = {
      payer: expense.payer,
      amount: Number(expense.amount),
      description: expense.description ?? null,
      split: Array.isArray(expense.split) && expense.split.length ? expense.split : null,
      original: expense.original ?? null,
      position: expense.position ?? 0,
    };
  });
  return norm;
}

// Back to the app's shape. Friends and each friend's expenses keep their order.
export function denormalize(norm) {
  const friendIds = Object.keys(norm.friends).sort(
    (a, b) => norm.friends[a].position - norm.friends[b].position || (a < b ? -1 : 1)
  );
  const byPayer = {};
  Object.entries(norm.expenses).forEach(([id, expense]) => {
    (byPayer[expense.payer] ??= []).push({ id, ...expense });
  });
  const friends = friendIds.map((id) => {
    const friend = norm.friends[id];
    const expenses = (byPayer[id] ?? [])
      .sort((a, b) => a.position - b.position || (a.id < b.id ? -1 : 1))
      .map((expense) => {
        const item = { id: expense.id, amount: expense.amount };
        if (expense.description) item.description = expense.description;
        if (expense.split) item.splitWith = expense.split;
        if (expense.original) item.original = expense.original;
        return item;
      });
    const item = { id, name: friend.name, expenses };
    if (friend.shares !== 1) item.shares = friend.shares;
    return item;
  });
  return {
    friends,
    selectedIds: friendIds.filter((id) => norm.friends[id].included),
    name: norm.name,
    currency: norm.currency,
  };
}

// Compares values regardless of key order (the server's jsonb reorders keys),
// so an unchanged row is never sent again.
const stable = (value) => {
  if (Array.isArray(value)) return `[${value.map(stable).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.keys(value)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${stable(value[key])}`)
      .join(",")}}`;
  }
  return JSON.stringify(value ?? null);
};
const same = (a, b) => stable(a) === stable(b);

// The changes that turn `from` into `to`, in the server's format.
export function diffLists(from, to) {
  const changes = [];
  Object.entries(to.friends).forEach(([id, friend]) => {
    if (!same(from.friends[id], friend)) changes.push({ type: "friend", id, ...friend });
  });
  Object.entries(to.expenses).forEach(([id, expense]) => {
    if (!same(from.expenses[id], expense)) changes.push({ type: "expense", id, ...expense });
  });
  Object.keys(from.expenses).forEach((id) => {
    if (!to.expenses[id]) changes.push({ type: "delete_expense", id });
  });
  Object.keys(from.friends).forEach((id) => {
    if (!to.friends[id]) changes.push({ type: "delete_friend", id });
  });
  if (from.name !== to.name || from.currency !== to.currency) {
    changes.push({ type: "meta", name: to.name, currency: to.currency });
  }
  return changes;
}

// Applies changes to a flat list the way the server does.
export function applyChanges(norm, changes) {
  const next = {
    name: norm.name,
    currency: norm.currency,
    friends: { ...norm.friends },
    expenses: { ...norm.expenses },
  };
  changes.forEach(({ type, id, ...fields }) => {
    if (type === "friend") {
      next.friends[id] = fields;
    } else if (type === "delete_friend") {
      delete next.friends[id];
      Object.keys(next.expenses).forEach((expenseId) => {
        if (next.expenses[expenseId].payer === id) delete next.expenses[expenseId];
      });
    } else if (type === "expense") {
      if (next.friends[fields.payer]) next.expenses[id] = fields;
    } else if (type === "delete_expense") {
      delete next.expenses[id];
    } else if (type === "meta") {
      next.name = fields.name;
      next.currency = fields.currency;
    }
  });
  return next;
}

export const sameList = same;

// --- Server calls ----------------------------------------------------------

export const sharingAvailable = isConfigured;

// Only a real list state is accepted. Anything else (an error page from a
// captive portal, a proxy, a misconfigured build) must never replace the list
// on screen with an empty one.
const checkState = (data) => {
  if (
    !data ||
    typeof data !== "object" ||
    typeof data.token !== "string" ||
    !Array.isArray(data.friends) ||
    !Array.isArray(data.expenses)
  ) {
    throw new Error("Unexpected shared list response");
  }
  return data;
};

const callShared = (name, params) => {
  if (!isConfigured()) throw new Error("Shared lists are not configured");
  return callRpc(name, params);
};

// Creates a shared list from the given flat list and returns the server's
// state (with its token).
export async function createSharedList(norm) {
  const { data } = await callShared("shared_list_create", {
    p_actor: await getDeviceId(),
    p_name: norm.name || null,
    p_currency: norm.currency || null,
    p_changes: diffLists({ ...EMPTY_NORM, name: norm.name, currency: norm.currency }, norm),
  });
  return checkState(data);
}

// Sends changes (or none, to just read) and returns the server's state, or
// null when the list no longer exists.
export async function updateSharedList(token, changes) {
  const { data } = await callShared("shared_list_update", {
    p_token: token,
    p_actor: await getDeviceId(),
    p_changes: changes,
  });
  // The server answers null (JSON) when the list no longer exists.
  if (data === null || data === "") return null;
  return checkState(data);
}
