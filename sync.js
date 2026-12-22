(() => {
  'use strict';

  const SYNC_FILENAME = 'readbible-odb-sync.json';
  const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.appdata';
  const CLIENT_ID_STORAGE_KEY = 'readbible_google_client_id';
  const SYNC_META_KEY = 'readbible_sync_meta';

  let accessToken = null;
  let tokenExpiresAt = 0;
  let tokenClient = null;
  let cachedFileId = null;
  let gisLoadPromise = null;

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
      tokenClient = null;
    } catch (e) {
      console.warn('Failed to save client ID:', e);
    }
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

  function loadGisScript() {
    if (window.google && window.google.accounts && window.google.accounts.oauth2) {
      return Promise.resolve();
    }
    if (gisLoadPromise) return gisLoadPromise;

    gisLoadPromise = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://accounts.google.com/gsi/client';
      script.async = true;
      script.defer = true;
      script.onload = () => resolve();
      script.onerror = () => {
        gisLoadPromise = null;
        reject(new Error('無法載入 Google 登入元件，請確認網路連線或稍後再試。'));
      };
      document.head.appendChild(script);
    });
    return gisLoadPromise;
  }

  function requestAccessToken({ prompt = 'consent' } = {}) {
    const clientId = getClientId();
    if (!clientId) {
      return Promise.reject(new Error('尚未設定 Google OAuth Client ID'));
    }

    if (!(window.google && window.google.accounts && window.google.accounts.oauth2)) {
      loadGisScript().catch(() => {});
      return Promise.reject(new Error('Google 登入元件載入中，請再點一次「雲端同步」'));
    }

    return new Promise((resolve, reject) => {
      try {
        tokenClient = window.google.accounts.oauth2.initTokenClient({
          client_id: clientId,
          scope: DRIVE_SCOPE,
          callback: (resp) => {
            if (resp.error) {
              reject(new Error(resp.error_description || resp.error || 'Google 授權失敗'));
              return;
            }
            accessToken = resp.access_token;
            const expiresIn = Number(resp.expires_in || 3600);
            tokenExpiresAt = Date.now() + (expiresIn - 60) * 1000;
            resolve(accessToken);
          },
          error_callback: (err) => {
            const msg = String(err?.message || err?.type || '');
            if (err?.type === 'popup_failed_to_open' || msg.toLowerCase().includes('popup')) {
              reject(new Error('無法開啟 Google 登入視窗，請允許瀏覽器彈出式視窗（若在 LINE / FB 內建瀏覽器，請改用 Safari 或 Chrome 開啟）'));
            } else {
              reject(new Error(msg || 'Google 登入視窗已關閉或被封鎖'));
            }
          },
        });
        tokenClient.requestAccessToken({ prompt });
      } catch (e) {
        reject(e);
      }
    });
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
      accessToken = null;
      tokenExpiresAt = 0;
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

  /**
   * Merge local and cloud state per day using timestamps so edits on different days
   * across mobile & desktop never overwrite each other.
   */
  function mergeStates(localState, cloudState) {
    if (!cloudState || typeof cloudState !== 'object') {
      return {
        progress: { ...(localState.progress || {}) },
        notes: { ...(localState.notes || {}) },
        progressMeta: { ...(localState.progressMeta || {}) },
        notesMeta: { ...(localState.notesMeta || {}) },
      };
    }

    const mergedProgress = {};
    const mergedProgressMeta = {};
    const allProgressDays = new Set([
      ...Object.keys(localState.progress || {}),
      ...Object.keys(cloudState.progress || {}),
      ...Object.keys(localState.progressMeta || {}),
      ...Object.keys(cloudState.progressMeta || {}),
    ]);

    for (const dayId of allProgressDays) {
      const lVal = (localState.progress || {})[dayId];
      const cVal = (cloudState.progress || {})[dayId];
      const lTs = Number((localState.progressMeta || {})[dayId] || 0);
      const cTs = Number((cloudState.progressMeta || {})[dayId] || 0);

      if (lTs === 0 && cTs === 0) {
        // Legacy data without per-day timestamps: union OT/NT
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
      ...Object.keys(localState.notes || {}),
      ...Object.keys(cloudState.notes || {}),
      ...Object.keys(localState.notesMeta || {}),
      ...Object.keys(cloudState.notesMeta || {}),
    ]);

    for (const dayId of allNoteDays) {
      const lNote = (localState.notes || {})[dayId];
      const cNote = (cloudState.notes || {})[dayId];
      const lTs = Number((localState.notesMeta || {})[dayId] || 0);
      const cTs = Number((cloudState.notesMeta || {})[dayId] || 0);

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

  function disconnect() {
    if (accessToken && window.google?.accounts?.oauth2?.revoke) {
      try {
        window.google.accounts.oauth2.revoke(accessToken);
      } catch {
        // ignore revoke errors
      }
    }
    accessToken = null;
    tokenExpiresAt = 0;
    cachedFileId = null;
    saveSyncMeta({ enabled: false, lastSyncedAt: null });
  }

  window.DriveSync = {
    getClientId,
    setCustomClientId,
    getSyncMeta,
    saveSyncMeta,
    requestAccessToken,
    isTokenValid,
    downloadCloudState,
    uploadCloudState,
    mergeStates,
    disconnect,
  };
})();
