import React, { useState, useEffect } from 'react';
import { base44 } from '@/api/base44Client';

function saveUser(u) { localStorage.setItem('404x1_user', JSON.stringify(u)); }

// The server issues the sign-in text; the wallet signs it. The challenge is bound to this wallet, this origin, the
// sign-in purpose and a short expiry, and its nonce is single-use, so a captured signature cannot be replayed.
// The chain is part of the signed sign-in text (Chain ID) and is checked again when the signature is redeemed.
const chainFor = (walletType) => (walletType === 'x1' ? 'x1' : walletType === 'metamask' ? 'evm' : 'solana');

async function requestChallenge(address, chain) {
  const res = await base44.functions.invoke('authChallenge', { wallet_address: address, network: chain });
  const data = res.data;
  if (!data?.success || !data.message) throw new Error(data?.error || 'Could not start sign-in. Please try again.');
  return data;
}

async function signMessage(walletType, address, message) {
  if (walletType === 'metamask') {
    return window.ethereum.request({ method: 'personal_sign', params: [message, address] });
  }
  const msgBytes = new TextEncoder().encode(message);
  let signResult;
  if (walletType === 'x1') {
    signResult = await window.x1Wallet.signMessage(msgBytes);
  } else if (walletType === 'phantom') {
    signResult = await window.phantom.solana.signMessage(msgBytes, 'utf8');
  } else if (walletType === 'backpack') {
    signResult = await window.backpack.signMessage(msgBytes);
  } else if (walletType === 'solflare') {
    signResult = await window.solflare.signMessage(msgBytes, 'utf8');
  }
  if (!signResult?.signature) throw new Error('Wallet signature failed');
  return Array.from(signResult.signature).map(b => b.toString(16).padStart(2, '0')).join('');
}

async function signChallenge(walletType, address) {
  const { message } = await requestChallenge(address, chainFor(walletType));
  const signature = await signMessage(walletType, address, message);
  return { message, signature };
}

function detectWallets() {
  return {
    x1: typeof window.x1Wallet !== 'undefined' && window.x1Wallet !== null,
    phantom: typeof window.phantom !== 'undefined' && typeof window.phantom?.solana !== 'undefined',
    backpack: typeof window.backpack !== 'undefined' && window.backpack !== null,
    solflare: typeof window.solflare !== 'undefined' && window.solflare !== null,
    metamask: typeof window.ethereum !== 'undefined' && window.ethereum !== null,
  };
}

