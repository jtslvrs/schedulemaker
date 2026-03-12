import { useState, useCallback, useMemo } from "react";

const DAYS = ["Friday", "Saturday", "Sunday", "Monday", "Tuesday", "Wednesday", "Thursday"];
const DAY_ABBR = ["Fri", "Sat", "Sun", "Mon", "Tue", "Wed", "Thu"];
const OPEN_DAYS = ["Friday", "Saturday", "Monday", "Tuesday", "Wednesday", "Thursday"];
const HIGH_TRAFFIC_DAYS = ["Monday", "Friday", "Saturday"];
const MIN_CLOSERS = 2;

function getMinOpeners(day) {
  return HIGH_TRAFFIC_DAYS.includes(day) ? 3 : 2;
}

function generateSchedule(employees, weekendPersonName, manualOverrides = {}) {
  const fullTime = employees.filter((e) => e.type === "full");
  const availability = {};
  employees.forEach((e) => { availability[e.name] = new Set(OPEN_DAYS); });
  if (weekendPersonName) availability[weekendPersonName].delete("Saturday");

  const mustWorkSaturday = {};
  employees.forEach((e) => {
    mustWorkSaturday[e.name] = e.type === "full" && e.name !== weekendPersonName;
  });

  const targetDays = {};
  employees.forEach((e) => {
    targetDays[e.name] = e.type === "full" ? 5 : (e.daysPerWeek || 3);
  });

  Object.entries(manualOverrides).forEach(([key, value]) => {
    const [name, day] = key.split("|");
    if (value === "Off") availability[name].delete(day);
  });

  const maxAttempts = 80;
  let bestSchedule = null;
  let bestScore = -Infinity;

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const ts = {};
    OPEN_DAYS.forEach((d) => { ts[d] = { Open: [], Close: [] }; });
    const ta = {};
    employees.forEach((e) => { ta[e.name] = { days: new Set(), oc: 0, cc: 0 }; });

    Object.entries(manualOverrides).forEach(([key, value]) => {
      const [name, day] = key.split("|");
      if (value === "Open" || value === "Close") {
        ts[day][value].push(name);
        ta[name].days.add(day);
        if (value === "Open") ta[name].oc++; else ta[name].cc++;
      }
    });

    const satFirst = ["Saturday", ...OPEN_DAYS.filter((d) => d !== "Saturday").sort(() => Math.random() - 0.5)];
    for (const day of satFirst) {
      const nO = Math.max(0, getMinOpeners(day) - ts[day].Open.length);
      const nC = Math.max(0, MIN_CLOSERS - ts[day].Close.length);
      const getAvail = () => employees.filter((e) =>
        availability[e.name].has(day) && !ta[e.name].days.has(day) && ta[e.name].days.size < targetDays[e.name]
      ).map((e) => e.name);

      const prioritize = (list) => {
        if (day === "Saturday") {
          const must = list.filter((n) => mustWorkSaturday[n] && !ta[n].days.has("Saturday"));
          const rest = list.filter((n) => !must.includes(n));
          return [...must, ...rest];
        }
        return list;
      };

      // Shift restrictions: check if employee can open/close on this day
      const canOpen = (name) => {
        const emp = employees.find((e) => e.name === name);
        if (emp && emp.restrictions) {
          const r = emp.restrictions[day];
          if (r === "open_only") return true;
          if (r === "close_only") return false;
        }
        return true;
      };
      const canClose = (name) => {
        const emp = employees.find((e) => e.name === name);
        if (emp && emp.restrictions) {
          const r = emp.restrictions[day];
          if (r === "close_only") return true;
          if (r === "open_only") return false;
        }
        return true;
      };

      let openCands = prioritize(getAvail().filter(canOpen)).sort((a, b) => {
        if (day === "Saturday" && mustWorkSaturday[a] !== mustWorkSaturday[b]) return mustWorkSaturday[a] ? -1 : 1;
        const d = ta[a].oc - ta[b].oc;
        return d !== 0 ? d : (ta[a].days.size - ta[b].days.size || Math.random() - 0.5);
      });
      for (let i = 0; i < nO && openCands.length > 0; i++) {
        const pool = openCands.slice(0, Math.min(3, openCands.length));
        const pick = pool[Math.floor(Math.random() * pool.length)];
        ts[day].Open.push(pick); ta[pick].days.add(day); ta[pick].oc++;
        openCands = openCands.filter((c) => c !== pick);
      }
      let closeCands = prioritize(getAvail().filter(canClose)).sort((a, b) => {
        if (day === "Saturday" && mustWorkSaturday[a] !== mustWorkSaturday[b]) return mustWorkSaturday[a] ? -1 : 1;
        const d = ta[a].cc - ta[b].cc;
        return d !== 0 ? d : (ta[a].days.size - ta[b].days.size || Math.random() - 0.5);
      });
      for (let i = 0; i < nC && closeCands.length > 0; i++) {
        const pool = closeCands.slice(0, Math.min(3, closeCands.length));
        const pick = pool[Math.floor(Math.random() * pool.length)];
        ts[day].Close.push(pick); ta[pick].days.add(day); ta[pick].cc++;
        closeCands = closeCands.filter((c) => c !== pick);
      }
    }

    // Backfill full-timers to exactly 5 days
    for (const emp of employees) {
      if (emp.type !== "full") continue;
      if (mustWorkSaturday[emp.name] && !ta[emp.name].days.has("Saturday") && availability[emp.name].has("Saturday")) {
        if (ts["Saturday"].Close.length < 2) { ts["Saturday"].Close.push(emp.name); ta[emp.name].cc++; }
        else { ts["Saturday"].Open.push(emp.name); ta[emp.name].oc++; }
        ta[emp.name].days.add("Saturday");
      }
      while (ta[emp.name].days.size < targetDays[emp.name]) {
        const openDays = OPEN_DAYS.filter((d) => availability[emp.name].has(d) && !ta[emp.name].days.has(d));
        if (openDays.length === 0) break;
        openDays.sort((a, b) => (ts[a].Open.length + ts[a].Close.length) - (ts[b].Open.length + ts[b].Close.length));
        const day = openDays[0];
        if (ts[day].Close.length < 2) { ts[day].Close.push(emp.name); ta[emp.name].cc++; }
        else { ts[day].Open.push(emp.name); ta[emp.name].oc++; }
        ta[emp.name].days.add(day);
      }
    }

    // Rebalance: max 2 closers per day
    for (const day of OPEN_DAYS) {
      while (ts[day].Close.length > 2) {
        const moved = ts[day].Close.pop();
        ts[day].Open.push(moved);
        ta[moved].cc--; ta[moved].oc++;
      }
    }

    let score = 0;
    employees.forEach((e) => {
      if (mustWorkSaturday[e.name] && !ta[e.name].days.has("Saturday")) score -= 2000;
    });
    for (const day of OPEN_DAYS) {
      const oL = ts[day].Open.length, cL = ts[day].Close.length;
      if (oL < getMinOpeners(day)) score -= (getMinOpeners(day) - oL) * 200;
      if (cL < MIN_CLOSERS) score -= (MIN_CLOSERS - cL) * 200;
      if (cL > 2) score -= (cL - 2) * 500;
    }
    employees.forEach((e) => {
      const diff = Math.abs(ta[e.name].days.size - targetDays[e.name]);
      if (e.type === "full" && ta[e.name].days.size < targetDays[e.name]) score -= diff * 1000;
      else score -= diff * 50;
    });
    const ft = employees.filter((e) => e.type === "full");
    const os = ft.map((e) => ta[e.name].oc), cs = ft.map((e) => ta[e.name].cc);
    score -= (vr(os) + vr(cs)) * 15;
    ft.forEach((e) => { if (ta[e.name].oc > 0 && ta[e.name].cc > 0) score += 5; });

    if (score > bestScore) { bestScore = score; bestSchedule = ts; }
  }
  return bestSchedule;
}

