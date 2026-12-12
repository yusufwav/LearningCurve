function PlaceholderList({ heading, items }) {
  if (!items.length) return null;
  return (
    <div>
      <h4>{heading}</h4>
      <ul>{items.map((i) => <li key={i}>{i}</li>)}</ul>
    </div>
  );
}

export default function ViewPlaceholder({ title, purpose, inputs = [], outputs = [], hooks = [] }) {
  return (
    <section className="card placeholder">
      <h2>{title}</h2>
      <p>{purpose}</p>
      <PlaceholderList heading="Inputs" items={inputs} />
      <PlaceholderList heading="Outputs" items={outputs} />
      <PlaceholderList heading="Proposed wiring points" items={hooks} />
      <p className="hint">Foundation only — this view is built next, on top of the profile/scoring layer in Overview.</p>
    </section>
  );
}