export default function WalletModal() {
  const [showWalletModal, setShowWalletModal] = useState(false);
  const [showUsernameModal, setShowUsernameModal] = useState(false);
  const [tempWalletAddress, setTempWalletAddress] = useState('');
  const [usernameInput, setUsernameInput] = useState('');
  const [usernameError, setUsernameError] = useState('');
  const [walletConnecting, setWalletConnecting] = useState(false);
  const [walletConnectError, setWalletConnectError] = useState('');
  const [authWalletType, setAuthWalletType] = useState('');
  const [authSignature, setAuthSignature] = useState('');
  const [authMessage, setAuthMessage] = useState('');

  useEffect(() => {
    const handler = () => setShowWalletModal(true);
    window.addEventListener('open_wallet_modal', handler);
    return () => window.removeEventListener('open_wallet_modal', handler);
  }, []);

  // Escape closes either step, so the dialog is not a keyboard trap.
  useEffect(() => {
    if (!showWalletModal && !showUsernameModal) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') { setShowWalletModal(false); setShowUsernameModal(false); }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [showWalletModal, showUsernameModal]);

  const connectWallet = async (walletType) => {
    setWalletConnecting(true);
    setWalletConnectError('');
    try {
      let address = null;
      if (walletType === 'x1') {
        if (!window.x1Wallet) { setWalletConnectError('X1 Wallet not installed'); return; }
        const resp = await window.x1Wallet.connect();
        address = resp.publicKey.toString();
      } else if (walletType === 'phantom') {
        if (!window.phantom?.solana) { setWalletConnectError('Phantom not installed'); return; }
        const resp = await window.phantom.solana.connect();
        address = resp.publicKey.toString();
      } else if (walletType === 'backpack') {
        if (!window.backpack) { setWalletConnectError('Backpack not installed'); return; }
        const resp = await window.backpack.connect();
        address = resp.publicKey.toString();
      } else if (walletType === 'solflare') {
        if (!window.solflare) { setWalletConnectError('Solflare not installed'); return; }
        const resp = await window.solflare.connect();
        address = resp.publicKey.toString();
      } else if (walletType === 'metamask') {
        if (!window.ethereum) { setWalletConnectError('MetaMask not installed'); return; }
        const accounts = await window.ethereum.request({ method: 'eth_requestAccounts' });
        address = accounts[0];
      }
      if (!address) { setWalletConnectError('Wallet connection failed'); return; }

      setTempWalletAddress(address);
      // Require a wallet signature to prove ownership before authing.
      const { message, signature } = await signChallenge(walletType, address);
      setAuthWalletType(walletType);
      setAuthSignature(signature);
      setAuthMessage(message);
      const response = await base44.functions.invoke('authWallet', { wallet_address: address, signature, message, network: chainFor(walletType) });
      const data = response.data;

      if (data.success && data.user) {
        saveUser(data.user);
        setShowWalletModal(false);
        window.dispatchEvent(new Event('userAuthChanged'));
      } else if (data.needs_username) {
        setShowWalletModal(false);
        setShowUsernameModal(true);
      } else {
        setWalletConnectError(data.error || 'Authentication failed');
      }
    } catch (err) {
      setWalletConnectError(err.message || 'Connection failed. Please try again.');
    } finally {
      setWalletConnecting(false);
    }
  };

  const submitUsername = async () => {
    const reserved = ['admin','mod','moderator','system','bot','null','undefined'];
    if (!/^[a-zA-Z0-9_]{3,16}$/.test(usernameInput)) { setUsernameError('3-16 characters, letters/numbers/underscore only'); return; }
    if (reserved.includes(usernameInput.toLowerCase())) { setUsernameError('This username is reserved.'); return; }
    setUsernameError('');
    try {
      // Reuse the signature from connect if still fresh; otherwise re-sign.
      let sig = authSignature;
      let msg = authMessage;
      const expMatch = msg.match(/Expires: (.+)/);
      const expiresAt = expMatch ? new Date(expMatch[1]).getTime() : 0;
      if (!sig || !msg || !expiresAt || expiresAt - Date.now() < 60 * 1000) {
        const fresh = await signChallenge(authWalletType, tempWalletAddress);
        sig = fresh.signature;
        msg = fresh.message;
        setAuthSignature(sig);
        setAuthMessage(msg);
      }
      const response = await base44.functions.invoke('authWallet', { wallet_address: tempWalletAddress, username: usernameInput, signature: sig, message: msg, network: chainFor(authWalletType) });
      const data = response.data;
      if (data.success) {
        const u = data.user || data.player;
        saveUser(u);
        setShowUsernameModal(false);
        window.dispatchEvent(new Event('userAuthChanged'));
      } else {
        setUsernameError(data.error || 'Registration failed');
      }
    } catch (err) {
      setUsernameError(err.message || 'Registration failed');
    }
  };

  const w = detectWallets();
  /**
   * @param {boolean} installed
   * @param {boolean} highlight
   * @returns {any}
   */
  const btnStyle = (installed, highlight) => ({
    background: highlight && installed ? 'linear-gradient(135deg,#7dff7d22,#7dff7d11)' : 'transparent',
    border: `${highlight && installed ? '2px' : '1px'} solid ${installed ? (highlight ? '#00ff88' : '#74897c') : '#1d2b22'}`,
    color: installed ? (highlight ? '#00ff88' : '#e8fff1') : '#74897c',
    padding: '14px 20px',
    cursor: installed ? 'pointer' : 'default',
    fontFamily: "var(--font-body)",
    fontSize: '14px',
    textAlign: 'left',
    display: 'flex', alignItems: 'center', justifyContent: 'space-between',
    width: '100%',
  });

  return (
    <>
      {showWalletModal && (
        <div style={{ position:'fixed', top:0, left:0, right:0, bottom:0, background:'rgba(0,0,0,0.92)', zIndex:2000, display:'flex', alignItems:'center', justifyContent:'center', padding:'20px' }}
          onClick={() => setShowWalletModal(false)}>
          <div role="dialog" aria-modal="true" aria-label="Connect a wallet"
            style={{ background:'#080d0a', border:'2px solid #00ff88', padding:'32px', width:'100%', maxWidth:'420px', fontFamily:"var(--font-body)" }}
            onClick={e => e.stopPropagation()}>
            <div style={{ fontFamily:"var(--font-display)", color:'#00ff88', fontSize:'20px', letterSpacing:'3px', marginBottom:'24px', textAlign:'center' }}>CONNECT WALLET</div>

            <div style={{ display:'flex', flexDirection:'column', gap:'12px' }}>
              {[
                { type: 'x1', label: '⭐ X1 Wallet', installed: w.x1, highlight: true, installUrl: 'https://chromewebstore.google.com/detail/kcfmcpdmlchhbikbogddmgopmjbflnae' },
                { type: 'phantom', label: '👻 Phantom', installed: w.phantom, installUrl: 'https://phantom.app' },
                { type: 'backpack', label: '🎒 Backpack', installed: w.backpack, installUrl: 'https://www.backpack.app' },
                { type: 'solflare', label: '🔥 Solflare', installed: w.solflare, installUrl: 'https://solflare.com' },
                { type: 'metamask', label: '🦊 MetaMask', installed: w.metamask, installUrl: 'https://metamask.io' },
              ].map(({ type, label, installed, highlight, installUrl }) => (
                installed ? (
                  <button key={type} style={btnStyle(true, highlight)} onClick={() => connectWallet(type)}>
                    <span>{label}</span>
                    {highlight && <span style={{ background:'#00ff88', color:'#030504', padding:'2px 8px', fontSize:'10px', fontWeight:'bold' }}>RECOMMENDED</span>}
                  </button>
                ) : (
                  <div key={type} style={btnStyle(false, false)}>
                    <span>{label} (Not Installed)</span>
                    <a href={installUrl} target="_blank" rel="noopener noreferrer" style={{ color:'#00ff88', fontSize:'11px' }}>Install →</a>
                  </div>
                )
              ))}
            </div>

            {walletConnecting && <div style={{ textAlign:'center', color:'#00ff88', fontSize:'12px', marginTop:'12px' }}>Connecting...</div>}
            {walletConnectError && <div style={{ marginTop:'12px', padding:'10px', background:'rgba(255,69,96,0.08)', border:'1px solid #ff4560', color:'#ff4560', fontSize:'12px', textAlign:'center' }}>⚠ {walletConnectError}</div>}

            <button onClick={() => setShowWalletModal(false)} style={{ background:'transparent', border:'none', color:'#74897c', padding:'16px', width:'100%', marginTop:'16px', cursor:'pointer', fontFamily:"var(--font-body)", fontSize:'12px' }}>CANCEL</button>
          </div>
        </div>
      )}

      {showUsernameModal && (
        <div style={{ position:'fixed', top:0, left:0, right:0, bottom:0, background:'rgba(0,0,0,0.92)', zIndex:2000, display:'flex', alignItems:'center', justifyContent:'center', padding:'20px' }}>
          <div role="dialog" aria-modal="true" aria-label="Choose a username"
            style={{ background:'#080d0a', border:'2px solid #00ff88', padding:'32px', width:'100%', maxWidth:'420px', fontFamily:"var(--font-body)" }}>
            <div style={{ fontFamily:"var(--font-display)", color:'#00ff88', fontSize:'20px', letterSpacing:'3px', marginBottom:'8px', textAlign:'center' }}>SET USERNAME</div>
            <div style={{ color:'#ffb020', fontSize:'11px', textAlign:'center', marginBottom:'20px' }}>⚠️ Username is PERMANENT and cannot be changed!</div>
            <input
              style={{ width:'100%', padding:'10px 12px', background:'#0d1510', border:'1px solid #1d2b22', color:'#e8fff1', fontFamily:"var(--font-body)", fontSize:'13px', outline:'none', boxSizing:'border-box', marginBottom:'12px' }}
              type="text" placeholder="your_username (3-16 chars)"
              value={usernameInput} onChange={e => setUsernameInput(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && submitUsername()} maxLength={16} autoFocus
            />
            {usernameError && <div style={{ color:'#ff4560', fontSize:'11px', marginBottom:'12px' }}>⚠ {usernameError}</div>}
            <button onClick={submitUsername} style={{ width:'100%', padding:'12px', border:'2px solid #00ff88', background:'transparent', color:'#00ff88', cursor:'pointer', fontFamily:"var(--font-body)", fontSize:'14px', letterSpacing:'1px' }}>
              CONFIRM & LOCK USERNAME
            </button>
          </div>
        </div>
      )}
    </>
  );
}