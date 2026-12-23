"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Header, { SearchBox, Skeleton } from "../components/Header";
import { Star, ChevronDown } from "lucide-react";
import Link from "next/link";
import { getCountryIso2 } from "@/app/data/countryIso2";
import { resolveCountryKey } from "@/app/data/countryAliases";
import { countryCenters } from "@/app/data/countryCenters";
import { matchMissionaryByName } from "@/app/lib/matchMissionaryByName";
import type { PrayerListItem } from "@/app/api/prayer-list/route";

type MissionaryItem = { name: string; folderId: string };

const PRAYER_LIST_FAVORITES_KEY = "mission-prayer-prayer-list-favorites";

function getFavoriteKey(item: PrayerListItem): string {
  return `${item.name ?? ""}|${item.country ?? ""}`;
}

function readFavoriteKeys(): Set<string> {
  if (typeof window === "undefined") return new Set();

  try {
    const raw = localStorage.getItem(PRAYER_LIST_FAVORITES_KEY);
    const arr = raw ? (JSON.parse(raw) as string[]) : [];
    return new Set(Array.isArray(arr) ? arr : []);
  } catch {
    return new Set();
  }
}

export default function PrayerListPage() {
  const [data, setData] = useState<{
    success: boolean;
    items: PrayerListItem[];
    fileName?: string;
    error?: string;
  } | null>(null);
  const [missionaries, setMissionaries] = useState<MissionaryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(new Set<number>());
  const [query, setQuery] = useState("");
  const [size, setSize] = useState(17);
  const [target, setTarget] = useState<string | null>(null);
  const [retry, setRetry] = useState(0);
  const [sortBy, setSortBy] = useState<"default" | "name" | "country">(
    "default",
  );
  const [favoriteKeys, setFavoriteKeys] = useState(readFavoriteKeys);

  const toggleFavorite = useCallback((key: string, e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setFavoriteKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      try {
        localStorage.setItem(
          PRAYER_LIST_FAVORITES_KEY,
          JSON.stringify([...next]),
        );
      } catch {
        // ignore
      }
      return next;
    });
  }, []);

  useEffect(() => {
    Promise.all([
      fetch(retry ? "/api/prayer-list?refresh=1" : "/api/prayer-list").then(
        (res) => res.json(),
      ),
      fetch("/api/missionaries").then((res) => res.json()),
    ])
      .then(([prayerData, missionaryData]) => {
        setData(prayerData);
        const list = Array.isArray(missionaryData?.items)
          ? missionaryData.items
          : [];
        const folder = new URLSearchParams(window.location.search).get(
          "folder",
        );
        if (folder) {
          const matching =
            (prayerData.items as PrayerListItem[] | undefined)?.filter(
              (item) => matchMissionaryByName(list, item.name) === folder,
            ) ?? [];
          setTarget(folder);
          setOpen(new Set(matching.map((item) => item.order)));
        }
        setMissionaries(
          list.map((missionary: { name?: string; folderId?: string }) => ({
            name: missionary.name ?? "",
            folderId: missionary.folderId ?? "",
          })),
        );
      })
      .catch((err) => {
        console.error(err);
        setData({ success: false, items: [], error: String(err) });
      })
      .finally(() => setLoading(false));
  }, [retry]);

  const sortedItems = useMemo(() => {
    const items = data?.success && data.items ? [...data.items] : [];

    if (sortBy === "name") {
      items.sort((a, b) => (a.name || "").localeCompare(b.name || "", "ko"));
    } else if (sortBy === "country") {
      items.sort((a, b) => {
        const countryCompare = (a.country || "").localeCompare(
          b.country || "",
          "ko",
        );
        return countryCompare !== 0
          ? countryCompare
          : (a.name || "").localeCompare(b.name || "", "ko");
      });
    }

    return items;
  }, [data, sortBy]);

  const displayItems = useMemo(() => {
    const favoriteMatched: PrayerListItem[] = [];
    const favoriteUnmatched: PrayerListItem[] = [];
    const otherMatched: PrayerListItem[] = [];
    const otherUnmatched: PrayerListItem[] = [];

    for (const item of sortedItems) {
      const isFavorite = favoriteKeys.has(getFavoriteKey(item));
      const matched = !!matchMissionaryByName(missionaries, item.name);

      if (isFavorite && matched) favoriteMatched.push(item);
      else if (isFavorite) favoriteUnmatched.push(item);
      else if (matched) otherMatched.push(item);
      else otherUnmatched.push(item);
    }

    return [
      ...favoriteMatched,
      ...favoriteUnmatched,
      ...otherMatched,
      ...otherUnmatched,
    ];
  }, [favoriteKeys, missionaries, sortedItems]);

  const results = displayItems.filter(
    (item) =>
      (!target || matchMissionaryByName(missionaries, item.name) === target) &&
      [item.name, item.country, item.prayerContent]
        .join(" ")
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  const expanded = results.every((item) => open.has(item.order));
  return (
    <>
      <Header />
      <main className="paper">
        <h1>선교사를 위한 기도제목</h1>
        <p>
          선교사님이 보내주신 기도제목입니다. 작성 시기는 선교사님마다 다릅니다.
        </p>
        {target && (
          <button
            className="more"
            onClick={() => {
              setTarget(null);
              setQuery("");
              window.history.replaceState(null, "", "/prayer-list");
            }}
          >
            전체 기도제목 보기
          </button>
        )}
        {loading ? (
          <Skeleton />
        ) : !data?.success ? (
          <button
            className="retry"
            onClick={() => {
              setLoading(true);
              setRetry((v) => v + 1);
            }}
          >
            불러오기 실패 · 다시 시도
          </button>
        ) : (
          <>
            {data.fileName && <small>파일 · {data.fileName}</small>}
            <div className="filters">
              <SearchBox value={query} change={setQuery} />
              <div className="tools">
                <div className="tabs">
                  {(["default", "name", "country"] as const).map((v, i) => (
                    <button
                      key={v}
                      aria-pressed={sortBy === v}
                      onClick={() => setSortBy(v)}
                    >
                      {["기본순", "이름순", "국가순"][i]}
                    </button>
                  ))}
                </div>
                <div className="tabs">
                  <button
                    disabled={size <= 14}
                    onClick={() => setSize(size - 1)}
                  >
                    가 −
                  </button>
                  <button
                    disabled={size >= 28}
                    onClick={() => setSize(size + 1)}
                  >
                    가 +
                  </button>
                </div>
              </div>
            </div>
            <div className="tools">
              <strong>{results.length}개 기도제목</strong>
              {!!results.length && (
                <button
                  onClick={() =>
                    setOpen(
                      new Set(
                        expanded ? [] : results.map((item) => item.order),
                      ),
                    )
                  }
                >
                  전체 {expanded ? "접기" : "펼치기"}
                </button>
              )}
            </div>
            {!results.length && (
              <p className="empty">
                {query
                  ? "검색 결과가 없습니다."
                  : "등록된 기도제목이 없습니다."}
              </p>
            )}
            {results.map((item) => {
              const key = getFavoriteKey(item);
              const folder = matchMissionaryByName(missionaries, item.name);
              const flag = getCountryIso2(
                resolveCountryKey(item.country, countryCenters),
              );
              const shown = open.has(item.order);
              return (
                <article key={item.order + key}>
                  <div className="row">
                    <button
                      className="star"
                      aria-pressed={favoriteKeys.has(key)}
                      aria-label={item.name + " 즐겨찾기"}
                      onClick={(e) => toggleFavorite(key, e)}
                    >
                      <Star />
                    </button>
                    <button
                      className="entry"
                      aria-expanded={shown}
                      onClick={() => {
                        const next = new Set(open);
                        if (shown) next.delete(item.order);
                        else next.add(item.order);
                        setOpen(next);
                      }}
                    >
                      <span
                        className={
                          item.country?.trim() === "C국"
                            ? "redFlag"
                            : flag
                              ? "fi fi-" + flag
                              : ""
                        }
                      />
                      <span className="grow">
                        <b>
                          {item.order}. {item.name}
                        </b>
                        <small>
                          {[item.country, item.reference]
                            .filter(Boolean)
                            .join(" · ")}
                        </small>
                      </span>
                      <ChevronDown
                        size={18}
                        className={shown ? "rotate-180" : ""}
                      />
                    </button>
                    {folder && (
                      <Link className="letter" href={"/viewer/" + folder}>
                        기도편지
                      </Link>
                    )}
                  </div>
                  {shown && (
                    <div className="prayer" style={{ fontSize: size }}>
                      {item.prayerContent || "등록된 기도제목이 없습니다."}
                    </div>
                  )}
                </article>
              );
            })}
          </>
        )}
      </main>
    </>
  );
}
