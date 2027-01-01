import type { Place } from "@snow/shared";
import { useEffect, useState } from "react";
import type { Unit } from "@/lib/format";
import { tap } from "@/lib/haptics";
import { pageLink } from "@/lib/kit";
import { HERE, isHere, type Spot } from "@/lib/location";
import { amount, depthAt } from "@/lib/snowmap";
import { save } from "@/lib/store";

/** Millimetres of snow on the ground at a place. Undefined outside the lower 48, or if it doesn't load. */
export function useGround(place: Place | null | undefined): number | undefined {
  const [got, setGot] = useState<{ lat: number; lon: number; mm: number }>();
  const { lat, lon } = place ?? {};
  useEffect(() => {
    if (lat === undefined || lon === undefined) return;
    let old = false;
    depthAt(lat, lon).then((mm) => !old && mm !== null && setGot({ lat, lon, mm }), () => {});
    return () => { old = true; };
  }, [lat, lon]);
  return got && got.lat === lat && got.lon === lon ? got.mm : undefined;
}

/** A link to a place on the snow map. The visitor's own location goes through this tab's storage, not the address. */
export function toMap(place: Spot) {
  const { lat, lon, name } = place, own = isHere(place);
  const query = `?${new URLSearchParams({ spot: `${lat},${lon}`, name })}`;
  return {
    href: pageLink("map") + (own ? "" : query),
    onClick: () => {
      tap();
      if (own) save("map", { query, home: { lat, lon } }, true);
    },
  };
}

/** The way to the snow map from the forecast: a window onto it, with how deep the snow is here. */
export function MapCard({ place, mm, unit }: { place: Place; mm: number; unit: Unit }) {
  return (
    <section className="band mapcard">
      <a className="wrap" {...toMap(place)}>
        <span><b>{mm ? `${amount(mm, unit)} on the ground` : "No snow on the ground"}</b>See the snowpack around {place.name === HERE ? "you" : place.name} in 3D</span>
      </a>
    </section>
  );
}
