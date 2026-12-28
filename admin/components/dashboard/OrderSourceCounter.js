import React, { useEffect, useMemo, useRef, useState } from "react";
import { db } from "@/app/utils/firebase";
import firebase from "firebase";
import { useSelector } from "react-redux";
import { selectUser } from "@/app/redux/slices/authSlice";
import { FiShoppingBag, FiTrendingUp, FiUsers, FiClock, FiChevronDown, FiDownload } from "react-icons/fi";

// These two UI controls are reserved for this one account.
// Existing dashboard access and Firestore security rules are unchanged.
const PRIVATE_REPORT_EMAIL = "smsiam696@gmail.com";
const normalizeReportEmail = (email) => String(email || "").trim().toLowerCase();
const isPrivatePeriodMode = (mode) =>
  mode === "last7" || mode === "last30" || isMonthMode(mode);

const SOURCES = [
  { key: "web", label: "Web", color: "#2563eb" },
  { key: "message", label: "Message", color: "#16a34a" },
  { key: "whatsapp", label: "WhatsApp", color: "#0d9488" },
  { key: "phone", label: "Phone", color: "#d97706" },
  { key: "telesales", label: "Tele Sales", color: "#7c3aed" },
  { key: "incomplete", label: "Incomplete", color: "#ea580c" },
  { key: "exchange", label: "Exchange", color: "#64748b" },
  { key: "other", label: "Other", color: "#94a3b8" },
];

const EXCLUDED = ["telesales", "exchange"];

// All calendar dates use Bangladesh time.
const getToday = () => {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Dhaka",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const get = (type) => parts.find((part) => part.type === type)?.value;
  return `${get("year")}-${get("month")}-${get("day")}`;
};

const shiftDate = (date, days) => {
  const [year, month, day] = date.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day + days))
    .toISOString()
    .slice(0, 10);
};

const getYesterday = () => shiftDate(getToday(), -1);

const REPORT_NAMES = {
  today: "Today",
  yesterday: "Yesterday",
  calendar: "Selected date",
  last7: "Last 7 Days",
  last30: "Last 1 Month",
  overall: "All-Time",
};

// Generate the current calendar month and its five predecessors.
const MONTH_MODE_PREFIX = "month:";
const isMonthMode = (mode) => typeof mode === "string" && mode.startsWith(MONTH_MODE_PREFIX);

const getMonthLabel = (monthKey) => {
  const [year, month] = monthKey.split("-").map(Number);
  return new Intl.DateTimeFormat("en-US", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(year, month - 1, 1)));
};

const getRecentMonths = (today) => {
  const [year, month] = today.split("-").map(Number);
  return Array.from({ length: 6 }, (_, index) => {
    const monthKey = new Date(Date.UTC(year, month - 1 - index, 1))
      .toISOString().slice(0, 7);
    return { value: MONTH_MODE_PREFIX + monthKey, label: getMonthLabel(monthKey) };
  });
};

const getReportRange = (mode, date, today) => {
  if (isMonthMode(mode)) {
    const monthKey = mode.slice(MONTH_MODE_PREFIX.length);
    const [year, month] = monthKey.split("-").map(Number);
    const start = `${monthKey}-01`;
    const lastDay = new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);
    // For the current month, include only dates up to today.
    return { start, end: lastDay > today ? today : lastDay };
  }
  if (mode === "overall") return { start: "", end: today };
  if (mode === "last7") return { start: shiftDate(today, -6), end: today };
  if (mode === "last30") return { start: shiftDate(today, -29), end: today };
  if (mode === "today") return { start: today, end: today };
  if (mode === "yesterday") {
    const yesterday = shiftDate(today, -1);
    return { start: yesterday, end: yesterday };
  }
  return { start: date, end: date };
};

// Merge daily summary documents; do not read or re-count individual orders.
const mergeReports = (documents) => {
  if (!documents.length) return null;
  const result = {
    totalOrders: 0, totalKg: 0, totalAmount: 0, sources: {}, staff: {},
  };
  const addMetrics = (target, data) => {
    for (const field of ["orders", "kg", "amount"]) {
      target[field] = Number(target[field] || 0) + Number(data?.[field] || 0);
    }
  };

  documents.forEach((document) => {
    const data = document.data();
    for (const field of ["totalOrders", "totalKg", "totalAmount"]) {
      result[field] += Number(data[field] || 0);
    }
    Object.entries(data.sources || {}).forEach(([key, source]) => {
      const target = result.sources[key] || { orders: 0, kg: 0, amount: 0, items: [] };
      addMetrics(target, source);

      const items = new Map(target.items.map((item) => [item.title, item]));
      (Array.isArray(source.items) ? source.items : []).forEach((item) => {
        const title = item.title || "Unknown Item";
        const previous = items.get(title);
        items.set(title, {
          ...item,
          title,
          kg: Number(previous?.kg || 0) + Number(item.kg || 0),
        });
      });
      target.items = Array.from(items.values());
      result.sources[key] = target;
    });

    Object.entries(data.staff || {}).forEach(([key, staff]) => {
      const target = result.staff[key] || {
        name: staff.name || "Unknown Staff",
        orders: 0, kg: 0, amount: 0, sources: {},
      };
      if (staff.name) target.name = staff.name;
      addMetrics(target, staff);

      Object.entries(staff.sources || {}).forEach(([sourceKey, source]) => {
        const sourceTarget = target.sources[sourceKey] || { orders: 0, kg: 0, amount: 0 };
        addMetrics(sourceTarget, source);
        target.sources[sourceKey] = sourceTarget;
      });
      result.staff[key] = target;
    });
  });
  return result;
};

// First/Last Order uses a work-day window, not a calendar-day counter.
// Asia/Dhaka: selected date 08:00 AM through next date 02:00 AM inclusive.
// Only the time display uses this window; existing totals remain unchanged.
const getStaffTimeWindow = (date) => ({
  from: new Date(`${date}T08:00:00+06:00`).toISOString(),
  through: new Date(`${shiftDate(date, 1)}T02:00:00+06:00`).toISOString(),
});

const getStaffTimeKey = (name) =>
  encodeURIComponent(String(name || "admin").trim().toLowerCase());

// Calculate exact earliest/latest order from the original created_at field.
const collectStaffWorkTimes = (documents, window) => {
  const result = Object.create(null);
  const from = Date.parse(window.from);
  const through = Date.parse(window.through);
  documents.forEach((doc) => {
    const order = doc.data() || {};
    const raw = order.created_at;
    if (raw == null || raw === "") return;
    const ms = typeof raw?.toDate === "function"
      ? raw.toDate().getTime()
      : new Date(raw).getTime();
    if (!Number.isFinite(ms) || ms < from || ms > through) return;
    const key = getStaffTimeKey(order.created_user);
    const previous = result[key];
    result[key] = {
      firstOrderAt: previous ? Math.min(previous.firstOrderAt, ms) : ms,
      lastOrderAt: previous ? Math.max(previous.lastOrderAt, ms) : ms,
    };
  });
  return result;
};

const formatOrderTime = (value) => {
  if (value == null || value === "") return "—";
  const date = typeof value?.toDate === "function" ? value.toDate() : new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Dhaka",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  }).format(date);
};

function StaffOrderTime({ firstOrderAt, lastOrderAt, orderTimesReady, orderTimesError }) {
  const incomplete = orderTimesReady === false || Boolean(orderTimesError) || firstOrderAt == null || lastOrderAt == null;
  const first = incomplete ? "—" : formatOrderTime(firstOrderAt);
  const last = incomplete ? "—" : formatOrderTime(lastOrderAt);

  return (
    <div className="mt-3 rounded-lg border border-indigo-100 bg-indigo-50/50 px-3 py-2.5">
      <div className="flex items-center gap-2">
        <FiClock size={16} className="shrink-0 text-indigo-500" aria-hidden="true" />
        <div className="grid min-w-0 flex-1 grid-cols-2 gap-2">
          <div>
            <p className="text-[10px] font-medium text-gray-500">First Order</p>
            <p className="whitespace-nowrap text-xs font-bold tabular-nums text-indigo-700">{first}</p>
          </div>
          <div className="border-l border-indigo-100 pl-2 text-right">
            <p className="text-[10px] font-medium text-gray-500">Last Order</p>
            <p className="whitespace-nowrap text-xs font-bold tabular-nums text-indigo-700">{last}</p>
          </div>
        </div>
      </div>
      {incomplete && (
        <p className="mt-1 text-[10px] text-gray-500">
          {orderTimesError
            ? "Unable to load order times."
            : orderTimesReady === false
              ? "Loading order times..."
              : "No orders in this work-day window."}
        </p>
      )}
    </div>
  );
}

const formatNumber = (value, digits = 1) =>
  Number(value || 0).toLocaleString("en-BD", {
    maximumFractionDigits: digits,
  });

