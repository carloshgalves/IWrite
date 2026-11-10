import { EditorialList } from "@/features/catalog/editorial-list";
import type { CharacterResponse } from "@/features/characters/types";
import type { ItemResponse } from "@/features/items/types";

type Props = { items: ItemResponse[]; characters: CharacterResponse[]; selectedItemId: string | null; deletePendingItemId: string | null; scrollKey?: string | null; onEditItem: (item: ItemResponse) => void; onDeleteItem: (item: ItemResponse) => void };
export function ItemsList({ items, characters, selectedItemId, deletePendingItemId, scrollKey = null, onEditItem, onDeleteItem }: Props) {
  return <EditorialList entries={items} label="itens" selectedId={selectedItemId} deletingId={deletePendingItemId} scrollKey={scrollKey} contextual={item => item.currentOwnerCharacterId ? characters.find(character => character.id === item.currentOwnerCharacterId)?.name ?? "Dono não encontrado" : null} onSelect={onEditItem} onDelete={onDeleteItem} />;
}
