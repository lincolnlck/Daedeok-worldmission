"use client";
import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import L from "leaflet";
import "leaflet.markercluster";

export type MissionaryItem = {
  folderId: string;
  folderName: string;
  name: string;
  country: string;
  ministry: string;
  lat: number;
  lng: number;
  updatedAtMs?: number;
};

export default function WorldMap({
  items,
  onSelect,
}: {
  items: MissionaryItem[];
  onSelect: (m: MissionaryItem) => void;
}) {
  const router = useRouter();
  const host = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  useEffect(() => {
    const element = host.current!;
    const instance = L.map(element, {
      minZoom: 1,
      zoomControl: false,
      zoomAnimation: false,
    }).setView(
      [20, 30],
      2,
    );
    map.current = instance;
    L.control.zoom({ position: "bottomright" }).addTo(instance);
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      maxZoom: 19,
    }).addTo(instance);
    const resize = new ResizeObserver(() => instance.invalidateSize());
    resize.observe(element);
    return () => {
      resize.disconnect();
      instance.remove();
      map.current = null;
    };
  }, []);
  useEffect(() => {
    const instance = map.current!;
    const group = L.markerClusterGroup({
      animate: false,
      maxClusterRadius: 38,
      iconCreateFunction: (cluster) =>
        L.divIcon({
          className: "cluster",
          iconSize: [38, 38],
          html: String(cluster.getChildCount()),
        }),
    });
    const cutoff = Date.now() - 30 * 86400000;
    for (const item of items) {
      const popup = document.createElement("div");
      const title = document.createElement("strong");
      title.textContent = item.name + " · " + (item.country || "국가 미지정");
      const open = document.createElement("button");
      open.className = "primary";
      open.textContent = "기도편지 보기";
      open.onclick = () => router.push("/viewer/" + item.folderId);
      popup.append(title, open);
      const recent = (item.updatedAtMs ?? 0) >= cutoff;
      const marker = L.marker([item.lat, item.lng], {
        title: item.name,
        alt: item.name,
        icon: L.divIcon({
          className: "pin" + (recent ? " recent" : ""),
          iconSize: [24, 24],
        }),
      })
        .bindPopup(popup)
        .on("click", () => onSelect(item));
      group.addLayer(marker);
    }
    group.addTo(instance);
    if (items.length)
      instance.fitBounds(group.getBounds(), {
        padding: [28, 28],
        maxZoom: 7,
        animate: false,
      });
    return () => {
      instance.removeLayer(group);
    };
  }, [items, onSelect, router]);
  return (
    <div className="h-full w-full" ref={host} aria-label="세계 선교 지도" />
  );
}
