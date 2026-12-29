/**
 * ui.js — Shared UI helpers used by both encrypt and decrypt pages.
 * Depends on: crypto.js (must be loaded first)
 */

// ── Live cipher-scramble preview strip ───────────────────────────────────────
const _glyphs = '!<>-_\\/[]{}—=+*^?#$%';
let _scrambleTimer = null;

function _randomGlyphs(len) {
    let s = '';
    for (let i = 0; i < len; i++) s += _glyphs[Math.floor(Math.random() * _glyphs.length)];
    return s;
}

/**
 * Animate the cipher-strip element with a scramble effect.
 * @param {string} source - The raw input to visualise
 */
function runCipherPreview(source) {
    const el = document.getElementById('cipherText');
    if (!el) return;
    clearTimeout(_scrambleTimer);
    if (!source) { el.textContent = 'waiting for input…'; return; }

    const target = btoa(unescape(encodeURIComponent(source))).slice(0, 40);
    let frame = 0;
    const total = 10;

    (function tick() {
        if (frame >= total) {
            el.textContent = target + (source.length > 40 ? '…' : '');
            return;
        }
        const revealed = Math.floor((frame / total) * target.length);
        el.textContent = target.slice(0, revealed) + _randomGlyphs(target.length - revealed);
        frame++;
        _scrambleTimer = setTimeout(tick, 35);
    })();
}

// ── Expiry countdown formatter ────────────────────────────────────────────────
/**
 * Format an ISO timestamp into a human-readable "Expires in X" string.
 * @param {string|null} isoDateStr
 * @returns {string}
 */
function formatTimeRemaining(isoDateStr) {
    if (!isoDateStr) return 'Expires soon';
    const diff = new Date(isoDateStr).getTime() - Date.now();
    if (diff <= 0) return 'Expired';
    const mins = Math.round(diff / 60_000);
    if (mins < 60) return `Expires in ${mins} min${mins === 1 ? '' : 's'}`;
    const hours = Math.round(mins / 60);
    if (hours < 24) return `Expires in ${hours} hour${hours === 1 ? '' : 's'}`;
    const days = Math.round(hours / 24);
    return `Expires in ${days} day${days === 1 ? '' : 's'}`;
}

// ── Decrypted content renderer ────────────────────────────────────────────────
/**
 * Render decrypted content into #dmessage.
 * Handles plain text, binary data-URL files, or combined { file, text } payloads.
 * Displays attached file on top ("up file for download") and message text below ("message downside").
 * @param {string} content
 */
