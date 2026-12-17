import React, { useEffect, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import pdfjsWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { Download, FileWarning, Loader2, ZoomIn, ZoomOut } from 'lucide-react';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfjsWorkerUrl;

interface PdfPreviewViewerProps {
  blobUrl: string;
  title: string;
  fileName?: string;
  showDownloadButton?: boolean;
}

const ZOOM_STEPS = [
  { label: '75%', widthClass: 'w-3/4 max-w-none' },
  { label: '100%', widthClass: 'w-full' },
  { label: '125%', widthClass: 'w-[125%] max-w-none' },
  { label: '150%', widthClass: 'w-[150%] max-w-none' },
  { label: '200%', widthClass: 'w-[200%] max-w-none' },
] as const;

export const PdfPreviewViewer: React.FC<PdfPreviewViewerProps> = ({
  blobUrl,
  title,
  fileName,
  showDownloadButton = true,
}) => {
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const pagesHostRef = useRef<HTMLDivElement | null>(null);
  const [zoomIndex, setZoomIndex] = useState(1);
  const [numPages, setNumPages] = useState<number>(0);
  const [loading, setLoading] = useState(true);
  const [renderError, setRenderError] = useState<string>('');

  const safeDownloadName = (() => {
    const raw = (fileName || title || 'dokumen').trim();
    const cleaned = raw.replace(/[\\/:*?"<>|]+/g, '_');
    return cleaned.toLowerCase().endsWith('.pdf') ? cleaned : `${cleaned}.pdf`;
  })();

  useEffect(() => {
    let cancelled = false;
    let loadingTask: pdfjsLib.PDFDocumentLoadingTask | null = null;
    let pdfDoc: pdfjsLib.PDFDocumentProxy | null = null;
    const activeTasks: Array<{ cancel: () => void }> = [];

    const renderPdf = async () => {
      setLoading(true);
      setRenderError('');
      setNumPages(0);

      const host = pagesHostRef.current;
      if (host) {
        host.innerHTML = '';
      }

      try {
        const res = await fetch(blobUrl);
        if (!res.ok) {
          throw new Error('Gagal membaca kandungan fail PDF.');
        }
        const buffer = await res.arrayBuffer();
        if (cancelled) return;

        loadingTask = pdfjsLib.getDocument({
          data: new Uint8Array(buffer),
        });
        pdfDoc = await loadingTask.promise;
        if (cancelled) {
          await loadingTask.destroy();
          return;
        }

        setNumPages(pdfDoc.numPages);

        const containerWidth = Math.max(
          260,
          Math.min(920, (scrollContainerRef.current?.clientWidth || window.innerWidth) - 24)
        );
        const dpr = Math.min(window.devicePixelRatio || 1, 2);

        for (let pageNum = 1; pageNum <= pdfDoc.numPages; pageNum++) {
          if (cancelled || !pagesHostRef.current) break;

          const page = await pdfDoc.getPage(pageNum);
          if (cancelled || !pagesHostRef.current) break;

          const baseViewport = page.getViewport({ scale: 1 });
          const fitScale = containerWidth / baseViewport.width;
          const renderScale = fitScale * dpr;
          const viewport = page.getViewport({ scale: renderScale });

          const pageWrapper = document.createElement('div');
          pageWrapper.className = 'w-full flex flex-col items-center gap-1.5';

          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.floor(viewport.width));
          canvas.height = Math.max(1, Math.floor(viewport.height));
          canvas.className =
            'w-full h-auto block bg-white rounded-lg border border-slate-200 shadow-sm';
          canvas.setAttribute('aria-label', `${title} - Halaman ${pageNum}`);

          pageWrapper.appendChild(canvas);

          if (pdfDoc.numPages > 1) {
            const pageLabel = document.createElement('span');
            pageLabel.className = 'text-[11px] font-medium text-slate-500';
            pageLabel.textContent = `Halaman ${pageNum} / ${pdfDoc.numPages}`;
            pageWrapper.appendChild(pageLabel);
          }

          pagesHostRef.current.appendChild(pageWrapper);

          const task = page.render({
            canvas,
            viewport,
          });
          activeTasks.push(task);
          await task.promise;
          page.cleanup();
        }
      } catch (err: any) {
        if (!cancelled && err?.name !== 'RenderingCancelledException') {
          setRenderError(
            err?.message ||
              'Pratonton PDF dalam pelayar tidak dapat dipaparkan. Sila muat turun fail untuk membukanya.'
          );
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };

    renderPdf();

    return () => {
      cancelled = true;
      for (const task of activeTasks) {
        try {
          task.cancel();
        } catch {
          // Ignore cancel errors
        }
      }
      if (pdfDoc) {
        pdfDoc.cleanup().catch(() => {});
      }
      if (loadingTask) {
        loadingTask.destroy().catch(() => {});
      }
    };
  }, [blobUrl, title]);

  const currentZoom = ZOOM_STEPS[zoomIndex] || ZOOM_STEPS[1];

  return (
    <div className="w-full h-full flex flex-col overflow-hidden">
      <div className="px-3 py-2 bg-white border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 text-xs text-slate-600">
          {numPages > 0 ? (
            <span className="font-semibold text-[#0B1F3B] font-mono-tabular">
              {numPages} halaman
            </span>
          ) : (
            <span>Dokumen PDF</span>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setZoomIndex((z) => Math.max(0, z - 1))}
            disabled={zoomIndex === 0 || Boolean(renderError)}
            className="p-1.5 rounded-md border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-40 touch-manipulation"
            aria-label="Kecilkan paparan PDF"
            title="Kecilkan"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <span className="text-[11px] font-mono-tabular font-semibold text-slate-700 min-w-[40px] text-center">
            {currentZoom.label}
          </span>
          <button
            type="button"
            onClick={() => setZoomIndex((z) => Math.min(ZOOM_STEPS.length - 1, z + 1))}
            disabled={zoomIndex === ZOOM_STEPS.length - 1 || Boolean(renderError)}
            className="p-1.5 rounded-md border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-40 touch-manipulation"
            aria-label="Besarkan paparan PDF"
            title="Besarkan"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>

          {showDownloadButton && (
            <a
              href={blobUrl}
              download={safeDownloadName}
              className="ml-1 inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-white bg-[#0B1F3B] hover:bg-[#14325C] rounded-md transition-colors touch-manipulation whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Muat Turun</span>
            </a>
          )}
        </div>
      </div>

      <div
        ref={scrollContainerRef}
        className="flex-1 overflow-auto bg-slate-100 p-2 sm:p-4"
      >
        {loading && (
          <div className="flex flex-col items-center justify-center py-10 gap-2.5 text-slate-600">
            <Loader2 className="w-6 h-6 text-[#0B1F3B] animate-spin" />
            <p className="text-xs font-medium">Memaparkan dokumen PDF...</p>
          </div>
        )}

        {renderError ? (
          <div className="max-w-md mx-auto my-8 bg-white border border-slate-200 rounded-xl p-6 text-center space-y-3 shadow-xs">
            <div className="w-10 h-10 rounded-full bg-amber-50 text-amber-700 flex items-center justify-center mx-auto">
              <FileWarning className="w-5 h-5" />
            </div>
            <p className="text-xs text-slate-700 leading-relaxed">{renderError}</p>
            <a
              href={blobUrl}
              download={safeDownloadName}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0B1F3B] hover:bg-[#14325C] rounded-lg"
            >
              <Download className="w-3.5 h-3.5" />
              Muat Turun Fail PDF
            </a>
          </div>
        ) : (
          <div
            ref={pagesHostRef}
            className={`mx-auto max-w-3xl space-y-4 ${currentZoom.widthClass}`}
          />
        )}
      </div>
    </div>
  );
};
