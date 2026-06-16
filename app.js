const viewer = document.getElementById("viewer");
const snippetsDiv = document.getElementById("snippets");
const fileInput = document.getElementById("fileInput");
const exportBtn = document.getElementById("exportPdf");

const SNAP_DISTANCE = 16;
const SNAP_RELEASE = 24;

let pageSize;
let snippets = [];

fileInput.onchange = async () => {
    if (!fileInput.files.length) return;
    
    viewer.innerHTML = "<div style='color: var(--text-muted)'>PDF wird geladen...</div>";
    snippets = [];
    snippetsDiv.innerHTML = "";

    const file = fileInput.files[0];
    const url = URL.createObjectURL(file);

    try {
        const pdf = await pdfjsLib.getDocument(url).promise;
        viewer.innerHTML = "";
        for (let i = 1; i <= pdf.numPages; i++) {
            await renderPage(pdf, i);
        }
    } catch (err) {
        alert("Fehler beim Laden der PDF: " + err.message);
        viewer.innerHTML = "";
    }
};

async function renderPage(pdf, pageNumber) {
    const page = await pdf.getPage(pageNumber);
    const viewport = page.getViewport({ scale: 1.5 });

    const pageDiv = document.createElement("div");
    pageDiv.className = "page";

    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    canvas.width = viewport.width;
    canvas.height = viewport.height;
    pageSize = { width: viewport.width, height: viewport.height };

    const overlay = document.createElement("div");
    overlay.className = "overlay";

    pageDiv.append(canvas, overlay);
    viewer.append(pageDiv);

    await page.render({ canvasContext: ctx, viewport }).promise;
    enableSelection(canvas, overlay, pageNumber);
}

function enableSelection(canvas, overlay, pageNumber) {
    overlay.addEventListener("mousedown", e => {
        if (e.target !== overlay) return; // Verhindert Fehler beim Klicken auf Handles

        const r = overlay.getBoundingClientRect();
        const startX = e.clientX - r.left;
        const startY = e.clientY - r.top;

        const rect = document.createElement("div");
        rect.className = "selection";
        rect.style.left = startX + "px";
        rect.style.top = startY + "px";
        overlay.append(rect);

        function onMove(ev) {
            const x = ev.clientX - r.left;
            const y = ev.clientY - r.top;

            // Wichtig: Fix für "Rückwärtsziehen" der Maus
            const left = Math.min(startX, x);
            const top = Math.min(startY, y);
            const width = Math.abs(x - startX);
            const height = Math.abs(y - startY);

            rect.style.left = left + "px";
            rect.style.top = top + "px";
            rect.style.width = width + "px";
            rect.style.height = height + "px";
        }

        function onUp() {
            overlay.removeEventListener("mousemove", onMove);
            overlay.removeEventListener("mouseup", onUp);

            const w = rect.offsetWidth;
            const h = rect.offsetHeight;

            if (w > 10 && h > 10) {
                addResizeHandles(rect);
                const snippet = {
                    id: crypto.randomUUID(),
                    page: pageNumber,
                    x: rect.offsetLeft,
                    y: rect.offsetTop,
                    w, h,
                    sourceCanvas: canvas,
                    previewCanvas: document.createElement("canvas"),
                    selectionDiv: rect
                };

                rect.__snippet = snippet;
                snippets.push(snippet);
                renderSnippetsList();
            } else {
                rect.remove();
            }
        }

        overlay.addEventListener("mousemove", onMove);
        overlay.addEventListener("mouseup", onUp);
    });
}

function addResizeHandles(rect) {
    ["nw", "ne", "sw", "se"].forEach(dir => {
        const h = document.createElement("div");
        h.className = `handle ${dir}`;
        rect.append(h);
        h.addEventListener("mousedown", e => startResize(e, rect, dir));
    });
}