// Skeletons mirror the report layout while a selected period loads.
function PerformanceSkeleton({ showStaffTimes }) {
  return (
    <div role="status">
      <span className="sr-only">Loading order performance report...</span>
      <div aria-hidden="true" className="motion-safe:animate-pulse">
        {/* Total and AD summary skeletons */}
        <div className="mb-6 grid grid-cols-1 gap-4 md:grid-cols-2">
          {["border-blue-100 bg-blue-50", "border-indigo-100 bg-indigo-50"].map((theme) => (
            <div key={theme} className={`mt-5 rounded-2xl border p-5 shadow-sm ${theme}`}>
              <div className="mb-5 flex items-center justify-between">
                <div className="space-y-2">
                  <div className="h-5 w-24 rounded-md bg-slate-200" />
                  <div className="h-3 w-36 max-w-full rounded bg-slate-200/80" />
                </div>
                <div className="h-16 w-16 rounded-xl bg-slate-200" />
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                {Array.from({ length: 3 }, (_, index) => (
                  <div key={index} className="min-w-0 rounded-xl border border-white bg-white p-4">
                    <div className="h-3 w-24 max-w-full rounded bg-slate-200" />
                    <div className="mt-3 h-8 w-20 max-w-full rounded-md bg-slate-200" />
                    <div className="mt-2 h-2.5 w-20 max-w-full rounded bg-slate-100" />
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>

        {/* Source-wise performance skeletons */}
        <div className="mb-3 flex items-center justify-between gap-2">
          <div className="h-4 w-40 max-w-full rounded bg-slate-200" />
          <div className="h-3 w-24 rounded bg-slate-100" />
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {SOURCES.map((source) => (
            <div key={source.key} className="rounded-xl border border-gray-200 bg-white p-4">
              <div className="mb-3 flex items-start justify-between gap-2">
                <div className="min-w-0 space-y-2">
                  <div className="flex items-center gap-2">
                    <div className="h-2.5 w-2.5 shrink-0 rounded-full bg-slate-200" />
                    <div className="h-4 w-20 max-w-full rounded bg-slate-200" />
                  </div>
                  <div className="h-3 w-16 rounded bg-slate-100" />
                </div>
                <div className="h-6 w-14 rounded-md bg-slate-100" />
              </div>
              <div className="h-7 w-24 rounded-md bg-slate-200" />
              <div className="mt-3 h-2 w-full rounded-full bg-slate-100" />
              <div className="mt-3 flex justify-between gap-2">
                <div className="h-3 w-16 rounded bg-slate-200" />
                <div className="h-3 w-12 rounded bg-slate-200" />
              </div>
            </div>
          ))}
        </div>

        {/* Staff performance skeletons */}
        <div className="mt-6 rounded-2xl border border-indigo-100 bg-gradient-to-br from-indigo-50 via-white to-blue-50 shadow-sm">
          <div className="flex items-center justify-between gap-3 px-5 py-4">
            <div className="flex min-w-0 items-center gap-3">
              <div className="h-11 w-11 shrink-0 rounded-xl bg-indigo-100" />
              <div className="space-y-2">
                <div className="h-5 w-36 max-w-full rounded bg-slate-200" />
                <div className="h-3 w-32 max-w-full rounded bg-slate-200/80" />
              </div>
            </div>
            <div className="h-8 w-24 rounded-lg bg-indigo-100" />
          </div>
          <div className="mx-4 mb-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
            {Array.from({ length: 3 }, (_, index) => (
              <div key={index} className="rounded-xl border border-indigo-100 bg-white p-4">
                <div className="flex items-center justify-between">
                  <div className="h-3 w-24 max-w-full rounded bg-slate-200" />
                  <div className="h-5 w-5 rounded bg-indigo-100" />
                </div>
                <div className="mt-3 h-8 w-24 max-w-full rounded-md bg-slate-200" />
              </div>
            ))}
          </div>
          <div className="px-4 pb-4">
            <div className="mb-3 h-4 w-44 max-w-full rounded bg-slate-200" />
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {Array.from({ length: 4 }, (_, index) => (
                <div key={index} className="rounded-xl border border-gray-100 bg-white p-4 shadow-sm">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <div className="h-10 w-10 shrink-0 rounded-xl bg-slate-200" />
                      <div className="space-y-2">
                        <div className="h-4 w-24 max-w-full rounded bg-slate-200" />
                        <div className="h-3 w-14 rounded bg-slate-100" />
                      </div>
                    </div>
                    <div className="space-y-2">
                      <div className="h-6 w-12 rounded bg-slate-200" />
                      <div className="h-2.5 w-10 rounded bg-slate-100" />
                    </div>
                  </div>
                  <div className="mt-4 h-2 rounded-full bg-slate-100" />
                  <div className="mt-3 flex justify-between">
                    <div className="h-3 w-10 rounded bg-slate-200" />
                    <div className="h-3 w-16 rounded bg-slate-200" />
                  </div>
                  {showStaffTimes && (
                    <div className="mt-3 grid grid-cols-2 gap-3 rounded-lg border border-indigo-100 bg-indigo-50/50 p-3">
                      {[0, 1].map((part) => (
                        <div key={part} className={part === 1 ? "flex flex-col items-end gap-2" : "space-y-2"}>
                          <div className="h-2.5 w-16 max-w-full rounded bg-slate-200" />
                          <div className="h-3 w-20 max-w-full rounded bg-indigo-100" />
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

// ======================================================
// STAFF SHIFT PERFORMANCE PDF (READ-ONLY, SELECTED RANGE)
// Shift times are Bangladesh time (Asia/Dhaka).
// ======================================================
const SHIFT_PDF_ORDER_COLLECTION = "ordersGur";
const SHIFT_PDF_PAGE_SIZE = 500;
const NIGHT_SHIFT = { start: 9 * 60, end: 25 * 60 };
const NIGHT_SHIFT_10AM = { start: 10 * 60, end: 25 * 60 };
const DAY_SHIFT = { start: 9 * 60, end: 19 * 60 };

// Staff numbers are the display numbers from the supplied active staff screenshot.
// They are NOT Firestore document IDs. Orders are matched by normalized created_user.
// Only these 12 active staff are included in the main shift performance totals.
const SHIFT_STAFF = [
  { staffNo: 1, name: "MD Tanbirul", shift: NIGHT_SHIFT, aliases: ["MD Tanvirul", "Md. Tanvirul"] },
  { staffNo: 2, name: "Rosul Biswus", shift: NIGHT_SHIFT, aliases: ["Rosul Biswas", "Rasul Biswas", "Rasul Biswus", "Rasul Biswash", "Rosul Biswash"] },
  { staffNo: 3, name: "Shishir", shift: NIGHT_SHIFT, aliases: ["Shisir", "Sishir"] },
  { staffNo: 4, name: "Rohim", shift: NIGHT_SHIFT, aliases: ["Rahim"] },
  { staffNo: 5, name: "Sabbir Raihan", shift: DAY_SHIFT, aliases: ["Sabbir Rayhan"] },
  { staffNo: 6, name: "Kawsar", shift: NIGHT_SHIFT_10AM, aliases: ["Kausar", "Kawser", "Kausher"] },
  { staffNo: 7, name: "Srabon Sheikh Shohag", shift: DAY_SHIFT, aliases: ["Shrabon Sheikh Shohag", "Sraban Sheikh Shohag", "Shraban Sheikh Shohag", "Srabon Sheikh Sohag"] },
  { staffNo: 8, name: "Md Rojob Ali", shift: DAY_SHIFT, aliases: ["Md Rajab Ali", "Md Rajob Ali", "Md Rojab Ali", "Md Rozob Ali"] },
  { staffNo: 9, name: "Rakib", shift: DAY_SHIFT, aliases: ["Md Rakib"] },
  { staffNo: 10, name: "Saif Ali", shift: DAY_SHIFT, aliases: ["Saif Alli"] },
  { staffNo: 11, name: "Mehedi AamWala", shift: DAY_SHIFT, aliases: ["Mehedi Aamwala", "Mehedi Amwala", "Mehedi Aam Wala"] },
  { staffNo: 12, name: "Mohid Khan", shift: DAY_SHIFT, aliases: ["Mohid  Khan"] },
];

const normalizeShiftName = (value) =>
  String(value || "").normalize("NFKC").toLowerCase()
    .replace(/[.\s_-]+/g, "").trim();

const getShiftDateTime = (ms) => {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Dhaka",
    year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(ms));
  const get = (type) => parts.find((part) => part.type === type)?.value;
  return {
    date: `${get("year")}-${get("month")}-${get("day")}`,
    minute: Number(get("hour")) * 60 + Number(get("minute")),
  };
};

const shiftMidnightMs = (date) => new Date(`${date}T00:00:00+06:00`).getTime();

const formatShiftClock = (minute) => {
  const localMinute = minute % 1440;
  const hour = Math.floor(localMinute / 60);
  const minutes = localMinute % 60;
  return `${String(hour % 12 || 12).padStart(2, "0")}:${String(minutes).padStart(2, "0")} ${hour < 12 ? "AM" : "PM"}${minute >= 1440 ? " (+1d)" : ""}`;
};

const shiftLabel = (shift) => `${formatShiftClock(shift.start)} - ${formatShiftClock(shift.end)}`;

const formatShiftDate = (date) =>
  new Intl.DateTimeFormat("en-GB", {
    day: "2-digit", month: "short", year: "numeric", timeZone: "UTC",
  }).format(new Date(`${date}T00:00:00Z`));

const formatShiftOrderTime = (ms, workDate) => {
  if (ms == null) return "-";
  const local = getShiftDateTime(ms);
  return formatShiftClock(local.minute + (local.date !== workDate ? 1440 : 0));
};

const formatActivitySpan = (first, last) => {
  if (first == null || last == null) return "-";
  const mins = Math.max(0, Math.floor((last - first) / 60000));
  return `${Math.floor(mins / 60)}h ${String(mins % 60).padStart(2, "0")}m`;
};

// For overnight shifts, 00:00-00:59 belongs to the previous work date.
// Shift start is inclusive and end is exclusive, so no order is counted twice.
const getOrderWorkDate = (ms, shift) => {
  const local = getShiftDateTime(ms);
  const overnight = shift.end > 1440;
  const previousTailEnd = overnight ? shift.end - 1440 : 0;
  const workDate = overnight && local.minute < previousTailEnd
    ? shiftDate(local.date, -1)
    : local.date;
  const start = shiftMidnightMs(workDate) + shift.start * 60000;
  const end = shiftMidnightMs(workDate) + shift.end * 60000;
  return { workDate, withinShift: ms >= start && ms < end };
};

// One accumulator per staff per report date. The main order counter is untouched.
const makeShiftReport = (from, through, cutoff) => {
  const dates = [];
  for (let day = from; day <= through; day = shiftDate(day, 1)) dates.push(day);
  const aliases = new Map();
  const staff = SHIFT_STAFF.map((entry) => {
    const person = {
      ...entry,
      days: new Map(dates.map((day) => [day, {
        date: day, first: null, last: null, orders: 0, outside: 0,
      }])),
      total: 0, outside: 0,
    };
    [entry.name, ...entry.aliases].forEach((name) => aliases.set(normalizeShiftName(name), person));
    return person;
  });
  const unconfigured = new Map();
  let scanned = 0;
  let invalid = 0;
  let outsidePeriod = 0;

  const addOrder = (order) => {
    scanned++;
    const rawDate = order?.created_at;
    const ms = rawDate == null || rawDate === "" ? NaN
      : typeof rawDate?.toDate === "function" ? rawDate.toDate().getTime()
      : new Date(rawDate).getTime();
    if (!Number.isFinite(ms)) { invalid++; return; }
    if (ms > cutoff) { outsidePeriod++; return; }

    const rawName = String(order?.created_user || "").trim() || "(No staff name)";
    const staffKey = normalizeShiftName(rawName);
    const person = aliases.get(staffKey);
    if (!person) {
      const local = getShiftDateTime(ms);
      if (local.date >= from && local.date <= through) {
        const record = unconfigured.get(staffKey) || { name: rawName, count: 0 };
        record.count++;
        unconfigured.set(staffKey, record);
      } else outsidePeriod++;
      return;
    }
    const { workDate, withinShift } = getOrderWorkDate(ms, person.shift);
    const row = person.days.get(workDate);
    if (!row) { outsidePeriod++; return; }

    if (!withinShift) {
      row.outside++;
      person.outside++;
      return;
    }
    row.orders++;
    person.total++;
    row.first = row.first == null ? ms : Math.min(row.first, ms);
    row.last = row.last == null ? ms : Math.max(row.last, ms);
  };

  return {
    addOrder,
    finish: () => ({
      from, through, cutoff, dates, staff, scanned, invalid, outsidePeriod,
      unconfigured: Array.from(unconfigured.values()).sort((a, b) => b.count - a.count),
      totalOrders: staff.reduce((sum, person) => sum + person.total, 0),
      outsideOrders: staff.reduce((sum, person) => sum + person.outside, 0),
    }),
  };
};

// Read raw ISO-string order timestamps only when the export button is clicked.
// Paged reads keep memory usage low. No transaction, writes, or live listeners.
// Resolve the first available work date only for the All-Time filter.
async function getFirstShiftReportDate(through, cutoff) {
  const snapshot = await db.collection(SHIFT_PDF_ORDER_COLLECTION)
    .where("created_at", ">=", "1970-01-01T00:00:00.000Z")
    .where("created_at", "<", new Date(cutoff + 1).toISOString())
    .orderBy("created_at", "asc")
    .limit(1)
    .get({ source: "server" });
  if (snapshot.empty) return through;
  const order = snapshot.docs[0].data();
  const ms = new Date(order.created_at).getTime();
  if (!Number.isFinite(ms)) throw new Error("Cannot determine the first order date.");
  // Include a possible preceding work date for the first midnight order,
  // even if other orders at the same timestamp belong to another staff member.
  const local = getShiftDateTime(ms);
  return local.minute < 60 ? shiftDate(local.date, -1) : local.date;
}

async function loadStaffShiftReport(selectedFrom, through, onProgress) {
  const cutoff = Date.now();
  const from = selectedFrom || await getFirstShiftReportDate(through, cutoff);
  if (!from || !through || from > through) {
    throw new Error("Invalid report date range.");
  }
  const report = makeShiftReport(from, through, cutoff);
  const queryStart = shiftMidnightMs(from);
  const queryEnd = Math.min(
    shiftMidnightMs(through) + Math.max(...SHIFT_STAFF.map((entry) => entry.shift.end)) * 60000,
    cutoff + 1
  );
  if (queryEnd <= queryStart) return report.finish();
  const base = db.collection(SHIFT_PDF_ORDER_COLLECTION)
    .where("created_at", ">=", new Date(queryStart).toISOString())
    .where("created_at", "<", new Date(queryEnd).toISOString())
    .orderBy("created_at", "asc");
  let lastDoc = null;
  let scanned = 0;
  for (;;) {
    const pageQuery = lastDoc ? base.startAfter(lastDoc) : base;
    const page = await pageQuery.limit(SHIFT_PDF_PAGE_SIZE).get({ source: "server" });
    for (const doc of page.docs) report.addOrder(doc.data());
    scanned += page.size;
    onProgress?.(scanned);
    if (page.size < SHIFT_PDF_PAGE_SIZE) break;
    lastDoc = page.docs[page.docs.length - 1];
  }
  return report.finish();
}

// Direct file download using jsPDF; no extra table plugin is necessary.
async function downloadStaffShiftReport(report, selectedLabel) {
  const module = await import("jspdf");
  const PDF = module.jsPDF || module.default?.jsPDF || module.default;
  const doc = new PDF({ orientation: "portrait", unit: "pt", format: "a4", compress: true });
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  const margin = 36;
  const contentW = W - 2 * margin;
  const accent = [45, 66, 130];
  const muted = [94, 108, 131];
  const ink = [30, 41, 59];

  const text = (value, x, y, size = 10, bold = false, color = ink, align = "left") => {
    doc.setFont("helvetica", bold ? "bold" : "normal");
    doc.setFontSize(size);
    doc.setTextColor(...color);
    doc.text(String(value), x, y, { align });
  };
  const fitText = (value, x, y, width, size = 9, bold = false, color = ink) => {
    let label = String(value);
    doc.setFont("helvetica", bold ? "bold" : "normal");
    doc.setFontSize(size);
    if (doc.getTextWidth(label) > width) {
      while (label.length && doc.getTextWidth(label + "...") > width) label = label.slice(0, -1);
      label += "...";
    }
    text(label, x, y, size, bold, color);
  };
  const line = (x1, y, x2 = W - margin) => {
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.65);
    doc.line(x1, y, x2, y);
  };
  const header = (title, subtitle) => {
    doc.setFillColor(...accent);
    doc.rect(0, 0, W, 8, "F");
    text(title, margin, 43, 20, true, accent);
    text(subtitle, margin, 63, 10, false, muted);
    line(margin, 77);
  };
  const note = (message, y, size = 9) => {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(size);
    const lines = doc.splitTextToSize(message, contentW);
    lines.forEach((item, i) => text(item, margin, y + i * (size + 4), size, false, muted));
    return y + lines.length * (size + 4);
  };
  const tableHead = (columns, y) => {
    doc.setFillColor(238, 242, 255);
    doc.roundedRect(margin, y, contentW, 24, 3, 3, "F");
    columns.forEach(({ label, x, align }) => text(label, x, y + 15, 8.5, true, accent, align || "left"));
  };
  const stripe = (i, y, height) => {
    if (i % 2 === 0) {
      doc.setFillColor(248, 250, 252);
      doc.rect(margin, y, contentW, height, "F");
    }
  };
  const period = `${formatShiftDate(report.from)} to ${formatShiftDate(report.through)}`;
  const cutoffDate = getShiftDateTime(report.cutoff).date;
  const asOf = `${formatShiftDate(cutoffDate)} ${formatShiftOrderTime(report.cutoff, cutoffDate)} (BDT)`;
  const num = (value) => Number(value).toLocaleString("en-US");

  // Page 1: monthly summary by employee.
  header("Staff Shift Performance", `${selectedLabel} | ${period}`);
  text(`Generated through: ${asOf}`, margin, 94, 9, false, muted);
  const tiles = [
    ["IN-SHIFT ORDERS", num(report.totalOrders)],
    ["OUTSIDE SHIFT", num(report.outsideOrders)],
    ["ACTIVE STAFF ROSTER", num(report.staff.length)],
  ];
  const tileW = (contentW - 16) / 3;
  tiles.forEach(([label, value], index) => {
    const x = margin + index * (tileW + 8);
    doc.setFillColor(238, 242, 255);
    doc.roundedRect(x, 109, tileW, 55, 7, 7, "F");
    text(label, x + 10, 126, 8, true, muted);
    text(value, x + 10, 150, 20, true, accent);
  });
  const summaryCols = [
    { label: "Staff #", x: margin + 8 },
    { label: "Staff member", x: 80 },
    { label: "Scheduled shift", x: 216 },
    { label: "Active days", x: 385, align: "right" },
    { label: "Orders", x: 465, align: "right" },
    { label: "Outside", x: W - margin - 8, align: "right" },
  ];
  tableHead(summaryCols, 182);
  let y = 206;
  report.staff.forEach((person, index) => {
    stripe(index, y, 24);
    text("#" + person.staffNo, margin + 8, y + 15, 9, true, accent);
    fitText(person.name, 80, y + 15, 130, 9, true);
    fitText(shiftLabel(person.shift), 216, y + 15, 128, 8);
    text(Array.from(person.days.values()).filter((row) => row.orders > 0).length, 385, y + 15, 9, false, ink, "right");
    text(num(person.total), 465, y + 15, 10, true, accent, "right");
    text(num(person.outside), W - margin - 8, y + 15, 9, false, muted, "right");
    y += 24;
  });
  line(margin, y);
  text("TOTAL", margin + 8, y + 18, 10, true, accent);
  text(num(report.totalOrders), 465, y + 18, 11, true, accent, "right");
  text(num(report.outsideOrders), W - margin - 8, y + 18, 10, true, accent, "right");
  y += 42;
  y = note("Staff # is the fixed display number from the active roster; records are matched by created_user, not by a database ID.", y);
  y = note("Times are Bangladesh local time. (+1d) means the following calendar day, counted under the preceding night-shift work date.", y + 4);
  y = note("Orders are counted by created_at within the scheduled shift, start inclusive and end exclusive. Outside-shift orders are reported separately.", y + 4);
  y = note("First/last order and activity span describe order placement only, not actual attendance or continuous working hours. The latest work date may be partial until its shift ends.", y + 4);
  y = note(`Records read: ${num(report.scanned)} | Invalid date: ${num(report.invalid)} | Outside report dates: ${num(report.outsidePeriod)}`, y + 4);
  if (report.unconfigured.length) {
    y = note(`Unconfigured staff: ${report.unconfigured.length} name(s), ${num(report.unconfigured.reduce((n, x) => n + x.count, 0))} order(s). See review page. These are excluded from total.`, y + 4);
  }

  // Paginate each staff table for any selected date range, including All-Time.
  const rowsPerPage = 31;
  report.staff.forEach((person) => {
    const pages = Math.max(1, Math.ceil(report.dates.length / rowsPerPage));
    const cols = [
      { label: "Work date", x: margin + 7 },
      { label: "First order", x: 142 },
      { label: "Last order", x: 250 },
      { label: "Activity span", x: 365 },
      { label: "Orders", x: 470, align: "right" },
      { label: "Outside", x: W - margin - 7, align: "right" },
    ];
    for (let part = 0; part < pages; part++) {
      doc.addPage();
      const dates = report.dates.slice(part * rowsPerPage, (part + 1) * rowsPerPage);
      header(`Staff #${person.staffNo} - ${person.name}`, `${period} | Shift: ${shiftLabel(person.shift)}`);
      text(`Period orders: ${num(person.total)}`, margin, 98, 12, true, accent);
      text(`Outside: ${num(person.outside)}${pages > 1 ? ` | Part ${part + 1}/${pages}` : ""}`, W - margin, 98, 9, false, muted, "right");
      tableHead(cols, 116);
      let y = 140;
      let pageOrders = 0;
      let pageOutside = 0;
      dates.forEach((date, index) => {
        const row = person.days.get(date);
        pageOrders += row.orders;
        pageOutside += row.outside;
        stripe(index, y, 17);
        text(formatShiftDate(date), margin + 7, y + 11.5, 8.5);
        text(formatShiftOrderTime(row.first, date), 142, y + 11.5, 8.5);
        text(formatShiftOrderTime(row.last, date), 250, y + 11.5, 8.5);
        text(formatActivitySpan(row.first, row.last), 365, y + 11.5, 8.5);
        text(num(row.orders), 470, y + 11.5, 9, true, row.orders ? accent : muted, "right");
        text(num(row.outside), W - margin - 7, y + 11.5, 8.5, false, muted, "right");
        y += 17;
      });
      line(margin, y);
      text(pages > 1 ? "PAGE TOTAL" : "TOTAL", margin + 7, y + 17, 10, true, accent);
      text(num(pageOrders), 470, y + 17, 11, true, accent, "right");
      text(num(pageOutside), W - margin - 7, y + 17, 10, true, accent, "right");
      const lastShiftEnd = shiftMidnightMs(report.through) + person.shift.end * 60000;
      let bottom = y + 37;
      if (part === pages - 1 && report.cutoff < lastShiftEnd) {
        bottom = note("Latest work date is still in progress. Its totals are provisional as of the report generation time.", bottom, 8.5);
      }
      note("(+1d) = following calendar day. Zero orders is not an attendance or absence record.", bottom + 4, 8.5);
    }
  });

  // Flag unmatched database names instead of silently dropping them.
  if (report.unconfigured.length) {
    doc.addPage();
    header("Unconfigured staff names", "Review these names and assign their actual shift in SHIFT_STAFF.");
    let y = 105;
    const reviewHeader = () => {
      tableHead([{ label: "Database staff name", x: margin + 8 }, { label: "Orders in calendar range", x: W - margin - 8, align: "right" }], y);
      y += 24;
    };
    reviewHeader();
    report.unconfigured.forEach((row, i) => {
      if (y + 24 > H - 55) {
        doc.addPage();
        header("Unconfigured staff names", "Continued");
        y = 105;
        reviewHeader();
      }
      stripe(i, y, 24);
      fitText(row.name, margin + 8, y + 15, contentW - 125, 9);
      text(num(row.count), W - margin - 8, y + 15, 9, true, ink, "right");
      y += 24;
    });
  }

  const pageCount = doc.getNumberOfPages();
  for (let page = 1; page <= pageCount; page++) {
    doc.setPage(page);
    line(margin, H - 32);
    text("Staff orders | Asia/Dhaka", margin, H - 19, 8, false, muted);
    text(`Page ${page} of ${pageCount}`, W - margin, H - 19, 8, false, muted, "right");
  }
  doc.save(`Staff_Shift_Performance_${report.from}_to_${report.through}.pdf`);
}

export default function OrderSourceCounter() {
  const [date, setDate] = useState(getToday);
  const [requestedViewMode, setViewMode] = useState("today");
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [today, setToday] = useState(getToday);

  const reportUser = useSelector(selectUser);
  const [authEmail, setAuthEmail] = useState(null);
  const [authChecked, setAuthChecked] = useState(false);

  // Prefer the actual Firebase Auth user's email. Keep compatibility with
  // the existing Redux staff login if Firebase Auth has no email available.
  useEffect(() => {
    let active = true;
    let unsubscribe;
    try {
      const auth = firebase.auth();
      unsubscribe = auth.onAuthStateChanged(
        (account) => {
          if (!active) return;
          setAuthEmail(account?.email || "");
          setAuthChecked(true);
        },
        () => {
          if (!active) return;
          setAuthEmail("");
          setAuthChecked(true);
        }
      );
    } catch (err) {
      if (active) {
        setAuthEmail("");
        setAuthChecked(true);
      }
    }
    return () => {
      active = false;
      if (typeof unsubscribe === "function") unsubscribe();
    };
  }, []);

  const reduxEmail =
    reportUser?.email ||
    reportUser?.staff_email ||
    reportUser?.staffEmail ||
    reportUser?.user_email ||
    reportUser?.user?.email ||
    "";

  const signedInEmail = normalizeReportEmail(authEmail || reduxEmail);
  const canViewPrivateOptions =
    authChecked && signedInEmail === PRIVATE_REPORT_EMAIL;

  // If permissions change while a restricted filter is selected, fall back
  // to Today immediately; non-owner users never subscribe to that range.
  const viewMode = !canViewPrivateOptions && isPrivatePeriodMode(requestedViewMode)
    ? "today"
    : requestedViewMode;

  useEffect(() => {
    if (!canViewPrivateOptions && isPrivatePeriodMode(requestedViewMode)) {
      setViewMode("today");
    }
  }, [canViewPrivateOptions, requestedViewMode]);

  const privateAccessRef = useRef(canViewPrivateOptions);
  privateAccessRef.current = canViewPrivateOptions;


  // This component is already displayed inside the existing staff-report dashboard.
  // Its parent access control and Firestore Security Rules remain authoritative.
  const [shiftPdfLoading, setShiftPdfLoading] = useState(false);
  const [shiftPdfProgress, setShiftPdfProgress] = useState(0);
  const [shiftPdfError, setShiftPdfError] = useState("");
  const shiftPdfLock = useRef(false);

  const handleShiftPdf = async () => {
    if (!privateAccessRef.current || shiftPdfLock.current) return;
    // Capture the exact currently selected filter before asynchronous reads.
    const selectedFrom = start;
    const selectedThrough = end;
    const selectedLabel = reportName;
    if (viewMode === "overall" && !window.confirm(
      "All-Time export reads all historical orders and may take longer. Continue?"
    )) return;
    shiftPdfLock.current = true;
    setShiftPdfLoading(true);
    setShiftPdfProgress(0);
    setShiftPdfError("");
    try {
      const report = await loadStaffShiftReport(
        selectedFrom,
        selectedThrough,
        setShiftPdfProgress
      );
      if (!privateAccessRef.current) return;
      await downloadStaffShiftReport(report, selectedLabel);
    } catch (err) {
      console.error("Staff shift PDF export failed:", err);
      setShiftPdfError(err?.message || "Staff shift PDF could not be generated.");
    } finally {
      shiftPdfLock.current = false;
      setShiftPdfLoading(false);
    }
  };


  // Refresh relative date filters when the Bangladesh calendar day changes.
  useEffect(() => {
    const timer = setInterval(() => setToday(getToday()), 30000);
    return () => clearInterval(timer);
  }, []);

  const { start, end } = getReportRange(viewMode, date, today);
  const isRange = viewMode === "last7" || viewMode === "last30" || isMonthMode(viewMode);
  const showStaffTimes = ["today", "yesterday", "calendar"].includes(viewMode);
  const reportName = isMonthMode(viewMode)
    ? getMonthLabel(viewMode.slice(MONTH_MODE_PREFIX.length))
    : REPORT_NAMES[viewMode];
  const recentMonths = useMemo(() => getRecentMonths(today), [today]);
  const periodLabel = viewMode === "overall" ? "ALL TIME"
    : start === end ? start : `${start} — ${end}`;
  const reportKey = `${viewMode}|${start}|${end}`;
  const [loadedKey, setLoadedKey] = useState("");
  const [minimumLoadingDone, setMinimumLoadingDone] = useState(false);
  const [staffWorkTimes, setStaffWorkTimes] = useState({
    key: "", ready: false, error: "", values: {},
  });

  // The original orderSummary listener is unchanged. Subscribe only to
  // the selected single day's raw orders for exact First/Last Order times.
  // No full-collection scan, no writes, no listener for multi-day reports.
  useEffect(() => {
    if (!showStaffTimes || !start) return;
    let active = true;
    let unsubscribe;
    const window = getStaffTimeWindow(start);
    setStaffWorkTimes({ key: reportKey, ready: false, error: "", values: {} });

    const onTimesError = (err) => {
      if (!active) return;
      console.error("Staff order time listener failed:", err);
      setStaffWorkTimes({
        key: reportKey, ready: true,
        error: err?.message || "Order times could not be loaded.",
        values: {},
      });
    };

    try {
      // ordersGur.created_at uses an ISO UTC string, as in the existing PDF query.
      unsubscribe = db.collection(SHIFT_PDF_ORDER_COLLECTION)
        .where("created_at", ">=", window.from)
        .where("created_at", "<=", window.through)
        .orderBy("created_at", "asc")
        .onSnapshot(
          (snapshot) => {
            if (!active) return;
            setStaffWorkTimes({
              key: reportKey, ready: true, error: "",
              values: collectStaffWorkTimes(snapshot.docs, window),
            });
          },
          onTimesError,
        );
    } catch (err) {
      onTimesError(err);
    }

    return () => {
      active = false;
      if (typeof unsubscribe === "function") unsubscribe();
    };
  }, [reportKey, showStaffTimes, start]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadedKey("");
    setMinimumLoadingDone(false);
    setError("");
    setSummary(null);

    // Every new report waits at least 2 seconds, even if Firestore is instant.
    // The timer runs in parallel with the existing Firestore request.
    const minimumLoadingTimer = setTimeout(() => {
      if (active) setMinimumLoadingDone(true);
    }, 2000);

    const collection = db.collection("orderSummary");
    const onError = (err) => {
      if (!active) return;
      console.error(err);
      setError(err.message || "Data loading failed");
      setLoadedKey(reportKey);
      setLoading(false);
    };

    // Single-date / All-Time keep the original document listener.
    // Range filters read only daily summaries (up to 31 for a calendar month).
    const unsubscribe = isRange
      ? collection.where("date", ">=", start).where("date", "<=", end).onSnapshot(
          (snapshot) => {
            if (!active) return;
            setSummary(mergeReports(snapshot.docs));
            setLoadedKey(reportKey);
            setLoading(false);
          },
          onError,
        )
      : collection.doc(viewMode === "overall" ? "overall" : start).onSnapshot(
          (snapshot) => {
            if (!active) return;
            setSummary(snapshot.exists ? snapshot.data() : null);
            setLoadedKey(reportKey);
            setLoading(false);
          },
          onError,
        );

    return () => {
      active = false;
      clearTimeout(minimumLoadingTimer);
      unsubscribe();
    };
  }, [reportKey, isRange, start, end, viewMode]);

  // Don't render staff from the previous period while a new filter loads.
  const currentSummary = loadedKey === reportKey ? summary : null;
  const isReportLoading = loading || !minimumLoadingDone || loadedKey !== reportKey;

  const rows = useMemo(() => {
    const sources = currentSummary?.sources || {};

    return SOURCES.map((source) => ({
      ...source,
      orders: Number(sources[source.key]?.orders || 0),
      kg: Number(sources[source.key]?.kg || 0),
      items: sources[source.key]?.items || [],
    }));
  }, [currentSummary]);

  // Exclude Tele Sales and Exchange from main totals
  const includedRows = rows.filter((row) => !EXCLUDED.includes(row.key));

  const totalOrders = includedRows.reduce((sum, row) => sum + row.orders, 0);

  const totalKg = includedRows.reduce((sum, row) => sum + row.kg, 0);

  // All-source denominator for individual channel bars
  const allTotalOrders = rows.reduce((sum, row) => sum + row.orders, 0);

  const allTotalKg = rows.reduce((sum, row) => sum + row.kg, 0);

  const averageKg = totalOrders ? totalKg / totalOrders : 0;
  const totalAverageKg = totalOrders ? allTotalKg / allTotalOrders : 0;

  // Staff-wise order summary
  const staffRows = useMemo(() => {
    const staff = currentSummary?.staff || {};

    return Object.entries(staff)
      .map(([key, value]) => {
        const isCurrent = staffWorkTimes.key === reportKey;
        const time = showStaffTimes && isCurrent
          ? staffWorkTimes.values[key] || staffWorkTimes.values[getStaffTimeKey(value.name)]
          : null;
        return {
          key,
          name: value.name || "Unknown Staff",
          orders: Number(value.orders || 0),
          kg: Number(value.kg || 0),
          amount: Number(value.amount || 0),
          sources: value.sources || {},
          firstOrderAt: time?.firstOrderAt ?? null,
          lastOrderAt: time?.lastOrderAt ?? null,
          orderTimesReady: isCurrent && staffWorkTimes.ready,
          orderTimesError: isCurrent ? staffWorkTimes.error : "",
        };
      })
      .sort((a, b) => b.orders - a.orders);
  }, [currentSummary, staffWorkTimes, reportKey, showStaffTimes]);
  const staffTotalOrders = staffRows.reduce(
    (sum, staff) => sum + staff.orders,
    0,
  );

  const staffTotalKg = staffRows.reduce((sum, staff) => sum + staff.kg, 0);

  const staffMaxOrders = Math.max(1, ...staffRows.map((staff) => staff.orders));

  return (
    <section className="w-full rounded-xl border border-gray-200 bg-white p-4 shadow-sm sm:p-5">
      {/* Owner-only shift PDF report */}
      {canViewPrivateOptions && (
        <div className="mb-5 flex w-full min-w-0 flex-col gap-3 rounded-xl border border-emerald-200 bg-emerald-50/60 p-3 sm:flex-row sm:items-center sm:justify-between sm:p-4">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700">
              <FiDownload size={21} aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-gray-800">Staff Shift Performance Report</h3>
              <p className="mt-1 text-xs text-gray-500">
                {viewMode === "overall"
                  ? "All-Time — all available order history"
                  : `${reportName} · ${formatShiftDate(start)}${start !== end ? ` – ${formatShiftDate(end)}` : ""}`}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleShiftPdf}
            disabled={shiftPdfLoading}
            aria-busy={shiftPdfLoading}
            title="Download staff shift PDF for the selected report period"
            className="inline-flex w-full shrink-0 items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-300 disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto"
          >
            {shiftPdfLoading ? (
              <span aria-hidden="true" className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" />
            ) : (
              <FiDownload size={18} aria-hidden="true" />
            )}
            <span className="whitespace-nowrap">
              {shiftPdfLoading ? `Preparing PDF (${shiftPdfProgress})` : "Download Staff Shift PDF"}
            </span>
          </button>
        </div>
      )}

      {/* Header */}
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-extrabold tracking-wide text-black">
              {reportName} order performance
            </h1>

            <span className="rounded-full bg-green-100 px-2 py-1 text-xs font-semibold text-green-700">
              {isReportLoading ? "LOADING" : error ? "ERROR" : "● LIVE"}
            </span>
          </div>

          <p className="mt-1 text-xs text-gray-500">
            Real-time source-wise order report
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="date"
            value={viewMode === "calendar" ? date : end}
            max={today}
            onChange={(e) => {
              if (!e.target.value) return;
              setDate(e.target.value);
              setViewMode("calendar");
            }}
            aria-label="Choose report date"
            className={`rounded-lg border px-3 py-2 text-sm outline-none transition focus:border-blue-400 ${
              viewMode === "calendar"
                ? "border-blue-500 bg-blue-50 text-blue-700"
                : "border-gray-200 bg-white text-gray-600"
            }`}
          />

          <button
            onClick={() => {
              setDate(getToday());
              setViewMode("today");
            }}
            className={`rounded-lg px-4 py-2 text-sm font-semibold transition ${
              viewMode === "today"
                ? "bg-blue-600 text-white shadow"
                : "border border-gray-200 bg-white text-gray-600 hover:bg-gray-50"
            }`}
          >
            Today
          </button>

          <button
            onClick={() => {
              setDate(getYesterday());
              setViewMode("yesterday");
            }}
            className={`rounded-lg px-4 py-2 text-sm font-semibold transition ${
              viewMode === "yesterday"
                ? "bg-orange-500 text-white shadow"
                : "border border-gray-200 bg-white text-gray-600 hover:bg-gray-50"
            }`}
          >
            Yesterday
          </button>

          {/* Owner-only rolling periods and calendar-month filters */}
          {canViewPrivateOptions && (
            <div className="relative w-full sm:w-auto">
              <select
                aria-label="Select report period or month"
                value={isRange ? viewMode : ""}
                onChange={(event) => {
                  if (canViewPrivateOptions && event.target.value) setViewMode(event.target.value);
                }}
                className={`w-full min-w-[175px] appearance-none cursor-pointer rounded-lg border py-2 pl-4 pr-10 text-sm font-semibold outline-none transition focus:ring-2 focus:ring-indigo-200 sm:w-auto ${
                  isRange
                    ? "border-indigo-600 bg-indigo-600 text-white shadow-sm"
                    : "border-gray-200 bg-white text-gray-600 hover:border-indigo-300 hover:bg-indigo-50"
                }`}
              >
                <option value="" disabled className="bg-white text-gray-600">
                  Select Period
                </option>
                <optgroup label="Recent Periods" className="bg-white text-gray-700">
                  <option value="last7">Last 7 Days</option>
                  <option value="last30">Last 1 Month</option>
                </optgroup>
                <optgroup label="Monthly Reports" className="bg-white text-gray-700">
                  {recentMonths.map((month) => (
                    <option key={month.value} value={month.value}>
                      {month.label}
                    </option>
                  ))}
                </optgroup>
              </select>
              <FiChevronDown
                size={17}
                aria-hidden="true"
                className={`pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 ${isRange ? "text-white" : "text-gray-500"}`}
              />
            </div>
          )}

          <button
            onClick={() => setViewMode("overall")}
            className={`rounded-lg px-4 py-2 text-sm font-semibold transition ${
              viewMode === "overall"
                ? "bg-purple-600 text-white shadow"
                : "border border-gray-200 bg-white text-gray-600 hover:bg-gray-50"
            }`}
          >
            All-Time
          </button>

        </div>
      </div>

      {canViewPrivateOptions && shiftPdfError && (
        <p role="alert" className="mb-3 rounded-lg border border-red-100 bg-red-50 p-3 text-sm text-red-600">
          {shiftPdfError}
        </p>
      )}

      <div aria-busy={isReportLoading}>
        {isReportLoading ? (
          <PerformanceSkeleton showStaffTimes={showStaffTimes} />
        ) : error ? (
          <div role="alert" className="rounded-lg border border-red-100 bg-red-50 p-4 text-sm text-red-600">
            {error}
          </div>
        ) : (
          <>
      {/* Summary Cards */}
      <div className="mb-6 grid grid-cols-1 gap-4 md:grid-cols-2">
        {/* TOTAL SUMMARY CARD */}
        <div className="mt-5 relative overflow-hidden rounded-2xl border border-blue-200 bg-gradient-to-br from-blue-50 via-white to-indigo-50 p-5 shadow-sm">
          <div className="flex items-center justify-between mb-5">
            <div>
              <h3 className="text-xl font-extrabold tracking-wide text-blue-800">
                TOTAL
              </h3>

              <p className="mt-1 text-xs text-blue-500">
                Order Performance Summary
              </p>
            </div>

            <div className="rounded-xl bg-blue-100 p-4">
              <svg
                className="h-8 w-8 text-blue-600"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M3 3h2l2.5 12h11L21 7H6M10 20h.01M18 20h.01"
                />
              </svg>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {/* ORDERS */}
            <div className="rounded-xl border border-purple-100 bg-white p-4">
              <p className="text-xs font-semibold tracking-wide text-blue-600">
                TOTAL ORDERS
              </p>

              <h4 className="mt-2 text-3xl font-extrabold text-blue-800">
                {formatNumber(allTotalOrders, 0)}
              </h4>

              <p className="mt-1 text-xs text-gray-400">Orders</p>
            </div>

            {/* TOTAL KG */}
            <div className="rounded-xl border border-green-100 bg-white p-4">
              <p className="text-xs font-semibold tracking-wide text-green-600">
                TOTAL WEIGHT
              </p>

              <h4 className="mt-2 text-3xl font-extrabold text-green-700">
                {formatNumber(allTotalKg)}
                <span className="ml-1 text-base">KG</span>
              </h4>

              <p className="mt-1 text-xs text-gray-400">Total Order Weight</p>
            </div>

            {/* AVERAGE */}
            <div className="rounded-xl border border-purple-100 bg-white p-4">
              <p className="text-xs font-semibold tracking-wide text-purple-600">
                AVERAGE WEIGHT
              </p>

              <h4 className="mt-2 text-3xl font-extrabold text-purple-700">
                {formatNumber(totalAverageKg)}
                <span className="ml-1 text-base">KG</span>
              </h4>

              <p className="mt-1 text-xs text-gray-400">Average Per Order</p>
            </div>
          </div>
        </div>

        {/* AD SUMMARY CARD */}
        <div className="mt-5 relative overflow-hidden rounded-2xl border border-purple-200 bg-gradient-to-br from-purple-50 via-white to-indigo-50 p-5 shadow-sm">
          <div className="flex items-center justify-between mb-5">
            <div>
              <h3 className="text-xl font-extrabold tracking-wide text-purple-800">
                AD
              </h3>

              <p className="mt-1 text-xs text-purple-500">
                Order Performance Summary
              </p>
            </div>

            <div className="rounded-xl bg-purple-100 p-4">
              <svg
                className="h-8 w-8 text-purple-600"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M3 3v18h18M7 14l4-4 4 3 6-7"
                />
                <path
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M17 6h4v4"
                />
              </svg>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {/* ORDERS */}
            <div className="rounded-xl border border-purple-100 bg-white p-4">
              <p className="text-xs font-semibold tracking-wide text-purple-600">
                TOTAL ORDERS
              </p>

              <h4 className="mt-2 text-3xl font-extrabold text-purple-800">
                {formatNumber(totalOrders, 0)}
              </h4>

              <p className="mt-1 text-xs text-gray-400">Orders</p>
            </div>

            {/* TOTAL KG */}
            <div className="rounded-xl border border-green-100 bg-white p-4">
              <p className="text-xs font-semibold tracking-wide text-green-600">
                TOTAL WEIGHT
              </p>

              <h4 className="mt-2 text-3xl font-extrabold text-green-700">
                {formatNumber(totalKg)}
                <span className="ml-1 text-base">KG</span>
              </h4>

              <p className="mt-1 text-xs text-gray-400">Total Order Weight</p>
            </div>

            {/* AVERAGE */}
            <div className="rounded-xl border border-blue-100 bg-white p-4">
              <p className="text-xs font-semibold tracking-wide text-blue-600">
                AVERAGE WEIGHT
              </p>

              <h4 className="mt-2 text-3xl font-extrabold text-blue-700">
                {formatNumber(averageKg)}
                <span className="ml-1 text-base">KG</span>
              </h4>

              <p className="mt-1 text-xs text-gray-400">Average Per Order</p>
            </div>
          </div>
        </div>
      </div>

          <div className="mb-3 flex items-center justify-between">
            <h3 className="font-semibold text-gray-800">
              Source-wise Performance
            </h3>

            <span className="text-xs text-gray-400">
              Hover to view item details
            </span>
          </div>

          {/* Source Cards */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {rows.map((row) => {
              const percentage = allTotalOrders
                ? (row.orders / allTotalOrders) * 100
                : 0;

              const avg = row.orders ? row.kg / row.orders : 0;

              return (
                <div
                  key={row.key}
                  className="group relative rounded-xl border border-gray-200 bg-white p-4 transition hover:z-50 hover:border-gray-300 hover:shadow-lg"
                >
                  {/* Source Header */}
                  <div className="mb-3 flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <span
                          className="h-2.5 w-2.5 rounded-full"
                          style={{ backgroundColor: row.color }}
                        />

                        <span className="font-semibold text-gray-800">
                          {row.label}
                        </span>
                      </div>

                      <p className="mt-2 text-xs text-gray-500">
                        {formatNumber(row.orders, 0)} orders
                      </p>
                    </div>

                    <span className="text-xl font-bold text-gray-800">
                      {formatNumber(row.kg)} kg
                    </span>
                  </div>

                  {/* Progress */}
                  <div className="h-2 overflow-hidden rounded-full bg-gray-100">
                    <div
                      className="h-full rounded-full transition-all duration-500"
                      style={{
                        width: `${Math.min(100, percentage)}%`,
                        backgroundColor: row.color,
                      }}
                    />
                  </div>

                  <div className="mt-2 flex justify-between text-xs text-gray-500">
                    <span>{formatNumber(percentage)}%</span>

                    <span>{formatNumber(avg)} kg/order</span>
                  </div>

                  {/* MODERN HOVER ITEM DETAILS */}
                  <div
                    className="
                      invisible pointer-events-none
                      absolute left-0 top-full z-[100]
                      mt-3 w-[370px] max-w-[85vw]
                      overflow-hidden rounded-2xl
                      border border-gray-200 bg-white
                      opacity-0 translate-y-2
                      shadow-[0_18px_50px_rgba(15,23,42,0.20)]
                      transition-all duration-200 ease-out
                      group-hover:visible group-hover:pointer-events-auto
                      group-hover:opacity-100 group-hover:translate-y-0
                    "
                  >
                    {/* Source Color Accent */}
                    <div
                      className="h-1.5 w-full"
                      style={{ backgroundColor: row.color }}
                    />

                    {/* Tooltip Header */}
                    <div className="border-b border-gray-100 bg-gray-50/90 px-4 py-3">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2">
                          <span
                            className="h-2.5 w-2.5 shrink-0 rounded-full"
                            style={{ backgroundColor: row.color }}
                          />

                          <h4 className="truncate text-sm font-bold text-gray-800">
                            {row.label} - Item Details
                          </h4>
                        </div>

                        <span
                          className="shrink-0 rounded-full px-2.5 py-1 text-[10px] font-bold"
                          style={{
                            backgroundColor: `${row.color}15`,
                            color: row.color,
                          }}
                        >
                          {formatNumber(row.orders, 0)} Orders
                        </span>
                      </div>

                      <p className="mt-1 pl-5 text-[11px] text-gray-500">
                        Product-wise order breakdown
                      </p>

                      {/* Quick Stats */}
                      <div className="mt-3 grid grid-cols-2 gap-2">
                        <div className="rounded-xl border border-gray-100 bg-white px-3 py-2.5">
                          <p className="text-[10px] font-semibold uppercase tracking-wider text-gray-400">
                            Total Products
                          </p>

                          <p className="mt-1 text-lg font-bold text-gray-800">
                            {row.items.length}
                          </p>
                        </div>

                        <div className="rounded-xl border border-gray-100 bg-white px-3 py-2.5">
                          <p className="text-[10px] font-semibold uppercase tracking-wider text-gray-400">
                            Total Weight
                          </p>

                          <p className="mt-1 text-lg font-bold text-gray-800">
                            {formatNumber(row.kg)}{" "}
                            <span className="text-xs">KG</span>
                          </p>
                        </div>
                      </div>
                    </div>

                    {/* Product Table */}
                    <div className="p-3">
                      <div className="mb-2 flex items-center justify-between px-1">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-gray-500">
                          Product Breakdown
                        </span>

                        <span className="text-[10px] text-gray-400">
                          {row.items.length} items
                        </span>
                      </div>

                      <div className="max-h-60 overflow-auto rounded-xl border border-gray-100">
                        <table className="w-full border-collapse text-xs">
                          <thead className="sticky top-0 z-10 bg-gray-100">
                            <tr className="text-left text-gray-500">
                              <th className="px-3 py-3 font-bold">ITEM</th>

                              <th className="px-3 py-3 text-right font-bold">
                                QTY
                              </th>

                              <th className="px-3 py-3 text-center font-bold">
                                UNIT
                              </th>
                            </tr>
                          </thead>

                          <tbody>
                            {row.items.map((item, index) => (
                              <tr
                                key={index}
                                className="border-t border-gray-100 transition-colors hover:bg-blue-50/60"
                              >
                                <td className="px-3 py-3 font-medium text-gray-700">
                                  {item.title}
                                </td>

                                <td className="px-3 py-3 text-right font-semibold text-gray-800">
                                  {formatNumber(item.kg)}
                                </td>

                                <td className="px-3 py-3 text-center text-gray-500">
                                  kg
                                </td>
                              </tr>
                            ))}

                            {row.items.length === 0 && (
                              <tr>
                                <td
                                  colSpan="3"
                                  className="px-3 py-8 text-center text-gray-400"
                                >
                                  No item details available
                                </td>
                              </tr>
                            )}
                          </tbody>
                        </table>
                      </div>

                      {/* Total and Average */}
                      <div className="mt-3 grid grid-cols-2 gap-2">
                        <div
                          className="rounded-xl p-3"
                          style={{
                            backgroundColor: `${row.color}12`,
                          }}
                        >
                          <p className="text-[10px] font-bold uppercase tracking-wider text-gray-500">
                            Total Weight
                          </p>

                          <p
                            className="mt-1 text-lg font-extrabold"
                            style={{ color: row.color }}
                          >
                            {formatNumber(row.kg)} KG
                          </p>
                        </div>

                        <div className="rounded-xl bg-gray-100 p-3">
                          <p className="text-[10px] font-bold uppercase tracking-wider text-gray-500">
                            Average / Order
                          </p>

                          <p className="mt-1 text-lg font-extrabold text-gray-800">
                            {formatNumber(avg)} KG
                          </p>
                        </div>
                      </div>
                    </div>

                    {/* Tooltip Footer */}
                    <div className="flex items-center justify-between border-t border-gray-100 px-4 py-2.5">
                      <span className="text-[10px] text-gray-400">{periodLabel}</span>

                      <span className="text-[10px] font-semibold text-green-600">
                        ● LIVE DATA
                      </span>
                    </div>
                  </div>
                  {/* END MODERN TOOLTIP */}
                </div>
              );
            })}
          </div>
      {/* STAFF WISE ORDER COUNTER */}
      <div className="mt-6 overflow-visible rounded-2xl border border-indigo-100 bg-gradient-to-br from-indigo-50 via-white to-blue-50 shadow-sm">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3  px-5 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-indigo-100 text-indigo-700">
              <svg
                className="h-6 w-6"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M16 21v-2a4 4 0 00-4-4H8a4 4 0 00-4 4v2m16 0v-2a4 4 0 00-3-3.87M10 11a4 4 0 100-8 4 4 0 000 8zm10-4a4 4 0 01-3 3.87"
                />
              </svg>
            </div>

            <div>
              <h3 className="text-lg font-extrabold text-gray-800">
                Staff Order Counter
              </h3>

              <p className="text-xs text-gray-500">
                Staff-wise order creation performance
              </p>
            </div>

            <span className="rounded-full bg-green-100 px-2 py-1 text-[10px] font-bold text-green-700">
              LIVE
            </span>
          </div>

          <span className="rounded-lg border border-indigo-100 bg-white px-3 py-2 text-xs font-semibold text-indigo-700">
            {viewMode === "overall" ? periodLabel : `${reportName.toUpperCase()} · ${periodLabel}`}
          </span>
        </div>

        {/* SUMMARY */}

        <div className="mb-5 mx-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="rounded-xl border border-purple-100 bg-purple-50/70 p-4">
            <div className="flex items-center justify-between">
              <p className="text-xs font-medium text-gray-500">
                Total Staff Orders
              </p>
              <FiShoppingBag className="text-purple-600" size={19} />
            </div>

            <h3 className="mt-2 text-3xl font-bold text-purple-700">
              {formatNumber(allTotalOrders, 0)}
            </h3>
          </div>

          <div className="rounded-xl border border-green-100 bg-green-50/70 p-4">
            <div className="flex items-center justify-between">
              <p className="text-xs font-medium text-gray-500">
                Total Staff Weight
              </p>
              <FiTrendingUp className="text-green-600" size={19} />
            </div>

            <h3 className="mt-2 text-3xl font-bold text-green-700">
              {formatNumber(allTotalKg)} KG
            </h3>
          </div>

          <div className="rounded-xl border border-blue-100 bg-blue-50/70 p-4">
            <div className="flex items-center justify-between">
              <p className="text-xs font-medium text-gray-500">Active Staff</p>
              <FiUsers className="text-blue-600" size={19} />
            </div>

            <h3 className="mt-2 text-3xl font-bold text-blue-700">
              {formatNumber(staffRows.length, 0)}
            </h3>
          </div>
        </div>

        {/* Staff List */}
        <div className="px-4 pb-4">
          <div className="mb-3 flex items-center justify-between">
            <h4 className="text-sm font-bold text-gray-700">
              Individual Staff Performance
            </h4>

            <span className="text-xs text-gray-400">
              {staffRows.length} Staff
            </span>
          </div>

          {staffRows.length > 0 ? (
            <div className="grid grid-cols-1 gap-3 overflow-visible md:grid-cols-2">
              {staffRows.map((staff, index) => {
                const percentage = staffTotalOrders
                  ? (staff.orders / staffTotalOrders) * 100
                  : 0;

                const colors = [
                  "#2563eb",
                  "#16a34a",
                  "#7c3aed",
                  "#d97706",
                  "#0d9488",
                  "#ea580c",
                ];

                const color = colors[index % colors.length];

                return (
                  <div
                    key={staff.key}
                    className="group/staff relative min-w-0 rounded-xl border border-gray-100 bg-white p-4 shadow-sm transition hover:z-50 hover:-translate-y-0.5 hover:shadow-md"
                  >
                    {/* ORIGINAL STAFF CARD DESIGN */}

                    <div className="flex items-center justify-between gap-3">
                      <div className="flex min-w-0 items-center gap-3">
                        <div
                          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-sm font-bold text-white"
                          style={{ backgroundColor: color }}
                        >
                          {staff.name.charAt(0).toUpperCase()}
                        </div>

                        <div className="min-w-0">
                          <h5 className="truncate text-sm font-bold text-gray-800">
                            {staff.name}
                          </h5>

                          <p className="mt-0.5 text-xs text-gray-400">
                            Staff #{index + 1}
                          </p>
                        </div>
                      </div>

                      {/* HOVER TARGET */}

                      <div className="relative shrink-0">
                        <div className="cursor-pointer text-right">
                          <h4 className="text-xl font-extrabold text-gray-800">
                            {formatNumber(staff.orders, 0)}
                          </h4>

                          <p className="text-[10px] text-gray-400">Orders</p>
                        </div>
                      </div>
                    </div>

                    {/* PROGRESS */}

                    <div className="mt-4 h-2 overflow-hidden rounded-full bg-gray-100">
                      <div
                        className="h-full rounded-full transition-all duration-500"
                        style={{
                          width: `${Math.min(100, percentage)}%`,
                          backgroundColor: color,
                        }}
                      />
                    </div>

                    <div className="mt-2 flex items-center justify-between">
                      <span className="text-xs font-semibold text-gray-500">
                        {formatNumber(percentage)}%
                      </span>

                      <span className="text-xs font-bold text-gray-700">
                        {formatNumber(staff.kg)} KG
                      </span>
                    </div>

                    {showStaffTimes && staff.orders > 0 && (
                      <StaffOrderTime
                        key={`${staff.key}|${reportKey}`}
                        firstOrderAt={staff.firstOrderAt}
                        lastOrderAt={staff.lastOrderAt}
                        orderTimesReady={staff.orderTimesReady}
                        orderTimesError={staff.orderTimesError}
                      />
                    )}

                    {/* SOURCE-WISE TOOLTIP */}

                    <div className="pointer-events-none invisible absolute right-0 bottom-full mb-2 z-[99999999] w-[310px] max-w-[90vw] rounded-xl border border-indigo-100 bg-white p-3 opacity-0 shadow-2xl transition-all duration-200 group-hover/staff:visible group-hover/staff:opacity-100">
                      {/* TOOLTIP HEADER */}

                      <div className="mb-3 flex items-center justify-between border-b border-gray-100 pb-3">
                        <div>
                          <h4 className="text-sm font-bold text-gray-800">
                            {staff.name}
                          </h4>

                          <p className="mt-0.5 text-[10px] text-gray-400">
                            Source-wise Order Details
                          </p>
                        </div>

                        <span className="rounded-lg bg-indigo-50 px-2.5 py-1.5 text-xs font-bold text-indigo-600">
                          {formatNumber(staff.orders, 0)} Orders
                        </span>
                      </div>

                      {/* SOURCE DETAILS */}

                      <div className="space-y-2">
                        {SOURCES.map((source) => {
                          const data = staff.sources?.[source.key] || {};

                          const orders = Number(data.orders || 0);
                          const kg = Number(data.kg || 0);
                          const amount = Number(data.amount || 0);

                          if (!orders && !kg && !amount) return null;

                          return (
                            <div
                              key={source.key}
                              className="flex items-center justify-between gap-3 rounded-lg border border-gray-100 bg-gray-50 px-3 py-2 transition hover:bg-indigo-50/50"
                            >
                              <div className="flex min-w-0 items-center gap-2">
                                <span
                                  className="h-2.5 w-2.5 shrink-0 rounded-full"
                                  style={{
                                    backgroundColor: source.color,
                                  }}
                                />

                                <span className="truncate text-xs font-semibold text-gray-700">
                                  {source.label}
                                </span>
                              </div>

                              <div className="shrink-0 text-right">
                                <p className="text-xs font-bold text-gray-800">
                                  {formatNumber(orders, 0)} Orders
                                </p>

                                <p className="text-[10px] text-gray-500">
                                  {formatNumber(kg)} KG
                                </p>

                                <p className="text-[10px] text-gray-400">
                                  ৳ {formatNumber(amount)}
                                </p>
                              </div>
                            </div>
                          );
                        })}
                      </div>

                      {/* TOOLTIP FOOTER */}

                      <div className="mt-3 space-y-2 border-t border-gray-100 pt-3">
                        <div className="flex justify-between text-xs">
                          <span className="font-medium text-gray-500">
                            Total Orders
                          </span>

                          <span className="font-bold text-gray-800">
                            {formatNumber(staff.orders, 0)}
                          </span>
                        </div>

                        <div className="flex justify-between text-xs">
                          <span className="font-medium text-gray-500">
                            Total Weight
                          </span>

                          <span className="font-bold text-emerald-600">
                            {formatNumber(staff.kg)} KG
                          </span>
                        </div>

                        <div className="flex justify-between rounded-lg bg-indigo-50 px-3 py-2 text-xs">
                          <span className="font-semibold text-indigo-700">
                            Total Sales
                          </span>

                          <span className="font-bold text-indigo-700">
                            ৳ {formatNumber(staff.amount)}
                          </span>
                        </div>
                      </div>

                      <p className="mt-2 text-center text-[10px] text-gray-400">
                        Live Staff Source Performance
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="rounded-xl border border-dashed border-indigo-200 bg-white/70 p-8 text-center">
              <p className="text-sm font-semibold text-gray-600">
                No staff order data available
              </p>

              <p className="mt-1 text-xs text-gray-400">
                New orders will automatically update staff performance.
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Footer */}
      <div className="mt-5 flex flex-wrap justify-between gap-2 border-t pt-3 text-xs text-gray-400">
        <span>Firestore: orderSummary</span>

        <span>
          {viewMode === "overall"
            ? "Overall Lifetime Summary"
            : `${reportName} Report: ${periodLabel}`}
        </span>
      </div>
          </>
        )}
      </div>
    </section>
  );
}
