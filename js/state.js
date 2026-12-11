let pages = [], past = [], future = [], uid = 0;
const subs = new Set();
const emit = () => subs.forEach(f => f());

export const S = { get pages() { return pages; }, cur: 0, sel: new Set(), selecting: false, scope: 'one' };
export const mk = blob => ({ id: ++uid, blob, url: URL.createObjectURL(blob) });
export const onChange = f => subs.add(f);
export const canUndo = () => past.length > 0;
export const canRedo = () => future.length > 0;

export function commit(next) {
  past.push(pages); if (past.length > 50) past.shift();
  future = []; pages = next; emit();
}
export function undo() { if (!past.length) return; future.push(pages); pages = past.pop(); emit(); }
export function redo() { if (!future.length) return; past.push(pages); pages = future.pop(); emit(); }
