import React, { useState, useEffect, useMemo, useCallback } from "react";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Cell,
} from "recharts";

const ANILIST_URL = "https://graphql.anilist.co";
const STORAGE_KEY = "anime-watchlist-v1";

const STATUS = {
  WATCHING: { label: "กำลังดู", color: "#E0A458" },
  COMPLETED: { label: "ดูจบแล้ว", color: "#4E8C8C" },
  PLANNING: { label: "วางแผนจะดู", color: "#8B93A3" },
  PAUSED: { label: "พักไว้", color: "#B98A3E" },
  DROPPED: { label: "เลิกดู", color: "#B2555A" },
};

const TRENDING_QUERY = `
query {
  Page(perPage: 12) {
    media(sort: TRENDING_DESC, type: ANIME) {
      id
      title { romaji english }
      coverImage { large }
      averageScore
      episodes
      genres
      seasonYear
      status
    }
  }
}`;

const SEARCH_QUERY = `
query ($search: String) {
  Page(perPage: 6) {
    media(search: $search, type: ANIME) {
      id
      title { romaji english }
      coverImage { medium }
      episodes
      genres
      averageScore
      seasonYear
    }
  }
}`;

const SCHEDULE_QUERY = `
query ($start: Int, $end: Int, $page: Int) {
  Page(perPage: 50, page: $page) {
    pageInfo { hasNextPage }
    airingSchedules(airingAt_greater: $start, airingAt_lesser: $end, sort: TIME, notYetAired: true) {
      episode
      airingAt
      media {
        id
        title { romaji english }
        coverImage { medium }
        popularity
        isAdult
      }
    }
  }
}`;

const NEXT_AIRING_QUERY = `
query ($ids: [Int]) {
  Page(perPage: 50) {
    media(id_in: $ids, type: ANIME) {
      id
      nextAiringEpisode { episode airingAt timeUntilAiring }
    }
  }
}`;

const THAI_WEEKDAYS = ["อาทิตย์", "จันทร์", "อังคาร", "พุธ", "พฤหัสบดี", "ศุกร์", "เสาร์"];

function formatTimeUntil(seconds) {
  if (seconds < 3600) return `อีก ${Math.max(1, Math.round(seconds / 60))} นาที`;
  if (seconds < 86400) return `อีก ${Math.round(seconds / 3600)} ชม.`;
  return `อีก ${Math.round(seconds / 86400)} วัน`;
}

async function anilistFetch(query, variables) {
  const res = await fetch(ANILIST_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ query, variables }),
  });
  if (!res.ok) throw new Error("เรียกข้อมูลจาก AniList ไม่สำเร็จ");
  const json = await res.json();
  if (json.errors) throw new Error(json.errors[0]?.message || "เกิดข้อผิดพลาด");
  return json.data;
}

function loadWatchlist() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function saveWatchlist(list) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
  } catch (e) {
    console.error("บันทึกไม่สำเร็จ", e);
  }
}

function titleOf(media) {
  return media.title.english || media.title.romaji;
}

function anilistUrl(id) {
  return `https://anilist.co/anime/${id}`;
}

function TicketBadge({ statusKey }) {
  const s = STATUS[statusKey] || STATUS.PLANNING;
  return (
    <span
      style={{
        background: `${s.color}22`,
        color: s.color,
        border: `1px solid ${s.color}55`,
        borderRadius: 20,
        padding: "3px 10px",
        fontSize: 11,
        fontWeight: 600,
      }}
    >
      {s.label}
    </span>
  );
}

