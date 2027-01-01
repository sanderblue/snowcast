"use client";

import { toC, type Place } from "@snow/shared";
import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { api, FEATURED } from "@/lib/api";
import { deg, type Unit } from "@/lib/format";
import { ALERT_LINES, type AlertLine } from "@/lib/widget";

/** The geocoder's matches for one or two letters are exact names only ("De", Burkina Faso): wait for three. */
const MIN = 3;

/** "Vermont, US" → 🇺🇸, from the country code at the end of the region. */
function flag(region: string): string {
  const cc = region.split(", ").pop() ?? "";
  return /^[A-Z]{2}$/.test(cc) ? String.fromCodePoint(...[...cc].map((c) => 0x1f1a5 + c.charCodeAt(0))) : "📍";
}

/** The typed letters, picked out in the town's name; "burlington, vt" and "burlington vt" mark "Burlington". */
function mark(name: string, typed: string): ReactNode {
  const n = name.toLowerCase();
  const t = [typed, typed.split(",")[0], typed.slice(0, typed.lastIndexOf(" "))].map((x) => x.trim().toLowerCase()).find((x) => x && n.includes(x));
  if (!t) return name;
  const i = n.indexOf(t);
  return <>{name.slice(0, i)}<mark>{name.slice(i, i + t.length)}</mark>{name.slice(i + t.length)}</>;
}

type Props = {
  onPick: (p: Place) => void;
  onLocate: () => void;
  /** How "Use my location" is going: "Finding you…", or why it failed. */
  msg: string;
  /** Set for the panel that floats under the header; without it the picker sits in the page (the first screen). */
  onClose?: () => void;
  unit?: Unit;
  onUnit?: (u: Unit) => void;
  /** Cold-enough alerts, in the iPhone app only: the chosen wet bulb, what to say about it, and, while the app shows another place, a way to move them there. */
  alert?: { line: AlertLine; msg: string; onLine: (l: AlertLine) => void; move?: { to: string; go: () => void } };
};

/**
 * Town search that suggests as you type. In the header it floats over the page, so nothing moves; on the first
 * screen it sits inline and its suggestions drop over the content below.
 */
