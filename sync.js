(() => {
  'use strict';

  const SYNC_FILENAME = 'readbible-odb-sync.json';
  const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.appdata';
  const CLIENT_ID_STORAGE_KEY = 'readbible_google_client_id';
  const SYNC_META_KEY = 'readbible_sync_meta';
  const OAUTH_STATE_KEY = 'readbible_oauth_state';
  const TOKEN_KEY = 'readbible_access_token';
  const TOKEN_EXP_KEY = 'readbible_token_expires_at';
  const AUTO_AUTH_ATTEMPT_KEY = 'readbible_auto_auth_attempted';
  const LOGIN_HINT_KEY = 'readbible_login_hint';

  let accessToken = null;
  let tokenExpiresAt = 0;
  let cachedFileId = null;

  // Restore active token (if not expired) across refreshes and reopened tabs
  try {
    const savedToken = localStorage.getItem(TOKEN_KEY) || sessionStorage.getItem(TOKEN_KEY);
    const savedExp = Number(localStorage.getItem(TOKEN_EXP_KEY) || sessionStorage.getItem(TOKEN_EXP_KEY) || 0);
    if (savedToken && Date.now() < savedExp) {
      accessToken = savedToken;
      tokenExpiresAt = savedExp;
      if (!localStorage.getItem(LOGIN_HINT_KEY)) {
        rememberAccountEmail(savedToken);
      }
    } else {
      localStorage.removeItem(TOKEN_KEY);
      localStorage.removeItem(TOKEN_EXP_KEY);
    }
  } catch {
    // ignore storage errors
  }

  // Remember which Google account was used so silent prompt=none renewals can pass
  // login_hint. Without it, Chrome users signed into multiple Google accounts get
  // interaction_required and the silent renewal fails.
  function getLoginHint() {
    try {
      return localStorage.getItem(LOGIN_HINT_KEY) || '';
    } catch {
      return '';
    }
  }

  function saveLoginHint(email) {
    const cleaned = String(email || '').trim();
    if (!cleaned || !cleaned.includes('@')) return;
    try {
      localStorage.setItem(LOGIN_HINT_KEY, cleaned);
    } catch {
      // ignore storage errors
    }
  }

  // drive.appdata scope is sufficient for Drive about.get (user.emailAddress)
  function rememberAccountEmail(token) {
    try {
      fetch('https://www.googleapis.com/drive/v3/about?fields=user(emailAddress)', {
        headers: { Authorization: `Bearer ${token}` },
      })
        .then(res => (res.ok ? res.json() : null))
        .then(data => {
          if (data && data.user) saveLoginHint(data.user.emailAddress);
        })
        .catch(() => {});
    } catch {
      // ignore
    }
  }

  function saveSessionToken(token, expiresInSec) {
    accessToken = token;
    tokenExpiresAt = Date.now() + (Number(expiresInSec || 3600) - 60) * 1000;
    try {
      localStorage.setItem(TOKEN_KEY, accessToken);
      localStorage.setItem(TOKEN_EXP_KEY, String(tokenExpiresAt));
      sessionStorage.removeItem(TOKEN_KEY);
      sessionStorage.removeItem(TOKEN_EXP_KEY);
      sessionStorage.removeItem(AUTO_AUTH_ATTEMPT_KEY);
    } catch {
      // ignore storage errors
    }
    rememberAccountEmail(token);
  }

  function clearSessionToken() {
    accessToken = null;
    tokenExpiresAt = 0;
    try {
      localStorage.removeItem(TOKEN_KEY);
      localStorage.removeItem(TOKEN_EXP_KEY);
      sessionStorage.removeItem(TOKEN_KEY);
      sessionStorage.removeItem(TOKEN_EXP_KEY);
    } catch {
      // ignore storage errors
    }
  }

  function canAttemptAutoAuth() {
    try {
      return !sessionStorage.getItem(AUTO_AUTH_ATTEMPT_KEY);
    } catch {
      return false;
    }
  }

  function markAutoAuthAttempted() {
    try {
      sessionStorage.setItem(AUTO_AUTH_ATTEMPT_KEY, '1');
    } catch {
      // ignore storage errors
    }
  }

  function getClientId() {
    const fromConfig = (window.APP_CONFIG && window.APP_CONFIG.googleClientId || '').trim();
    if (fromConfig) return fromConfig;
    try {
      return (localStorage.getItem(CLIENT_ID_STORAGE_KEY) || '').trim();
    } catch {
      return '';
    }
  }

  function setCustomClientId(clientId) {
    try {
      const cleaned = (clientId || '').trim();
      if (cleaned) {
        localStorage.setItem(CLIENT_ID_STORAGE_KEY, cleaned);
      } else {
        localStorage.removeItem(CLIENT_ID_STORAGE_KEY);
      }
    } catch (e) {
      console.warn('Failed to save client ID:', e);
    }
  }

  function getRedirectUri() {
    return window.location.origin + window.location.pathname;
  }

  function getSyncMeta() {
    try {
      const raw = localStorage.getItem(SYNC_META_KEY);
      return raw ? JSON.parse(raw) : { enabled: false, lastSyncedAt: null };
    } catch {
      return { enabled: false, lastSyncedAt: null };
    }
  }

  function saveSyncMeta(meta) {
    try {
      localStorage.setItem(SYNC_META_KEY, JSON.stringify(meta));
    } catch (e) {
      console.warn('Failed to save sync meta:', e);
    }
  }

  function generateState() {
    const bytes = new Uint8Array(16);
    if (window.crypto && window.crypto.getRandomValues) {
      window.crypto.getRandomValues(bytes);
      return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
    }
    return Math.random().toString(36).slice(2) + Date.now().toString(36);
  }

  function startRedirectAuth({ prompt = 'select_account' } = {}) {
    const clientId = getClientId();
    if (!clientId) {
      throw new Error('尚未設定 Google OAuth Client ID');
    }

    if (prompt === 'none') {
      markAutoAuthAttempted();
    }

    const stateStr = generateState();
    try {
      sessionStorage.setItem(OAUTH_STATE_KEY, stateStr);
    } catch {
      // ignore storage errors
    }

    const params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: getRedirectUri(),
      response_type: 'token',
      scope: DRIVE_SCOPE,
      include_granted_scopes: 'true',
      prompt,
      state: stateStr,
    });
    const loginHint = getLoginHint();
    if (prompt === 'none' && loginHint) {
      params.set('login_hint', loginHint);
    }

    window.location.assign(`https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`);
  }

  function consumeRedirectCallback() {
    const hash = window.location.hash || '';
    if (!hash || (!hash.includes('access_token=') && !hash.includes('hub_token=') && !hash.includes('error='))) {
      return { handled: false };
    }

    const params = new URLSearchParams(hash.slice(1));
    // Clean token/error from URL bar immediately
    try {
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
    } catch {
      // ignore history errors
    }

    const hubToken = params.get('hub_token');
    if (hubToken) {
      saveLoginHint(params.get('hub_email'));
      const hubExpMs = Number(params.get('hub_exp') || 0);
      const remainingSec = Math.floor((hubExpMs - Date.now()) / 1000);
      if (remainingSec > 30) {
        saveSessionToken(hubToken, remainingSec + 60);
        saveSyncMeta({ ...getSyncMeta(), enabled: true });
        return { handled: true, ok: true };
      }
      return {
        handled: true,
        ok: false,
        error: '連結憑證已過期',
      };
    }

    let expectedState = null;
    try {
      expectedState = sessionStorage.getItem(OAUTH_STATE_KEY);
      sessionStorage.removeItem(OAUTH_STATE_KEY);
    } catch {
      // ignore storage errors
    }

    const error = params.get('error');
    if (error) {
      return {
        handled: true,
        ok: false,
        error: params.get('error_description') || error,
      };
    }

    const returnedState = params.get('state');
    if (expectedState && returnedState && expectedState !== returnedState) {
      return {
        handled: true,
        ok: false,
        error: 'Google 授權驗證狀態不符，請重新點擊「雲端同步」',
      };
    }

    const token = params.get('access_token');
    if (!token) {
      return {
        handled: true,
        ok: false,
        error: '未取得 Google 授權憑證，請重試',
      };
    }

    saveSessionToken(token, params.get('expires_in') || 3600);
    return { handled: true, ok: true };
  }

  function isTokenValid() {
    return Boolean(accessToken && Date.now() < tokenExpiresAt);
  }

  async function driveFetch(url, options = {}) {
    if (!isTokenValid()) {
      const err = new Error('AUTH_EXPIRED');
      err.code = 'AUTH_EXPIRED';
      throw err;
    }
    const headers = new Headers(options.headers || {});
    headers.set('Authorization', `Bearer ${accessToken}`);
    const res = await fetch(url, { ...options, headers });
    if (res.status === 401) {
      clearSessionToken();
      const err = new Error('AUTH_EXPIRED');
      err.code = 'AUTH_EXPIRED';
      throw err;
    }
    if (!res.ok) {
      const text = await res.text();
      throw new Error(`Google Drive API 錯誤 (${res.status}): ${text.slice(0, 160)}`);
    }
    return res;
  }

  async function findSyncFileId() {
    if (cachedFileId) return cachedFileId;
    const q = encodeURIComponent(`name='${SYNC_FILENAME}' and trashed=false`);
    const url = `https://www.googleapis.com/drive/v3/files?spaces=appDataFolder&q=${q}&fields=files(id,name,modifiedTime)&pageSize=1`;
    const res = await driveFetch(url);
    const data = await res.json();
    if (data.files && data.files.length > 0) {
      cachedFileId = data.files[0].id;
      return cachedFileId;
    }
    return null;
  }

  async function downloadCloudState() {
    const fileId = await findSyncFileId();
    if (!fileId) return null;
    const url = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`;
    const res = await driveFetch(url);
    return res.json();
  }

  async function uploadCloudState(payload) {
    const fileId = await findSyncFileId();
    const jsonStr = JSON.stringify(payload);

    if (fileId) {
      const url = `https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(fileId)}?uploadType=media`;
      await driveFetch(url, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json; charset=UTF-8' },
        body: jsonStr,
      });
      return fileId;
    }

    const boundary = 'readbible_boundary_' + Math.random().toString(36).slice(2);
    const metadata = {
      name: SYNC_FILENAME,
      parents: ['appDataFolder'],
    };
    const multipartBody =
      `--${boundary}\r\n` +
      `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
      `${JSON.stringify(metadata)}\r\n` +
      `--${boundary}\r\n` +
      `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
      `${jsonStr}\r\n` +
      `--${boundary}--`;

    const url = 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id';
    const res = await driveFetch(url, {
      method: 'POST',
      headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
      body: multipartBody,
    });
    const created = await res.json();
    cachedFileId = created.id;
    return cachedFileId;
  }

  function createEmptyYearData() {
    return {
      progress: {},
      notes: {},
      progressMeta: {},
      notesMeta: {},
    };
  }

  function hasAnyYearData(yd) {
    if (!yd || typeof yd !== 'object') return false;
    return (
      Object.keys(yd.progress || {}).length > 0 ||
      Object.keys(yd.notes || {}).length > 0 ||
      Object.keys(yd.progressMeta || {}).length > 0 ||
      Object.keys(yd.notesMeta || {}).length > 0
    );
  }

  function normalizeYearData(raw) {
    if (!raw || typeof raw !== 'object') return createEmptyYearData();
    return {
      progress: { ...(raw.progress || {}) },
      notes: { ...(raw.notes || {}) },
      progressMeta: { ...(raw.progressMeta || {}) },
      notesMeta: { ...(raw.notesMeta || {}) },
    };
  }

  /**
   * Convert either legacy v1 (flat progress/notes) or v2 (years: { "2026": ... })
   * into normalized { years: { ... } } map.
   */
  function normalizeYears(rawState, defaultYear) {
    const fallbackYear = String(defaultYear || new Date().getFullYear());
    const years = {};
    if (!rawState || typeof rawState !== 'object') return years;

    if (rawState.years && typeof rawState.years === 'object') {
      for (const [yr, data] of Object.entries(rawState.years)) {
        if (/^\d{4}$/.test(yr)) {
          years[yr] = normalizeYearData(data);
        }
      }
      return years;
    }

    // Legacy v1 flat format
    const legacyData = normalizeYearData(rawState);
    if (hasAnyYearData(legacyData)) {
      years[fallbackYear] = legacyData;
    }
    return years;
  }

  function mergeYearData(localYear, cloudYear) {
    const lData = normalizeYearData(localYear);
    const cData = normalizeYearData(cloudYear);

    const mergedProgress = {};
    const mergedProgressMeta = {};
    const allProgressDays = new Set([
      ...Object.keys(lData.progress),
      ...Object.keys(cData.progress),
      ...Object.keys(lData.progressMeta),
      ...Object.keys(cData.progressMeta),
    ]);

    for (const dayId of allProgressDays) {
      const lVal = lData.progress[dayId];
      const cVal = cData.progress[dayId];
      const lTs = Number(lData.progressMeta[dayId] || 0);
      const cTs = Number(cData.progressMeta[dayId] || 0);

      if (lTs === 0 && cTs === 0) {
        if (lVal || cVal) {
          const ot = Boolean((lVal && lVal.ot) || (cVal && cVal.ot));
          const nt = Boolean((lVal && lVal.nt) || (cVal && cVal.nt));
          if (ot || nt) mergedProgress[dayId] = { ot, nt };
        }
      } else if (cTs > lTs) {
        if (cVal && (cVal.ot || cVal.nt)) mergedProgress[dayId] = { ot: Boolean(cVal.ot), nt: Boolean(cVal.nt) };
        mergedProgressMeta[dayId] = cTs;
      } else {
        if (lVal && (lVal.ot || lVal.nt)) mergedProgress[dayId] = { ot: Boolean(lVal.ot), nt: Boolean(lVal.nt) };
        if (lTs > 0) mergedProgressMeta[dayId] = lTs;
      }
    }

    const mergedNotes = {};
    const mergedNotesMeta = {};
    const allNoteDays = new Set([
      ...Object.keys(lData.notes),
      ...Object.keys(cData.notes),
      ...Object.keys(lData.notesMeta),
      ...Object.keys(cData.notesMeta),
    ]);

    for (const dayId of allNoteDays) {
      const lNote = lData.notes[dayId];
      const cNote = cData.notes[dayId];
      const lTs = Number(lData.notesMeta[dayId] || 0);
      const cTs = Number(cData.notesMeta[dayId] || 0);

      if (lTs === 0 && cTs === 0) {
        const chosen = lNote || cNote;
        if (chosen && chosen.trim()) mergedNotes[dayId] = chosen;
      } else if (cTs > lTs) {
        if (cNote && cNote.trim()) mergedNotes[dayId] = cNote;
        mergedNotesMeta[dayId] = cTs;
      } else {
        if (lNote && lNote.trim()) mergedNotes[dayId] = lNote;
        if (lTs > 0) mergedNotesMeta[dayId] = lTs;
      }
    }

    return {
      progress: mergedProgress,
      notes: mergedNotes,
      progressMeta: mergedProgressMeta,
      notesMeta: mergedNotesMeta,
    };
  }

  /**
   * Merge local and cloud multi-year archives per year and per day using timestamps
   * so edits on different years/days across mobile & desktop never overwrite each other.
   */
  function mergeStates(localState, cloudState, defaultYear) {
    const localYears = normalizeYears(localState, defaultYear);
    const cloudYears = normalizeYears(cloudState, defaultYear);
    const allYearKeys = new Set([
      ...Object.keys(localYears),
      ...Object.keys(cloudYears),
    ]);

    const mergedYears = {};
    for (const yr of allYearKeys) {
      mergedYears[yr] = mergeYearData(localYears[yr], cloudYears[yr]);
    }
    return { schemaVersion: 2, years: mergedYears };
  }

  function disconnect() {
    if (accessToken) {
      try {
        fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(accessToken)}`, {
          method: 'POST',
          headers: { 'Content-type': 'application/x-www-form-urlencoded' },
        }).catch(() => {});
      } catch {
        // ignore revoke errors
      }
    }
    clearSessionToken();
    cachedFileId = null;
    try {
      localStorage.removeItem(LOGIN_HINT_KEY);
    } catch {
      // ignore storage errors
    }
    saveSyncMeta({ enabled: false, lastSyncedAt: null });
  }

  window.DriveSync = {
    getClientId,
    setCustomClientId,
    getRedirectUri,
    getSyncMeta,
    saveSyncMeta,
    startRedirectAuth,
    consumeRedirectCallback,
    canAttemptAutoAuth,
    isTokenValid,
    downloadCloudState,
    uploadCloudState,
    createEmptyYearData,
    normalizeYears,
    mergeStates,
    disconnect,
  };
})();
