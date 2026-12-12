function PlaceholderList({ heading, items, muted = false }) {
  if (!items.length) return null;
  return (
    <div className={muted ? "placeholder-block muted-block" : "placeholder-block"}>
      <h4>{heading}</h4>
      <ul>
        {items.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
    </div>
  );
}

export default function ViewPlaceholder({ title, purpose, inputs = [], outputs = [], hooks = [] }) {
  return (
    <section className="card placeholder">
      <div className="placeholder-head">
        <span className="eyebrow">Coming next</span>
        <h2>{title}</h2>
        <p className="placeholder-purpose">{purpose}</p>
      </div>

      <div className="placeholder-grid">
        <PlaceholderList heading="What goes in" items={inputs} />
        <PlaceholderList heading="What you'll see" items={outputs} />
      </div>

      <PlaceholderList heading="Under the hood" items={hooks} muted />

      <p className="card-foot-note">
        This space is next in line — it builds right on top of the skill map and journey score in Overview.
      </p>
    </section>
  );
}
