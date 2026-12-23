"use client";

/* eslint-disable @next/next/no-img-element */

import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Minus,
  Plus,
  RotateCcw,
  Star,
  Printer,
  Archive,
  BookOpen,
} from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { fetchImages, type ImageItem } from "@/app/lib/imagesCache";

import { orderLetters } from "@/app/lib/letterOrder";

type ViewerImage = ImageItem & { issueKey: string; label: string };

export default function ImageViewerPage() {
  const { folderId } = useParams<{ folderId: string }>();
  return <Mailbox key={folderId} folderId={folderId} />;
}

const favoriteKey = "mission-prayer-favorites";
function favorites(): string[] {
  const data = JSON.parse(localStorage.getItem(favoriteKey) || "[]");
  return Array.isArray(data) ? data : [];
}

function Mailbox({ folderId }: { folderId: string }) {
  const router = useRouter();
  const [past, setPast] = useState(false);
  const [issue, setIssue] = useState<string | null>(null);
  const [attempt, retry] = useState(0);
  const [favorite, setFavorite] = useState(() => {
    try {
      return favorites().includes(folderId);
    } catch {
      return false;
    }
  });
  function toggle() {
    try {
      const ids = new Set(favorites());
      if (favorite) ids.delete(folderId);
      else ids.add(folderId);
      localStorage.setItem(favoriteKey, JSON.stringify([...ids]));
      setFavorite(!favorite);
    } catch {
      alert("즐겨찾기를 저장할 수 없습니다.");
    }
  }
  const back = useCallback(() => {
    if (issue !== null) setIssue(null);
    else if (past) setPast(false);
    else if (window.history.length > 1) router.back();
    else router.push("/");
  }, [issue, past, router]);
  function switchTab(value: boolean) {
    setIssue(null);
    setPast(value);
  }
  const tabs = (
    <nav className="mailTabs" aria-label="편지 선택">
      <button aria-pressed={!past} onClick={() => switchTab(false)}>
        최신 기도편지
      </button>
      <button aria-pressed={past} onClick={() => switchTab(true)}>
        <Archive size={16} />
        지난 편지
      </button>
      <button
        aria-label={favorite ? "즐겨찾기 해제" : "즐겨찾기 추가"}
        aria-pressed={favorite}
        onClick={toggle}
      >
        <Star size={19} fill={favorite ? "#f5bf50" : "none"} />
      </button>
    </nav>
  );
  return (
    <MailboxContent
      key={String(past) + attempt}
      {...{ folderId, past, issue, setIssue, tabs, back }}
      retry={() => {
        setIssue(null);
        retry((v) => v + 1);
      }}
      actions={
        <div className="mailActions">
          <Link href={"/prayer-list?folder=" + encodeURIComponent(folderId)}>
            <BookOpen size={16} />
            기도제목 보기
          </Link>
          <button onClick={() => switchTab(true)}>
            {past ? "보관함으로" : "지난 편지 보기"}
          </button>
          <button onClick={toggle}>
            {favorite ? "즐겨찾기 해제" : "즐겨찾기 추가"}
          </button>
        </div>
      }
    />
  );
}

type MailProps = {
  folderId: string;
  past: boolean;
  issue: string | null;
  setIssue: (key: string | null) => void;
  tabs: React.ReactNode;
  actions: React.ReactNode;
  back: () => void;
  retry: () => void;
};

