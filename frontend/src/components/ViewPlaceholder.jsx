export default function ViewPlaceholder({ title, purpose, inputs = [], outputs = [], hooks = [] }) {
  const List = ({ heading, items }) =>
    items.length ? (
      <div>
        <h4>{heading}</h4>
        <ul>{items.map((i) => <li key={i}>{i}</li>)}</ul>
      </div>
    ) : null;

  return (
    <section className="card placeholder">
      <h2>{title}</h2>
      <p>{purpose}</p>
      <List heading="Inputs" items={inputs} />
      <List heading="Outputs" items={outputs} />
      <List heading="Proposed wiring points" items={hooks} />
      <p className="hint">Foundation only — this view is built next, on top of the profile/scoring layer in Overview.</p>
    </section>
  );
}
