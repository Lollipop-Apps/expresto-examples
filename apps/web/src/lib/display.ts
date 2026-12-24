export function formatStatusLabel(value: string): string {
  if (value === "implemented") {
    return "Implemented";
  }

  if (value === "planned") {
    return "Planned";
  }

  return value;
}

export function getFeatureShortCode(title: string): string {
  const words = title.split(/[^a-z0-9]+/i).filter(Boolean);

  if (words.length >= 2) {
    return `${words[0]?.slice(0, 1) ?? ""}${words[1]?.slice(0, 1) ?? ""}`.toUpperCase();
  }

  return title.replace(/\s+/g, "").slice(0, 2).toUpperCase();
}

export function getUserInitials(displayName: string): string {
  return displayName
    .split(" ")
    .map(part => part.slice(0, 1).toUpperCase())
    .join("")
    .slice(0, 2);
}