function MailboxContent({
  folderId,
  past,
  issue,
  setIssue,
  tabs,
  actions,
  back,
  retry,
}: MailProps) {
  const [box, setBox] = useState<{
    name: string;
    groups: ReturnType<typeof orderLetters<ImageItem>>;
  }>();
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    Promise.all([
      fetchImages(folderId, past),
      fetch("/api/missionaries")
        .then((r) => r.json())
        .catch(() => null),
    ])
      .then(([data, list]) => {
        if (!active) return;
        const m = list?.items?.find(
          (entry: { folderId: string }) => entry.folderId === folderId,
        );
        setBox({
          name: m?.name || m?.folderName || "기도편지",
          groups: orderLetters(data.images),
        });
      })
      .catch((err) => {
        if (active)
          setError(
            err.message === "archive_unavailable"
              ? "지난 편지 보관함 연결을 확인해 주세요."
              : "기도편지를 불러오지 못했습니다.",
          );
      });
    return () => {
      active = false;
    };
  }, [folderId, past]);
  const reading = box && box.groups.length > 0 && (!past || issue !== null);
  useEffect(() => {
    if (reading) return;
    function escape(event: KeyboardEvent) {
      if (event.key === "Escape") back();
    }
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, [reading, back]);
  if (reading) {
    const groups = past
      ? box.groups.filter((g) => g.key === issue)
      : box.groups;
    const images = groups.flatMap(({ key, label, pages }) =>
      pages.map((file) => ({ ...file, issueKey: key, label })),
    );
    if (images.length)
      return (
        <Viewer
          key={issue ?? "current"}
          name={box.name}
          {...{ images, back, tabs, actions, past }}
        />
      );
  }
  return (
    <main className="viewer">
      <header>
        <button onClick={back} aria-label="돌아가기">
          <ArrowLeft />
        </button>
        <b>{box?.name || "기도편지"}</b>
      </header>
      {tabs}
      <section className="archiveList">
        {error ? (
          <div role="alert">
            {error} <button onClick={retry}>다시 시도</button>
          </div>
        ) : !box ? (
          <p role="status">기도편지를 불러오는 중…</p>
        ) : !box.groups.length ? (
          <div className="empty">
            {past
              ? "보관된 지난 편지가 없습니다."
              : "현재 등록된 최신 편지가 없습니다."}
            {!past && actions}
          </div>
        ) : (
          <>
            <h1>지난 기도편지 · {box.groups.length}편</h1>
            {box.groups.map(({ key, label, pages }) => (
              <button key={key} onClick={() => setIssue(key)}>
                <img
                  alt=""
                  loading="lazy"
                  src={pages[0].url.replace("sz=w2000", "sz=w200")}
                />
                <span>
                  {label} 기도편지
                  <small>
                    {pages.length}페이지 · {pages[0].name}
                  </small>
                </span>
                <ChevronRight />
              </button>
            ))}
          </>
        )}
      </section>
    </main>
  );
}

