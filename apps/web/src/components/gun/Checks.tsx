import type { Check } from "./run";

/** A tick list with a count of what's left. It never blocks: some checks may not apply to someone's gear. */
export default function Checks({ list, done, onTick }: { list: Check[]; done: string[]; onTick: (id: string) => void }) {
  const left = list.filter((c) => !done.includes(c.id)).length;
  return (
    <>
      <ul className="gun-checks">
        {list.map((c) => (
          <li key={c.id}>
            <label>
              <input type="checkbox" checked={done.includes(c.id)} onChange={() => onTick(c.id)} />
              <span><b>{c.text}</b><small>{c.why}</small></span>
            </label>
          </li>
        ))}
      </ul>
      <p className="gun-left" aria-live="polite">{left ? `${left} still to check` : "All checked. You’re ready."}</p>
    </>
  );
}
