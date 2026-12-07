import React, { useState, useEffect, useRef } from 'react';
import { createPageUrl } from '@/utils';
import { base44 } from '@/api/base44Client';
import { toast } from 'sonner';
import { getSessionToken } from '@/lib/auth';
import { safeImageSrc } from '@/lib/images';

function getUser() {
  try { return JSON.parse(localStorage.getItem('404x1_user') || 'null'); } catch { return null; }
}

const ROLE_COLORS = { member: '#82998b', trusted: '#4fe3ff', moderator: '#ffb020', admin: '#ff4560', superuser: '#a974ff' };
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const EMOJI_LIST = ['😂','😍','🔥','💯','🚀','😎','👀','💀','🤣','😭','👏','🎉','💪','🙏','❤️','⚡','🌙','👑','🤝','💎'];

export default function Chat() {
  const [user, setUser]               = useState(null);
  const [messages, setMessages]       = useState([]);
  const [input, setInput]             = useState('');
  const [replyTo, setReplyTo]         = useState(null);
  const [loading, setLoading]         = useState(true);
  const [onlineCount, setOnlineCount] = useState(0);
  const [pinnedMsg, setPinnedMsg]     = useState(null);
  const [typingUsers, setTypingUsers] = useState([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [showSearch, setShowSearch]   = useState(false);
  const [sending, setSending]         = useState(false);
  const [imageFile, setImageFile]     = useState(null);
  const [imagePreview, setImagePreview] = useState('');
  const [uploading, setUploading]     = useState(false);
  const [contextMenu, setContextMenu] = useState(null);
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [reactionPicker, setReactionPicker] = useState(null); // { msgId, x, y }
  const [tipModal, setTipModal]       = useState(null); // { playerId, username }
  const [tipAmount, setTipAmount]     = useState('');
  // Human verification
  const [showVerification, setShowVerification] = useState(false);
  const [verifyChallenge, setVerifyChallenge]   = useState(null);
  const [verifyAnswer, setVerifyAnswer]         = useState('');
  const [verifyLoading, setVerifyLoading]       = useState(false);
  const [verifyError, setVerifyError]           = useState('');

  const bottomRef      = useRef(null);
  const inputRef       = useRef(null);
  const typingTimerRef = useRef(null);
  const fileInputRef   = useRef(null);

  useEffect(() => {
    const u = getUser();
    setUser(u);
    const onAuth = () => setUser(getUser());
    window.addEventListener('userAuthChanged', onAuth);
    return () => window.removeEventListener('userAuthChanged', onAuth);
  }, []);

  useEffect(() => {
    const close = () => { setContextMenu(null); setShowEmojiPicker(false); setReactionPicker(null); };
    document.addEventListener('click', close);
    return () => document.removeEventListener('click', close);
  }, []);

  useEffect(() => {
    fetchMessages();
    const unsub = base44.entities.Message.subscribe((event) => {
      if (event.type === 'create') {
        setMessages(prev => {
          if (prev.find(m => m.id === event.id)) return prev;
          const msg = { ...event.data, player_id: event.data.player_id || event.data.playerId || event.player_id };
          return [...prev, msg];
        });
      } else if (event.type === 'update') {
        setMessages(prev => prev.map(m => m.id === event.id ? { ...m, ...event.data } : m));
      } else if (event.type === 'delete') {
        setMessages(prev => prev.filter(m => m.id !== event.id));
      }
    });
    const metaPoll = setInterval(() => { if (!document.hidden) fetchMeta(); }, 5000); // a hidden tab does not poll
    return () => { unsub(); clearInterval(metaPoll); };
  }, []);

  useEffect(() => {
    if (!loading) bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  const fetchMessages = async () => {
    try {
      const u = getUser();
      const res = await base44.functions.invoke('chatHistory', { limit: 100, offset: 0, session_token: getSessionToken() });
      const data = res.data;
      if (data.success) {
        setMessages(data.messages || []);
        setOnlineCount(data.online_count || 0);
        setPinnedMsg(data.pinned_message || null);
        setTypingUsers((data.typing_users || []).filter(n => n !== (u?.username || u?.chat_username)));
      }
    } catch {}
    setLoading(false);
  };

  const fetchMeta = async () => {
    try {
      const u = getUser();
      // Ping last_seen so this user counts in the online count
      if (u?.id) base44.functions.invoke('chatTyping', { session_token: getSessionToken() }).catch(() => {});
      const res = await base44.functions.invoke('chatHistory', { limit: 1, offset: 0, session_token: getSessionToken() });
      const data = res.data;
      if (data.success) {
        setOnlineCount(data.online_count || 0);
        setPinnedMsg(data.pinned_message || null);
        setTypingUsers((data.typing_users || []).filter(n => n !== (u?.username || u?.chat_username)));
      }
    } catch {}
  };

  const sendMessage = async () => {
    const u = getUser();
    if (!u) { window.location.href = createPageUrl('Home'); return; }
    if (!input.trim() || sending) return;
    setSending(true);
    try {
      let finalImageUrl = '';
      if (imageFile) {
        setUploading(true);
        const { file_url } = await base44.integrations.Core.UploadFile({ file: imageFile });
        finalImageUrl = file_url;
        setUploading(false);
      }
      const res = await base44.functions.invoke('chatSend', {
        session_token: getSessionToken(),
        message: input.trim(),
        reply_to_message_id: replyTo?.id || null,
        reply_to_username:   replyTo?.username || null,
        reply_to_message:    replyTo?.content || null,
        image_url:           finalImageUrl || null,
      });
      const data = res.data;
      if (data.success) {
        setInput('');
        setReplyTo(null);
        setImageFile(null);
        setImagePreview('');
        if (data.rp_earned) toast.success(`+${data.rp_earned} RP earned!`);
        const updated = { ...u, reputation_points: data.total_rp || u.reputation_points };
        localStorage.setItem('404x1_user', JSON.stringify(updated));
        setUser(updated);
        await fetchMessages();
      } else if (data.needs_verification) {
        setSending(false);
        await loadVerificationChallenge();
        setShowVerification(true);
        return;
      } else {
        toast.error(data.error || 'Failed to send');
      }
    } catch (e) {
      toast.error(e.message || 'Failed to send');
      setUploading(false);
    }
    setSending(false);
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendMessage(); }
    sendTypingPing();
  };

  const sendTypingPing = () => {
    const u = getUser();
    if (!u) return;
    clearTimeout(typingTimerRef.current);
    base44.functions.invoke('chatTyping', { session_token: getSessionToken() }).catch(() => {});
  };

  const deleteMessage = async (msgId) => {
    const u = getUser();
    if (!u) return;
    try { await base44.functions.invoke('chatDelete', { session_token: getSessionToken(), message_id: msgId }); } catch {}
  };

  const pinMessage = async (msgId) => {
    const u = getUser();
    if (!u) return;
    try { await base44.functions.invoke('chatPin', { session_token: getSessionToken(), message_id: msgId }); toast.success('Message pinned'); } catch {}
  };

  const reportMessage = async (msgId) => {
    const u = getUser();
    if (!u) return;
    try {
      await base44.functions.invoke('chatDelete', { session_token: getSessionToken(), message_id: msgId, flag_only: true });
      toast.success('Message reported');
    } catch {}
  };

  const sendReaction = async (msgId, emoji) => {
    const u = getUser();
    if (!u) return;
    setReactionPicker(null);
    // Optimistic update — show reaction instantly
    setMessages(prev => prev.map(msg => {
      if (msg.id !== msgId) return msg;
      const reactions = Array.isArray(msg.reactions) ? [...msg.reactions] : [];
      const existing = reactions.find(r => r.emoji === emoji);
      const alreadyMine = existing?.user_reacted;
      if (alreadyMine) {
        // toggle off
        return { ...msg, reactions: reactions.map(r => r.emoji === emoji
          ? { ...r, count: Math.max(0, r.count - 1), user_reacted: false }
          : r).filter(r => r.count > 0) };
      } else if (existing) {
        return { ...msg, reactions: reactions.map(r => r.emoji === emoji
          ? { ...r, count: r.count + 1, user_reacted: true } : r) };
      } else {
        return { ...msg, reactions: [...reactions, { emoji, count: 1, user_reacted: true }] };
      }
    }));
    try {
      await base44.functions.invoke('chatReact', { session_token: getSessionToken(), message_id: msgId, emoji });
    } catch {}
  };

  const sendTip = async () => {
    const u = getUser();
    if (!u || !tipModal || !tipAmount) return;
    const amount = parseInt(tipAmount);
    if (isNaN(amount) || amount <= 0) { toast.error('Invalid amount'); return; }
    try {
      await base44.functions.invoke('chatAwardRp', { session_token: getSessionToken(), to_user_id: tipModal.playerId, amount, reason: 'Tip from chat' });
      toast.success(`Tipped ${amount} RP to ${tipModal.username}!`);
      setTipModal(null);
      setTipAmount('');
    } catch (e) { toast.error(e.message || 'Tip failed'); }
  };

  const loadVerificationChallenge = async () => {
    const u = getUser();
    if (!u) return;
    setVerifyChallenge(null);
    setVerifyAnswer('');
    setVerifyError('');
    try {
      const res = await base44.functions.invoke('verifyHuman', { session_token: getSessionToken(), action: 'get_challenge' });
      if (res.data.locked) {
        setVerifyError(res.data.error);
      } else {
        setVerifyChallenge(res.data);
      }
    } catch {
      setVerifyError('Failed to load challenge. Please refresh.');
    }
  };

  const handleVerify = async () => {
    const u = getUser();
    if (!u || !verifyChallenge || !verifyAnswer.trim()) return;
    setVerifyLoading(true);
    setVerifyError('');
    try {
      const res = await base44.functions.invoke('verifyHuman', {
        session_token: getSessionToken(),
        action: 'submit_answer',
        challenge_id: verifyChallenge.challenge_id,
        answer: verifyAnswer.trim()
      });
      const data = res.data;
      if (data.success) {
        const updated = { ...u, is_verified: true };
        localStorage.setItem('404x1_user', JSON.stringify(updated));
        setUser(updated);
        setShowVerification(false);
        setVerifyChallenge(null);
        toast.success('✅ Verification complete! You can now chat.');
      } else if (data.locked) {
        setVerifyError(data.error);
        setVerifyChallenge(null);
      } else {
        setVerifyError(data.error || 'Wrong answer. Try again.');
        await loadVerificationChallenge();
      }
    } catch {
      setVerifyError('Verification failed. Please try again.');
    }
    setVerifyLoading(false);
  };

  const searchMessages = async () => {
    if (!searchQuery.trim()) return;
    try {
      const res = await base44.functions.invoke('chatSearch', { q: searchQuery, limit: 20 });
      if (res.data.success) setSearchResults(res.data.messages || []);
    } catch {}
  };

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    // Checked before the upload starts, so an oversized or non-image file is never sent
    // to storage. The server repeats the size check on the stored file.
    if (!file.type.startsWith('image/')) {
      toast.error('Only image files can be attached');
      e.target.value = '';
      return;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      toast.error('Image must be 5 MB or smaller');
      e.target.value = '';
      return;
    }
    setImageFile(file);
    setImagePreview(URL.createObjectURL(file));
  };

  const clearImage = () => {
    setImageFile(null);
    setImagePreview('');
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const insertEmoji = (emoji) => {
    setInput(prev => prev + emoji);
    setShowEmojiPicker(false);
    inputRef.current?.focus();
  };

  const canModerate    = user && ['moderator', 'admin', 'superuser'].includes(user.user_role);
  const canUploadImage = user && ['trusted', 'moderator', 'admin', 'superuser'].includes(user.user_role);
  const isSuperuser    = user?.user_role === 'superuser';

  const formatTime = (ts) => {
    if (!ts) return '';
    return new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  };

  return (
    <div style={{ height: 'calc(100vh - var(--nav-h))', display: 'flex', flexDirection: 'column', background: 'transparent' }}>
      <style>{`
        .chat-container { flex:1; display:flex; flex-direction:column; max-width:1400px; width:100%; margin:0 auto; height:100%; }
        .chat-header { padding:12px 20px; border-bottom:1px solid #1d2b22; display:flex; align-items:center; justify-content:space-between; background:#080d0a; flex-shrink:0; }
        .chat-title { font-family:var(--font-display); color:#00ff88; font-size:16px; letter-spacing:2px; }
        .online-dot { width:8px;height:8px;border-radius:50%;background:#00ff88;display:inline-block;margin-right:6px;box-shadow:0 0 6px #00ff88; }
        .pinned-bar { background:#0d1510;border-bottom:1px solid #ffb020;padding:8px 20px;font-size:11px;color:#ffb020;display:flex;gap:8px;flex-shrink:0; }
        .messages-area { flex:1;overflow-y:auto;padding:12px 20px;display:flex;flex-direction:column;gap:2px; }
        .msg-row { display:flex;gap:10px;padding:4px 0;align-items:flex-start;position:relative; }
        .msg-avatar { width:34px;height:34px;border-radius:2px;display:flex;align-items:center;justify-content:center;font-size:13px;flex-shrink:0;font-family:var(--font-body);font-weight:bold;border:1px solid #1d2b22; }
        .msg-body { flex:1;min-width:0; }
        .msg-header { display:flex;align-items:baseline;gap:6px;margin-bottom:2px;flex-wrap:wrap; }
        .msg-username { font-size:13px;font-weight:bold;font-family:var(--font-body);cursor:pointer; }
        .msg-time { font-size:10px;color:#74897c; }
        .msg-role-badge { font-size:9px;padding:1px 5px;border-radius:2px;border:1px solid;font-family:var(--font-body); }
        .msg-content { font-size:13px;color:#e8fff1;line-height:1.6;word-break:break-word; }
        .msg-content.deleted { color:#74897c;font-style:italic; }
        .reply-quote { border-left:2px solid #74897c;padding:4px 8px;margin-bottom:4px;font-size:11px;color:#82998b;background:#0d1510; }
        .msg-actions { display:none;gap:4px;margin-left:auto;flex-shrink:0;align-items:center; }
        .msg-row:hover .msg-actions { display:flex; }
        .action-btn { padding:2px 8px;border:1px solid #1d2b22;background:transparent;color:#82998b;cursor:pointer;font-size:10px;font-family:var(--font-body);transition:all 0.15s; }
        .action-btn:hover { border-color:#00ff88;color:#00ff88; }
        .reactions-row { display:flex;flex-wrap:wrap;gap:4px;margin-top:4px; }
        .reaction-chip { display:flex;align-items:center;gap:3px;padding:2px 6px;border:1px solid #1d2b22;background:#0d1510;border-radius:10px;cursor:pointer;font-size:12px;transition:all 0.15s; }
        .reaction-chip:hover { border-color:#00ff88; }
        .reaction-chip.mine { border-color:#5fffff44;background:#5fffff11; }
        .emoji-picker { position:absolute;bottom:60px;left:0;background:#0d1510;border:1px solid #1d2b22;padding:8px;display:flex;flex-wrap:wrap;gap:4px;width:240px;z-index:300;box-shadow:0 4px 20px rgba(0,0,0,0.8); }
        .emoji-btn { font-size:18px;padding:4px;cursor:pointer;border-radius:4px;border:none;background:transparent;transition:background 0.15s; }
        .emoji-btn:hover { background:#1d2b22; }
        .reaction-popup { position:fixed;background:#0d1510;border:1px solid #1d2b22;padding:6px;display:flex;flex-wrap:wrap;gap:4px;width:200px;z-index:400;box-shadow:0 4px 20px rgba(0,0,0,0.8);border-radius:4px; }
        .typing-bar { padding:6px 20px;font-size:11px;color:#82998b;flex-shrink:0;min-height:24px; }
        .input-area { padding:12px 20px;border-top:1px solid #1d2b22;background:#080d0a;flex-shrink:0;position:relative; }
        .reply-preview { background:#0d1510;border:1px solid #1d2b22;border-left:3px solid #4fe3ff;padding:6px 10px;margin-bottom:8px;font-size:11px;color:#82998b;display:flex;justify-content:space-between;align-items:center; }
        .input-row { display:flex;gap:8px;align-items:flex-end; }
        .chat-input { flex:1;padding:10px 14px;background:#0d1510;border:1px solid #1d2b22;color:#e8fff1;font-family:var(--font-body);font-size:13px;outline:none;resize:none;max-height:100px; }
        .chat-input:focus { border-color:#00ff88; }
        .send-btn { padding:10px 20px;border:1px solid #00ff88;background:transparent;color:#00ff88;cursor:pointer;font-family:var(--font-body);font-size:12px;white-space:nowrap;transition:all 0.2s; }
        .send-btn:hover:not(:disabled) { background:#00ff88;color:#030504; }
        .send-btn:disabled { opacity:0.4;cursor:not-allowed; }
        .header-btns { display:flex;gap:6px;align-items:center; }
        .header-btn { padding:4px 10px;border:1px solid #1d2b22;background:transparent;color:#82998b;cursor:pointer;font-size:10px;font-family:var(--font-body); }
        .header-btn:hover { border-color:#00ff88;color:#00ff88; }
        .search-overlay { position:fixed;top:0;left:0;right:0;bottom:0;background:rgba(0,0,0,0.9);z-index:200;display:flex;align-items:flex-start;justify-content:center;padding-top:80px; }
        .search-box { background:#080d0a;border:1px solid #1d2b22;width:100%;max-width:600px;padding:20px; }
        .search-input-row { display:flex;gap:8px;margin-bottom:16px; }
        .search-input { flex:1;padding:10px 12px;background:#0d1510;border:1px solid #1d2b22;color:#e8fff1;font-family:var(--font-body);font-size:13px;outline:none; }
        .search-input:focus { border-color:#00ff88; }
        .search-result { padding:8px 12px;border-bottom:1px solid #0d1510;font-size:12px; }
        .muted-bar { background:#0d1510;border:1px solid #ff4560;padding:10px 16px;text-align:center;color:#ff4560;font-size:12px; }
        .img-preview-wrap { position:relative;display:inline-block;margin-bottom:8px; }
        .img-preview { max-height:80px;border:1px solid #1d2b22;border-radius:2px; }
        .img-remove { position:absolute;top:-6px;right:-6px;background:#ff4560;border:none;color:white;border-radius:50%;width:18px;height:18px;cursor:pointer;font-size:11px;display:flex;align-items:center;justify-content:center; }
        .modal-overlay { position:fixed;top:0;left:0;right:0;bottom:0;background:rgba(0,0,0,0.85);z-index:500;display:flex;align-items:center;justify-content:center;padding:20px; }
        .modal-box { background:#080d0a;border:1px solid #1d2b22;padding:24px;width:100%;max-width:360px; }
        .modal-title { font-family:var(--font-display);color:#00ff88;font-size:14px;margin-bottom:16px;letter-spacing:1px; }
        .modal-input { width:100%;padding:10px 12px;background:#0d1510;border:1px solid #1d2b22;color:#e8fff1;font-family:var(--font-body);font-size:14px;outline:none;margin-bottom:12px;box-sizing:border-box; }
        .modal-input:focus { border-color:#00ff88; }
        .modal-btns { display:flex;gap:8px; }
        .verify-overlay { position:fixed;top:0;left:0;right:0;bottom:0;background:rgba(0,0,0,0.88);z-index:400;display:flex;align-items:center;justify-content:center;padding:20px; }
        .verify-modal { background:#080d0a;border:1px solid #00ff88;padding:30px;width:100%;max-width:440px;box-shadow:0 0 60px rgba(0,255,136,0.15); }
        .verify-title { font-family:var(--font-display);color:#00ff88;font-size:16px;margin-bottom:6px;letter-spacing:2px; }
        .verify-sub { font-size:11px;color:#82998b;margin-bottom:24px;line-height:1.6; }
        .verify-question { background:#0d1510;border:1px solid #1d2b22;border-left:3px solid #00ff88;padding:14px 16px;font-size:14px;color:#e8fff1;margin-bottom:16px;line-height:1.5; }
        .verify-input { width:100%;padding:10px 12px;background:#0d1510;border:1px solid #1d2b22;color:#e8fff1;font-family:var(--font-body);font-size:14px;outline:none;margin-bottom:12px;box-sizing:border-box; }
        .verify-input:focus { border-color:#00ff88; }
        .verify-error { color:#ff4560;font-size:11px;margin-bottom:12px;padding:8px 10px;border:1px solid #ff444433;background:#ff44440a; }
        @media(max-width:600px){ .msg-actions{display:flex;} }
      `}</style>

      {/* Reaction popup */}
      {reactionPicker && (
        <div className="reaction-popup" style={{ top: reactionPicker.y, left: reactionPicker.x }} onClick={e => e.stopPropagation()}>
          {EMOJI_LIST.map(e => (
            <button key={e} className="emoji-btn" onClick={() => sendReaction(reactionPicker.msgId, e)}>{e}</button>
          ))}
        </div>
      )}

      {/* Tip modal — superuser only */}
      {tipModal && isSuperuser && (
        <div className="modal-overlay" onClick={() => setTipModal(null)}>
          <div className="modal-box" onClick={e => e.stopPropagation()}>
            <div className="modal-title">💎 TIP {tipModal.username.toUpperCase()}</div>
            <input className="modal-input" type="number" placeholder="Amount (RP)" value={tipAmount}
              onChange={e => setTipAmount(e.target.value)} onKeyDown={e => e.key === 'Enter' && sendTip()} autoFocus />
            <div className="modal-btns">
              <button className="send-btn" style={{ flex:1 }} onClick={sendTip}>SEND TIP</button>
              <button className="action-btn" style={{ padding:'10px 14px' }} onClick={() => setTipModal(null)}>CANCEL</button>
            </div>
          </div>
        </div>
      )}

      {/* Context menu */}
      {contextMenu && (
        <div onClick={e => e.stopPropagation()} style={{ position:'fixed', top:contextMenu.y, left:contextMenu.x, background:'#0d1510', border:'1px solid #1d2b22', zIndex:500, minWidth:'160px', boxShadow:'0 4px 20px rgba(0,0,0,0.8)' }}>
          <div style={{ padding:'8px 12px', fontSize:'11px', color:'#82998b', borderBottom:'1px solid #1d2b22', fontFamily:"var(--font-body)" }}>{contextMenu.username}</div>
          <div className="action-btn" style={{ display:'block', padding:'10px 12px', cursor:'pointer', fontFamily:"var(--font-body)", fontSize:'12px', color:'#e8fff1', borderBottom:'1px solid #0d1510' }}
            onClick={() => { window.location.href = createPageUrl('Profile') + '?id=' + contextMenu.playerId; setContextMenu(null); }}>
            👤 View Profile
          </div>
          {user && contextMenu.playerId !== user?.id && (
            <div className="action-btn" style={{ display:'block', padding:'10px 12px', cursor:'pointer', fontFamily:"var(--font-body)", fontSize:'12px', color:'#e8fff1' }}
              onClick={() => { window.location.href = createPageUrl('Messages') + '?with=' + contextMenu.playerId; setContextMenu(null); }}>
              💬 Send DM
            </div>
          )}
        </div>
      )}

      {/* Human Verification Modal */}
      {showVerification && (
        <div className="verify-overlay">
          <div className="verify-modal">
            <div className="verify-title">🤖 HUMAN VERIFICATION</div>
            <div className="verify-sub">Before you can chat, answer the question below to prove you're human. You have 2 attempts.</div>
            {verifyChallenge ? (
              <>
                <div className="verify-question">{verifyChallenge.question}</div>
                <input
                  className="verify-input"
                  placeholder="Your answer..."
                  value={verifyAnswer}
                  onChange={e => setVerifyAnswer(e.target.value)}
                  onKeyDown={e => e.key === 'Enter' && handleVerify()}
                  autoFocus
                />
                {verifyError && <div className="verify-error">⚠ {verifyError}</div>}
                <button className="send-btn" style={{ width:'100%' }} onClick={handleVerify} disabled={verifyLoading || !verifyAnswer.trim()}>
                  {verifyLoading ? 'CHECKING...' : 'SUBMIT ANSWER'}
                </button>
              </>
            ) : (
              <div style={{ color: verifyError ? '#ff4560' : '#82998b', fontSize:'13px', padding:'12px 0' }}>
                {verifyError || 'Loading challenge...'}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Search overlay */}
      {showSearch && (
        <div className="search-overlay" onClick={() => setShowSearch(false)}>
          <div className="search-box" onClick={e => e.stopPropagation()}>
            <div className="search-input-row">
              <input className="search-input" placeholder="Search messages..." value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                onKeyDown={e => e.key === 'Enter' && searchMessages()} autoFocus />
              <button className="send-btn" onClick={searchMessages}>SEARCH</button>
              <button className="action-btn" onClick={() => setShowSearch(false)}>✕</button>
            </div>
            <div style={{ maxHeight:'400px', overflowY:'auto' }}>
              {searchResults.map(m => (
                <div key={m.id} className="search-result">
                  <span style={{ color: ROLE_COLORS[m.player?.user_role || 'member'] }}>{m.player?.chat_username || m.username}</span>
                  <span style={{ color:'#74897c', margin:'0 8px' }}>{formatTime(m.created_at || m.created_date)}</span>
                  <span style={{ color:'#e8fff1' }}>{m.content || m.message}</span>
                </div>
              ))}
              {searchResults.length === 0 && searchQuery && <div style={{ color:'#74897c', fontSize:'12px', padding:'12px' }}>No results</div>}
            </div>
          </div>
        </div>
      )}

      <div className="chat-container">
        {/* Header */}
        <div className="chat-header">
          <div style={{ display:'flex', alignItems:'center', gap:'12px' }}>
            <span className="chat-title">GLOBAL CHAT</span>
            <span style={{ fontSize:'11px', color:'#82998b' }}>
              <span className="online-dot" />{onlineCount} online
            </span>
          </div>
          <div className="header-btns">
            <button className="header-btn" onClick={() => setShowSearch(true)}>🔍 SEARCH</button>
            {user && <span style={{ fontSize:'11px', color:'#00ff88' }}>{(user.reputation_points || 0).toLocaleString()} RP</span>}
          </div>
        </div>

        {/* Pinned */}
        {pinnedMsg && (
          <div className="pinned-bar">
            📌 PINNED: <span style={{ color:'#e8fff1' }}>{pinnedMsg.content || pinnedMsg.message}</span>
          </div>
        )}

        {/* Muted banner */}
        {user?.is_muted && (
          <div className="muted-bar">🔇 You are muted {user.muted_until ? `until ${new Date(user.muted_until).toLocaleString()}` : ''}</div>
        )}

        {/* Messages */}
        <div className="messages-area">
          {loading && <div style={{ textAlign:'center', color:'#74897c', fontSize:'12px', paddingTop:'40px' }}>Loading messages...</div>}
          {messages.map((msg) => {
            const isOwn      = user && (msg.player_id === user.id || msg.player?.id === user.id);
            const playerRole = msg.player?.user_role || 'member';
            const roleColor  = ROLE_COLORS[playerRole] || '#82998b';
            const now = Date.now();
            // The server resolves an active timed perk and an equipped permanent cosmetic into a
            // single colour and glow. The fallbacks below only cover messages fetched before that
            // resolution existed, so a stale cached payload still renders.
            const FRAME_GLOW = { green_glow: '0 0 6px #00ff88', cyan_pulse: '0 0 6px #4fe3ff', purple_flame: '0 0 6px #a974ff' };
            const timedColor = (msg.player?.username_color && msg.player?.username_color_expires_at && new Date(msg.player.username_color_expires_at).getTime() > now)
              ? msg.player.username_color : null;
            const usernameColor = msg.player?.display_color || timedColor || roleColor;
            const timedGlow = (msg.player?.profile_frame && msg.player?.profile_frame_expires_at && new Date(msg.player.profile_frame_expires_at).getTime() > now)
              ? FRAME_GLOW[msg.player.profile_frame] : undefined;
            const frameGlow = msg.player?.display_glow || timedGlow || undefined;
            const username   = msg.player?.chat_username || msg.username || 'Unknown';
            const content    = msg.content || msg.message;
            const isDeleted  = msg.is_deleted;
            const msgPlayerId = msg.player_id ?? msg.player?.id;
            const reactions  = msg.reactions || {};

            return (
              <div key={msg.id} className="msg-row">
                <div className="msg-avatar" style={{ background: roleColor + '22', color: roleColor, borderColor: roleColor + '44', boxShadow: frameGlow }}>
                  {username[0]?.toUpperCase()}
                </div>
                <div className="msg-body">
                  <div className="msg-header">
                    <span className="msg-username" style={{ color: usernameColor }}
                      onClick={e => { e.stopPropagation(); console.log('msgPlayerId:', msgPlayerId, 'msg:', msg); setContextMenu({ x: e.clientX, y: e.clientY, playerId: msgPlayerId, username }); }}>
                      {username}
                    </span>
                    <span className="msg-role-badge" style={{ color: roleColor, borderColor: roleColor + '55' }}>
                      {playerRole.toUpperCase()}
                    </span>
                    <span className="msg-time">{formatTime(msg.created_at || msg.created_date)}</span>

                    {/* Per-message action buttons (show on hover) */}
                    {!isDeleted && user && (
                      <div className="msg-actions">
                        {/* React — all users */}
                        <button className="action-btn"
                          onClick={e => { e.stopPropagation(); setReactionPicker({ msgId: msg.id, x: e.clientX, y: e.clientY }); }}>
                          😊
                        </button>
                        {/* Reply — all users */}
                        <button className="action-btn" onClick={() => setReplyTo({ id: msg.id, username, content })}>↩</button>
                        {/* DM — all users, not self */}
                        {msgPlayerId !== user?.id && (
                          <button className="action-btn"
                            onClick={() => window.location.href = createPageUrl('Messages') + '?with=' + msgPlayerId}>
                            💬
                          </button>
                        )}
                        {/* Tip — superuser ONLY */}
                        {isSuperuser && msgPlayerId !== user?.id && (
                          <button className="action-btn" style={{ color:'#a974ff', borderColor:'#aa44ff33' }}
                            onClick={() => { setTipModal({ playerId: msgPlayerId, username }); setTipAmount(''); }}>
                            💎
                          </button>
                        )}
                        {/* Report — all users, not own message */}
                        {msgPlayerId !== user?.id && (
                          <button className="action-btn" style={{ color:'#ffb020', borderColor:'#ffaa0033' }}
                            onClick={() => reportMessage(msg.id)}>
                            🚩
                          </button>
                        )}
                        {/* Pin — mod/admin/superuser */}
                        {canModerate && (
                          <button className="action-btn" style={{ color:'#ffb020', borderColor:'#ffaa0033' }}
                            onClick={() => pinMessage(msg.id)}>
                            📌
                          </button>
                        )}
                        {/* Delete — own message or moderator+ */}
                        {(isOwn || canModerate) && (
                          <button className="action-btn" style={{ color:'#ff4560', borderColor:'#ff444433' }}
                            onClick={() => deleteMessage(msg.id)}>🗑</button>
                        )}
                      </div>
                    )}
                  </div>

                  {msg.reply_to && (
                    <div className="reply-quote">
                      ↩ {msg.reply_to.player?.chat_username || msg.reply_to_username}: {(msg.reply_to.content || msg.reply_to_message || '').slice(0, 80)}
                    </div>
                  )}

                  <div className={`msg-content${isDeleted ? ' deleted' : ''}`}>
                    {isDeleted ? '[message deleted]' : content}
                  </div>

                  {safeImageSrc(msg.image_url) && !isDeleted && (
                    <img src={safeImageSrc(msg.image_url)} alt="" style={{ maxWidth:'320px', maxHeight:'220px', marginTop:'6px', border:'1px solid #1d2b22', borderRadius:'2px' }} />
                  )}

                  {/* Reactions */}
                  {Array.isArray(reactions) && reactions.length > 0 && (
                    <div className="reactions-row">
                      {reactions.map((r) => (
                        <div key={r.emoji} className={`reaction-chip${r.user_reacted ? ' mine' : ''}`}
                          onClick={() => sendReaction(msg.id, r.emoji)}>
                          <span>{r.emoji}</span>
                          <span style={{ fontSize:'10px', color:'#82998b' }}>{r.count}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
          <div ref={bottomRef} />
        </div>

        {/* Typing indicator */}
        {typingUsers.length > 0 && (
          <div className="typing-bar">
            <span style={{ color:'#4fe3ff' }}>{typingUsers.join(', ')}</span> {typingUsers.length === 1 ? 'is' : 'are'} typing...
          </div>
        )}

        {/* Input area */}
        <div className="input-area">
          {replyTo && (
            <div className="reply-preview">
              <span>↩ Replying to <strong style={{ color:'#4fe3ff' }}>{replyTo.username}</strong>: {replyTo.content?.slice(0, 60)}</span>
              <button onClick={() => setReplyTo(null)} style={{ background:'none', border:'none', color:'#82998b', cursor:'pointer' }}>✕</button>
            </div>
          )}

          {imagePreview && (
            <div className="img-preview-wrap">
              <img src={imagePreview} className="img-preview" alt="preview" />
              <button className="img-remove" onClick={clearImage}>✕</button>
            </div>
          )}

          {/* Emoji picker */}
          {showEmojiPicker && (
            <div className="emoji-picker" onClick={e => e.stopPropagation()}>
              {EMOJI_LIST.map(e => (
                <button key={e} className="emoji-btn" onClick={() => insertEmoji(e)}>{e}</button>
              ))}
            </div>
          )}

          <div className="input-row">
            <input ref={fileInputRef} type="file" accept="image/*" style={{ display:'none' }} onChange={handleFileChange} />

            {/* Emoji picker toggle — all users */}
            {user && !user.is_muted && (
              <button className="action-btn"
                onClick={e => { e.stopPropagation(); setShowEmojiPicker(p => !p); }}
                title="Emoji" style={{ padding:'10px 10px' }}>
                😊
              </button>
            )}

            {canUploadImage && (
              <button className="action-btn"
                onClick={() => fileInputRef.current?.click()}
                title="Upload image"
                style={{ color: imageFile ? '#00ff88' : '#82998b', borderColor: imageFile ? '#00ff88' : '#1d2b22', padding:'10px' }}>
                🖼
              </button>
            )}

            <textarea
              ref={inputRef}
              className="chat-input"
              rows={1}
              placeholder={user ? (user.is_muted ? 'You are muted...' : 'Type a message... (Enter to send)') : 'Login to chat...'}
              value={input}
              onChange={e => { if (e.target.value.length <= 5000) setInput(e.target.value); }}
              onKeyDown={handleKeyDown}
              disabled={!user || user.is_muted}
            />
            <button className="send-btn" onClick={sendMessage} disabled={!input.trim() || sending || uploading || !user || user.is_muted}>
              {uploading ? '⬆' : sending ? '...' : 'SEND'}
            </button>
          </div>

          {input.length > 0 && (
            <div style={{ textAlign:'right', fontSize:'10px', color: input.length > 4800 ? '#ff4560' : '#74897c', marginTop:'4px' }}>
              {input.length}/5000
            </div>
          )}

          {!user && (
            <div style={{ marginTop:'8px', fontSize:'11px', color:'#74897c', textAlign:'center' }}>
              <a href={createPageUrl('Home')} style={{ color:'#00ff88' }}>Connect wallet</a> to participate
            </div>
          )}
        </div>
      </div>
    </div>
  );
}