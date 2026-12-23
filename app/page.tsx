"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { countryCenters } from "./data/countryCenters";
import { resolveCountryKey, customRegionCenters } from "./data/countryAliases";
import { getCountryIso2 } from "./data/countryIso2";
import Header from "./components/Header";
import { SearchBox, Skeleton } from "./components/Header";
import {
  Star,
  ChevronRight,
  Maximize2,
  Minimize2,
  Mail,
  X,
} from "lucide-react";
import Link from "next/link";
import { useSyncExternalStore } from "react";
import {
  clearAllCachedImages,
  fetchImages,
  type ImageItem,
} from "./lib/imagesCache";

type ApiItem = {
  folderId: string;
  folderName: string;
  name: string;
  country: string;
  ministry: string;
  updatedAtMs?: number;
};

type MissionaryItem = ApiItem & { lat: number; lng: number };

const WorldMap = dynamic(() => import("./components/WorldMap"), { ssr: false });

const SIDEBAR_WIDTH_KEY = "mission-prayer-sidebar-width";
const FAVORITES_KEY = "mission-prayer-favorites";
const CACHE_KEY = "mission-prayer-missionaries";
const DEFAULT_SIDEBAR_WIDTH = 420;

function jitter(lat: number, lng: number, key: string) {
  let hash = 0;
  for (let i = 0; i < key.length; i += 1) {
    hash = (hash * 31 + key.charCodeAt(i)) % 100000;
  }

  const r1 = (hash % 1000) / 1000;
  const r2 = ((hash / 1000) % 1000) / 1000;
  return { lat: lat + (r1 - 0.5) * 0.6, lng: lng + (r2 - 0.5) * 0.6 };
}

function readSidebarWidth(): number {
  if (typeof window === "undefined") return DEFAULT_SIDEBAR_WIDTH;

  try {
    const raw = localStorage.getItem(SIDEBAR_WIDTH_KEY);
    const parsed = raw ? parseInt(raw, 10) : NaN;
    if (Number.isFinite(parsed) && parsed >= 280 && parsed <= 700) {
      return parsed;
    }
  } catch {
    // ignore
  }

  return DEFAULT_SIDEBAR_WIDTH;
}

function readFavoriteIds(): Set<string> {
  if (typeof window === "undefined") return new Set();

  try {
    const raw = localStorage.getItem(FAVORITES_KEY);
    const parsed = raw ? (JSON.parse(raw) as string[]) : [];
    return new Set(Array.isArray(parsed) ? parsed : []);
  } catch {
    return new Set();
  }
}

function readCachedMissionaries(): ApiItem[] {
  if (typeof window === "undefined") return [];

  try {
    const raw = sessionStorage.getItem(CACHE_KEY);
    if (!raw) return [];

    const cached = JSON.parse(raw) as { items?: ApiItem[] };
    return Array.isArray(cached.items) ? cached.items : [];
  } catch {
    return [];
  }
}

const subscribe = () => () => {};
function readView() {
  const defaults = {
    query: "",
    country: "",
    sort: "name" as "name" | "country" | "updated",
    limit: 50,
    scroll: 0,
  };
  try {
    return {
      ...defaults,
      ...JSON.parse(sessionStorage.getItem("mission-view") || "{}"),
    } as typeof defaults;
  } catch {
    return defaults;
  }
}

function formatUpdatedLabel(timestampMs: number): string {
  const date = new Date(timestampMs);
  return `${date.getMonth() + 1}월 ${date.getDate()}일`;
}

function formatShortDate(timestampMs: number): string {
  const date = new Date(timestampMs);
  return `${date.getMonth() + 1}.${String(date.getDate()).padStart(2, "0")}`;
}

export default function Home() {
  const ready = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
  return ready ? (
    <HomeContent />
  ) : (
    <>
      <Header />
      <Skeleton />
    </>
  );
}

