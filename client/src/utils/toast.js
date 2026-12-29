// client/src/utils/toast.js
// toast('Saved') or toast('It failed', 'error') from anywhere. Shown by <Toaster />.

const listeners = new Set();
let nextId = 1;

export const onToast = (listener) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export default function toast(message, type = 'success') {
  const item = { id: nextId++, message, type };
  listeners.forEach((listener) => listener(item));
}
