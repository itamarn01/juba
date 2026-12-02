import * as Print from "expo-print";
import { getShares, getSplitWith, sumExpenses } from "./settlement";

const escapeHtml = (value) =>
  String(value ?? "").replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);

// The results as a printable report: totals, every expense, each person's
// balance and the repayments.
export function buildReportHtml({
  t,
  isRTL,
  listName,
  dateText,
  friends,
  selectedIds,
  results,
  formatMoney,
  formatOriginal,
}) {
  const nameById = new Map(friends.map((friend) => [friend.id, friend.name]));
  const participants = friends.filter((friend) => selectedIds.includes(friend.id));
  const weighted = participants.some((friend) => getShares(friend) !== 1);

  const expenseRows = friends
    .flatMap((friend) =>
      friend.expenses.map((expense) => ({ friend, expense }))
    )
    .map(({ friend, expense }) => {
      const splitWith = getSplitWith(expense);
      const muted = !selectedIds.includes(friend.id);
      const original = expense.original
        ? `<div class="muted">${escapeHtml(formatOriginal(expense.original))}</div>`
        : "";
      return `<tr class="${muted ? "muted-row" : ""}">
        <td>${escapeHtml(friend.name)}</td>
        <td>${escapeHtml(expense.description || t("generalExpense"))}</td>
        <td>${escapeHtml(
          splitWith
            ? splitWith.map((id) => nameById.get(id)).filter(Boolean).join(", ")
            : t("pdfEveryone")
        )}</td>
        <td class="num">${escapeHtml(formatMoney(expense.amount))}${original}</td>
      </tr>`;
    })
    .join("");

  const balanceRows = participants
    .map((friend) => {
      const paid = sumExpenses(friend);
      const part = results.parts[friend.id] ?? 0;
      const balance = Math.round((paid - part) * 100) / 100;
      const sharesNote = weighted
        ? ` <span class="muted">(${escapeHtml(
            getShares(friend).toLocaleString(undefined, { maximumFractionDigits: 1 })
          )} ${escapeHtml(t("sharesLabel"))})</span>`
        : "";
      return `<tr>
        <td>${escapeHtml(friend.name)}${sharesNote}</td>
        <td class="num">${escapeHtml(formatMoney(paid))}</td>
        <td class="num">${escapeHtml(formatMoney(part))}</td>
        <td class="num ${balance < 0 ? "negative" : "positive"}">${escapeHtml(
          balance === 0
            ? formatMoney(0)
            : `${balance > 0 ? "+" : "-"}${formatMoney(Math.abs(balance))}`
        )}</td>
      </tr>`;
    })
    .join("");

  const transfers =
    results.transfers.length === 0
      ? `<p class="muted">${escapeHtml(t("noRepayments"))}</p>`
      : results.transfers
          .map(
            (transfer) => `<div class="transfer">
              <span><b>${escapeHtml(transfer.from)}</b> ${escapeHtml(t("pays"))} <b>${escapeHtml(transfer.to)}</b></span>
              <span class="transfer-amount">${escapeHtml(formatMoney(transfer.amount))}</span>
            </div>`
          )
          .join("");

  const perShareBox = results.customSplits
    ? ""
    : `<div class="stat pink"><div class="label">${escapeHtml(
        t(weighted ? "perShare" : "perFriend")
      )}</div><div class="value">${escapeHtml(formatMoney(results.perShare))}</div></div>`;

  return `<!DOCTYPE html>
<html dir="${isRTL ? "rtl" : "ltr"}">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<style>
  * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  body { font-family: -apple-system, Roboto, "Segoe UI", Arial, sans-serif; color: #2b2b2b; margin: 0; padding: 28px; font-size: 13px; }
  .header { background: linear-gradient(90deg, #BD1865, #88209B); color: white; border-radius: 14px; padding: 18px 22px; }
  .header h1 { margin: 0; font-size: 26px; letter-spacing: 1px; }
  .header .sub { opacity: 0.9; margin-top: 4px; font-size: 14px; }
  h2 { color: #88209B; font-size: 16px; margin: 26px 0 8px; }
  .stats { display: flex; gap: 12px; margin-top: 18px; }
  .stat { flex: 1; border-radius: 12px; padding: 12px 16px; background: #F3E6F8; }
  .stat.pink { background: #FDE7F0; }
  .stat .label { color: #757575; font-size: 12px; }
  .stat .value { font-size: 22px; margin-top: 4px; }
  table { width: 100%; border-collapse: collapse; }
  th { text-align: start; color: #757575; font-weight: normal; font-size: 12px; border-bottom: 1px solid #E0E0E0; padding: 6px 4px; }
  td { padding: 7px 4px; border-bottom: 1px solid #F0F0F0; vertical-align: top; }
  .num { text-align: end; white-space: nowrap; }
  .muted { color: #9E9E9E; font-size: 11px; }
  .muted-row td { color: #9E9E9E; }
  .positive { color: #2E7D32; }
  .negative { color: #C62828; }
  .transfer { display: flex; justify-content: space-between; align-items: center; background: #F7F2F9; border-radius: 10px; padding: 10px 14px; margin-bottom: 6px; font-size: 14px; }
  .transfer-amount { color: #88209B; font-size: 16px; font-weight: bold; }
  .footer { margin-top: 32px; text-align: center; color: #9E9E9E; font-size: 11px; }
  .footer b { color: #88209B; }
</style>
</head>
<body>
  <div class="header">
    <h1>JUBA</h1>
    <div class="sub">${escapeHtml([listName || t("resultsTitle"), dateText].join(" · "))}</div>
  </div>
  <div class="stats">
    <div class="stat"><div class="label">${escapeHtml(t("totalExpenses"))}</div><div class="value">${escapeHtml(formatMoney(results.total))}</div></div>
    ${perShareBox}
  </div>

  <h2>${escapeHtml(t("repayments"))}</h2>
  ${transfers}

  <h2>${escapeHtml(t("pdfBalances"))}</h2>
  <table>
    <tr><th>${escapeHtml(t("pdfPerson"))}</th><th class="num">${escapeHtml(t("pdfPaid"))}</th><th class="num">${escapeHtml(t("pdfPart"))}</th><th class="num">${escapeHtml(t("pdfBalance"))}</th></tr>
    ${balanceRows}
  </table>

  <h2>${escapeHtml(t("pdfExpenses"))}</h2>
  <table>
    <tr><th>${escapeHtml(t("pdfPaidBy"))}</th><th>${escapeHtml(t("pdfDescription"))}</th><th>${escapeHtml(t("pdfSharedBy"))}</th><th class="num">${escapeHtml(t("pdfAmount"))}</th></tr>
    ${expenseRows}
  </table>

  <div class="footer"><b>${escapeHtml(t("shareImageFooter"))}</b> · ${escapeHtml(t("shareImageCta"))}</div>
</body>
</html>`;
}

// Writes the report to a PDF file and returns its file:// uri.
export async function createReportPdf(options) {
  const { uri } = await Print.printToFileAsync({
    html: buildReportHtml(options),
    width: 595,
    height: 842,
  });
  return uri;
}