function Viewer({
  images,
  name,
  back,
  tabs,
  actions,
  past,
}: Pick<MailProps, "back" | "tabs" | "actions" | "past"> & {
  images: ViewerImage[];
  name: string;
}) {
  const [printing, setPrinting] = useState(false);
  async function printIssue() {
    setPrinting(true);
    const sheet = document.createElement("section");
    sheet.className = "issuePrint";
    document.body.appendChild(sheet);
    try {
      await Promise.all(
        images.map((file) => {
          const img = new Image();
          img.src = file.url;
          sheet.appendChild(img);
          return img.decode();
        }),
      );
      window.print();
    } catch {
      alert("이미지를 준비하지 못했습니다. 다시 시도해 주세요.");
    } finally {
      sheet.remove();
      setPrinting(false);
    }
  }
  const [index, setIndex] = useState(0);
  const [hidden, setHidden] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const points = useRef(new Map<number, { x: number; y: number }>());
  const start = useRef({
    x: 0,
    y: 0,
    dx: 0,
    dy: 0,
    distance: 0,
    scale: 1,
    pinch: false,
  });
  const tap = useRef<ReturnType<typeof setTimeout> | null>(null);
  const strip = useRef<HTMLDivElement>(null);
  const count = images.length;
  const resize = useCallback((scale: number) => {
    setZoom(Math.max(1, Math.min(5, scale)));
    if (scale <= 1) setOffset({ x: 0, y: 0 });
  }, []);
  const go = useCallback(
    (i: number) => {
      if (i < 0 || i >= count) return;
      resize(1);
      setIndex(i);
    },
    [count, resize],
  );
  useEffect(
    () => () => {
      if (tap.current) clearTimeout(tap.current);
    },
    [],
  );
  useEffect(() => {
    strip.current
      ?.querySelector('[aria-current="page"]')
      ?.scrollIntoView({ block: "nearest", inline: "center" });
    for (const i of [index - 1, index + 1]) {
      const item = images?.[i];
      if (item) new Image().src = item.url;
    }
  }, [images, index, hidden]);
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (e.key === "Escape") back();
      if (e.key === "ArrowLeft") go(index - 1);
      if (e.key === "ArrowRight") go(index + 1);
      if (e.key === "+" || e.key === "=") resize(zoom + 0.5);
      if (e.key === "-") resize(zoom - 0.5);
      if (e.key === "0") resize(1);
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [back, go, index, resize, zoom]);

  const item = images[index];
  function distance() {
    const [a, b] = points.current.values();
    return b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  }
  return (
    <main className="viewer">
      {!hidden && (
        <header>
          <button onClick={back} aria-label="돌아가기">
            <ArrowLeft />
          </button>
          <div className="grow">
            <b>{name}</b>
            <small className="truncate" title={item.name}>
              {item.label} · {item.name}
            </small>
          </div>
          {past && (
            <button
              disabled={printing}
              onClick={printIssue}
              aria-label="이 편지 인쇄"
            >
              <Printer size={18} />
              {printing ? "준비 중" : "인쇄"}
            </button>
          )}
          {index + 1} / {count}
        </header>
      )}
      {!hidden && tabs}
      <div
        className="stage"
        onWheel={(e) => resize(zoom + (e.deltaY < 0 ? 0.25 : -0.25))}
        onPointerDown={(e) => {
          if (e.target instanceof HTMLButtonElement) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          points.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
          start.current = {
            x: e.clientX,
            y: e.clientY,
            dx: offset.x,
            dy: offset.y,
            distance: distance(),
            scale: zoom,
            pinch: points.current.size > 1,
          };
        }}
        onPointerMove={(e) => {
          if (!points.current.has(e.pointerId)) return;
          points.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
          const g = start.current;
          if (g.pinch) {
            if (points.current.size === 2 && g.distance)
              resize((g.scale * distance()) / g.distance);
          } else if (zoom > 1) {
            const bound = (v: number, size: number) =>
              Math.sign(v) * Math.min(Math.abs(v), (size * (zoom - 1)) / 2);
            setOffset({
              x: bound(g.dx + e.clientX - g.x, e.currentTarget.clientWidth),
              y: bound(g.dy + e.clientY - g.y, e.currentTarget.clientHeight),
            });
          }
        }}
        onPointerCancel={() => points.current.clear()}
        onPointerUp={(e) => {
          if (!points.current.delete(e.pointerId) || start.current.pinch)
            return;
          const dx = e.clientX - start.current.x,
            dy = e.clientY - start.current.y;
          if (zoom === 1 && Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy))
            go(index + (dx < 0 ? 1 : -1));
          else if (Math.hypot(dx, dy) < 10) {
            if (tap.current) {
              clearTimeout(tap.current);
              tap.current = null;
              resize(zoom === 1 ? 2 : 1);
            } else
              tap.current = setTimeout(() => {
                setHidden((v) => !v);
                tap.current = null;
              }, 280);
          }
        }}
      >
        <Slide
          key={item.fileId}
          image={item}
          transform={
            "translate(" +
            offset.x +
            "px," +
            offset.y +
            "px) scale(" +
            zoom +
            ")"
          }
        />
      </div>
      {!hidden && (
        <footer>
          {index === count - 1 && actions}
          <div className="controls">
            <button onClick={() => go(index - 1)} disabled={!index}>
              <ChevronLeft />
              이전
            </button>
            <button
              onClick={() => resize(zoom - 0.5)}
              disabled={zoom <= 1}
              aria-label="축소"
            >
              <Minus />
            </button>
            <button onClick={() => resize(1)} aria-label="원래 크기">
              {Math.round(zoom * 100)}%
            </button>
            <button
              onClick={() => resize(zoom + 0.5)}
              disabled={zoom >= 5}
              aria-label="확대"
            >
              <Plus />
            </button>
            <button
              onClick={() => go(index + 1)}
              disabled={index === count - 1}
            >
              다음
              <ChevronRight />
            </button>
          </div>
          <div className="strip" ref={strip}>
            {images.map((img, i) => (
              <div key={img.fileId}>
                {(!i || images[i - 1].issueKey !== img.issueKey) && (
                  <small>{img.label}</small>
                )}
                <button
                  aria-current={index === i ? "page" : undefined}
                  onClick={() => go(i)}
                >
                  <img
                    loading="lazy"
                    src={img.url.replace("sz=w2000", "sz=w160")}
                    alt={i + 1 + "페이지"}
                  />
                </button>
              </div>
            ))}
          </div>
        </footer>
      )}
    </main>
  );
}

function Slide({ image, transform }: { image: ImageItem; transform: string }) {
  const [status, setStatus] = useState("loading");
  const [attempt, setAttempt] = useState(0);
  return (
    <>
      {status === "loading" && <span role="status">이미지 불러오는 중…</span>}
      {status === "error" && (
        <button
          onClick={() => {
            setStatus("loading");
            setAttempt((a) => a + 1);
          }}
        >
          <RotateCcw className="pointer-events-none" /> 다시 시도
        </button>
      )}
      <img
        key={attempt}
        draggable={false}
        style={{
          transform,
          visibility: status === "ready" ? "visible" : "hidden",
        }}
        src={image.url}
        alt={image.name}
        onLoad={() => setStatus("ready")}
        onError={() => setStatus("error")}
      />
    </>
  );
}