export default function App() {
  const [trending, setTrending] = useState([]);
  const [trendingLoading, setTrendingLoading] = useState(true);
  const [trendingError, setTrendingError] = useState("");

  const [watchlist, setWatchlist] = useState(() => loadWatchlist());

  const [query, setQuery] = useState("");
  const [searchResults, setSearchResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState("");

  const [schedule, setSchedule] = useState([]);
  const [scheduleLoading, setScheduleLoading] = useState(true);
  const [scheduleError, setScheduleError] = useState("");

  const [nextAiringMap, setNextAiringMap] = useState({});

  const [statusFilter, setStatusFilter] = useState("ALL");

  useEffect(() => {
    saveWatchlist(watchlist);
  }, [watchlist]);

  useEffect(() => {
    (async () => {
      try {
        setTrendingLoading(true);
        const data = await anilistFetch(TRENDING_QUERY, {});
        setTrending(data.Page.media);
        setTrendingError("");
      } catch (e) {
        setTrendingError(e.message);
      } finally {
        setTrendingLoading(false);
      }
    })();
  }, []);

  useEffect(() => {
    (async () => {
      try {
        setScheduleLoading(true);
        const now = Math.floor(Date.now() / 1000);
        const weekLater = now + 7 * 86400;
        let all = [];
        for (let page = 1; page <= 3; page++) {
          const data = await anilistFetch(SCHEDULE_QUERY, { start: now, end: weekLater, page });
          all = all.concat(data.Page.airingSchedules);
          if (!data.Page.pageInfo.hasNextPage) break;
        }
        const clean = all.filter((s) => !s.media.isAdult);
        setSchedule(clean);
        setScheduleError("");
      } catch (e) {
        setScheduleError(e.message);
      } finally {
        setScheduleLoading(false);
      }
    })();
  }, []);

  const watchingIds = useMemo(
    () => watchlist.filter((w) => w.status === "WATCHING").map((w) => w.aniListId),
    [watchlist]
  );

  useEffect(() => {
    if (watchingIds.length === 0) {
      setNextAiringMap({});
      return;
    }
    (async () => {
      try {
        const data = await anilistFetch(NEXT_AIRING_QUERY, { ids: watchingIds });
        const map = {};
        data.Page.media.forEach((m) => {
          if (m.nextAiringEpisode) map[m.id] = m.nextAiringEpisode;
        });
        setNextAiringMap(map);
      } catch {
        // silently skip; non-critical enhancement
      }
    })();
  }, [watchingIds]);

  const runSearch = useCallback(async () => {
    if (!query.trim()) return;
    setSearching(true);
    setSearchError("");
    try {
      const data = await anilistFetch(SEARCH_QUERY, { search: query.trim() });
      setSearchResults(data.Page.media);
    } catch (e) {
      setSearchError(e.message);
    } finally {
      setSearching(false);
    }
  }, [query]);

  const addToWatchlist = (media) => {
    if (watchlist.some((w) => w.aniListId === media.id)) return;
    const entry = {
      id: `w-${media.id}-${Date.now()}`,
      aniListId: media.id,
      title: titleOf(media),
      cover: media.coverImage.large || media.coverImage.medium,
      totalEpisodes: media.episodes || null,
      watched: 0,
      status: "PLANNING",
      myScore: null,
      genres: media.genres || [],
    };
    setWatchlist((prev) => [entry, ...prev]);
  };

  const updateEntry = (id, patch) => {
    setWatchlist((prev) => prev.map((w) => (w.id === id ? { ...w, ...patch } : w)));
  };

  const removeEntry = (id) => {
    setWatchlist((prev) => prev.filter((w) => w.id !== id));
  };

  const grouped = useMemo(() => {
    const g = { WATCHING: [], COMPLETED: [], PLANNING: [], PAUSED: [], DROPPED: [] };
    watchlist.forEach((w) => {
      (g[w.status] || g.PLANNING).push(w);
    });
    return g;
  }, [watchlist]);

  const statusChartData = useMemo(
    () =>
      Object.keys(STATUS).map((key) => ({
        key,
        label: STATUS[key].label,
        count: grouped[key]?.length || 0,
        color: STATUS[key].color,
      })),
    [grouped]
  );

  const genreChartData = useMemo(() => {
    const counts = {};
    watchlist.forEach((w) => {
      (w.genres || []).forEach((g) => {
        counts[g] = (counts[g] || 0) + 1;
      });
    });
    return Object.entries(counts)
      .map(([genre, count]) => ({ genre, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 6);
  }, [watchlist]);

  const avgScore = useMemo(() => {
    const scored = watchlist.filter((w) => w.myScore != null);
    if (!scored.length) return null;
    return (scored.reduce((s, w) => s + w.myScore, 0) / scored.length).toFixed(1);
  }, [watchlist]);

  const scheduleByDay = useMemo(() => {
    const days = Array.from({ length: 7 }, (_, i) => {
      const d = new Date();
      d.setDate(d.getDate() + i);
      return {
        key: d.toDateString(),
        weekday: THAI_WEEKDAYS[d.getDay()],
        dateLabel: `${d.getDate()}/${d.getMonth() + 1}`,
        isToday: i === 0,
        items: [],
      };
    });
    schedule.forEach((s) => {
      const d = new Date(s.airingAt * 1000);
      const bucket = days.find((day) => day.key === d.toDateString());
      if (bucket) bucket.items.push(s);
    });
    days.forEach((day) => {
      day.items.sort((a, b) => b.media.popularity - a.media.popularity);
      day.items = day.items.slice(0, 15);
    });
    return days;
  }, [schedule]);

  const todayWatchlistCount = useMemo(() => {
    if (!scheduleByDay.length) return 0;
    const today = scheduleByDay[0];
    return today.items.filter((s) => watchlist.some((w) => w.aniListId === s.media.id)).length;
  }, [scheduleByDay, watchlist]);

  const visibleWatchlist = useMemo(() => {
    if (statusFilter === "ALL") return watchlist;
    return watchlist.filter((w) => w.status === statusFilter);
  }, [watchlist, statusFilter]);

  return (
    <div
      style={{
        fontFamily: "'Work Sans', sans-serif",
        background: "#14110F",
        minHeight: "100vh",
        padding: "28px 16px 60px",
      }}
    >
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,500;9..144,700&family=Work+Sans:wght@400;500;600&display=swap');
        * { box-sizing: border-box; }
        .ad-input {
          font-family: 'Work Sans', sans-serif;
          background: #1F1B17;
          border: 1px solid #3A332B;
          border-radius: 6px;
          padding: 9px 12px;
          font-size: 14px;
          color: #F2EDE4;
          outline: none;
        }
        .ad-input:focus { border-color: #E0A458; }
        .ad-input::placeholder { color: #6E6459; }
        .ad-btn {
          font-family: 'Work Sans', sans-serif;
          background: #E0A458;
          color: #14110F;
          border: none;
          border-radius: 6px;
          padding: 9px 16px;
          font-size: 14px;
          font-weight: 600;
          cursor: pointer;
        }
        .ad-btn:hover { background: #C88F48; }
        .ad-btn-ghost {
          font-family: 'Work Sans', sans-serif;
          background: transparent;
          color: #A69C8D;
          border: 1px solid #3A332B;
          border-radius: 6px;
          padding: 6px 10px;
          font-size: 12px;
          cursor: pointer;
        }
        .ad-btn-ghost:hover { border-color: #E0A458; color: #E0A458; }
        .ad-select {
          font-family: 'Work Sans', sans-serif;
          background: #1F1B17;
          border: 1px solid #3A332B;
          border-radius: 6px;
          padding: 6px 8px;
          font-size: 12px;
          color: #F2EDE4;
        }
        .ad-card {
          background: #1F1B17;
          border-radius: 10px;
          border: 1px solid #2B251F;
          overflow: hidden;
        }
        .ad-ticket {
          background: #1F1B17;
          border-radius: 10px;
          border: 1px solid #2B251F;
          padding: 12px;
          display: flex;
          gap: 12px;
          position: relative;
        }
        .ad-scrollrow {
          display: flex;
          gap: 14px;
          overflow-x: auto;
          padding-bottom: 8px;
        }
      `}</style>

      <div style={{ maxWidth: 920, margin: "0 auto" }}>
        <div style={{ marginBottom: 20 }}>
          <h1
            style={{
              fontFamily: "'Fraunces', serif",
              color: "#F2EDE4",
              fontSize: 30,
              fontWeight: 700,
              margin: 0,
            }}
          >
            โรงฉายของฉัน
          </h1>
          <p style={{ color: "#A69C8D", fontSize: 13, margin: "4px 0 0" }}>
            ติดตามความคืบหน้า ดูเทรนด์ล่าสุด และสรุปสถิติการดูอนิเมะของคุณ
          </p>
        </div>

        {/* Search & add */}
        <div className="ad-card" style={{ padding: 16, marginBottom: 24 }}>
          <div style={{ fontFamily: "'Fraunces', serif", fontSize: 16, color: "#F2EDE4", marginBottom: 10 }}>
            เพิ่มเรื่องที่ติดตาม
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            <input
              className="ad-input"
              style={{ flex: 1 }}
              placeholder="พิมพ์ชื่ออนิเมะ เช่น Frieren"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && runSearch()}
            />
            <button className="ad-btn" onClick={runSearch}>
              ค้นหา
            </button>
          </div>
          {searching && <div style={{ color: "#A69C8D", fontSize: 13, marginTop: 10 }}>กำลังค้นหา...</div>}
          {searchError && <div style={{ color: "#B2555A", fontSize: 13, marginTop: 10 }}>{searchError}</div>}
          {!!searchResults.length && (
            <div className="ad-scrollrow" style={{ marginTop: 14 }}>
              {searchResults.map((m) => {
                const already = watchlist.some((w) => w.aniListId === m.id);
                return (
                  <div key={m.id} style={{ minWidth: 130, width: 130, flexShrink: 0 }}>
                    <img
                      src={m.coverImage.medium}
                      alt={titleOf(m)}
                      style={{ width: "100%", height: 170, objectFit: "cover", borderRadius: 8 }}
                    />
                    <a
                      href={anilistUrl(m.id)}
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{ color: "#F2EDE4", fontSize: 12, fontWeight: 500, marginTop: 6, lineHeight: 1.3, display: "block", textDecoration: "none" }}
                    >
                      {titleOf(m)}
                    </a>
                    <button
                      className="ad-btn-ghost"
                      style={{ marginTop: 6, width: "100%" }}
                      disabled={already}
                      onClick={() => addToWatchlist(m)}
                    >
                      {already ? "เพิ่มแล้ว" : "+ เพิ่มลงรายการ"}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Trending */}
        <div style={{ marginBottom: 28 }}>
          <div style={{ fontFamily: "'Fraunces', serif", fontSize: 18, color: "#F2EDE4", marginBottom: 10 }}>
            กำลังฮิตตอนนี้
          </div>
          {trendingLoading && <div style={{ color: "#A69C8D", fontSize: 13 }}>กำลังโหลด...</div>}
          {trendingError && (
            <div style={{ color: "#B2555A", fontSize: 13 }}>
              โหลดข้อมูลไม่สำเร็จ: {trendingError}
            </div>
          )}
          {!trendingLoading && !trendingError && (
            <div className="ad-scrollrow">
              {trending.map((m) => {
                const already = watchlist.some((w) => w.aniListId === m.id);
                return (
                  <div key={m.id} style={{ minWidth: 150, width: 150, flexShrink: 0 }}>
                    <div style={{ position: "relative" }}>
                      <img
                        src={m.coverImage.large}
                        alt={titleOf(m)}
                        style={{ width: "100%", height: 200, objectFit: "cover", borderRadius: 8 }}
                      />
                      {m.averageScore != null && (
                        <span
                          style={{
                            position: "absolute",
                            top: 6,
                            right: 6,
                            background: "#14110Fcc",
                            color: "#E0A458",
                            fontSize: 11,
                            fontWeight: 600,
                            borderRadius: 12,
                            padding: "2px 8px",
                          }}
                        >
                          {(m.averageScore / 10).toFixed(1)}
                        </span>
                      )}
                    </div>
                    <a
                      href={anilistUrl(m.id)}
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{ color: "#F2EDE4", fontSize: 12, fontWeight: 500, marginTop: 6, lineHeight: 1.3, display: "block", textDecoration: "none" }}
                    >
                      {titleOf(m)}
                    </a>
                    <div style={{ color: "#6E6459", fontSize: 11, marginTop: 2 }}>
                      {m.seasonYear || ""} · {m.episodes ? `${m.episodes} ตอน` : "ยังไม่ระบุตอน"}
                    </div>
                    <button
                      className="ad-btn-ghost"
                      style={{ marginTop: 6, width: "100%" }}
                      disabled={already}
                      onClick={() => addToWatchlist(m)}
                    >
                      {already ? "เพิ่มแล้ว" : "+ เพิ่มลงรายการ"}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Airing schedule */}
        <div style={{ marginBottom: 28 }}>
          <div style={{ fontFamily: "'Fraunces', serif", fontSize: 18, color: "#F2EDE4", marginBottom: 4 }}>
            ตารางออกอากาศ 7 วันข้างหน้า
          </div>
          <div style={{ color: "#6E6459", fontSize: 12, marginBottom: 10 }}>
            เวลาตามเขตเวลาของเครื่องคุณ · เรื่องที่อยู่ในรายการของคุณจะมีขอบสีส้ม
            {todayWatchlistCount > 0 && (
              <span style={{ color: "#E0A458" }}> · วันนี้มี {todayWatchlistCount} เรื่องในรายการของคุณออกตอนใหม่</span>
            )}
          </div>
          {scheduleLoading && <div style={{ color: "#A69C8D", fontSize: 13 }}>กำลังโหลด...</div>}
          {scheduleError && (
            <div style={{ color: "#B2555A", fontSize: 13 }}>โหลดตารางไม่สำเร็จ: {scheduleError}</div>
          )}
          {!scheduleLoading && !scheduleError && (
            <div className="ad-scrollrow" style={{ alignItems: "flex-start" }}>
              {scheduleByDay.map((day) => (
                <div
                  key={day.key}
                  style={{
                    minWidth: 170,
                    width: 170,
                    flexShrink: 0,
                    maxHeight: 520,
                    overflowY: "auto",
                    background: day.isToday ? "#231C14" : "transparent",
                    borderRadius: 8,
                    padding: day.isToday ? 8 : 0,
                    border: day.isToday ? "1px solid #3A332B" : "1px solid transparent",
                  }}
                >
                  <div style={{ color: day.isToday ? "#E0A458" : "#F2EDE4", fontSize: 13, fontWeight: 600 }}>
                    {day.weekday}
                    {day.isToday && " · วันนี้"}
                  </div>
                  <div style={{ color: "#6E6459", fontSize: 11, marginBottom: 8 }}>{day.dateLabel}</div>
                  {day.items.length === 0 ? (
                    <div style={{ color: "#6E6459", fontSize: 11 }}>ไม่มีตอนออก</div>
                  ) : (
                    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                      {day.items.map((s, i) => {
                        const inList = watchlist.some((w) => w.aniListId === s.media.id);
                        return (
                          <a
                            key={i}
                            href={anilistUrl(s.media.id)}
                            target="_blank"
                            rel="noopener noreferrer"
                            style={{
                              display: "flex",
                              gap: 6,
                              background: "#1F1B17",
                              border: inList ? "1px solid #E0A458" : "1px solid #2B251F",
                              borderRadius: 6,
                              padding: 6,
                              textDecoration: "none",
                            }}
                          >
                            <img
                              src={s.media.coverImage.medium}
                              alt={titleOf(s.media)}
                              style={{ width: 34, height: 46, objectFit: "cover", borderRadius: 4, flexShrink: 0 }}
                            />
                            <div style={{ minWidth: 0 }}>
                              <div
                                style={{
                                  color: "#F2EDE4",
                                  fontSize: 11,
                                  fontWeight: 500,
                                  lineHeight: 1.25,
                                  overflow: "hidden",
                                  textOverflow: "ellipsis",
                                  display: "-webkit-box",
                                  WebkitLineClamp: 2,
                                  WebkitBoxOrient: "vertical",
                                }}
                              >
                                {titleOf(s.media)}
                              </div>
                              <div style={{ color: "#E0A458", fontSize: 10, marginTop: 2 }}>EP{s.episode}</div>
                            </div>
                          </a>
                        );
                      })}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Stats */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
            gap: 12,
            marginBottom: 28,
          }}
        >
          <div className="ad-card" style={{ padding: 16 }}>
            <div style={{ fontSize: 12, color: "#A69C8D", marginBottom: 8 }}>สถานะการดู</div>
            <ResponsiveContainer width="100%" height={140}>
              <BarChart data={statusChartData} layout="vertical" margin={{ left: 0, right: 10 }}>
                <CartesianGrid stroke="#2B251F" horizontal={false} />
                <XAxis type="number" hide />
                <YAxis
                  type="category"
                  dataKey="label"
                  width={80}
                  tick={{ fontSize: 11, fill: "#A69C8D" }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  contentStyle={{ background: "#1F1B17", border: "1px solid #3A332B", fontSize: 12 }}
                  labelStyle={{ color: "#F2EDE4" }}
                />
                <Bar dataKey="count" radius={[0, 4, 4, 0]}>
                  {statusChartData.map((d, i) => (
                    <Cell key={i} fill={d.color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>

          <div className="ad-card" style={{ padding: 16 }}>
            <div style={{ fontSize: 12, color: "#A69C8D", marginBottom: 8 }}>แนวที่ดูบ่อย</div>
            {genreChartData.length === 0 ? (
              <div style={{ color: "#6E6459", fontSize: 12, padding: "20px 0" }}>ยังไม่มีข้อมูลแนว</div>
            ) : (
              <ResponsiveContainer width="100%" height={140}>
                <BarChart data={genreChartData} layout="vertical" margin={{ left: 0, right: 10 }}>
                  <CartesianGrid stroke="#2B251F" horizontal={false} />
                  <XAxis type="number" hide />
                  <YAxis
                    type="category"
                    dataKey="genre"
                    width={80}
                    tick={{ fontSize: 11, fill: "#A69C8D" }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    contentStyle={{ background: "#1F1B17", border: "1px solid #3A332B", fontSize: 12 }}
                    labelStyle={{ color: "#F2EDE4" }}
                  />
                  <Bar dataKey="count" fill="#4E8C8C" radius={[0, 4, 4, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>

          <div className="ad-card" style={{ padding: 16, display: "flex", flexDirection: "column", justifyContent: "center" }}>
            <div style={{ fontSize: 12, color: "#A69C8D" }}>คะแนนเฉลี่ยที่ให้</div>
            <div style={{ fontFamily: "'Fraunces', serif", fontSize: 32, color: "#E0A458", marginTop: 6 }}>
              {avgScore ?? "—"}
            </div>
            <div style={{ fontSize: 11, color: "#6E6459", marginTop: 2 }}>
              จาก {watchlist.filter((w) => w.myScore != null).length} เรื่องที่ให้คะแนน
            </div>
          </div>
        </div>

        {/* Watchlist */}
        <div>
          <div style={{ fontFamily: "'Fraunces', serif", fontSize: 18, color: "#F2EDE4", marginBottom: 10 }}>
            รายการของฉัน ({watchlist.length})
          </div>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 12 }}>
            <button
              className="ad-btn-ghost"
              style={
                statusFilter === "ALL"
                  ? { borderColor: "#E0A458", color: "#E0A458" }
                  : undefined
              }
              onClick={() => setStatusFilter("ALL")}
            >
              ทั้งหมด ({watchlist.length})
            </button>
            {Object.entries(STATUS).map(([key, s]) => {
              const count = watchlist.filter((w) => w.status === key).length;
              return (
                <button
                  key={key}
                  className="ad-btn-ghost"
                  style={statusFilter === key ? { borderColor: s.color, color: s.color } : undefined}
                  onClick={() => setStatusFilter(key)}
                >
                  {s.label} ({count})
                </button>
              );
            })}
          </div>
          {visibleWatchlist.length === 0 ? (
            <div style={{ color: "#6E6459", fontSize: 13 }}>
              {watchlist.length === 0
                ? "ยังไม่มีเรื่องในรายการ ลองค้นหาหรือเพิ่มจากเรื่องฮิตด้านบน"
                : "ไม่มีเรื่องในหมวดนี้"}
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              {visibleWatchlist.map((w) => (
                <div key={w.id} className="ad-ticket">
                  <img
                    src={w.cover}
                    alt={w.title}
                    style={{ width: 60, height: 84, objectFit: "cover", borderRadius: 6, flexShrink: 0 }}
                  />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8 }}>
                      <a
                        href={anilistUrl(w.aniListId)}
                        target="_blank"
                        rel="noopener noreferrer"
                        style={{ color: "#F2EDE4", fontSize: 14, fontWeight: 500, textDecoration: "none" }}
                      >
                        {w.title}
                      </a>
                      <button
                        onClick={() => removeEntry(w.id)}
                        style={{ background: "transparent", border: "none", color: "#6E6459", cursor: "pointer", fontSize: 12 }}
                      >
                        ลบ
                      </button>
                    </div>
                    <div style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 6, flexWrap: "wrap" }}>
                      <TicketBadge statusKey={w.status} />
                      <select
                        className="ad-select"
                        value={w.status}
                        onChange={(e) => updateEntry(w.id, { status: e.target.value })}
                      >
                        {Object.entries(STATUS).map(([key, s]) => (
                          <option key={key} value={key}>
                            {s.label}
                          </option>
                        ))}
                      </select>
                      {w.status === "WATCHING" && nextAiringMap[w.aniListId] && (
                        <span style={{ color: "#E0A458", fontSize: 11 }}>
                          ตอนต่อไป EP{nextAiringMap[w.aniListId].episode} ·{" "}
                          {formatTimeUntil(nextAiringMap[w.aniListId].timeUntilAiring)}
                        </span>
                      )}
                    </div>
                    <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 8 }}>
                      <button
                        className="ad-btn-ghost"
                        onClick={() => updateEntry(w.id, { watched: Math.max(0, w.watched - 1) })}
                      >
                        −
                      </button>
                      <span style={{ color: "#A69C8D", fontSize: 12, minWidth: 70, textAlign: "center" }}>
                        {w.watched} / {w.totalEpisodes ?? "?"} ตอน
                      </span>
                      <button
                        className="ad-btn-ghost"
                        onClick={() =>
                          updateEntry(w.id, {
                            watched: w.totalEpisodes ? Math.min(w.totalEpisodes, w.watched + 1) : w.watched + 1,
                          })
                        }
                      >
                        +
                      </button>
                      <div style={{ display: "flex", alignItems: "center", gap: 4, marginLeft: "auto" }}>
                        <span style={{ color: "#6E6459", fontSize: 11 }}>คะแนน</span>
                        <select
                          className="ad-select"
                          value={w.myScore ?? ""}
                          onChange={(e) =>
                            updateEntry(w.id, { myScore: e.target.value === "" ? null : Number(e.target.value) })
                          }
                        >
                          <option value="">—</option>
                          {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => (
                            <option key={n} value={n}>
                              {n}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
