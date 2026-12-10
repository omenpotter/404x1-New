import React, { useEffect, useRef, useState } from 'react';

// The wallet sign-in dialog is only needed after the visitor asks for it, so it is kept out of the entry bundle.
// It owns no mount-time authentication or session logic (it only listens for `open_wallet_modal`), which is what makes
// this safe: nothing runs earlier than before, and the first open request is replayed once the dialog is mounted.
export default function WalletModalLoader() {
  const [Modal, setModal] = useState(null);
  const pending = useRef(false);
  const loading = useRef(false);

  useEffect(() => {
    const load = () => {
      if (loading.current) return;
      loading.current = true;
      import('@/components/WalletModal').then((m) => setModal(() => m.default)).catch(() => { loading.current = false; });
    };
    const onOpen = () => { if (!Modal) { pending.current = true; load(); } };
    window.addEventListener('open_wallet_modal', onOpen);
    const t = setTimeout(load, 4000); // warm the chunk once the page has settled
    return () => { window.removeEventListener('open_wallet_modal', onOpen); clearTimeout(t); };
  }, [Modal]);

  // Child effects (the dialog's own listener) run before this one, so the replay always finds it.
  useEffect(() => {
    if (Modal && pending.current) { pending.current = false; window.dispatchEvent(new Event('open_wallet_modal')); }
  }, [Modal]);

  return Modal ? <Modal /> : null;
}
