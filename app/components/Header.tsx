"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Globe2,
  Map,
  BookOpen,
  Star,
  Search,
  X,
  RefreshCw,
} from "lucide-react";

const links = [
  { href: "/", name: "선교지도", Icon: Map },
  { href: "/prayer-list", name: "기도제목", Icon: BookOpen },
  { href: "/favorites", name: "즐겨찾기", Icon: Star },
];

export default function Header({
  refresh,
  busy,
}: {
  refresh?: () => void;
  busy?: boolean;
}) {
  const path = usePathname();
  return (
    <header className="mast">
      <Link href="/" className="brand">
        <Globe2 size={32} />
        대덕교회 <span>협력선교사 기도편지</span>
      </Link>
      <nav>
        {links.map(({ href, name, Icon }) => (
          <Link
            key={href}
            href={href}
            aria-current={path === href ? "page" : undefined}
          >
            <Icon size={19} />
            {name}
          </Link>
        ))}
      </nav>
      {refresh && (
        <button
          className="refresh"
          disabled={busy}
          onClick={refresh}
          aria-label="새로고침"
          title="선교사 목록 갱신 및 기도편지 캐시 삭제"
        >
          <RefreshCw size={19} className={busy ? "animate-spin" : ""} />
        </button>
      )}
    </header>
  );
}

export function SearchBox({
  value,
  change,
}: {
  value: string;
  change: (value: string) => void;
}) {
  return (
    <label className="search">
      <Search size={19} />
      <input
        aria-label="선교사 이름 또는 국가 검색"
        placeholder="선교사 이름 또는 국가 검색"
        value={value}
        onChange={(e) => change(e.target.value)}
      />
      {value && (
        <button
          type="button"
          aria-label="검색어 지우기"
          onClick={() => change("")}
        >
          <X size={18} />
        </button>
      )}
    </label>
  );
}

export function Skeleton() {
  return (
    <div role="status" aria-label="불러오는 중" className="skeleton">
      {[1, 2, 3, 4].map((i) => (
        <div key={i} />
      ))}
    </div>
  );
}