function vr(a) {
  if (!a.length) return 0;
  const m = a.reduce((x, y) => x + y, 0) / a.length;
  return a.reduce((x, y) => x + (y - m) ** 2, 0) / a.length;
}

const CLR = {
  Open: { bg: "#E8F5E9", text: "#2E7D32", badge: "#43A047" },
  Close: { bg: "#E3F2FD", text: "#1565C0", badge: "#1E88E5" },
  Off: { bg: "#f7f7f5", text: "#aaa", badge: "#ccc" },
  Weekend: { bg: "#FCE4EC", text: "#C62828", badge: "#E53935" },
};

const RESTRICTION_OPTIONS = [
  { value: "any", label: "Any shift" },
  { value: "open_only", label: "Open only" },
  { value: "close_only", label: "Close only" },
];

export default function ScheduleCreator() {
  const [employees, setEmployees] = useState([]);
  const [newName, setNewName] = useState("");
  const [newType, setNewType] = useState("full");
  const [newDays, setNewDays] = useState(3);
  const [editingRestrictions, setEditingRestrictions] = useState(null);
  const [weekNumber, setWeekNumber] = useState(1);
  const [schedule, setSchedule] = useState(null);
  const [manualOverrides, setManualOverrides] = useState({});
  const [editingCell, setEditingCell] = useState(null);
  const [generated, setGenerated] = useState(false);
  const [view, setView] = useState("roster"); // "roster" | "schedule"

  const fullTime = employees.filter((e) => e.type === "full");
  const weekendPerson = fullTime.length > 0 ? fullTime[(weekNumber - 1) % fullTime.length].name : null;

  const addEmployee = useCallback(() => {
    const trimmed = newName.trim();
    if (!trimmed || employees.some((e) => e.name.toLowerCase() === trimmed.toLowerCase())) return;
    setEmployees((prev) => [...prev, {
      name: trimmed,
      type: newType,
      daysPerWeek: newType === "part" ? newDays : 5,
      restrictions: {},
    }].sort((a, b) => a.name.localeCompare(b.name)));
    setNewName("");
  }, [newName, newType, newDays, employees]);

  const removeEmployee = useCallback((name) => {
    setEmployees((prev) => prev.filter((e) => e.name !== name));
    setManualOverrides((prev) => {
      const next = {};
      Object.entries(prev).forEach(([k, v]) => { if (!k.startsWith(name + "|")) next[k] = v; });
      return next;
    });
  }, []);

  const updateRestriction = useCallback((name, day, value) => {
    setEmployees((prev) => prev.map((e) => {
      if (e.name !== name) return e;
      const r = { ...e.restrictions };
      if (value === "any") delete r[day]; else r[day] = value;
      return { ...e, restrictions: r };
    }));
  }, []);

  const handleGenerate = useCallback(() => {
    if (employees.length === 0) return;
    const result = generateSchedule(employees, weekendPerson, manualOverrides);
    setSchedule(result);
    setGenerated(true);
    setView("schedule");
  }, [employees, weekendPerson, manualOverrides]);

  const handleCellClick = useCallback((name, day) => {
    const key = `${name}|${day}`;
    setEditingCell((prev) => (prev === key ? null : key));
  }, []);

  const handleOverride = useCallback((name, day, value) => {
    const key = `${name}|${day}`;
    setManualOverrides((prev) => {
      const next = { ...prev };
      if (value === "Auto") delete next[key]; else next[key] = value;
      return next;
    });
    setEditingCell(null);
  }, []);

  const summary = useMemo(() => {
    if (!schedule) return null;
    const r = {};
    employees.forEach((e) => { r[e.name] = { open: 0, close: 0, off: 0, total: 0 }; });
    OPEN_DAYS.forEach((day) => {
      employees.forEach((e) => {
        const isO = schedule[day].Open.includes(e.name);
        const isC = schedule[day].Close.includes(e.name);
        if (isO) { r[e.name].open++; r[e.name].total++; }
        else if (isC) { r[e.name].close++; r[e.name].total++; }
        else r[e.name].off++;
      });
    });
    return r;
  }, [schedule, employees]);

  const warnings = useMemo(() => {
    if (!schedule) return [];
    const w = [];
    OPEN_DAYS.forEach((day) => {
      const oL = schedule[day].Open.length, cL = schedule[day].Close.length;
      const mO = getMinOpeners(day);
      if (oL < mO) w.push(`${day}: ${oL} opener(s), need ${mO}`);
      if (cL < MIN_CLOSERS) w.push(`${day}: ${cL} closer(s), need ${MIN_CLOSERS}`);
    });
    return w;
  }, [schedule]);

  const rotationPreview = fullTime.map((e, i) => ({
    name: e.name,
    week: ((i - ((weekNumber - 1) % fullTime.length) + fullTime.length) % fullTime.length) + weekNumber,
  })).sort((a, b) => a.week - b.week);

  const inputStyle = {
    padding: "8px 12px", borderRadius: 8, border: "1.5px solid #ddd",
    fontSize: 14, fontWeight: 500, background: "#fff", outline: "none",
  };
  const selectStyle = {
    ...inputStyle, cursor: "pointer", appearance: "none",
    paddingRight: 32,
    backgroundImage: "url(\"data:image/svg+xml,%3Csvg width='10' height='6' viewBox='0 0 10 6' fill='none' xmlns='http://www.w3.org/2000/svg'%3E%3Cpath d='M1 1L5 5L9 1' stroke='%23666' stroke-width='1.5' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E\")",
    backgroundRepeat: "no-repeat", backgroundPosition: "right 10px center",
  };
  const btnPrimary = {
    padding: "9px 24px", borderRadius: 8, border: "none",
    fontSize: 14, fontWeight: 600, cursor: "pointer",
    background: "linear-gradient(135deg,#2E7D32,#388E3C)",
    color: "#fff", boxShadow: "0 2px 8px rgba(46,125,50,0.25)",
    transition: "all 0.15s",
  };
  const btnSecondary = {
    padding: "8px 16px", borderRadius: 8, border: "1.5px solid #ddd",
    fontSize: 13, fontWeight: 600, background: "#fff", cursor: "pointer",
    color: "#555", transition: "all 0.15s",
  };

  return (
    <div style={{ fontFamily: "'DM Sans','Segoe UI',sans-serif", background: "#FAFAF8", minHeight: "100vh", padding: "28px 20px", color: "#1a1a1a" }}
      onClick={() => { setEditingCell(null); setEditingRestrictions(null); }}>
      <link href="https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700&family=DM+Mono:wght@400;500&display=swap" rel="stylesheet" />
      <div style={{ maxWidth: 1100, margin: "0 auto" }}>
        {/* Header */}
        <div style={{ marginBottom: 24 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 4 }}>
            <div style={{ width: 36, height: 36, borderRadius: 8, background: "linear-gradient(135deg,#2E7D32,#43A047)", display: "flex", alignItems: "center", justifyContent: "center", color: "#fff", fontWeight: 700, fontSize: 16, fontFamily: "'DM Mono',monospace" }}>S</div>
            <h1 style={{ fontSize: 24, fontWeight: 700, margin: 0, letterSpacing: "-0.02em" }}>Schedule Creator</h1>
          </div>
          <p style={{ margin: 0, color: "#999", fontSize: 13, marginLeft: 48 }}>Mon–Sat · Open 9:30a–6p · Close 12–8:30p · Closed Sundays</p>
        </div>

        {/* Tab nav */}
        <div style={{ display: "flex", gap: 4, marginBottom: 24 }}>
          {[{ key: "roster", label: "Roster" }, { key: "schedule", label: "Schedule" }].map((tab) => (
            <button key={tab.key} onClick={() => setView(tab.key)}
              style={{
                padding: "8px 20px", borderRadius: 8, border: "none", fontSize: 13, fontWeight: 600,
                cursor: "pointer", transition: "all 0.15s",
                background: view === tab.key ? "#2E7D32" : "#fff",
                color: view === tab.key ? "#fff" : "#888",
                boxShadow: view === tab.key ? "0 2px 8px rgba(46,125,50,0.2)" : "0 1px 3px rgba(0,0,0,0.06)",
              }}>
              {tab.label}
            </button>
          ))}
        </div>

        {/* ===== ROSTER VIEW ===== */}
        {view === "roster" && (
          <div>
            {/* Add employee form */}
            <div style={{ background: "#fff", borderRadius: 14, border: "1px solid #e8e8e6", padding: "20px 24px", marginBottom: 20 }}>
              <div style={{ fontSize: 12, fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.08em", color: "#888", marginBottom: 12 }}>Add Employee</div>
              <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "flex-end" }}>
                <div>
                  <label style={{ display: "block", fontSize: 11, fontWeight: 500, color: "#aaa", marginBottom: 4 }}>Name</label>
                  <input value={newName} onChange={(e) => setNewName(e.target.value)}
                    onKeyDown={(e) => { if (e.key === "Enter") addEmployee(); }}
                    placeholder="Employee name" style={{ ...inputStyle, width: 180 }} />
                </div>
                <div>
                  <label style={{ display: "block", fontSize: 11, fontWeight: 500, color: "#aaa", marginBottom: 4 }}>Type</label>
                  <select value={newType} onChange={(e) => setNewType(e.target.value)} style={{ ...selectStyle, width: 130 }}>
                    <option value="full">Full-time</option>
                    <option value="part">Part-time</option>
                  </select>
                </div>
                {newType === "part" && (
                  <div>
                    <label style={{ display: "block", fontSize: 11, fontWeight: 500, color: "#aaa", marginBottom: 4 }}>Days/week</label>
                    <select value={newDays} onChange={(e) => setNewDays(Number(e.target.value))} style={{ ...selectStyle, width: 90 }}>
                      {[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n}</option>)}
                    </select>
                  </div>
                )}
                <button onClick={addEmployee} style={btnPrimary}>+ Add</button>
              </div>
            </div>

            {/* Employee list */}
            {employees.length === 0 ? (
              <div style={{ textAlign: "center", padding: "50px 20px", color: "#ccc", fontSize: 14 }}>
                Add employees above to build your roster.
              </div>
            ) : (
              <div style={{ background: "#fff", borderRadius: 14, border: "1px solid #e8e8e6" }}>
                <table style={{ width: "100%", borderCollapse: "collapse" }}>
                  <thead>
                    <tr>
                      <th style={{ padding: "12px 16px", textAlign: "left", fontSize: 11, fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.08em", color: "#999", borderBottom: "2px solid #f0f0ee", background: "#FAFAF8" }}>Name</th>
                      <th style={{ padding: "12px 16px", textAlign: "left", fontSize: 11, fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.08em", color: "#999", borderBottom: "2px solid #f0f0ee", background: "#FAFAF8" }}>Type</th>
                      <th style={{ padding: "12px 16px", textAlign: "left", fontSize: 11, fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.08em", color: "#999", borderBottom: "2px solid #f0f0ee", background: "#FAFAF8" }}>Days/Wk</th>
                      <th style={{ padding: "12px 16px", textAlign: "left", fontSize: 11, fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.08em", color: "#999", borderBottom: "2px solid #f0f0ee", background: "#FAFAF8" }}>Shift Restrictions</th>
                      <th style={{ padding: "12px 16px", textAlign: "center", fontSize: 11, fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.08em", color: "#999", borderBottom: "2px solid #f0f0ee", background: "#FAFAF8", width: 60 }}></th>
                    </tr>
                  </thead>
                  <tbody>
                    {employees.map((emp, i) => {
                      const restrictionCount = emp.restrictions ? Object.keys(emp.restrictions).length : 0;
                      const isEditingR = editingRestrictions === emp.name;
                      return (
                        <tr key={emp.name} style={{ borderBottom: i < employees.length - 1 ? "1px solid #f4f4f2" : "none" }}>
                          <td style={{ padding: "10px 16px" }}>
                            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                              <div style={{
                                width: 28, height: 28, borderRadius: "50%",
                                background: emp.type === "part" ? "#FFF3E0" : "#E8F5E9",
                                display: "flex", alignItems: "center", justifyContent: "center",
                                fontSize: 12, fontWeight: 700,
                                color: emp.type === "part" ? "#E65100" : "#2E7D32",
                              }}>{emp.name[0]}</div>
                              <span style={{ fontWeight: 600, fontSize: 14 }}>{emp.name}</span>
                            </div>
                          </td>
                          <td style={{ padding: "10px 16px" }}>
                            <span style={{
                              fontSize: 11, fontWeight: 600, padding: "3px 8px", borderRadius: 5,
                              background: emp.type === "full" ? "#E8F5E9" : "#FFF3E0",
                              color: emp.type === "full" ? "#2E7D32" : "#E65100",
                            }}>
                              {emp.type === "full" ? "Full-time" : "Part-time"}
                            </span>
                          </td>
                          <td style={{ padding: "10px 16px", fontFamily: "'DM Mono',monospace", fontWeight: 600, fontSize: 14 }}>
                            {emp.type === "full" ? 5 : emp.daysPerWeek}
                          </td>
                          <td style={{ padding: "10px 16px", position: "relative" }}>
                            <button onClick={(e) => { e.stopPropagation(); setEditingRestrictions(isEditingR ? null : emp.name); }}
                              style={{ ...btnSecondary, fontSize: 11, padding: "4px 10px" }}>
                              {restrictionCount > 0 ? `${restrictionCount} restriction${restrictionCount > 1 ? "s" : ""}` : "None"} ✎
                            </button>
                            {isEditingR && (
                              <div onClick={(e) => e.stopPropagation()} style={{
                                position: "absolute", top: "100%", left: 16, zIndex: 20,
                                background: "#fff", borderRadius: 12, border: "1px solid #ddd",
                                boxShadow: "0 8px 24px rgba(0,0,0,0.12)", padding: "12px 16px",
                                minWidth: 280,
                              }}>
                                <div style={{ fontSize: 11, fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.06em", color: "#888", marginBottom: 10 }}>
                                  {emp.name}'s shift restrictions
                                </div>
                                {OPEN_DAYS.map((day) => (
                                  <div key={day} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "4px 0" }}>
                                    <span style={{ fontSize: 13, fontWeight: 500, minWidth: 80 }}>{day}</span>
                                    <select value={(emp.restrictions && emp.restrictions[day]) || "any"}
                                      onChange={(e) => updateRestriction(emp.name, day, e.target.value)}
                                      style={{ ...selectStyle, fontSize: 12, padding: "4px 28px 4px 8px", width: 130 }}>
                                      {RESTRICTION_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                                    </select>
                                  </div>
                                ))}
                              </div>
                            )}
                          </td>
                          <td style={{ padding: "10px 16px", textAlign: "center" }}>
                            <button onClick={() => removeEmployee(emp.name)}
                              style={{ background: "none", border: "none", cursor: "pointer", fontSize: 16, color: "#ccc", padding: 4 }}
                              onMouseOver={(e) => { e.target.style.color = "#E53935"; }}
                              onMouseOut={(e) => { e.target.style.color = "#ccc"; }}>
                              ✕
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {employees.length > 0 && (
              <div style={{ marginTop: 20, textAlign: "center" }}>
                <button onClick={handleGenerate} style={btnPrimary}>
                  Generate Schedule →
                </button>
              </div>
            )}
          </div>
        )}

        {/* ===== SCHEDULE VIEW ===== */}
        {view === "schedule" && (
          <div>
            {employees.length === 0 ? (
              <div style={{ textAlign: "center", padding: "50px 20px", color: "#ccc", fontSize: 14 }}>
                Add employees in the Roster tab first.
              </div>
            ) : (
              <>
                {/* Controls */}
                <div style={{ display: "flex", gap: 12, marginBottom: 20, flexWrap: "wrap", alignItems: "flex-end" }}>
                  <div>
                    <label style={{ display: "block", fontSize: 11, fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.08em", color: "#888", marginBottom: 6 }}>Week #</label>
                    <div style={{ display: "flex", alignItems: "center" }}>
                      <button onClick={() => setWeekNumber(Math.max(1, weekNumber - 1))} style={{ width: 34, height: 36, borderRadius: "8px 0 0 8px", border: "1.5px solid #ddd", borderRight: "none", background: "#fff", cursor: "pointer", fontSize: 16, color: "#666", display: "flex", alignItems: "center", justifyContent: "center" }}>‹</button>
                      <div style={{ height: 36, minWidth: 48, display: "flex", alignItems: "center", justifyContent: "center", border: "1.5px solid #ddd", borderLeft: "none", borderRight: "none", background: "#fff", fontWeight: 700, fontSize: 15, fontFamily: "'DM Mono',monospace" }}>{weekNumber}</div>
                      <button onClick={() => setWeekNumber(weekNumber + 1)} style={{ width: 34, height: 36, borderRadius: "0 8px 8px 0", border: "1.5px solid #ddd", borderLeft: "none", background: "#fff", cursor: "pointer", fontSize: 16, color: "#666", display: "flex", alignItems: "center", justifyContent: "center" }}>›</button>
                    </div>
                  </div>
                  {weekendPerson && (
                    <div style={{ padding: "0 8px", alignSelf: "center", marginBottom: 2 }}>
                      <span style={{ fontSize: 13, color: "#999" }}>Weekend off → </span>
                      <span style={{ fontSize: 14, fontWeight: 700, color: "#C62828", background: "#FCE4EC", padding: "3px 10px", borderRadius: 6 }}>{weekendPerson}</span>
                    </div>
                  )}
                  <div style={{ flex: 1 }} />
                  <button onClick={handleGenerate} style={btnPrimary}>Generate Schedule</button>
                </div>

                {/* Rotation */}
                {fullTime.length > 0 && (
                  <div style={{ display: "flex", gap: 8, marginBottom: 18, flexWrap: "wrap", alignItems: "center" }}>
                    <span style={{ fontSize: 11, fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.08em", color: "#bbb" }}>Rotation:</span>
                    {rotationPreview.map((r) => (
                      <div key={r.name} style={{ fontSize: 12, fontWeight: r.week === weekNumber ? 700 : 400, color: r.week === weekNumber ? "#C62828" : "#999", background: r.week === weekNumber ? "#FCE4EC" : "#f5f5f3", padding: "3px 10px", borderRadius: 6, border: r.week === weekNumber ? "1.5px solid #EF9A9A" : "1px solid #e8e8e6" }}>
                        Wk {r.week}: {r.name}
                      </div>
                    ))}
                  </div>
                )}

                {/* Warnings */}
                {warnings.length > 0 && (
                  <div style={{ background: "#FFF8E1", border: "1px solid #FFE082", borderRadius: 10, padding: "10px 16px", marginBottom: 18, fontSize: 13 }}>
                    <span style={{ fontWeight: 600, color: "#F57F17" }}>⚠ </span>{warnings.join(" · ")}
                  </div>
                )}

                {/* Schedule grid */}
                {schedule && (
                  <div style={{ background: "#fff", borderRadius: 14, border: "1px solid #e8e8e6", overflow: "hidden", marginBottom: 24, boxShadow: "0 1px 3px rgba(0,0,0,0.04)" }}>
                    <div style={{ overflowX: "auto" }}>
                      <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 720 }}>
                        <thead>
                          <tr>
                            <th style={{ padding: "12px 14px", textAlign: "left", fontSize: 11, fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.08em", color: "#999", borderBottom: "2px solid #f0f0ee", background: "#FAFAF8", position: "sticky", left: 0, zIndex: 2, minWidth: 130 }}>Employee</th>
                            {DAYS.map((day, i) => (
                              <th key={day} style={{ padding: "12px 8px", textAlign: "center", fontSize: 11, fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.08em", color: day === "Sunday" ? "#ccc" : HIGH_TRAFFIC_DAYS.includes(day) ? "#2E7D32" : "#999", borderBottom: "2px solid #f0f0ee", background: "#FAFAF8", minWidth: 90 }}>
                                {DAY_ABBR[i]}
                                {HIGH_TRAFFIC_DAYS.includes(day) && <span style={{ display: "block", fontSize: 9, color: "#81C784", fontWeight: 500, marginTop: 1 }}>3 openers</span>}
                                {day === "Sunday" && <span style={{ display: "block", fontSize: 9, color: "#ccc", fontWeight: 500, marginTop: 1 }}>closed</span>}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {employees.map((emp, empIdx) => (
                            <tr key={emp.name} style={{ borderBottom: empIdx < employees.length - 1 ? "1px solid #f4f4f2" : "none" }}>
                              <td style={{ padding: "8px 14px", fontWeight: 600, fontSize: 13, position: "sticky", left: 0, background: "#fff", zIndex: 1, borderRight: "1px solid #f0f0ee" }}>
                                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                                  <div style={{ width: 26, height: 26, borderRadius: "50%", background: emp.type === "part" ? "#FFF3E0" : emp.name === weekendPerson ? "#FCE4EC" : "#E8F5E9", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 11, fontWeight: 700, flexShrink: 0, color: emp.type === "part" ? "#E65100" : emp.name === weekendPerson ? "#C62828" : "#2E7D32" }}>{emp.name[0]}</div>
                                  <div style={{ lineHeight: 1.2 }}>
                                    <div>{emp.name}</div>
                                    {emp.type === "part" && <div style={{ fontSize: 10, color: "#E65100", fontWeight: 500 }}>PT · {emp.daysPerWeek} days</div>}
                                    {emp.name === weekendPerson && <div style={{ fontSize: 10, color: "#C62828", fontWeight: 500 }}>Wkd off</div>}
                                  </div>
                                </div>
                              </td>
                              {DAYS.map((day) => {
                                if (day === "Sunday") {
                                  return (
                                    <td key={day} style={{ padding: "5px 6px", textAlign: "center" }}>
                                      <div style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", padding: "5px 10px", borderRadius: 7, background: "#f7f7f5", color: "#ccc", fontSize: 11, fontWeight: 500, minWidth: 58 }}>Closed</div>
                                    </td>
                                  );
                                }
                                const isO = schedule[day].Open.includes(emp.name);
                                const isC = schedule[day].Close.includes(emp.name);
                                const isWO = emp.name === weekendPerson && day === "Saturday";
                                const oKey = `${emp.name}|${day}`;
                                const hasOv = manualOverrides[oKey];
                                const isEd = editingCell === oKey;
                                let status, colors;
                                if (isWO) { status = "Weekend"; colors = CLR.Weekend; }
                                else if (isO) { status = "Open"; colors = CLR.Open; }
                                else if (isC) { status = "Close"; colors = CLR.Close; }
                                else { status = "Off"; colors = CLR.Off; }
                                return (
                                  <td key={day} style={{ padding: "5px 6px", textAlign: "center", position: "relative" }}>
                                    <div onClick={(e) => { e.stopPropagation(); if (!isWO) handleCellClick(emp.name, day); }}
                                      style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", padding: "5px 10px", borderRadius: 7, background: colors.bg, color: colors.text, fontSize: 11, fontWeight: 600, cursor: isWO ? "default" : "pointer", border: hasOv ? `2px solid ${colors.badge}` : "2px solid transparent", transition: "all 0.1s", minWidth: 58, whiteSpace: "nowrap" }}>
                                      {status === "Open" && "☀ Open"}{status === "Close" && "☾ Close"}{status === "Off" && "— Off"}{status === "Weekend" && "🌴 Off"}
                                    </div>
                                    {isEd && (
                                      <div onClick={(e) => e.stopPropagation()} style={{ position: "absolute", top: "100%", left: "50%", transform: "translateX(-50%)", background: "#fff", borderRadius: 10, border: "1px solid #ddd", boxShadow: "0 8px 24px rgba(0,0,0,0.12)", padding: 5, zIndex: 10, display: "flex", flexDirection: "column", gap: 3, minWidth: 95 }}>
                                        {["Open", "Close", "Off", "Auto"].map((opt) => (
                                          <button key={opt} onClick={() => handleOverride(emp.name, day, opt)}
                                            style={{ padding: "5px 10px", borderRadius: 6, border: "none", fontSize: 12, fontWeight: 500, cursor: "pointer", background: opt === "Auto" ? "#f5f5f5" : (CLR[opt] || CLR.Off).bg, color: opt === "Auto" ? "#666" : (CLR[opt] || CLR.Off).text, textAlign: "left" }}>
                                            {opt === "Auto" ? "↺ Auto" : opt}
                                          </button>
                                        ))}
                                      </div>
                                    )}
                                  </td>
                                );
                              })}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    <div style={{ borderTop: "2px solid #f0f0ee", padding: "10px 14px", background: "#FAFAF8", display: "flex" }}>
                      <div style={{ minWidth: 130, flexShrink: 0 }}><span style={{ fontSize: 11, fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.08em", color: "#bbb" }}>Totals</span></div>
                      <div style={{ display: "flex", flex: 1 }}>
                        {DAYS.map((day) => (
                          <div key={day} style={{ flex: 1, textAlign: "center", minWidth: 90 }}>
                            {day === "Sunday" ? (
                              <span style={{ fontSize: 11, color: "#ddd" }}>—</span>
                            ) : (<>
                              <span style={{ fontSize: 11, fontWeight: 700, color: "#2E7D32", fontFamily: "'DM Mono',monospace" }}>{schedule[day].Open.length}O</span>
                              <span style={{ color: "#ddd", margin: "0 3px", fontSize: 10 }}>·</span>
                              <span style={{ fontSize: 11, fontWeight: 700, color: "#1565C0", fontFamily: "'DM Mono',monospace" }}>{schedule[day].Close.length}C</span>
                            </>)}
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                {/* Summary */}
                {summary && (
                  <div>
                    <h3 style={{ fontSize: 12, fontWeight: 600, color: "#bbb", textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: 10, marginTop: 0 }}>Weekly Summary</h3>
                    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(180px,1fr))", gap: 10 }}>
                      {employees.map((emp) => {
                        const s = summary[emp.name];
                        return (
                          <div key={emp.name} style={{ background: "#fff", borderRadius: 10, border: "1px solid #e8e8e6", padding: "12px 14px" }}>
                            <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 8 }}>
                              <span style={{ fontWeight: 600, fontSize: 13 }}>{emp.name}</span>
                              {emp.name === weekendPerson && <span style={{ fontSize: 9, background: "#FCE4EC", color: "#C62828", padding: "1px 5px", borderRadius: 4, fontWeight: 600 }}>WKD</span>}
                              {emp.type === "part" && <span style={{ fontSize: 9, background: "#FFF3E0", color: "#E65100", padding: "1px 5px", borderRadius: 4, fontWeight: 600 }}>PT</span>}
                            </div>
                            <div style={{ display: "flex", gap: 6, fontSize: 12, fontFamily: "'DM Mono',monospace" }}>
                              <span style={{ color: "#2E7D32", fontWeight: 600 }}>{s.open}O</span>
                              <span style={{ color: "#ddd" }}>·</span>
                              <span style={{ color: "#1565C0", fontWeight: 600 }}>{s.close}C</span>
                              <span style={{ color: "#ddd" }}>·</span>
                              <span style={{ color: "#aaa", fontWeight: 500 }}>{s.off} off</span>
                            </div>
                            <div style={{ marginTop: 6, height: 4, borderRadius: 2, background: "#f0f0ee", overflow: "hidden", display: "flex" }}>
                              <div style={{ width: `${(s.open / 6) * 100}%`, background: "#66BB6A", borderRadius: "2px 0 0 2px" }} />
                              <div style={{ width: `${(s.close / 6) * 100}%`, background: "#42A5F5" }} />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Help */}
                <div style={{ marginTop: 24, padding: "14px 18px", background: "#fff", borderRadius: 10, border: "1px solid #e8e8e6", fontSize: 12, color: "#999", lineHeight: 1.8 }}>
                  <span style={{ color: CLR.Open.badge, fontWeight: 600 }}>● Open</span> 9:30a–6p{" "}
                  <span style={{ color: CLR.Close.badge, fontWeight: 600 }}>● Close</span> 12–8:30p{" "}
                  <span style={{ color: "#aaa", fontWeight: 600 }}>● Off</span> day off{" "}
                  <span style={{ color: CLR.Weekend.badge, fontWeight: 600 }}>● Weekend</span> Sat+Sun off
                  <br />Mon/Fri/Sat need 3 openers. All days need exactly 2 closers. Full-timers work 5 days.
                  <br />Click any cell to override. Advance the week number to rotate weekends fairly.
                </div>

                {!generated && (
                  <div style={{ textAlign: "center", padding: "50px 20px", color: "#ccc", fontSize: 15 }}>
                    Hit <strong style={{ color: "#2E7D32" }}>Generate Schedule</strong> to get started.
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