function startResize(e, rect, dir) {
    e.stopPropagation();
    e.preventDefault();

    const overlay = rect.parentElement;
    const r = overlay.getBoundingClientRect();

    const start = {
        mouseX: e.clientX,
        mouseY: e.clientY,
        x: rect.offsetLeft,
        y: rect.offsetTop,
        w: rect.offsetWidth,
        h: rect.offsetHeight
    };

    function onMove(ev) {
        const dx = ev.clientX - start.mouseX;
        const dy = ev.clientY - start.mouseY;

        let x = start.x;
        let y = start.y;
        let w = start.w;
        let h = start.h;

        if (dir.includes("e")) w = Math.max(10, start.w + dx);
        if (dir.includes("s")) h = Math.max(10, start.h + dy);
        if (dir.includes("w")) {
            const maxW = start.x + start.w;
            x = Math.min(maxW - 10, start.x + dx);
            w = maxW - x;
        }
        if (dir.includes("n")) {
            const maxH = start.y + start.h;
            y = Math.min(maxH - 10, start.y + dy);
            h = maxH - y;
        }

        rect.style.left = x + "px";
        rect.style.top = y + "px";
        rect.style.width = w + "px";
        rect.style.height = h + "px";
    }

    function onUp() {
        document.removeEventListener("mousemove", onMove);
        document.removeEventListener("mouseup", onUp);

        const snippet = rect.__snippet;
        if (snippet) {
            snippet.x = rect.offsetLeft;
            snippet.y = rect.offsetTop;
            snippet.w = rect.offsetWidth;
            snippet.h = rect.offsetHeight;
            renderSnippetsList();
        }
    }

    document.addEventListener("mousemove", onMove);
    document.addEventListener("mouseup", onUp);
}

// Generiert die Liste links komplett neu basierend auf dem `snippets` Array
function renderSnippetsList() {
    snippetsDiv.innerHTML = "";

    snippets.forEach((snip, index) => {
        const card = document.createElement("div");
        card.className = "snippet-card";

        // Canvas rendern
        const c = snip.previewCanvas;
        c.width = snip.w;
        c.height = snip.h;
        c.getContext("2d").drawImage(
            snip.sourceCanvas,
            snip.x, snip.y, snip.w, snip.h,
            0, 0, snip.w, snip.h
        );

        // Buttons für Aktionen
        const actions = document.createElement("div");
        actions.className = "snippet-actions";

        const btnUp = document.createElement("button");
        btnUp.className = "btn-small";
        btnUp.innerHTML = "↑";
        btnUp.disabled = index === 0;
        btnUp.onclick = () => moveSnippet(index, -1);

        const btnDown = document.createElement("button");
        btnDown.className = "btn-small";
        btnDown.innerHTML = "↓";
        btnDown.disabled = index === snippets.length - 1;
        btnDown.onclick = () => moveSnippet(index, 1);

        const btnDel = document.createElement("button");
        btnDel.className = "btn-small btn-danger";
        btnDel.innerHTML = "Löschen";
        btnDel.onclick = () => deleteSnippet(snip);

        actions.append(btnUp, btnDown, btnDel);
        card.append(c, actions);
        snippetsDiv.append(card);
    });
}

function moveSnippet(index, direction) {
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= snippets.length) return;
    
    // Tausche Elemente im Array
    const temp = snippets[index];
    snippets[index] = snippets[targetIndex];
    snippets[targetIndex] = temp;
    
    renderSnippetsList();
}

function deleteSnippet(snip) {
    const index = snippets.indexOf(snip);
    if (index > -1) {
        snippets.splice(index, 1);
    }
    snip.selectionDiv.remove();
    renderSnippetsList();
}

exportBtn.onclick = async () => {
    if (!snippets.length) {
        alert('Keine Schnipsel vorhanden. Bitte schneide zuerst Bereiche aus.');
        return;
    }

    const pdfDoc = await PDFLib.PDFDocument.create();
    const pageW = pageSize.width;
    const pageH = pageSize.height;
    
    const PADDING = parseInt(document.getElementById('padding').value) || 16;
    const GAP = parseInt(document.getElementById('gap').value) || 16;

    let currentPage = pdfDoc.addPage([pageW, pageH]);
    let cursorY = pageH - PADDING;

    for (const snip of snippets) {
        const dataUrl = snip.previewCanvas.toDataURL("image/png");
        const img = await pdfDoc.embedPng(dataUrl);

        let imgW = snip.w;
        let imgH = snip.h;

        const maxWidth = Math.max(0, pageW - 2 * PADDING);
        if (imgW > maxWidth && maxWidth > 0) {
            const scale = maxWidth / imgW;
            imgW = imgW * scale;
            imgH = imgH * scale;
        }

        if (cursorY - imgH < PADDING) {
            currentPage = pdfDoc.addPage([pageW, pageH]);
            cursorY = pageH - PADDING;
        }

        const x = Math.max((pageW - imgW) / 2, PADDING);
        const y = cursorY - imgH;

        currentPage.drawImage(img, { x, y, width: imgW, height: imgH });
        cursorY = y - GAP;
    }

    const bytes = await pdfDoc.save();
    const blob = new Blob([bytes], { type: "application/pdf" });

    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "chorstimme_auszug.pdf";
    a.click();
};