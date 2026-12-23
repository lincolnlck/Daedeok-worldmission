"use client";

import { useEffect, useMemo, useState } from "react";
import Header, { Skeleton } from "../components/Header";
import { Star, Printer } from "lucide-react";
import Link from "next/link";
import { getCountryIso2 } from "@/app/data/countryIso2";
import { resolveCountryKey } from "@/app/data/countryAliases";
import { countryCenters } from "@/app/data/countryCenters";
import { matchMissionaryByName } from "@/app/lib/matchMissionaryByName";
import PrintControls from "@/app/components/PrintControls";
import type { PrayerListItem } from "@/app/api/prayer-list/route";

const MAIN_FAVORITES_KEY = "mission-prayer-favorites";
const PRAYER_LIST_FAVORITES_KEY = "mission-prayer-prayer-list-favorites";
const FONT_SIZE_STORAGE_KEY = "mission-prayer-favorites-font-size";
const MIN_FONT_SIZE = 12;
const MAX_FONT_SIZE = 28;
const DEFAULT_FONT_SIZE = 16;

type MissionaryFromApi = {
  folderId: string;
  folderName: string;
  name: string;
  country: string;
  ministry?: string;
  updatedAtMs?: number;
};

type FavoriteCard = {
  missionary: MissionaryFromApi | null;
  prayerItem: PrayerListItem | null;
};

import { fetchImages, type ImageItem } from "@/app/lib/imagesCache";
import { orderLetters } from "@/app/lib/letterOrder";

function getPrayerFavoriteKey(item: PrayerListItem): string {
  return `${item.name ?? ""}|${item.country ?? ""}`;
}