function _parseSafeDataUrl(url) {
    if (typeof url !== 'string') return null;
    const trimmed = url.trim();
    const match = trimmed.match(
        /^data:([a-zA-Z0-9!#$&^_.+-]+\/[a-zA-Z0-9!#$&^_.+-]+)(?:;name=([^;,]+))?;base64,([A-Za-z0-9+/=]+)$/
    );
    if (!match) return null;

    const mimeType = match[1].toLowerCase();
    // Block active HTML/SVG data URLs from being treated as safe previewable files
    if (mimeType === 'text/html' || mimeType === 'application/xhtml+xml' || mimeType === 'image/svg+xml') {
        return null;
    }

    let rawName = '';
    if (match[2]) {
        try {
            rawName = decodeURIComponent(match[2]);
        } catch {
            rawName = '';
        }
    }
    const ext = (mimeType.split('/')[1] || 'bin').replace(/[^a-zA-Z0-9]/g, '') || 'bin';
    const cleanName = rawName.replace(/[\\/\x00-\x1f]/g, '_').trim() || `decrypted_document.${ext}`;

    return {
        url: `data:${mimeType};base64,${match[3]}`,
        mimeType,
        fileName: cleanName,
    };
}

function displayDecryptedMessage(content) {
    const el = document.getElementById('dmessage');
    if (!el) return;

    el.replaceChildren();

    let rawFileUrl = null;
    let textMessage = null;

    if (typeof content === 'string' && content.trim().startsWith('{') && content.trim().endsWith('}')) {
        try {
            const parsed = JSON.parse(content);
            if (parsed && typeof parsed === 'object') {
                if (typeof parsed.file === 'string') rawFileUrl = parsed.file;
                if (typeof parsed.text === 'string') textMessage = parsed.text;
            }
        } catch {
            // Not valid JSON, continue with legacy fallback
        }
    }

    if (!rawFileUrl && !textMessage) {
        if (typeof content === 'string' && content.startsWith('data:')) {
            rawFileUrl = content;
        } else {
            textMessage = content;
        }
    }

    const parsedFile = rawFileUrl ? _parseSafeDataUrl(rawFileUrl) : null;
    const fileUrl = parsedFile ? parsedFile.url : null;
    const fileName = parsedFile ? parsedFile.fileName : 'decrypted_file';
    const mimeType = parsedFile ? parsedFile.mimeType : 'application/octet-stream';

    el.classList.toggle('has-file', Boolean(fileUrl));

    if (rawFileUrl && !parsedFile && !textMessage) {
        textMessage = 'Blocked unsafe or invalid file payload.';
    }

    if (fileUrl) {
        const ICON_MAP = {
            'image/': { color: '#10b981', svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="36" height="36" fill="none" stroke="#10b981" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="2" ry="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/></svg>` },
            'application/pdf': { color: '#ef4444', svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="36" height="36" fill="none" stroke="#ef4444" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg>` },
            'audio/': { color: '#8b5cf6', svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="36" height="36" fill="none" stroke="#8b5cf6" stroke-width="2"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>` },
            'video/': { color: '#f59e0b', svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="36" height="36" fill="none" stroke="#f59e0b" stroke-width="2"><polygon points="23 7 16 12 23 17 23 7"/><rect x="1" y="5" width="15" height="14" rx="2" ry="2"/></svg>` },
        };
        const DEFAULT_ICON = { color: '#3b82f6', svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="36" height="36" fill="none" stroke="#3b82f6" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg>` };

        let icon = DEFAULT_ICON;
        for (const [prefix, val] of Object.entries(ICON_MAP)) {
            if (mimeType.startsWith(prefix) || mimeType === prefix) { icon = val; break; }
        }

        const container = document.createElement('div');
        container.className = 'pdf-download-container';
        container.style.borderLeft = `4px solid ${icon.color}`;

        const iconSpan = document.createElement('span');
        iconSpan.className = 'pdf-icon';
        iconSpan.innerHTML = icon.svg;

        const infoDiv = document.createElement('div');
        infoDiv.className = 'pdf-info';

        const nameSpan = document.createElement('span');
        nameSpan.className = 'pdf-name';
        nameSpan.style.wordBreak = 'break-all';
        nameSpan.textContent = fileName;
        infoDiv.appendChild(nameSpan);

        container.appendChild(iconSpan);
        container.appendChild(infoDiv);

        const isImage = mimeType.startsWith('image/');
        const isPdf = mimeType === 'application/pdf' || fileName.toLowerCase().endsWith('.pdf');
        const eyeSvg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>';

        if (isImage) {
            const viewBtn = document.createElement('button');
            viewBtn.type = 'button';
            viewBtn.id = 'decryptedViewImageBtn';
            viewBtn.setAttribute('title', 'View Image');
            viewBtn.setAttribute('aria-label', 'View Image');
            viewBtn.style.cssText = 'background: transparent; border: none; box-shadow: none; color: inherit; cursor: pointer; padding: 6px; margin-right: 4px; display: inline-flex; align-items: center; justify-content: center;';
            viewBtn.innerHTML = eyeSvg;

            const viewerImg = document.createElement('img');
            viewerImg.id = 'decryptedPhotoViewerImg';
            viewerImg.setAttribute('src', fileUrl);
            viewerImg.setAttribute('alt', fileName);
            viewerImg.style.display = 'none';

            viewBtn.onclick = () => {
                if (typeof Viewer === 'undefined') return;
                if (!viewerImg._viewer) {
                    viewerImg._viewer = new Viewer(viewerImg, {
                        inline: false,
                        navbar: false,
                        title: false,
                    });
                }
                viewerImg._viewer.show();
            };

            container.appendChild(viewBtn);
            container.appendChild(viewerImg);
        } else if (isPdf) {
            const viewPdfBtn = document.createElement('button');
            viewPdfBtn.type = 'button';
            viewPdfBtn.id = 'decryptedViewPdfBtn';
            viewPdfBtn.setAttribute('title', 'View PDF');
            viewPdfBtn.setAttribute('aria-label', 'View PDF');
            viewPdfBtn.style.cssText = 'background: transparent; border: none; box-shadow: none; color: inherit; cursor: pointer; padding: 6px; margin-right: 4px; display: inline-flex; align-items: center; justify-content: center;';
            viewPdfBtn.innerHTML = eyeSvg;
            viewPdfBtn.onclick = () => openPdfViewerModal(fileUrl, fileName);

            container.appendChild(viewPdfBtn);
        }

        const dlLink = document.createElement('a');
        dlLink.className = 'pdf-dl-btn';
        dlLink.setAttribute('href', fileUrl);
        dlLink.setAttribute('download', fileName);

        const dlText = document.createElement('span');
        dlText.textContent = 'Download File';
        dlLink.appendChild(dlText);
        dlLink.insertAdjacentHTML(
            'beforeend',
            '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>'
        );

        container.appendChild(dlLink);
        el.appendChild(container);
    }

    if (textMessage) {
        if (fileUrl) {
            const textDiv = document.createElement('div');
            textDiv.className = 'decrypted-text';
            textDiv.id = 'decryptedTextMessage';
            textDiv.textContent = textMessage;
            el.appendChild(textDiv);
        } else {
            el.textContent = textMessage;
        }
    }
}

/**
 * Open a PDF.js canvas modal to preview a decrypted PDF without leaving the page.
 * @param {string} fileUrl - Data URL, Blob URL, or HTTP URL of the PDF
 * @param {string} fileName - Display name for the modal toolbar
 */
function openPdfViewerModal(fileUrl, fileName) {
    if (typeof pdfjsLib === 'undefined') {
        window.open(fileUrl, '_blank', 'noopener');
        return;
    }

    pdfjsLib.GlobalWorkerOptions.workerSrc =
        'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';

    let modal = document.getElementById('pdfViewerModal');
    if (!modal) {
        modal = document.createElement('div');
        modal.id = 'pdfViewerModal';
        modal.className = 'pdf-viewer-modal';
        modal.innerHTML = `
            <div class="pdf-viewer-toolbar">
                <span class="pdf-viewer-title" id="pdfViewerTitle"></span>
                <div class="pdf-viewer-controls">
                    <button type="button" class="pdf-viewer-btn" id="pdfPrevBtn" title="Previous Page">Prev</button>
                    <span class="pdf-viewer-page-info" id="pdfPageInfo">1 / 1</span>
                    <button type="button" class="pdf-viewer-btn" id="pdfNextBtn" title="Next Page">Next</button>
                    <button type="button" class="pdf-viewer-btn" id="pdfZoomOutBtn" title="Zoom Out">-</button>
                    <span class="pdf-viewer-page-info" id="pdfZoomInfo">125%</span>
                    <button type="button" class="pdf-viewer-btn" id="pdfZoomInBtn" title="Zoom In">+</button>
                    <button type="button" class="pdf-viewer-btn" id="pdfCloseBtn" title="Close (Esc)">✕</button>
                </div>
            </div>
            <div class="pdf-viewer-body" id="pdfViewerBody">
                <div class="pdf-viewer-status" id="pdfViewerStatus">Loading PDF…</div>
                <canvas id="pdfViewerCanvas" style="display:none;"></canvas>
            </div>`;
        document.body.appendChild(modal);
    }

    const titleEl = document.getElementById('pdfViewerTitle');
    const prevBtn = document.getElementById('pdfPrevBtn');
    const nextBtn = document.getElementById('pdfNextBtn');
    const pageInfoEl = document.getElementById('pdfPageInfo');
    const zoomOutBtn = document.getElementById('pdfZoomOutBtn');
    const zoomInBtn = document.getElementById('pdfZoomInBtn');
    const zoomInfoEl = document.getElementById('pdfZoomInfo');
    const closeBtn = document.getElementById('pdfCloseBtn');
    const statusEl = document.getElementById('pdfViewerStatus');
    const canvas = document.getElementById('pdfViewerCanvas');

    titleEl.textContent = fileName || 'Document.pdf';
    statusEl.textContent = 'Loading PDF…';
    statusEl.style.display = 'block';
    canvas.style.display = 'none';
    modal.classList.add('open');

    let pdfDoc = null;
    let currentPage = 1;
    let scale = 1.25;
    let renderTask = null;

    const closeModal = () => {
        modal.classList.remove('open');
        document.removeEventListener('keydown', onKeyDown);
        if (pdfDoc) {
            pdfDoc.destroy();
            pdfDoc = null;
        }
    };

    const onKeyDown = (e) => {
        if (e.key === 'Escape') closeModal();
        else if (e.key === 'ArrowLeft' && currentPage > 1) { currentPage--; renderPage(); }
        else if (e.key === 'ArrowRight' && pdfDoc && currentPage < pdfDoc.numPages) { currentPage++; renderPage(); }
    };

    closeBtn.onclick = closeModal;
    modal.onclick = (e) => {
        if (e.target === modal || e.target.id === 'pdfViewerBody') closeModal();
    };
    document.addEventListener('keydown', onKeyDown);

    const renderPage = async () => {
        if (!pdfDoc) return;
        if (renderTask) {
            try { renderTask.cancel(); } catch (_) {}
        }

        const page = await pdfDoc.getPage(currentPage);
        const outputScale = window.devicePixelRatio || 1;
        const viewport = page.getViewport({ scale });

        canvas.width = Math.floor(viewport.width * outputScale);
        canvas.height = Math.floor(viewport.height * outputScale);
        canvas.style.width = `${Math.floor(viewport.width)}px`;
        canvas.style.height = `${Math.floor(viewport.height)}px`;

        const ctx = canvas.getContext('2d');
        const transform = outputScale !== 1 ? [outputScale, 0, 0, outputScale, 0, 0] : null;

        statusEl.style.display = 'none';
        canvas.style.display = 'block';

        pageInfoEl.textContent = `${currentPage} / ${pdfDoc.numPages}`;
        zoomInfoEl.textContent = `${Math.round(scale * 100)}%`;
        prevBtn.disabled = currentPage <= 1;
        nextBtn.disabled = currentPage >= pdfDoc.numPages;

        renderTask = page.render({ canvasContext: ctx, viewport, transform });
        try {
            await renderTask.promise;
        } catch (err) {
            if (err?.name !== 'RenderingCancelledException') {
                statusEl.textContent = 'Failed to render PDF page.';
                statusEl.style.display = 'block';
            }
        }
    };

    prevBtn.onclick = () => { if (currentPage > 1) { currentPage--; renderPage(); } };
    nextBtn.onclick = () => { if (pdfDoc && currentPage < pdfDoc.numPages) { currentPage++; renderPage(); } };
    zoomOutBtn.onclick = () => { if (scale > 0.5) { scale = Math.max(0.5, +(scale - 0.25).toFixed(2)); renderPage(); } };
    zoomInBtn.onclick = () => { if (scale < 3.0) { scale = Math.min(3.0, +(scale + 0.25).toFixed(2)); renderPage(); } };

    let docSource = fileUrl;
    if (fileUrl.startsWith('data:')) {
        const base64Part = fileUrl.split(',')[1] || '';
        const binary = atob(base64Part);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
        docSource = { data: bytes };
    }

    pdfjsLib.getDocument(docSource).promise
        .then(doc => {
            pdfDoc = doc;
            renderPage();
        })
        .catch(() => {
            statusEl.textContent = 'Could not load PDF preview. Please use Download File.';
            statusEl.style.display = 'block';
            canvas.style.display = 'none';
        });
}

// ── Modal / result panel ──────────────────────────────────────────────────────
/**
 * Bind Copy and Close buttons inside the result panel.
 * @param {string|null} uid - Secret ID for cleanup after close (encrypt page doesn't need it)
 */
function bindModalButtons(uid = null) {
    // Copy buttons
    document.querySelectorAll('.copy-btn').forEach(btn => {
        btn.onclick = () => {
            const targetEl = document.getElementById(btn.getAttribute('data-target'));
            let text = '';
            if (targetEl) {
                const textOnlyEl = targetEl.querySelector('#decryptedTextMessage');
                if (textOnlyEl) {
                    text = textOnlyEl.textContent || '';
                } else if (!targetEl.querySelector('.pdf-download-container')) {
                    text = targetEl.textContent || '';
                } else {
                    text = targetEl.querySelector('.pdf-name')?.textContent || '';
                }
            }
            const spanEl = document.getElementById(btn.getAttribute('data-span'));
            navigator.clipboard.writeText(text).then(() => {
                const orig = btn.innerHTML;
                btn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 6 9 17l-5-5"/></svg>Copied';
                if (spanEl) spanEl.textContent = 'Copied!';
                setTimeout(() => { btn.innerHTML = orig; if (spanEl) spanEl.textContent = ''; }, 1600);
            }).catch(err => console.error('Clipboard error:', err));
        };
    });

    // Close / reset button
    const closeBtn = document.getElementById('close');
    if (!closeBtn) return;

    closeBtn.onclick = (e) => {
        // <a> tags on the decrypter page navigate away — let them
        if (closeBtn.tagName === 'A') return;
        e.preventDefault();
        _dismissModal();
        _resetEncryptForm();
    };
}

/** Hide the result panel and restore the encrypt form. */
function _dismissModal() {
    const modal = document.querySelector('.modal_content');
    const card = document.getElementById('card');
    if (card) card.classList.remove('result-mode');
    if (modal) modal.classList.remove('show');
}

function _resetEncryptForm() {
    const msg = document.getElementById('message');
    if (msg) {
        if ('value' in msg) msg.value = '';
        msg.innerText = '';
        msg.textContent = '';
        delete msg.dataset.fileData;
        delete msg.dataset.pdfData;
        msg.style.display = 'block';
    }

    const pass = document.getElementById('pass');
    if (pass) {
        pass.value = '';
        const pill = document.getElementById('pwPill');
        if (pill) pill.classList.remove('expanded', 'has-password');
    }

    const fileInput = document.getElementById('pdf-select');
    if (fileInput) fileInput.value = '';

    const filePill = document.getElementById('filePill');
    if (filePill) filePill.style.display = 'none';

    const stegSelect = document.getElementById('steg-select');
    if (stegSelect) stegSelect.value = '';

    const stegWrap = document.getElementById('stegEncryptWrap');
    if (stegWrap) stegWrap.style.display = 'none';

    const stegMessage = document.getElementById('stegMessage');
    if (stegMessage) stegMessage.value = '';

    const stegCoverCard = document.getElementById('stegCoverCard');
    if (stegCoverCard) stegCoverCard.classList.remove('has-file', 'drag-over');

    const stegCoverTitleText = document.getElementById('stegCoverTitleText');
    if (stegCoverTitleText) stegCoverTitleText.textContent = 'Drop cover image';

    const stegBoundBytes = document.getElementById('stegBoundBytes');
    if (stegBoundBytes) stegBoundBytes.textContent = '0 B bound';

    const stegDropzone = document.getElementById('stegDropzone');
    if (stegDropzone) {
        stegDropzone.classList.remove('active', 'has-file', 'drag-over');
        stegDropzone.style.display = 'none';
        const sp = document.getElementById('stegDropzoneText');
        if (sp) sp.innerHTML = '<span class="browse">Choose carrier image</span> (PNG, JPG) or drag it here';
    }

    const inputActionsBar = document.getElementById('inputActionsBar');
    if (inputActionsBar) inputActionsBar.style.display = 'flex';

    const imageDownloadBox = document.getElementById('imageDownloadBox');
    if (imageDownloadBox) imageDownloadBox.style.display = 'none';

    const encodeBtn = document.getElementById('encode');
    if (encodeBtn) {
        encodeBtn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg> Encrypt &amp; create link';
    }

    const rawMessageBox = document.getElementById('rawMessageBox');
    if (rawMessageBox) rawMessageBox.hidden = false;

    ['expiryPill', 'burnPill'].forEach(id => {
        const option = document.getElementById(id);
        if (option) option.hidden = false;
    });

    const dropzone = document.getElementById('dropzone');
    if (dropzone) {
        dropzone.classList.remove('active');
        const sp = dropzone.querySelector('span');
        if (sp) sp.innerHTML = '<span class="browse">Choose a file</span> or drag it here';
    }

    const standardWrap = document.getElementById('standardEncryptWrap');
    if (standardWrap) standardWrap.style.display = 'block';

    document.querySelectorAll('.tab').forEach(t => {
        t.classList.toggle('active', t.dataset.tab === 'text');
    });

    runCipherPreview('');
    if (msg) msg.focus();
}

// ── Global modal dismiss (Escape when no sub-modal is open) ──────────────────
function initModalDismiss() {
    document.addEventListener('keydown', e => {
        if (e.key === 'Escape') {
            const pdfModal = document.getElementById('pdfViewerModal');
            if (pdfModal && pdfModal.classList.contains('open')) return;
            _dismissModal();
        }
    });
}

// ── Nav active-link highlighter ───────────────────────────────────────────────
function initNavActiveLink() {
    const path = window.location.pathname;
    document.querySelectorAll('.nav-link').forEach(link => {
        const href = link.getAttribute('href') || '';
        const isEncrypt = path === '/' && href === '/';
        const isDecrypt = (path.includes('decoder') || path.includes('decrypter'))
            && (href.includes('decoder') || href.includes('decrypter'));
        link.classList.toggle('active', isEncrypt || isDecrypt);
    });
}
