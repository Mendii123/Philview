'use client';

import { useEffect, useRef } from 'react';
import { useGoogleMap } from '@react-google-maps/api';

type AdvancedMarkerProps = {
  position: google.maps.LatLngLiteral;
  draggable?: boolean;
  onDragEnd?: (e: google.maps.MapMouseEvent) => void;
  onClick?: () => void;
  title?: string;
  zIndex?: number;
  content?: HTMLElement;
};

export function AdvancedMarker({ position, draggable, onDragEnd, onClick, title, zIndex, content }: AdvancedMarkerProps) {
  const map = useGoogleMap();
  const markerRef = useRef<google.maps.marker.AdvancedMarkerElement | null>(null);
  const onDragEndRef = useRef(onDragEnd);
  const onClickRef = useRef(onClick);

  useEffect(() => {
    onDragEndRef.current = onDragEnd;
  });

  useEffect(() => {
    onClickRef.current = onClick;
  });

  // Create the marker once per map/draggable-mode; other props are applied imperatively below
  // so unrelated re-renders (e.g. a sibling marker's selection state changing) don't tear down
  // and recreate every marker on the map.
  useEffect(() => {
    if (!map) return;

    const marker = new google.maps.marker.AdvancedMarkerElement({
      map,
      position,
      gmpDraggable: draggable ?? false,
    });
    markerRef.current = marker;

    const dragListener = google.maps.event.addListener(marker, 'dragend', () => {
      const pos = markerRef.current?.position;
      if (!pos || !onDragEndRef.current) return;
      let latLng: google.maps.LatLng;
      if (typeof (pos as google.maps.LatLng).lat === 'function') {
        latLng = pos as google.maps.LatLng;
      } else {
        const lit = pos as google.maps.LatLngLiteral;
        latLng = new google.maps.LatLng(lit.lat, lit.lng);
      }
      onDragEndRef.current({ latLng } as google.maps.MapMouseEvent);
    });

    return () => {
      google.maps.event.removeListener(dragListener);
      marker.map = null;
      markerRef.current = null;
    };
  }, [map, draggable]);

  useEffect(() => {
    if (markerRef.current) {
      markerRef.current.position = position;
    }
  }, [position]);

  useEffect(() => {
    if (markerRef.current) {
      markerRef.current.title = title ?? '';
    }
  }, [title]);

  useEffect(() => {
    if (markerRef.current) {
      markerRef.current.zIndex = zIndex;
    }
  }, [zIndex]);

  // `gmp-click`/`gmpClickable` require the Maps JS API's beta channel, which this app doesn't
  // load — attaching a plain DOM click listener to the marker's own content element works
  // regardless of API channel, since `content` is a real element added to the page.
  // AdvancedMarkerElement's content div sits in the DOM (unlike the legacy raster Marker's
  // canvas-based overlay), so a native click on it bubbles up and also triggers the map's own
  // click handler in the same tick — stopPropagation prevents that double-fire from immediately
  // undoing whatever this marker's onClick just did (e.g. a map onClick that deselects).
  useEffect(() => {
    const marker = markerRef.current;
    if (!marker || !content) return;
    marker.content = content;
    const handleClick = (event: MouseEvent) => {
      event.stopPropagation();
      onClickRef.current?.();
    };
    content.addEventListener('click', handleClick);
    return () => {
      content.removeEventListener('click', handleClick);
    };
  }, [content]);

  return null;
}
