import { EditorialList } from "@/features/catalog/editorial-list";
import type { LocationResponse } from "@/features/locations/types";

type Props = { locations: LocationResponse[]; selectedLocationId: string | null; deletePendingLocationId: string | null; scrollKey?: string | null; onEditLocation: (location: LocationResponse) => void; onDeleteLocation: (location: LocationResponse) => void };
export function LocationsList({ locations, selectedLocationId, deletePendingLocationId, scrollKey = null, onEditLocation, onDeleteLocation }: Props) {
  return <EditorialList entries={locations} label="localizações" selectedId={selectedLocationId} deletingId={deletePendingLocationId} scrollKey={scrollKey} onSelect={onEditLocation} onDelete={onDeleteLocation} />;
}
