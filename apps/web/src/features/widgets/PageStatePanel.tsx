type PageStatePanelProps = {
  body: string;
  tone?: "default" | "error" | "loading";
  title: string;
};

export function PageStatePanel({
  body,
  tone = "default",
  title
}: PageStatePanelProps) {
  return (
    <div className={`state-panel state-panel--${tone}`}>
      <strong>{title}</strong>
      <p>{body}</p>
    </div>
  );
}