function readStoredArray(key: string): string[] {
  if (typeof window === "undefined") return [];

  try {
    const raw = localStorage.getItem(key);
    const parsed = raw ? (JSON.parse(raw) as string[]) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function readStoredFontSize(): number {
  if (typeof window === "undefined") return DEFAULT_FONT_SIZE;

  try {
    const saved = localStorage.getItem(FONT_SIZE_STORAGE_KEY);
    if (saved != null) {
      const parsed = parseInt(saved, 10);
      if (
        Number.isFinite(parsed) &&
        parsed >= MIN_FONT_SIZE &&
        parsed <= MAX_FONT_SIZE
      ) {
        return parsed;
      }
    }
  } catch {
    // ignore
  }

  return DEFAULT_FONT_SIZE;
}

export default function FavoritesPage() {
  const [missionaries, setMissionaries] = useState<MissionaryFromApi[]>([]);
  const [prayerData, setPrayerData] = useState<{
    success: boolean;
    items: PrayerListItem[];
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [mainFavIds, setMain] = useState<Set<string>>(
    () => new Set(readStoredArray(MAIN_FAVORITES_KEY)),
  );
  const [prayerFavKeys, setPrayer] = useState<Set<string>>(
    () => new Set(readStoredArray(PRAYER_LIST_FAVORITES_KEY)),
  );
  const [fontSizePx, setFontSizePx] = useState(readStoredFontSize);
  const [isPrinting, setIsPrinting] = useState(false);

  const [failed, setFailed] = useState(false);
  const [progress, setProgress] = useState("");
  useEffect(() => {
    Promise.all([
      fetch("/api/missionaries").then((r) => r.json()),
      fetch("/api/prayer-list").then((r) => r.json()),
    ])
      .then(([missionaryRes, prayerRes]) => {
        const list = Array.isArray(missionaryRes?.items)
          ? missionaryRes.items
          : [];
        setFailed(!Array.isArray(missionaryRes?.items) || !prayerRes?.success);
        setMissionaries(list);
        setPrayerData(
          prayerRes?.success && prayerRes?.items
            ? { success: true, items: prayerRes.items }
            : null,
        );
      })
      .catch(() => {
        setFailed(true);
        setMissionaries([]);
        setPrayerData(null);
      })
      .finally(() => setLoading(false));
  }, []);

  const missionaryForMatch = useMemo(
    () =>
      missionaries.map((missionary) => ({
        name: missionary.name,
        folderId: missionary.folderId,
      })),
    [missionaries],
  );

  const cards = useMemo(() => {
    const list: FavoriteCard[] = [];
    const byFolderId = new Map<string, FavoriteCard>();
    const prayerItems = prayerData?.items ?? [];

    for (const missionary of missionaries) {
      if (!mainFavIds.has(missionary.folderId)) continue;

      const prayerItem =
        prayerItems.find(
          (item) =>
            matchMissionaryByName(missionaryForMatch, item.name) ===
            missionary.folderId,
        ) ?? null;

      const card: FavoriteCard = { missionary, prayerItem };
      list.push(card);
      byFolderId.set(missionary.folderId, card);
    }

    for (const item of prayerItems) {
      if (!prayerFavKeys.has(getPrayerFavoriteKey(item))) continue;

      const folderId = matchMissionaryByName(missionaryForMatch, item.name);
      if (folderId && byFolderId.has(folderId)) {
        const existing = byFolderId.get(folderId);
        if (existing && !existing.prayerItem) existing.prayerItem = item;
        continue;
      }

      if (folderId) {
        const missionary =
          missionaries.find((entry) => entry.folderId === folderId) ?? null;
        if (missionary) {
          const card: FavoriteCard = { missionary, prayerItem: item };
          list.push(card);
          byFolderId.set(folderId, card);
          continue;
        }
      }

      list.push({ missionary: null, prayerItem: item });
    }

    list.sort((a, b) => {
      const nameA = a.missionary?.name ?? a.prayerItem?.name ?? "";
      const nameB = b.missionary?.name ?? b.prayerItem?.name ?? "";
      return nameA.localeCompare(nameB, "ko");
    });

    return list;
  }, [
    mainFavIds,
    missionaries,
    missionaryForMatch,
    prayerData?.items,
    prayerFavKeys,
  ]);

  const changeFontSize = (delta: number) => {
    setFontSizePx((prev) => {
      const next = Math.min(
        MAX_FONT_SIZE,
        Math.max(MIN_FONT_SIZE, prev + delta),
      );
      try {
        localStorage.setItem(FONT_SIZE_STORAGE_KEY, String(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  const handlePrint = async (options: {
    includePrayerList: boolean;
    includePrayerLetters: boolean;
    fontSize: number;
  }) => {
    if (!options.includePrayerList && !options.includePrayerLetters) {
      alert("인쇄할 내용을 선택해 주세요.");
      return;
    }

    setProgress("인쇄 자료 준비 중");
    setIsPrinting(true);

    try {
      const imageMap = new Map<string, ImageItem[]>();

      if (options.includePrayerLetters) {
        await Promise.all(
          cards.map(async (card) => {
            if (!card.missionary?.folderId) return;
            const id = card.missionary.folderId;
            const { images } = await fetchImages(id);
            imageMap.set(
              id,
              orderLetters(images).flatMap((group) => group.pages),
            );
          }),
        );
      }

      const styleId = "print-styles";
      let styleEl = document.getElementById(styleId);
      if (!styleEl) {
        styleEl = document.createElement("style");
        styleEl.id = styleId;
        document.head.appendChild(styleEl);
      }

      styleEl.textContent = `
        @media print {
          @page {size:A4; margin:12mm}
          body > *:not(.print-content) {
            display: none !important;
          }
          .print-content {
            display: block !important;
            font-size: ${options.fontSize}px !important;
            line-height: 1.6 !important;
          }
          .print-prayer-letter-image {
            page-break-after: always;
            break-after: page;
            width: 100%;
            height: 270mm; break-before:page;break-inside:avoid;
            display: flex;
            align-items: center;
            justify-content: center;
            margin: 0;
            padding: 0;
          }
          .print-prayer-letter-image:last-child {
            page-break-after: auto;
            break-after: auto;
          }
          .print-prayer-letter-image img {
            width: 100%;
            height: 100%;
            object-fit: contain;
            display: block;
          }
        }
      `;

      const printContent = document.createElement("div");
      printContent.className = "print-content";
      printContent.style.display = "none";

      for (const card of cards) {
        const missionary = card.missionary;
        const prayerItem = card.prayerItem;
        if (!missionary && !prayerItem) continue;

        const name = missionary?.name ?? prayerItem?.name ?? "(이름 없음)";
        const country = missionary?.country ?? prayerItem?.country ?? "";

        const cardDiv = document.createElement("div");
        cardDiv.style.marginBottom = "2rem";
        if (!options.includePrayerLetters)
          cardDiv.style.pageBreakInside = "avoid";

        if (options.includePrayerList || options.includePrayerLetters) {
          const nameDiv = document.createElement("div");
          nameDiv.style.fontWeight = "bold";
          nameDiv.style.marginBottom = "0.5rem";
          nameDiv.textContent = `${name}${country ? ` (${country})` : ""}`;
          cardDiv.appendChild(nameDiv);
        }

        if (options.includePrayerList && prayerItem?.prayerContent) {
          const prayerDiv = document.createElement("div");
          prayerDiv.style.marginBottom = "1rem";
          prayerDiv.style.whiteSpace = "pre-wrap";
          prayerDiv.textContent = prayerItem.prayerContent;
          cardDiv.appendChild(prayerDiv);
        }

        if (options.includePrayerLetters && missionary?.folderId) {
          const images = imageMap.get(missionary.folderId) ?? [];
          for (const image of images) {
            const imgDiv = document.createElement("div");
            imgDiv.className = "print-prayer-letter-image";

            const imgEl = document.createElement("img");
            imgEl.src = image.url.replace("sz=w2000", "sz=w4000");
            imgEl.alt = image.name || "기도편지";

            imgDiv.appendChild(imgEl);
            cardDiv.appendChild(imgDiv);
          }
        }

        printContent.appendChild(cardDiv);
      }

      document.body.appendChild(printContent);

      const images = printContent.querySelectorAll("img");
      let count = 0;
      if (images.length) setProgress("이미지 준비 중 0 / " + images.length);
      await Promise.all(
        Array.from(images).map((img) =>
          new Promise<void>((resolve) => {
            if (img.complete) {
              resolve();
            } else {
              img.onload = () => resolve();
              img.onerror = () => resolve();
            }
          }).then(() =>
            setProgress("이미지 준비 중 " + ++count + " / " + images.length),
          ),
        ),
      );

      if (
        Array.from(images).some((img) => !img.naturalWidth) &&
        !confirm("일부 이미지가 열리지 않았습니다. 나머지만 인쇄할까요?")
      ) {
        printContent.remove();
        styleEl.remove();
        setIsPrinting(false);
        return;
      }
      setTimeout(() => {
        window.print();
        setTimeout(() => {
          printContent.remove();
          styleEl?.remove();
          setIsPrinting(false);
        }, 100);
      }, 100);
    } catch {
      alert("인쇄 자료를 불러오지 못했습니다. 다시 시도해 주세요.");
      setIsPrinting(false);
    }
  };

  function remove(card: FavoriteCard) {
    const id = card.missionary?.folderId;
    const main = new Set(mainFavIds);
    const prayers = new Set(prayerFavKeys);
    if (id) {
      main.delete(id);
      for (const item of prayerData?.items ?? []) {
        if (matchMissionaryByName(missionaryForMatch, item.name) === id)
          prayers.delete(getPrayerFavoriteKey(item));
      }
    }
    if (card.prayerItem) prayers.delete(getPrayerFavoriteKey(card.prayerItem));
    try {
      localStorage.setItem(MAIN_FAVORITES_KEY, JSON.stringify([...main]));
      localStorage.setItem(
        PRAYER_LIST_FAVORITES_KEY,
        JSON.stringify([...prayers]),
      );
      setMain(main);
      setPrayer(prayers);
    } catch {
      alert("즐겨찾기를 저장할 수 없습니다.");
    }
  }

  return (
    <>
      <Header />
      <main className="paper">
        <h1>즐겨찾기</h1>
        <p>
          선교지도와 기도제목에서 별표로 저장한 선교사님의 소식을 모았습니다.
        </p>
        {failed && (
          <button className="retry" onClick={() => location.reload()}>
            일부 자료를 불러오지 못했습니다. 다시 시도
          </button>
        )}
        {loading ? (
          <Skeleton />
        ) : !cards.length ? (
          <div className="empty">
            저장한 항목이 없습니다.
            <Link className="primary" href="/">
              선교사 찾기
            </Link>
          </div>
        ) : (
          <>
            <div className="tools">
              <strong>총 {cards.length}명</strong>
              <div className="tabs">
                <button
                  disabled={fontSizePx <= MIN_FONT_SIZE}
                  onClick={() => changeFontSize(-1)}
                >
                  가 −
                </button>
                {fontSizePx}px
                <button
                  disabled={fontSizePx >= MAX_FONT_SIZE}
                  onClick={() => changeFontSize(1)}
                >
                  가 +
                </button>
              </div>
            </div>
            <details>
              <summary>
                <Printer size={19} /> 인쇄 설정 및 인쇄
              </summary>
              <PrintControls onPrint={handlePrint} isPrinting={isPrinting} />
              {isPrinting && <p role="status">{progress}</p>}
            </details>
            {cards.map((card) => {
              const { missionary: m, prayerItem: p } = card;
              const name = m?.name ?? p?.name;
              const country = m?.country ?? p?.country ?? "";
              const flag = getCountryIso2(
                resolveCountryKey(country, countryCenters),
              );
              return (
                <article key={m?.folderId ?? getPrayerFavoriteKey(p!)}>
                  <div className="row">
                    <button
                      className="star"
                      aria-pressed="true"
                      aria-label={name + " 즐겨찾기 해제"}
                      onClick={() => {
                        if (confirm(name + " 즐겨찾기를 해제할까요?"))
                          remove(card);
                      }}
                    >
                      <Star />
                    </button>
                    <span
                      className={
                        country.trim() === "C국"
                          ? "redFlag"
                          : flag
                            ? "fi fi-" + flag
                            : ""
                      }
                    />
                    <div className="grow">
                      <b>{name}</b>
                      <small>{country}</small>
                    </div>
                    {m && (
                      <Link className="letter" href={"/viewer/" + m.folderId}>
                        기도편지 보기
                      </Link>
                    )}
                  </div>
                  {p?.prayerContent && (
                    <div className="prayer" style={{ fontSize: fontSizePx }}>
                      {p.prayerContent}
                      {p.reference && <small>참고 · {p.reference}</small>}
                    </div>
                  )}
                  {!m && (
                    <p className="p-4">연결된 기도편지 폴더가 없습니다.</p>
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
