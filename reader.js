(() => {
  'use strict';
  const settings = document.body.dataset;
  const root = new URL(settings.scope || './', location.href);
  const storageName = 'tfm-reader:key:' + root.pathname;
  const keyPattern = /^[A-Za-z0-9_-]{43}$/;
  const gate = document.getElementById('gate');
  const status = document.getElementById('status');
  const input = document.getElementById('reader-key');
  const copyButton = document.getElementById('copy');
  const textEncoder = new TextEncoder();
  let activeKey = '';
  let loadSequence = 0;

  function decodeKey(value) {
    if (!keyPattern.test(value)) return null;
    const alphabet = value.replace(/-/g, '+').replace(/_/g, '/');
    const bytes = Uint8Array.from(atob(alphabet + '='), ch => ch.charCodeAt(0));
    return bytes.length === 32 && btoa(String.fromCharCode(...bytes)).replace(/=+$/, '') === alphabet ? bytes : null;
  }

  function readInput(value) {
    const clean = value.trim();
    if (decodeKey(clean)) return clean;
    try {
      const parsed = new URL(clean, location.href);
      const key = new URLSearchParams(parsed.hash.slice(1)).get('k') || '';
      return decodeKey(key) ? key : '';
    } catch { return ''; }
  }

  function showInput(message) {
    gate.hidden = false;
    status.textContent = message;
  }

  function remember(value) {
    try {
      sessionStorage.setItem(storageName, value);
      activeKey = value;
      return true;
    } catch {
      showInput('此浏览器无法在标签页中保存解锁信息。请在允许会话存储的浏览器标签页中打开个人链接。');
      return false;
    }
  }

  async function openContent() {
    const sequence = ++loadSequence;
    gate.hidden = true;
    if (settings.type === 'index') {
      copyButton.hidden = false;
      status.textContent = '个人链接已载入，可选择阅读目录。';
      return;
    }
    status.textContent = '正在打开阅读内容…';
    if (!window.crypto?.subtle || (settings.type === 'html' && !window.DecompressionStream)) {
      status.textContent = '请在支持 Web Crypto 和 gzip 解压的新版 Safari、Chrome 或 Edge 中打开个人链接。';
      return;
    }
    try {
      const response = await fetch(new URL(settings.asset, location.href), { credentials: 'omit', referrerPolicy: 'no-referrer' });
      if (!response.ok) throw new Error('unavailable');
      const file = new Uint8Array(await response.arrayBuffer());
      if (file.length < 28) throw new Error('unavailable');
      const cryptoKey = await crypto.subtle.importKey('raw', decodeKey(activeKey), 'AES-GCM', false, ['decrypt']);
      const contents = await crypto.subtle.decrypt({
        name: 'AES-GCM', iv: file.subarray(0, 12), additionalData: textEncoder.encode(settings.id), tagLength: 128
      }, cryptoKey, file.subarray(12));
      if (sequence !== loadSequence) return;
      if (settings.type === 'pdf') {
        const url = URL.createObjectURL(new Blob([contents], { type: 'application/pdf' }));
        document.getElementById('open-pdf').href = url;
        const save = document.getElementById('download-pdf');
        save.href = url;
        save.download = settings.id.split('/').pop().replace(/\.html$/i, '').replace(/\.pdf$/i, '') + '.pdf';
        document.getElementById('preview').src = url;
        document.getElementById('pdf-panel').hidden = false;
        status.textContent = '可在此预览，也可打开原文以全屏阅读。';
        return;
      }
      const stream = new Blob([contents]).stream().pipeThrough(new DecompressionStream('gzip'));
      let source = await new Response(stream).text();
      if (sequence !== loadSequence) return;
      source = source.replace(/<head(?:\s[^>]*)?>/i, '$&<meta name="referrer" content="no-referrer">');
      document.open();
      document.write(source);
      document.close();
    } catch (error) {
      if (sequence !== loadSequence) return;
      if (error.name === 'OperationError') {
        showInput('解锁失败。请重新粘贴个人阅读链接或密钥。');
      } else {
        showInput('阅读内容未能载入。请检查网络后刷新此页重试。');
      }
    }
  }

  document.getElementById('unlock-form').addEventListener('submit', event => {
    event.preventDefault();
    const supplied = readInput(input.value);
    if (!supplied) {
      showInput('未识别出有效密钥。请粘贴完整的个人阅读链接或密钥。');
      return;
    }
    if (remember(supplied)) {
      input.value = '';
      openContent();
    }
  });

  copyButton?.addEventListener('click', async () => {
    const link = new URL('index.html', root);
    link.hash = 'k=' + activeKey;
    try {
      await navigator.clipboard.writeText(link.href);
      status.textContent = '已复制个人阅读链接。持有链接的人可以打开阅读库。';
    } catch {
      const field = document.createElement('input');
      field.value = link.href;
      field.readOnly = true;
      field.setAttribute('aria-label', '可手动复制的个人阅读链接');
      status.replaceChildren('长按下方地址即可复制个人链接。', field);
      field.select();
    }
  });

  const fragment = new URLSearchParams(location.hash.slice(1));
  const supplied = fragment.has('k') ? fragment.get('k') : null;
  if (supplied !== null) {
    const clean = new URL(location.href);
    clean.hash = fragment.has('a') ? encodeURIComponent(fragment.get('a')) : '';
    history.replaceState(history.state, '', clean);
    if (!decodeKey(supplied)) {
      showInput('此个人链接中的密钥不完整。请重新粘贴完整链接。');
      return;
    }
    if (!remember(supplied)) return;
  } else {
    try { activeKey = sessionStorage.getItem(storageName) || ''; } catch { /* Offer input below. */ }
  }
  if (decodeKey(activeKey)) openContent();
  else showInput(settings.type === 'index' ? '' : '请在此粘贴个人阅读链接或密钥。');
})();