export default function PlacePicker({ onPick, onLocate, msg, onClose, unit, onUnit, alert }: Props) {
  const floating = !!onClose;
  const id = useId();
  const [q, setQ] = useState("");
  const [found, setFound] = useState<{ term: string; places: Place[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [active, setActive] = useState(0);
  const [focused, setFocused] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const panel = useRef<HTMLDivElement>(null);

  // Only the latest search may answer: each keystroke cancels the pending wait and request.
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const req = useRef<AbortController | null>(null);
  function type(v: string) {
    setQ(v);
    clearTimeout(timer.current);
    req.current?.abort();
    const term = v.trim();
    setError("");
    if (term.length < MIN) return setBusy(false);
    setBusy(true);
    timer.current = setTimeout(() => {
      const ac = (req.current = new AbortController());
      api.search(term, ac.signal).then(
        (places) => {
          if (ac.signal.aborted) return;
          setFound({ term, places });
          setActive(places.length ? (floating ? 1 : 0) : 0);
          setBusy(false);
        },
        (e: Error) => {
          if (ac.signal.aborted) return;
          setError(e.message);
          setBusy(false);
        },
      );
    }, 200);
  }
  useEffect(() => () => {
    clearTimeout(timer.current);
    req.current?.abort();
  }, []);

  // A mouse or trackpad gets the cursor straight away. On a phone that waits for a tap where the panel also holds units
  // and alerts, as the keyboard would hide them. The map's panel only searches.
  const searchOnly = !onUnit;
  useEffect(() => {
    if (floating && (searchOnly || matchMedia("(pointer: fine)").matches)) input.current?.focus();
  }, [floating, searchOnly]);

  // On a phone the keyboard shrinks the visible area: keep the floating panel above it.
  useEffect(() => {
    const vv = window.visualViewport;
    const el = panel.current;
    if (!floating || !vv || !el) return;
    const fit = () => el.style.setProperty("--room", `${Math.max(240, vv.height - el.getBoundingClientRect().top - 12)}px`);
    fit();
    vv.addEventListener("resize", fit);
    return () => vv.removeEventListener("resize", fit);
  }, [floating]);

  const term = q.trim();
  const searching = term.length >= MIN;
  // While the next results load, the last ones stay on screen instead of flickering away.
  const places = searching ? (found?.places ?? []) : FEATURED;
  const none = searching && !busy && !error && found?.term === term && !places.length;
  // The floating panel lists "Use my location" first; on the first screen it is a button of its own.
  const options: (Place | "here")[] = floating ? ["here", ...places] : places;
  const open = floating || (focused && (searching || !!places.length));
  const pick = (o: Place | "here") => (o === "here" ? onLocate() : onPick(o));

  function keys(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const n = options.length;
      if (n) setActive((a) => (a + (e.key === "ArrowDown" ? 1 : n - 1)) % n);
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (options[active]) pick(options[active]);
    } else if (e.key === "Escape") {
      e.preventDefault();
      if (q) type("");
      else if (onClose) onClose();
      else input.current?.blur();
    }
  }

  const listId = `${id}-list`;
  const status = error || msg;
  return (
    <div ref={panel} className={floating ? "pp pp-float" : "pp"} role={floating ? "dialog" : undefined} aria-label={floating ? "Choose a place" : undefined}>
      {!floating && (
        <button className="solid pp-here" onClick={onLocate}>
          <Arrow /> Use my location
        </button>
      )}
      <div className="pp-field">
        <svg className="pp-glass" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
          <circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" />
        </svg>
        <input
          ref={input}
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={open && options[active] ? `${id}-${active}` : undefined}
          aria-label="Search for a town"
          placeholder="Search for a town"
          value={q}
          maxLength={80}
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="words"
          spellCheck={false}
          enterKeyHint="search"
          onChange={(e) => type(e.target.value)}
          onKeyDown={keys}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
        />
        {busy ? (
          <span className="pp-spin" aria-hidden="true" />
        ) : q ? (
          <button className="pp-clear" aria-label="Clear search" onMouseDown={(e) => e.preventDefault()} onClick={() => { type(""); input.current?.focus(); }}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden="true"><path d="M7 7l10 10M17 7L7 17" /></svg>
          </button>
        ) : null}
        {onClose && <button className="pp-cancel" onClick={onClose}>Cancel</button>}
      </div>

      <p className="pp-status" role="status">{status}</p>

      <div className={floating ? "pp-body" : "pp-drop"} hidden={!open}>
        <ul id={listId} role="listbox" aria-label={searching ? "Towns" : "Popular places"} className="pp-list">
          {options.map((o, i) => [
            // The heading goes above the first town, after "Use my location".
            o !== "here" && (i === 0 || options[i - 1] === "here") && (
              <li key="label" role="presentation" className="pp-label">{searching ? "Towns" : "Popular"}</li>
            ),
            <li
              key={o === "here" ? "here" : `${o.lat},${o.lon}`}
              id={`${id}-${i}`}
              role="option"
              aria-selected={i === active}
              onMouseMove={() => setActive(i)}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => pick(o)}
            >
              {o === "here" ? (
                <>
                  <span className="pp-icon here"><Arrow /></span>
                  <span className="pp-text"><b>Use my location</b><small>Rounded to about 1 km</small></span>
                </>
              ) : (
                <>
                  <span className="pp-icon" aria-hidden="true">{flag(o.region)}</span>
                  <span className="pp-text"><b>{searching ? mark(o.name, term) : o.name}</b><small>{o.region}</small></span>
                </>
              )}
            </li>,
          ])}
        </ul>
        {none && <p className="pp-none">No town called “{term}”. Try the full name.</p>}
      </div>

      {alert && unit && (
        <div className="pp-foot pp-alert">
          <span>Alert me at</span>
          <div className="seg" role="group" aria-label="Alert me when the wet bulb reaches">
            {ALERT_LINES.map((l) => (
              <button key={l} aria-pressed={alert.line === l} onClick={() => alert.onLine(l)}>{l ? deg(toC(l), unit) : "Off"}</button>
            ))}
          </div>
          <small role="status">{alert.msg}</small>
          {alert.move && <button className="link" onClick={alert.move.go}>Move alerts to {alert.move.to}</button>}
        </div>
      )}
      {onUnit && (
        <div className="pp-foot">
          <span>Units</span>
          <div className="seg" role="group" aria-label="Units">
            {(["F", "C"] as const).map((u) => (
              <button key={u} aria-pressed={unit === u} onClick={() => onUnit(u)}>°{u}</button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function Arrow() {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M21 3L3 10.5l7.5 3 3 7.5z" /></svg>
  );
}
