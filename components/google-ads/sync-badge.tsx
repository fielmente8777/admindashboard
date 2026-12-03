import { Badge } from "@/components/ui/badge";
import type { GoogleAdsLink } from "@/lib/api/google-ads-api";

const when = (iso: string) => new Date(iso).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });

/** Where an account's sync stands: queued, running, done (when) or failed (why). */
export function SyncBadge({ link }: { link: Pick<GoogleAdsLink, "lastSync" | "lastSyncedAt"> }) {
  const s = link.lastSync;
  if (!s) return <span className="text-xs text-muted-foreground">not synced yet</span>;
  if (s.status === "queued" || s.status === "running") {
    return (
      <Badge variant="outline" className="border-sky-200 bg-sky-50 text-sky-800">
        {s.status === "queued" ? "waiting to sync" : "syncing…"}
      </Badge>
    );
  }
  if (s.status === "failed") {
    return (
      <div className="max-w-xs">
        <Badge variant="outline" className="border-red-200 bg-red-50 text-red-800">
          sync failed
        </Badge>
        {link.lastSyncedAt && <p className="mt-0.5 text-[11px] text-muted-foreground">last good {when(link.lastSyncedAt)}</p>}
      </div>
    );
  }
  return (
    <div>
      <Badge variant="outline" className="border-emerald-200 bg-emerald-50 text-emerald-800">
        synced
      </Badge>
      <p className="mt-0.5 text-[11px] text-muted-foreground">{when(s.at)}</p>
    </div>
  );
}
