'use client';
import { useEffect, useRef, useState } from 'react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from './ui/dialog';
import { FullscreenFrame } from './FullscreenFrame';
import { toProxiedGlbUrl } from '@/lib/buildInteriorLayoutPreviewGlb';

/**
 * An uploaded furniture GLB in a 3D viewer (team QA 2026-10-25: "View GLB" only opened the raw file).
 * Storage GLBs go through /api/glb-proxy, since a direct fetch is CORS-blocked. No AR attributes:
 * web AR is out of scope (§14).
 */
export function FurnitureModelDialog({
  item,
  onOpenChange,
}: {
  item: { name?: string; category: string; modelUrl?: string } | null;
  onOpenChange: (open: boolean) => void;
}) {
  const [failed, setFailed] = useState<string | null>(null);
  const viewerRef = useRef<HTMLElement | null>(null);
  const src = item?.modelUrl ? toProxiedGlbUrl(item.modelUrl) : '';

  useEffect(() => {
    const node = viewerRef.current;
    if (!node) return;
    const onError = () => setFailed(src);
    node.addEventListener('error', onError);
    return () => node.removeEventListener('error', onError);
  }, [src]);

  const label = item?.name ?? item?.category ?? 'Furniture';
  return (
    <Dialog open={!!item} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl bg-card">
        <DialogHeader>
          <DialogTitle>{label}</DialogTitle>
          <DialogDescription>{item?.category}</DialogDescription>
        </DialogHeader>
        {!src || failed === src ? (
          <p className="py-8 text-center text-sm text-muted-foreground">This 3D model could not be loaded.</p>
        ) : (
          <>
            <FullscreenFrame
              label={`the 3D model of ${label}`}
              className="w-full aspect-[4/3] overflow-hidden rounded-surface border border-border bg-muted"
            >
              <model-viewer
                ref={(node: HTMLElement | null) => {
                  viewerRef.current = node;
                }}
                src={src}
                alt={`3D model of ${label}`}
                camera-controls=""
                auto-rotate=""
                shadow-intensity="1"
                style={{ width: '100%', height: '100%', background: 'transparent' }}
              />
            </FullscreenFrame>
            <p className="text-xs text-muted-foreground">Drag to rotate, scroll to zoom.</p>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
