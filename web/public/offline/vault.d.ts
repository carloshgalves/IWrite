export type OfflineScene = {
  scope: string; sceneId: string; bookId: string; title: string; contentText: string;
  contentRevision: number; capabilities: string[]; validatedAt: string; expiresAt: string;
};
export type Validation = { scope: string | null; epoch: string | null; invalidation?: string | null; snapshotId?: string | null; startedAt: number; startedMono: number };
export type OfflineReading = { scene: OfflineScene | null; reason: string; deadline?: number };
export const OFFLINE_CHANGED: string;
export function adoptOfflineScope(scope: string | null): void;
export function suspendOfflineWorkingSet(): void;
export function invalidateOfflineWorkingSet(): Promise<void>;
export function beginOfflineValidation(scope?: string): Validation;
export function rejectOfflineValidation(token: Validation): void;
export function saveOfflineScene(scene: OfflineScene, token: Validation, password: string): Promise<boolean>;
export function openOfflineScene(password: string): Promise<OfflineReading>;
export function checkOfflineReading(reading: OfflineReading, checkpoint?: boolean): boolean;
