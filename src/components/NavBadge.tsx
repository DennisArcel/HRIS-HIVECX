/**
 * Small red counter pill for sidebar links.
 * Pass the number from totalMissingDocs(sb). Renders nothing when count is 0.
 */
export function NavBadge({ count }: { count: number }) {
  if (!count || count <= 0) return null;
  return (
    <span
      aria-label={`${count} missing documents`}
      title={`${count} missing documents`}
      style={{
        marginLeft: "auto",
        minWidth: 20,
        height: 20,
        padding: "0 6px",
        borderRadius: 999,
        background: "#ef4444",
        color: "#fff",
        fontSize: 11.5,
        fontWeight: 700,
        lineHeight: 1,
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      {count > 99 ? "99+" : count}
    </span>
  );
}