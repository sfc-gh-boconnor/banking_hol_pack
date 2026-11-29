'use client';
// The case map: where the mention came from, where the candidate lives, their home branch and
// its 10-minute drive catchment, customer density in the hexagons around home, and scam victims
// nearby. Esri Light Gray tiles sit underneath when the app's external access integration lets
// the browser reach them; if a tile fails to load, the map is drawn from the Snowflake data alone.
import { useMemo, useState } from 'react';
import type { MapData } from '@/lib/data';
import { useElementWidth } from '@/components/use-element-width';

const TILE = (z: number, x: number, y: number) =>
  `https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/${z}/${y}/${x}`;

// Web Mercator, as a fraction of the world (0..1)
const mx = (lon: number) => (lon + 180) / 360;
const my = (lat: number) => {
  const s = Math.sin((lat * Math.PI) / 180);
  return 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI);
};

type Ring = [number, number][];
function rings(geojson: string | null): Ring[] {
  if (!geojson) return [];
  try {
    const g = JSON.parse(geojson);
    if (g.type === 'Polygon') return g.coordinates;
    if (g.type === 'MultiPolygon') return g.coordinates.flat();
  } catch { /* not a polygon */ }
  return [];
}

export function CaseMap({ data, height = 360 }: { data: MapData; height?: number }) {
  const [box, width] = useElementWidth();
  const [tilesFailed, setTilesFailed] = useState(false);
  const p = data.place;
  const W = Math.max(width, 280), H = height;

  const view = useMemo(() => {
    const pts: [number, number][] = [];
    if (p?.HOME_LAT != null && p.HOME_LON != null) pts.push([p.HOME_LON, p.HOME_LAT]);
    if (p?.MENTION_LAT != null && p.MENTION_LON != null) pts.push([p.MENTION_LON, p.MENTION_LAT]);
    if (p?.BRANCH_LAT != null && p.BRANCH_LON != null) pts.push([p.BRANCH_LON, p.BRANCH_LAT]);
    for (const r of rings(data.catchment)) pts.push(...r);
    for (const h of data.hexes) for (const r of rings(h.GEOJSON)) pts.push(...r);
    if (pts.length === 0) return null;
    const xs = pts.map(([lon]) => mx(lon)), ys = pts.map(([, lat]) => my(lat));
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    // fit with a margin, but never zoom in past street level for a single point
    const world = Math.min(0.82 * W / Math.max(x1 - x0, 1e-6), 0.82 * H / Math.max(y1 - y0, 1e-6), 256 * 2 ** 15);
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    const px = (lon: number, lat: number): [number, number] => [W / 2 + (mx(lon) - cx) * world, H / 2 + (my(lat) - cy) * world];
    const z = Math.max(0, Math.min(16, Math.floor(Math.log2(world / 256))));
    const n = 2 ** z, ts = world / n;
    const left = cx * world - W / 2, top = cy * world - H / 2;
    const tiles: { key: string; href: string; x: number; y: number; s: number }[] = [];
    for (let i = Math.floor(left / ts); i <= Math.floor((left + W) / ts); i++)
      for (let j = Math.floor(top / ts); j <= Math.floor((top + H) / ts); j++)
        if (j >= 0 && j < n) tiles.push({ key: `${z}/${i}/${j}`, href: TILE(z, ((i % n) + n) % n, j), x: i * ts - left, y: j * ts - top, s: ts });
    return { px, tiles };
  }, [p, data.catchment, data.hexes, W, H]);

  if (!p || !view) return <Empty height={H}>This mention has no location to show.</Empty>;
  const { px, tiles } = view;
  const path = (r: Ring) => 'M' + r.map(([lon, lat]) => px(lon, lat).map((v) => v.toFixed(1)).join(',')).join('L') + 'Z';
  const maxC = Math.max(1, ...data.hexes.map((h) => h.CUSTOMERS));
  const home = p.HOME_LAT != null && p.HOME_LON != null ? px(p.HOME_LON, p.HOME_LAT) : null;
  const town = p.MENTION_LAT != null && p.MENTION_LON != null ? px(p.MENTION_LON, p.MENTION_LAT) : null;
  const branch = p.BRANCH_LAT != null && p.BRANCH_LON != null ? px(p.BRANCH_LON, p.BRANCH_LAT) : null;

  return (
    <figure className="relative" ref={box}>
      <svg width={W} height={H} role="img" aria-label={`Map: mention in ${p.MENTION_TOWN}, candidate's home ${p.MENTION_TO_HOME_KM ?? '?'} km away, home branch ${p.HOME_BRANCH ?? 'unknown'}`}
        className="block rounded-md bg-[var(--map-paper)]">
        {!tilesFailed && tiles.map((t) => (
          <image key={t.key} href={t.href} x={t.x} y={t.y} width={t.s + 0.5} height={t.s + 0.5} onError={() => setTilesFailed(true)} />
        ))}
        {data.hexes.map((h) => rings(h.GEOJSON).map((r, k) => (
          <path key={h.H3 + k} d={path(r)} fill="var(--brand)" fillOpacity={0.06 + 0.5 * (h.CUSTOMERS / maxC)}
            stroke="var(--brand)" strokeOpacity={0.35} strokeWidth={0.6}>
            <title>{`${h.CUSTOMERS} customers live in this hexagon`}</title>
          </path>
        )))}
        {rings(data.catchment).map((r, k) => (
          <path key={'c' + k} d={path(r)} fill="none" stroke="var(--map-ink)" strokeWidth={1.6} strokeDasharray="5 4" />
        ))}
        {town && home && <line x1={town[0]} y1={town[1]} x2={home[0]} y2={home[1]} stroke="var(--signal)" strokeWidth={1.5} strokeDasharray="2 4" />}
        {data.neighbours.map((v, i) => {
          const [x, y] = px(v.LON, v.LAT);
          return <circle key={i} cx={x} cy={y} r={4} fill="var(--signal)" fillOpacity={0.75}><title>{`${v.LABEL}: scam victim nearby`}</title></circle>;
        })}
        {branch && <rect x={branch[0] - 6} y={branch[1] - 6} width={12} height={12} fill="var(--map-ink)" rx={2}><title>{p.HOME_BRANCH ?? 'Home branch'}</title></rect>}
        {home && <><circle cx={home[0]} cy={home[1]} r={10} fill="none" stroke="var(--brand-deep)" strokeWidth={3} /><circle cx={home[0]} cy={home[1]} r={3.5} fill="var(--brand-deep)" /></>}
        {town && <path d={`M${town[0]},${town[1] - 9}L${town[0] + 9},${town[1]}L${town[0]},${town[1] + 9}L${town[0] - 9},${town[1]}Z`} fill="var(--signal)" stroke="var(--paper)" strokeWidth={2}><title>{`Mention: ${p.MENTION_TOWN}`}</title></path>}
      </svg>
      <figcaption className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
        <Key swatch={<span className="inline-block size-2.5 rotate-45 bg-[var(--signal)]" />}>Mention: {p.MENTION_TOWN}</Key>
        <Key swatch={<span className="inline-block size-2.5 rounded-full border-2 border-[var(--brand-deep)]" />}>Candidate&rsquo;s home{p.MENTION_TO_HOME_KM != null && `, ${p.MENTION_TO_HOME_KM} km away`}</Key>
        <Key swatch={<span className="inline-block size-2.5 rounded-sm bg-[var(--map-ink)] ring-1 ring-foreground/50" />}>{p.HOME_BRANCH ?? 'Home branch'}{p.DRIVE_TO_BRANCH_MIN != null && ` (${p.DRIVE_TO_BRANCH_MIN} min drive)`}, 10-min catchment dashed</Key>
        {data.neighbours.length > 0 && <Key swatch={<span className="inline-block size-2.5 rounded-full bg-[var(--signal)]/75" />}>{data.neighbours.length} scam victims nearby</Key>}
        <span className="ml-auto">{tilesFailed ? 'Drawn from Snowflake data (no basemap on this account)' : 'Basemap: Esri'}</span>
      </figcaption>
    </figure>
  );
}

function Key({ swatch, children }: { swatch: React.ReactNode; children: React.ReactNode }) {
  return <span className="inline-flex items-center gap-1.5">{swatch}{children}</span>;
}

function Empty({ height, children }: { height: number; children: React.ReactNode }) {
  return <div style={{ height }} className="grid place-items-center rounded-md bg-[var(--map-paper)] text-sm text-[var(--map-ink)]">{children}</div>;
}
