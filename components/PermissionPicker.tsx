"use client";

import { useState } from "react";
import {
  PERMISSIONS,
  ROLE_LABELS,
  ROLE_PRESETS,
  SENSITIVE,
  type Permission,
  type Role,
} from "@/lib/permissions";

type StaffRole = Exclude<Role, "owner">;
const STAFF_ROLES = Object.keys(ROLE_PRESETS) as StaffRole[];
const GROUPS = Array.from(new Set(PERMISSIONS.map((p) => p.group)));

/**
 * Lavozim tanlanganda tayyor ruxsatlar TAKLIF qilinadi; egasi "Qo'llash" bosgandagina belgilanadi.
 * Boshida hech qanday ruxsat yo'q.
 */
export function PermissionPicker({
  initialRole,
  initialPermissions = [],
}: {
  initialRole?: StaffRole;
  initialPermissions?: string[];
}) {
  const [role, setRole] = useState<StaffRole | "">(initialRole ?? "");
  const [selected, setSelected] = useState<Set<string>>(new Set(initialPermissions));
  const suggestion = role ? ROLE_PRESETS[role] : [];
  const differs =
    role !== "" &&
    (suggestion.length !== selected.size || suggestion.some((p) => !selected.has(p)));

  const toggle = (p: Permission) =>
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(p)) n.delete(p);
      else n.add(p);
      return n;
    });

  return (
    <div className="space-y-4">
      <div>
        <label className="label" htmlFor="role">Lavozim</label>
        <select
          id="role"
          name="role"
          required
          className="input"
          value={role}
          onChange={(e) => setRole(e.target.value as StaffRole)}
        >
          <option value="" disabled>Tanlang</option>
          {STAFF_ROLES.map((r) => (
            <option key={r} value={r}>{ROLE_LABELS[r]}</option>
          ))}
        </select>
      </div>

      {differs && (
        <div className="flex items-center justify-between gap-3 rounded-lg border border-brand-100 bg-brand-50 px-3 py-2 text-sm">
          <span>
            Taklif: <b>{ROLE_LABELS[role as StaffRole]}</b> — {suggestion.length} ta ruxsat
          </span>
          <button type="button" className="btn py-1" onClick={() => setSelected(new Set(suggestion))}>
            Qo&apos;llash
          </button>
        </div>
      )}

      <fieldset className="space-y-3">
        <legend className="label">Ruxsatlar ({selected.size})</legend>
        {selected.size === 0 && (
          <p className="text-xs text-slate-500">
            Ruxsatsiz xodim tizimga kiradi, lekin hech qanday bo&apos;limni ko&apos;rmaydi.
          </p>
        )}
        {GROUPS.map((g) => (
          <div key={g}>
            <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">{g}</div>
            <div className="grid gap-1 sm:grid-cols-2">
              {PERMISSIONS.filter((p) => p.group === g).map((p) => (
                <label key={p.key} className="flex items-start gap-2 rounded-md px-2 py-1 text-sm hover:bg-slate-50">
                  <input
                    type="checkbox"
                    name="permissions"
                    value={p.key}
                    checked={selected.has(p.key)}
                    onChange={() => toggle(p.key)}
                    className="mt-0.5"
                  />
                  <span>
                    {p.label}
                    {SENSITIVE.includes(p.key) && (
                      <span className="ml-1 rounded bg-amber-100 px-1 text-[10px] text-amber-800">maxfiy</span>
                    )}
                  </span>
                </label>
              ))}
            </div>
          </div>
        ))}
      </fieldset>
    </div>
  );
}
