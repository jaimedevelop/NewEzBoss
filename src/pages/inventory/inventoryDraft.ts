import { useLayoutEffect, useMemo, useRef } from 'react';
import { useAuthContext } from '../../contexts/AuthContext';

type Kind = 'product' | 'tool' | 'equipment' | 'labor';
type Item = { id?: string } | null | undefined;
type Draft<T> = { item: T | null; form: Record<string, unknown>; title?: string };

function useDraftKey(kind: Kind) {
  const { currentUser, membershipId } = useAuthContext();
  return currentUser?.uid
    ? JSON.stringify(['inventory-draft-v1', currentUser.uid, membershipId, kind])
    : null;
}

function read<T extends Item>(key: string): Draft<T> | null {
  try {
    const draft = JSON.parse(sessionStorage.getItem(key) || 'null');
    if (typeof draft?.form?.name !== 'string' || (draft.item !== null &&
      (!draft.item || typeof draft.item !== 'object' || Array.isArray(draft.item)))) return null;
    return draft;
  } catch {
    return null;
  }
}

// Keep the original item for update IDs and metadata that isn't editable in the form.
export function useResumeInventory<T extends Item>(kind: Kind, open: (item: T | null, title?: string) => void) {
  const key = useDraftKey(kind);
  const checked = useRef<string | null>(null);
  useLayoutEffect(() => {
    if (!key || checked.current === key) return;
    checked.current = key;
    const draft = read<T>(key);
    if (draft) open(draft.item, draft.title);
  }, [key, open]);
}

export function useInitialDraft(kind: Kind, enabled: boolean, id?: string) {
  const key = useDraftKey(kind);
  return useMemo(() => {
    const draft = enabled && key ? read(key) : null;
    return draft && draft.item?.id === id ? draft.form : undefined;
  }, [key, enabled, id]);
}

export function useInventoryDraft(kind: Kind, item: Item, form: object, dirty: boolean, title?: string) {
  const key = useDraftKey(kind);
  const finished = useRef(false);
  useLayoutEffect(() => {
    if (!key || !dirty || finished.current) return;
    try {
      sessionStorage.setItem(key, JSON.stringify({ item: item ?? null, form, title }));
    } catch {
      console.warn('Browser storage unavailable. Inventory changes may be lost on refresh.');
    }
  }, [key, item, form, dirty, title]);

  return () => {
    finished.current = true;
    try {
      if (key) sessionStorage.removeItem(key);
    } catch {
      console.warn('Could not clear the inventory draft.');
    }
  };
}
