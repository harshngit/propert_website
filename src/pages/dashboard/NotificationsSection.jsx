import React, { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { portal } from "../../api/portal";
import { apiRequest } from "../../api/client";
import { useAuth } from "../../context/AuthContext";
import { EmptyState, LoadState, SectionHeader, formatDate, linkButton, secondaryButton, useLoad } from "./ui";
import { disablePush, enablePush, pushState, sendTestPush } from "../../lib/pwa";

// Notification Centre (Screen 12): match alerts, saved-search alerts,
// enquiry / visit updates and rental updates.

const LINKS = {
  property: (id) => `/properties/${id}`,
  lease: (id) => `/dashboard/rentals?lease=${id}`,
  lead: () => "/dashboard/enquiries",
  deal: () => "/dashboard/enquiries",
};

// Browser push for the PWA: the same alerts, delivered even when the site
// is closed. Hidden where the browser has no push support or the server has
// no push keys yet.
function PushToggle() {
  const { accessToken } = useAuth();
  const [state, setState] = useState(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const refresh = () => pushState(accessToken).then(setState).catch(() => setState(null));
  useEffect(() => {
    refresh();
  }, [accessToken]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!state?.supported || !state.configured) return null;
  const run = async (fn, done) => {
    setBusy(true);
    setNote("");
    try {
      await fn();
      setNote(done);
    } catch (err) {
      setNote(err.message);
    } finally {
      setBusy(false);
      refresh();
    }
  };
  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-[14px] border border-[#E5E7EB] bg-[#F9FAFB] px-4 py-3">
      <div>
        <p className="text-[14px] font-bold text-[#111827]">Push notifications on this device</p>
        <p className="text-[12px] text-[#6B7280]">
          {state.permission === "denied"
            ? "Blocked in your browser settings for this site."
            : state.subscribed
              ? "On - match alerts and updates reach you even when the site is closed."
              : "Get Hot matches and updates from your representative straight away."}
          {note ? ` ${note}` : ""}
        </p>
      </div>
      <div className="flex gap-2">
        {state.subscribed ? (
          <>
            <button type="button" disabled={busy} className={secondaryButton} onClick={() => run(() => sendTestPush(accessToken), "Test sent.")}>Send a test</button>
            <button type="button" disabled={busy} className={secondaryButton} onClick={() => run(() => disablePush(accessToken), "Turned off.")}>Turn off</button>
          </>
        ) : (
          <button type="button" disabled={busy || state.permission === "denied"} className={secondaryButton} onClick={() => run(() => enablePush(accessToken), "Turned on.")}>Turn on</button>
        )}
      </div>
    </div>
  );
}

// Custom-styled "how often" dropdown (div-based, not a native <select>) so it
// matches the site's look instead of the browser's own menu styling.
function FrequencyDropdown({ id, value, options, disabled, onChange }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const onDocClick = (e) => {
      if (rootRef.current && !rootRef.current.contains(e.target)) setOpen(false);
    };
    const onKey = (e) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDocClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDocClick);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const current = options.find((o) => o.key === value) || options[0];

  return (
    <div ref={rootRef} id={id} className="relative inline-block w-[128px] text-left">
      <div
        role="button"
        tabIndex={disabled ? -1 : 0}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-disabled={disabled}
        onClick={() => !disabled && setOpen((v) => !v)}
        onKeyDown={(e) => {
          if (disabled) return;
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            setOpen((v) => !v);
          }
        }}
        className={`flex h-[32px] items-center justify-between gap-2 rounded-[8px] border px-2.5 text-[12px] transition-colors ${
          disabled
            ? "cursor-not-allowed border-[#E5E7EB] bg-[#F9FAFB] text-[#9CA3AF]"
            : "cursor-pointer border-[#E5E7EB] bg-white text-[#111827] hover:border-[#D1D5DB]"
        } ${open ? "border-[#E51C23] ring-1 ring-[#E51C23]/20" : ""}`}
      >
        <span className="truncate">{current?.label}</span>
        <svg width="10" height="6" viewBox="0 0 10 6" fill="none" className={`shrink-0 transition-transform duration-150 ${open ? "rotate-180" : ""}`}>
          <path d="M1 1l4 4 4-4" stroke={disabled ? "#D1D5DB" : "#6B7280"} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </div>
      {open && !disabled && (
        <div role="listbox" className="absolute left-0 top-[38px] z-20 w-full overflow-hidden rounded-[10px] border border-[#E5E7EB] bg-white py-1 shadow-[0_8px_24px_-8px_rgba(17,24,39,0.25)]">
          {options.map((o) => (
            <div
              key={o.key}
              role="option"
              aria-selected={o.key === value}
              onClick={() => {
                onChange(o.key);
                setOpen(false);
              }}
              className={`cursor-pointer px-3 py-2 text-[12px] transition-colors ${
                o.key === value ? "bg-[#FEF2F2] font-semibold text-[#E51C23]" : "text-[#374151] hover:bg-[#F9FAFB]"
              }`}
            >
              {o.label}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// Which topics are pushed and the quiet hours (saved to the account). The
// list below always keeps every notification - this only controls push.
function PushPreferences() {
  const { accessToken } = useAuth();
  const [prefs, setPrefs] = useState(null);
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  useEffect(() => {
    apiRequest("/notifications/preferences", { token: accessToken }).then((r) => setPrefs(r.data)).catch(() => setPrefs(null));
  }, [accessToken]);
  if (!prefs) return null;
  const save = async (patch) => {
    const next = { ...prefs, ...patch };
    setPrefs(next);
    setNote("");
    try {
      const r = await apiRequest("/notifications/preferences", { method: "PUT", token: accessToken, body: { pushEnabled: next.pushEnabled, pushMuted: next.pushMuted, quietStart: next.quietStart || null, quietEnd: next.quietEnd || null, timezone: next.timezone } });
      setPrefs(r.data);
      setNote("Saved.");
    } catch (err) {
      setNote(err.message);
    }
  };
  // Per type: mute, how often, and on which channels (Module 43).
  const saveCategory = async (key, patch) => {
    setNote("");
    try {
      const r = await apiRequest("/notifications/preferences", { method: "PUT", token: accessToken, body: { categories: { [key]: patch } } });
      setPrefs(r.data);
      setNote("Saved.");
    } catch (err) {
      setNote(err.message);
    }
  };
  const toggle = (key) => save({ pushMuted: prefs.pushMuted.includes(key) ? prefs.pushMuted.filter((k) => k !== key) : [...prefs.pushMuted, key] });
  return (
    <div className="mb-4 rounded-[14px] border border-[#E5E7EB] bg-white px-4 py-3">
      <button type="button" onClick={() => setOpen((v) => !v)} className="flex w-full items-center justify-between text-left text-[14px] font-bold text-[#111827]" aria-expanded={open}>
        Notification settings
        <span className="text-[12px] font-semibold text-[#E51C23]">{open ? "Hide" : "Types, channels and quiet hours"}</span>
      </button>
      {open && (
        <div className="mt-3 flex flex-col gap-2">
          <div className="overflow-x-auto">
            <table className="w-full text-[13px] text-[#374151]">
              <thead className="text-left text-[11px] font-semibold uppercase tracking-wide text-[#9CA3AF]">
                <tr>
                  <th className="py-1.5 pr-3">Type</th>
                  <th className="py-1.5 pr-3">Receive</th>
                  <th className="py-1.5 pr-3">How often</th>
                  {(prefs.channels || []).map((ch) => <th key={ch.key} className="py-1.5 pr-3">{ch.label}</th>)}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F3F4F6]">
                {(prefs.categories || []).map((c) => (
                  <tr key={c.key} className={c.muted ? "opacity-50" : ""}>
                    <td className="py-2 pr-3 font-semibold text-[#111827]">{c.label}</td>
                    <td className="py-2 pr-3"><input id={`nc-${c.key}`} type="checkbox" checked={!c.muted} onChange={(e) => saveCategory(c.key, { muted: !e.target.checked })} className="h-4 w-4 accent-[#E51C23]" /></td>
                    <td className="py-2 pr-3">
                      <FrequencyDropdown
                        id={`nf-${c.key}`}
                        value={c.frequency}
                        disabled={c.muted}
                        options={prefs.frequencies || []}
                        onChange={(key) => saveCategory(c.key, { frequency: key })}
                      />
                    </td>
                    {(prefs.channels || []).map((ch) => (
                      <td key={ch.key} className="py-2 pr-3"><input id={`nch-${c.key}-${ch.key}`} type="checkbox" disabled={c.muted} checked={!!c.channels[ch.key]} onChange={(e) => saveCategory(c.key, { channels: { [ch.key]: e.target.checked } })} className="h-4 w-4 accent-[#E51C23]" /></td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-[11px] text-[#9CA3AF]">{prefs.alwaysInstant}</p>
          <p className="mt-2 border-t border-[#F3F4F6] pt-3 text-[12px] font-semibold text-[#6B7280]">Push topics on this account</p>
          {prefs.topics.map((t) => (
            <label key={t.key} className="flex items-center justify-between gap-3 text-[13px] text-[#374151]">
              {t.label}
              <input id={`np-${t.key}`} type="checkbox" checked={!prefs.pushMuted.includes(t.key)} onChange={() => toggle(t.key)} className="h-4 w-4 accent-[#E51C23]" />
            </label>
          ))}
          <div className="mt-2 flex flex-wrap items-end gap-3 border-t border-[#F3F4F6] pt-3">
            <label className="text-[12px] font-semibold text-[#6B7280]">Quiet from
              <input id="np-quiet-start" type="time" value={prefs.quietStart || ""} onChange={(e) => setPrefs({ ...prefs, quietStart: e.target.value })} className="mt-1 block h-[38px] rounded-[10px] border border-[#E5E7EB] px-2 text-[14px] text-[#111827]" />
            </label>
            <label className="text-[12px] font-semibold text-[#6B7280]">Until
              <input id="np-quiet-end" type="time" value={prefs.quietEnd || ""} onChange={(e) => setPrefs({ ...prefs, quietEnd: e.target.value })} className="mt-1 block h-[38px] rounded-[10px] border border-[#E5E7EB] px-2 text-[14px] text-[#111827]" />
            </label>
            <button type="button" className={secondaryButton} disabled={!!prefs.quietStart !== !!prefs.quietEnd} onClick={() => save({})}>Save quiet hours</button>
            {(prefs.quietStart || prefs.quietEnd) && <button type="button" className={linkButton} onClick={() => save({ quietStart: null, quietEnd: null })}>Clear</button>}
          </div>
          <p className="text-[11px] text-[#9CA3AF]">During quiet hours ({prefs.timezone}) only critical alerts are sent; the rest goes out together afterwards and always stays in this list. {note}</p>
        </div>
      )}
    </div>
  );
}

function NotificationsSection() {
  const { accessToken } = useAuth();
  const [page, setPage] = useState(1);
  // Notification Centre filters: type group, unread only, date range.
  const [filter, setFilter] = useState({ category: "", unread: false, from: "", to: "" });
  const query = new URLSearchParams({ page, limit: 20, ...(filter.category ? { category: filter.category } : {}), ...(filter.unread ? { isRead: "false" } : {}), ...(filter.from ? { from: filter.from } : {}), ...(filter.to ? { to: filter.to } : {}) }).toString();
  const { data, loading, error, reload } = useLoad((token) => apiRequest(`/notifications?${query}`, { token }).then((r) => r.data), [query]);
  const summary = useLoad((token) => apiRequest("/notifications/summary", { token }).then((r) => r.data), []);
  const alerts = useLoad((token) => apiRequest("/notifications/alerts", { token }).then((r) => r.data), []);
  const pick = (patch) => { setPage(1); setFilter((f) => ({ ...f, ...patch })); };
  const chip = (active) => `rounded-full border px-3 py-1.5 text-[12px] font-bold ${active ? "border-[#E51C23] bg-[#E51C23] text-white" : "border-[#E5E7EB] bg-white text-[#374151]"}`;

  const markAll = async () => {
    await portal.markAllNotificationsRead(accessToken).catch(() => {});
    reload();
    summary.reload();
  };
  const open = (n) => {
    if (!n.is_read) portal.markNotificationRead(accessToken, n.id).then(() => summary.reload()).catch(() => {});
  };

  const items = data?.items || [];
  const totalPages = data?.pagination?.totalPages || 1;

  return (
    <div>
      <SectionHeader
        title="Notifications"
        subtitle="Match alerts, updates from your representative, and rent and maintenance updates."
        action={
          (summary.data?.unread > 0 || items.some((n) => !n.is_read)) && (
            <button type="button" onClick={markAll} className={secondaryButton}>
              Mark all as read
            </button>
          )
        }
      />
      {alerts.data?.total > 0 && (
        <div className="mb-4 space-y-2">
          {alerts.data.items.slice(0, 5).map((n) => (
            <div key={n.id} className="rounded-[14px] border border-[#FECACA] bg-[#FEF2F2] px-4 py-3">
              <p className="text-[14px] font-bold text-[#991B1B]" data-no-translate>{n.title}</p>
              {n.message && <p className="text-[13px] text-[#B91C1C]" data-no-translate>{n.message}</p>}
              <p className="mt-0.5 text-[11px] font-bold uppercase tracking-wide text-[#DC2626]">{n.related_entity_type === "mandate" ? "Stays here until the mandate is renewed or ends" : "Stays here until the invoice is paid"}</p>
            </div>
          ))}
        </div>
      )}
      <PushToggle />
      <PushPreferences />
      <div className="mb-4 space-y-3">
        <div className="flex flex-wrap gap-2">
          <button type="button" className={chip(!filter.category && !filter.unread)} onClick={() => pick({ category: "", unread: false })}>All</button>
          <button type="button" className={chip(filter.unread)} onClick={() => pick({ unread: !filter.unread })}>Unread{summary.data?.unread ? ` (${summary.data.unread})` : ""}</button>
          {(summary.data?.categories || []).map((c) => (
            <button type="button" key={c.key} className={chip(filter.category === c.key)} onClick={() => pick({ category: filter.category === c.key ? "" : c.key })}>{c.label}{c.unread ? ` (${c.unread})` : ""}</button>
          ))}
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <label className="text-[12px] font-semibold text-[#6B7280]">From
            <input id="nf-from" type="date" value={filter.from} onChange={(e) => pick({ from: e.target.value })} className="mt-1 block h-[38px] rounded-[10px] border border-[#E5E7EB] px-2 text-[14px] text-[#111827]" />
          </label>
          <label className="text-[12px] font-semibold text-[#6B7280]">To
            <input id="nf-to" type="date" value={filter.to} onChange={(e) => pick({ to: e.target.value })} className="mt-1 block h-[38px] rounded-[10px] border border-[#E5E7EB] px-2 text-[14px] text-[#111827]" />
          </label>
          {(filter.from || filter.to) && <button type="button" className={linkButton} onClick={() => pick({ from: "", to: "" })}>Clear dates</button>}
        </div>
      </div>
      <LoadState loading={loading} error={error} onRetry={reload} />
      {data && !items.length && <EmptyState title="No notifications yet" body={filter.category || filter.unread || filter.from || filter.to ? "Nothing matches these filters." : "Post a property or requirement to start receiving matches and updates."} />}
      {items.length > 0 && (
        <ul className="divide-y divide-[#F3F4F6] overflow-hidden rounded-[16px] border border-[#E5E7EB] bg-white">
          {items.map((n) => {
            const to = n.related_entity_type && LINKS[n.related_entity_type]?.(n.related_entity_id);
            const content = (
              <div className={`flex items-start gap-3 px-4 py-3 ${n.is_read ? "" : "bg-[#FEF2F2]/60"}`}>
                <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${n.is_read ? "bg-transparent" : "bg-[#E51C23]"}`} />
                <div className="min-w-0 flex-1">
                  <p className={`text-[14px] ${n.is_read ? "text-[#374151]" : "font-bold text-[#111827]"}`}>{n.title}</p>
                  {n.message && <p className="text-[13px] text-[#6B7280]">{n.message}</p>}
                  <p className="mt-0.5 text-[12px] text-[#9CA3AF]" title={new Date(n.created_at).toLocaleString("en-IN")}>{formatDate(n.created_at, true)}</p>
                </div>
              </div>
            );
            return (
              <li key={n.id}>
                {to ? (
                  <Link to={to} onClick={() => open(n)} className="block hover:bg-slate-50">
                    {content}
                  </Link>
                ) : (
                  <button type="button" onClick={() => open(n)} className="block w-full text-left hover:bg-slate-50">
                    {content}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {totalPages > 1 && (
        <div className="mt-4 flex items-center justify-center gap-4 text-[14px]">
          <button type="button" disabled={page <= 1} onClick={() => setPage((p) => p - 1)} className={linkButton}>
            ← Newer
          </button>
          <span className="text-[#6B7280]">
            Page {page} of {totalPages}
          </span>
          <button type="button" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)} className={linkButton}>
            Older →
          </button>
        </div>
      )}
    </div>
  );
}

export default NotificationsSection;