function HomeContent() {
  const [view] = useState(readView);
  const [limit, setLimit] = useState(view.limit);
  const [full, setFull] = useState(false);
  const [error, setError] = useState(false);
  const [notice, setNotice] = useState("");
  const panel = useRef<HTMLElement>(null);
  const [items, setItems] = useState<ApiItem[]>(readCachedMissionaries);
  const [selected, setSelected] = useState<MissionaryItem | null>(null);
  const [images, setImages] = useState<ImageItem[]>([]);
  const [loadingItems, setLoadingItems] = useState(items.length === 0);
  const [loadingImages, setLoadingImages] = useState(false);
  const [query, setQuery] = useState(view.query);
  const [selectedCountry, setSelectedCountry] = useState(view.country);
  const [sortBy, setSortBy] = useState<"name" | "country" | "updated">(
    view.sort,
  );
  const [sidebarWidth, setSidebarWidth] = useState(readSidebarWidth);
  const [favoriteIds, setFavoriteIds] = useState(readFavoriteIds);
  const [latestNoticeIndex, setLatestNoticeIndex] = useState(0);
  const [referenceNow] = useState(() => Date.now());

  const isResizingRef = useRef(false);
  const lastWidthRef = useRef(sidebarWidth);

  useEffect(() => {
    const element = panel.current!;
    element.scrollTop = view.scroll;
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") setFull(false);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [view]);

  useEffect(() => {
    const save = () => {
      try {
        sessionStorage.setItem(
          "mission-view",
          JSON.stringify({
            query,
            country: selectedCountry,
            sort: sortBy,
            limit,
            scroll: panel.current?.scrollTop ?? 0,
          }),
        );
      } catch {}
    };
    save();
    const element = panel.current!;
    element.addEventListener("scroll", save);
    return () => element.removeEventListener("scroll", save);
  }, [query, selectedCountry, sortBy, limit]);

  const [revision, setRevision] = useState(0);
  function refresh() {
    clearAllCachedImages();
    try {
      sessionStorage.removeItem(CACHE_KEY);
    } catch {}
    setSelected(null);
    setError(false);
    setNotice("");
    setLoadingItems(true);
    setRevision((v) => v + 1);
  }
  useEffect(() => {
    const controller = new AbortController();
    const url = revision
      ? "/api/missionaries?refresh=1&_=" + Date.now()
      : "/api/missionaries";
    fetch(url, { cache: "no-store", signal: controller.signal })
      .then((res) => res.json())
      .then((data) => {
        if (!Array.isArray(data?.items)) throw Error();
        if (controller.signal.aborted) return;
        setItems(data.items);
        try {
          sessionStorage.setItem(
            CACHE_KEY,
            JSON.stringify({ items: data.items }),
          );
        } catch {}
        if (revision) setNotice("목록을 갱신하고 기도편지 캐시를 비웠습니다.");
      })
      .catch(() => {
        if (!controller.signal.aborted) setError(true);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoadingItems(false);
      });
    return () => controller.abort();
  }, [revision]);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(""), 3500);
    return () => clearTimeout(timer);
  }, [notice]);

  useEffect(() => {
    if (!selected) return;

    let cancelled = false;

    fetchImages(selected.folderId)
      .then(({ images: nextImages }) => {
        if (!cancelled) setImages(nextImages);
      })
      .catch((err) => {
        if (!cancelled) {
          console.error("Failed to load images:", err);
          setImages([]);
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingImages(false);
      });

    return () => {
      cancelled = true;
    };
  }, [selected]);

  const startResize = useCallback(() => {
    isResizingRef.current = true;

    const onMove = (event: MouseEvent) => {
      const width = Math.min(700, Math.max(280, event.clientX));
      lastWidthRef.current = width;
      setSidebarWidth(width);
    };

    const onUp = () => {
      isResizingRef.current = false;
      document.body.style.cursor = "";
      document.body.style.userSelect = "";

      try {
        localStorage.setItem(SIDEBAR_WIDTH_KEY, String(lastWidthRef.current));
      } catch {
        // ignore
      }

      document.removeEventListener("mousemove", onMove);
      document.removeEventListener("mouseup", onUp);
    };

    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";
    document.addEventListener("mousemove", onMove);
    document.addEventListener("mouseup", onUp);
  }, []);

  const toggleFavorite = useCallback(
    (folderId: string, event: React.MouseEvent) => {
      event.preventDefault();
      event.stopPropagation();

      setFavoriteIds((prev) => {
        const next = new Set(prev);
        if (next.has(folderId)) next.delete(folderId);
        else next.add(folderId);

        try {
          localStorage.setItem(FAVORITES_KEY, JSON.stringify([...next]));
        } catch {
          // ignore
        }

        return next;
      });
    },
    [],
  );

  const handleSelectMissionary = useCallback((missionary: MissionaryItem) => {
    setSelected({ ...missionary });
    setLoadingImages(true);
  }, []);

  const mapped = useMemo<MissionaryItem[]>(() => {
    return items.map((item) => {
      const key = resolveCountryKey(item.country, countryCenters);
      const center = countryCenters[key] ??
        customRegionCenters[key] ?? { lat: 20, lng: 0 };
      const adjusted = jitter(center.lat, center.lng, item.folderName);
      return { ...item, lat: adjusted.lat, lng: adjusted.lng };
    });
  }, [items]);

  const countries = useMemo(() => {
    const countrySet = new Set(
      mapped.map((item) => item.country).filter(Boolean),
    );
    return Array.from(countrySet).sort();
  }, [mapped]);

  const filtered = useMemo(() => {
    const keyword = query.trim().toLowerCase();

    return mapped.filter((item) => {
      const matchesKeyword =
        !keyword ||
        (item.name + item.country + item.ministry + item.folderName)
          .toLowerCase()
          .includes(keyword);
      const matchesCountry =
        !selectedCountry || item.country === selectedCountry;
      return matchesKeyword && matchesCountry;
    });
  }, [mapped, query, selectedCountry]);

  const filteredWithFavoritesFirst = useMemo(() => {
    const compare = (a: MissionaryItem, b: MissionaryItem) => {
      if (sortBy === "country") {
        const countryCompare = (a.country || "").localeCompare(
          b.country || "",
          "ko",
        );
        return countryCompare !== 0
          ? countryCompare
          : (a.name || "").localeCompare(b.name || "", "ko");
      }

      if (sortBy === "updated") {
        return (b.updatedAtMs ?? 0) - (a.updatedAtMs ?? 0);
      }

      return (a.name || "").localeCompare(b.name || "", "ko");
    };

    const favorites: MissionaryItem[] = [];
    const others: MissionaryItem[] = [];

    for (const item of filtered) {
      if (favoriteIds.has(item.folderId)) favorites.push(item);
      else others.push(item);
    }

    return [...favorites.sort(compare), ...others.sort(compare)];
  }, [favoriteIds, filtered, sortBy]);

  const stats = useMemo(() => {
    const uniqueCountries = new Set(
      mapped.map((item) => item.country).filter(Boolean),
    );
    return {
      totalMissionaries: mapped.length,
      totalCountries: uniqueCountries.size,
      visibleCount: filtered.length,
    };
  }, [filtered.length, mapped]);

  const latestUpdatesList = useMemo(() => {
    const cutoff = referenceNow - 30 * 24 * 60 * 60 * 1000;

    return mapped
      .filter((item) => (item.updatedAtMs ?? 0) >= cutoff)
      .sort((a, b) => (b.updatedAtMs ?? 0) - (a.updatedAtMs ?? 0))
      .map((missionary) => ({
        missionary,
        dateLabel: formatUpdatedLabel(missionary.updatedAtMs ?? 0),
      }));
  }, [mapped, referenceNow]);

  useEffect(() => {
    if (latestUpdatesList.length <= 1) return;

    const timer = setInterval(() => {
      setLatestNoticeIndex((prev) => (prev + 1) % latestUpdatesList.length);
    }, 8000);

    return () => clearInterval(timer);
  }, [latestUpdatesList.length]);

  const latest =
    latestUpdatesList[latestNoticeIndex % latestUpdatesList.length];
  const rows = filteredWithFavoritesFirst.slice(0, limit);
  return (
    <div className="home">
      <Header refresh={refresh} busy={loadingItems} />
      <main
        className="workspace"
        style={{ "--width": sidebarWidth + "px" } as React.CSSProperties}
      >
        <section className={"atlas" + (full ? " expanded" : "")}>
          <WorldMap items={filtered} onSelect={handleSelectMissionary} />
          <button className="expand" onClick={() => setFull(!full)}>
            {full ? <Minimize2 /> : <Maximize2 />}
            {full ? "닫기" : "지도 확대"}
          </button>
          <div className="legend">
            <i />
            최근 30일 <i />
            협력선교사
          </div>
          {selected && !full && (
            <div className="mapInfo">
              <Link href={"/viewer/" + selected.folderId}>
                <strong>
                  {selected.name} · {selected.country}
                </strong>{" "}
                {selected.ministry}
                <small>
                  {loadingImages
                    ? "확인 중"
                    : images.length
                      ? "기도편지 " + images.length + "장 보기"
                      : "등록된 기도편지가 없습니다"}
                </small>
              </Link>
              <button onClick={() => setSelected(null)} aria-label="선택 해제">
                <X />
              </button>
            </div>
          )}
        </section>
        <div
          className="divider"
          role="separator"
          aria-label="목록 너비 조절"
          onMouseDown={startResize}
        />
        <aside ref={panel}>
          <div className="summary">
            <h1>협력선교사</h1>
            <span>
              {stats.totalCountries}개국 · {stats.totalMissionaries}명
            </span>
          </div>
          {latest && (
            <Link
              className="latest"
              href={"/viewer/" + latest.missionary.folderId}
            >
              <Mail />
              <div>
                <small>최근 업데이트 · {latest.dateLabel}</small>
                <b>{latest.missionary.name} 선교사님의 기도편지</b>
              </div>
              <ChevronRight />
            </Link>
          )}
          <div className="filters">
            <SearchBox
              value={query}
              change={(v) => {
                setQuery(v);
                setLimit(50);
              }}
            />
            <div className="tools">
              <select
                aria-label="국가 선택"
                value={selectedCountry}
                onChange={(e) => {
                  setSelectedCountry(e.target.value);
                  setLimit(50);
                }}
              >
                <option value="">전체 국가</option>
                {countries.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
              <div className="tabs">
                {(["name", "country", "updated"] as const).map((v, i) => (
                  <button
                    key={v}
                    aria-pressed={sortBy === v}
                    onClick={() => setSortBy(v)}
                  >
                    {["이름순", "국가순", "최신순"][i]}
                  </button>
                ))}
              </div>
            </div>
          </div>
          {error && (
            <button className="retry" onClick={refresh}>
              목록 갱신 실패 · 다시 시도
            </button>
          )}
          {loadingItems && !items.length ? (
            <Skeleton />
          ) : !rows.length ? (
            <p className="empty">검색 결과가 없습니다.</p>
          ) : (
            rows.map((m, i) => {
              const fav = favoriteIds.has(m.folderId);
              const flag = getCountryIso2(
                resolveCountryKey(m.country, countryCenters),
              );
              return (
                <div key={m.folderId}>
                  {(i === 0 ||
                    fav !== favoriteIds.has(rows[i - 1].folderId)) && (
                    <h3>
                      {fav ? "즐겨찾기" : "선교사 목록"} ·{" "}
                      {
                        filtered.filter(
                          (x) => favoriteIds.has(x.folderId) === fav,
                        ).length
                      }
                      명
                    </h3>
                  )}
                  <div
                    className={
                      "row" +
                      (selected?.folderId === m.folderId ? " active" : "")
                    }
                  >
                    <button
                      className="star"
                      aria-label={m.name + " 즐겨찾기"}
                      aria-pressed={fav}
                      onClick={(e) => toggleFavorite(m.folderId, e)}
                    >
                      <Star />
                    </button>
                    <Link href={"/viewer/" + m.folderId}>
                      <span
                        className={
                          m.country?.trim() === "C국"
                            ? "redFlag"
                            : flag
                              ? "fi fi-" + flag
                              : ""
                        }
                      />
                      <div className="grow">
                        <b>{m.name} 선교사</b>
                        <small>{m.country || "국가 미지정"}</small>
                      </div>
                      {(m.updatedAtMs ?? 0) >= referenceNow - 30 * 86400000 && (
                        <em>NEW</em>
                      )}
                      <small>
                        {m.updatedAtMs ? formatShortDate(m.updatedAtMs) : "-"}
                      </small>
                      <ChevronRight size={16} />
                    </Link>
                  </div>
                </div>
              );
            })
          )}
          {filtered.length > limit && (
            <button className="more" onClick={() => setLimit(limit + 50)}>
              더보기 ({limit} / {filtered.length})
            </button>
          )}
        </aside>
      </main>
      {notice && (
        <div role="status" className="toast">
          {notice}
        </div>
      )}
    </div>
  );
}
