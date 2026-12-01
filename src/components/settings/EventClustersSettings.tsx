import { Switch } from "@/components/ui/switch";
import { SettingGroup, SettingRow } from "@/components/settings/SettingRow";
import { useEventClusters, useSetClusterStatus } from "@/hooks/useEventClusters";

/** The feed's event groups, each on or off. Off = dismissed (never suggested again); on = featured. */
export function EventClustersSettings({ topicId }: { topicId: string }) {
  const { data } = useEventClusters(topicId);
  const set = useSetClusterStatus(topicId);
  const decided = (data ?? []).filter((c) => c.status !== "suggested");
  if (!decided.length) return null;
  return (
    <SettingGroup title="Event groups">
      {decided.map((c) => (
        <SettingRow key={c.id} id={`cluster-${c.id}`} label={c.name}>
          <Switch id={`cluster-${c.id}`} aria-label={c.name} checked={c.status === "active"}
            onCheckedChange={(on) => void set(c.id, on ? "active" : "dismissed")} />
        </SettingRow>
      ))}
    </SettingGroup>
  );
}
