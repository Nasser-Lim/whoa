// Shared PoC login for GitHub Pages. The payload contains only encrypted access URLs.
(() => {
  'use strict';
  const form = document.getElementById('broadcast-login');
  const user = document.getElementById('login-user');
  const password = document.getElementById('login-password');
  const submit = document.getElementById('login-submit');
  const status = document.getElementById('access-status');
  const account = document.getElementById('login-account');
  const logout = document.getElementById('logout');
  const storageKey = 'whoa.broadcast.session.v1';
  const maxSessionAge = 8 * 60 * 60 * 1000;
  const encoder = new TextEncoder();
  let busy = false;
  const fromBase64 = value => Uint8Array.from(atob(value), c => c.charCodeAt(0));

  function setBusy(value) {
    busy = value;
    form.setAttribute('aria-busy', String(value));
    for (const field of form.elements) field.disabled = value;
    submit.textContent = value ? '로그인 중…' : '로그인';
  }
  function message(text, state = '') {
    status.textContent = text;
    status.dataset.state = state;
  }
  function forget() {
    try { sessionStorage.removeItem(storageKey); } catch {}
  }
  function locked() {
    disconnectMedia();
    document.getElementById('access').classList.remove('connected');
    form.hidden = false;
    account.hidden = true;
    logout.hidden = true;
  }
  async function unlock(manifest, remember) {
    validateSession(manifest);
    await connectMedia(manifest);
    if (remember) {
      try { sessionStorage.setItem(storageKey, JSON.stringify({manifest, savedAt: Date.now()})); } catch {}
    }
    form.hidden = true;
    account.hidden = false;
    logout.hidden = false;
    message('로그인 완료 · 7채널 분석 데이터가 연결되었습니다', 'success');
  }
  async function decrypt(username, secret) {
    if (username !== 'sbs') throw new Error('아이디 또는 비밀번호를 확인하세요');
    if (!window.crypto?.subtle) throw new Error('HTTPS 주소에서 다시 접속해 주세요');
    let response;
    try { response = await fetch('./session.enc.json', {cache: 'no-store'}); }
    catch { throw new Error('로그인 정보를 불러오지 못했습니다 잠시 후 다시 시도해 주세요'); }
    if (!response.ok) throw new Error('로그인 정보를 불러오지 못했습니다 잠시 후 다시 시도해 주세요');
    const bundle = await response.json();
    if (bundle.version !== 1 || bundle.iterations !== 310000) throw new Error('로그인 설정을 확인할 수 없습니다 관리자에게 문의해 주세요');
    const material = await crypto.subtle.importKey('raw', encoder.encode(username + '\0' + secret), 'PBKDF2', false, ['deriveKey']);
    const key = await crypto.subtle.deriveKey({name: 'PBKDF2', salt: fromBase64(bundle.salt), iterations: bundle.iterations, hash: 'SHA-256'}, material, {name: 'AES-GCM', length: 256}, false, ['decrypt']);
    try {
      const plaintext = await crypto.subtle.decrypt({name: 'AES-GCM', iv: fromBase64(bundle.iv), additionalData: encoder.encode('whoa-broadcast:sbs')}, key, fromBase64(bundle.ciphertext));
      return JSON.parse(new TextDecoder().decode(plaintext));
    } catch { throw new Error('아이디 또는 비밀번호를 확인하세요'); }
  }
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (busy) return;
    const username = user.value.trim();
    const secret = password.value;
    setBusy(true);
    message('로그인 정보를 확인하고 분석 화면을 연결하고 있습니다', 'loading');
    try { await unlock(await decrypt(username, secret), true); }
    catch (error) { forget(); locked(); message(error.message || '로그인하지 못했습니다 다시 시도해 주세요', 'error'); }
    finally { password.value = ''; setBusy(false); }
  });
  logout.addEventListener('click', () => {
    forget(); locked(); password.value = '';
    message('로그아웃되었습니다'); user.focus();
  });
  (async () => {
    let cached;
    try { cached = JSON.parse(sessionStorage.getItem(storageKey)); } catch { forget(); }
    if (!cached) return;
    if (!Number.isFinite(cached.savedAt) || Date.now() - cached.savedAt > maxSessionAge || Date.parse(cached.manifest?.expiresAt) <= Date.now()) { forget(); return; }
    setBusy(true); message('이전 로그인으로 분석 화면을 연결하고 있습니다', 'loading');
    try { await unlock(cached.manifest, false); }
    catch { forget(); locked(); message('자동 연결하지 못했습니다 다시 로그인해 주세요', 'error'); }
    finally { setBusy(false); }
  })();
})();
